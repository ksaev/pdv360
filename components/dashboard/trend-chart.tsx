"use client";
import { useState } from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatAmount } from "@/lib/domain/money";

type Point = { day: string; revenue: number; volume: number; count: number };
type Metric = "revenue" | "count" | "volume";

const METRICS: { key: Metric; label: string; title: string }[] = [
  { key: "revenue", label: "Revenu", title: "Revenu (frais + commissions)" },
  { key: "count", label: "Opérations", title: "Nombre d'opérations" },
  { key: "volume", label: "Volume", title: "Montant transactionnel" },
];

const fmt = (m: Metric, v: number) => (m === "count" ? `${v.toLocaleString("fr-FR")} op.` : formatAmount(v));
const dayLabel = (d: string, opts: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC", ...opts });

/** Barres journalières (une série à la fois), info-bulle au survol / toucher, tableau accessible. */
export function TrendChart({ points }: { points: Point[] }) {
  const [metric, setMetric] = useState<Metric>("revenue");
  const [hover, setHover] = useState<number | null>(null);
  const values = points.map((p) => p[metric]);
  const max = Math.max(1, ...values);
  const half = Math.floor(points.length / 2);
  const recent = values.slice(half).reduce((s, v) => s + v, 0);
  const before = values.slice(0, half).reduce((s, v) => s + v, 0);
  const delta = before > 0 ? Math.round(((recent - before) / before) * 100) : null;
  const total = values.reduce((s, v) => s + v, 0);
  const active = hover ?? points.length - 1;
  const meta = METRICS.find((m) => m.key === metric)!;

  return (
    <section className="panel flex min-w-0 flex-col p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-[13px] font-medium text-muted-foreground">{meta.title} · {points.length} jours</div>
          <div className="amount mt-0.5 font-heading text-2xl font-bold tracking-tight sm:text-3xl">{fmt(metric, total)}</div>
          <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
            {delta === null ? (
              <><Minus className="size-3.5" /> Pas de période de comparaison</>
            ) : (
              <>
                {delta > 0 ? <ArrowUpRight className="size-3.5 text-success" /> : delta < 0 ? <ArrowDownRight className="size-3.5 text-danger" /> : <Minus className="size-3.5" />}
                <strong className="whitespace-nowrap text-foreground">{delta > 0 ? "+" : ""}{delta} %</strong> sur les {points.length - half} derniers jours vs les {half} précédents
              </>
            )}
          </div>
        </div>
        <div role="tablist" aria-label="Indicateur" className="flex rounded-xl bg-muted p-1 text-xs font-semibold max-sm:w-full">
          {METRICS.map((m) => (
            <button
              key={m.key}
              role="tab"
              aria-selected={metric === m.key}
              onClick={() => setMetric(m.key)}
              className={cn("min-h-8 rounded-lg px-3 transition-colors max-sm:flex-1", metric === m.key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Lecture de la barre active (survol, toucher, ou dernier jour par défaut) */}
      <div className="mt-4 flex items-baseline justify-between text-xs" aria-live="polite">
        <span className="text-muted-foreground capitalize">{dayLabel(points[active].day, { weekday: "long", day: "numeric", month: "long" })}</span>
        <span className="amount font-semibold">{fmt(metric, values[active])}{total > 0 && <span className="font-normal text-muted-foreground"> · max {fmt(metric, max)}</span>}</span>
      </div>

      <div className="relative mt-2 min-h-40 flex-1 sm:min-h-48" onMouseLeave={() => setHover(null)}>
        <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-border" aria-hidden />
        {!points.some((p) => p.count > 0) && (
          <p className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">Aucune opération sur ces {points.length} jours.</p>
        )}
        <div className="absolute inset-0 flex items-end gap-[3px] sm:gap-1.5 border-b border-border" aria-hidden>
          {points.map((p, i) => {
            const h = (values[i] / max) * 100;
            return (
              <button
                key={p.day}
                type="button"
                tabIndex={-1}
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onClick={() => setHover(i)}
                className="group flex h-full flex-1 items-end justify-center"
              >
                <span
                  className={cn("block w-full max-w-7 rounded-t-[4px] transition-colors", active === i ? "bg-primary" : "bg-primary/35 group-hover:bg-primary/60")}
                  style={{ height: values[i] > 0 ? `max(${h}%, 3px)` : "0px" }}
                />
              </button>
            );
          })}
        </div>
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-muted-foreground" aria-hidden>
        <span>{dayLabel(points[0].day, { day: "numeric", month: "short" })}</span>
        <span>{dayLabel(points[half].day, { day: "numeric", month: "short" })}</span>
        <span>Aujourd&apos;hui</span>
      </div>

      <div className="sr-only">
      <table>
        <caption>{meta.title} par jour</caption>
        <thead>
          <tr><th>Jour</th><th>Revenu</th><th>Opérations</th><th>Volume</th></tr>
        </thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.day}><td>{p.day}</td><td>{formatAmount(p.revenue)}</td><td>{p.count}</td><td>{formatAmount(p.volume)}</td></tr>
          ))}
        </tbody>
      </table>
      </div>
    </section>
  );
}
