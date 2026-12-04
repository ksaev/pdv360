// Vérification publique d'un reçu à partir de son jeton (page /v/[token]).
// Ne renvoie que les informations imprimées sur le reçu + son statut actuel.
import type { Db } from "../db-types";
import { sha256 } from "./receipts";

export type VerifyStatus = "authentic" | "voided" | "replaced" | "not_found";

export type VerifyResult =
  | { status: "not_found" }
  | {
      status: Exclude<VerifyStatus, "not_found">;
      number: string;
      issuedAt: Date;
      version: number;
      versions: number;
      latestToken: string | null;
      business: string;
      posName: string | null;
      operationRef: string;
      typeLabel: string;
      serviceName: string | null;
      amount: number;
      fee: number;
      occurredAt: Date;
      origin: "online" | "offline";
      voidedAt: Date | null;
      voidReason: string | null;
      confirmedAt: Date | null;
      sha256: string;
      integrity: "ok" | "mismatch" | "unavailable";
    };

export const TOKEN_RE = /^[A-Za-z0-9_-]{20,100}$/;

export async function verifyReceipt(db: Db, token: string): Promise<VerifyResult> {
  if (!TOKEN_RE.test(token)) return { status: "not_found" };
  const { rows } = await db.query(
    `SELECT r.id, r.number, r.issued_at, r.sha256, r.snapshot_raw, r.transaction_id, r.org_id,
            t.reference, t.status, t.amount, t.fee, t.occurred_at, t.origin, t.voided_at, t.void_reason,
            tt.label AS type_label, s.name AS service_name, ps.name AS pos_name,
            st.business_name, oc.confirmed_at
       FROM receipts r
       JOIN transactions t ON t.id = r.transaction_id
       JOIN transaction_types tt ON tt.code = t.type
       LEFT JOIN services s ON s.id = t.service_id
       LEFT JOIN points_of_sale ps ON ps.id = t.pos_id
       LEFT JOIN app_settings st ON st.org_id = r.org_id
       LEFT JOIN operation_confirmations oc ON oc.transaction_id = t.id
      WHERE r.public_token = $1`,
    [token],
  );
  const r = rows[0];
  if (!r) return { status: "not_found" };
  const all = await db.query<{ id: string; public_token: string }>(
    `SELECT id, public_token FROM receipts WHERE transaction_id = $1 ORDER BY issued_at, id`,
    [r.transaction_id],
  );
  const index = all.rows.findIndex((x) => x.id === r.id);
  const latest = all.rows[all.rows.length - 1];
  const status: VerifyStatus = r.status !== "validated" ? "voided" : latest.id !== r.id ? "replaced" : "authentic";
  const integrity = r.snapshot_raw ? (sha256(r.snapshot_raw) === r.sha256 ? "ok" : "mismatch") : "unavailable";
  return {
    status,
    number: r.number,
    issuedAt: r.issued_at,
    version: index + 1,
    versions: all.rows.length,
    latestToken: latest.id !== r.id ? latest.public_token : null,
    business: r.business_name ?? "—",
    posName: r.pos_name,
    operationRef: r.reference,
    typeLabel: r.type_label,
    serviceName: r.service_name,
    amount: Number(r.amount),
    fee: Number(r.fee),
    occurredAt: r.occurred_at,
    origin: r.origin,
    voidedAt: r.voided_at,
    voidReason: r.void_reason,
    confirmedAt: r.confirmed_at,
    sha256: r.sha256,
    integrity,
  };
}
