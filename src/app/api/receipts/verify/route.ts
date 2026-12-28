import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getState } from "@/lib/db/store";
import { verifySignedReceipt } from "@/lib/security/receipts";

const VerifySchema = z.object({
  receiptId: z.string().min(4),
});

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = VerifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Invalid receiptId" }, { status: 400 });
  }

  const state = await getState();
  const receipt = state.receipts.find((r) => r.id === parsed.data.receiptId);
  if (!receipt) {
    return NextResponse.json({ ok: false, error: "Receipt not found" }, { status: 404 });
  }

  const verification = verifySignedReceipt(receipt);
  return NextResponse.json({
    ok: true,
    receiptId: receipt.id,
    ...verification,
  });
}
