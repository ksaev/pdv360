import { db } from "@/lib/db";
import { getContext } from "@/lib/tenancy/context";
import { getServices, getTariffRules, getSettings } from "@/lib/data";
import { walletBalances, searchOperations } from "@/lib/ledger/queries";
import { normalizeConfig, type ReceiptKind } from "@/lib/receipts/types";

/** Référentiels nécessaires au PDV Express hors connexion + soldes calculés par le serveur. */
export async function GET() {
  const ctx = await getContext();
  if (!ctx) return Response.json({ error: "Session expirée : reconnectez-vous" }, { status: 401 });
  const [services, tariffs, wallets, settings, templates, recent] = await Promise.all([
    getServices(ctx.orgId),
    getTariffRules(ctx.orgId),
    walletBalances(db, ctx.orgId, false, ctx.posId),
    getSettings(ctx.orgId),
    db.query(
      `SELECT receipt_kind, format, config FROM receipt_templates
        WHERE org_id = $1 AND is_default AND NOT archived AND receipt_kind IN ('deposit','withdrawal')`,
      [ctx.orgId],
    ),
    searchOperations(db, ctx.orgId, { posId: ctx.posId, limit: 20 }),
  ]);
  return Response.json(
    {
      serverTime: new Date().toISOString(),
      user: { id: ctx.user.id, name: ctx.user.name },
      org: { id: ctx.orgId, name: ctx.orgName, businessName: settings.business_name },
      pos: { id: ctx.posId, name: ctx.posName },
      role: ctx.role,
      services,
      tariffs,
      wallets: wallets
        .filter((w) => w.pos_id === ctx.posId)
        .map((w) => ({ id: w.id, name: w.name, kind: w.kind, service_id: w.service_id, balance: w.balance })),
      templates: Object.fromEntries(
        templates.rows.map((t) => [t.receipt_kind, { format: t.format, config: normalizeConfig(t.receipt_kind as ReceiptKind, t.config) }]),
      ),
      recent: recent.items.map((o) => ({
        id: o.id,
        reference: o.reference,
        type: o.type,
        amount: o.amount,
        fee: o.fee,
        status: o.status,
        occurred_at: o.occurred_at,
        service_name: o.service_name,
        origin: o.origin,
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
