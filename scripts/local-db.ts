// Base PostgreSQL locale (PGlite) pour développer sans Neon.
// Usage : npm run db:local   → DATABASE_URL=postgresql://postgres@127.0.0.1:5433/postgres
// Le schéma (tables Better Auth + db/migrations/*.sql) est appliqué ici, dans le processus :
// le serveur socket PGlite n'accepte qu'une connexion, et l'introspection de Better Auth
// (pnpm run db:migrate) n'aboutit pas à travers lui.
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const AUTH_SCHEMA = `
CREATE TABLE IF NOT EXISTS "user" (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
  "emailVerified" BOOLEAN NOT NULL DEFAULT false, image TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(), "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS session (id TEXT PRIMARY KEY, "expiresAt" TIMESTAMPTZ NOT NULL, token TEXT NOT NULL UNIQUE,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(), "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "ipAddress" TEXT, "userAgent" TEXT, "userId" TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS account (id TEXT PRIMARY KEY, "accountId" TEXT NOT NULL, "providerId" TEXT NOT NULL,
  "userId" TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE, "accessToken" TEXT, "refreshToken" TEXT, "idToken" TEXT,
  "accessTokenExpiresAt" TIMESTAMPTZ, "refreshTokenExpiresAt" TIMESTAMPTZ, scope TEXT, password TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(), "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS verification (id TEXT PRIMARY KEY, identifier TEXT NOT NULL, value TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ NOT NULL, "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(), "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now());
`;

async function migrate(db: PGlite) {
  await db.exec(AUTH_SCHEMA);
  const dir = join(process.cwd(), "db", "migrations");
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    const done = await db.query(`SELECT 1 FROM schema_migrations WHERE name = $1`, [file]);
    if (done.rows.length) continue;
    await db.transaction(async (tx) => {
      await tx.exec(readFileSync(join(dir, file), "utf8"));
      await tx.query(`INSERT INTO schema_migrations (name) VALUES ($1)`, [file]);
    });
    console.log(`✔ ${file}`);
  }
}

async function main() {
  mkdirSync("./.data", { recursive: true });
  const db = await PGlite.create("./.data/pglite");
  await migrate(db);
  const port = Number(process.env.LOCAL_DB_PORT ?? 5433);
  // Plusieurs connexions (application, scripts, sondes de port) : PGlite les sert une requête à la fois.
  const server = new PGLiteSocketServer({ db, port, host: "127.0.0.1", maxConnections: 20 });
  await server.start();
  console.log(`PGlite prêt sur postgresql://postgres@127.0.0.1:${port}/postgres`);
  const stop = async () => {
    await server.stop();
    await db.close();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
