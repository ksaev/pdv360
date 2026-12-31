// Comptes associés : registre commun à deux organisations, double confirmation.
// Toutes les écritures passent par ici, dans une transaction SQL (ctxTx).
//
// Ordre des verrous : le compte associé d'abord, puis les registres de caisse par ordre
// d'identifiant. Deux associés qui agissent en même temps ne peuvent pas se bloquer.
import type { Db, Row } from "../db-types";
import { newId } from "../db-types";
import { BusinessError } from "../domain/operations";
import { audit, lockLedger, recordOperation, voidOperation } from "./core";

export type Side = "a" | "b";
export type PartnerKind = "transfer" | "third_party" | "opening";
export type PartnerStatus = "pending" | "confirmed" | "refused" | "cancelled" | "voided";

type PartnershipRow = Row & {
  id: string;
  org_a: string;
  org_b: string | null;
  name_a: string;
  name_b: string;
  phone_a: string | null;
  phone_b: string | null;
  closed_at: Date | null;
};
type MovementRow = Row & {
  id: string;
  partnership_id: string;
  number: number;
  kind: PartnerKind;
  payer: Side;
  amount: number;
  channel: "cash" | "uv" | null;
  operator: string | null;
  external_ref: string | null;
  occurred_at: Date;
  declared_side: Side;
  status: PartnerStatus;
  void_side: Side | null;
  tx_a: string | null;
  tx_b: string | null;
};

const other = (s: Side): Side => (s === "a" ? "b" : "a");
const sideOf = (p: { org_a: string }, orgId: string): Side => (p.org_a === orgId ? "a" : "b");
const nameOf = (p: PartnershipRow, s: Side) => (s === "a" ? p.name_a : p.name_b);

async function lockPartnership(tx: Db, orgId: string, id: string) {
  const { rows } = await tx.query<PartnershipRow>(
    `SELECT * FROM partnerships WHERE id = $1 AND (org_a = $2 OR org_b = $2) FOR UPDATE`,
    [id, orgId],
  );
  if (!rows[0]) throw new BusinessError("Compte associé introuvable");
  return { p: rows[0], me: sideOf(rows[0], orgId) };
}

async function lockMovement(tx: Db, orgId: string, movementId: string) {
  const found = await tx.query<{ partnership_id: string }>(`SELECT partnership_id FROM partner_movements WHERE id = $1`, [movementId]);
  if (!found.rows[0]) throw new BusinessError("Mouvement introuvable");
  const { p, me } = await lockPartnership(tx, orgId, found.rows[0].partnership_id);
  const { rows } = await tx.query<MovementRow>(`SELECT * FROM partner_movements WHERE id = $1`, [movementId]);
  return { p, me, m: rows[0] };
}

async function event(tx: Db, movementId: string, side: Side, action: string, note?: string | null) {
  await tx.query(`INSERT INTO partner_events (movement_id, side, action, note) VALUES ($1,$2,$3,$4)`, [movementId, side, action, note?.trim() || null]);
}

function reasonOf(reason: string | null | undefined, label: string) {
  const r = reason?.trim() ?? "";
  if (r.length < 3) throw new BusinessError(label);
  return r;
}

// ------------------------------------------------------------------ compte

export async function createPartnership(
  tx: Db,
  orgId: string,
  input: { partnerName: string; partnerPhone?: string | null; myName: string; tokenHash: string; expiresAt: Date },
) {
  const id = newId("pn");
  await tx.query(
    `INSERT INTO partnerships (id, org_a, name_a, name_b, phone_b, token_hash, token_expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [id, orgId, input.myName, input.partnerName, input.partnerPhone ?? null, input.tokenHash, input.expiresAt],
  );
  await audit(tx, orgId, "partner.create", "partnership", id, { name: input.partnerName });
  return id;
}

/** Nouveau lien : l'ancien cesse aussitôt de fonctionner. */
export async function renewPartnerLink(tx: Db, orgId: string, id: string, tokenHash: string, expiresAt: Date) {
  const { p, me } = await lockPartnership(tx, orgId, id);
  if (me !== "a" || p.org_b) throw new BusinessError("Cet associé a déjà rejoint le compte");
  if (p.closed_at) throw new BusinessError("Ce compte est clos");
  await tx.query(`UPDATE partnerships SET token_hash = $2, token_expires_at = $3 WHERE id = $1`, [id, tokenHash, expiresAt]);
  await audit(tx, orgId, "partner.link", "partnership", id);
}

export async function findPartnerInvite(db: Db, tokenHash: string) {
  const { rows } = await db.query<{ id: string; org_a: string; name_a: string; name_b: string }>(
    `SELECT id, org_a, name_a, name_b FROM partnerships
      WHERE token_hash = $1 AND org_b IS NULL AND closed_at IS NULL AND token_expires_at > now()`,
    [tokenHash],
  );
  return rows[0] ?? null;
}

export async function joinPartnership(tx: Db, orgId: string, userId: string, tokenHash: string) {
  const { rows } = await tx.query<PartnershipRow>(
    `SELECT * FROM partnerships WHERE token_hash = $1 AND org_b IS NULL AND closed_at IS NULL AND token_expires_at > now() FOR UPDATE`,
    [tokenHash],
  );
  const p = rows[0];
  if (!p) throw new BusinessError("Lien invalide, expiré ou déjà utilisé");
  if (p.org_a === orgId) throw new BusinessError("Ce lien est destiné à votre associé, pas à votre propre entreprise");
  const dup = await tx.query(
    `SELECT 1 FROM partnerships WHERE closed_at IS NULL AND ((org_a = $1 AND org_b = $2) OR (org_a = $2 AND org_b = $1))`,
    [p.org_a, orgId],
  );
  if (dup.rows[0]) throw new BusinessError("Vous avez déjà un compte ouvert avec cet associé");
  await tx.query(`UPDATE partnerships SET org_b = $2, joined_by = $3, joined_at = now(), token_hash = NULL WHERE id = $1`, [p.id, orgId, userId]);
  await audit(tx, p.org_a, "partner.join", "partnership", p.id, { by: userId });
  await audit(tx, orgId, "partner.join", "partnership", p.id, { by: userId });
  return p.id;
}

export async function updatePartnerLabel(tx: Db, orgId: string, id: string, name: string, phone: string | null) {
  const { me } = await lockPartnership(tx, orgId, id);
  const o = other(me);
  await tx.query(`UPDATE partnerships SET name_${o} = $2, phone_${o} = $3 WHERE id = $1`, [id, name, phone]);
  await audit(tx, orgId, "partner.update", "partnership", id, { name, phone });
}

/** Un compte ne se clôt que soldé et sans rien en attente. L'historique reste consultable. */
export async function closePartnership(tx: Db, orgId: string, id: string) {
  const { p } = await lockPartnership(tx, orgId, id);
  if (p.closed_at) throw new BusinessError("Ce compte est déjà clos");
  const t = await partnerTotals(tx, id);
  if (t.open > 0) throw new BusinessError("Des mouvements attendent encore une réponse");
  if (t.balance !== 0) throw new BusinessError("Soldez d'abord le compte : il reste une somme due");
  await tx.query(`UPDATE partnerships SET closed_at = now(), token_hash = NULL WHERE id = $1`, [id]);
  await audit(tx, orgId, "partner.close", "partnership", id);
}

async function partnerTotals(db: Db, id: string) {
  const { rows } = await db.query<{ balance: number; open: number }>(
    `SELECT COALESCE(SUM(CASE WHEN payer = 'a' THEN amount ELSE -amount END) FILTER (WHERE status = 'confirmed'), 0) AS balance,
            COUNT(*) FILTER (WHERE status = 'pending' OR (status = 'confirmed' AND void_side IS NOT NULL)) AS open
       FROM partner_movements WHERE partnership_id = $1`,
    [id],
  );
  return { balance: Number(rows[0].balance), open: Number(rows[0].open) };
}

// ------------------------------------------------------------------ écritures de caisse

/** Enregistre l'effet du mouvement sur la caisse ou la puce choisie par ce côté (facultatif). */
async function post(tx: Db, orgId: string, p: PartnershipRow, m: MovementRow, side: Side, walletId: string) {
  // Un tiers rechargé, ou un solde de départ, n'entre dans aucune caisse de celui qui n'a pas payé.
  if (m.kind === "opening") throw new BusinessError("Un solde de départ ne touche aucune caisse");
  if (m.kind === "third_party" && side !== m.payer) throw new BusinessError("Cette recharge n'est entrée dans aucune de vos caisses");
  const t = await recordOperation(tx, orgId, {
    idempotencyKey: `partner:${m.id}:${side}`,
    type: side === m.payer ? "partner_out" : "partner_in",
    amount: m.amount,
    walletId,
    motive: `${nameOf(p, other(side))} · mouvement n° ${m.number}`,
    occurredAt: new Date(m.occurred_at),
  });
  await tx.query(`UPDATE partner_movements SET tx_${side} = $2 WHERE id = $1`, [m.id, t.id]);
}

/**
 * Annule les écritures de caisse liées. Si les fonds ont déjà été réutilisés, l'annulation
 * rendrait un solde négatif : l'écriture reste alors en place et le compte le signale,
 * sans empêcher l'autre associé de répondre.
 */
async function unpost(tx: Db, p: PartnershipRow, m: MovementRow, reason: string, strictSide?: Side) {
  const linked = (["a", "b"] as const)
    .map((side) => ({ side, org: side === "a" ? p.org_a : p.org_b, txId: side === "a" ? m.tx_a : m.tx_b }))
    .filter((x): x is { side: Side; org: string; txId: string } => !!x.org && !!x.txId)
    .sort((x, y) => (x.org < y.org ? -1 : 1));
  for (const l of linked) await lockLedger(tx, l.org);
  for (const l of linked) {
    await tx.query("SAVEPOINT partner_void");
    try {
      await voidOperation(tx, l.org, l.txId, reason);
      await tx.query("RELEASE SAVEPOINT partner_void");
    } catch (e) {
      if (!(e instanceof BusinessError) || l.side === strictSide) throw e;
      await tx.query("ROLLBACK TO SAVEPOINT partner_void");
    }
  }
}

// ------------------------------------------------------------------ mouvements

export type DeclareInput = {
  idempotencyKey: string;
  kind: PartnerKind;
  /** true : c'est moi qui ai versé (ou, pour un solde de départ, l'associé me doit). */
  iPaid: boolean;
  amount: number;
  channel?: "cash" | "uv" | null;
  operator?: string | null;
  beneficiaryName?: string | null;
  beneficiaryPhone?: string | null;
  externalRef?: string | null;
  note?: string | null;
  occurredAt?: Date | null;
  walletId?: string | null;
};

export async function declareMovement(tx: Db, orgId: string, partnershipId: string, input: DeclareInput) {
  const { p, me } = await lockPartnership(tx, orgId, partnershipId);
  if (p.closed_at) throw new BusinessError("Ce compte est clos");
  const dup = await tx.query<{ id: string; number: number }>(
    `SELECT id, number FROM partner_movements WHERE partnership_id = $1 AND idempotency_key = $2`,
    [partnershipId, input.idempotencyKey],
  );
  if (dup.rows[0]) return dup.rows[0];
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) throw new BusinessError("Saisissez un montant");
  const opening = input.kind === "opening";
  if (!opening && !input.channel) throw new BusinessError("Précisez : espèces ou UV");
  if (!opening && input.channel === "uv" && !input.operator?.trim()) throw new BusinessError("Choisissez l'opérateur");
  if (input.kind === "third_party" && !input.beneficiaryName?.trim() && !input.beneficiaryPhone?.trim())
    throw new BusinessError("Indiquez la personne rechargée (nom ou numéro)");
  const n = await tx.query<{ n: number }>(`SELECT COALESCE(MAX(number), 0) + 1 AS n FROM partner_movements WHERE partnership_id = $1`, [partnershipId]);
  const id = newId("pm");
  const { rows } = await tx.query<MovementRow>(
    `INSERT INTO partner_movements (id, partnership_id, number, idempotency_key, kind, payer, amount, channel, operator,
        beneficiary_name, beneficiary_phone, external_ref, note, occurred_at, declared_side)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
    [
      id,
      partnershipId,
      Number(n.rows[0].n),
      input.idempotencyKey,
      input.kind,
      input.iPaid ? me : other(me),
      input.amount,
      opening ? null : input.channel,
      !opening && input.channel === "uv" ? input.operator!.trim() : null,
      input.kind === "third_party" ? input.beneficiaryName?.trim() || null : null,
      input.kind === "third_party" ? input.beneficiaryPhone?.trim() || null : null,
      opening ? null : input.externalRef?.trim() || null,
      input.note?.trim() || null,
      input.occurredAt ?? new Date(),
      me,
    ],
  );
  const m = { ...rows[0], amount: Number(rows[0].amount) };
  await event(tx, id, me, "declared");
  if (input.walletId) await post(tx, orgId, p, m, me, input.walletId);
  await audit(tx, orgId, "partner.declare", "partner_movement", id, { kind: m.kind, amount: m.amount, payer: m.payer });
  return { id, number: m.number };
}

export async function confirmMovement(tx: Db, orgId: string, movementId: string, walletId?: string | null) {
  const { p, me, m } = await lockMovement(tx, orgId, movementId);
  if (m.status !== "pending") throw new BusinessError("Ce mouvement a déjà reçu une réponse");
  if (m.declared_side === me) throw new BusinessError("C'est à votre associé de confirmer");
  await tx.query(`UPDATE partner_movements SET status = 'confirmed', decided_at = now() WHERE id = $1`, [m.id]);
  await event(tx, m.id, me, "confirmed");
  if (walletId) await post(tx, orgId, p, { ...m, amount: Number(m.amount) }, me, walletId);
  await audit(tx, orgId, "partner.confirm", "partner_movement", m.id, { amount: m.amount });
}

export async function refuseMovement(tx: Db, orgId: string, movementId: string, reason: string) {
  const { p, me, m } = await lockMovement(tx, orgId, movementId);
  if (m.status !== "pending") throw new BusinessError("Ce mouvement a déjà reçu une réponse");
  if (m.declared_side === me) throw new BusinessError("Annulez plutôt votre propre déclaration");
  const r = reasonOf(reason, "Expliquez pourquoi vous refusez");
  await tx.query(`UPDATE partner_movements SET status = 'refused', decided_at = now() WHERE id = $1`, [m.id]);
  await event(tx, m.id, me, "refused", r);
  await unpost(tx, p, m, `Refusé par l'associé : ${r}`);
  await audit(tx, orgId, "partner.refuse", "partner_movement", m.id, { reason: r });
}

/** Le déclarant retire une déclaration restée sans réponse. */
export async function cancelMovement(tx: Db, orgId: string, movementId: string) {
  const { p, me, m } = await lockMovement(tx, orgId, movementId);
  if (m.status !== "pending") throw new BusinessError("Ce mouvement a déjà reçu une réponse");
  if (m.declared_side !== me) throw new BusinessError("Seul le déclarant peut retirer cette déclaration");
  await tx.query(`UPDATE partner_movements SET status = 'cancelled', decided_at = now() WHERE id = $1`, [m.id]);
  await event(tx, m.id, me, "cancelled");
  await unpost(tx, p, m, "Déclaration retirée", me);
  await audit(tx, orgId, "partner.cancel", "partner_movement", m.id);
}

/** Mouvement déjà confirmé : l'un demande l'annulation, l'autre doit l'accepter. */
export async function requestVoid(tx: Db, orgId: string, movementId: string, reason: string) {
  const { me, m } = await lockMovement(tx, orgId, movementId);
  if (m.status !== "confirmed") throw new BusinessError("Seul un mouvement confirmé peut être annulé d'un commun accord");
  if (m.void_side) throw new BusinessError("Une annulation est déjà demandée");
  const r = reasonOf(reason, "Indiquez le motif de l'annulation");
  await tx.query(`UPDATE partner_movements SET void_side = $2, void_reason = $3 WHERE id = $1`, [m.id, me, r]);
  await event(tx, m.id, me, "void_requested", r);
  await audit(tx, orgId, "partner.void_request", "partner_movement", m.id, { reason: r });
}

/** Réponse à la demande. Le demandeur peut aussi retirer sa propre demande (accept = false). */
export async function answerVoid(tx: Db, orgId: string, movementId: string, accept: boolean) {
  const { p, me, m } = await lockMovement(tx, orgId, movementId);
  if (m.status !== "confirmed" || !m.void_side) throw new BusinessError("Aucune annulation demandée");
  if (accept) {
    if (m.void_side === me) throw new BusinessError("C'est à votre associé d'accepter l'annulation");
    await tx.query(`UPDATE partner_movements SET status = 'voided', decided_at = now() WHERE id = $1`, [m.id]);
    await event(tx, m.id, me, "voided");
    await unpost(tx, p, m, `Annulé d'un commun accord : ${m.void_reason}`);
  } else {
    await tx.query(`UPDATE partner_movements SET void_side = NULL, void_reason = NULL WHERE id = $1`, [m.id]);
    await event(tx, m.id, me, "void_declined");
  }
  await audit(tx, orgId, accept ? "partner.void" : "partner.void_decline", "partner_movement", m.id);
}

// ------------------------------------------------------------------ lectures
// Chaque lecture est exprimée du point de vue de l'organisation qui consulte.

export type PartnerAccount = {
  id: string;
  name: string;
  phone: string | null;
  joined: boolean;
  closed: boolean;
  /** Positif : l'associé me doit. Négatif : je lui dois. */
  balance: number;
  /** Versé par moi / reçu de lui, confirmés. */
  given: number;
  received: number;
  toAnswer: number;
  waiting: number;
  lastAt: Date | null;
  createdAt: Date;
};

const TO_ANSWER = `((m.status = 'pending' AND m.declared_side <> v.me) OR (m.status = 'confirmed' AND m.void_side IS NOT NULL AND m.void_side <> v.me))`;
const WAITING = `((m.status = 'pending' AND m.declared_side = v.me) OR (m.status = 'confirmed' AND m.void_side = v.me))`;

export async function listPartners(db: Db, orgId: string, id?: string): Promise<PartnerAccount[]> {
  const { rows } = await db.query(
    `SELECT p.id, CASE WHEN v.me = 'a' THEN p.name_b ELSE p.name_a END AS name,
            CASE WHEN v.me = 'a' THEN p.phone_b ELSE p.phone_a END AS phone,
            p.org_b IS NOT NULL AS joined, p.closed_at IS NOT NULL AS closed, p.created_at,
            COALESCE(SUM(m.amount) FILTER (WHERE m.status = 'confirmed' AND m.payer = v.me), 0) AS given,
            COALESCE(SUM(m.amount) FILTER (WHERE m.status = 'confirmed' AND m.payer <> v.me), 0) AS received,
            COUNT(m.id) FILTER (WHERE ${TO_ANSWER}) AS to_answer,
            COUNT(m.id) FILTER (WHERE ${WAITING}) AS waiting,
            MAX(m.created_at) AS last_at
       FROM partnerships p
       CROSS JOIN LATERAL (SELECT CASE WHEN p.org_a = $1 THEN 'a' ELSE 'b' END AS me) v
       LEFT JOIN partner_movements m ON m.partnership_id = p.id
      WHERE (p.org_a = $1 OR p.org_b = $1) ${id ? "AND p.id = $2" : ""}
      GROUP BY p.id, v.me
      ORDER BY (p.closed_at IS NOT NULL), COUNT(m.id) FILTER (WHERE ${TO_ANSWER}) DESC, MAX(m.created_at) DESC NULLS LAST, p.created_at DESC`,
    id ? [orgId, id] : [orgId],
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    phone: r.phone,
    joined: r.joined,
    closed: r.closed,
    given: Number(r.given),
    received: Number(r.received),
    balance: Number(r.given) - Number(r.received),
    toAnswer: Number(r.to_answer),
    waiting: Number(r.waiting),
    lastAt: r.last_at,
    createdAt: r.created_at,
  }));
}

export type PartnerEvent = { mine: boolean; action: string; actor: string | null; note: string | null; at: string };
export type PartnerMovement = {
  id: string;
  partnerId: string;
  partnerName: string;
  number: number;
  kind: PartnerKind;
  iPaid: boolean;
  iDeclared: boolean;
  amount: number;
  channel: "cash" | "uv" | null;
  operator: string | null;
  beneficiary: string | null;
  externalRef: string | null;
  note: string | null;
  occurredAt: Date;
  status: PartnerStatus;
  /** Demande d'annulation en cours : par moi, par lui, ou aucune. */
  voidBy: "me" | "partner" | null;
  voidReason: string | null;
  needsMyAnswer: boolean;
  /** Solde après ce mouvement, de mon point de vue (mouvements confirmés seulement). */
  balanceAfter: number | null;
  /** Mon écriture de caisse ; celle de l'associé n'est jamais renvoyée. */
  myTxId: string | null;
  myWallet: string | null;
  /** Mon écriture est restée validée alors que le mouvement ne compte plus. */
  walletMismatch: boolean;
  events: PartnerEvent[];
};

export async function partnerMovements(db: Db, orgId: string, f: { partnershipId?: string; toAnswerOnly?: boolean; limit?: number } = {}): Promise<PartnerMovement[]> {
  const { rows } = await db.query(
    `WITH mine AS (
       SELECT m.*, v.me, CASE WHEN v.me = 'a' THEN p.name_b ELSE p.name_a END AS partner_name,
              CASE WHEN v.me = 'a' THEN m.tx_a ELSE m.tx_b END AS my_tx,
              CASE WHEN m.status = 'confirmed' THEN
                SUM(CASE WHEN m.status <> 'confirmed' THEN 0 WHEN m.payer = v.me THEN m.amount ELSE -m.amount END)
                  OVER (PARTITION BY p.id ORDER BY m.occurred_at, m.number)
              END AS balance_after,
              ${TO_ANSWER} AS to_answer
         FROM partner_movements m JOIN partnerships p ON p.id = m.partnership_id
         CROSS JOIN LATERAL (SELECT CASE WHEN p.org_a = $1 THEN 'a' ELSE 'b' END AS me) v
        WHERE (p.org_a = $1 OR p.org_b = $1) AND ($2::text IS NULL OR p.id = $2)
     )
     SELECT x.*, w.name AS my_wallet, t.status AS my_tx_status,
            (SELECT json_agg(json_build_object('mine', e.side = x.me, 'action', e.action, 'actor', u.name, 'note', e.note, 'at', e.at) ORDER BY e.id)
               FROM partner_events e LEFT JOIN "user" u ON u.id = e.actor_id WHERE e.movement_id = x.id) AS events
       FROM mine x
       LEFT JOIN transactions t ON t.id = x.my_tx AND t.org_id = $1
       LEFT JOIN wallets w ON w.id = t.wallet_id
      ${f.toAnswerOnly ? "WHERE x.to_answer" : ""}
      ORDER BY x.occurred_at DESC, x.number DESC LIMIT ${Math.min(f.limit ?? 500, 2000)}`,
    [orgId, f.partnershipId ?? null],
  );
  return rows.map((r) => ({
    id: r.id,
    partnerId: r.partnership_id,
    partnerName: r.partner_name,
    number: r.number,
    kind: r.kind,
    iPaid: r.payer === r.me,
    iDeclared: r.declared_side === r.me,
    amount: Number(r.amount),
    channel: r.channel,
    operator: r.operator,
    beneficiary: [r.beneficiary_name, r.beneficiary_phone].filter(Boolean).join(" · ") || null,
    externalRef: r.external_ref,
    note: r.note,
    occurredAt: r.occurred_at,
    status: r.status,
    voidBy: r.status === "confirmed" && r.void_side ? (r.void_side === r.me ? "me" : "partner") : null,
    voidReason: r.void_reason,
    needsMyAnswer: r.to_answer,
    balanceAfter: r.balance_after === null ? null : Number(r.balance_after),
    myTxId: r.my_tx,
    myWallet: r.my_wallet,
    walletMismatch: r.my_tx_status === "validated" && ["refused", "cancelled", "voided"].includes(r.status),
    events: r.events ?? [],
  }));
}

/** Nombre de réponses attendues de ma part (pastille du menu). */
export async function countToAnswer(db: Db, orgId: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `SELECT COUNT(*) AS n FROM partner_movements m JOIN partnerships p ON p.id = m.partnership_id
      CROSS JOIN LATERAL (SELECT CASE WHEN p.org_a = $1 THEN 'a' ELSE 'b' END AS me) v
      WHERE (p.org_a = $1 OR p.org_b = $1) AND ${TO_ANSWER}`,
    [orgId],
  );
  return Number(rows[0].n);
}

/** Menu et accueil restent utilisables si la migration 006 n'est pas encore passée sur cette base. */
export async function ifPartnersReady<T>(query: Promise<T>, fallback: T): Promise<T> {
  try {
    return await query;
  } catch (e) {
    if ((e as { code?: string }).code === "42P01") return fallback;
    throw e;
  }
}
