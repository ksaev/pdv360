"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { withTx } from "@/lib/db";
import { newId } from "@/lib/db-types";
import { audit, walletBalance } from "@/lib/ledger/core";
import type { ActionResult } from "./operations";

function fail(e: unknown): { ok: false; error: string } {
  if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Saisie invalide" };
  const err = e as { code?: string; message?: string };
  if (err?.code === "23505") return { ok: false, error: "Ce nom existe déjà" };
  return { ok: false, error: err?.message ?? "Erreur" };
}
const done = () => {
  revalidatePath("/", "layout");
  return { ok: true as const };
};

export async function updateBusinessName(name: string): Promise<ActionResult> {
  const user = await requireUser();
  try {
    const n = z.string().trim().min(2).max(120).parse(name);
    await withTx(async (tx) => {
      await tx.query(`UPDATE app_settings SET business_name = $2, updated_at = now() WHERE user_id = $1`, [user.id, n]);
      await audit(tx, user.id, "settings.update", "settings", user.id, { business_name: n });
    });
    return done();
  } catch (e) {
    return fail(e);
  }
}

export async function addService(input: { name: string; color: string; settlement: string }): Promise<ActionResult> {
  const user = await requireUser();
  try {
    const name = z.string().trim().min(2, "Nom trop court").max(60).parse(input.name);
    const color = z.string().regex(/^#[0-9a-fA-F]{6}$/).parse(input.color);
    const settlement = z.enum(["instant", "periodic"]).parse(input.settlement);
    await withTx(async (tx) => {
      const id = newId("sv");
      const order = await tx.query(`SELECT COALESCE(MAX(sort_order),0)+1 AS n FROM services WHERE user_id = $1`, [user.id]);
      await tx.query(`INSERT INTO services (id, user_id, name, color, commission_settlement, sort_order) VALUES ($1,$2,$3,$4,$5,$6)`, [
        id,
        user.id,
        name,
        color,
        settlement,
        order.rows[0].n,
      ]);
      await tx.query(`INSERT INTO wallets (id, user_id, name, kind, scope, service_id, sort_order) VALUES ($1,$2,$3,'electronic','pdv',$4,$5)`, [
        newId("wl"),
        user.id,
        `${name} (PDV)`,
        id,
        order.rows[0].n,
      ]);
      await audit(tx, user.id, "service.create", "service", id, { name, settlement });
    });
    return done();
  } catch (e) {
    return fail(e);
  }
}

export async function updateService(id: string, input: { color?: string; settlement?: string; active?: boolean }): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await withTx(async (tx) => {
      const before = (await tx.query(`SELECT color, commission_settlement, active FROM services WHERE id = $1 AND user_id = $2`, [id, user.id])).rows[0];
      if (!before) throw new Error("Service introuvable");
      const color = input.color ? z.string().regex(/^#[0-9a-fA-F]{6}$/).parse(input.color) : before.color;
      const settlement = input.settlement ? z.enum(["instant", "periodic"]).parse(input.settlement) : before.commission_settlement;
      const active = input.active ?? before.active;
      await tx.query(`UPDATE services SET color = $3, commission_settlement = $4, active = $5 WHERE id = $1 AND user_id = $2`, [id, user.id, color, settlement, active]);
      await tx.query(`UPDATE wallets SET active = $3 WHERE service_id = $1 AND user_id = $2 AND scope = 'pdv'`, [id, user.id, active]);
      await audit(tx, user.id, "service.update", "service", id, { before, after: { color, settlement, active } });
    });
    return done();
  } catch (e) {
    return fail(e);
  }
}

export async function addWallet(input: { name: string; kind: string; scope: string }): Promise<ActionResult> {
  const user = await requireUser();
  try {
    const name = z.string().trim().min(2, "Nom trop court").max(60).parse(input.name);
    const kind = z.enum(["cash", "electronic"]).parse(input.kind);
    const scope = z.enum(["pdv", "personal"]).parse(input.scope);
    if (scope === "pdv" && kind === "electronic") throw new Error("Un portefeuille électronique PDV se crée en ajoutant un service");
    await withTx(async (tx) => {
      const id = newId("wl");
      await tx.query(`INSERT INTO wallets (id, user_id, name, kind, scope, sort_order) VALUES ($1,$2,$3,$4,$5,50)`, [id, user.id, name, kind, scope]);
      await audit(tx, user.id, "wallet.create", "wallet", id, { name, kind, scope });
    });
    return done();
  } catch (e) {
    return fail(e);
  }
}

export async function updateWallet(id: string, input: { active?: boolean; allowNegative?: boolean; name?: string }): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await withTx(async (tx) => {
      const w = (await tx.query(`SELECT name, active, allow_negative FROM wallets WHERE id = $1 AND user_id = $2`, [id, user.id])).rows[0];
      if (!w) throw new Error("Portefeuille introuvable");
      if (input.active === false && (await walletBalance(tx, id)) !== 0)
        throw new Error("Videz d'abord ce portefeuille (transfert ou ajustement) avant de le désactiver");
      const name = input.name ? z.string().trim().min(2).max(60).parse(input.name) : w.name;
      const active = input.active ?? w.active;
      const allowNegative = input.allowNegative ?? w.allow_negative;
      await tx.query(`UPDATE wallets SET name = $3, active = $4, allow_negative = $5 WHERE id = $1 AND user_id = $2`, [id, user.id, name, active, allowNegative]);
      await audit(tx, user.id, "wallet.update", "wallet", id, { before: w, after: { name, active, allow_negative: allowNegative } });
    });
    return done();
  } catch (e) {
    return fail(e);
  }
}

const ruleSchema = z
  .object({
    serviceId: z.string().min(3),
    operation: z.enum(["deposit", "withdrawal"]),
    kind: z.enum(["fee", "commission"]),
    min: z.number().int().min(0),
    max: z.number().int().min(0).nullable(),
    mode: z.enum(["fixed", "percent"]),
    value: z.number().min(0),
  })
  .refine((r) => r.max === null || r.max >= r.min, { message: "Le maximum doit être supérieur au minimum" });

export async function addTariffRule(input: z.input<typeof ruleSchema>): Promise<ActionResult> {
  const user = await requireUser();
  try {
    const r = ruleSchema.parse(input);
    // percent saisi en % (ex. 0,5) → points de base (50)
    const value = r.mode === "percent" ? Math.round(r.value * 100) : Math.round(r.value);
    await withTx(async (tx) => {
      const s = await tx.query(`SELECT 1 FROM services WHERE id = $1 AND user_id = $2`, [r.serviceId, user.id]);
      if (!s.rows[0]) throw new Error("Service introuvable");
      const id = newId("tr");
      await tx.query(
        `INSERT INTO tariff_rules (id, user_id, service_id, operation, kind, min_amount, max_amount, mode, value) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [id, user.id, r.serviceId, r.operation, r.kind, r.min, r.max, r.mode, value],
      );
      await audit(tx, user.id, "tariff.create", "tariff_rule", id, { ...r, value });
    });
    return done();
  } catch (e) {
    return fail(e);
  }
}

export async function deleteTariffRule(id: string): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await withTx(async (tx) => {
      // Paramétrage uniquement : les opérations passées gardent les montants enregistrés.
      const r = await tx.query(`DELETE FROM tariff_rules WHERE id = $1 AND user_id = $2 RETURNING *`, [id, user.id]);
      if (!r.rows[0]) throw new Error("Règle introuvable");
      await audit(tx, user.id, "tariff.delete", "tariff_rule", id, r.rows[0]);
    });
    return done();
  } catch (e) {
    return fail(e);
  }
}
