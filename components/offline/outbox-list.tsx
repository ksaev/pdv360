"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CheckCircle2, Clock, AlertTriangle, Ban, RefreshCw, ReceiptText } from "lucide-react";
import { abandonItem, listOutbox, readRecord, retryItem, useSyncState, type OperationSummary } from "@/lib/offline/sync";
import type { OutboxRecord } from "@/lib/offline/store";
import { formatAmount } from "@/lib/domain/money";
import { cn } from "@/lib/utils";

type Row = OutboxRecord & { summary: OperationSummary | null; subject?: string };

export const STATUS_LABELS: Record<OutboxRecord["status"], string> = {
  pending: "Enregistrée · en attente",
  syncing: "Envoi en cours",
  synced: "Synchronisée",
  conflict: "À vérifier",
  abandoned: "Abandonnée",
};

function StatusBadge({ status }: { status: OutboxRecord["status"] }) {
  const Icon = status === "synced" ? CheckCircle2 : status === "conflict" ? AlertTriangle : status === "abandoned" ? Ban : status === "syncing" ? RefreshCw : Clock;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold",
        status === "synced" && "bg-success-soft text-success",
        (status === "pending" || status === "syncing") && "bg-accent text-primary",
        status === "conflict" && "bg-warning-soft text-warning",
        status === "abandoned" && "bg-muted text-muted-foreground",
      )}
    >
      <Icon className={cn("size-3", status === "syncing" && "animate-spin")} />
      {STATUS_LABELS[status]}
    </span>
  );
}

/** Opérations saisies sur CET appareil, avec leur état de synchronisation. */
export function OutboxList({
  limit = 10,
  kind,
  onOpen,
  emptyText = "Aucune opération saisie sur cet appareil.",
}: {
  limit?: number;
  kind?: "operation" | "ticket";
  onOpen?: (r: Row) => void;
  emptyText?: string;
}) {
  const sync = useSyncState();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [confirmAbandon, setConfirmAbandon] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const list = (await listOutbox(kind ? 500 : limit)).filter((r) => !kind || r.kind === kind).slice(0, limit);
      const withSummary = await Promise.all(
        list.map(async (r) => {
          try {
            const d = await readRecord<{ payload: { subject?: string }; summary: OperationSummary | null }>(r);
            return { ...r, summary: d.summary, subject: d.payload?.subject };
          } catch {
            return { ...r, summary: null };
          }
        }),
      );
      if (alive) setRows(withSummary);
    })();
    return () => {
      alive = false;
    };
  }, [limit, kind, sync.pending, sync.conflicts, sync.lastSync, sync.syncing, sync.scope]);

  if (!rows) return <div className="h-20 animate-pulse rounded-xl bg-muted" />;
  if (rows.length === 0) return <p className="py-6 text-center text-sm text-muted-foreground">{emptyText}</p>;

  return (
    <ul className="divide-y rounded-2xl bg-card ring-1 ring-border">
      {rows.map((r) => (
        <li key={r.clientId} className="p-3.5">
          <div className="flex items-start gap-3">
            {r.summary && <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: r.summary.serviceColor }} aria-hidden />}
            <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onOpen?.(r)} disabled={!onOpen}>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-semibold">
                  {r.kind === "ticket" ? `Demande d'assistance : ${r.subject ?? ""}` : r.summary ? `${r.summary.type === "deposit" ? "Dépôt" : "Retrait"} ${r.summary.serviceName}` : "Opération"}
                </span>
                <StatusBadge status={r.status} />
                {r.offline && <span className="text-[11px] text-muted-foreground">saisie hors connexion</span>}
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                {new Date(r.createdAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}
                {r.result?.reference ? ` · ${r.result.reference}` : ""}
                {r.result?.duplicate ? " · déjà reçue par le serveur (aucun doublon)" : ""}
              </div>
              {r.status === "conflict" && r.lastError && <div className="mt-1.5 rounded-lg bg-warning-soft px-2.5 py-1.5 text-sm text-warning">{r.lastError}</div>}
              {r.status === "pending" && r.lastError && <div className="mt-1 text-xs text-muted-foreground">Dernier essai : {r.lastError}</div>}
            </button>
            {r.summary && <div className="amount shrink-0 text-right font-bold">{formatAmount(r.summary.amount)}</div>}
          </div>
          {(r.status === "conflict" || (r.status === "synced" && r.result?.receiptId)) && (
            <div className="mt-2.5 flex flex-wrap gap-2 pl-5">
              {r.status === "synced" && r.result?.receiptId && (
                <Link href={`/recu/${r.result.receiptId}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-primary ring-1 ring-border hover:bg-accent">
                  <ReceiptText className="size-4" /> Reçu
                </Link>
              )}
              {r.status === "conflict" && (
                <>
                  <button type="button" onClick={() => void retryItem(r.clientId)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-semibold text-white">
                    <RefreshCw className="size-4" /> Réessayer
                  </button>
                  {confirmAbandon === r.clientId ? (
                    <span className="inline-flex flex-wrap items-center gap-2 text-sm">
                      Abandonner définitivement cette saisie ? Elle ne sera jamais envoyée.
                      <button type="button" onClick={() => void abandonItem(r.clientId).then(() => setConfirmAbandon(null))} className="h-9 rounded-lg bg-danger px-3 font-semibold text-white">
                        Oui, abandonner
                      </button>
                      <button type="button" onClick={() => setConfirmAbandon(null)} className="h-9 rounded-lg px-3 ring-1 ring-border">
                        Non
                      </button>
                    </span>
                  ) : (
                    <button type="button" onClick={() => setConfirmAbandon(r.clientId)} className="h-9 rounded-lg px-3 text-sm ring-1 ring-border hover:bg-muted">
                      Abandonner…
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
