"use server";
import { revalidatePath } from "next/cache";
import { getUser } from "@/lib/auth";
import { acceptInvitation } from "@/lib/tenancy/context";

/** Après connexion / inscription depuis un lien d'invitation : rejoint l'organisation. */
export async function acceptInviteAction(token: string) {
  const user = await getUser();
  if (!user) return { ok: false as const, error: "Connectez-vous d'abord" };
  const orgId = await acceptInvitation(user, token);
  if (!orgId) return { ok: false as const, error: "Invitation invalide, expirée, déjà utilisée ou destinée à une autre adresse e-mail" };
  revalidatePath("/", "layout");
  return { ok: true as const };
}
