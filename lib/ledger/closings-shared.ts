// Billetage FCFA : constantes et calcul partagés client / serveur (aucune dépendance serveur).
/** Coupures FCFA (BCEAO) en circulation. */
export const DENOMINATIONS = [
  { value: 10000, kind: "billet" },
  { value: 5000, kind: "billet" },
  { value: 2000, kind: "billet" },
  { value: 1000, kind: "billet" },
  { value: 500, kind: "billet" },
  { value: 500, kind: "pièce" },
  { value: 250, kind: "pièce" },
  { value: 200, kind: "pièce" },
  { value: 100, kind: "pièce" },
  { value: 50, kind: "pièce" },
  { value: 25, kind: "pièce" },
  { value: 10, kind: "pièce" },
  { value: 5, kind: "pièce" },
] as const;

export const denomKey = (d: { value: number; kind: string }) => `${d.kind === "billet" ? "b" : "p"}${d.value}`;

/** Total d'un billetage { b10000: 3, p100: 7, … } ; rejette les quantités invalides. */
export function countTotal(counts: Record<string, number>): number {
  let total = 0;
  for (const d of DENOMINATIONS) {
    const q = counts[denomKey(d)] ?? 0;
    if (!Number.isInteger(q) || q < 0 || q > 100000) throw new Error(`Quantité invalide pour ${d.value} F (${d.kind})`);
    total += q * d.value;
  }
  for (const k of Object.keys(counts)) {
    if (!DENOMINATIONS.some((d) => denomKey(d) === k)) throw new Error(`Coupure inconnue : ${k}`);
  }
  return total;
}
