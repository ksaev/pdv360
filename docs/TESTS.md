# PDV 360 — Rapport de tests (04/12/2026)

## Automatisés — `pnpm test` : 33/33 réussis

PostgreSQL embarqué (PGlite) avec toutes les migrations.

- Grand livre (19) : calculs dépôt/retrait, frais et commissions, grille tarifaire, soldes insuffisants, idempotence,
  unicité des références, séparation PDV / gestion, dépenses du PDV, engagements et remboursements, annulation,
  immuabilité des reçus, cohérence globale des soldes.
- PDV 360 (14) : isolation entre deux organisations (lecture, écriture, références, confirmation, reçus, annulation) ;
  soldes séparés par PDV ; référence opérateur (ajout, unicité, motif, historique, montants inchangés, ajout seul) ;
  confirmation manuelle (unique, refusée si annulée) ; vérification QR (authentique, remplacé, annulé, introuvable,
  intégrité) ; synchronisation (renvoi sans doublon, conflits solde / PDV / rôle / type, tickets idempotents) ;
  matrice des rôles ; ESC/POS (translittération, découpage, QR `GS ( k`, raster `GS v 0`, coupe, reçu complet).

## Contrôles statiques

`tsc --noEmit` : 0 erreur · `eslint` : 0 problème · `next build` : réussi (36 routes).

## Vérification dans le navigateur

Build de production sur une base PGlite jetable (la base Neon n'a reçu aucune donnée de test) :

- Inscription → entreprise et PDV créés sous le nom saisi ; visite guidée lancée automatiquement.
- Soldes d'ouverture (caisse, puce) → dépôt PDV Express → reçu définitif avec QR → `/v/<jeton>` « Reçu authentique ».
- Détail d'opération : statuts, auteur, PDV, origine, référence opérateur, confirmation, versions de reçus.
- 17 écrans connectés rendus sans erreur ; pages publiques (`/v`, `/marque`, `/invitation`) accessibles sans session ;
  `/api/sync/pull` sans session → 401 JSON.
- Mobile (375 px) + thème sombre : barre inférieure avec PDV Express au centre.
- Hors connexion : serveur arrêté → `/express` s'ouvre depuis le service worker avec l'indicateur « Hors connexion ».

## Non testé

- **Imprimantes thermiques physiques** (Bluetooth, USB, Android) : aucun modèle validé — voir `docs/IMPRESSION.md`.
- Parcours complet d'invitation à deux comptes dans le navigateur (logique serveur relue, non exécutée de bout en bout).
- Saisie hors connexion puis resynchronisation dans le navigateur réel (logique couverte par les tests serveur ; moteur client non testé automatiquement).
- Application Android (Capacitor) : configuration fournie, non construite.
