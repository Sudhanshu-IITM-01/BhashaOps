"use client";

import React, { useState } from "react";
import { BarChart3, Headphones, ShieldCheck } from "lucide-react";
import { OperationsDeskTab } from "@/components/OperationsDeskTab";
import { EvalAdaptationTab } from "@/components/EvalAdaptationTab";
import { SecurityReceiptsTab } from "@/components/SecurityReceiptsTab";
import type {
  EvalRunRecord,
  EvalScenario,
  LearnedRule,
  OrderRecord,
  SignedReceipt,
} from "@/lib/types";

type ActiveTab = "ops" | "eval" | "security";

interface HealthPayload {
  ok: boolean;
  vault: {
    hasLiveProvider?: boolean;
    hasGeminiKey: boolean;
    provider?: string;
    providerLabel?: string;
    activeModel?: string;
    custodyMode: string;
    geminiModel: string;
  };
  storageBackend: string;
  publicKeyFingerprint: string;
  policyVersion: number;
  orders: OrderRecord[];
  learnedRules: LearnedRule[];
  evalRuns: EvalRunRecord[];
  scenarios: EvalScenario[];
  receipts: SignedReceipt[];
  metrics: {
    totalRequests: number;
    signedReceipts: number;
    cacheHits: number;
    shieldBlocks: number;
    piiRedacted: number;
    estimatedSavingsInr: number;
  };
}

function BrandMark() {
  return (
    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-800 shadow-sm ring-1 ring-slate-900/10">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className="h-5 w-5 text-emerald-300"
        aria-hidden="true"
      >
        <path
          d="M12 2.75L5 5.6V11.2C5 15.65 7.98 19.72 12 21.25C16.02 19.72 19 15.65 19 11.2V5.6L12 2.75Z"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <path
          d="M9 12.2V10.8M12 14.2V8.8M15 12.6V10.4"
          stroke="#ffffff"
          strokeWidth="1.85"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

export function BhashaOpsApp({ initialData }: { initialData: HealthPayload }) {
  const [activeTab, setActiveTab] = useState<ActiveTab>("ops");
  const [data, setData] = useState<HealthPayload>(initialData);

  const refreshState = async () => {
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as HealthPayload;
        setData(json);
      }
    } catch {
      // ignore transient refresh errors
    }
  };

  const engineStatusLabel = data.vault.hasLiveProvider
    ? `${data.vault.providerLabel ?? "LLM Live"}`
    : data.vault.hasGeminiKey
      ? `${data.vault.geminiModel} Live`
      : "Local Policy Engine";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Navigation */}
      <header className="sticky top-0 z-20 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          {/* Brand */}
          <div className="flex shrink-0 items-center gap-2.5">
            <BrandMark />
            <div className="leading-tight">
              <div className="flex items-center gap-1.5">
                <h1 className="text-sm font-bold tracking-tight text-slate-900">BhashaOps</h1>
                <span className="hidden rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200/80 sm:inline-block">
                  v{data.policyVersion}.0
                </span>
              </div>
              <p className="hidden text-[11px] text-slate-500 md:block">
                Vernacular Voice Ops & Policy Guardrails
              </p>
            </div>
          </div>

          {/* Centered Tabs */}
          <nav
            aria-label="Primary sections"
            className="flex shrink-0 items-center gap-1 rounded-xl border border-slate-200/80 bg-slate-100/80 p-1"
          >
            <button
              type="button"
              onClick={() => setActiveTab("ops")}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 ${
                activeTab === "ops"
                  ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-900/5"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Headphones className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Operations</span>
              <span className="hidden lg:inline">Desk</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("eval")}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 ${
                activeTab === "eval"
                  ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-900/5"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Eval & Adaptation</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("security")}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 ${
                activeTab === "security"
                  ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-900/5"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Security</span>
              <span className="hidden lg:inline">& Receipts</span>
            </button>
          </nav>

          {/* Status Pill */}
          <div className="flex shrink-0 items-center">
            <span
              title={`Active model: ${data.vault.activeModel ?? data.vault.geminiModel}`}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50/90 px-3 py-1 text-[11px] font-semibold text-emerald-800"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
              {engineStatusLabel}
            </span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {activeTab === "ops" && (
          <OperationsDeskTab
            orders={data.orders}
            onResolved={() => void refreshState()}
            onLearned={() => void refreshState()}
          />
        )}
        {activeTab === "eval" && (
          <EvalAdaptationTab
            evalRuns={data.evalRuns}
            learnedRules={data.learnedRules}
            scenarios={data.scenarios}
            policyVersion={data.policyVersion}
            onRefresh={() => void refreshState()}
          />
        )}
        {activeTab === "security" && (
          <SecurityReceiptsTab
            receipts={data.receipts}
            metrics={data.metrics}
            custodyMode={data.vault.custodyMode}
            storageBackend={data.storageBackend}
            publicKeyFingerprint={data.publicKeyFingerprint}
            onRefresh={() => void refreshState()}
          />
        )}
      </main>
    </div>
  );
}
