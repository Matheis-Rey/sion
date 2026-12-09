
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

      carte.appendChild(creer(
        "h2", null,
        notification.title || "Notification musicale"
      ));

      carte.appendChild(creer("p", null, notification.body || ""));
      carte.appendChild(creer(
        "p", "aide", dateLisible(notification.created_at)
      ));

      if (!notification.read_at) {
        carte.appendChild(creer("p", "aide", estPasteur ? "Non lue" : "Non lue · Ouvrir pour marquer comme lue"));
        carte.classList.add("notification-non-lue");

        if (!estPasteur) {
          carte.setAttribute("role", "button");
          carte.setAttribute("tabindex", "0");
          carte.setAttribute("aria-label", "Ouvrir la notification : " + (notification.title || "Notification musicale"));

          var ouvertureEnCours = false;
          function ouvrirNotification() {
            if (notification.read_at || ouvertureEnCours) return;
            ouvertureEnCours = true;
            carte.setAttribute("aria-busy", "true");

            SionApi.marquerNotificationMusiqueLue(notification.id)
              .then(function (notificationLue) {
                notification.read_at = notificationLue.read_at;
                afficherNotifications(lignes);
              })
              .catch(function (erreur) {
                ouvertureEnCours = false;
                carte.removeAttribute("aria-busy");
                statut.hidden = false;
                statut.textContent = SionApi.messageErreur(erreur);
              });
          }

          carte.addEventListener("click", ouvrirNotification);
          carte.addEventListener("keydown", function (evenement) {
            if (evenement.key === "Enter" || evenement.key === " ") {
              evenement.preventDefault();
              ouvrirNotification();
            }
          });
        }
      } else {
        carte.appendChild(creer("p", "aide", "Lue"));
      }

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
      zone.textContent = "Version 24 · api " + (SionApi.version || "24");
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

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialiser);
  } else {
    initialiser();
  }
})();
