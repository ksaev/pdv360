import "server-only";
import { Pool, types } from "pg";
import type { Db } from "./db-types";

// BIGINT (int8) → number : les montants F CFA restent très en deçà de 2^53.
types.setTypeParser(20, (v) => Number(v));
// NUMERIC → number (SUM() renvoie numeric)
types.setTypeParser(1700, (v) => Number(v));

const globalForPool = globalThis as unknown as { __mfPool?: Pool; __mfPoolUrl?: string };

function makePool() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL manquant (voir .env.example)");
  const isLocal = /localhost|127\.0\.0\.1/.test(url);
  return new Pool({
    connectionString: url,
    max: isLocal ? 1 : 5,
    ssl: isLocal ? undefined : { rejectUnauthorized: true },
  });
}

export function pool(): Pool {
  // Recrée le pool si DATABASE_URL change (rechargement de .env.local en dev).
  if (!globalForPool.__mfPool || globalForPool.__mfPoolUrl !== process.env.DATABASE_URL) {
    globalForPool.__mfPool?.end().catch(() => {});
    globalForPool.__mfPool = makePool();
    globalForPool.__mfPoolUrl = process.env.DATABASE_URL;
  }
  return globalForPool.__mfPool;
}

export const db: Db = {
  async query(text, params) {
    const r = await pool().query(text, params as unknown[]);
    return { rows: r.rows };
  },
};

/** Exécute fn dans une transaction SQL (BEGIN/COMMIT, ROLLBACK en cas d'erreur). */
export async function withTx<T>(fn: (tx: Db) => Promise<T>, opts: { actorId?: string } = {}): Promise<T> {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    // Auteur des écritures (journal d'audit, created_by…) : portée limitée à cette transaction.
    if (opts.actorId) await client.query("SELECT set_config('app.actor_id', $1, true)", [opts.actorId]);
    const tx: Db = {
      async query(text, params) {
        const r = await client.query(text, params as unknown[]);
        return { rows: r.rows };
      },
    };
    const result = await fn(tx);
    await client.query("COMMIT");
    return result;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
