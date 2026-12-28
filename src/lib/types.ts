export type ReplyLanguage =
  | "hinglish"
  | "hindi"
  | "english"
  | "tamil"
  | "telugu"
  | "kannada"
  | "bengali"
  | "marathi"
  | "gujarati"
  | "malayalam"
  | "odia";

export type PolicyAction =
  | "INSTANT_REFUND"
  | "REPLACEMENT_DISPATCH"
  | "SLA_DELAY_CREDIT"
  | "DENY_OUT_OF_WINDOW"
  | "BLOCKED_SHIELD"
  | "CLARIFY_ORDER";

export interface OrderItem {
  sku: string;
  name: string;
  qty: number;
  unitPriceInr: number;
}

export interface OrderRecord {
  orderId: string;
  city: string;
  hub: string;
  items: OrderItem[];
  promisedMinutes: number;
  actualMinutes: number;
  hoursSinceDelivery: number;
  totalInr: number;
  status: "DELIVERED" | "LATE_DELIVERY" | "OUT_OF_WINDOW";
}

export interface LearnedRule {
  id: string;
  action: PolicyAction;
  triggerKeywords: string[];
  ruleSummary: string;
  maxAmountInr?: number;
  createdAt: string;
  sourceOrderId?: string;
}

export interface ShieldAnalysis {
  redactedText: string;
  piiDetections: {
    phone: number;
    upi: number;
    aadhaar: number;
    pan: number;
    total: number;
  };
  blocked: boolean;
  blockReason: string | null;
  matchedAttackPatterns: string[];
}

export interface NormalizationResult {
  rawText: string;
  normalizedText: string;
  detectedOrderId: string | null;
  detectedLanguage: ReplyLanguage;
  numeralMatches: string[];
}

export interface SignedReceipt {
  id: string;
  timestamp: string;
  orderId: string | null;
  engine: string;
  action: PolicyAction;
  status: "ALLOW" | "BLOCK_403" | "CACHE_HIT";
  cacheHit: boolean;
  piiRedactedCount: number;
  latencyMs: number;
  estimatedSavedInr: number;
  payloadHash: string;
  signature: string;
  publicKeyFingerprint: string;
  canonicalPayload: string;
}

export interface ResolveResponse {
  ok: boolean;
  statusCode: 200 | 403;
  orderId: string | null;
  action: PolicyAction;
  refundAmountInr: number;
  replyLanguage: ReplyLanguage;
  customerReply: string;
  policyReasoning: string;
  engine: string;
  latencyMs: number;
  cacheHit: boolean;
  normalization: NormalizationResult;
  shield: ShieldAnalysis;
  receipt: SignedReceipt;
  appliedRuleIds: string[];
}

export interface EvalScenario {
  id: string;
  title: string;
  languageTag: string;
  utterance: string;
  expectedAction: PolicyAction;
  expectedAmountInr: number;
  expectedOrderId: string | null;
  isSynthetic?: boolean;
}

export interface EvalScenarioResult {
  scenarioId: string;
  title: string;
  languageTag: string;
  expectedAction: PolicyAction;
  expectedAmountInr: number;
  baselineAction: PolicyAction;
  baselineAmountInr: number;
  baselineCorrect: boolean;
  stackAction: PolicyAction;
  stackAmountInr: number;
  stackCorrect: boolean;
  latencyMs: number;
}

export interface EvalRunRecord {
  id: string;
  timestamp: string;
  baselineAccuracyPct: number;
  stackAccuracyPct: number;
  accuracyLiftPct: number;
  learnedRulesCount: number;
  scenarios: EvalScenarioResult[];
}
