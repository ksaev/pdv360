# PDV 360 — Architecture

## Vue d'ensemble

```
Navigateur / PWA                         Serveur Next.js 16                        PostgreSQL (Neon)
──────────────────                       ──────────────────                        ─────────────────
Pages (RSC) ─────────────────────────▶   requireContext() → ctx {org, rôle, PDV}   organisations, membres, PDV
PDV Express (client) ─▶ outbox Dexie ─▶  /api/sync/push  → grand livre (verrou)    transactions + cash_movements
                     ◀─ référentiels ◀─  /api/sync/pull                            reçus (instantané + SHA-256)
Service worker : ressources statiques + coquilles /express et /aide (jamais /api, jamais de données)
```

## Multi-organisation et isolation

- `organizations` → `points_of_sale` → `org_members (role, pos_id)` → `invitations (token_hash SHA-256, 7 jours)`.
- Migration `002` : l'ancien compte unique devient une organisation (même identifiant), sans perte de données ;
  `user_id` est renommé `org_id` sur les 13 tables métier ; un « PDV principal » est créé et ses caisses rattachées.
- **Isolation applicative** : chaque requête lit `ctx.orgId` issu de la session (jamais d'un paramètre client) ;
  les écritures passent par `ctxTx(ctx, …)`. Tests dédiés (`tests/pdv360.test.ts`).
- RLS PostgreSQL : non activée — le rôle propriétaire Neon contourne RLS (`rolbypassrls`). Activation possible plus tard
  avec un rôle applicatif dédié sans `BYPASSRLS` (voir plan).
- Un membre désactivé n'obtient jamais de nouvelle organisation ; il est redirigé vers `/acces-suspendu` et ses sessions sont supprimées.

## Rôles (`lib/tenancy/permissions.ts`)

| Permission | Propriétaire | Gérant | Agent | Lecture seule |
|---|---|---|---|---|
| Saisir opérations, reçus, signatures, référence opérateur | ✔ | ✔ | ✔ (son PDV) | — |
| Annuler, confirmer manuellement | ✔ | ✔ | — | — |
| Soldes d'ouverture, transferts, ajustements ; caisse de gestion | ✔ | ✔ | — | — |
| Rapports / exports | ✔ / ✔ | ✔ / ✔ | — | ✔ / — |
| Réglages, modèles de reçus, équipe | ✔ | ✔ (agents et lecteurs) | — | — |
| Points de vente | ✔ | — | — | — |

Chaque Server Action commence par `deny(ctx, permission)` ; l'interface ne fait que masquer.

## Grand livre (`lib/ledger/`)

- `recordOperation` : verrou consultatif par organisation, contrôle des soldes, idempotence `(org_id, idempotency_key)`,
  rattachement au PDV (`pos_id`), auteur (`created_by` via `app.actor_id`), origine (`online`/`offline`), appareil.
- Triggers d'immuabilité : transactions, mouvements, reçus, historique des références, confirmations, journal d'audit.
- `references.ts` : référence opérateur en ajout seul (`operator_references`), unicité par opérateur, motif obligatoire en correction.
- `operation_confirmations` : confirmation manuelle unique, avec auteur et date.

## Comptes associés (`lib/ledger/partners.ts`, migration 006)

Un `partnership` relie deux organisations (A crée, B rejoint par un lien à usage unique). Un `partner_movement` indique qui a payé (`a` ou `b`), son statut, et l'opération de caisse de chaque côté (`tx_a`, `tx_b`, types `partner_in` / `partner_out`, sans effet sur le revenu). Solde = confirmé payé par A − confirmé payé par B. `partner_events` garde l'historique. Accès : propriétaire et gérant (`partner.manage`).

## Hors connexion (`lib/offline/`)

- Dexie `pdv360` : `outbox` (charges utiles chiffrées AES-GCM, clé non exportable), `cache` (référentiels), `meta`.
- Identifiants UUIDv7 générés sur l'appareil = clé d'idempotence serveur.
- Déclencheurs : ouverture, retour réseau, retour au premier plan, minuterie 30 s, bouton manuel ; un seul envoi à la fois (`navigator.locks`) et diffusion entre onglets (`BroadcastChannel`).
- Une saisie n'est retirée de l'appareil qu'après acceptation serveur (purge des « synchronisées » après 30 jours).
  Un refus métier devient « À vérifier » : Réessayer (même identifiant, pas de doublon) ou Abandonner (confirmation).
- La déconnexion est bloquée tant que des saisies ne sont pas synchronisées.

## Reçus et vérification

- Instantané v2 (opération, PDV, origine, modèle, signatures) + SHA-256 de l'instantané brut (`snapshot_raw`).
- Jeton public aléatoire 256 bits (`public_token`), QR SVG vers `APP_URL/v/<jeton>`.
- `/v/<jeton>` : authentique · version remplacée (lien vers la plus récente) · opération annulée · introuvable ;
  contrôle d'intégrité ; limitation de débit (30/min/IP, mémoire) ; mention explicite que le QR ne prouve pas le transfert opérateur.
- Reçu provisoire hors ligne : bandeau, pas de QR.

## Arborescence

- `db/migrations/` — 001 cœur · 002 organisations · 003 vérification, références, aide · 004 contenus d'aide
- `lib/tenancy/` — contexte et permissions · `lib/ledger/` — grand livre, requêtes, rapports, reçus, vérification
- `lib/sync/` — traitement serveur des envois · `lib/offline/` — base locale et moteur de synchronisation
- `lib/print/` — ESC/POS · `lib/brand/` — géométrie du logo · `lib/help/` — recherche et assistant
- `app/(app)/` — écrans connectés · `app/v/`, `app/marque/`, `app/invitation/`, `app/login/` — pages publiques
