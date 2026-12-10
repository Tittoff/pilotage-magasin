PILOTAGE MAGASIN — INTÉGRATION GOOGLE CALENDAR (PARTIE SERVEUR)

IMPORTANT
- Ne partage jamais secrets/google-oauth.json ni secrets/google-token.json.
- Cette archive ajoute uniquement les routes serveur Google. Elle ne remplace pas app/page.tsx.
- Le serveur Next.js doit tourner sur le mini-PC.

1) Dans C:\Dashboard-Magasin\dashboard, crée les dossiers manquants :
   lib
   app\api\google\connect
   app\api\google\callback
   app\api\google\status
   app\api\google\calendars
   app\api\google\events
   app\api\google\events\[eventId]

2) Copie les fichiers de l'archive en conservant exactement leur emplacement :
   lib\google-calendar.ts
   app\api\google\connect\route.ts
   app\api\google\callback\route.ts
   app\api\google\status\route.ts
   app\api\google\calendars\route.ts
   app\api\google\events\route.ts
   app\api\google\events\[eventId]\route.ts

3) Vérifie que le fichier .gitignore contient cette ligne :
   secrets/
   (Ne supprime pas les autres lignes.)

4) Vérifie que le fichier secrets\google-oauth.json existe toujours.
   Le fichier secrets\google-token.json sera créé automatiquement après la première connexion.

5) Dans l'invite de commandes :
   cd /d C:\Dashboard-Magasin\dashboard
   npm run dev -- --hostname 0.0.0.0

6) Depuis le navigateur du MINI-PC (pas un autre ordinateur), ouvre :
   http://localhost:3000/api/google/connect
   Connecte le compte Google qui possède les agendas et accepte les autorisations.
   Google peut afficher un avertissement « application non vérifiée » : en mode test,
   utilise « Paramètres avancés » puis « Accéder à PILOTAGE MAGASIN » si cette option est proposée.

7) Après le retour au dashboard, vérifie dans un nouvel onglet :
   http://localhost:3000/api/google/status
   Le résultat attendu est : {"connected":true}

8) Teste ensuite :
   http://localhost:3000/api/google/calendars
   Tu dois voir une liste d'agendas avec leurs couleurs.

Cette première étape prépare les fonctions serveur. L'affichage interactif dans la page
Agenda sera ajouté séparément après validation de la connexion.

PROTEGER LE DASHBOARD PAR IDENTIFIANT ET MOT DE PASSE (acces internet)

Le dashboard est protege par une authentification "basic" (petite fenetre du navigateur
demandant un identifiant et un mot de passe). Les identifiants sont des secrets Cloudflare.

1) Choisis un identifiant et un mot de passe (lettres et chiffres, sans accents).

2) Dans PowerShell, depuis C:\Dashboard-Magasin\dashboard-cloudflare :

   npx wrangler secret put DASHBOARD_USERNAME
   (colle ton identifiant puis Entree)

   npx wrangler secret put DASHBOARD_PASSWORD
   (colle ton mot de passe puis Entree)

   (Equivalent possible : tableau de bord Cloudflare > Workers & Pages > dashboard >
    Settings > Variables and Secrets > Add > type Secret.)

3) Redeploie si besoin : npm run deploy

4) Ouvre https://dashboard.acdcoptique.workers.dev : le navigateur demande l'identifiant
   et le mot de passe. Tant que le navigateur est ouvert, il ne redemande pas les identifiants.

Notes :
- Le workflow n8n continue de fonctionner sans identifiants : l'adresse /api/ingest/daily
  est exclue et protegee par son propre jeton (INGEST_TOKEN).
- Pour tester en local, ajoute DASHBOARD_USERNAME et DASHBOARD_PASSWORD dans .dev.vars.
- Pour changer le mot de passe : relance simplement npx wrangler secret put DASHBOARD_PASSWORD.
