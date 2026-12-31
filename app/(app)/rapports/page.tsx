import { EmptyState, MetricStrip, PageHeader, Panel } from "@/components/shell/page";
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
    <div className="space-y-5">
      <PageHeader title="Rapports" description={`Activité par point de vente et par opérateur · ${period.label}`}>
        <PosScope current={posId} poses={ctx.poses} allowAll={allowAll} />
        <PeriodFilter current={period.key} from={period.fromStr} to={period.toStr} withAll />
      </PageHeader>

      <MetricStrip
        items={[
          { label: "Revenu", value: formatAmount(revenue), hint: `À percevoir : ${formatAmount(sum(rows, (r) => r.commissions_due))}`, tone: "brand" },
          { label: "Net des dépenses", value: formatAmount(revenue - totalExpenses), hint: `Dépenses : ${formatAmount(totalExpenses)}`, tone: revenue - totalExpenses < 0 ? "negative" : "default" },
          { label: "Dépôts", value: formatAmount(sum(rows, (r) => r.dep_volume)), hint: `${sum(rows, (r) => r.dep_count)} opération(s)` },
          { label: "Retraits", value: formatAmount(sum(rows, (r) => r.wd_volume)), hint: `${sum(rows, (r) => r.wd_count)} opération(s)` },
        ]}
      />

      {can(ctx.role, "report.export") && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-sm text-muted-foreground">Exporter le détail</span>
          <a href={`/api/export?format=xlsx&${qs}`} className="inline-flex h-11 items-center gap-2 rounded-xl bg-card px-4 text-sm font-semibold shadow-sm ring-1 ring-border hover:bg-accent">
            <FileSpreadsheet className="size-[18px] text-success" aria-hidden /> Excel
          </a>
          <a href={`/api/export?format=pdf&${qs}`} className="inline-flex h-11 items-center gap-2 rounded-xl bg-card px-4 text-sm font-semibold shadow-sm ring-1 ring-border hover:bg-accent">
            <FileText className="size-[18px] text-danger" aria-hidden /> PDF
          </a>
        </div>
      )}

      {[...groups.entries()].map(([k, g]) => {
        const exp = expenses.get(k === "_" ? null : k)?.total ?? 0;
        return (
          <Panel key={k} flush title={g.name}>
            <div>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Opérateur</th>
                    <th>Dépôts</th>
                    <th>Retraits</th>
                    <th>Frais</th>
                    <th>Commissions</th>
                    <th>Revenu</th>
                  </tr>
                </thead>
                <tbody>
                  {g.rows.map((r) => (
                    <tr key={r.service_id ?? "_"}>
                      <td>
                        <span><span className="mr-2 inline-block size-2.5 rounded-full" style={{ background: r.service_color ?? "#94a3b8" }} />
                        {r.service_name ?? "—"}</span>
                      </td>
                      <td className="amount" data-label="Dépôts">
                        <span>{formatAmount(r.dep_volume)} <span className="text-xs text-muted-foreground">({r.dep_count})</span></span>
                      </td>
                      <td className="amount" data-label="Retraits">
                        <span>{formatAmount(r.wd_volume)} <span className="text-xs text-muted-foreground">({r.wd_count})</span></span>
                      </td>
                      <td className="amount" data-label="Frais">{formatAmount(r.fees)}</td>
                      <td className="amount" data-label="Commissions">{formatAmount(r.commissions)}</td>
                      <td className="amount font-bold" data-label="Revenu">{formatAmount(r.fees + r.commissions)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td>Total</td>
                    <td className="amount" data-label="Dépôts">{formatAmount(sum(g.rows, (r) => r.dep_volume))}</td>
                    <td className="amount" data-label="Retraits">{formatAmount(sum(g.rows, (r) => r.wd_volume))}</td>
                    <td className="amount" data-label="Frais">{formatAmount(sum(g.rows, (r) => r.fees))}</td>
                    <td className="amount" data-label="Commissions">{formatAmount(sum(g.rows, (r) => r.commissions))}</td>
                    <td className="amount" data-label="Revenu">{formatAmount(sum(g.rows, (r) => r.fees + r.commissions))}</td>
                  </tr>
                  {exp > 0 && (
                    <tr className="font-normal text-muted-foreground">
                      <td className="max-lg:!hidden" colSpan={5}>
                        Dépenses du point de vente
                      </td>
                      <td className="amount" data-label="Dépenses du point de vente">−{formatAmount(exp)}</td>
                    </tr>
                  )}
                </tfoot>
              </table>
            </div>
          </Panel>
        );
      })}
      {groups.size === 0 && <Panel><EmptyState title="Aucune opération sur la période">Choisissez une autre période ci-dessus.</EmptyState></Panel>}
      <p className="text-xs text-muted-foreground">
        Les montants déposés ou retirés ne sont jamais comptés comme des gains. Les opérations annulées sont exclues.
      </p>
    </div>
  );
}
