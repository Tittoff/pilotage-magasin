# Workflow n8n — Import quotidien du fichier .xlsx

Ce dossier contient le workflow n8n qui récupère chaque jour le fichier `.xlsx`
envoyé par votre logiciel de gestion par email et l'intègre dans le dashboard.

## Fonctionnement

1. **Nouvel email** : surveille la boîte Gmail du logiciel de gestion (déclencheur IMAP).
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
6. **Envoi vers le dashboard** : envoie le tout vers `/api/ingest/daily`, sécurisé par un jeton.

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
3. Le workflow apparaît avec 5 blocs en ligne.

### 4. Configurer les 2 éléments à personnaliser

- **Bloc « Nouvel email »** : cliquez dessus → **Credential** → créez un accès IMAP vers le
  **Gmail du logiciel de gestion** (compte différent de celui de l'agenda) :
  - Serveur : `imap.gmail.com`, port `993`, SSL activé.
  - Utilisateur : l'adresse Gmail qui reçoit le fichier.
  - Mot de passe : un **mot de passe d'application** Gmail (à créer sur
    https://myaccount.google.com/apppasswords — ce n'est pas le mot de passe habituel).
- **Bloc « Envoi vers le dashboard »** : remplacez
  `REMPLACER_PAR_VOTRE_JETON_INGEST` (header `x-ingest-token`) par la valeur
  de `INGEST_TOKEN` créée à l'étape 2.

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

- Le workflow marque les emails traités comme « lus » ; un email sans pièce
  jointe `.xlsx` est ignoré.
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
