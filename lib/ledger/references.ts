// Référence opérateur ajoutée / corrigée après coup, et confirmation manuelle.
// Ni l'une ni l'autre ne touche aux montants : la transaction reste immuable,
// chaque changement est une nouvelle ligne historisée + une entrée d'audit.
import type { Db } from "../db-types";
import { BusinessError } from "../domain/operations";
import { audit, lockLedger } from "./core";

export async function currentReference(tx: Db, transactionId: string): Promise<string | null> {
  const r = await tx.query<{ reference: string }>(
    `SELECT reference FROM operator_references WHERE transaction_id = $1 ORDER BY set_at DESC, id DESC LIMIT 1`,
    [transactionId],
  );
  if (r.rows[0]) return r.rows[0].reference;
  const t = await tx.query<{ external_ref: string | null }>(`SELECT external_ref FROM transactions WHERE id = $1`, [transactionId]);
  return t.rows[0]?.external_ref ?? null;
}

export async function setOperatorReference(tx: Db, orgId: string, transactionId: string, reference: string, reason?: string | null) {
  const ref = reference.trim();
  if (ref.length < 3 || ref.length > 80) throw new BusinessError("Référence opérateur : 3 à 80 caractères");
  await lockLedger(tx, orgId);
  const t = (
    await tx.query(`SELECT id, status, service_id, type, reference FROM transactions WHERE id = $1 AND org_id = $2`, [transactionId, orgId])
  ).rows[0];
  if (!t) throw new BusinessError("Opération introuvable");
  if (t.status !== "validated") throw new BusinessError("Opération annulée : référence non modifiable");
  if (!t.service_id) throw new BusinessError("Cette opération n'est liée à aucun opérateur");
  const previous = await currentReference(tx, transactionId);
  if (previous && previous.toLowerCase() === ref.toLowerCase()) throw new BusinessError("Référence identique à la référence actuelle");
  if (previous && !reason?.trim()) throw new BusinessError("Indiquez le motif de la correction de référence");

  // Unicité : la même référence ne peut désigner deux opérations validées du même opérateur.
  const dup = await tx.query(
    `SELECT t.reference FROM transactions t
      WHERE t.org_id = $1 AND t.service_id = $2 AND t.status = 'validated' AND t.id <> $3
        AND lower(COALESCE((SELECT o.reference FROM operator_references o WHERE o.transaction_id = t.id
                             ORDER BY o.set_at DESC, o.id DESC LIMIT 1), t.external_ref, '')) = lower($4)
      LIMIT 1`,
    [orgId, t.service_id, transactionId, ref],
  );
  if (dup.rows[0]) throw new BusinessError(`Cette référence est déjà associée à l'opération ${dup.rows[0].reference}`);

  await tx.query(
    `INSERT INTO operator_references (org_id, transaction_id, reference, previous, reason) VALUES ($1,$2,$3,$4,$5)`,
    [orgId, transactionId, ref, previous, reason?.trim() || (previous ? null : "Ajout")],
  );
  await audit(tx, orgId, previous ? "operator_ref.update" : "operator_ref.add", "transaction", transactionId, {
    reference: t.reference,
    before: previous,
    after: ref,
    reason: reason?.trim() || null,
  });
}

export async function confirmOperation(tx: Db, orgId: string, transactionId: string, note?: string | null) {
  await lockLedger(tx, orgId);
  const t = (await tx.query(`SELECT status, reference FROM transactions WHERE id = $1 AND org_id = $2`, [transactionId, orgId])).rows[0];
  if (!t) throw new BusinessError("Opération introuvable");
  if (t.status !== "validated") throw new BusinessError("Opération annulée : confirmation impossible");
  const exists = await tx.query(`SELECT 1 FROM operation_confirmations WHERE transaction_id = $1`, [transactionId]);
  if (exists.rows[0]) throw new BusinessError("Opération déjà confirmée");
  await tx.query(`INSERT INTO operation_confirmations (org_id, transaction_id, note) VALUES ($1,$2,$3)`, [
    orgId,
    transactionId,
    note?.trim() || null,
  ]);
  await audit(tx, orgId, "transaction.confirm", "transaction", transactionId, { reference: t.reference, note: note?.trim() || null });
}

export async function referenceHistory(db: Db, orgId: string, transactionId: string) {
  const { rows } = await db.query(
    `SELECT o.reference, o.previous, o.reason, o.set_at, u.name AS set_by_name
       FROM operator_references o LEFT JOIN "user" u ON u.id = o.set_by
      WHERE o.org_id = $1 AND o.transaction_id = $2 ORDER BY o.set_at, o.id`,
    [orgId, transactionId],
  );
  return rows;
}
