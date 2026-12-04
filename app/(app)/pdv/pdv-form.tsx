"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowDownToLine, ArrowUpFromLine, Coins, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AmountInput, QuickAmounts } from "@/components/amount-input";
import { ConfirmOperation, SuccessPanel, type RecapLine, type SignatureInput } from "@/components/confirm-operation";
import { submitOperation } from "@/app/actions/operations";
import { computeTariff, describeRule, type TariffRule } from "@/lib/domain/tariffs";
import { formatAmount } from "@/lib/domain/money";
import { toLocalInput } from "@/lib/format";
import { cn } from "@/lib/utils";

type Service = { id: string; name: string; color: string; commission_settlement: "instant" | "periodic" };
type WalletLite = { id: string; name: string; balance: number; service_id: string | null; kind: string };
type Op = "deposit" | "withdrawal" | "commission_payout";

export type PdvDefaults = {
  op?: Op;
  serviceId?: string;
  amount?: number;
  fee?: number;
  commission?: number;
  externalRef?: string;
  customerName?: string;
  customerPhone?: string;
  notes?: string;
  replacesId?: string;
  replacesRef?: string;
};

const key = () => crypto.randomUUID();

export function PdvForm({
  services,
  wallets,
  cashWallets,
  rules,
  pending: pendingCommissions,
  defaults,
}: {
  services: Service[];
  wallets: WalletLite[];
  cashWallets: WalletLite[];
  rules: TariffRule[];
  pending: Record<string, number>;
  defaults: PdvDefaults;
}) {
  const router = useRouter();
  const [op, setOp] = useState<Op>(defaults.op ?? "deposit");
  const [serviceId, setServiceId] = useState(defaults.serviceId ?? services[0]?.id ?? "");
  const [amount, setAmount] = useState<number | null>(defaults.amount ?? null);
  const [feeOverride, setFeeOverride] = useState<number | null>(defaults.fee ?? null);
  const [commissionOverride, setCommissionOverride] = useState<number | null>(defaults.commission ?? null);
  const [externalRef, setExternalRef] = useState(defaults.externalRef ?? "");
  const [customerName, setCustomerName] = useState(defaults.customerName ?? "");
  const [customerPhone, setCustomerPhone] = useState(defaults.customerPhone ?? "");
  const [notes, setNotes] = useState(defaults.notes ?? "");
  const [cashWalletId, setCashWalletId] = useState(cashWallets[0]?.id ?? "");
  const [occurredAt, setOccurredAt] = useState("");
  const [more, setMore] = useState(Boolean(defaults.notes || defaults.replacesId));
  const [confirming, setConfirming] = useState(false);
  const [idem, setIdem] = useState(key);
  const [done, setDone] = useState<{ id: string; reference: string; receiptId: string | null; duplicate: boolean } | null>(null);
  const [isPending, startTransition] = useTransition();

  const service = services.find((s) => s.id === serviceId);
  const float = wallets.find((w) => w.service_id === serviceId);
  const cash = cashWallets.find((w) => w.id === cashWalletId);
  const tariff = useMemo(
    () => (amount && service && op !== "commission_payout" ? computeTariff(rules, service.id, op, amount) : null),
    [amount, service, op, rules],
  );
  const fee = op === "commission_payout" ? 0 : (feeOverride ?? tariff?.fee ?? 0);
  const commission = op === "commission_payout" ? 0 : (commissionOverride ?? tariff?.commission ?? 0);
  const commissionCredited = service?.commission_settlement === "instant";
  const cashFlow = !amount ? 0 : op === "deposit" ? amount + fee : op === "withdrawal" ? -(amount - fee) : 0;
  const floatFlow = !amount
    ? 0
    : op === "deposit"
      ? -amount + (commissionCredited ? commission : 0)
      : op === "withdrawal"
        ? amount + (commissionCredited ? commission : 0)
        : amount;

  function reset() {
    setAmount(null);
    setFeeOverride(null);
    setCommissionOverride(null);
    setExternalRef("");
    setCustomerName("");
    setCustomerPhone("");
    setNotes("");
    setOccurredAt("");
    setIdem(key());
    setDone(null);
    if (defaults.replacesId) router.replace("/pdv");
  }

  function validate(): string | null {
    if (!service) return "Choisissez un service";
    if (!amount || amount <= 0) return "Saisissez un montant";
    if (op === "withdrawal" && fee >= amount) return "Les frais ne peuvent pas atteindre le montant";
    if (!cash && op !== "commission_payout") return "Aucune caisse espèces PDV";
    return null;
  }

  function submit(sig: SignatureInput | null, issueReceipt: boolean) {
    const fd = new FormData();
    fd.set(
      "payload",
      JSON.stringify({
        idempotencyKey: idem,
        type: op,
        amount,
        fee,
        commission,
        serviceId,
        walletId: op === "commission_payout" ? null : cashWalletId,
        externalRef,
        customerName,
        customerPhone,
        notes,
        occurredAt: occurredAt ? new Date(occurredAt).toISOString() : null,
        replacesId: defaults.replacesId ?? null,
        issueReceipt,
      }),
    );
    if (sig) fd.set("signature", JSON.stringify(sig));
    startTransition(async () => {
      const r = await submitOperation(fd);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setConfirming(false);
      setDone(r);
      toast.success(r.duplicate ? "Déjà enregistrée" : `Enregistrée : ${r.reference}`);
      router.refresh();
    });
  }

  if (done) return <SuccessPanel {...done} onNew={reset} />;

  const typeLabel = op === "deposit" ? "Dépôt" : op === "withdrawal" ? "Retrait" : "Versement de commissions";
  const recap: RecapLine[] = [
    { label: "Opération", value: `${typeLabel} · ${service?.name ?? ""}` },
    { label: op === "deposit" ? "Montant du dépôt" : op === "withdrawal" ? "Montant du retrait" : "Montant reçu", value: formatAmount(amount ?? 0), tone: "strong" },
  ];
  if (op === "deposit") {
    recap.push({ label: "Frais client", value: formatAmount(fee) });
    recap.push({ label: "Total à encaisser", value: formatAmount(cashFlow), tone: "strong" });
  }
  if (op === "withdrawal") {
    recap.push({ label: "Frais retenus", value: formatAmount(fee) });
    recap.push({ label: "Espèces à remettre", value: formatAmount(-cashFlow), tone: "strong" });
  }
  if (op !== "commission_payout")
    recap.push({ label: `Commission ${commissionCredited ? "(créditée)" : "(à percevoir)"}`, value: formatAmount(commission), tone: "muted" });
  if (externalRef) recap.push({ label: "Réf. opérateur", value: externalRef });
  if (customerName || customerPhone) recap.push({ label: "Client", value: [customerName, customerPhone].filter(Boolean).join(" · ") });
  const flows: RecapLine[] = [];
  if (op !== "commission_payout" && cash)
    flows.push({ label: cash.name, value: `${cashFlow >= 0 ? "+" : ""}${formatAmount(cashFlow)}`, tone: cashFlow >= 0 ? "positive" : "negative" });
  if (float) flows.push({ label: float.name, value: `${floatFlow >= 0 ? "+" : ""}${formatAmount(floatFlow)}`, tone: floatFlow >= 0 ? "positive" : "negative" });

  return (
    <div className="space-y-5">
      {defaults.replacesId && (
        <div className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          Correction de l&apos;opération annulée <strong>{defaults.replacesRef}</strong>. La nouvelle opération y sera liée.
        </div>
      )}
      {/* Type */}
      <div className="grid grid-cols-2 gap-3">
        {(
          [
            ["deposit", "Dépôt", ArrowDownToLine],
            ["withdrawal", "Retrait", ArrowUpFromLine],
          ] as const
        ).map(([k, label, Icon]) => (
          <button
            key={k}
            type="button"
            onClick={() => setOp(k)}
            className={cn(
              "flex h-16 items-center justify-center gap-2 rounded-2xl text-lg font-bold ring-1 ring-border transition-colors",
              op === k ? (k === "deposit" ? "bg-primary text-white ring-primary" : "bg-navy text-white ring-navy") : "bg-white text-navy",
            )}
          >
            <Icon className="size-6" /> {label}
          </button>
        ))}
      </div>

      {/* Service */}
      <div className="space-y-2">
        <Label>Service</Label>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {services.map((s) => {
            const w = wallets.find((x) => x.service_id === s.id);
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setServiceId(s.id)}
                className={cn(
                  "rounded-xl bg-white px-3 py-2.5 text-left ring-1 ring-border transition-shadow",
                  serviceId === s.id && "ring-3 ring-primary",
                )}
              >
                <div className="flex items-center gap-2 font-semibold">
                  <span className="size-3 rounded-full" style={{ background: s.color }} />
                  {s.name}
                </div>
                {w && <div className="amount text-xs text-muted-foreground">Solde {formatAmount(w.balance)}</div>}
              </button>
            );
          })}
        </div>
        {services.length === 0 && <p className="text-sm text-muted-foreground">Aucun service actif. Ajoutez-en dans Paramètres.</p>}
      </div>

      {/* Montant */}
      <div className="space-y-2">
        <Label htmlFor="amount">{op === "deposit" ? "Montant du dépôt (crédité au client)" : op === "withdrawal" ? "Montant demandé" : "Montant versé par l'opérateur"}</Label>
        <AmountInput id="amount" big value={amount} onChange={setAmount} autoFocus />
        <QuickAmounts onPick={(v) => setAmount(v)} />
      </div>

      {op !== "commission_payout" && (
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="fee">
              Frais client {tariff?.feeRule && <span className="text-muted-foreground">(grille : {describeRule(tariff.feeRule)})</span>}
            </Label>
            <AmountInput id="fee" value={fee} onChange={(v) => setFeeOverride(v ?? 0)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="commission">
              Commission {tariff?.commissionRule && <span className="text-muted-foreground">({describeRule(tariff.commissionRule)})</span>}
            </Label>
            <AmountInput id="commission" value={commission} onChange={(v) => setCommissionOverride(v ?? 0)} />
          </div>
        </div>
      )}

      {/* Résumé instantané */}
      {amount ? (
        <div className="rounded-2xl bg-navy p-4 text-white">
          {op === "deposit" && (
            <Row label="Total à encaisser en espèces" value={formatAmount(cashFlow)} big />
          )}
          {op === "withdrawal" && <Row label="Espèces à remettre au client" value={formatAmount(-cashFlow)} big />}
          {op === "commission_payout" && <Row label="Crédit sur le portefeuille" value={formatAmount(amount)} big />}
          {op !== "commission_payout" && (
            <Row label="Revenu de l'opération (frais + commission)" value={formatAmount(fee + commission)} />
          )}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="ref">Référence de transaction</Label>
          <Input id="ref" value={externalRef} onChange={(e) => setExternalRef(e.target.value)} placeholder="ID opérateur" className="h-12 text-base" />
        </div>
        {op !== "commission_payout" && (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="cname">Nom du client (facultatif)</Label>
              <Input id="cname" value={customerName} onChange={(e) => setCustomerName(e.target.value)} className="h-12 text-base" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cphone">Téléphone (facultatif)</Label>
              <Input id="cphone" inputMode="tel" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} className="h-12 text-base" />
            </div>
          </>
        )}
      </div>

      <button type="button" onClick={() => setMore((m) => !m)} className="flex items-center gap-1 text-sm font-medium text-primary">
        <ChevronDown className={cn("size-4 transition-transform", more && "rotate-180")} /> Plus d&apos;options
      </button>
      {more && (
        <div className="grid gap-3 rounded-2xl bg-white p-4 ring-1 ring-border sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="when">Date et heure (vide = maintenant)</Label>
            <Input id="when" type="datetime-local" max={toLocalInput()} value={occurredAt} onChange={(e) => setOccurredAt(e.target.value)} className="h-11" />
          </div>
          {cashWallets.length > 1 && (
            <div className="space-y-1.5">
              <Label htmlFor="cash">Caisse espèces</Label>
              <select id="cash" value={cashWalletId} onChange={(e) => setCashWalletId(e.target.value)} className="h-11 w-full rounded-lg border bg-white px-3">
                {cashWallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({formatAmount(w.balance)})
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="notes">Observations</Label>
            <Input id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} className="h-11" />
          </div>
          <div className="sm:col-span-2">
            <button
              type="button"
              onClick={() => setOp(op === "commission_payout" ? "deposit" : "commission_payout")}
              className="inline-flex items-center gap-2 text-sm font-medium text-navy underline"
            >
              <Coins className="size-4" />
              {op === "commission_payout" ? "Revenir aux dépôts / retraits" : "Enregistrer un versement de commissions de l'opérateur"}
            </button>
            {op === "commission_payout" && service && (
              <p className="mt-1 text-xs text-muted-foreground">
                Commissions à percevoir pour {service.name} : {formatAmount(pendingCommissions[service.id] ?? 0)}. Ce versement n&apos;est pas un nouveau
                revenu (déjà compté à l&apos;opération).
              </p>
            )}
          </div>
        </div>
      )}

      <Button
        className="h-16 w-full text-lg font-bold"
        onClick={() => {
          const err = validate();
          if (err) return toast.error(err);
          setConfirming(true);
        }}
      >
        Valider {typeLabel.toLowerCase()}
      </Button>

      {confirming && (
        <ConfirmOperation
          title={`${typeLabel} · ${service?.name ?? ""}`}
          typeLabel={typeLabel}
          amountLabel={formatAmount(amount ?? 0)}
          dateLabel={occurredAt ? new Date(occurredAt).toLocaleString("fr-FR") : new Date().toLocaleString("fr-FR")}
          lines={recap}
          flows={flows}
          signatureSuggested={false}
          defaultSigner={customerName}
          pending={isPending}
          onCancel={() => setConfirming(false)}
          onConfirm={submit}
        />
      )}
    </div>
  );
}

function Row({ label, value, big }: { label: string; value: string; big?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-0.5">
      <span className={cn("text-blue-100", big ? "text-sm" : "text-xs")}>{label}</span>
      <span className={cn("amount font-bold", big ? "text-3xl" : "text-base text-blue-100")}>{value}</span>
    </div>
  );
}
