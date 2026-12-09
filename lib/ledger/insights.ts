// Indicateurs d'aide à la décision : tendance journalière et autonomie de liquidité.
// Lecture seule. Ce sont des ESTIMATIONS statistiques, jamais des soldes ni des confirmations.
import type { Db } from "../db-types";
import { APP_TZ } from "../tz";
import { walletBalances, type WalletBalance } from "./queries";

export type DayPoint = { day: string; revenue: number; volume: number; count: number };

/** Revenu (frais + commissions), volume et nombre d'opérations par jour local, jours vides inclus. */
export async function dailySeries(db: Db, orgId: string, posId: string | null, days = 14): Promise<DayPoint[]> {
  const params: unknown[] = [orgId, days, APP_TZ];
  if (posId) params.push(posId);
  const { rows } = await db.query<{ day: string; revenue: number; volume: number; count: number }>(
    `WITH d AS (
       SELECT generate_series((now() AT TIME ZONE $3)::date - ($2::int - 1), (now() AT TIME ZONE $3)::date, '1 day')::date AS day
     )
     SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
            COALESCE(SUM(t.fee + t.commission), 0) AS revenue,
            COALESCE(SUM(t.amount), 0) AS volume,
            COUNT(t.id) AS count
       FROM d LEFT JOIN transactions t
         ON (t.occurred_at AT TIME ZONE $3)::date = d.day
        AND t.org_id = $1 AND t.status = 'validated' AND t.type IN ('deposit','withdrawal')
        ${posId ? "AND t.pos_id = $4" : ""}
      GROUP BY d.day ORDER BY d.day`,
    params,
  );
  return rows.map((r) => ({ day: r.day, revenue: Number(r.revenue), volume: Number(r.volume), count: Number(r.count) }));
}

export type CoverageLevel = "critical" | "warning" | "ok" | "idle" | "empty";

export type Coverage = {
  wallet: WalletBalance;
  /** Sorties moyennes par jour d'activité (FCFA) */
  dailyOut: number;
  /** Plus grosse sortie unitaire typique (90e centile) */
  p90Out: number;
  /** Jours d'activité couverts par le solde actuel (null = pas de sorties récentes) */
  days: number | null;
  level: CoverageLevel;
};

/**
 * Règle pure (testée) : niveau d'alerte d'un portefeuille.
 * - critique : solde ≤ 0, ou incapable de servir une opération typique, ou < 1/2 journée ;
 * - vigilance : < 1 journée d'activité ;
 * - correct sinon ; « inactif » si aucune sortie sur la fenêtre.
 */
export function coverageLevel(balance: number, dailyOut: number, p90Out: number): { days: number | null; level: CoverageLevel } {
  if (dailyOut <= 0) return { days: null, level: balance < 0 ? "critical" : balance === 0 ? "empty" : "idle" };
  const days = Math.max(0, balance) / dailyOut;
  if (balance <= 0 || (p90Out > 0 && balance < p90Out) || days < 0.5) return { days, level: "critical" };
  if (days < 1) return { days, level: "warning" };
  return { days, level: "ok" };
}

/** Autonomie des caisses et puces PDV, d'après les sorties des `windowDays` derniers jours. */
export async function liquidityForecast(db: Db, orgId: string, posId: string | null, windowDays = 14): Promise<Coverage[]> {
  const wallets = (await walletBalances(db, orgId, false, posId)).filter((w) => w.scope === "pdv");
  if (wallets.length === 0) return [];
  const { rows } = await db.query<{ wallet_id: string; total_out: number; active_days: number; p90: number }>(
    `SELECT m.wallet_id,
            -SUM(m.amount) AS total_out,
            COUNT(DISTINCT (t.occurred_at AT TIME ZONE $3)::date) AS active_days,
            -percentile_disc(0.1) WITHIN GROUP (ORDER BY m.amount) AS p90
       FROM cash_movements m JOIN transactions t ON t.id = m.transaction_id
      WHERE t.org_id = $1 AND t.status = 'validated' AND m.amount < 0
        AND t.type IN ('deposit','withdrawal')
        AND t.occurred_at >= now() - make_interval(days => $2::int)
        AND m.wallet_id = ANY($4)
      GROUP BY m.wallet_id`,
    [orgId, windowDays, APP_TZ, wallets.map((w) => w.id)],
  );
  const stats = new Map(rows.map((r) => [r.wallet_id, r]));
  const order: Record<CoverageLevel, number> = { critical: 0, warning: 1, empty: 2, ok: 3, idle: 4 };
  return wallets
    .map((w) => {
      const s = stats.get(w.id);
      const dailyOut = s && Number(s.active_days) > 0 ? Math.round(Number(s.total_out) / Number(s.active_days)) : 0;
      const p90Out = s ? Number(s.p90) : 0;
      return { wallet: w, dailyOut, p90Out, ...coverageLevel(w.balance, dailyOut, p90Out) };
    })
    .sort((a, b) => order[a.level] - order[b.level] || (a.days ?? 1e9) - (b.days ?? 1e9));
}
