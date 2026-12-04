// Rapports agrégés par point de vente et par opérateur (montants en FCFA entiers).
// Le montant transactionnel n'est jamais un revenu : revenu = frais + commissions.
import type { Db } from "../db-types";

export type BreakdownRow = {
  pos_id: string | null;
  pos_name: string | null;
  service_id: string | null;
  service_name: string | null;
  service_color: string | null;
  dep_count: number;
  dep_volume: number;
  wd_count: number;
  wd_volume: number;
  fees: number;
  commissions: number;
  commissions_credited: number;
  commissions_due: number;
};

export async function breakdown(db: Db, orgId: string, from: Date, to: Date, posId: string | null): Promise<BreakdownRow[]> {
  const params: unknown[] = [orgId, from, to];
  if (posId) params.push(posId);
  const { rows } = await db.query<BreakdownRow>(
    `SELECT t.pos_id, ps.name AS pos_name, t.service_id, s.name AS service_name, s.color AS service_color,
            COUNT(*) FILTER (WHERE t.type = 'deposit') AS dep_count,
            COALESCE(SUM(t.amount) FILTER (WHERE t.type = 'deposit'), 0) AS dep_volume,
            COUNT(*) FILTER (WHERE t.type = 'withdrawal') AS wd_count,
            COALESCE(SUM(t.amount) FILTER (WHERE t.type = 'withdrawal'), 0) AS wd_volume,
            COALESCE(SUM(t.fee), 0) AS fees,
            COALESCE(SUM(t.commission), 0) AS commissions,
            COALESCE(SUM(t.commission) FILTER (WHERE t.commission_credited), 0) AS commissions_credited,
            COALESCE(SUM(t.commission) FILTER (WHERE NOT t.commission_credited), 0) AS commissions_due
       FROM transactions t
       LEFT JOIN points_of_sale ps ON ps.id = t.pos_id
       LEFT JOIN services s ON s.id = t.service_id
      WHERE t.org_id = $1 AND t.status = 'validated' AND t.type IN ('deposit','withdrawal')
        AND t.occurred_at >= $2 AND t.occurred_at < $3 ${posId ? "AND t.pos_id = $4" : ""}
      GROUP BY t.pos_id, ps.name, ps.created_at, t.service_id, s.name, s.color, s.sort_order
      ORDER BY ps.created_at NULLS LAST, s.sort_order NULLS LAST`,
    params,
  );
  const n = (v: unknown) => Number(v ?? 0);
  return rows.map((r) => ({
    ...r,
    dep_count: n(r.dep_count),
    dep_volume: n(r.dep_volume),
    wd_count: n(r.wd_count),
    wd_volume: n(r.wd_volume),
    fees: n(r.fees),
    commissions: n(r.commissions),
    commissions_credited: n(r.commissions_credited),
    commissions_due: n(r.commissions_due),
  }));
}

export async function expensesByPos(db: Db, orgId: string, from: Date, to: Date, posId: string | null) {
  const params: unknown[] = [orgId, from, to];
  if (posId) params.push(posId);
  const { rows } = await db.query<{ pos_id: string | null; total: number; count: number }>(
    `SELECT t.pos_id, COALESCE(SUM(t.amount),0) AS total, COUNT(*) AS count FROM transactions t
      WHERE t.org_id = $1 AND t.status = 'validated' AND t.type = 'expense' AND t.scope = 'pdv'
        AND t.occurred_at >= $2 AND t.occurred_at < $3 ${posId ? "AND t.pos_id = $4" : ""}
      GROUP BY t.pos_id`,
    params,
  );
  return new Map(rows.map((r) => [r.pos_id, { total: Number(r.total), count: Number(r.count) }]));
}

/** Derniers versements de commissions reçus des opérateurs. */
export async function commissionPayouts(db: Db, orgId: string, posId: string | null, limit = 20) {
  const params: unknown[] = [orgId];
  if (posId) params.push(posId);
  const { rows } = await db.query<{ id: string; reference: string; amount: number; occurred_at: Date; service_name: string | null; pos_name: string | null }>(
    `SELECT t.id, t.reference, t.amount, t.occurred_at, s.name AS service_name, ps.name AS pos_name
       FROM transactions t LEFT JOIN services s ON s.id = t.service_id LEFT JOIN points_of_sale ps ON ps.id = t.pos_id
      WHERE t.org_id = $1 AND t.status = 'validated' AND t.type = 'commission_payout' ${posId ? "AND t.pos_id = $2" : ""}
      ORDER BY t.occurred_at DESC LIMIT ${Math.min(100, Math.max(1, limit))}`,
    params,
  );
  return rows.map((r) => ({ ...r, amount: Number(r.amount) }));
}
