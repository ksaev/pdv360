import "server-only";
import { db } from "./db";
import { walletBalances } from "./ledger/queries";
import { listCommitments } from "./ledger/core";
import type { TariffRule } from "./domain/tariffs";

export type ServiceRow = { id: string; name: string; color: string; commission_settlement: "instant" | "periodic"; active: boolean; sort_order: number };
export type PersonRow = { id: string; name: string; phone: string | null; notes: string | null; archived: boolean };

export async function getServices(userId: string, includeInactive = false) {
  const { rows } = await db.query<ServiceRow>(
    `SELECT id, name, color, commission_settlement, active, sort_order FROM services
      WHERE user_id = $1 ${includeInactive ? "" : "AND active"} ORDER BY sort_order, name`,
    [userId],
  );
  return rows;
}

export async function getTariffRules(userId: string) {
  const { rows } = await db.query<TariffRule>(
    `SELECT id, service_id, operation, kind, min_amount, max_amount, mode, value FROM tariff_rules
      WHERE user_id = $1 ORDER BY service_id, operation, kind, min_amount`,
    [userId],
  );
  return rows.map((r) => ({
    ...r,
    min_amount: Number(r.min_amount),
    max_amount: r.max_amount === null ? null : Number(r.max_amount),
    value: Number(r.value),
  }));
}

export async function getPersons(userId: string, includeArchived = false) {
  const { rows } = await db.query<PersonRow>(
    `SELECT id, name, phone, notes, archived FROM persons WHERE user_id = $1 ${includeArchived ? "" : "AND NOT archived"} ORDER BY lower(name)`,
    [userId],
  );
  return rows;
}

export async function getSettings(userId: string) {
  const { rows } = await db.query<{ business_name: string }>(`SELECT business_name FROM app_settings WHERE user_id = $1`, [userId]);
  return rows[0] ?? { business_name: "MON FLUX" };
}

export { walletBalances, listCommitments, db };
