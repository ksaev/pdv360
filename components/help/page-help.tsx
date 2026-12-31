import Link from "next/link";
import { CircleHelp } from "lucide-react";

/** Aide contextuelle : ouvre l'article du Centre d'aide correspondant à l'écran. */
export function PageHelp({ slug, label = "Aide" }: { slug: string; label?: string }) {
  return (
    <Link
      title="Aide sur cet écran"
      href={`/aide?a=${slug}`}
      className="no-print grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-primary"
    >
      <CircleHelp className="size-5" aria-hidden />
      <span className="sr-only">{label}</span>
    </Link>
  );
}
