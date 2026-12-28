import type { NormalizationResult, ReplyLanguage } from "@/lib/types";

export interface LanguageOption {
  value: ReplyLanguage;
  label: string;
  speechLocale: string;
  promptInstruction: string;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  {
    value: "hinglish",
    label: "Hindi / Hinglish",
    speechLocale: "hi-IN",
    promptInstruction: "Reply in natural, warm Hinglish (Romanized Hindi + English).",
  },
  {
    value: "hindi",
    label: "Hindi (हिन्दी)",
    speechLocale: "hi-IN",
    promptInstruction: "Reply in natural, polite Devanagari Hindi (with ₹ amount).",
  },
  {
    value: "english",
    label: "Indian English",
    speechLocale: "en-IN",
    promptInstruction: "Reply in clear, empathetic Indian English.",
  },
  {
    value: "tamil",
    label: "Tamil / Tanglish (தமிழ்)",
    speechLocale: "ta-IN",
    promptInstruction: "Reply in natural, polite Tamil-English mix (Tanglish or Tamil).",
  },
  {
    value: "telugu",
    label: "Telugu / Tenglish (తెలుగు)",
    speechLocale: "te-IN",
    promptInstruction: "Reply in natural, polite Telugu-English mix (Tenglish or Telugu).",
  },
  {
    value: "kannada",
    label: "Kannada / Kanglish (ಕನ್ನಡ)",
    speechLocale: "kn-IN",
    promptInstruction: "Reply in natural, polite Kannada-English mix (Kanglish or Kannada).",
  },
  {
    value: "bengali",
    label: "Bengali / Banglish (বাংলা)",
    speechLocale: "bn-IN",
    promptInstruction: "Reply in natural, polite Bengali-English mix (Banglish or Bengali).",
  },
  {
    value: "marathi",
    label: "Marathi (मराठी)",
    speechLocale: "mr-IN",
    promptInstruction: "Reply in natural, polite Marathi (with ₹ amount).",
  },
  {
    value: "gujarati",
    label: "Gujarati (ગુજરાતી)",
    speechLocale: "gu-IN",
    promptInstruction: "Reply in natural, polite Gujarati or Gujarati-English mix.",
  },
  {
    value: "malayalam",
    label: "Malayalam / Manglish (മലയാളം)",
    speechLocale: "ml-IN",
    promptInstruction: "Reply in natural, polite Malayalam-English mix (Manglish).",
  },
  {
    value: "odia",
    label: "Odia / Odia-Mix (ଓଡ଼ିଆ)",
    speechLocale: "or-IN",
    promptInstruction: "Reply in natural, polite Odia-English mix.",
  },
];

// Unicode numeral blocks across major Indian scripts -> ASCII 0-9
const INDIC_DIGIT_RANGES: Array<[number, string]> = [
  [0x0966, "Devanagari"], // Hindi, Marathi
  [0x09e6, "Bengali"],
  [0x0a66, "Gurmukhi"], // Punjabi
  [0x0ae6, "Gujarati"],
  [0x0b66, "Odia"],
  [0x0be6, "Tamil"],
  [0x0c66, "Telugu"],
  [0x0ce6, "Kannada"],
  [0x0d66, "Malayalam"],
];

const INDIC_DIGIT_MAP: Record<string, string> = {};
for (const [startCode] of INDIC_DIGIT_RANGES) {
  for (let d = 0; d <= 9; d += 1) {
    INDIC_DIGIT_MAP[String.fromCodePoint(startCode + d)] = String(d);
  }
}

const SPOKEN_DIGIT_WORDS: Record<string, string> = {
  // English / Hindi / Marathi / Bengali / Gujarati / Odia Romanized
  zero: "0",
  oh: "0",
  shunya: "0",
  sunya: "0",
  shunno: "0",
  sonne: "0",
  sunna: "0",
  poojyam: "0",
  one: "1",
  ek: "1",
  eka: "1",
  onnu: "1",
  ondu: "1",
  okati: "1",
  two: "2",
  do: "2",
  don: "2",
  be: "2",
  dui: "2",
  rendu: "2",
  eradu: "2",
  randu: "2",
  three: "3",
  teen: "3",
  tin: "3",
  tran: "3",
  tini: "3",
  moonu: "3",
  moodu: "3",
  mooru: "3",
  moonnu: "3",
  four: "4",
  char: "4",
  chaar: "4",
  chari: "4",
  naalu: "4",
  naalugu: "4",
  nalku: "4",
  five: "5",
  panch: "5",
  paanch: "5",
  pancha: "5",
  anju: "5",
  aidu: "5",
  six: "6",
  chhe: "6",
  che: "6",
  chha: "6",
  chhoy: "6",
  saha: "6",
  aaru: "6",
  seven: "7",
  saat: "7",
  sat: "7",
  saata: "7",
  ezhu: "7",
  edu: "7",
  elu: "7",
  eight: "8",
  aath: "8",
  ath: "8",
  aat: "8",
  ettu: "8",
  enimidi: "8",
  entu: "8",
  nine: "9",
  nau: "9",
  no: "9",
  noy: "9",
  nav: "9",
  ombattu: "9",
  onpathu: "9",
  tommidi: "9",
  // Devanagari (Hindi / Marathi)
  "शून्य": "0",
  "सिफर": "0",
  "एक": "1",
  "दो": "2",
  "दोन": "2",
  "तीन": "3",
  "चार": "4",
  "पांच": "5",
  "पाँच": "5",
  "छह": "6",
  "छः": "6",
  "सहा": "6",
  "सात": "7",
  "आठ": "8",
  "नौ": "9",
  "नऊ": "9",
  // Bengali
  "শূন্য": "0",
  "এক": "1",
  "দুই": "2",
  "তিন": "3",
  "চার": "4",
  "পাঁচ": "5",
  "ছয়": "6",
  "সাত": "7",
  "আট": "8",
  "নয়": "9",
  // Tamil
  "பூஜ்ஜியம்": "0",
  "ஒன்று": "1",
  "இரண்டு": "2",
  "மூன்று": "3",
  "நான்கு": "4",
  "ஐந்து": "5",
  "ஆறு": "6",
  "ஏழு": "7",
  "எட்டு": "8",
  "ஒன்பது": "9",
  // Telugu
  "సున్నా": "0",
  "ఒకటి": "1",
  "రెండు": "2",
  "మూడు": "3",
  "నాలుగు": "4",
  "ఐదు": "5",
  "ఆరు": "6",
  "ఏడు": "7",
  "ఎనిమిది": "8",
  "తొమ్మిది": "9",
  // Kannada
  "ಸೊನ್ನೆ": "0",
  "ಒಂದು": "1",
  "ಎರಡು": "2",
  "ಮೂರು": "3",
  "ನಾಲ್ಕು": "4",
  "ಐದು": "5",
  "ಆರು": "6",
  "ಏಳು": "7",
  "ಎಂಟು": "8",
  "ಒಂಬತ್ತು": "9",
  // Gujarati
  "શૂન્ય": "0",
  "એક": "1",
  "બે": "2",
  "ત્રણ": "3",
  "ચાર": "4",
  "પાંચ": "5",
  "છ": "6",
  "સાત": "7",
  "આઠ": "8",
  "નવ": "9",
  // Malayalam
  "പൂജ്യം": "0",
  "ഒന്ന്": "1",
  "രണ്ട്": "2",
  "മൂന്ന്": "3",
  "നാല്": "4",
  "അഞ്ച്": "5",
  "ആറ്": "6",
  "ഏഴ്": "7",
  "എട്ട്": "8",
  "ഒമ്പത്": "9",
  // Odia
  "ଶୂନ୍ୟ": "0",
  "ଏକ": "1",
  "ଦୁଇ": "2",
  "ତିନି": "3",
  "ଚାରି": "4",
  "ପାଞ୍ଚ": "5",
  "ଛଅ": "6",
  "ସାତ": "7",
  "ଆଠ": "8",
  "ନଅ": "9",
};

const PREFIX_PATTERNS: Array<[RegExp, string]> = [
  [/क्यू\s*सी/gu, "QC"],
  [/क्यूसी/gu, "QC"],
  [/କ୍ୟୁ\s*ସି/gu, "QC"],
  [/கியூ\s*சி/gu, "QC"],
  [/క్యూ\s*సి/gu, "QC"],
  [/ಕ್ಯೂ\s*ಸಿ/gu, "QC"],
  [/কিউ\s*সি/gu, "QC"],
  [/ક્યુ\s*સી/gu, "QC"],
  [/ക്യൂ\s*സി/gu, "QC"],
  [/\bq\s*[\.\-]?\s*c\b/gi, "QC"],
];

export function replaceIndicDigits(input: string): string {
  return Array.from(input)
    .map((ch) => INDIC_DIGIT_MAP[ch] ?? ch)
    .join("");
}

export function detectLanguageHint(text: string): ReplyLanguage {
  if (/[\u0B80-\u0BFF]/.test(text) || /\b(anna|thambi|illa|varala|pochu|konjam)\b/i.test(text)) {
    return "tamil";
  }
  if (/[\u0C00-\u0C7F]/.test(text) || /\b(anna|andi|ledhu|rale|poyindi|ippudu)\b/i.test(text)) {
    return "telugu";
  }
  if (/[\u0C80-\u0CFF]/.test(text) || /\b(guru|illa|bandilla|odidu|kodi|beeku)\b/i.test(text)) {
    return "kannada";
  }
  if (/[\u0980-\u09FF]/.test(text) || /\b(dada|bhai|ashche|nei|bhenge|geche|korun)\b/i.test(text)) {
    return "bengali";
  }
  if (/[\u0A80-\u0AFF]/.test(text) || /\b(kem|nathi|aavyu|tuti|gayelu|aapo)\b/i.test(text)) {
    return "gujarati";
  }
  if (/[\u0D00-\u0D7F]/.test(text) || /\b(cheta|illa|vannilla|potti|tharu)\b/i.test(text)) {
    return "malayalam";
  }
  if (/[\u0B00-\u0B7F]/.test(text) || /\b(bhaina|phutigala|tike|pathantu)\b/i.test(text)) {
    return "odia";
  }
  if (/\b(mala|aali|nahi\s+aali|dya|krpaya|majhya)\b/i.test(text)) {
    return "marathi";
  }
  if (/[\u0900-\u097F]/.test(text)) {
    return /\b(माझ्या|आली|नाही\s+आली|कृपया|द्या)\b/.test(text) ? "marathi" : "hindi";
  }
  if (
    /\b(bhaiya|bhai|mera|meri|kar|kardo|karo|nahi|nhi|hua|toot|gaya|late|aaya|jaldi|chahiye|refund\s+kar\s+do)\b/i.test(
      text
    )
  ) {
    return "hinglish";
  }
  return "english";
}

/**
 * Normalizes pan-India script digits and spoken digit words into canonical QC-XXXX order IDs.
 */
export function normalizeIndicUtterance(rawText: string): NormalizationResult {
  const numeralMatches: string[] = [];
  let text = replaceIndicDigits(rawText.trim());

  for (const [pattern, replacement] of PREFIX_PATTERNS) {
    text = text.replace(pattern, () => {
      numeralMatches.push("QC_PREFIX");
      return replacement;
    });
  }

  const tokens = text.split(/\s+/);
  const convertedTokens: string[] = [];
  let digitRun: string[] = [];
  let digitRunWordsOriginal: string[] = [];

  const flushDigitRun = () => {
    if (digitRun.length >= 3) {
      const joined = digitRun.join("");
      numeralMatches.push(`SPOKEN_DIGITS:${joined}`);
      convertedTokens.push(joined);
    } else if (digitRun.length > 0) {
      convertedTokens.push(...digitRun.map((_, idx) => digitRunWordsOriginal[idx] ?? digitRun[idx]));
    }
    digitRun = [];
    digitRunWordsOriginal = [];
  };

  for (const token of tokens) {
    const cleaned = token.replace(/[.,!?।\-_:;#]/g, "").toLowerCase();
    const mapped = SPOKEN_DIGIT_WORDS[cleaned];
    if (mapped !== undefined) {
      digitRun.push(mapped);
      digitRunWordsOriginal.push(token);
      if (digitRun.length === 4) {
        const joined = digitRun.join("");
        numeralMatches.push(`SPOKEN_DIGITS:${joined}`);
        convertedTokens.push(joined);
        digitRun = [];
        digitRunWordsOriginal = [];
      }
    } else {
      flushDigitRun();
      convertedTokens.push(token);
    }
  }
  flushDigitRun();

  const normalizedText = convertedTokens
    .join(" ")
    .replace(/\bQC\s*[-–—:]?\s*(\d{4})\b/gi, (_, digits: string) => {
      numeralMatches.push(`QC-${digits}`);
      return `QC-${digits}`;
    });

  const explicitMatch = normalizedText.match(/\bQC-(\d{4})\b/i);
  let detectedOrderId: string | null = explicitMatch ? `QC-${explicitMatch[1]}` : null;

  if (!detectedOrderId) {
    const contextualMatch = normalizedText.match(
      /(?:order|ऑर्डर|ଆର୍ଡର|ஆர்டர்|ఆర్డర్|ಆರ್ಡರ್|অর্ডার|ઓર્ડર|ഓർഡർ|id|#)\s*[:#-]?\s*(\d{4})\b/i
    );
    if (contextualMatch) {
      detectedOrderId = `QC-${contextualMatch[1]}`;
      numeralMatches.push(`CONTEXT_ID:${detectedOrderId}`);
    }
  }

  return {
    rawText,
    normalizedText,
    detectedOrderId,
    detectedLanguage: detectLanguageHint(rawText),
    numeralMatches,
  };
}
