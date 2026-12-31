"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Laptop, Smartphone } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type S = { id: string; token: string; userAgent?: string | null; ipAddress?: string | null; updatedAt: Date | string; createdAt: Date | string };

function device(ua?: string | null) {
  if (!ua) return { label: "Appareil inconnu", mobile: false };
  const mobile = /Android|iPhone|iPad|Mobile/i.test(ua);
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad/i.test(ua) ? "iOS" : /Windows/i.test(ua) ? "Windows" : /Mac OS/i.test(ua) ? "macOS" : /Linux/i.test(ua) ? "Linux" : "";
  const br = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Navigateur";
  return { label: `${br}${os ? ` · ${os}` : ""}`, mobile };
}

export function SecurityClient() {
  const [sessions, setSessions] = useState<S[] | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [version, setVersion] = useState(0);
  const load = () => setVersion((v) => v + 1);
  useEffect(() => {
    let alive = true;
    Promise.all([authClient.listSessions(), authClient.getSession()]).then(([list, me]) => {
      if (!alive) return;
      setSessions((list.data as S[] | null) ?? []);
      setCurrent(me.data?.session.token ?? null);
    });
    return () => {
      alive = false;
    };
  }, [version]);

  async function revoke(token: string) {
    setBusy(true);
    const r = await authClient.revokeSession({ token });
    setBusy(false);
    if (r.error) return void toast.error(r.error.message ?? "Échec");
    toast.success("Appareil déconnecté");
    load();
  }
  async function revokeOthers() {
    if (!confirm("Déconnecter toutes les autres sessions ?")) return;
    setBusy(true);
    const r = await authClient.revokeOtherSessions();
    setBusy(false);
    if (r.error) return void toast.error(r.error.message ?? "Échec");
    toast.success("Autres sessions déconnectées");
    load();
  }

  async function changePassword(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const next = String(fd.get("next"));
    if (next !== String(fd.get("confirm"))) return void toast.error("Les mots de passe ne correspondent pas");
    setBusy(true);
    const r = await authClient.changePassword({ currentPassword: String(fd.get("current")), newPassword: next, revokeOtherSessions: true });
    setBusy(false);
    if (r.error) return void toast.error(r.error.message ?? "Mot de passe actuel incorrect");
    form.reset();
    toast.success("Mot de passe modifié ; les autres appareils sont déconnectés");
    load();
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_25rem]">
      <section className="panel overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
          <h2 className="text-[15px] font-semibold">Sessions ouvertes</h2>
          <Button variant="outline" size="sm" disabled={busy || (sessions?.length ?? 0) < 2} onClick={revokeOthers}>
            Déconnecter les autres
          </Button>
        </div>
        {!sessions ? (
          <div className="skeleton m-4 h-16" />
        ) : (
          <ul className="divide-y">
            {sessions.map((s) => {
              const d = device(s.userAgent);
              const Icon = d.mobile ? Smartphone : Laptop;
              const mine = s.token === current;
              return (
                <li key={s.id} className="flex items-center gap-3 p-4">
                  <Icon className="size-5 text-muted-foreground" />
                  <div className="min-w-0 flex-1 text-sm">
                    <div className="font-semibold">
                      {d.label} {mine && <span className="rounded bg-success-soft px-1.5 text-[11px] text-success">cet appareil</span>}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {s.ipAddress || "IP inconnue"} · actif le {new Date(s.updatedAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}
                    </div>
                  </div>
                  {!mine && (
                    <Button variant="outline" size="sm" disabled={busy} onClick={() => revoke(s.token)}>
                      Déconnecter
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <form onSubmit={changePassword} className="panel space-y-3 p-4 sm:p-5">
        <h2 className="text-[15px] font-semibold">Changer de mot de passe</h2>
        {(
          [
            ["current", "Mot de passe actuel", "current-password"],
            ["next", "Nouveau mot de passe (8 caractères min.)", "new-password"],
            ["confirm", "Confirmer le nouveau mot de passe", "new-password"],
          ] as const
        ).map(([n, l, ac]) => (
          <div key={n} className="space-y-1">
            <Label htmlFor={`pw-${n}`}>{l}</Label>
            <Input id={`pw-${n}`} name={n} type="password" required minLength={n === "current" ? 1 : 8} autoComplete={ac} className="h-11" />
          </div>
        ))}
        <Button type="submit" disabled={busy} className="h-11 w-full">
          Modifier le mot de passe
        </Button>
      </form>
    </div>
  );
}
