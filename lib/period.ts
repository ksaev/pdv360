import { addDays, startOfDay, startOfMonth, startOfWeek, addMonths, format } from "date-fns";
import { fr } from "date-fns/locale";

export type PeriodKey = "today" | "week" | "month" | "custom" | "all";

export type Period = { key: PeriodKey; from: Date; to: Date; label: string; fromStr: string; toStr: string };

function parseDay(s: string | undefined): Date | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

const ymd = (d: Date) => format(d, "yyyy-MM-dd");

/** Intervalle [from, to[ à partir des paramètres d'URL. */
export function resolvePeriod(sp: { period?: string; from?: string; to?: string }, fallback: PeriodKey = "today"): Period {
  const now = new Date();
  const key = (["today", "week", "month", "custom", "all"].includes(sp.period ?? "") ? sp.period : fallback) as PeriodKey;
  let from: Date;
  let to: Date;
  let label: string;
  switch (key) {
    case "week":
      from = startOfWeek(now, { weekStartsOn: 1 });
      to = addDays(from, 7);
      label = "Cette semaine";
      break;
    case "month":
      from = startOfMonth(now);
      to = addMonths(from, 1);
      label = format(from, "MMMM yyyy", { locale: fr });
      break;
    case "custom": {
      const f = parseDay(sp.from) ?? startOfDay(now);
      const t = parseDay(sp.to) ?? f;
      from = f <= t ? f : t;
      to = addDays(f <= t ? t : f, 1);
      label = `Du ${format(from, "dd/MM/yyyy")} au ${format(addDays(to, -1), "dd/MM/yyyy")}`;
      break;
    }
    case "all":
      from = new Date("2000-01-01T00:00:00");
      to = addDays(startOfDay(now), 1);
      label = "Depuis le début";
      break;
    default:
      from = startOfDay(now);
      to = addDays(from, 1);
      label = "Aujourd'hui";
  }
  return { key, from, to, label, fromStr: ymd(from), toStr: ymd(addDays(to, -1)) };
}
