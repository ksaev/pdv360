# PDV 360 — Charte graphique

Version interactive : **`/marque`** (page publique). Source unique de la géométrie : `lib/brand/geometry.ts`.
Toutes les déclinaisons sont générées par `pnpm run brand` dans `public/brand/`.

## Symbole

- Anneau 360° (grille 64 × 64, rayons 27 / 17) : vue complète du point de vente.
- Losange or « point de contrôle » (carré de demi-côté 5,5 sur le rayon 22, à −45°) : chaque opération est vérifiable.
- Deux coupes droites parallèles (jeu 2,5) : écho aux coupes biseautées du monogramme KSTA GROUP, sans le reproduire.
- Lettrage « PDV 360 » dessiné sur mesure (fût 8, capitale 40) — ne jamais le recomposer avec une police.

## Couleurs

| Nom | Hex | Usage |
|---|---|---|
| Bleu nuit | `#0B1F44` | Anneau, « PDV », fonds de marque, navigation |
| Bleu action | `#2563EB` | « 360 », actions, liens (sur fond sombre : `#60A5FA`) |
| Or contrôle | `#C9A34A` | Losange, accents rares |
| Gris surface | `#F3F4F6` | Fonds clairs |
| Blanc | `#FFFFFF` | Cartes, reçus |

Couleurs d'opérateurs : repères visuels seulement ; **aucun logo d'opérateur** n'est utilisé.

## Typographie

Montserrat 700 (titres) · Inter 400/600 (interface) · chiffres tabulaires pour les montants.

## Fichiers (`public/brand/`)

- `logo/` : horizontal, vertical, avec/sans slogan, symbole — clair, sombre, mono noir, mono blanc (SVG) ; version reçu thermique ; mention « by KSTA GROUP ».
- `exports/` : PNG et PDF vectoriels de chaque déclinaison.
- `icons/` : icônes d'application 1024/512/192/180, maskable, apple-touch · `favicon/` : SVG, ICO, PNG 16/32/48.
- `ksta/symbole-ksta.svg` : monogramme KSTA GROUP fourni, non modifié.

## À éviter

Déformer, incliner, recolorer, ajouter ombre ou contour ; associer le logo à celui d'un opérateur ; modifier le monogramme KSTA.
