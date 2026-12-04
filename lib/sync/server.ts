// Synchronisation hors connexion — côté serveur.
//
// Garanties :
//  • Idempotence : l'identifiant généré sur l'appareil (clientId) sert de clé
//    d'idempotence ; un renvoi (coupure réseau pendant la réponse, double clic,
//    deux onglets) renvoie le résultat existant, jamais un doublon.
//  • Le serveur reste la seule source de vérité des soldes : chaque opération
//    repasse par le grand livre (verrou, contrôles de solde, unicité des références).
//  • Aucun conflit financier n'est résolu silencieusement : tout refus métier est
//    renvoyé en « conflit » avec un message, et l'opération reste sur l'appareil
//    jusqu'à une décision explicite de l'utilisateur.
import { z } from "zod";
import type { Db } from "../db-types";
import { newId } from "../db-types";
import { BusinessError } from "../domain/operations";
import { recordOperation, audit } from "../ledger/core";
import { issueReceipt } from "../ledger/receipts";
import { payloadSchema } from "../operations/schema";
import { can, type Role } from "../tenancy/permissions";

export type PushItem = {
  clientId: string;
  kind: "operation" | "ticket";
  /** Date de saisie sur l'appareil (ISO) */
  createdAt: string;
  /** true si saisie alors que l'appareil était hors connexion */
  offline?: boolean;
  posId?: string | null;
  payload: unknown;
};

export type PushResult = {
  clientId: string;
  status: "synced" | "conflict" | "error";
  duplicate?: boolean;
  message?: string;
  id?: string;
  reference?: string;
  receiptId?: string | null;
  receiptToken?: string | null;
  ticketId?: string;
};

export type SyncActor = { orgId: string; userId: string; role: Role; allowedPos: string[] };
export type TxRunner = <T>(fn: (tx: Db) => Promise<T>) => Promise<T>;

const CLIENT_ID = /^[0-9a-fA-F-]{20,64}$/;
/** Seules les opérations du PDV Express peuvent être saisies hors connexion. */
const OFFLINE_TYPES = new Set(["deposit", "withdrawal"]);

const ticketSchema = z.object({
  subject: z.string().trim().min(3).max(160),
  category: z.enum(["question", "incident", "facturation", "suggestion"]).default("question"),
  message: z.string().trim().min(5).max(5000),
  context: z.record(z.string(), z.unknown()).optional(),
});

async function latestReceipt(tx: Db, transactionId: string) {
  const r = await tx.query<{ id: string; public_token: string }>(
    `SELECT id, public_token FROM receipts WHERE transaction_id = $1 ORDER BY issued_at DESC, id DESC LIMIT 1`,
    [transactionId],
  );
  return r.rows[0] ?? null;
}

export async function processPushItem(run: TxRunner, actor: SyncActor, item: PushItem, deviceId: string | null): Promise<PushResult> {
  const clientId = String(item?.clientId ?? "");
  if (!CLIENT_ID.test(clientId)) return { clientId, status: "conflict", message: "Identifiant d'opération invalide" };
  try {
    if (item.kind === "ticket") {
      const t = ticketSchema.parse(item.payload);
      const ticketId = await run(async (tx) => {
        const existing = await tx.query(`SELECT id FROM support_tickets WHERE org_id = $1 AND client_id = $2`, [actor.orgId, clientId]);
        if (existing.rows[0]) return existing.rows[0].id as string;
        const id = newId("tk");
        await tx.query(
          `INSERT INTO support_tickets (id, org_id, user_id, client_id, subject, category, context) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [id, actor.orgId, actor.userId, clientId, t.subject, t.category, JSON.stringify(t.context ?? {})],
        );
        await tx.query(`INSERT INTO support_messages (ticket_id, author_id, body) VALUES ($1,$2,$3)`, [id, actor.userId, t.message]);
        await audit(tx, actor.orgId, "support.ticket", "support_ticket", id, { subject: t.subject, offline: !!item.offline });
        return id;
      });
      return { clientId, status: "synced", ticketId };
    }

    if (item.kind !== "operation") return { clientId, status: "conflict", message: "Type d'élément inconnu" };
    if (!can(actor.role, "op.create")) return { clientId, status: "conflict", message: "Votre rôle ne permet pas d'enregistrer des opérations" };

    const raw = (item.payload ?? {}) as Record<string, unknown>;
    const payload = payloadSchema.parse({ ...raw, idempotencyKey: clientId });
    if (!OFFLINE_TYPES.has(payload.type))
      return { clientId, status: "conflict", message: "Seuls les dépôts et retraits peuvent être synchronisés depuis le PDV Express" };
    const posId = item.posId ?? null;
    if (!posId || !actor.allowedPos.includes(posId))
      return { clientId, status: "conflict", message: "Point de vente non autorisé pour votre compte" };

    let createdAt = new Date(item.createdAt);
    if (Number.isNaN(createdAt.getTime())) createdAt = new Date();
    if (createdAt.getTime() > Date.now() + 5 * 60_000) createdAt = new Date(); // horloge d'appareil en avance

    return await run(async (tx) => {
      const op = await recordOperation(tx, actor.orgId, {
        ...payload,
        idempotencyKey: clientId,
        posId,
        occurredAt: createdAt,
        origin: item.offline ? "offline" : "online",
        deviceId: deviceId?.slice(0, 64) ?? null,
        clientCreatedAt: createdAt,
      });
      if (op.created === false) {
        const r = await latestReceipt(tx, op.id);
        return { clientId, status: "synced" as const, duplicate: true, id: op.id, reference: op.reference, receiptId: r?.id ?? null, receiptToken: r?.public_token ?? null };
      }
      const r = await issueReceipt(tx, actor.orgId, op.id);
      return { clientId, status: "synced" as const, id: op.id, reference: op.reference, receiptId: r.id, receiptToken: r.token };
    });
  } catch (e) {
    if (e instanceof BusinessError) return { clientId, status: "conflict", message: e.message };
    if (e instanceof z.ZodError) return { clientId, status: "conflict", message: "Saisie incomplète ou invalide" };
    console.error("sync push", e);
    return { clientId, status: "error", message: "Erreur serveur : nouvel essai automatique" };
  }
}
