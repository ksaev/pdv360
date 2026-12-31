"use client";
// PDV Express : dépôt / retrait en quelques gestes, en ligne comme hors connexion.
// Chaque saisie passe par la file locale (identifiant généré sur l'appareil) puis est envoyée :
// aucun doublon possible, et rien n'est perdu si le réseau tombe pendant l'envoi.
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, ChevronDown, CheckCircle2, CloudOff, Loader2, Printer, Plus, ReceiptText, AlertTriangle, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { AmountInput, QuickAmounts } from "@/components/amount-input";
import { OutboxList } from "@/components/offline/outbox-list";
import { ReceiptView } from "@/components/receipt/receipt-view";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { computeTariff } from "@/lib/domain/tariffs";
import { formatAmount } from "@/lib/domain/money";
import { enqueue, listOutbox, loadReferentials, readRecord, syncNow, useSyncState, type OperationSummary, type Referentials } from "@/lib/offline/sync";
import type { OutboxRecord } from "@/lib/offline/store";
import { localDb } from "@/lib/offline/store";
import { printReceipt } from "@/lib/receipts/client-export";
import { defaultConfig, type ReceiptSnapshot } from "@/lib/receipts/types";
import { cn } from "@/lib/utils";

type Op = "deposit" | "withdrawal";

function provisionalSnapshot(ref: Referentials, rec: OutboxRecord, s: OperationSummary): ReceiptSnapshot {
  const tpl = ref.templates[s.type];
  const config = tpl?.config ?? defaultConfig(s.type, ref.org.businessName);
  return {
    v: 2,
    number: `PROV-${rec.clientId.slice(-8).toUpperCase()}`,
    issuedAt: rec.createdAt,
    format: tpl?.format ?? "58mm",
    kind: s.type,
    template: { id: null, name: "Reçu provisoire", version: null },
    config: { ...config, showFingerprint: false },
    operation: {
      reference: `En attente (${rec.clientId.slice(-8).toUpperCase()})`,
      externalRef: s.externalRef,
      type: s.type,
      typeLabel: s.type === "deposit" ? "Dépôt" : "Retrait",
      status: "validated",
      occurredAt: rec.createdAt,
      amount: s.amount,
      fee: s.fee,
      commission: s.commission,
      cashAmount: s.cashAmount,
      serviceName: s.serviceName,
      walletName: null,
      counterWalletName: `Puce ${s.serviceName}`,
      customerName: s.customerName,
      customerPhone: s.customerPhone,
      personName: null,
      motive: null,
      category: null,
      notes: null,
      posName: s.posName,
      origin: rec.offline ? "offline" : "online",
      commitment: null,
    },
    signatures: [],
    verify: null,
    provisional: true,
  };
}

export function ExpressClient() {
  const sync = useSyncState();
  const [ref, setRef] = useState<Referentials | null>(null);
  const [refAt, setRefAt] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [op, setOp] = useState<Op>("deposit");
  const [serviceId, setServiceId] = useState("");
  const [amount, setAmount] = useState<number | null>(null);
  const [more, setMore] = useState(false);
  const [externalRef, setExternalRef] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<{ rec: OutboxRecord; summary: OperationSummary } | null>(null);
  const [localPending, setLocalPending] = useState<OperationSummary[]>([]);

  // Référentiels : lus depuis l'appareil (chiffrés), rafraîchis à chaque synchronisation.
  useEffect(() => {
    let alive = true;
    void loadReferentials().then((r) => {
      if (!alive) return;
      if (r) {
        setRef(r.value);
        setRefAt(r.updatedAt);
      }
      setLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, [sync.lastSync, sync.scope]);

  // Opérations locales non encore acceptées par le serveur : prises en compte dans l'estimation des soldes.
  useEffect(() => {
    void listOutbox(200).then(async (rows) => {
      const pend = rows.filter((r) => r.kind === "operation" && (r.status === "pending" || r.status === "syncing"));
      const sums = await Promise.all(pend.map((r) => readRecord(r).then((d) => d.summary).catch(() => null)));
      setLocalPending(sums.filter((x): x is OperationSummary => !!x));
    });
  }, [sync.pending, sync.lastSync]);

  // Suit l'état de l'opération affichée après validation.
  useEffect(() => {
    if (!done) return;
    void localDb()
      .outbox.get(done.rec.clientId)
      .then((r) => r && r.status !== done.rec.status && setDone({ rec: r, summary: done.summary }));
  }, [sync.lastSync, sync.pending, sync.conflicts, done]);

  const services = ref?.services.filter((s) => s.active) ?? [];
  const service = services.find((s) => s.id === serviceId) ?? services[0];
  const tariff = ref && service && amount ? computeTariff(ref.tariffs, service.id, op, amount) : null;
  const fee = tariff?.fee ?? 0;
  const commission = tariff?.commission ?? 0;
  const credited = service?.commission_settlement === "instant";
  const cashFlow = amount ? (op === "deposit" ? amount + fee : -(amount - fee)) : 0;
  const floatFlow = amount ? (op === "deposit" ? -amount : amount) + (credited ? commission : 0) : 0;

  // Soldes estimés = derniers soldes serveur + opérations locales en attente.
  const est = (() => {
    if (!ref || !service) return null;
    const cashW = ref.wallets.find((w) => w.kind === "cash");
    const floatW = ref.wallets.find((w) => w.service_id === service.id);
    let cash = cashW?.balance ?? 0;
    let flt = floatW?.balance ?? 0;
    for (const p of localPending) {
      cash += p.cashAmount * (p.type === "deposit" ? 1 : -1);
      if (p.serviceId === service.id) flt += p.type === "deposit" ? -p.amount : p.amount;
    }
    return { cash, float: flt, hasCash: !!cashW, hasFloat: !!floatW };
  })();

  const insufficient = est && amount ? (op === "deposit" ? est.float + floatFlow < 0 : est.cash + cashFlow < 0) : false;
  const canWrite = ref && ref.role !== "viewer";

  async function submit() {
    if (!ref || !service || !amount) return;
    if (op === "withdrawal" && fee >= amount) return toast.error("Les frais ne peuvent pas atteindre le montant du retrait");
    setSaving(true);
    try {
      const summary: OperationSummary = {
        type: op,
        amount,
        fee,
        commission,
        serviceId: service.id,
        serviceName: service.name,
        serviceColor: service.color,
        externalRef: externalRef.trim() || null,
        customerName: customerName.trim() || null,
        customerPhone: customerPhone.trim() || null,
        cashAmount: op === "deposit" ? amount + fee : amount - fee,
        posName: ref.pos.name,
      };
      const rec = await enqueue({
        kind: "operation",
        posId: ref.pos.id,
        payload: {
          type: op,
          amount,
          fee,
          commission,
          serviceId: service.id,
          externalRef: summary.externalRef,
          customerName: summary.customerName,
          customerPhone: summary.customerPhone,
        },
        summary,
      });
      setDone({ rec, summary });
      // Envoi immédiat si possible ; sinon la synchronisation automatique prendra le relais.
      await Promise.race([syncNow("enqueue"), new Promise((r) => setTimeout(r, 8000))]);
      const fresh = await localDb().outbox.get(rec.clientId);
      if (fresh) setDone({ rec: fresh, summary });
    } catch (e) {
      toast.error((e as Error).message || "Enregistrement impossible sur cet appareil");
    } finally {
      setSaving(false);
    }
  }

  function reset() {
    setAmount(null);
    setExternalRef("");
    setCustomerName("");
    setCustomerPhone("");
    setMore(false);
    setDone(null);
  }

  // ---------------------------------------------------------------- états de chargement
  if (!loaded) return <div className="h-64 animate-pulse rounded-2xl bg-muted" />;
  if (!ref)
    return (
      <div className="panel p-6 text-center">
        {sync.online ? <Loader2 className="mx-auto size-8 animate-spin text-primary" /> : <WifiOff className="mx-auto size-8 text-muted-foreground" />}
        <h2 className="mt-3 text-lg font-bold">{sync.online ? "Préparation du PDV Express…" : "Première ouverture hors connexion"}</h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
          {sync.online
            ? "Chargement des opérateurs, de la grille tarifaire et des soldes de votre point de vente."
            : "Ouvrez le PDV Express une première fois avec Internet sur cet appareil : il pourra ensuite fonctionner hors connexion."}
        </p>
      </div>
    );

  // ---------------------------------------------------------------- écran de résultat
  if (done) {
    const { rec, summary } = done;
    const synced = rec.status === "synced";
    const conflict = rec.status === "conflict";
    return (
      <div className="space-y-4">
        <div
          className={cn(
            "rounded-2xl p-5 ring-1",
            synced ? "bg-success-soft ring-success/30" : conflict ? "bg-warning-soft ring-warning/30" : "bg-accent ring-primary/20",
          )}
        >
          <div className="flex items-start gap-3">
            {synced ? <CheckCircle2 className="size-7 shrink-0 text-success" /> : conflict ? <AlertTriangle className="size-7 shrink-0 text-warning" /> : <CloudOff className="size-7 shrink-0 text-primary" />}
            <div className="min-w-0">
              <h2 className="text-lg font-bold">
                {synced ? "Opération enregistrée et synchronisée" : conflict ? "Opération refusée par le serveur" : "Opération enregistrée sur l'appareil"}
              </h2>
              <p className="text-sm text-muted-foreground">
                {synced
                  ? `Référence ${rec.result?.reference}. Le reçu définitif, avec QR code de vérification, est prêt.`
                  : conflict
                    ? rec.lastError
                    : "Elle sera envoyée automatiquement dès le retour de la connexion. Le reçu ci-dessous est provisoire."}
              </p>
            </div>
          </div>
          <div className="amount mt-3 text-3xl font-extrabold">{formatAmount(summary.amount)}</div>
          <div className="text-sm text-muted-foreground">
            {summary.type === "deposit" ? "Dépôt" : "Retrait"} {summary.serviceName} · {summary.type === "deposit" ? "à encaisser" : "à remettre"}{" "}
            <b className="amount text-foreground">{formatAmount(summary.cashAmount)}</b>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex">
          {synced && rec.result?.receiptId ? (
            <Link href={`/recu/${rec.result.receiptId}`} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 font-semibold text-white">
              <ReceiptText className="size-5" /> Reçu / imprimer
            </Link>
          ) : !conflict ? (
            <button
              type="button"
              onClick={() => printReceipt("receipt-provisional", provisionalSnapshot(ref, rec, summary).format)}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 font-semibold text-white"
            >
              <Printer className="size-5" /> Imprimer le provisoire
            </button>
          ) : (
            <Link href="/synchronisation" className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-warning px-5 font-semibold text-white">
              Résoudre
            </Link>
          )}
          <button type="button" onClick={reset} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl px-5 font-semibold ring-1 ring-border hover:bg-muted">
            <Plus className="size-5" /> Nouvelle opération
          </button>
        </div>

        {!synced && !conflict && (
          <div className="overflow-x-auto rounded-2xl bg-white p-3 ring-1 ring-border">
            <div className="mx-auto w-fit shadow-sm">
              <ReceiptView id="receipt-provisional" snapshot={provisionalSnapshot(ref, rec, summary)} />
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------- saisie
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_25rem]">
      <div className="panel space-y-5 p-4 sm:p-6">
        {!sync.online && (
          <div className="flex items-start gap-2 rounded-xl bg-warning-soft px-3 py-2.5 text-sm text-warning">
            <WifiOff className="mt-0.5 size-4 shrink-0" />
            <span>
              Hors connexion : vos opérations sont conservées sur cet appareil et seront synchronisées automatiquement. Référentiels du{" "}
              {refAt ? new Date(refAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "—"}.
            </span>
          </div>
        )}

        {/* 1. Type */}
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Type d'opération">
          {(
            [
              ["deposit", "Dépôt", ArrowDownToLine, "Le client donne des espèces"],
              ["withdrawal", "Retrait", ArrowUpFromLine, "Le client reçoit des espèces"],
            ] as const
          ).map(([v, label, Icon, hint]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={op === v}
              onClick={() => setOp(v)}
              className={cn(
                "flex min-h-20 flex-col items-start justify-center rounded-xl px-4 py-3 text-left ring-1 transition-colors",
                op === v ? "bg-primary text-white ring-primary" : "bg-card ring-border hover:bg-muted",
              )}
            >
              <span className="flex items-center gap-2 text-lg font-bold">
                <Icon className="size-5" /> {label}
              </span>
              <span className={cn("text-xs", op === v ? "text-white/85" : "text-muted-foreground")}>{hint}</span>
            </button>
          ))}
        </div>

        {/* 2. Opérateur */}
        <div>
          <Label className="mb-2 block text-sm font-semibold">Opérateur</Label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Opérateur">
            {services.map((s) => {
              const active = service?.id === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setServiceId(s.id)}
                  className={cn(
                    "flex min-h-14 items-center gap-2.5 rounded-xl lg:min-h-16 bg-card px-3 text-left text-[15px] font-semibold ring-1 ring-border transition-shadow",
                    active && "bg-accent ring-2 ring-primary",
                  )}
                >
                  <span className="size-3.5 shrink-0 rounded-full" style={{ background: s.color }} aria-hidden />
                  <span className="min-w-0 truncate">{s.name}</span>
                </button>
              );
            })}
          </div>
          {services.length === 0 && <p className="text-sm text-muted-foreground">Aucun opérateur actif : ajoutez-en dans Opérateurs & réglages.</p>}
        </div>

        {/* 3. Montant */}
        <div className="space-y-2">
          <Label htmlFor="amount" className="text-sm font-semibold">
            Montant {op === "deposit" ? "déposé" : "retiré"}
          </Label>
          <AmountInput id="amount" big value={amount} onChange={setAmount} autoFocus />
          <QuickAmounts onPick={setAmount} />
        </div>

        {/* Détails facultatifs */}
        <div className="rounded-xl ring-1 ring-border">
          <button type="button" onClick={() => setMore((m) => !m)} className="flex min-h-12 w-full items-center justify-between px-4 text-sm font-semibold">
            Référence opérateur, client (facultatif)
            <ChevronDown className={cn("size-4 transition-transform", more && "rotate-180")} />
          </button>
          {more && (
            <div className="grid gap-3 border-t p-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="ext">Référence opérateur</Label>
                <Input id="ext" value={externalRef} onChange={(e) => setExternalRef(e.target.value)} className="h-11" placeholder="Ajout possible plus tard" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cn">Nom du client</Label>
                <Input id="cn" value={customerName} onChange={(e) => setCustomerName(e.target.value)} className="h-11" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cp">Téléphone du client</Label>
                <Input id="cp" inputMode="tel" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} className="h-11" />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Récapitulatif + validation */}
      <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
        <div className="panel p-4 sm:p-5">
          <h2 className="text-[15px] font-semibold">Récapitulatif</h2>
          <p className="text-[13px] text-muted-foreground">{ref.pos.name}</p>
          <dl className="mt-3 space-y-2 text-[15px]">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Frais client</dt>
              <dd className="amount font-semibold">{formatAmount(fee)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Commission {credited ? "(créditée)" : "(à percevoir)"}</dt>
              <dd className="amount font-semibold">{formatAmount(commission)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3 border-t pt-3">
              <dt className="font-semibold">{op === "deposit" ? "À encaisser" : "À remettre au client"}</dt>
              <dd className="amount text-2xl font-bold">{formatAmount(Math.abs(cashFlow))}</dd>
            </div>
          </dl>
          {amount && !tariff?.feeRule && !tariff?.commissionRule ? (
            <p className="mt-2 text-xs text-muted-foreground">Aucune règle tarifaire pour ce montant : frais et commission à 0.</p>
          ) : null}
          {est && amount ? (
            <div className="mt-3 space-y-1 rounded-xl bg-muted p-3 text-xs">
              <div className="flex justify-between">
                <span>Caisse espèces après</span>
                <span className="amount font-semibold">{formatAmount(est.cash + cashFlow)}</span>
              </div>
              <div className="flex justify-between">
                <span>Puce {service?.name} après</span>
                <span className="amount font-semibold">{formatAmount(est.float + floatFlow)}</span>
              </div>
              <div className="text-[11px] text-muted-foreground">Estimation sur cet appareil ; le serveur vérifie le solde réel.</div>
            </div>
          ) : null}
          {insufficient && (
            <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-warning-soft px-2.5 py-2 text-sm text-warning">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" /> Solde estimé insuffisant : l&apos;opération risque d&apos;être refusée à la synchronisation.
            </p>
          )}
          <button
            type="button"
            onClick={submit}
            disabled={!canWrite || !amount || !service || saving}
            className="mt-4 inline-flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-primary text-base font-bold text-white shadow-sm hover:bg-primary/90 disabled:opacity-50"
            data-tour="express-submit"
          >
            {saving && <Loader2 className="size-5 animate-spin" />}
            {amount ? `Valider le ${op === "deposit" ? "dépôt" : "retrait"} de ${formatAmount(amount)}` : "Saisissez un montant"}
          </button>
          {!canWrite && <p className="mt-2 text-xs text-muted-foreground">Votre rôle (lecture seule) ne permet pas d&apos;enregistrer.</p>}
        </div>

        <div className="panel overflow-hidden">
          <div className="flex items-center justify-between border-b px-4 py-3 sm:px-5">
            <h2 className="text-[15px] font-semibold">Saisies de cet appareil</h2>
            <Link href="/synchronisation" className="text-sm font-semibold text-primary hover:underline">
              Tout voir
            </Link>
          </div>
          <OutboxList kind="operation" limit={6} />
        </div>
      </aside>
    </div>
  );
}
