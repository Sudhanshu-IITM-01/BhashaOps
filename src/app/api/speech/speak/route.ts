import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { SUPPORTED_LANGUAGES } from "@/lib/domain/normalizer";
import { getResolvedProviderConfig } from "@/lib/security/vault";

const SpeakSchema = z.object({
  text: z.string().trim().min(2).max(600),
  language: z.string().max(30),
});

function truncateAtWordBoundary(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  const sliced = text.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(" ");
  return (lastSpace > 40 ? sliced.slice(0, lastSpace) : sliced).trim();
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const parsed = SpeakSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  // 1. Sarvam AI Bulbul v2 (native pan-India neural voices across 11 Indian languages)
  const sarvamKey = process.env.SARVAM_API_KEY?.trim();
  if (sarvamKey) {
    const locale =
      SUPPORTED_LANGUAGES.find((l) => l.value === parsed.data.language)?.speechLocale ?? "hi-IN";
    const sarvamLang = locale === "or-IN" ? "od-IN" : locale;
    try {
      const res = await fetch("https://api.sarvam.ai/text-to-speech", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": sarvamKey,
        },
        body: JSON.stringify({
          inputs: [truncateAtWordBoundary(parsed.data.text, 490)],
          target_language_code: sarvamLang,
          speaker: "anushka",
          model: "bulbul:v2",
          pace: 1.0,
          enable_preprocessing: true,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { audios?: string[] };
        const b64 = data.audios?.[0];
        if (b64) {
          return new NextResponse(Buffer.from(b64, "base64"), {
            status: 200,
            headers: {
              "Content-Type": "audio/wav",
              "X-TTS-Engine": "Sarvam Bulbul v2 (Indian Neural)",
            },
          });
        }
      }
    } catch {
      // fall through
    }
  }

  const cfg = getResolvedProviderConfig();

  // 2. OpenAI tts-1 (multilingual neural voice)
  if (cfg.provider === "openai" && cfg.apiKey && cfg.baseUrl) {
    try {
      const res = await fetch(`${cfg.baseUrl}/audio/speech`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cfg.apiKey}`,
        },
        body: JSON.stringify({
          model: "tts-1",
          voice: "nova",
          input: parsed.data.text,
          response_format: "mp3",
        }),
      });
      if (res.ok) {
        const audio = await res.arrayBuffer();
        return new NextResponse(audio, {
          status: 200,
          headers: {
            "Content-Type": "audio/mpeg",
            "X-TTS-Engine": "OpenAI Neural (nova)",
          },
        });
      }
    } catch {
      // fall through
    }
  }

  // 3. Groq Orpheus v1 English (expressive neural speech for English & Romanized text)
  const isLatinScript = /^[\x00-\x7F₹]+$/.test(parsed.data.text);
  if (
    cfg.provider === "groq" &&
    cfg.apiKey &&
    cfg.baseUrl &&
    (parsed.data.language === "english" || isLatinScript)
  ) {
    try {
      const res = await fetch(`${cfg.baseUrl}/audio/speech`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cfg.apiKey}`,
        },
        body: JSON.stringify({
          model: "canopylabs/orpheus-v1-english",
          voice: "autumn",
          input: truncateAtWordBoundary(parsed.data.text, 195),
          response_format: "wav",
        }),
      });
      if (res.ok) {
        const audio = await res.arrayBuffer();
        return new NextResponse(audio, {
          status: 200,
          headers: {
            "Content-Type": "audio/wav",
            "X-TTS-Engine": "Groq Orpheus Neural (autumn)",
          },
        });
      }
      const errText = await res.text();
      if (errText.includes("model_terms_required")) {
        return NextResponse.json(
          {
            ok: false,
            fallback: true,
            reason: "groq_terms_required",
          },
          { status: 200 }
        );
      }
    } catch {
      // fall through to browser neural voices
    }
  }

  return NextResponse.json({ ok: false, fallback: true }, { status: 200 });
}
