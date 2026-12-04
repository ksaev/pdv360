"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Star, Archive, Save, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ReceiptView } from "@/components/receipt/receipt-view";
import { saveTemplate, setDefaultTemplate, archiveTemplate } from "@/app/actions/templates";
import { NewTemplateButton } from "../../template-buttons";
import { printReceipt } from "@/lib/receipts/client-export";
import {
  FIELD_KEYS,
  FIELD_LABELS,
  FORMAT_LABELS,
  RECEIPT_KIND_LABELS,
  type ReceiptConfig,
  type ReceiptFormat,
  type ReceiptKind,
  type ReceiptSnapshot,
} from "@/lib/receipts/types";

/** Données d'exemple — affichées uniquement dans l'aperçu, jamais enregistrées. */
function sampleSnapshot(kind: ReceiptKind, format: ReceiptFormat, config: ReceiptConfig, name: string): ReceiptSnapshot {
  const pdv = kind === "deposit" || kind === "withdrawal";
  const type = pdv ? kind : kind === "received" ? "received" : kind === "repayment" ? "repayment" : kind === "given" ? "advance" : "expense";
  return {
    v: 1,
    number: "R-2026-000123",
    issuedAt: new Date().toISOString(),
    format,
    kind,
    template: { id: null, name, version: null },
    config,
    operation: {
      reference: "OP-2026-000456",
      externalRef: pdv ? "PP2612.0412.A1B2C3" : null,
      type,
      typeLabel: RECEIPT_KIND_LABELS[kind].replace("Reçu de ", "").replace("Reçu d'", "").replace(/^./, (c) => c.toUpperCase()),
      status: "validated",
      occurredAt: new Date().toISOString(),
      amount: 50000,
      fee: pdv ? (kind === "withdrawal" ? 500 : 0) : 0,
      commission: pdv ? 250 : 0,
      cashAmount: pdv ? (kind === "withdrawal" ? 49500 : 50000) : null,
      serviceName: pdv ? "Orange Money" : null,
      walletName: pdv ? "Caisse PDV (espèces)" : "Caisse personnelle (espèces)",
      counterWalletName: pdv ? "Orange Money (PDV)" : null,
      customerName: pdv ? "Client exemple" : null,
      customerPhone: pdv ? "07 00 00 00 00" : null,
      personName: pdv ? null : "Personne exemple",
      motive: pdv ? null : "Motif exemple",
      category: kind === "custom" ? "Divers" : null,
      notes: "Observation exemple",
      commitment: kind === "repayment" || kind === "given" ? { direction: "receivable", principal: 120000, repaid: kind === "repayment" ? 70000 : 0, remaining: kind === "repayment" ? 50000 : 120000 } : null,
    },
    signatures: [],
  };
}

async function resizeLogo(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const max = 360;
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function TemplateEditor({
  id,
  initialName,
  kind,
  initialFormat,
  initialConfig,
  isDefault,
  version,
  archived,
}: {
  id: string;
  initialName: string;
  kind: ReceiptKind;
  initialFormat: ReceiptFormat;
  initialConfig: ReceiptConfig;
  isDefault: boolean;
  version: number;
  archived: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [format, setFormat] = useState<ReceiptFormat>(initialFormat);
  const [cfg, setCfg] = useState<ReceiptConfig>(initialConfig);
  const [ver, setVer] = useState(version);
  const [pending, start] = useTransition();
  const set = <K extends keyof ReceiptConfig>(k: K, v: ReceiptConfig[K]) => setCfg((c) => ({ ...c, [k]: v }));
  const snapshot = useMemo(() => sampleSnapshot(kind, format, cfg, name), [kind, format, cfg, name]);

  function save() {
    start(async () => {
      const r = await saveTemplate({ id, name, format, config: cfg });
      if (!r.ok) return void toast.error(r.error);
      setVer(r.version);
      toast.success(`Modèle enregistré (version ${r.version})`);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/recus" className="text-sm text-primary">
            ← Modèles
          </Link>
          <h1 className="text-2xl font-bold tracking-tight">{RECEIPT_KIND_LABELS[kind]}</h1>
          <p className="text-xs text-muted-foreground">
            Version {ver}
            {isDefault ? " · modèle par défaut" : ""}
            {archived ? " · archivé" : ""} — les reçus déjà émis ne sont jamais modifiés.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!isDefault && !archived && (
            <Button
              variant="outline"
              className="h-10"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await setDefaultTemplate(id);
                  if (!r.ok) return void toast.error(r.error);
                  toast.success("Défini par défaut");
                  router.refresh();
                })
              }
            >
              <Star /> Par défaut
            </Button>
          )}
          <NewTemplateButton kind={kind} fromId={id} label="Dupliquer" />
          {!isDefault && !archived && (
            <Button
              variant="ghost"
              className="h-10"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await archiveTemplate(id);
                  if (!r.ok) return void toast.error(r.error);
                  router.push("/recus");
                })
              }
            >
              <Archive /> Archiver
            </Button>
          )}
          <Button variant="outline" className="h-10" onClick={() => printReceipt("receipt-preview", format)}>
            <Printer /> Test d&apos;impression
          </Button>
          <Button className="h-10" disabled={pending} onClick={save}>
            <Save /> Enregistrer
          </Button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="space-y-4">
          <Section title="Général">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nom du modèle">
                <Input value={name} onChange={(e) => setName(e.target.value)} className="h-11" />
              </Field>
              <Field label="Format">
                <select value={format} onChange={(e) => setFormat(e.target.value as ReceiptFormat)} className="h-11 w-full rounded-lg border bg-white px-3">
                  {Object.entries(FORMAT_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Titre du reçu">
                <Input value={cfg.title} onChange={(e) => set("title", e.target.value)} className="h-11" />
              </Field>
              <Field label="Nom de l'établissement">
                <Input value={cfg.businessName} onChange={(e) => set("businessName", e.target.value)} className="h-11" />
              </Field>
              <Field label="Coordonnées (adresse, téléphone…)" wide>
                <Textarea value={cfg.contact} onChange={(e) => set("contact", e.target.value)} rows={2} />
              </Field>
              <Field label="Logo" wide>
                <div className="flex items-center gap-3">
                  {cfg.logo && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={cfg.logo} alt="" className="h-12 w-auto rounded border bg-white object-contain" />
                  )}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const data = await resizeLogo(f);
                      if (data.length > 400_000) return void toast.error("Logo trop lourd, choisissez une image plus simple");
                      set("logo", data);
                    }}
                    className="text-sm file:mr-2 file:rounded-lg file:border-0 file:bg-accent file:px-3 file:py-1.5"
                  />
                  {cfg.logo && (
                    <button type="button" className="text-sm text-danger underline" onClick={() => set("logo", null)}>
                      Retirer
                    </button>
                  )}
                </div>
              </Field>
            </div>
          </Section>

          <Section title="Couleurs et textes">
            <div className="grid grid-cols-3 gap-3">
              <ColorField label="Principale" value={cfg.primaryColor} onChange={(v) => set("primaryColor", v)} />
              <ColorField label="Accent" value={cfg.accentColor} onChange={(v) => set("accentColor", v)} />
              <ColorField label="Texte" value={cfg.textColor} onChange={(v) => set("textColor", v)} />
            </div>
            <div className="mt-3 grid grid-cols-3 gap-3">
              <RangeField label="Texte" value={cfg.fontSize} min={8} max={20} onChange={(v) => set("fontSize", v)} />
              <RangeField label="Titre" value={cfg.titleSize} min={10} max={32} onChange={(v) => set("titleSize", v)} />
              <RangeField label="Montant" value={cfg.amountSize} min={12} max={48} onChange={(v) => set("amountSize", v)} />
            </div>
          </Section>

          <Section title="Champs visibles">
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
              {FIELD_KEYS.map((k) => (
                <label key={k} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={cfg.fields[k]}
                    onChange={(e) => set("fields", { ...cfg.fields, [k]: e.target.checked })}
                    className="size-4 accent-[#1d4ed8]"
                  />
                  {FIELD_LABELS[k]}
                </label>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Toggle label="N° de reçu" checked={cfg.showReceiptNumber} onChange={(v) => set("showReceiptNumber", v)} />
              <Toggle label="Empreinte" checked={cfg.showFingerprint} onChange={(v) => set("showFingerprint", v)} />
              <Toggle label="Signature" checked={cfg.showSignature} onChange={(v) => set("showSignature", v)} />
              <Toggle label="Visa établissement" checked={cfg.showOwnerSignature} onChange={(v) => set("showOwnerSignature", v)} />
            </div>
          </Section>

          <Section title="Mentions et pied de page">
            <div className="grid gap-3">
              <Field label="Libellé de la zone de signature">
                <Input value={cfg.signatureLabel} onChange={(e) => set("signatureLabel", e.target.value)} className="h-11" />
              </Field>
              <Field label="Mentions">
                <Textarea value={cfg.mentions} onChange={(e) => set("mentions", e.target.value)} rows={2} />
              </Field>
              <Field label="Pied de page">
                <Textarea value={cfg.footer} onChange={(e) => set("footer", e.target.value)} rows={2} />
              </Field>
            </div>
          </Section>
        </div>

        <div className="lg:sticky lg:top-6 lg:self-start">
          <div className="mb-2 text-center text-xs font-medium text-muted-foreground uppercase">Aperçu instantané (données d&apos;exemple)</div>
          <div className="flex justify-center overflow-x-auto rounded-2xl bg-slate-200 p-4">
            <div className="origin-top shadow-xl" style={{ zoom: format === "A4" ? 0.55 : format === "A5" ? 0.75 : 1 }}>
              <ReceiptView snapshot={snapshot} fingerprint="0123456789abcdef0123" id="receipt-preview" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-white p-4 ring-1 ring-border">
      <h2 className="mb-3 font-semibold">{title}</h2>
      {children}
    </section>
  );
}
function Field({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={`space-y-1 ${wide ? "sm:col-span-2" : ""}`}>
      <Label>{label}</Label>
      {children}
    </div>
  );
}
function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-10 w-12 cursor-pointer rounded border" />
      {label}
    </label>
  );
}
function RangeField({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="space-y-1 text-sm">
      <span>
        {label} : {value}px
      </span>
      <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[#1d4ed8]" />
    </label>
  );
}
function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-[#1d4ed8]" />
      {label}
    </label>
  );
}
