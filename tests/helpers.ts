import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { Db } from "../lib/db-types";

/** Base PostgreSQL embarquée, schéma complet appliqué. */
export async function makeTestDb() {
  const pg = new PGlite();
  await pg.exec(`CREATE TABLE "user" (id TEXT PRIMARY KEY, name TEXT, email TEXT)`);
  await pg.exec(readFileSync(join(__dirname, "..", "db", "migrations", "001_core.sql"), "utf8"));
  const db: Db = {
    async query(text, params) {
      const r = await pg.query(text, params as unknown[]);
      return { rows: r.rows as never[] };
    },
  };
  async function tx<T>(fn: (t: Db) => Promise<T>): Promise<T> {
    return pg.transaction(async (t) =>
      fn({
        async query(text, params) {
          const r = await t.query(text, params as unknown[]);
          return { rows: r.rows as never[] };
        },
      }),
    );
  }
  return { pg, db, tx };
}
