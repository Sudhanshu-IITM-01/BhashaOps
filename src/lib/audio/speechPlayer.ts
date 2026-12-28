import { SUPPORTED_LANGUAGES } from "@/lib/domain/normalizer";
import { prepareTextForNaturalSpeech } from "@/lib/audio/speechSanitizer";
import type { ReplyLanguage } from "@/lib/types";

let activeAudio: HTMLAudioElement | null = null;

function pickBestBrowserVoice(locale: string): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  const langPrefix = locale.split("-")[0]?.toLowerCase() ?? "en";

  const scoreVoice = (v: SpeechSynthesisVoice): number => {
    const name = v.name.toLowerCase();
    const vLang = v.lang.toLowerCase();
    let score = 0;

    if (vLang === locale.toLowerCase()) score += 100;
    else if (vLang.startsWith(`${langPrefix}-`)) score += 70;
    else if (vLang === "en-in") score += 35;
    else if (vLang.startsWith("en-")) score += 10;

    // Strongly prefer neural / natural / Google voices over robotic legacy desktop SAPI voices
    if (name.includes("natural")) score += 80;
    if (name.includes("online")) score += 50;
    if (name.includes("google")) score += 45;
    if (name.includes("neural")) score += 40;
    if (name.includes("swara") || name.includes("neerja") || name.includes("prabhat")) score += 25;
    if (name.includes("desktop") || name.includes("espeak")) score -= 30;

    return score;
  };

  const ranked = [...voices].sort((a, b) => scoreVoice(b) - scoreVoice(a));
  return ranked[0] ?? null;
}

export function stopNaturalSpeech(): void {
  if (activeAudio) {
    activeAudio.pause();
    activeAudio = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

export async function playNaturalSpeech(params: {
  text: string;
  language: ReplyLanguage;
  onStart?: (voiceLabel: string, hint?: string) => void;
  onEnd?: () => void;
}): Promise<void> {
  stopNaturalSpeech();

  const spokenText = prepareTextForNaturalSpeech(params.text, params.language);
  const locale =
    SUPPORTED_LANGUAGES.find((entry) => entry.value === params.language)?.speechLocale ?? "en-IN";

  let speechHint: string | undefined;

  // 1. Try cloud neural TTS endpoint first (Sarvam Indian Neural, OpenAI tts-1, or Groq Orpheus)
  try {
    const res = await fetch("/api/speech/speak", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: spokenText, language: params.language }),
    });
    if (res.ok && res.headers.get("content-type")?.includes("audio/")) {
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      activeAudio = audio;
      const engineHeader = res.headers.get("X-TTS-Engine") || "Cloud Neural Voice";
      params.onStart?.(engineHeader);
      audio.onended = () => {
        URL.revokeObjectURL(url);
        if (activeAudio === audio) activeAudio = null;
        params.onEnd?.();
      };
      audio.onerror = () => {
        URL.revokeObjectURL(url);
        if (activeAudio === audio) activeAudio = null;
        params.onEnd?.();
      };
      await audio.play();
      return;
    }
    if (res.ok && res.headers.get("content-type")?.includes("application/json")) {
      const info = (await res.json()) as { reason?: string };
      if (info.reason === "groq_terms_required") {
        speechHint =
          "Using browser fallback voice. Accept Groq Orpheus terms once in Groq Console for neural speech.";
      }
    }
  } catch {
    // Fall back gracefully to ranked browser neural voices
  }

  // 2. Ranked Browser Neural Voice (Microsoft Natural / Google Voices)
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    params.onEnd?.();
    return;
  }

  const speakWithVoices = () => {
    const msg = new SpeechSynthesisUtterance(spokenText);
    const bestVoice = pickBestBrowserVoice(locale);
    if (bestVoice) {
      msg.voice = bestVoice;
      msg.lang = bestVoice.lang;
    } else {
      msg.lang = locale;
    }
    msg.rate = 0.98;
    msg.pitch = 1.02;

    msg.onend = () => params.onEnd?.();
    msg.onerror = () => params.onEnd?.();

    const voiceName = bestVoice ? bestVoice.name : `Browser (${locale})`;
    if (!speechHint && voiceName.toLowerCase().includes("david")) {
      speechHint =
        "Browser only has robotic Microsoft David installed. Open in Microsoft Edge for free Natural Indian voices, or enable Groq Orpheus / SARVAM_API_KEY.";
    }
    params.onStart?.(voiceName, speechHint);
    window.speechSynthesis.speak(msg);
  };

  if (window.speechSynthesis.getVoices().length === 0) {
    const once = () => {
      window.speechSynthesis.removeEventListener("voiceschanged", once);
      speakWithVoices();
    };
    window.speechSynthesis.addEventListener("voiceschanged", once);
    setTimeout(() => {
      window.speechSynthesis.removeEventListener("voiceschanged", once);
      speakWithVoices();
    }, 250);
  } else {
    speakWithVoices();
  }
}
