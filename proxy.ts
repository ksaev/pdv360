import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

// Vérification optimiste : sans cookie de session, redirection vers /login.
// La vérification réelle est faite côté serveur (requireUser) dans chaque page et action.
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!login|api/auth|_next|icon|manifest|sw\.js|offline\.html|favicon).*)"],
};
