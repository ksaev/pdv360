import "server-only";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";
import { cache } from "react";
import { pool } from "./db";
import { authOptions } from "./auth-options";

const opts = authOptions(pool());
export const auth = betterAuth({ ...opts, plugins: [nextCookies()] });

export type CurrentUser = { id: string; name: string; email: string };

/** Utilisateur connecté (ou null). Mis en cache pour la durée de la requête. */
export const getUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) return null;
  return { id: session.user.id, name: session.user.name, email: session.user.email };
});
