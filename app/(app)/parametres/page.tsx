import { requireContext } from "@/lib/tenancy/context";
import { db, getServices, getSettings, getTariffRules, walletBalances } from "@/lib/data";
import { storageMode } from "@/lib/storage";
import { formatDateTime } from "@/lib/format";
import { SettingsClient } from "./settings-client";
import { PageHeader, Panel } from "@/components/shell/page";

export const metadata = { title: "Opérateurs & réglages" };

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
  "operator_ref.add": "Référence opérateur ajoutée",
  "operator_ref.update": "Référence opérateur corrigée",
  "transaction.confirm": "Opération confirmée manuellement",
  "member.join": "Membre ajouté",
  "member.update": "Membre modifié",
  "member.disable": "Membre désactivé",
  "invitation.create": "Invitation créée",
  "invitation.revoke": "Invitation révoquée",
  "pos.create": "Point de vente créé",
  "pos.update": "Point de vente modifié",
  "session.revoke": "Session déconnectée",
  "sync.push": "Synchronisation",
};

export default async function SettingsPage() {
  const ctx = await requireContext("settings.manage");
  const [settings, services, wallets, rules, logs] = await Promise.all([
    getSettings(ctx.orgId),
    getServices(ctx.orgId, true),
    walletBalances(db, ctx.orgId, true),
    getTariffRules(ctx.orgId),
    db.query(
      `SELECT a.id, a.action, a.entity, a.entity_id, a.data, a.created_at, u.name AS actor_name
         FROM audit_logs a LEFT JOIN "user" u ON u.id = a.actor_id WHERE a.org_id = $1 ORDER BY a.id DESC LIMIT 60`,
      [ctx.orgId],
    ),
  ]);
  return (
    <div className="space-y-5">
      <PageHeader title="Opérateurs & réglages" help="commissions" description={`Opérateurs, caisses et barèmes. Documents stockés : ${storageMode()}.`} />

      <SettingsClient
        businessName={settings.business_name}
        services={services}
        wallets={wallets.map((w) => ({ ...w }))}
        rules={rules}
      />

      <Panel flush title="Journal d'audit" description="60 dernières actions">
        <ul className="max-h-96 divide-y overflow-y-auto text-sm" tabIndex={0} aria-label="Journal d'audit">
          {logs.rows.map((l) => (
            <li key={l.id} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 px-4 py-2.5 sm:px-5">
              <span>
                <strong>{ACTION_LABELS[l.action] ?? l.action}</strong>{" "}
                <span className="text-muted-foreground">
                  {l.data?.reference ?? l.data?.number ?? l.data?.name ?? ""}
                  {l.data?.reason ? ` — motif : ${l.data.reason}` : ""}
                </span>
              </span>
              <span className="text-xs text-muted-foreground">
                {l.actor_name ? `${l.actor_name} · ` : ""}
                {formatDateTime(l.created_at)}
              </span>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
