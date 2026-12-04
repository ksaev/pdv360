// Fuseau d'affichage (Côte d'Ivoire par défaut : UTC+0). Identique serveur / navigateur.
export const APP_TZ = process.env.NEXT_PUBLIC_TZ || "Africa/Abidjan";

const fmt = new Intl.DateTimeFormat("fr-FR", {
  timeZone: APP_TZ,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const fmtDate = new Intl.DateTimeFormat("fr-FR", { timeZone: APP_TZ, day: "2-digit", month: "2-digit", year: "numeric" });

export function fmtDateTime(d: Date | string) {
  return fmt.format(new Date(d)).replace(",", "").replace(/ | /g, " ");
}
export function fmtDay(d: Date | string) {
  return fmtDate.format(new Date(d));
}
