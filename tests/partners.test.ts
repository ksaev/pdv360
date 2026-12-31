// Comptes associés : double confirmation, soldes symétriques, lien avec les caisses, cloisonnement.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { makeTestDb } from "./helpers";
import { ensureOrgSetup } from "../lib/ledger/setup";
import { recordOperation, voidOperation } from "../lib/ledger/core";
import { walletBalances, dashboardStats } from "../lib/ledger/queries";
import { BusinessError } from "../lib/domain/operations";
import {
  answerVoid, cancelMovement, closePartnership, confirmMovement, countToAnswer, createPartnership, declareMovement, findPartnerInvite,
  joinPartnership, listPartners, partnerMovements, refuseMovement, renewPartnerLink, requestVoid, type DeclareInput,
} from "../lib/ledger/partners";

const A = "org_moi";
const B = "org_associe";
const C = "org_tiers";
const later = () => new Date(Date.now() + 86400000);
let env: Awaited<ReturnType<typeof makeTestDb>>;
const W: Record<string, Record<string, string>> = {};
let pid = "";
let k = 0;

const isBusiness = (re: RegExp) => (e: unknown) => e instanceof BusinessError && re.test((e as Error).message);
const declare = (org: string, i: Partial<DeclareInput> & { iPaid: boolean; amount: number }) =>
  env.tx((t) => declareMovement(t, org, pid, { idempotencyKey: `cle-${++k}`, kind: "transfer", channel: "cash", ...i }));
const balance = async (org: string) => (await listPartners(env.db, org, pid))[0].balance;
const wallet = async (org: string, name: string) => (await walletBalances(env.db, org)).find((w) => w.name === name)!.balance;

before(async () => {
  env = await makeTestDb();
  for (const org of [A, B, C]) {
    await env.db.query(`INSERT INTO "user" (id, name, email) VALUES ($1, $1, $2)`, [`u_${org}`, `${org}@test.local`]);
    await env.db.query(`INSERT INTO organizations (id, name) VALUES ($1, $1)`, [org]);
    await env.tx((t) => ensureOrgSetup(t, org, org));
    W[org] = Object.fromEntries((await walletBalances(env.db, org)).map((w) => [w.name, w.id]));
    for (const n of ["Caisse espèces", "Puce Wave"])
      await env.tx((t) => recordOperation(t, org, { idempotencyKey: `ouv-${org}-${n}`, type: "opening", amount: 100000, walletId: W[org][n], sign: 1 }));
  }
  pid = await env.tx((t) => createPartnership(t, A, { partnerName: "Koffi", myName: "Moi", tokenHash: "h1", expiresAt: later() }));
});

test("invitation : lien à usage unique, renouvelable, refusé à soi-même", async () => {
  await env.tx((t) => renewPartnerLink(t, A, pid, "h2", later()));
  assert.equal(await findPartnerInvite(env.db, "h1"), null);
  await assert.rejects(env.tx((t) => joinPartnership(t, A, "u_a", "h2")), isBusiness(/votre associé/));
  await env.tx((t) => joinPartnership(t, B, "u_b", "h2"));
  await assert.rejects(env.tx((t) => joinPartnership(t, C, "u_c", "h2")), isBusiness(/invalide/));
  assert.equal((await listPartners(env.db, B))[0].name, "Moi");
});

test("invitation expirée : refusée", async () => {
  await env.tx((t) => createPartnership(t, C, { partnerName: "X", myName: "C", tokenHash: "vieux", expiresAt: new Date(Date.now() - 1000) }));
  assert.equal(await findPartnerInvite(env.db, "vieux"), null);
  await assert.rejects(env.tx((t) => joinPartnership(t, B, "u_b", "vieux")), isBusiness(/expiré/));
});

test("il m'envoie de l'UV : rien ne compte avant ma confirmation, puis je lui dois la somme", async () => {
  const m = await declare(B, { iPaid: true, amount: 50000, channel: "uv", operator: "Wave", walletId: W[B]["Puce Wave"] });
  assert.equal(await balance(A), 0);
  assert.equal(await countToAnswer(env.db, A), 1);
  assert.equal(await countToAnswer(env.db, B), 0);
  await assert.rejects(env.tx((t) => confirmMovement(t, B, m.id)), isBusiness(/associé de confirmer/));
  await env.tx((t) => confirmMovement(t, A, m.id, W[A]["Puce Wave"]));
  assert.equal(await balance(A), -50000);
  assert.equal(await balance(B), 50000);
  assert.equal(await wallet(A, "Puce Wave"), 150000);
  assert.equal(await wallet(B, "Puce Wave"), 50000);
  await assert.rejects(env.tx((t) => confirmMovement(t, A, m.id)), isBusiness(/déjà reçu/));
});

test("je lui rends une partie : la dette baisse après SA confirmation", async () => {
  const m = await declare(A, { iPaid: true, amount: 20000, walletId: W[A]["Caisse espèces"] });
  assert.equal(await balance(A), -50000);
  await env.tx((t) => confirmMovement(t, B, m.id));
  assert.equal(await balance(A), -30000);
  assert.equal(await balance(B), 30000);
  assert.equal(await wallet(A, "Caisse espèces"), 80000);
});

test("il recharge quelqu'un pour moi : je lui dois, sans entrée dans mes caisses", async () => {
  await assert.rejects(declare(B, { iPaid: true, amount: 5000, kind: "third_party" }), isBusiness(/personne rechargée/));
  const m = await declare(B, { iPaid: true, amount: 5000, kind: "third_party", channel: "uv", operator: "Wave", beneficiaryPhone: "0700000000" });
  await assert.rejects(env.tx((t) => confirmMovement(t, A, m.id, W[A]["Puce Wave"])), isBusiness(/aucune de vos caisses/));
  await env.tx((t) => confirmMovement(t, A, m.id));
  assert.equal(await balance(A), -35000);
});

test("le solde s'inverse : c'est lui qui me doit", async () => {
  const m = await declare(A, { iPaid: true, amount: 60000 });
  await env.tx((t) => confirmMovement(t, B, m.id));
  assert.equal(await balance(A), 25000);
  assert.equal(await balance(B), -25000);
});

test("refus : motif exigé, solde intact, écriture de caisse du déclarant annulée", async () => {
  const before = await wallet(B, "Caisse espèces");
  const m = await declare(B, { iPaid: true, amount: 7000, walletId: W[B]["Caisse espèces"] });
  assert.equal(await wallet(B, "Caisse espèces"), before - 7000);
  await assert.rejects(env.tx((t) => refuseMovement(t, A, m.id, " ")), isBusiness(/pourquoi/));
  await env.tx((t) => refuseMovement(t, A, m.id, "Rien reçu"));
  assert.equal(await wallet(B, "Caisse espèces"), before);
  assert.equal(await balance(A), 25000);
  const seen = (await partnerMovements(env.db, B, { partnershipId: pid })).find((x) => x.id === m.id)!;
  assert.equal(seen.status, "refused");
  assert.equal(seen.events.at(-1)!.note, "Rien reçu");
});

test("refus alors que les fonds sont déjà réutilisés : le refus passe, l'écart est signalé", async () => {
  const cash = await wallet(B, "Caisse espèces");
  const m = await declare(B, { iPaid: false, amount: 10000, walletId: W[B]["Caisse espèces"] });
  await env.tx((t) => recordOperation(t, B, { idempotencyKey: "vide", type: "adjustment", motive: "sortie", amount: cash + 10000, walletId: W[B]["Caisse espèces"], sign: -1 }));
  await env.tx((t) => refuseMovement(t, A, m.id, "Je n'ai rien versé"));
  const seen = (await partnerMovements(env.db, B, { partnershipId: pid })).find((x) => x.id === m.id)!;
  assert.equal(seen.walletMismatch, true);
  assert.equal(await balance(A), 25000);
});

test("retrait d'une déclaration : par le déclarant seulement, avant réponse", async () => {
  const m = await declare(A, { iPaid: true, amount: 1000 });
  await assert.rejects(env.tx((t) => cancelMovement(t, B, m.id)), isBusiness(/déclarant/));
  await env.tx((t) => cancelMovement(t, A, m.id));
  await assert.rejects(env.tx((t) => confirmMovement(t, B, m.id)), isBusiness(/déjà reçu/));
});

test("annulation après confirmation : les deux doivent être d'accord", async () => {
  const cash = await wallet(A, "Caisse espèces");
  const m = await declare(A, { iPaid: true, amount: 3000, walletId: W[A]["Caisse espèces"] });
  await env.tx((t) => confirmMovement(t, B, m.id));
  const txId = (await partnerMovements(env.db, A, { partnershipId: pid })).find((x) => x.id === m.id)!.myTxId!;
  await assert.rejects(env.tx((t) => voidOperation(t, A, txId, "contournement")), isBusiness(/compte associé/));
  await env.tx((t) => requestVoid(t, A, m.id, "Mauvais montant"));
  assert.equal(await balance(A), 28000);
  await assert.rejects(env.tx((t) => answerVoid(t, A, m.id, true)), isBusiness(/associé d'accepter/));
  await env.tx((t) => answerVoid(t, B, m.id, false));
  await env.tx((t) => requestVoid(t, A, m.id, "Mauvais montant"));
  await env.tx((t) => answerVoid(t, B, m.id, true));
  assert.equal(await balance(A), 25000);
  assert.equal(await wallet(A, "Caisse espèces"), cash);
});

test("cloisonnement : un tiers ne voit ni ne touche rien, et mes caisses restent privées", async () => {
  const m = await declare(A, { iPaid: true, amount: 2000, walletId: W[A]["Caisse espèces"] });
  assert.equal((await listPartners(env.db, C, pid)).length, 0);
  assert.equal((await partnerMovements(env.db, C, { partnershipId: pid })).length, 0);
  await assert.rejects(env.tx((t) => confirmMovement(t, C, m.id)), isBusiness(/introuvable/));
  await assert.rejects(env.tx((t) => declareMovement(t, C, pid, { idempotencyKey: "x", kind: "transfer", iPaid: true, amount: 1, channel: "cash" })), isBusiness(/introuvable/));
  await assert.rejects(env.tx((t) => confirmMovement(t, B, m.id, W[A]["Caisse espèces"])), isBusiness(/introuvable/));
  const seen = (await partnerMovements(env.db, B, { partnershipId: pid })).find((x) => x.id === m.id)!;
  assert.equal(seen.myTxId, null);
  assert.equal(seen.myWallet, null);
  await env.tx((t) => confirmMovement(t, B, m.id));
});

test("double envoi : un seul mouvement", async () => {
  const i = { idempotencyKey: "double", iPaid: true, amount: 100 };
  const one = await declare(A, i);
  assert.equal((await declare(A, i)).id, one.id);
  await env.tx((t) => cancelMovement(t, A, one.id));
});

test("base : ni modification, ni suppression, ni changement de statut libre", async () => {
  const m = await declare(A, { iPaid: true, amount: 100 });
  await assert.rejects(env.db.query(`UPDATE partner_movements SET amount = 1 WHERE id = $1`, [m.id]));
  await assert.rejects(env.db.query(`DELETE FROM partner_movements WHERE id = $1`, [m.id]));
  await assert.rejects(env.db.query(`UPDATE partner_movements SET status = 'voided' WHERE id = $1`, [m.id]));
  await assert.rejects(env.db.query(`DELETE FROM partner_events`));
  await env.tx((t) => cancelMovement(t, A, m.id));
});

test("solde courant de chaque ligne = solde final, et les fonds d'associé ne sont pas un revenu", async () => {
  const list = await partnerMovements(env.db, A, { partnershipId: pid });
  assert.equal(list.find((x) => x.status === "confirmed")!.balanceAfter, await balance(A));
  const s = await dashboardStats(env.db, A, new Date(0), later());
  assert.equal(s.revenue, 0);
  assert.equal(s.personalIn + s.personalOut + s.pdvExpenses, 0);
});

test("clôture : seulement un compte soldé", async () => {
  await assert.rejects(env.tx((t) => closePartnership(t, A, pid)), isBusiness(/Soldez/));
  const m = await declare(B, { iPaid: true, amount: await balance(A) });
  await assert.rejects(env.tx((t) => closePartnership(t, A, pid)), isBusiness(/attendent/));
  await env.tx((t) => confirmMovement(t, A, m.id));
  await env.tx((t) => closePartnership(t, A, pid));
  await assert.rejects(declare(A, { iPaid: true, amount: 1 }), isBusiness(/clos/));
});
