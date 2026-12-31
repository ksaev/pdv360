import { PageHeader } from "@/components/shell/page";
import { requireContext } from "@/lib/tenancy/context";
import { db } from "@/lib/db";
import { PosManager } from "./pos-manager";

export const metadata = { title: "Points de vente" };

export default async function PosPage() {
  const ctx = await requireContext("pos.manage");
  const { rows } = await db.query(
    `SELECT p.id, p.name, p.code, p.address, p.phone, p.active,
            (SELECT count(*)::int FROM org_members m WHERE m.org_id = p.org_id AND m.pos_id = p.id AND m.active) AS agents,
            (SELECT count(*)::int FROM transactions t WHERE t.pos_id = p.id AND t.status = 'validated') AS operations
       FROM points_of_sale p WHERE p.org_id = $1 ORDER BY p.active DESC, p.created_at`,
    [ctx.orgId],
  );
  return (
    <div className="space-y-5">
      <PageHeader title="Points de vente" description="Chaque point de vente a sa caisse, ses puces et ses rapports, séparés des autres." />
      <PosManager
        items={rows as { id: string; name: string; code: string | null; address: string | null; phone: string | null; active: boolean; agents: number; operations: number }[]}
      />
    </div>
  );
}
