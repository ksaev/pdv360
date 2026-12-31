"use server";
// Comptes associés : chaque action vérifie le rôle, puis lib/ledger/partners.ts vérifie le côté.
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { getUser } from "@/lib/auth";
import { appUrl } from "@/lib/app-url";
import { BusinessError } from "@/lib/domain/operations";
import { sha256 } from "@/lib/ledger/receipts";
import * as partners from "@/lib/ledger/partners";
import { createOwnOrganization, ctxTx, deny, getContext, requireContext, type Ctx } from "@/lib/tenancy/context";
import { can } from "@/lib/tenancy/permissions";
import type { Db } from "@/lib/db-types";
import type { ActionResult } from "./operations";

const LINK_DAYS = 14;
const text = (max: number) => z.string().trim().max(max).nullish().transform((v) => v || null);

function fail(e: unknown): { ok: false; error: string } {
  if (e instanceof BusinessError) return { ok: false, error: e.message };
  if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Saisie invalide" };
  if ((e as { code?: string })?.code === "23505") return { ok: false, error: "Vous avez déjà un compte ouvert avec cet associé" };
  console.error(e);
  return { ok: false, error: "Erreur inattendue : rien n'a été enregistré." };
}

async function run<T extends object>(fn: (tx: Db, ctx: Ctx) => Promise<T | void>): Promise<ActionResult<T>> {
  const ctx = await requireContext();
  const denied = deny(ctx, "partner.manage");
  if (denied) return denied;
  try {
    const r = await ctxTx(ctx, (tx) => fn(tx, ctx));
    revalidatePath("/", "layout");
    return { ok: true, ...(r ?? {}) } as ActionResult<T>;
  } catch (e) {
    return fail(e);
  }
}

function newLink() {
  const token = randomBytes(24).toString("base64url");
  return { hash: sha256(token), url: `${appUrl()}/associe/${token}`, expiresAt: new Date(Date.now() + LINK_DAYS * 86400000) };
}

const partnerSchema = z.object({ name: z.string().trim().min(2, "Indiquez le nom de votre associé").max(80), phone: text(40) });

export async function createPartnerAction(input: z.input<typeof partnerSchema>) {
  return run(async (tx, ctx) => {
    const p = partnerSchema.parse(input);
    const link = newLink();
    const id = await partners.createPartnership(tx, ctx.orgId, {
      partnerName: p.name,
      partnerPhone: p.phone,
      myName: ctx.user.name?.trim() || ctx.orgName,
      tokenHash: link.hash,
      expiresAt: link.expiresAt,
    });
    return { id, link: link.url };
  });
}

export async function renewPartnerLinkAction(id: string) {
  return run(async (tx, ctx) => {
    const link = newLink();
    await partners.renewPartnerLink(tx, ctx.orgId, id, link.hash, link.expiresAt);
    return { link: link.url };
  });
}

export async function updatePartnerAction(id: string, input: z.input<typeof partnerSchema>) {
  return run(async (tx, ctx) => {
    const p = partnerSchema.parse(input);
    await partners.updatePartnerLabel(tx, ctx.orgId, id, p.name, p.phone);
  });
}

export async function closePartnerAction(id: string) {
  return run((tx, ctx) => partners.closePartnership(tx, ctx.orgId, id));
}

const declareSchema = z.object({
  idempotencyKey: z.string().min(8).max(80),
  kind: z.enum(["transfer", "third_party", "opening"]),
  iPaid: z.boolean(),
  amount: z.number({ error: "Saisissez un montant" }).int().positive("Saisissez un montant").max(1e12),
  channel: z.enum(["cash", "uv"]).nullish(),
  operator: text(60),
  beneficiaryName: text(80),
  beneficiaryPhone: text(40),
  externalRef: text(80),
  note: text(300),
  occurredAt: z.string().nullish(),
  walletId: text(80),
});
export type DeclarePayload = z.input<typeof declareSchema>;

export async function declareMovementAction(partnershipId: string, input: DeclarePayload) {
  return run(async (tx, ctx) => {
    const { occurredAt, ...p } = declareSchema.parse(input);
    const at = occurredAt ? new Date(occurredAt) : null;
    if (at && Number.isNaN(at.getTime())) throw new BusinessError("Date invalide");
    if (at && at.getTime() > Date.now() + 5 * 60_000) throw new BusinessError("La date ne peut pas être dans le futur");
    return partners.declareMovement(tx, ctx.orgId, partnershipId, { ...p, occurredAt: at });
  });
}

export async function confirmMovementAction(id: string, walletId: string | null) {
  return run((tx, ctx) => partners.confirmMovement(tx, ctx.orgId, id, walletId));
}
export async function refuseMovementAction(id: string, reason: string) {
  return run((tx, ctx) => partners.refuseMovement(tx, ctx.orgId, id, String(reason).slice(0, 300)));
}
export async function cancelMovementAction(id: string) {
  return run((tx, ctx) => partners.cancelMovement(tx, ctx.orgId, id));
}
export async function requestVoidAction(id: string, reason: string) {
  return run((tx, ctx) => partners.requestVoid(tx, ctx.orgId, id, String(reason).slice(0, 300)));
}
export async function answerVoidAction(id: string, accept: boolean) {
  return run((tx, ctx) => partners.answerVoid(tx, ctx.orgId, id, accept === true));
}

/** L'associé ouvre le lien, connecté : le compte rejoint SON entreprise, jamais celle de l'invitant. */
export async function joinPartnerAction(token: string): Promise<ActionResult<{ id: string }>> {
  const user = await getUser();
  if (!user) return { ok: false, error: "Connectez-vous d'abord" };
  try {
    const hash = sha256(token);
    const invite = await partners.findPartnerInvite(db, hash);
    if (!invite) throw new BusinessError("Lien invalide, expiré ou déjà utilisé");
    let ctx = await getContext();
    if (!ctx) return { ok: false, error: "Votre accès est suspendu" };
    const usable = (o: { id: string; role: Ctx["role"] }) => o.id !== invite.org_a && can(o.role, "partner.manage");
    let orgId = [{ id: ctx.orgId, role: ctx.role }, ...ctx.orgs].find(usable)?.id;
    if (!orgId) {
      if (ctx.orgs.some((o) => o.id === invite.org_a && o.role === "owner")) throw new BusinessError("Ce lien est destiné à votre associé, pas à votre propre entreprise");
      // Membre de l'équipe de l'invitant (ou agent ailleurs) : il lui faut son propre espace.
      await createOwnOrganization(user);
      orgId = (await db.query(`SELECT active_org_id FROM user_prefs WHERE user_id = $1`, [user.id])).rows[0].active_org_id as string;
    }
    ctx = { ...ctx, orgId };
    const id = await ctxTx(ctx, (tx) => partners.joinPartnership(tx, orgId, user.id, hash));
    await db.query(
      `UPDATE user_prefs SET active_org_id = $2, active_pos_id = CASE WHEN active_org_id = $2 THEN active_pos_id END, updated_at = now() WHERE user_id = $1`,
      [user.id, orgId],
    );
    revalidatePath("/", "layout");
    return { ok: true, id };
  } catch (e) {
    return fail(e);
  }
}
