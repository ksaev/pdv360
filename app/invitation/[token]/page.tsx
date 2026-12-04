import Link from "next/link";
import { db } from "@/lib/db";
import { sha256 } from "@/lib/ledger/receipts";
import { getUser } from "@/lib/auth";
import { ROLE_LABELS, type Role } from "@/lib/tenancy/permissions";
import { AuthShell } from "@/components/auth-shell";
import { LoginForm } from "@/app/login/login-form";
import { JoinNow } from "./join-now";

export const metadata = { title: "Invitation", robots: { index: false } };

export default async function InvitationPage({ params }: PageProps<"/invitation/[token]">) {
  const { token } = await params;
  const inv = /^[A-Za-z0-9_-]{20,100}$/.test(token)
    ? (
        await db.query(
          `SELECT i.email, i.role, i.expires_at, i.accepted_at, i.revoked_at, o.name AS org_name, p.name AS pos_name
             FROM invitations i JOIN organizations o ON o.id = i.org_id LEFT JOIN points_of_sale p ON p.id = i.pos_id
            WHERE i.token_hash = $1`,
          [sha256(token)],
        )
      ).rows[0]
    : null;
  const usable = inv && !inv.accepted_at && !inv.revoked_at && new Date(inv.expires_at) > new Date();
  const user = usable ? await getUser() : null;

  const title = usable ? (
    <div className="rounded-2xl bg-accent p-4 text-sm">
      <p className="font-heading text-lg font-bold text-foreground">Rejoindre {inv.org_name}</p>
      <p className="mt-1 text-muted-foreground">
        Vous êtes invité(e) comme <strong>{ROLE_LABELS[inv.role as Role]}</strong>
        {inv.pos_name ? <> au point de vente <strong>{inv.pos_name}</strong></> : null}. Utilisez l&apos;adresse <strong>{inv.email}</strong>.
      </p>
    </div>
  ) : null;

  return (
    <AuthShell title={title}>
      {!usable ? (
        <div className="space-y-3 rounded-2xl bg-card p-6 text-center ring-1 ring-border">
          <p className="font-semibold">Invitation invalide, expirée ou déjà utilisée.</p>
          <p className="text-sm text-muted-foreground">Demandez un nouveau lien au responsable de votre point de vente.</p>
          <Link href="/login" className="text-sm font-semibold text-primary">Aller à la connexion</Link>
        </div>
      ) : user ? (
        <JoinNow token={token} sameEmail={user.email.toLowerCase() === String(inv.email).toLowerCase()} email={user.email} />
      ) : (
        <LoginForm invite={{ token, email: inv.email }} />
      )}
    </AuthShell>
  );
}
