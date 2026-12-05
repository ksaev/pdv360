import Link from "next/link";
import { Monitor, Smartphone, WifiOff, Zap } from "lucide-react";
import { BrandLogo } from "@/components/brand/logo";
import { InstallButton, IosSteps } from "@/components/pwa/install-button";
import { InstalledNotice } from "./installed-notice";

export const metadata = { title: "Installer l'application" };

export default function InstallPage() {
  return (
    <main className="min-h-dvh bg-surface px-4 py-10">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex justify-center">
          <BrandLogo withPublisher className="h-14 dark:hidden" />
          <BrandLogo tone="dark" withPublisher className="hidden h-14 dark:inline-flex" />
        </div>
        <div className="space-y-2 text-center">
          <h1 className="font-heading text-2xl font-bold">Installer PDV 360</h1>
          <p className="text-sm text-muted-foreground">
            PDV 360 s&apos;installe comme une application, sans passer par un magasin d&apos;applications : icône sur l&apos;écran d&apos;accueil, ouverture en plein
            écran, PDV Express utilisable hors connexion.
          </p>
        </div>

        <InstalledNotice />
        <div className="mx-auto max-w-xs">
          <InstallButton tone="light" className="justify-center [&>a]:justify-center [&>button]:justify-center" label="Installer maintenant" hideManual />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { Icon: Zap, t: "Accès direct", d: "Ouvre directement le PDV Express." },
            { Icon: WifiOff, t: "Hors connexion", d: "Les opérations sont gardées sur l'appareil puis synchronisées." },
            { Icon: Smartphone, t: "Léger", d: "Quelques Mo, mises à jour automatiques." },
          ].map(({ Icon, t, d }) => (
            <div key={t} className="rounded-2xl bg-card p-4 ring-1 ring-border">
              <Icon className="size-5 text-primary" />
              <div className="mt-2 text-sm font-semibold">{t}</div>
              <div className="text-xs text-muted-foreground">{d}</div>
            </div>
          ))}
        </div>

        <section className="space-y-4 rounded-2xl bg-card p-5 ring-1 ring-border">
          <h2 className="font-heading font-bold">Instructions selon votre appareil</h2>
          <div className="space-y-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <Smartphone className="size-4" /> Android (Chrome, Samsung Internet, Edge)
            </h3>
            <p className="text-sm text-muted-foreground">
              Touchez « Installer maintenant » ci-dessus. Si le bouton n&apos;apparaît pas : menu <strong>⋮</strong> → <strong>Installer l&apos;application</strong> (ou
              « Ajouter à l&apos;écran d&apos;accueil »).
            </p>
          </div>
          <div className="space-y-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <Smartphone className="size-4" /> iPhone et iPad (Safari)
            </h3>
            <IosSteps />
            <p className="text-xs text-muted-foreground">Sur iPhone, l&apos;installation n&apos;est possible que depuis Safari (iOS 16.4 et plus pour les autres navigateurs).</p>
          </div>
          <div className="space-y-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <Monitor className="size-4" /> Ordinateur (Chrome, Edge)
            </h3>
            <p className="text-sm text-muted-foreground">
              Cliquez sur l&apos;icône d&apos;installation à droite de la barre d&apos;adresse, ou menu → <strong>Installer PDV 360</strong>. Sur Mac avec Safari :
              menu <strong>Fichier → Ajouter au Dock</strong>.
            </p>
          </div>
        </section>

        <p className="text-center text-sm">
          <Link href="/login" className="font-semibold text-primary">
            Ouvrir PDV 360 dans le navigateur
          </Link>
        </p>
        <p className="text-center text-xs text-muted-foreground">PDV 360 · by KSTA GROUP</p>
      </div>
    </main>
  );
}
