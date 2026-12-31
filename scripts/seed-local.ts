// Comptes de test + données de démonstration — BASE LOCALE UNIQUEMENT (jamais Neon).
// Prérequis : `npm run db:local` et `npm run dev` lancés.
// Usage : npm run db:seed-local
// Les identifiants sont lus (ou générés puis enregistrés) dans .env.development.local (ignoré par git) :
//   DEV_TEST_EMAIL / DEV_TEST_PASSWORD (propriétaire) · DEV_TEST_AGENT_EMAIL / DEV_TEST_AGENT_PASSWORD (agent)
//   DEV_TEST_PARTNER_EMAIL / DEV_TEST_PARTNER_PASSWORD (associé, avec sa propre entreprise)
import { appendFileSync, existsSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { Pool, types } from "pg";
import type { Db } from "../lib/db-types";
import { newId } from "../lib/db-types";
import { recordOperation, type RecordInput } from "../lib/ledger/core";
import { ensureOrgSetup } from "../lib/ledger/setup";
import { confirmMovement, createPartnership, declareMovement, joinPartnership, type DeclareInput } from "../lib/ledger/partners";

types.setTypeParser(20, Number);
types.setTypeParser(1700, Number);
const ENV_FILE = ".env.development.local";
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

const url = process.env.DATABASE_URL ?? "";
if (!/^postgres(ql)?:\/\/[^@]*@(127\.0\.0\.1|localhost):/.test(url)) {
  console.error("Refusé : DATABASE_URL ne pointe pas vers la base locale (127.0.0.1). Ce script ne touche jamais Neon.");
  process.exit(1);
}
const APP = process.env.APP_URL ?? "http://localhost:3200";

function credential(key: string, make: () => string) {
  if (!process.env[key]) {
    process.env[key] = make();
    appendFileSync(ENV_FILE, `\n${key}=${process.env[key]}`);
  }
  return process.env[key]!;
}
const pwd = () => `Test-${randomBytes(6).toString("base64url")}9!`;
const OWNER = { name: "Gérant Démo", email: credential("DEV_TEST_EMAIL", () => "gerant@demo.local"), password: credential("DEV_TEST_PASSWORD", pwd) };
const AGENT = { name: "Agent Démo", email: credential("DEV_TEST_AGENT_EMAIL", () => "agent@demo.local"), password: credential("DEV_TEST_AGENT_PASSWORD", pwd) };
const PARTNER = { name: "Associé Démo", email: credential("DEV_TEST_PARTNER_EMAIL", () => "associe@demo.local"), password: credential("DEV_TEST_PARTNER_PASSWORD", pwd) };

async function signUp(u: { name: string; email: string; password: string }) {
  const r = await fetch(`${APP}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: APP },
    body: JSON.stringify(u),
  }).catch(() => null);
  if (!r) throw new Error(`Serveur ${APP} injoignable : lancez d'abord « npm run dev ».`);
  if (!r.ok && r.status !== 422) throw new Error(`Inscription ${u.email} : HTTP ${r.status} ${await r.text()}`);
}

async function main() {
  await signUp(OWNER);
  await signUp(AGENT);
  await signUp(PARTNER);
  const pool = new Pool({ connectionString: url, max: 1 });
  const c = await pool.connect();
  const tx = async <T>(actor: string, fn: (t: Db) => Promise<T>) => {
    await c.query("BEGIN");
    try {
      await c.query(`SELECT set_config('app.actor_id', $1, true)`, [actor]);
      const r = await fn(c as unknown as Db);
      await c.query("COMMIT");
      return r;
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    }
  };
  try {
    const uid = async (email: string) => (await c.query(`SELECT id FROM "user" WHERE email = $1`, [email])).rows[0]?.id as string;
    const ownerId = await uid(OWNER.email);
    const agentId = await uid(AGENT.email);
    if (!ownerId || !agentId) throw new Error("Comptes introuvables après inscription");

    let org = (await c.query(`SELECT org_id FROM org_members WHERE user_id = $1 AND role = 'owner' LIMIT 1`, [ownerId])).rows[0]?.org_id as string;
    if (!org) {
      org = newId("org");
      await tx(ownerId, async (t) => {
        await t.query(`INSERT INTO organizations (id, name, created_by) VALUES ($1, 'Kiosque Démo', $2)`, [org, ownerId]);
        await t.query(`INSERT INTO org_members (org_id, user_id, role) VALUES ($1, $2, 'owner')`, [org, ownerId]);
        const pos = await ensureOrgSetup(t, org, "Kiosque Démo");
        await t.query(`INSERT INTO user_prefs (user_id, active_org_id, active_pos_id) VALUES ($1,$2,$3) ON CONFLICT (user_id) DO NOTHING`, [ownerId, org, pos]);
      });
    }
    const pos = (await c.query(`SELECT id FROM points_of_sale WHERE org_id = $1 ORDER BY created_at LIMIT 1`, [org])).rows[0].id as string;
    // L'agent rejoint l'organisation, restreint au PDV (pas d'organisation à lui).
    await c.query(
      `INSERT INTO org_members (org_id, user_id, role, pos_id) VALUES ($1, $2, 'agent', $3) ON CONFLICT DO NOTHING`,
      [org, agentId, pos],
    );

    const W = Object.fromEntries((await c.query(`SELECT id, name FROM wallets WHERE org_id = $1`, [org])).rows.map((r) => [r.name, r.id]));
    const S = Object.fromEntries((await c.query(`SELECT id, name FROM services WHERE org_id = $1`, [org])).rows.map((r) => [r.name, r.id]));
    const rec = (key: string, i: Omit<RecordInput, "idempotencyKey" | "posId">) =>
      tx(ownerId, (t) => recordOperation(t, org, { idempotencyKey: `seed-local-${key}`, posId: pos, ...i }));
    const back = (d: number, h: number) => new Date(Date.now() - d * 86400000 - h * 3600000);

    /** Un associé avec sa propre entreprise, des mouvements confirmés et deux qui attendent une réponse. */
    async function seedPartner() {
      const partnerId = await uid(PARTNER.email);
      if ((await c.query(`SELECT 1 FROM partnerships WHERE org_a = $1`, [org])).rows[0]) return;
      let org2 = (await c.query(`SELECT org_id FROM org_members WHERE user_id = $1 AND role = 'owner' LIMIT 1`, [partnerId])).rows[0]?.org_id as string;
      if (!org2) {
        org2 = newId("org");
        await tx(partnerId, async (t) => {
          await t.query(`INSERT INTO organizations (id, name, created_by) VALUES ($1, 'Associé Démo Services', $2)`, [org2, partnerId]);
          await t.query(`INSERT INTO org_members (org_id, user_id, role) VALUES ($1, $2, 'owner')`, [org2, partnerId]);
          const p2 = await ensureOrgSetup(t, org2, "Associé Démo Services");
          await t.query(`INSERT INTO user_prefs (user_id, active_org_id, active_pos_id) VALUES ($1,$2,$3) ON CONFLICT (user_id) DO NOTHING`, [partnerId, org2, p2]);
        });
      }
      const hash = newId("demo");
      const id = await tx(ownerId, (t) => createPartnership(t, org, { partnerName: PARTNER.name, myName: OWNER.name, tokenHash: hash, expiresAt: new Date(Date.now() + 86400000) }));
      await tx(partnerId, (t) => joinPartnership(t, org2, partnerId, hash));
      const move = async (byPartner: boolean, confirm: boolean, i: Omit<DeclareInput, "idempotencyKey">) => {
        const [me, mine, him, his] = byPartner ? [partnerId, org2, ownerId, org] : [ownerId, org, partnerId, org2];
        const m = await tx(me, (t) => declareMovement(t, mine, id, { idempotencyKey: newId("seed"), ...i }));
        if (confirm) await tx(him, (t) => confirmMovement(t, his, m.id));
      };
      await move(true, true, { kind: "transfer", iPaid: true, amount: 300000, channel: "uv", operator: "Wave", occurredAt: back(9, 0) });
      await move(false, true, { kind: "transfer", iPaid: true, amount: 120000, channel: "cash", occurredAt: back(6, 0) });
      await move(true, true, { kind: "third_party", iPaid: true, amount: 25000, channel: "uv", operator: "Orange Money", beneficiaryName: "Cliente Démo", occurredAt: back(3, 0) });
      await move(true, false, { kind: "transfer", iPaid: true, amount: 80000, channel: "uv", operator: "Wave", occurredAt: back(0, 1) });
      await move(false, false, { kind: "transfer", iPaid: true, amount: 50000, channel: "cash", occurredAt: back(0, 0) });
    }

    const already = (await c.query(`SELECT count(*)::int AS n FROM transactions WHERE org_id = $1`, [org])).rows[0].n;
    if (already === 0) {
      const openings: [string, number][] = [["Caisse espèces", 600000], ["Puce Orange Money", 900000], ["Puce MTN MoMo", 300000], ["Puce Wave", 60000], ["Puce Moov Money", 150000]];
      for (const [n, a] of openings) if (W[n]) await rec(`ouverture-${n}`, { type: "opening", amount: a, walletId: W[n], sign: 1, occurredAt: back(15, 0) });
    }

    // Relancé plus tard, le script complète seulement les jours sans activité : la démo reste à jour.
    const filled = new Set(
      (await c.query(`SELECT DISTINCT to_char(occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day FROM transactions WHERE org_id = $1 AND type IN ('deposit','withdrawal')`, [org])).rows.map((r) => r.day),
    );
    const svcs = Object.keys(S);
    let seed = 7;
    const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
    let n = 0;
    for (let d = 13; d >= 0; d--) {
      const day = back(d, 0).toISOString().slice(0, 10); // Abidjan = UTC
      const count = 3 + Math.floor(rnd() * 6) + Math.floor((13 - d) / 3);
      if (filled.has(day)) continue;
      const midnight = Date.parse(`${day}T00:00:00Z`);
      const start = d === 0 ? midnight : midnight + 7 * 3600000;
      const span = d === 0 ? Date.now() - midnight : 12 * 3600000;
      for (let i = 0; i < count; i++) {
        const svc = svcs[Math.floor(rnd() * svcs.length)];
        const amount = Math.round(5 + rnd() * 45) * 1000;
        const type = rnd() < 0.55 ? "deposit" : "withdrawal";
        const occurredAt = new Date(start + (span * (i + 0.5)) / count);
        try {
          await rec(`${day}-${i}`, { type, amount, serviceId: S[svc], fee: type === "withdrawal" ? Math.round(amount * 0.01) : 0, commission: Math.round(amount * 0.004), occurredAt });
          n++;
        } catch {
          /* solde insuffisant : opération ignorée, comme au guichet */
        }
      }
    }
    await seedPartner();
    console.log(n ? `✔ ${n} opérations de démonstration ajoutées` : "Données de démonstration déjà à jour.");
    console.log(`✔ Propriétaire : ${OWNER.email} · Agent : ${AGENT.email} · Associé : ${PARTNER.email}`);
    console.log(`  Mots de passe : voir ${ENV_FILE} (DEV_TEST_PASSWORD, DEV_TEST_AGENT_PASSWORD, DEV_TEST_PARTNER_PASSWORD).`);
  } finally {
    c.release();
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
