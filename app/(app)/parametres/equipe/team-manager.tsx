"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Copy, Share2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { inviteMemberAction, revokeInvitationAction, updateMemberAction } from "@/app/actions/org";
import { ROLE_LABELS, canAssignRole, type Role } from "@/lib/tenancy/permissions";

export type Member = { user_id: string; role: Role; pos_id: string | null; active: boolean; name: string; email: string; pos_name: string | null; last_seen: string | null };
export type Invitation = { id: string; email: string; role: Role; expires_at: string; pos_name: string | null };

const fmt = (d: string) => new Date(d).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
const ROLE_HELP: Record<Role, string> = {
  owner: "Tous les droits",
  manager: "Opérations, annulations, confirmations, réglages, rapports, équipe (agents)",
  agent: "Saisie et reçus sur son point de vente uniquement",
  viewer: "Consultation et rapports",
};

export function TeamManager({ me, myRole, poses, members, invitations }: { me: string; myRole: Role; poses: { id: string; name: string }[]; members: Member[]; invitations: Invitation[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("agent");
  const [posId, setPosId] = useState(poses[0]?.id ?? "");
  const [link, setLink] = useState<string | null>(null);
  const assignable = (["manager", "agent", "viewer"] as Role[]).filter((r) => canAssignRole(myRole, r));
  const sel = "h-11 w-full rounded-lg border bg-card px-3 text-sm";

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, msg: string) {
    start(async () => {
      const r = await fn();
      if (!r.ok) return void toast.error(r.error ?? "Erreur");
      toast.success(msg);
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase">Membres</h2>
        <ul className="divide-y rounded-2xl bg-card ring-1 ring-border">
          {members.map((m) => {
            const editable = m.user_id !== me && canAssignRole(myRole, m.role);
            return (
              <li key={m.user_id} className={`flex flex-wrap items-center gap-3 p-4 ${m.active ? "" : "opacity-60"}`}>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">
                    {m.name} {m.user_id === me && <span className="text-xs text-muted-foreground">(vous)</span>}
                    {!m.active && <span className="ml-2 rounded bg-muted px-1.5 text-[11px] uppercase">Désactivé</span>}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {m.email} · {m.last_seen ? `dernière activité ${fmt(m.last_seen)}` : "jamais connecté"}
                  </div>
                </div>
                {editable ? (
                  <>
                    <select
                      aria-label={`Rôle de ${m.name}`}
                      value={m.role}
                      disabled={pending}
                      onChange={(e) => run(() => updateMemberAction(m.user_id, { role: e.target.value as Role, posId: m.pos_id ?? poses[0]?.id }), "Rôle modifié")}
                      className="h-9 rounded-lg border bg-card px-2 text-sm"
                    >
                      {assignable.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABELS[r]}
                        </option>
                      ))}
                    </select>
                    {m.role !== "manager" && (
                      <select
                        aria-label={`Point de vente de ${m.name}`}
                        value={m.pos_id ?? ""}
                        disabled={pending}
                        onChange={(e) => run(() => updateMemberAction(m.user_id, { posId: e.target.value || null }), "Affectation modifiée")}
                        className="h-9 rounded-lg border bg-card px-2 text-sm"
                      >
                        {m.role === "viewer" && <option value="">Tous les PDV</option>}
                        {poses.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={pending}
                      onClick={() =>
                        confirm(m.active ? `Désactiver ${m.name} ? Ses appareils seront déconnectés ; ses opérations restent dans l'historique.` : `Réactiver ${m.name} ?`) &&
                        run(() => updateMemberAction(m.user_id, { active: !m.active }), m.active ? "Membre désactivé" : "Membre réactivé")
                      }
                    >
                      {m.active ? "Désactiver" : "Réactiver"}
                    </Button>
                  </>
                ) : (
                  <span className="rounded-full bg-accent px-2.5 py-1 text-xs font-semibold text-primary">
                    {ROLE_LABELS[m.role]}
                    {m.pos_name ? ` · ${m.pos_name}` : ""}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="space-y-3 rounded-2xl bg-card p-4 ring-1 ring-border">
        <h2 className="flex items-center gap-2 font-semibold">
          <UserPlus className="size-5" /> Inviter une personne
        </h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1 sm:col-span-3">
            <Label htmlFor="inv-email">E-mail de la personne</Label>
            <Input id="inv-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11" placeholder="agent@exemple.com" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="inv-role">Rôle</Label>
            <select id="inv-role" value={role} onChange={(e) => setRole(e.target.value as Role)} className={sel}>
              {assignable.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </div>
          {role !== "manager" && (
            <div className="space-y-1">
              <Label htmlFor="inv-pos">Point de vente</Label>
              <select id="inv-pos" value={posId} onChange={(e) => setPosId(e.target.value)} className={sel}>
                {role === "viewer" && <option value="">Tous les PDV</option>}
                {poses.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <Button
            className="h-11 self-end"
            disabled={pending || !email.includes("@")}
            onClick={() =>
              start(async () => {
                const r = await inviteMemberAction({ email, role: role as "manager" | "agent" | "viewer", posId: role === "manager" ? null : posId || null });
                if (!r.ok) return void toast.error(r.error);
                setLink(r.link);
                setEmail("");
                router.refresh();
              })
            }
          >
            Créer le lien
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">{ROLE_HELP[role]}.</p>
        {link && (
          <div className="space-y-2 rounded-xl bg-success-soft p-3 text-sm">
            <p className="font-semibold text-success">Lien d&apos;invitation personnel (valable 7 jours, utilisable une fois) :</p>
            <code className="block break-all rounded bg-card p-2 text-xs">{link}</code>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => navigator.clipboard.writeText(link).then(() => toast.success("Lien copié"))}>
                <Copy /> Copier
              </Button>
              <a
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-sm font-medium ring-1 ring-border"
                href={`https://wa.me/?text=${encodeURIComponent(`Rejoignez notre équipe sur PDV 360 : ${link}`)}`}
                target="_blank"
                rel="noreferrer"
              >
                <Share2 className="size-4" /> WhatsApp
              </a>
            </div>
            <p className="text-xs text-muted-foreground">Ce lien ne sera plus affiché : seul son empreinte est conservée. En cas de perte, créez une nouvelle invitation.</p>
          </div>
        )}
      </section>

      {invitations.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase">Invitations en attente</h2>
          <ul className="divide-y rounded-2xl bg-card ring-1 ring-border">
            {invitations.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <span>
                  <strong>{i.email}</strong> · {ROLE_LABELS[i.role]}
                  {i.pos_name ? ` · ${i.pos_name}` : ""} <span className="text-xs text-muted-foreground">· expire le {fmt(i.expires_at)}</span>
                </span>
                <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => revokeInvitationAction(i.id), "Invitation révoquée")}>
                  Révoquer
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
