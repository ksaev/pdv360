import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { Db } from "../lib/db-types";

/** Base PostgreSQL embarquée, schéma complet appliqué. */
export async function makeTestDb() {
  const pg = new PGlite();
  await pg.exec(`CREATE TABLE "user" (id TEXT PRIMARY KEY, name TEXT, email TEXT)`);
  const dir = join(__dirname, "..", "db", "migrations");
  for (const file of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    await pg.exec(readFileSync(join(dir, file), "utf8"));
  }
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
