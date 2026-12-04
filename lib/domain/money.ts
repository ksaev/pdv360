// Montants en francs CFA (XOF) : entiers uniquement.

export type Amount = number;

/** Convertit une saisie ("10 000", "10.000", "10000 F") en entier F CFA. */
export function parseAmount(input: unknown): Amount | null {
  if (typeof input === "number") {
    return Number.isSafeInteger(input) ? input : null;
  }
  if (typeof input !== "string") return null;
  const cleaned = input.replace(/[\s  .]/g, "").replace(/f(cfa)?$/i, "");
  if (cleaned === "") return null;
  if (!/^-?\d+$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isSafeInteger(n) ? n : null;
}

/** Format lisible : 1 250 000 F (espaces simples, compatibles PDF/impression thermique). */
export function formatAmount(n: number | bigint | string | null | undefined, withUnit = true): string {
  if (n === null || n === undefined || n === "") return "—";
  const v = typeof n === "number" ? n : Number(n);
  const sign = v < 0 ? "-" : "";
  const digits = Math.abs(Math.trunc(v)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${sign}${digits}${withUnit ? " F" : ""}`;
}

export function toInt(v: unknown): number {
  if (v === null || v === undefined) return 0;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}
