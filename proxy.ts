import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

// Vérification optimiste : sans cookie de session, redirection vers /login.
// La vérification réelle (session + appartenance + rôle) est faite côté serveur dans chaque page, action et route.
// Les routes /api vérifient elles-mêmes la session (réponse 401 JSON, pas de redirection).
// Pages publiques : connexion, invitation, vérification de reçu (/v), charte graphique (/marque), ressources de marque.
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!login|installer|invitation|v/|marque|brand|api/|_next|icon|apple-icon|manifest|sw\.js|offline\.html|favicon|robots\.txt).*)",
  ],
};
