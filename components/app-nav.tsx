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
  Handshake,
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
  RefreshCw,
  Calculator,
  Search,
  Download,
  ArrowDownToLine,
  ArrowUpFromLine,
} from "lucide-react";
import { Popover } from "@base-ui/react/popover";
import { authClient } from "@/lib/auth-client";
import { clearLocalSession, unsyncedCount } from "@/lib/offline/sync";
import { switchOrg, switchPos } from "@/app/actions/context";
import { BrandLogo, BrandSymbol } from "@/components/brand/logo";
import { SyncIndicator, SyncEngine } from "@/components/shell/sync-indicator";
import { ThemeToggle } from "@/components/theme-toggle";
import { CommandPalette, openCommandPalette, type Command } from "@/components/shell/command-palette";
import { InstallButton } from "@/components/pwa/install-button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { can, ROLE_LABELS, type Permission, type Role } from "@/lib/tenancy/permissions";
import { cn } from "@/lib/utils";

type Item = { href: string; label: string; icon: typeof Zap; perm?: Permission; tour?: string; badge?: number; match?: string[] };
type Group = { title: string; items: Item[] };

const GROUPS: Group[] = [
  {
    title: "Point de vente",
    items: [
      { href: "/", label: "Accueil", icon: LayoutDashboard, tour: "nav-dashboard" },
      { href: "/historique", label: "Opérations", icon: History, match: ["/historique", "/operations", "/recus", "/pdv", "/express"] },
      { href: "/caisses", label: "Caisses", icon: Wallet, tour: "nav-caisses", match: ["/caisses", "/cloture", "/commissions"] },
    ],
  },
  {
    title: "Gestion",
    items: [
      { href: "/associes", label: "Associés", icon: Handshake, perm: "partner.manage", tour: "nav-associes" },
      { href: "/caisse", label: "Dépenses et dettes", icon: HandCoins, perm: "personal.manage", match: ["/caisse", "/personnes"] },
      { href: "/rapports", label: "Rapports", icon: BarChart3, perm: "report.view" },
    ],
  },
];
const FOOT: Item[] = [
  { href: "/parametres", label: "Réglages", icon: Settings },
  { href: "/aide", label: "Aide", icon: LifeBuoy, tour: "nav-aide" },
];

/** Accessibles par la recherche rapide et les onglets de Réglages. */
const EXTRA: (Item & { group: string; keywords?: string })[] = [
  { href: "/express", label: "Nouveau dépôt ou retrait", icon: Zap, perm: "op.create", group: "Action", keywords: "pdv express operation" },
  { href: "/associes", label: "Déclarer un mouvement avec un associé", icon: Handshake, perm: "partner.manage", group: "Action", keywords: "envoyer recu uv recharger confirmer dette partenaire" },
  { href: "/pdv?op=deposit", label: "Nouveau dépôt détaillé", icon: ArrowDownToLine, perm: "op.create", group: "Action", keywords: "saisie complete client signature" },
  { href: "/pdv?op=withdrawal", label: "Nouveau retrait détaillé", icon: ArrowUpFromLine, perm: "op.create", group: "Action", keywords: "saisie complete client signature" },
  { href: "/cloture", label: "Clôturer la caisse", icon: Calculator, perm: "op.create", group: "Action", keywords: "billetage compter" },
  { href: "/caisses#fonds", label: "Transférer entre mes caisses", icon: ArrowLeftRight, perm: "funds.manage", group: "Action", keywords: "approvisionnement recharger puce ajustement solde ouverture" },
  { href: "/caisse?op=expense", label: "Enregistrer une dépense", icon: HandCoins, perm: "personal.manage", group: "Action" },
  { href: "/recus", label: "Reçus et modèles", icon: ReceiptText, group: "Point de vente" },
  { href: "/commissions", label: "Commissions", icon: Percent, group: "Point de vente" },
  { href: "/personnes", label: "Personnes", icon: Users, perm: "personal.manage", group: "Gestion", keywords: "dette avance contact" },
  { href: "/parametres/points-de-vente", label: "Points de vente", icon: Store, perm: "pos.manage", group: "Réglages" },
  { href: "/parametres/equipe", label: "Équipe et rôles", icon: UserCog, perm: "members.manage", group: "Réglages", keywords: "agent inviter gérant" },
  { href: "/parametres/securite", label: "Sécurité et appareils", icon: ShieldCheck, group: "Réglages", keywords: "mot de passe session" },
  { href: "/installer", label: "Installer l'application", icon: Download, group: "Assistance", keywords: "mobile téléphone pwa" },
  { href: "/synchronisation", label: "Synchronisation", icon: RefreshCw, group: "Assistance", keywords: "hors connexion attente" },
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
  /** Mouvements d'associés qui attendent ma réponse */
  toAnswer: number;
};

function isActive(pathname: string, it: Item) {
  if (it.href === "/") return pathname === "/";
  const roots = it.match ?? [it.href.startsWith("/parametres") ? "/parametres" : it.href];
  return roots.some((r) => pathname === r || pathname.startsWith(r + "/"));
}

const allowed = (ctx: NavContext, items: Item[]) =>
  items
    .filter((i) => !i.perm || can(ctx.role, i.perm))
    // Sans droit sur les réglages, l'entrée ouvre directement l'onglet Sécurité.
    .map((i) => (i.href === "/parametres" && !can(ctx.role, "settings.manage") ? { ...i, href: "/parametres/securite" } : i))
    .map((i) => (i.href === "/associes" ? { ...i, badge: ctx.toAnswer } : i));

function visibleGroups(ctx: NavContext): Group[] {
  const groups = GROUPS.map((g) => ({ ...g, items: allowed(ctx, g.items) })).filter((g) => g.items.length);
  if (ctx.isPlatformAdmin) groups.push({ title: "KSTA GROUP", items: [{ href: "/admin", label: "Administration", icon: Building2 }] });
  return groups;
}

function commandsFor(ctx: NavContext): Command[] {
  return [
    ...[...visibleGroups(ctx), { title: "Assistance", items: allowed(ctx, FOOT) }].flatMap((g) => g.items.map((i) => ({ href: i.href, label: i.label, icon: i.icon, group: g.title }))),
    ...EXTRA.filter((i) => !i.perm || can(ctx.role, i.perm)),
  ];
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

/** Entreprise et point de vente actifs. Une liste ne s'ouvre que s'il y a vraiment un choix. */
function ContextSwitcher({ ctx, className }: { ctx: NavContext; className?: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const canSwitchPos = !ctx.posLocked && ctx.poses.length > 1;
  const select = "min-h-10 min-w-0 max-w-full cursor-pointer appearance-none truncate rounded-lg bg-transparent pr-6 pl-2 text-sm outline-none hover:bg-muted [&>option]:bg-card [&>option]:text-foreground";
  const chevron = <ChevronsUpDown className="pointer-events-none absolute top-1/2 right-1.5 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />;
  return (
    <div className={cn("flex min-w-0 items-center text-sm", className)} data-tour="pos-switcher">
      {ctx.orgs.length > 1 ? (
        <span className="relative min-w-0">
          <select aria-label="Entreprise" value={ctx.orgId} disabled={pending} onChange={(e) => start(async () => void (await switchOrg(e.target.value), router.refresh()))} className={cn(select, "font-semibold")}>
            {ctx.orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
          {chevron}
        </span>
      ) : (
        <span className="truncate px-2 font-semibold">{ctx.orgName}</span>
      )}
      <span className="shrink-0 text-border" aria-hidden>/</span>
      {canSwitchPos ? (
        <span className="relative min-w-0">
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
            className={select}
          >
            {ctx.poses.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          {chevron}
        </span>
      ) : (
        <span className="truncate px-2 text-muted-foreground">{ctx.posName}</span>
      )}
      {pending && <RefreshCw className="size-3.5 shrink-0 animate-spin text-muted-foreground" />}
    </div>
  );
}

function Badge({ n, className }: { n?: number; className?: string }) {
  if (!n) return null;
  return (
    <span className={cn("amount grid h-5 min-w-5 place-items-center rounded-full bg-danger px-1.5 text-[11px] font-bold text-white dark:text-navy", className)}>
      {n > 99 ? "99+" : n}
      <span className="sr-only"> à confirmer</span>
    </span>
  );
}

/** `rail` : sur tablette, seules les icônes sont affichées (libellé en info-bulle). */
function NavLink({ it, rail, onNavigate }: { it: Item; rail?: boolean; onNavigate?: () => void }) {
  const active = isActive(usePathname(), it);
  return (
    <Link
      href={it.href}
      onClick={onNavigate}
      data-tour={it.tour}
      title={rail ? it.label : undefined}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex min-h-11 items-center gap-3 rounded-lg px-3 text-[15px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
        rail && "max-lg:justify-center max-lg:px-0 lg:min-h-10 lg:text-sm",
        active && "bg-accent font-semibold text-primary hover:bg-accent hover:text-primary",
      )}
    >
      <it.icon className="size-5 shrink-0" aria-hidden />
      <span className={cn("truncate", rail && "max-lg:sr-only")}>{it.label}</span>
      <Badge n={it.badge} className={cn("ml-auto", rail && "max-lg:absolute max-lg:top-0.5 max-lg:right-1.5")} />
    </Link>
  );
}

function NavLinks({ ctx, onNavigate, rail = false }: { ctx: NavContext; onNavigate?: () => void; rail?: boolean }) {
  return (
    <nav className="space-y-6" aria-label="Navigation principale">
      {visibleGroups(ctx).map((g) => (
        <div key={g.title} className="space-y-0.5">
          <div className={cn("px-3 pb-1.5 text-xs font-medium text-muted-foreground", rail && "max-lg:sr-only")}>{g.title}</div>
          {g.items.map((it) => <NavLink key={it.href} it={it} rail={rail} onNavigate={onNavigate} />)}
        </div>
      ))}
    </nav>
  );
}

function Logo({ className }: { className?: string }) {
  return (
    <>
      <span className="dark:hidden"><BrandLogo withPublisher className={className} /></span>
      <span className="hidden dark:block"><BrandLogo tone="dark" withPublisher className={className} /></span>
    </>
  );
}

function Symbol({ className }: { className?: string }) {
  return (
    <>
      <BrandSymbol className={cn(className, "dark:hidden")} />
      <BrandSymbol tone="dark" className={cn(className, "hidden dark:block")} />
    </>
  );
}

const initial = (ctx: NavContext) => (ctx.userName || ctx.email).slice(0, 1).toUpperCase();

/** Compte : identité, thème, installation, déconnexion. */
function AccountMenu({ ctx }: { ctx: NavContext }) {
  const logout = useLogout();
  return (
    <Popover.Root>
      <Popover.Trigger aria-label={`Compte de ${ctx.userName}`} className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-sm font-bold text-primary hover:ring-2 hover:ring-ring/30">
        {initial(ctx)}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="end" sideOffset={8} className="z-50">
          <Popover.Popup className="w-72 rounded-xl bg-popover p-2 text-popover-foreground shadow-xl ring-1 ring-border outline-none">
            <div className="px-3 py-2">
              <p className="truncate font-semibold">{ctx.userName}</p>
              <p className="truncate text-sm text-muted-foreground">{ctx.email}</p>
              <p className="text-sm text-muted-foreground">{ROLE_LABELS[ctx.role]}</p>
            </div>
            <div className="flex items-center justify-between border-y border-border px-3 py-2.5 text-sm">
              Thème <ThemeToggle />
            </div>
            <InstallButton tone="plain" hideManual />
            <button type="button" onClick={logout} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium hover:bg-muted">
              <LogOut className="size-[18px]" aria-hidden /> Déconnexion
            </button>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function SearchButton({ className }: { className?: string }) {
  return (
    <button type="button" onClick={openCommandPalette} aria-label="Rechercher (Ctrl K)" className={cn("flex h-10 items-center gap-2.5 rounded-lg border border-input bg-card px-3 text-sm text-muted-foreground transition-colors hover:border-primary/50", className)}>
      <Search className="size-[18px] shrink-0" aria-hidden />
      <span className="truncate">Rechercher ou aller à…</span>
      <kbd className="ml-auto hidden rounded border border-border px-1.5 font-sans text-[11px] lg:inline">Ctrl K</kbd>
    </button>
  );
}

/** Barre du haut (tablette et ordinateur) : où je suis, recherche, état, compte. */
export function TopBar({ ctx }: { ctx: NavContext }) {
  return (
    <div className="no-print sticky top-0 z-20 hidden h-16 items-center gap-4 border-b bg-card px-6 md:flex xl:px-8">
      <ContextSwitcher ctx={ctx} className="-ml-2 flex-1" />
      <SearchButton className="w-56 lg:w-80" />
      <div className="flex flex-1 items-center justify-end gap-3">
        <SyncIndicator compact />
        <AccountMenu ctx={ctx} />
      </div>
    </div>
  );
}

export function AppNav({ ctx }: { ctx: NavContext }) {
  const pathname = usePathname();
  const logout = useLogout();
  const [open, setOpen] = useState(false);
  const canCreate = can(ctx.role, "op.create");
  const all = visibleGroups(ctx).flatMap((g) => g.items);
  const pick = (href: string) => all.find((i) => i.href === href);
  // Quatrième entrée : Associés pour ceux qui y ont droit, sinon les caisses.
  const mobile = [pick("/"), pick("/historique"), pick("/associes") ?? pick("/caisses")].filter((i) => !!i);

  return (
    <>
      <SyncEngine userId={ctx.userId} orgId={ctx.orgId} />
      <CommandPalette commands={commandsFor(ctx)} />

      <header className="no-print sticky top-0 z-30 flex items-center gap-1 border-b bg-card px-3 pt-[max(env(safe-area-inset-top),0.375rem)] pb-1.5 md:hidden">
        <Link href="/" className="flex min-w-0 items-center gap-2.5" aria-label="Accueil PDV 360">
          <Symbol className="size-8" />
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-[15px] font-semibold">{ctx.orgName}</span>
            <span className="block truncate text-xs text-muted-foreground">{ctx.posName}</span>
          </span>
        </Link>
        <SyncIndicator compact className="ml-auto" />
        <button type="button" onClick={openCommandPalette} className="grid size-11 place-items-center rounded-lg hover:bg-muted" aria-label="Rechercher">
          <Search className="size-5" />
        </button>
      </header>

      <aside className="no-print sticky top-0 hidden h-dvh w-[4.75rem] shrink-0 flex-col border-r bg-card md:flex lg:w-60">
        <Link href="/" aria-label="PDV 360, accueil" className="flex h-16 shrink-0 items-center justify-center lg:justify-start lg:px-5">
          <span className="lg:hidden"><Symbol className="size-9" /></span>
          <span className="hidden lg:block"><Logo className="h-9" /></span>
        </Link>
        <div className="scrollbar-slim flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-3 pt-3 pb-4">
          {canCreate && (
            <Link href="/express" title="Dépôt ou retrait" data-tour="nav-express" className="flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-primary text-sm font-semibold text-primary-foreground shadow-sm hover:bg-primary/90">
              <Zap className="size-[18px]" aria-hidden /> <span className="max-lg:sr-only">Dépôt ou retrait</span>
            </Link>
          )}
          <NavLinks ctx={ctx} rail />
          <div className="mt-auto space-y-0.5">{allowed(ctx, FOOT).map((it) => <NavLink key={it.href} it={it} rail />)}</div>
        </div>
      </aside>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-[86vw] max-w-sm overflow-y-auto border-0 bg-card p-0">
          <SheetHeader className="px-5 pt-5 pb-0">
            <SheetTitle className="sr-only">Menu</SheetTitle>
            <Logo className="h-9" />
          </SheetHeader>
          <div className="space-y-5 px-3 pb-8">
            <ContextSwitcher ctx={ctx} className="rounded-lg border px-1 py-1" />
            <NavLinks ctx={ctx} onNavigate={() => setOpen(false)} />
            <div className="space-y-0.5 border-t pt-3">{allowed(ctx, FOOT).map((it) => <NavLink key={it.href} it={it} onNavigate={() => setOpen(false)} />)}</div>
            <div className="space-y-1 border-t pt-3">
              <div className="flex items-center gap-3 px-3 pb-2">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-sm font-bold text-primary" aria-hidden>{initial(ctx)}</span>
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="truncate text-sm font-semibold">{ctx.userName}</div>
                  <div className="truncate text-xs text-muted-foreground">{ROLE_LABELS[ctx.role]} · {ctx.email}</div>
                </div>
              </div>
              <div className="flex min-h-11 items-center justify-between px-3 text-sm font-medium">Thème <ThemeToggle /></div>
              <InstallButton tone="plain" />
              <button type="button" onClick={logout} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium hover:bg-muted">
                <LogOut className="size-[18px]" aria-hidden /> Déconnexion
              </button>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      <nav className="no-print fixed inset-x-0 bottom-0 z-30 grid auto-cols-fr grid-flow-col border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="Navigation rapide">
        {mobile.slice(0, 2).map((it) => <MobileLink key={it.href} it={it} active={isActive(pathname, it)} />)}
        {canCreate && (
          <Link href="/express" className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-primary" data-tour="nav-express-mobile">
            <span className="grid h-8 w-14 place-items-center rounded-full bg-primary text-primary-foreground"><Zap className="size-5" aria-hidden /></span>
            Dépôt / retrait
          </Link>
        )}
        {mobile.slice(2).map((it) => <MobileLink key={it.href} it={it} active={isActive(pathname, it)} />)}
        <button type="button" onClick={() => setOpen(true)} className="flex min-h-15 flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground">
          <Menu className="size-6" aria-hidden /> Menu
        </button>
      </nav>
    </>
  );
}

function MobileLink({ it, active }: { it: Item; active: boolean }) {
  return (
    <Link href={it.href} aria-current={active ? "page" : undefined} className={cn("relative flex min-h-15 flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground", active && "font-semibold text-primary")}>
      <it.icon className="size-6" aria-hidden />
      {it.label}
      <Badge n={it.badge} className="absolute top-1 left-1/2 ml-1.5" />
    </Link>
  );
}
