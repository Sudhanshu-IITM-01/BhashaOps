import { NextRequest, NextResponse } from "next/server";
import { runLiveBenchmark } from "@/lib/domain/evaluator";
import { checkSlidingWindowRateLimit, getClientIpFromHeaders } from "@/lib/security/rateLimit";

export async function POST(req: NextRequest) {
  const ip = getClientIpFromHeaders(req.headers);
  const rate = checkSlidingWindowRateLimit(`eval:${ip}`, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: "Rate limit exceeded." }, { status: 429 });
  }

  const run = await runLiveBenchmark();
  return NextResponse.json({ ok: true, run });
}
