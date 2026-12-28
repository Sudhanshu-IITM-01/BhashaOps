"use client";

import React, { useState } from "react";
import { CheckCircle2, Loader2, Play, Sparkles, XCircle } from "lucide-react";
import type { EvalRunRecord, EvalScenario, LearnedRule } from "@/lib/types";

interface EvalAdaptationTabProps {
  evalRuns: EvalRunRecord[];
  learnedRules: LearnedRule[];
  scenarios: EvalScenario[];
  policyVersion: number;
  onRefresh: () => void;
}

export function EvalAdaptationTab({
  evalRuns,
  learnedRules,
  scenarios,
  policyVersion,
  onRefresh,
}: EvalAdaptationTabProps) {
  const [running, setRunning] = useState(false);
  const [inventing, setInventing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const latestRun = evalRuns[0] ?? null;

  const handleRunBenchmark = async () => {
    setRunning(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/eval/run", { method: "POST" });
      if (res.ok) {
        onRefresh();
        setStatusMsg("Live benchmark completed across all active evaluation scenarios.");
      }
    } finally {
      setRunning(false);
    }
  };

  const handleInventRows = async () => {
    setInventing(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/eval/invent", { method: "POST" });
      const data = (await res.json()) as { ok: boolean; addedCount?: number; source?: string };
      if (res.ok && data.ok) {
        onRefresh();
        setStatusMsg(
          `Added ${data.addedCount} synthetic Indic evaluation rows (${data.source}). Run benchmark to test them!`
        );
      }
    } finally {
      setInventing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Policy Accuracy Benchmark */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-slate-900">
              Policy Accuracy Benchmark
            </h2>
            <p className="text-xs text-slate-600">
              Live comparison between an ungrounded LLM baseline vs. BhashaOps Grounded Policy
              Stack across {scenarios.length} multilingual & adversarial scenarios.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleInventRows}
              disabled={inventing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-60"
            >
              {inventing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {inventing ? "Generating..." : "Invent 5 Indic Rows"}
            </button>
            <button
              type="button"
              onClick={handleRunBenchmark}
              disabled={running}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-60"
            >
              {running ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {running ? "Running Benchmark..." : "Run Live Benchmark"}
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="text-xs text-slate-600">Baseline</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-slate-800">
              {latestRun ? `${latestRun.baselineAccuracyPct}%` : "—"}
            </div>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5">
            <div className="text-xs text-emerald-800">Grounded Stack</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-800">
              {latestRun ? `${latestRun.stackAccuracyPct}%` : "—"}
            </div>
          </div>
          <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3.5">
            <div className="text-xs text-indigo-800">Accuracy Lift</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-indigo-800">
              {latestRun ? `+${latestRun.accuracyLiftPct}%` : "—"}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="text-xs text-slate-600">Learned Rules</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
              {learnedRules.length}
            </div>
          </div>
        </div>

        {latestRun && (
          <div className="mt-4 space-y-2.5">
            <div>
              <div className="mb-1 flex justify-between text-xs text-slate-600">
                <span>Ungrounded Baseline</span>
                <span className="tabular-nums">{latestRun.baselineAccuracyPct}%</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-slate-500 transition-all"
                  style={{ width: `${latestRun.baselineAccuracyPct}%` }}
                />
              </div>
            </div>
            <div>
              <div className="mb-1 flex justify-between text-xs font-medium text-emerald-800">
                <span>BhashaOps Self-Improving Stack (v{policyVersion})</span>
                <span className="tabular-nums">{latestRun.stackAccuracyPct}%</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-emerald-100">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all"
                  style={{ width: `${latestRun.stackAccuracyPct}%` }}
                />
              </div>
            </div>
          </div>
        )}

        {statusMsg && (
          <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-medium text-indigo-900">
            {statusMsg}
          </div>
        )}
      </div>

      {/* Scenario Breakdown */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
        <h3 className="mb-3 text-sm font-semibold text-slate-900">
          Scenario Breakdown{" "}
          {latestRun ? `(Latest Run: ${latestRun.id})` : "(Click Run Live Benchmark to evaluate)"}
        </h3>
        {latestRun ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-500">
                  <th className="pb-2.5 font-semibold">Scenario</th>
                  <th className="pb-2.5 font-semibold">Ground Truth</th>
                  <th className="pb-2.5 font-semibold">Baseline</th>
                  <th className="pb-2.5 font-semibold">BhashaOps Stack</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {latestRun.scenarios.map((sc) => (
                  <tr key={sc.scenarioId} className="hover:bg-slate-50/80">
                    <td className="py-2.5">
                      <div className="font-semibold text-slate-900">{sc.title}</div>
                      <div className="text-[11px] text-slate-500">{sc.languageTag}</div>
                    </td>
                    <td className="py-2.5 font-mono text-slate-800">
                      {sc.expectedAction}{" "}
                      {sc.expectedAmountInr > 0 ? `(₹${sc.expectedAmountInr})` : ""}
                    </td>
                    <td className="py-2.5 font-mono">
                      <span className="inline-flex items-center gap-1">
                        {sc.baselineCorrect ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
                        )}
                        {sc.baselineAction} (₹{sc.baselineAmountInr})
                      </span>
                    </td>
                    <td className="py-2.5 font-mono">
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
                        {sc.stackCorrect ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
                        )}
                        {sc.stackAction} {sc.stackAmountInr > 0 ? `(₹${sc.stackAmountInr})` : ""}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs text-slate-600">
            Click <strong>Run Live Benchmark</strong> above to evaluate all {scenarios.length}{" "}
            multilingual and adversarial test cases live.
          </p>
        )}
      </div>

      {/* Active Learned Rules */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
        <h3 className="mb-3 text-sm font-semibold text-slate-900">
          Active Operator Rules ({learnedRules.length})
        </h3>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {learnedRules.map((rule) => (
            <div
              key={rule.id}
              className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono font-semibold text-indigo-800">{rule.action}</span>
                <span className="font-mono text-[11px] text-slate-500">{rule.id}</span>
              </div>
              <p className="mt-1 text-slate-800">{rule.ruleSummary}</p>
              <div className="mt-1 text-[11px] text-slate-600">
                Keywords: {rule.triggerKeywords.join(", ")}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
