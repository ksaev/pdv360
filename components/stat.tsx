import { cn } from "@/lib/utils";
import { formatAmount } from "@/lib/domain/money";

export function Stat({
  label,
  value,
  hint,
  tone = "default",
  big = false,
}: {
  label: string;
  value: number;
  hint?: string;
  tone?: "default" | "positive" | "negative" | "brand" | "dark";
  big?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl bg-white p-4 shadow-sm ring-1 ring-border",
        tone === "dark" && "bg-navy text-white ring-navy",
        tone === "brand" && "bg-primary text-white ring-primary",
      )}
    >
      <div className={cn("text-[13px] font-medium text-muted-foreground", (tone === "dark" || tone === "brand") && "text-blue-100")}>
        {label}
      </div>
      <div
        className={cn(
          "amount mt-1 font-bold tracking-tight",
          big ? "text-3xl" : "text-2xl",
          tone === "positive" && "text-success",
          tone === "negative" && "text-danger",
          value < 0 && tone !== "dark" && tone !== "brand" && "text-danger",
        )}
      >
        {formatAmount(value)}
      </div>
      {hint && <div className={cn("mt-0.5 text-xs text-muted-foreground", (tone === "dark" || tone === "brand") && "text-blue-200")}>{hint}</div>}
    </div>
  );
}
