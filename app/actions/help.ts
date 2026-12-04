"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTx } from "@/lib/db";
import { newId } from "@/lib/db-types";
import { requireContext, ctxTx } from "@/lib/tenancy/context";
import { audit } from "@/lib/ledger/core";

type R = { ok: true } | { ok: false; error: string };
const fail = (e: unknown): R => ({ ok: false, error: e instanceof z.ZodError ? e.issues[0]?.message ?? "Saisie invalide" : (e as Error).message });

/** Message ajouté par le client sur un ticket de son organisation. */
export async function replyTicket(ticketId: string, body: string): Promise<R> {
  const ctx = await requireContext();
  try {
    const text = z.string().trim().min(2, "Message trop court").max(5000).parse(body);
    await ctxTx(ctx, async (tx) => {
      const t = await tx.query(`SELECT id FROM support_tickets WHERE id = $1 AND org_id = $2`, [ticketId, ctx.orgId]);
      if (!t.rows[0]) throw new Error("Ticket introuvable");
      await tx.query(`INSERT INTO support_messages (ticket_id, author_id, body) VALUES ($1,$2,$3)`, [ticketId, ctx.user.id, text]);
      await tx.query(`UPDATE support_tickets SET status = 'open', updated_at = now() WHERE id = $1`, [ticketId]);
    });
    revalidatePath("/aide");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ------------------------------------------------------------------ administration KSTA GROUP
async function requireAdmin() {
  const ctx = await requireContext();
  if (!ctx.isPlatformAdmin) throw new Error("Réservé à l'administration KSTA GROUP");
  return ctx;
}

const articleSchema = z.object({
  id: z.string().optional().nullable(),
  slug: z.string().trim().regex(/^[a-z0-9-]{3,60}$/, "Identifiant : lettres minuscules, chiffres et tirets"),
  title: z.string().trim().min(3).max(160),
  category: z.string().trim().min(2).max(60),
  kind: z.enum(["article", "faq", "video", "pdf"]),
  summary: z.string().trim().max(300).optional().nullable(),
  body: z.string().trim().min(10, "Contenu trop court").max(20000),
  media_url: z.string().trim().url().optional().nullable().or(z.literal("").transform(() => null)),
  context: z.string().trim().max(120).optional().nullable().or(z.literal("").transform(() => null)),
  published: z.boolean(),
  sort_order: z.number().int().min(0).max(10000),
});

export async function saveArticle(input: z.input<typeof articleSchema>): Promise<R> {
  try {
    const ctx = await requireAdmin();
    const a = articleSchema.parse(input);
    await withTx(async (tx) => {
      if (a.id) {
        await tx.query(
          `UPDATE help_articles SET slug=$2, title=$3, category=$4, kind=$5, summary=$6, body=$7, media_url=$8, context=$9,
                  published=$10, sort_order=$11, updated_by=$12, updated_at=now() WHERE id=$1`,
          [a.id, a.slug, a.title, a.category, a.kind, a.summary ?? null, a.body, a.media_url ?? null, a.context ?? null, a.published, a.sort_order, ctx.user.id],
        );
      } else {
        await tx.query(
          `INSERT INTO help_articles (id, slug, title, category, kind, summary, body, media_url, context, published, sort_order, updated_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [newId("ha"), a.slug, a.title, a.category, a.kind, a.summary ?? null, a.body, a.media_url ?? null, a.context ?? null, a.published, a.sort_order, ctx.user.id],
        );
      }
    }, { actorId: ctx.user.id });
    revalidatePath("/aide");
    revalidatePath("/admin");
    return { ok: true };
  } catch (e) {
    const err = e as { code?: string };
    if (err?.code === "23505") return { ok: false, error: "Cet identifiant d'article existe déjà" };
    return fail(e);
  }
}

export async function staffReply(ticketId: string, body: string, status: "answered" | "closed"): Promise<R> {
  try {
    const ctx = await requireAdmin();
    const text = z.string().trim().min(2).max(5000).parse(body);
    await withTx(async (tx) => {
      const t = (await tx.query(`SELECT org_id FROM support_tickets WHERE id = $1`, [ticketId])).rows[0];
      if (!t) throw new Error("Ticket introuvable");
      await tx.query(`INSERT INTO support_messages (ticket_id, author_id, from_staff, body) VALUES ($1,$2,true,$3)`, [ticketId, ctx.user.id, text]);
      await tx.query(`UPDATE support_tickets SET status = $2, updated_at = now() WHERE id = $1`, [ticketId, status]);
      await audit(tx, t.org_id, "support.staff_reply", "support_ticket", ticketId, { by: ctx.user.email, status });
    }, { actorId: ctx.user.id });
    revalidatePath("/admin");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
