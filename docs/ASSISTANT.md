# PDV 360 — Centre d'aide et assistant

## Contenus

- Table `help_articles` (articles, FAQ, vidéos, guides PDF), éditée par KSTA GROUP dans `/admin`
  (comptes listés dans `PLATFORM_ADMIN_EMAILS`). Contenus initiaux : migration `004_aide_contenus.sql`
  (`ON CONFLICT DO NOTHING` : une modification faite dans l'administration n'est jamais écrasée).
- Aide contextuelle : bouton « Aide » de chaque écran → `/aide?a=<slug>` ; champ `context` = écran concerné.
- Les articles publiés sont intégrés à la page `/aide`, mise en cache par le service worker : **l'aide fonctionne hors connexion**.

## Assistant (`lib/help/search.ts` → `assistantAnswer`)

Architecture volontairement fermée :

1. La question est normalisée (minuscules, sans accents) et comparée aux articles **publiés et validés** (titre ×6, résumé ×3, corps).
2. La réponse est un **extrait** de l'article le mieux classé, avec le lien vers l'article complet et les articles proches.
3. Sans correspondance suffisante : l'assistant le dit et propose d'ouvrir une demande d'assistance.

Garanties :
- Aucune génération libre : l'assistant ne peut citer que la documentation validée ; il n'invente pas de réponse technique.
- Il s'exécute dans le navigateur, sans accès aux données métier ni aux Server Actions : il **ne peut pas** modifier une
  opération ou un solde, valider ou vérifier un transfert.
- Évolution possible (non activée) : un modèle de langage en génération augmentée restreinte aux mêmes articles, côté serveur,
  sans outil d'écriture, avec citation obligatoire des sources et refus hors corpus.

## Demandes d'assistance

- Formulaire dans `/aide` : la demande passe par la file hors connexion (identifiant client, idempotente) puis `support_tickets`.
- Réponses KSTA GROUP dans `/admin` (onglet Demandes), visibles par le client dans `/aide`.
- WhatsApp : lien `wa.me` si `NEXT_PUBLIC_SUPPORT_WHATSAPP` est défini (numéro au format international sans « + »).
