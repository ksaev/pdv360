"use server";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { withTx } from "@/lib/db";
import { newId, type Db } from "@/lib/db-types";
import { recordOperation, voidOperation, audit } from "@/lib/ledger/core";
import { issueReceipt, sha256 } from "@/lib/ledger/receipts";
import { BusinessError } from "@/lib/domain/operations";
import { saveDocument, loadDocument } from "@/lib/storage";

export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const optText = z
  .string()
  .trim()
  .max(500)
  .optional()
  .nullable()
  .transform((v) => (v ? v : null));
const amountSchema = z.number().int().positive().max(1_000_000_000_000);

const payloadSchema = z.object({
  idempotencyKey: z.string().min(8).max(100),
  type: z.enum([
    "deposit",
    "withdrawal",
    "commission_payout",
    "received",
    "given",
    "expense",
    "advance",
    "repayment",
    "transfer_for_other",
    "transfer",
    "opening",
    "adjustment",
  ]),
  amount: amountSchema,
  fee: z.number().int().min(0).optional(),
  commission: z.number().int().min(0).optional(),
  commissionCredited: z.boolean().optional(),
  serviceId: optText,
  walletId: optText,
  counterWalletId: optText,
  personId: optText,
  newPersonName: optText,
  newPersonPhone: optText,
  commitmentId: optText,
  createCommitment: z.enum(["receivable", "payable"]).optional().nullable(),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
  externalRef: optText,
  customerName: optText,
  customerPhone: optText,
  category: optText,
  motive: optText,
  notes: optText,
  occurredAt: z.string().optional().nullable(),
  sign: z.union([z.literal(1), z.literal(-1)]).optional(),
  replacesId: optText,
  issueReceipt: z.boolean().optional(),
});

const signatureSchema = z.object({
  dataUrl: z.string().startsWith("data:image/png;base64,").max(800_000),
  signerName: z.string().trim().min(2).max(120),
  signerRole: optText,
  consent: z.literal(true),
  consentText: z.string().min(10).max(1000),
});

function errorMessage(e: unknown): string {
  if (e instanceof BusinessError) return e.message;
  if (e instanceof z.ZodError) return "Formulaire incomplet ou invalide : " + e.issues.map((i) => i.path.join(".")).join(", ");
  console.error(e);
  return "Erreur inattendue : l'opération n'a pas été enregistrée.";
}

async function persistSignature(
  tx: Db,
  userId: string,
  transactionId: string,
  sig: z.infer<typeof signatureSchema>,
  userAgent: string | null,
) {
  const bytes = Buffer.from(sig.dataUrl.split(",")[1], "base64");
  // Vérifie l'en-tête PNG
  if (bytes.length < 100 || bytes.subarray(1, 4).toString() !== "PNG") throw new BusinessError("Signature invalide");
  const doc = await saveDocument(tx, userId, {
    transactionId,
    kind: "signature",
    filename: `signature-${transactionId}.png`,
    mime: "image/png",
    bytes,
  });
  const id = newId("sg");
  await tx.query(
    `INSERT INTO signatures (id, user_id, transaction_id, document_id, signer_name, signer_role, consent_text, sha256, user_agent)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [id, userId, transactionId, doc.id, sig.signerName, sig.signerRole, sig.consentText, sha256(bytes), userAgent?.slice(0, 300) ?? null],
  );
  await audit(tx, userId, "signature.create", "transaction", transactionId, { signatureId: id, signer: sig.signerName, sha256: doc.sha256 });
}

/** Création d'une opération (+ signature facultative, justificatif, reçu) en une seule transaction SQL. */
export async function submitOperation(fd: FormData): Promise<ActionResult<{ id: string; reference: string; receiptId: string | null; duplicate: boolean }>> {
  const user = await requireUser();
  try {
    const payload = payloadSchema.parse(JSON.parse(String(fd.get("payload") ?? "{}")));
    const sigRaw = fd.get("signature");
    const signature = sigRaw ? signatureSchema.parse(JSON.parse(String(sigRaw))) : null;
    const file = fd.get("attachment");
    const attachment = file instanceof File && file.size > 0 ? file : null;
    const ua = (await headers()).get("user-agent");
    const occurredAt = payload.occurredAt ? new Date(payload.occurredAt) : null;
    if (occurredAt && Number.isNaN(occurredAt.getTime())) throw new BusinessError("Date invalide");
    if (occurredAt && occurredAt.getTime() > Date.now() + 5 * 60_000) throw new BusinessError("La date ne peut pas être dans le futur");

    const result = await withTx(async (tx) => {
      let personId = payload.personId;
      if (!personId && payload.newPersonName) {
        personId = newId("ps");
        await tx.query(`INSERT INTO persons (id, user_id, name, phone) VALUES ($1,$2,$3,$4)`, [
          personId,
          user.id,
          payload.newPersonName,
          payload.newPersonPhone,
        ]);
        await audit(tx, user.id, "person.create", "person", personId, { name: payload.newPersonName });
      }
      const op = await recordOperation(tx, user.id, {
        ...payload,
        personId,
        occurredAt,
        dueDate: payload.dueDate ?? null,
      });
      if (op.created === false) {
        const r = await tx.query(`SELECT id FROM receipts WHERE transaction_id = $1 ORDER BY issued_at LIMIT 1`, [op.id]);
        return { id: op.id, reference: op.reference, receiptId: (r.rows[0]?.id as string) ?? null, duplicate: true };
      }
      if (attachment) {
        await saveDocument(tx, user.id, {
          transactionId: op.id,
          kind: "attachment",
          filename: attachment.name,
          mime: attachment.type,
          bytes: Buffer.from(await attachment.arrayBuffer()),
        });
      }
      if (signature) await persistSignature(tx, user.id, op.id, signature, ua);
      let receiptId: string | null = null;
      if (payload.issueReceipt !== false) {
        const r = await issueReceipt(tx, user.id, op.id, { loader: loadDocument });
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
  const user = await requireUser();
  try {
    const transactionId = z.string().min(3).parse(fd.get("transactionId"));
    const signature = signatureSchema.parse(JSON.parse(String(fd.get("signature") ?? "{}")));
    const ua = (await headers()).get("user-agent");
    const receiptId = await withTx(async (tx) => {
      const t = await tx.query(`SELECT status FROM transactions WHERE id = $1 AND user_id = $2`, [transactionId, user.id]);
      if (!t.rows[0]) throw new BusinessError("Opération introuvable");
      if (t.rows[0].status !== "validated") throw new BusinessError("Opération annulée : signature impossible");
      await persistSignature(tx, user.id, transactionId, signature, ua);
      const r = await issueReceipt(tx, user.id, transactionId, { loader: loadDocument });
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
  const user = await requireUser();
  try {
    const r = await withTx((tx) => issueReceipt(tx, user.id, transactionId, { templateId, format, loader: loadDocument }));
    revalidatePath(`/operations/${transactionId}`);
    return { ok: true, receiptId: r.id };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function voidOperationAction(transactionId: string, reason: string): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await withTx((tx) => voidOperation(tx, user.id, transactionId, reason));
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}
