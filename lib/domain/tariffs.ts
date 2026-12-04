// Grille tarifaire par service, type d'opération et tranche de montant.

export type TariffRule = {
  id: string;
  service_id: string;
  operation: "deposit" | "withdrawal";
  kind: "fee" | "commission";
  min_amount: number;
  max_amount: number | null;
  mode: "fixed" | "percent";
  /** fixed : F CFA ; percent : points de base (100 = 1 %) */
  value: number;
};

/** Trouve la règle applicable (tranche la plus précise si chevauchement). */
export function findRule(
  rules: TariffRule[],
  serviceId: string,
  operation: TariffRule["operation"],
  kind: TariffRule["kind"],
  amount: number,
): TariffRule | null {
  const candidates = rules.filter(
    (r) =>
      r.service_id === serviceId &&
      r.operation === operation &&
      r.kind === kind &&
      amount >= Number(r.min_amount) &&
      (r.max_amount === null || amount <= Number(r.max_amount)),
  );
  if (candidates.length === 0) return null;
  // Tranche la plus étroite d'abord, puis min le plus élevé.
  candidates.sort((a, b) => {
    const wa = a.max_amount === null ? Infinity : Number(a.max_amount) - Number(a.min_amount);
    const wb = b.max_amount === null ? Infinity : Number(b.max_amount) - Number(b.min_amount);
    if (wa !== wb) return wa - wb;
    return Number(b.min_amount) - Number(a.min_amount);
  });
  return candidates[0];
}

export function applyRule(rule: TariffRule | null, amount: number): number {
  if (!rule) return 0;
  if (rule.mode === "fixed") return Number(rule.value);
  // Arrondi à l'unité la plus proche (F CFA sans centimes)
  return Math.round((amount * Number(rule.value)) / 10000);
}

export function computeTariff(
  rules: TariffRule[],
  serviceId: string,
  operation: TariffRule["operation"],
  amount: number,
): { fee: number; commission: number; feeRule: TariffRule | null; commissionRule: TariffRule | null } {
  const feeRule = findRule(rules, serviceId, operation, "fee", amount);
  const commissionRule = findRule(rules, serviceId, operation, "commission", amount);
  return {
    fee: applyRule(feeRule, amount),
    commission: applyRule(commissionRule, amount),
    feeRule,
    commissionRule,
  };
}

export function describeRule(r: Pick<TariffRule, "mode" | "value">): string {
  if (r.mode === "fixed") return `${Number(r.value).toLocaleString("fr-FR")} F`;
  return `${(Number(r.value) / 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} %`;
}
