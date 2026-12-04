// Applique le schéma : tables Better Auth puis migrations SQL métier (idempotent).
// Usage : npm run db:migrate   (lit DATABASE_URL dans .env.local / .env)
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { Pool } from "pg";
import { getMigrations } from "better-auth/db/migration";
import { authOptions } from "../lib/auth-options";

for (const f of [".env.local", ".env"]) {
  if (existsSync(f)) process.loadEnvFile(f);
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL manquant");
  const isLocal = /localhost|127\.0\.0\.1/.test(url);
  const pool = new Pool({ connectionString: url, max: 1, ssl: isLocal ? undefined : { rejectUnauthorized: true } });
  try {
    const { runMigrations, toBeCreated, toBeAdded } = await getMigrations(authOptions(pool));
    if (toBeCreated.length || toBeAdded.length) {
      console.log(`Better Auth : ${toBeCreated.map((t) => t.table).join(", ") || "colonnes"}…`);
      await runMigrations();
    }
    await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
    const dir = join(process.cwd(), "db", "migrations");
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
      const done = await pool.query(`SELECT 1 FROM schema_migrations WHERE name = $1`, [file]);
      if (done.rows[0]) continue;
      const sql = readFileSync(join(dir, file), "utf8");
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query(sql);
        await client.query(`INSERT INTO schema_migrations (name) VALUES ($1)`, [file]);
        await client.query("COMMIT");
        console.log(`✔ ${file}`);
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      } finally {
        client.release();
      }
    }
    console.log("Base à jour.");
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
