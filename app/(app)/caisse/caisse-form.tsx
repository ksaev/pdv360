"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { HandCoins, Banknote, ShoppingCart, HandHeart, Undo2, Send, Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AmountInput, QuickAmounts } from "@/components/amount-input";
import { ConfirmOperation, SuccessPanel, type RecapLine, type SignatureInput } from "@/components/confirm-operation";
import { submitOperation } from "@/app/actions/operations";
import { formatAmount } from "@/lib/domain/money";
import { toLocalInput } from "@/lib/format";
import { cn } from "@/lib/utils";

export type PersoType = "received" | "given" | "expense" | "advance" | "repayment" | "transfer_for_other";
type WalletLite = { id: string; name: string; balance: number; kind: string };
type Person = { id: string; name: string; phone: string | null };
type Commitment = { id: string; person_id: string; person_name: string; direction: "receivable" | "payable"; principal: number; remaining: number; label: string | null; origin_reference: string };

const TYPES: { key: PersoType; label: string; icon: typeof HandCoins; hint: string; sig: boolean }[] = [
  { key: "received", label: "Argent reçu", icon: HandCoins, hint: "Quelqu'un vous remet de l'argent", sig: true },
  { key: "given", label: "Argent remis", icon: Banknote, hint: "Vous remettez de l'argent", sig: true },
  { key: "expense", label: "Dépense", icon: ShoppingCart, hint: "Achat, facture, frais…", sig: false },
  { key: "advance", label: "Avance", icon: HandHeart, hint: "Prêt à récupérer", sig: true },
  { key: "repayment", label: "Remboursement", icon: Undo2, hint: "Lié à une avance ou une dette", sig: true },
  { key: "transfer_for_other", label: "Transfert pour autrui", icon: Send, hint: "Envoi pour le compte d'un tiers", sig: true },
];

const EXPENSE_CATEGORIES = ["Alimentation", "Transport", "Loyer", "Factures", "Santé", "Famille", "Communication", "Fournitures", "Autre"];

export type CaisseDefaults = {
  type?: PersoType;
  amount?: number;
  walletId?: string;
  personId?: string;
  commitmentId?: string;
  category?: string;
  motive?: string;
  notes?: string;
  createCommitment?: boolean;
  replacesId?: string;
  replacesRef?: string;
};

export function CaisseForm({
  wallets,
  persons,
  commitments,
  defaults,
}: {
  wallets: WalletLite[];
  persons: Person[];
  commitments: Commitment[];
  defaults: CaisseDefaults;
}) {
  const router = useRouter();
  const [type, setType] = useState<PersoType>(defaults.type ?? "received");
  const [amount, setAmount] = useState<number | null>(defaults.amount ?? null);
  const [walletId, setWalletId] = useState(defaults.walletId ?? wallets.find((w) => w.kind === "cash")?.id ?? wallets[0]?.id ?? "");
  const [personId, setPersonId] = useState(defaults.personId ?? "");
  const [newPerson, setNewPerson] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [commitmentId, setCommitmentId] = useState(defaults.commitmentId ?? "");
  const [category, setCategory] = useState(defaults.category ?? "");
  const [motive, setMotive] = useState(defaults.motive ?? "");
  const [notes, setNotes] = useState(defaults.notes ?? "");
  const [isDebt, setIsDebt] = useState(defaults.createCommitment ?? false);
  const [dueDate, setDueDate] = useState("");
  const [occurredAt, setOccurredAt] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [idem, setIdem] = useState(() => crypto.randomUUID());
  const [done, setDone] = useState<{ id: string; reference: string; receiptId: string | null; duplicate: boolean } | null>(null);
  const [isPending, startTransition] = useTransition();

  const meta = TYPES.find((t) => t.key === type)!;
  const wallet = wallets.find((w) => w.id === walletId);
  const commitment = commitments.find((c) => c.id === commitmentId);
  const person = persons.find((p) => p.id === personId);
  const personLabel = person?.name ?? (newPerson.trim() || null);
  const needsPerson = type === "advance" || (type === "received" && isDebt) || (type === "transfer_for_other" && isDebt);
  const inflow = type === "received" || (type === "repayment" && commitment?.direction === "receivable");

  const openCommitments = useMemo(() => commitments.filter((c) => c.remaining > 0), [commitments]);

  function reset() {
    setAmount(null);
    setPersonId("");
    setNewPerson("");
    setNewPhone("");
    setCommitmentId("");
    setCategory("");
    setMotive("");
    setNotes("");
    setIsDebt(false);
    setDueDate("");
    setOccurredAt("");
    setFile(null);
    setIdem(crypto.randomUUID());
    setDone(null);
    if (defaults.replacesId) router.replace("/caisse");
  }

  function validate(): string | null {
    if (!amount || amount <= 0) return "Saisissez un montant";
    if (!wallet) return "Choisissez un portefeuille";
    if (type === "repayment") {
      if (!commitment) return "Choisissez l'engagement remboursé";
      if (amount > commitment.remaining) return `Le montant dépasse le solde restant (${formatAmount(commitment.remaining)})`;
    }
    if (needsPerson && !personId && !newPerson.trim()) return "Indiquez la personne concernée";
    if (type === "expense" && !category) return "Choisissez une catégorie";
    if (file && file.size > 5 * 1024 * 1024) return "Justificatif trop volumineux (5 Mo max)";
    if (!inflow && wallet && amount > wallet.balance) return `Solde insuffisant sur « ${wallet.name} » (${formatAmount(wallet.balance)})`;
    return null;
  }

  function submit(sig: SignatureInput | null, issueReceipt: boolean) {
    const fd = new FormData();
    fd.set(
      "payload",
      JSON.stringify({
        idempotencyKey: idem,
        type,
        amount,
        walletId,
        personId: type === "repayment" ? null : personId || null,
        newPersonName: type === "repayment" || personId ? null : newPerson.trim() || null,
        newPersonPhone: newPhone.trim() || null,
        commitmentId: type === "repayment" ? commitmentId : null,
        createCommitment:
          type === "received" && isDebt ? "payable" : type === "transfer_for_other" && isDebt ? "receivable" : null,
        dueDate: dueDate || null,
        category: category || null,
        motive,
        notes,
        occurredAt: occurredAt ? new Date(occurredAt).toISOString() : null,
        replacesId: defaults.replacesId ?? null,
        issueReceipt,
      }),
    );
    if (sig) fd.set("signature", JSON.stringify(sig));
    if (file) fd.set("attachment", file);
    startTransition(async () => {
      const r = await submitOperation(fd);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setConfirming(false);
      setDone(r);
      toast.success(`Enregistrée : ${r.reference}`);
      router.refresh();
    });
  }

  if (done) return <SuccessPanel {...done} onNew={reset} />;

  const signedAmount = amount ?? 0;
  const recap: RecapLine[] = [
    { label: "Opération", value: meta.label },
    { label: "Montant", value: formatAmount(signedAmount), tone: "strong" },
    { label: "Portefeuille", value: wallet?.name ?? "—" },
  ];
  const who = type === "repayment" ? commitment?.person_name : personLabel;
  if (who) recap.push({ label: "Personne", value: who });
  if (type === "repayment" && commitment) {
    recap.push({ label: commitment.direction === "receivable" ? "Elle vous devait" : "Vous deviez", value: formatAmount(commitment.remaining) });
    recap.push({ label: "Reste après remboursement", value: formatAmount(commitment.remaining - signedAmount), tone: "strong" });
  }
  if (type === "advance" || isDebt) recap.push({ label: "Engagement créé", value: type === "received" ? "À rembourser" : "À récupérer" });
  if (category) recap.push({ label: "Catégorie", value: category });
  if (motive) recap.push({ label: "Motif", value: motive });
  if (file) recap.push({ label: "Justificatif", value: file.name, tone: "muted" });
  const flows: RecapLine[] = wallet
    ? [{ label: wallet.name, value: `${inflow ? "+" : "−"}${formatAmount(signedAmount)}`, tone: inflow ? "positive" : "negative" }]
    : [];

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_25rem]">
      <div className="panel space-y-5 p-4 sm:p-6">
      {defaults.replacesId && (
        <div className="rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning ring-1 ring-warning/20">
          Correction de l&apos;opération annulée <strong>{defaults.replacesRef}</strong>.
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:max-xl:grid-cols-2">
        {TYPES.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => {
              setType(t.key);
              setIsDebt(false);
            }}
            className={cn(
              "flex min-w-0 items-center gap-2 rounded-xl bg-card p-3 text-left max-sm:flex-col max-sm:items-start sm:gap-3 lg:max-xl:flex-col lg:max-xl:items-start lg:max-xl:gap-1.5 ring-1 ring-border transition-colors hover:bg-muted",
              type === t.key && "bg-accent ring-2 ring-primary hover:bg-accent",
            )}
          >
            <t.icon className="size-5 shrink-0 text-primary" />
            <div className="min-w-0">
              <div className="text-sm leading-tight font-semibold sm:text-base">{t.label}</div>
              <div className={"text-xs text-pretty text-muted-foreground max-sm:hidden"}>{t.hint}</div>
            </div>
          </button>
        ))}
      </div>

      {type === "repayment" && (
        <div className="space-y-2">
          <Label>Engagement remboursé</Label>
          {openCommitments.length === 0 ? (
            <p className="rounded-xl bg-card p-4 text-sm text-muted-foreground ring-1 ring-border">Aucun engagement en cours.</p>
          ) : (
            <div className="grid gap-2">
              {openCommitments.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setCommitmentId(c.id);
                    setAmount(c.remaining);
                  }}
                  className={cn("flex items-center justify-between rounded-xl bg-card px-4 py-3 text-left ring-1 ring-border", commitmentId === c.id && "bg-accent ring-2 ring-primary")}
                >
                  <div>
                    <div className="font-semibold">{c.person_name}</div>
                    <div className="text-xs text-muted-foreground">
                      {c.direction === "receivable" ? "Vous doit" : "Vous lui devez"} · {c.origin_reference}
                      {c.label ? ` · ${c.label}` : ""}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className={cn("amount font-bold", c.direction === "receivable" ? "text-success" : "text-danger")}>{formatAmount(c.remaining)}</div>
                    <div className="amount text-[11px] text-muted-foreground">sur {formatAmount(c.principal)}</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="amount">Montant</Label>
        <AmountInput id="amount" big value={amount} onChange={setAmount} />
        <QuickAmounts onPick={setAmount} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="wallet">Caisse ou compte</Label>
          <select id="wallet" value={walletId} onChange={(e) => setWalletId(e.target.value)} className="field h-12">
            {wallets.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} — {formatAmount(w.balance)}
              </option>
            ))}
          </select>
        </div>

        {type !== "repayment" && (
          <div className="space-y-1.5">
            <Label htmlFor="person">Personne {needsPerson ? "" : "(facultatif)"}</Label>
            <select
              id="person"
              value={personId}
              onChange={(e) => setPersonId(e.target.value)}
              className="field h-12"
            >
              <option value="">— Nouvelle personne / aucune —</option>
              {persons.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.phone ? ` (${p.phone})` : ""}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {type !== "repayment" && !personId && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Input value={newPerson} onChange={(e) => setNewPerson(e.target.value)} placeholder="Nom d'une nouvelle personne" className="h-12 text-base" />
          <Input value={newPhone} onChange={(e) => setNewPhone(e.target.value)} placeholder="Téléphone (facultatif)" inputMode="tel" className="h-12 text-base" />
        </div>
      )}

      {(type === "received" || type === "transfer_for_other") && (
        <label className="flex items-center gap-3 rounded-xl bg-card p-3 ring-1 ring-border">
          <input type="checkbox" checked={isDebt} onChange={(e) => setIsDebt(e.target.checked)} className="size-5 accent-[#1d4ed8]" />
          <span className="text-sm">
            {type === "received" ? (
              <>
                <strong>C&apos;est un prêt</strong> : somme à rembourser à cette personne
              </>
            ) : (
              <>
                <strong>À récupérer</strong> : la personne doit vous rembourser ce transfert
              </>
            )}
          </span>
        </label>
      )}

      {(type === "advance" || isDebt) && (
        <div className="space-y-1.5 sm:w-1/2">
          <Label htmlFor="due">Échéance (facultatif)</Label>
          <Input id="due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="h-11" />
        </div>
      )}

      {type === "expense" && (
        <div className="space-y-2">
          <Label>Catégorie</Label>
          <div className="flex flex-wrap gap-2">
            {EXPENSE_CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c)}
                className={cn("rounded-full bg-card px-3.5 py-1.5 text-sm ring-1 ring-border", category === c && "bg-primary text-white ring-primary")}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="motive">Motif</Label>
          <Input id="motive" value={motive} onChange={(e) => setMotive(e.target.value)} placeholder="Ex. frais de scolarité" className="h-12 text-base" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="when">Date et heure (vide = maintenant)</Label>
          <Input id="when" type="datetime-local" max={toLocalInput()} value={occurredAt} onChange={(e) => setOccurredAt(e.target.value)} className="h-12" />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="file" className="flex items-center gap-1.5">
          <Paperclip className="size-4" /> Justificatif (photo ou PDF, facultatif)
        </Label>
        <input
          id="file"
          type="file"
          accept="image/png,image/jpeg,image/webp,application/pdf"
          capture="environment"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-accent file:px-3 file:py-2 file:font-medium"
        />
      </div>

      </div>

      <aside className="panel space-y-4 p-4 sm:p-5 lg:sticky lg:top-6">
        <div>
          <h2 className="text-[15px] font-semibold">Récapitulatif</h2>
          <p className="text-[13px] text-muted-foreground">{meta.label}{who ? ` · ${who}` : ""}</p>
        </div>
        <dl className="space-y-2 text-[15px]">
          {wallet && (
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-muted-foreground">Solde actuel</dt>
              <dd className="amount font-semibold">{formatAmount(wallet.balance)}</dd>
            </div>
          )}
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-muted-foreground">{inflow ? "Entrée" : "Sortie"}</dt>
            <dd className={cn("amount font-semibold", signedAmount > 0 && (inflow ? "text-success" : "text-danger"))}>{signedAmount > 0 ? (inflow ? "+" : "−") : ""}{formatAmount(signedAmount)}</dd>
          </div>
          {wallet && (
            <div className="flex items-baseline justify-between gap-3 border-t pt-3">
              <dt className="font-semibold">Solde après</dt>
              <dd className="amount text-2xl font-bold">{formatAmount(wallet.balance + (inflow ? signedAmount : -signedAmount))}</dd>
            </div>
          )}
        </dl>
      <Button
        className="h-14 w-full text-base font-bold"
        onClick={() => {
          const err = validate();
          if (err) return toast.error(err);
          setConfirming(true);
        }}
      >
        Vérifier et valider
      </Button>
      </aside>

      {confirming && (
        <ConfirmOperation
          title={meta.label}
          typeLabel={meta.label}
          amountLabel={formatAmount(signedAmount)}
          dateLabel={occurredAt ? new Date(occurredAt).toLocaleString("fr-FR") : new Date().toLocaleString("fr-FR")}
          lines={recap}
          flows={flows}
          signatureSuggested={meta.sig}
          defaultSigner={who ?? ""}
          pending={isPending}
          onCancel={() => setConfirming(false)}
          onConfirm={submit}
        />
      )}
    </div>
  );
}
