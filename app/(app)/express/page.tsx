import { requireContext } from "@/lib/tenancy/context";
import { PageHeader } from "@/components/shell/page";
import { ExpressClient } from "./express-client";

export const metadata = { title: "PDV Express" };

// Enveloppe sans aucune donnée financière : elle peut être conservée par le service worker
// pour un usage hors connexion. Les données viennent de l'appareil (IndexedDB chiffrée).
export default async function ExpressPage() {
  await requireContext();
  return (
    <div className="space-y-5">
      <PageHeader title="PDV Express" help="pdv-express" description="Dépôt ou retrait en quelques secondes, même sans connexion." />
      <ExpressClient />
    </div>
  );
}
