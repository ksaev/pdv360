"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDownLeft, ArrowUpRight, Ban, Check, ChevronDown, Clock, MessageCircle, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { answerVoidAction, cancelMovementAction, confirmMovementAction, refuseMovementAction, requestVoidAction } from "@/app/actions/partners";
import type { ActionResult } from "@/app/actions/operations";
import { formatAmount } from "@/lib/domain/money";
import { formatDateTime } from "@/lib/format";
import type { PartnerMovement } from "@/lib/ledger/partners";
import { cn } from "@/lib/utils";
import { EVENT_LABELS, movementDetails, movementShortTitle, movementTitle, reminderText, whatsappUrl } from "./labels";
import { suggestedWallet, WalletField, walletsFor, type WalletOption } from "./wallet-field";

function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<ActionResult>, ok: string) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) return void toast.error(r.error);
      toast.success(ok);
      router.refresh();
    });
  return { pending, run };
}

function Reason({ id, label, cta, pending, onSubmit, onCancel }: { id: string; label: string; cta: string; pending: boolean; onSubmit: (v: string) => void; onCancel: () => void }) {
  const [v, setV] = useState("");
  return (
    <form className="space-y-2" onSubmit={(e) => (e.preventDefault(), onSubmit(v))}>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} autoFocus value={v} onChange={(e) => setV(e.target.value)} maxLength={300} />
      <div className="flex gap-2">
        <Button type="submit" className="h-11 flex-1" disabled={pending || v.trim().length < 3}>{cta}</Button>
        <Button type="button" variant="ghost" className="h-11 px-4" onClick={onCancel}>Retour</Button>
      </div>
    </form>
  );
}

/** Demande qui attend MA réponse : l'action est visible sans rien ouvrir. */
export function AnswerCard({ m, wallets, showPartner }: { m: PartnerMovement; wallets: WalletOption[]; showPartner?: boolean }) {
  const { pending, run } = useRun();
  const [refusing, setRefusing] = useState(false);
  const [wallet, setWallet] = useState<string | null>(null);
  const isVoid = m.voidBy === "partner";
  const touchesMe = !isVoid && (m.kind === "transfer" || (m.kind === "third_party" && m.iPaid));
  const options = walletsFor(wallets, m.channel, m.operator);
  const chosen = wallet ?? suggestedWallet(wallets, m.channel, m.operator, m.iPaid ? m.amount : 0);
  return (
    <article className="flex flex-col gap-4 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-pretty">{isVoid ? `${m.partnerName} demande d'annuler le mouvement n° ${m.number}` : movementTitle(m)}</p>
          <p className="mt-0.5 text-sm break-words text-muted-foreground">
            {isVoid ? `Motif : ${m.voidReason}` : [movementDetails(m), formatDateTime(m.occurredAt)].filter(Boolean).join(" · ")}
          </p>
        </div>
        <p className="amount shrink-0 text-xl font-bold">{formatAmount(m.amount)}</p>
      </div>
      {refusing ? (
        <Reason id={`refuse-${m.id}`} label={`Pourquoi refusez-vous ? ${m.partnerName} verra votre réponse.`} cta="Refuser" pending={pending} onCancel={() => setRefusing(false)} onSubmit={(v) => run(() => refuseMovementAction(m.id, v), "Mouvement refusé")} />
      ) : (
        <>
          {touchesMe && <WalletField id={`w-${m.id}`} incoming={!m.iPaid} options={options} value={chosen} onChange={setWallet} />}
          <div className="grid grid-cols-2 gap-2">
            <Button
              className="h-12 text-[15px]"
              disabled={pending}
              onClick={() => (isVoid ? run(() => answerVoidAction(m.id, true), "Annulation acceptée") : run(() => confirmMovementAction(m.id, touchesMe ? chosen || null : null), "Confirmé : le solde est à jour"))}
            >
              <Check className="size-[18px]" /> {isVoid ? "Accepter" : m.iPaid || m.kind !== "transfer" ? "Je confirme" : "J'ai bien reçu"}
            </Button>
            <Button variant="outline" className="h-12 text-[15px]" disabled={pending} onClick={() => (isVoid ? run(() => answerVoidAction(m.id, false), "Mouvement maintenu") : setRefusing(true))}>
              <X className="size-[18px]" /> {isVoid ? "Maintenir" : "Refuser"}
            </Button>
          </div>
        </>
      )}
      {showPartner && <Link href={`/associes/${m.partnerId}`} className="self-start text-sm font-semibold text-primary hover:underline">Voir le compte</Link>}
    </article>
  );
}

const STATUS = {
  pending: { label: "En attente", icon: Clock, cls: "bg-warning-soft text-warning" },
  confirmed: { label: "Confirmé", icon: Check, cls: "bg-success-soft text-success" },
  refused: { label: "Refusé", icon: X, cls: "bg-danger-soft text-danger" },
  cancelled: { label: "Retiré", icon: Ban, cls: "bg-muted text-muted-foreground" },
  voided: { label: "Annulé", icon: Ban, cls: "bg-muted text-muted-foreground" },
};

/** Ligne du relevé commun. Le détail montre qui a fait quoi, et quand. */
export function MovementRow({ m, phone, pageUrl, closed }: { m: PartnerMovement; phone: string | null; pageUrl: string; closed: boolean }) {
  const { pending, run } = useRun();
  const [asking, setAsking] = useState(false);
  const S = STATUS[m.status];
  const counts = m.status === "confirmed";
  const Icon = m.iPaid ? ArrowUpRight : ArrowDownLeft;
  return (
    <details className="group">
      <summary className="grid list-none grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 hover:bg-muted/50 sm:px-5 lg:grid-cols-[auto_minmax(0,1fr)_7.5rem_9rem_9rem_1rem] [&::-webkit-details-marker]:hidden">
        <span className={cn("grid size-9 place-items-center rounded-lg", m.iPaid ? "bg-accent text-primary" : "bg-success-soft text-success", !counts && "opacity-60")}>
          <Icon className="size-[18px]" aria-hidden />
        </span>
        <span className="min-w-0">
          <span className={cn("block truncate text-sm font-semibold", !counts && m.status !== "pending" && "text-muted-foreground")}>{movementShortTitle(m)}</span>
          <span className="line-clamp-2 text-xs text-muted-foreground sm:text-[13px]">{[formatDateTime(m.occurredAt), movementDetails(m)].filter(Boolean).join(" · ")}</span>
        </span>
        <span className="hidden lg:block">
          <Tag S={S} />
        </span>
        <span className="text-right">
          <span className={cn("amount block text-sm font-bold whitespace-nowrap sm:text-[15px]", !counts && "font-semibold text-muted-foreground", ["refused", "cancelled", "voided"].includes(m.status) && "line-through")}>
            {m.iPaid ? "+" : "−"} {formatAmount(m.amount)}
          </span>
          <span className="mt-1 inline-block lg:hidden"><Tag S={S} /></span>
        </span>
        <span className="amount hidden text-right text-sm whitespace-nowrap text-muted-foreground lg:block">{m.balanceAfter === null ? "" : formatAmount(m.balanceAfter)}</span>
        <ChevronDown className="hidden size-4 text-muted-foreground transition-transform group-open:rotate-180 lg:block" aria-hidden />
      </summary>
      <div className="space-y-4 bg-muted/40 px-4 py-4 text-sm sm:px-5">
        <ol className="space-y-2">
          {m.events.map((e, i) => (
            <li key={i} className="flex flex-wrap gap-x-2">
              <span className="font-medium">{e.mine ? `Vous${e.actor ? ` (${e.actor})` : ""}` : m.partnerName}</span>
              <span>{e.mine ? EVENT_LABELS[e.action].replace(/^a /, "avez ") : EVENT_LABELS[e.action]}</span>
              <span className="text-muted-foreground">{formatDateTime(e.at)}</span>
              {e.note && <span className="w-full text-muted-foreground">« {e.note} »</span>}
            </li>
          ))}
        </ol>
        {m.myTxId && (
          <p>
            Dans vos caisses : <Link href={`/operations/${m.myTxId}`} className="font-semibold text-primary hover:underline">{m.myWallet}</Link>
          </p>
        )}
        {m.walletMismatch && (
          <p className="flex gap-2 rounded-xl bg-warning-soft p-3 text-warning">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> Ce mouvement ne compte plus, mais votre caisse le contient encore, car les fonds ont été réutilisés. Ouvrez l&apos;opération pour l&apos;annuler dès que le solde le permet.
          </p>
        )}
        {m.voidBy === "me" && <p className="text-muted-foreground">Vous avez demandé l&apos;annulation. {m.partnerName} doit l&apos;accepter.</p>}
        <div className="no-print flex flex-wrap gap-2">
          {m.status === "pending" && m.iDeclared && (
            <>
              <a href={whatsappUrl(phone, reminderText(m, pageUrl))} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-xl border bg-card px-3 font-medium hover:bg-muted">
                <MessageCircle className="size-4" aria-hidden /> Relancer
              </a>
              <Button variant="outline" className="h-10 bg-card px-3" disabled={pending} onClick={() => run(() => cancelMovementAction(m.id), "Déclaration retirée")}>Retirer</Button>
            </>
          )}
          {counts && m.voidBy === "me" && <Button variant="outline" className="h-10 bg-card px-3" disabled={pending} onClick={() => run(() => answerVoidAction(m.id, false), "Demande retirée")}>Retirer ma demande</Button>}
          {counts && !m.voidBy && !closed && !asking && <Button variant="outline" className="h-10 bg-card px-3" onClick={() => setAsking(true)}>Demander l&apos;annulation</Button>}
        </div>
        {asking && !m.voidBy && counts && (
          <Reason id={`void-${m.id}`} label={`Motif de l'annulation. ${m.partnerName} devra l'accepter.`} cta="Envoyer la demande" pending={pending} onCancel={() => setAsking(false)} onSubmit={(v) => run(() => requestVoidAction(m.id, v), "Demande envoyée")} />
        )}
      </div>
    </details>
  );
}

function Tag({ S }: { S: (typeof STATUS)[keyof typeof STATUS] }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap", S.cls)}>
      <S.icon className="size-3" aria-hidden /> {S.label}
    </span>
  );
}
