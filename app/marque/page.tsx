import Link from "next/link";
import { Check, Download, X } from "lucide-react";
import { BRAND } from "@/lib/brand/geometry";
import { BrandLogo, BrandSymbol } from "@/components/brand/logo";

export const metadata = { title: "Charte graphique PDV 360" };

const COLORS = [
  { name: "Bleu nuit", hex: BRAND.navy, role: "Couleur principale : anneau, lettrage « PDV », fonds de marque, navigation.", text: "text-white" },
  { name: "Bleu action", hex: BRAND.blue, role: "Chiffres « 360 », boutons d'action, liens, états actifs.", text: "text-white" },
  { name: "Or contrôle", hex: BRAND.gold, role: "Losange « point de contrôle » ; accents rares (≤ 5 % d'une surface).", text: "text-[#0B1F44]" },
  { name: "Gris surface", hex: BRAND.grey, role: "Fonds d'écran clairs, zones secondaires.", text: "text-[#0B1F44]" },
  { name: "Blanc", hex: BRAND.white, role: "Cartes, reçus, texte sur fond sombre.", text: "text-[#0B1F44]" },
];

const FILES: [string, string][] = [
  ["Logo horizontal — clair (SVG)", "/brand/logo/pdv360-horizontal-clair.svg"],
  ["Logo horizontal — sombre (SVG)", "/brand/logo/pdv360-horizontal-sombre.svg"],
  ["Logo vertical — clair (SVG)", "/brand/logo/pdv360-vertical-clair.svg"],
  ["Symbole — clair (SVG)", "/brand/logo/pdv360-symbole-clair.svg"],
  ["Logo monochrome noir (SVG)", "/brand/logo/pdv360-horizontal-mono-noir.svg"],
  ["Logo monochrome blanc (SVG)", "/brand/logo/pdv360-horizontal-mono-blanc.svg"],
  ["Logo horizontal — clair (PNG)", "/brand/exports/pdv360-horizontal-clair.png"],
  ["Logo horizontal — clair (PDF vectoriel)", "/brand/exports/pdv360-horizontal-clair.pdf"],
  ["Version reçu thermique (SVG)", "/brand/logo/pdv360-recu-thermique.svg"],
  ["Icône d'application 1024 px (PNG)", "/brand/icons/icon-1024.png"],
  ["Favicon (SVG)", "/brand/favicon/favicon.svg"],
  ["Mention « by KSTA GROUP » (SVG)", "/brand/logo/by-ksta-group-couleur.svg"],
];

export default function BrandPage() {
  return (
    <main className="min-h-dvh bg-background">
      <header className="bg-navy px-6 py-14 text-white">
        <div className="mx-auto max-w-5xl space-y-6">
          <BrandLogo tone="dark" withPublisher className="h-20" />
          <div>
            <h1 className="font-heading text-3xl font-bold">Charte graphique</h1>
            <p className="mt-1 text-white/75">{BRAND.tagline}</p>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-5xl space-y-14 px-6 py-12">
        <Section title="1. Le symbole">
          <div className="grid items-center gap-8 md:grid-cols-[220px_1fr]">
            <div className="grid place-items-center rounded-3xl bg-surface p-8 ring-1 ring-border">
              <BrandSymbol className="size-40" />
            </div>
            <div className="space-y-3 text-sm leading-relaxed">
              <p>
                <strong>L&apos;anneau 360°</strong> représente la vue complète du point de vente : espèces, puces, commissions et équipe dans un seul contrôle.
              </p>
              <p>
                <strong>Le losange or</strong> est le « point de contrôle » : chaque opération est vérifiable (reçu, QR code, historique). Il est posé sur l&apos;axe de
                l&apos;anneau, interrompu par deux coupes franches parallèles — un écho discret aux coupes biseautées du monogramme KSTA GROUP.
              </p>
              <p>
                Construction : grille 64 × 64, anneau de rayon 27 / 17, losange de demi-côté 5,5 sur le rayon 22 à −45°, jeu de coupe constant 2,5. Fichier source :{" "}
                <code className="rounded bg-muted px-1">lib/brand/geometry.ts</code>.
              </p>
            </div>
          </div>
        </Section>

        <Section title="2. Déclinaisons">
          <div className="grid gap-4 sm:grid-cols-2">
            <Tile className="bg-white">
              <BrandLogo className="h-14" />
            </Tile>
            <Tile className="bg-[#0B1F44]">
              <BrandLogo tone="dark" className="h-14" />
            </Tile>
            <Tile className="bg-white">
              <BrandLogo tone="mono" className="h-14" />
            </Tile>
            <Tile className="bg-[#2563EB]">
              <BrandLogo tone="monoWhite" className="h-14" />
            </Tile>
          </div>
          <p className="text-sm text-muted-foreground">
            Zone de protection : la hauteur du losange tout autour du logo. Taille minimale : symbole 16 px (favicon), logo horizontal 96 px de large à l&apos;écran, 25 mm
            sur un reçu thermique.
          </p>
        </Section>

        <Section title="3. Couleurs">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {COLORS.map((c) => (
              <div key={c.hex} className="overflow-hidden rounded-2xl ring-1 ring-border">
                <div className={`flex h-24 items-end p-3 font-mono text-sm font-semibold ${c.text}`} style={{ background: c.hex }}>
                  {c.hex}
                </div>
                <div className="space-y-1 bg-card p-3">
                  <div className="font-semibold">{c.name}</div>
                  <p className="text-xs text-muted-foreground">{c.role}</p>
                </div>
              </div>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">
            Couleurs fonctionnelles (états) : succès vert, avertissement ambre, erreur rouge — jamais utilisées pour la marque. Les couleurs des opérateurs (Orange Money,
            MTN MoMo, Moov Money, Wave) servent uniquement de repère visuel ; leurs logos ne sont jamais utilisés.
          </p>
        </Section>

        <Section title="4. Typographie">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl bg-card p-5 ring-1 ring-border">
              <div className="text-xs text-muted-foreground">Titres — Montserrat 700</div>
              <div className="font-heading text-3xl font-bold">Point de vente 360°</div>
            </div>
            <div className="rounded-2xl bg-card p-5 ring-1 ring-border">
              <div className="text-xs text-muted-foreground">Texte et interface — Inter 400 / 600</div>
              <div className="text-lg">Dépôt de 25 000 FCFA validé à 14:32.</div>
              <div className="amount mt-1 text-lg font-bold">1 250 000 FCFA</div>
            </div>
          </div>
          <p className="text-sm text-muted-foreground">Le lettrage « PDV 360 » du logo est dessiné sur mesure : ne jamais le recomposer avec une police.</p>
        </Section>

        <Section title="5. À faire / à éviter">
          <div className="grid gap-3 md:grid-cols-2">
            <Rules ok items={["Utiliser les fichiers fournis, sans les redessiner", "Logo clair sur fond clair, sombre sur fond bleu nuit", "Respecter la zone de protection", "Mention « by KSTA GROUP » sur les reçus et documents"]} />
            <Rules
              items={[
                "Déformer, incliner ou recolorer le logo",
                "Ajouter une ombre, un contour ou un dégradé",
                "Associer le logo à celui d'un opérateur en suggérant un partenariat",
                "Modifier ou recadrer le monogramme KSTA GROUP",
              ]}
            />
          </div>
        </Section>

        <Section title="6. Fichiers">
          <ul className="grid gap-2 sm:grid-cols-2">
            {FILES.map(([label, href]) => (
              <li key={href}>
                <a href={href} download className="flex items-center justify-between rounded-xl bg-card px-4 py-3 text-sm ring-1 ring-border hover:bg-accent">
                  {label}
                  <Download className="size-4 text-muted-foreground" />
                </a>
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground">
            Toutes les déclinaisons (SVG, PNG, PDF) se trouvent dans <code className="rounded bg-muted px-1">public/brand/</code> et se régénèrent avec{" "}
            <code className="rounded bg-muted px-1">pnpm run brand</code>.
          </p>
        </Section>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t pt-6 text-sm text-muted-foreground">
          <span>PDV 360 · by KSTA GROUP</span>
          <Link href="/login" className="font-semibold text-primary">
            Ouvrir l&apos;application
          </Link>
        </footer>
      </div>
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="font-heading text-xl font-bold">{title}</h2>
      {children}
    </section>
  );
}
function Tile({ className, children }: { className: string; children: React.ReactNode }) {
  return <div className={`grid h-36 place-items-center rounded-2xl ring-1 ring-border ${className}`}>{children}</div>;
}
function Rules({ ok = false, items }: { ok?: boolean; items: string[] }) {
  const Icon = ok ? Check : X;
  return (
    <ul className={`space-y-2 rounded-2xl p-4 ${ok ? "bg-success-soft" : "bg-danger-soft"}`}>
      {items.map((i) => (
        <li key={i} className="flex gap-2 text-sm">
          <Icon className={`mt-0.5 size-4 shrink-0 ${ok ? "text-success" : "text-danger"}`} /> {i}
        </li>
      ))}
    </ul>
  );
}
