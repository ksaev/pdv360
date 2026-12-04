"use client";
import type { ReceiptFormat } from "./types";
import { FORMAT_SIZE } from "./types";

const PX_PER_MM = 96 / 25.4;

/** Impression : format de page exact (rouleau thermique = hauteur mesurée). */
export function printReceipt(targetId: string, format: ReceiptFormat) {
  const el = document.getElementById(targetId);
  if (!el) return;
  const size = FORMAT_SIZE[format];
  const heightMm = size.height ?? Math.ceil(el.getBoundingClientRect().height / PX_PER_MM) + 2;
  const style = document.createElement("style");
  style.id = "receipt-print-style";
  style.textContent = `
    @page { size: ${size.width}mm ${heightMm}mm; margin: 0; }
    @media print {
      html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
      body * { visibility: hidden !important; }
      #${targetId}, #${targetId} * { visibility: visible !important; }
      #${targetId} { position: absolute; left: 0; top: 0; box-shadow: none !important; }
    }`;
  document.getElementById("receipt-print-style")?.remove();
  document.head.appendChild(style);
  window.print();
}

function download(dataUrl: string, filename: string) {
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** PNG ou PDF fidèles à l'aperçu (rendu du même composant). */
export async function exportReceipt(
  el: HTMLElement,
  kind: "png" | "pdf",
  number: string,
  size: { width: number; height: number | null },
) {
  const { toPng } = await import("html-to-image");
  const png = await toPng(el, { pixelRatio: 3, backgroundColor: "#ffffff", cacheBust: true });
  if (kind === "png") {
    download(png, `${number}.png`);
    return;
  }
  const { jsPDF } = await import("jspdf");
  const rect = el.getBoundingClientRect();
  const hMm = size.height ?? rect.height / PX_PER_MM;
  const wMm = size.width;
  const pdf = new jsPDF({ unit: "mm", format: [wMm, hMm], orientation: hMm >= wMm ? "portrait" : "landscape", compress: true });
  pdf.setProperties({ title: `Reçu ${number}`, creator: "MON FLUX" });
  pdf.addImage(png, "PNG", 0, 0, wMm, Math.min(hMm, (rect.height / rect.width) * wMm));
  pdf.save(`${number}.pdf`);
}
