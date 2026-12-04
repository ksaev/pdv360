// Configuration Better Auth (sans dépendance "server-only" : réutilisée par le script de migration).
import type { BetterAuthOptions } from "better-auth";
import type { Pool } from "pg";

export function authOptions(pool: Pool): BetterAuthOptions {
  return {
    appName: "PDV 360",
    database: pool,
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      autoSignIn: true,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 14, // 14 jours
      updateAge: 60 * 60 * 24,
    },
    // Limitation de débit renforcée sur la connexion et l'inscription.
    rateLimit: {
      enabled: true,
      window: 60,
      max: 60,
      customRules: {
        "/sign-in/email": { window: 60, max: 8 },
        "/sign-up/email": { window: 600, max: 5 },
      },
    },
  };
}
