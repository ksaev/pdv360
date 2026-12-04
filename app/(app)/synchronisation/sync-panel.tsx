"use client";
import { useEffect, useState } from "react";
import { RefreshCw, Wifi, WifiOff, Smartphone } from "lucide-react";
import { OutboxList } from "@/components/offline/outbox-list";
import { syncNow, useSyncState } from "@/lib/offline/sync";
import { deviceId } from "@/lib/offline/store";
import { cn } from "@/lib/utils";

export function SyncPanel() {
  const s = useSyncState();
  const [dev, setDev] = useState<string>("");
  useEffect(() => void deviceId().then(setDev), []);
  const cards = [
    { label: "Connexion", value: s.online ? "En ligne" : "Hors connexion", icon: s.online ? Wifi : WifiOff, tone: s.online ? "text-success" : "text-warning" },
    { label: "En attente", value: String(s.pending), icon: RefreshCw, tone: s.pending ? "text-primary" : "" },
    { label: "À vérifier", value: String(s.conflicts), icon: RefreshCw, tone: s.conflicts ? "text-warning" : "" },
    { label: "Dernière synchronisation", value: s.lastSync ? new Date(s.lastSync).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "medium" }) : "jamais", icon: RefreshCw, tone: "" },
  ];
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-2xl bg-card p-4 ring-1 ring-border">
            <div className="text-xs text-muted-foreground">{c.label}</div>
            <div className={cn("mt-1 text-lg font-bold", c.tone)}>{c.value}</div>
          </div>
        ))}
      </div>
      {s.lastError && <div className="rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning">{s.lastError}</div>}
      {s.sessionExpired && (
        <div className="rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning">
          Votre session a expiré. Vos saisies restent sur l&apos;appareil : <a className="font-semibold underline" href="/login">reconnectez-vous</a> pour les envoyer.
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void syncNow("manual")}
          disabled={s.syncing}
          className="inline-flex h-12 items-center gap-2 rounded-xl bg-primary px-5 font-semibold text-white disabled:opacity-60"
        >
          <RefreshCw className={cn("size-5", s.syncing && "animate-spin")} /> Synchroniser maintenant
        </button>
        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <Smartphone className="size-3.5" /> Appareil {dev ? dev.slice(-12) : "…"}
        </span>
      </div>
      <p className="text-sm text-muted-foreground">
        « À vérifier » : le serveur a refusé l&apos;opération (solde insuffisant, référence déjà utilisée, droits…). Rien n&apos;est corrigé automatiquement :
        corrigez la cause puis « Réessayer », ou abandonnez explicitement la saisie.
      </p>
      <OutboxList limit={200} />
    </div>
  );
}
