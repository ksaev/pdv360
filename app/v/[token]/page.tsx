import Link from "next/link";
import { headers } from "next/headers";
import { AlertTriangle, BadgeCheck, CircleSlash, History, SearchX, ShieldAlert } from "lucide-react";
import { db } from "@/lib/db";
import { verifyReceipt } from "@/lib/ledger/verify";
import { rateLimit } from "@/lib/security/rate-limit";
import { formatAmount } from "@/lib/domain/money";
import { fmtDateTime } from "@/lib/tz";
import { BrandLogo } from "@/components/brand/logo";

export const metadata = { title: "Vérification de reçu", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const STATUS = {
  authentic: { label: "Reçu authentique", tone: "bg-success-soft text-success", Icon: BadgeCheck, text: "Ce reçu correspond à un enregistrement valide dans PDV 360 et c'est sa version la plus récente." },
  replaced: { label: "Version remplacée", tone: "bg-warning-soft text-warning", Icon: History, text: "Ce reçu est authentique mais une version plus récente a été émise pour la même opération (signature ajoutée ou réimpression)." },
  voided: { label: "Opération annulée", tone: "bg-danger-soft text-danger", Icon: CircleSlash, text: "Ce reçu a bien été émis par PDV 360, mais l'opération a été annulée depuis. Il n'a plus de valeur." },
} as const;

export default async function VerifyPage({ params }: PageProps<"/v/[token]">) {
  const { token } = await params;
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "local";
  const allowed = rateLimit(`verify:${ip}`, 30, 60_000);
  const result = allowed ? await verifyReceipt(db, token) : null;

  return (
    <main className="min-h-dvh bg-surface px-4 py-8">
      <div className="mx-auto max-w-md space-y-5">
        <div className="flex justify-center">
          <BrandLogo withPublisher className="h-12 dark:hidden" />
          <BrandLogo tone="dark" withPublisher className="hidden h-12 dark:inline-flex" />
        </div>
        <h1 className="text-center font-heading text-xl font-bold">Vérification de reçu</h1>

        {!allowed ? (
          <Card tone="bg-warning-soft text-warning" Icon={ShieldAlert} title="Trop de vérifications">
            Patientez une minute puis réessayez.
          </Card>
        ) : !result || result.status === "not_found" ? (
          <Card tone="bg-danger-soft text-danger" Icon={SearchX} title="Reçu introuvable">
            Aucun reçu ne correspond à ce code. Le reçu peut être faux, ou le QR code mal imprimé. Demandez au point de vente de vous montrer l&apos;opération.
          </Card>
        ) : (
          <>
            <Card tone={STATUS[result.status].tone} Icon={STATUS[result.status].Icon} title={STATUS[result.status].label}>
              {STATUS[result.status].text}
            </Card>
            {result.integrity === "mismatch" && (
              <Card tone="bg-danger-soft text-danger" Icon={AlertTriangle} title="Contrôle d'intégrité en échec">
                L&apos;empreinte enregistrée ne correspond plus au contenu du reçu. Signalez-le à KSTA GROUP.
              </Card>
            )}
            <dl className="divide-y rounded-2xl bg-card text-sm ring-1 ring-border">
              {(
                [
                  ["Émis par", result.business],
                  ["Point de vente", result.posName],
                  ["Reçu n°", `${result.number} (version ${result.version}/${result.versions})`],
                  ["Émis le", fmtDateTime(result.issuedAt)],
                  ["Opération", `${result.typeLabel}${result.serviceName ? ` · ${result.serviceName}` : ""}`],
                  ["Référence interne", result.operationRef],
                  ["Date de l'opération", fmtDateTime(result.occurredAt)],
                  ["Montant", formatAmount(result.amount)],
                  ["Frais", result.fee ? formatAmount(result.fee) : null],
                  ["Saisie", result.origin === "offline" ? "Hors connexion, puis synchronisée" : "En ligne"],
                  ["Annulée le", result.voidedAt ? fmtDateTime(result.voidedAt) : null],
                  ["Confirmation", result.confirmedAt ? `Confirmée manuellement par le point de vente le ${fmtDateTime(result.confirmedAt)}` : "Non confirmée manuellement"],
                  ["Empreinte SHA-256", `${result.sha256.slice(0, 16)}…`],
                ] as [string, string | null][]
              )
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4 px-4 py-2.5">
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="text-right font-medium">{v}</dd>
                  </div>
                ))}
            </dl>
            {result.latestToken && (
              <Link href={`/v/${result.latestToken}`} className="block rounded-xl bg-card px-4 py-3 text-center text-sm font-semibold text-primary ring-1 ring-border">
                Voir la version la plus récente
              </Link>
            )}
          </>
        )}

        <p className="rounded-xl bg-muted px-4 py-3 text-xs leading-relaxed text-muted-foreground">
          Cette page confirme uniquement que le reçu correspond à un enregistrement dans PDV 360. Elle ne prouve pas que l&apos;opérateur de Mobile Money a exécuté
          le transfert : PDV 360 n&apos;est pas connecté aux systèmes des opérateurs et n&apos;est affilié à aucun d&apos;entre eux. En cas de doute, vérifiez auprès de
          votre opérateur.
        </p>
        <p className="text-center text-xs text-muted-foreground">PDV 360 · by KSTA GROUP</p>
      </div>
    </main>
  );
}

function Card({ tone, Icon, title, children }: { tone: string; Icon: typeof BadgeCheck; title: string; children: React.ReactNode }) {
  return (
    <div className={`flex gap-3 rounded-2xl p-4 ${tone}`}>
      <Icon className="mt-0.5 size-6 shrink-0" />
      <div>
        <div className="font-bold">{title}</div>
        <p className="mt-0.5 text-sm opacity-90">{children}</p>
      </div>
    </div>
  );
}
