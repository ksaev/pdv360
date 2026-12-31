// npm run dev : démarre la base locale si nécessaire, puis Next.js.
// La base n'est lancée que si DATABASE_URL vise cette machine et que rien n'écoute sur le port :
// deux processus PGlite sur le même dossier .data corrompraient les données.
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { connect } from "node:net";
import { parseEnv } from "node:util";

const MAX_RESTARTS = 3;
const START_TIMEOUT_MS = 60_000;

/** Même priorité que Next.js en développement ; rien n'est écrit dans process.env. */
function databaseUrl(): string | undefined {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  for (const file of [".env.development.local", ".env.local", ".env.development", ".env"]) {
    const value = existsSync(file) ? parseEnv(readFileSync(file, "utf8")).DATABASE_URL : undefined;
    if (value) return value;
  }
}

function localPort(): number | null {
  try {
    const url = new URL(databaseUrl() ?? "");
    return ["127.0.0.1", "localhost"].includes(url.hostname) ? Number(url.port || 5432) : null;
  } catch {
    return null;
  }
}

function isListening(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ port, host: "127.0.0.1" });
    const done = (ok: boolean) => {
      socket.destroy();
      resolve(ok);
    };
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
    socket.setTimeout(1000, () => done(false));
  });
}

let database: ChildProcess | undefined;
let stopping = false;
let restarts = 0;

function startDatabase(port: number) {
  database = spawn(process.execPath, ["--import", "tsx", "scripts/local-db.ts"], {
    stdio: "inherit",
    env: { ...process.env, LOCAL_DB_PORT: String(port) },
  });
  database.once("exit", (code) => {
    database = undefined;
    if (stopping) return;
    if (restarts++ < MAX_RESTARTS) {
      console.error(`Base locale arrêtée (code ${code}), redémarrage…`);
      startDatabase(port);
    } else {
      console.error("La base locale s'arrête en boucle. Lancez « npm run db:local » pour voir l'erreur.");
    }
  });
}

async function main() {
  const port = localPort();
  if (port !== null && !(await isListening(port))) {
    startDatabase(port);
    const deadline = Date.now() + START_TIMEOUT_MS;
    while (!(await isListening(port))) {
      if (Date.now() > deadline || restarts > MAX_RESTARTS) throw new Error("La base locale n'a pas démarré.");
      await new Promise((r) => setTimeout(r, 250));
    }
  }

  const nextBin = createRequire(import.meta.url).resolve("next/dist/bin/next");
  const next = spawn(process.execPath, [nextBin, "dev", "-p", "3200", ...process.argv.slice(2)], { stdio: "inherit" });
  const stop = () => {
    stopping = true;
    next.kill();
    database?.kill();
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  next.once("exit", (code) => {
    stop();
    process.exitCode = code ?? 0;
  });
}

main().catch((e) => {
  stopping = true;
  database?.kill();
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
