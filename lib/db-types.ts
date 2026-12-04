// Interface minimale commune à pg (production / Neon) et PGlite (tests).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;

export interface Db {
  query<T extends Row = Row>(text: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

export function newId(prefix = ""): string {
  const rnd = crypto.randomUUID().replace(/-/g, "");
  return prefix ? `${prefix}_${rnd}` : rnd;
}
