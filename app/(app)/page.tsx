import Link from "next/link";
import { ArrowDownToLine, ArrowUpFromLine, HandCoins, Receipt, Banknote } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { db, walletBalances } from "@/lib/data";
import { dashboardStats, debtTotals, pendingCommissions, searchOperations } from "@/lib/ledger/queries";
import { resolvePeriod } from "@/lib/period";
import { PeriodFilter } from "@/components/period-filter";
import { Stat } from "@/components/stat";
import { OperationList } from "@/components/operation-list";
import { formatAmount } from "@/lib/domain/money";

export const metadata = { title: "Tableau de bord" };

export default async function Dashboard({ searchParams }: PageProps<"/">) {
  const user = await requireUser();
  const sp = (await searchParams) as Record<string, string | undefined>;
  const period = resolvePeriod(sp, "today");
  const [wallets, stats, debts, pending, recent] = await Promise.all([
    walletBalances(db, user.id),
    dashboardStats(db, user.id, period.from, period.to),
    debtTotals(db, user.id),
    pendingCommissions(db, user.id),
    searchOperations(db, user.id, { limit: 8 }),
  ]);
  const pdvCash = wallets.filter((w) => w.scope === "pdv" && w.kind === "cash");
  const persoCash = wallets.filter((w) => w.scope === "personal" && w.kind === "cash");
  const electronic = wallets.filter((w) => w.kind === "electronic");
  const pendingTotal = pending.reduce((s, p) => s + Math.max(0, p.pending), 0);
  const sum = (ws: typeof wallets) => ws.reduce((s, w) => s + w.balance, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Tableau de bord</h1>
          <p className="text-sm text-muted-foreground">Soldes en temps réel · activité : {period.label}</p>
        </div>
        <PeriodFilter current={period.key} from={period.fromStr} to={period.toStr} />
      </div>

      {/* Actions principales */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <QuickAction href="/pdv?op=deposit" icon={ArrowDownToLine} label="Dépôt" tone="bg-primary text-white" />
        <QuickAction href="/pdv?op=withdrawal" icon={ArrowUpFromLine} label="Retrait" tone="bg-navy text-white" />
        <QuickAction href="/caisse?op=received" icon={HandCoins} label="Argent reçu" tone="bg-white text-navy ring-1 ring-border" />
        <QuickAction href="/caisse?op=given" icon={Banknote} label="Argent remis" tone="bg-white text-navy ring-1 ring-border" />
      </div>

      {/* Soldes : physique et électronique séparés */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">Soldes actuels</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Stat label="Caisse physique PDV" value={sum(pdvCash)} tone="dark" big hint={pdvCash.length > 1 ? `${pdvCash.length} caisses` : "Espèces au guichet"} />
          <Stat label="Caisse physique personnelle" value={sum(persoCash)} big hint="Espèces personnelles" />
          <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-border sm:col-span-2 lg:col-span-1">
            <div className="text-[13px] font-medium text-muted-foreground">Comptes électroniques</div>
            <ul className="mt-2 space-y-1.5">
              {electronic.length === 0 && <li className="text-sm text-muted-foreground">Aucun portefeuille</li>}
              {electronic.map((w) => (
                <li key={w.id} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 truncate text-sm">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ background: w.service_color ?? "#94a3b8" }} />
                    {w.name}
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
        <h2 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">Point de vente · {period.label}</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Total des dépôts" value={stats.deposits.volume} hint={`${stats.deposits.count} opération(s) · montant transactionnel`} />
          <Stat label="Total des retraits" value={stats.withdrawals.volume} hint={`${stats.withdrawals.count} opération(s) · montant transactionnel`} />
          <Stat label="Commissions réalisées" value={stats.commissions} tone="positive" hint={`+ frais perçus : ${formatAmount(stats.fees)}`} />
          <Stat label="Revenu PDV (frais + commissions)" value={stats.revenue} tone="brand" hint="Seul indicateur de bénéfice" />
        </div>
        {pendingTotal > 0 && (
          <p className="rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900 ring-1 ring-amber-200">
            Commissions à percevoir des opérateurs : <strong className="amount">{formatAmount(pendingTotal)}</strong>{" "}
            ({pending.filter((p) => p.pending > 0).map((p) => `${p.service_name} ${formatAmount(p.pending)}`).join(", ")})
          </p>
        )}
      </section>

      {/* Caisse personnelle et dettes */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">Personnel · {period.label}</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Entrées personnelles" value={stats.personalIn} tone="positive" />
          <Stat label="Sorties personnelles" value={stats.personalOut} tone="negative" />
          <Stat label="Sommes à récupérer" value={debts.toCollect} hint="Solde actuel des avances" />
          <Stat label="Sommes à rembourser" value={debts.toRepay} hint="Solde actuel des dettes" />
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">Dernières opérations</h2>
          <Link href="/historique" className="text-sm font-medium text-primary">
            Tout voir
          </Link>
        </div>
        <OperationList items={recent.items} empty="Aucune opération. Commencez par saisir vos soldes d'ouverture dans Paramètres." />
      </section>
    </div>
  );
}

function QuickAction({ href, icon: Icon, label, tone }: { href: string; icon: typeof Receipt; label: string; tone: string }) {
  return (
    <Link href={href} className={`flex h-20 items-center gap-3 rounded-2xl px-4 text-lg font-semibold shadow-sm transition-transform active:scale-[0.98] ${tone}`}>
      <Icon className="size-7" />
      {label}
    </Link>
  );
}
