import ExcelJS from "exceljs";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { getContext, scopePos } from "@/lib/tenancy/context";
import { can } from "@/lib/tenancy/permissions";
import { db } from "@/lib/db";
import { searchOperations, type OperationListItem } from "@/lib/ledger/queries";
import { parseOperationFilters } from "@/lib/filters";
import { formatAmount } from "@/lib/domain/money";
import { fmtDateTime } from "@/lib/tz";
import { audit } from "@/lib/ledger/core";

const MAX_ROWS = 5000;

export async function GET(req: Request) {
  const ctx = await getContext();
  if (!ctx) return new Response("Non autorisé", { status: 401 });
  if (!can(ctx.role, "report.export")) return new Response("Export réservé aux propriétaires et gérants", { status: 403 });
  const url = new URL(req.url);
  const sp = Object.fromEntries(url.searchParams) as Record<string, string>;
  const { filters, period } = parseOperationFilters(sp);
  const { items, total } = await searchOperations(db, ctx.orgId, { ...filters, posId: scopePos(ctx, sp.pos ?? (can(ctx.role, "pos.all") && !ctx.posLocked ? "all" : undefined)), limit: MAX_ROWS });
  const settings = await db.query(`SELECT business_name FROM app_settings WHERE org_id = $1`, [ctx.orgId]);
  const business = settings.rows[0]?.business_name ?? "PDV 360";
  const stamp = new Date().toISOString().slice(0, 10);
  await audit(db, ctx.orgId, "report.export", "report", null, { format: sp.format, filters: sp, rows: items.length });

  if (sp.format === "xlsx") {
    const buf = await toExcel(items, total, business, period.label);
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="pdv360-operations-${stamp}.xlsx"`,
        "Cache-Control": "private, no-store",
      },
    });
  }
  const pdf = await toPdf(items, total, business, period.label, items.length >= MAX_ROWS);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${sp.print ? "inline" : "attachment"}; filename="pdv360-operations-${stamp}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}

type Totals = { count: number; volume: number; fees: number; commissions: number };

async function toExcel(items: OperationListItem[], total: Totals, business: string, label: string) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "PDV 360";
  wb.created = new Date();
  const ws = wb.addWorksheet("Opérations", { views: [{ state: "frozen", ySplit: 4 }] });
  ws.addRow([`${business} — Opérations`]).font = { bold: true, size: 14 };
  ws.addRow([`Période : ${label} · ${total.count} opération(s) · Montant validé ${total.volume} F · Frais ${total.fees} F · Commissions ${total.commissions} F`]);
  ws.addRow([]);
  const header = ws.addRow([
    "Date",
    "Référence",
    "Réf. opérateur",
    "Type",
    "Périmètre",
    "Statut",
    "Service",
    "Portefeuille",
    "Contrepartie",
    "Personne / client",
    "Téléphone",
    "Catégorie",
    "Motif",
    "Montant (F)",
    "Frais (F)",
    "Commission (F)",
    "Espèces (F)",
  ]);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.eachCell((c) => (c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B1B3F" } }));
  for (const o of items) {
    ws.addRow([
      new Date(o.occurred_at),
      o.reference,
      o.external_ref ?? "",
      o.type_label,
      o.scope === "pdv" ? "PDV" : o.scope === "personal" ? "Personnel" : "Interne",
      o.status === "validated" ? "Validée" : "Annulée",
      o.service_name ?? "",
      o.wallet_name ?? "",
      o.counter_wallet_name ?? "",
      o.person_name ?? o.customer_name ?? "",
      o.customer_phone ?? "",
      o.category ?? "",
      o.motive ?? "",
      o.amount,
      o.fee,
      o.commission,
      o.cash_amount ?? "",
    ]);
  }
  ws.getColumn(1).numFmt = "dd/mm/yyyy hh:mm";
  for (const i of [14, 15, 16, 17]) ws.getColumn(i).numFmt = "#,##0";
  ws.columns.forEach((c, i) => (c.width = [18, 18, 18, 22, 11, 10, 14, 24, 22, 22, 14, 14, 28, 14, 11, 13, 13][i] ?? 14));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// pdf-lib (polices standard WinAnsi) : neutralise les caractères hors jeu.
function safe(s: string) {
  return s
    .replace(/[  ]/g, " ")
    .replace(/[→]/g, "->")
    .replace(/[−–—]/g, "-")
    .replace(/[’]/g, "'")
    .replace(/[^\x20-\x7e -ÿ€]/g, "");
}

async function toPdf(items: OperationListItem[], total: Totals, business: string, label: string, truncated: boolean) {
  const doc = await PDFDocument.create();
  doc.setTitle(`${business} — Opérations`);
  doc.setCreator("PDV 360");
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 842;
  const H = 595; // A4 paysage
  const M = 32;
  const cols: { title: string; w: number; get: (o: OperationListItem) => string; right?: boolean }[] = [
    { title: "Date", w: 78, get: (o) => fmtDateTime(o.occurred_at) },
    { title: "Référence", w: 88, get: (o) => o.reference },
    { title: "Type", w: 100, get: (o) => o.type_label + (o.status === "voided" ? " (annulée)" : "") },
    { title: "Service / portefeuille", w: 120, get: (o) => o.service_name ?? o.wallet_name ?? "" },
    { title: "Personne / client", w: 110, get: (o) => o.person_name ?? o.customer_name ?? "" },
    { title: "Réf. op. / motif", w: 110, get: (o) => o.external_ref ?? o.motive ?? "" },
    { title: "Montant", w: 70, get: (o) => formatAmount(o.amount), right: true },
    { title: "Frais", w: 50, get: (o) => (o.fee ? formatAmount(o.fee, false) : ""), right: true },
    { title: "Comm.", w: 52, get: (o) => (o.commission ? formatAmount(o.commission, false) : ""), right: true },
  ];
  const fit = (t: string, f: PDFFont, size: number, w: number) => {
    let s = safe(t);
    while (s.length > 0 && f.widthOfTextAtSize(s, size) > w - 4) s = s.slice(0, -1);
    return s;
  };
  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;
  let pageNo = 1;
  const drawHeader = () => {
    page.drawRectangle({ x: 0, y: H - 56, width: W, height: 56, color: rgb(0.043, 0.106, 0.247) });
    page.drawText(safe(`${business} — Rapport des opérations`), { x: M, y: H - 30, size: 14, font: bold, color: rgb(1, 1, 1) });
    page.drawText(safe(`${label} · édité le ${fmtDateTime(new Date())} · page ${pageNo}`), { x: M, y: H - 46, size: 9, font, color: rgb(0.78, 0.83, 0.99) });
    y = H - 76;
    let x = M;
    for (const c of cols) {
      const tw = bold.widthOfTextAtSize(c.title, 8);
      page.drawText(safe(c.title), { x: c.right ? x + c.w - tw - 2 : x + 2, y, size: 8, font: bold, color: rgb(0.36, 0.42, 0.52) });
      x += c.w;
    }
    y -= 6;
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.8, color: rgb(0.85, 0.88, 0.92) });
    y -= 12;
  };
  drawHeader();
  for (const o of items) {
    if (y < M + 50) {
      page = doc.addPage([W, H]);
      pageNo++;
      drawHeader();
    }
    let x = M;
    const voided = o.status === "voided";
    for (const c of cols) {
      const t = fit(c.get(o), font, 8, c.w);
      const tw = font.widthOfTextAtSize(t, 8);
      page.drawText(t, { x: c.right ? x + c.w - tw - 2 : x + 2, y, size: 8, font, color: voided ? rgb(0.6, 0.6, 0.6) : rgb(0.07, 0.09, 0.15) });
      x += c.w;
    }
    y -= 14;
  }
  if (y < M + 70) {
    page = doc.addPage([W, H]);
    pageNo++;
    drawHeader();
  }
  y -= 8;
  page.drawLine({ start: { x: M, y: y + 10 }, end: { x: W - M, y: y + 10 }, thickness: 0.8, color: rgb(0.85, 0.88, 0.92) });
  const summary = [
    `Opérations : ${total.count}`,
    `Montant transactionnel validé : ${formatAmount(total.volume)}`,
    `Frais perçus : ${formatAmount(total.fees)}`,
    `Commissions : ${formatAmount(total.commissions)}`,
    `Revenu PDV : ${formatAmount(total.fees + total.commissions)}`,
  ].join("   ·   ");
  page.drawText(safe(summary), { x: M, y, size: 9, font: bold });
  page.drawText(
    safe("Le montant transactionnel n'est pas un bénéfice. Les opérations annulées sont listées en gris et exclues des totaux." + (truncated ? ` Export limité à ${MAX_ROWS} lignes.` : "")),
    { x: M, y: y - 14, size: 7.5, font, color: rgb(0.36, 0.42, 0.52) },
  );
  return Buffer.from(await doc.save());
}
