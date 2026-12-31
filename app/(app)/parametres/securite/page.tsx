import { requireContext } from "@/lib/tenancy/context";
import { PageHeader } from "@/components/shell/page";
import { SecurityClient } from "./security-client";

export const metadata = { title: "Sécurité & appareils" };

export default async function SecurityPage() {
  const ctx = await requireContext();
  return (
    <div className="space-y-5">
      <PageHeader title="Sécurité et appareils" help="securite-appareils" description={`Compte ${ctx.user.email}. Déconnectez un appareil perdu en un geste.`} />
      <SecurityClient />
    </div>
  );
}
