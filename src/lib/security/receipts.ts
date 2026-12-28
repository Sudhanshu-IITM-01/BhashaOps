import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { PolicyAction, SignedReceipt } from "@/lib/types";

interface KeyPairStore {
  publicKeyPem: string;
  privateKeyPem: string;
  fingerprint: string;
}

let cachedKeys: KeyPairStore | null = null;

function getDataDir(): string {
  return path.join(process.cwd(), ".data");
}

function getKeypairFile(): string {
  return path.join(getDataDir(), "ed25519-keys.json");
}

export function getSigningKeys(): KeyPairStore {
  if (cachedKeys) return cachedKeys;

  const envPriv = process.env.RECEIPT_SIGNING_PRIVATE_KEY?.trim();
  const envPub = process.env.RECEIPT_SIGNING_PUBLIC_KEY?.trim();
  if (envPriv && envPub) {
    const fingerprint = crypto
      .createHash("sha256")
      .update(envPub)
      .digest("hex")
      .slice(0, 16);
    cachedKeys = { privateKeyPem: envPriv, publicKeyPem: envPub, fingerprint };
    return cachedKeys;
  }

  const keyFile = getKeypairFile();
  if (fs.existsSync(keyFile)) {
    const raw = fs.readFileSync(keyFile, "utf8");
    cachedKeys = JSON.parse(raw) as KeyPairStore;
    return cachedKeys;
  }

  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519", {
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });

  const fingerprint = crypto
    .createHash("sha256")
    .update(publicKey)
    .digest("hex")
    .slice(0, 16);

  const bundle: KeyPairStore = {
    publicKeyPem: publicKey,
    privateKeyPem: privateKey,
    fingerprint,
  };

  fs.mkdirSync(getDataDir(), { recursive: true });
  fs.writeFileSync(keyFile, JSON.stringify(bundle, null, 2), "utf8");
  cachedKeys = bundle;
  return cachedKeys;
}

export function signDecisionReceipt(params: {
  orderId: string | null;
  engine: string;
  action: PolicyAction;
  status: "ALLOW" | "BLOCK_403" | "CACHE_HIT";
  cacheHit: boolean;
  piiRedactedCount: number;
  latencyMs: number;
  estimatedSavedInr: number;
}): SignedReceipt {
  const keys = getSigningKeys();
  const id = `rcpt_${crypto.randomUUID().slice(0, 12)}`;
  const timestamp = new Date().toISOString();

  const payloadObject = {
    id,
    timestamp,
    orderId: params.orderId,
    engine: params.engine,
    action: params.action,
    status: params.status,
    cacheHit: params.cacheHit,
    piiRedactedCount: params.piiRedactedCount,
    latencyMs: params.latencyMs,
    estimatedSavedInr: params.estimatedSavedInr,
  };

  const canonicalPayload = JSON.stringify(payloadObject);
  const payloadHash = crypto.createHash("sha256").update(canonicalPayload).digest("hex");
  const signature = crypto
    .sign(null, Buffer.from(canonicalPayload, "utf8"), keys.privateKeyPem)
    .toString("base64url");

  return {
    ...payloadObject,
    payloadHash,
    signature,
    publicKeyFingerprint: keys.fingerprint,
    canonicalPayload,
  };
}

export function verifySignedReceipt(receipt: Pick<SignedReceipt, "canonicalPayload" | "signature" | "payloadHash">): {
  validSignature: boolean;
  validHash: boolean;
  publicKeyFingerprint: string;
} {
  const keys = getSigningKeys();
  const recomputedHash = crypto
    .createHash("sha256")
    .update(receipt.canonicalPayload)
    .digest("hex");
  const validHash = recomputedHash === receipt.payloadHash;

  let validSignature = false;
  try {
    validSignature = crypto.verify(
      null,
      Buffer.from(receipt.canonicalPayload, "utf8"),
      keys.publicKeyPem,
      Buffer.from(receipt.signature, "base64url")
    );
  } catch {
    validSignature = false;
  }

  return {
    validSignature,
    validHash,
    publicKeyFingerprint: keys.fingerprint,
  };
}
