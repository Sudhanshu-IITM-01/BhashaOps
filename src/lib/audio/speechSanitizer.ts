import type { ReplyLanguage } from "@/lib/types";

/**
 * Rewrites symbols, currency signs, and order codes into natural spoken phrasing
 * so TTS engines sound conversational rather than reading punctuation literally.
 */
export function prepareTextForNaturalSpeech(text: string, language: ReplyLanguage): string {
  const rupeeWord =
    language === "hindi" || language === "hinglish" || language === "marathi"
      ? "rupaye"
      : "rupees";

  return (
    text
      // "₹185" -> "185 rupees" / "185 rupaye"
      .replace(/₹\s*(\d+(?:\.\d+)?)/g, `$1 ${rupeeWord}`)
      // "QC-4021" -> "order 40 21" (natural grouped digit cadence)
      .replace(/\bQC-(\d{2})(\d{2})\b/gi, "Q C $1 $2")
      // Remove technical tokens like SLA if spoken awkwardly in Indic languages
      .replace(/\bSLA\b/g, "delivery time")
      // Smooth spacing
      .replace(/\s+/g, " ")
      .trim()
  );
}
