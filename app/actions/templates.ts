"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireContext, ctxTx, deny } from "@/lib/tenancy/context";
import { newId } from "@/lib/db-types";
import { audit } from "@/lib/ledger/core";
import { defaultConfig, FIELD_KEYS, normalizeConfig, RECEIPT_KIND_LABELS, type ReceiptKind } from "@/lib/receipts/types";
import type { ActionResult } from "./operations";

const kindSchema = z.enum(["deposit", "withdrawal", "received", "given", "repayment", "custom"]);
const formatSchema = z.enum(["58mm", "80mm", "A5", "A4"]);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);

const configSchema = z.object({
  title: z.string().max(80),
  businessName: z.string().max(120),
  contact: z.string().max(400),
  logo: z
    .string()
    .regex(/^data:image\/(png|jpeg|webp);base64,/)
    .max(400_000)
    .nullable(),
  primaryColor: color,
  accentColor: color,
  textColor: color,
  fontSize: z.number().min(8).max(20),
  titleSize: z.number().min(10).max(32),
  amountSize: z.number().min(12).max(48),
  fields: z.object(Object.fromEntries(FIELD_KEYS.map((k) => [k, z.boolean()])) as Record<(typeof FIELD_KEYS)[number], z.ZodBoolean>),
  mentions: z.string().max(1000),
  footer: z.string().max(400),
  showSignature: z.boolean(),
  signatureLabel: z.string().max(80),
  showOwnerSignature: z.boolean(),
  showReceiptNumber: z.boolean(),
  showFingerprint: z.boolean(),
});

export async function saveTemplate(input: { id: string; name: string; format: string; config: unknown }): Promise<ActionResult<{ version: number }>> {
  const ctx = await requireContext();
  const denied = deny(ctx, "settings.manage");
  if (denied) return denied;
  try {
    const name = z.string().trim().min(2).max(80).parse(input.name);
    const format = formatSchema.parse(input.format);
    const config = configSchema.parse(input.config);
    const version = await ctxTx(ctx, async (tx) => {
      const r = await tx.query(
        `UPDATE receipt_templates SET name = $3, format = $4, config = $5, version = version + 1, updated_at = now()
          WHERE id = $1 AND org_id = $2 RETURNING version`,
        [input.id, ctx.orgId, name, format, JSON.stringify(config)],
      );
      if (!r.rows[0]) throw new Error("Modèle introuvable");
      await audit(tx, ctx.orgId, "template.update", "receipt_template", input.id, { name, format, version: r.rows[0].version });
      return r.rows[0].version as number;
    });
    revalidatePath("/recus", "layout");
    return { ok: true, version };
  } catch (e) {
    return { ok: false, error: e instanceof z.ZodError ? "Paramètres invalides (logo trop lourd ?)" : (e as Error).message };
  }
}

export async function createTemplate(kind: string, fromId?: string | null): Promise<ActionResult<{ id: string }>> {
  const ctx = await requireContext();
  const denied = deny(ctx, "settings.manage");
  if (denied) return denied;
  try {
    const k = kindSchema.parse(kind) as ReceiptKind;
    const id = newId("tp");
    await ctxTx(ctx, async (tx) => {
      let name = `${RECEIPT_KIND_LABELS[k]} (nouveau)`;
      let format = k === "deposit" || k === "withdrawal" ? "58mm" : "80mm";
      let config = defaultConfig(k);
      const s = await tx.query(`SELECT business_name FROM app_settings WHERE org_id = $1`, [ctx.orgId]);
      config.businessName = s.rows[0]?.business_name ?? config.businessName;
      if (fromId) {
        const src = await tx.query(`SELECT name, format, config, receipt_kind FROM receipt_templates WHERE id = $1 AND org_id = $2`, [fromId, ctx.orgId]);
        if (src.rows[0]) {
          name = `${src.rows[0].name} (copie)`;
          format = src.rows[0].format;
          config = normalizeConfig(src.rows[0].receipt_kind, src.rows[0].config);
        }
      }
      await tx.query(
        `INSERT INTO receipt_templates (id, org_id, name, receipt_kind, format, config, is_default) VALUES ($1,$2,$3,$4,$5,$6,false)`,
        [id, ctx.orgId, name, k, format, JSON.stringify(config)],
      );
      await audit(tx, ctx.orgId, "template.create", "receipt_template", id, { kind: k, fromId: fromId ?? null });
    });
    revalidatePath("/recus");
    return { ok: true, id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function setDefaultTemplate(id: string): Promise<ActionResult> {
  const ctx = await requireContext();
  const denied = deny(ctx, "settings.manage");
  if (denied) return denied;
  try {
    await ctxTx(ctx, async (tx) => {
      const t = await tx.query(`SELECT receipt_kind FROM receipt_templates WHERE id = $1 AND org_id = $2 AND NOT archived`, [id, ctx.orgId]);
      if (!t.rows[0]) throw new Error("Modèle introuvable");
      await tx.query(`UPDATE receipt_templates SET is_default = false WHERE org_id = $1 AND receipt_kind = $2`, [ctx.orgId, t.rows[0].receipt_kind]);
      await tx.query(`UPDATE receipt_templates SET is_default = true WHERE id = $1`, [id]);
      await audit(tx, ctx.orgId, "template.default", "receipt_template", id, { kind: t.rows[0].receipt_kind });
    });
    revalidatePath("/recus");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function archiveTemplate(id: string): Promise<ActionResult> {
  const ctx = await requireContext();
  const denied = deny(ctx, "settings.manage");
  if (denied) return denied;
  try {
    await ctxTx(ctx, async (tx) => {
      const t = await tx.query(`SELECT is_default FROM receipt_templates WHERE id = $1 AND org_id = $2`, [id, ctx.orgId]);
      if (!t.rows[0]) throw new Error("Modèle introuvable");
      if (t.rows[0].is_default) throw new Error("Choisissez d'abord un autre modèle par défaut");
      // Archivage (jamais de suppression) : les reçus émis gardent leur instantané.
      await tx.query(`UPDATE receipt_templates SET archived = true, updated_at = now() WHERE id = $1`, [id]);
      await audit(tx, ctx.orgId, "template.archive", "receipt_template", id);
    });
    revalidatePath("/recus");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
