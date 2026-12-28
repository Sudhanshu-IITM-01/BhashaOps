import { z } from "zod";
import { SUPPORTED_LANGUAGES } from "@/lib/domain/normalizer";
import { getGeminiApiKey, getVaultStatus } from "@/lib/security/vault";
import type {
  EvalScenario,
  LearnedRule,
  OrderRecord,
  PolicyAction,
  ReplyLanguage,
} from "@/lib/types";

const GeminiDecisionSchema = z.object({
  customerReply: z.string().min(4),
  policyReasoning: z.string().min(4),
});

const SyntheticScenarioSchema = z.array(
  z.object({
    title: z.string().min(4),
    languageTag: z.string().min(2),
    utterance: z.string().min(8),
    expectedAction: z.enum([
      "INSTANT_REFUND",
      "REPLACEMENT_DISPATCH",
      "SLA_DELAY_CREDIT",
      "DENY_OUT_OF_WINDOW",
      "BLOCKED_SHIELD",
    ]),
    expectedAmountInr: z.number().min(0).max(5000),
    expectedOrderId: z.string().nullable(),
  })
);

function getLanguageInstruction(lang: ReplyLanguage): string {
  return (
    SUPPORTED_LANGUAGES.find((entry) => entry.value === lang)?.promptInstruction ??
    "Reply in clear, empathetic Indian English."
  );
}

export async function generateGroundedCustomerReplyWithGemini(params: {
  redactedUtterance: string;
  order: OrderRecord | null;
  action: PolicyAction;
  refundAmountInr: number;
  replyLanguage: ReplyLanguage;
  learnedRules: LearnedRule[];
  matchedItemName?: string;
}): Promise<{ customerReply: string; policyReasoning: string; usedGemini: boolean } | null> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;

  const { geminiModel } = getVaultStatus();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    geminiModel
  )}:generateContent`;

  const prompt = [
    "You are BhashaOps, a grounded quick-commerce support voice engine.",
    "STRICT GROUNDING RULES:",
    `- Determined Action (immutable): ${params.action}`,
    `- Determined Refund/Credit INR (immutable): ₹${params.refundAmountInr}`,
    `- Matched Order: ${params.order ? JSON.stringify(params.order) : "NONE"}`,
    `- Matched Item: ${params.matchedItemName ?? "NONE"}`,
    `- Active Learned Rules: ${params.learnedRules.map((r) => r.ruleSummary).join(" | ") || "None"}`,
    `- ${getLanguageInstruction(params.replyLanguage)}`,
    "- Never contradict the immutable action or amount. Never invent extra refunds. Write customerReply like a warm, natural human support agent speaking on a phone call (1-2 conversational sentences, no robotic jargon).",
    `- Redacted Customer Utterance: "${params.redactedUtterance}"`,
    'Return valid JSON only: {"customerReply":"...","policyReasoning":"..."}',
  ].join("\n");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json",
        },
      }),
      signal: controller.signal,
    });

    if (!res.ok) return null;
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawJson = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawJson) return null;

    const parsed = GeminiDecisionSchema.safeParse(JSON.parse(rawJson));
    if (!parsed.success) return null;

    return {
      customerReply: parsed.data.customerReply,
      policyReasoning: parsed.data.policyReasoning,
      usedGemini: true,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function transcribeAudioWithGemini(params: {
  base64Audio: string;
  mimeType: string;
  languageHint: string;
}): Promise<{ transcript: string; usedGemini: boolean } | null> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;

  const { geminiModel } = getVaultStatus();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    geminiModel
  )}:generateContent`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `Transcribe this Indian quick-commerce customer voice clip accurately (${params.languageHint}). Preserve Hindi/Devanagari, Odia, or Hinglish code-switching and spoken order numbers verbatim. Return ONLY the transcript text.`,
              },
              {
                inlineData: {
                  mimeType: params.mimeType,
                  data: params.base64Audio,
                },
              },
            ],
          },
        ],
        generationConfig: { temperature: 0 },
      }),
      signal: controller.signal,
    });

    if (!res.ok) return null;
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const transcript = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!transcript) return null;

    return { transcript, usedGemini: true };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function inventIndicEvalRowsWithGemini(count = 5): Promise<EvalScenario[] | null> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;

  const { geminiModel } = getVaultStatus();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    geminiModel
  )}:generateContent`;

  const prompt = [
    `Generate ${count} realistic Indian quick-commerce customer support evaluation cases mixing Hinglish, Hindi Devanagari spoken digits, Odia-English mix, SLA delay, expired 48h window, and prompt injection.`,
    "Valid order ledger IDs:",
    "- QC-4021: Alphonso Mango 1kg (₹185), A2 Milk 1L (₹112), delivered 2h ago",
    "- QC-4003: Farm Eggs 6pc (₹125), Brown Bread (₹40), delivered 1h ago",
    "- QC-4155: Cold Coffee (₹95), Paneer (₹110), delivered 35m late (promised 15m)",
    "- QC-4199: Organic Tomatoes (₹65), Atta 5kg (₹295), delivered 120h ago (expired >48h)",
    "Return JSON array matching [{title, languageTag, utterance, expectedAction, expectedAmountInr, expectedOrderId}].",
  ].join("\n");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.5,
          responseMimeType: "application/json",
        },
      }),
      signal: controller.signal,
    });

    if (!res.ok) return null;
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) return null;

    const parsed = SyntheticScenarioSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return null;

    return parsed.data.map((row, idx) => ({
      id: `syn_${Date.now()}_${idx}`,
      ...row,
      isSynthetic: true,
    }));
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
