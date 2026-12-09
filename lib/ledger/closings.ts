// Clôture de caisse : comptage physique (billetage) comparé au solde théorique.
// N'écrit AUCUN mouvement : un écart se régularise par un ajustement explicite.
import type { Db } from "../db-types";
import { newId } from "../db-types";
import { audit, walletBalance } from "./core";

import { countTotal } from "./closings-shared";
export { DENOMINATIONS, denomKey, countTotal } from "./closings-shared";

export async function recordClosing(
  tx: Db,
  orgId: string,
  input: { walletId: string; posId: string | null; counts: Record<string, number>; note?: string | null },
) {
  const w = (
    await tx.query<{ id: string; kind: string; pos_id: string | null; name: string }>(
      `SELECT id, kind, pos_id, name FROM wallets WHERE id = $1 AND org_id = $2 AND active FOR UPDATE`,
      [input.walletId, orgId],
    )
  ).rows[0];
  if (!w) throw new Error("Caisse introuvable");
  if (w.kind !== "cash") throw new Error("La clôture par billetage concerne les caisses espèces");
  if (input.posId && w.pos_id !== input.posId) throw new Error("Cette caisse n'appartient pas à votre point de vente");
  const counted = countTotal(input.counts);
  // Solde théorique lu dans la même transaction (verrou sur le portefeuille) : il fait foi.
  const expected = await walletBalance(tx, w.id);
  const id = newId("clo_");
  const clean = Object.fromEntries(Object.entries(input.counts).filter(([, q]) => q > 0));
  await tx.query(
    `INSERT INTO cash_closings (id, org_id, pos_id, wallet_id, expected, counted, denominations, note)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [id, orgId, w.pos_id, w.id, expected, counted, JSON.stringify(clean), input.note?.trim() || null],
  );
  await audit(tx, orgId, "closing.create", "cash_closing", id, { wallet: w.name, expected, counted, difference: counted - expected });
  return { id, expected, counted, difference: counted - expected };
}

export type ClosingRow = {
  id: string;
  wallet_name: string;
  pos_name: string | null;
  expected: number;
  counted: number;
  difference: number;
  note: string | null;
  closed_by_name: string | null;
  closed_at: string;
  denominations: Record<string, number>;
};

export async function listClosings(db: Db, orgId: string, posId: string | null, limit = 30): Promise<ClosingRow[]> {
  const params: unknown[] = [orgId, limit];
  if (posId) params.push(posId);
  const { rows } = await db.query<ClosingRow>(
    `SELECT c.id, w.name AS wallet_name, ps.name AS pos_name, c.expected, c.counted, c.difference, c.note,
            u.name AS closed_by_name, c.closed_at, c.denominations
       FROM cash_closings c JOIN wallets w ON w.id = c.wallet_id
       LEFT JOIN points_of_sale ps ON ps.id = c.pos_id
       LEFT JOIN "user" u ON u.id = c.closed_by
      WHERE c.org_id = $1 ${posId ? "AND c.pos_id = $3" : ""}
      ORDER BY c.closed_at DESC LIMIT $2`,
    params,
  );
  return rows.map((r) => ({ ...r, expected: Number(r.expected), counted: Number(r.counted), difference: Number(r.difference) }));
}
