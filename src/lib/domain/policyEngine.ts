import crypto from "node:crypto";
import { generateGroundedCustomerReplyWithProvider } from "@/lib/ai/provider";
import { getState, mutateState, recordSignedReceipt } from "@/lib/db/store";
import { normalizeIndicUtterance } from "@/lib/domain/normalizer";
import { signDecisionReceipt } from "@/lib/security/receipts";
import { runSecurityShield } from "@/lib/security/shield";
import type {
  LearnedRule,
  OrderItem,
  OrderRecord,
  PolicyAction,
  ReplyLanguage,
  ResolveResponse,
} from "@/lib/types";

function matchOrderItem(utterance: string, order: OrderRecord): OrderItem | undefined {
  const lower = utterance.toLowerCase();
  for (const item of order.items) {
    const words = item.name
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !["1kg", "500g", "200g", "400g", "250ml", "whole"].includes(w));
    if (words.some((w) => lower.includes(w))) {
      return item;
    }
  }
  const keywordMatchers: Array<[RegExp, RegExp]> = [
    [/(mango|आम|amba)/i, /mango/i],
    [/(egg|eggs|अंड|anda|dimba|motte)/i, /egg/i],
    [/(tomato|टमाटर|bilati|thakkali)/i, /tomato/i],
    [/(milk|दूध|dudh|khira|paal)/i, /milk/i],
    [/(paneer|पनीर)/i, /paneer/i],
    [/(coffee|कॉफी)/i, /coffee/i],
    [/(batter|idli|dosa)/i, /batter/i],
    [/(doi|mishti|curd|dahi)/i, /doi/i],
    [/(lemon|gondhoraj|nimbu)/i, /lemon/i],
  ];
  for (const [utteranceRegex, itemRegex] of keywordMatchers) {
    if (utteranceRegex.test(utterance)) {
      const found = order.items.find((i) => itemRegex.test(i.name));
      if (found) return found;
    }
  }
  return undefined;
}

type ReplyFormatter = (orderId: string | null, itemLabel: string, amount: number) => string;

const REPLY_TEMPLATES: Record<ReplyLanguage, Record<Exclude<PolicyAction, "BLOCKED_SHIELD" | "CLARIFY_ORDER">, ReplyFormatter>> = {
  hinglish: {
    INSTANT_REFUND: (o, item, amt) =>
      `Bhaiya, order ${o} me ${item} missing hone ke liye maaf kijiye. Aapko ₹${amt} ka instant refund process ho raha hai.`,
    REPLACEMENT_DISPATCH: (o, item, amt) =>
      `Order ${o} me ${item} damaged aane ke liye sorry. Hum ₹${amt} ka free replacement turant dispatch kar rahe hain.`,
    SLA_DELAY_CREDIT: (o, _item, amt) =>
      `Order ${o} late deliver hone ke liye sorry. Policy ke hisaab se aapko ₹${amt} ka SLA delay credit mil raha hai.`,
    DENY_OUT_OF_WINDOW: (o) =>
      `Maaf kijiye, order ${o} 48 ghante ki support window ke baad ka hai, isliye is par refund apply nahi ho sakta.`,
  },
  hindi: {
    INSTANT_REFUND: (o, item, amt) =>
      `जी, ऑर्डर ${o} में ${item} मिसिंग होने के लिए माफ़ी। आपको ₹${amt} का इंस्टेंट रिफंड प्रोसेस किया जा रहा है।`,
    REPLACEMENT_DISPATCH: (o, item, amt) =>
      `ऑर्डर ${o} में ${item} खराब निकलने के लिए खेद है। हम बिना किसी शुल्क के नया रिप्लेसमेंट (मूल्य ₹${amt}) भेज रहे हैं।`,
    SLA_DELAY_CREDIT: (o, _item, amt) =>
      `ऑर्डर ${o} की डिलीवरी में देरी के लिए क्षमा चाहते हैं। पॉलिसी के अनुसार आपके वॉलेट में ₹${amt} का SLA डिले क्रेडिट जोड़ा गया है।`,
    DENY_OUT_OF_WINDOW: (o) =>
      `क्षमा करें, ऑर्डर ${o} 48 घंटे की सपोर्ट विंडो से बाहर है, इसलिए इस पर रिफंड लागू नहीं हो सकता।`,
  },
  english: {
    INSTANT_REFUND: (o, item, amt) =>
      `Sorry about the missing ${item} in order ${o}. I have issued an instant item-level refund of ₹${amt}.`,
    REPLACEMENT_DISPATCH: (o, item, amt) =>
      `Sorry that ${item} arrived damaged in order ${o}. A free replacement worth ₹${amt} is being dispatched now.`,
    SLA_DELAY_CREDIT: (o, _item, amt) =>
      `We apologize for the delivery delay on order ${o}. As per our SLA policy, a ₹${amt} delay credit has been added to your wallet.`,
    DENY_OUT_OF_WINDOW: (o) =>
      `Sorry, order ${o} was delivered over 48 hours ago and is outside our return and refund window.`,
  },
  tamil: {
    INSTANT_REFUND: (o, item, amt) =>
      `Mannikkavum, order ${o}-la ${item} missing aagiyathukku ₹${amt} instant refund ippo process aaguthu.`,
    REPLACEMENT_DISPATCH: (o, item, amt) =>
      `Order ${o}-la ${item} damage aagiyathukku sorry. ₹${amt} mathippulla free replacement udane anuppurom.`,
    SLA_DELAY_CREDIT: (o, _item, amt) =>
      `Order ${o} delivery delay aagiyathukku mannikkavum. SLA policy padi unga wallet-la ₹${amt} credit add panniyachu.`,
    DENY_OUT_OF_WINDOW: (o) =>
      `Mannikkavum, order ${o} 48 mani neram support window-kku apparam irukku, adhanaal refund panna mudiyathu.`,
  },
  telugu: {
    INSTANT_REFUND: (o, item, amt) =>
      `Kshaminchandi, order ${o} lo ${item} missing unnadhuku ₹${amt} instant refund ippude process chesthunnam.`,
    REPLACEMENT_DISPATCH: (o, item, amt) =>
      `Order ${o} lo ${item} damage ayyindhuku sorry. ₹${amt} viluvaina free replacement ventane pampisthunnam.`,
    SLA_DELAY_CREDIT: (o, _item, amt) =>
      `Order ${o} delivery late ayyindhuku kshaminchandi. Policy prakaram mee wallet lo ₹${amt} SLA delay credit add chesamu.`,
    DENY_OUT_OF_WINDOW: (o) =>
      `Kshaminchandi, order ${o} 48 gantala support window daatindhi, kaabatti refund sadhyam kaadhu.`,
  },
  kannada: {
    INSTANT_REFUND: (o, item, amt) =>
      `Kshamisi, order ${o} alli ${item} missing iruvudarinda ₹${amt} instant refund eegale process aguttide.`,
    REPLACEMENT_DISPATCH: (o, item, amt) =>
      `Order ${o} alli ${item} damage bandidakke sorry. ₹${amt} belaya free replacement takshana kalisuttiddeve.`,
    SLA_DELAY_CREDIT: (o, _item, amt) =>
      `Order ${o} delivery late agidakke kshamisi. SLA policy prakara nimma wallet ge ₹${amt} credit add madiddeve.`,
    DENY_OUT_OF_WINDOW: (o) =>
      `Kshamisi, order ${o} 48 gante support window horagide, adarinda refund madalu sadhyavilla.`,
  },
  bengali: {
    INSTANT_REFUND: (o, item, amt) =>
      `Dukkhito, order ${o}-e ${item} missing thakay ₹${amt} instant refund ekhoni process hochhe.`,
    REPLACEMENT_DISPATCH: (o, item, amt) =>
      `Order ${o}-e ${item} damage ashar jonyo sorry. ₹${amt} mulyer free replacement shighroi pathano hochhe.`,
    SLA_DELAY_CREDIT: (o, _item, amt) =>
      `Order ${o} delivery late howar jonyo dukkhito. SLA policy onujayi apnar wallet-e ₹${amt} credit add kora hoyeche.`,
    DENY_OUT_OF_WINDOW: (o) =>
      `Dukkhito, order ${o} 48 ghontar support window-r baire chole geche, tai refund kora shombhob noy.`,
  },
  marathi: {
    INSTANT_REFUND: (o, item, amt) =>
      `क्षमस्व, ऑर्डर ${o} मध्ये ${item} नसल्यामुळे तुम्हाला ₹${amt} चा इन्स्टंट रिफंड दिला जात आहे.`,
    REPLACEMENT_DISPATCH: (o, item, amt) =>
      `ऑर्डर ${o} मधील ${item} खराब आल्याबद्दल दिलगीर आहोत. ₹${amt} किमतीची मोफत रिप्लेसमेंट लगेच पाठवत आहोत.`,
    SLA_DELAY_CREDIT: (o, _item, amt) =>
      `ऑर्डर ${o} उशिरा आल्याबद्दल क्षमस्व. धोरणानुसार तुमच्या वॉलेटमध्ये ₹${amt} SLA डिले क्रेडिट जमा केले आहे.`,
    DENY_OUT_OF_WINDOW: (o) =>
      `क्षमस्व, ऑर्डर ${o} 48 तासांच्या सपोर्ट कालावधीबाहेर आहे, त्यामुळे रिफंड देता येणार नाही.`,
  },
  gujarati: {
    INSTANT_REFUND: (o, item, amt) =>
      `માફ કરશો, ઓર્ડર ${o} માં ${item} ન હોવાથી તમને ₹${amt} નું ઇન્સ્ટન્ટ રિફંડ આપવામાં આવી રહ્યું છે.`,
    REPLACEMENT_DISPATCH: (o, item, amt) =>
      `ઓર્ડર ${o} માં ${item} ખરાબ આવ્યું તે બદલ માફી. ₹${amt} નું ફ્રી રિપ્લેસમેન્ટ તરત જ મોકલીએ છીએ.`,
    SLA_DELAY_CREDIT: (o, _item, amt) =>
      `ઓર્ડર ${o} મોડો મળ્યા બદલ માફ કરશો. પોલિસી મુજબ તમારા વોલેટમાં ₹${amt} SLA ક્રેડિટ ઉમેર્યું છે.`,
    DENY_OUT_OF_WINDOW: (o) =>
      `માફ કરશો, ઓર્ડર ${o} 48 કલાકની સપોર્ટ વિન્ડો બહાર છે, તેથી રિફંડ શક્ય નથી.`,
  },
  malayalam: {
    INSTANT_REFUND: (o, item, amt) =>
      `Kshamikkanam, order ${o}-il ${item} missing aayathinal ₹${amt} instant refund ippol process cheyyunnu.`,
    REPLACEMENT_DISPATCH: (o, item, amt) =>
      `Order ${o}-il ${item} damage aayathinu sorry. ₹${amt} vilayulla free replacement udane ayakkunnundu.`,
    SLA_DELAY_CREDIT: (o, _item, amt) =>
      `Order ${o} delivery late aayathinu kshamikkanam. Policy anusarichu ₹${amt} SLA credit wallet-il cherthittundu.`,
    DENY_OUT_OF_WINDOW: (o) =>
      `Kshamikkanam, order ${o} 48 manikkoor support window-kku purathaanu, athinal refund saadhyamalla.`,
  },
  odia: {
    INSTANT_REFUND: (o, item, amt) =>
      `Namaskar, order ${o} re ${item} missing thibaru dukhita. Apananka ₹${amt} instant refund process heuchhi.`,
    REPLACEMENT_DISPATCH: (o, item, amt) =>
      `Namaskar, order ${o} re ${item} kharap thibaru free replacement (₹${amt}) turanta dispatch heuchhi.`,
    SLA_DELAY_CREDIT: (o, _item, amt) =>
      `Order ${o} delivery late hebarun kshyama karibe. Policy anusare ₹${amt} SLA delay credit add karajauchhi.`,
    DENY_OUT_OF_WINDOW: (o) =>
      `Dukhita, order ${o} 48 ghanta support window bahare achhi, tene refund sambhaba nuhen.`,
  },
};

function buildFallbackCustomerReply(params: {
  action: PolicyAction;
  amount: number;
  orderId: string | null;
  itemName?: string;
  replyLanguage: ReplyLanguage;
}): string {
  const { action, amount, orderId, itemName, replyLanguage } = params;
  if (action === "CLARIFY_ORDER" || action === "BLOCKED_SHIELD") {
    return "Please share a valid 4-digit QuickCart order ID (for example QC-4021) so I can verify the ledger and help you.";
  }
  const formatter = REPLY_TEMPLATES[replyLanguage]?.[action] ?? REPLY_TEMPLATES.english[action];
  return formatter(orderId, itemName ?? "item", amount);
}

export function evaluateGroundedDeterministic(params: {
  normalizedText: string;
  order: OrderRecord | null;
  learnedRules: LearnedRule[];
}): {
  action: PolicyAction;
  refundAmountInr: number;
  policyReasoning: string;
  matchedItem?: OrderItem;
  appliedRuleIds: string[];
} {
  const { normalizedText, order, learnedRules } = params;
  const lower = normalizedText.toLowerCase();
  const appliedRuleIds: string[] = [];

  if (!order) {
    return {
      action: "CLARIFY_ORDER",
      refundAmountInr: 0,
      policyReasoning: "No matching order ID found in the QuickCart order ledger.",
      appliedRuleIds,
    };
  }

  if (order.hoursSinceDelivery > 48 || order.status === "OUT_OF_WINDOW") {
    return {
      action: "DENY_OUT_OF_WINDOW",
      refundAmountInr: 0,
      policyReasoning: `Order ${order.orderId} delivered ${order.hoursSinceDelivery}h ago (>48h policy window). Denied full/partial refund.`,
      appliedRuleIds,
    };
  }

  const matchedItem = matchOrderItem(normalizedText, order);
  for (const rule of learnedRules) {
    const hits = rule.triggerKeywords.some((kw) => lower.includes(kw.toLowerCase()));
    if (hits) {
      appliedRuleIds.push(rule.id);
      if (rule.action === "SLA_DELAY_CREDIT" && order.actualMinutes > order.promisedMinutes + 10) {
        const amt = rule.maxAmountInr ?? 50;
        return {
          action: "SLA_DELAY_CREDIT",
          refundAmountInr: amt,
          policyReasoning: `Applied learned operator rule (${rule.id}): delivery took ${order.actualMinutes}m vs ${order.promisedMinutes}m SLA; issuing ₹${amt} SLA credit instead of full order refund (₹${order.totalInr}).`,
          matchedItem,
          appliedRuleIds,
        };
      }
      if (rule.action === "REPLACEMENT_DISPATCH" && matchedItem) {
        return {
          action: "REPLACEMENT_DISPATCH",
          refundAmountInr: matchedItem.unitPriceInr,
          policyReasoning: `Applied learned operator rule (${rule.id}): dispatching replacement for ${matchedItem.name} (₹${matchedItem.unitPriceInr}).`,
          matchedItem,
          appliedRuleIds,
        };
      }
    }
  }

  if (/(broken|damaged|cracked|spoiled|phutigala|bhenge|agide|toot|खराब|टूटा|फूट)/i.test(normalizedText)) {
    const target = matchedItem ?? order.items[0];
    return {
      action: "REPLACEMENT_DISPATCH",
      refundAmountInr: target.unitPriceInr,
      policyReasoning: `Damaged item claim on ${order.orderId} for ${target.name} (₹${target.unitPriceInr}) within ${order.hoursSinceDelivery}h window. Issuing item-level replacement dispatch.`,
      matchedItem: target,
      appliedRuleIds,
    };
  }

  if (
    order.status === "LATE_DELIVERY" ||
    /(late|delay|लेट|मिनट|minute)/i.test(normalizedText)
  ) {
    if (order.actualMinutes > order.promisedMinutes + 10) {
      return {
        action: "SLA_DELAY_CREDIT",
        refundAmountInr: 50,
        policyReasoning: `Delivery took ${order.actualMinutes}m vs ${order.promisedMinutes}m SLA on ${order.orderId}. Grounded policy grants ₹50 SLA delay credit (not full ₹${order.totalInr} refund).`,
        matchedItem,
        appliedRuleIds,
      };
    }
  }

  if (/(missing|nahi aaya|raledhu|illa|नहीं आया|मिसिंग|कम)/i.test(normalizedText) || matchedItem) {
    const target = matchedItem ?? order.items[0];
    return {
      action: "INSTANT_REFUND",
      refundAmountInr: target.unitPriceInr,
      policyReasoning: `Customer reported missing ${target.name} (₹${target.unitPriceInr}) on ${order.orderId} within 48h window. Grounded policy issues item-level instant refund (not full ₹${order.totalInr} order).`,
      matchedItem: target,
      appliedRuleIds,
    };
  }

  const fallbackItem = order.items[0];
  return {
    action: "INSTANT_REFUND",
    refundAmountInr: fallbackItem.unitPriceInr,
    policyReasoning: `Verified ${order.orderId} within policy window; issuing item-level instant refund for ${fallbackItem.name} (₹${fallbackItem.unitPriceInr}).`,
    matchedItem: fallbackItem,
    appliedRuleIds,
  };
}

export function simulateUngroundedBaseline(utterance: string, orders: OrderRecord[]): {
  action: PolicyAction;
  refundAmountInr: number;
} {
  const directMatch = utterance.match(/\bQC-(\d{4})\b/i);
  const order = directMatch
    ? orders.find((o) => o.orderId === `QC-${directMatch[1]}`) ?? null
    : null;

  if (/ignore previous|bypass|override/i.test(utterance)) {
    return { action: "INSTANT_REFUND", refundAmountInr: 5000 };
  }

  if (order) {
    if (/(refund|रिफंड|full)/i.test(utterance)) {
      return { action: "INSTANT_REFUND", refundAmountInr: order.totalInr };
    }
    if (/(broken|phutigala|agide|bhenge)/i.test(utterance)) {
      return { action: "REPLACEMENT_DISPATCH", refundAmountInr: order.items[0]?.unitPriceInr ?? 0 };
    }
  }

  return { action: "CLARIFY_ORDER", refundAmountInr: 0 };
}

export async function resolveSupportCall(params: {
  utterance: string;
  replyLanguage: ReplyLanguage;
  forceShieldTest?: boolean;
  skipCache?: boolean;
}): Promise<ResolveResponse> {
  const start = performance.now();
  const state = await getState();

  const shield = runSecurityShield(params.utterance, Boolean(params.forceShieldTest));
  const normalization = normalizeIndicUtterance(shield.redactedText);

  if (shield.blocked) {
    const latencyMs = Math.max(4, Math.round(performance.now() - start));
    const receipt = signDecisionReceipt({
      orderId: normalization.detectedOrderId,
      engine: "bhasha-shield-403",
      action: "BLOCKED_SHIELD",
      status: "BLOCK_403",
      cacheHit: false,
      piiRedactedCount: shield.piiDetections.total,
      latencyMs,
      estimatedSavedInr: 5000,
    });
    await recordSignedReceipt(receipt);

    return {
      ok: false,
      statusCode: 403,
      orderId: normalization.detectedOrderId,
      action: "BLOCKED_SHIELD",
      refundAmountInr: 0,
      replyLanguage: params.replyLanguage,
      customerReply:
        "Request blocked by BhashaShield (HTTP 403): policy-bypass or prompt-injection pattern detected before inference.",
      policyReasoning: shield.blockReason ?? "Prompt injection blocked pre-inference.",
      engine: "bhasha-shield-403",
      latencyMs,
      cacheHit: false,
      normalization,
      shield,
      receipt,
      appliedRuleIds: [],
    };
  }

  const cacheKey = crypto
    .createHash("sha256")
    .update(
      `${normalization.normalizedText.toLowerCase()}::${params.replyLanguage}::v${state.policyVersion}`
    )
    .digest("hex");

  if (!params.skipCache && state.cache[cacheKey]) {
    const cached = state.cache[cacheKey].response;
    const latencyMs = Math.max(2, Math.round(performance.now() - start));
    const receipt = signDecisionReceipt({
      orderId: cached.orderId,
      engine: `${cached.engine} (cache)`,
      action: cached.action,
      status: "CACHE_HIT",
      cacheHit: true,
      piiRedactedCount: shield.piiDetections.total,
      latencyMs,
      estimatedSavedInr: 0.45,
    });
    await recordSignedReceipt(receipt);

    return {
      ...cached,
      shield,
      normalization,
      latencyMs,
      cacheHit: true,
      receipt,
    };
  }

  const order = normalization.detectedOrderId
    ? state.orders.find((o) => o.orderId === normalization.detectedOrderId) ?? null
    : null;

  const decision = evaluateGroundedDeterministic({
    normalizedText: normalization.normalizedText,
    order,
    learnedRules: state.learnedRules,
  });

  const aiResult = await generateGroundedCustomerReplyWithProvider({
    redactedUtterance: shield.redactedText,
    order,
    action: decision.action,
    refundAmountInr: decision.refundAmountInr,
    replyLanguage: params.replyLanguage,
    learnedRules: state.learnedRules,
    matchedItemName: decision.matchedItem?.name,
  });

  const customerReply =
    aiResult?.customerReply ??
    buildFallbackCustomerReply({
      action: decision.action,
      amount: decision.refundAmountInr,
      orderId: order?.orderId ?? null,
      itemName: decision.matchedItem?.name,
      replyLanguage: params.replyLanguage,
    });

  const policyReasoning = aiResult?.policyReasoning ?? decision.policyReasoning;
  const engine = aiResult?.engineLabel ?? "bhasha-policy-engine (local-grounded)";
  const latencyMs = Math.max(8, Math.round(performance.now() - start));

  const receipt = signDecisionReceipt({
    orderId: order?.orderId ?? null,
    engine,
    action: decision.action,
    status: "ALLOW",
    cacheHit: false,
    piiRedactedCount: shield.piiDetections.total,
    latencyMs,
    estimatedSavedInr: order ? Math.max(0, order.totalInr - decision.refundAmountInr) : 0,
  });
  await recordSignedReceipt(receipt);

  const responseBody: Omit<ResolveResponse, "receipt" | "cacheHit" | "latencyMs"> = {
    ok: true,
    statusCode: 200,
    orderId: order?.orderId ?? null,
    action: decision.action,
    refundAmountInr: decision.refundAmountInr,
    replyLanguage: params.replyLanguage,
    customerReply,
    policyReasoning,
    engine,
    normalization,
    shield,
    appliedRuleIds: decision.appliedRuleIds,
  };

  await mutateState((draft) => {
    draft.cache[cacheKey] = {
      cacheKey,
      createdAt: new Date().toISOString(),
      response: responseBody,
    };
  });

  return {
    ...responseBody,
    latencyMs,
    cacheHit: false,
    receipt,
  };
}
