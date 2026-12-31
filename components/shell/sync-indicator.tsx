"use client";
import Link from "next/link";
import { CloudOff, RefreshCw, CheckCircle2, AlertTriangle, LogIn } from "lucide-react";
import { syncNow, useSyncEngine, useSyncState } from "@/lib/offline/sync";
import { cn } from "@/lib/utils";

function ago(iso: string | null) {
  if (!iso) return "jamais";
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "à l'instant";
  if (s < 3600) return `il y a ${Math.round(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.round(s / 3600)} h`;
  return new Date(iso).toLocaleDateString("fr-FR");
}

/** Monte le moteur de synchronisation (une fois, dans la coquille connectée). */
export function SyncEngine({ userId, orgId }: { userId: string; orgId: string }) {
  useSyncEngine({ userId, orgId });
  return null;
}

/** Indicateur toujours visible : connexion, éléments en attente, conflits, dernière synchronisation. */
export function SyncIndicator({ compact = false, className }: { compact?: boolean; className?: string }) {
  const s = useSyncState();
  const tone = s.sessionExpired || s.conflicts > 0 ? "warn" : !s.online ? "off" : s.pending > 0 ? "pending" : "ok";
  const Icon = s.sessionExpired ? LogIn : tone === "warn" ? AlertTriangle : tone === "off" ? CloudOff : s.syncing || tone === "pending" ? RefreshCw : CheckCircle2;
  const label = s.sessionExpired
    ? "Reconnexion requise"
    : !s.online
      ? s.pending > 0
        ? `Hors connexion · ${s.pending} en attente`
        : "Hors connexion"
      : s.conflicts > 0
        ? `${s.conflicts} à vérifier`
        : s.pending > 0
          ? `${s.pending} en attente`
          : s.syncing
            ? "Synchronisation…"
            : "Synchronisé";
  const detail = `Dernière synchronisation : ${ago(s.lastSync)}${s.lastError ? ` — ${s.lastError}` : ""}`;
  return (
    <div className={cn("flex items-center gap-1", className)} data-tour="sync">
      <Link
        href="/synchronisation"
        title={detail}
        aria-label={`${label}. ${detail}`}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full min-h-8 px-2.5 py-1 text-xs font-semibold ring-1",
          tone === "ok" && "bg-success-soft text-success ring-success/20",
          tone === "pending" && "bg-accent text-primary ring-primary/20",
          tone === "off" && "bg-muted text-foreground ring-border",
          tone === "warn" && "bg-warning-soft text-warning ring-warning/25",
        )}
      >
        <Icon className={cn("size-3.5", s.syncing && "animate-spin")} />
        <span className={cn("whitespace-nowrap", compact && (tone === "ok" ? "max-lg:sr-only" : "max-sm:sr-only"))}>{label}</span>
      </Link>
      {!compact && (
        <button
          type="button"
          onClick={() => void syncNow("manual")}
          disabled={s.syncing}
          className="grid size-7 place-items-center rounded-full text-muted-foreground hover:bg-muted disabled:opacity-50"
          title="Synchroniser maintenant"
          aria-label="Synchroniser maintenant"
        >
          <RefreshCw className={cn("size-3.5", s.syncing && "animate-spin")} />
        </button>
      )}
    </div>
  );
}
