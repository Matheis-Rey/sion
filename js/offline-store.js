/* SION — stockage hors ligne cloisonné par compte.
 * Seules les catégories explicitement autorisées peuvent être persistées.
 * Ne jamais y placer prières, rendez-vous pastoraux, comptabilité, fiches privées,
 * jetons/session d'authentification, mots de passe ou pièces justificatives.
 */
(function () {
  "use strict";

  var DB_NAME = "sion-offline-v1";
  var DB_VERSION = 1;
  var STORE = "records";
  var CATEGORIES = ["references", "actualites"];
  var utilisateurActif = null;
  var ouverture = null;

  function disponible() {
    return typeof indexedDB !== "undefined";
  }

  function ouvrirBase() {
    if (!disponible()) return Promise.reject(new Error("Le stockage hors ligne n'est pas disponible sur cet appareil."));
    if (ouverture) return ouverture;
    ouverture = new Promise(function (resolve, reject) {
      var demande = indexedDB.open(DB_NAME, DB_VERSION);
      demande.onupgradeneeded = function () {
        var db = demande.result;
        if (!db.objectStoreNames.contains(STORE)) {
          var store = db.createObjectStore(STORE, { keyPath: "id" });
          store.createIndex("userId", "userId", { unique: false });
          store.createIndex("category", "category", { unique: false });
        }
      };
      demande.onsuccess = function () {
        var db = demande.result;
        db.onversionchange = function () { db.close(); ouverture = null; };
        resolve(db);
      };
      demande.onerror = function () { ouverture = null; reject(demande.error || new Error("Ouverture du stockage hors ligne impossible.")); };
      demande.onblocked = function () { ouverture = null; reject(new Error("Le stockage hors ligne est bloqué par un autre onglet SION.")); };
    });
    return ouverture;
  }

  function executer(mode, action) {
    return ouvrirBase().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, mode);
        var store = tx.objectStore(STORE);
        var resultat;
        try { resultat = action(store); }
        catch (err) { reject(err); return; }
        tx.oncomplete = function () { resolve(resultat && resultat.result !== undefined ? resultat.result : resultat); };
        tx.onerror = function () { reject(tx.error || new Error("Erreur du stockage hors ligne.")); };
        tx.onabort = function () { reject(tx.error || new Error("Opération hors ligne annulée.")); };
      });
    });
  }

  function supprimerAutresComptes(userId) {
    return executer("readwrite", function (store) {
      var demande = store.openCursor();
      demande.onsuccess = function () {
        var curseur = demande.result;
        if (!curseur) return;
        if (curseur.value.userId !== userId) curseur.delete();
        curseur.continue();
      };
      return true;
    });
  }

  function ouvrirPourUtilisateur(userId) {
    if (!userId || typeof userId !== "string") return Promise.reject(new Error("Compte SION invalide pour le stockage hors ligne."));
    return supprimerAutresComptes(userId).then(function () {
      utilisateurActif = userId;
      return true;
    });
  }

  function verifierCategorie(category) {
    if (CATEGORIES.indexOf(category) === -1) {
      throw new Error("Cette catégorie n'est pas autorisée dans le stockage hors ligne SION.");
    }
    if (!utilisateurActif) throw new Error("Aucun compte SION actif pour le stockage hors ligne.");
  }

  function cle(category, key) {
    return utilisateurActif + "::" + category + "::" + String(key);
  }

  function enregistrer(category, key, data) {
    try { verifierCategorie(category); }
    catch (err) { return Promise.reject(err); }
    if (key === undefined || key === null || String(key) === "") return Promise.reject(new Error("Clé hors ligne manquante."));
    var contenu;
    try { contenu = JSON.stringify(data); }
    catch (err) { return Promise.reject(new Error("Donnée non sérialisable pour le stockage hors ligne.")); }
    if (contenu === undefined || contenu.length > 262144) return Promise.reject(new Error("La donnée hors ligne dépasse la limite autorisée de 256 Ko."));
    var entree = {
      id: cle(category, key),
      userId: utilisateurActif,
      category: category,
      recordKey: String(key),
      data: JSON.parse(contenu),
      updatedAt: Date.now()
    };
    return executer("readwrite", function (store) { return store.put(entree); }).then(function () { return true; });
  }

  function lire(category, key) {
    try { verifierCategorie(category); }
    catch (err) { return Promise.reject(err); }
    return executer("readonly", function (store) { return store.get(cle(category, key)); }).then(function (entree) {
      return entree ? entree.data : null;
    });
  }

  function lister(category) {
    try { verifierCategorie(category); }
    catch (err) { return Promise.reject(err); }
    return executer("readonly", function (store) {
      return store.index("userId").getAll(utilisateurActif);
    }).then(function (entrees) {
      return (entrees || []).filter(function (entree) { return entree.category === category; })
        .map(function (entree) { return { key: entree.recordKey, data: entree.data, updatedAt: entree.updatedAt }; });
    });
  }

  function supprimer(category, key) {
    try { verifierCategorie(category); }
    catch (err) { return Promise.reject(err); }
    if (key === undefined || key === null || String(key) === "") return Promise.reject(new Error("Clé hors ligne manquante."));
    return executer("readwrite", function (store) { return store.delete(cle(category, key)); }).then(function () { return true; });
  }

  function effacerSession() {
    var ancien = utilisateurActif;
    utilisateurActif = null;
    if (!ancien || !disponible()) return Promise.resolve(true);
    return executer("readwrite", function (store) {
      var demande = store.index("userId").openCursor(ancien);
      demande.onsuccess = function () {
        var curseur = demande.result;
        if (!curseur) return;
        curseur.delete();
        curseur.continue();
      };
      return true;
    });
  }

  if (window.SionApi && typeof window.SionApi.surChangementSession === "function") {
    window.SionApi.surChangementSession(function (evenement, session) {
      if (evenement === "SIGNED_OUT") {
        effacerSession().catch(function (err) { console.warn("[SION] Nettoyage hors ligne :", err); });
      } else if ((evenement === "SIGNED_IN" || evenement === "INITIAL_SESSION" || evenement === "TOKEN_REFRESHED") &&
                 session && session.user && session.user.id) {
        ouvrirPourUtilisateur(session.user.id).catch(function (err) {
          console.warn("[SION] Initialisation du stockage hors ligne :", err);
        });
      }
    });
  }

  window.SionOfflineStore = {
    ouvrirPourUtilisateur: ouvrirPourUtilisateur,
    enregistrer: enregistrer,
    lire: lire,
    lister: lister,
    supprimer: supprimer,
    effacerSession: effacerSession,
    categoriesAutorisees: CATEGORIES.slice()
  };
})();
