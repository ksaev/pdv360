"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Store } from "lucide-react";

/** Choix du périmètre d'affichage : un point de vente ou tous (propriétaire / gérant). */
export function PosScope({ current, poses, allowAll }: { current: string | null; poses: { id: string; name: string }[]; allowAll: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  if (poses.length < 2) return null;
  return (
    <label className="inline-flex h-11 w-full items-center sm:w-auto gap-2 rounded-xl bg-card px-3 text-sm shadow-sm ring-1 ring-border">
      <Store className="size-4 text-muted-foreground" />
      <span className="sr-only">Point de vente affiché</span>
      <select
        value={current ?? "all"}
        onChange={(e) => {
          const next = new URLSearchParams(sp.toString());
          next.set("pos", e.target.value);
          next.delete("page");
          router.push(`${pathname}?${next.toString()}`);
        }}
        className="min-w-0 flex-1 bg-transparent font-medium outline-none"
      >
        {allowAll && <option value="all">Tous les points de vente</option>}
        {poses.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    </label>
  );
}
