import "server-only";
import { db } from "./db";

/** Opération annulée servant de base à une correction (pré-remplissage du formulaire). */
export async function loadCorrection(userId: string, id: string) {
  const { rows } = await db.query(
    `SELECT t.id, t.reference, t.type, t.amount, t.fee, t.commission, t.service_id, t.wallet_id, t.counter_wallet_id,
            t.person_id, t.external_ref, t.customer_name, t.customer_phone, t.category, t.motive, t.notes, t.status,
            t.commitment_id, t.direction, c.direction AS created_commitment
       FROM transactions t LEFT JOIN commitments c ON c.origin_transaction_id = t.id
      WHERE t.id = $1 AND t.user_id = $2`,
    [id, userId],
  );
  const r = rows[0];
  if (!r || r.status !== "voided") return null;
  return {
    ...r,
    amount: Number(r.amount),
    fee: Number(r.fee),
    commission: Number(r.commission),
  } as {
    id: string;
    reference: string;
    type: string;
    amount: number;
    fee: number;
    commission: number;
    service_id: string | null;
    wallet_id: string | null;
    counter_wallet_id: string | null;
    person_id: string | null;
    external_ref: string | null;
    customer_name: string | null;
    customer_phone: string | null;
    category: string | null;
    motive: string | null;
    notes: string | null;
    commitment_id: string | null;
    direction: number | null;
    created_commitment: "receivable" | "payable" | null;
  };
}
