import Link from "next/link";
import { ReceiptText, Star } from "lucide-react";
import { requireContext } from "@/lib/tenancy/context";
import { can } from "@/lib/tenancy/permissions";
import { EmptyState, PageHeader, Panel } from "@/components/shell/page";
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
    <div className="space-y-5">
      <PageHeader title="Reçus" help="recus-et-qr" description="Chaque reçu définitif porte un QR code de vérification. Modifier un modèle ne change jamais les reçus déjà émis." />
      <Panel flush title="Derniers reçus émis">
        <ul className="divide-y">
          {issued.rows.length === 0 && <li><EmptyState icon={ReceiptText} title="Aucun reçu émis">Le reçu est créé après chaque opération.</EmptyState></li>}
          {issued.rows.map((r) => (
            <li key={r.id}>
              <Link href={`/recu/${r.id}`} className="flex justify-between gap-3 px-4 py-3 text-sm hover:bg-muted/50 sm:px-5">
                <span>
                  <strong>{r.number}</strong> · {r.type_label} · {r.reference}
                </span>
                <span className="text-muted-foreground">{formatDateTime(r.issued_at)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
      {manage && <section className="space-y-3">
        <h2 className="text-lg font-bold">Modèles de reçus</h2>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {KINDS.map((k) => {
          const list = tpls.rows.filter((t) => t.receipt_kind === k);
          return (
            <section key={k} className="panel p-4">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="font-semibold">{RECEIPT_KIND_LABELS[k]}</h2>
                <NewTemplateButton kind={k} />
              </div>
              <ul className="space-y-1.5">
                {list.map((t) => (
                  <li key={t.id}>
                    <Link href={`/recus/modeles/${t.id}`} className="flex items-center justify-between gap-3 rounded-xl px-3 py-2 ring-1 ring-border hover:bg-muted/60">
                      <span className="flex min-w-0 items-center gap-2">
                        {t.is_default && <Star className="size-4 shrink-0 fill-gold text-gold" aria-label="Par défaut" />}
                        <span className="truncate font-medium">{t.name}</span>
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {FORMAT_LABELS[t.format as ReceiptFormat].replace("Thermique ", "")} · v{t.version}
                      </span>
                    </Link>
                  </li>
                ))}
                {list.length === 0 && <li className="text-sm text-muted-foreground">Aucun modèle (le modèle intégré sera utilisé).</li>}
              </ul>
            </section>
          );
        })}
        </div>
      </section>}
    </div>
  );
}
