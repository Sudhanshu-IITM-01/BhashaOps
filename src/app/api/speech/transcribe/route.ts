import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { transcribeAudioWithProvider } from "@/lib/ai/provider";
import { normalizeIndicUtterance } from "@/lib/domain/normalizer";
import { checkSlidingWindowRateLimit, getClientIpFromHeaders } from "@/lib/security/rateLimit";

const TranscribeSchema = z.object({
  audioBase64: z.string().min(16).max(6_000_000),
  mimeType: z.enum(["audio/wav", "audio/webm", "audio/ogg", "audio/mp3", "audio/mpeg"]).default("audio/wav"),
  languageHint: z.string().max(40).default("hinglish-odia-hindi"),
  fallbackTranscript: z.string().max(1000).optional(),
});

export async function POST(req: NextRequest) {
  const ip = getClientIpFromHeaders(req.headers);
  const rate = checkSlidingWindowRateLimit(`transcribe:${ip}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: "Rate limit exceeded." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = TranscribeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Invalid audio payload" }, { status: 400 });
  }

  const sttResult = await transcribeAudioWithProvider({
    base64Audio: parsed.data.audioBase64,
    mimeType: parsed.data.mimeType,
    languageHint: parsed.data.languageHint,
  });

  if (sttResult) {
    const norm = normalizeIndicUtterance(sttResult.transcript);
    return NextResponse.json({
      ok: true,
      engine: sttResult.engine,
      transcript: sttResult.transcript,
      normalization: norm,
    });
  }

  const fallback = parsed.data.fallbackTranscript?.trim();
  if (fallback) {
    const norm = normalizeIndicUtterance(fallback);
    return NextResponse.json({
      ok: true,
      engine: "browser-speech-fallback",
      transcript: fallback,
      normalization: norm,
    });
  }

  return NextResponse.json(
    {
      ok: false,
      error:
        "No STT-capable provider configured (Groq Whisper, OpenAI Whisper, or Gemini) and browser speech transcript was empty.",
    },
    { status: 422 }
  );
}
