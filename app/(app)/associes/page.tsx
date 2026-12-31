import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { db } from "@/lib/db";
import { requireContext } from "@/lib/tenancy/context";
import { listPartners, partnerMovements } from "@/lib/ledger/partners";
import { formatAmount } from "@/lib/domain/money";
import { MetricStrip, PageHeader, Panel } from "@/components/shell/page";
import { cn } from "@/lib/utils";
import { AddPartner } from "./partner-dialogs";
import { AnswerCard } from "./movement";
import { balanceText, balanceTone } from "./labels";
import { LiveRefresh } from "./live-refresh";
import { walletOptions } from "./data";

export const metadata = { title: "Associés" };

const STEPS = [
  ["Invitez votre associé", "Il reçoit un lien et ouvre son propre accès."],
  ["Déclarez chaque mouvement", "Fonds envoyés, reçus, ou recharge faite pour l'autre."],
  ["L'autre confirme", "Le solde change seulement quand vous êtes d'accord tous les deux."],
];

export default async function PartnersPage() {
  const ctx = await requireContext("partner.manage");
  const [partners, todo, wallets] = await Promise.all([listPartners(db, ctx.orgId), partnerMovements(db, ctx.orgId, { toAnswerOnly: true, limit: 50 }), walletOptions(ctx)]);

  if (partners.length === 0)
    return (
      <div className="space-y-6">
        <PageHeader title="Associés" help="comptes-associes" description="L'argent qui circule entre vous et vos associés, confirmé par les deux côtés." />
        <section className="panel grid gap-8 p-6 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:items-center lg:p-10">
          <div>
            <h2 className="text-2xl font-bold text-balance">Sachez toujours qui doit combien à l&apos;autre</h2>
            <p className="mt-2 text-[15px] text-pretty text-muted-foreground">Un seul compte, que votre associé voit aussi. Plus de messages à retrouver ni de calculs à refaire.</p>
            <div className="mt-6"><AddPartner label="Ajouter mon premier associé" className="h-12 px-5 text-base" /></div>
          </div>
          <ol className="space-y-5">
            {STEPS.map(([t, d], i) => (
              <li key={t} className="flex gap-4">
                <span className="amount grid size-8 shrink-0 place-items-center rounded-full bg-accent text-sm font-bold text-primary">{i + 1}</span>
                <span><span className="block font-semibold">{t}</span><span className="text-sm text-muted-foreground">{d}</span></span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    );

  const owed = partners.filter((p) => p.balance > 0).reduce((s, p) => s + p.balance, 0);
  const owing = partners.filter((p) => p.balance < 0).reduce((s, p) => s - p.balance, 0);
  return (
    <div className="space-y-6">
      <LiveRefresh />
      <PageHeader title="Associés" help="comptes-associes" description="L'argent qui circule entre vous et vos associés, confirmé par les deux côtés."><AddPartner /></PageHeader>
      <MetricStrip
        items={[
          { label: "On vous doit", value: formatAmount(owed), tone: owed > 0 ? "positive" : "default" },
          { label: "Vous devez", value: formatAmount(owing), tone: owing > 0 ? "negative" : "default" },
          { label: "À confirmer par vous", value: String(todo.length) },
          { label: "En attente de leur réponse", value: String(partners.reduce((s, p) => s + p.waiting, 0)) },
        ]}
      />
      {todo.length > 0 && (
        <Panel flush title="Votre réponse est attendue" description="Confirmez seulement ce que vous avez vérifié vous-même.">
          <div className="grid gap-px bg-border lg:grid-cols-2 [&>*]:bg-card [&>*:last-child:nth-child(odd)]:lg:col-span-2">
            {todo.map((m) => <AnswerCard key={m.id} m={m} wallets={wallets} showPartner />)}
          </div>
        </Panel>
      )}
      <Panel flush title="Vos comptes">
        <ul className="divide-y divide-border">
          {partners.map((p) => (
            <li key={p.id}>
              <Link href={`/associes/${p.id}`} className={cn("flex items-center gap-3 px-4 py-4 hover:bg-muted/50 sm:gap-4 sm:px-5", p.closed && "opacity-60")}>
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-accent font-heading font-bold text-primary" aria-hidden>{p.name.slice(0, 1).toUpperCase()}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{p.name}</span>
                  <span className="block text-sm text-muted-foreground">
                    {p.closed ? "Compte clos" : !p.joined ? "N'a pas encore rejoint" : p.toAnswer > 0 ? `${p.toAnswer} à confirmer par vous` : p.waiting > 0 ? `${p.waiting} en attente de sa réponse` : "Tout est confirmé"}
                  </span>
                </span>
                <span className="text-right">
                  <span className={cn("amount block text-lg font-bold whitespace-nowrap", balanceTone(p.balance))}>{formatAmount(Math.abs(p.balance))}</span>
                  <span className="block text-xs text-muted-foreground sm:text-[13px]">{p.balance === 0 ? "À jour" : p.balance > 0 ? "vous doit" : "vous lui devez"}</span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground max-sm:hidden" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
      <span className="sr-only">{partners.map((p) => balanceText(p.balance, p.name)).join(". ")}</span>
    </div>
  );
}
