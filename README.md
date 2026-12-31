# PDV 360 — by KSTA GROUP

Gestion de points de vente Mobile Money : PDV Express (dépôt / retrait en quelques secondes, même hors connexion),
caisses espèces et puces séparées, commissions, dépenses et avances, multi-points de vente, équipe et rôles,
reçus vérifiables par QR code, rapports, centre d'aide et visite guidée.

Stack : Next.js 16 (App Router, `proxy.ts`) · React 19 · TypeScript · Tailwind CSS 4 · shadcn/ui · PostgreSQL (Neon) ·
Better Auth · Dexie (IndexedDB) · Cloudflare R2 (facultatif).

> PDV 360 est un outil de gestion indépendant. Il n'est affilié à aucun opérateur de Mobile Money et ne vérifie pas
> techniquement les transferts des opérateurs.

## Démarrage local (sans Neon)

```bash
pnpm install
cp .env.example .env.local      # puis remplacez BETTER_AUTH_SECRET
pnpm run dev                     # base PGlite (127.0.0.1:5433, schéma inclus) + http://localhost:3200
pnpm run db:seed-local           # facultatif : comptes et données de test, serveur lancé
```

`/login` → « Créer un compte » : chaque nouveau compte crée **son** entreprise (il en est propriétaire), avec un
« PDV principal », une caisse espèces, une puce par opérateur et une caisse de gestion. Les membres d'équipe
rejoignent une entreprise existante par un lien d'invitation (`/parametres/equipe`).

## Production (Neon + Vercel)

1. `DATABASE_URL` (Neon, `?sslmode=require`), `BETTER_AUTH_SECRET` (32+ caractères), `BETTER_AUTH_URL` et `APP_URL` (URL HTTPS publique — utilisée dans les QR codes).
2. Facultatif : `PLATFORM_ADMIN_EMAILS` (administration KSTA GROUP), `NEXT_PUBLIC_SUPPORT_WHATSAPP`, R2.
3. **Avant chaque migration : `pnpm run db:backup`**, puis `pnpm run db:migrate`, puis déploiement. Voir [docs/EXPLOITATION.md](docs/EXPLOITATION.md).

## Installer l'application (PWA)

PDV 360 s'installe sans magasin d'applications : bouton « Installer l'application » (menu latéral, menu mobile, bandeau mobile),
lien depuis `/login`, et page publique `/installer` (Android, iPhone/iPad via Safari, ordinateur). L'installation exige HTTPS en production
(localhost est accepté) ; le service worker n'est enregistré qu'en build de production. L'application installée s'ouvre sur PDV Express,
avec raccourcis (Express, Historique, Caisses, Synchronisation).

## Documentation

| Document | Contenu |
|---|---|
| [docs/PDV360-AUDIT-ET-PLAN.md](docs/PDV360-AUDIT-ET-PLAN.md) | Audit de l'existant et plan d'évolution |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Multi-organisation, rôles, grand livre, hors connexion, reçus et QR |
| [docs/CHARTE-GRAPHIQUE.md](docs/CHARTE-GRAPHIQUE.md) | Logo, couleurs, typographie (version web : `/marque`) |
| [docs/IMPRESSION.md](docs/IMPRESSION.md) | PDF, impression système, ESC/POS thermique, protocole de test |
| [docs/ASSISTANT.md](docs/ASSISTANT.md) | Centre d'aide et assistant (documentation validée uniquement) |
| [docs/EXPLOITATION.md](docs/EXPLOITATION.md) | Sauvegarde, restauration, migrations, variables d'environnement |
| [docs/TESTS.md](docs/TESTS.md) | Rapport de tests et de vérification |

## Règles métier (implémentées et testées)

| Opération | Caisse espèces du PDV | Puce de l'opérateur (même PDV) | Revenu |
|---|---|---|---|
| Dépôt (montant A, frais F, commission C) | + (A + F) | − A (+ C si commission immédiate) | F + C |
| Retrait | − (A − F) | + A (+ C si commission immédiate) | F + C |
| Versement de commissions | — | + montant | 0 (déjà compté) |

- Soldes **jamais stockés** : solde = somme des mouvements des opérations validées ; espèces ≠ électronique ; chaque PDV a ses propres caisses.
- Revenu = frais + commissions ; le montant transactionnel n'est jamais un gain.
- Double comptage impossible : clé d'idempotence (identifiant généré sur l'appareil) + référence opérateur unique par opérateur.
- Une opération validée n'est ni modifiée ni supprimée (triggers SQL) : elle est **annulée** avec motif ; une correction liée peut être saisie.
- Référence opérateur facultative, ajoutable plus tard ; chaque correction est motivée et historisée ; les montants ne changent jamais.
- Statuts : Enregistrée · Synchronisée (saisie hors ligne) · Confirmée manuellement. « Vérifiée par opérateur » n'existe pas tant qu'aucune intégration officielle n'est en place.
- Reçus : instantané figé + SHA-256 ; QR vers `/v/<jeton>` (authentique / remplacé / annulé / introuvable).
- **Clôture de caisse** (`/cloture`) : billetage FCFA (billets 10 000 → 500, pièces 500 → 5), solde théorique lu sous verrou côté serveur, écart = compté − théorique. Comptage à l'aveugle pour les agents (le théorique s'affiche après validation). Une clôture est immuable et **ne modifie jamais un solde** : un écart se régularise par un ajustement tracé. Rapport partageable sur WhatsApp.
- **Autonomie de liquidité** (tableau de bord) : pour chaque caisse et puce du PDV, sorties moyennes par jour d'activité sur 14 jours et 90e centile des sorties. Alerte « À réapprovisionner » si le solde est nul, inférieur à une opération typique ou à une demi-journée ; « Vigilance » sous une journée. Affiché comme une estimation, jamais comme une garantie.
- **Tendance 14 jours** : revenu, nombre d'opérations ou volume par jour local, avec variation des 7 derniers jours vs les 7 précédents.
- **Comptes associés** : deux entreprises partagent un relevé. L'une déclare, l'autre confirme ; seul le confirmé change le solde « qui doit combien ». Une annulation après confirmation demande l'accord des deux. Chacune choisit, en privé, la caisse concernée chez elle.

## Page commerciale

`/decouvrir` est publique : un visiteur non connecté qui ouvre `/` y est redirigé. Les offres et tarifs affichés
sont définis dans [lib/brand/plans.ts](lib/brand/plans.ts) (tarifs indicatifs à valider par KSTA GROUP).
`/login?mode=signup` ouvre directement l'onglet de création de compte.

## Scripts

- `pnpm test` — 33 tests (grand livre, isolation multi-organisation, références, confirmation, vérification QR, synchronisation, permissions, ESC/POS) sur PostgreSQL embarqué
- `pnpm run typecheck`, `pnpm run lint`, `pnpm run build`
- `pnpm run db:backup` — export JSON de toutes les tables · `pnpm run brand` — régénère `public/brand/`
