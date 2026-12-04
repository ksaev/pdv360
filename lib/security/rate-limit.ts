// Limitation de débit « au mieux » en mémoire (par instance serveur).
// Suffisant contre l'énumération naïve des jetons (256 bits d'entropie de toute façon) ;
// en déploiement multi-instances, remplacer par un stockage partagé (ex. Redis / table Postgres).
const buckets = new Map<string, { count: number; reset: number }>();

export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  if (buckets.size > 10_000) for (const [k, b] of buckets) if (b.reset < now) buckets.delete(k);
  const b = buckets.get(key);
  if (!b || b.reset < now) {
    buckets.set(key, { count: 1, reset: now + windowMs });
    return true;
  }
  b.count++;
  return b.count <= limit;
}
