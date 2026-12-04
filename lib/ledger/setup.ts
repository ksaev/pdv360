// Initialisation d'une organisation et de ses points de vente.
// Aucun solde ni montant n'est créé : les soldes d'ouverture se saisissent
// explicitement (opération « Solde d'ouverture »).
import type { Db } from "../db-types";
import { newId } from "../db-types";
import { defaultConfig, RECEIPT_KIND_LABELS, type ReceiptKind } from "../receipts/types";
import { audit } from "./core";

/** Opérateurs proposés par défaut (couleurs d'identification uniquement, aucun logo d'opérateur). */
export const DEFAULT_OPERATORS = [
  { name: "Orange Money", color: "#FF7900" },
  { name: "MTN MoMo", color: "#FFCB05" },
  { name: "Moov Money", color: "#0066B3" },
  { name: "Wave", color: "#1DC8F2" },
];

/** Crée un PDV avec sa caisse espèces et une puce par opérateur actif. */
export async function createPointOfSale(tx: Db, orgId: string, name: string, extra: { code?: string | null; address?: string | null; phone?: string | null } = {}) {
  const posId = newId("pos");
  await tx.query(`INSERT INTO points_of_sale (id, org_id, name, code, address, phone) VALUES ($1,$2,$3,$4,$5,$6)`, [
    posId,
    orgId,
    name,
    extra.code ?? null,
    extra.address ?? null,
    extra.phone ?? null,
  ]);
  await tx.query(
    `INSERT INTO wallets (id, org_id, pos_id, name, kind, scope, sort_order) VALUES ($1,$2,$3,'Caisse espèces','cash','pdv',0)`,
    [newId("wl"), orgId, posId],
  );
  const services = await tx.query<{ id: string; name: string; sort_order: number }>(
    `SELECT id, name, sort_order FROM services WHERE org_id = $1 ORDER BY sort_order`,
    [orgId],
  );
  for (const s of services.rows) await createFloatWallet(tx, orgId, posId, s.id, s.name, s.sort_order + 1);
  await audit(tx, orgId, "pos.create", "point_of_sale", posId, { name });
  return posId;
}

export async function createFloatWallet(tx: Db, orgId: string, posId: string, serviceId: string, serviceName: string, order = 10) {
  await tx.query(
    `INSERT INTO wallets (id, org_id, pos_id, name, kind, scope, service_id, sort_order)
     VALUES ($1,$2,$3,$4,'electronic','pdv',$5,$6) ON CONFLICT DO NOTHING`,
    [newId("wl"), orgId, posId, `Puce ${serviceName}`, serviceId, order],
  );
}

/** Première connexion d'un nouveau client : organisation, PDV principal, opérateurs, modèles de reçus. */
export async function ensureOrgSetup(tx: Db, orgId: string, businessName: string) {
  const exists = await tx.query(`SELECT 1 FROM app_settings WHERE org_id = $1`, [orgId]);
  if (exists.rows[0]) return false;

  await tx.query(`INSERT INTO app_settings (org_id, business_name) VALUES ($1, $2)`, [orgId, businessName]);

  let i = 0;
  for (const s of DEFAULT_OPERATORS) {
    await tx.query(`INSERT INTO services (id, org_id, name, color, sort_order) VALUES ($1,$2,$3,$4,$5)`, [
      newId("sv"),
      orgId,
      s.name,
      s.color,
      i++,
    ]);
  }

  // Caisse de gestion (hors PDV) : dépenses, avances, remboursements du gérant.
  await tx.query(
    `INSERT INTO wallets (id, org_id, name, kind, scope, sort_order) VALUES ($1,$2,'Caisse de gestion','cash','personal',0)`,
    [newId("wl"), orgId],
  );

  const posId = await createPointOfSale(tx, orgId, "PDV principal");

  const kinds: ReceiptKind[] = ["deposit", "withdrawal", "received", "given", "repayment", "custom"];
  for (const k of kinds) {
    const cfg = defaultConfig(k, businessName);
    await tx.query(
      `INSERT INTO receipt_templates (id, org_id, name, receipt_kind, format, config, is_default)
       VALUES ($1,$2,$3,$4,$5,$6,true)`,
      [newId("tp"), orgId, RECEIPT_KIND_LABELS[k], k, k === "deposit" || k === "withdrawal" ? "58mm" : "80mm", JSON.stringify(cfg)],
    );
  }
  await audit(tx, orgId, "setup.init", "organization", orgId, { operators: DEFAULT_OPERATORS.map((s) => s.name), posId });
  return posId;
}
