"use client";
import { cn } from "@/lib/utils";

/** Champ montant (F CFA entiers) : chiffres larges, séparateurs de milliers, clavier numérique. */
export function AmountInput({
  value,
  onChange,
  id,
  big = false,
  placeholder = "0",
  className,
  autoFocus,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  id?: string;
  big?: boolean;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
}) {
  const display = value === null ? "" : value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return (
    <div className={cn("relative", className)}>
      <input
        id={id}
        inputMode="numeric"
        autoComplete="off"
        autoFocus={autoFocus}
        value={display}
        placeholder={placeholder}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "").slice(0, 13);
          onChange(digits === "" ? null : Number(digits));
        }}
        className={cn(
          "amount w-full rounded-xl border border-input bg-white pr-12 pl-4 font-bold text-navy outline-none focus:border-primary focus:ring-3 focus:ring-primary/20",
          big ? "h-16 text-3xl" : "h-12 text-lg",
        )}
      />
      <span className={cn("pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 font-semibold text-muted-foreground", big ? "text-xl" : "text-base")}>
        F
      </span>
    </div>
  );
}

export function QuickAmounts({ onPick, values = [1000, 5000, 10000, 25000, 50000, 100000] }: { onPick: (v: number) => void; values?: number[] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {values.map((v) => (
        <button
          key={v}
          type="button"
          onClick={() => onPick(v)}
          className="amount rounded-lg bg-white px-3 py-1.5 text-sm font-semibold text-navy ring-1 ring-border hover:bg-accent"
        >
          {v.toLocaleString("fr-FR").replace(/ | /g, " ")}
        </button>
      ))}
    </div>
  );
}
