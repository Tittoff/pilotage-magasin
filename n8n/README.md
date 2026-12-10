# Workflow n8n — Import quotidien du fichier .xlsx

Ce dossier contient le workflow n8n qui récupère chaque jour le fichier `.xlsx`
envoyé par votre logiciel de gestion par email et l'intègre dans le dashboard.

## Fonctionnement

1. **Nouvel email** : surveille la boîte mail (déclencheur IMAP, à chaque nouvel email).
2. **Selection piece jointe xlsx** : garde uniquement la pièce jointe `.xlsx`.
3. **Lecture xlsx** : lit le tableau (la première ligne sert d'en-têtes de colonnes).
4. **Formatage pour le dashboard** : détecte la date (colonne contenant « date » ou « jour »,
   formats JJ/MM/AAAA ou AAAA-MM-JJ) et prépare les données.
5. **Envoi vers le dashboard** : envoie le tout vers `/api/ingest/daily`, sécurisé par un jeton.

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

- **Bloc « Nouvel email »** : cliquez dessus → **Credential** → créez un accès IMAP :
  - Gmail : serveur `imap.gmail.com`, port 993, SSL, utilisateur = votre adresse,
    mot de passe = un **mot de passe d'application** (créé sur
    https://myaccount.google.com/apppasswords, pas votre mot de passe habituel).
  - Autre messagerie : demandez le serveur IMAP à votre hébergeur.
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

- Le workflow marque les emails traités comme « lus » ; seul le premier email
  non lu contenant un `.xlsx` déclenche l'envoi.
- Si le logiciel renvoie plusieurs fichiers (ventes + stock), dupliquez le
  workflow et adaptez le bloc « Formatage » pour distinguer les deux
  (champ `source`).
- L'affichage dans le dashboard (indicateurs du jour, graphique) est ajouté
  dans une étape suivante, une fois la structure des colonnes connue.
