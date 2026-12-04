import Link from "next/link";
import { CircleHelp } from "lucide-react";

/** Aide contextuelle : ouvre l'article du Centre d'aide correspondant à l'écran. */
export function PageHelp({ slug, label = "Aide" }: { slug: string; label?: string }) {
  return (
    <Link
      href={`/aide?a=${slug}`}
      className="no-print inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-primary ring-1 ring-border hover:bg-accent"
    >
      <CircleHelp className="size-4" /> {label}
    </Link>
  );
}
