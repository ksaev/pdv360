import { formatAmount } from "@/lib/domain/money";
import type { PartnerMovement } from "@/lib/ledger/partners";

/** Phrase de solde, toujours du point de vue de celui qui lit. */
export function balanceText(balance: number, name: string) {
  if (balance === 0) return "Vous êtes à jour";
  return balance > 0 ? `${name} vous doit` : `Vous devez à ${name}`;
}

export const balanceTone = (b: number) => (b > 0 ? "text-success" : b < 0 ? "text-danger" : "text-foreground");

export function movementTitle(m: Pick<PartnerMovement, "kind" | "iPaid" | "partnerName">) {
  if (m.kind === "opening") return m.iPaid ? `Solde de départ : ${m.partnerName} vous doit` : `Solde de départ : vous devez à ${m.partnerName}`;
  if (m.kind === "third_party") return m.iPaid ? `Vous avez rechargé quelqu'un pour ${m.partnerName}` : `${m.partnerName} a rechargé quelqu'un pour vous`;
  return m.iPaid ? `Vous avez envoyé à ${m.partnerName}` : `${m.partnerName} vous a envoyé`;
}

/** Dans le relevé, le nom de l'associé est déjà le titre de la page. */
export function movementShortTitle(m: Pick<PartnerMovement, "kind" | "iPaid">) {
  if (m.kind === "opening") return "Solde de départ";
  if (m.kind === "third_party") return m.iPaid ? "Recharge faite en son nom" : "Recharge faite en votre nom";
  return m.iPaid ? "Vous avez envoyé" : "Vous avez reçu";
}

export function movementDetails(m: PartnerMovement) {
  return [m.channel === "cash" ? "Espèces" : m.channel === "uv" ? `UV ${m.operator ?? ""}`.trim() : null, m.beneficiary, m.externalRef && `Réf. ${m.externalRef}`, m.note].filter(Boolean).join(" · ");
}

export const EVENT_LABELS: Record<string, string> = {
  declared: "a déclaré ce mouvement",
  confirmed: "a confirmé",
  refused: "a refusé",
  cancelled: "a retiré la déclaration",
  void_requested: "a demandé l'annulation",
  void_declined: "a maintenu le mouvement",
  voided: "a accepté l'annulation",
};

export function whatsappUrl(phone: string | null, text: string) {
  const digits = (phone ?? "").replace(/\D/g, "").replace(/^00/, "");
  // Sans indicatif international, WhatsApp demande lui-même de choisir le contact.
  const to = /^\s*(\+|00)/.test(phone ?? "") || digits.length > 10 ? digits : "";
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}

export function reminderText(m: { amount: number; iPaid: boolean; number: number }, url: string) {
  return `Bonjour, j'ai déclaré sur PDV 360 : ${m.iPaid ? "je t'ai versé" : "tu m'as versé"} ${formatAmount(m.amount)} (mouvement n° ${m.number}). Merci de confirmer ou de refuser ici : ${url}`;
}
