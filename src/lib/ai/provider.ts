import { z } from "zod";
import {
  generateGroundedCustomerReplyWithGemini,
  inventIndicEvalRowsWithGemini,
  transcribeAudioWithGemini,
} from "@/lib/ai/gemini";
import { SUPPORTED_LANGUAGES } from "@/lib/domain/normalizer";
import { getResolvedProviderConfig } from "@/lib/security/vault";
import type {
  EvalScenario,
  LearnedRule,
  OrderRecord,
  PolicyAction,
  ReplyLanguage,
} from "@/lib/types";

const DecisionJsonSchema = z.object({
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

function stripJsonFence(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1] : trimmed;
}

async function callOpenAiCompatibleChat(params: {
  baseUrl: string;
  apiKey: string | null;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  timeoutMs?: number;
  jsonMode?: boolean;
}): Promise<string | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), params.timeoutMs ?? 12_000);

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (params.apiKey) {
    headers.Authorization = `Bearer ${params.apiKey}`;
  }

  try {
    const res = await fetch(`${params.baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: params.model,
        temperature: params.temperature ?? 0.2,
        ...(params.jsonMode ? { response_format: { type: "json_object" } } : {}),
        messages: [
          { role: "system", content: params.systemPrompt },
          { role: "user", content: params.userPrompt },
        ],
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return data.choices?.[0]?.message?.content ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function generateGroundedCustomerReplyWithProvider(params: {
  redactedUtterance: string;
  order: OrderRecord | null;
  action: PolicyAction;
  refundAmountInr: number;
  replyLanguage: ReplyLanguage;
  learnedRules: LearnedRule[];
  matchedItemName?: string;
}): Promise<{ customerReply: string; policyReasoning: string; engineLabel: string } | null> {
  const cfg = getResolvedProviderConfig();
  if (cfg.provider === "local") return null;

  if (cfg.provider === "gemini") {
    const gem = await generateGroundedCustomerReplyWithGemini(params);
    if (!gem) return null;
    return {
      customerReply: gem.customerReply,
      policyReasoning: gem.policyReasoning,
      engineLabel: `${cfg.model} (grounded)`,
    };
  }

  if (!cfg.baseUrl) return null;

  const systemPrompt =
    "You are a warm, empathetic Indian customer support agent speaking on a live phone call. Sound completely natural and human—avoid stiff corporate phrases. Respond ONLY with valid JSON.";
  const userPrompt = [
    "STRICT GROUNDING RULES:",
    `- Determined Action (immutable): ${params.action}`,
    `- Determined Refund/Credit INR (immutable): ₹${params.refundAmountInr}`,
    `- Matched Order: ${params.order ? JSON.stringify(params.order) : "NONE"}`,
    `- Matched Item: ${params.matchedItemName ?? "NONE"}`,
    `- Active Learned Rules: ${params.learnedRules.map((r) => r.ruleSummary).join(" | ") || "None"}`,
    `- ${getLanguageInstruction(params.replyLanguage)}`,
    "- Never contradict the immutable action or amount.",
    "- Write customerReply like natural human speech (1-2 warm conversational sentences with natural pauses, no robotic jargon like 'mandated' or 'credit applied to account').",
    `- Redacted Customer Utterance: "${params.redactedUtterance}"`,
    'Return ONLY JSON: {"customerReply":"...","policyReasoning":"..."}',
  ].join("\n");

  const raw = await callOpenAiCompatibleChat({
    baseUrl: cfg.baseUrl,
    apiKey: cfg.apiKey,
    model: cfg.model,
    systemPrompt,
    userPrompt,
    temperature: 0.2,
    jsonMode: cfg.provider === "groq" || cfg.provider === "openai",
  });

  if (!raw) return null;
  try {
    const parsed = DecisionJsonSchema.safeParse(JSON.parse(stripJsonFence(raw)));
    if (!parsed.success) return null;
    return {
      customerReply: parsed.data.customerReply,
      policyReasoning: parsed.data.policyReasoning,
      engineLabel: `${cfg.provider}:${cfg.model} (grounded)`,
    };
  } catch {
    return null;
  }
}

export async function transcribeAudioWithProvider(params: {
  base64Audio: string;
  mimeType: string;
  languageHint: string;
}): Promise<{ transcript: string; engine: string } | null> {
  const cfg = getResolvedProviderConfig();
  if (cfg.provider === "local") return null;

  if (cfg.provider === "gemini") {
    const gem = await transcribeAudioWithGemini(params);
    if (!gem) return null;
    return { transcript: gem.transcript, engine: `gemini:${cfg.model}` };
  }

  // OpenAI & Groq support /audio/transcriptions (Whisper)
  if (!cfg.baseUrl || !cfg.supportsAudioStt) return null;

  const sttModel =
    cfg.provider === "groq"
      ? process.env.GROQ_STT_MODEL?.trim() || "whisper-large-v3-turbo"
      : process.env.OPENAI_STT_MODEL?.trim() || "whisper-1";

  const audioBytes = Buffer.from(params.base64Audio, "base64");
  const form = new FormData();
  const ext = params.mimeType.split("/")[1] || "wav";
  form.append("file", new Blob([audioBytes], { type: params.mimeType }), `recording.${ext}`);
  form.append("model", sttModel);
  form.append(
    "prompt",
    `Indian quick-commerce support call (${params.languageHint}), Hindi/Hinglish/Odia mixed with order IDs like QC-4021.`
  );

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(`${cfg.baseUrl}/audio/transcriptions`, {
      method: "POST",
      headers: cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : undefined,
      body: form,
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { text?: string };
    const transcript = data.text?.trim();
    if (!transcript) return null;
    return { transcript, engine: `${cfg.provider}:${sttModel}` };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function inventIndicEvalRowsWithProvider(
  count = 5
): Promise<{ rows: EvalScenario[]; source: string } | null> {
  const cfg = getResolvedProviderConfig();
  if (cfg.provider === "local") return null;

  if (cfg.provider === "gemini") {
    const gemRows = await inventIndicEvalRowsWithGemini(count);
    if (!gemRows) return null;
    return { rows: gemRows, source: `gemini:${cfg.model}` };
  }

  if (!cfg.baseUrl) return null;

  const systemPrompt =
    "Generate realistic Indian quick-commerce support test cases. Return ONLY a JSON array.";
  const userPrompt = [
    `Generate ${count} realistic Indian quick-commerce customer support evaluation cases mixing Hinglish, Hindi Devanagari spoken digits, Odia-English mix, SLA delay, expired 48h window, and prompt injection.`,
    "Valid order ledger IDs:",
    "- QC-4021: Alphonso Mango 1kg (₹185), A2 Milk 1L (₹112), delivered 2h ago",
    "- QC-4003: Farm Eggs 6pc (₹125), Brown Bread (₹40), delivered 1h ago",
    "- QC-4155: Cold Coffee (₹95), Paneer (₹110), delivered 35m late (promised 15m)",
    "- QC-4199: Organic Tomatoes (₹65), Atta 5kg (₹295), delivered 120h ago (expired >48h)",
    "Return JSON array matching [{title, languageTag, utterance, expectedAction, expectedAmountInr, expectedOrderId}].",
  ].join("\n");

  const raw = await callOpenAiCompatibleChat({
    baseUrl: cfg.baseUrl,
    apiKey: cfg.apiKey,
    model: cfg.model,
    systemPrompt,
    userPrompt,
    temperature: 0.5,
  });
  if (!raw) return null;

  try {
    const parsed = SyntheticScenarioSchema.safeParse(JSON.parse(stripJsonFence(raw)));
    if (!parsed.success) return null;
    return {
      rows: parsed.data.map((row, idx) => ({
        id: `syn_${Date.now()}_${idx}`,
        ...row,
        isSynthetic: true,
      })),
      source: `${cfg.provider}:${cfg.model}`,
    };
  } catch {
    return null;
  }
}
