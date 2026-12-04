"use server";
// Administration de l'organisation : points de vente, membres, invitations.
// Chaque action vérifie la permission côté serveur et écrit au journal d'audit.
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireContext, ctxTx, deny } from "@/lib/tenancy/context";
import { canAssignRole, type Role } from "@/lib/tenancy/permissions";
import { newId } from "@/lib/db-types";
import { audit, walletBalance } from "@/lib/ledger/core";
import { createPointOfSale } from "@/lib/ledger/setup";
import { sha256 } from "@/lib/ledger/receipts";
import { appUrl } from "@/lib/app-url";

type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };

function fail(e: unknown): { ok: false; error: string } {
  if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Saisie invalide" };
  const err = e as { code?: string; message?: string };
  if (err?.code === "23505") return { ok: false, error: "Ce nom existe déjà" };
  return { ok: false, error: err?.message ?? "Erreur" };
}

const posSchema = z.object({
  name: z.string().trim().min(2, "Nom trop court").max(80),
  code: z.string().trim().max(20).optional().nullable(),
  address: z.string().trim().max(200).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
});

export async function createPosAction(input: z.input<typeof posSchema>): Promise<R<{ id: string }>> {
  const ctx = await requireContext();
  const denied = deny(ctx, "pos.manage");
  if (denied) return denied;
  try {
    const p = posSchema.parse(input);
    const id = await ctxTx(ctx, (tx) => createPointOfSale(tx, ctx.orgId, p.name, { code: p.code || null, address: p.address || null, phone: p.phone || null }));
    revalidatePath("/", "layout");
    return { ok: true, id };
  } catch (e) {
    return fail(e);
  }
}

export async function updatePosAction(id: string, input: z.input<typeof posSchema> & { active?: boolean }): Promise<R> {
  const ctx = await requireContext();
  const denied = deny(ctx, "pos.manage");
  if (denied) return denied;
  try {
    const p = posSchema.parse(input);
    await ctxTx(ctx, async (tx) => {
      const cur = (await tx.query(`SELECT * FROM points_of_sale WHERE id = $1 AND org_id = $2 FOR UPDATE`, [id, ctx.orgId])).rows[0];
      if (!cur) throw new Error("Point de vente introuvable");
      const active = input.active ?? cur.active;
      if (cur.active && !active) {
        const others = await tx.query(`SELECT count(*)::int AS n FROM points_of_sale WHERE org_id = $1 AND active AND id <> $2`, [ctx.orgId, id]);
        if (others.rows[0].n === 0) throw new Error("Impossible de désactiver le dernier point de vente actif");
        const ws = await tx.query<{ id: string; name: string }>(`SELECT id, name FROM wallets WHERE pos_id = $1 AND active`, [id]);
        for (const w of ws.rows) {
          if ((await walletBalance(tx, w.id)) !== 0) throw new Error(`Videz d'abord « ${w.name} » (transfert) avant de désactiver ce point de vente`);
        }
        const agents = await tx.query(`SELECT count(*)::int AS n FROM org_members WHERE org_id = $1 AND pos_id = $2 AND active`, [ctx.orgId, id]);
        if (agents.rows[0].n > 0) throw new Error("Des agents sont affectés à ce point de vente : réaffectez-les d'abord");
      }
      await tx.query(`UPDATE points_of_sale SET name = $3, code = $4, address = $5, phone = $6, active = $7 WHERE id = $1 AND org_id = $2`, [
        id,
        ctx.orgId,
        p.name,
        p.code || null,
        p.address || null,
        p.phone || null,
        active,
      ]);
      await audit(tx, ctx.orgId, "pos.update", "point_of_sale", id, { name: p.name, before: { name: cur.name, active: cur.active }, active });
    });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().email("Adresse e-mail invalide"),
  role: z.enum(["manager", "agent", "viewer"]),
  posId: z.string().optional().nullable(),
});

/** Crée une invitation : renvoie le lien (le jeton en clair n'est jamais stocké, seul son SHA-256). */
export async function inviteMemberAction(input: z.input<typeof inviteSchema>): Promise<R<{ link: string }>> {
  const ctx = await requireContext();
  const denied = deny(ctx, "members.manage");
  if (denied) return denied;
  try {
    const p = inviteSchema.parse(input);
    if (!canAssignRole(ctx.role, p.role)) throw new Error("Vous ne pouvez pas attribuer ce rôle");
    if (p.role === "agent" && !p.posId) throw new Error("Choisissez le point de vente de l'agent");
    const token = randomBytes(32).toString("base64url");
    await ctxTx(ctx, async (tx) => {
      if (p.posId) {
        const pos = await tx.query(`SELECT 1 FROM points_of_sale WHERE id = $1 AND org_id = $2 AND active`, [p.posId, ctx.orgId]);
        if (!pos.rows[0]) throw new Error("Point de vente introuvable");
      }
      const member = await tx.query(
        `SELECT 1 FROM org_members m JOIN "user" u ON u.id = m.user_id WHERE m.org_id = $1 AND lower(u.email) = $2 AND m.active`,
        [ctx.orgId, p.email],
      );
      if (member.rows[0]) throw new Error("Cette personne est déjà membre de l'équipe");
      // Une seule invitation ouverte par adresse
      await tx.query(`UPDATE invitations SET revoked_at = now() WHERE org_id = $1 AND lower(email) = $2 AND accepted_at IS NULL AND revoked_at IS NULL`, [
        ctx.orgId,
        p.email,
      ]);
      const id = newId("inv");
      await tx.query(
        `INSERT INTO invitations (id, org_id, email, role, pos_id, token_hash, created_by, expires_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7, now() + interval '7 days')`,
        [id, ctx.orgId, p.email, p.role, p.role === "manager" ? null : p.posId || null, sha256(token), ctx.user.id],
      );
      await audit(tx, ctx.orgId, "invitation.create", "invitation", id, { email: p.email, role: p.role, posId: p.posId ?? null });
    });
    revalidatePath("/parametres/equipe");
    return { ok: true, link: `${appUrl()}/invitation/${token}` };
  } catch (e) {
    return fail(e);
  }
}

export async function revokeInvitationAction(id: string): Promise<R> {
  const ctx = await requireContext();
  const denied = deny(ctx, "members.manage");
  if (denied) return denied;
  try {
    await ctxTx(ctx, async (tx) => {
      const r = await tx.query(`UPDATE invitations SET revoked_at = now() WHERE id = $1 AND org_id = $2 AND accepted_at IS NULL AND revoked_at IS NULL RETURNING id`, [id, ctx.orgId]);
      if (!r.rows[0]) throw new Error("Invitation introuvable ou déjà utilisée");
      await audit(tx, ctx.orgId, "invitation.revoke", "invitation", id, {});
    });
    revalidatePath("/parametres/equipe");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Modifie le rôle / le PDV / l'activation d'un membre. Les opérations passées restent attribuées. */
export async function updateMemberAction(userId: string, input: { role?: Role; posId?: string | null; active?: boolean }): Promise<R> {
  const ctx = await requireContext();
  const denied = deny(ctx, "members.manage");
  if (denied) return denied;
  try {
    if (userId === ctx.user.id) throw new Error("Vous ne pouvez pas modifier votre propre accès");
    await ctxTx(ctx, async (tx) => {
      const m = (await tx.query(`SELECT role, pos_id, active FROM org_members WHERE org_id = $1 AND user_id = $2 FOR UPDATE`, [ctx.orgId, userId])).rows[0];
      if (!m) throw new Error("Membre introuvable");
      if (!canAssignRole(ctx.role, m.role)) throw new Error("Vous ne pouvez pas modifier ce membre");
      const role: Role = input.role ?? m.role;
      if (!canAssignRole(ctx.role, role)) throw new Error("Vous ne pouvez pas attribuer ce rôle");
      let posId = input.posId === undefined ? m.pos_id : input.posId || null;
      if (role === "manager") posId = null;
      if (role === "agent" && !posId) throw new Error("Un agent doit être affecté à un point de vente");
      if (posId) {
        const pos = await tx.query(`SELECT 1 FROM points_of_sale WHERE id = $1 AND org_id = $2 AND active`, [posId, ctx.orgId]);
        if (!pos.rows[0]) throw new Error("Point de vente introuvable");
      }
      const active = input.active ?? m.active;
      await tx.query(`UPDATE org_members SET role = $3, pos_id = $4, active = $5 WHERE org_id = $1 AND user_id = $2`, [ctx.orgId, userId, role, posId, active]);
      if (!active && m.active) {
        // Déconnexion immédiate de tous ses appareils
        await tx.query(`DELETE FROM session WHERE "userId" = $1`, [userId]);
      }
      await audit(tx, ctx.orgId, active ? "member.update" : "member.disable", "member", userId, {
        before: { role: m.role, posId: m.pos_id, active: m.active },
        after: { role, posId, active },
      });
    });
    revalidatePath("/parametres/equipe");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
