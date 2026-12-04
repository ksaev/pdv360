import { CheckCircle2 } from "lucide-react";
import { BrandLogo } from "@/components/brand/logo";

const POINTS = [
  "Dépôts et retraits en quelques secondes, même sans connexion",
  "Caisse espèces et puces séparées, commissions calculées",
  "Reçus avec QR code de vérification",
  "Plusieurs points de vente, agents et rôles",
];

export function AuthShell({ children, title }: { children: React.ReactNode; title?: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh flex-1 lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden overflow-hidden bg-navy p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <BrandLogo tone="dark" withPublisher className="h-16" />
        <div className="max-w-md space-y-6">
          <h1 className="font-heading text-4xl font-bold leading-tight">La gestion de votre point de vente Mobile Money, à 360°.</h1>
          <ul className="space-y-3 text-white/85">
            {POINTS.map((p) => (
              <li key={p} className="flex gap-3">
                <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-gold" />
                {p}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-white/50">PDV 360 est un outil de gestion indépendant. Il n&apos;est affilié à aucun opérateur de Mobile Money.</p>
      </section>
      <section className="flex items-center justify-center bg-surface px-4 py-10">
        <div className="w-full max-w-sm space-y-6">
          <div className="flex justify-center lg:hidden">
            <BrandLogo withPublisher className="h-14 dark:hidden" />
            <BrandLogo tone="dark" withPublisher className="hidden h-14 dark:inline-flex" />
          </div>
          {title}
          {children}
        </div>
      </section>
    </main>
  );
}
