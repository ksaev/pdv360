import Link from "next/link";
import { CircleAlert, CircleCheck, CircleDashed, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatAmount } from "@/lib/domain/money";
import type { Coverage, CoverageLevel } from "@/lib/ledger/insights";

const LEVEL: Record<CoverageLevel, { label: string; icon: typeof CircleCheck; cls: string }> = {
  critical: { label: "À réapprovisionner", icon: CircleAlert, cls: "bg-danger-soft text-danger" },
  warning: { label: "Vigilance", icon: TriangleAlert, cls: "bg-warning-soft text-warning" },
  ok: { label: "Correct", icon: CircleCheck, cls: "bg-success-soft text-success" },
  idle: { label: "Peu utilisé", icon: CircleDashed, cls: "bg-muted text-muted-foreground" },
  empty: { label: "Vide", icon: CircleDashed, cls: "bg-muted text-muted-foreground" },
};

function autonomy(c: Coverage) {
  if (c.days === null) return c.level === "empty" ? "Saisissez le solde d'ouverture" : "Pas de sorties récentes";
  if (c.days >= 7) return "Plus d'une semaine";
  if (c.days >= 1) return `≈ ${c.days.toFixed(1).replace(".", ",")} jour(s) d'activité`;
  return `≈ ${Math.max(0, Math.round(c.days * 10))} h d'activité (journée de 10 h)`;
}

/** Autonomie estimée des caisses et puces : où réapprovisionner avant d'être bloqué. */
export function LiquidityCard({ items, canManage, showPos }: { items: Coverage[]; canManage: boolean; showPos: boolean }) {
  const alerts = items.filter((c) => c.level === "critical" || c.level === "warning").length;
  return (
    <div className="rounded-2xl bg-card p-4 shadow-sm ring-1 ring-border sm:p-5" data-tour="liquidity">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[13px] font-medium text-muted-foreground">Autonomie de liquidité</div>
          <div className="mt-0.5 font-heading text-lg font-bold">
            {alerts > 0
              ? `${alerts} alerte${alerts > 1 ? "s" : ""} de liquidité`
              : items.every((c) => c.level === "empty" || c.level === "idle")
                ? "Pas encore d'activité"
                : "Tout est couvert"}
          </div>
        </div>
        {canManage && (
          <Link href="/caisses#fonds" className="shrink-0 text-sm font-medium text-primary">Transférer</Link>
        )}
      </div>
      <ul className="mt-3 divide-y divide-border">
        {items.length === 0 && <li className="py-2 text-sm text-muted-foreground">Aucune caisse ni puce.</li>}
        {items.slice(0, 6).map((c) => {
          const L = LEVEL[c.level];
          return (
            <li key={c.wallet.id} className="flex items-center gap-3 py-2.5">
              <span className="size-2.5 shrink-0 rounded-full ring-2 ring-card" style={{ background: c.wallet.service_color ?? "var(--muted-foreground)" }} aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold">
                  {c.wallet.name}
                  {showPos && c.wallet.pos_name && <span className="font-normal text-muted-foreground"> · {c.wallet.pos_name}</span>}
                </div>
                <div className="text-xs text-muted-foreground">{autonomy(c)}</div>
              </div>
              <div className="text-right">
                <div className="amount text-sm font-bold">{formatAmount(c.wallet.balance)}</div>
                <span className={cn("mt-0.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold", L.cls)}>
                  <L.icon className="size-3" /> {L.label}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-[11px] leading-snug text-muted-foreground">
        Estimation d&apos;après les sorties des 14 derniers jours. Ce n&apos;est pas une prévision garantie.
      </p>
    </div>
  );
}
