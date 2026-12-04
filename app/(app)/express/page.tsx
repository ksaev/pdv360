import { requireContext } from "@/lib/tenancy/context";
import { PageHelp } from "@/components/help/page-help";
import { ExpressClient } from "./express-client";

export const metadata = { title: "PDV Express" };

// Enveloppe sans aucune donnée financière : elle peut être conservée par le service worker
// pour un usage hors connexion. Les données viennent de l'appareil (IndexedDB chiffrée).
export default async function ExpressPage() {
  await requireContext();
  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold md:text-3xl">PDV Express</h1>
          <p className="text-sm text-muted-foreground">Dépôt ou retrait en quelques secondes, même sans connexion.</p>
        </div>
        <PageHelp slug="pdv-express" />
      </div>
      <ExpressClient />
    </div>
  );
}
