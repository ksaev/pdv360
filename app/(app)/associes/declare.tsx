"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownLeft, ArrowUpRight, Banknote, CircleCheck, Smartphone, UserRoundCheck, UserRoundPlus, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { AmountInput } from "@/components/amount-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { declareMovementAction } from "@/app/actions/partners";
import { formatAmount } from "@/lib/domain/money";
import { cn } from "@/lib/utils";
import { balanceText, reminderText } from "./labels";
import { ShareLink } from "./share-link";
import { suggestedWallet, WalletField, walletsFor, type WalletOption } from "./wallet-field";

type Choice = "sent" | "got" | "forHim" | "forMe" | "owesMe" | "iOwe";
const CHOICES: Record<Choice, { kind: "transfer" | "third_party" | "opening"; iPaid: boolean }> = {
  sent: { kind: "transfer", iPaid: true },
  got: { kind: "transfer", iPaid: false },
  forHim: { kind: "third_party", iPaid: true },
  forMe: { kind: "third_party", iPaid: false },
  owesMe: { kind: "opening", iPaid: true },
  iOwe: { kind: "opening", iPaid: false },
};

export function Declare({ partner, wallets, operators, pageUrl, showOpening }: {
  partner: { id: string; name: string; phone: string | null; balance: number; joined: boolean };
  wallets: WalletOption[];
  operators: string[];
  pageUrl: string;
  showOpening: boolean;
}) {
  const [choice, setChoice] = useState<Choice | null>(null);
  const n = partner.name;
  const main: { key: Choice; icon: LucideIcon; label: string; hint: string }[] = [
    { key: "sent", icon: ArrowUpRight, label: `J'ai envoyé à ${n}`, hint: "Espèces ou UV remis" },
    { key: "got", icon: ArrowDownLeft, label: `${n} m'a envoyé`, hint: "Espèces ou UV reçus" },
    { key: "forHim", icon: UserRoundPlus, label: `J'ai rechargé pour ${n}`, hint: "Une autre personne, en son nom" },
    { key: "forMe", icon: UserRoundCheck, label: `${n} a rechargé pour moi`, hint: "Une autre personne, en mon nom" },
  ];
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
        {main.map((c) => (
          <button key={c.key} type="button" onClick={() => setChoice(c.key)} className="panel flex min-w-0 flex-col gap-3 p-3.5 text-left transition-colors hover:bg-accent sm:p-4">
            <span className={cn("grid size-9 place-items-center rounded-lg", CHOICES[c.key].iPaid ? "bg-accent text-primary" : "bg-success-soft text-success")}>
              <c.icon className="size-5" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block text-sm leading-snug font-semibold break-words sm:text-[15px]">{c.label}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground sm:text-[13px]">{c.hint}</span>
            </span>
          </button>
        ))}
      </div>
      {showOpening && (
        <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
          Une somme était déjà due avant aujourd&apos;hui ?
          <button type="button" className="min-h-10 font-semibold text-primary hover:underline" onClick={() => setChoice("owesMe")}>{n} me devait</button>
          <button type="button" className="min-h-10 font-semibold text-primary hover:underline" onClick={() => setChoice("iOwe")}>Je devais à {n}</button>
        </p>
      )}
      <Dialog open={choice !== null} onOpenChange={(o) => !o && setChoice(null)}>
        <DialogContent className="max-h-[92dvh] gap-5 overflow-y-auto p-5 sm:max-w-lg">
          {choice && <Form key={choice} choice={choice} partner={partner} wallets={wallets} operators={operators} pageUrl={pageUrl} onClose={() => setChoice(null)} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Form({ choice, partner, wallets, operators, pageUrl, onClose }: { choice: Choice; partner: Parameters<typeof Declare>[0]["partner"]; wallets: WalletOption[]; operators: string[]; pageUrl: string; onClose: () => void }) {
  const router = useRouter();
  const { kind, iPaid } = CHOICES[choice];
  const n = partner.name;
  const [key] = useState(() => crypto.randomUUID());
  const [amount, setAmount] = useState<number | null>(null);
  const [channel, setChannel] = useState<"cash" | "uv">("uv");
  const [operator, setOperator] = useState(operators[0] ?? "");
  const [otherOp, setOtherOp] = useState("");
  const [wallet, setWallet] = useState<string | null>(null);
  const [sent, setSent] = useState<{ number: number; amount: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const op = operator === "" ? otherOp : operator;
  // Une recharge faite par l'associé n'entre dans aucune de mes caisses.
  const touchesMe = kind === "transfer" || (kind === "third_party" && iPaid);
  const options = walletsFor(wallets, channel, op || null);
  const chosen = wallet !== null && (wallet === "" || options.some((w) => w.id === wallet)) ? wallet : suggestedWallet(wallets, channel, op || null, iPaid ? (amount ?? 0) : 0);
  const after = partner.balance + (iPaid ? 1 : -1) * (amount ?? 0);
  const title = {
    sent: `J'ai envoyé à ${n}`, got: `${n} m'a envoyé`, forHim: `J'ai rechargé quelqu'un pour ${n}`, forMe: `${n} a rechargé quelqu'un pour moi`,
    owesMe: `${n} me devait déjà`, iOwe: `Je devais déjà à ${n}`,
  }[choice];

  if (sent)
    return (
      <>
        <DialogHeader>
          <CircleCheck className="size-10 text-success" aria-hidden />
          <DialogTitle className="text-lg font-bold">Déclaré : {formatAmount(sent.amount)}</DialogTitle>
          <DialogDescription>
            {partner.joined ? `Le solde changera quand ${n} aura confirmé. Un message peut accélérer la réponse.` : `${n} n'a pas encore rejoint le compte. La confirmation sera possible dès que votre invitation sera ouverte.`}
          </DialogDescription>
        </DialogHeader>
        {partner.joined && <ShareLink url={pageUrl} phone={partner.phone} message={reminderText({ amount: sent.amount, iPaid, number: sent.number }, pageUrl)} label={`Prévenir ${n}`} />}
        <Button variant="ghost" className="h-11" onClick={onClose}>Fermer</Button>
      </>
    );

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!amount) return void toast.error("Saisissez un montant");
        const fd = new FormData(e.currentTarget);
        const v = (k: string) => String(fd.get(k) ?? "");
        const at = v("occurredAt");
        setError(null);
        start(async () => {
          const r = await declareMovementAction(partner.id, {
            idempotencyKey: key,
            kind,
            iPaid,
            amount,
            channel: kind === "opening" ? null : channel,
            operator: op,
            beneficiaryName: v("beneficiaryName"),
            beneficiaryPhone: v("beneficiaryPhone"),
            externalRef: v("externalRef"),
            note: v("note"),
            occurredAt: at ? new Date(at).toISOString() : null,
            walletId: touchesMe ? chosen : null,
          });
          if (!r.ok) return setError(r.error);
          setSent({ number: r.number, amount });
          router.refresh();
        });
      }}
    >
      <DialogHeader>
        <DialogTitle className="pr-8 text-lg leading-snug font-bold">{title}</DialogTitle>
        <DialogDescription>{n} devra confirmer. D&apos;ici là, le solde ne change pas.</DialogDescription>
      </DialogHeader>

      <div className="space-y-1.5">
        <Label htmlFor="pm-amount">Montant</Label>
        <AmountInput id="pm-amount" big autoFocus value={amount} onChange={setAmount} />
      </div>

      {kind !== "opening" && (
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Moyen">
          {([["uv", "UV (électronique)", Smartphone], ["cash", "Espèces", Banknote]] as const).map(([k, label, Icon]) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={channel === k}
              onClick={() => setChannel(k)}
              className={cn("flex min-h-12 items-center justify-center gap-2 rounded-xl border px-2 text-sm font-semibold transition-colors", channel === k ? "border-primary bg-accent text-primary" : "bg-card hover:bg-muted")}
            >
              <Icon className="size-[18px]" aria-hidden /> {label}
            </button>
          ))}
        </div>
      )}
      {kind !== "opening" && channel === "uv" && (
        <div className="space-y-1.5">
          <Label htmlFor="pm-op">Opérateur</Label>
          <select id="pm-op" value={operator} onChange={(e) => setOperator(e.target.value)} className="field">
            {operators.map((o) => <option key={o}>{o}</option>)}
            <option value="">Autre…</option>
          </select>
          {operator === "" && <Input aria-label="Nom de l'opérateur" value={otherOp} onChange={(e) => setOtherOp(e.target.value)} placeholder="Nom de l'opérateur" maxLength={60} />}
        </div>
      )}
      {kind === "third_party" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="pm-bphone">Numéro rechargé</Label>
            <Input id="pm-bphone" name="beneficiaryPhone" type="tel" maxLength={40} autoComplete="off" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pm-bname">Nom de la personne</Label>
            <Input id="pm-bname" name="beneficiaryName" maxLength={80} autoComplete="off" />
          </div>
        </div>
      )}
      {touchesMe && <WalletField id="pm-wallet" incoming={!iPaid} options={options} value={chosen} onChange={setWallet} />}

      <details className="group rounded-xl border px-3.5">
        <summary className="flex min-h-11 items-center text-sm font-medium">Référence, note, date (facultatif)</summary>
        <div className="grid gap-3 pb-4 sm:grid-cols-2">
          {kind !== "opening" && <Input name="externalRef" aria-label="Référence du transfert" placeholder="Référence du transfert" maxLength={80} autoComplete="off" />}
          <input name="occurredAt" type="datetime-local" aria-label="Date, si différente de maintenant" className="field" />
          <Input name="note" aria-label="Note visible par vous deux" placeholder="Note visible par vous deux" maxLength={300} className="sm:col-span-2" autoComplete="off" />
        </div>
      </details>

      {!!amount && (
        <p className="rounded-xl bg-muted px-3.5 py-3 text-sm">
          Après confirmation : <strong className="amount">{balanceText(after, n)}{after !== 0 && ` ${formatAmount(Math.abs(after))}`}</strong>
        </p>
      )}
      {error && <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-3 text-sm font-medium text-danger">{error}</p>}
      <Button type="submit" className="h-12 w-full text-base" disabled={pending || !amount}>
        {pending ? "Enregistrement…" : "Déclarer"}
      </Button>
    </form>
  );
}
