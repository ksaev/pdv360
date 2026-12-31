import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { appUrl } from "@/lib/app-url";
import { requireContext } from "@/lib/tenancy/context";
import { listPartners, partnerMovements } from "@/lib/ledger/partners";
import { formatAmount } from "@/lib/domain/money";
import { formatDate } from "@/lib/format";
import { EmptyState, PageHeader, Panel } from "@/components/shell/page";
import { cn } from "@/lib/utils";
import { Declare } from "../declare";
import { AnswerCard, MovementRow } from "../movement";
import { InviteAgain, PartnerSettings } from "../partner-dialogs";
import { balanceText, balanceTone } from "../labels";
import { LiveRefresh } from "../live-refresh";
import { PrintStatement } from "../print-statement";
import { walletOptions } from "../data";

export const metadata = { title: "Compte associé" };

export default async function PartnerPage({ params }: PageProps<"/associes/[id]">) {
  const ctx = await requireContext("partner.manage");
  const { id } = await params;
  const [[p], movements, wallets, services] = await Promise.all([
    listPartners(db, ctx.orgId, id),
    partnerMovements(db, ctx.orgId, { partnershipId: id }),
    walletOptions(ctx),
    db.query<{ name: string }>(`SELECT name FROM services WHERE org_id = $1 AND active ORDER BY sort_order, name`, [ctx.orgId]),
  ]);
  if (!p) notFound();
  const url = `${appUrl()}/associes/${id}`;
  const todo = movements.filter((m) => m.needsMyAnswer);
  const waitingAmount = movements.filter((m) => m.status === "pending").reduce((s, m) => s + (m.iPaid ? m.amount : -m.amount), 0);
  const facts: [string, string][] = [
    ["Vous avez versé", formatAmount(p.given)],
    [`${p.name} a versé`, formatAmount(p.received)],
    ["Solde si tout est confirmé", formatAmount(p.balance + waitingAmount)],
  ];

  return (
    <div className="space-y-6">
      <LiveRefresh />
      <PageHeader back={{ href: "/associes", label: "Associés" }} title={p.name} description={p.closed ? "Compte clos, consultable" : p.joined ? `Compte commun ouvert le ${formatDate(p.createdAt)}` : "N'a pas encore rejoint le compte"}>
        <PrintStatement />
        {!p.closed && <PartnerSettings id={id} name={p.name} phone={p.phone} closable={p.balance === 0 && p.toAnswer + p.waiting === 0} />}
      </PageHeader>

      <section className="panel grid overflow-hidden lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="p-5 sm:p-7">
          <p className="text-[15px] font-medium text-muted-foreground">{balanceText(p.balance, p.name)}</p>
          <p className={cn("amount mt-1 font-heading text-4xl font-bold tracking-tight sm:text-5xl", balanceTone(p.balance))}>{formatAmount(Math.abs(p.balance))}</p>
          <p className="mt-2 text-sm text-muted-foreground">Seuls les mouvements confirmés par vous deux sont comptés.</p>
        </div>
        <dl className="flex flex-col divide-y divide-border border-t border-border lg:border-t-0 lg:border-l">
          {facts.map(([k, v]) => (
            <div key={k} className="flex flex-1 items-center justify-between gap-4 px-5 py-3 text-sm sm:px-7">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="amount font-semibold whitespace-nowrap">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      {!p.joined && !p.closed && (
        <section className="no-print panel flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-[15px] font-semibold">Invitez {p.name} à rejoindre le compte</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">Vous pouvez déjà déclarer des mouvements : il les confirmera en arrivant. Un nouveau lien remplace le précédent.</p>
          </div>
          <InviteAgain id={id} name={p.name} phone={p.phone} />
        </section>
      )}

      {todo.length > 0 && (
        <Panel flush className="no-print" title="Votre réponse est attendue" description="Confirmez seulement ce que vous avez vérifié vous-même.">
          <div className="grid gap-px bg-border lg:grid-cols-2 [&>*]:bg-card [&>*:last-child:nth-child(odd)]:lg:col-span-2">
            {todo.map((m) => <AnswerCard key={m.id} m={m} wallets={wallets} />)}
          </div>
        </Panel>
      )}

      {!p.closed && (
        <section className="no-print space-y-3">
          <h2 className="text-base font-semibold">Déclarer un mouvement</h2>
          <Declare partner={{ id, name: p.name, phone: p.phone, balance: p.balance, joined: p.joined }} wallets={wallets} operators={services.rows.map((s) => s.name)} pageUrl={url} showOpening={!movements.some((m) => m.kind === "opening" && ["pending", "confirmed"].includes(m.status))} />
        </section>
      )}

      <Panel flush title="Relevé commun" description={`${p.name} voit les mêmes lignes. Touchez une ligne pour voir qui a confirmé, et quand.`}>
        {movements.length === 0 ? (
          <EmptyState title="Aucun mouvement">Déclarez le premier envoi, ou reprenez une somme déjà due.</EmptyState>
        ) : (
          <>
            <div className="hidden grid-cols-[2.25rem_minmax(0,1fr)_7.5rem_9rem_9rem_1rem] gap-3 border-b border-border px-5 py-2.5 text-xs font-semibold text-muted-foreground lg:grid" aria-hidden>
              <span className="col-span-2">Mouvement</span><span>Statut</span><span className="text-right">Montant</span><span className="text-right">Solde</span><span />
            </div>
            <div className="divide-y divide-border">
              {movements.map((m) => <MovementRow key={m.id} m={m} phone={p.phone} pageUrl={url} closed={p.closed} />)}
            </div>
          </>
        )}
      </Panel>
      <p className="text-xs text-muted-foreground">PDV 360 enregistre ce que chacun déclare et confirme. Il ne vérifie pas les transferts auprès des opérateurs.</p>
    </div>
  );
}
