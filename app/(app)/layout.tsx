import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/data";
import { AppNav } from "@/components/app-nav";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const settings = await getSettings(user.id);
  return (
    <div className="flex min-h-dvh flex-1 flex-col md:flex-row">
      <AppNav businessName={settings.business_name} email={user.email} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-4 pb-28 md:px-8 md:pt-8 md:pb-10">{children}</main>
    </div>
  );
}
