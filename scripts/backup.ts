// Sauvegarde logique complète de la base (toutes les tables du schéma public) en JSON.
// Usage : pnpm run db:backup   → backups/pdv360-AAAAMMJJ-HHMMSS.json
// Restauration : voir docs/EXPLOITATION.md (pg_restore n'est pas requis).
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";

for (const f of [".env.local", ".env"]) if (existsSync(f)) process.loadEnvFile(f);

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL manquant");
  const isLocal = /localhost|127\.0\.0\.1/.test(url);
  const c = new Client({ connectionString: url, ssl: isLocal ? undefined : { rejectUnauthorized: true } });
  await c.connect();
  try {
    await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"); // instantané cohérent
    const tables = await c.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`,
    );
    const dump: Record<string, unknown[]> = {};
    for (const { table_name } of tables.rows) {
      const r = await c.query(`SELECT * FROM "${table_name.replace(/"/g, '""')}"`);
      dump[table_name] = r.rows;
    }
    await c.query("COMMIT");
    const dir = join(process.cwd(), "backups");
    mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
    const file = join(dir, `pdv360-${stamp}.json`);
    writeFileSync(file, JSON.stringify({ createdAt: new Date().toISOString(), tables: dump }, null, 1));
    const counts = Object.entries(dump).map(([t, rows]) => `${t}:${rows.length}`).join(" ");
    console.log(`Sauvegarde écrite : ${file}\n${counts}`);
  } finally {
    await c.end();
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
