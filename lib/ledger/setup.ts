// Initialisation d'un nouvel utilisateur : services, portefeuilles, modèles de reçus.
// Aucun solde ni montant n'est créé : les soldes d'ouverture se saisissent
// explicitement (opération « Solde d'ouverture »).
import type { Db } from "../db-types";
import { newId } from "../db-types";
import { defaultConfig, RECEIPT_KIND_LABELS, type ReceiptKind } from "../receipts/types";
import { audit } from "./core";

const DEFAULT_SERVICES = [
  { name: "Orange Money", color: "#ff7900" },
  { name: "Wave", color: "#1dc8f2" },
  { name: "MTN MoMo", color: "#ffcc00" },
];

export async function ensureUserSetup(tx: Db, userId: string, businessName = "MON FLUX") {
  const exists = await tx.query(`SELECT 1 FROM app_settings WHERE user_id = $1`, [userId]);
  if (exists.rows[0]) return false;

  await tx.query(`INSERT INTO app_settings (user_id, business_name) VALUES ($1, $2)`, [userId, businessName]);

  await tx.query(
    `INSERT INTO wallets (id, user_id, name, kind, scope, sort_order) VALUES ($1,$2,'Caisse PDV (espèces)','cash','pdv',0)`,
    [newId("wl"), userId],
  );
  await tx.query(
    `INSERT INTO wallets (id, user_id, name, kind, scope, sort_order) VALUES ($1,$2,'Caisse personnelle (espèces)','cash','personal',0)`,
    [newId("wl"), userId],
  );

  let i = 0;
  for (const s of DEFAULT_SERVICES) {
    const sid = newId("sv");
    await tx.query(
      `INSERT INTO services (id, user_id, name, color, sort_order) VALUES ($1,$2,$3,$4,$5)`,
      [sid, userId, s.name, s.color, i],
    );
    await tx.query(
      `INSERT INTO wallets (id, user_id, name, kind, scope, service_id, sort_order) VALUES ($1,$2,$3,'electronic','pdv',$4,$5)`,
      [newId("wl"), userId, `${s.name} (PDV)`, sid, i + 1],
    );
    i++;
  }

  const kinds: ReceiptKind[] = ["deposit", "withdrawal", "received", "given", "repayment", "custom"];
  for (const k of kinds) {
    const cfg = defaultConfig(k, businessName);
    await tx.query(
      `INSERT INTO receipt_templates (id, user_id, name, receipt_kind, format, config, is_default)
       VALUES ($1,$2,$3,$4,$5,$6,true)`,
      [newId("tp"), userId, RECEIPT_KIND_LABELS[k], k, k === "deposit" || k === "withdrawal" ? "58mm" : "80mm", JSON.stringify(cfg)],
    );
  }
  await audit(tx, userId, "setup.init", "user", userId, { services: DEFAULT_SERVICES.map((s) => s.name) });
  return true;
}
