"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, PenLine, X, Printer, FileText, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SignaturePad, type SignaturePadHandle } from "@/components/signature-pad";
import { cn } from "@/lib/utils";

export type RecapLine = { label: string; value: string; tone?: "strong" | "positive" | "negative" | "muted" };
export type SignatureInput = { dataUrl: string; signerName: string; signerRole: string | null; consent: true; consentText: string };

export function consentText(signer: string, typeLabel: string, amount: string, date: string) {
  return `Je soussigné(e) ${signer} confirme l'exactitude de l'opération « ${typeLabel} » d'un montant de ${amount}, en date du ${date}, telle que présentée ci-dessus.`;
}

/**
 * Étapes 2 à 5 : récapitulatif → signature facultative → confirmation explicite → enregistrement.
 */
export function ConfirmOperation({
  title,
  typeLabel,
  amountLabel,
  dateLabel,
  lines,
  flows,
  signatureSuggested,
  defaultSigner,
  pending,
  onCancel,
  onConfirm,
}: {
  title: string;
  typeLabel: string;
  amountLabel: string;
  dateLabel: string;
  lines: RecapLine[];
  flows: RecapLine[];
  signatureSuggested: boolean;
  defaultSigner: string;
  pending: boolean;
  onCancel: () => void;
  onConfirm: (sig: SignatureInput | null, issueReceipt: boolean) => void;
}) {
  const [withSig, setWithSig] = useState(false);
  const [signer, setSigner] = useState(defaultSigner);
  const [role, setRole] = useState("");
  const [sigEmpty, setSigEmpty] = useState(true);
  const [consent, setConsent] = useState(false);
  const [receipt, setReceipt] = useState(true);
  const padRef = useRef<SignaturePadHandle>(null);

  const consentStr = consentText(signer.trim() || "…", typeLabel, amountLabel, dateLabel);
  const sigReady = !withSig || (!sigEmpty && consent && signer.trim().length >= 2);

  function confirm() {
    if (!withSig) return onConfirm(null, receipt);
    const dataUrl = padRef.current?.toDataURL();
    if (!dataUrl) return;
    onConfirm({ dataUrl, signerName: signer.trim(), signerRole: role.trim() || null, consent: true, consentText: consentStr }, receipt);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-navy/60 backdrop-blur-sm md:items-center" role="dialog" aria-modal="true">
      <div className="flex max-h-[95dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-background shadow-2xl md:rounded-3xl">
        <div className="flex items-center justify-between bg-navy px-5 py-4 text-white">
          <div>
            <div className="text-xs tracking-wide text-blue-200 uppercase">Récapitulatif</div>
            <div className="text-lg font-semibold">{title}</div>
          </div>
          <button onClick={onCancel} disabled={pending} aria-label="Fermer" className="rounded-lg p-2 hover:bg-white/10">
            <X className="size-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <dl className="divide-y rounded-2xl bg-white ring-1 ring-border">
            {lines.map((l) => (
              <div key={l.label} className="flex items-baseline justify-between gap-4 px-4 py-2.5">
                <dt className="text-sm text-muted-foreground">{l.label}</dt>
                <dd
                  className={cn(
                    "amount text-right font-semibold",
                    l.tone === "strong" && "text-2xl font-bold text-navy",
                    l.tone === "positive" && "text-success",
                    l.tone === "negative" && "text-danger",
                    l.tone === "muted" && "font-normal text-muted-foreground",
                  )}
                >
                  {l.value}
                </dd>
              </div>
            ))}
          </dl>

          {flows.length > 0 && (
            <div className="rounded-2xl bg-blue-50 p-4 ring-1 ring-blue-100">
              <div className="mb-2 text-xs font-semibold tracking-wide text-primary uppercase">Effet sur vos soldes</div>
              <ul className="space-y-1">
                {flows.map((f) => (
                  <li key={f.label} className="flex justify-between gap-3 text-sm">
                    <span>{f.label}</span>
                    <span className={cn("amount font-bold", f.tone === "positive" && "text-success", f.tone === "negative" && "text-danger")}>{f.value}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {!withSig ? (
            <button
              type="button"
              onClick={() => setWithSig(true)}
              className={cn(
                "flex w-full items-center gap-3 rounded-2xl border-2 border-dashed px-4 py-3 text-left",
                signatureSuggested ? "border-primary/50 bg-blue-50/50" : "border-border",
              )}
            >
              <PenLine className="size-6 text-primary" />
              <div>
                <div className="font-semibold">Faire signer (facultatif)</div>
                <div className="text-xs text-muted-foreground">
                  {signatureSuggested ? "Recommandé pour une remise d'argent ou un engagement." : "La personne présente signe sur l'écran."}
                </div>
              </div>
            </button>
          ) : (
            <div className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-border">
              <div className="flex items-center justify-between">
                <div className="font-semibold">Signature manuscrite</div>
                <button
                  type="button"
                  className="text-sm text-muted-foreground underline"
                  onClick={() => {
                    setWithSig(false);
                    setConsent(false);
                  }}
                >
                  Ne pas faire signer
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="signer">Nom du signataire</Label>
                  <Input id="signer" value={signer} onChange={(e) => setSigner(e.target.value)} className="h-11" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="role">Qualité (facultatif)</Label>
                  <Input id="role" value={role} onChange={(e) => setRole(e.target.value)} placeholder="Bénéficiaire…" className="h-11" />
                </div>
              </div>
              <SignaturePad ref={padRef} onChange={setSigEmpty} />
              <label className="flex items-start gap-3 rounded-xl bg-muted p-3 text-sm">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[#1d4ed8]" />
                <span>{consentStr}</span>
              </label>
            </div>
          )}

          <label className="flex items-center gap-3 text-sm">
            <input type="checkbox" checked={receipt} onChange={(e) => setReceipt(e.target.checked)} className="size-5 accent-[#1d4ed8]" />
            Émettre le reçu
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3 border-t bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Button variant="outline" onClick={onCancel} disabled={pending} className="h-14 text-base">
            Modifier
          </Button>
          <Button onClick={confirm} disabled={pending || !sigReady} className="h-14 text-base">
            {pending ? "Enregistrement…" : "Confirmer"}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function SuccessPanel({
  reference,
  id,
  receiptId,
  duplicate,
  onNew,
}: {
  reference: string;
  id: string;
  receiptId: string | null;
  duplicate: boolean;
  onNew: () => void;
}) {
  return (
    <div className="space-y-5 rounded-3xl bg-white p-6 text-center shadow-sm ring-1 ring-border">
      <CheckCircle2 className="mx-auto size-16 text-success" />
      <div>
        <div className="text-xl font-bold">{duplicate ? "Opération déjà enregistrée" : "Opération enregistrée"}</div>
        <div className="amount mt-1 text-muted-foreground">{reference}</div>
        {duplicate && <p className="mt-2 text-sm text-amber-700">Double validation détectée : rien n&apos;a été compté deux fois.</p>}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {receiptId && (
          <Link href={`/recu/${receiptId}`} className="flex h-14 items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-white">
            <Printer className="size-5" /> Reçu
          </Link>
        )}
        <Link href={`/operations/${id}`} className="flex h-14 items-center justify-center gap-2 rounded-xl bg-white font-semibold ring-1 ring-border">
          <FileText className="size-5" /> Détail
        </Link>
        <button onClick={onNew} className="flex h-14 items-center justify-center gap-2 rounded-xl bg-navy font-semibold text-white">
          <Plus className="size-5" /> Nouvelle
        </button>
      </div>
    </div>
  );
}
