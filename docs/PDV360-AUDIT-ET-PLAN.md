# PDV 360 — by KSTA GROUP
## Rapport d'audit, architecture cible, matrice d'impact et plan par phases

Version 1 — 4 décembre 2026. Document soumis à validation avant toute migration ou modification structurelle.

---

## 1. Rapport d'audit du dépôt existant (`mon-flux`)

### 1.1 Ce qui existe et fonctionne (vérifié)

| Domaine | État actuel | Vérification |
|---|---|---|
| Stack | Next.js 16.5 App Router, React 19.3, TypeScript strict, Tailwind 4, shadcn/ui (style base-nova, Base UI), Better Auth 1.7, PostgreSQL via `pg` (SQL brut), R2 (S3) avec repli `bytea` | `typecheck`, `lint`, `next build` OK |
| Base de données | 16 tables (`db/migrations/001_core.sql`), migrations suivies dans `schema_migrations`, Neon opérationnel | Tables créées sur Neon, `/login` sans erreur |
| Grand livre | Soldes **jamais stockés** : somme de `cash_movements` des transactions validées. Écritures sérialisées par verrou consultatif `pg_advisory_xact_lock` | 18 tests passent (`pnpm test`) |
| Séparation espèces / électronique | Portefeuilles typés (`cash` / électronique par service), mouvements distincts | Testé (dépôt : espèces +(A+F), puce −A) |
| Revenu | Revenu = frais + commission, jamais le montant | Testé |
| Anti-doublon | Clé d'idempotence par saisie (`UNIQUE(user_id, idempotency_key)`) + unicité de la référence opérateur par service | Testé |
| Immuabilité | Triggers : pas de DELETE sur `transactions`, seul passage `validated → voided` (motif obligatoire) ; `receipts`, `cash_movements`, `audit_logs`, `signatures` non modifiables | Testé |
| Journal d'audit | `audit_logs` append-only | Oui |
| Grille tarifaire | Tranches de montant, frais fixes ou en pourcentage (points de base), commission immédiate ou différée | Testé |
| Personnes, dettes, remboursements | Engagements `receivable` / `payable`, remboursements liés | Testé dans le navigateur |
| Signature manuscrite | Facultative, consentement explicite, PNG + SHA-256, jamais automatique | Testé |
| Reçus | Modèles éditables (58/80 mm, A5, A4), instantané JSON figé + SHA-256, nouvelle version = nouveau reçu, l'ancien est conservé ; export PDF (jsPDF) / PNG (html-to-image), impression navigateur | Testé |
| Rapports | Historique filtrable, export PDF (pdf-lib) et Excel (exceljs) | Testé |
| PWA | `manifest.ts`, `sw.js` : cache des ressources statiques uniquement, **aucune donnée financière en cache**, page hors ligne | Oui |
| Fuseau horaire | Africa/Abidjan fixe | Oui |

### 1.2 Ce qui manque par rapport à la mission PDV 360

| Exigence | Écart |
|---|---|
| Multi-organisation / multi-PDV | Le modèle est **mono-utilisateur** (`user_id` partout, inscription fermée après le 1er compte). Aucune notion d'organisation, de point de vente, de rôle. |
| Hors connexion réel | Les saisies passent par des Server Actions : **sans réseau, aucune opération n'est possible**. Pas d'IndexedDB, pas de file d'attente, identifiants générés côté serveur (`newId("tx")`). |
| Terminologie de statut | Statuts actuels : `validated` / `voided`. Manquent : « enregistrée » (locale), « synchronisée », « confirmée manuellement », « vérifiée par opérateur ». |
| Référence opérateur modifiable a posteriori | `external_ref` est une colonne de `transactions`, or le trigger interdit toute modification hors annulation. Il faut une table historisée dédiée. |
| QR code de vérification | Les reçus ont une empreinte SHA-256 mais **pas de jeton public ni de page de vérification**. Pas de statut « remplacé ». |
| Impression thermique directe | Seulement impression navigateur / PDF / PNG. Pas d'ESC/POS, pas de Capacitor. |
| Visite guidée, centre d'aide, tickets, assistant | Inexistants. |
| Identité visuelle | Marque « MON FLUX », icône provisoire. Aucune identité PDV 360. |
| Gestion des appareils / révocation de sessions | Better Auth le permet, aucune interface. |
| Mode sombre | `next-themes` installé, thème sombre non travaillé. |
| Sauvegardes / reprise | Non documentées (Neon offre le PITR, à configurer et documenter). |

### 1.3 Risques identifiés

| # | Risque | Gravité | Recommandation |
|---|---|---|---|
| R1 | **Le dépôt git a pour racine `C:\Users\kouas` (tout le profil Windows)**. Un `git add .` pourrait embarquer `NTUSER.DAT`, `.claude.json`, des clés, d'autres projets. | Critique | Créer un dépôt git dédié dans `mon-flux/` (ou le futur dossier `pdv-360/`) avant tout commit. |
| R2 | Passer du mono-utilisateur au multi-organisation touche **toutes** les requêtes (filtre `user_id`). Une requête oubliée = fuite de données entre entreprises. | Élevée | Migration en une phase dédiée + Row Level Security PostgreSQL en seconde ligne de défense + tests d'isolation systématiques. |
| R3 | Le hors-ligne crée un **risque de double comptage** et de soldes divergents entre appareils. | Élevée | UUID générés localement = clé d'idempotence ; le serveur reste la seule source de vérité des soldes ; aucun solde « définitif » affiché pour une opération non synchronisée. |
| R4 | Conflits financiers (ex. même référence opérateur saisie sur deux appareils hors ligne). | Élevée | Le serveur rejette, l'opération passe en « conflit » visible ; résolution manuelle obligatoire, jamais silencieuse. |
| R5 | Impression ESC/POS : la compatibilité dépend du modèle d'imprimante. | Moyenne | Je ne peux pas tester d'imprimante physique : tests à réaliser par vous sur vos modèles ; liste de compatibilité publiée uniquement pour les modèles testés. |
| R6 | Données sensibles en IndexedDB sur un téléphone partagé. | Moyenne | Chiffrement AES-GCM (WebCrypto) de la file locale avec clé non extractible, purge à la déconnexion **après** confirmation que tout est synchronisé. |
| R7 | Le module « caisse personnelle » de MON FLUX (dettes personnelles) n'a pas sa place tel quel dans un produit commercial. | Faible | Le conserver comme module « Avances et remboursements » + « Dépenses », rattaché au PDV. |

---

## 2. Architecture technique proposée

### 2.1 Choix technologiques — ce que je garde, ce que j'ajoute, ce que je déconseille

| Technologie demandée | Décision | Justification |
|---|---|---|
| Next.js App Router, TS strict, Tailwind, shadcn/ui, Better Auth, Neon, R2 | **Conservés** | Déjà en place et testés. |
| **Prisma** | **Déconseillé (je propose de ne pas l'ajouter)** | Le cœur financier repose sur des mécanismes que Prisma ne gère pas ou mal : triggers d'immuabilité, verrous consultatifs, index uniques partiels, transactions SQL explicites, RLS. Le code SQL actuel est testé (18 tests). Le remplacer = réécrire le grand livre sans gain de fiabilité. Alternative : types TypeScript générés depuis le schéma (`kysely-codegen` ou équivalent) si vous voulez un typage fort des requêtes. **Décision à valider.** |
| Dexie.js (IndexedDB) | **Ajouté** | File d'attente persistante, cache de lecture des référentiels (opérateurs, grilles, modèles de reçu). |
| Capacitor | **Ajouté en phase dédiée** | Coquille Android + plugin Bluetooth ESC/POS. L'application web reste la base unique. |
| `qrcode` (génération QR) | Ajouté | Léger, sans dépendance native. |
| Better Auth plugin `organization` | **Ajouté** | Organisations, membres, rôles, invitations — déjà fourni par Better Auth, évite de réinventer. |

### 2.2 Découpage modulaire cible

```
app/                      Interface (routes, pages, layouts)
  (app)/express           PDV Express (prioritaire mobile)
  (app)/...               tableau de bord, caisses, opérateurs, rapports, aide…
  (admin)/                Administration KSTA GROUP (contenus d'aide, organisations)
  v/[token]               Page publique de vérification de reçu (HTTPS)
  api/sync                API de synchronisation (push / pull)
lib/
  domain/                 Logique métier pure (montants, tarifs, mouvements) — aucune E/S
  ledger/                 Grand livre (écritures, soldes, annulations) — SQL transactionnel
  tenancy/                Contexte organisation / PDV / rôle, garde d'accès
  sync/                   Protocole de synchronisation (serveur) + client Dexie
  receipts/               Instantanés, versions, jetons QR, rendu
  print/                  Moteur d'impression : PDF | BROWSER_PRINT | THERMAL_ESCPOS
  operators/              Catalogue opérateurs, couleurs, grilles
  help/                   Centre d'aide, tickets, (assistant)
db/migrations/            SQL versionné
native/                   Projet Capacitor (Android)
public/brand/             Identité PDV 360
```

### 2.3 Modèle multi-organisation

- `organization` (Better Auth) → `point_of_sale` → `wallets` (caisse physique, puces par opérateur).
- Toutes les tables métier reçoivent `organization_id` + `pos_id` ; `user_id` devient « auteur ».
- Rôles proposés : **propriétaire**, **gérant**, **agent**, **lecture seule**. Matrice de permissions côté serveur (jamais seulement dans l'interface).
- **Row Level Security** PostgreSQL : chaque connexion positionne `app.org_id` ; une politique RLS bloque toute ligne d'une autre organisation même si une requête oublie le filtre.
- Les données MON FLUX existantes sont migrées dans une première organisation (aucune suppression).

### 2.4 Hors connexion et synchronisation

```
Saisie (PDV Express)
  → UUID v7 généré sur l'appareil (= clé d'idempotence)
  → enregistrement Dexie chiffré, statut « Enregistrée (en attente) »
  → reçu PROVISOIRE (mention « non synchronisé », pas de QR définitif)
  → file d'attente persistante
Déclencheurs : ouverture, retour réseau (online), retour au premier plan (visibilitychange), bouton « Synchroniser »
  → POST /api/sync/push (lots, ordre conservé)
  → serveur : même transaction SQL + verrou + idempotence qu'aujourd'hui
       • nouveau → « Synchronisée », reçu définitif + jeton QR renvoyé
       • déjà reçu (même UUID) → renvoie le résultat existant, aucun doublon
       • conflit (référence opérateur déjà utilisée, PDV clôturé, droit insuffisant) → « Conflit », message explicite, résolution manuelle
  → l'opération locale n'est retirée de la file **qu'après** accusé serveur
GET /api/sync/pull?since=curseur → référentiels, opérations des autres appareils, soldes calculés par le serveur
```

Indicateur permanent (barre supérieure mobile) : en ligne / hors ligne, nombre en attente, dernière synchronisation, échecs.
Background Sync du navigateur utilisé seulement en bonus, jamais comme seul mécanisme.

### 2.5 Statuts d'une opération

| Statut | Signification | Qui le pose |
|---|---|---|
| Enregistrée | Saisie, éventuellement encore locale | Appareil |
| Synchronisée | Reçue et inscrite au grand livre serveur | Serveur |
| Confirmée manuellement | Un utilisateur habilité a vérifié sur son relevé opérateur | Gérant / propriétaire, journalisé |
| Vérifiée par opérateur | **Non disponible** tant qu'aucune intégration officielle n'existe | — |
| Annulée | Contre-passation avec motif (existant) | Habilité, journalisé |
| En conflit | Rejet serveur nécessitant une action | Serveur |

### 2.6 Référence opérateur a posteriori

Nouvelle table append-only `operator_references (transaction_id, reference, set_by, set_at, previous)`. La référence affichée = dernière entrée. Les montants ne sont jamais touchés (la transaction reste immuable). Unicité par service conservée.

### 2.7 Reçus et QR

- Chaque reçu : `public_token` (128 bits aléatoires, base64url), `version`, `sha256` de l'instantané, `replaced_by`.
- QR → `https://<domaine>/v/<token>`. Page publique sans connexion affichant : authentique / annulé / remplacé (lien vers la version courante) / introuvable, avec montant, opérateur, date, PDV — **et la mention explicite** : « Ce QR code prouve que ce reçu correspond à un enregistrement PDV 360. Il ne prouve pas l'exécution du transfert par l'opérateur. »
- Reçu hors ligne : marqué PROVISOIRE, QR définitif seulement après synchronisation.
- Limitation de débit sur `/v/*` contre l'énumération.

### 2.8 Moteur d'impression

Interface unique `print(receipt, { mode, format })` :
- `PDF` : existant (jsPDF) → partage (Web Share API sur mobile).
- `BROWSER_PRINT` : existant (`@page` dimensionné) → imprimantes installées sur le système (USB, réseau, Bluetooth exposées par l'OS).
- `THERMAL_ESCPOS` : nouveau, uniquement dans l'app Android Capacitor ; génération des commandes ESC/POS (texte, gras, QR natif `GS ( k`, logo raster 1 bit) en TypeScript, envoi via plugin Bluetooth.

---

## 3. Identité visuelle (Partie 1) — orientation proposée

Référence éditeur analysée : logo KSTA GROUP (`Downloads/KSTA GROUP/`) — bleu nuit `#0B2350`, or `#E8B21A`, géométrie à angles vifs, triangle « A » avec triangle intérieur or.

Concept proposé pour le symbole PDV 360 : **un anneau ouvert construit sur une grille géométrique (360° = maîtrise complète)**, dont l'ouverture est fermée par un petit segment or — le « point de contrôle ». La coupe à angle vif des extrémités de l'anneau reprend le langage des coupes biseautées du K de KSTA (filiation discrète). Lisible à 16 px (favicon), sans billet, pièce, bouclier ni flèche.

Livrables : tous ceux listés en 1.5, en SVG construit à la main (coordonnées exactes), PNG générés à partir des SVG, PDF vectoriel, plus une page `/marque` de présentation (charte). Je présenterai 2 ou 3 variantes du symbole avant de décliner.

Note : la palette PDV 360 demandée (`#0B1F44`) est très proche du bleu KSTA (`#0B2350`) — c'est cohérent avec la filiation ; l'or `#C9A34A` est plus discret que l'or KSTA, ce qui distingue bien le produit de la marque mère.

---

## 4. Matrice d'impact

| Changement | Fichiers / zones touchés | Données existantes | Risque de régression | Réversible |
|---|---|---|---|---|
| Identité PDV 360 (logo, couleurs, renommage) | `public/brand/`, `app/manifest.ts`, `globals.css`, nav, reçus par défaut | Aucune modification | Faible | Oui |
| Création dépôt git dédié | Racine du projet | Aucune | Nul | Oui |
| Multi-organisation + rôles + RLS | **Toutes** les tables, toutes les requêtes `lib/ledger/*`, actions, auth | Migrées vers une organisation par défaut, aucune suppression | **Élevé** | Via sauvegarde Neon (branche) |
| Statuts étendus + confirmation manuelle | `transactions` (colonnes ajoutées), trigger de garde ajusté | Opérations existantes → « Synchronisée » | Moyen | Oui (colonnes additives) |
| Références opérateur historisées | Nouvelle table, `recordOperation`, reçus | `external_ref` existants recopiés comme 1re entrée | Moyen | Oui |
| QR + page de vérification | `receipts` (colonnes ajoutées), nouvelle route `/v/[token]` | Jetons générés pour les reçus existants | Faible | Oui |
| Hors ligne (Dexie, API sync) | Nouveau `lib/sync`, PDV Express réécrit côté client, `sw.js` | Aucune | Moyen (nouveau chemin d'écriture) | Oui (l'ancien chemin reste) |
| Impression ESC/POS + Capacitor | Nouveau `native/`, `lib/print` | Aucune | Faible côté web | Oui |
| Visite guidée, aide, tickets, admin KSTA | Nouvelles routes et tables | Aucune | Faible | Oui |
| Prisma (si vous l'imposez) | Toute la couche données | — | **Très élevé** | Difficile |

---

## 5. Plan de développement par phases

Chaque phase se termine par : typecheck, lint, build, tests automatisés, vérification dans le navigateur (desktop, tablette, mobile), et un court compte rendu. Les phases marquées ⚠ nécessitent votre validation explicite avant exécution (migration ou changement structurel).

| Phase | Contenu | Validation requise |
|---|---|---|
| **0. Sécurisation** | Dépôt git dédié au projet ; branche Neon de sauvegarde avant toute migration ; procédure de sauvegarde/restauration documentée | Oui (création du dépôt) |
| **1. Identité PDV 360** | Variantes du symbole → choix → logo complet, déclinaisons, favicon, icônes PWA, version reçu, signature « by KSTA GROUP », page charte `/marque`, design system (tokens couleurs clair/sombre, typographies, composants) ; renommage MON FLUX → PDV 360 dans l'interface | Choix du symbole |
| **2. Multi-organisation** ⚠ | Plugin organization de Better Auth, tables `point_of_sale`, `organization_id`/`pos_id` partout, rôles et permissions, RLS, migration des données existantes, tests d'isolation | **Oui** |
| **3. Statuts, références, QR** ⚠ | Statuts étendus, confirmation manuelle, table `operator_references`, jetons publics, page `/v/[token]`, versions de reçus « remplacé » | **Oui** |
| **4. PDV Express + hors ligne** | Écran PDV Express mobile-first, Dexie chiffré, file persistante, API `push`/`pull`, indicateur de synchro, gestion des conflits, reçus provisoires ; tests : coupure réseau, fermeture/réouverture, doublons, conflits | Non (additif) |
| **5. Modules métier complétés** | Opérateurs (dont Moov), dépenses, commissions (tableau de suivi), caisses par PDV, utilisateurs, appareils et révocation de sessions, rapports par PDV, mode sombre | Non |
| **6. Impression** | Moteur unifié PDF / navigateur ; projet Capacitor Android + ESC/POS 58/80 mm ; **tests sur vos imprimantes physiques** | Choix du plugin Bluetooth |
| **7. Visite guidée + assistance** | Visite interactive (données fictives isolées, hors ligne), centre d'aide (FAQ, articles, recherche), tickets hors ligne, WhatsApp configurable, administration KSTA des contenus ; architecture de l'assistant IA (réponses limitées à la documentation validée, aucun accès en écriture) | Choix du fournisseur IA (phase ultérieure) |
| **8. Recette et livraison** | Rapport de tests complet, documentation utilisateur et technique, guide de déploiement | — |

Ordre proposé : 0 → 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8. Les phases 1 et 4 apportent le plus de valeur visible ; la phase 2 doit précéder la 4 pour que le protocole de synchronisation intègre dès le départ l'organisation et le PDV.

---

## 6. Ce que je ne peux pas faire ou garantir seul

- Tester des imprimantes thermiques physiques et un vrai téléphone Android : je fournis le code et un protocole de test, vous exécutez les essais sur vos appareils.
- « Vérifiée par opérateur » : impossible sans accord et API officiels d'Orange, MTN, Moov ou Wave.
- Tutoriels vidéo : je prépare les scripts et l'emplacement dans le centre d'aide ; l'enregistrement des vidéos reste à faire.
- Utiliser les logos des opérateurs : je n'utilise que leurs **couleurs d'identification** et leur nom en texte, sans suggérer d'affiliation.
