import Link from "next/link";
import { Banknote, Smartphone } from "lucide-react";
import { requireContext, scopePos } from "@/lib/tenancy/context";
import { can } from "@/lib/tenancy/permissions";
import { db, walletBalances } from "@/lib/data";
import { loadCorrection } from "@/lib/correction";
import { formatAmount } from "@/lib/domain/money";
import { PosScope } from "@/components/pos-scope";
import { PageHelp } from "@/components/help/page-help";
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
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            Caisses &amp; puces <PageHelp slug="caisses-et-puces" />
          </h1>
          <p className="text-sm text-muted-foreground">Soldes calculés à partir des opérations validées. Espèces et électronique ne sont jamais additionnés.</p>
        </div>
        <PosScope current={posId} poses={ctx.poses} allowAll={allowAll} />
      </div>

      {[...groups.entries()].map(([key, g]) => {
        const cash = g.items.filter((w) => w.kind === "cash");
        const elec = g.items.filter((w) => w.kind === "electronic");
        return (
          <section key={key} className="space-y-3">
            <h2 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">{g.name}</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {cash.map((w) => (
                <WalletCard key={w.id} w={w} icon="cash" />
              ))}
              {elec.map((w) => (
                <WalletCard key={w.id} w={w} icon="electronic" />
              ))}
            </div>
            {elec.length > 0 && (
              <p className="text-xs text-muted-foreground">
                Total électronique {g.name} : <span className="amount font-semibold">{formatAmount(elec.reduce((s, w) => s + w.balance, 0))}</span> · espèces :{" "}
                <span className="amount font-semibold">{formatAmount(cash.reduce((s, w) => s + w.balance, 0))}</span>
              </p>
            )}
          </section>
        );
      })}
      {groups.size === 0 && <p className="rounded-2xl bg-card p-6 text-sm ring-1 ring-border">Aucune caisse active.</p>}

      {funds ? (
        <section id="fonds" className="space-y-2 rounded-2xl bg-card p-4 ring-1 ring-border">
          <h2 className="font-semibold">Mouvements de fonds</h2>
          <p className="text-sm text-muted-foreground">
            Soldes d&apos;ouverture, approvisionnement (transfert espèces ↔ puce, entre points de vente ou avec la caisse de gestion) et ajustements d&apos;écart avec
            motif. Ni revenu ni dépense : seuls les soldes concernés bougent.
          </p>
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
        </section>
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

function WalletCard({ w, icon }: { w: WalletBalance; icon: "cash" | "electronic" }) {
  const Icon = icon === "cash" ? Banknote : Smartphone;
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-card p-4 shadow-sm ring-1 ring-border">
      <div
        className="grid size-11 shrink-0 place-items-center rounded-xl text-white"
        style={{ background: icon === "cash" ? "var(--navy)" : (w.service_color ?? "#64748b") }}
      >
        <Icon className="size-5" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{w.name}</div>
        <div className="text-xs text-muted-foreground">{icon === "cash" ? "Espèces" : "Électronique"}</div>
      </div>
      <div className={`amount text-lg font-bold ${w.balance < 0 ? "text-danger" : ""}`}>{formatAmount(w.balance)}</div>
    </div>
  );
}
