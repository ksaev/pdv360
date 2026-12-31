import { MetricStrip, PageHeader, Panel } from "@/components/shell/page";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HandHeart, Undo2, HandCoins, Banknote } from "lucide-react";
import { requireContext } from "@/lib/tenancy/context";
import { db, listCommitments } from "@/lib/data";
import { searchOperations } from "@/lib/ledger/queries";
import { formatAmount } from "@/lib/domain/money";
import { formatDate } from "@/lib/format";
import { OperationList } from "@/components/operation-list";
import { PersonEditForm } from "../person-form";

export const metadata = { title: "Fiche personne" };

export default async function PersonPage({ params }: PageProps<"/personnes/[id]">) {
  const ctx = await requireContext("personal.manage");
  const { id } = await params;
  const p = (await db.query(`SELECT id, name, phone, notes, archived FROM persons WHERE id = $1 AND org_id = $2`, [id, ctx.orgId])).rows[0];
  if (!p) notFound();
  const [commitments, history, totals] = await Promise.all([
    listCommitments(db, ctx.orgId, { personId: id }),
    searchOperations(db, ctx.orgId, { personId: id, limit: 200 }),
    db.query(
      `SELECT t.type, c2.direction AS repay_dir, SUM(t.amount) AS total
         FROM transactions t LEFT JOIN commitments c2 ON c2.id = t.commitment_id
        WHERE t.org_id = $1 AND t.person_id = $2 AND t.status = 'validated'
        GROUP BY t.type, c2.direction`,
      [ctx.orgId, id],
    ),
  ]);
  const sumOf = (pred: (r: { type: string; repay_dir: string | null }) => boolean) =>
    totals.rows.filter((r) => pred(r as never)).reduce((s, r) => s + Number(r.total), 0);
  const advanced = sumOf((r) => r.type === "advance" || r.type === "transfer_for_other");
  const received = sumOf((r) => r.type === "received");
  const given = sumOf((r) => r.type === "given");
  const repaidToMe = sumOf((r) => r.type === "repayment" && r.repay_dir === "receivable");
  const repaidByMe = sumOf((r) => r.type === "repayment" && r.repay_dir === "payable");
  const open = commitments.filter((c) => c.origin_status === "validated");
  const toCollect = open.filter((c) => c.direction === "receivable").reduce((s, c) => s + c.remaining, 0);
  const toRepay = open.filter((c) => c.direction === "payable").reduce((s, c) => s + c.remaining, 0);

  return (
    <div className="space-y-5">
      <PageHeader back={{ href: "/personnes", label: "Personnes" }} title={p.archived ? `${p.name} (archivée)` : p.name} description={p.phone ?? undefined} />

      <MetricStrip
        items={[
          { label: "À récupérer", value: formatAmount(toCollect), tone: "positive" },
          { label: "À rembourser", value: formatAmount(toRepay), tone: toRepay > 0 ? "negative" : "default" },
          { label: "Sommes avancées", value: formatAmount(advanced), hint: `Remboursé : ${formatAmount(repaidToMe)}` },
          { label: "Sommes reçues", value: formatAmount(received), hint: `Remboursé : ${formatAmount(repaidByMe)}` },
          { label: "Sommes remises", value: formatAmount(given) },
        ]}
      />

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Action href={`/caisse?op=advance&person=${p.id}`} icon={HandHeart} label="Avance" />
        <Action href={`/caisse?op=received&person=${p.id}`} icon={HandCoins} label="Argent reçu" />
        <Action href={`/caisse?op=given&person=${p.id}`} icon={Banknote} label="Argent remis" />
        <Action href={`/caisse?op=repayment`} icon={Undo2} label="Remboursement" />
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_25rem]">
      <div className="min-w-0 space-y-5">
      <Panel title="Engagements">
        {commitments.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucun engagement.</p>
        ) : (
          <ul className="space-y-2">
            {commitments.map((c) => {
              const pct = c.principal > 0 ? Math.round((c.repaid / c.principal) * 100) : 0;
              const voided = c.origin_status !== "validated";
              return (
                <li key={c.id} className={`rounded-xl p-4 ring-1 ring-border ${voided ? "opacity-50" : ""}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold">
                        {c.direction === "receivable" ? "Vous doit" : "Vous lui devez"} · {formatAmount(c.principal)}
                        {voided && <span className="ml-2 text-xs text-danger">(origine annulée)</span>}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        <Link href={`/operations/${c.origin_transaction_id}`} className="underline">
                          {c.origin_reference}
                        </Link>{" "}
                        · {formatDate(c.created_at)}
                        {c.label ? ` · ${c.label}` : ""}
                        {c.due_date ? ` · échéance ${formatDate(c.due_date)}` : ""}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className={`amount text-xl font-bold ${c.remaining === 0 ? "text-muted-foreground" : c.direction === "receivable" ? "text-success" : "text-danger"}`}>
                        {c.remaining === 0 ? "Soldé" : formatAmount(c.remaining)}
                      </div>
                      <div className="amount text-xs text-muted-foreground">remboursé {formatAmount(c.repaid)}</div>
                    </div>
                  </div>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                  </div>
                  {!voided && c.remaining > 0 && (
                    <Link
                      href={`/caisse?op=repayment&commitment=${c.id}`}
                      className="mt-3 inline-flex h-10 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-white"
                    >
                      Enregistrer un remboursement
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <Panel flush title="Historique">
        <OperationList compact items={history.items} />
      </Panel>
      </div>

      <Panel title="Fiche">
        <PersonEditForm id={p.id} name={p.name} phone={p.phone} notes={p.notes} archived={p.archived} />
      </Panel>
      </div>
    </div>
  );
}

function Action({ href, icon: Icon, label }: { href: string; icon: typeof Undo2; label: string }) {
  return (
    <Link href={href} className="panel flex min-h-14 items-center justify-center gap-2 px-2 text-center text-sm font-semibold hover:bg-accent sm:text-[15px]">
      <Icon className="size-5 shrink-0 text-primary" /> {label}
    </Link>
  );
}
