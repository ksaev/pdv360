"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  LayoutDashboard,
  Zap,
  ArrowLeftRight,
  Wallet,
  Percent,
  HandCoins,
  Users,
  History,
  ReceiptText,
  BarChart3,
  Store,
  UserCog,
  Settings,
  ShieldCheck,
  LifeBuoy,
  Building2,
  LogOut,
  Menu,
  ChevronsUpDown,
  MapPin,
  RefreshCw,
  Calculator,
} from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { clearLocalSession, unsyncedCount } from "@/lib/offline/sync";
import { switchOrg, switchPos } from "@/app/actions/context";
import { BrandLogo, BrandSymbol } from "@/components/brand/logo";
import { SyncIndicator, SyncEngine } from "@/components/shell/sync-indicator";
import { ThemeToggle } from "@/components/theme-toggle";
import { InstallButton } from "@/components/pwa/install-button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { can, ROLE_LABELS, type Permission, type Role } from "@/lib/tenancy/permissions";
import { cn } from "@/lib/utils";

type Item = { href: string; label: string; icon: typeof Zap; perm?: Permission; tour?: string };
type Group = { title: string; items: Item[] };

const GROUPS: Group[] = [
  {
    title: "Opérations",
    items: [
      { href: "/", label: "Tableau de bord", icon: LayoutDashboard, tour: "nav-dashboard" },
      { href: "/express", label: "PDV Express", icon: Zap, perm: "op.create", tour: "nav-express" },
      { href: "/pdv", label: "Saisie complète", icon: ArrowLeftRight, perm: "op.create" },
      { href: "/historique", label: "Historique", icon: History },
      { href: "/recus", label: "Reçus", icon: ReceiptText },
    ],
  },
  {
    title: "Trésorerie",
    items: [
      { href: "/caisses", label: "Caisses & puces", icon: Wallet, tour: "nav-caisses" },
      { href: "/cloture", label: "Clôture de caisse", icon: Calculator, perm: "op.create" },
      { href: "/commissions", label: "Commissions", icon: Percent, tour: "nav-commissions" },
      { href: "/caisse", label: "Dépenses & avances", icon: HandCoins, perm: "personal.manage" },
      { href: "/personnes", label: "Personnes", icon: Users, perm: "personal.manage" },
      { href: "/rapports", label: "Rapports", icon: BarChart3, perm: "report.view" },
    ],
  },
  {
    title: "Administration",
    items: [
      { href: "/parametres/points-de-vente", label: "Points de vente", icon: Store, perm: "pos.manage" },
      { href: "/parametres/equipe", label: "Équipe", icon: UserCog, perm: "members.manage" },
      { href: "/parametres", label: "Opérateurs & réglages", icon: Settings, perm: "settings.manage" },
      { href: "/parametres/securite", label: "Sécurité & appareils", icon: ShieldCheck },
    ],
  },
  {
    title: "Assistance",
    items: [{ href: "/aide", label: "Centre d'aide", icon: LifeBuoy, tour: "nav-aide" }],
  },
];

const MOBILE: Item[] = [
  { href: "/", label: "Accueil", icon: LayoutDashboard },
  { href: "/historique", label: "Historique", icon: History },
  { href: "/express", label: "Express", icon: Zap, perm: "op.create" },
  { href: "/caisses", label: "Caisses", icon: Wallet },
];

export type NavContext = {
  userId: string;
  userName: string;
  email: string;
  orgId: string;
  orgName: string;
  role: Role;
  posId: string;
  posName: string;
  posLocked: boolean;
  poses: { id: string; name: string }[];
  orgs: { id: string; name: string; role: Role }[];
  isPlatformAdmin: boolean;
};

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  if (href === "/parametres") return pathname === "/parametres";
  return pathname === href || pathname.startsWith(href + "/");
}

function visibleGroups(ctx: NavContext): Group[] {
  const groups = GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => !i.perm || can(ctx.role, i.perm)) })).filter((g) => g.items.length);
  if (ctx.isPlatformAdmin) groups.push({ title: "KSTA GROUP", items: [{ href: "/admin", label: "Administration KSTA", icon: Building2 }] });
  return groups;
}

function useLogout() {
  const router = useRouter();
  return async () => {
    const n = await unsyncedCount().catch(() => 0);
    if (n > 0) {
      toast.error(`${n} opération(s) de cet appareil ne sont pas encore synchronisées. Synchronisez-les avant de vous déconnecter.`, {
        action: { label: "Voir", onClick: () => router.push("/synchronisation") },
      });
      return;
    }
    await clearLocalSession().catch(() => {});
    await authClient.signOut();
    router.replace("/login");
    router.refresh();
  };
}

function ContextSwitcher({ ctx, dark = true }: { ctx: NavContext; dark?: boolean }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const canSwitchPos = !ctx.posLocked && ctx.poses.length > 1;
  return (
    <div className={cn("space-y-2 rounded-xl p-3 ring-1", dark ? "bg-white/5 ring-white/10" : "bg-muted ring-border")} data-tour="pos-switcher">
      <div className="flex items-center gap-2">
        <Building2 className="size-4 shrink-0 opacity-70" />
        {ctx.orgs.length > 1 ? (
          <select
            aria-label="Organisation"
            value={ctx.orgId}
            disabled={pending}
            onChange={(e) => start(async () => void (await switchOrg(e.target.value), router.refresh()))}
            className="min-w-0 flex-1 truncate bg-transparent text-sm font-semibold outline-none [&>option]:text-black"
          >
            {ctx.orgs.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        ) : (
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">{ctx.orgName}</span>
        )}
      </div>
      <div className="flex items-center gap-2">
        <MapPin className="size-4 shrink-0 opacity-70" />
        {canSwitchPos ? (
          <div className="relative min-w-0 flex-1">
            <select
              aria-label="Point de vente actif"
              value={ctx.posId}
              disabled={pending}
              onChange={(e) =>
                start(async () => {
                  const r = await switchPos(e.target.value);
                  if (!r.ok) toast.error(r.error);
                  router.refresh();
                })
              }
              className="w-full appearance-none truncate bg-transparent pr-5 text-sm outline-none [&>option]:text-black"
            >
              {ctx.poses.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <ChevronsUpDown className="pointer-events-none absolute top-1/2 right-0 size-3.5 -translate-y-1/2 opacity-60" />
          </div>
        ) : (
          <span className="min-w-0 flex-1 truncate text-sm">{ctx.posName}</span>
        )}
        {pending && <RefreshCw className="size-3.5 animate-spin" />}
      </div>
      <div className={cn("text-[11px] font-medium tracking-wide uppercase", dark ? "text-white/55" : "text-muted-foreground")}>
        {ROLE_LABELS[ctx.role]}
      </div>
    </div>
  );
}

function NavLinks({ ctx, onNavigate }: { ctx: NavContext; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="space-y-5" aria-label="Navigation principale">
      {visibleGroups(ctx).map((g) => (
        <div key={g.title}>
          <div className="px-3 pb-1.5 text-[11px] font-semibold tracking-[0.12em] text-white/45 uppercase">{g.title}</div>
          <div className="space-y-0.5">
            {g.items.map((it) => {
              const active = isActive(pathname, it.href);
              return (
                <Link
                  key={it.href}
                  href={it.href}
                  onClick={onNavigate}
                  data-tour={it.tour}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-medium text-white/80 transition-colors hover:bg-white/8 hover:text-white",
                    active && "bg-primary text-white shadow-sm hover:bg-primary",
                  )}
                >
                  <it.icon className="size-[18px] shrink-0" />
                  {it.label}
                  {it.href === "/express" && <span className="ml-auto rounded-md bg-gold/90 px-1.5 py-0.5 text-[10px] font-bold text-navy">RAPIDE</span>}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

export function AppNav({ ctx }: { ctx: NavContext }) {
  const pathname = usePathname();
  const logout = useLogout();
  const [open, setOpen] = useState(false);

  return (
    <>
      <SyncEngine userId={ctx.userId} orgId={ctx.orgId} />

      {/* Barre supérieure mobile : marque, PDV actif, synchronisation toujours visible */}
      <header className="no-print sticky top-0 z-30 flex items-center gap-2 bg-navy px-3 pt-[max(env(safe-area-inset-top),0.5rem)] pb-2 text-white md:hidden">
        <Link href="/" className="flex min-w-0 items-center gap-2" aria-label="Accueil PDV 360">
          <BrandSymbol tone="dark" className="size-8" />
          <div className="min-w-0 leading-tight">
            <div className="font-heading text-[15px] font-bold">PDV 360</div>
            <div className="truncate text-[11px] text-white/65">{ctx.posName}</div>
          </div>
        </Link>
        <SyncIndicator compact className="ml-auto" />
        <button type="button" onClick={() => setOpen(true)} className="grid size-10 place-items-center rounded-xl hover:bg-white/10" aria-label="Menu">
          <Menu className="size-5" />
        </button>
      </header>

      {/* Barre latérale bureau */}
      <aside className="no-print sticky top-0 hidden h-dvh w-[272px] shrink-0 flex-col bg-sidebar text-sidebar-foreground md:flex">
        <div className="px-5 pt-6 pb-4">
          <Link href="/" aria-label="PDV 360 — accueil">
            <BrandLogo tone="dark" withPublisher className="h-11" />
          </Link>
        </div>
        <div className="px-3 pb-3">
          <ContextSwitcher ctx={ctx} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
          <NavLinks ctx={ctx} />
        </div>
        <div className="space-y-3 border-t border-sidebar-border p-3">
          <SyncIndicator />
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">{ctx.userName}</div>
              <div className="truncate text-xs text-white/55">{ctx.email}</div>
            </div>
            <ThemeToggle />
          </div>
          <InstallButton />
          <button onClick={logout} className="flex min-h-10 w-full items-center gap-3 rounded-xl px-3 text-sm text-white/80 hover:bg-white/8 hover:text-white">
            <LogOut className="size-[18px]" /> Déconnexion
          </button>
        </div>
      </aside>

      {/* Menu complet mobile */}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-[86vw] max-w-sm overflow-y-auto border-0 bg-navy p-0 text-white">
          <SheetHeader className="px-5 pt-6">
            <SheetTitle className="sr-only">Menu</SheetTitle>
            <BrandLogo tone="dark" withPublisher className="h-10" />
          </SheetHeader>
          <div className="space-y-4 px-3 pb-6">
            <ContextSwitcher ctx={ctx} />
            <NavLinks ctx={ctx} onNavigate={() => setOpen(false)} />
            <div className="flex items-center justify-between rounded-xl bg-white/5 p-3">
              <span className="text-sm">Thème</span>
              <ThemeToggle />
            </div>
            <InstallButton className="[&>a]:min-h-11 [&>button]:min-h-11" />
            <button onClick={logout} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm text-white/85 hover:bg-white/8">
              <LogOut className="size-[18px]" /> Déconnexion ({ctx.email})
            </button>
          </div>
        </SheetContent>
      </Sheet>

      {/* Navigation basse mobile : PDV Express au centre */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="Navigation rapide">
        {[MOBILE[0], MOBILE[1], MOBILE[2], MOBILE[3]]
          .filter((it) => !it.perm || can(ctx.role, it.perm))
          .map((it) => {
            const active = isActive(pathname, it.href);
            if (it.href === "/express")
              return (
                <Link key={it.href} href={it.href} className="-mt-5 flex flex-col items-center gap-0.5 text-[11px] font-semibold text-primary" data-tour="nav-express-mobile">
                  <span className="grid size-14 place-items-center rounded-2xl bg-primary text-white shadow-lg ring-4 ring-background">
                    <Zap className="size-6" />
                  </span>
                  Express
                </Link>
              );
            return (
              <Link
                key={it.href}
                href={it.href}
                aria-current={active ? "page" : undefined}
                className={cn("flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-muted-foreground", active && "text-primary")}
              >
                <it.icon className={cn("size-6", active && "stroke-[2.4]")} />
                {it.label}
              </Link>
            );
          })}
        <button type="button" onClick={() => setOpen(true)} className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-muted-foreground">
          <Menu className="size-6" />
          Plus
        </button>
      </nav>
    </>
  );
}
