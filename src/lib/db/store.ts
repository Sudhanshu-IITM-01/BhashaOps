import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { Pool } from "pg";
import { CORE_EVAL_SCENARIOS, DEMO_ORDERS } from "@/lib/domain/ledger";
import type {
  EvalRunRecord,
  EvalScenario,
  LearnedRule,
  OrderRecord,
  ResolveResponse,
  SignedReceipt,
} from "@/lib/types";

interface CachedEntry {
  cacheKey: string;
  createdAt: string;
  response: Omit<ResolveResponse, "receipt" | "cacheHit" | "latencyMs">;
}

export interface PersistedState {
  seedVersion?: number;
  policyVersion: number;
  orders: OrderRecord[];
  learnedRules: LearnedRule[];
  receipts: SignedReceipt[];
  evalRuns: EvalRunRecord[];
  syntheticScenarios: EvalScenario[];
  cache: Record<string, CachedEntry>;
}

const CURRENT_SEED_VERSION = 2;
const DATA_DIR = path.join(process.cwd(), ".data");
const STORE_PATH = path.join(DATA_DIR, "store.json");

function createInitialState(): PersistedState {
  return {
    seedVersion: CURRENT_SEED_VERSION,
    policyVersion: 1,
    orders: DEMO_ORDERS,
    learnedRules: [
      {
        id: "rule_sla_credit_default",
        action: "SLA_DELAY_CREDIT",
        triggerKeywords: ["late", "delay", "लेट", "min", "minute", "मिनट"],
        ruleSummary:
          "SLA_DELAY_CREDIT ₹50 — For >25 min late delivery, issue ₹50 SLA credit (never full order refund).",
        maxAmountInr: 50,
        createdAt: "2026-12-01T09:00:00.000Z",
        sourceOrderId: "QC-4155",
      },
    ],
    receipts: [],
    evalRuns: [],
    syntheticScenarios: [],
    cache: {},
  };
}

let writeChain: Promise<void> = Promise.resolve();
let pgPool: Pool | null = null;
let pgInitialized = false;

function getPgPool(): Pool | null {
  const dbUrl = process.env.DATABASE_URL?.trim();
  if (!dbUrl) return null;
  if (!pgPool) {
    pgPool = new Pool({
      connectionString: dbUrl,
      max: 5,
      ssl: dbUrl.includes("localhost") ? false : { rejectUnauthorized: false },
    });
  }
  return pgPool;
}

async function ensurePgSchema(pool: Pool): Promise<void> {
  if (pgInitialized) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS bhashaops_state (
      id TEXT PRIMARY KEY,
      payload JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS bhashaops_receipts (
      id TEXT PRIMARY KEY,
      order_id TEXT,
      action TEXT NOT NULL,
      status TEXT NOT NULL,
      payload_hash TEXT NOT NULL,
      signature TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      payload JSONB NOT NULL
    );
  `);
  pgInitialized = true;
}

function readLocalState(): PersistedState {
  if (!fs.existsSync(STORE_PATH)) {
    const initial = createInitialState();
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), "utf8");
    return initial;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    const base = createInitialState();
    const shouldRefreshSeed = (parsed.seedVersion ?? 1) < CURRENT_SEED_VERSION;
    return {
      seedVersion: CURRENT_SEED_VERSION,
      policyVersion: parsed.policyVersion ?? base.policyVersion,
      orders: shouldRefreshSeed || !parsed.orders?.length ? base.orders : parsed.orders,
      learnedRules: parsed.learnedRules ?? base.learnedRules,
      receipts: parsed.receipts ?? [],
      evalRuns: parsed.evalRuns ?? [],
      syntheticScenarios: parsed.syntheticScenarios ?? [],
      cache: shouldRefreshSeed ? {} : (parsed.cache ?? {}),
    };
  } catch {
    return createInitialState();
  }
}

function writeLocalState(state: PersistedState): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = `${STORE_PATH}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), "utf8");
  fs.renameSync(tmpPath, STORE_PATH);
}

export async function getState(): Promise<PersistedState> {
  const pool = getPgPool();
  if (pool) {
    try {
      await ensurePgSchema(pool);
      const res = await pool.query<{ payload: PersistedState }>(
        "SELECT payload FROM bhashaops_state WHERE id = 'singleton' LIMIT 1"
      );
      if (res.rows[0]?.payload) {
        return res.rows[0].payload;
      }
      const initial = createInitialState();
      await pool.query(
        "INSERT INTO bhashaops_state (id, payload) VALUES ('singleton', $1::jsonb) ON CONFLICT (id) DO NOTHING",
        [JSON.stringify(initial)]
      );
      return initial;
    } catch (err) {
      console.warn("Postgres fallback to local store:", err);
    }
  }
  return readLocalState();
}

export async function mutateState<T>(
  mutator: (state: PersistedState) => T | Promise<T>
): Promise<T> {
  let result!: T;
  writeChain = writeChain.then(async () => {
    const state = await getState();
    result = await mutator(state);

    const pool = getPgPool();
    if (pool) {
      try {
        await ensurePgSchema(pool);
        await pool.query(
          `INSERT INTO bhashaops_state (id, payload, updated_at)
           VALUES ('singleton', $1::jsonb, NOW())
           ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()`,
          [JSON.stringify(state)]
        );
        return;
      } catch (err) {
        console.warn("Postgres mutate fallback to local store:", err);
      }
    }
    writeLocalState(state);
  });
  await writeChain;
  return result;
}

export async function recordSignedReceipt(receipt: SignedReceipt): Promise<void> {
  await mutateState((state) => {
    state.receipts = [receipt, ...state.receipts].slice(0, 100);
  });

  const pool = getPgPool();
  if (pool) {
    try {
      await ensurePgSchema(pool);
      await pool.query(
        `INSERT INTO bhashaops_receipts (id, order_id, action, status, payload_hash, signature, payload)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
         ON CONFLICT (id) DO NOTHING`,
        [
          receipt.id,
          receipt.orderId,
          receipt.action,
          receipt.status,
          receipt.payloadHash,
          receipt.signature,
          JSON.stringify(receipt),
        ]
      );
    } catch (err) {
      console.warn("Postgres receipt insert skipped:", err);
    }
  }
}

export async function getAllEvalScenarios(): Promise<EvalScenario[]> {
  const state = await getState();
  return [...CORE_EVAL_SCENARIOS, ...state.syntheticScenarios];
}

export function getStorageBackendLabel(): "postgres" | "local-json" {
  return process.env.DATABASE_URL?.trim() ? "postgres" : "local-json";
}
