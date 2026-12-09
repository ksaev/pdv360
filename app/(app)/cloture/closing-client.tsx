"use client";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, EyeOff, Minus, Plus, Printer, Share2, TriangleAlert, RotateCcw, Banknote, Coins } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { formatAmount } from "@/lib/domain/money";
import { fmtDateTime } from "@/lib/tz";
import { DENOMINATIONS, denomKey } from "@/lib/ledger/closings-shared";
import { closeCashAction } from "@/app/actions/closing";

type Wallet = { id: string; name: string; balance: number | null };
type Puce = { name: string; balance: number; color: string | null };
type Hist = {
  id: string;
  wallet_name: string;
  expected: number;
  counted: number;
  difference: number;
  note: string | null;
  closed_by_name: string | null;
  closed_at: string;
};
type Result = { expected: number; counted: number; difference: number; at: string; wallet: string };

export function ClosingClient(props: {
  wallets: Wallet[];
  puces: Puce[];
  showExpected: boolean;
  canAdjust: boolean;
  org: string;
  pos: string;
  agent: string;
  today: { count: number; deposits: number; withdrawals: number; revenue: number };
  history: Hist[];
}) {
  const router = useRouter();
  const [walletId, setWalletId] = useState(props.wallets[0]?.id ?? "");
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [note, setNote] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();

  const total = useMemo(() => DENOMINATIONS.reduce((s, d) => s + (counts[denomKey(d)] ?? 0) * d.value, 0), [counts]);
  const wallet = props.wallets.find((w) => w.id === walletId);
  const liveDiff = wallet?.balance != null ? total - wallet.balance : null;
  const pieces = Object.values(counts).reduce((s, q) => s + q, 0);

  function set(k: string, q: number) {
    setCounts((c) => ({ ...c, [k]: Math.max(0, Math.min(100000, Math.floor(q) || 0)) }));
  }

  function submit() {
    if (!walletId) return void toast.error("Aucune caisse espèces sur ce point de vente");
    start(async () => {
      const r = await closeCashAction({ walletId, counts, note });
      if (!r.ok) return void toast.error(r.error);
      setResult({ expected: r.expected, counted: r.counted, difference: r.difference, at: new Date().toISOString(), wallet: wallet?.name ?? "" });
      toast.success("Clôture enregistrée");
      router.refresh();
    });
  }

  function reset() {
    setCounts({});
    setNote("");
    setResult(null);
  }

  if (props.wallets.length === 0) {
    return (
      <div className="rounded-2xl bg-card p-8 text-center ring-1 ring-border">
        <p className="font-semibold">Aucune caisse espèces sur ce point de vente.</p>
        <p className="mt-1 text-sm text-muted-foreground">Créez-en une dans « Caisses & puces ».</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {result ? (
        <ResultCard result={result} {...props} onReset={reset} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
          <section className="space-y-4">
            {/* Total toujours visible sur mobile */}
            <div className="sticky top-[4.5rem] z-10 flex md:top-3 items-center justify-between gap-3 rounded-2xl bg-navy px-4 py-3 text-white shadow-lg lg:hidden">
              <div>
                <div className="text-[11px] text-blue-100">Total compté</div>
                <div className="amount font-heading text-xl font-bold">{formatAmount(total)}</div>
              </div>
              <a href="#closing-summary" className="rounded-xl bg-gold px-3 py-2 text-sm font-bold text-navy">Terminer</a>
            </div>
            {props.wallets.length > 1 && (
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Caisse à clôturer">
                {props.wallets.map((w) => (
                  <button
                    key={w.id}
                    role="radio"
                    aria-checked={w.id === walletId}
                    onClick={() => setWalletId(w.id)}
                    className={cn(
                      "rounded-full px-4 py-2 text-sm font-semibold ring-1 transition-colors",
                      w.id === walletId ? "bg-primary text-primary-foreground ring-primary" : "bg-card ring-border hover:bg-muted",
                    )}
                  >
                    {w.name}
                  </button>
                ))}
              </div>
            )}
            {(["billet", "pièce"] as const).map((kind) => (
              <div key={kind} className="rounded-2xl bg-card p-4 ring-1 ring-border sm:p-5">
                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold tracking-wide text-muted-foreground uppercase">
                  {kind === "billet" ? <Banknote className="size-4" /> : <Coins className="size-4" />}
                  {kind === "billet" ? "Billets" : "Pièces"}
                </h2>
                <ul className="grid gap-2 xl:grid-cols-2">
                  {DENOMINATIONS.filter((d) => d.kind === kind).map((d) => {
                    const k = denomKey(d);
                    const q = counts[k] ?? 0;
                    return (
                      <li key={k} className={cn("flex items-center gap-3 rounded-xl px-3 py-2 ring-1 ring-border", q > 0 && "bg-primary/5 ring-primary/30")}>
                        <span className="w-20 shrink-0 font-heading text-base font-bold tabular-nums">{d.value.toLocaleString("fr-FR")}</span>
                        <div className="flex items-center gap-1">
                          <button type="button" aria-label={`Retirer un ${kind} de ${d.value}`} onClick={() => set(k, q - 1)} className="grid size-9 place-items-center rounded-lg bg-muted text-foreground active:scale-95">
                            <Minus className="size-4" />
                          </button>
                          <input
                            inputMode="numeric"
                            aria-label={`Nombre de ${kind}s de ${d.value} F`}
                            value={q === 0 ? "" : q}
                            placeholder="0"
                            onChange={(e) => set(k, Number(e.target.value.replace(/\D/g, "")))}
                            className="h-9 w-14 rounded-lg bg-background text-center font-semibold tabular-nums ring-1 ring-border outline-none focus:ring-2 focus:ring-primary"
                          />
                          <button type="button" aria-label={`Ajouter un ${kind} de ${d.value}`} onClick={() => set(k, q + 1)} className="grid size-9 place-items-center rounded-lg bg-muted text-foreground active:scale-95">
                            <Plus className="size-4" />
                          </button>
                        </div>
                        <span className="amount ml-auto text-right text-sm whitespace-nowrap text-muted-foreground tabular-nums">{q > 0 ? formatAmount(q * d.value) : ""}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>

          <aside id="closing-summary" className="scroll-mt-20 lg:sticky lg:top-4 lg:self-start">
            <div className="space-y-4 rounded-2xl bg-navy p-5 text-white shadow-lg">
              <div>
                <div className="text-[13px] font-medium text-blue-100">Total compté · {pieces} coupure(s)</div>
                <div className="amount mt-1 font-heading text-4xl font-bold tracking-tight">{formatAmount(total)}</div>
              </div>
              {props.showExpected && wallet?.balance != null ? (
                <dl className="space-y-1.5 border-t border-white/15 pt-3 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-blue-100">Solde théorique</dt>
                    <dd className="amount font-semibold">{formatAmount(wallet.balance)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-blue-100">Écart provisoire</dt>
                    <dd className="amount font-semibold">{liveDiff! > 0 ? "+" : ""}{formatAmount(liveDiff)}</dd>
                  </div>
                </dl>
              ) : (
                <p className="flex items-start gap-2 border-t border-white/15 pt-3 text-xs text-blue-100">
                  <EyeOff className="mt-0.5 size-4 shrink-0" />
                  Comptage à l&apos;aveugle : le solde théorique et l&apos;écart s&apos;affichent après validation.
                </p>
              )}
              <div className="space-y-1">
                <Label htmlFor="closing-note" className="text-blue-100">Note (facultatif)</Label>
                <Textarea id="closing-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Ex. billet de 2 000 abîmé mis de côté" className="min-h-16 border-white/20 bg-white/10 text-white placeholder:text-blue-200/70" />
              </div>
              <Button onClick={submit} disabled={pending} className="h-12 w-full bg-gold text-base font-bold text-navy hover:bg-gold/90">
                {pending ? "Enregistrement…" : "Valider la clôture"}
              </Button>
              <p className="text-[11px] leading-snug text-blue-200">
                La clôture ne modifie aucun solde. Un écart se régularise par un ajustement tracé.
              </p>
            </div>
          </aside>
        </div>
      )}

      <section className="space-y-3">
        <h2 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">Clôtures précédentes</h2>
        {props.history.length === 0 ? (
          <p className="rounded-2xl bg-card p-5 text-sm text-muted-foreground ring-1 ring-border">Aucune clôture pour l&apos;instant.</p>
        ) : (
          <div className="overflow-x-auto rounded-2xl bg-card ring-1 ring-border">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-left text-xs text-muted-foreground uppercase">
                <tr className="border-b border-border">
                  <th className="px-4 py-2.5 font-semibold">Date</th>
                  <th className="px-4 py-2.5 font-semibold">Caisse</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Compté</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Théorique</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Écart</th>
                  <th className="px-4 py-2.5 font-semibold">Par</th>
                </tr>
              </thead>
              <tbody>
                {props.history.map((h) => (
                  <tr key={h.id} className="border-b border-border last:border-0">
                    <td className="px-4 py-2.5 whitespace-nowrap">{fmtDateTime(h.closed_at)}</td>
                    <td className="px-4 py-2.5">{h.wallet_name}</td>
                    <td className="amount px-4 py-2.5 text-right">{formatAmount(h.counted)}</td>
                    <td className="amount px-4 py-2.5 text-right">{formatAmount(h.expected)}</td>
                    <td className="px-4 py-2.5 text-right"><DiffBadge diff={h.difference} /></td>
                    <td className="px-4 py-2.5 text-muted-foreground">{h.closed_by_name ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function DiffBadge({ diff }: { diff: number }) {
  if (diff === 0)
    return <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-xs font-semibold text-success"><CheckCircle2 className="size-3.5" />Juste</span>;
  return (
    <span className={cn("amount inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold", diff < 0 ? "bg-danger-soft text-danger" : "bg-warning-soft text-warning")}>
      <TriangleAlert className="size-3.5" />
      {diff < 0 ? "Manque" : "Excédent"} {formatAmount(Math.abs(diff))}
    </span>
  );
}

function ResultCard({
  result,
  puces,
  canAdjust,
  org,
  pos,
  agent,
  today,
  onReset,
}: { result: Result; onReset: () => void } & Parameters<typeof ClosingClient>[0]) {
  const d = result.difference;
  const title = d === 0 ? "Caisse juste" : d < 0 ? `Manquant de ${formatAmount(-d)}` : `Excédent de ${formatAmount(d)}`;
  const lines = [
    `*Clôture de caisse — ${org}*`,
    `${pos} · ${result.wallet}`,
    `Le ${fmtDateTime(result.at)} par ${agent}`,
    ``,
    `Compté : ${formatAmount(result.counted)}`,
    `Théorique : ${formatAmount(result.expected)}`,
    `Écart : ${d === 0 ? "aucun" : (d > 0 ? "+" : "") + formatAmount(d)}`,
    ``,
    `*Activité du jour* : ${today.count} opération(s)`,
    `Dépôts : ${formatAmount(today.deposits)} · Retraits : ${formatAmount(today.withdrawals)}`,
    `Revenu (frais + commissions) : ${formatAmount(today.revenue)}`,
    ...(puces.length ? [``, `*Puces*`, ...puces.map((p) => `${p.name} : ${formatAmount(p.balance)}`)] : []),
    ``,
    `— PDV 360 by KSTA GROUP`,
  ];
  const text = lines.join("\n");
  return (
    <div className="mx-auto max-w-xl space-y-4 print:max-w-none">
      <div className={cn("rounded-2xl p-6 text-center ring-1", d === 0 ? "bg-success-soft ring-success/30" : d < 0 ? "bg-danger-soft ring-danger/30" : "bg-warning-soft ring-warning/30")}>
        {d === 0 ? <CheckCircle2 className="mx-auto size-10 text-success" /> : <TriangleAlert className={cn("mx-auto size-10", d < 0 ? "text-danger" : "text-warning")} />}
        <div className={cn("mt-2 font-heading text-2xl font-bold", d === 0 ? "text-success" : d < 0 ? "text-danger" : "text-warning")}>{title}</div>
        <div className="mt-1 text-sm text-muted-foreground">{result.wallet} · {fmtDateTime(result.at)}</div>
      </div>
      <dl className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-card p-4 ring-1 ring-border">
          <dt className="text-[13px] text-muted-foreground">Compté</dt>
          <dd className="amount text-xl font-bold">{formatAmount(result.counted)}</dd>
        </div>
        <div className="rounded-2xl bg-card p-4 ring-1 ring-border">
          <dt className="text-[13px] text-muted-foreground">Théorique</dt>
          <dd className="amount text-xl font-bold">{formatAmount(result.expected)}</dd>
        </div>
      </dl>
      <div className="flex flex-col gap-2 sm:flex-row print:hidden">
        <a
          href={`https://wa.me/?text=${encodeURIComponent(text)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#1f8f4e] px-4 font-semibold text-white"
        >
          <Share2 className="size-4" /> Envoyer sur WhatsApp
        </a>
        <Button variant="outline" className="h-11 flex-1" onClick={() => window.print()}>
          <Printer className="size-4" /> Imprimer
        </Button>
      </div>
      {d !== 0 && canAdjust && (
        <p className="rounded-xl bg-muted p-3 text-sm">
          Pour régulariser l&apos;écart, passez un <Link href="/caisses#fonds" className="font-semibold text-primary underline">ajustement tracé</Link> en indiquant le motif.
        </p>
      )}
      <Button variant="ghost" className="w-full print:hidden" onClick={onReset}>
        <RotateCcw className="size-4" /> Nouvelle clôture
      </Button>
    </div>
  );
}
