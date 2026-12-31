"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/utils";

const OPTIONS = [
  { key: "today", label: "Jour" },
  { key: "week", label: "Semaine" },
  { key: "month", label: "Mois" },
  { key: "custom", label: "Période" },
];

export function PeriodFilter({ current, from, to, withAll = false }: { current: string; from: string; to: string; withAll?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [custom, setCustom] = useState(current === "custom");
  const [f, setF] = useState(from);
  const [t, setT] = useState(to);

  function go(params: Record<string, string | null>) {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(params)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    next.delete("page");
    router.push(`${pathname}?${next.toString()}`);
  }

  const opts = withAll ? [...OPTIONS, { key: "all", label: "Tout" }] : OPTIONS;
  return (
    <div className="flex w-full flex-col gap-2 sm:w-auto">
      <div className="flex w-full rounded-xl bg-card p-1 shadow-sm ring-1 ring-border sm:w-auto">
        {opts.map((o) => (
          <button
            key={o.key}
            type="button"
            onClick={() => {
              if (o.key === "custom") setCustom(true);
              else {
                setCustom(false);
                go({ period: o.key, from: null, to: null });
              }
            }}
            className={cn(
              "min-h-9 flex-1 rounded-lg px-2.5 text-sm whitespace-nowrap sm:px-3.5 font-medium text-muted-foreground transition-colors",
              (current === o.key && !(o.key !== "custom" && custom)) || (o.key === "custom" && custom)
                ? "bg-primary text-primary-foreground"
                : "hover:bg-muted",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
      {custom && (
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" value={f} onChange={(e) => setF(e.target.value)} className="field w-auto flex-1" />
          <span className="text-sm text-muted-foreground">au</span>
          <input type="date" value={t} onChange={(e) => setT(e.target.value)} className="field w-auto flex-1" />
          <button
            type="button"
            onClick={() => go({ period: "custom", from: f, to: t })}
            className="h-11 rounded-xl bg-primary px-4 text-sm font-medium text-white"
          >
            Appliquer
          </button>
        </div>
      )}
    </div>
  );
}
