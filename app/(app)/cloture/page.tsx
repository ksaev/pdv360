import { requireContext, scopePos } from "@/lib/tenancy/context";
import { can } from "@/lib/tenancy/permissions";
import { db, walletBalances } from "@/lib/data";
import { dashboardStats } from "@/lib/ledger/queries";
import { listClosings } from "@/lib/ledger/closings";
import { resolvePeriod } from "@/lib/period";
import { PosScope } from "@/components/pos-scope";
import { ClosingClient } from "./closing-client";

export const metadata = { title: "Clôture de caisse" };

export default async function CloturePage({ searchParams }: PageProps<"/cloture">) {
  const ctx = await requireContext("op.create");
  const sp = (await searchParams) as Record<string, string | undefined>;
  const posId = scopePos(ctx, sp.pos === "all" ? undefined : sp.pos) ?? ctx.posId;
  const today = resolvePeriod({}, "today");
  const [wallets, stats, history] = await Promise.all([
    walletBalances(db, ctx.orgId, false, posId),
    dashboardStats(db, ctx.orgId, today.from, today.to, posId),
    listClosings(db, ctx.orgId, posId, 20),
  ]);
  const cash = wallets.filter((w) => w.scope === "pdv" && w.kind === "cash" && w.pos_id === posId);
  const electronic = wallets.filter((w) => w.scope === "pdv" && w.kind === "electronic" && w.pos_id === posId);
  // Comptage « à l'aveugle » : l'agent ne voit le solde théorique qu'après avoir validé son comptage.
  const showExpected = can(ctx.role, "funds.manage");
  const posName = ctx.poses.find((p) => p.id === posId)?.name ?? ctx.posName;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Clôture de caisse</h1>
          <p className="text-sm text-muted-foreground">
            {ctx.orgName} · {posName} · comptez les billets et pièces, PDV 360 calcule l&apos;écart.
          </p>
        </div>
        <PosScope current={posId} poses={ctx.poses} allowAll={false} />
      </div>
      <ClosingClient
        wallets={cash.map((w) => ({ id: w.id, name: w.name, balance: showExpected ? w.balance : null }))}
        puces={electronic.map((w) => ({ name: w.name, balance: w.balance, color: w.service_color }))}
        showExpected={showExpected}
        canAdjust={can(ctx.role, "funds.manage")}
        org={ctx.orgName}
        pos={posName}
        agent={ctx.user.name ?? ctx.user.email}
        today={{ count: stats.deposits.count + stats.withdrawals.count, deposits: stats.deposits.volume, withdrawals: stats.withdrawals.volume, revenue: stats.revenue }}
        history={history.map((h) => ({ ...h, closed_at: new Date(h.closed_at).toISOString() }))}
      />
    </div>
  );
}
