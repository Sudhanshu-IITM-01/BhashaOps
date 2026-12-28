import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveSupportCall } from "@/lib/domain/policyEngine";
import { checkSlidingWindowRateLimit, getClientIpFromHeaders } from "@/lib/security/rateLimit";

const ResolveRequestSchema = z.object({
  utterance: z.string().trim().min(2).max(1200),
  replyLanguage: z
    .enum([
      "hinglish",
      "hindi",
      "english",
      "tamil",
      "telugu",
      "kannada",
      "bengali",
      "marathi",
      "gujarati",
      "malayalam",
      "odia",
    ])
    .default("hinglish"),
  forceShieldTest: z.boolean().optional(),
  skipCache: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  const ip = getClientIpFromHeaders(req.headers);
  const rate = checkSlidingWindowRateLimit(`resolve:${ip}`, 60, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: "Rate limit exceeded. Try again shortly." },
      {
        status: 429,
        headers: {
          "Retry-After": String(rate.retryAfterSeconds),
          "X-RateLimit-Remaining": "0",
        },
      }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = ResolveRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const result = await resolveSupportCall(parsed.data);

  return NextResponse.json(result, {
    status: result.statusCode,
    headers: {
      "X-Bhasha-Cache-Hit": result.cacheHit ? "true" : "false",
      "X-RateLimit-Remaining": String(rate.remaining),
    },
  });
}
