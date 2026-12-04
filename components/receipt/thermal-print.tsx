"use client";
import { useState, useSyncExternalStore } from "react";
import { Printer, Settings2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { ReceiptSnapshot } from "@/lib/receipts/types";
import { DOTS, type Charset, type PaperWidth } from "@/lib/print/escpos";
import { receiptToEscPos, testPage } from "@/lib/print/receipt-escpos";
import { available, rasterizeImage, sendToPrinter, type TransportKind } from "@/lib/print/transports";

type Prefs = { transport: TransportKind; paper: PaperWidth; charset: Charset; baud: number; logo: boolean };
const KEY = "pdv360:printer";
const DEFAULTS: Prefs = { transport: "bluetooth", paper: 58, charset: "ascii", baud: 9600, logo: true };

const EVENT = "pdv360:printer";
const noop = () => () => {};
function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}
function parsePrefs(raw: string, format: string, a: Record<TransportKind, boolean>): Prefs {
  let p: Prefs = DEFAULTS;
  try {
    p = { ...DEFAULTS, ...(raw ? (JSON.parse(raw) as Partial<Prefs>) : format === "80mm" ? { paper: 80 as PaperWidth } : {}) };
  } catch {}
  if (!a[p.transport]) p = { ...p, transport: a.native ? "native" : a.bluetooth ? "bluetooth" : "serial" };
  return p;
}

/** Impression directe ESC/POS (Bluetooth, USB série, ou application Android). */
export function ThermalPrint({ snapshot, fingerprint, voided }: { snapshot: ReceiptSnapshot; fingerprint?: string | null; voided?: boolean }) {
  // Capacités du navigateur et réglages enregistrés : lus côté client uniquement (rendu serveur = rien de disponible).
  const availKey = useSyncExternalStore(
    noop,
    () => {
      const a = available();
      return `${+a.serial}${+a.bluetooth}${+a.native}`;
    },
    () => "000",
  );
  const avail: Record<TransportKind, boolean> = { serial: availKey[0] === "1", bluetooth: availKey[1] === "1", native: availKey[2] === "1" };
  const raw = useSyncExternalStore(subscribe, () => localStorage.getItem(KEY) ?? "", () => "");
  const prefs = parsePrefs(raw, snapshot.format, avail);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const update = (p: Partial<Prefs>) => {
    localStorage.setItem(KEY, JSON.stringify({ ...prefs, ...p }));
    window.dispatchEvent(new Event(EVENT));
  };
  const any = avail.serial || avail.bluetooth || avail.native;

  async function print(kind: "receipt" | "test") {
    if (!avail[prefs.transport]) return void toast.error("Ce mode de connexion n'est pas disponible dans ce navigateur");
    setBusy(true);
    try {
      const logo = prefs.logo ? await rasterizeImage("/brand/logo/pdv360-recu-thermique.svg", Math.round(DOTS[prefs.paper] * 0.6)).catch(() => null) : null;
      const data =
        kind === "test"
          ? testPage(prefs.paper, prefs.charset, logo)
          : receiptToEscPos(snapshot, { paper: prefs.paper, charset: prefs.charset, logo, fingerprint, voided });
      await sendToPrinter(prefs.transport, data, { baudRate: prefs.baud });
      toast.success(kind === "test" ? "Page de test envoyée" : "Reçu envoyé à l'imprimante");
    } catch (e) {
      const msg = (e as Error)?.message ?? "";
      if (/cancel|No port selected|User cancelled|chooser/i.test(msg)) return;
      toast.error(`Impression impossible : ${msg || "imprimante injoignable"}`);
    } finally {
      setBusy(false);
    }
  }

  if (!any)
    return (
      <span className="hidden text-xs text-muted-foreground lg:inline" title="Web Bluetooth / Web Serial non disponibles">
        Thermique direct : utilisez Chrome ou l&apos;application Android
      </span>
    );

  const sel = "h-9 rounded-lg border bg-card px-2 text-sm";
  return (
    <div className="relative flex items-center gap-1">
      <Button variant="outline" className="h-10" disabled={busy} onClick={() => print("receipt")}>
        <Printer /> Thermique direct
      </Button>
      <Button variant="ghost" size="icon" className="size-10" aria-label="Réglages de l'imprimante thermique" onClick={() => setOpen(!open)}>
        <Settings2 />
      </Button>
      {open && (
        <div className="absolute top-12 right-0 z-20 w-72 space-y-2.5 rounded-xl bg-card p-3 text-sm shadow-xl ring-1 ring-border">
          <label className="flex items-center justify-between gap-2">
            Connexion
            <select className={sel} value={prefs.transport} onChange={(e) => update({ transport: e.target.value as TransportKind })}>
              {avail.bluetooth && <option value="bluetooth">Bluetooth (BLE)</option>}
              {avail.serial && <option value="serial">USB / série</option>}
              {avail.native && <option value="native">Application Android</option>}
            </select>
          </label>
          <label className="flex items-center justify-between gap-2">
            Papier
            <select className={sel} value={prefs.paper} onChange={(e) => update({ paper: Number(e.target.value) as PaperWidth })}>
              <option value={58}>58 mm</option>
              <option value={80}>80 mm</option>
            </select>
          </label>
          <label className="flex items-center justify-between gap-2">
            Accents
            <select className={sel} value={prefs.charset} onChange={(e) => update({ charset: e.target.value as Charset })}>
              <option value="ascii">Sans accents (sûr)</option>
              <option value="cp850">PC850 (si supporté)</option>
            </select>
          </label>
          {prefs.transport === "serial" && (
            <label className="flex items-center justify-between gap-2">
              Débit (bauds)
              <select className={sel} value={prefs.baud} onChange={(e) => update({ baud: Number(e.target.value) })}>
                {[9600, 19200, 38400, 115200].map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={prefs.logo} onChange={(e) => update({ logo: e.target.checked })} className="size-4" /> Imprimer le logo
          </label>
          <Button variant="outline" className="h-9 w-full" disabled={busy} onClick={() => print("test")}>
            Page de test
          </Button>
          <p className="text-[11px] leading-snug text-muted-foreground">
            Imprimantes ESC/POS 58/80 mm. La compatibilité dépend du modèle : validez le vôtre avec la page de test. À défaut, utilisez « Imprimer » (impression système).
          </p>
        </div>
      )}
    </div>
  );
}
