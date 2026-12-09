
(function () {
  "use strict";

  var menuListe = null;
  var menuItem = null;
  var boutonMenu = null;
  var panneau = null;
  var liste = null;
  var statut = null;
  var vide = null;
  var resume = null;
  var estPasteur = false;

  function creer(balise, classe, texte) {
    var element = document.createElement(balise);
    if (classe) element.className = classe;
    if (texte !== undefined && texte !== null) {
      element.textContent = texte;
    }
    return element;
  }

  function dateLisible(valeur) {
    var date = new Date(valeur);
    if (isNaN(date.getTime())) return "Date inconnue";
    return date.toLocaleString("fr-FR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  }

  function actualiserCompteur(lignes) {
    var nonLues = (lignes || []).filter(function (n) {
      return !n.read_at;
    }).length;

    if (!resume) return;
    resume.textContent = nonLues
      ? nonLues + " notification(s) non lue(s)"
      : "Programmes, chants et affectations du Groupe musical";
  }

  function afficherNotifications(lignes) {
    liste.textContent = "";
    lignes = lignes || [];
    actualiserCompteur(lignes);
    vide.hidden = lignes.length !== 0;

    lignes.forEach(function (notification) {
      var item = creer("li", "notification-musique");
      var carte = creer("article", "carte");
      var ouvrir = creer("button", "notification-musique-ouvrir");
      ouvrir.type = "button";
      ouvrir.setAttribute("aria-expanded", "false");

      var titre = creer("span", "notification-musique-titre",
        notification.title || "Notification musicale");
      var meta = creer("span", "notification-musique-meta",
        dateLisible(notification.created_at));
      var lecture = creer("span", "notification-musique-lecture",
        notification.read_at ? "Lue" : (estPasteur ? "Non lue · lecture seule" : "Non lue"));

      ouvrir.appendChild(titre);
      ouvrir.appendChild(meta);
      ouvrir.appendChild(lecture);
      carte.appendChild(ouvrir);

      var details = creer("div", "notification-musique-details");
      details.hidden = true;
      details.appendChild(creer("p", null, notification.body || ""));
      if (notification.programme_id) {
        details.appendChild(creer("button", "bouton bouton-secondaire", "Ouvrir le programme"))
          .addEventListener("click", function () {
            document.dispatchEvent(new CustomEvent("sion:ouvrir-programme-musique", {
              detail: { programmeId: notification.programme_id }
            }));
          });
      }
      if (notification.programme_id) {
        var ouvrirProgramme = creer("button", "bouton bouton-secondaire", "Ouvrir le programme");
        ouvrirProgramme.type = "button";
        ouvrirProgramme.addEventListener("click", function () {
          document.dispatchEvent(new CustomEvent("sion:ouvrir-programme-musique", {
            detail: { programmeId: notification.programme_id }
          }));
        });
        details.appendChild(ouvrirProgramme);
      }
      carte.appendChild(details);

      ouvrir.addEventListener("click", function () {
        var ouverture = details.hidden;
        details.hidden = !ouverture;
        ouvrir.setAttribute("aria-expanded", ouverture ? "true" : "false");

        if (!ouverture || notification.read_at || estPasteur) return;

        ouvrir.disabled = true;
        ouvrir.setAttribute("aria-busy", "true");

        SionApi.marquerNotificationMusiqueLue(notification.id)
          .then(function (notificationLue) {
            notification.read_at = notificationLue.read_at;
            lecture.textContent = "Lue";
            actualiserCompteur(lignes);
          })
          .catch(function (erreur) {
            statut.hidden = false;
            statut.textContent = SionApi.messageErreur(erreur);
          })
          .finally(function () {
            ouvrir.disabled = false;
            ouvrir.removeAttribute("aria-busy");
          });
      });

      item.appendChild(carte);
      liste.appendChild(item);
    });
  }

  function chargerNotifications() {
    statut.hidden = false;
    statut.textContent = "Chargement des notifications…";
    vide.hidden = true;

    SionApi.listerNotificationsMusique()
      .then(function (lignes) {
        statut.hidden = true;
        afficherNotifications(lignes);
      })
      .catch(function (erreur) {
        statut.hidden = false;
        statut.textContent = SionApi.messageErreur(erreur);
      });
  }

  function afficherNotificationPush(evenement) {
    var payload = (evenement && evenement.detail) || {};
    var notification = payload.notification || {};
    var data = payload.data || {};

    var titre = notification.title || data.title || "Église SION";
    var corps = notification.body || data.body ||
      "Vous avez une nouvelle information.";

    if (
      "Notification" in window &&
      Notification.permission === "granted" &&
      "serviceWorker" in navigator
    ) {
      navigator.serviceWorker.ready.then(function (registration) {
        if (!registration || !registration.showNotification) return;

        return registration.showNotification(titre, {
          body: corps,
          icon: "icons/icon-192.png",
          badge: "icons/icon-192.png",
          tag: "sion-foreground-" + Date.now(),
          data: { url: "./" }
        });
      }).catch(function () {});
    }

    if (panneau && !panneau.hidden) {
      chargerNotifications();
    } else if (menuItem && !menuItem.hidden) {
      SionApi.listerNotificationsMusique()
        .then(actualiserCompteur)
        .catch(function () {});
    }
  }

  function initialiser() {
    if (!window.SionApi) return;

    document.querySelectorAll(".version").forEach(function (zone) {
      zone.textContent = "Version 26 · api " + (SionApi.version || "24");
    });

    var vuePlus = document.getElementById("vue-plus");
    var contenu = vuePlus && vuePlus.querySelector(".contenu");
    menuListe = vuePlus && vuePlus.querySelector(".menu-liste");

    if (!contenu || !menuListe) return;

    menuItem = creer("li");
    menuItem.hidden = true;

    boutonMenu = creer("button", "item-menu");
    boutonMenu.type = "button";
    boutonMenu.appendChild(creer(
      "strong", null, "Notifications musicales"
    ));

    resume = creer(
      "span", null,
      "Programmes, chants et affectations du Groupe musical"
    );

    boutonMenu.appendChild(resume);
    menuItem.appendChild(boutonMenu);
    menuListe.appendChild(menuItem);

    panneau = creer("section", "carte");
    panneau.hidden = true;

    var retour = creer("button", "bouton-texte", "← Retour au menu Plus");
    retour.type = "button";

    retour.addEventListener("click", function () {
      panneau.hidden = true;
      menuListe.hidden = false;
    });

    panneau.appendChild(retour);
    panneau.appendChild(creer(
      "h2", null, "Historique des notifications musicales"
    ));

    statut = creer("p", "message");
    statut.setAttribute("role", "status");
    statut.hidden = true;
    panneau.appendChild(statut);

    liste = creer("ul", "liste");
    panneau.appendChild(liste);

    vide = creer(
      "p", "aide", "Aucune notification musicale pour le moment."
    );
    vide.hidden = true;
    panneau.appendChild(vide);
    contenu.appendChild(panneau);

    boutonMenu.addEventListener("click", function () {
      menuListe.hidden = true;
      panneau.hidden = false;
      chargerNotifications();
    });

    var ongletPlus = document.getElementById("onglet-plus");

    if (ongletPlus) {
      ongletPlus.addEventListener("click", function () {
        menuListe.hidden = false;
        panneau.hidden = true;
      });
    }

    function actualiserAccesMusique() {
  SionApi.utilisateur()
    .then(function (utilisateur) {
      if (!utilisateur) {
        menuItem.hidden = true;
        estPasteur = false;
        return null;
      }
      return SionApi.chargerMaFiche(utilisateur.id);
    })
    .then(function (donnees) {
      if (!donnees || !donnees.membre) {
        menuItem.hidden = true;
        estPasteur = false;
        return;
      }

      estPasteur = (donnees.fonctions || [])
        .indexOf("Pasteur") !== -1;

      var membreMusical = (donnees.departements || []).some(
        function (d) {
          return d.nom === "Groupe musical";
        }
      );

      menuItem.hidden = !(estPasteur || membreMusical);

      if (!menuItem.hidden) {
        SionApi.listerNotificationsMusique()
          .then(actualiserCompteur)
          .catch(function () {});
      }
    })
    .catch(function () {
      menuItem.hidden = true;
    });
}

SionApi.surChangementSession(function (evenement) {
  if (
    evenement === "SIGNED_IN" ||
    evenement === "SIGNED_OUT" ||
    evenement === "INITIAL_SESSION"
  ) {
    Promise.resolve().then(actualiserAccesMusique);
  }
});

actualiserAccesMusique();
  }

  document.addEventListener("sion:ouvrir-programme-musique", function () {
    if (panneau) panneau.hidden = true;
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialiser);
  } else {
    initialiser();
  }
})();
