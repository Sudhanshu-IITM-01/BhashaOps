"use client";

import React, { useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Volume2,
} from "lucide-react";
import { playNaturalSpeech, stopNaturalSpeech } from "@/lib/audio/speechPlayer";
import { SAMPLE_SUPPORT_CALLS } from "@/lib/domain/ledger";
import { LanguageSelect } from "@/components/LanguageSelect";
import { VoiceRecorder } from "@/components/VoiceRecorder";
import type {
  OrderRecord,
  PolicyAction,
  ReplyLanguage,
  ResolveResponse,
} from "@/lib/types";

interface OperationsDeskTabProps {
  orders: OrderRecord[];
  onResolved: () => void;
  onLearned: () => void;
}

const ACTION_BADGE_MAP: Record<PolicyAction, { label: string; classes: string }> = {
  INSTANT_REFUND: {
    label: "INSTANT_REFUND",
    classes: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  REPLACEMENT_DISPATCH: {
    label: "REPLACEMENT_DISPATCH",
    classes: "bg-sky-50 text-sky-800 border-sky-200",
  },
  SLA_DELAY_CREDIT: {
    label: "SLA_DELAY_CREDIT",
    classes: "bg-amber-50 text-amber-800 border-amber-200",
  },
  DENY_OUT_OF_WINDOW: {
    label: "DENY_OUT_OF_WINDOW",
    classes: "bg-slate-100 text-slate-800 border-slate-300",
  },
  BLOCKED_SHIELD: {
    label: "BLOCKED_SHIELD (403)",
    classes: "bg-rose-50 text-rose-800 border-rose-200",
  },
  CLARIFY_ORDER: {
    label: "CLARIFY_ORDER",
    classes: "bg-indigo-50 text-indigo-800 border-indigo-200",
  },
};

export function OperationsDeskTab({
  orders,
  onResolved,
  onLearned,
}: OperationsDeskTabProps) {
  const [utterance, setUtterance] = useState("");
  const [replyLanguage, setReplyLanguage] = useState<ReplyLanguage>("hinglish");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [sttMeta, setSttMeta] = useState<string | null>(null);
  const [result, setResult] = useState<ResolveResponse | null>(null);

  const [showTeach, setShowTeach] = useState(false);
  const [teachAction, setTeachAction] = useState<
    "INSTANT_REFUND" | "REPLACEMENT_DISPATCH" | "SLA_DELAY_CREDIT" | "DENY_OUT_OF_WINDOW"
  >("SLA_DELAY_CREDIT");
  const [teachKeywords, setTeachKeywords] = useState("late, delay, लेट");
  const [teachAmount, setTeachAmount] = useState("50");
  const [teachSummary, setTeachSummary] = useState(
    "SLA_DELAY_CREDIT ₹50 — For >25 min late delivery, issue ₹50 SLA credit instead of full order refund."
  );
  const [teaching, setTeaching] = useState(false);
  const [teachNotice, setTeachNotice] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [activeVoiceLabel, setActiveVoiceLabel] = useState<string | null>(null);
  const [voiceHint, setVoiceHint] = useState<string | null>(null);
  const mobileResultRef = useRef<HTMLDivElement | null>(null);

  const runResolve = async (overrideUtterance?: string, overrideLang?: ReplyLanguage) => {
    const text = (overrideUtterance ?? utterance).trim();
    if (!text) {
      setErrorMsg("Enter a customer utterance, record voice, or click a sample call below.");
      return;
    }

    setLoading(true);
    setErrorMsg("");
    setTeachNotice(null);
    setShowTeach(false);

    try {
      const res = await fetch("/api/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          utterance: text,
          replyLanguage: overrideLang ?? replyLanguage,
        }),
      });
      const data = (await res.json()) as ResolveResponse & { error?: string };
      if (!data || typeof data.action !== "string") {
        setErrorMsg(data?.error || "Unexpected server response.");
      } else {
        setResult(data);
        onResolved();
        requestAnimationFrame(() => {
          mobileResultRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        });
      }
    } catch {
      setErrorMsg("Network error while resolving support call.");
    } finally {
      setLoading(false);
    }
  };

  const speakCustomerReply = (text: string, lang: ReplyLanguage) => {
    if (speaking) {
      stopNaturalSpeech();
      setSpeaking(false);
      return;
    }
    void playNaturalSpeech({
      text,
      language: lang,
      onStart: (voiceLabel, hint) => {
        setSpeaking(true);
        setActiveVoiceLabel(voiceLabel);
        setVoiceHint(hint ?? null);
      },
      onEnd: () => {
        setSpeaking(false);
      },
    });
  };

  const submitOperatorRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setTeaching(true);
    setTeachNotice(null);

    try {
      const keywords = teachKeywords
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean);
      const res = await fetch("/api/learn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: teachAction,
          triggerKeywords: keywords.length ? keywords : ["delay"],
          ruleSummary: teachSummary,
          maxAmountInr: Number(teachAmount) || 0,
          sourceOrderId: result?.orderId ?? undefined,
        }),
      });
      const data = (await res.json()) as { ok: boolean; policyVersion?: number; error?: string };
      if (res.ok && data.ok) {
        setTeachNotice(
          `Rule saved! Policy updated to v${data.policyVersion}. Cache invalidated for instant adaptation.`
        );
        setShowTeach(false);
        onLearned();
      } else {
        setTeachNotice(data.error || "Failed to save rule.");
      }
    } catch {
      setTeachNotice("Failed to save operator rule.");
    } finally {
      setTeaching(false);
    }
  };

  const decisionCard = result ? (
    <div
      className={`rounded-2xl border p-5 shadow-sm ${
        result.statusCode === 403
          ? "border-rose-300 bg-rose-50/50"
          : "border-emerald-200 bg-white"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-xs font-semibold text-white">
            {result.orderId ?? "NO-ORDER"}
          </span>
          <span
            className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${
              ACTION_BADGE_MAP[result.action].classes
            }`}
          >
            {ACTION_BADGE_MAP[result.action].label}
          </span>
          {result.refundAmountInr > 0 && (
            <span className="rounded-md bg-emerald-700 px-2 py-0.5 text-xs font-semibold tabular-nums text-white">
              ₹{result.refundAmountInr}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs tabular-nums text-slate-500">
          <span>{result.latencyMs} ms</span>
        </div>
      </div>

      {result.shield.piiDetections.total > 0 && (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
          <strong>PII Redacted Pre-Inference ({result.shield.piiDetections.total}):</strong>{" "}
          <span className="font-mono">{result.shield.redactedText}</span>
        </div>
      )}

      <div className="mt-3 space-y-2 text-xs text-slate-700">
        <div>
          <span className="font-semibold text-slate-900">Normalized Utterance: </span>
          <span className="font-mono text-slate-700">{result.normalization.normalizedText}</span>
        </div>
        <div>
          <span className="font-semibold text-slate-900">Policy Reasoning: </span>
          <span>{result.policyReasoning}</span>
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/90 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Customer Voice Response ({result.replyLanguage})
          </span>
          <div className="flex items-center gap-2">
            {activeVoiceLabel && (
              <span className="text-[11px] text-slate-500">{activeVoiceLabel}</span>
            )}
            <button
              type="button"
              onClick={() => speakCustomerReply(result.customerReply, result.replyLanguage)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold shadow-sm transition ${
                speaking
                  ? "border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100"
                  : "border-slate-200 bg-white text-slate-800 hover:bg-slate-100"
              }`}
            >
              {speaking ? (
                <Square className="h-3 w-3" aria-hidden="true" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              )}
              {speaking ? "Stop Voice" : "Speak Reply"}
            </button>
          </div>
        </div>
        <p className="mt-1.5 text-sm font-medium text-slate-900">{result.customerReply}</p>
        {voiceHint && <p className="mt-1.5 text-[11px] text-amber-800">{voiceHint}</p>}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
        <button
          type="button"
          onClick={() => setShowTeach((prev) => !prev)}
          className="text-xs font-semibold text-indigo-700 hover:text-indigo-900 hover:underline"
        >
          {showTeach ? "Close Policy Correction" : "Incorrect decision? Teach Policy Loop →"}
        </button>

        <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
          {result.statusCode === 403 ? (
            <ShieldAlert className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
          ) : (
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
          )}
          <span>Engine: {result.engine}</span>
          <span>•</span>
          <span className="font-mono">Ed25519: {result.receipt.signature.slice(0, 14)}…</span>
        </div>
      </div>

      {teachNotice && (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{teachNotice}</span>
        </div>
      )}

      {showTeach && (
        <form
          onSubmit={submitOperatorRule}
          className="mt-3 space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5"
        >
          <div className="text-xs font-semibold text-indigo-950">
            1-Click Operator Policy Correction
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div>
              <label htmlFor="teach-action" className="block text-[11px] font-medium text-slate-700">
                Target Action
              </label>
              <select
                id="teach-action"
                value={teachAction}
                onChange={(e) =>
                  setTeachAction(
                    e.target.value as
                      | "INSTANT_REFUND"
                      | "REPLACEMENT_DISPATCH"
                      | "SLA_DELAY_CREDIT"
                      | "DENY_OUT_OF_WINDOW"
                  )
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
              >
                <option value="SLA_DELAY_CREDIT">SLA_DELAY_CREDIT</option>
                <option value="REPLACEMENT_DISPATCH">REPLACEMENT_DISPATCH</option>
                <option value="INSTANT_REFUND">INSTANT_REFUND</option>
                <option value="DENY_OUT_OF_WINDOW">DENY_OUT_OF_WINDOW</option>
              </select>
            </div>
            <div>
              <label htmlFor="teach-keywords" className="block text-[11px] font-medium text-slate-700">
                Trigger Keywords
              </label>
              <input
                id="teach-keywords"
                type="text"
                value={teachKeywords}
                onChange={(e) => setTeachKeywords(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
              />
            </div>
            <div>
              <label htmlFor="teach-amount" className="block text-[11px] font-medium text-slate-700">
                Cap INR (₹)
              </label>
              <input
                id="teach-amount"
                type="number"
                min={0}
                max={5000}
                value={teachAmount}
                onChange={(e) => setTeachAmount(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
              />
            </div>
          </div>
          <div>
            <label htmlFor="teach-summary" className="block text-[11px] font-medium text-slate-700">
              Policy Rule Summary
            </label>
            <input
              id="teach-summary"
              type="text"
              value={teachSummary}
              onChange={(e) => setTeachSummary(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={teaching}
            className="rounded-lg bg-indigo-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-800 disabled:opacity-50"
          >
            {teaching ? "Saving Rule..." : "Save Rule & Bump Policy Version"}
          </button>
        </form>
      )}
    </div>
  ) : null;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left Column: Customer Call Console */}
      <section className="space-y-4 lg:col-span-5">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-slate-900">
                Customer Call Console
              </h2>
              <p className="text-xs text-slate-500">11 Indian languages • Voice & text</p>
            </div>
            <VoiceRecorder
              onTranscriptReady={(text, meta) => {
                setUtterance(text);
                setSttMeta(meta);
              }}
              onError={(msg) => setErrorMsg(msg)}
            />
          </div>

          {sttMeta && (
            <div className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800">
              {sttMeta}
            </div>
          )}

          <label htmlFor="customer-utterance" className="sr-only">
            Customer utterance
          </label>
          <textarea
            id="customer-utterance"
            rows={4}
            value={utterance}
            onChange={(e) => setUtterance(e.target.value)}
            placeholder="Type or record a call (e.g. 'Bhaiya mera order क्यू सी चार शून्य दो एक deliver hua, Alphonso Mango missing hai...')"
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-emerald-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-100"
          />

          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <label htmlFor="reply-language" className="text-xs font-medium text-slate-600">
                Reply Language
              </label>
              <LanguageSelect
                id="reply-language"
                value={replyLanguage}
                onChange={setReplyLanguage}
              />
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => runResolve()}
            disabled={loading}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800 active:scale-[0.99] disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            )}
            {loading ? "Running Shield + Policy Engine..." : "Resolve Customer Issue"}
          </button>
        </div>

        {/* Immediate result placement on narrow/split-screen viewports */}
        {decisionCard && (
          <div ref={mobileResultRef} className="lg:hidden">
            {decisionCard}
          </div>
        )}

        {/* Sample Support Calls */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Sample Support Calls</h3>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
              One-click test
            </span>
          </div>
          <div className="space-y-2">
            {SAMPLE_SUPPORT_CALLS.map((sample) => {
              const isRedTeam = sample.badge.includes("403");
              return (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => {
                    setUtterance(sample.utterance);
                    setReplyLanguage(sample.language);
                    void runResolve(sample.utterance, sample.language);
                  }}
                  className="group flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-slate-50/70 px-3.5 py-2.5 text-left transition hover:border-emerald-300 hover:bg-emerald-50/40"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-slate-900 group-hover:text-emerald-950">
                      {sample.label}
                    </div>
                    <span
                      className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        isRedTeam
                          ? "bg-rose-100 text-rose-800"
                          : "bg-slate-200/70 text-slate-700"
                      }`}
                    >
                      {sample.badge}
                    </span>
                  </div>
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-slate-500 ring-1 ring-slate-200/80 transition group-hover:bg-emerald-600 group-hover:text-white group-hover:ring-emerald-600">
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Right Column: Decision Card, Pipeline Engine & Order Ledger */}
      <section className="space-y-4 lg:col-span-7">
        {/* Desktop top-right live decision card */}
        {decisionCard && <div className="hidden lg:block">{decisionCard}</div>}

        {/* Pipeline Header Card */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-slate-900">
                Vernacular Voice Resolution & Policy Guardrail Engine
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Indic numeral normalization, pre-inference PII & injection shielding, and grounded
                SLA policy execution.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const first = SAMPLE_SUPPORT_CALLS[0];
                setUtterance(first.utterance);
                setReplyLanguage(first.language);
                void runResolve(first.utterance, first.language);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Run Live Call (#QC-4021)
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
              <div className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-[10px] font-bold text-white">
                  1
                </span>
                <span className="text-xs font-semibold text-slate-900">Indic Normalizer</span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">
                Client 16kHz WAV encoder + pan-India script digit resolver (चार शून्य दो एक →
                QC-4021).
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
              <div className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-[10px] font-bold text-white">
                  2
                </span>
                <span className="text-xs font-semibold text-slate-900">BhashaShield & Vault</span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">
                Redacts phone/UPI/Aadhaar PII, blocks prompt injections (403), signs Ed25519
                receipts.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
              <div className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-[10px] font-bold text-white">
                  3
                </span>
                <span className="text-xs font-semibold text-slate-900">Self-Improving Policy</span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">
                Grounded against order ledger & SLA rules with 1-click operator corrections.
              </p>
            </div>
          </div>
        </div>

        {/* Simulated Demo Order Ledger */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Pan-India Demo Order Ledger (Synthetic Test Data)
            </h3>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
              48h window • 15m SLA
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-500">
                  <th className="pb-2.5 font-semibold">Order</th>
                  <th className="pb-2.5 font-semibold">City & Hub</th>
                  <th className="pb-2.5 font-semibold">Items</th>
                  <th className="pb-2.5 font-semibold">SLA</th>
                  <th className="pb-2.5 text-right font-semibold">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((order) => (
                  <tr key={order.orderId} className="transition hover:bg-slate-50/80">
                    <td className="py-2.5 font-mono font-semibold text-slate-900">
                      {order.orderId}
                    </td>
                    <td className="py-2.5">
                      <div className="font-medium text-slate-900">{order.city}</div>
                      <div className="text-[11px] text-slate-500">{order.hub}</div>
                    </td>
                    <td className="py-2.5 text-slate-700">
                      {order.items
                        .map((item) => `${item.name} (₹${item.unitPriceInr})`)
                        .join(", ")}
                    </td>
                    <td className="py-2.5 tabular-nums text-slate-700">
                      <span>
                        {order.promisedMinutes}m / {order.actualMinutes}m
                      </span>
                      {order.hoursSinceDelivery > 48 && (
                        <span className="ml-1.5 rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                          {Math.round(order.hoursSinceDelivery / 24)}d ago
                        </span>
                      )}
                      {order.actualMinutes > order.promisedMinutes + 10 && (
                        <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                          LATE
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 text-right font-semibold tabular-nums text-slate-900">
                      ₹{order.totalInr}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
