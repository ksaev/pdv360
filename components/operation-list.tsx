import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, ArrowLeftRight } from "lucide-react";
import type { OperationListItem } from "@/lib/ledger/queries";
import { formatAmount } from "@/lib/domain/money";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

const IN_TYPES = ["withdrawal", "received", "commission_payout"];
const OUT_TYPES = ["deposit", "given", "expense", "advance", "transfer_for_other"];

function subtitle(op: OperationListItem) {
  const parts = [
    op.service_name,
    op.person_name ?? op.customer_name,
    op.external_ref ? `Réf. ${op.external_ref}` : null,
    op.motive,
    op.type === "transfer" ? `${op.wallet_name} → ${op.counter_wallet_name}` : null,
    op.type === "opening" || op.type === "adjustment" ? op.wallet_name : null,
  ].filter(Boolean);
  return parts.join(" · ");
}

export function OperationList({ items, empty = "Aucune opération" }: { items: OperationListItem[]; empty?: string }) {
  if (items.length === 0) return <div className="rounded-2xl bg-white p-8 text-center text-sm text-muted-foreground ring-1 ring-border">{empty}</div>;
  return (
    <ul className="divide-y overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-border">
      {items.map((op) => {
        const voided = op.status === "voided";
        const Icon = op.type === "transfer" ? ArrowLeftRight : IN_TYPES.includes(op.type) ? ArrowDownLeft : ArrowUpRight;
        return (
          <li key={op.id}>
            <Link href={`/operations/${op.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/60">
              <div
                className={cn(
                  "grid size-10 shrink-0 place-items-center rounded-xl",
                  op.scope === "pdv" ? "bg-blue-50 text-primary" : op.scope === "personal" ? "bg-slate-100 text-navy" : "bg-amber-50 text-amber-700",
                )}
              >
                <Icon className="size-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className={cn("font-semibold", voided && "line-through opacity-60")}>{op.type_label}</span>
                  {voided && <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700 uppercase">Annulée</span>}
                </div>
                <div className="truncate text-xs text-muted-foreground">
                  {op.reference} · {formatDateTime(op.occurred_at)}
                  {subtitle(op) ? ` · ${subtitle(op)}` : ""}
                </div>
              </div>
              <div className="text-right">
                <div className={cn("amount font-bold", voided && "line-through opacity-50")}>{formatAmount(op.amount)}</div>
                {op.fee + op.commission > 0 && (
                  <div className="amount text-[11px] text-success">+{formatAmount(op.fee + op.commission)} revenu</div>
                )}
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export { IN_TYPES, OUT_TYPES };
