import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

// Vérification optimiste : sans cookie de session, redirection vers /login.
// La vérification réelle (session + appartenance + rôle) est faite côté serveur dans chaque page, action et route.
// Les routes /api vérifient elles-mêmes la session (réponse 401 JSON, pas de redirection).
// Pages publiques : présentation (/decouvrir), connexion, invitation, compte associé (/associe/…), vérification de reçu (/v), charte graphique (/marque), ressources de marque.
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) {
    // Visiteur sur la racine : page de présentation ; ailleurs : connexion.
    const target = request.nextUrl.pathname === "/" ? "/decouvrir" : "/login";
    return NextResponse.redirect(new URL(target, request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!login|decouvrir|installer|invitation|associe/|v/|marque|brand|api/|_next|icon|apple-icon|manifest|sw\.js|offline\.html|favicon|robots\.txt).*)",
  ],
};
