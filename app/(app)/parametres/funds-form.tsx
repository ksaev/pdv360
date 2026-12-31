"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AmountInput } from "@/components/amount-input";
import { submitOperation } from "@/app/actions/operations";
import { formatAmount } from "@/lib/domain/money";
import { cn } from "@/lib/utils";

type W = { id: string; name: string; balance: number; scope: string; kind: string };
type Kind = "opening" | "transfer" | "adjustment";

export function FundsForm({
  wallets,
  correction,
}: {
  wallets: W[];
  correction: { id: string; reference: string; type: Kind; amount: number; walletId: string | null; counterWalletId: string | null; sign: 1 | -1; motive: string | null } | null;
}) {
  const router = useRouter();
  const [kind, setKind] = useState<Kind>(correction?.type ?? "opening");
  const [amount, setAmount] = useState<number | null>(correction?.amount ?? null);
  const [walletId, setWalletId] = useState(correction?.walletId ?? wallets[0]?.id ?? "");
  const [toId, setToId] = useState(correction?.counterWalletId ?? wallets[1]?.id ?? "");
  const [sign, setSign] = useState<1 | -1>(correction?.sign ?? 1);
  const [motive, setMotive] = useState(correction?.motive ?? "");
  const [idem, setIdem] = useState(() => crypto.randomUUID());
  const [pending, start] = useTransition();
  const [confirmLabel, setConfirmLabel] = useState<string | null>(null);
  const from = wallets.find((w) => w.id === walletId);
  const to = wallets.find((w) => w.id === toId);

  function submit(confirmed = false) {
    if (!amount) return void toast.error("Saisissez un montant");
    if (kind === "transfer" && walletId === toId) return void toast.error("Choisissez deux portefeuilles différents");
    if (kind === "adjustment" && motive.trim().length < 3) return void toast.error("Un ajustement exige un motif");
    const label =
      kind === "opening"
        ? `Solde d'ouverture de ${formatAmount(amount)} sur « ${from?.name} »`
        : kind === "transfer"
          ? `Transfert de ${formatAmount(amount)} : « ${from?.name} » → « ${to?.name} »`
          : `Ajustement ${sign > 0 ? "+" : "−"}${formatAmount(amount)} sur « ${from?.name} »`;
    if (!confirmed) return void setConfirmLabel(label);
    setConfirmLabel(null);
    const fd = new FormData();
    fd.set(
      "payload",
      JSON.stringify({
        idempotencyKey: idem,
        type: kind,
        amount,
        walletId,
        counterWalletId: kind === "transfer" ? toId : null,
        sign: kind === "transfer" ? undefined : sign,
        motive,
        replacesId: correction?.id ?? null,
        issueReceipt: false,
      }),
    );
    start(async () => {
      const r = await submitOperation(fd);
      if (!r.ok) return void toast.error(r.error);
      toast.success(`Enregistré : ${r.reference}`);
      setAmount(null);
      setMotive("");
      setIdem(crypto.randomUUID());
      if (correction) router.replace("/caisses#fonds");
      router.refresh();
    });
  }

  const sel = "field h-12";
  return (
    <div className="space-y-3">
      {correction && (
        <div className="rounded-xl bg-warning-soft px-4 py-2 text-sm ring-1 ring-warning/20">
          Correction de <strong>{correction.reference}</strong> (annulée).
        </div>
      )}
      <div className="flex w-full rounded-xl bg-muted p-1 sm:w-fit">
        {(
          [
            ["opening", "Ouverture"],
            ["transfer", "Transfert"],
            ["adjustment", "Ajustement"],
          ] as const
        ).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setKind(k)} className={cn("min-h-10 flex-1 rounded-lg px-2 text-sm font-medium text-muted-foreground sm:px-4 sm:whitespace-nowrap", kind === k && "bg-card font-semibold text-foreground shadow-sm")}>
            {l}
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="space-y-1">
          <Label>{kind === "transfer" ? "Depuis" : "Portefeuille"}</Label>
          <select value={walletId} onChange={(e) => setWalletId(e.target.value)} className={sel}>
            {wallets.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} ({formatAmount(w.balance)})
              </option>
            ))}
          </select>
        </div>
        {kind === "transfer" ? (
          <div className="space-y-1">
            <Label>Vers</Label>
            <select value={toId} onChange={(e) => setToId(e.target.value)} className={sel}>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({formatAmount(w.balance)})
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="space-y-1">
            <Label>Sens</Label>
            <select value={sign} onChange={(e) => setSign(Number(e.target.value) as 1 | -1)} className={sel}>
              <option value={1}>{kind === "opening" ? "Solde positif" : "Excédent (+)"}</option>
              <option value={-1}>{kind === "opening" ? "Solde négatif (dette)" : "Manquant (−)"}</option>
            </select>
          </div>
        )}
        <div className="space-y-1">
          <Label>Montant</Label>
          <AmountInput value={amount} onChange={setAmount} />
        </div>
        <div className="space-y-1">
          <Label>Motif {kind === "adjustment" ? "(obligatoire)" : ""}</Label>
          <Input value={motive} onChange={(e) => setMotive(e.target.value)} className="h-12" placeholder={kind === "transfer" ? "Ex. achat de float" : ""} />
        </div>
      </div>
      {kind === "transfer" && from && to && from.scope !== to.scope && (
        <p className="text-xs text-warning">Transfert entre PDV et personnel : il est tracé comme mouvement interne (ni revenu ni dépense).</p>
      )}
      {confirmLabel ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-accent p-3 ">
          <span className="text-sm">
            Confirmer : <strong>{confirmLabel}</strong> ?
          </span>
          <Button onClick={() => submit(true)} disabled={pending} className="h-11">
            Confirmer
          </Button>
          <Button variant="ghost" onClick={() => setConfirmLabel(null)} className="h-11">
            Modifier
          </Button>
        </div>
      ) : (
        <Button onClick={() => submit()} disabled={pending} className="h-12 w-full px-6 sm:w-auto">
          Enregistrer
        </Button>
      )}
    </div>
  );
}
