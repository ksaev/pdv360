// Tests PDV 360 : isolation multi-organisation, références opérateur, confirmation,
// vérification publique des reçus, synchronisation hors ligne, permissions, ESC/POS.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { makeTestDb } from "./helpers";
import { recordOperation, voidOperation, type RecordInput } from "../lib/ledger/core";
import { ensureOrgSetup, createPointOfSale } from "../lib/ledger/setup";
import { walletBalances, searchOperations } from "../lib/ledger/queries";
import { issueReceipt } from "../lib/ledger/receipts";
import { setOperatorReference, confirmOperation, referenceHistory, currentReference } from "../lib/ledger/references";
import { verifyReceipt } from "../lib/ledger/verify";
import { processPushItem, type SyncActor } from "../lib/sync/server";
import { can, canAssignRole } from "../lib/tenancy/permissions";
import { BusinessError } from "../lib/domain/operations";
import { EscPos, transliterate, wrap, labelValue, encodeText, rgbaToRaster } from "../lib/print/escpos";
import { receiptToEscPos, testPage } from "../lib/print/receipt-escpos";
import type { ReceiptSnapshot } from "../lib/receipts/types";

const A = "org_a";
const B = "org_b";
let env: Awaited<ReturnType<typeof makeTestDb>>;
const pos: Record<string, string> = {};
const W: Record<string, Record<string, string>> = { [A]: {}, [B]: {} };
const S: Record<string, Record<string, string>> = { [A]: {}, [B]: {} };
let k = 0;
const key = () => `pdv360-key-${++k}`;

function rec(org: string, input: Omit<RecordInput, "idempotencyKey" | "posId"> & { idempotencyKey?: string; posId?: string }) {
  return env.tx((t) => recordOperation(t, org, { idempotencyKey: key(), posId: pos[org], ...input }));
}
const isBusiness = (re: RegExp) => (e: unknown) => e instanceof BusinessError && re.test((e as Error).message);

before(async () => {
  env = await makeTestDb();
  for (const org of [A, B]) {
    await env.db.query(`INSERT INTO "user" (id, name, email) VALUES ($1, $2, $3)`, [`u_${org}`, `Gérant ${org}`, `${org}@test.local`]);
    await env.db.query(`INSERT INTO organizations (id, name) VALUES ($1, $2)`, [org, `Entreprise ${org}`]);
    pos[org] = String(await env.tx((t) => ensureOrgSetup(t, org, `Entreprise ${org}`)));
    for (const w of await walletBalances(env.db, org)) W[org][w.name] = w.id;
    const ss = await env.db.query(`SELECT id, name FROM services WHERE org_id = $1`, [org]);
    S[org] = Object.fromEntries(ss.rows.map((r) => [r.name, r.id]));
    await rec(org, { type: "opening", amount: 500000, walletId: W[org]["Caisse espèces"], sign: 1 });
    await rec(org, { type: "opening", amount: 500000, walletId: W[org]["Puce Orange Money"], sign: 1 });
  }
});

// ------------------------------------------------------------------ isolation
test("isolation : chaque organisation ne voit que ses portefeuilles et opérations", async () => {
  const wa = await walletBalances(env.db, A);
  const wb = await walletBalances(env.db, B);
  assert.ok(wa.length > 0 && wb.length > 0);
  assert.ok(!wa.some((w) => wb.some((x) => x.id === w.id)));
  const oa = await searchOperations(env.db, A, { limit: 100 });
  assert.ok(oa.items.length > 0);
  const ids = new Set((await env.db.query(`SELECT id FROM transactions WHERE org_id = $1`, [B])).rows.map((r) => r.id));
  assert.ok(oa.items.every((o) => !ids.has(o.id)));
});

test("isolation : impossible d'utiliser un portefeuille ou un opérateur d'une autre organisation", async () => {
  await assert.rejects(rec(B, { type: "opening", amount: 1000, walletId: W[A]["Caisse espèces"], sign: 1 }));
  await assert.rejects(rec(B, { type: "deposit", amount: 1000, serviceId: S[A]["Orange Money"] }));
  await assert.rejects(rec(B, { type: "deposit", amount: 1000, serviceId: S[B]["Orange Money"], posId: pos[A] }));
});

test("isolation : référence, confirmation et reçu refusés sur l'opération d'une autre organisation", async () => {
  const op = await rec(A, { type: "deposit", amount: 10000, serviceId: S[A]["Orange Money"] });
  await assert.rejects(env.tx((t) => setOperatorReference(t, B, op.id, "REF-CROSS-ORG", null)), isBusiness(/introuvable/));
  await assert.rejects(env.tx((t) => confirmOperation(t, B, op.id, null)), isBusiness(/introuvable/));
  await assert.rejects(env.tx((t) => issueReceipt(t, B, op.id)), isBusiness(/introuvable/));
  await assert.rejects(env.tx((t) => voidOperation(t, B, op.id, "tentative")));
});

test("points de vente : soldes séparés par PDV", async () => {
  const p2 = await env.tx((t) => createPointOfSale(t, A, "Kiosque 2"));
  const list = await walletBalances(env.db, A, false, p2);
  const cash2 = list.find((w) => w.pos_id === p2 && w.kind === "cash")!;
  assert.equal(cash2.balance, 0);
  // Un dépôt sur le PDV 2 sans float est refusé même si le PDV principal en a.
  await assert.rejects(rec(A, { type: "deposit", amount: 1000, serviceId: S[A]["Orange Money"], posId: p2 }), isBusiness(/Solde insuffisant/));
});

// ------------------------------------------------------------------ références opérateur
test("référence opérateur : ajout, unicité, correction motivée, historique, montants inchangés", async () => {
  const op = await rec(A, { type: "withdrawal", amount: 20000, fee: 200, serviceId: S[A]["Orange Money"] });
  const before = (await env.db.query(`SELECT amount, fee FROM transactions WHERE id = $1`, [op.id])).rows[0];
  await env.tx((t) => setOperatorReference(t, A, op.id, "OM-2412-001", null));
  assert.equal(await currentReference(env.db, op.id), "OM-2412-001");

  const other = await rec(A, { type: "withdrawal", amount: 5000, serviceId: S[A]["Orange Money"] });
  await assert.rejects(env.tx((t) => setOperatorReference(t, A, other.id, "om-2412-001", null)), isBusiness(/déjà associée/));

  await assert.rejects(env.tx((t) => setOperatorReference(t, A, op.id, "OM-2412-002", "")), isBusiness(/motif/));
  await env.tx((t) => setOperatorReference(t, A, op.id, "OM-2412-002", "faute de frappe"));
  const hist = await referenceHistory(env.db, A, op.id);
  assert.equal(hist.length, 2);
  assert.equal(hist[1].previous, "OM-2412-001");
  const after = (await env.db.query(`SELECT amount, fee FROM transactions WHERE id = $1`, [op.id])).rows[0];
  assert.deepEqual(after, before);
  // L'historique est en ajout seul
  await assert.rejects(env.db.query(`UPDATE operator_references SET reference = 'X' WHERE transaction_id = $1`, [op.id]));
  await assert.rejects(env.db.query(`DELETE FROM operator_references WHERE transaction_id = $1`, [op.id]));
});

// ------------------------------------------------------------------ confirmation
test("confirmation manuelle : une seule fois, jamais sur une opération annulée", async () => {
  const op = await rec(A, { type: "deposit", amount: 3000, serviceId: S[A]["Orange Money"] });
  await env.tx((t) => confirmOperation(t, A, op.id, "vu sur relevé"));
  await assert.rejects(env.tx((t) => confirmOperation(t, A, op.id, null)), isBusiness(/déjà confirmée/));
  const op2 = await rec(A, { type: "deposit", amount: 3000, serviceId: S[A]["Orange Money"] });
  await env.tx((t) => voidOperation(t, A, op2.id, "erreur de saisie"));
  await assert.rejects(env.tx((t) => confirmOperation(t, A, op2.id, null)), isBusiness(/annulée/));
});

// ------------------------------------------------------------------ vérification publique
test("vérification QR : authentique, remplacé, annulé, introuvable, intégrité", async () => {
  const op = await rec(A, { type: "deposit", amount: 7000, serviceId: S[A]["Orange Money"] });
  const r1 = await env.tx((t) => issueReceipt(t, A, op.id));
  assert.match(r1.token, /^[A-Za-z0-9_-]{40,}$/);
  let v = await verifyReceipt(env.db, r1.token);
  assert.equal(v.status, "authentic");
  assert.ok(v.status === "authentic" && v.integrity === "ok" && v.amount === 7000);

  const r2 = await env.tx((t) => issueReceipt(t, A, op.id));
  v = await verifyReceipt(env.db, r1.token);
  assert.equal(v.status, "replaced");
  assert.ok(v.status === "replaced" && v.latestToken === r2.token && v.versions === 2 && v.version === 1);

  await env.tx((t) => voidOperation(t, A, op.id, "client a annulé"));
  assert.equal((await verifyReceipt(env.db, r2.token)).status, "voided");
  assert.equal((await verifyReceipt(env.db, "x".repeat(43))).status, "not_found");
  assert.equal((await verifyReceipt(env.db, "../../etc")).status, "not_found");
});

// ------------------------------------------------------------------ synchronisation
const agent = (org: string): SyncActor => ({ orgId: org, userId: `u_${org}`, role: "agent", allowedPos: [pos[org]] });
const uuid = () => crypto.randomUUID();

test("sync : un renvoi du même clientId ne crée jamais de doublon", async () => {
  const clientId = uuid();
  const item = {
    clientId,
    kind: "operation" as const,
    createdAt: new Date().toISOString(),
    offline: true,
    posId: pos[A],
    payload: { type: "deposit", amount: 15000, fee: 0, commission: 75, serviceId: S[A]["Orange Money"], issueReceipt: true },
  };
  const first = await processPushItem(env.tx, agent(A), item, "device-1");
  assert.equal(first.status, "synced");
  assert.ok(first.receiptToken);
  const second = await processPushItem(env.tx, agent(A), item, "device-1");
  assert.equal(second.status, "synced");
  assert.equal(second.duplicate, true);
  assert.equal(second.id, first.id);
  const n = await env.db.query(`SELECT count(*)::int AS n, max(origin) AS origin FROM transactions WHERE idempotency_key = $1`, [clientId]);
  assert.equal(n.rows[0].n, 1);
  assert.equal(n.rows[0].origin, "offline");
});

test("sync : conflits explicites (solde, PDV non autorisé, rôle, type) sans rien écrire", async () => {
  const base = { kind: "operation" as const, createdAt: new Date().toISOString(), offline: true };
  const big = await processPushItem(env.tx, agent(B), { ...base, clientId: uuid(), posId: pos[B], payload: { type: "deposit", amount: 9_000_000, serviceId: S[B]["Orange Money"] } }, null);
  assert.equal(big.status, "conflict");
  assert.match(big.message ?? "", /Solde insuffisant/);

  const foreign = await processPushItem(env.tx, agent(B), { ...base, clientId: uuid(), posId: pos[A], payload: { type: "deposit", amount: 1000, serviceId: S[B]["Orange Money"] } }, null);
  assert.equal(foreign.status, "conflict");

  const viewer = await processPushItem(env.tx, { ...agent(B), role: "viewer" }, { ...base, clientId: uuid(), posId: pos[B], payload: { type: "deposit", amount: 1000, serviceId: S[B]["Orange Money"] } }, null);
  assert.equal(viewer.status, "conflict");

  const expense = await processPushItem(env.tx, agent(B), { ...base, clientId: uuid(), posId: pos[B], payload: { type: "expense", amount: 1000, walletId: W[B]["Caisse espèces"] } }, null);
  assert.equal(expense.status, "conflict");

  const bad = await processPushItem(env.tx, agent(B), { ...base, clientId: "nope", posId: pos[B], payload: {} }, null);
  assert.equal(bad.status, "conflict");
});

test("sync : ticket d'assistance idempotent", async () => {
  const clientId = uuid();
  const item = { clientId, kind: "ticket" as const, createdAt: new Date().toISOString(), payload: { subject: "Imprimante", category: "incident", message: "Le QR ne sort pas" } };
  const a = await processPushItem(env.tx, agent(A), item, null);
  const b = await processPushItem(env.tx, agent(A), item, null);
  assert.equal(a.status, "synced");
  assert.equal(a.ticketId, b.ticketId);
  const n = await env.db.query(`SELECT count(*)::int AS n FROM support_tickets WHERE client_id = $1`, [clientId]);
  assert.equal(n.rows[0].n, 1);
});

// ------------------------------------------------------------------ permissions
test("permissions : matrice des rôles", () => {
  assert.equal(can("agent", "op.create"), true);
  assert.equal(can("agent", "op.void"), false);
  assert.equal(can("agent", "op.confirm"), false);
  assert.equal(can("agent", "funds.manage"), false);
  assert.equal(can("agent", "pos.all"), false);
  assert.equal(can("viewer", "op.create"), false);
  assert.equal(can("viewer", "report.view"), true);
  assert.equal(can("manager", "pos.manage"), false);
  assert.equal(can("owner", "pos.manage"), true);
  assert.equal(can(null, "op.create"), false);
  assert.equal(canAssignRole("manager", "agent"), true);
  assert.equal(canAssignRole("manager", "manager"), false);
  assert.equal(canAssignRole("owner", "owner"), false);
  assert.equal(canAssignRole("agent", "viewer"), false);
});

// ------------------------------------------------------------------ ESC/POS
test("ESC/POS : translittération, découpage, alignement libellé/valeur", () => {
  assert.equal(transliterate("Reçu n° 12 — été à Abidjan"), "Recu no 12 - ete a Abidjan");
  assert.deepEqual(wrap("un deux trois quatre", 9), ["un deux", "trois", "quatre"]);
  const [line] = labelValue("Montant", "25 000 FCFA", 32);
  assert.equal(line.length, 32);
  assert.ok(line.startsWith("Montant") && line.endsWith("25 000 FCFA"));
  assert.deepEqual(encodeText("é", "cp850"), [0x82]);
  assert.deepEqual(encodeText("é", "ascii"), [0x65]);
});

test("ESC/POS : init, QR GS ( k, raster GS v 0 et coupe", () => {
  const p = new EscPos(58, "ascii");
  const raster = rgbaToRaster(new Uint8ClampedArray(16 * 2 * 4).fill(0).map((_, i) => (i % 4 === 3 ? 255 : 0)), 16, 2);
  assert.equal(raster.widthBytes, 2);
  assert.ok(raster.bits.every((b) => b === 0xff));
  const bytes = p.raster(raster.bits, raster.widthBytes, raster.height).qr("https://x.test/v/abc").cut().build();
  const hex = Buffer.from(bytes).toString("hex");
  assert.ok(hex.startsWith("1b40"));
  assert.ok(hex.includes("1d763000020002"));
  assert.ok(hex.includes("1d286b0400314132"));
  assert.ok(hex.includes(Buffer.from("https://x.test/v/abc").toString("hex")));
  assert.ok(hex.endsWith("1d564200"));
});

test("ESC/POS : reçu complet avec QR de vérification et mention KSTA", async () => {
  const op = await rec(A, { type: "deposit", amount: 12500, fee: 100, serviceId: S[A]["Orange Money"], customerName: "Aïcha" });
  const r = await env.tx((t) => issueReceipt(t, A, op.id));
  const snap = (await env.db.query(`SELECT snapshot FROM receipts WHERE id = $1`, [r.id])).rows[0].snapshot as ReceiptSnapshot;
  const text = Buffer.from(receiptToEscPos(snap, { paper: 58, charset: "ascii", fingerprint: r.sha256 })).toString("latin1");
  assert.ok(text.includes(`/v/${r.token}`));
  assert.ok(text.includes("by KSTA GROUP"));
  assert.ok(text.includes("Aicha"));
  assert.ok(text.includes("12 500") || text.includes("12500"));
  const t80 = testPage(80, "cp850");
  assert.ok(Buffer.from(t80).toString("hex").startsWith("1b401b7402"));
});
