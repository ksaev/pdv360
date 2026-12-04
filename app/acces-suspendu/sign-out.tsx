"use client";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";

export function SignOutButton() {
  return (
    <Button variant="outline" className="h-11 w-full" onClick={() => authClient.signOut().then(() => location.assign(new URL("/login", location.origin).href))}>
      Se déconnecter
    </Button>
  );
}
