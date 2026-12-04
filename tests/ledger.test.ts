import { test, before } from "node:test";
import assert from "node:assert/strict";
import { makeTestDb } from "./helpers";
import { recordOperation, voidOperation, listCommitments, type RecordInput } from "../lib/ledger/core";
import { ensureOrgSetup } from "../lib/ledger/setup";
import { walletBalances, dashboardStats, pendingCommissions, debtTotals, searchOperations } from "../lib/ledger/queries";
import { issueReceipt } from "../lib/ledger/receipts";
import { BusinessError } from "../lib/domain/operations";
import type { Db } from "../lib/db-types";

const U = "user_1";
let env: Awaited<ReturnType<typeof makeTestDb>>;
let W: Record<string, string> = {};
let S: Record<string, string> = {};
let k = 0;
let POS = "";
const key = () => `k${++k}`;

async function rec(input: Omit<RecordInput, "idempotencyKey"> & { idempotencyKey?: string }) {
  return env.tx((t) => recordOperation(t, U, { idempotencyKey: key(), posId: POS, ...input }));
}
async function bal(name: string) {
  const list = await walletBalances(env.db, U);
  return list.find((w) => w.name === name)!.balance;
}

before(async () => {
  env = await makeTestDb();
  await env.db.query(`INSERT INTO "user" (id, name) VALUES ($1, 'Test')`, [U]);
  await env.db.query(`INSERT INTO organizations (id, name) VALUES ($1, 'Boutique Test')`, [U]);
  POS = String(await env.tx((t) => ensureOrgSetup(t, U, "Boutique Test")));
  const ws = await walletBalances(env.db, U);
  W = Object.fromEntries(ws.map((w) => [w.name, w.id]));
  const ss = await env.db.query(`SELECT id, name FROM services WHERE org_id = $1`, [U]);
  S = Object.fromEntries(ss.rows.map((r) => [r.name, r.id]));
});

test("initialisation : portefeuilles séparés, aucun solde inventé", async () => {
  const ws = await walletBalances(env.db, U);
  assert.equal(ws.length, 6);
  assert.ok(ws.every((w) => w.balance === 0));
  const tpl = await env.db.query(`SELECT count(*)::int AS n FROM receipt_templates WHERE org_id = $1 AND is_default`, [U]);
  assert.equal(tpl.rows[0].n, 6);
});

test("solde insuffisant : un dépôt sans float est refusé et rien n'est écrit", async () => {
  await assert.rejects(
    rec({ type: "deposit", amount: 10000, serviceId: S["Orange Money"] }),
    (e: unknown) => e instanceof BusinessError && /Solde insuffisant/.test((e as Error).message),
  );
  const n = await env.db.query(`SELECT count(*)::int AS n FROM transactions`);
  assert.equal(n.rows[0].n, 0);
});

test("soldes d'ouverture puis dépôt / retrait PDV", async () => {
  await rec({ type: "opening", amount: 100000, walletId: W["Caisse espèces"], sign: 1 });
  await rec({ type: "opening", amount: 200000, walletId: W["Puce Orange Money"], sign: 1 });
  await rec({ type: "opening", amount: 30000, walletId: W["Caisse de gestion"], sign: 1 });

  await rec({
    type: "deposit",
    amount: 50000,
    fee: 0,
    commission: 250,
    serviceId: S["Orange Money"],
    externalRef: "OM-ABC-1",
    customerName: "Awa",
  });
  assert.equal(await bal("Caisse espèces"), 150000);
  assert.equal(await bal("Puce Orange Money"), 150000);

  await rec({ type: "withdrawal", amount: 20000, fee: 200, commission: 100, serviceId: S["Orange Money"], externalRef: "OM-XYZ-2" });
  assert.equal(await bal("Caisse espèces"), 150000 - 19800);
  assert.equal(await bal("Puce Orange Money"), 170000);
  // Les espèces personnelles ne bougent pas
  assert.equal(await bal("Caisse de gestion"), 30000);
});

test("double comptage impossible : même référence opérateur ou même clé d'idempotence", async () => {
  await assert.rejects(
    rec({ type: "deposit", amount: 1000, serviceId: S["Orange Money"], externalRef: "om-abc-1" }),
    /déjà enregistrée/,
  );
  const a = await rec({ type: "received", amount: 1000, walletId: W["Caisse de gestion"], idempotencyKey: "same" });
  const b = await rec({ type: "received", amount: 1000, walletId: W["Caisse de gestion"], idempotencyKey: "same" });
  assert.equal(a.id, b.id);
  assert.equal(await bal("Caisse de gestion"), 31000);
});

test("séparation stricte : pas d'opération de gestion (avance, argent remis) sur une caisse PDV", async () => {
  await assert.rejects(rec({ type: "given", amount: 500, walletId: W["Caisse espèces"] }), /séparation/);
  await assert.rejects(rec({ type: "advance", amount: 500, walletId: W["Caisse espèces"], personId: null }), /séparation/);
});

test("dépense du PDV : payée depuis la caisse du PDV, comptée à part, jamais dans le revenu", async () => {
  const before = await bal("Caisse espèces");
  const t = await rec({ type: "expense", amount: 500, walletId: W["Caisse espèces"], category: "Transport" });
  assert.equal(t.scope, "pdv");
  assert.equal(t.pos_id, POS);
  assert.equal(await bal("Caisse espèces"), before - 500);
});

test("tableau de bord : volumes, revenus et commissions à percevoir distincts", async () => {
  const s = await dashboardStats(env.db, U, new Date(Date.now() - 86400000), new Date(Date.now() + 86400000));
  assert.deepEqual(s.deposits, { count: 1, volume: 50000 });
  assert.deepEqual(s.withdrawals, { count: 1, volume: 20000 });
  assert.equal(s.fees, 200);
  assert.equal(s.commissions, 350);
  assert.equal(s.revenue, 550); // jamais 70 000
  assert.equal(s.pdvExpenses, 500);
  assert.equal(s.personalIn, 1000); // les soldes d'ouverture (internes) ne sont pas des entrées
  const pc = await pendingCommissions(env.db, U);
  const om = pc.find((p) => p.service_name === "Orange Money")!;
  assert.equal(om.pending, 350);
  await rec({ type: "commission_payout", amount: 350, serviceId: S["Orange Money"] });
  const pc2 = await pendingCommissions(env.db, U);
  assert.equal(pc2.find((p) => p.service_name === "Orange Money")!.pending, 0);
  assert.equal(await bal("Puce Orange Money"), 170350);
  const s2 = await dashboardStats(env.db, U, new Date(Date.now() - 86400000), new Date(Date.now() + 86400000));
  assert.equal(s2.revenue, 550); // le versement n'est pas un second revenu
});

test("avance, remboursements partiels liés, solde restant et sur-remboursement refusé", async () => {
  const p = await env.db.query(`INSERT INTO persons (id, org_id, name) VALUES ('p1', $1, 'Koffi') RETURNING id`, [U]);
  const personId = p.rows[0].id;
  await assert.rejects(rec({ type: "advance", amount: 10000, walletId: W["Caisse de gestion"] }), /Personne requise/);
  const adv = await rec({ type: "advance", amount: 10000, walletId: W["Caisse de gestion"], personId, motive: "Loyer" });
  const [c] = await listCommitments(env.db, U, { personId });
  assert.equal(c.direction, "receivable");
  assert.equal(c.remaining, 10000);

  await rec({ type: "repayment", amount: 4000, commitmentId: c.id, walletId: W["Caisse de gestion"] });
  await assert.rejects(
    rec({ type: "repayment", amount: 7000, commitmentId: c.id, walletId: W["Caisse de gestion"] }),
    /dépasse le solde restant/,
  );
  const r2 = await rec({ type: "repayment", amount: 6000, commitmentId: c.id, walletId: W["Caisse de gestion"] });
  const [c2] = await listCommitments(env.db, U, { personId });
  assert.equal(c2.remaining, 0);
  await assert.rejects(rec({ type: "repayment", amount: 1, commitmentId: c.id, walletId: W["Caisse de gestion"] }), /soldé/);

  // L'avance ne peut pas être annulée tant que des remboursements sont valides
  await assert.rejects(env.tx((t) => voidOperation(t, U, adv.id, "erreur")), /remboursements validés/);
  await env.tx((t) => voidOperation(t, U, r2.id, "Saisie en double"));
  const [c3] = await listCommitments(env.db, U, { personId });
  assert.equal(c3.remaining, 6000);

  // Emprunt (argent reçu à rembourser)
  await rec({ type: "received", amount: 15000, walletId: W["Caisse de gestion"], personId, createCommitment: "payable" });
  const t = await debtTotals(env.db, U);
  assert.equal(t.toCollect, 6000);
  assert.equal(t.toRepay, 15000);
});

test("annulation tracée : opération conservée, soldes recalculés, suppression interdite", async () => {
  const before = await bal("Caisse de gestion");
  const e = await rec({ type: "expense", amount: 2500, walletId: W["Caisse de gestion"], category: "Transport" });
  assert.equal(await bal("Caisse de gestion"), before - 2500);
  await assert.rejects(env.tx((t) => voidOperation(t, U, e.id, "")), /motif/);
  await env.tx((t) => voidOperation(t, U, e.id, "Mauvais montant"));
  assert.equal(await bal("Caisse de gestion"), before);
  const row = await env.db.query(`SELECT status, void_reason FROM transactions WHERE id = $1`, [e.id]);
  assert.equal(row.rows[0].status, "voided");
  await assert.rejects(env.db.query(`DELETE FROM transactions WHERE id = $1`, [e.id]), /interdite/);
  await assert.rejects(env.db.query(`UPDATE transactions SET amount = 1 WHERE id = $1`, [e.id]), /aucune modification/);
  const logs = await env.db.query(`SELECT action FROM audit_logs WHERE entity_id = $1 ORDER BY id`, [e.id]);
  assert.deepEqual(logs.rows.map((r) => r.action), ["transaction.create", "transaction.void"]);
  // Correction liée
  const fix = await rec({ type: "expense", amount: 2000, walletId: W["Caisse de gestion"], replacesId: e.id });
  assert.equal(fix.replaces_id, e.id);
  // Une opération validée ne se modifie pas
  await assert.rejects(env.db.query(`UPDATE transactions SET amount = 1 WHERE id = $1`, [fix.id]), /ne se modifie pas/);
});

test("reçu : instantané figé, inchangé après modification du modèle, immuable en base", async () => {
  const ops = await searchOperations(env.db, U, { type: "deposit" });
  const dep = ops.items[0];
  const r = await env.tx((t: Db) => issueReceipt(t, U, dep.id));
  const snap1 = (await env.db.query(`SELECT snapshot, sha256 FROM receipts WHERE id = $1`, [r.id])).rows[0];
  assert.equal(snap1.snapshot.operation.amount, 50000);
  assert.equal(snap1.snapshot.operation.cashAmount, 50000);
  assert.equal(snap1.snapshot.config.businessName, "Boutique Test");

  await env.db.query(
    `UPDATE receipt_templates SET config = jsonb_set(config, '{businessName}', '"Nouveau nom"'), version = version + 1
      WHERE org_id = $1 AND receipt_kind = 'deposit'`,
    [U],
  );
  const snapAfter = (await env.db.query(`SELECT snapshot, sha256 FROM receipts WHERE id = $1`, [r.id])).rows[0];
  assert.equal(snapAfter.snapshot.config.businessName, "Boutique Test");
  assert.equal(snapAfter.sha256, snap1.sha256);
  await assert.rejects(env.db.query(`UPDATE receipts SET format = 'A4' WHERE id = $1`, [r.id]), /interdite/);
  await assert.rejects(env.db.query(`DELETE FROM receipts WHERE id = $1`, [r.id]), /interdite/);

  const r2 = await env.tx((t: Db) => issueReceipt(t, U, dep.id));
  const s2 = (await env.db.query(`SELECT snapshot FROM receipts WHERE id = $1`, [r2.id])).rows[0];
  assert.equal(s2.snapshot.config.businessName, "Nouveau nom");
  assert.notEqual(r2.number, r.number);
});

test("cohérence globale : somme des soldes = somme des mouvements validés", async () => {
  const ws = await walletBalances(env.db, U, true);
  const total = ws.reduce((s, w) => s + w.balance, 0);
  const m = await env.db.query(
    `SELECT COALESCE(SUM(m.amount),0)::bigint AS s FROM cash_movements m JOIN transactions t ON t.id = m.transaction_id WHERE t.status = 'validated'`,
  );
  assert.equal(total, Number(m.rows[0].s));
});
