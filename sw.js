importScripts("https://www.gstatic.com/firebasejs/13.4.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging-compat.js");

var VERSION = "sion-v131-offline-fallback";

firebase.initializeApp({
  apiKey: "AIzaSyASOjIA1NClVSjYQEL-evHBTaccpz6tRSE",
  authDomain: "sion-85622.firebaseapp.com",
  projectId: "sion-85622",
  storageBucket: "sion-85622.firebasestorage.app",
  messagingSenderId: "263128736021",
  appId: "1:263128736021:web:f58a5d77327f12ec46c91c",
  measurementId: "G-ZDMC17Q6CK"
});

var messaging = firebase.messaging();
messaging.onBackgroundMessage(function (payload) {
  // Les messages contenant notification sont affichés automatiquement par FCM.
  // Pour les messages data-only, on affiche une notification générique et sûre.
  if (payload && payload.notification) { return; }
  var data = (payload && payload.data) || {};
  var titre = data.title || "Église SION";
  var options = {
    body: data.body || "Vous avez une nouvelle information.",
    icon: "icons/icon-192.png",
    badge: "icons/icon-192.png",
    data: { url: data.url || "./" },
    tag: data.tag || "sion-notification"
  };
  return self.registration.showNotification(titre, options);
});

var FICHIERS = [
  "./",
  "index.html",
  "manifest.json",
  "css/style.css",
  "css/redesign.css",
  "css/mediatheque.css",
  "css/temoignages.css",
  "css/rendez-vous-pastoraux.css",
  "css/comptabilite.css",
  "css/tableaux-departements.css",
  "css/actualites.css",
  "js/config.js",
  "js/firebase.js",
  "js/supabase.js",
  "js/api.js",
  "js/offline.js",
  "js/offline-store.js",
  "js/photo.js",
  "js/app.js",
  "js/actualites.js",
  "js/departements.js",
  "js/taches-personnelles.js",
  "js/pointage-general.js",
  "js/music-notifications.js",
  "js/music-module.js",
  "js/mediatheque.js",
  "js/temoignages.js",
  "js/rendez-vous-pastoraux.js",
  "js/comptabilite.js",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/logo.webp"
];

self.addEventListener("install", function (e) {
  e.waitUntil(
    caches.open(VERSION).then(function (cache) {
      return Promise.all(
        FICHIERS.map(function (f) {
          return cache.add(f).catch(function () {});
        })
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (noms) {
      return Promise.all(
        noms
          .filter(function (n) { return n.indexOf("sion-") === 0 && n !== VERSION; })
          .map(function (n) { return caches.delete(n); })
      );
    })
  );
  self.clients.claim();
});

self.addEventListener("notificationclick", function (event) {
  var notificationData = event.notification && event.notification.data || {};
  // Les notifications FCM d'arrière-plan utilisent fcmOptions.link ;
  // ce gestionnaire ne traite que les notifications créées par la page SION.
  var targetUrl = notificationData.url;
  if (!targetUrl) return;

  event.notification.close();
  var target = new URL(targetUrl, self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (clients) {
      for (var i = 0; i < clients.length; i++) {
        var client = clients[i];
        if (new URL(client.url).origin === self.location.origin) {
          return client.navigate(target).then(function () { return client.focus(); });
        }
      }
      return self.clients.openWindow(target);
    })
  );
});

self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET") return;
  var url = new URL(e.request.url);
  if (url.origin !== location.origin) return;

  // Les navigations HTML restent réseau d'abord pour récupérer rapidement
  // la dernière version. Les ressources statiques déjà précachées sont cache-first :
  // cela évite d'attendre le réseau à chaque ouverture sur mobile.
  if (e.request.mode === "navigate") {
    e.respondWith(
      fetch(e.request, { cache: "no-cache" })
        .then(function (reponse) {
          var copie = reponse.clone();
          caches.open(VERSION).then(function (cache) { cache.put(e.request, copie); });
          return reponse;
        })
        .catch(function () { return caches.match(e.request, { ignoreSearch: true }); })
    );
    return;
  }

  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(function (enCache) {
      if (enCache) { return enCache; }
      return fetch(e.request).then(function (reponse) {
        if (reponse && reponse.ok) {
          var copie = reponse.clone();
          caches.open(VERSION).then(function (cache) { cache.put(e.request, copie); });
        }
        return reponse;
      });
    })
  );
});
