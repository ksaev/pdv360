import { requireContext } from "@/lib/tenancy/context";
import { SyncPanel } from "./sync-panel";

export const metadata = { title: "Synchronisation" };

export default async function SyncPage() {
  await requireContext();
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold md:text-3xl">Synchronisation</h1>
        <p className="text-sm text-muted-foreground">
          Opérations et demandes saisies sur cet appareil. Une opération n&apos;est retirée de l&apos;appareil qu&apos;après confirmation du serveur.
        </p>
      </div>
      <SyncPanel />
    </div>
  );
}
