import { NextResponse } from "next/server";
import { getState } from "@/lib/db/store";
import { getSigningKeys } from "@/lib/security/receipts";

export const dynamic = "force-dynamic";

export async function GET() {
  const state = await getState();
  const keys = getSigningKeys();
  return NextResponse.json({
    ok: true,
    publicKeyFingerprint: keys.fingerprint,
    publicKeyPem: keys.publicKeyPem,
    receipts: state.receipts.slice(0, 50),
  });
}
