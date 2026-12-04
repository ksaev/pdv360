# PDV 360 — Impression des reçus

PDV 360 propose trois chemins d'impression. **Aucune compatibilité universelle n'est annoncée** :
chaque modèle d'imprimante doit être validé avec la *Page de test* avant usage en point de vente.

| Mode | Où | Comment | État |
|---|---|---|---|
| `PDF` | Partout | Bouton « PDF » du reçu (export côté navigateur) | Testé (navigateur) |
| `BROWSER_PRINT` | Partout | Bouton « Imprimer » → boîte d'impression du système (imprimantes installées : USB, réseau, Bluetooth appairé) | Testé (aperçu navigateur) |
| `THERMAL_ESCPOS` | Chrome/Edge ordinateur (Web Serial, Web Bluetooth), Chrome Android (Web Bluetooth), application Android (greffon natif) | Bouton « Thermique direct » + réglages (connexion, 58/80 mm, accents, débit) | **Non testé sur imprimante physique** — encodeur couvert par tests unitaires |

## THERMAL_ESCPOS

- Encodeur : `lib/print/escpos.ts` (pur, testé dans `tests/escpos.test.ts`).
  Commandes : `ESC @` (init), `ESC t 2` (PC850, option), `ESC a` (alignement), `ESC E` (gras),
  `GS !` (taille), `GS ( k` (QR modèle 2, correction M), `GS v 0` (logo raster), `GS V 66` (coupe partielle).
- Reçu → octets : `lib/print/receipt-escpos.ts` (même instantané figé que l'affichage, QR de vérification, mention KSTA).
- Transports : `lib/print/transports.ts`
  - **Web Bluetooth** : imprimantes BLE exposant une caractéristique en écriture (services usuels `18f0`, `ff00`, `ffe0`, `e7810a71…`, `49535343…`). Envoi par paquets de 180 octets.
    Les imprimantes **Bluetooth classique (SPP) uniquement** ne sont pas accessibles par Web Bluetooth : utiliser l'impression système ou l'application Android.
  - **Web Serial** : imprimantes USB exposant un port série (ou SPP appairé sous Windows/macOS). Débit réglable (9600 par défaut).
  - **Natif Android** : si l'application Capacitor embarque un greffon exposant `Capacitor.Plugins.ThermalPrinter.write({ data: number[] })`.
    Ce greffon n'est **pas** fourni dans ce dépôt (à développer ou choisir, puis valider).
- Accents : « Sans accents » (translittération ASCII, fonctionne partout) ou « PC850 » (si la table 2 de l'imprimante est PC850).

## Protocole de validation d'un modèle

1. Ouvrir un reçu → ⚙ à côté de « Thermique direct » → choisir connexion et largeur.
2. « Page de test » : vérifier la règle de colonnes (32 en 58 mm, 48 en 80 mm), les accents, le gras, l'alignement à droite, le QR et la coupe.
3. Scanner le QR d'un vrai reçu : il doit ouvrir `/v/<jeton>` (page de vérification).
4. Consigner le résultat ci-dessous (modèle, firmware, connexion, résultat, date, testeur).

| Modèle | Connexion | Papier | Résultat | Date | Testeur |
|---|---|---|---|---|---|
| *(aucun modèle validé à ce jour)* | | | | | |

## Application Android (Capacitor)

`capacitor.config.json` charge l'application déployée (`server.url` à remplacer par le domaine HTTPS de production).
Étapes : `pnpm add -D @capacitor/cli @capacitor/core @capacitor/android`, `npx cap add android`, ajouter le greffon d'impression,
`npx cap sync`, puis générer l'APK depuis Android Studio. L'application hors ligne repose sur le service worker et IndexedDB de la PWA.
