import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { mutateState } from "@/lib/db/store";
import { checkSlidingWindowRateLimit, getClientIpFromHeaders } from "@/lib/security/rateLimit";
import type { LearnedRule } from "@/lib/types";

const LearnSchema = z.object({
  action: z.enum([
    "INSTANT_REFUND",
    "REPLACEMENT_DISPATCH",
    "SLA_DELAY_CREDIT",
    "DENY_OUT_OF_WINDOW",
  ]),
  triggerKeywords: z.array(z.string().trim().min(2).max(40)).min(1).max(8),
  ruleSummary: z.string().trim().min(6).max(240),
  maxAmountInr: z.number().min(0).max(5000).optional(),
  sourceOrderId: z.string().trim().max(20).optional(),
});

export async function POST(req: NextRequest) {
  const ip = getClientIpFromHeaders(req.headers);
  const rate = checkSlidingWindowRateLimit(`learn:${ip}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: "Rate limit exceeded." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = LearnSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Invalid rule payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const newRule: LearnedRule = {
    id: `rule_${crypto.randomUUID().slice(0, 8)}`,
    action: parsed.data.action,
    triggerKeywords: parsed.data.triggerKeywords,
    ruleSummary: parsed.data.ruleSummary,
    maxAmountInr: parsed.data.maxAmountInr,
    sourceOrderId: parsed.data.sourceOrderId,
    createdAt: new Date().toISOString(),
  };

  const result = await mutateState((state) => {
    state.learnedRules = [newRule, ...state.learnedRules].slice(0, 30);
    state.policyVersion += 1;
    // Invalidate cached replies on policy update so new rules apply immediately
    state.cache = {};
    return { policyVersion: state.policyVersion, learnedRules: state.learnedRules };
  });

  return NextResponse.json({
    ok: true,
    rule: newRule,
    policyVersion: result.policyVersion,
    learnedRules: result.learnedRules,
  });
}
