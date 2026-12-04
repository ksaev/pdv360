"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { acceptInviteAction } from "@/app/actions/invitations";

export function JoinNow({ token, sameEmail, email }: { token: string; sameEmail: boolean; email: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  if (!sameEmail)
    return (
      <p className="rounded-2xl bg-warning-soft p-4 text-sm text-warning">
        Vous êtes connecté(e) avec {email}, qui n&apos;est pas l&apos;adresse invitée. Déconnectez-vous puis rouvrez ce lien.
      </p>
    );
  return (
    <Button
      className="h-12 w-full"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await acceptInviteAction(token);
          if (!r.ok) return void toast.error(r.error);
          toast.success("Bienvenue dans l'équipe");
          router.replace("/");
          router.refresh();
        })
      }
    >
      Rejoindre maintenant
    </Button>
  );
}
