// Émission de reçus : instantané figé (modèle + données de l'opération).
import { createHash, randomBytes } from "node:crypto";
import { verifyUrl } from "../app-url";
import type { Db } from "../db-types";
import { newId } from "../db-types";
import { BusinessError } from "../domain/operations";
import {
  normalizeConfig,
  receiptKindFor,
  type ReceiptFormat,
  type ReceiptKind,
  type ReceiptSnapshot,
  type SnapshotSignature,
} from "../receipts/types";
import { audit, commitmentBalance, formatReference, nextNumber } from "./core";

export type DocumentLoader = (doc: { storage: string; storage_key: string | null; data: Buffer | null; mime: string }) => Promise<Buffer>;

export const dbOnlyLoader: DocumentLoader = async (doc) => {
  if (doc.data) return Buffer.from(doc.data);
  throw new Error("Document indisponible");
};

export function sha256(data: string | Buffer) {
  return createHash("sha256").update(data).digest("hex");
}

export async function loadOperationForReceipt(db: Db, orgId: string, transactionId: string) {
  const { rows } = await db.query(
    `SELECT t.*, tt.label AS type_label, s.name AS service_name, w.name AS wallet_name, cw.name AS counter_wallet_name,
            p.name AS person_name, c.id AS origin_commitment_id, ps.name AS pos_name,
            (SELECT orf.reference FROM operator_references orf WHERE orf.transaction_id = t.id
              ORDER BY orf.set_at DESC, orf.id DESC LIMIT 1) AS current_ref
       FROM transactions t
       JOIN transaction_types tt ON tt.code = t.type
       LEFT JOIN services s ON s.id = t.service_id
       LEFT JOIN wallets w ON w.id = t.wallet_id
       LEFT JOIN wallets cw ON cw.id = t.counter_wallet_id
       LEFT JOIN persons p ON p.id = t.person_id
       LEFT JOIN commitments c ON c.origin_transaction_id = t.id
       LEFT JOIN points_of_sale ps ON ps.id = t.pos_id
      WHERE t.id = $1 AND t.org_id = $2`,
    [transactionId, orgId],
  );
  return rows[0] ?? null;
}

export async function issueReceipt(
  tx: Db,
  orgId: string,
  transactionId: string,
  opts: { templateId?: string | null; format?: ReceiptFormat | null; loader?: DocumentLoader } = {},
) {
  const op = await loadOperationForReceipt(tx, orgId, transactionId);
  if (!op) throw new BusinessError("Opération introuvable");
  if (op.status !== "validated") throw new BusinessError("Impossible d'émettre un reçu pour une opération annulée");

  const kind: ReceiptKind = receiptKindFor(op.type);
  let tpl: { id: string; name: string; receipt_kind: ReceiptKind; format: ReceiptFormat; config: unknown; version: number } | undefined;
  if (opts.templateId) {
    const r = await tx.query(
      `SELECT id, name, receipt_kind, format, config, version FROM receipt_templates WHERE id = $1 AND org_id = $2`,
      [opts.templateId, orgId],
    );
    tpl = r.rows[0] as typeof tpl;
    if (!tpl) throw new BusinessError("Modèle introuvable");
  } else {
    const r = await tx.query(
      `SELECT id, name, receipt_kind, format, config, version FROM receipt_templates
        WHERE org_id = $1 AND receipt_kind = $2 AND is_default AND NOT archived LIMIT 1`,
      [orgId, kind],
    );
    tpl = r.rows[0] as typeof tpl;
  }
  const settings = await tx.query(`SELECT business_name FROM app_settings WHERE org_id = $1`, [orgId]);
  const businessName = settings.rows[0]?.business_name ?? "PDV 360";
  const config = normalizeConfig(tpl?.receipt_kind ?? kind, (tpl?.config as never) ?? { businessName });
  const format: ReceiptFormat = opts.format ?? tpl?.format ?? "80mm";

  // Engagement concerné (origine ou remboursement) : état à l'instant de l'émission.
  const commitmentId: string | null = op.commitment_id ?? op.origin_commitment_id ?? null;
  let commitment: ReceiptSnapshot["operation"]["commitment"] = null;
  if (commitmentId) {
    const c = await commitmentBalance(tx, orgId, commitmentId);
    if (c) commitment = { direction: c.direction, principal: c.principal, repaid: c.repaid, remaining: c.remaining };
  }

  const sigRows = await tx.query(
    `SELECT sg.signer_name, sg.signer_role, sg.signed_at, d.storage, d.storage_key, d.data, d.mime
       FROM signatures sg JOIN documents d ON d.id = sg.document_id
      WHERE sg.transaction_id = $1 ORDER BY sg.signed_at`,
    [transactionId],
  );
  const loader = opts.loader ?? dbOnlyLoader;
  const signatures: SnapshotSignature[] = [];
  for (const s of sigRows.rows) {
    const bytes = await loader(s as never);
    signatures.push({
      signerName: s.signer_name,
      signerRole: s.signer_role,
      signedAt: new Date(s.signed_at).toISOString(),
      dataUrl: `data:${s.mime};base64,${bytes.toString("base64")}`,
    });
  }

  const issuedAt = new Date();
  const n = await nextNumber(tx, orgId, `receipt:${issuedAt.getFullYear()}`);
  const number = formatReference("R", issuedAt.getFullYear(), n);

  // Jeton public de vérification : 256 bits aléatoires (non devinable, non séquentiel).
  const token = randomBytes(32).toString("base64url");

  const snapshot: ReceiptSnapshot = {
    v: 2,
    number,
    issuedAt: issuedAt.toISOString(),
    format,
    kind: tpl?.receipt_kind ?? kind,
    template: { id: tpl?.id ?? null, name: tpl?.name ?? "Modèle intégré", version: tpl?.version ?? null },
    config,
    operation: {
      reference: op.reference,
      externalRef: op.current_ref ?? op.external_ref,
      type: op.type,
      typeLabel: op.type_label,
      status: op.status,
      occurredAt: new Date(op.occurred_at).toISOString(),
      amount: Number(op.amount),
      fee: Number(op.fee),
      commission: Number(op.commission),
      cashAmount: op.cash_amount === null ? null : Number(op.cash_amount),
      serviceName: op.service_name,
      walletName: op.wallet_name,
      counterWalletName: op.counter_wallet_name,
      customerName: op.customer_name,
      customerPhone: op.customer_phone,
      personName: op.person_name,
      motive: op.motive,
      category: op.category,
      notes: op.notes,
      posName: op.pos_name ?? null,
      origin: op.origin ?? "online",
      commitment,
    },
    signatures,
    verify: { url: verifyUrl(token), token },
  };
  const json = JSON.stringify(snapshot);
  const hash = sha256(json);
  const id = newId("rc");
  await tx.query(
    `INSERT INTO receipts (id, org_id, transaction_id, template_id, template_version, number, format, snapshot, sha256, issued_at, public_token, snapshot_raw)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [id, orgId, transactionId, tpl?.id ?? null, tpl?.version ?? null, number, format, json, hash, issuedAt, token, json],
  );
  await audit(tx, orgId, "receipt.issue", "receipt", id, { number, transactionId, template: snapshot.template, sha256: hash });
  return { id, number, sha256: hash, token };
}
