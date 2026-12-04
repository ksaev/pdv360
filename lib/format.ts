import { format } from "date-fns";
import { fmtDateTime, fmtDay } from "./tz";
export { formatAmount } from "./domain/money";

export function formatDateTime(d: Date | string) {
  return fmtDateTime(d);
}
export function formatDate(d: Date | string) {
  return fmtDay(d);
}
/** Valeur pour <input type="datetime-local"> */
export function toLocalInput(d: Date = new Date()) {
  return format(d, "yyyy-MM-dd'T'HH:mm");
}
