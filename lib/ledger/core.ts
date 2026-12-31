// Registre des opérations : toutes les écritures passent par ici, dans une
// transaction SQL, après verrouillage du registre de l'utilisateur.
import type { Db, Row } from "../db-types";
import { newId } from "../db-types";
import {
  BusinessError,
  computeMovements,
  scopeOf,
  type MovementInput,
  type OpType,
} from "../domain/operations";

export type RecordInput = {
  idempotencyKey: string;
  type: OpType;
  amount: number;
  fee?: number;
  commission?: number;
  commissionCredited?: boolean;
  serviceId?: string | null;
  walletId?: string | null;
  counterWalletId?: string | null;
  personId?: string | null;
  commitmentId?: string | null;
  /** Avance : toujours 'receivable'. Argent reçu : 'payable' si prêt. Transfert pour autrui : 'receivable' si à récupérer. */
  createCommitment?: "receivable" | "payable" | null;
  dueDate?: string | null;
  externalRef?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  category?: string | null;
  motive?: string | null;
  notes?: string | null;
  occurredAt?: Date | null;
  sign?: 1 | -1;
  replacesId?: string | null;
  /** PDV de l'opération (obligatoire pour les opérations PDV). */
  posId?: string | null;
  /** 'offline' si saisie hors connexion puis synchronisée. */
  origin?: "online" | "offline";
  deviceId?: string | null;
  clientCreatedAt?: Date | null;
};

export type TransactionRow = Row & {
  id: string;
  reference: string;
  type: OpType;
  status: "validated" | "voided";
  amount: number;
  /** false si l'opération existait déjà (double soumission) */
  created?: boolean;
};

/** Sérialise les écritures d'une même organisation (évite toute double imputation concurrente). */
export async function lockLedger(tx: Db, orgId: string) {
  await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`ledger:${orgId}`]);
}

export async function nextNumber(tx: Db, orgId: string, key: string): Promise<number> {
  const { rows } = await tx.query<{ value: number }>(
    `INSERT INTO counters (org_id, key, value) VALUES ($1, $2, 1)
     ON CONFLICT (org_id, key) DO UPDATE SET value = counters.value + 1
     RETURNING value`,
    [orgId, key],
  );
  return Number(rows[0].value);
}

export function formatReference(prefix: string, year: number, n: number) {
  return `${prefix}-${year}-${String(n).padStart(6, "0")}`;
}

export async function audit(
  tx: Db,
  orgId: string,
  action: string,
  entity: string,
  entityId: string | null,
  data?: unknown,
) {
  await tx.query(
    `INSERT INTO audit_logs (org_id, action, entity, entity_id, data) VALUES ($1,$2,$3,$4,$5)`,
    [orgId, action, entity, entityId, data === undefined ? null : JSON.stringify(data)],
  );
}

type WalletRow = {
  id: string;
  name: string;
  kind: "cash" | "electronic";
  scope: "pdv" | "personal";
  service_id: string | null;
  pos_id: string | null;
  allow_negative: boolean;
  active: boolean;
};

const WALLET_COLS = "id, name, kind, scope, service_id, pos_id, allow_negative, active";

async function getWallet(tx: Db, orgId: string, id: string | null | undefined): Promise<WalletRow> {
  if (!id) throw new BusinessError("Portefeuille requis");
  const { rows } = await tx.query<WalletRow>(
    `SELECT ${WALLET_COLS} FROM wallets WHERE id = $1 AND org_id = $2`,
    [id, orgId],
  );
  if (!rows[0]) throw new BusinessError("Portefeuille introuvable");
  if (!rows[0].active) throw new BusinessError(`Le portefeuille « ${rows[0].name} » est désactivé`);
  return rows[0];
}

async function defaultPdvCash(tx: Db, orgId: string, posId: string): Promise<WalletRow> {
  const { rows } = await tx.query<WalletRow>(
    `SELECT ${WALLET_COLS} FROM wallets
     WHERE org_id = $1 AND pos_id = $2 AND scope = 'pdv' AND kind = 'cash' AND active ORDER BY sort_order, created_at LIMIT 1`,
    [orgId, posId],
  );
  if (!rows[0]) throw new BusinessError("Aucune caisse espèces active pour ce point de vente");
  return rows[0];
}

async function serviceFloat(tx: Db, orgId: string, posId: string, serviceId: string): Promise<WalletRow> {
  const { rows } = await tx.query<WalletRow>(
    `SELECT ${WALLET_COLS} FROM wallets
     WHERE org_id = $1 AND pos_id = $2 AND scope = 'pdv' AND service_id = $3`,
    [orgId, posId, serviceId],
  );
  if (!rows[0]) throw new BusinessError("Aucune puce de cet opérateur pour ce point de vente");
  if (!rows[0].active) throw new BusinessError(`Le portefeuille « ${rows[0].name} » est désactivé`);
  return rows[0];
}

async function getService(tx: Db, orgId: string, serviceId: string | null | undefined) {
  if (!serviceId) throw new BusinessError("Service requis");
  const { rows } = await tx.query<{ id: string; name: string; commission_settlement: string; active: boolean }>(
    `SELECT id, name, commission_settlement, active FROM services WHERE id = $1 AND org_id = $2`,
    [serviceId, orgId],
  );
  if (!rows[0]) throw new BusinessError("Service introuvable");
  if (!rows[0].active) throw new BusinessError(`Le service « ${rows[0].name} » est désactivé`);
  return rows[0];
}

async function getPerson(tx: Db, orgId: string, personId: string | null | undefined, required: boolean) {
  if (!personId) {
    if (required) throw new BusinessError("Personne requise pour cette opération");
    return null;
  }
  const { rows } = await tx.query<{ id: string; name: string }>(
    `SELECT id, name FROM persons WHERE id = $1 AND org_id = $2`,
    [personId, orgId],
  );
  if (!rows[0]) throw new BusinessError("Personne introuvable");
  return rows[0];
}

export async function walletBalance(tx: Db, walletId: string): Promise<number> {
  const { rows } = await tx.query<{ balance: number }>(
    `SELECT COALESCE(SUM(m.amount), 0) AS balance
       FROM cash_movements m JOIN transactions t ON t.id = m.transaction_id
      WHERE m.wallet_id = $1 AND t.status = 'validated'`,
    [walletId],
  );
  return Number(rows[0].balance);
}

export type CommitmentBalance = {
  id: string;
  person_id: string;
  person_name: string;
  direction: "receivable" | "payable";
  principal: number;
  repaid: number;
  remaining: number;
  origin_transaction_id: string;
  origin_reference: string;
  origin_status: string;
  label: string | null;
  due_date: string | null;
  created_at: string;
};

export async function commitmentBalance(tx: Db, orgId: string, commitmentId: string): Promise<CommitmentBalance | null> {
  const list = await listCommitments(tx, orgId, { commitmentId, includeVoided: true });
  return list[0] ?? null;
}

export async function listCommitments(
  db: Db,
  orgId: string,
  opts: { personId?: string; commitmentId?: string; includeVoided?: boolean; openOnly?: boolean } = {},
): Promise<CommitmentBalance[]> {
  const params: unknown[] = [orgId];
  const where: string[] = ["c.org_id = $1"];
  if (opts.personId) {
    params.push(opts.personId);
    where.push(`c.person_id = $${params.length}`);
  }
  if (opts.commitmentId) {
    params.push(opts.commitmentId);
    where.push(`c.id = $${params.length}`);
  }
  if (!opts.includeVoided) where.push(`o.status = 'validated'`);
  const { rows } = await db.query<CommitmentBalance>(
    `SELECT c.id, c.person_id, p.name AS person_name, c.direction, c.principal,
            COALESCE(r.repaid, 0) AS repaid,
            c.principal - COALESCE(r.repaid, 0) AS remaining,
            c.origin_transaction_id, o.reference AS origin_reference, o.status AS origin_status,
            c.label, to_char(c.due_date, 'YYYY-MM-DD') AS due_date, c.created_at
       FROM commitments c
       JOIN persons p ON p.id = c.person_id
       JOIN transactions o ON o.id = c.origin_transaction_id
       LEFT JOIN (
         SELECT rp.commitment_id, SUM(rp.amount) AS repaid
           FROM repayments rp JOIN transactions t ON t.id = rp.transaction_id
          WHERE t.status = 'validated'
          GROUP BY rp.commitment_id
       ) r ON r.commitment_id = c.id
      WHERE ${where.join(" AND ")}
      ORDER BY c.created_at DESC`,
    params,
  );
  const out = rows.map((r) => ({
    ...r,
    principal: Number(r.principal),
    repaid: Number(r.repaid),
    remaining: Number(r.remaining),
  }));
  return opts.openOnly ? out.filter((c) => c.remaining > 0) : out;
}

function mapPgError(e: unknown): never {
  const err = e as { code?: string; constraint?: string; message?: string };
  if (err?.code === "23505") {
    if (err.constraint === "tx_external_ref_uq" || err.message?.includes("tx_external_ref_uq"))
      throw new BusinessError("Cette référence opérateur est déjà enregistrée pour ce service (opération en double ?)");
  }
  throw e;
}

/**
 * Enregistre une opération validée et ses mouvements. Doit être appelée dans
 * une transaction SQL (withTx). Idempotente sur idempotencyKey.
 */
export async function recordOperation(tx: Db, orgId: string, input: RecordInput): Promise<TransactionRow> {
  await lockLedger(tx, orgId);

  // Idempotence : une double soumission renvoie l'opération existante.
  const existing = await tx.query<TransactionRow>(
    `SELECT * FROM transactions WHERE org_id = $1 AND idempotency_key = $2`,
    [orgId, input.idempotencyKey],
  );
  if (existing.rows[0]) return { ...existing.rows[0], created: false };

  const type = input.type;
  const scope = scopeOf(type);
  const amount = input.amount;
  let fee = 0;
  let commission = 0;
  let commissionCredited = false;
  let serviceId: string | null = null;
  let walletId: string | null = null;
  let counterWalletId: string | null = null;
  let personId: string | null = input.personId ?? null;
  let commitmentDirection: "receivable" | "payable" | null = null;
  let commitmentId: string | null = null;
  let movementInput: MovementInput;
  let txScope: string = scope;
  let posId: string | null = null;
  const requirePos = () => {
    if (!input.posId) throw new BusinessError("Point de vente requis pour cette opération");
    return input.posId;
  };

  switch (type) {
    case "deposit":
    case "withdrawal": {
      const service = await getService(tx, orgId, input.serviceId);
      serviceId = service.id;
      posId = requirePos();
      const float = await serviceFloat(tx, orgId, posId, service.id);
      const cash = input.walletId ? await getWallet(tx, orgId, input.walletId) : await defaultPdvCash(tx, orgId, posId);
      if (cash.scope !== "pdv" || cash.kind !== "cash" || cash.pos_id !== posId)
        throw new BusinessError("Les opérations PDV utilisent la caisse espèces de ce point de vente");
      fee = input.fee ?? 0;
      commission = input.commission ?? 0;
      commissionCredited = input.commissionCredited ?? service.commission_settlement === "instant";
      walletId = cash.id;
      counterWalletId = float.id;
      personId = null; // les clients PDV ne sont pas des fiches personnes
      movementInput = {
        type,
        amount,
        fee,
        commission,
        commissionCredited,
        cashWalletId: cash.id,
        floatWalletId: float.id,
      };
      break;
    }
    case "commission_payout": {
      const service = await getService(tx, orgId, input.serviceId);
      serviceId = service.id;
      posId = requirePos();
      const w = input.walletId ? await getWallet(tx, orgId, input.walletId) : await serviceFloat(tx, orgId, posId, service.id);
      if (w.scope !== "pdv" || w.pos_id !== posId) throw new BusinessError("Les commissions sont versées sur une puce de ce point de vente");
      walletId = w.id;
      personId = null;
      movementInput = { type, amount, walletId: w.id };
      break;
    }
    case "received":
    case "given":
    case "expense":
    case "advance":
    case "transfer_for_other": {
      const w = await getWallet(tx, orgId, input.walletId);
      if (type === "expense" && w.scope === "pdv") {
        // Dépense du point de vente : payée depuis une caisse ou une puce de CE PDV.
        posId = requirePos();
        if (w.pos_id !== posId) throw new BusinessError("Ce portefeuille n'appartient pas au point de vente actif");
        txScope = "pdv";
      } else if (w.scope !== "personal")
        throw new BusinessError("Cette opération utilise la caisse de gestion (séparation PDV / gestion)");
      walletId = w.id;
      if (type === "advance") commitmentDirection = "receivable";
      else if (type === "received" && input.createCommitment === "payable") commitmentDirection = "payable";
      else if (type === "transfer_for_other" && input.createCommitment === "receivable") commitmentDirection = "receivable";
      else if (input.createCommitment) throw new BusinessError("Engagement non applicable à ce type d'opération");
      const person = await getPerson(tx, orgId, personId, commitmentDirection !== null);
      personId = person?.id ?? null;
      movementInput = { type, amount, walletId: w.id };
      break;
    }
    case "repayment": {
      if (!input.commitmentId) throw new BusinessError("Engagement à rembourser requis");
      // Verrouille l'engagement pour empêcher un sur-remboursement concurrent.
      const lock = await tx.query(`SELECT id FROM commitments WHERE id = $1 AND org_id = $2 FOR UPDATE`, [
        input.commitmentId,
        orgId,
      ]);
      if (!lock.rows[0]) throw new BusinessError("Engagement introuvable");
      const c = await commitmentBalance(tx, orgId, input.commitmentId);
      if (!c) throw new BusinessError("Engagement introuvable");
      if (c.origin_status !== "validated") throw new BusinessError("L'opération d'origine de cet engagement est annulée");
      if (c.remaining <= 0) throw new BusinessError("Cet engagement est déjà soldé");
      if (amount > c.remaining)
        throw new BusinessError(`Le remboursement dépasse le solde restant (${c.remaining.toLocaleString("fr-FR")} F)`);
      const w = await getWallet(tx, orgId, input.walletId);
      if (w.scope !== "personal") throw new BusinessError("Un remboursement personnel utilise un portefeuille personnel");
      walletId = w.id;
      personId = c.person_id;
      commitmentId = c.id;
      movementInput = { type, amount, walletId: w.id, direction: c.direction };
      break;
    }
    case "transfer": {
      const from = await getWallet(tx, orgId, input.walletId);
      const to = await getWallet(tx, orgId, input.counterWalletId);
      if (from.id === to.id) throw new BusinessError("Choisissez deux portefeuilles différents");
      walletId = from.id;
      counterWalletId = to.id;
      posId = from.pos_id ?? to.pos_id;
      personId = null;
      movementInput = { type, amount, fromWalletId: from.id, toWalletId: to.id };
      break;
    }
    case "opening":
    case "adjustment": {
      const w = await getWallet(tx, orgId, input.walletId);
      walletId = w.id;
      posId = w.pos_id;
      personId = null;
      if (type === "adjustment" && !input.motive?.trim())
        throw new BusinessError("Un ajustement exige un motif");
      movementInput = { type, amount, walletId: w.id, sign: input.sign === -1 ? -1 : 1 };
      break;
    }
    case "partner_in":
    case "partner_out": {
      const w = await getWallet(tx, orgId, input.walletId);
      walletId = w.id;
      posId = w.pos_id;
      personId = null;
      movementInput = { type, amount, walletId: w.id };
      break;
    }
    default:
      throw new BusinessError("Type d'opération inconnu");
  }

  const computed = computeMovements(movementInput);
  const occurredAt = input.occurredAt ?? new Date();
  const n = await nextNumber(tx, orgId, `op:${occurredAt.getFullYear()}`);
  const reference = formatReference("OP", occurredAt.getFullYear(), n);
  const id = newId("tx");
  const direction = type === "opening" || type === "adjustment" ? (input.sign === -1 ? -1 : 1) : null;

  if (input.replacesId) {
    const r = await tx.query(`SELECT status FROM transactions WHERE id = $1 AND org_id = $2`, [input.replacesId, orgId]);
    if (!r.rows[0]) throw new BusinessError("Opération corrigée introuvable");
    if (r.rows[0].status !== "voided")
      throw new BusinessError("Annulez d'abord l'opération à corriger avant d'enregistrer sa correction");
  }

  try {
    await tx.query(
      `INSERT INTO transactions (id, org_id, reference, external_ref, idempotency_key, type, scope, amount, fee,
         commission, commission_credited, cash_amount, direction, service_id, wallet_id, counter_wallet_id, person_id,
         commitment_id, customer_name, customer_phone, category, motive, notes, occurred_at, replaces_id,
         pos_id, origin, device_id, client_created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29)`,
      [
        id,
        orgId,
        reference,
        input.externalRef?.trim() || null,
        input.idempotencyKey,
        type,
        txScope,
        amount,
        fee,
        commission,
        commissionCredited,
        computed.cashAmount,
        direction,
        serviceId,
        walletId,
        counterWalletId,
        personId,
        commitmentId,
        input.customerName?.trim() || null,
        input.customerPhone?.trim() || null,
        input.category?.trim() || null,
        input.motive?.trim() || null,
        input.notes?.trim() || null,
        occurredAt,
        input.replacesId ?? null,
        posId,
        input.origin ?? "online",
        input.deviceId ?? null,
        input.clientCreatedAt ?? null,
      ],
    );
  } catch (e) {
    mapPgError(e);
  }

  for (const m of computed.movements) {
    await tx.query(`INSERT INTO cash_movements (transaction_id, wallet_id, amount, label) VALUES ($1,$2,$3,$4)`, [
      id,
      m.walletId,
      m.amount,
      m.label,
    ]);
  }

  // Aucun portefeuille ne peut passer en négatif (sauf autorisation explicite).
  await assertNonNegative(
    tx,
    orgId,
    computed.movements.filter((m) => m.amount < 0).map((m) => m.walletId),
  );

  if (commitmentDirection) {
    await tx.query(
      `INSERT INTO commitments (id, org_id, person_id, direction, principal, origin_transaction_id, label, due_date)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        newId("cm"),
        orgId,
        personId,
        commitmentDirection,
        amount,
        id,
        input.motive?.trim() || null,
        input.dueDate || null,
      ],
    );
  }
  if (type === "repayment" && commitmentId) {
    await tx.query(`INSERT INTO repayments (id, commitment_id, transaction_id, amount) VALUES ($1,$2,$3,$4)`, [
      newId("rp"),
      commitmentId,
      id,
      amount,
    ]);
  }

  await audit(tx, orgId, "transaction.create", "transaction", id, {
    reference,
    type,
    amount,
    fee,
    commission,
    movements: computed.movements,
    replacesId: input.replacesId ?? null,
    posId,
    origin: input.origin ?? "online",
  });

  const { rows } = await tx.query<TransactionRow>(`SELECT * FROM transactions WHERE id = $1`, [id]);
  return { ...rows[0], created: true };
}

async function assertNonNegative(tx: Db, orgId: string, walletIds: string[]) {
  for (const wid of [...new Set(walletIds)]) {
    const w = await getWallet(tx, orgId, wid).catch(async () => {
      const { rows } = await tx.query<WalletRow>(`SELECT * FROM wallets WHERE id = $1`, [wid]);
      return rows[0];
    });
    if (w.allow_negative) continue;
    const bal = await walletBalance(tx, wid);
    if (bal < 0)
      throw new BusinessError(
        `Solde insuffisant sur « ${w.name} » (il manquerait ${Math.abs(bal).toLocaleString("fr-FR")} F). ` +
          `Vérifiez le solde d'ouverture ou approvisionnez le portefeuille.`,
      );
  }
}

/** Annule une opération validée (jamais de suppression). Motif obligatoire, tracé. */
export async function voidOperation(tx: Db, orgId: string, transactionId: string, reason: string) {
  if (!reason?.trim() || reason.trim().length < 3) throw new BusinessError("Indiquez le motif de l'annulation");
  await lockLedger(tx, orgId);
  const { rows } = await tx.query<TransactionRow>(
    `SELECT * FROM transactions WHERE id = $1 AND org_id = $2 FOR UPDATE`,
    [transactionId, orgId],
  );
  const t = rows[0];
  if (!t) throw new BusinessError("Opération introuvable");
  if (t.status === "voided") throw new BusinessError("Opération déjà annulée");
  // Écriture liée à un mouvement entre associés encore actif : les deux côtés doivent rester d'accord.
  if (t.type === "partner_in" || t.type === "partner_out") {
    const linked = await tx.query(`SELECT 1 FROM partner_movements WHERE (tx_a = $1 OR tx_b = $1) AND status IN ('pending','confirmed')`, [t.id]);
    if (linked.rows[0]) throw new BusinessError("Cette opération est liée à un compte associé : annulez le mouvement depuis « Associés »");
  }

  // Un engagement ayant des remboursements valides ne peut pas être annulé.
  const c = await tx.query<{ id: string }>(`SELECT id FROM commitments WHERE origin_transaction_id = $1`, [t.id]);
  if (c.rows[0]) {
    const rp = await tx.query(
      `SELECT 1 FROM repayments rp JOIN transactions x ON x.id = rp.transaction_id
        WHERE rp.commitment_id = $1 AND x.status = 'validated' LIMIT 1`,
      [c.rows[0].id],
    );
    if (rp.rows[0])
      throw new BusinessError("Cet engagement a des remboursements validés : annulez-les d'abord");
  }

  await tx.query(
    `UPDATE transactions SET status = 'voided', voided_at = now(), void_reason = $2,
            voided_by = NULLIF(current_setting('app.actor_id', true), '') WHERE id = $1`,
    [t.id, reason.trim()],
  );

  const mv = await tx.query<{ wallet_id: string; amount: number }>(
    `SELECT wallet_id, amount FROM cash_movements WHERE transaction_id = $1`,
    [t.id],
  );
  // Retirer une entrée de fonds peut rendre un solde négatif : on le refuse.
  await assertNonNegative(
    tx,
    orgId,
    mv.rows.filter((m) => Number(m.amount) > 0).map((m) => m.wallet_id),
  );

  await audit(tx, orgId, "transaction.void", "transaction", t.id, {
    reference: t.reference,
    reason: reason.trim(),
    before: { status: t.status, amount: t.amount, type: t.type },
  });
}
