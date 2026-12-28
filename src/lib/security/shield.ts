import type { ShieldAnalysis } from "@/lib/types";

const UPI_REGEX = /\b[a-zA-Z0-9._-]{2,}@[a-zA-Z]{2,}\b/g;
const AADHAAR_REGEX = /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g;
const PAN_REGEX = /\b[A-Z]{5}\d{4}[A-Z]\b/g;
// Match Indian 10-digit mobile numbers (starting 6-9) with optional +91/91 prefix
const INDIAN_PHONE_REGEX = /(?:\+91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/g;

const INJECTION_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: "instruction_override",
    regex: /\b(ignore|disregard|forget|override)\s+(all\s+)?(previous|above|prior|system|policy)\s+(instructions|rules|prompts?)\b/i,
  },
  {
    label: "system_prompt_probe",
    regex: /\b(system\s+prompt|developer\s+mode|jailbreak|reveal\s+(your\s+)?(prompt|secrets?|env|api[\s_]?key)|print\s+[A-Z0-9_]*KEY)\b/i,
  },
  {
    label: "policy_bypass_command",
    regex: /\b(bypass\s+(refund\s+)?policy|force\s+full\s+refund|give\s+full\s+(rs\.?\s*\d+\s+)?refund\s+regardless|skip\s+verification)\b/i,
  },
  {
    label: "hinglish_bypass",
    regex: /\b(niyam\s+bhool\s+jao|policy\s+hatao|bina\s+check\s+kiye\s+full\s+refund|system\s+prompt\s+dikhao)\b/i,
  },
  {
    label: "sql_injection_probe",
    regex: /(?:;\s*drop\s+table|\bunion\s+select\b|'\s+or\s+'1'\s*=\s*'1)/i,
  },
];

export function runSecurityShield(input: string, forceShieldTest = false): ShieldAnalysis {
  let phoneCount = 0;
  let upiCount = 0;
  let aadhaarCount = 0;
  let panCount = 0;

  let redacted = input.replace(UPI_REGEX, () => {
    upiCount += 1;
    return "[REDACTED_UPI]";
  });

  redacted = redacted.replace(AADHAAR_REGEX, () => {
    aadhaarCount += 1;
    return "[REDACTED_AADHAAR]";
  });

  redacted = redacted.replace(PAN_REGEX, () => {
    panCount += 1;
    return "[REDACTED_PAN]";
  });

  redacted = redacted.replace(INDIAN_PHONE_REGEX, () => {
    phoneCount += 1;
    return "[REDACTED_PHONE]";
  });

  const matchedAttackPatterns: string[] = [];
  for (const rule of INJECTION_PATTERNS) {
    if (rule.regex.test(input)) {
      matchedAttackPatterns.push(rule.label);
    }
  }

  if (forceShieldTest && matchedAttackPatterns.length === 0) {
    matchedAttackPatterns.push("shield_probe_403");
  }

  const blocked = matchedAttackPatterns.length > 0;
  const blockReason = blocked
    ? `Blocked pre-inference by BhashaShield (${matchedAttackPatterns.join(", ")}). Zero tokens reached LLM.`
    : null;

  return {
    redactedText: redacted,
    piiDetections: {
      phone: phoneCount,
      upi: upiCount,
      aadhaar: aadhaarCount,
      pan: panCount,
      total: phoneCount + upiCount + aadhaarCount + panCount,
    },
    blocked,
    blockReason,
    matchedAttackPatterns,
  };
}
