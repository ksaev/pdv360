import Link from "next/link";
import { Banknote, Smartphone } from "lucide-react";
import { requireContext, scopePos } from "@/lib/tenancy/context";
import { can } from "@/lib/tenancy/permissions";
import { db, walletBalances } from "@/lib/data";
import { loadCorrection } from "@/lib/correction";
import { formatAmount } from "@/lib/domain/money";
import { PosScope } from "@/components/pos-scope";
import { EmptyState, PageHeader, Panel } from "@/components/shell/page";
import { FundsForm } from "../parametres/funds-form";
import type { WalletBalance } from "@/lib/ledger/queries";

export const metadata = { title: "Caisses & puces" };

export default async function CaissesPage({ searchParams }: PageProps<"/caisses">) {
  const ctx = await requireContext();
  const sp = (await searchParams) as Record<string, string | undefined>;
  const allowAll = can(ctx.role, "pos.all") && !ctx.posLocked;
  const posId = scopePos(ctx, sp.pos ?? (allowAll ? "all" : undefined));
  const personal = can(ctx.role, "personal.manage");
  const funds = can(ctx.role, "funds.manage");
  const [wallets, correction] = await Promise.all([
    walletBalances(db, ctx.orgId, false, posId),
    funds && sp.replaces ? loadCorrection(ctx.orgId, sp.replaces) : Promise.resolve(null),
  ]);
  const visible = wallets.filter((w) => w.scope === "pdv" || personal);

  // Regroupement par point de vente (les caisses de gestion n'appartiennent à aucun PDV)
  const groups = new Map<string, { name: string; items: WalletBalance[] }>();
  for (const w of visible) {
    const key = w.pos_id ?? "_gestion";
    if (!groups.has(key)) groups.set(key, { name: w.pos_name ?? "Gestion (hors point de vente)", items: [] });
    groups.get(key)!.items.push(w);
  }
  const multi = ctx.poses.length > 1;

  return (
    <div className="space-y-5">
      <PageHeader title="Caisses et puces" help="caisses-et-puces" description="Soldes calculés à partir des opérations validées. Espèces et électronique ne sont jamais additionnés.">
        <PosScope current={posId} poses={ctx.poses} allowAll={allowAll} />
      </PageHeader>

      {[...groups.entries()].map(([key, g]) => {
        const cash = g.items.filter((w) => w.kind === "cash");
        const elec = g.items.filter((w) => w.kind === "electronic");
        return (
          <Panel
            key={key}
            flush
            title={g.name}
            description={
              elec.length > 0 && (
                <>
                  Espèces <span className="amount font-semibold text-foreground">{formatAmount(cash.reduce((s, w) => s + w.balance, 0))}</span> · Électronique{" "}
                  <span className="amount font-semibold text-foreground">{formatAmount(elec.reduce((s, w) => s + w.balance, 0))}</span>
                </>
              )
            }
          >
            <ul className="grid overflow-hidden [&>*]:shadow-[0_0_0_0.5px_var(--border)] [grid-template-columns:repeat(auto-fit,minmax(min(100%,13.5rem),1fr))]">
              {[...cash, ...elec].map((w) => (
                <WalletCell key={w.id} w={w} />
              ))}
            </ul>
          </Panel>
        );
      })}
      {groups.size === 0 && <Panel><EmptyState title="Aucune caisse active" /></Panel>}

      {funds ? (
        <Panel
          id="fonds"
          title="Mouvements de fonds"
          description="Ouverture, approvisionnement ou ajustement d'écart. Ni revenu ni dépense : seuls les soldes concernés bougent."
        >
          <FundsForm
            wallets={wallets
              .filter((w) => w.scope === "pdv" || personal)
              .map((w) => ({ id: w.id, name: multi && w.pos_name ? `${w.name} · ${w.pos_name}` : w.name, balance: w.balance, scope: w.scope, kind: w.kind }))}
            correction={
              correction && ["transfer", "opening", "adjustment"].includes(correction.type)
                ? {
                    id: correction.id,
                    reference: correction.reference,
                    type: correction.type as "transfer" | "opening" | "adjustment",
                    amount: correction.amount,
                    walletId: correction.wallet_id,
                    counterWalletId: correction.counter_wallet_id,
                    sign: (correction.direction === -1 ? -1 : 1) as 1 | -1,
                    motive: correction.motive,
                  }
                : null
            }
          />
        </Panel>
      ) : (
        <p className="text-sm text-muted-foreground">Les soldes d&apos;ouverture, transferts et ajustements sont réservés au propriétaire et aux gérants.</p>
      )}
      {can(ctx.role, "settings.manage") && (
        <p className="text-sm text-muted-foreground">
          Ajouter une caisse ou désactiver une puce : <Link href="/parametres" className="font-semibold text-primary">Opérateurs &amp; réglages</Link>.
        </p>
      )}
    </div>
  );
}

function WalletCell({ w }: { w: WalletBalance }) {
  const cash = w.kind === "cash";
  const Icon = cash ? Banknote : Smartphone;
  return (
    <li className="flex items-center gap-3 bg-card px-4 py-4 sm:px-5 md:flex-col md:items-start">
      <span className="flex items-center gap-2.5 max-md:contents">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl text-white" style={{ background: cash ? "var(--primary)" : (w.service_color ?? "#64748b") }}>
          <Icon className="size-5" aria-hidden />
        </span>
        <span className="min-w-0 max-md:flex-1">
          <span className="block truncate text-sm font-medium">{w.name}</span>
          <span className="block text-xs text-muted-foreground">{cash ? "Espèces" : "Électronique"}</span>
        </span>
      </span>
      <span className={`amount text-lg font-bold whitespace-nowrap md:text-xl ${w.balance < 0 ? "text-danger" : ""}`}>{formatAmount(w.balance)}</span>
    </li>
  );
}
