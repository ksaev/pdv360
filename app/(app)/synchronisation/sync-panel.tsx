"use client";
import { useEffect, useState } from "react";
import { RefreshCw, Smartphone } from "lucide-react";
import { MetricStrip, Panel } from "@/components/shell/page";
import { OutboxList } from "@/components/offline/outbox-list";
import { syncNow, useSyncState } from "@/lib/offline/sync";
import { deviceId } from "@/lib/offline/store";
import { cn } from "@/lib/utils";

export function SyncPanel() {
  const s = useSyncState();
  const [dev, setDev] = useState<string>("");
  useEffect(() => void deviceId().then(setDev), []);
  return (
    <div className="space-y-5">
      <MetricStrip
        items={[
          { label: "Connexion", value: s.online ? "En ligne" : "Hors connexion", tone: s.online ? "positive" : "warning" },
          { label: "En attente", value: s.pending },
          { label: "À vérifier", value: s.conflicts, tone: s.conflicts ? "warning" : "default" },
          { label: "Dernier envoi", value: s.lastSync ? new Date(s.lastSync).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : "Jamais", hint: s.lastSync ? new Date(s.lastSync).toLocaleDateString("fr-FR") : undefined },
        ]}
      />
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
          className="inline-flex h-12 items-center gap-2 justify-center rounded-xl bg-primary px-5 font-semibold max-sm:w-full text-white disabled:opacity-60"
        >
          <RefreshCw className={cn("size-5", s.syncing && "animate-spin")} /> Synchroniser maintenant
        </button>
        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <Smartphone className="size-3.5" /> Appareil {dev ? dev.slice(-12) : "…"}
        </span>
      </div>
      <p className="max-w-[75ch] text-sm text-muted-foreground">
        « À vérifier » : le serveur a refusé l&apos;opération (solde insuffisant, référence déjà utilisée, droits…). Rien n&apos;est corrigé automatiquement :
        corrigez la cause puis « Réessayer », ou abandonnez explicitement la saisie.
      </p>
      <Panel flush title="Saisies de cet appareil">
        <OutboxList limit={200} />
      </Panel>
    </div>
  );
}
