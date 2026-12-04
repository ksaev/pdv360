"use client";
// Moteur de synchronisation côté appareil.
//
// Déclencheurs : ouverture de l'application, retour de connexion (online), retour au
// premier plan (visibilitychange), minuterie tant qu'il reste des éléments en attente,
// action manuelle. Le Background Sync du navigateur n'est PAS utilisé comme seul mécanisme.
//
// Règle d'or : un élément local n'est marqué « synchronisé » qu'après accusé du serveur.
import { useSyncExternalStore, useEffect } from "react";
import type { ReceiptConfig, ReceiptFormat } from "@/lib/receipts/types";
import type { TariffRule } from "@/lib/domain/tariffs";
import { deviceId, getCache, localDb, putCache, seal, setMeta, getMeta, unseal, uuidv7, type OutboxRecord } from "./store";

export type Referentials = {
  serverTime: string;
  user: { id: string; name: string };
  org: { id: string; name: string; businessName: string };
  pos: { id: string; name: string };
  role: string;
  services: { id: string; name: string; color: string; commission_settlement: "instant" | "periodic"; active: boolean }[];
  tariffs: TariffRule[];
  wallets: { id: string; name: string; kind: string; service_id: string | null; balance: number }[];
  templates: Partial<Record<"deposit" | "withdrawal", { format: ReceiptFormat; config: ReceiptConfig }>>;
  recent: { id: string; reference: string; type: string; amount: number; fee: number; status: string; occurred_at: string; service_name: string | null; origin: string }[];
};

export type OperationSummary = {
  type: "deposit" | "withdrawal";
  amount: number;
  fee: number;
  commission: number;
  serviceId: string;
  serviceName: string;
  serviceColor: string;
  externalRef: string | null;
  customerName: string | null;
  customerPhone: string | null;
  cashAmount: number;
  posName: string;
};

export type SyncState = {
  online: boolean;
  syncing: boolean;
  pending: number;
  conflicts: number;
  lastSync: string | null;
  lastError: string | null;
  sessionExpired: boolean;
  scope: { userId: string; orgId: string } | null;
};

// ------------------------------------------------------------------ état observable
let state: SyncState = {
  online: typeof navigator === "undefined" ? true : navigator.onLine,
  syncing: false,
  pending: 0,
  conflicts: 0,
  lastSync: null,
  lastError: null,
  sessionExpired: false,
  scope: null,
};
const listeners = new Set<() => void>();
function setState(patch: Partial<SyncState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
const SERVER_STATE: SyncState = { ...state, online: true };

export function useSyncState(): SyncState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => SERVER_STATE,
  );
}

let channel: BroadcastChannel | null = null;
function broadcast() {
  try {
    channel ??= new BroadcastChannel("pdv360-sync");
    channel.postMessage("changed");
  } catch {
    /* navigateur sans BroadcastChannel */
  }
}

// ------------------------------------------------------------------ comptage local
export async function refreshCounts() {
  const s = state.scope;
  if (!s) return;
  const rows = await localDb().outbox.where("[userId+orgId]").equals([s.userId, s.orgId]).toArray();
  setState({
    pending: rows.filter((r) => r.status === "pending" || r.status === "syncing").length,
    conflicts: rows.filter((r) => r.status === "conflict").length,
    lastSync: (await getMeta<string>(`lastSync:${s.orgId}`)) ?? state.lastSync,
  });
}

// ------------------------------------------------------------------ file d'attente
export async function enqueue(input: {
  kind: "operation" | "ticket";
  posId: string | null;
  payload: Record<string, unknown>;
  summary?: unknown;
}): Promise<OutboxRecord> {
  const s = state.scope;
  if (!s) throw new Error("Session non initialisée");
  const now = new Date().toISOString();
  const rec: OutboxRecord = {
    clientId: uuidv7(),
    kind: input.kind,
    userId: s.userId,
    orgId: s.orgId,
    posId: input.posId,
    status: "pending",
    createdAt: now,
    offline: !navigator.onLine || !state.online,
    attempts: 0,
    updatedAt: now,
    result: null,
    sealed: await seal({ payload: input.payload, summary: input.summary ?? null }),
  };
  await localDb().outbox.add(rec);
  await refreshCounts();
  broadcast();
  return rec;
}

export async function readRecord<T = { payload: Record<string, unknown>; summary: OperationSummary | null }>(rec: OutboxRecord): Promise<T> {
  return unseal<T>(rec.sealed);
}

export async function listOutbox(limit = 50): Promise<OutboxRecord[]> {
  const s = state.scope;
  if (!s) return [];
  const rows = await localDb().outbox.where("[userId+orgId]").equals([s.userId, s.orgId]).toArray();
  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
}

/** Relance un élément en conflit (même identifiant : aucun doublon possible). */
export async function retryItem(clientId: string) {
  await localDb().outbox.update(clientId, { status: "pending", lastError: null, updatedAt: new Date().toISOString() });
  await refreshCounts();
  broadcast();
  void syncNow("manual");
}

/** Abandon explicite par l'utilisateur d'un élément jamais accepté par le serveur (conservé pour mémoire). */
export async function abandonItem(clientId: string) {
  const r = await localDb().outbox.get(clientId);
  if (!r || r.status === "synced") return;
  await localDb().outbox.update(clientId, { status: "abandoned", updatedAt: new Date().toISOString() });
  await refreshCounts();
  broadcast();
}

// ------------------------------------------------------------------ envoi / réception
type PushResponse = {
  results: { clientId: string; status: "synced" | "conflict" | "error"; message?: string; id?: string; reference?: string; receiptId?: string | null; receiptToken?: string | null; ticketId?: string; duplicate?: boolean }[];
};

class NetworkError extends Error {}
class AuthError extends Error {}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });
  } catch {
    throw new NetworkError("Pas de connexion");
  }
  if (res.status === 401) throw new AuthError("Session expirée");
  if (!res.ok) throw new Error(`Serveur indisponible (${res.status})`);
  return (await res.json()) as T;
}

async function push(): Promise<void> {
  const s = state.scope!;
  const db = localDb();
  const all = await db.outbox.where("[userId+orgId]").equals([s.userId, s.orgId]).toArray();
  const queue = all.filter((r) => r.status === "pending" || r.status === "syncing").sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const dev = await deviceId();
  for (let i = 0; i < queue.length; i += 20) {
    const batch = queue.slice(i, i + 20);
    await db.outbox.bulkUpdate(batch.map((r) => ({ key: r.clientId, changes: { status: "syncing" as const } })));
    const items = await Promise.all(
      batch.map(async (r) => {
        const { payload } = await unseal<{ payload: unknown }>(r.sealed);
        return { clientId: r.clientId, kind: r.kind, createdAt: r.createdAt, offline: r.offline, posId: r.posId, payload };
      }),
    );
    let resp: PushResponse;
    try {
      resp = await postJson<PushResponse>("/api/sync/push", { deviceId: dev, items });
    } catch (e) {
      // Rien n'est perdu : les éléments repassent en attente.
      await db.outbox.bulkUpdate(batch.map((r) => ({ key: r.clientId, changes: { status: "pending" as const, attempts: r.attempts + 1, lastError: (e as Error).message } })));
      throw e;
    }
    const now = new Date().toISOString();
    for (const res of resp.results) {
      const r = batch.find((b) => b.clientId === res.clientId);
      if (!r) continue;
      if (res.status === "synced")
        await db.outbox.update(r.clientId, {
          status: "synced",
          lastError: null,
          updatedAt: now,
          result: { id: res.id, reference: res.reference, receiptId: res.receiptId, receiptToken: res.receiptToken, ticketId: res.ticketId, duplicate: res.duplicate },
        });
      else if (res.status === "conflict") await db.outbox.update(r.clientId, { status: "conflict", lastError: res.message ?? "Refusé par le serveur", updatedAt: now });
      else await db.outbox.update(r.clientId, { status: "pending", attempts: r.attempts + 1, lastError: res.message ?? "Erreur", updatedAt: now });
    }
    // Éléments sans réponse (ne devrait pas arriver) : remis en attente.
    for (const r of batch)
      if (!resp.results.some((x) => x.clientId === r.clientId)) await db.outbox.update(r.clientId, { status: "pending" });
  }
}

async function pull(): Promise<Referentials | null> {
  let res: Response;
  try {
    res = await fetch("/api/sync/pull", { cache: "no-store" });
  } catch {
    throw new NetworkError("Pas de connexion");
  }
  if (res.status === 401) throw new AuthError("Session expirée");
  if (!res.ok) throw new Error(`Serveur indisponible (${res.status})`);
  const ref = (await res.json()) as Referentials;
  await putCache(`ref:${ref.user.id}:${ref.org.id}`, ref);
  await setMeta("activeScope", { userId: ref.user.id, orgId: ref.org.id });
  return ref;
}

export async function loadReferentials(): Promise<{ value: Referentials; updatedAt: string } | null> {
  const s = state.scope ?? (await getMeta<{ userId: string; orgId: string }>("activeScope"));
  if (!s) return null;
  return getCache<Referentials>(`ref:${s.userId}:${s.orgId}`);
}

let running: Promise<void> | null = null;

/** Synchronise maintenant (envoi puis réception). Un seul passage à la fois, tous onglets confondus. */
export function syncNow(reason: "open" | "online" | "focus" | "timer" | "manual" | "enqueue" = "manual"): Promise<void> {
  if (running) return running;
  running = (async () => {
    if (!state.scope) return;
    setState({ syncing: true });
    const work = async () => {
      try {
        await push();
        await pull();
        const now = new Date().toISOString();
        await setMeta(`lastSync:${state.scope!.orgId}`, now);
        setState({ online: true, lastSync: now, lastError: null, sessionExpired: false });
        await pruneSynced();
      } catch (e) {
        if (e instanceof NetworkError) setState({ online: false, lastError: null });
        else if (e instanceof AuthError) setState({ sessionExpired: true, lastError: "Session expirée : reconnectez-vous pour synchroniser" });
        else setState({ lastError: (e as Error).message });
      }
    };
    try {
      if (typeof navigator !== "undefined" && "locks" in navigator) await navigator.locks.request("pdv360-sync", work);
      else await work();
    } finally {
      await refreshCounts();
      setState({ syncing: false });
      broadcast();
      void reason;
    }
  })().finally(() => {
    running = null;
  });
  return running;
}

/** Les éléments confirmés par le serveur depuis plus de 30 jours peuvent quitter l'appareil. */
async function pruneSynced() {
  const limit = new Date(Date.now() - 30 * 86400_000).toISOString();
  await localDb()
    .outbox.filter((r) => r.status === "synced" && r.updatedAt < limit)
    .delete();
}

// ------------------------------------------------------------------ montage dans l'application
/** À monter une fois dans l'interface connectée. */
export function useSyncEngine(scope: { userId: string; orgId: string } | null) {
  useEffect(() => {
    if (!scope) return;
    setState({ scope });
    void setMeta("activeScope", scope);
    void refreshCounts().then(() => syncNow("open"));

    const onOnline = () => {
      setState({ online: true });
      void syncNow("online");
    };
    const onOffline = () => setState({ online: false });
    const onVisible = () => {
      if (document.visibilityState === "visible") void syncNow("focus");
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVisible);
    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel("pdv360-sync");
      ch.onmessage = () => void refreshCounts();
    } catch {
      /* ignoré */
    }
    const timer = window.setInterval(() => {
      if (state.pending > 0 || !state.online) void syncNow("timer");
    }, 30_000);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
      ch?.close();
    };
  }, [scope?.userId, scope?.orgId]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Mode hors connexion pur (page servie depuis le cache) : reprend le dernier contexte connu. */
export async function restoreScope(): Promise<{ userId: string; orgId: string } | null> {
  const s = await getMeta<{ userId: string; orgId: string }>("activeScope");
  if (s) setState({ scope: s });
  await refreshCounts();
  return s;
}

/** Nombre d'éléments non synchronisés pour cet utilisateur (avant déconnexion). */
export async function unsyncedCount(): Promise<number> {
  await refreshCounts();
  return state.pending + state.conflicts;
}

/** Nettoyage à la déconnexion : référentiels et page en cache. La file n'est jamais vidée ici. */
export async function clearLocalSession() {
  await localDb().cache.clear();
  await setMeta("activeScope", null);
  setState({ scope: null, pending: 0, conflicts: 0 });
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    reg?.active?.postMessage({ type: "logout" });
  } catch {
    /* ignoré */
  }
}
