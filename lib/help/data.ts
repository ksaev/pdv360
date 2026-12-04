import "server-only";
import { db } from "../db";
import type { HelpArticle } from "./search";

export async function publishedArticles(): Promise<HelpArticle[]> {
  const { rows } = await db.query<HelpArticle>(
    `SELECT id, slug, title, category, kind, summary, body, media_url, context, sort_order
       FROM help_articles WHERE published ORDER BY sort_order, title`,
  );
  return rows;
}

/** Tickets d'UNE organisation (appelé uniquement côté serveur avec ctx.orgId). */
export async function ticketsForOrg(orgId: string) {
  const { rows } = await db.query(
    `SELECT t.id, t.subject, t.category, t.status, t.created_at, t.updated_at,
            COALESCE(json_agg(json_build_object('body', m.body, 'from_staff', m.from_staff, 'created_at', m.created_at) ORDER BY m.created_at)
                     FILTER (WHERE m.id IS NOT NULL), '[]') AS messages
       FROM support_tickets t LEFT JOIN support_messages m ON m.ticket_id = t.id
      WHERE t.org_id = $1 GROUP BY t.id ORDER BY t.updated_at DESC LIMIT 50`,
    [orgId],
  );
  return rows as { id: string; subject: string; category: string; status: string; created_at: Date; updated_at: Date; messages: { body: string; from_staff: boolean; created_at: string }[] }[];
}
