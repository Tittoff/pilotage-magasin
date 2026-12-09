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
