import { redirect } from "next/navigation";
import { getUser, hasAnyUser } from "@/lib/auth";
import { LoginForm } from "./login-form";

export const metadata = { title: "Connexion" };

export default async function LoginPage() {
  if (await getUser()) redirect("/");
  const setup = !(await hasAnyUser());
  return (
    <main className="flex min-h-dvh flex-1 items-center justify-center bg-navy px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center text-white">
          <div className="mx-auto mb-4 grid size-16 place-items-center rounded-2xl bg-white/10">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="" className="size-12" />
          </div>
          <h1 className="text-3xl font-bold tracking-tight">MON FLUX</h1>
          <p className="mt-1 text-sm text-blue-200">Caisse personnelle &amp; point de vente</p>
        </div>
        <LoginForm setup={setup} />
      </div>
    </main>
  );
}
