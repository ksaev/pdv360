import Link from "next/link";
import { requireContext, scopePos } from "@/lib/tenancy/context";
import { can } from "@/lib/tenancy/permissions";
import { db } from "@/lib/db";
import { pendingCommissions } from "@/lib/ledger/queries";
import { breakdown, commissionPayouts } from "@/lib/ledger/reports";
import { resolvePeriod } from "@/lib/period";
import { formatAmount } from "@/lib/domain/money";
import { formatDateTime } from "@/lib/format";
import { PeriodFilter } from "@/components/period-filter";
import { PosScope } from "@/components/pos-scope";
import { EmptyState, PageHeader, Panel } from "@/components/shell/page";

export const metadata = { title: "Commissions" };

export default async function CommissionsPage({ searchParams }: PageProps<"/commissions">) {
  const ctx = await requireContext();
  const sp = (await searchParams) as Record<string, string | undefined>;
  const period = resolvePeriod(sp, "month");
  const allowAll = can(ctx.role, "pos.all") && !ctx.posLocked;
  const posId = scopePos(ctx, sp.pos ?? (allowAll ? "all" : undefined));
  const [pending, rows, payouts] = await Promise.all([
    pendingCommissions(db, ctx.orgId, posId),
    breakdown(db, ctx.orgId, period.from, period.to, posId),
    commissionPayouts(db, ctx.orgId, posId),
  ]);
  // Agrégat par opérateur sur la période
  const byService = new Map<string, { name: string; color: string | null; fees: number; credited: number; due: number; count: number }>();
  for (const r of rows) {
    const k = r.service_id ?? "_";
    const cur = byService.get(k) ?? { name: r.service_name ?? "—", color: r.service_color, fees: 0, credited: 0, due: 0, count: 0 };
    cur.fees += r.fees;
    cur.credited += r.commissions_credited;
    cur.due += r.commissions_due;
    cur.count += r.dep_count + r.wd_count;
    byService.set(k, cur);
  }
  const total = [...byService.values()].reduce((s, v) => s + v.fees + v.credited + v.due, 0);
  const canRecord = can(ctx.role, "op.create");

  return (
    <div className="space-y-5">
      <PageHeader title="Commissions" help="commissions" description={`Revenu = frais clients + commissions opérateurs · ${period.label}`}>
        <PosScope current={posId} poses={ctx.poses} allowAll={allowAll} />
        <PeriodFilter current={period.key} from={period.fromStr} to={period.toStr} />
      </PageHeader>

      <Panel flush title="À percevoir des opérateurs" description="Cumul de toutes les périodes">
        <ul className="grid overflow-hidden [&>*]:shadow-[0_0_0_0.5px_var(--border)] [grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr))]">
          {pending.map((p) => (
            <li key={p.service_id} className="flex flex-col bg-card px-4 py-4 sm:px-5">
              <span className="text-sm font-medium">{p.service_name}</span>
              <span className={`amount mt-1 text-xl font-bold ${p.pending > 0 ? "text-warning" : ""}`}>{formatAmount(Math.max(0, p.pending))}</span>
              <span className="text-xs text-muted-foreground">Dû {formatAmount(p.due)} · reçu {formatAmount(p.paid)}</span>
              {canRecord && p.pending > 0 && (
                <Link href={`/pdv?op=commission_payout&service=${p.service_id}`} className="mt-3 inline-flex min-h-9 items-center self-start rounded-lg bg-accent px-3 text-sm font-semibold text-accent-foreground hover:bg-secondary">
                  Versement reçu
                </Link>
              )}
            </li>
          ))}
          {pending.length === 0 && <li className="bg-card"><EmptyState title="Aucune commission à percevoir" /></li>}
        </ul>
      </Panel>

      <Panel flush title="Revenu par opérateur" description={period.label}>
        <div>
          <table className="data-table">
            <thead>
              <tr>
                <th>Opérateur</th>
                <th>Opérations</th>
                <th>Frais clients</th>
                <th>Commissions créditées</th>
                <th>Commissions à percevoir</th>
                <th>Revenu</th>
              </tr>
            </thead>
            <tbody>
              {[...byService.entries()].map(([k, v]) => (
                <tr key={k}>
                  <td>
                    <span><span className="mr-2 inline-block size-2.5 rounded-full" style={{ background: v.color ?? "#94a3b8" }} />
                    {v.name}</span>
                  </td>
                  <td className="amount" data-label="Opérations">{v.count}</td>
                  <td className="amount" data-label="Frais clients">{formatAmount(v.fees)}</td>
                  <td className="amount" data-label="Commissions créditées">{formatAmount(v.credited)}</td>
                  <td className="amount" data-label="Commissions à percevoir">{formatAmount(v.due)}</td>
                  <td className="amount font-bold" data-label="Revenu">{formatAmount(v.fees + v.credited + v.due)}</td>
                </tr>
              ))}
              {byService.size === 0 && (
                <tr>
                  <td colSpan={6} className="!py-8 !text-center text-muted-foreground">
                    Aucune opération sur la période.
                  </td>
                </tr>
              )}
            </tbody>
            {byService.size > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={5} className="max-lg:!hidden">
                    Total
                  </td>
                  <td className="amount" data-label="Total">{formatAmount(total)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </Panel>

      <Panel flush title="Versements reçus">
        <ul className="divide-y">
          {payouts.length === 0 && <li><EmptyState title="Aucun versement enregistré">Enregistrez ici les commissions reversées par vos opérateurs.</EmptyState></li>}
          {payouts.map((p) => (
            <li key={p.id}>
              <Link href={`/operations/${p.id}`} className="flex justify-between gap-3 px-4 py-3 text-sm hover:bg-muted/50 sm:px-5">
                <span>
                  <strong>{p.service_name}</strong> · {p.reference}
                  {p.pos_name ? ` · ${p.pos_name}` : ""}
                </span>
                <span className="text-right">
                  <span className="amount font-bold">{formatAmount(p.amount)}</span>
                  <span className="block text-xs text-muted-foreground">{formatDateTime(p.occurred_at)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
