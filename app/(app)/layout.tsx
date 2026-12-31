import { requireContext } from "@/lib/tenancy/context";
import { InstallBanner } from "@/components/pwa/install-button";
import { db } from "@/lib/db";
import { AppNav } from "@/components/app-nav";
import { GuidedTour } from "@/components/tour/guided-tour";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const ctx = await requireContext();
  const prefs = (await db.query(`SELECT tour_done_at FROM user_prefs WHERE user_id = $1`, [ctx.user.id])).rows[0];
  return (
    <div className="flex min-h-dvh flex-1 flex-col md:flex-row">
      <AppNav
        ctx={{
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
        }}
      />
      <main id="contenu" className="mx-auto w-full max-w-[1600px] min-w-0 flex-1 px-4 pt-4 pb-28 md:px-6 md:pt-6 md:pb-10 xl:px-8">
        <InstallBanner />
        {children}
      </main>
      <GuidedTour autoStart={!prefs?.tour_done_at} role={ctx.role} />
    </div>
  );
}
