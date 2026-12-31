import { PageHeader } from "@/components/shell/page";
import { requireContext } from "@/lib/tenancy/context";
import { SyncPanel } from "./sync-panel";

export const metadata = { title: "Synchronisation" };

export default async function SyncPage() {
  await requireContext();
  return (
    <div className="space-y-5">
      <PageHeader title="Synchronisation" description="Une saisie n'est retirée de cet appareil qu'après confirmation du serveur." />
      <SyncPanel />
    </div>
  );
}
