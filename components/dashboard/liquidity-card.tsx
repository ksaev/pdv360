import Link from "next/link";
import { CircleAlert, CircleCheck, CircleDashed, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { Panel } from "@/components/shell/page";
import { formatAmount } from "@/lib/domain/money";
import type { Coverage, CoverageLevel } from "@/lib/ledger/insights";

const LEVEL: Record<CoverageLevel, { label: string; icon: typeof CircleCheck; cls: string }> = {
  critical: { label: "À recharger", icon: CircleAlert, cls: "text-danger" },
  warning: { label: "À surveiller", icon: TriangleAlert, cls: "text-warning" },
  ok: { label: "Correct", icon: CircleCheck, cls: "text-success" },
  idle: { label: "Peu utilisé", icon: CircleDashed, cls: "text-muted-foreground" },
  empty: { label: "Vide", icon: CircleDashed, cls: "text-muted-foreground" },
};

function autonomy(c: Coverage) {
  if (c.days === null) return c.level === "empty" ? "Saisissez le solde d'ouverture" : "Pas de sorties récentes";
  if (c.days >= 7) return "Plus d'une semaine d'activité";
  if (c.days >= 1) return `Environ ${c.days.toFixed(1).replace(".", ",")} jour(s) d'activité`;
  return `Environ ${Math.max(0, Math.round(c.days * 10))} h d'activité`;
}

/** Soldes du point de vente et autonomie estimée. Espèces et électronique ne sont jamais additionnés. */
export function LiquidityCard({ items, canManage, showPos }: { items: Coverage[]; canManage: boolean; showPos: boolean }) {
  const alerts = items.filter((c) => c.level === "critical" || c.level === "warning").length;
  const total = (kind: string) => items.filter((c) => c.wallet.kind === kind).reduce((s, c) => s + c.wallet.balance, 0);
  return (
    <Panel
      flush
      title="Soldes et autonomie"
      description={alerts > 0 ? `${alerts} solde${alerts > 1 ? "s" : ""} à recharger ou à surveiller` : "Espèces et puces du point de vente"}
      action={canManage && <Link href="/caisses#fonds" className="text-sm font-semibold text-primary hover:underline">Transférer</Link>}
    >
      <div className="flex h-full flex-col" data-tour="liquidity">
        <dl className="grid grid-cols-2 gap-px border-b border-border bg-border">
          {([["Espèces", total("cash")], ["Électronique", total("electronic")]] as const).map(([label, value]) => (
            <div key={label} className="bg-card px-4 py-3 sm:px-5">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className={cn("amount mt-0.5 text-lg font-bold", value < 0 && "text-danger")}>{formatAmount(value)}</dd>
            </div>
          ))}
        </dl>
        <ul className="flex flex-1 flex-col divide-y divide-border">
          {items.length === 0 && <li className="px-5 py-6 text-sm text-muted-foreground">Aucune caisse ni puce active.</li>}
          {items.slice(0, 6).map((c) => {
            const L = LEVEL[c.level];
            return (
              <li key={c.wallet.id} className="flex flex-1 items-center gap-3 px-4 py-2.5 sm:px-5">
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: c.wallet.service_color ?? "var(--muted-foreground)" }} aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">
                    {c.wallet.name}
                    {showPos && c.wallet.pos_name && <span className="font-normal text-muted-foreground"> · {c.wallet.pos_name}</span>}
                  </div>
                  <div className="truncate text-xs text-muted-foreground">{autonomy(c)}</div>
                </div>
                <div className="text-right">
                  <div className="amount text-sm font-semibold">{formatAmount(c.wallet.balance)}</div>
                  <span className={cn("inline-flex items-center gap-1 text-xs font-medium", L.cls)}>
                    <L.icon className="size-3.5" aria-hidden /> {L.label}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
        <p className="border-t border-border px-4 py-2.5 text-xs text-muted-foreground sm:px-5">Autonomie estimée sur les sorties des 14 derniers jours, sans garantie.</p>
      </div>
    </Panel>
  );
}
