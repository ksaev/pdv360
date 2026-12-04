import { requireContext } from "@/lib/tenancy/context";
import { db, getServices, getTariffRules, walletBalances } from "@/lib/data";
import { pendingCommissions } from "@/lib/ledger/queries";
import { loadCorrection } from "@/lib/correction";
import { PdvForm, type PdvDefaults } from "./pdv-form";

export const metadata = { title: "PDV · Dépôt et retrait" };

export default async function PdvPage({ searchParams }: PageProps<"/pdv">) {
  const ctx = await requireContext("op.create");
  const sp = (await searchParams) as Record<string, string | undefined>;
  const [services, wallets, rules, pending, correction] = await Promise.all([
    getServices(ctx.orgId),
    walletBalances(db, ctx.orgId, false, ctx.posId),
    getTariffRules(ctx.orgId),
    pendingCommissions(db, ctx.orgId, ctx.posId),
    sp.replaces ? loadCorrection(ctx.orgId, sp.replaces) : Promise.resolve(null),
  ]);
  const pdvWallets = wallets.filter((w) => w.scope === "pdv");
  const op = sp.op === "withdrawal" || sp.op === "commission_payout" ? sp.op : "deposit";
  const defaults: PdvDefaults = correction
    ? {
        op: correction.type as PdvDefaults["op"],
        serviceId: correction.service_id ?? undefined,
        amount: correction.amount,
        fee: correction.fee,
        commission: correction.commission,
        externalRef: correction.external_ref ?? undefined,
        customerName: correction.customer_name ?? undefined,
        customerPhone: correction.customer_phone ?? undefined,
        notes: correction.notes ?? undefined,
        replacesId: correction.id,
        replacesRef: correction.reference,
      }
    : { op, serviceId: sp.service };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Dépôt / retrait détaillé</h1>
        <p className="text-sm text-muted-foreground">{ctx.posName} · saisie détaillée (client, référence, signature). Pour aller vite : <a href="/express" className="font-semibold text-primary">PDV Express</a>.</p>
      </div>
      <PdvForm
        key={defaults.replacesId ?? op}
        services={services}
        wallets={pdvWallets.filter((w) => w.kind === "electronic")}
        cashWallets={pdvWallets.filter((w) => w.kind === "cash")}
        rules={rules}
        pending={Object.fromEntries(pending.map((p) => [p.service_id, p.pending]))}
        defaults={defaults}
      />
    </div>
  );
}
