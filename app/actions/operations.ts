"use server";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { requireContext, ctxTx, deny } from "@/lib/tenancy/context";
import { newId, type Db } from "@/lib/db-types";
import { recordOperation, voidOperation, audit } from "@/lib/ledger/core";
import { confirmOperation, setOperatorReference } from "@/lib/ledger/references";
import { issueReceipt, sha256 } from "@/lib/ledger/receipts";
import { BusinessError } from "@/lib/domain/operations";
import { saveDocument, loadDocument } from "@/lib/storage";

export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

import { payloadSchema, signatureSchema } from "@/lib/operations/schema";

function errorMessage(e: unknown): string {
  if (e instanceof BusinessError) return e.message;
  if (e instanceof z.ZodError) return "Formulaire incomplet ou invalide : " + e.issues.map((i) => i.path.join(".")).join(", ");
  console.error(e);
  return "Erreur inattendue : l'opération n'a pas été enregistrée.";
}

async function persistSignature(
  tx: Db,
  orgId: string,
  transactionId: string,
  sig: z.infer<typeof signatureSchema>,
  userAgent: string | null,
) {
  const bytes = Buffer.from(sig.dataUrl.split(",")[1], "base64");
  // Vérifie l'en-tête PNG
  if (bytes.length < 100 || bytes.subarray(1, 4).toString() !== "PNG") throw new BusinessError("Signature invalide");
  const doc = await saveDocument(tx, orgId, {
    transactionId,
    kind: "signature",
    filename: `signature-${transactionId}.png`,
    mime: "image/png",
    bytes,
  });
  const id = newId("sg");
  await tx.query(
    `INSERT INTO signatures (id, org_id, transaction_id, document_id, signer_name, signer_role, consent_text, sha256, user_agent)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [id, orgId, transactionId, doc.id, sig.signerName, sig.signerRole, sig.consentText, sha256(bytes), userAgent?.slice(0, 300) ?? null],
  );
  await audit(tx, orgId, "signature.create", "transaction", transactionId, { signatureId: id, signer: sig.signerName, sha256: doc.sha256 });
}

/** Création d'une opération (+ signature facultative, justificatif, reçu) en une seule transaction SQL. */
export async function submitOperation(fd: FormData): Promise<ActionResult<{ id: string; reference: string; receiptId: string | null; duplicate: boolean }>> {
  const ctx = await requireContext();
  const denied = deny(ctx, "op.create");
  if (denied) return denied;
  try {
    const payload = payloadSchema.parse(JSON.parse(String(fd.get("payload") ?? "{}")));
    // Droits selon la nature de l'opération (vérifiés côté serveur).
    const internal = ["transfer", "opening", "adjustment"].includes(payload.type);
    const personal = ["received", "given", "advance", "repayment", "transfer_for_other"].includes(payload.type);
    const extra = internal ? deny(ctx, "funds.manage") : personal ? deny(ctx, "personal.manage") : null;
    if (extra) return extra;
    const sigRaw = fd.get("signature");
    const signature = sigRaw ? signatureSchema.parse(JSON.parse(String(sigRaw))) : null;
    const file = fd.get("attachment");
    const attachment = file instanceof File && file.size > 0 ? file : null;
    const ua = (await headers()).get("user-agent");
    const occurredAt = payload.occurredAt ? new Date(payload.occurredAt) : null;
    if (occurredAt && Number.isNaN(occurredAt.getTime())) throw new BusinessError("Date invalide");
    if (occurredAt && occurredAt.getTime() > Date.now() + 5 * 60_000) throw new BusinessError("La date ne peut pas être dans le futur");

    const result = await ctxTx(ctx, async (tx) => {
      let personId = payload.personId;
      if (!personId && payload.newPersonName) {
        personId = newId("ps");
        await tx.query(`INSERT INTO persons (id, org_id, name, phone) VALUES ($1,$2,$3,$4)`, [
          personId,
          ctx.orgId,
          payload.newPersonName,
          payload.newPersonPhone,
        ]);
        await audit(tx, ctx.orgId, "person.create", "person", personId, { name: payload.newPersonName });
      }
      const op = await recordOperation(tx, ctx.orgId, {
        ...payload,
        posId: ctx.posId,
        personId,
        occurredAt,
        dueDate: payload.dueDate ?? null,
      });
      if (op.created === false) {
        const r = await tx.query(`SELECT id FROM receipts WHERE transaction_id = $1 ORDER BY issued_at LIMIT 1`, [op.id]);
        return { id: op.id, reference: op.reference, receiptId: (r.rows[0]?.id as string) ?? null, duplicate: true };
      }
      if (attachment) {
        await saveDocument(tx, ctx.orgId, {
          transactionId: op.id,
          kind: "attachment",
          filename: attachment.name,
          mime: attachment.type,
          bytes: Buffer.from(await attachment.arrayBuffer()),
        });
      }
      if (signature) await persistSignature(tx, ctx.orgId, op.id, signature, ua);
      let receiptId: string | null = null;
      if (payload.issueReceipt !== false) {
        const r = await issueReceipt(tx, ctx.orgId, op.id, { loader: loadDocument });
        receiptId = r.id;
      }
      return { id: op.id, reference: op.reference, receiptId, duplicate: false };
    });
    revalidatePath("/", "layout");
    return { ok: true, ...result };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

/** Signature ajoutée après coup (jamais automatique) : émet un nouveau reçu, l'ancien est conservé. */
export async function signOperation(fd: FormData): Promise<ActionResult<{ receiptId: string }>> {
  const ctx = await requireContext();
  const denied = deny(ctx, "op.sign");
  if (denied) return denied;
  try {
    const transactionId = z.string().min(3).parse(fd.get("transactionId"));
    const signature = signatureSchema.parse(JSON.parse(String(fd.get("signature") ?? "{}")));
    const ua = (await headers()).get("user-agent");
    const receiptId = await ctxTx(ctx, async (tx) => {
      const t = await tx.query(`SELECT status FROM transactions WHERE id = $1 AND org_id = $2`, [transactionId, ctx.orgId]);
      if (!t.rows[0]) throw new BusinessError("Opération introuvable");
      if (t.rows[0].status !== "validated") throw new BusinessError("Opération annulée : signature impossible");
      await persistSignature(tx, ctx.orgId, transactionId, signature, ua);
      const r = await issueReceipt(tx, ctx.orgId, transactionId, { loader: loadDocument });
      return r.id;
    });
    revalidatePath(`/operations/${transactionId}`);
    return { ok: true, receiptId };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function issueReceiptAction(
  transactionId: string,
  templateId: string | null,
  format: "58mm" | "80mm" | "A5" | "A4" | null,
): Promise<ActionResult<{ receiptId: string }>> {
  const ctx = await requireContext();
  const denied = deny(ctx, "receipt.issue");
  if (denied) return denied;
  try {
    const r = await ctxTx(ctx, (tx) => issueReceipt(tx, ctx.orgId, transactionId, { templateId, format, loader: loadDocument }));
    revalidatePath(`/operations/${transactionId}`);
    return { ok: true, receiptId: r.id };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function voidOperationAction(transactionId: string, reason: string): Promise<ActionResult> {
  const ctx = await requireContext();
  const denied = deny(ctx, "op.void");
  if (denied) return denied;
  try {
    await ctxTx(ctx, (tx) => voidOperation(tx, ctx.orgId, transactionId, reason));
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

/** Ajout / correction de la référence opérateur (historisée ; les montants ne changent jamais). */
export async function setOperatorReferenceAction(transactionId: string, reference: string, reason: string | null): Promise<ActionResult> {
  const ctx = await requireContext();
  const denied = deny(ctx, "op.reference");
  if (denied) return denied;
  try {
    await ctxTx(ctx, (tx) => setOperatorReference(tx, ctx.orgId, transactionId, reference, reason));
    revalidatePath(`/operations/${transactionId}`);
    revalidatePath("/historique");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

/** Confirmation manuelle après vérification sur le relevé opérateur. */
export async function confirmOperationAction(transactionId: string, note: string | null): Promise<ActionResult> {
  const ctx = await requireContext();
  const denied = deny(ctx, "op.confirm");
  if (denied) return denied;
  try {
    await ctxTx(ctx, (tx) => confirmOperation(tx, ctx.orgId, transactionId, note));
    revalidatePath(`/operations/${transactionId}`);
    revalidatePath("/historique");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}
