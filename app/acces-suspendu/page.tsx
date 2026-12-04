import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { getContext } from "@/lib/tenancy/context";
import { AuthShell } from "@/components/auth-shell";
import { SignOutButton } from "./sign-out";

export const metadata = { title: "Accès suspendu" };

export default async function SuspendedPage() {
  const user = await getUser();
  if (!user) redirect("/login");
  if (await getContext()) redirect("/");
  return (
    <AuthShell>
      <div className="space-y-3 rounded-2xl bg-card p-6 text-center ring-1 ring-border">
        <p className="font-heading text-lg font-bold">Accès suspendu</p>
        <p className="text-sm text-muted-foreground">
          Le compte {user.email} n&apos;a plus accès à aucune entreprise (accès désactivé par un responsable, ou point de vente fermé). Contactez votre responsable.
        </p>
        <SignOutButton />
      </div>
    </AuthShell>
  );
}
