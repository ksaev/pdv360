// Règles métier : traduction d'une opération en mouvements de fonds.
//
// Vocabulaire (à ne jamais confondre) :
//  * montant transactionnel (amount) : somme qui transite pour le client ;
//    ce n'est NI un bénéfice NI un chiffre d'affaires ;
//  * frais (fee) : somme perçue du client par le PDV → revenu ;
//  * commission : rémunération versée par l'opérateur → revenu ;
//  * revenu PDV = frais + commission (jamais le montant transactionnel).
//
// Chaque portefeuille (espèces ≠ électronique, PDV ≠ personnel) a son propre
// solde = somme des mouvements des opérations validées.

export type OpType =
  | "deposit"
  | "withdrawal"
  | "commission_payout"
  | "received"
  | "given"
  | "expense"
  | "advance"
  | "repayment"
  | "transfer_for_other"
  | "transfer"
  | "opening"
  | "adjustment"
  | "partner_in"
  | "partner_out";

export const PDV_TYPES: OpType[] = ["deposit", "withdrawal", "commission_payout"];
export const PERSONAL_TYPES: OpType[] = [
  "received",
  "given",
  "expense",
  "advance",
  "repayment",
  "transfer_for_other",
];
export const INTERNAL_TYPES: OpType[] = ["transfer", "opening", "adjustment", "partner_in", "partner_out"];

export const TYPE_LABELS: Record<OpType, string> = {
  deposit: "Dépôt",
  withdrawal: "Retrait",
  commission_payout: "Versement de commissions",
  received: "Argent reçu",
  given: "Argent remis",
  expense: "Dépense",
  advance: "Avance",
  repayment: "Remboursement",
  transfer_for_other: "Transfert pour autrui",
  transfer: "Transfert entre portefeuilles",
  opening: "Solde d'ouverture",
  adjustment: "Ajustement / écart",
  partner_in: "Reçu d'un associé",
  partner_out: "Versé à un associé",
};

export function scopeOf(type: OpType): "pdv" | "personal" | "internal" {
  if (PDV_TYPES.includes(type)) return "pdv";
  if (PERSONAL_TYPES.includes(type)) return "personal";
  return "internal";
}

export type Movement = { walletId: string; amount: number; label: string };

export type MovementInput =
  | {
      type: "deposit" | "withdrawal";
      amount: number;
      fee: number;
      commission: number;
      commissionCredited: boolean;
      cashWalletId: string; // caisse espèces PDV
      floatWalletId: string; // portefeuille électronique du service
    }
  | { type: "commission_payout"; amount: number; walletId: string }
  | {
      type: "received" | "given" | "expense" | "advance" | "transfer_for_other";
      amount: number;
      walletId: string;
    }
  | { type: "repayment"; amount: number; walletId: string; direction: "receivable" | "payable" }
  | { type: "transfer"; amount: number; fromWalletId: string; toWalletId: string }
  | { type: "opening" | "adjustment"; amount: number; walletId: string; sign: 1 | -1 }
  | { type: "partner_in" | "partner_out"; amount: number; walletId: string };

export class BusinessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BusinessError";
  }
}

function assertPositiveInt(n: number, label: string) {
  if (!Number.isSafeInteger(n) || n <= 0) throw new BusinessError(`${label} : montant invalide`);
}
function assertNonNegInt(n: number, label: string) {
  if (!Number.isSafeInteger(n) || n < 0) throw new BusinessError(`${label} : montant invalide`);
}

export type ComputedOperation = {
  movements: Movement[];
  /** Dépôt : total encaissé en espèces ; retrait : espèces remises au client. */
  cashAmount: number | null;
  /** Revenu PDV de l'opération (frais + commission), 0 hors PDV. */
  revenue: number;
};

export function computeMovements(input: MovementInput): ComputedOperation {
  assertPositiveInt(input.amount, "Montant");
  switch (input.type) {
    case "deposit": {
      assertNonNegInt(input.fee, "Frais");
      assertNonNegInt(input.commission, "Commission");
      if (input.cashWalletId === input.floatWalletId)
        throw new BusinessError("La caisse espèces et le portefeuille électronique doivent être distincts");
      // Le client remet amount + frais en espèces ; le PDV crédite le client
      // depuis son portefeuille électronique (float) du montant déposé.
      const cashIn = input.amount + input.fee;
      const movements: Movement[] = [
        { walletId: input.cashWalletId, amount: cashIn, label: "Espèces encaissées (dépôt)" },
        { walletId: input.floatWalletId, amount: -input.amount, label: "Crédit du compte client" },
      ];
      if (input.commissionCredited && input.commission > 0)
        movements.push({ walletId: input.floatWalletId, amount: input.commission, label: "Commission créditée" });
      return { movements, cashAmount: cashIn, revenue: input.fee + input.commission };
    }
    case "withdrawal": {
      assertNonNegInt(input.fee, "Frais");
      assertNonNegInt(input.commission, "Commission");
      if (input.cashWalletId === input.floatWalletId)
        throw new BusinessError("La caisse espèces et le portefeuille électronique doivent être distincts");
      if (input.fee >= input.amount)
        throw new BusinessError("Les frais ne peuvent pas atteindre le montant du retrait");
      // Le client transfère amount vers le portefeuille du PDV ; le PDV lui
      // remet amount - frais en espèces (frais retenus = revenu).
      const cashOut = input.amount - input.fee;
      const movements: Movement[] = [
        { walletId: input.floatWalletId, amount: input.amount, label: "Réception du retrait client" },
        { walletId: input.cashWalletId, amount: -cashOut, label: "Espèces remises (retrait)" },
      ];
      if (input.commissionCredited && input.commission > 0)
        movements.push({ walletId: input.floatWalletId, amount: input.commission, label: "Commission créditée" });
      return { movements, cashAmount: cashOut, revenue: input.fee + input.commission };
    }
    case "commission_payout":
      // Encaissement de commissions déjà comptées en revenu : ce n'est pas un
      // nouveau revenu, seulement l'arrivée de fonds dus.
      return {
        movements: [{ walletId: input.walletId, amount: input.amount, label: "Versement de commissions" }],
        cashAmount: null,
        revenue: 0,
      };
    case "received":
      return {
        movements: [{ walletId: input.walletId, amount: input.amount, label: "Argent reçu" }],
        cashAmount: null,
        revenue: 0,
      };
    case "given":
    case "expense":
    case "advance":
    case "transfer_for_other": {
      const labels = {
        given: "Argent remis",
        expense: "Dépense",
        advance: "Avance consentie",
        transfer_for_other: "Transfert pour autrui",
      } as const;
      return {
        movements: [{ walletId: input.walletId, amount: -input.amount, label: labels[input.type] }],
        cashAmount: null,
        revenue: 0,
      };
    }
    case "repayment": {
      const sign = input.direction === "receivable" ? 1 : -1;
      return {
        movements: [
          {
            walletId: input.walletId,
            amount: sign * input.amount,
            label: sign > 0 ? "Remboursement reçu" : "Remboursement effectué",
          },
        ],
        cashAmount: null,
        revenue: 0,
      };
    }
    case "transfer":
      if (input.fromWalletId === input.toWalletId)
        throw new BusinessError("Choisissez deux portefeuilles différents");
      return {
        movements: [
          { walletId: input.fromWalletId, amount: -input.amount, label: "Transfert sortant" },
          { walletId: input.toWalletId, amount: input.amount, label: "Transfert entrant" },
        ],
        cashAmount: null,
        revenue: 0,
      };
    // Fonds d'un associé : ni revenu ni dépense, la contrepartie est suivie dans le compte associé.
    case "partner_in":
    case "partner_out":
      return {
        movements: [
          {
            walletId: input.walletId,
            amount: input.type === "partner_in" ? input.amount : -input.amount,
            label: input.type === "partner_in" ? "Fonds reçus d'un associé" : "Fonds versés à un associé",
          },
        ],
        cashAmount: null,
        revenue: 0,
      };
    case "opening":
    case "adjustment":
      return {
        movements: [
          {
            walletId: input.walletId,
            amount: input.sign * input.amount,
            label: input.type === "opening" ? "Solde d'ouverture" : input.sign > 0 ? "Ajustement (+)" : "Ajustement (−)",
          },
        ],
        cashAmount: null,
        revenue: 0,
      };
  }
}

/** Contrôle : la somme des mouvements d'une opération doit correspondre aux flux attendus. */
export function netEffect(movements: Movement[]): number {
  return movements.reduce((s, m) => s + m.amount, 0);
}
