// Validation des saisies d'opérations : partagée entre les Server Actions et l'API de synchronisation.
import { z } from "zod";

export const optText = z
  .string()
  .trim()
  .max(500)
  .optional()
  .nullable()
  .transform((v) => (v ? v : null));
export const amountSchema = z.number().int().positive().max(1_000_000_000_000);

export const payloadSchema = z.object({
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

export const signatureSchema = z.object({
  dataUrl: z.string().startsWith("data:image/png;base64,").max(800_000),
  signerName: z.string().trim().min(2).max(120),
  signerRole: optText,
  consent: z.literal(true),
  consentText: z.string().min(10).max(1000),
});

export type OperationPayload = z.infer<typeof payloadSchema>;
