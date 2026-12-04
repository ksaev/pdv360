import { FileSpreadsheet, FileText } from "lucide-react";
import { requireContext, scopePos } from "@/lib/tenancy/context";
import { can } from "@/lib/tenancy/permissions";
import { db } from "@/lib/db";
import { breakdown, expensesByPos, type BreakdownRow } from "@/lib/ledger/reports";
import { resolvePeriod } from "@/lib/period";
import { formatAmount } from "@/lib/domain/money";
import { PeriodFilter } from "@/components/period-filter";
import { PosScope } from "@/components/pos-scope";

export const metadata = { title: "Rapports" };

export default async function ReportsPage({ searchParams }: PageProps<"/rapports">) {
  const ctx = await requireContext("report.view");
  const sp = (await searchParams) as Record<string, string | undefined>;
  const period = resolvePeriod(sp, "month");
  const allowAll = can(ctx.role, "pos.all") && !ctx.posLocked;
  const posId = scopePos(ctx, sp.pos ?? (allowAll ? "all" : undefined));
  const [rows, expenses] = await Promise.all([
    breakdown(db, ctx.orgId, period.from, period.to, posId),
    expensesByPos(db, ctx.orgId, period.from, period.to, posId),
  ]);

  const groups = new Map<string, { name: string; rows: BreakdownRow[] }>();
  for (const r of rows) {
    const k = r.pos_id ?? "_";
    if (!groups.has(k)) groups.set(k, { name: r.pos_name ?? "Sans point de vente", rows: [] });
    groups.get(k)!.rows.push(r);
  }
  const sum = (rs: BreakdownRow[], f: (r: BreakdownRow) => number) => rs.reduce((s, r) => s + f(r), 0);
  const totalExpenses = [...expenses.values()].reduce((s, e) => s + e.total, 0);
  const revenue = sum(rows, (r) => r.fees + r.commissions);
  const qs = new URLSearchParams({ period: period.key, ...(sp.from ? { from: sp.from } : {}), ...(sp.to ? { to: sp.to } : {}), ...(posId ? { pos: posId } : { pos: "all" }), scope: "pdv" });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Rapports</h1>
          <p className="text-sm text-muted-foreground">Dépôts, retraits et revenu par point de vente et par opérateur · {period.label}</p>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <PosScope current={posId} poses={ctx.poses} allowAll={allowAll} />
          <PeriodFilter current={period.key} from={period.fromStr} to={period.toStr} withAll />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Dépôts" value={formatAmount(sum(rows, (r) => r.dep_volume))} hint={`${sum(rows, (r) => r.dep_count)} opération(s)`} />
        <Kpi label="Retraits" value={formatAmount(sum(rows, (r) => r.wd_volume))} hint={`${sum(rows, (r) => r.wd_count)} opération(s)`} />
        <Kpi label="Revenu (frais + commissions)" value={formatAmount(revenue)} hint={`dont à percevoir ${formatAmount(sum(rows, (r) => r.commissions_due))}`} />
        <Kpi label="Revenu net des dépenses PDV" value={formatAmount(revenue - totalExpenses)} hint={`Dépenses : ${formatAmount(totalExpenses)}`} />
      </div>

      {can(ctx.role, "report.export") && (
        <div className="flex flex-wrap gap-2">
          <a href={`/api/export?format=xlsx&${qs}`} className="inline-flex h-11 items-center gap-2 rounded-lg bg-card px-4 text-sm font-semibold ring-1 ring-border hover:bg-accent">
            <FileSpreadsheet className="size-5 text-success" /> Détail Excel
          </a>
          <a href={`/api/export?format=pdf&${qs}`} className="inline-flex h-11 items-center gap-2 rounded-lg bg-card px-4 text-sm font-semibold ring-1 ring-border hover:bg-accent">
            <FileText className="size-5 text-danger" /> Détail PDF
          </a>
        </div>
      )}

      {[...groups.entries()].map(([k, g]) => {
        const exp = expenses.get(k === "_" ? null : k)?.total ?? 0;
        return (
          <section key={k} className="space-y-2">
            <h2 className="text-sm font-semibold text-muted-foreground uppercase">{g.name}</h2>
            <div className="overflow-x-auto rounded-2xl bg-card ring-1 ring-border">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="px-4 py-2.5">Opérateur</th>
                    <th className="px-4 py-2.5 text-right">Dépôts</th>
                    <th className="px-4 py-2.5 text-right">Retraits</th>
                    <th className="px-4 py-2.5 text-right">Frais</th>
                    <th className="px-4 py-2.5 text-right">Commissions</th>
                    <th className="px-4 py-2.5 text-right">Revenu</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {g.rows.map((r) => (
                    <tr key={r.service_id ?? "_"}>
                      <td className="px-4 py-2.5">
                        <span className="mr-2 inline-block size-2.5 rounded-full" style={{ background: r.service_color ?? "#94a3b8" }} />
                        {r.service_name ?? "—"}
                      </td>
                      <td className="amount px-4 py-2.5 text-right">
                        {formatAmount(r.dep_volume)} <span className="text-xs text-muted-foreground">({r.dep_count})</span>
                      </td>
                      <td className="amount px-4 py-2.5 text-right">
                        {formatAmount(r.wd_volume)} <span className="text-xs text-muted-foreground">({r.wd_count})</span>
                      </td>
                      <td className="amount px-4 py-2.5 text-right">{formatAmount(r.fees)}</td>
                      <td className="amount px-4 py-2.5 text-right">{formatAmount(r.commissions)}</td>
                      <td className="amount px-4 py-2.5 text-right font-bold">{formatAmount(r.fees + r.commissions)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t font-semibold">
                    <td className="px-4 py-2.5">Total</td>
                    <td className="amount px-4 py-2.5 text-right">{formatAmount(sum(g.rows, (r) => r.dep_volume))}</td>
                    <td className="amount px-4 py-2.5 text-right">{formatAmount(sum(g.rows, (r) => r.wd_volume))}</td>
                    <td className="amount px-4 py-2.5 text-right">{formatAmount(sum(g.rows, (r) => r.fees))}</td>
                    <td className="amount px-4 py-2.5 text-right">{formatAmount(sum(g.rows, (r) => r.commissions))}</td>
                    <td className="amount px-4 py-2.5 text-right">{formatAmount(sum(g.rows, (r) => r.fees + r.commissions))}</td>
                  </tr>
                  {exp > 0 && (
                    <tr className="text-muted-foreground">
                      <td className="px-4 py-2" colSpan={5}>
                        Dépenses du point de vente
                      </td>
                      <td className="amount px-4 py-2 text-right">−{formatAmount(exp)}</td>
                    </tr>
                  )}
                </tfoot>
              </table>
            </div>
          </section>
        );
      })}
      {groups.size === 0 && <p className="rounded-2xl bg-card p-8 text-center text-sm text-muted-foreground ring-1 ring-border">Aucune opération sur la période.</p>}
      <p className="text-xs text-muted-foreground">
        Les montants déposés ou retirés ne sont jamais comptés comme des gains. Les opérations annulées sont exclues.
      </p>
    </div>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl bg-card p-4 ring-1 ring-border">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="amount text-lg font-bold">{value}</div>
      {hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}
