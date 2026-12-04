import { notFound } from "next/navigation";
import { requireContext } from "@/lib/tenancy/context";
import { db } from "@/lib/db";
import { AdminClient, type AdminArticle, type AdminTicket } from "./admin-client";

export const metadata = { title: "Administration KSTA GROUP" };

export default async function AdminPage() {
  const ctx = await requireContext();
  if (!ctx.isPlatformAdmin) notFound();
  const [articles, tickets] = await Promise.all([
    db.query(`SELECT id, slug, title, category, kind, summary, body, media_url, context, published, sort_order, updated_at FROM help_articles ORDER BY sort_order, title`),
    db.query(
      `SELECT t.id, t.subject, t.category, t.status, t.created_at, t.updated_at, o.name AS org_name, u.name AS user_name, u.email AS user_email,
              COALESCE(json_agg(json_build_object('body', m.body, 'from_staff', m.from_staff, 'created_at', m.created_at) ORDER BY m.created_at)
                       FILTER (WHERE m.id IS NOT NULL), '[]') AS messages
         FROM support_tickets t JOIN organizations o ON o.id = t.org_id LEFT JOIN "user" u ON u.id = t.user_id
         LEFT JOIN support_messages m ON m.ticket_id = t.id
        GROUP BY t.id, o.name, u.name, u.email
        ORDER BY (t.status = 'open') DESC, t.updated_at DESC LIMIT 200`,
    ),
  ]);
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Administration KSTA GROUP</h1>
        <p className="text-sm text-muted-foreground">
          Contenus du centre d&apos;aide (seule source utilisée par l&apos;assistant) et demandes d&apos;assistance de toutes les entreprises clientes.
        </p>
      </div>
      <AdminClient
        articles={articles.rows.map((a) => ({ ...a, updated_at: String(a.updated_at) })) as unknown as AdminArticle[]}
        tickets={tickets.rows.map((t) => ({ ...t, created_at: String(t.created_at), updated_at: String(t.updated_at) })) as unknown as AdminTicket[]}
      />
    </div>
  );
}
