"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { joinPartnerAction } from "@/app/actions/partners";

export function JoinPartner({ token, inviter, email }: { token: string; inviter: string; email: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3">
      <Button
        className="h-12 w-full text-base"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await joinPartnerAction(token);
            if (!r.ok) return void toast.error(r.error);
            toast.success(`Compte ouvert avec ${inviter}`);
            router.replace(`/associes/${r.id}`);
            router.refresh();
          })
        }
      >
        {pending ? "Patientez…" : `Rejoindre le compte avec ${inviter}`}
      </Button>
      <p className="text-center text-xs text-muted-foreground">Connecté avec {email}</p>
    </div>
  );
}
