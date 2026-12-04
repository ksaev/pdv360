# MON FLUX — caisse personnelle & point de vente

Application web personnelle (un seul compte) : dépôts/retraits mobile money, caisse personnelle,
dettes et avances, signatures manuscrites et reçus personnalisables (58 mm, 80 mm, A5, A4, PDF, PNG).

Stack : Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · shadcn/ui · PostgreSQL (Neon) · Better Auth · Cloudflare R2 (facultatif).

## Démarrage local (sans Neon)

```bash
pnpm install
cp .env.example .env.local      # puis remplacez BETTER_AUTH_SECRET
pnpm run db:local                # PostgreSQL embarqué (PGlite) sur 127.0.0.1:5433 — laissez tourner
pnpm run db:migrate              # tables Better Auth + schéma métier
pnpm run dev                     # http://localhost:3200
```

À la première ouverture, `/login` propose de créer **l'unique** compte ; toute autre inscription est refusée.

## Production (Neon + Vercel)

1. Créez une base Neon, mettez son URL (`?sslmode=require`) dans `DATABASE_URL`.
2. `BETTER_AUTH_SECRET` (32+ caractères aléatoires) et `BETTER_AUTH_URL` (URL publique).
3. Facultatif : `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` — sinon signatures et justificatifs sont stockés en base.
4. `pnpm run db:migrate` (une fois, puis à chaque nouvelle migration), puis déploiement.

## Règles métier (implémentées et testées)

| Opération | Caisse espèces PDV | Portefeuille électronique du service | Revenu |
|---|---|---|---|
| Dépôt (montant A, frais F, commission C) | + (A + F) | − A (+ C si commission immédiate) | F + C |
| Retrait | − (A − F) | + A (+ C si commission immédiate) | F + C |
| Versement de commissions | — | + montant | 0 (déjà compté) |

- Les soldes ne sont **jamais stockés** : solde = somme des mouvements (`cash_movements`) des opérations validées.
- Espèces ≠ électronique, PDV ≠ personnel : chaque portefeuille a son solde ; une opération personnelle sur un portefeuille PDV est refusée.
- Le montant transactionnel n'est jamais un bénéfice : revenu PDV = frais + commissions.
- Double comptage impossible : clé d'idempotence par saisie + référence opérateur unique par service.
- Aucun solde ne devient négatif (sauf « découvert autorisé » explicite sur le portefeuille).
- Une opération validée n'est ni modifiée ni supprimée (triggers SQL) : elle est **annulée** avec motif, puis une correction liée peut être saisie. Tout est journalisé (`audit_logs`, append-only).
- Chaque remboursement est une opération liée à l'engagement ; le sur-remboursement est refusé (verrou `FOR UPDATE`).
- Signature : jamais automatique ; recueillie dans le récapitulatif avec case de consentement explicite ; empreinte SHA-256 conservée.
- Reçus : instantané JSON figé (modèle + données + signatures) et empreinte SHA-256 ; modifier un modèle n'altère jamais un reçu émis (trigger d'immuabilité).
- Toutes les écritures passent par une transaction SQL avec verrou consultatif par utilisateur.

## Scripts

- `pnpm test` — tests des calculs, soldes, dettes, annulations et reçus sur un vrai PostgreSQL embarqué
- `pnpm run typecheck`, `pnpm run lint`, `pnpm run build`

## Arborescence

- `db/migrations/` — schéma SQL (tables, contraintes, triggers d'immuabilité)
- `lib/domain/` — règles de calcul pures (mouvements, grille tarifaire, montants)
- `lib/ledger/` — registre : écriture transactionnelle, requêtes, reçus, initialisation
- `app/(app)/` — écrans : tableau de bord, PDV, caisse, personnes, historique, reçus, paramètres
- `app/recu/[id]` — reçu imprimable (impression au format exact, PDF, PNG)
- `app/api/export` — exports PDF (pdf-lib) et Excel (exceljs)
