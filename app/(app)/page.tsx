import Link from "next/link";
import { ArrowDownToLine, ArrowUpFromLine, Calculator, Zap, type LucideIcon } from "lucide-react";
import { requireContext, scopePos } from "@/lib/tenancy/context";
import { can } from "@/lib/tenancy/permissions";
import { PosScope } from "@/components/pos-scope";
import { MetricStrip, PageHeader, Panel } from "@/components/shell/page";
import { db, walletBalances } from "@/lib/data";
import { dashboardStats, debtTotals, pendingCommissions, searchOperations } from "@/lib/ledger/queries";
import { resolvePeriod } from "@/lib/period";
import { PeriodFilter } from "@/components/period-filter";
import { OperationList } from "@/components/operation-list";
import { formatAmount } from "@/lib/domain/money";
import { dailySeries, liquidityForecast } from "@/lib/ledger/insights";
import { TrendChart } from "@/components/dashboard/trend-chart";
import { LiquidityCard } from "@/components/dashboard/liquidity-card";
import { cn } from "@/lib/utils";
import { APP_TZ } from "@/lib/tz";

export const metadata = { title: "Tableau de bord" };

export default async function Dashboard({ searchParams }: PageProps<"/">) {
  const ctx = await requireContext();
  const sp = (await searchParams) as Record<string, string | undefined>;
  const period = resolvePeriod(sp, "today");
  const posId = scopePos(ctx, sp.pos);
  const personal = can(ctx.role, "personal.manage");
  const [wallets, stats, debts, pending, recent, series, coverage] = await Promise.all([
    walletBalances(db, ctx.orgId, false, posId),
    dashboardStats(db, ctx.orgId, period.from, period.to, posId),
    personal ? debtTotals(db, ctx.orgId) : Promise.resolve({ toCollect: 0, toRepay: 0 }),
    pendingCommissions(db, ctx.orgId, posId),
    searchOperations(db, ctx.orgId, { limit: 8, posId }),
    dailySeries(db, ctx.orgId, posId, 14),
    liquidityForecast(db, ctx.orgId, posId),
  ]);
  const hour = Number(new Intl.DateTimeFormat("fr-FR", { timeZone: APP_TZ, hour: "numeric", hour12: false }).format(new Date()));
  const hello = hour < 12 ? "Bonjour" : hour < 18 ? "Bon après-midi" : "Bonsoir";
  const firstName = (ctx.user.name || "").trim().split(" ")[0];
  const scopeLabel = posId ? (ctx.poses.find((p) => p.id === posId)?.name ?? ctx.posName) : "Tous les points de vente";
  const persoCash = wallets.filter((w) => w.scope === "personal").reduce((s, w) => s + w.balance, 0);
  const due = pending.filter((p) => p.pending > 0);
  const multi = ctx.poses.length > 1;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={`${hello}${firstName ? `, ${firstName}` : ""}`}
        title="Tableau de bord"
        help="premiers-pas"
        description={`${ctx.orgName} · ${scopeLabel} · ${period.label}`}
      >
        <PosScope current={posId} poses={ctx.poses} allowAll={can(ctx.role, "pos.all") && !ctx.posLocked} />
        <PeriodFilter current={period.key} from={period.fromStr} to={period.toStr} />
      </PageHeader>

      {can(ctx.role, "op.create") && (
        <nav aria-label="Actions rapides" className="grid grid-cols-3 gap-2 sm:gap-3 sm:grid-cols-4">
          <QuickAction href="/express" icon={Zap} label="Nouvelle opération" primary tour="express" />
          <QuickAction href="/pdv?op=deposit" icon={ArrowDownToLine} label="Dépôt détaillé" />
          <QuickAction href="/pdv?op=withdrawal" icon={ArrowUpFromLine} label="Retrait détaillé" />
          <QuickAction href="/cloture" icon={Calculator} label="Clôture" />
        </nav>
      )}

      <MetricStrip
        items={[
          { label: "Revenu", value: formatAmount(stats.revenue), hint: "Frais + commissions", tone: "brand" },
          { label: "Dépôts", value: formatAmount(stats.deposits.volume), hint: `${stats.deposits.count} opération(s)` },
          { label: "Retraits", value: formatAmount(stats.withdrawals.volume), hint: `${stats.withdrawals.count} opération(s)` },
          { label: "Commissions", value: formatAmount(stats.commissions), hint: `Frais perçus : ${formatAmount(stats.fees)}` },
          { label: "Dépenses du PDV", value: formatAmount(stats.pdvExpenses), hint: "Sur la période" },
        ]}
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_25rem]">
        <TrendChart points={series} />
        <LiquidityCard items={coverage} canManage={can(ctx.role, "funds.manage")} showPos={!posId && multi} />

        <Panel flush title="Dernières opérations" action={<Link href="/historique" className="text-sm font-semibold text-primary hover:underline">Tout voir</Link>}>
          <OperationList compact showPos={!posId && multi} items={recent.items} empty="Aucune opération. Commencez par saisir vos soldes d'ouverture dans « Caisses & puces »." />
        </Panel>

        <div className="flex flex-col gap-5">
          <Panel
            flush
            title="Commissions à percevoir"
            description="Cumul dû par les opérateurs"
            className={personal ? undefined : "flex-1"}
            action={<Link href="/commissions" className="text-sm font-semibold text-primary hover:underline">Détail</Link>}
          >
            {due.length === 0 ? (
              <p className="px-4 py-5 text-sm text-muted-foreground sm:px-5">Rien à percevoir pour l&apos;instant.</p>
            ) : (
              <Lines rows={due.map((p) => [p.service_name, formatAmount(p.pending)])} />
            )}
          </Panel>
          {personal && (
            <Panel flush className="flex-1" title="Hors point de vente" description={period.label} action={<Link href="/caisse" className="text-sm font-semibold text-primary hover:underline">Gérer</Link>}>
              <Lines
                rows={[
                  ["Caisse de gestion", formatAmount(persoCash)],
                  ["Entrées", formatAmount(stats.personalIn)],
                  ["Sorties", formatAmount(stats.personalOut)],
                  ["À récupérer", formatAmount(debts.toCollect)],
                  ["À rembourser", formatAmount(debts.toRepay)],
                ]}
              />
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}

/** Lignes libellé / montant qui se répartissent sur toute la hauteur du cadre. */
function Lines({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="flex h-full flex-col divide-y divide-border">
      {rows.map(([label, value]) => (
        <div key={label} className="flex flex-1 items-center justify-between gap-3 px-4 py-2.5 text-sm sm:px-5">
          <dt className="truncate text-muted-foreground">{label}</dt>
          <dd className="amount font-semibold whitespace-nowrap">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function QuickAction({ href, icon: Icon, label, primary = false, tour }: { href: string; icon: LucideIcon; label: string; primary?: boolean; tour?: string }) {
  return (
    <Link
      href={href}
      data-tour={tour}
      className={cn(
        "flex min-h-14 min-w-0 items-center justify-center gap-2 rounded-2xl px-1.5 text-center text-sm leading-tight font-semibold transition-colors max-sm:flex-col max-sm:py-3 sm:gap-2.5 sm:text-[15px]",
        primary ? "col-span-3 bg-primary text-primary-foreground shadow-sm hover:bg-primary/90 max-sm:flex-row max-sm:text-base sm:col-span-1" : "panel hover:bg-accent",
      )}
    >
      <Icon className={cn("size-5 shrink-0", !primary && "text-primary")} aria-hidden />
      {label}
    </Link>
  );
}
