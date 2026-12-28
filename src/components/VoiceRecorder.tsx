"use client";

import React, { useRef, useState } from "react";
import { Mic, Square, Loader2 } from "lucide-react";
import { encodeBlobToWav16kMono } from "@/lib/audio/wavEncoder";

interface VoiceRecorderProps {
  onTranscriptReady: (transcript: string, meta: string) => void;
  onError: (message: string) => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result;
      if (typeof result !== "string") {
        reject(new Error("Failed to read audio buffer"));
        return;
      }
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error("FileReader error"));
    reader.readAsDataURL(blob);
  });
}

export function VoiceRecorder({ onTranscriptReady, onError }: VoiceRecorderProps) {
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [audioInfo, setAudioInfo] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const speechRef = useRef<SpeechRecognitionInstance | null>(null);
  const browserTranscriptRef = useRef<string>("");

  const startRecording = async () => {
    onError("");
    setAudioInfo(null);
    browserTranscriptRef.current = "";

    if (!navigator.mediaDevices?.getUserMedia) {
      onError("Microphone capture requires a modern browser over HTTPS or localhost.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (speechRef.current) {
          try {
            speechRef.current.stop();
          } catch {
            // ignore
          }
        }

        const rawBlob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        setProcessing(true);
        try {
          const encoded = await encodeBlobToWav16kMono(rawBlob);
          const wavKb = (encoded.byteLength / 1024).toFixed(1);
          setAudioInfo(`16 kHz mono WAV • ${wavKb} KB • ${encoded.durationMs} ms`);

          const base64 = await blobToBase64(encoded.wavBlob);
          const res = await fetch("/api/speech/transcribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              audioBase64: base64,
              mimeType: "audio/wav",
              languageHint: "hinglish-odia-hindi",
              fallbackTranscript: browserTranscriptRef.current,
            }),
          });
          const data = (await res.json()) as {
            ok: boolean;
            transcript?: string;
            engine?: string;
            error?: string;
          };
          if (!res.ok || !data.ok || !data.transcript) {
            onError(
              data.error ||
                "Could not transcribe audio. Set GEMINI_API_KEY in .env.local or use Chrome Web Speech."
            );
          } else {
            onTranscriptReady(
              data.transcript,
              `WAV encoded (${wavKb} KB @ 16kHz) • STT: ${data.engine}`
            );
          }
        } catch (err) {
          onError(err instanceof Error ? err.message : "Audio encoding failed.");
        } finally {
          setProcessing(false);
        }
      };

      // Optional browser SpeechRecognition side-channel for zero-key environments
      const SpeechCtor =
        (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionInstance })
          .SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionInstance })
          .webkitSpeechRecognition;
      if (SpeechCtor) {
        try {
          const rec = new SpeechCtor();
          rec.lang = "hi-IN";
          rec.continuous = true;
          rec.interimResults = false;
          rec.onresult = (ev) => {
            const parts: string[] = [];
            for (let i = 0; i < ev.results.length; i += 1) {
              const item = ev.results[i]?.[0]?.transcript;
              if (item) parts.push(item);
            }
            browserTranscriptRef.current = parts.join(" ").trim();
          };
          rec.onerror = () => {};
          rec.start();
          speechRef.current = rec;
        } catch {
          // ignore if unavailable
        }
      }

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      onError("Microphone permission denied or unavailable.");
    }
  };

  const stopRecording = () => {
    setRecording(false);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {!recording ? (
        <button
          type="button"
          onClick={startRecording}
          disabled={processing}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-50"
        >
          {processing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Mic className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {processing ? "Encoding 16kHz WAV..." : "Record Voice"}
        </button>
      ) : (
        <button
          type="button"
          onClick={stopRecording}
          className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-rose-700"
        >
          <Square className="h-3.5 w-3.5" aria-hidden="true" />
          Stop Recording
        </button>
      )}
      {audioInfo && <span className="text-xs font-medium text-slate-600">{audioInfo}</span>}
    </div>
  );
}
