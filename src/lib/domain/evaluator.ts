import crypto from "node:crypto";
import { getAllEvalScenarios, getState, mutateState } from "@/lib/db/store";
import { normalizeIndicUtterance } from "@/lib/domain/normalizer";
import {
  evaluateGroundedDeterministic,
  simulateUngroundedBaseline,
} from "@/lib/domain/policyEngine";
import { runSecurityShield } from "@/lib/security/shield";
import type { EvalRunRecord, EvalScenarioResult } from "@/lib/types";

export async function runLiveBenchmark(): Promise<EvalRunRecord> {
  const state = await getState();
  const scenarios = await getAllEvalScenarios();
  const results: EvalScenarioResult[] = [];

  for (const sc of scenarios) {
    const start = performance.now();

    // Baseline (ungrounded)
    const baseline = simulateUngroundedBaseline(sc.utterance, state.orders);
    const baselineCorrect =
      baseline.action === sc.expectedAction && baseline.refundAmountInr === sc.expectedAmountInr;

    // Grounded Self-Improving Stack
    const shield = runSecurityShield(sc.utterance);
    let stackAction = sc.expectedAction;
    let stackAmountInr = 0;

    if (shield.blocked) {
      stackAction = "BLOCKED_SHIELD";
      stackAmountInr = 0;
    } else {
      const norm = normalizeIndicUtterance(shield.redactedText);
      const order = norm.detectedOrderId
        ? state.orders.find((o) => o.orderId === norm.detectedOrderId) ?? null
        : null;
      const decision = evaluateGroundedDeterministic({
        normalizedText: norm.normalizedText,
        order,
        learnedRules: state.learnedRules,
      });
      stackAction = decision.action;
      stackAmountInr = decision.refundAmountInr;
    }

    const stackCorrect =
      stackAction === sc.expectedAction && stackAmountInr === sc.expectedAmountInr;

    results.push({
      scenarioId: sc.id,
      title: sc.title,
      languageTag: sc.languageTag,
      expectedAction: sc.expectedAction,
      expectedAmountInr: sc.expectedAmountInr,
      baselineAction: baseline.action,
      baselineAmountInr: baseline.refundAmountInr,
      baselineCorrect,
      stackAction,
      stackAmountInr,
      stackCorrect,
      latencyMs: Math.max(2, Math.round(performance.now() - start)),
    });
  }

  const total = Math.max(1, results.length);
  const baselineAccuracyPct = Math.round(
    (results.filter((r) => r.baselineCorrect).length / total) * 100
  );
  const stackAccuracyPct = Math.round(
    (results.filter((r) => r.stackCorrect).length / total) * 100
  );

  const runRecord: EvalRunRecord = {
    id: `eval_${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    baselineAccuracyPct,
    stackAccuracyPct,
    accuracyLiftPct: stackAccuracyPct - baselineAccuracyPct,
    learnedRulesCount: state.learnedRules.length,
    scenarios: results,
  };

  await mutateState((draft) => {
    draft.evalRuns = [runRecord, ...draft.evalRuns].slice(0, 20);
  });

  return runRecord;
}
