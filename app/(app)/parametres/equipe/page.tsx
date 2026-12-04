import { requireContext } from "@/lib/tenancy/context";
import { db } from "@/lib/db";
import { PageHelp } from "@/components/help/page-help";
import { TeamManager, type Member, type Invitation } from "./team-manager";

export const metadata = { title: "Équipe & rôles" };

export default async function TeamPage() {
  const ctx = await requireContext("members.manage");
  const [members, invitations] = await Promise.all([
    db.query(
      `SELECT m.user_id, m.role, m.pos_id, m.active, m.created_at, u.name, u.email, p.name AS pos_name,
              (SELECT max(s."updatedAt") FROM session s WHERE s."userId" = m.user_id) AS last_seen
         FROM org_members m JOIN "user" u ON u.id = m.user_id LEFT JOIN points_of_sale p ON p.id = m.pos_id
        WHERE m.org_id = $1 ORDER BY m.active DESC, m.created_at`,
      [ctx.orgId],
    ),
    db.query(
      `SELECT i.id, i.email, i.role, i.expires_at, p.name AS pos_name FROM invitations i LEFT JOIN points_of_sale p ON p.id = i.pos_id
        WHERE i.org_id = $1 AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now() ORDER BY i.created_at DESC`,
      [ctx.orgId],
    ),
  ]);
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          Équipe &amp; rôles <PageHelp slug="equipe-et-roles" />
        </h1>
        <p className="text-sm text-muted-foreground">Un compte par personne. Chaque opération reste attribuée à son auteur.</p>
      </div>
      <TeamManager
        me={ctx.user.id}
        myRole={ctx.role}
        poses={ctx.poses}
        members={members.rows.map((m) => ({ ...m, created_at: String(m.created_at), last_seen: m.last_seen ? String(m.last_seen) : null })) as unknown as Member[]}
        invitations={invitations.rows.map((i) => ({ ...i, expires_at: String(i.expires_at) })) as unknown as Invitation[]}
      />
    </div>
  );
}
