import { requireUser } from "@/lib/auth";
import { db, getServices, getSettings, getTariffRules, walletBalances } from "@/lib/data";
import { storageMode } from "@/lib/storage";
import { loadCorrection } from "@/lib/correction";
import { formatDateTime } from "@/lib/format";
import { SettingsClient } from "./settings-client";
import { FundsForm } from "./funds-form";

export const metadata = { title: "Paramètres" };

const ACTION_LABELS: Record<string, string> = {
  "transaction.create": "Opération créée",
  "transaction.void": "Opération annulée",
  "receipt.issue": "Reçu émis",
  "signature.create": "Signature enregistrée",
  "template.update": "Modèle modifié",
  "template.create": "Modèle créé",
  "template.default": "Modèle par défaut",
  "template.archive": "Modèle archivé",
  "person.create": "Personne créée",
  "person.update": "Personne modifiée",
  "service.create": "Service ajouté",
  "service.update": "Service modifié",
  "wallet.create": "Portefeuille ajouté",
  "wallet.update": "Portefeuille modifié",
  "tariff.create": "Règle tarifaire ajoutée",
  "tariff.delete": "Règle tarifaire supprimée",
  "report.export": "Export de rapport",
  "settings.update": "Paramètres modifiés",
  "setup.init": "Initialisation",
};

export default async function SettingsPage({ searchParams }: PageProps<"/parametres">) {
  const user = await requireUser();
  const sp = (await searchParams) as Record<string, string | undefined>;
  const [settings, services, wallets, rules, logs, correction] = await Promise.all([
    getSettings(user.id),
    getServices(user.id, true),
    walletBalances(db, user.id, true),
    getTariffRules(user.id),
    db.query(`SELECT id, action, entity, entity_id, data, created_at FROM audit_logs WHERE user_id = $1 ORDER BY id DESC LIMIT 40`, [user.id]),
    sp.replaces ? loadCorrection(user.id, sp.replaces) : Promise.resolve(null),
  ]);
  const activeWallets = wallets.filter((w) => w.active);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Paramètres</h1>
        <p className="text-sm text-muted-foreground">Stockage des documents : {storageMode()}</p>
      </div>

      <section id="fonds" className="space-y-2 rounded-2xl bg-white p-4 ring-1 ring-border">
        <h2 className="font-semibold">Mouvements de fonds</h2>
        <p className="text-sm text-muted-foreground">
          Soldes d&apos;ouverture, approvisionnement (transfert espèces ↔ électronique, PDV ↔ personnel) et ajustements d&apos;écart. Ni revenu ni dépense : seuls
          les soldes concernés bougent.
        </p>
        <FundsForm
          wallets={activeWallets.map((w) => ({ id: w.id, name: w.name, balance: w.balance, scope: w.scope, kind: w.kind }))}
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

      <SettingsClient
        businessName={settings.business_name}
        services={services}
        wallets={wallets.map((w) => ({ ...w }))}
        rules={rules}
      />

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase">Journal d&apos;audit (40 derniers)</h2>
        <ul className="divide-y rounded-2xl bg-white text-sm ring-1 ring-border">
          {logs.rows.map((l) => (
            <li key={l.id} className="flex flex-wrap justify-between gap-2 px-4 py-2">
              <span>
                <strong>{ACTION_LABELS[l.action] ?? l.action}</strong>{" "}
                <span className="text-muted-foreground">
                  {l.data?.reference ?? l.data?.number ?? l.data?.name ?? ""}
                  {l.data?.reason ? ` — motif : ${l.data.reason}` : ""}
                </span>
              </span>
              <span className="text-xs text-muted-foreground">{formatDateTime(l.created_at)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
