import "server-only";
// Contexte de chaque requête : utilisateur, organisation active, rôle, PDV actif.
// TOUTE donnée métier est lue / écrite avec ctx.orgId (et ctx.posId pour les opérations PDV).
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { getUser, type CurrentUser } from "../auth";
import { db, withTx } from "../db";
import type { Db } from "../db-types";
import { newId } from "../db-types";
import { ensureOrgSetup } from "../ledger/setup";
import { sha256 } from "../ledger/receipts";
import { audit } from "../ledger/core";
import { can, type Permission, type Role } from "./permissions";

export type Ctx = {
  user: CurrentUser;
  orgId: string;
  orgName: string;
  role: Role;
  /** PDV actif (toujours défini : un agent est restreint à son PDV). */
  posId: string;
  posName: string;
  /** PDV imposé par l'affectation du membre (agent) */
  posLocked: boolean;
  poses: { id: string; name: string }[];
  orgs: { id: string; name: string; role: Role }[];
  isPlatformAdmin: boolean;
};

export class ForbiddenError extends Error {
  constructor(message = "Action non autorisée pour votre rôle") {
    super(message);
  }
}

export const INVITE_COOKIE = "pdv360_invite";

export function isPlatformAdmin(email: string) {
  const list = (process.env.PLATFORM_ADMIN_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.toLowerCase());
}

type Membership = { org_id: string; name: string; role: Role; pos_id: string | null };

async function memberships(userId: string): Promise<Membership[]> {
  const { rows } = await db.query<Membership>(
    `SELECT m.org_id, o.name, m.role, m.pos_id FROM org_members m JOIN organizations o ON o.id = m.org_id
      WHERE m.user_id = $1 AND m.active ORDER BY m.created_at`,
    [userId],
  );
  return rows;
}

/** Accepte une invitation (jeton en clair) pour cet utilisateur. Renvoie l'organisation rejointe. */
export async function acceptInvitation(user: CurrentUser, token: string): Promise<string | null> {
  return withTx(
    async (tx) => {
      const { rows } = await tx.query(
        `SELECT * FROM invitations WHERE token_hash = $1 FOR UPDATE`,
        [sha256(token)],
      );
      const inv = rows[0];
      if (!inv || inv.accepted_at || inv.revoked_at || new Date(inv.expires_at) < new Date()) return null;
      if (String(inv.email).toLowerCase() !== user.email.toLowerCase()) return null;
      await tx.query(
        `INSERT INTO org_members (org_id, user_id, role, pos_id) VALUES ($1,$2,$3,$4)
         ON CONFLICT (org_id, user_id) DO UPDATE SET role = EXCLUDED.role, pos_id = EXCLUDED.pos_id, active = true`,
        [inv.org_id, user.id, inv.role, inv.pos_id],
      );
      await tx.query(`UPDATE invitations SET accepted_at = now(), accepted_by = $2 WHERE id = $1`, [inv.id, user.id]);
      await tx.query(
        `INSERT INTO user_prefs (user_id, active_org_id, active_pos_id) VALUES ($1,$2,$3)
         ON CONFLICT (user_id) DO UPDATE SET active_org_id = $2, active_pos_id = $3, updated_at = now()`,
        [user.id, inv.org_id, inv.pos_id],
      );
      await audit(tx, inv.org_id, "member.join", "member", user.id, { role: inv.role, invitationId: inv.id });
      return inv.org_id as string;
    },
    { actorId: user.id },
  );
}

/** Nouveau client sans invitation : création de son organisation (il en est propriétaire). */
export async function createOwnOrganization(user: CurrentUser, companyName?: string) {
  await withTx(
    async (tx) => {
      const orgId = newId("org");
      const name = companyName?.trim() || user.name?.trim() || "Mon entreprise";
      await tx.query(`INSERT INTO organizations (id, name, created_by) VALUES ($1,$2,$3)`, [orgId, name, user.id]);
      await tx.query(`INSERT INTO org_members (org_id, user_id, role) VALUES ($1,$2,'owner')`, [orgId, user.id]);
      const posId = await ensureOrgSetup(tx, orgId, name);
      await tx.query(
        `INSERT INTO user_prefs (user_id, active_org_id, active_pos_id) VALUES ($1,$2,$3)
         ON CONFLICT (user_id) DO UPDATE SET active_org_id = $2, active_pos_id = $3, updated_at = now()`,
        [user.id, orgId, posId || null],
      );
    },
    { actorId: user.id },
  );
}

/** Contexte de la requête (mis en cache pour la durée de la requête). */
export const getContext = cache(async (): Promise<Ctx | null> => {
  const user = await getUser();
  if (!user) return null;

  let list = await memberships(user.id);
  if (list.length === 0) {
    const jar = await cookies();
    const token = jar.get(INVITE_COOKIE)?.value;
    if (token) await acceptInvitation(user, token);
    list = await memberships(user.id);
    // Un membre désactivé ne doit jamais se voir créer une nouvelle organisation.
    const former = await db.query(`SELECT 1 FROM org_members WHERE user_id = $1 LIMIT 1`, [user.id]);
    if (list.length === 0 && !former.rows[0]) {
      await createOwnOrganization(user);
      list = await memberships(user.id);
    }
  }
  if (list.length === 0) return null;

  const prefs = (await db.query(`SELECT active_org_id, active_pos_id FROM user_prefs WHERE user_id = $1`, [user.id])).rows[0];
  const m = list.find((x) => x.org_id === prefs?.active_org_id) ?? list[0];

  const poses = (
    await db.query<{ id: string; name: string }>(
      `SELECT id, name FROM points_of_sale WHERE org_id = $1 AND active ORDER BY created_at`,
      [m.org_id],
    )
  ).rows;
  let pos = m.pos_id ? poses.find((p) => p.id === m.pos_id) : poses.find((p) => p.id === prefs?.active_pos_id);
  pos ??= poses[0];
  if (!pos) return null; // organisation sans PDV actif : situation bloquée, gérée par l'écran d'erreur

  return {
    user,
    orgId: m.org_id,
    orgName: m.name,
    role: m.role,
    posId: pos.id,
    posName: pos.name,
    posLocked: !!m.pos_id,
    poses: m.pos_id ? poses.filter((p) => p.id === m.pos_id) : poses,
    orgs: list.map((x) => ({ id: x.org_id, name: x.name, role: x.role })),
    isPlatformAdmin: isPlatformAdmin(user.email),
  };
});

/** Exige une session et une appartenance (Server Components / Server Actions). */
export async function requireContext(permission?: Permission): Promise<Ctx> {
  const ctx = await getContext();
  if (!ctx) redirect((await getUser()) ? "/acces-suspendu" : "/login");
  // Page non autorisée : même réponse que si elle n'existait pas (app/(app)/not-found.tsx).
  if (permission && !can(ctx.role, permission)) notFound();
  return ctx;
}

/** Vérifie une permission (lève ForbiddenError). */
export function assertCan(ctx: Ctx, permission: Permission) {
  if (!can(ctx.role, permission)) throw new ForbiddenError();
}

/** Transaction SQL portant l'auteur (journal d'audit, created_by…). */
export function ctxTx<T>(ctx: Ctx, fn: (tx: Db) => Promise<T>): Promise<T> {
  return withTx(fn, { actorId: ctx.user.id });
}

/** PDV visible selon le rôle : un PDV précis, ou tous (null) si autorisé et demandé. */
export function scopePos(ctx: Ctx, requested?: string | null): string | null {
  if (requested === "all" && can(ctx.role, "pos.all") && !ctx.posLocked) return null;
  if (requested && requested !== "all" && ctx.poses.some((p) => p.id === requested)) return requested;
  return ctx.posId;
}

/** Pour les Server Actions : renvoie une erreur affichable si la permission manque. */
export function deny(ctx: Ctx, permission: Permission): { ok: false; error: string } | null {
  return can(ctx.role, permission) ? null : { ok: false, error: "Action non autorisée pour votre rôle" };
}
