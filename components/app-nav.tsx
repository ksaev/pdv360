"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  ArrowLeftRight,
  Wallet,
  Users,
  History,
  ReceiptText,
  Settings,
  LogOut,
} from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/", label: "Accueil", icon: LayoutDashboard, mobile: true },
  { href: "/pdv", label: "PDV", icon: ArrowLeftRight, mobile: true },
  { href: "/caisse", label: "Caisse", icon: Wallet, mobile: true },
  { href: "/personnes", label: "Personnes", icon: Users, mobile: true },
  { href: "/historique", label: "Historique", icon: History, mobile: true },
  { href: "/recus", label: "Reçus", icon: ReceiptText, mobile: false },
  { href: "/parametres", label: "Paramètres", icon: Settings, mobile: false },
];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");
}

export function AppNav({ businessName, email }: { businessName: string; email: string }) {
  const pathname = usePathname();
  const router = useRouter();

  async function logout() {
    await authClient.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <>
      {/* Barre supérieure mobile */}
      <header className="no-print sticky top-0 z-30 flex items-center justify-between bg-navy px-4 py-3 text-white md:hidden">
        <Link href="/" className="flex items-center gap-2 font-bold tracking-tight">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" className="size-7 rounded-lg" />
          MON FLUX
        </Link>
        <div className="flex items-center gap-1">
          <Link href="/recus" aria-label="Reçus" className="rounded-lg p-2 hover:bg-white/10">
            <ReceiptText className="size-5" />
          </Link>
          <Link href="/parametres" aria-label="Paramètres" className="rounded-lg p-2 hover:bg-white/10">
            <Settings className="size-5" />
          </Link>
        </div>
      </header>

      {/* Barre latérale bureau */}
      <aside className="no-print sticky top-0 hidden h-dvh w-64 shrink-0 flex-col bg-navy text-white md:flex">
        <div className="flex items-center gap-3 px-5 py-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" className="size-10 rounded-xl" />
          <div className="min-w-0">
            <div className="text-lg font-bold leading-tight tracking-tight">MON FLUX</div>
            <div className="truncate text-xs text-blue-200">{businessName}</div>
          </div>
        </div>
        <nav className="flex-1 space-y-1 px-3">
          {ITEMS.map((it) => (
            <Link
              key={it.href}
              href={it.href}
              className={cn(
                "flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium text-blue-100 transition-colors hover:bg-white/10",
                isActive(pathname, it.href) && "bg-primary text-white hover:bg-primary",
              )}
            >
              <it.icon className="size-5" />
              {it.label}
            </Link>
          ))}
        </nav>
        <div className="border-t border-white/10 p-3">
          <div className="truncate px-3 pb-2 text-xs text-blue-200">{email}</div>
          <button
            onClick={logout}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-blue-100 hover:bg-white/10"
          >
            <LogOut className="size-5" /> Déconnexion
          </button>
        </div>
      </aside>

      {/* Navigation basse mobile */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
        {ITEMS.filter((i) => i.mobile).map((it) => {
          const active = isActive(pathname, it.href);
          return (
            <Link
              key={it.href}
              href={it.href}
              className={cn(
                "flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium text-muted-foreground",
                active && "text-primary",
              )}
            >
              <it.icon className={cn("size-6", active && "stroke-[2.4]")} />
              {it.label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
