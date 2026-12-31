import Link from "next/link";
import { SearchX } from "lucide-react";

export const metadata = { title: "Page introuvable" };

export default function NotFound() {
  return (
    <div className="grid min-h-[70dvh] flex-1 place-items-center p-6">
      <div className="panel w-full max-w-md p-8 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-xl bg-muted text-muted-foreground">
          <SearchX className="size-6" aria-hidden />
        </span>
        <h1 className="mt-4 text-xl font-bold">Page introuvable</h1>
        <p className="mt-2 text-sm text-muted-foreground">Le lien est incorrect, ou cet élément n&apos;est pas accessible avec votre compte.</p>
        <Link href="/" className="mt-6 inline-flex h-12 w-full items-center justify-center rounded-xl bg-primary font-semibold text-white hover:bg-primary/90">
          Retour à l&apos;accueil
        </Link>
      </div>
    </div>
  );
}
