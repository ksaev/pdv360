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
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Points de vente</h1>
        <p className="text-sm text-muted-foreground">
          Chaque point de vente a sa caisse espèces et une puce par opérateur. Ses opérations, soldes et rapports sont séparés.
        </p>
      </div>
      <PosManager
        items={rows as { id: string; name: string; code: string | null; address: string | null; phone: string | null; active: boolean; agents: number; operations: number }[]}
      />
    </div>
  );
}
