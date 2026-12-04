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
import { PageHelp } from "@/components/help/page-help";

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
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            Commissions <PageHelp slug="commissions" />
          </h1>
          <p className="text-sm text-muted-foreground">Revenu = frais clients + commissions opérateurs · {period.label}</p>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <PosScope current={posId} poses={ctx.poses} allowAll={allowAll} />
          <PeriodFilter current={period.key} from={period.fromStr} to={period.toStr} />
        </div>
      </div>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase">À percevoir des opérateurs (cumul)</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {pending.map((p) => (
            <div key={p.service_id} className="space-y-2 rounded-2xl bg-card p-4 ring-1 ring-border">
              <div className="text-sm font-medium">{p.service_name}</div>
              <div className={`amount text-xl font-bold ${p.pending > 0 ? "text-warning" : ""}`}>{formatAmount(Math.max(0, p.pending))}</div>
              <div className="text-xs text-muted-foreground">
                Dû {formatAmount(p.due)} · reçu {formatAmount(p.paid)}
              </div>
              {canRecord && p.pending > 0 && (
                <Link href={`/pdv?op=commission_payout&service=${p.service_id}`} className="inline-block text-sm font-semibold text-primary">
                  Enregistrer un versement reçu →
                </Link>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase">Revenu par opérateur · {period.label}</h2>
        <div className="overflow-x-auto rounded-2xl bg-card ring-1 ring-border">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="px-4 py-2.5">Opérateur</th>
                <th className="px-4 py-2.5 text-right">Opérations</th>
                <th className="px-4 py-2.5 text-right">Frais clients</th>
                <th className="px-4 py-2.5 text-right">Commissions créditées</th>
                <th className="px-4 py-2.5 text-right">Commissions à percevoir</th>
                <th className="px-4 py-2.5 text-right">Revenu</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {[...byService.entries()].map(([k, v]) => (
                <tr key={k}>
                  <td className="px-4 py-2.5">
                    <span className="mr-2 inline-block size-2.5 rounded-full" style={{ background: v.color ?? "#94a3b8" }} />
                    {v.name}
                  </td>
                  <td className="amount px-4 py-2.5 text-right">{v.count}</td>
                  <td className="amount px-4 py-2.5 text-right">{formatAmount(v.fees)}</td>
                  <td className="amount px-4 py-2.5 text-right">{formatAmount(v.credited)}</td>
                  <td className="amount px-4 py-2.5 text-right">{formatAmount(v.due)}</td>
                  <td className="amount px-4 py-2.5 text-right font-bold">{formatAmount(v.fees + v.credited + v.due)}</td>
                </tr>
              ))}
              {byService.size === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">
                    Aucune opération sur la période.
                  </td>
                </tr>
              )}
            </tbody>
            {byService.size > 0 && (
              <tfoot>
                <tr className="border-t font-bold">
                  <td className="px-4 py-2.5" colSpan={5}>
                    Total
                  </td>
                  <td className="amount px-4 py-2.5 text-right">{formatAmount(total)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase">Versements reçus</h2>
        <ul className="divide-y rounded-2xl bg-card ring-1 ring-border">
          {payouts.length === 0 && <li className="p-4 text-sm text-muted-foreground">Aucun versement enregistré.</li>}
          {payouts.map((p) => (
            <li key={p.id}>
              <Link href={`/operations/${p.id}`} className="flex justify-between gap-3 px-4 py-2.5 text-sm hover:bg-muted/50">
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
      </section>
    </div>
  );
}
