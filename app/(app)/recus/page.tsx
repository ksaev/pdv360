import Link from "next/link";
import { Star } from "lucide-react";
import { requireContext } from "@/lib/tenancy/context";
import { can } from "@/lib/tenancy/permissions";
import { PageHelp } from "@/components/help/page-help";
import { db } from "@/lib/db";
import { FORMAT_LABELS, RECEIPT_KIND_LABELS, type ReceiptFormat, type ReceiptKind } from "@/lib/receipts/types";
import { formatDateTime } from "@/lib/format";
import { NewTemplateButton } from "./template-buttons";

export const metadata = { title: "Reçus et modèles" };

const KINDS: ReceiptKind[] = ["deposit", "withdrawal", "received", "given", "repayment", "custom"];

export default async function RecusPage() {
  const ctx = await requireContext();
  const manage = can(ctx.role, "settings.manage");
  const allPos = can(ctx.role, "pos.all") && !ctx.posLocked;
  const [tpls, issued] = await Promise.all([
    db.query(
      `SELECT id, name, receipt_kind, format, is_default, version, updated_at FROM receipt_templates
        WHERE org_id = $1 AND NOT archived ORDER BY receipt_kind, is_default DESC, name`,
      [ctx.orgId],
    ),
    db.query(
      `SELECT r.id, r.number, r.format, r.issued_at, t.reference, tt.label AS type_label
         FROM receipts r JOIN transactions t ON t.id = r.transaction_id JOIN transaction_types tt ON tt.code = t.type
        WHERE r.org_id = $1 AND ($2::text IS NULL OR t.pos_id = $2) ORDER BY r.issued_at DESC LIMIT 15`,
      [ctx.orgId, allPos ? null : ctx.posId],
    ),
  ]);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">Reçus <PageHelp slug="recus-et-qr" /></h1>
        <p className="text-sm text-muted-foreground">
          Chaque reçu définitif porte un QR code de vérification publique. Modifier un modèle n&apos;altère jamais les reçus déjà émis (chaque reçu conserve son instantané original).
        </p>
      </div>
      {manage && <div className="grid gap-4 md:grid-cols-2">
        {KINDS.map((k) => {
          const list = tpls.rows.filter((t) => t.receipt_kind === k);
          return (
            <section key={k} className="rounded-2xl bg-card p-4 ring-1 ring-border">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="font-semibold">{RECEIPT_KIND_LABELS[k]}</h2>
                <NewTemplateButton kind={k} />
              </div>
              <ul className="space-y-1.5">
                {list.map((t) => (
                  <li key={t.id}>
                    <Link href={`/recus/modeles/${t.id}`} className="flex items-center justify-between rounded-xl px-3 py-2 ring-1 ring-border hover:bg-muted/60">
                      <span className="flex items-center gap-2">
                        {t.is_default && <Star className="size-4 fill-gold text-gold" aria-label="Par défaut" />}
                        <span className="font-medium">{t.name}</span>
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {FORMAT_LABELS[t.format as ReceiptFormat]} · v{t.version}
                      </span>
                    </Link>
                  </li>
                ))}
                {list.length === 0 && <li className="text-sm text-muted-foreground">Aucun modèle (le modèle intégré sera utilisé).</li>}
              </ul>
            </section>
          );
        })}
      </div>}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase">Derniers reçus émis</h2>
        <ul className="divide-y rounded-2xl bg-card ring-1 ring-border">
          {issued.rows.length === 0 && <li className="p-4 text-sm text-muted-foreground">Aucun reçu émis.</li>}
          {issued.rows.map((r) => (
            <li key={r.id}>
              <Link href={`/recu/${r.id}`} className="flex justify-between gap-3 px-4 py-2.5 text-sm hover:bg-muted/50">
                <span>
                  <strong>{r.number}</strong> · {r.type_label} · {r.reference}
                </span>
                <span className="text-muted-foreground">{formatDateTime(r.issued_at)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
