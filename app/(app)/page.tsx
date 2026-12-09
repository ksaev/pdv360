import Link from "next/link";
import { ArrowDownToLine, ArrowUpFromLine, Calculator, Receipt, Zap } from "lucide-react";
import { requireContext, scopePos } from "@/lib/tenancy/context";
import { can } from "@/lib/tenancy/permissions";
import { PosScope } from "@/components/pos-scope";
import { PageHelp } from "@/components/help/page-help";
import { db, walletBalances } from "@/lib/data";
import { dashboardStats, debtTotals, pendingCommissions, searchOperations } from "@/lib/ledger/queries";
import { resolvePeriod } from "@/lib/period";
import { PeriodFilter } from "@/components/period-filter";
import { Stat } from "@/components/stat";
import { OperationList } from "@/components/operation-list";
import { formatAmount } from "@/lib/domain/money";
import { dailySeries, liquidityForecast } from "@/lib/ledger/insights";
import { TrendChart } from "@/components/dashboard/trend-chart";
import { LiquidityCard } from "@/components/dashboard/liquidity-card";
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
  const pdvCash = wallets.filter((w) => w.scope === "pdv" && w.kind === "cash");
  const persoCash = wallets.filter((w) => w.scope === "personal" && w.kind === "cash");
  const electronic = wallets.filter((w) => w.kind === "electronic");
  const pendingTotal = pending.reduce((s, p) => s + Math.max(0, p.pending), 0);
  const sum = (ws: typeof wallets) => ws.reduce((s, w) => s + w.balance, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-sm font-medium text-primary">{hello}{firstName ? `, ${firstName}` : ""}</p>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">
            Tableau de bord <PageHelp slug="premiers-pas" />
          </h1>
          <p className="text-sm text-muted-foreground">
            {ctx.orgName} · {scopeLabel} · activité : {period.label}
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <PosScope current={posId} poses={ctx.poses} allowAll={can(ctx.role, "pos.all") && !ctx.posLocked} />
          <PeriodFilter current={period.key} from={period.fromStr} to={period.toStr} />
        </div>
      </div>

      {/* Actions principales */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <QuickAction href="/express" icon={Zap} label="PDV Express" tone="bg-primary text-white col-span-2 md:col-span-1" tour="express" />
        <QuickAction href="/pdv?op=deposit" icon={ArrowDownToLine} label="Dépôt détaillé" tone="bg-navy text-white" />
        <QuickAction href="/pdv?op=withdrawal" icon={ArrowUpFromLine} label="Retrait détaillé" tone="bg-card text-foreground ring-1 ring-border" />
        <QuickAction href="/cloture" icon={Calculator} label="Clôture de caisse" tone="bg-card text-foreground ring-1 ring-border" />
      </div>

      {/* Tendance et autonomie de liquidité */}
      <section className="grid gap-3 lg:grid-cols-[1.6fr_1fr]">
        <TrendChart points={series} />
        <LiquidityCard items={coverage} canManage={can(ctx.role, "funds.manage")} showPos={!posId} />
      </section>

      {/* Soldes : physique et électronique séparés */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">Soldes actuels</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Stat label="Caisse espèces PDV" value={sum(pdvCash)} tone="dark" big hint={pdvCash.length > 1 ? `${pdvCash.length} caisses` : "Espèces au guichet"} />
          {personal && <Stat label="Caisse de gestion" value={sum(persoCash)} big hint="Hors point de vente" />}
          <div className="rounded-2xl bg-card p-4 shadow-sm ring-1 ring-border sm:col-span-2 lg:col-span-1">
            <div className="text-[13px] font-medium text-muted-foreground">Puces électroniques</div>
            <ul className="mt-2 space-y-1.5">
              {electronic.length === 0 && <li className="text-sm text-muted-foreground">Aucun portefeuille</li>}
              {electronic.map((w) => (
                <li key={w.id} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 truncate text-sm">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ background: w.service_color ?? "#94a3b8" }} />
                    {w.name}
                    {!posId && w.pos_name && <span className="text-xs text-muted-foreground">· {w.pos_name}</span>}
                  </span>
                  <span className={`amount whitespace-nowrap font-bold ${w.balance < 0 ? "text-danger" : ""}`}>{formatAmount(w.balance)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Activité PDV */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">Activité · {period.label}</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Total des dépôts" value={stats.deposits.volume} hint={`${stats.deposits.count} opération(s) · montant transactionnel`} />
          <Stat label="Total des retraits" value={stats.withdrawals.volume} hint={`${stats.withdrawals.count} opération(s) · montant transactionnel`} />
          <Stat label="Commissions réalisées" value={stats.commissions} tone="positive" hint={`+ frais perçus : ${formatAmount(stats.fees)}`} />
          <Stat label="Revenu (frais + commissions)" value={stats.revenue} tone="brand" hint={`Dépenses PDV : ${formatAmount(stats.pdvExpenses)}`} />
        </div>
        {pendingTotal > 0 && (
          <p className="rounded-xl bg-warning-soft px-4 py-2.5 text-sm text-warning ring-1 ring-warning/20">
            Commissions à percevoir des opérateurs : <strong className="amount">{formatAmount(pendingTotal)}</strong>{" "}
            ({pending.filter((p) => p.pending > 0).map((p) => `${p.service_name} ${formatAmount(p.pending)}`).join(", ")})
          </p>
        )}
      </section>

      {/* Caisse de gestion et engagements (hors PDV) */}
      {personal && <section className="space-y-3">
        <h2 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">Gestion hors PDV · {period.label}</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Entrées personnelles" value={stats.personalIn} tone="positive" />
          <Stat label="Sorties personnelles" value={stats.personalOut} tone="negative" />
          <Stat label="Sommes à récupérer" value={debts.toCollect} hint="Solde actuel des avances" />
          <Stat label="Sommes à rembourser" value={debts.toRepay} hint="Solde actuel des dettes" />
        </div>
      </section>}

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">Dernières opérations</h2>
          <Link href="/historique" className="text-sm font-medium text-primary">
            Tout voir
          </Link>
        </div>
        <OperationList items={recent.items} empty="Aucune opération. Commencez par saisir vos soldes d'ouverture dans « Caisses & puces »." />
      </section>
    </div>
  );
}

function QuickAction({ href, icon: Icon, label, tone, tour }: { href: string; icon: typeof Receipt; label: string; tone: string; tour?: string }) {
  return (
    <Link href={href} data-tour={tour} className={`flex h-16 items-center gap-3 rounded-2xl px-4 text-base font-semibold shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md active:scale-[0.98] sm:h-20 sm:text-lg ${tone}`}>
      <Icon className="size-6 shrink-0 sm:size-7" />
      {label}
    </Link>
  );
}
