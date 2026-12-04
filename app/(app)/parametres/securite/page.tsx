import { requireContext } from "@/lib/tenancy/context";
import { PageHelp } from "@/components/help/page-help";
import { SecurityClient } from "./security-client";

export const metadata = { title: "Sécurité & appareils" };

export default async function SecurityPage() {
  const ctx = await requireContext();
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          Sécurité &amp; appareils <PageHelp slug="securite-appareils" />
        </h1>
        <p className="text-sm text-muted-foreground">
          Compte {ctx.user.email}. Déconnectez un appareil perdu ou toutes les autres sessions.
        </p>
      </div>
      <SecurityClient />
    </div>
  );
}
