import { requireUser } from "@/lib/auth";
import { db, getServices, getTariffRules, walletBalances } from "@/lib/data";
import { pendingCommissions } from "@/lib/ledger/queries";
import { loadCorrection } from "@/lib/correction";
import { PdvForm, type PdvDefaults } from "./pdv-form";

export const metadata = { title: "PDV · Dépôt et retrait" };

export default async function PdvPage({ searchParams }: PageProps<"/pdv">) {
  const user = await requireUser();
  const sp = (await searchParams) as Record<string, string | undefined>;
  const [services, wallets, rules, pending, correction] = await Promise.all([
    getServices(user.id),
    walletBalances(db, user.id),
    getTariffRules(user.id),
    pendingCommissions(db, user.id),
    sp.replaces ? loadCorrection(user.id, sp.replaces) : Promise.resolve(null),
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
        <h1 className="text-2xl font-bold tracking-tight">Point de vente</h1>
        <p className="text-sm text-muted-foreground">Dépôts et retraits mobile money · soldes recalculés à chaque validation</p>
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
