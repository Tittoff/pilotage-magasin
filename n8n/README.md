# Workflow n8n — Import quotidien du fichier .xlsx

Ce dossier contient le workflow n8n qui récupère chaque jour le fichier `.xlsx`
envoyé par votre logiciel de gestion par email et l'intègre dans le dashboard.

## Fonctionnement

1. **Nouvel email** : surveille le dossier Gmail **« TRAITES-AUTO »** de la boîte du
   logiciel de gestion (déclencheur IMAP) et **marque lu** chaque email reçu
   (`postProcessAction: read`) — seuls les emails du dossier sont donc marqués lus,
   jamais vos emails personnels.
2. **Sujet contient CA par articles ?** : n'exécute la suite que si l'objet de l'email
   contient « CA par articles » — les autres emails (factures, notifications...) sont ignorés,
   ce qui permet d'ajouter d'autres workflows avec des objets différents.
3. **Selection piece jointe xlsx** : garde uniquement la pièce jointe `.xlsx` et retient
   la date de l'email et le nom du fichier.
4. **Lecture xlsx** : lit la feuille **« Synthèse »** du classeur avec les en-têtes en
   **ligne 4** (`Famille d'articles`, `Détail`, `Quantité`, `Montant HT`, `Montant TVA`,
   `Montant TTC`).
5. **Formatage pour le dashboard** : lit les totaux (HT, TVA, TTC) sur la ligne
   **« Chiffre d'affaires total »** du fichier et la quantité sur les seules lignes
   « Ventes ... », ce qui évite de compter plusieurs fois les mêmes montants. Il lit aussi la
   période directement dans **l'objet de l'email** (« CA par articles du JJ/MM/AAAA au
   JJ/MM/AAAA du magasin : ... »). Le mail arrive entre 4 h et 5 h du matin et la 2ᵉ date
   correspond au jour d'envoi : la **1ʳᵉ date (la veille)** sert donc de date d'enregistrement.
   Repli si l'objet ne contient pas de dates (email transféré, objet modifié...) : la période
   est recherchée **dans le contenu du fichier** (ligne de titre « Chiffre d'affaires par
   articles du JJ/MM/AAAA au JJ/MM/AAAA »), puis dans le nom du fichier, la colonne
   « date »/« jour » du tableau, puis la date de réception. L'objet de l'email et le nom du
   fichier sont aussi enregistrés dans le payload pour faciliter les diagnostics.
6. **A ingérer ?** : si le mail est ignoré (CA d'un dimanche ou d'un lundi), la branche
   s'arrête là (le déclencheur l'a déjà marqué lu) ; sinon il continue vers l'envoi.
7. **Envoi vers le dashboard** : envoie le tout vers `/api/ingest/daily`, sécurisé par un jeton.

Le magasin étant fermé le **dimanche et le lundi**, les mails dont le CA porte sur un
dimanche ou un lundi sont **ignorés** (rien n'est enregistré) : en arrivant le mardi,
le dashboard affiche donc le CA du samedi.

## Branche « Suivi tiers-payants »

Le même déclencheur alimente une seconde branche pour les emails dont l'objet contient
« **Suivi tiers-payants** » :

1. **Sujet contient Suivi tiers-payants ?** : aiguille les emails vers cette branche.
2. **Selection piece jointe xlsx TP / Lecture xlsx TP** : extrait le fichier `.xlsx`.
3. **Formatage tiers-payants** : lit le tableau **« Tiers-payants en attente »**
   (date d'impression, puis chaque ligne de paiement : date, assuré, reste à payer,
   n° de facture) et ignore les lignes « Total ... ».
4. **Envoi vers le dashboard (tiers-payants)** : envoie l'instantané vers
   `/api/ingest/tiers-payants` (table D1 `tiers_payants`).

Le dashboard affiche ensuite un panneau **« Tiers-payants à relancer »** sur l'accueil :
les paiements en attente de **plus de 10 jours** (nom, date, montant, nombre de jours),
avec le total en attente toutes durées.

Le dashboard calcule ensuite automatiquement :

- **Chiffre d'affaires** : somme des Montants TTC de la veille (ou du jour le plus récent importé) ;
- **Cumul mois** : somme des Montants TTC de tous les jours du mois en cours ;
- **Mails à traiter** : via l'API Gmail du compte Google connecté au dashboard (compte distinct) ;
- **Prochains RDV** : via l'agenda Google déjà connecté.

## Installation pas à pas

### 1. Créer la table dans la base du dashboard (une seule fois)

Dans le dossier du projet :

```
npx.cmd wrangler d1 migrations apply pilotage-magasin-db --remote
```

### 2. Créer le jeton d'ingestion sur Cloudflare (une seule fois)

1. Générez une chaîne secrète dans PowerShell :

   ```
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

2. Sur https://dash.cloudflare.com → **Workers et Pages** → **dashboard** →
   **Paramètres** → **Variables et secrets** → **Ajouter** :
   - Nom : `INGEST_TOKEN`
   - Type : Secret
   - Valeur : la chaîne générée ci-dessus.
3. Conservez cette valeur, elle servira aussi dans n8n (étape 4).

### 3. Importer le workflow dans n8n

1. Ouvrez n8n → menu **⋮** (ou **Workflows**) → **Import from file**.
2. Sélectionnez `pilotage-magasin-daily.json` (ce dossier).
3. Le workflow apparaît avec 12 blocs (branche CA en haut, branche
   « Suivi tiers-payants » en dessous).

### 3 bis. Créer le libellé Gmail « TRAITES-AUTO » (une seule fois)

1. Dans le **Gmail du logiciel de gestion** (celui connecté à n8n), créez un
   libellé nommé exactement **`TRAITES-AUTO`** (sans accent) :
   Paramètres ⚙ → Voir tous les paramètres → Libellés → **Créer un libellé**.
2. Créez un **filtre** qui range dans ce libellé tous les emails automatiques du
   logiciel : recherche
   `from:(lavueestbelle31@gmail.com OR monpartenairesante@livebyoptimum.com)`
   → **Créer un filtre** → cochez **« Appliquer le libellé »** → `TRAITES-AUTO`
   (laissez les emails dans la boîte de réception, ne cochez surtout pas
   « Marquer comme lu » dans le filtre : c'est n8n qui s'en charge).
3. Les prochains emails du logiciel arriveront donc dans ce dossier, et n8n ne
   touchera qu'à eux.

### 4. Configurer les 2 éléments à personnaliser

- **Bloc « Nouvel email »** : cliquez dessus → **Credential** → créez un accès IMAP vers le
  **Gmail du logiciel de gestion** (compte différent de celui de l'agenda) :
  - Serveur : `imap.gmail.com`, port `993`, SSL activé.
  - Utilisateur : l'adresse Gmail qui reçoit le fichier.
  - Mot de passe : un **mot de passe d'application** Gmail (à créer sur
    https://myaccount.google.com/apppasswords — ce n'est pas le mot de passe habituel).
- **Blocs d'envoi vers le dashboard** : remplacez
  `REMPLACER_PAR_VOTRE_JETON_INGEST` (header `x-ingest-token`) par la valeur
  de `INGEST_TOKEN` créée à l'étape 2, dans les 2 blocs :
  « Envoi vers le dashboard » et « Envoi vers le dashboard (tiers-payants) ».
- **Bloc « Nouvel email » (Mailbox)** : vérifiez que le champ **Mailbox** vaut bien
  `TRAITES-AUTO` (et plus `INBOX`), avec **Action = Mark as Read**.

### 5. Activer et tester

1. Enregistrez le workflow et activez le bouton **Active** (en haut à droite).
2. Test immédiat : renvoyez-vous un email contenant un fichier `.xlsx` (le même
   format que celui du logiciel), ou utilisez le bouton **Execute workflow**.
3. Vérifiez la réception dans le navigateur :

   ```
   https://dashboard.acdcoptique.workers.dev/api/metrics
   ```

   Vous devez voir la date du jour et les lignes du fichier.

## Notes

- **Marquage « lu » par n8n (sans OAuth)** : le déclencheur IMAP surveille le dossier
  Gmail **`TRAITES-AUTO`** (rempli par un filtre Gmail) et marque **lu** chaque email
  qu'il y reçoit (`postProcessAction: read`). Comme un libellé Gmail apparaît comme un
  dossier IMAP, n8n ne voit et ne marque lu **que les emails du logiciel** ; vos emails
  personnels de la boîte de réception ne sont jamais touchés et restent comptés dans la
  carte « Mails à traiter ». Aucune connexion Google supplémentaire n'est nécessaire :
  le mot de passe d'application IMAP existant suffit. Endpoint `/api/ingest/mail-mark-read`
  supprimé du dashboard (il n'est plus appelé).
- **Nouveaux types d'emails automatiques** : pour ajouter une future automatisation,
  complétez le filtre Gmail (ou créez un second filtre vers `TRAITES-AUTO`) puis ajoutez
  une branche « Sujet contient ... ? » au workflow.
- Un email sans pièce jointe `.xlsx` est ignoré.
- **Date des ventes** : confirmé — la 2ᵉ date de l'objet est le jour d'envoi,
  la 1ʳᵉ est le jour des ventes (la veille). À vérifier avec un vrai fichier :
  si les montants du tableau représentent le **cumul de toute la période**
  (et non le dernier jour seul), prévenez-le — le calcul du cumul mensuel
  devra être ajusté pour éviter les doublons entre périodes qui se chevauchent.
- **Mails à traiter** : la carte compte les emails non lus de la boîte du
  compte Google connecté au dashboard. Cela nécessite :
  1. d'activer l'API Gmail dans la Console Google Cloud (API et services →
     Bibliothèque → rechercher « Gmail API » → Activer) ;
  2. de **relancer la connexion** sur
     `https://dashboard.acdcoptique.workers.dev/api/google/connect`
     pour accorder la nouvelle autorisation de lecture Gmail.
- L'affichage des cartes (chiffre d'affaires veille, mails à traiter,
  prochains RDV, cumul du mois) est déjà intégré au dashboard ; les données
  apparaissent dès le premier import réussi.
