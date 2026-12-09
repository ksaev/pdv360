// Clôture de caisse (billetage) et autonomie de liquidité.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { makeTestDb } from "./helpers";
import { recordOperation } from "../lib/ledger/core";
import { ensureOrgSetup } from "../lib/ledger/setup";
import { walletBalances } from "../lib/ledger/queries";
import { countTotal, recordClosing, listClosings } from "../lib/ledger/closings";
import { coverageLevel, dailySeries, liquidityForecast } from "../lib/ledger/insights";

const ORG = "org_ins";
let env: Awaited<ReturnType<typeof makeTestDb>>;
let pos = "";
const W: Record<string, string> = {};
let k = 0;
const rec = (input: Parameters<typeof recordOperation>[2] extends infer T ? Omit<T & object, "idempotencyKey" | "posId"> : never) =>
  env.tx((t) => recordOperation(t, ORG, { idempotencyKey: `ins-${++k}`, posId: pos, ...input }));

before(async () => {
  env = await makeTestDb();
  await env.db.query(`INSERT INTO organizations (id, name) VALUES ($1, $2)`, [ORG, "Kiosque test"]);
  pos = String(await env.tx((t) => ensureOrgSetup(t, ORG, "Kiosque test")));
  for (const w of await walletBalances(env.db, ORG)) W[w.name] = w.id;
  await rec({ type: "opening", amount: 100000, walletId: W["Caisse espèces"], sign: 1 });
  await rec({ type: "opening", amount: 30000, walletId: W["Puce Orange Money"], sign: 1 });
});

test("billetage : total exact, quantités et coupures invalides refusées", () => {
  assert.equal(countTotal({ b10000: 3, b5000: 1, p500: 2, p25: 4 }), 36100);
  assert.equal(countTotal({}), 0);
  assert.throws(() => countTotal({ b10000: -1 }), /invalide/);
  assert.throws(() => countTotal({ b10000: 1.5 }), /invalide/);
  assert.throws(() => countTotal({ b3000: 1 }), /inconnue/);
});

test("clôture : écart calculé côté serveur, aucun mouvement de solde, historique immuable", async () => {
  const before = (await walletBalances(env.db, ORG)).find((w) => w.id === W["Caisse espèces"])!.balance;
  const r = await env.tx((t) => recordClosing(t, ORG, { walletId: W["Caisse espèces"], posId: pos, counts: { b10000: 9, b5000: 1, b1000: 0, p500: 9 } }));
  assert.equal(r.expected, before);
  assert.equal(r.counted, 99500);
  assert.equal(r.difference, 99500 - before);
  const after = (await walletBalances(env.db, ORG)).find((w) => w.id === W["Caisse espèces"])!.balance;
  assert.equal(after, before, "la clôture ne modifie jamais le solde");
  const list = await listClosings(env.db, ORG, pos);
  assert.equal(list[0].difference, r.difference);
  await assert.rejects(env.db.query(`UPDATE cash_closings SET counted = 0 WHERE id = $1`, [r.id]));
  await assert.rejects(env.db.query(`DELETE FROM cash_closings WHERE id = $1`, [r.id]));
});

test("clôture : refusée sur une puce électronique ou un autre point de vente", async () => {
  await assert.rejects(env.tx((t) => recordClosing(t, ORG, { walletId: W["Puce Orange Money"], posId: pos, counts: {} })), /caisses espèces/);
  await assert.rejects(env.tx((t) => recordClosing(t, ORG, { walletId: W["Caisse espèces"], posId: "autre_pdv", counts: {} })), /point de vente/);
  await assert.rejects(env.tx((t) => recordClosing(t, "org_x", { walletId: W["Caisse espèces"], posId: null, counts: {} })), /introuvable/);
});

test("autonomie : niveaux d'alerte", () => {
  assert.deepEqual(coverageLevel(50000, 0, 0), { days: null, level: "idle" });
  assert.equal(coverageLevel(0, 0, 0).level, "empty");
  assert.equal(coverageLevel(-10, 0, 0).level, "critical");
  assert.equal(coverageLevel(0, 10000, 5000).level, "critical");
  assert.equal(coverageLevel(20000, 10000, 25000).level, "critical", "ne peut pas servir une opération typique");
  assert.equal(coverageLevel(4000, 10000, 1000).level, "critical");
  assert.equal(coverageLevel(8000, 10000, 1000).level, "warning");
  assert.equal(coverageLevel(30000, 10000, 5000).level, "ok");
  assert.equal(coverageLevel(30000, 10000, 5000).days, 3);
});

test("autonomie et tendance : calculées à partir des opérations validées", async () => {
  const om = (await env.db.query(`SELECT id FROM services WHERE org_id = $1 AND name = 'Orange Money'`, [ORG])).rows[0].id;
  await rec({ type: "deposit", amount: 20000, serviceId: om });
  const cov = await liquidityForecast(env.db, ORG, pos);
  const puce = cov.find((c) => c.wallet.id === W["Puce Orange Money"])!;
  assert.ok(puce.dailyOut >= 20000);
  assert.equal(puce.level, "critical", "10 000 F restants < une opération typique de 20 000 F");
  const series = await dailySeries(env.db, ORG, pos, 14);
  assert.equal(series.length, 14);
  assert.equal(series.at(-1)!.count, 1);
  assert.equal(series.at(-1)!.volume, 20000);
});
