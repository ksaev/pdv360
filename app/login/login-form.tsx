"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function LoginForm({ setup }: { setup: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const email = String(fd.get("email") ?? "").trim();
    const password = String(fd.get("password") ?? "");
    setPending(true);
    try {
      if (setup) {
        const name = String(fd.get("name") ?? "").trim() || "MON FLUX";
        if (password !== String(fd.get("confirm") ?? "")) {
          toast.error("Les mots de passe ne correspondent pas");
          return;
        }
        const { error } = await authClient.signUp.email({ email, password, name });
        if (error) {
          toast.error(error.message ?? "Création impossible");
          return;
        }
      } else {
        const { error } = await authClient.signIn.email({ email, password });
        if (error) {
          toast.error("E-mail ou mot de passe incorrect");
          return;
        }
      }
      router.replace("/");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-2xl bg-white p-6 shadow-xl">
      <div>
        <h2 className="text-lg font-semibold">{setup ? "Créer votre compte" : "Connexion"}</h2>
        {setup && (
          <p className="mt-1 text-sm text-muted-foreground">
            Première ouverture : ce compte sera l&apos;unique accès à MON FLUX.
          </p>
        )}
      </div>
      {setup && (
        <div className="space-y-1.5">
          <Label htmlFor="name">Nom de l&apos;établissement</Label>
          <Input id="name" name="name" className="h-12 text-base" placeholder="Ex. Kiosque Awa Services" />
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="email">E-mail</Label>
        <Input id="email" name="email" type="email" required autoComplete="email" className="h-12 text-base" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="password">Mot de passe</Label>
        <Input
          id="password"
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete={setup ? "new-password" : "current-password"}
          className="h-12 text-base"
        />
      </div>
      {setup && (
        <div className="space-y-1.5">
          <Label htmlFor="confirm">Confirmer le mot de passe</Label>
          <Input id="confirm" name="confirm" type="password" required minLength={8} autoComplete="new-password" className="h-12 text-base" />
        </div>
      )}
      <Button type="submit" disabled={pending} className="h-12 w-full text-base">
        {pending ? "Patientez…" : setup ? "Créer et entrer" : "Se connecter"}
      </Button>
    </form>
  );
}
