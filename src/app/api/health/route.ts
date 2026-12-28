import { NextResponse } from "next/server";
import { getAllEvalScenarios, getState, getStorageBackendLabel } from "@/lib/db/store";
import { getSigningKeys } from "@/lib/security/receipts";
import { getVaultStatus } from "@/lib/security/vault";

export const dynamic = "force-dynamic";

export async function GET() {
  const [state, scenarios] = await Promise.all([getState(), getAllEvalScenarios()]);
  const vault = getVaultStatus();
  const keys = getSigningKeys();

  const totalRequests = state.receipts.length;
  const cacheHits = state.receipts.filter((r) => r.cacheHit).length;
  const shieldBlocks = state.receipts.filter((r) => r.status === "BLOCK_403").length;
  const piiRedacted = state.receipts.reduce((sum, r) => sum + r.piiRedactedCount, 0);
  const estimatedSavingsInr = state.receipts.reduce((sum, r) => sum + r.estimatedSavedInr, 0);

  return NextResponse.json({
    ok: true,
    vault,
    storageBackend: getStorageBackendLabel(),
    publicKeyFingerprint: keys.fingerprint,
    policyVersion: state.policyVersion,
    orders: state.orders,
    learnedRules: state.learnedRules,
    evalRuns: state.evalRuns,
    scenarios,
    receipts: state.receipts.slice(0, 30),
    metrics: {
      totalRequests,
      signedReceipts: totalRequests,
      cacheHits,
      shieldBlocks,
      piiRedacted,
      estimatedSavingsInr: Number(estimatedSavingsInr.toFixed(2)),
    },
  });
}
