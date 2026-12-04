// Reçu PDV 360 → octets ESC/POS (à partir de l'instantané figé, comme l'affichage).
import { receiptRows, formatReceiptDate } from "../receipts/rows";
import type { ReceiptSnapshot } from "../receipts/types";
import { EscPos, type Charset, type PaperWidth } from "./escpos";

export type RasterImage = { bits: Uint8Array; widthBytes: number; height: number };

export function receiptToEscPos(
  s: ReceiptSnapshot,
  opts: { paper: PaperWidth; charset: Charset; logo?: RasterImage | null; fingerprint?: string | null; voided?: boolean },
): Uint8Array {
  const p = new EscPos(opts.paper, opts.charset);
  const c = s.config;
  p.align("center");
  if (opts.logo) p.raster(opts.logo.bits, opts.logo.widthBytes, opts.logo.height).feed(1);
  p.bold(true).size(2).para(c.businessName || "PDV 360", 2).size(1).bold(false);
  if (c.contact) p.para(c.contact);
  p.feed(1);
  if (s.provisional) p.bold(true).para("*** RECU PROVISOIRE ***").para("Non synchronise - sans valeur de preuve").bold(false);
  if (opts.voided) p.bold(true).para("*** OPERATION ANNULEE ***").bold(false);
  p.bold(true).para(c.title || s.operation.typeLabel).bold(false);
  if (c.showReceiptNumber) p.line(`N° ${s.number}`);
  p.line(formatReceiptDate(s.issuedAt));
  p.align("left").rule();
  for (const r of receiptRows(s)) {
    if (r.emphasis) p.bold(true);
    p.pair(r.label, r.value);
    if (r.emphasis) p.bold(false);
  }
  p.rule();
  if (c.mentions) p.para(c.mentions);
  if (s.signatures.length) for (const sg of s.signatures) p.line(`Signé par ${sg.signerName}`);
  if (s.verify?.url) {
    p.align("center").feed(1).qr(s.verify.url, opts.paper === 58 ? 5 : 6).feed(1);
    p.para("Scannez pour vérifier ce reçu.");
    p.para("Le QR ne prouve pas l'exécution du transfert par l'opérateur.");
  }
  if (c.showFingerprint && opts.fingerprint) p.align("center").line(`SHA-256 ${opts.fingerprint.slice(0, 16)}`);
  p.align("center");
  if (c.footer) p.para(c.footer);
  p.line("Émis avec PDV 360 - by KSTA GROUP");
  return p.cut().build();
}

/** Page de test : jeux de caractères, alignements, tailles, QR, coupe. */
export function testPage(paper: PaperWidth, charset: Charset, logo?: RasterImage | null): Uint8Array {
  const p = new EscPos(paper, charset);
  p.align("center");
  if (logo) p.raster(logo.bits, logo.widthBytes, logo.height).feed(1);
  p.bold(true).size(2).line("PDV 360").size(1).line("Page de test").bold(false);
  p.line(`Papier ${paper} mm - ${p.columns} colonnes`);
  p.line(`Jeu de caracteres : ${charset === "cp850" ? "PC850" : "ASCII"}`);
  p.align("left").rule("=");
  p.line("0123456789".repeat(Math.ceil(p.columns / 10)).slice(0, p.columns));
  p.line("Accents : é è à ç ê ô ù É");
  p.pair("Montant", "125 000 FCFA");
  p.bold(true).pair("Total", "126 000 FCFA").bold(false);
  p.align("right").line("Aligné à droite").align("left");
  p.rule("=");
  p.align("center").line("QR code de test :").qr("https://example.com/pdv360-test", 5).feed(1);
  p.line("Si le QR n'apparait pas, votre");
  p.line("imprimante ne gere pas GS ( k.");
  p.line("Emis avec PDV 360 - by KSTA GROUP");
  return p.cut().build();
}
