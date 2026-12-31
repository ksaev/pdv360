import Link from "next/link";
import { Check } from "lucide-react";
import { db } from "@/lib/db";
import { getUser } from "@/lib/auth";
import { sha256 } from "@/lib/ledger/receipts";
import { findPartnerInvite } from "@/lib/ledger/partners";
import { AuthShell } from "@/components/auth-shell";
import { LoginForm } from "@/app/login/login-form";
import { JoinPartner } from "./join-partner";

export const metadata = { title: "Compte associé", robots: { index: false } };

export default async function PartnerInvitePage({ params }: PageProps<"/associe/[token]">) {
  const { token } = await params;
  const invite = /^[A-Za-z0-9_-]{20,100}$/.test(token) ? await findPartnerInvite(db, sha256(token)) : null;
  if (!invite)
    return (
      <AuthShell>
        <div className="panel space-y-3 p-6 text-center">
          <p className="font-semibold">Ce lien est expiré ou a déjà été utilisé.</p>
          <p className="text-sm text-muted-foreground">Demandez un nouveau lien à votre associé. Si vous avez déjà rejoint le compte, connectez-vous.</p>
          <Link href="/associes" className="text-sm font-semibold text-primary">Ouvrir mes comptes associés</Link>
        </div>
      </AuthShell>
    );
  const user = await getUser();
  return (
    <AuthShell
      title={
        <div className="space-y-3">
          <h1 className="text-2xl font-bold text-balance">{invite.name_a} vous invite à suivre vos comptes ensemble</h1>
          <ul className="space-y-2 text-sm text-muted-foreground">
            {["Chaque envoi d'argent est confirmé par vous deux.", "Vous voyez le même solde : qui doit combien à l'autre.", "Vos caisses et vos clients restent invisibles pour l'autre."].map((t) => (
              <li key={t} className="flex gap-2">
                <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden /> {t}
              </li>
            ))}
          </ul>
        </div>
      }
    >
      {user ? <JoinPartner token={token} inviter={invite.name_a} email={user.email} /> : <LoginForm initialMode="signup" next={`/associe/${token}`} />}
    </AuthShell>
  );
}
