import Link from "next/link";
import { notFound } from "next/navigation";
import { Paperclip, PenLine, ReceiptText } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { commitmentBalance } from "@/lib/ledger/core";
import { formatAmount } from "@/lib/domain/money";
import { formatDateTime } from "@/lib/format";
import { FORMAT_LABELS, type ReceiptFormat } from "@/lib/receipts/types";
import { OperationActions } from "./operation-actions";

export const metadata = { title: "Détail de l'opération" };

export default async function OperationPage({ params }: PageProps<"/operations/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const { rows } = await db.query(
    `SELECT t.*, tt.label AS type_label, tt.signature_suggested, s.name AS service_name, w.name AS wallet_name,
            cw.name AS counter_wallet_name, p.name AS person_name, r.reference AS replaces_ref,
            (SELECT x.id FROM transactions x WHERE x.replaces_id = t.id LIMIT 1) AS replaced_by_id,
            (SELECT x.reference FROM transactions x WHERE x.replaces_id = t.id LIMIT 1) AS replaced_by_ref,
            c.id AS origin_commitment_id
       FROM transactions t
       JOIN transaction_types tt ON tt.code = t.type
       LEFT JOIN services s ON s.id = t.service_id
       LEFT JOIN wallets w ON w.id = t.wallet_id
       LEFT JOIN wallets cw ON cw.id = t.counter_wallet_id
       LEFT JOIN persons p ON p.id = t.person_id
       LEFT JOIN transactions r ON r.id = t.replaces_id
       LEFT JOIN commitments c ON c.origin_transaction_id = t.id
      WHERE t.id = $1 AND t.user_id = $2`,
    [id, user.id],
  );
  const op = rows[0];
  if (!op) notFound();

  const [movements, signatures, receipts, docs, templates] = await Promise.all([
    db.query(
      `SELECT m.amount, m.label, w.name AS wallet_name, w.kind, w.scope FROM cash_movements m JOIN wallets w ON w.id = m.wallet_id WHERE m.transaction_id = $1 ORDER BY m.id`,
      [id],
    ),
    db.query(`SELECT id, signer_name, signer_role, signed_at, sha256, document_id FROM signatures WHERE transaction_id = $1 ORDER BY signed_at`, [id]),
    db.query(`SELECT id, number, format, issued_at, template_version, snapshot->'template'->>'name' AS template_name FROM receipts WHERE transaction_id = $1 ORDER BY issued_at DESC`, [id]),
    db.query(`SELECT id, filename, mime, size FROM documents WHERE transaction_id = $1 AND kind = 'attachment' ORDER BY created_at`, [id]),
    db.query(`SELECT id, name, receipt_kind, format FROM receipt_templates WHERE user_id = $1 AND NOT archived ORDER BY receipt_kind, name`, [user.id]),
  ]);
  const commitmentId = op.commitment_id ?? op.origin_commitment_id;
  const commitment = commitmentId ? await commitmentBalance(db, user.id, commitmentId) : null;
  const voided = op.status === "voided";
  const correctHref =
    op.scope === "pdv" ? `/pdv?replaces=${op.id}` : op.scope === "personal" ? `/caisse?replaces=${op.id}` : `/parametres?replaces=${op.id}#fonds`;

  const fields: [string, string | null][] = [
    ["Référence", op.reference],
    ["Référence opérateur", op.external_ref],
    ["Date et heure", formatDateTime(op.occurred_at)],
    ["Saisie le", formatDateTime(op.created_at)],
    ["Service", op.service_name],
    ["Portefeuille", op.type === "transfer" ? `${op.wallet_name} → ${op.counter_wallet_name}` : op.wallet_name],
    ["Personne", op.person_name],
    ["Client", [op.customer_name, op.customer_phone].filter(Boolean).join(" · ") || null],
    ["Catégorie", op.category],
    ["Motif", op.motive],
    ["Observations", op.notes],
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/historique" className="text-sm text-primary">
            ← Historique
          </Link>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">{op.type_label}</h1>
          <div className="amount text-sm text-muted-foreground">{op.reference}</div>
        </div>
        <div className="text-right">
          <div className={`amount text-3xl font-bold ${voided ? "line-through opacity-50" : ""}`}>{formatAmount(op.amount)}</div>
          {voided ? (
            <span className="rounded bg-red-100 px-2 py-0.5 text-xs font-bold text-red-700 uppercase">Annulée</span>
          ) : (
            <span className="rounded bg-green-100 px-2 py-0.5 text-xs font-bold text-green-800 uppercase">Validée</span>
          )}
        </div>
      </div>

      {voided && (
        <div className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-900 ring-1 ring-red-200">
          Annulée le {formatDateTime(op.voided_at)} — motif : <strong>{op.void_reason}</strong>. Ses mouvements ne comptent plus dans les soldes.
          {op.replaced_by_id && (
            <>
              {" "}
              Corrigée par{" "}
              <Link className="font-semibold underline" href={`/operations/${op.replaced_by_id}`}>
                {op.replaced_by_ref}
              </Link>
              .
            </>
          )}
        </div>
      )}
      {op.replaces_id && (
        <div className="rounded-xl bg-amber-50 px-4 py-3 text-sm ring-1 ring-amber-200">
          Correction de{" "}
          <Link className="font-semibold underline" href={`/operations/${op.replaces_id}`}>
            {op.replaces_ref}
          </Link>
        </div>
      )}

      {(op.scope === "pdv" && op.type !== "commission_payout") && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Mini label="Montant transactionnel" value={op.amount} />
          <Mini label={op.type === "deposit" ? "Total encaissé" : "Espèces remises"} value={op.cash_amount ?? 0} />
          <Mini label="Frais client" value={op.fee} />
          <Mini label={`Commission ${op.commission_credited ? "créditée" : "à percevoir"}`} value={op.commission} />
        </div>
      )}

      <dl className="divide-y rounded-2xl bg-white ring-1 ring-border">
        {fields
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 px-4 py-2.5 text-sm">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="text-right font-medium">{v}</dd>
            </div>
          ))}
      </dl>

      {commitment && (
        <div className="rounded-2xl bg-white p-4 ring-1 ring-border">
          <div className="text-sm font-semibold">
            Engagement {commitment.direction === "receivable" ? "à récupérer" : "à rembourser"} · {commitment.person_name}
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2 text-center">
            <Mini label="Initial" value={commitment.principal} />
            <Mini label="Remboursé" value={commitment.repaid} />
            <Mini label="Reste" value={commitment.remaining} />
          </div>
          <Link href={`/personnes/${commitment.person_id}`} className="mt-3 inline-block text-sm font-medium text-primary">
            Voir la fiche de {commitment.person_name}
          </Link>
        </div>
      )}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase">Mouvements de fonds</h2>
        <ul className="divide-y rounded-2xl bg-white ring-1 ring-border">
          {movements.rows.map((m, i) => (
            <li key={i} className="flex justify-between gap-3 px-4 py-2.5 text-sm">
              <span>
                <span className="font-medium">{m.wallet_name}</span>{" "}
                <span className="text-muted-foreground">
                  · {m.label} · {m.kind === "cash" ? "espèces" : "électronique"} {m.scope === "pdv" ? "PDV" : "perso"}
                </span>
              </span>
              <span className={`amount font-bold ${Number(m.amount) > 0 ? "text-success" : "text-danger"} ${voided ? "line-through opacity-50" : ""}`}>
                {Number(m.amount) > 0 ? "+" : ""}
                {formatAmount(m.amount)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-muted-foreground uppercase">
          <PenLine className="size-4" /> Signatures
        </h2>
        {signatures.rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune signature.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {signatures.rows.map((s) => (
              <figure key={s.id} className="rounded-2xl bg-white p-3 ring-1 ring-border">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/documents/${s.document_id}`} alt={`Signature de ${s.signer_name}`} className="h-28 w-full object-contain" />
                <figcaption className="mt-2 text-xs text-muted-foreground">
                  {s.signer_name}
                  {s.signer_role ? ` (${s.signer_role})` : ""} · {formatDateTime(s.signed_at)}
                  <br />
                  <span className="font-mono">SHA-256 {String(s.sha256).slice(0, 16)}…</span>
                </figcaption>
              </figure>
            ))}
          </div>
        )}
      </section>

      {docs.rows.length > 0 && (
        <section className="space-y-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-muted-foreground uppercase">
            <Paperclip className="size-4" /> Justificatifs
          </h2>
          <ul className="space-y-1">
            {docs.rows.map((d) => (
              <li key={d.id}>
                <a href={`/api/documents/${d.id}`} target="_blank" className="text-sm font-medium text-primary underline">
                  {d.filename}
                </a>{" "}
                <span className="text-xs text-muted-foreground">({Math.ceil(d.size / 1024)} Ko)</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-muted-foreground uppercase">
          <ReceiptText className="size-4" /> Reçus émis (versions originales conservées)
        </h2>
        {receipts.rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucun reçu émis.</p>
        ) : (
          <ul className="divide-y rounded-2xl bg-white ring-1 ring-border">
            {receipts.rows.map((r) => (
              <li key={r.id}>
                <Link href={`/recu/${r.id}`} className="flex items-center justify-between px-4 py-2.5 text-sm hover:bg-muted/50">
                  <span>
                    <span className="font-semibold">{r.number}</span>{" "}
                    <span className="text-muted-foreground">
                      · {FORMAT_LABELS[r.format as ReceiptFormat]} · {r.template_name}
                      {r.template_version ? ` v${r.template_version}` : ""}
                    </span>
                  </span>
                  <span className="text-xs text-muted-foreground">{formatDateTime(r.issued_at)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <OperationActions
        id={op.id}
        voided={voided}
        hasReplacement={Boolean(op.replaced_by_id)}
        correctHref={correctHref}
        typeLabel={op.type_label}
        amountLabel={formatAmount(op.amount)}
        dateLabel={formatDateTime(op.occurred_at)}
        defaultSigner={op.person_name ?? op.customer_name ?? ""}
        templates={templates.rows as { id: string; name: string; receipt_kind: string; format: string }[]}
      />
    </div>
  );
}

function Mini({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-white p-3 ring-1 ring-border">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="amount font-bold">{formatAmount(value)}</div>
    </div>
  );
}
