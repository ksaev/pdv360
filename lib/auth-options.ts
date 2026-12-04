// Configuration Better Auth (sans dépendance "server-only" : réutilisée par le script de migration).
import type { BetterAuthOptions } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import type { Pool } from "pg";

export function authOptions(pool: Pool): BetterAuthOptions {
  return {
    appName: "MON FLUX",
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
    rateLimit: { enabled: true, window: 60, max: 30 },
    // Application personnelle : un seul compte. Toute inscription supplémentaire
    // est refusée côté serveur (vérifiée avant toute transaction d'écriture).
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-up/email") return;
        const r = await pool.query(`SELECT count(*)::int AS n FROM "user"`);
        if (r.rows[0].n > 0) {
          throw new APIError("FORBIDDEN", { message: "Inscription fermée : MON FLUX est une application personnelle." });
        }
      }),
    },
  };
}
