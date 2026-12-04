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
  allow_negative: boolean;
  active: boolean;
  balance: number;
};

export async function walletBalances(db: Db, userId: string, includeInactive = false): Promise<WalletBalance[]> {
  const { rows } = await db.query<WalletBalance>(
    `SELECT w.id, w.name, w.kind, w.scope, w.service_id, s.name AS service_name, s.color AS service_color,
            w.allow_negative, w.active,
            COALESCE((SELECT SUM(m.amount) FROM cash_movements m JOIN transactions t ON t.id = m.transaction_id
                       WHERE m.wallet_id = w.id AND t.status = 'validated'), 0) AS balance
       FROM wallets w LEFT JOIN services s ON s.id = w.service_id
      WHERE w.user_id = $1 ${includeInactive ? "" : "AND w.active"}
      ORDER BY w.scope, w.kind, w.sort_order, w.name`,
    [userId],
  );
  return rows.map((r) => ({ ...r, balance: Number(r.balance) }));
}

export type DashboardStats = {
  deposits: { count: number; volume: number };
  withdrawals: { count: number; volume: number };
  fees: number;
  commissions: number;
  revenue: number;
  personalIn: number;
  personalOut: number;
};

export async function dashboardStats(db: Db, userId: string, from: Date, to: Date): Promise<DashboardStats> {
  const pdv = await db.query<{
    dep_count: number;
    dep_volume: number;
    wd_count: number;
    wd_volume: number;
    fees: number;
    commissions: number;
  }>(
    `SELECT
        COUNT(*) FILTER (WHERE type = 'deposit') AS dep_count,
        COALESCE(SUM(amount) FILTER (WHERE type = 'deposit'), 0) AS dep_volume,
        COUNT(*) FILTER (WHERE type = 'withdrawal') AS wd_count,
        COALESCE(SUM(amount) FILTER (WHERE type = 'withdrawal'), 0) AS wd_volume,
        COALESCE(SUM(fee) FILTER (WHERE type IN ('deposit','withdrawal')), 0) AS fees,
        COALESCE(SUM(commission) FILTER (WHERE type IN ('deposit','withdrawal')), 0) AS commissions
       FROM transactions
      WHERE user_id = $1 AND status = 'validated' AND occurred_at >= $2 AND occurred_at < $3`,
    [userId, from, to],
  );
  // Entrées / sorties personnelles = mouvements des opérations personnelles
  // (les transferts internes et opérations PDV sont exclus).
  const perso = await db.query<{ inflow: number; outflow: number }>(
    `SELECT COALESCE(SUM(m.amount) FILTER (WHERE m.amount > 0), 0) AS inflow,
            COALESCE(-SUM(m.amount) FILTER (WHERE m.amount < 0), 0) AS outflow
       FROM cash_movements m JOIN transactions t ON t.id = m.transaction_id
      WHERE t.user_id = $1 AND t.status = 'validated' AND t.scope = 'personal'
        AND t.occurred_at >= $2 AND t.occurred_at < $3`,
    [userId, from, to],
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
    personalIn: Number(perso.rows[0].inflow),
    personalOut: Number(perso.rows[0].outflow),
  };
}

export type PendingCommission = { service_id: string; service_name: string; due: number; paid: number; pending: number };

/** Commissions non créditées à l'opération, moins les versements reçus (tous temps). */
export async function pendingCommissions(db: Db, userId: string): Promise<PendingCommission[]> {
  const { rows } = await db.query<PendingCommission>(
    `SELECT s.id AS service_id, s.name AS service_name,
            COALESCE((SELECT SUM(commission) FROM transactions t WHERE t.service_id = s.id AND t.status = 'validated'
                       AND t.type IN ('deposit','withdrawal') AND NOT t.commission_credited), 0) AS due,
            COALESCE((SELECT SUM(amount) FROM transactions t WHERE t.service_id = s.id AND t.status = 'validated'
                       AND t.type = 'commission_payout'), 0) AS paid
       FROM services s WHERE s.user_id = $1 ORDER BY s.sort_order, s.name`,
    [userId],
  );
  return rows.map((r) => ({ ...r, due: Number(r.due), paid: Number(r.paid), pending: Number(r.due) - Number(r.paid) }));
}

export async function debtTotals(db: Db, userId: string) {
  const list = await listCommitments(db, userId, { openOnly: true });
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
  wallet_name: string | null;
  counter_wallet_name: string | null;
  person_name: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  motive: string | null;
  category: string | null;
  direction: number | null;
};

export type OperationFilters = {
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

export async function searchOperations(db: Db, userId: string, f: OperationFilters) {
  const params: unknown[] = [userId];
  const where = ["t.user_id = $1"];
  const add = (sql: string, v: unknown) => {
    params.push(v);
    where.push(sql.replace("?", `$${params.length}`));
  };
  if (f.q?.trim()) {
    const q = `%${f.q.trim().toLowerCase()}%`;
    params.push(q);
    const i = params.length;
    where.push(
      `(lower(t.reference) LIKE $${i} OR lower(COALESCE(t.external_ref,'')) LIKE $${i} OR lower(COALESCE(t.customer_name,'')) LIKE $${i}
        OR lower(COALESCE(t.customer_phone,'')) LIKE $${i} OR lower(COALESCE(p.name,'')) LIKE $${i} OR lower(COALESCE(t.motive,'')) LIKE $${i})`,
    );
  }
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
     WHERE ${where.join(" AND ")}`;
  const { rows } = await db.query<OperationListItem>(
    `SELECT t.id, t.reference, t.external_ref, t.type, tt.label AS type_label, t.scope, t.status, t.amount, t.fee,
            t.commission, t.cash_amount, t.occurred_at, s.name AS service_name, w.name AS wallet_name,
            cw.name AS counter_wallet_name, p.name AS person_name, t.customer_name, t.customer_phone, t.motive,
            t.category, t.direction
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
