/** URL publique de l'application (liens de vérification des reçus, invitations). HTTPS en production. */
export function appUrl(): string {
  const raw = process.env.APP_URL || process.env.BETTER_AUTH_URL || "http://localhost:3200";
  return raw.replace(/\/+$/, "");
}

export function verifyUrl(token: string) {
  return `${appUrl()}/v/${token}`;
}
