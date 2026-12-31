"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { can, type Permission, type Role } from "@/lib/tenancy/permissions";
import { cn } from "@/lib/utils";

/** Pages d'un même sujet, réunies sous une seule entrée du menu. */
const SECTIONS: { label: string; tabs: { href: string; label: string; perm?: Permission }[] }[] = [
  { label: "Dépôt ou retrait", tabs: [{ href: "/express", label: "Rapide", perm: "op.create" }, { href: "/pdv", label: "Détaillé", perm: "op.create" }] },
  { label: "Opérations", tabs: [{ href: "/historique", label: "Historique" }, { href: "/recus", label: "Reçus" }] },
  { label: "Caisses", tabs: [{ href: "/caisses", label: "Soldes" }, { href: "/cloture", label: "Clôture", perm: "op.create" }, { href: "/commissions", label: "Commissions" }] },
  { label: "Dépenses et dettes", tabs: [{ href: "/caisse", label: "Dépenses et avances", perm: "personal.manage" }, { href: "/personnes", label: "Personnes", perm: "personal.manage" }] },
  {
    label: "Réglages",
    tabs: [
      { href: "/parametres", label: "Opérateurs & réglages", perm: "settings.manage" },
      { href: "/parametres/points-de-vente", label: "Points de vente", perm: "pos.manage" },
      { href: "/parametres/equipe", label: "Équipe", perm: "members.manage" },
      { href: "/parametres/securite", label: "Sécurité" },
    ],
  },
];

export function SectionTabs({ role }: { role: Role }) {
  const pathname = usePathname();
  const section = SECTIONS.find((s) => s.tabs.some((t) => t.href === pathname));
  const tabs = section?.tabs.filter((t) => !t.perm || can(role, t.perm)) ?? [];
  if (!section || tabs.length < 2) return null;
  return (
    <nav aria-label={section.label} className="no-print scrollbar-none -mx-4 mb-5 overflow-x-auto border-b px-4 md:-mx-6 md:px-6 xl:-mx-8 xl:px-8">
      <div className="flex min-w-max gap-6">
        {tabs.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            aria-current={pathname === t.href ? "page" : undefined}
            className={cn(
              "-mb-px flex min-h-11 items-center border-b-2 border-transparent text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground",
              pathname === t.href && "border-primary font-semibold text-primary hover:text-primary",
            )}
          >
            {t.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
