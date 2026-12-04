// Lignes affichées sur un reçu, calculées UNIQUEMENT depuis l'instantané figé.
import { formatAmount } from "../domain/money";
import { fmtDateTime } from "../tz";
import type { FieldKey, ReceiptSnapshot } from "./types";

export type ReceiptRow = { key: FieldKey; label: string; value: string; emphasis?: boolean };

function dt(iso: string) {
  return fmtDateTime(iso);
}

export function formatReceiptDate(iso: string) {
  return dt(iso);
}

export function receiptRows(s: ReceiptSnapshot): ReceiptRow[] {
  const o = s.operation;
  const f = s.config.fields;
  const rows: ReceiptRow[] = [];
  const push = (key: FieldKey, label: string, value: string | null | undefined, emphasis = false) => {
    if (!f[key]) return;
    if (value === null || value === undefined || value === "") return;
    rows.push({ key, label, value, emphasis });
  };
  push("reference", "Référence", o.reference);
  push("externalRef", "Réf. opérateur", o.externalRef);
  push("date", "Date", dt(o.occurredAt));
  push("operationType", "Opération", o.typeLabel);
  push("service", "Opérateur", o.serviceName);
  if (o.posName) push("wallet", "Point de vente", o.posName);
  push("customer", "Client", o.customerName);
  push("customerPhone", "Téléphone", o.customerPhone);
  push("person", "Personne", o.personName);
  push("wallet", "Compte", o.type === "transfer" ? `${o.walletName} → ${o.counterWalletName}` : (o.type === "deposit" || o.type === "withdrawal") ? o.counterWalletName : o.walletName);
  push("category", "Catégorie", o.category);
  push("motive", "Motif", o.motive);
  const amountLabel =
    o.type === "deposit" ? "Montant déposé" : o.type === "withdrawal" ? "Montant retiré" : o.type === "repayment" ? "Montant remboursé" : "Montant";
  push("amount", amountLabel, formatAmount(o.amount), true);
  if (o.type === "deposit" || o.type === "withdrawal") {
    push("fee", "Frais", formatAmount(o.fee));
    push("commission", "Commission", formatAmount(o.commission));
    if (o.type === "deposit") push("total", "Total encaissé", formatAmount(o.cashAmount ?? o.amount + o.fee), true);
    if (o.type === "withdrawal") push("cashGiven", "Espèces remises", formatAmount(o.cashAmount ?? o.amount - o.fee), true);
  }
  if (o.commitment) {
    const c = o.commitment;
    push("commitment", c.direction === "receivable" ? "Montant initial dû" : "Montant initial", formatAmount(c.principal));
    if (c.repaid > 0) push("commitment", "Total remboursé", formatAmount(c.repaid));
    push("commitment", "Reste à payer", formatAmount(c.remaining), true);
  }
  push("notes", "Observations", o.notes);
  push(
    "status",
    "Statut",
    s.provisional
      ? "Enregistrée sur l'appareil — non synchronisée"
      : o.status !== "validated"
        ? "Annulée"
        : o.origin === "offline"
          ? "Enregistrée hors ligne — synchronisée"
          : "Enregistrée",
  );
  return rows;
}
