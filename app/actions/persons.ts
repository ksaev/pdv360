"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireContext, ctxTx, deny } from "@/lib/tenancy/context";
import { newId } from "@/lib/db-types";
import { audit } from "@/lib/ledger/core";
import type { ActionResult } from "./operations";

const schema = z.object({
  name: z.string().trim().min(2, "Nom trop court").max(120),
  phone: z.string().trim().max(40).optional().transform((v) => v || null),
  notes: z.string().trim().max(1000).optional().transform((v) => v || null),
});

export async function createPerson(fd: FormData): Promise<ActionResult<{ id: string }>> {
  const ctx = await requireContext();
  const denied = deny(ctx, "personal.manage");
  if (denied) return denied;
  const p = schema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const id = newId("ps");
  await ctxTx(ctx, async (tx) => {
    await tx.query(`INSERT INTO persons (id, org_id, name, phone, notes) VALUES ($1,$2,$3,$4,$5)`, [id, ctx.orgId, p.data.name, p.data.phone, p.data.notes]);
    await audit(tx, ctx.orgId, "person.create", "person", id, p.data);
  });
  revalidatePath("/personnes");
  return { ok: true, id };
}

export async function updatePerson(id: string, fd: FormData): Promise<ActionResult> {
  const ctx = await requireContext();
  const denied = deny(ctx, "personal.manage");
  if (denied) return denied;
  const p = schema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  await ctxTx(ctx, async (tx) => {
    const before = await tx.query(`SELECT name, phone, notes FROM persons WHERE id = $1 AND org_id = $2`, [id, ctx.orgId]);
    if (!before.rows[0]) throw new Error("Personne introuvable");
    await tx.query(`UPDATE persons SET name = $3, phone = $4, notes = $5 WHERE id = $1 AND org_id = $2`, [id, ctx.orgId, p.data.name, p.data.phone, p.data.notes]);
    await audit(tx, ctx.orgId, "person.update", "person", id, { before: before.rows[0], after: p.data });
  });
  revalidatePath(`/personnes/${id}`);
  return { ok: true };
}

export async function setPersonArchived(id: string, archived: boolean): Promise<ActionResult> {
  const ctx = await requireContext();
  const denied = deny(ctx, "personal.manage");
  if (denied) return denied;
  await ctxTx(ctx, async (tx) => {
    await tx.query(`UPDATE persons SET archived = $3 WHERE id = $1 AND org_id = $2`, [id, ctx.orgId, archived]);
    await audit(tx, ctx.orgId, archived ? "person.archive" : "person.unarchive", "person", id);
  });
  revalidatePath("/personnes", "layout");
  return { ok: true };
}
