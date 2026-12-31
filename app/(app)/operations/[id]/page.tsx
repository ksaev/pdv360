import { MetricStrip, Panel } from "@/components/shell/page";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Paperclip, PenLine, ReceiptText } from "lucide-react";
import { requireContext } from "@/lib/tenancy/context";
import { can } from "@/lib/tenancy/permissions";
import { referenceHistory } from "@/lib/ledger/references";
import { db } from "@/lib/db";
import { commitmentBalance } from "@/lib/ledger/core";
import { formatAmount } from "@/lib/domain/money";
import { formatDateTime } from "@/lib/format";
import { FORMAT_LABELS, type ReceiptFormat } from "@/lib/receipts/types";
import { OperationActions } from "./operation-actions";

export const metadata = { title: "Détail de l'opération" };

export default async function OperationPage({ params }: PageProps<"/operations/[id]">) {
  const ctx = await requireContext();
  const { id } = await params;
  const { rows } = await db.query(
    `SELECT t.*, tt.label AS type_label, tt.signature_suggested, s.name AS service_name, w.name AS wallet_name,
            cw.name AS counter_wallet_name, p.name AS person_name, r.reference AS replaces_ref,
            (SELECT x.id FROM transactions x WHERE x.replaces_id = t.id LIMIT 1) AS replaced_by_id,
            (SELECT x.reference FROM transactions x WHERE x.replaces_id = t.id LIMIT 1) AS replaced_by_ref,
            c.id AS origin_commitment_id, ps.name AS pos_name, cu.name AS created_by_name, vu.name AS voided_by_name,
            oc.confirmed_at, ou.name AS confirmed_by_name, oc.note AS confirmation_note
       FROM transactions t
       LEFT JOIN points_of_sale ps ON ps.id = t.pos_id
       LEFT JOIN "user" cu ON cu.id = t.created_by
       LEFT JOIN "user" vu ON vu.id = t.voided_by
       LEFT JOIN operation_confirmations oc ON oc.transaction_id = t.id
       LEFT JOIN "user" ou ON ou.id = oc.confirmed_by
       JOIN transaction_types tt ON tt.code = t.type
       LEFT JOIN services s ON s.id = t.service_id
       LEFT JOIN wallets w ON w.id = t.wallet_id
       LEFT JOIN wallets cw ON cw.id = t.counter_wallet_id
       LEFT JOIN persons p ON p.id = t.person_id
       LEFT JOIN transactions r ON r.id = t.replaces_id
       LEFT JOIN commitments c ON c.origin_transaction_id = t.id
      WHERE t.id = $1 AND t.org_id = $2`,
    [id, ctx.orgId],
  );
  const op = rows[0];
  if (!op) notFound();

  const [movements, signatures, receipts, docs, templates, refs] = await Promise.all([
    db.query(
      `SELECT m.amount, m.label, w.name AS wallet_name, w.kind, w.scope FROM cash_movements m JOIN wallets w ON w.id = m.wallet_id WHERE m.transaction_id = $1 ORDER BY m.id`,
      [id],
    ),
    db.query(`SELECT id, signer_name, signer_role, signed_at, sha256, document_id FROM signatures WHERE transaction_id = $1 ORDER BY signed_at`, [id]),
    db.query(`SELECT id, number, format, issued_at, template_version, public_token, snapshot->'template'->>'name' AS template_name FROM receipts WHERE transaction_id = $1 ORDER BY issued_at DESC`, [id]),
    db.query(`SELECT id, filename, mime, size FROM documents WHERE transaction_id = $1 AND kind = 'attachment' ORDER BY created_at`, [id]),
    db.query(`SELECT id, name, receipt_kind, format FROM receipt_templates WHERE org_id = $1 AND NOT archived ORDER BY receipt_kind, name`, [ctx.orgId]),
    referenceHistory(db, ctx.orgId, id),
  ]);
  const currentRef: string | null = refs.length ? refs[refs.length - 1].reference : op.external_ref;
  const origin = op.origin === "offline" ? "Saisie hors connexion, synchronisée" : op.origin === "import" ? "Import" : "Saisie en ligne";
  const commitmentId = op.commitment_id ?? op.origin_commitment_id;
  const commitment = commitmentId ? await commitmentBalance(db, ctx.orgId, commitmentId) : null;
  const voided = op.status === "voided";
  const correctHref =
    op.scope === "pdv" ? `/pdv?replaces=${op.id}` : op.scope === "personal" ? `/caisse?replaces=${op.id}` : `/caisses?replaces=${op.id}#fonds`;

  const isPartner = op.type === "partner_in" || op.type === "partner_out";
  const partner = isPartner
    ? (await db.query<{ partnership_id: string; active: boolean }>(`SELECT partnership_id, status IN ('pending','confirmed') AS active FROM partner_movements WHERE tx_a = $1 OR tx_b = $1`, [id])).rows[0]
    : null;

  const fields: [string, string | null][] = [
    ["Référence", op.reference],
    ["Référence opérateur", currentRef ?? (op.service_id ? "Non renseignée" : null)],
    ["Date et heure", formatDateTime(op.occurred_at)],
    ["Saisie le", formatDateTime(op.created_at)],
    ["Saisie par", op.created_by_name],
    ["Point de vente", op.pos_name],
    ["Origine", origin],
    ["Opérateur", op.service_name],
    ["Portefeuille", op.type === "transfer" ? `${op.wallet_name} → ${op.counter_wallet_name}` : op.wallet_name],
    ["Personne", op.person_name],
    ["Client", [op.customer_name, op.customer_phone].filter(Boolean).join(" · ") || null],
    ["Catégorie", op.category],
    ["Motif", op.motive],
    ["Observations", op.notes],
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/historique" className="text-sm text-primary">
            ← Historique
          </Link>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-[1.75rem]">{op.type_label}</h1>
          <div className="amount text-sm text-muted-foreground">{op.reference}</div>
        </div>
        <div className="text-right">
          <div className={`amount text-3xl font-bold ${voided ? "line-through opacity-50" : ""}`}>{formatAmount(op.amount)}</div>
          <div className="mt-1 flex flex-wrap justify-end gap-1">
            {voided ? (
              <span className="rounded bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger">Annulée</span>
            ) : (
              <>
                <span className="rounded bg-accent px-2 py-0.5 text-xs font-semibold text-accent-foreground">Enregistrée</span>
                {op.origin === "offline" && <span className="rounded bg-accent px-2 py-0.5 text-xs font-semibold text-accent-foreground">Synchronisée</span>}
                {op.confirmed_at && <span className="rounded bg-success-soft px-2 py-0.5 text-xs font-semibold text-success">Confirmée manuellement</span>}
              </>
            )}
          </div>
        </div>
      </div>

      {voided && (
        <div className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger ring-1 ring-danger/20">
          Annulée le {formatDateTime(op.voided_at)}{op.voided_by_name ? ` par ${op.voided_by_name}` : ""} — motif : <strong>{op.void_reason}</strong>. Ses mouvements ne comptent plus dans les soldes.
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
        <div className="rounded-xl bg-warning-soft px-4 py-3 text-sm ring-1 ring-warning/20">
          Correction de{" "}
          <Link className="font-semibold underline" href={`/operations/${op.replaces_id}`}>
            {op.replaces_ref}
          </Link>
        </div>
      )}

      {(op.scope === "pdv" && op.type !== "commission_payout") && (
        <MetricStrip
          items={[
            { label: "Montant transactionnel", value: formatAmount(op.amount) },
            { label: op.type === "deposit" ? "Total encaissé" : "Espèces remises", value: formatAmount(op.cash_amount ?? 0) },
            { label: "Frais client", value: formatAmount(op.fee) },
            { label: `Commission ${op.commission_credited ? "créditée" : "à percevoir"}`, value: formatAmount(op.commission) },
          ]}
        />
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_25rem]">
      <div className="space-y-5 max-lg:contents">
      <Panel flush title="Informations" className="max-lg:order-2">
      <dl className="divide-y">
        {fields
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 px-4 py-3 text-sm sm:px-5">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="text-right font-medium">{v}</dd>
            </div>
          ))}
      </dl>
      </Panel>

      {op.service_id && (
        <Panel title="Référence opérateur et confirmation" className="max-lg:order-3">
          <div className="space-y-3">
            {refs.length > 0 ? (
              <ol className="space-y-1.5 text-sm">
                {refs.map((r, i) => (
                  <li key={i} className="flex flex-wrap justify-between gap-2">
                    <span>
                      <span className="amount font-semibold">{r.reference}</span>
                      {r.previous && <span className="text-muted-foreground"> (remplace {r.previous})</span>}
                      {r.reason && r.reason !== "Ajout" && <span className="text-muted-foreground"> · motif : {r.reason}</span>}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {r.set_by_name ?? "—"} · {formatDateTime(r.set_at)}
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-muted-foreground">
                {op.external_ref ? `Référence saisie avec l'opération : ${op.external_ref}` : "Aucune référence opérateur pour l'instant (facultative)."}
              </p>
            )}
            {op.confirmed_at ? (
              <p className="rounded-lg bg-success-soft px-3 py-2 text-sm text-success">
                Confirmée manuellement par {op.confirmed_by_name ?? "—"} le {formatDateTime(op.confirmed_at)}
                {op.confirmation_note ? ` · ${op.confirmation_note}` : ""}. Cette confirmation est une vérification humaine sur le relevé de l&apos;opérateur.
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Non confirmée. PDV 360 n&apos;est pas connecté aux systèmes des opérateurs : un responsable peut confirmer manuellement après vérification sur son relevé.
              </p>
            )}
          </div>
        </Panel>
      )}

      {commitment && (
        <div className="panel p-4 max-lg:order-3 sm:p-5">
          <div className="text-[15px] font-semibold">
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

      <Panel flush title="Mouvements de fonds" className="max-lg:order-3">
        <ul className="divide-y">
          {movements.rows.map((m, i) => (
            <li key={i} className="flex justify-between gap-3 px-4 py-3 text-sm sm:px-5">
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
      </Panel>
      </div>

      <div className="space-y-5 max-lg:contents">
      <div className="max-lg:order-1">
      {partner && can(ctx.role, "partner.manage") && (
        <Panel title="Compte associé" description="Cette opération suit un mouvement partagé avec un associé.">
          <Link href={`/associes/${partner.partnership_id}`} className="text-sm font-semibold text-primary hover:underline">Ouvrir le compte</Link>
        </Panel>
      )}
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
        hasService={Boolean(op.service_id)}
        currentRef={currentRef}
        confirmed={Boolean(op.confirmed_at)}
        perms={{
          reference: can(ctx.role, "op.reference"),
          confirm: can(ctx.role, "op.confirm"),
          void: can(ctx.role, "op.void") && (!isPartner || (!voided && !partner?.active)),
          sign: can(ctx.role, "op.sign"),
          receipt: can(ctx.role, "receipt.issue"),
        }}
      />
      </div>

      <Panel title="Signatures" icon={PenLine} className="max-lg:order-4">
        {signatures.rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune signature.</p>
        ) : (
          <div className="grid gap-3">
            {signatures.rows.map((s) => (
              <figure key={s.id} className="rounded-xl bg-white p-3 text-[#56657e] ring-1 ring-border">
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
      </Panel>

      {docs.rows.length > 0 && (
        <Panel title="Justificatifs" icon={Paperclip} className="max-lg:order-4">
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
        </Panel>
      )}

      <Panel flush title="Reçus émis" description="Les versions originales sont conservées" icon={ReceiptText} className="max-lg:order-4">
        {receipts.rows.length === 0 ? (
          <p className="px-4 py-5 text-sm text-muted-foreground sm:px-5">Aucun reçu émis.</p>
        ) : (
          <ul className="divide-y">
            {receipts.rows.map((r, i) => (
              <li key={r.id}>
                <Link href={`/recu/${r.id}`} className="flex items-center justify-between gap-3 px-4 py-3 text-sm sm:px-5 hover:bg-muted/50">
                  <span>
                    <span className="font-semibold">{r.number}</span>{" "}
                    {i === 0 ? (
                      <span className="rounded bg-success-soft px-1.5 text-[11px] font-semibold text-success">version actuelle</span>
                    ) : (
                      <span className="rounded bg-muted px-1.5 text-[11px] text-muted-foreground">remplacé</span>
                    )}{" "}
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
      </Panel>
      </div>
      </div>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: number }) {
  return (
    <div className="min-w-0 rounded-xl bg-muted p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="amount font-bold">{formatAmount(value)}</div>
    </div>
  );
}
