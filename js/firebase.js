(function () {
  "use strict";

  var cfg = window.SION_CONFIG || {};
  var firebaseConfig = cfg.FIREBASE;
  var vapidKey = cfg.FIREBASE_VAPID_KEY;
  var modulesPromise = null;
  var messaging = null;
  var messagingSdk = null;
  var waiters = [];
  var ecouteurInstalle = false;
  var activationExpliciteEnCours = false;

  function stockerFid(fid) {
    try { window.localStorage.setItem("sion_fcm_fid", fid); } catch (_e) {}
  }

  function lireFid() {
    try { return window.localStorage.getItem("sion_fcm_fid") || ""; } catch (_e) { return ""; }
  }

  function retirerFid() {
    try { window.localStorage.removeItem("sion_fcm_fid"); } catch (_e) {}
  }

  function terminerAttentes(erreur, fid) {
    var enAttente = waiters.slice();
    waiters = [];
    enAttente.forEach(function (w) {
      clearTimeout(w.timer);
      if (erreur) { w.reject(erreur); } else { w.resolve(fid); }
    });
  }

  function enregistrerFid(fid) {
    if (!fid) { return Promise.reject(new Error("Firebase n'a pas fourni l'identifiant de cet appareil.")); }
    stockerFid(fid);
    if (!window.SionApi || typeof window.SionApi.enregistrerAppareilPush !== "function") {
      var erreurApi = new Error("Le service SION n'est pas prêt. Réessayez.");
      terminerAttentes(erreurApi);
      return Promise.reject(erreurApi);
    }
    return window.SionApi.enregistrerAppareilPush(fid, plateforme(), (navigator.userAgent || "").slice(0, 500))
      .then(function () { terminerAttentes(null, fid); return fid; })
      .catch(function (err) { terminerAttentes(err); throw err; });
  }

  function preparer() {
    if (modulesPromise) { return modulesPromise; }
    modulesPromise = Promise.all([
      import("https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging.js")
    ]).then(function (modules) {
      messagingSdk = modules[1];
      return messagingSdk.isSupported().then(function (supporte) {
        if (!supporte) { throw new Error("Ce navigateur ne prend pas en charge les notifications Push Firebase."); }
        var app = modules[0].initializeApp(firebaseConfig);
        messaging = messagingSdk.getMessaging(app);
        messagingSdk.onRegistered(messaging, function (fid) {
          stockerFid(fid);
          if (activationExpliciteEnCours) {
            // L'utilisateur vient de cliquer sur « Autoriser ce compte ».
            enregistrerFid(fid).catch(function () {});
            return;
          }
          // Un renouvellement FCM ne doit jamais autoriser implicitement un compte.
          if (window.SionApi && typeof window.SionApi.actualiserAppareilPush === "function") {
            window.SionApi.actualiserAppareilPush(
              fid, plateforme(), (navigator.userAgent || "").slice(0, 500)
            ).catch(function () {});
          }
        });
        return messaging;
      });
    }).catch(function (err) {
      modulesPromise = null;
      throw err;
    });
    return modulesPromise;
  }

  function plateforme() {
    var ua = navigator.userAgent || "";
    if (/iPad|iPhone|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) { return "ios"; }
    if (/Android/i.test(ua)) { return "android"; }
    return "web";
  }

  function verifierContexte() {
    if (!window.isSecureContext) { throw new Error("Les notifications nécessitent une connexion HTTPS."); }
    if (!("serviceWorker" in navigator) || !("Notification" in window) || !("PushManager" in window)) {
      throw new Error("Ce navigateur ne prend pas en charge les notifications Push.");
    }
    if (plateforme() === "ios") {
      var installee = ("standalone" in navigator && navigator.standalone) ||
        (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
      if (!installee) {
        throw new Error("Sur iPhone, ajoutez d'abord SION à l'écran d'accueil, puis ouvrez l'application depuis cette icône.");
      }
    }
  }

  function attendreEnregistrement() {
    return new Promise(function (resolve, reject) {
      var waiter = { resolve: resolve, reject: reject, timer: null };
      waiter.timer = setTimeout(function () {
        waiters = waiters.filter(function (w) { return w !== waiter; });
        reject(new Error("L'enregistrement Firebase prend trop de temps. Vérifiez votre connexion puis réessayez."));
      }, 20000);
      waiters.push(waiter);
    });
  }

  function activer() {
    verifierContexte();
    if (Notification.permission === "denied") {
      return Promise.reject(new Error("Les notifications sont bloquées dans les réglages du navigateur. Autorisez-les pour SION puis réessayez."));
    }
    var autorisation = Notification.permission === "granted" ? Promise.resolve("granted") : Notification.requestPermission();
    return autorisation.then(function (permission) {
      if (permission !== "granted") { throw new Error("Vous n'avez pas autorisé les notifications."); }
      return preparer();
    }).then(function (instance) {
      return navigator.serviceWorker.ready.then(function (registration) {
        var attente = attendreEnregistrement();
        activationExpliciteEnCours = true;
        return messagingSdk.register(instance, { vapidKey: vapidKey, serviceWorkerRegistration: registration })
          .then(function () { return attente; })
          .then(function (fid) {
            activationExpliciteEnCours = false;
            return fid;
          })
          .catch(function (err) {
            activationExpliciteEnCours = false;
            terminerAttentes(err);
            throw err;
          });
      });
    }).then(function (fid) { return { installationId: fid, platform: plateforme() }; });
  }

  function desactiver() {
    var fid = lireFid();
    if (!fid || !window.SionApi) { return Promise.resolve(false); }
    // Retire uniquement l'autorisation du compte actuellement connecté.
    // Le jeton Firebase reste installé pour les autres comptes autorisés.
    return window.SionApi.desactiverAppareilPush(fid);
  }

  function avantDeconnexion() {
    // La déconnexion ne révoque aucune autorisation explicitement accordée.
    return Promise.resolve(false);
  }

  function statut() {
    if (!("Notification" in window)) { return "unsupported"; }
    return Notification.permission;
  }

  function estEnregistre() {
    var fid = lireFid();
    if (!fid || !window.SionApi || typeof window.SionApi.appareilPushAutorise !== "function") {
      return Promise.resolve(false);
    }
    return window.SionApi.appareilPushAutorise(fid);
  }

  function ecouter() {
    preparer().then(function (instance) {
      if (ecouteurInstalle) { return; }
      ecouteurInstalle = true;
      messagingSdk.onMessage(instance, function (payload) {
        // En premier plan, Firebase transmet le message à la page mais
        // n'affiche pas automatiquement la notification : on la montre
        // explicitement via le Service Worker de SION.
        var notification = (payload && payload.notification) || {};
        var data = (payload && payload.data) || {};
        var titre = notification.title || data.title || "Église SION";
        var corps = notification.body || data.body || "Vous avez une nouvelle information.";
        var options = {
          body: corps,
          icon: "icons/icon-192.png",
          badge: "icons/icon-192.png",
          data: { url: data.url || "./" },
          tag: data.tag || ("sion-" + Date.now()),
          renotify: false
        };

        navigator.serviceWorker.ready
          .then(function (registration) {
            return registration.showNotification(titre, options);
          })
          .catch(function () {
            // Repli pour les navigateurs qui ne peuvent pas utiliser
            // showNotification malgré une permission déjà accordée.
            if (Notification.permission === "granted") {
              try { new Notification(titre, options); } catch (_e) {}
            }
          });

        window.dispatchEvent(new CustomEvent("sion:push", { detail: payload }));
      });
    }).catch(function () {});
  }

  window.SionPush = {
    activer: activer,
    desactiver: desactiver,
    avantDeconnexion: avantDeconnexion,
    statut: statut,
    estEnregistre: estEnregistre,
    ecouter: ecouter,
    plateforme: plateforme
  };
})();
