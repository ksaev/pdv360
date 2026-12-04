"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Ban, BadgeCheck, Hash, PenLine, ReceiptText, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SignaturePad, type SignaturePadHandle } from "@/components/signature-pad";
import { consentText } from "@/components/confirm-operation";
import { confirmOperationAction, issueReceiptAction, setOperatorReferenceAction, signOperation, voidOperationAction } from "@/app/actions/operations";
import { FORMAT_LABELS, RECEIPT_KIND_LABELS, type ReceiptFormat, type ReceiptKind } from "@/lib/receipts/types";

export function OperationActions({
  id,
  voided,
  hasReplacement,
  correctHref,
  typeLabel,
  amountLabel,
  dateLabel,
  defaultSigner,
  templates,
  hasService,
  currentRef,
  confirmed,
  perms,
}: {
  id: string;
  voided: boolean;
  hasReplacement: boolean;
  correctHref: string;
  typeLabel: string;
  amountLabel: string;
  dateLabel: string;
  defaultSigner: string;
  templates: { id: string; name: string; receipt_kind: string; format: string }[];
  hasService: boolean;
  currentRef: string | null;
  confirmed: boolean;
  perms: { reference: boolean; confirm: boolean; void: boolean; sign: boolean; receipt: boolean };
}) {
  const router = useRouter();
  const [panel, setPanel] = useState<"none" | "void" | "correct" | "sign" | "receipt" | "ref" | "confirm">("none");
  const [ref, setRef] = useState("");
  const [refReason, setRefReason] = useState("");
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [signer, setSigner] = useState(defaultSigner);
  const [sigEmpty, setSigEmpty] = useState(true);
  const [consent, setConsent] = useState(false);
  const [templateId, setTemplateId] = useState("");
  const [format, setFormat] = useState<"" | ReceiptFormat>("");
  const pad = useRef<SignaturePadHandle>(null);
  const [pending, start] = useTransition();

  if (voided) {
    return hasReplacement || !perms.void ? null : (
      <Button variant="outline" className="h-12 w-full" onClick={() => router.push(correctHref)}>
        <Wrench /> Saisir la correction de cette opération
      </Button>
    );
  }

  const consentStr = consentText(signer.trim() || "…", typeLabel, amountLabel, dateLabel);

  return (
    <section className="space-y-3 rounded-2xl bg-card p-4 ring-1 ring-border">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {hasService && perms.reference && (
          <Button variant={panel === "ref" ? "default" : "outline"} className="h-12" onClick={() => setPanel(panel === "ref" ? "none" : "ref")}>
            <Hash /> {currentRef ? "Corriger la référence" : "Ajouter la référence"}
          </Button>
        )}
        {perms.confirm && !confirmed && (
          <Button variant={panel === "confirm" ? "default" : "outline"} className="h-12" onClick={() => setPanel(panel === "confirm" ? "none" : "confirm")}>
            <BadgeCheck /> Confirmer manuellement
          </Button>
        )}
        {perms.receipt && (
          <Button variant={panel === "receipt" ? "default" : "outline"} className="h-12" onClick={() => setPanel(panel === "receipt" ? "none" : "receipt")}>
            <ReceiptText /> Nouveau reçu
          </Button>
        )}
        {perms.sign && (
          <Button variant={panel === "sign" ? "default" : "outline"} className="h-12" onClick={() => setPanel(panel === "sign" ? "none" : "sign")}>
            <PenLine /> Faire signer
          </Button>
        )}
        {perms.void && (
          <>
            <Button variant={panel === "correct" ? "default" : "outline"} className="h-12" onClick={() => setPanel(panel === "correct" ? "none" : "correct")}>
              <Wrench /> Corriger
            </Button>
            <Button variant={panel === "void" ? "destructive" : "outline"} className="h-12" onClick={() => setPanel(panel === "void" ? "none" : "void")}>
              <Ban /> Annuler
            </Button>
          </>
        )}
      </div>

      {panel === "ref" && (
        <div className="space-y-3 rounded-xl bg-muted p-4">
          <p className="text-sm text-muted-foreground">
            La référence est l&apos;identifiant de transaction fourni par l&apos;opérateur. Son ajout ne modifie aucun montant ; chaque changement est historisé.
          </p>
          <div className="space-y-1">
            <Label htmlFor="opref">Référence opérateur</Label>
            <Input id="opref" value={ref} onChange={(e) => setRef(e.target.value)} placeholder={currentRef ?? "Ex. CI241204.1532.A12345"} className="amount h-11 bg-card" autoComplete="off" />
          </div>
          {currentRef && (
            <div className="space-y-1">
              <Label htmlFor="refreason">Motif de la correction (obligatoire)</Label>
              <Input id="refreason" value={refReason} onChange={(e) => setRefReason(e.target.value)} placeholder="Ex. faute de frappe" className="h-11 bg-card" />
            </div>
          )}
          <Button
            className="h-12 w-full"
            disabled={pending || ref.trim().length < 3 || (!!currentRef && refReason.trim().length < 3)}
            onClick={() =>
              start(async () => {
                const r = await setOperatorReferenceAction(id, ref, currentRef ? refReason : null);
                if (!r.ok) return void toast.error(r.error);
                toast.success(currentRef ? "Référence corrigée" : "Référence ajoutée");
                setRef("");
                setRefReason("");
                setPanel("none");
                router.refresh();
              })
            }
          >
            Enregistrer la référence
          </Button>
        </div>
      )}

      {panel === "confirm" && (
        <div className="space-y-3 rounded-xl bg-success-soft p-4">
          <p className="text-sm">
            Confirmez uniquement après avoir vérifié cette opération sur votre relevé ou votre historique opérateur. PDV 360 enregistrera « Confirmée manuellement » avec votre nom et la date ; ce n&apos;est pas une vérification automatique par l&apos;opérateur.
          </p>
          <div className="space-y-1">
            <Label htmlFor="cnote">Note (facultatif)</Label>
            <Input id="cnote" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex. vu sur le relevé du 04/12" className="h-11 bg-card" />
          </div>
          <Button
            className="h-12 w-full"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await confirmOperationAction(id, note || null);
                if (!r.ok) return void toast.error(r.error);
                toast.success("Opération confirmée manuellement");
                setPanel("none");
                router.refresh();
              })
            }
          >
            J&apos;ai vérifié : confirmer
          </Button>
        </div>
      )}

      {(panel === "void" || panel === "correct") && (
        <div className="space-y-3 rounded-xl bg-danger-soft p-4">
          <p className="text-sm text-danger">
            {panel === "correct"
              ? "Une opération validée ne se modifie pas : elle est annulée (motif tracé) puis une nouvelle opération corrigée lui est liée. Les reçus déjà émis restent conservés."
              : "L'opération restera visible dans l'historique avec la mention « Annulée » ; ses mouvements ne compteront plus dans les soldes."}
          </p>
          <div className="space-y-1">
            <Label htmlFor="reason">Motif (obligatoire)</Label>
            <Input id="reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex. erreur de montant" className="h-11 bg-card" />
          </div>
          <Button
            variant="destructive"
            disabled={pending || reason.trim().length < 3}
            className="h-12 w-full"
            onClick={() =>
              start(async () => {
                const r = await voidOperationAction(id, reason);
                if (!r.ok) return void toast.error(r.error);
                toast.success("Opération annulée");
                if (panel === "correct") router.push(correctHref);
                else router.refresh();
                setPanel("none");
              })
            }
          >
            {panel === "correct" ? "Annuler et saisir la correction" : "Confirmer l'annulation"}
          </Button>
        </div>
      )}

      {panel === "sign" && (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">La signature est ajoutée à l&apos;opération et un nouveau reçu est émis. Les reçus précédents restent inchangés.</p>
          <div className="space-y-1">
            <Label htmlFor="signer">Nom du signataire</Label>
            <Input id="signer" value={signer} onChange={(e) => setSigner(e.target.value)} className="h-11" />
          </div>
          <SignaturePad ref={pad} onChange={setSigEmpty} />
          <label className="flex items-start gap-3 rounded-xl bg-muted p-3 text-sm">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[#1d4ed8]" />
            <span>{consentStr}</span>
          </label>
          <Button
            disabled={pending || sigEmpty || !consent || signer.trim().length < 2}
            className="h-12 w-full"
            onClick={() => {
              const dataUrl = pad.current?.toDataURL();
              if (!dataUrl) return;
              const fd = new FormData();
              fd.set("transactionId", id);
              fd.set("signature", JSON.stringify({ dataUrl, signerName: signer.trim(), signerRole: null, consent: true, consentText: consentStr }));
              start(async () => {
                const r = await signOperation(fd);
                if (!r.ok) return void toast.error(r.error);
                toast.success("Signature enregistrée");
                router.push(`/recu/${r.receiptId}`);
              });
            }}
          >
            Enregistrer la signature
          </Button>
        </div>
      )}

      {panel === "receipt" && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor="tpl">Modèle</Label>
            <select id="tpl" value={templateId} onChange={(e) => setTemplateId(e.target.value)} className="h-11 w-full rounded-lg border bg-card px-3">
              <option value="">Modèle par défaut</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({RECEIPT_KIND_LABELS[t.receipt_kind as ReceiptKind]})
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="fmt">Format</Label>
            <select id="fmt" value={format} onChange={(e) => setFormat(e.target.value as ReceiptFormat)} className="h-11 w-full rounded-lg border bg-card px-3">
              <option value="">Format du modèle</option>
              {Object.entries(FORMAT_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <Button
            className="h-11 self-end"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await issueReceiptAction(id, templateId || null, format || null);
                if (!r.ok) return void toast.error(r.error);
                router.push(`/recu/${r.receiptId}`);
              })
            }
          >
            Émettre
          </Button>
        </div>
      )}
    </section>
  );
}
