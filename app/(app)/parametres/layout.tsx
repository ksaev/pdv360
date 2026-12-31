import { requireContext } from "@/lib/tenancy/context";
import { can } from "@/lib/tenancy/permissions";
import { SettingsTabs } from "./settings-tabs";

export default async function SettingsLayout({ children }: LayoutProps<"/parametres">) {
  const { role } = await requireContext();
  const tabs = [
    can(role, "settings.manage") && { href: "/parametres", label: "Opérateurs & réglages" },
    can(role, "pos.manage") && { href: "/parametres/points-de-vente", label: "Points de vente" },
    can(role, "members.manage") && { href: "/parametres/equipe", label: "Équipe" },
    { href: "/parametres/securite", label: "Sécurité" },
  ].filter((t) => t !== false);
  return (
    <div className="space-y-5">
      <SettingsTabs tabs={tabs} />
      {children}
    </div>
  );
}
