import "server-only";
import { db } from "@/lib/db";
import { walletBalances } from "@/lib/ledger/queries";
import type { Ctx } from "@/lib/tenancy/context";
import type { WalletOption } from "./wallet-field";

/** Caisses et puces proposées, celles du point de vente affiché en premier. */
export async function walletOptions(ctx: Ctx): Promise<WalletOption[]> {
  const list = await walletBalances(db, ctx.orgId);
  return list
    .map((w) => ({ id: w.id, name: w.name, kind: w.kind, service: w.service_name, pos: ctx.poses.length > 1 ? w.pos_name : null, active: w.pos_id === ctx.posId, balance: w.balance }))
    .sort((a, b) => Number(b.active) - Number(a.active));
}
