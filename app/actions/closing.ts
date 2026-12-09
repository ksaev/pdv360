"use server";
// Clôture de caisse (billetage). Ne modifie aucun solde : constate un comptage.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireContext, ctxTx, deny } from "@/lib/tenancy/context";
import { can } from "@/lib/tenancy/permissions";
import { recordClosing } from "@/lib/ledger/closings";

const schema = z.object({
  walletId: z.string().min(1, "Choisissez une caisse"),
  counts: z.record(z.string(), z.number().int().min(0)),
  note: z.string().trim().max(500).optional().nullable(),
});

export async function closeCashAction(
  input: z.input<typeof schema>,
): Promise<{ ok: true; id: string; expected: number; counted: number; difference: number } | { ok: false; error: string }> {
  const ctx = await requireContext();
  const denied = deny(ctx, "op.create");
  if (denied) return denied;
  try {
    const p = schema.parse(input);
    // Un agent (ou un membre restreint) ne clôture que les caisses de son PDV.
    const posId = ctx.posLocked || !can(ctx.role, "pos.all") ? ctx.posId : null;
    const r = await ctxTx(ctx, (tx) => recordClosing(tx, ctx.orgId, { walletId: p.walletId, posId, counts: p.counts, note: p.note }));
    revalidatePath("/cloture");
    return { ok: true, ...r };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Saisie invalide" };
    return { ok: false, error: (e as Error).message ?? "Erreur" };
  }
}
