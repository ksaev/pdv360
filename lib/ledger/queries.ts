// Lectures : soldes, tableau de bord, recherche. Toujours sur opérations validées.
import type { Db } from "../db-types";
import { listCommitments } from "./core";

export type WalletBalance = {
  id: string;
  name: string;
  kind: "cash" | "electronic";
  scope: "pdv" | "personal";
  service_id: string | null;
  service_name: string | null;
  service_color: string | null;
  pos_id: string | null;
  pos_name: string | null;
  allow_negative: boolean;
  active: boolean;
  balance: number;
};

/**
 * Soldes calculés (jamais stockés). posId : PDV précis (+ caisses de gestion), ou null = toute l'organisation.
 */
export async function walletBalances(
  db: Db,
  orgId: string,
  includeInactive = false,
  posId: string | null = null,
): Promise<WalletBalance[]> {
  const params: unknown[] = [orgId];
  let posFilter = "";
  if (posId) {
    params.push(posId);
    posFilter = "AND (w.pos_id = $2 OR w.pos_id IS NULL)";
  }
  const { rows } = await db.query<WalletBalance>(
    `SELECT w.id, w.name, w.kind, w.scope, w.service_id, s.name AS service_name, s.color AS service_color,
            w.pos_id, ps.name AS pos_name, w.allow_negative, w.active,
            COALESCE((SELECT SUM(m.amount) FROM cash_movements m JOIN transactions t ON t.id = m.transaction_id
                       WHERE m.wallet_id = w.id AND t.status = 'validated'), 0) AS balance
       FROM wallets w LEFT JOIN services s ON s.id = w.service_id
       LEFT JOIN points_of_sale ps ON ps.id = w.pos_id
      WHERE w.org_id = $1 ${includeInactive ? "" : "AND w.active"} ${posFilter}
      ORDER BY w.scope, ps.created_at NULLS LAST, w.kind, w.sort_order, w.name`,
    params,
  );
  return rows.map((r) => ({ ...r, balance: Number(r.balance) }));
}

export type DashboardStats = {
  deposits: { count: number; volume: number };
  withdrawals: { count: number; volume: number };
  fees: number;
  commissions: number;
  revenue: number;
  /** Dépenses du / des PDV (payées depuis une caisse ou une puce PDV) */
  pdvExpenses: number;
  personalIn: number;
  personalOut: number;
};

export async function dashboardStats(db: Db, orgId: string, from: Date, to: Date, posId: string | null = null): Promise<DashboardStats> {
  const pos = posId ? "AND pos_id = $4" : "";
  const params: unknown[] = posId ? [orgId, from, to, posId] : [orgId, from, to];
  const pdv = await db.query<{
    dep_count: number;
    dep_volume: number;
    wd_count: number;
    wd_volume: number;
    fees: number;
    commissions: number;
    pdv_expenses: number;
  }>(
    `SELECT
        COUNT(*) FILTER (WHERE type = 'deposit') AS dep_count,
        COALESCE(SUM(amount) FILTER (WHERE type = 'deposit'), 0) AS dep_volume,
        COUNT(*) FILTER (WHERE type = 'withdrawal') AS wd_count,
        COALESCE(SUM(amount) FILTER (WHERE type = 'withdrawal'), 0) AS wd_volume,
        COALESCE(SUM(fee) FILTER (WHERE type IN ('deposit','withdrawal')), 0) AS fees,
        COALESCE(SUM(commission) FILTER (WHERE type IN ('deposit','withdrawal')), 0) AS commissions,
        COALESCE(SUM(amount) FILTER (WHERE type = 'expense' AND scope = 'pdv'), 0) AS pdv_expenses
       FROM transactions
      WHERE org_id = $1 AND status = 'validated' AND occurred_at >= $2 AND occurred_at < $3 ${pos}`,
    params,
  );
  // Entrées / sorties personnelles = mouvements des opérations personnelles
  // (les transferts internes et opérations PDV sont exclus).
  const perso = await db.query<{ inflow: number; outflow: number }>(
    `SELECT COALESCE(SUM(m.amount) FILTER (WHERE m.amount > 0), 0) AS inflow,
            COALESCE(-SUM(m.amount) FILTER (WHERE m.amount < 0), 0) AS outflow
       FROM cash_movements m JOIN transactions t ON t.id = m.transaction_id
      WHERE t.org_id = $1 AND t.status = 'validated' AND t.scope = 'personal'
        AND t.occurred_at >= $2 AND t.occurred_at < $3`,
    [orgId, from, to],
  );
  const p = pdv.rows[0];
  const fees = Number(p.fees);
  const commissions = Number(p.commissions);
  return {
    deposits: { count: Number(p.dep_count), volume: Number(p.dep_volume) },
    withdrawals: { count: Number(p.wd_count), volume: Number(p.wd_volume) },
    fees,
    commissions,
    revenue: fees + commissions,
    pdvExpenses: Number(p.pdv_expenses),
    personalIn: Number(perso.rows[0].inflow),
    personalOut: Number(perso.rows[0].outflow),
  };
}

export type PendingCommission = { service_id: string; service_name: string; due: number; paid: number; pending: number };

/** Commissions non créditées à l'opération, moins les versements reçus (tous temps). */
export async function pendingCommissions(db: Db, orgId: string, posId: string | null = null): Promise<PendingCommission[]> {
  const pos = posId ? "AND t.pos_id = $2" : "";
  const { rows } = await db.query<PendingCommission>(
    `SELECT s.id AS service_id, s.name AS service_name,
            COALESCE((SELECT SUM(commission) FROM transactions t WHERE t.service_id = s.id AND t.status = 'validated'
                       AND t.type IN ('deposit','withdrawal') AND NOT t.commission_credited ${pos}), 0) AS due,
            COALESCE((SELECT SUM(amount) FROM transactions t WHERE t.service_id = s.id AND t.status = 'validated'
                       AND t.type = 'commission_payout' ${pos}), 0) AS paid
       FROM services s WHERE s.org_id = $1 ORDER BY s.sort_order, s.name`,
    posId ? [orgId, posId] : [orgId],
  );
  return rows.map((r) => ({ ...r, due: Number(r.due), paid: Number(r.paid), pending: Number(r.due) - Number(r.paid) }));
}

export async function debtTotals(db: Db, orgId: string) {
  const list = await listCommitments(db, orgId, { openOnly: true });
  return {
    toCollect: list.filter((c) => c.direction === "receivable").reduce((s, c) => s + c.remaining, 0),
    toRepay: list.filter((c) => c.direction === "payable").reduce((s, c) => s + c.remaining, 0),
    open: list,
  };
}

export type OperationListItem = {
  id: string;
  reference: string;
  external_ref: string | null;
  type: string;
  type_label: string;
  scope: string;
  status: string;
  amount: number;
  fee: number;
  commission: number;
  cash_amount: number | null;
  occurred_at: Date;
  service_name: string | null;
  service_color: string | null;
  wallet_name: string | null;
  counter_wallet_name: string | null;
  person_name: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  motive: string | null;
  category: string | null;
  direction: number | null;
  pos_id: string | null;
  pos_name: string | null;
  origin: "online" | "offline";
  /** Référence opérateur courante (dernière saisie, éventuellement corrigée) */
  current_ref: string | null;
  confirmed_at: Date | null;
};

export type OperationFilters = {
  posId?: string | null;
  q?: string;
  type?: string;
  scope?: string;
  serviceId?: string;
  personId?: string;
  status?: string;
  from?: Date;
  to?: Date;
  minAmount?: number;
  maxAmount?: number;
  limit?: number;
  offset?: number;
};

export async function searchOperations(db: Db, orgId: string, f: OperationFilters) {
  const params: unknown[] = [orgId];
  const where = ["t.org_id = $1"];
  const add = (sql: string, v: unknown) => {
    params.push(v);
    where.push(sql.replace("?", `$${params.length}`));
  };
  if (f.q?.trim()) {
    const q = `%${f.q.trim().toLowerCase()}%`;
    params.push(q);
    const i = params.length;
    where.push(
      `(lower(t.reference) LIKE $${i} OR lower(COALESCE(r.reference, t.external_ref,'')) LIKE $${i} OR lower(COALESCE(t.customer_name,'')) LIKE $${i}
        OR lower(COALESCE(t.customer_phone,'')) LIKE $${i} OR lower(COALESCE(p.name,'')) LIKE $${i} OR lower(COALESCE(t.motive,'')) LIKE $${i}
        OR lower(COALESCE(s.name,'')) LIKE $${i})`,
    );
  }
  if (f.posId) add("t.pos_id = ?", f.posId);
  if (f.type) add("t.type = ?", f.type);
  if (f.scope) add("t.scope = ?", f.scope);
  if (f.serviceId) add("t.service_id = ?", f.serviceId);
  if (f.personId) add("t.person_id = ?", f.personId);
  if (f.status) add("t.status = ?", f.status);
  if (f.from) add("t.occurred_at >= ?", f.from);
  if (f.to) add("t.occurred_at < ?", f.to);
  if (f.minAmount !== undefined) add("t.amount >= ?", f.minAmount);
  if (f.maxAmount !== undefined) add("t.amount <= ?", f.maxAmount);
  const limit = Math.min(f.limit ?? 100, 5000);
  const offset = f.offset ?? 0;
  const base = `FROM transactions t
      JOIN transaction_types tt ON tt.code = t.type
      LEFT JOIN services s ON s.id = t.service_id
      LEFT JOIN wallets w ON w.id = t.wallet_id
      LEFT JOIN wallets cw ON cw.id = t.counter_wallet_id
      LEFT JOIN persons p ON p.id = t.person_id
      LEFT JOIN points_of_sale ps ON ps.id = t.pos_id
      LEFT JOIN operation_confirmations oc ON oc.transaction_id = t.id
      LEFT JOIN LATERAL (
        SELECT reference FROM operator_references orf WHERE orf.transaction_id = t.id ORDER BY orf.set_at DESC, orf.id DESC LIMIT 1
      ) r ON true
     WHERE ${where.join(" AND ")}`;
  const { rows } = await db.query<OperationListItem>(
    `SELECT t.id, t.reference, t.external_ref, t.type, tt.label AS type_label, t.scope, t.status, t.amount, t.fee,
            t.commission, t.cash_amount, t.occurred_at, s.name AS service_name, s.color AS service_color, w.name AS wallet_name,
            cw.name AS counter_wallet_name, p.name AS person_name, t.customer_name, t.customer_phone, t.motive,
            t.category, t.direction, t.pos_id, ps.name AS pos_name, t.origin,
            COALESCE(r.reference, t.external_ref) AS current_ref, oc.confirmed_at
       ${base}
      ORDER BY t.occurred_at DESC, t.created_at DESC
      LIMIT ${limit} OFFSET ${offset}`,
    params,
  );
  const totals = await db.query<{ count: number; volume: number; fees: number; commissions: number }>(
    `SELECT COUNT(*) AS count,
            COALESCE(SUM(t.amount) FILTER (WHERE t.status = 'validated'), 0) AS volume,
            COALESCE(SUM(t.fee) FILTER (WHERE t.status = 'validated'), 0) AS fees,
            COALESCE(SUM(t.commission) FILTER (WHERE t.status = 'validated'), 0) AS commissions
       ${base}`,
    params,
  );
  const t = totals.rows[0];
  return {
    items: rows.map((r) => ({
      ...r,
      amount: Number(r.amount),
      fee: Number(r.fee),
      commission: Number(r.commission),
      cash_amount: r.cash_amount === null ? null : Number(r.cash_amount),
    })),
    total: {
      count: Number(t.count),
      volume: Number(t.volume),
      fees: Number(t.fees),
      commissions: Number(t.commissions),
    },
  };
}
