# SION — Intégration Firebase Cloud Messaging (FCM)

## Contenu de cette livraison

- `js/config.js` : configuration Firebase Web et clé publique VAPID.
- `js/firebase.js` : initialisation Firebase, demande d'autorisation, récupération du jeton, activation/désactivation sur l'appareil.
- `js/api.js` : appels RPC Supabase pour enregistrer et désactiver l'appareil.
- `js/app.js` + `index.html` : commandes Notifications dans Paramètres.
- `sw.js` : réception FCM en arrière-plan en conservant le Service Worker PWA existant.
- `supabase/migrations/20261208_fcm_push_devices.sql` : table privée et RPC sécurisées.
- `supabase/functions/send-push/index.ts` : fonction serveur d'envoi FCM HTTP v1, protégée par un secret interne.

## Étape 1 — Déployer la structure Supabase

1. Ouvrir Supabase > SQL Editor.
2. Copier et exécuter intégralement `supabase/migrations/20261208_fcm_push_devices.sql`.
3. Vérifier que la requête se termine par `Success`.

Les identifiants d’installation Firebase (FID) ne sont pas lisibles directement depuis les tables par le navigateur. Ils sont enregistrés via les RPC `register_push_device` et `disable_push_device`.

## Étape 2 — Déployer les fichiers Web

Remplacer les fichiers correspondants dans le dépôt SION par ceux de cette archive, en conservant le reste du dépôt. Vérifier que l'application est servie en HTTPS. Le Service Worker reste `sw.js` à la racine de l'application.

## Étape 3 — Tester l'enregistrement d'un appareil

1. Déployer le nouveau code sur l'hébergement HTTPS.
2. Se connecter à SION avec un compte membre actif.
3. Ouvrir Plus > Paramètres > Notifications.
4. Cliquer sur « Activer les notifications » et accepter la demande du navigateur.
5. Vérifier dans Supabase que la table `member_push_devices` contient une ligne active pour le membre. Ne jamais publier l’identifiant d’installation Firebase.

Sur iPhone/iPad, la PWA doit être ajoutée à l'écran d'accueil et ouverte depuis cette icône. Web Push nécessite iOS/iPadOS 16.4 ou ultérieur et l'autorisation de l'utilisateur.

## Étape 4 — Préparer l'identité serveur Firebase

L'envoi des notifications ne doit jamais être fait depuis le navigateur. Il passe par une Edge Function Supabase.

1. Firebase Console > Paramètres du projet > Comptes de service.
2. Générer une clé privée pour un compte de service dédié à SION.
3. Accorder à ce compte le rôle IAM approprié pour envoyer des messages FCM (Firebase Cloud Messaging API Admin).
4. Ne jamais placer le fichier JSON dans le dépôt GitHub ni le transmettre dans une conversation.
5. Copier les valeurs `project_id`, `client_email` et `private_key` dans un fichier local non versionné, puis les enregistrer comme secrets Supabase.

Créer un secret interne aléatoire distinct pour `SION_INTERNAL_PUSH_KEY`. Ne jamais utiliser la clé `service_role` comme secret interne partagé.

## Étape 5 — Déployer la fonction d'envoi (après configuration des secrets)

Depuis la racine du projet, avec Supabase CLI et le projet lié :

```bash
supabase secrets set FIREBASE_PROJECT_ID=sion-85622 FIREBASE_CLIENT_EMAIL="..." FIREBASE_PRIVATE_KEY="..." SION_INTERNAL_PUSH_KEY="..."
supabase functions deploy send-push --no-verify-jwt
```

La fonction vérifie obligatoirement l'en-tête `x-sion-internal-key`. Elle est destinée aux autres fonctions serveur de SION, jamais à un appel direct depuis le navigateur. Les valeurs `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` sont lues depuis l'environnement Edge Functions Supabase.

Exemple de corps attendu par la fonction (appel serveur-à-serveur uniquement) :

```json
{
  "member_id": "UUID_DU_MEMBRE",
  "title": "Église SION",
  "body": "Vous avez une nouvelle information."
}
```

Éviter de mettre des sujets de prière, données privées ou informations sensibles dans le titre ou le corps visibles sur l'écran verrouillé.

## État et limites de cette livraison

- Le client Web utilise l’API d’enregistrement FID recommandée par Firebase et l’enregistrement des appareils est préparé.
- La table et les RPC Supabase sont fournies mais doivent être exécutées dans le projet.
- La fonction serveur d'envoi est fournie mais ne fonctionnera qu'après ajout des secrets Firebase et déploiement.
- Les notifications ne sont pas encore déclenchées automatiquement par la validation d'un programme musical. Cette orchestration sera reliée au flux métier du module Musique après les tests de base.
- Le client utilise `register()` et `onRegistered()` pour l’enregistrement par identifiant d’installation Firebase (FID), plutôt que l’ancienne API `getToken()`.
- Les notifications en premier plan sont émises sous forme de l'événement navigateur `sion:push`. L'interface peut ensuite afficher un centre de notifications/toast sans exposer le jeton.
