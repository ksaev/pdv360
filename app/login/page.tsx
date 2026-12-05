import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { AuthShell } from "@/components/auth-shell";
import Link from "next/link";
import { Download } from "lucide-react";
import { LoginForm } from "./login-form";

export const metadata = { title: "Connexion" };


export default async function LoginPage() {
  if (await getUser()) redirect("/");
  return (
    <AuthShell>
      <LoginForm />
      <Link href="/installer" className="flex items-center justify-center gap-2 text-sm font-semibold text-primary">
        <Download className="size-4" /> Installer l&apos;application sur cet appareil
      </Link>
    </AuthShell>
  );
}

