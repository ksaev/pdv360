import { requireContext } from "@/lib/tenancy/context";
import { can } from "@/lib/tenancy/permissions";
import { InstallBanner } from "@/components/pwa/install-button";
import { db } from "@/lib/db";
import { countToAnswer, ifPartnersReady } from "@/lib/ledger/partners";
import { AppNav, TopBar, type NavContext } from "@/components/app-nav";
import { SectionTabs } from "@/components/shell/section-tabs";
import { GuidedTour } from "@/components/tour/guided-tour";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const ctx = await requireContext();
  const [prefs, toAnswer] = await Promise.all([
    db.query(`SELECT tour_done_at FROM user_prefs WHERE user_id = $1`, [ctx.user.id]),
    can(ctx.role, "partner.manage") ? ifPartnersReady(countToAnswer(db, ctx.orgId), 0) : 0,
  ]);
  const nav: NavContext = {
    userId: ctx.user.id,
    userName: ctx.user.name,
    email: ctx.user.email,
    orgId: ctx.orgId,
    orgName: ctx.orgName,
    role: ctx.role,
    posId: ctx.posId,
    posName: ctx.posName,
    posLocked: ctx.posLocked,
    poses: ctx.poses,
    orgs: ctx.orgs,
    isPlatformAdmin: ctx.isPlatformAdmin,
    toAnswer,
  };
  return (
    <div className="flex min-h-dvh flex-1 flex-col md:flex-row">
      <AppNav ctx={nav} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar ctx={nav} />
        <main id="contenu" className="mx-auto w-full max-w-[1480px] min-w-0 flex-1 px-4 pt-3 pb-28 md:px-6 md:pt-5 md:pb-12 xl:px-8">
          <SectionTabs role={ctx.role} />
          <InstallBanner />
          {children}
        </main>
      </div>
      <GuidedTour autoStart={!prefs.rows[0]?.tour_done_at} role={ctx.role} />
    </div>
  );
}
