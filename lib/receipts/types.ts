// Modèles et instantanés de reçus (partagé client / serveur).

export type ReceiptKind = "deposit" | "withdrawal" | "received" | "given" | "repayment" | "custom";
export type ReceiptFormat = "58mm" | "80mm" | "A5" | "A4";

export const RECEIPT_KIND_LABELS: Record<ReceiptKind, string> = {
  deposit: "Reçu de dépôt",
  withdrawal: "Reçu de retrait",
  received: "Reçu d'argent reçu",
  given: "Reçu d'argent remis",
  repayment: "Reçu de remboursement",
  custom: "Reçu personnalisé",
};

export const FORMAT_LABELS: Record<ReceiptFormat, string> = {
  "58mm": "Thermique 58 mm",
  "80mm": "Thermique 80 mm",
  A5: "A5",
  A4: "A4",
};

/** Dimensions physiques (mm). Hauteur null = rouleau continu. */
export const FORMAT_SIZE: Record<ReceiptFormat, { width: number; height: number | null; padding: number }> = {
  "58mm": { width: 58, height: null, padding: 3 },
  "80mm": { width: 80, height: null, padding: 4 },
  A5: { width: 148, height: 210, padding: 12 },
  A4: { width: 210, height: 297, padding: 18 },
};

export const FIELD_KEYS = [
  "reference",
  "externalRef",
  "date",
  "operationType",
  "service",
  "customer",
  "customerPhone",
  "person",
  "amount",
  "fee",
  "commission",
  "total",
  "cashGiven",
  "wallet",
  "motive",
  "category",
  "commitment",
  "notes",
  "status",
] as const;
export type FieldKey = (typeof FIELD_KEYS)[number];

export const FIELD_LABELS: Record<FieldKey, string> = {
  reference: "Référence MON FLUX",
  externalRef: "Référence opérateur",
  date: "Date et heure",
  operationType: "Type d'opération",
  service: "Service",
  customer: "Nom du client",
  customerPhone: "Téléphone du client",
  person: "Personne",
  amount: "Montant",
  fee: "Frais",
  commission: "Commission (interne)",
  total: "Total encaissé",
  cashGiven: "Espèces remises",
  wallet: "Portefeuille",
  motive: "Motif",
  category: "Catégorie",
  commitment: "Solde de l'engagement",
  notes: "Observations",
  status: "Statut",
};

export type ReceiptConfig = {
  title: string;
  businessName: string;
  contact: string; // multi-ligne
  logo: string | null; // data URL (copiée dans chaque reçu émis)
  primaryColor: string;
  accentColor: string;
  textColor: string;
  fontSize: number; // px de base
  titleSize: number; // px
  amountSize: number; // px du montant principal
  fields: Record<FieldKey, boolean>;
  mentions: string;
  footer: string;
  showSignature: boolean;
  signatureLabel: string;
  showOwnerSignature: boolean;
  showReceiptNumber: boolean;
  showFingerprint: boolean;
};

export type SnapshotSignature = { signerName: string; signerRole: string | null; signedAt: string; dataUrl: string };

export type ReceiptOperation = {
  reference: string;
  externalRef: string | null;
  type: string;
  typeLabel: string;
  status: "validated" | "voided";
  occurredAt: string; // ISO
  amount: number;
  fee: number;
  commission: number;
  cashAmount: number | null;
  serviceName: string | null;
  walletName: string | null;
  counterWalletName: string | null;
  customerName: string | null;
  customerPhone: string | null;
  personName: string | null;
  motive: string | null;
  category: string | null;
  notes: string | null;
  /** Point de vente (reçus PDV 360, v2) */
  posName?: string | null;
  /** 'offline' : saisie hors connexion puis synchronisée */
  origin?: "online" | "offline";
  commitment: {
    direction: "receivable" | "payable";
    principal: number;
    repaid: number; // cumul validé à l'émission (incluant cette opération)
    remaining: number;
  } | null;
};

export type ReceiptSnapshot = {
  v: 1 | 2;
  number: string;
  issuedAt: string;
  format: ReceiptFormat;
  kind: ReceiptKind;
  template: { id: string | null; name: string; version: number | null };
  config: ReceiptConfig;
  operation: ReceiptOperation;
  signatures: SnapshotSignature[];
  /** Vérification publique (QR) — absente sur un reçu provisoire hors ligne */
  verify?: { url: string; token: string } | null;
  /** Reçu provisoire généré sur l'appareil avant synchronisation */
  provisional?: boolean;
};

const ALL_ON = Object.fromEntries(FIELD_KEYS.map((k) => [k, true])) as Record<FieldKey, boolean>;

export function defaultFields(kind: ReceiptKind): Record<FieldKey, boolean> {
  const f = { ...ALL_ON, commission: false, notes: false };
  if (kind === "deposit") return { ...f, cashGiven: false, person: false, commitment: false, motive: false, category: false };
  if (kind === "withdrawal") return { ...f, total: false, person: false, commitment: false, motive: false, category: false };
  return {
    ...f,
    externalRef: false,
    service: false,
    customer: false,
    customerPhone: false,
    fee: false,
    total: false,
    cashGiven: false,
    category: kind === "custom",
  };
}

export function defaultConfig(kind: ReceiptKind, businessName = "PDV 360"): ReceiptConfig {
  return {
    title: RECEIPT_KIND_LABELS[kind].toUpperCase(),
    businessName,
    contact: "",
    logo: null,
    primaryColor: "#0b1b3f",
    accentColor: "#1d4ed8",
    textColor: "#111827",
    fontSize: 12,
    titleSize: 15,
    amountSize: 22,
    fields: defaultFields(kind),
    mentions: kind === "deposit" || kind === "withdrawal" ? "Vérifiez votre solde avant de quitter le guichet." : "",
    footer: "Merci de votre confiance.",
    showSignature: kind !== "deposit" && kind !== "withdrawal",
    signatureLabel: "Signature de la personne",
    showOwnerSignature: false,
    showReceiptNumber: true,
    showFingerprint: true,
  };
}

/** Type de reçu par défaut selon le type d'opération. */
export function receiptKindFor(type: string): ReceiptKind {
  switch (type) {
    case "deposit":
      return "deposit";
    case "withdrawal":
      return "withdrawal";
    case "received":
      return "received";
    case "given":
    case "advance":
    case "transfer_for_other":
      return "given";
    case "repayment":
      return "repayment";
    default:
      return "custom";
  }
}

/** Normalise une config partielle (anciens modèles, saisie) en config complète. */
export function normalizeConfig(kind: ReceiptKind, raw: Partial<ReceiptConfig> | null | undefined): ReceiptConfig {
  const d = defaultConfig(kind);
  const c = { ...d, ...(raw ?? {}) };
  c.fields = { ...d.fields, ...(raw?.fields ?? {}) };
  c.fontSize = clamp(Number(c.fontSize) || d.fontSize, 8, 20);
  c.titleSize = clamp(Number(c.titleSize) || d.titleSize, 10, 32);
  c.amountSize = clamp(Number(c.amountSize) || d.amountSize, 12, 48);
  return c;
}

function clamp(n: number, a: number, b: number) {
  return Math.min(b, Math.max(a, n));
}
