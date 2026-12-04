// Base PostgreSQL locale (PGlite) pour développer sans Neon.
import { mkdirSync } from "node:fs";
// Usage : npm run db:local   → DATABASE_URL=postgresql://postgres@127.0.0.1:5433/postgres
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";


async function main() {
  mkdirSync("./.data", { recursive: true });
  const db = await PGlite.create("./.data/pglite");
  const port = Number(process.env.LOCAL_DB_PORT ?? 5433);
  const server = new PGLiteSocketServer({ db, port, host: "127.0.0.1" });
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
