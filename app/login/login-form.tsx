"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createCompanyAfterSignup } from "@/app/actions/context";
import { acceptInviteAction } from "@/app/actions/invitations";
import { cn } from "@/lib/utils";

type Mode = "signin" | "signup";

/**
 * Connexion / création de compte.
 * - Sans invitation : la création de compte crée l'entreprise du client (il en devient propriétaire).
 * - Avec invitation : l'utilisateur rejoint l'entreprise qui l'a invité (adresse e-mail imposée).
 */
export function LoginForm({ invite, initialMode = "signin", next = "/" }: { invite?: { token: string; email: string }; initialMode?: Mode; /** Page interne à ouvrir ensuite (fixée par le serveur, jamais lue dans l'URL). */ next?: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const email = invite?.email ?? String(fd.get("email") ?? "").trim();
    const password = String(fd.get("password") ?? "");
    setPending(true);
    try {
      if (mode === "signup") {
        const name = String(fd.get("name") ?? "").trim();
        const company = String(fd.get("company") ?? "").trim();
        if (password !== String(fd.get("confirm") ?? "")) return void toast.error("Les mots de passe ne correspondent pas");
        const { error } = await authClient.signUp.email({ email, password, name: name || email.split("@")[0] });
        if (error) return void toast.error(error.message ?? "Création du compte impossible");
        if (invite) {
          const r = await acceptInviteAction(invite.token);
          if (!r.ok) return void toast.error(r.error);
        } else if (company.length >= 2) {
          const r = await createCompanyAfterSignup(company);
          if (!r.ok) toast.error(r.error);
        }
      } else {
        const { error } = await authClient.signIn.email({ email, password });
        if (error) return void toast.error("E-mail ou mot de passe incorrect");
        if (invite) {
          const r = await acceptInviteAction(invite.token);
          if (!r.ok) return void toast.error(r.error);
        }
      }
      router.replace(next);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  const signup = mode === "signup";
  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-2xl bg-card p-6 text-card-foreground shadow-xl ring-1 ring-border">
      <div role="tablist" className="grid grid-cols-2 rounded-xl bg-muted p-1 text-sm font-semibold">
        {(["signin", "signup"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={cn("h-10 rounded-lg transition", mode === m ? "bg-card text-foreground shadow-sm" : "text-muted-foreground")}
          >
            {m === "signin" ? "Connexion" : "Créer un compte"}
          </button>
        ))}
      </div>

      {signup && (
        <div className="space-y-1.5">
          <Label htmlFor="name">Votre nom</Label>
          <Input id="name" name="name" required minLength={2} autoComplete="name" className="h-12 text-base" placeholder="Ex. Awa Koné" />
        </div>
      )}
      {signup && !invite && (
        <div className="space-y-1.5">
          <Label htmlFor="company">Nom de l&apos;entreprise ou du point de vente</Label>
          <Input id="company" name="company" required minLength={2} className="h-12 text-base" placeholder="Ex. Awa Services" />
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="email">E-mail</Label>
        <Input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          className="h-12 text-base"
          defaultValue={invite?.email}
          readOnly={!!invite}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="password">Mot de passe</Label>
        <Input id="password" name="password" type="password" required minLength={8} autoComplete={signup ? "new-password" : "current-password"} className="h-12 text-base" />
      </div>
      {signup && (
        <div className="space-y-1.5">
          <Label htmlFor="confirm">Confirmer le mot de passe</Label>
          <Input id="confirm" name="confirm" type="password" required minLength={8} autoComplete="new-password" className="h-12 text-base" />
        </div>
      )}
      <Button type="submit" disabled={pending} className="h-12 w-full text-base">
        {pending ? "Patientez…" : signup ? (invite ? "Créer mon compte et rejoindre" : "Créer mon compte") : invite ? "Se connecter et rejoindre" : "Se connecter"}
      </Button>
      {signup && <p className="text-center text-xs text-muted-foreground">8 caractères minimum. Un compte par personne.</p>}
    </form>
  );
}
