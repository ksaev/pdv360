import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { AuthShell } from "@/components/auth-shell";
import { LoginForm } from "./login-form";

export const metadata = { title: "Connexion" };


export default async function LoginPage() {
  if (await getUser()) redirect("/");
  return <AuthShell><LoginForm /></AuthShell>;
}

