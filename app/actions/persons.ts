"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { withTx } from "@/lib/db";
import { newId } from "@/lib/db-types";
import { audit } from "@/lib/ledger/core";
import type { ActionResult } from "./operations";

const schema = z.object({
  name: z.string().trim().min(2, "Nom trop court").max(120),
  phone: z.string().trim().max(40).optional().transform((v) => v || null),
  notes: z.string().trim().max(1000).optional().transform((v) => v || null),
});

export async function createPerson(fd: FormData): Promise<ActionResult<{ id: string }>> {
  const user = await requireUser();
  const p = schema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const id = newId("ps");
  await withTx(async (tx) => {
    await tx.query(`INSERT INTO persons (id, user_id, name, phone, notes) VALUES ($1,$2,$3,$4,$5)`, [id, user.id, p.data.name, p.data.phone, p.data.notes]);
    await audit(tx, user.id, "person.create", "person", id, p.data);
  });
  revalidatePath("/personnes");
  return { ok: true, id };
}

export async function updatePerson(id: string, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const p = schema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  await withTx(async (tx) => {
    const before = await tx.query(`SELECT name, phone, notes FROM persons WHERE id = $1 AND user_id = $2`, [id, user.id]);
    if (!before.rows[0]) throw new Error("Personne introuvable");
    await tx.query(`UPDATE persons SET name = $3, phone = $4, notes = $5 WHERE id = $1 AND user_id = $2`, [id, user.id, p.data.name, p.data.phone, p.data.notes]);
    await audit(tx, user.id, "person.update", "person", id, { before: before.rows[0], after: p.data });
  });
  revalidatePath(`/personnes/${id}`);
  return { ok: true };
}

export async function setPersonArchived(id: string, archived: boolean): Promise<ActionResult> {
  const user = await requireUser();
  await withTx(async (tx) => {
    await tx.query(`UPDATE persons SET archived = $3 WHERE id = $1 AND user_id = $2`, [id, user.id, archived]);
    await audit(tx, user.id, archived ? "person.archive" : "person.unarchive", "person", id);
  });
  revalidatePath("/personnes", "layout");
  return { ok: true };
}
