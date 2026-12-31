import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, ArrowLeftRight } from "lucide-react";
import type { OperationListItem } from "@/lib/ledger/queries";
import { formatAmount } from "@/lib/domain/money";
import { formatDateTime } from "@/lib/format";
import { EmptyState } from "@/components/shell/page";
import { cn } from "@/lib/utils";

const IN_TYPES = ["withdrawal", "received", "commission_payout", "partner_in"];
const OUT_TYPES = ["deposit", "given", "expense", "advance", "transfer_for_other", "partner_out"];

function details(op: OperationListItem, withPos: boolean) {
  return [
    op.person_name ?? op.customer_name,
    op.current_ref ? `Réf. op. ${op.current_ref}` : null,
    withPos ? op.pos_name : null,
    op.motive,
    op.type === "transfer" ? `${op.wallet_name} → ${op.counter_wallet_name}` : null,
    op.type === "opening" || op.type === "adjustment" ? op.wallet_name : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function StatusTags({ op }: { op: OperationListItem }) {
  const tag = "rounded-md px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap";
  if (op.status === "voided") return <span className={cn(tag, "bg-danger-soft text-danger")}>Annulée</span>;
  return (
    <>
      {op.origin === "offline" && <span className={cn(tag, "bg-accent text-accent-foreground")}>Synchronisée</span>}
      {op.confirmed_at && <span className={cn(tag, "bg-success-soft text-success")}>Confirmée</span>}
    </>
  );
}

/**
 * Liste d'opérations. Sur grand écran, chaque information a sa colonne ; sur petit écran, deux lignes suffisent.
 * `compact` garde les deux lignes partout (cadres étroits). À placer dans un `Panel flush`.
 */
export function OperationList({ items, empty = "Aucune opération", compact = false, showPos = false }: { items: OperationListItem[]; empty?: string; compact?: boolean; showPos?: boolean }) {
  if (items.length === 0) return <EmptyState title={empty} />;
  const row = "xl:grid xl:grid-cols-[2.25rem_minmax(8rem,1.1fr)_minmax(7rem,0.9fr)_minmax(8rem,1.5fr)_9.5rem_7rem_8rem] xl:gap-4";
  return (
    <div>
      {!compact && (
        <div className={cn("hidden border-b border-border px-5 py-2.5 text-xs font-semibold text-muted-foreground", row)} aria-hidden>
          <span />
          <span>Opération</span>
          <span>Opérateur</span>
          <span>Détails</span>
          <span>Date</span>
          <span className="text-right">Revenu</span>
          <span className="text-right">Montant</span>
        </div>
      )}
      <ul className="divide-y divide-border">
        {items.map((op) => {
          const voided = op.status === "voided";
          const Icon = op.type === "transfer" ? ArrowLeftRight : IN_TYPES.includes(op.type) ? ArrowDownLeft : ArrowUpRight;
          const revenue = op.fee + op.commission;
          const more = details(op, showPos);
          const service = op.service_name && (
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <span className="size-2 shrink-0 rounded-full" style={{ background: op.service_color ?? "var(--muted-foreground)" }} aria-hidden />
              <span className="truncate">{op.service_name}</span>
            </span>
          );
          return (
            <li key={op.id}>
              <Link href={`/operations/${op.id}`} className={cn("flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/60 sm:px-5", !compact && row)}>
                <span
                  className={cn(
                    "grid size-9 shrink-0 place-items-center rounded-xl",
                    op.scope === "pdv" ? "bg-accent text-primary" : op.scope === "personal" ? "bg-muted text-foreground" : "bg-warning-soft text-warning",
                  )}
                >
                  <Icon className="size-[18px]" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className={cn("truncate text-[15px] font-semibold sm:text-sm", voided && "line-through opacity-60")}>{op.type_label}</span>
                    <StatusTags op={op} />
                  </span>
                  <span className={cn("block truncate text-xs text-muted-foreground", !compact && "xl:hidden")}>
                    {[op.service_name, formatDateTime(op.occurred_at), more].filter(Boolean).join(" · ")}
                  </span>
                  {!compact && <span className="hidden truncate text-xs text-muted-foreground xl:block">{op.reference}</span>}
                </span>
                {!compact && (
                  <>
                    <span className="hidden min-w-0 text-sm xl:block">{service || <span className="text-muted-foreground">—</span>}</span>
                    <span className="hidden truncate text-sm text-muted-foreground xl:block" title={more}>{more || "—"}</span>
                    <span className="amount hidden text-sm whitespace-nowrap text-muted-foreground xl:block">{formatDateTime(op.occurred_at)}</span>
                    <span className={cn("amount hidden text-right text-sm xl:block", revenue > 0 ? "text-success" : "text-muted-foreground")}>{revenue > 0 ? `+${formatAmount(revenue)}` : "—"}</span>
                  </>
                )}
                <span className="shrink-0 text-right">
                  <span className={cn("amount block text-[15px] font-bold sm:text-sm", voided && "line-through opacity-50")}>{formatAmount(op.amount)}</span>
                  {revenue > 0 && <span className={cn("amount block text-xs text-success", !compact && "xl:hidden")}>+{formatAmount(revenue)}</span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export { IN_TYPES, OUT_TYPES };
