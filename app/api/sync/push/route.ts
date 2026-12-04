import { getContext, ctxTx } from "@/lib/tenancy/context";
import { processPushItem, type PushItem, type PushResult } from "@/lib/sync/server";

const MAX_ITEMS = 50;

/** Réception des opérations / tickets saisis sur l'appareil (en ligne ou hors ligne). */
export async function POST(req: Request) {
  const ctx = await getContext();
  if (!ctx) return Response.json({ error: "Session expirée : reconnectez-vous" }, { status: 401 });
  let body: { deviceId?: string; items?: PushItem[] };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Requête invalide" }, { status: 400 });
  }
  const items = Array.isArray(body.items) ? body.items.slice(0, MAX_ITEMS) : [];
  const actor = { orgId: ctx.orgId, userId: ctx.user.id, role: ctx.role, allowedPos: ctx.poses.map((p) => p.id) };
  const run = <T,>(fn: Parameters<typeof ctxTx<T>>[1]) => ctxTx(ctx, fn);
  const results: PushResult[] = [];
  // Ordre de saisie conservé : une opération peut dépendre du solde laissé par la précédente.
  for (const item of items) results.push(await processPushItem(run, actor, item, body.deviceId ?? null));
  return Response.json({ results, serverTime: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
}
