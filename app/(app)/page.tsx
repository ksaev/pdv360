import Link from "next/link";
import { Banknote, Calculator, ChevronRight, HandCoins, Handshake, Smartphone, type LucideIcon } from "lucide-react";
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
import { ifPartnersReady, listPartners } from "@/lib/ledger/partners";
import { cn } from "@/lib/utils";
import { APP_TZ } from "@/lib/tz";

export const metadata = { title: "Accueil" };

export default async function Dashboard({ searchParams }: PageProps<"/">) {
  const ctx = await requireContext();
  const sp = (await searchParams) as Record<string, string | undefined>;
  const period = resolvePeriod(sp, "today");
  const posId = scopePos(ctx, sp.pos);
  const personal = can(ctx.role, "personal.manage");
  const [wallets, stats, debts, pending, recent, series, coverage, partners] = await Promise.all([
    walletBalances(db, ctx.orgId, false, posId),
    dashboardStats(db, ctx.orgId, period.from, period.to, posId),
    personal ? debtTotals(db, ctx.orgId) : Promise.resolve({ toCollect: 0, toRepay: 0 }),
    pendingCommissions(db, ctx.orgId, posId),
    searchOperations(db, ctx.orgId, { limit: 8, posId }),
    dailySeries(db, ctx.orgId, posId, 14),
    liquidityForecast(db, ctx.orgId, posId),
    can(ctx.role, "partner.manage") ? ifPartnersReady(listPartners(db, ctx.orgId), []) : Promise.resolve(null),
  ]);
  const hour = Number(new Intl.DateTimeFormat("fr-FR", { timeZone: APP_TZ, hour: "numeric", hour12: false }).format(new Date()));
  const hello = hour < 12 ? "Bonjour" : hour < 18 ? "Bon après-midi" : "Bonsoir";
  const firstName = (ctx.user.name || "").trim().split(" ")[0];
  const scopeLabel = posId ? (ctx.poses.find((p) => p.id === posId)?.name ?? ctx.posName) : "Tous les points de vente";
  const persoCash = wallets.filter((w) => w.scope === "personal").reduce((s, w) => s + w.balance, 0);
  const due = pending.filter((p) => p.pending > 0);
  const multi = ctx.poses.length > 1;

  const total = (kind: string) => coverage.filter((c) => c.wallet.kind === kind).reduce((n, c) => n + c.wallet.balance, 0);
  const low = coverage.filter((c) => c.wallet.kind === "electronic" && (c.level === "critical" || c.level === "warning")).length;
  const toAnswer = partners?.reduce((n, p) => n + p.toAnswer, 0) ?? 0;
  const owed = partners?.reduce((n, p) => n + Math.max(0, p.balance), 0) ?? 0;
  const owing = partners?.reduce((n, p) => n + Math.max(0, -p.balance), 0) ?? 0;
  const openPartners = partners?.filter((p) => !p.closed) ?? [];

  return (
    <div className="space-y-6">
      <PageHeader title={`${hello}${firstName ? `, ${firstName}` : ""}`} help="premiers-pas" description={scopeLabel}>
        <PosScope current={posId} poses={ctx.poses} allowAll={can(ctx.role, "pos.all") && !ctx.posLocked} />
      </PageHeader>

      {toAnswer > 0 && (
        <Link href="/associes" className="flex items-center gap-3 rounded-xl bg-warning-soft px-4 py-3.5 text-[15px] ring-1 ring-warning/25 hover:ring-warning/50 sm:px-5">
          <Handshake className="size-5 shrink-0 text-warning" aria-hidden />
          <span className="min-w-0 flex-1 font-semibold">
            {toAnswer === 1 ? "Un associé attend votre confirmation" : `${toAnswer} mouvements d'associés attendent votre confirmation`}
          </span>
          <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-primary">Répondre <ChevronRight className="size-4" aria-hidden /></span>
        </Link>
      )}

      <section aria-label="Où est l'argent" className={cn("grid gap-3 sm:gap-4", partners ? "grid-cols-2 xl:grid-cols-4" : "grid-cols-2")}>
        <Position href="/caisses" icon={Banknote} label="Espèces en caisse" value={total("cash")} hint="Caisse du point de vente" />
        <Position href="/caisses" icon={Smartphone} label="UV sur les puces" value={total("electronic")} hint={low > 0 ? `${low} puce${low > 1 ? "s" : ""} à recharger ou surveiller` : "Toutes les puces"} alert={low > 0} />
        {partners && (
          <>
            <Position href="/associes" icon={Handshake} label="Vos associés vous doivent" value={owed} hint={openPartners.length ? "Confirmé des deux côtés" : "Ajoutez un associé"} tone="text-success" />
            <Position href="/associes" icon={Handshake} label="Vous devez à vos associés" value={owing} hint={openPartners.length ? "Confirmé des deux côtés" : "Aucun compte ouvert"} tone="text-danger" />
          </>
        )}
      </section>

      {can(ctx.role, "op.create") && (
        <nav aria-label="Actions rapides" className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:gap-3">
          {partners && <QuickAction href={openPartners.length === 1 ? `/associes/${openPartners[0].id}` : "/associes"} icon={Handshake} label="Mouvement associé" />}
          {personal && <QuickAction href="/caisse?op=expense" icon={HandCoins} label="Dépense" />}
          <QuickAction href="/cloture" icon={Calculator} label="Clôturer la caisse" />
        </nav>
      )}

      <section className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-lg font-semibold">Activité <span className="font-sans text-sm font-normal text-muted-foreground">· {period.label}</span></h2>
          <PeriodFilter current={period.key} from={period.fromStr} to={period.toStr} />
        </div>
        <MetricStrip
          items={[
            { label: "Revenu", value: formatAmount(stats.revenue), hint: "Frais + commissions" },
            { label: "Dépôts", value: formatAmount(stats.deposits.volume), hint: `${stats.deposits.count} opération(s)` },
            { label: "Retraits", value: formatAmount(stats.withdrawals.volume), hint: `${stats.withdrawals.count} opération(s)` },
            { label: "Commissions", value: formatAmount(stats.commissions), hint: `Frais perçus : ${formatAmount(stats.fees)}` },
            { label: "Dépenses du PDV", value: formatAmount(stats.pdvExpenses), hint: "Sur la période" },
          ]}
        />
      </section>

      <div className="grid gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_24rem]">
        <TrendChart points={series} />
        <LiquidityCard items={coverage} canManage={can(ctx.role, "funds.manage")} showPos={!posId && multi} />

        <Panel flush title="Dernières opérations" action={<Link href="/historique" className="text-sm font-semibold text-primary hover:underline">Tout voir</Link>}>
          <OperationList compact showPos={!posId && multi} items={recent.items} empty="Aucune opération. Commencez par saisir vos soldes d'ouverture dans « Caisses »." />
        </Panel>

        <div className="flex flex-col gap-4 sm:gap-5">
          <Panel
            flush
            title="Commissions à percevoir"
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
            <Panel flush className="flex-1" title="Hors point de vente" action={<Link href="/caisse" className="text-sm font-semibold text-primary hover:underline">Gérer</Link>}>
              <Lines
                rows={[
                  ["Caisse de gestion", formatAmount(persoCash)],
                  ["Avances à récupérer", formatAmount(debts.toCollect)],
                  ["Dettes à rembourser", formatAmount(debts.toRepay)],
                ]}
              />
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}

function Position({ href, icon: Icon, label, value, hint, alert, tone }: { href: string; icon: LucideIcon; label: string; value: number; hint: string; alert?: boolean; tone?: string }) {
  return (
    <Link href={href} className="panel flex min-w-0 flex-col p-4 transition-shadow hover:ring-2 hover:ring-ring/25 sm:p-5">
      <span className="flex items-start justify-between gap-2 text-[13px] leading-snug font-medium text-muted-foreground sm:text-sm">
        {label} <Icon className="size-[18px] shrink-0 max-sm:hidden" aria-hidden />
      </span>
      <span className={cn("amount mt-auto pt-2 font-heading text-[clamp(1rem,5vw,1.25rem)] font-bold tracking-tight whitespace-nowrap sm:text-[1.75rem] sm:leading-tight", value < 0 ? "text-danger" : value > 0 && tone)}>{formatAmount(value)}</span>
      <span className={cn("mt-1 text-xs sm:text-[13px]", alert ? "font-semibold text-warning" : "text-muted-foreground")}>{hint}</span>
    </Link>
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

function QuickAction({ href, icon: Icon, label }: { href: string; icon: LucideIcon; label: string }) {
  return (
    <Link
      href={href}
      className="flex min-h-12 min-w-0 items-center justify-center gap-2 rounded-lg px-3 text-center text-sm leading-tight bg-card font-semibold ring-1 ring-border transition-colors last:odd:col-span-2 hover:bg-accent sm:px-5"
    >
      <Icon className="size-[18px] shrink-0 text-primary" aria-hidden />
      {label}
    </Link>
  );
}
