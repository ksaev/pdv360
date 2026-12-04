"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { z } from "zod";
import { getUser } from "@/lib/auth";
import { createOwnOrganization, requireContext } from "@/lib/tenancy/context";

/** Change le point de vente actif (limité aux PDV autorisés pour ce membre). */
export async function switchPos(posId: string) {
  const ctx = await requireContext();
  if (!ctx.poses.some((p) => p.id === posId)) return { ok: false as const, error: "Point de vente non autorisé" };
  await db.query(
    `INSERT INTO user_prefs (user_id, active_org_id, active_pos_id) VALUES ($1,$2,$3)
     ON CONFLICT (user_id) DO UPDATE SET active_org_id = $2, active_pos_id = $3, updated_at = now()`,
    [ctx.user.id, ctx.orgId, posId],
  );
  revalidatePath("/", "layout");
  return { ok: true as const };
}

/** Change l'organisation active (si l'utilisateur est membre de plusieurs). */
export async function switchOrg(orgId: string) {
  const ctx = await requireContext();
  if (!ctx.orgs.some((o) => o.id === orgId)) return { ok: false as const, error: "Organisation non autorisée" };
  await db.query(
    `INSERT INTO user_prefs (user_id, active_org_id, active_pos_id) VALUES ($1,$2,NULL)
     ON CONFLICT (user_id) DO UPDATE SET active_org_id = $2, active_pos_id = NULL, updated_at = now()`,
    [ctx.user.id, orgId],
  );
  revalidatePath("/", "layout");
  return { ok: true as const };
}

/** Visite guidée terminée ou ignorée. */
export async function markTourDone() {
  const ctx = await requireContext();
  await db.query(
    `INSERT INTO user_prefs (user_id, active_org_id, active_pos_id, tour_done_at) VALUES ($1,$2,$3, now())
     ON CONFLICT (user_id) DO UPDATE SET tour_done_at = now(), updated_at = now()`,
    [ctx.user.id, ctx.orgId, ctx.posId],
  );
  return { ok: true as const };
}

/** Juste après l'inscription (sans invitation) : crée l'entreprise sous le nom saisi. */
export async function createCompanyAfterSignup(company: string) {
  const user = await getUser();
  if (!user) return { ok: false as const, error: "Session introuvable" };
  const name = z.string().trim().min(2).max(120).safeParse(company);
  if (!name.success) return { ok: false as const, error: "Nom d'entreprise invalide" };
  const any = await db.query(`SELECT 1 FROM org_members WHERE user_id = $1 LIMIT 1`, [user.id]);
  if (any.rows[0]) return { ok: true as const }; // déjà membre (invitation acceptée, double envoi)
  await createOwnOrganization(user, name.data);
  revalidatePath("/", "layout");
  return { ok: true as const };
}
