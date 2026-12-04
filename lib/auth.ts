import "server-only";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { pool, withTx } from "./db";
import { authOptions } from "./auth-options";
import { ensureUserSetup } from "./ledger/setup";

const opts = authOptions(pool());
export const auth = betterAuth({ ...opts, plugins: [nextCookies()] });

export type CurrentUser = { id: string; name: string; email: string };

/** Utilisateur connecté (ou null). Mis en cache pour la durée de la requête. */
export const getUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) return null;
  return { id: session.user.id, name: session.user.name, email: session.user.email };
});

/** Exige une session (Server Components / Server Actions). Initialise le compte au besoin. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getUser();
  if (!user) redirect("/login");
  await ensureSetupOnce(user.id, user.name);
  return user;
}

const setupDone = new Set<string>();
async function ensureSetupOnce(userId: string, name: string) {
  if (setupDone.has(userId)) return;
  await withTx((tx) => ensureUserSetup(tx, userId, name ? name : "MON FLUX"));
  setupDone.add(userId);
}

export async function hasAnyUser(): Promise<boolean> {
  const r = await pool().query(`SELECT count(*)::int AS n FROM "user"`);
  return r.rows[0].n > 0;
}
