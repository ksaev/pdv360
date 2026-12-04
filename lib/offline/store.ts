"use client";
// Stockage local (IndexedDB via Dexie) : file d'attente persistante + référentiels en cache.
//
// Chiffrement : les contenus (montants, clients, référentiels) sont chiffrés en AES-GCM 256
// avec une clé WebCrypto NON EXTRACTIBLE générée sur l'appareil et conservée dans IndexedDB.
// Limite assumée : cette protection empêche la lecture directe des fichiers de la base locale
// et l'extraction de la clé par un script, mais ne remplace pas le verrouillage de l'appareil
// (un attaquant qui contrôle la session du navigateur peut utiliser l'application).
import Dexie, { type Table } from "dexie";

export type OutboxStatus = "pending" | "syncing" | "synced" | "conflict" | "abandoned";

export type Sealed = { iv: Uint8Array; data: ArrayBuffer };

export type OutboxRecord = {
  clientId: string;
  kind: "operation" | "ticket";
  userId: string;
  orgId: string;
  posId: string | null;
  status: OutboxStatus;
  createdAt: string;
  offline: boolean;
  attempts: number;
  lastError?: string | null;
  updatedAt: string;
  result?: { id?: string; reference?: string; receiptId?: string | null; receiptToken?: string | null; ticketId?: string; duplicate?: boolean } | null;
  sealed: Sealed; // { payload, summary }
};

type CacheRecord = { key: string; sealed: Sealed; updatedAt: string };
type MetaRecord = { key: string; value: unknown };

class PdvDb extends Dexie {
  outbox!: Table<OutboxRecord, string>;
  cache!: Table<CacheRecord, string>;
  meta!: Table<MetaRecord, string>;
  constructor() {
    super("pdv360");
    this.version(1).stores({
      outbox: "clientId, [userId+orgId], status, createdAt",
      cache: "key",
      meta: "key",
    });
  }
}

let _db: PdvDb | null = null;
export function localDb(): PdvDb {
  if (!_db) _db = new PdvDb();
  return _db;
}

// ------------------------------------------------------------------ chiffrement
let keyPromise: Promise<CryptoKey> | null = null;
async function key(): Promise<CryptoKey> {
  keyPromise ??= (async () => {
    const db = localDb();
    const found = await db.meta.get("cryptoKey");
    if (found?.value) return found.value as CryptoKey;
    const k = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    await db.meta.put({ key: "cryptoKey", value: k });
    return k;
  })();
  return keyPromise;
}

export async function seal(value: unknown): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(), new TextEncoder().encode(JSON.stringify(value)));
  return { iv, data };
}

export async function unseal<T>(s: Sealed): Promise<T> {
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: s.iv as BufferSource }, await key(), s.data);
  return JSON.parse(new TextDecoder().decode(plain)) as T;
}

// ------------------------------------------------------------------ identifiants
/** UUID v7 : ordonné dans le temps, généré sur l'appareil (clé d'idempotence côté serveur). */
export function uuidv7(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  const ts = Date.now();
  b[0] = (ts / 2 ** 40) & 0xff;
  b[1] = (ts / 2 ** 32) & 0xff;
  b[2] = (ts / 2 ** 24) & 0xff;
  b[3] = (ts / 2 ** 16) & 0xff;
  b[4] = (ts / 2 ** 8) & 0xff;
  b[5] = ts & 0xff;
  b[6] = (b[6] & 0x0f) | 0x70;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export async function deviceId(): Promise<string> {
  const db = localDb();
  const found = await db.meta.get("deviceId");
  if (found?.value) return String(found.value);
  const id = uuidv7();
  await db.meta.put({ key: "deviceId", value: id });
  return id;
}

// ------------------------------------------------------------------ cache des référentiels
export async function putCache(k: string, value: unknown) {
  await localDb().cache.put({ key: k, sealed: await seal(value), updatedAt: new Date().toISOString() });
}

export async function getCache<T>(k: string): Promise<{ value: T; updatedAt: string } | null> {
  const r = await localDb().cache.get(k);
  if (!r) return null;
  try {
    return { value: await unseal<T>(r.sealed), updatedAt: r.updatedAt };
  } catch {
    return null; // clé régénérée (données d'un autre profil) : cache ignoré
  }
}

export async function getMeta<T>(k: string): Promise<T | null> {
  return ((await localDb().meta.get(k))?.value as T) ?? null;
}
export async function setMeta(k: string, value: unknown) {
  await localDb().meta.put({ key: k, value });
}
