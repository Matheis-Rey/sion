(function () {
  "use strict";

  var SITUATIONS = ["Marié(e)", "Célibataire", "Veuf(ve)", "Concubinage", "Fiancé(e)"];
  var VUES = ["chargement", "connexion", "oubli", "confidentialite", "message", "mdp", "accueil", "dashboard", "dashboard-pasteur", "musique", "notifications", "notification-detail", "fiche", "familles", "ecodim", "ordre-accueil", "departement", "membres", "responsables", "plus", "aide", "faq", "guide", "signaler", "tickets", "tickets-recus", "ticket", "parametres", "contacts", "contacts-form", "priere", "priere-recues", "priere-detail", "evenements", "evenement", "evenement-form", "detail", "ajout", "photo", "mediatheque", "temoignages", "rendez-vous-pastoraux", "comptabilite", "reunions"];
  var VUES_CONNECTEES = ["accueil", "dashboard", "dashboard-pasteur", "musique", "notifications", "notification-detail", "fiche", "familles", "ecodim", "ordre-accueil", "departement", "membres", "responsables", "plus", "aide", "faq", "guide", "signaler", "tickets", "tickets-recus", "ticket", "parametres", "contacts", "contacts-form", "priere", "priere-recues", "priere-detail", "evenements", "evenement", "evenement-form", "detail", "ajout", "photo", "mediatheque", "temoignages", "rendez-vous-pastoraux", "comptabilite", "reunions"];
  var VUES_AVEC_ONGLETS = ["fiche", "membres", "responsables", "plus", "aide", "faq", "guide", "signaler", "tickets", "tickets-recus", "ticket", "parametres", "contacts", "priere", "priere-recues", "priere-detail", "evenements", "evenement", "detail"];
  var PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
  var PHOTO_MAX = 10 * 1024 * 1024;
  var FONCTIONS = [
    "Membre", "Ordre et Accueil", "Pasteur", "Chantre", "Instrumentiste",
    "Dirigeant", "Membre du Conseil", "Responsable évangélisation", "Responsable"
  ];

  var VERSION = "55";

  var etat = vide();
  var reference = { communes: null, departements: null };
  var annuaire = { membres: [], charge: false };
  var photos = { urls: Object.create(null), horodatage: 0, erreur: "" };
  var detailCourant = null;
  var detailOrigine = "membres";
  var detailContact = [];
  var respons = { lignes: [], pasteurs: [] };
  var STATUTS_PRIERE = { recu: "Reçu", en_cours: "En cours de prière", effectuee: "Prière effectuée" };
  var prieres = { mes: [], recues: [] };
  var sujetCourant = null;
  var origineSujet = "mes";
  var evenements = { lignes: [], charge: false };
  var optionsCiblageEvenement = { departements: [], membres: [] };
  var ciblageEvenement = { departmentIds: [], memberIds: [] };
  var rapporteursEvenement = [];
  var evenementCourant = null;
  var modeEvenement = { type: "creation" };
  var parametres = { ligne: null, reseaux: [] };
  var vueActuelle = "";
  var historiqueVues = [];
  var retourNavigationEnCours = false;
  var STATUTS_TICKET = { nouveau: "Nouveau", en_cours: "En cours", resolu: "Résolu" };
  var NOMS_VUES = {
    accueil: "Accueil", musique: "Groupe musical", comptabilite: "Comptabilité", mediatheque: "Médiathèque", temoignages: "Témoignages", fiche: "Ma fiche", familles: "Familles", ecodim: "ÉCODIM", "ordre-accueil": "Ordre et Accueil", departement: "Tableau de bord départemental", membres: "Membres", detail: "Fiche d'un membre", ajout: "Formulaire d'une fiche",
    responsables: "Responsables", plus: "Plus", notifications: "Notifications", "notification-detail": "Détail d’une notification", evenements: "Événements", evenement: "Détail d'un événement",
    "evenement-form": "Formulaire d'un événement", priere: "Mes sujets de prière", "priere-recues": "Sujets de prière reçus",
    "priere-detail": "Détail d'un sujet de prière", parametres: "Paramètres", contacts: "Contacts et réseaux sociaux",
    "contacts-form": "Modification des contacts", photo: "Cadrage de la photo", aide: "Aide et support", faq: "Questions fréquentes",
    guide: "Guide d'utilisation", tickets: "Mes signalements", "tickets-recus": "Signalements reçus", ticket: "Détail d'un signalement",
    signaler: "Signaler un problème", confidentialite: "Politique de confidentialité"
  };
  var tickets = { mes: [], recus: [] };
  var ticketCourant = null;
  var origineTicket = "mes";
  var contexteSignalement = "";
  var origineSignalement = "aide";
  var oubliEmail = "";
  var origineConfidentialite = "connexion";
  var minuteurRenvoi = null;
  var modeFiche = { type: "creation" };
  var cible = null;
  var utilisateurCourant = null;
  var emailDetail = "";
  var boiteNotifications = { lignes: [], filtre: "nouvelles", charge: false };
  var notificationCourante = null;
  var familleCourante = { profil: null, enfants: [], membres: [] };
  var departementCourant = null;
  var departementMembres = [];

  function vide() {
    return { membre: null, prive: null, fonctions: [], departements: [], departements_accessibles: [], permissions: [] };
  }

  function $(id) {
    return document.getElementById(id);
  }

  function peutGerer() {
    return etat.fonctions.indexOf("Pasteur") !== -1 ||
           etat.permissions.indexOf("gerer_membres") !== -1;
  }

  function estPasteur() {
    return etat.fonctions.indexOf("Pasteur") !== -1;
  }

  // Autorisation dédiée : le Pasteur a toujours le droit, les autres doivent être explicitement autorisés.
  window.SionPeutCreerReunion = function () {
    return estPasteur() || etat.permissions.indexOf("gerer_reunions") !== -1;
  };

  function peutNommer() {
    return estPasteur() || etat.permissions.indexOf("nommer_responsables") !== -1;
  }

  function peutDesactiver() {
    return estPasteur() || etat.permissions.indexOf("desactiver_membres") !== -1;
  }

  function peutSupprimer() {
    return estPasteur() || etat.permissions.indexOf("supprimer_membres") !== -1;
  }

  function nomDepartement(id) {
    var d = (reference.departements || []).filter(function (x) { return x.id === id; })[0];
    return d ? d.nom : "";
  }

  /* ---------- Utilitaires d'affichage ---------- */

  function ouvrirNavigation() {
    var drawer = $("nav-drawer");
    if (!drawer) { return; }
    drawer.classList.add("ouvert");
    drawer.setAttribute("aria-hidden", "false");
    $("nav-scrim").hidden = false;
    $("btn-nav-menu").setAttribute("aria-expanded", "true");
    $("btn-nav-menu").setAttribute("aria-label", "Fermer le menu");
    document.body.classList.add("sion-nav-open");
  }

  function fermerNavigation() {
    var drawer = $("nav-drawer");
    if (!drawer) { return; }
    $("nav-scrim").hidden = true;
    document.body.classList.remove("sion-nav-open");
    if (window.matchMedia && window.matchMedia("(min-width: 900px)").matches) {
      drawer.classList.remove("ouvert");
      var visible = !drawer.hidden;
      var reduit = document.body.classList.contains("sion-nav-collapsed");
      drawer.setAttribute("aria-hidden", visible ? "false" : "true");
      $("btn-nav-menu").setAttribute("aria-expanded", visible && !reduit ? "true" : "false");
      $("btn-nav-menu").setAttribute("aria-label", reduit ? "Développer le menu" : "Réduire le menu");
      return;
    }
    drawer.classList.remove("ouvert");
    drawer.setAttribute("aria-hidden", "true");
    $("btn-nav-menu").setAttribute("aria-expanded", "false");
    $("btn-nav-menu").setAttribute("aria-label", "Ouvrir le menu");
  }

  function retourNavigation() {
    if (typeof window.SionMusicNotificationsRetour === "function" && window.SionMusicNotificationsRetour()) {
      return;
    }
    if (typeof window.SionMusicRetour === "function" && window.SionMusicRetour()) {
      return;
    }
    if (historiqueVues.length) {
      var precedente = historiqueVues.pop();
      retourNavigationEnCours = true;
      montrer(precedente);
      retourNavigationEnCours = false;
      return;
    }
    if (vueActuelle === "accueil" || !vueActuelle) { return; }
    montrer(VUES_CONNECTEES.indexOf(vueActuelle) !== -1 ? "accueil" : "connexion");
  }

  function actualiserDateHeureAccueil() {
    var zone = $("accueil-date-heure");
    if (!zone) return;
    var maintenant = new Date();
    var date = maintenant.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    var heure = maintenant.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    zone.textContent = date + " · " + heure;
  }

  function synchroniserNavigation() {
    var retour = $("btn-nav-back");
    if (retour) {
      var sansSession = ["oubli", "mdp", "confidentialite"].indexOf(vueActuelle) !== -1;
      retour.hidden = sansSession ? false : (vueActuelle === "accueil" || VUES_CONNECTEES.indexOf(vueActuelle) === -1);
    }
    if ($("nav-priere-recues")) { $("nav-priere-recues").hidden = !peutRecevoirPriere(); }
    if ($("menu-dashboard")) { $("menu-dashboard").hidden = false; }
    if ($("nav-tickets-recus")) { $("nav-tickets-recus").hidden = !peutSupport(); }
    if ($("accueil-priere-recues")) { $("accueil-priere-recues").hidden = !peutRecevoirPriere(); }
    if ($("accueil-tickets-recus")) { $("accueil-tickets-recus").hidden = !peutSupport(); }
    var cibleActive = {
      accueil: "nav-home", dashboard: "menu-dashboard", "dashboard-pasteur": "menu-dashboard", mediatheque: "menu-mediatheque", temoignages: "menu-temoignages", "rendez-vous-pastoraux": "menu-rdv-pastoraux", fiche: "onglet-fiche", familles: "menu-familles", membres: "onglet-membres",
      detail: detailOrigine === "responsables" ? "menu-responsables" : "onglet-membres",
      ajout: "onglet-membres", evenements: "onglet-evenements", evenement: "onglet-evenements",
      "evenement-form": "onglet-evenements", responsables: "menu-responsables",
      priere: "menu-priere", "priere-detail": "menu-priere",
      "priere-recues": "menu-priere-recues", tickets: "menu-aide",
      "tickets-recus": "menu-tickets-recus", ticket: "menu-aide",
      signaler: "menu-aide", faq: "menu-aide", guide: "menu-aide",
      aide: "menu-aide", parametres: "menu-parametres", contacts: "menu-parametres",
      "contacts-form": "menu-parametres", plus: "onglet-plus", notifications: "onglet-plus", "notification-detail": "onglet-plus"
    };
    var actif = cibleActive[vueActuelle] || "";
    $("nav-home").removeAttribute("aria-current");
    if (vueActuelle === "accueil") { $("nav-home").setAttribute("aria-current", "page"); }
    document.querySelectorAll("[data-sion-nav]").forEach(function (bouton) {
      if (bouton.getAttribute("data-sion-nav") === actif) {
        bouton.setAttribute("aria-current", "page");
      } else {
        bouton.removeAttribute("aria-current");
      }
    });
    if ($("accueil-espace-membre")) { $("accueil-espace-membre").hidden = false; }
    if (etat.membre) {
      $("nav-member-name").textContent = nomComplet(etat.membre) || "Mon espace SION";
      $("nav-member-departments").textContent = ((etat.departements_accessibles || etat.departements || []).map(function (d) { return String(d.nom || "").toLocaleUpperCase("fr-FR"); }).join(" · ") || "Aucun département").toLocaleUpperCase("fr-FR");
      var avatarNavigation = $("nav-member-avatar");
      if (avatarNavigation) {
        remplirAvatar(avatarNavigation, etat.membre);
        chargerPhotos([etat.membre.photo_path]).then(function (nouveau) {
          if (nouveau && etat.membre && avatarNavigation.isConnected) { remplirAvatar(avatarNavigation, etat.membre); }
        });
      }
      $("accueil-nom").textContent = nomComplet(etat.membre);
      var heure = new Date().getHours();
      $("accueil-salutation").textContent = (heure < 12 ? "Bonjour" : (heure < 18 ? "Bon après-midi" : "Bonsoir")) + " " + (etat.membre.prenom || "");
      actualiserDateHeureAccueil();
      var departements = etat.departements_accessibles || etat.departements || [];
      $("accueil-section-departements").hidden = departements.length === 0;
      $("accueil-departements").textContent = departements.map(function (d) { return String(d.nom || "").toLocaleUpperCase("fr-FR"); }).join(" · ");

      // Le menu présente tous les départements enregistrés, sans filtrage selon l'affectation.
      // L'accès réel est contrôlé au clic et reste protégé par les règles RLS du serveur.
      var listeDepartementsNav = $("nav-departements-liste");
      if (listeDepartementsNav) {
        listeDepartementsNav.textContent = "";
        var departementsMenu = (reference.departements || []).slice().sort(function (a, b) {
          return Number(a.id) - Number(b.id);
        });
        departementsMenu.forEach(function (departement) {
          if (!departement || !departement.nom) { return; }
          // La ligne historique « Membre du Conseil » est présentée simplement comme « Conseil ».
          var libelle = normaliser(departement.nom) === "membre du conseil" ? "Conseil" : departement.nom;
          var boutonDepartement = creer("button", "nav-departement-etiquette", String(libelle).toLocaleUpperCase("fr-FR"));
          boutonDepartement.type = "button";
          boutonDepartement.style.textTransform = "uppercase";
          boutonDepartement.setAttribute("data-sion-departement", departement.nom);
          boutonDepartement.setAttribute("aria-label", "Ouvrir l'espace " + libelle);
          listeDepartementsNav.appendChild(boutonDepartement);
        });
        // La Médiathèque est un espace commun, mais n'est pas un département.
        var boutonMediatheque = creer("button", "nav-departement-etiquette", "MÉDIATHÈQUE");
        boutonMediatheque.type = "button";
        boutonMediatheque.setAttribute("data-sion-departement", "Médiathèque");
        boutonMediatheque.setAttribute("aria-label", "Ouvrir la Médiathèque");
        listeDepartementsNav.appendChild(boutonMediatheque);
      }
      $("nav-section-departements").hidden = false;
      var raccourciMusique = $("menu-groupe-musical");
      var accueilMusique = $("accueil-musique");
      if (accueilMusique) { accueilMusique.hidden = !raccourciMusique || raccourciMusique.hidden; }
      if (window.SionRdvPastorauxAccueil && typeof window.SionRdvPastorauxAccueil.charger === "function") { window.SionRdvPastorauxAccueil.charger(); }
    }
    if (vueActuelle === "accueil" && etat.membre && window.SionTachesPersonnelles) {
      window.SionTachesPersonnelles.charger(etat.membre.id);
    }
  }

  function chargerDashboardResponsable() {
    var section = $("dashboard-section-gestion-departements");
    var liste = $("dashboard-departements-responsable");
    if (!section || !liste || !etat.membre || estPasteur()) {
      if (section) section.hidden = true;
      return;
    }
    section.hidden = true;
    liste.textContent = "";
    SionApi.listerResponsables().then(function (responsables) {
      if (vueActuelle !== "dashboard" || !etat.membre) return;
      var ids = [];
      (responsables || []).forEach(function (r) {
        if (r && r.membreId === etat.membre.id && r.statut === "actif" &&
            ids.indexOf(Number(r.deptId)) === -1) {
          ids.push(Number(r.deptId));
        }
      });
      var mesDepartementsResponsable = (reference.departements || []).filter(function (d) {
        return ids.indexOf(Number(d.id)) !== -1;
      }).sort(function (a, b) { return Number(a.id) - Number(b.id); });
      if (!mesDepartementsResponsable.length) return;
      mesDepartementsResponsable.forEach(function (d) {
        var bouton = creer("button", "accueil-tuile dashboard-departement-tuile");
        bouton.type = "button";
        bouton.appendChild(creer("span", "accueil-icone", "▦"));
        bouton.appendChild(creer("strong", "", d.nom));
        bouton.appendChild(creer("small", "", "Ouvrir le tableau de bord et les outils de gestion"));
        bouton.addEventListener("click", function () {
          ouvrirTableauDepartement(d.nom, false);
        });
        liste.appendChild(bouton);
      });
      section.hidden = false;
    }).catch(function (err) {
      console.error("[SION] Chargement des raccourcis responsables :", err);
    });
  }

  function initialiserNavigation() {
    var menuDesktop = window.matchMedia && window.matchMedia("(min-width: 900px)").matches;
    $("btn-nav-menu").setAttribute("aria-expanded", menuDesktop ? "true" : "false");
    $("btn-nav-menu").setAttribute("aria-label", menuDesktop ? "Réduire le menu" : "Ouvrir le menu");
    window.addEventListener("resize", function () {
      var desktop = window.matchMedia && window.matchMedia("(min-width: 900px)").matches;
      var reduit = document.body.classList.contains("sion-nav-collapsed");
      var ouvert = $("nav-drawer").classList.contains("ouvert");
      $("btn-nav-menu").setAttribute("aria-expanded", desktop ? (reduit ? "false" : "true") : (ouvert ? "true" : "false"));
      $("btn-nav-menu").setAttribute("aria-label", desktop
        ? (reduit ? "Développer le menu" : "Réduire le menu")
        : (ouvert ? "Fermer le menu" : "Ouvrir le menu"));
    });
    $("btn-nav-menu").addEventListener("click", function () {
      if (window.matchMedia && window.matchMedia("(min-width: 900px)").matches) {
        var reduit = document.body.classList.toggle("sion-nav-collapsed");
        this.setAttribute("aria-expanded", reduit ? "false" : "true");
        this.setAttribute("aria-label", reduit ? "Développer le menu" : "Réduire le menu");
      } else if ($("nav-drawer").classList.contains("ouvert")) {
        fermerNavigation();
      } else {
        ouvrirNavigation();
      }
    });
    $("btn-nav-back").addEventListener("click", retourNavigation);
    $("nav-scrim").addEventListener("click", fermerNavigation);
    window.setInterval(actualiserDateHeureAccueil, 30000);
    $("nav-home").addEventListener("click", function () { fermerNavigation(); montrer("accueil"); });
    document.addEventListener("sion:ouvrir-dashboard", function () { fermerNavigation(); montrer(estPasteur() ? "dashboard-pasteur" : "dashboard"); });
    $("nav-logout").addEventListener("click", function () { fermerNavigation(); deconnexion(); });
    document.querySelectorAll("[data-sion-nav]").forEach(function (bouton) {
      bouton.addEventListener("click", function () {
        var cibleNavigation = this.getAttribute("data-sion-nav");
        fermerNavigation();
        if (cibleNavigation === "menu-reunions") { if (typeof window.SionAfficherVueReunions === "function") { window.SionAfficherVueReunions(); } else { montrer("reunions"); } return; }
        if (cibleNavigation === "menu-dashboard") { montrer(estPasteur() ? "dashboard-pasteur" : "dashboard"); return; }
        if (cibleNavigation === "menu-temoignages") {
          montrer("temoignages");
          document.dispatchEvent(new CustomEvent("sion:ouvrir-module-temoignages"));
          return;
        }
        if (cibleNavigation === "menu-rdv-pastoraux") {
          montrer("rendez-vous-pastoraux");
          document.dispatchEvent(new CustomEvent("sion:ouvrir-module-rdv-pastoraux"));
          return;
        }
        if (cibleNavigation === "menu-comptabilite") {
          montrer("comptabilite");
          document.dispatchEvent(new CustomEvent("sion:ouvrir-module-comptabilite"));
          return;
        }
        if (cibleNavigation === "menu-groupe-musical") {
          window.SionOuvrirGroupeMusical();
          return;
        }
        if (cibleNavigation === "menu-familles") {
          ouvrirFamilles();
          return;
        }
        var commande = $(cibleNavigation);
        if (commande && !commande.hidden) { commande.click(); }
      });
    });
    $("nav-departements-liste").addEventListener("click", function (e) {
      var bouton = e.target.closest("[data-sion-departement]");
      if (!bouton) return;
      var nom = bouton.getAttribute("data-sion-departement") || "";
      fermerNavigation();
      var cle = normaliser(nom);
      // La Médiathèque est un espace commun, pas un département soumis à cette vérification.
      if (cle === "médiathèque" || cle === "mediatheque") {
        montrer("mediatheque");
        document.dispatchEvent(new CustomEvent("sion:ouvrir-module-mediatheque"));
        return;
      }
      verifierAccesDepartement(nom).then(function (autorise) {
        if (!autorise) return;
        if (cle === "groupe musical") {
          window.SionOuvrirGroupeMusical();
          return;
        }
        if (cle === "comptabilité" || cle === "comptabilite") {
          montrer("comptabilite");
          document.dispatchEvent(new CustomEvent("sion:ouvrir-module-comptabilite"));
          return;
        }
        if (cle === "écodim" || cle === "ecodim") {
          ouvrirEcodim();
          return;
        }
        if (cle === "ordre et accueil") {
          ouvrirOrdreAccueil();
          return;
        }
        ouvrirTableauDepartement(nom, true);
      });
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") { fermerNavigation(); } });
  }

  function montrer(nom) {
    var vueCouranteConnectee = VUES_CONNECTEES.indexOf(vueActuelle) !== -1;
    var vueCibleConnectee = VUES_CONNECTEES.indexOf(nom) !== -1;
    var routesAuth = ["connexion", "oubli", "mdp", "confidentialite"];
    var vueCouranteAuth = routesAuth.indexOf(vueActuelle) !== -1;
    var vueCibleAuth = routesAuth.indexOf(nom) !== -1;
    var navigationDansEspaceConnecte = vueCouranteConnectee && vueCibleConnectee;
    var navigationDansEspaceAuth = vueCouranteAuth && vueCibleAuth;
    var navigationVersConfidentialite = vueCouranteConnectee && nom === "confidentialite";
    var retourDepuisConfidentialite = vueActuelle === "confidentialite" && vueCibleConnectee;
    if (vueActuelle && vueActuelle !== nom && !retourNavigationEnCours &&
        (navigationDansEspaceConnecte || navigationDansEspaceAuth ||
         navigationVersConfidentialite || retourDepuisConfidentialite)) {
      if (historiqueVues.length && historiqueVues[historiqueVues.length - 1] === nom) {
        historiqueVues.pop();
      } else {
        historiqueVues.push(vueActuelle);
        if (historiqueVues.length > 30) { historiqueVues.shift(); }
      }
    }
    if (nom === "connexion" || nom === "chargement") { historiqueVues = []; }
    VUES.forEach(function (n) {
      $("vue-" + n).hidden = (n !== nom);
    });

    var connecte = VUES_CONNECTEES.indexOf(nom) !== -1;
    var avecOnglets = VUES_AVEC_ONGLETS.indexOf(nom) !== -1;
    document.body.classList.toggle("sion-authenticated", connecte);
    var barreRetourAuth = ["oubli", "mdp", "confidentialite"].indexOf(nom) !== -1;
    $("barre").hidden = !connecte && !barreRetourAuth;
    $("btn-nav-menu").hidden = !connecte;
    $("btn-notifications").hidden = !connecte;
    $("btn-deconnexion").hidden = !connecte;
    $("nav-drawer").hidden = !connecte;
    $("nav-drawer").setAttribute("aria-hidden", connecte ? "false" : "true");
    if (!connecte) { fermerNavigation(); }
    $("onglets").hidden = true;
    vueActuelle = nom;
    majSoutien();
    synchroniserNavigation();
    if (nom === "accueil") { document.dispatchEvent(new CustomEvent("sion:ouvrir-fil-actualite")); }
    if (nom === "dashboard") { chargerDashboardResponsable(); }
    if (nom === "dashboard-pasteur") { chargerTableauPasteur(); }

    var actif = "onglet-membres";
    if (nom === "accueil") {
      actif = "";
    } else if (nom === "fiche") {
      actif = "onglet-fiche";
    } else if (nom === "evenements" || nom === "evenement") {
      actif = "onglet-evenements";
    } else if (nom === "plus" || nom === "aide" || nom === "faq" || nom === "guide" || nom === "signaler" ||
               nom === "tickets" || nom === "tickets-recus" || nom === "ticket" ||
               nom === "parametres" || nom === "contacts" || nom === "responsables" ||
               nom === "priere" || nom === "priere-recues" ||
               nom === "priere-detail" || (nom === "detail" && detailOrigine === "responsables")) {
      actif = "onglet-plus";
    }
    ["onglet-fiche", "onglet-membres", "onglet-evenements", "onglet-plus"].forEach(function (id) {
      if (id === actif && avecOnglets) {
        $(id).setAttribute("aria-current", "page");
      } else {
        $(id).removeAttribute("aria-current");
      }
    });

    window.scrollTo(0, 0);
  }

  function afficherMessage(zone, texte, type) {
    zone.textContent = texte || "";
    zone.className = "message " + (type || "erreur");
    zone.hidden = !texte;
  }

  function creer(balise, classe, texte) {
    var e = document.createElement(balise);
    if (classe) { e.className = classe; }
    if (texte !== undefined && texte !== null) { e.textContent = texte; }
    return e;
  }

  function vueMessage(titre, texte, avecReessayer) {
    $("message-titre").textContent = titre;
    $("message-texte").textContent = texte;
    $("btn-reessayer").hidden = !avecReessayer;
    montrer("message");
  }

  function initiales(membre) {
    var i = ((membre.prenom || "").charAt(0) + (membre.nom || "").charAt(0)).toUpperCase();
    return i || "?";
  }

  function nomComplet(membre) {
    return ((membre.prenom || "") + " " + (membre.nom || "")).trim();
  }

  function normaliser(s) {
    return (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  }

  function comparer(a, b) {
    return a.localeCompare(b, "fr", { sensitivity: "base" });
  }

  function texte(valeur) {
    return valeur ? valeur : "Non renseigné";
  }

  function ouiNon(valeur) {
    if (valeur === true) { return "Oui"; }
    if (valeur === false) { return "Non"; }
    return "Non renseigné";
  }

  function formaterTelephone(tel) {
    var m = /^\+225(\d{10})$/.exec(tel || "");
    if (!m) { return texte(tel); }
    return "+225 " + m[1].replace(/(\d{2})(?=\d)/g, "$1 ");
  }

  function lieu(membre) {
    return [membre.quartier, membre.commune].filter(Boolean).join(", ");
  }

  function nomDepartementPrincipal(departements) {
    var p = departements.filter(function (d) { return d.principal; })[0];
    return p ? p.nom : "";
  }

  function lignesDepartements(departements) {
    var principal = nomDepartementPrincipal(departements);
    var secondaires = departements
      .filter(function (d) { return !d.principal; })
      .map(function (d) { return d.nom; });
    return [
      ["Département principal", principal || "Aucun"],
      ["Départements secondaires", secondaires.length ? secondaires.join(", ") : "Aucun"]
    ];
  }

  function creerLogoWhatsApp() {
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("class", "whatsapp-logo");
    svg.setAttribute("aria-hidden", "true");
    var bulle = document.createElementNS("http://www.w3.org/2000/svg", "path");
    bulle.setAttribute("d", "M12 2.5a9.3 9.3 0 0 0-8 14l-1 4 4.1-1.1A9.3 9.3 0 1 0 12 2.5Z");
    bulle.setAttribute("fill", "none"); bulle.setAttribute("stroke", "currentColor"); bulle.setAttribute("stroke-width", "1.8");
    var combine = document.createElementNS("http://www.w3.org/2000/svg", "path");
    combine.setAttribute("d", "M8.2 7.4c-.4.5-.6 1-.4 1.7.7 2.2 2.5 4 4.7 4.8.7.2 1.2 0 1.7-.4l.8-.8-1.8-1.1-.8.8c-1-.5-1.8-1.3-2.3-2.3l.8-.8-1.1-1.8-.8-.1Z");
    combine.setAttribute("fill", "currentColor");
    svg.appendChild(bulle); svg.appendChild(combine);
    return svg;
  }

  function creerLienWhatsApp(url, numero) {
    var lien = creer("a", "action-whatsapp");
    lien.href = url; lien.target = "_blank"; lien.rel = "noopener noreferrer";
    lien.setAttribute("aria-label", "Ouvrir WhatsApp avec " + numero);
    lien.setAttribute("title", "WhatsApp");
    lien.appendChild(creerLogoWhatsApp());
    lien.appendChild(document.createTextNode(" WhatsApp"));
    return lien;
  }

  function creerActionsTelephone(numero, whatsapp) {
    var zone = creer("span", "actions-telephone");
    var normalise = String(numero || "").replace(/[^+0-9]/g, "");
    if (!normalise) { return zone; }
    var appel = creer("a", "action-telephone", "☎");
    appel.href = "tel:" + normalise;
    appel.setAttribute("aria-label", "Appeler " + numero);
    appel.setAttribute("title", "Appeler");
    zone.appendChild(appel);
    if (whatsapp) {
      var wa = creerLienWhatsApp("https://wa.me/" + normalise.replace(/\D/g, ""), numero);
      zone.appendChild(wa);
    }
    return zone;
  }

  function remplirListe(dl, lignes) {
    dl.textContent = "";
    lignes.forEach(function (l) {
      dl.appendChild(creer("dt", null, l[0]));
      var valeur = creer("dd");
      if (l[0] === "Téléphone" && l[1] && l[1] !== "Non renseigné") {
        valeur.appendChild(creer("span", "telephone-valeur", l[1]));
        valeur.appendChild(creerActionsTelephone(l[1], l[2] === true));
      } else {
        valeur.textContent = l[1];
      }
      dl.appendChild(valeur);
    });
  }

  /* options : tableau de {valeur, libelle} */
  function remplirSelect(select, options, libelleVide, valeurCourante) {
    select.textContent = "";
    var toutes = [{ valeur: "", libelle: libelleVide }].concat(options);
    if (valeurCourante && !toutes.some(function (o) { return o.valeur === valeurCourante; })) {
      toutes.push({ valeur: valeurCourante, libelle: valeurCourante });
    }
    toutes.forEach(function (o) {
      var opt = creer("option", null, o.libelle);
      opt.value = o.valeur;
      select.appendChild(opt);
    });
    select.value = valeurCourante || "";
  }

  function optionsSituations() {
    return SITUATIONS.map(function (s) { return { valeur: s, libelle: s }; });
  }

  function optionsCommunes() {
    return (reference.communes || []).slice().sort(comparer).map(function (c) {
      return { valeur: c, libelle: c };
    });
  }

  function optionsDepartements() {
    return (reference.departements || []).slice()
      .sort(function (a, b) { return comparer(a.nom, b.nom); })
      .map(function (d) { return { valeur: String(d.id), libelle: d.nom }; });
  }

  function optionsOuiNon() {
    return [{ valeur: "oui", libelle: "Oui" }, { valeur: "non", libelle: "Non" }];
  }

  function versBooleen(valeur) {
    if (valeur === "oui") { return true; }
    if (valeur === "non") { return false; }
    return null;
  }

  function depuisBooleen(valeur) {
    if (valeur === true) { return "oui"; }
    if (valeur === false) { return "non"; }
    return "";
  }

  /* ---------- Photos de profil (affichage) ---------- */

  function remplirAvatar(element, membre) {
    element.textContent = "";
    var url = membre.photo_path ? photos.urls[membre.photo_path] : null;
    if (url) {
      var img = document.createElement("img");
      img.src = url;
      img.alt = "";
      element.appendChild(img);
    } else {
      element.textContent = initiales(membre);
    }
  }

  /* Retourne une promesse : vrai si de nouvelles photos sont disponibles */
  function chargerPhotos(chemins) {
    if (Date.now() - photos.horodatage > 50 * 60 * 1000) {
      photos.urls = Object.create(null);
      photos.horodatage = Date.now();
    }
    var manquants = chemins.filter(function (c, i) {
      return c && !photos.urls[c] && chemins.indexOf(c) === i;
    });
    if (!manquants.length) {
      return Promise.resolve(false);
    }
    return SionApi.urlsPhotos(manquants)
      .then(function (carte) {
        photos.erreur = "";
        Object.keys(carte).forEach(function (c) { photos.urls[c] = carte[c]; });
        return true;
      })
      .catch(function (err) {
        photos.erreur = (err && err.message) || "erreur inconnue";
        return false;
      });
  }

  /* ---------- Connexion ---------- */

  function initConnexion() {
    var champEmail = $("champ-email");
    var champMdp = $("champ-mdp");
    var zone = $("msg-connexion");
    var bouton = $("btn-connexion");

    $("btn-voir-mdp").addEventListener("click", function () {
      var cache = champMdp.type === "password";
      champMdp.type = cache ? "text" : "password";
      this.textContent = cache ? "Masquer" : "Afficher";
    });

    $("form-connexion").addEventListener("submit", function (e) {
      e.preventDefault();
      var email = champEmail.value.trim();
      var mdp = champMdp.value;

      if (!email || !mdp) {
        afficherMessage(zone, "Saisissez votre adresse e-mail et votre mot de passe.");
        return;
      }

      afficherMessage(zone, "");
      bouton.disabled = true;
      bouton.textContent = "Connexion…";

      SionApi.connecter(email, mdp)
        .then(function () {
          champMdp.value = "";
          return chargerFiche();
        })
        .catch(function (err) {
          afficherMessage(zone, SionApi.messageErreur(err));
        })
        .then(function () {
          bouton.disabled = false;
          bouton.textContent = "Se connecter";
        });
    });
  }

  function deconnexion() {
    if (!window.confirm("Voulez-vous vraiment vous déconnecter de SION ?")) { return; }
    // Les autorisations Push sont indépendantes de la session : ne pas les révoquer ici.
    SionApi.deconnecter().catch(function () {}).then(function () {
      etat = vide();
      annuaire = { membres: [], charge: false };
      photos = { urls: Object.create(null), horodatage: 0, erreur: "" };
      detailCourant = null;
      detailOrigine = "membres";
      detailContact = [];
      respons = { lignes: [], pasteurs: [] };
      cible = null;
      utilisateurCourant = null;
      emailDetail = "";
      oubliEmail = "";
      evenements = { lignes: [], charge: false };
      evenementCourant = null;
      prieres = { mes: [], recues: [] };
      sujetCourant = null;
      parametres = { ligne: null, reseaux: [] };
      tickets = { mes: [], recus: [] };
      ticketCourant = null;
      arreterMinuteur();
      $("champ-mdp").value = "";
      afficherMessage($("msg-connexion"), "");
      montrer("connexion");
    });
  }

  /* ---------- Chargement initial ---------- */

  function chargerReferences() {
    if (reference.communes && reference.departements) {
      return Promise.resolve();
    }
    return Promise.all([SionApi.listerCommunes(), SionApi.listerDepartements()])
      .then(function (r) {
        reference.communes = r[0];
        reference.departements = r[1];
      });
  }


  /* ---------- Tableau de bord général du Pasteur ---------- */

  function tpEchapper(valeur) {
    return String(valeur == null ? "" : valeur).replace(/[&<>"']/g, function (c) {
      return {"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c];
    });
  }

  function tpDateLocale(dateTexte, options) {
    if (!dateTexte) return "Date non précisée";
    var date = new Date(dateTexte.length === 10 ? dateTexte + "T12:00:00" : dateTexte);
    if (isNaN(date.getTime())) return "Date non précisée";
    return date.toLocaleDateString("fr-FR", options || { day:"numeric", month:"short", year:"numeric" });
  }

  function tpDateISO(date) {
    var annee = date.getFullYear();
    var mois = String(date.getMonth() + 1).padStart(2, "0");
    var jour = String(date.getDate()).padStart(2, "0");
    return annee + "-" + mois + "-" + jour;
  }

  function tpDonnees(promise) {
    return promise.then(function (data) { return { data:data, error:null }; })
      .catch(function (error) { return { data:null, error:error }; });
  }

  function tpOuvrirPages() {
    document.querySelectorAll("[data-tp-page]").forEach(function (bouton) {
      if (bouton.getAttribute("data-tp-lie") === "oui") return;
      bouton.setAttribute("data-tp-lie", "oui");
      bouton.addEventListener("click", function () {
        var cible = $(this.getAttribute("data-tp-page"));
        if (cible && !cible.hidden) cible.click();
        else if (this.getAttribute("data-tp-page") === "menu-priere-recues" && $("menu-priere-recues")) $("menu-priere-recues").click();
      });
    });
  }

  function tpLierFiltresRdv() {
    document.querySelectorAll("[data-tp-rdv-filtre]").forEach(function (bouton) {
      if (bouton.getAttribute("data-tp-lie") === "oui") return;
      bouton.setAttribute("data-tp-lie", "oui");
      bouton.addEventListener("click", function () {
        document.querySelectorAll("[data-tp-rdv-filtre]").forEach(function (b) { b.classList.toggle("actif", b === bouton); });
        tpRendreAgendaRdv(window.__sionRendezVousPasteur || [], false, bouton.getAttribute("data-tp-rdv-filtre"));
      });
    });
  }

  function tpRendreRepartition(membres, departements, indisponible) {
    var conteneur = $("tp-repartition");
    if (!conteneur) return;
    if (indisponible) { conteneur.innerHTML = '<p class="tp-vide">Effectifs indisponibles pour le moment.</p>'; return; }
    var actifs = membres.filter(function (m) {
      return m.statut === "membre" && m.compte_actif === true && m.mdp_temporaire !== true;
    });
    var totaux = departements.map(function (d) {
      var total = actifs.filter(function (m) {
        return (m.departements || []).some(function (lien) { return lien.nom === d.nom; });
      }).length;
      return { nom:d.nom, total:total };
    }).sort(function (a,b) { return b.total-a.total || a.nom.localeCompare(b.nom,"fr"); });
    var maximum = Math.max.apply(null, totaux.map(function (x) { return x.total; }).concat([1]));
    if (!totaux.length) {
      conteneur.innerHTML = '<p class="tp-vide">Aucun département disponible.</p>';
      return;
    }
    conteneur.innerHTML = totaux.map(function (d, i) {
      var largeur = Math.round(d.total / maximum * 100);
      return '<div class="tp-barre-ligne"><div class="tp-barre-libelle"><span>' + tpEchapper(d.nom) + '</span><strong>' + d.total + '</strong></div><div class="tp-barre-fond"><span class="' + (i % 3 === 1 ? "tp-barre-or" : "") + '" style="width:' + largeur + '%"></span></div></div>';
    }).join("");
  }

  function tpRendreEvolution(membres, indisponible) {
    var conteneur = $("tp-evolution");
    if (!conteneur) return;
    if (indisponible) { conteneur.innerHTML = '<p class="tp-vide">Historique des inscriptions indisponible.</p>'; return; }
    var maintenant = new Date();
    var mois = [];
    for (var i=5; i>=0; i--) {
      var d = new Date(maintenant.getFullYear(), maintenant.getMonth()-i, 1);
      mois.push({ debut:new Date(d.getFullYear(),d.getMonth(),1), fin:new Date(d.getFullYear(),d.getMonth()+1,1), label:d.toLocaleDateString("fr-FR",{month:"short"}).replace(".",""), total:0 });
    }
    membres.forEach(function (m) {
      if (m.statut !== "membre" || !m.created_at) return;
      var date = new Date(m.created_at);
      if (isNaN(date.getTime())) return;
      var bucket = mois.filter(function (x) { return date >= x.debut && date < x.fin; })[0];
      if (bucket) bucket.total++;
    });
    var max = Math.max.apply(null, mois.map(function (x) { return x.total; }).concat([1]));
    conteneur.innerHTML = '<div class="tp-colonnes">' + mois.map(function (m, i) {
      var hauteur = Math.max(4, Math.round(m.total / max * 100));
      return '<div class="tp-colonne"><strong>' + m.total + '</strong><div class="tp-colonne-fond"><span class="' + (i === mois.length-1 ? "tp-colonne-or" : "") + '" style="height:' + hauteur + '%"></span></div><small>' + tpEchapper(m.label) + '</small></div>';
    }).join("") + '</div><p class="tp-aide tp-legende">Nouveaux membres enregistrés par mois.</p>';
  }

  function tpRendreAgenda(evenements, indisponible) {
    var conteneur = $("tp-agenda");
    if (!conteneur) return;
    if (indisponible) { conteneur.innerHTML = '<p class="tp-vide">Agenda indisponible pour le moment.</p>'; return; }
    var aujourdHui = tpDateISO(new Date());
    var prochains = evenements.filter(function (e) { return e.date_debut && e.date_debut >= aujourdHui; })
      .sort(function (a,b) { return (a.date_debut + (a.heure_debut || "")).localeCompare(b.date_debut + (b.heure_debut || "")); }).slice(0,4);
    if (!prochains.length) {
      conteneur.innerHTML = '<p class="tp-vide">Aucune activité à venir enregistrée.</p>';
      return;
    }
    conteneur.innerHTML = prochains.map(function (e) {
      return '<div class="tp-agenda-ligne"><span class="tp-agenda-date">' + tpEchapper(tpDateLocale(e.date_debut,{day:"2-digit",month:"short"})) + '</span><div><strong>' + tpEchapper(e.titre || "Activité") + '</strong><small>' + tpEchapper(e.heure_debut ? String(e.heure_debut).slice(0,5) : "Heure à préciser") + (e.lieu ? " · " + tpEchapper(e.lieu) : "") + '</small></div></div>';
    }).join("");
  }

  function tpRendreAgendaRdv(rendezVous, indisponible, filtre) {
    var conteneur = $("tp-agenda-rdv");
    if (!conteneur) return;
    tpLierFiltresRdv();
    if (indisponible) { conteneur.innerHTML = '<p class="tp-vide">Agenda pastoral indisponible pour le moment.</p>'; return; }
    var maintenant = new Date();
    var tous = (rendezVous || []).slice();
    function passe(r) { return ["termine","non_honore"].indexOf(r.statut) >= 0 || (r.fin_at && new Date(r.fin_at) < maintenant); }
    function attente(r) { return !passe(r) && (r.statut === "en_attente" || !!r.report_proposition_statut); }
    function confirme(r) { return !passe(r) && !attente(r) && ["confirme","reporte"].indexOf(r.statut) >= 0; }
    var groupes = {
      attente: tous.filter(attente).sort(function(a,b){return new Date(a.debut_at)-new Date(b.debut_at);}),
      confirme: tous.filter(confirme).sort(function(a,b){return new Date(a.debut_at)-new Date(b.debut_at);}),
      passes: tous.filter(passe).sort(function(a,b){return new Date(b.debut_at)-new Date(a.debut_at);})
    };
    $("tp-rdv-attente-count").textContent = groupes.attente.length;
    $("tp-rdv-confirme-count").textContent = groupes.confirme.length;
    $("tp-rdv-passes-count").textContent = groupes.passes.length;
    filtre = filtre || "attente";
    var lignes = groupes[filtre] || [];
    if (!lignes.length) { conteneur.innerHTML = '<p class="tp-vide">' + (filtre === "attente" ? "Aucun rendez-vous en attente." : filtre === "confirme" ? "Aucun rendez-vous confirmé." : "Aucun rendez-vous passé.") + '</p>'; return; }
    conteneur.innerHTML = lignes.map(function (r) {
      var statut = r.report_proposition_statut ? "Proposition à traiter" : ({en_attente:"En attente",confirme:"Confirmé",reporte:"Reporté",termine:"Passé",non_honore:"Non honoré",annule:"Annulé",refuse:"Refusé"})[r.statut] || r.statut;
      var demandeur = [r.demandeur_prenom, r.demandeur_nom].filter(Boolean).join(" ");
      var date = new Date(r.debut_at);
      var quand = isNaN(date.getTime()) ? "Date à préciser" : date.toLocaleDateString("fr-FR",{weekday:"short",day:"2-digit",month:"short"}) + " · " + date.toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"});
      return '<button type="button" class="tp-agenda-ligne tp-agenda-rdv-ligne" data-tp-rdv-id="' + tpEchapper(r.id) + '"><span class="tp-agenda-date">' + tpEchapper(quand) + '</span><span><strong>' + tpEchapper(demandeur || "Rendez-vous") + '</strong><small>' + tpEchapper(statut) + " · " + (r.format === "telephone" ? "Téléphone" : "Présentiel") + '</small></span><span aria-hidden="true">›</span></button>';
    }).join("");
    conteneur.querySelectorAll("[data-tp-rdv-id]").forEach(function(b){
      b.addEventListener("click",function(){
        var id=this.getAttribute("data-tp-rdv-id");
        var nav=$("menu-rdv-pastoraux");
        if(nav){nav.click();setTimeout(function(){document.dispatchEvent(new CustomEvent("sion:ouvrir-module-rdv-pastoraux",{detail:{rdvId:id}}));},80);}
      });
    });
  }

  function tpRendreDepartements(membres, departements, responsables, effectifsIndisponibles) {
    var conteneur = $("tp-liste-departements");
    if (!conteneur) return;
    var actifs = membres.filter(function (m) { return m.statut === "membre" && m.compte_actif === true && m.mdp_temporaire !== true; });
    if (!departements.length) {
      conteneur.innerHTML = '<p class="tp-vide">Aucun département disponible.</p>';
      return;
    }
    conteneur.innerHTML = departements.slice().sort(function(a,b){return a.id-b.id;}).map(function(d) {
      var effectif = actifs.filter(function(m){return (m.departements||[]).some(function(l){return l.nom===d.nom;});}).length;
      var dirigeants = responsables.filter(function(r){return r.deptId===d.id && r.statut==="actif";});
      var noms = dirigeants.map(function(r){return [r.prenom,r.nom].filter(Boolean).join(" ");}).filter(Boolean);
      var libelleEffectif = effectifsIndisponibles ? "Effectif indisponible" : effectif + " membre" + (effectif>1?"s":"");
      return '<div class="tp-departement-ligne"><span class="tp-departement-puce">•</span><strong>' + tpEchapper(d.nom) + '</strong><span class="tp-departement-effectif">' + tpEchapper(libelleEffectif) + '</span><small>' + tpEchapper(noms.join(", ") || "Responsable non renseigné") + '</small></div>';
    }).join("");
  }

  function chargerTableauPasteur() {
    if (!estPasteur() || !$("accueil-tableau-pasteur")) return Promise.resolve();
    var boutonActualiser = $("tp-actualiser");
    if (boutonActualiser && boutonActualiser.getAttribute("data-tp-lie") !== "oui") {
      boutonActualiser.setAttribute("data-tp-lie", "oui");
      boutonActualiser.addEventListener("click", function () {
        if (this.disabled) return;
        this.disabled = true;
        chargerTableauPasteur().then(function () { boutonActualiser.disabled = false; });
      });
    }
    $("tp-chargement").hidden = false;
    $("tp-contenu").hidden = true;
    $("tp-erreur").hidden = true;
    $("tp-bonjour").textContent = "Pasteur " + (etat.membre.prenom || "");
    $("tp-date").textContent = new Date().toLocaleDateString("fr-FR",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
    var requetes = [
      tpDonnees(SionApi.listerMembres()),
      tpDonnees(SionApi.listerResponsables()),
      tpDonnees(SionApi.listerEvenements()),
      tpDonnees(SionApi.listerSujetsRecus()),
      tpDonnees(SionApi.listerRdvPastoraux())
    ];
    return Promise.all(requetes).then(function(resultats) {
      var membres = resultats[0].data || [];
      var responsables = resultats[1].data || [];
      var evenements = resultats[2].data || [];
      var sujets = resultats[3].data || [];
      var rendezVous = resultats[4].data || [];
      window.__sionRendezVousPasteur = rendezVous;
      var erreurs = resultats.filter(function(r){return !!r.error;});
      var actifs = membres.filter(function(m){return m.statut==="membre" && m.compte_actif===true && m.mdp_temporaire!==true;});
      var visiteurs = membres.filter(function(m){return m.statut==="visiteur";});
      var aujourdHui = tpDateISO(new Date());
      $("tp-membres").textContent = resultats[0].error ? "—" : actifs.length.toLocaleString("fr-FR");
      $("tp-visiteurs").textContent = resultats[0].error ? "—" : visiteurs.length.toLocaleString("fr-FR");
      $("tp-departements").textContent = (reference.departements || []).length.toLocaleString("fr-FR");
      $("tp-evenements").textContent = resultats[2].error ? "—" : evenements.filter(function(e){return e.date_debut && e.date_debut>=aujourdHui;}).length.toLocaleString("fr-FR");
      tpRendreRepartition(membres, reference.departements || [], !!resultats[0].error);
      tpRendreEvolution(membres, !!resultats[0].error);
      tpRendreAgenda(evenements, !!resultats[2].error);
      tpRendreAgendaRdv(rendezVous, !!resultats[4].error);
      tpRendreDepartements(membres, reference.departements || [], responsables, !!resultats[0].error);
      var prieresEnCours = sujets.filter(function(s){return s.statut!=="effectuee";}).length;
      $("tp-prieres").textContent = resultats[3].error ? "—" : prieresEnCours.toLocaleString("fr-FR");
      $("tp-prieres-note").textContent = resultats[3].error ? "Données non accessibles avec les autorisations actuelles." : (sujets.length ? sujets.length + " sujet(s) au total dans votre suivi." : "Aucun sujet de prière reçu pour le moment.");
      if (erreurs.length) {
        $("tp-erreur").textContent = "Certaines informations n'ont pas pu être chargées. Les indicateurs concernés restent non renseignés.";
        $("tp-erreur").hidden = false;
      }
      $("tp-chargement").hidden = true;
      $("tp-contenu").hidden = false;
      tpOuvrirPages();
    }).catch(function(error) {
      console.error("[SION] Tableau de bord Pasteur :", error);
      $("tp-chargement").textContent = "Impossible de charger le tableau de bord. Vérifiez votre connexion puis actualisez.";
    });
  }

  function chargerFiche() {
    montrer("chargement");
    return SionApi.utilisateur()
      .then(function (user) {
        if (!user) {
          montrer("connexion");
          return null;
        }
        utilisateurCourant = user;
        if (user.app_metadata && user.app_metadata.must_change_password === true) {
          $("mdp-nouveau").value = "";
          $("mdp-confirmation").value = "";
          afficherMessage($("msg-mdp"), "");
          montrer("mdp");
          return null;
        }
        // Charger les listes de référence en parallèle du profil pour éviter
        // deux séries de requêtes Supabase successives à l'ouverture.
        var referencesPromise = chargerReferences();
        return SionApi.chargerMaFiche(user.id).then(function (donnees) {
          var m = donnees.membre;
          if (m && m.statut === "desactive") {
            vueMessage(
              "Compte désactivé",
              "Votre compte a été désactivé. Pour toute question, contactez un responsable de l'Église.",
              false
            );
            return null;
          }
          if (!m || !m.compte_actif || m.statut !== "membre") {
            vueMessage(
              "Compte non activé",
              "Votre compte n'est pas encore activé. Veuillez contacter un responsable de l'Église.",
              false
            );
            return null;
          }
          return referencesPromise.then(function () {
            etat = donnees;
            afficherFiche();
            var notificationParams = new URLSearchParams(window.location.search);
            var rdvDeepLink = notificationParams.get("rdvId");
            var temoignageDeepLink = notificationParams.get("temoignageId");
            if (rdvDeepLink) {
              montrer("rendez-vous-pastoraux");
              document.dispatchEvent(new CustomEvent("sion:ouvrir-module-rdv-pastoraux", { detail: { rdvId: rdvDeepLink } }));
              window.history.replaceState({}, document.title, window.location.pathname);
            } else if (temoignageDeepLink) {
              montrer("temoignages");
              document.dispatchEvent(new CustomEvent("sion:ouvrir-module-temoignages", { detail: { temoignageId: temoignageDeepLink } }));
              window.history.replaceState({}, document.title, window.location.pathname);
            } else {
              montrer("accueil");
            }
            if (estPasteur()) { chargerTableauPasteur(); }
            chargerParametres();
          });
        });
      })
      .catch(function (err) {
        console.error("[SION] Échec du chargement initial :", err);
        var diagnostic = err && (err.message || err.details || err.hint);
        var nature = err && err.name ? err.name : "Erreur inconnue";
        var code = err && err.code ? " / code " + err.code : "";
        var detail = diagnostic ? " Diagnostic : " + String(diagnostic).slice(0, 220) : " Diagnostic : aucun détail technique fourni.";
        vueMessage("Chargement impossible", SionApi.messageErreur(err) + " [" + nature + code + "." + detail + "]", true);
      });
  }

  /* ---------- Ma fiche ---------- */

  function afficherFiche() {
    var m = etat.membre;
    var p = etat.prive || {};

    var boutonRdvAccueil = $("accueil-disponibilites-pasteur") && $("accueil-disponibilites-pasteur").querySelector(".rdv-home-cta");
    if (boutonRdvAccueil && estPasteur()) boutonRdvAccueil.innerHTML = 'Gérer les disponibilités <span aria-hidden="true">›</span>';

    remplirAvatar($("avatar"), m);
    chargerPhotos([m.photo_path]).then(function (nouveau) {
      if (nouveau && etat.membre && etat.membre.id === m.id) {
        remplirAvatar($("avatar"), etat.membre);
      }
    });

    $("fiche-nom").textContent = nomComplet(m);
    $("fiche-fonctions").textContent = etat.fonctions.length ? etat.fonctions.join(" · ") : "Membre";

    remplirListe($("liste-infos"), [
      ["Lieu d'habitation", texte(lieu(m))],
      ["Situation matrimoniale", texte(m.situation_matrimoniale)],
      ["Téléphone", formaterTelephone(p.telephone), p.telephone_whatsapp === true],
      ["Adresse e-mail", texte(p.email)],
      ["Baptême d'eau", ouiNon(p.bapteme_eau)],
      ["Baptême du Saint-Esprit", ouiNon(p.bapteme_esprit)]
    ].concat(lignesDepartements(etat.departements)));

    $("v-telephone").checked = !!p.show_telephone;
    $("v-email").checked = !!p.show_email;
    $("v-baptemes").checked = !!p.show_baptemes;
    $("carte-visibilite").hidden = !etat.prive;
  }

  function ouvrirEdition() {
    var m = etat.membre;
    var p = etat.prive;

    $("f-prenom").value = m.prenom || "";
    $("f-nom").value = m.nom || "";
    remplirSelect($("f-situation"), optionsSituations(), "Non renseignée", m.situation_matrimoniale);
    remplirSelect($("f-commune"), optionsCommunes(), "Non renseignée", m.commune);
    $("f-quartier").value = m.quartier || "";

    remplirSelect($("f-bapteme-eau"), optionsOuiNon(), "Non renseigné", depuisBooleen(p && p.bapteme_eau));
    remplirSelect($("f-bapteme-esprit"), optionsOuiNon(), "Non renseigné", depuisBooleen(p && p.bapteme_esprit));
    $("f-baptemes").hidden = !p;
    $("f-tel-bloc").hidden = !p;
    $("f-tel").value = formaterSaisieTelephone(
      p && p.telephone ? p.telephone.replace(/^\+225/, "") : ""
    );
    $("f-whatsapp").checked = !!(p && p.telephone_whatsapp);

    afficherMessage($("msg-form"), "");
    afficherMessage($("msg-fiche"), "");
    $("carte-infos").hidden = true;
    $("carte-visibilite").hidden = true;
    $("form-fiche").hidden = false;
    $("form-fiche").scrollIntoView();
  }

  function fermerEdition() {
    $("form-fiche").hidden = true;
    $("carte-infos").hidden = false;
    $("carte-visibilite").hidden = !etat.prive;
    window.scrollTo(0, 0);
  }

  function rafraichirFiche() {
    return SionApi.utilisateur().then(function (user) {
      return SionApi.chargerMaFiche(user.id);
    }).then(function (donnees) {
      etat = donnees;
      afficherFiche();
    });
  }

  function initEdition() {
    $("f-tel").addEventListener("input", function () {
      this.value = formaterSaisieTelephone(this.value);
    });
    $("btn-modifier").addEventListener("click", ouvrirEdition);
    $("btn-annuler").addEventListener("click", fermerEdition);

    $("form-fiche").addEventListener("submit", function (e) {
      e.preventDefault();
      var zone = $("msg-form");
      var bouton = $("btn-enregistrer");

      var prenom = $("f-prenom").value.trim();
      var nom = $("f-nom").value.trim();
      if (!prenom || !nom) {
        afficherMessage(zone, "Le prénom et le nom sont obligatoires.");
        return;
      }

      var ancienTel = etat.prive && etat.prive.telephone ? etat.prive.telephone : null;
      var chiffres = $("f-tel").value.replace(/\D/g, "");
      if (etat.prive) {
        if (chiffres === "" && ancienTel) {
          afficherMessage(zone, "Le numéro de téléphone est obligatoire : vous devez pouvoir être joint.");
          return;
        }
        if (chiffres !== "" && chiffres.length !== 10) {
          afficherMessage(zone, "Le numéro doit comporter 10 chiffres après +225.");
          return;
        }
      }
      var nouveauTel = chiffres ? "+225" + chiffres : null;

      var champs = {
        prenom: prenom,
        nom: nom,
        situation_matrimoniale: $("f-situation").value || null,
        commune: $("f-commune").value || null,
        quartier: $("f-quartier").value.trim() || null
      };

      afficherMessage(zone, "");
      bouton.disabled = true;
      bouton.textContent = "Enregistrement…";

      SionApi.modifierMembre(etat.membre.id, champs)
        .then(function () {
          if (etat.prive) {
            var champsPrive = {
              bapteme_eau: versBooleen($("f-bapteme-eau").value),
              bapteme_esprit: versBooleen($("f-bapteme-esprit").value),
              telephone_whatsapp: $("f-whatsapp").checked
            };
            if (nouveauTel && nouveauTel !== ancienTel) {
              champsPrive.telephone = nouveauTel;
            }
            return SionApi.modifierPrive(etat.membre.id, champsPrive);
          }
          return null;
        })
        .then(rafraichirFiche)
        .then(function () {
          annuaire.charge = false;
          fermerEdition();
          afficherMessage($("msg-fiche"), "Vos modifications ont été enregistrées.", "ok");
        })
        .catch(function (err) {
          afficherMessage(zone, SionApi.messageErreur(err));
        })
        .then(function () {
          bouton.disabled = false;
          bouton.textContent = "Enregistrer";
        });
    });
  }

  function initVisibilite() {
    [
      ["v-telephone", "show_telephone"],
      ["v-email", "show_email"],
      ["v-baptemes", "show_baptemes"]
    ].forEach(function (couple) {
      var caseCochee = $(couple[0]);
      var colonne = couple[1];

      caseCochee.addEventListener("change", function () {
        var valeur = caseCochee.checked;
        var champs = {};
        champs[colonne] = valeur;
        caseCochee.disabled = true;

        SionApi.modifierPrive(etat.membre.id, champs)
          .then(function () {
            etat.prive[colonne] = valeur;
            afficherMessage($("msg-fiche"), "Votre choix de confidentialité est enregistré.", "ok");
          })
          .catch(function (err) {
            caseCochee.checked = !valeur;
            afficherMessage($("msg-fiche"), SionApi.messageErreur(err));
          })
          .then(function () {
            caseCochee.disabled = false;
          });
      });
    });
  }

  /* ---------- Liste des membres ---------- */

  function ouvrirMembres() {
    var gerer = peutGerer();
    $("btn-ajouter").hidden = !gerer;
    $("btn-inscriptions").hidden = !(gerer || etat.fonctions.indexOf("Responsable") !== -1);
    $("zone-filtre").hidden = !gerer;
    montrer("membres");
    if (!annuaire.charge) {
      return chargerAnnuaire();
    }
    return Promise.resolve();
  }

  function chargerAnnuaire() {
    afficherMessage($("msg-membres"), "");
    $("compteur").textContent = "Chargement…";
    return SionApi.listerMembres()
      .then(function (liste) {
        annuaire.membres = liste;
        annuaire.charge = true;
        dessinerListe();
        return chargerPhotos(liste.map(function (m) { return m.photo_path; }));
      })
      .then(function (nouveau) {
        if (nouveau) { dessinerListe(); }
        var avecPhoto = annuaire.membres.some(function (m) { return !!m.photo_path; });
        if (avecPhoto && photos.erreur) {
          afficherMessage($("msg-membres"), "Les photos n'ont pas pu être chargées : " + photos.erreur);
        }
      })
      .catch(function (err) {
        $("compteur").textContent = "";
        $("liste-membres").textContent = "";
        afficherMessage($("msg-membres"), SionApi.messageErreur(err));
      });
  }

  function badge(statut) {
    if (statut === "visiteur") { return "De passage"; }
    if (statut === "desactive") { return "Désactivé"; }
    return "";
  }

  function dessinerListe() {
    var requete = normaliser($("recherche").value);
    var filtre = $("filtre-statut").value;

    var visiteurs = annuaire.membres.filter(function (m) { return m.statut === "visiteur"; }).length;
    var convertis = annuaire.membres.filter(function (m) { return !!m.visiteur_converti_le; }).length;
    var actifs = annuaire.membres.filter(function (m) {
      return m.statut === "membre" && m.compte_actif === true && m.mdp_temporaire !== true;
    }).length;
    if ($("bilan-visiteurs")) {
      $("bilan-visiteurs").hidden = !peutGerer();
      $("bilan-visiteurs-passage").textContent = String(visiteurs);
      $("bilan-visiteurs-restes").textContent = String(convertis);
      $("bilan-membres-actifs").textContent = String(actifs);
    }

    var resultat = annuaire.membres.filter(function (m) {
      if (filtre === "membre" && !(m.statut === "membre" && m.compte_actif === true && m.mdp_temporaire !== true)) { return false; }
      if (filtre === "en_attente" && !(m.statut === "membre" && (m.compte_actif !== true || m.mdp_temporaire === true))) { return false; }
      if (filtre === "visiteur" && m.statut !== "visiteur") { return false; }
      if (filtre === "desactive" && m.statut !== "desactive") { return false; }
      if (!requete) { return true; }
      var contenu = normaliser([
        m.prenom, m.nom, m.commune, m.quartier, nomDepartementPrincipal(m.departements)
      ].join(" "));
      return requete.split(/\s+/).every(function (mot) {
        return contenu.indexOf(mot) !== -1;
      });
    });

    resultat.sort(function (a, b) {
      return comparer(a.nom || "", b.nom || "") || comparer(a.prenom || "", b.prenom || "");
    });

    $("compteur").textContent = resultat.length + (resultat.length > 1 ? " personnes" : " personne");

    var liste = $("liste-membres");
    liste.textContent = "";
    resultat.forEach(function (m) {
      var li = creer("li");
      var bouton = creer("button", "item-membre");
      bouton.type = "button";

      var avatar = creer("span", "avatar avatar-petit");
      remplirAvatar(avatar, m);
      bouton.appendChild(avatar);

      var texteBloc = creer("span", "item-texte");
      var titre = creer("strong", null, nomComplet(m));
      var b = badge(m.statut);
      if (b) { titre.appendChild(creer("span", "badge", b)); }
      texteBloc.appendChild(titre);

      var sous = [nomDepartementPrincipal(m.departements), m.commune].filter(Boolean).join(" · ");
      texteBloc.appendChild(creer("span", "item-sous", sous || "—"));
      bouton.appendChild(texteBloc);

      bouton.addEventListener("click", function () { ouvrirDetail(m.id, "membres"); });
      li.appendChild(bouton);
      liste.appendChild(li);
    });
  }

  function initMembres() {
    $("recherche").addEventListener("input", dessinerListe);
    $("filtre-statut").addEventListener("change", dessinerListe);
    document.querySelectorAll("[data-filtre-annuaire]").forEach(function (bouton) {
      bouton.addEventListener("click", function () {
        $("filtre-statut").value = this.getAttribute("data-filtre-annuaire");
        document.querySelectorAll("[data-filtre-annuaire]").forEach(function (b) {
          b.classList.toggle("actif", b === bouton);
        });
        dessinerListe();
      });
    });
    $("btn-ajouter").addEventListener("click", ouvrirAjout);
    $("btn-inscriptions").addEventListener("click", function () { window.location.href = "inscription.html?gestion=1"; });
  }

  /* ---------- Détail d'un membre ---------- */

  function redessinerInfos() {
    var m = detailCourant;
    if (!m) { return; }

    var lignes = [
      ["Lieu d'habitation", texte(lieu(m))],
      ["Situation matrimoniale", texte(m.situation_matrimoniale)]
    ];
    if (m.statut !== "visiteur") {
      lignes = lignes.concat(lignesDepartements(m.departements));
      var resp = respons.lignes
        .filter(function (l) { return l.membreId === m.id && l.statut === "actif"; })
        .map(function (l) { return nomDepartement(l.deptId); })
        .filter(Boolean);
      if (resp.length) { lignes.push(["Responsable de", resp.join(", ")]); }
    }
    remplirListe($("d-infos"), lignes.concat(detailContact));
  }

  function ouvrirDetail(id, origine) {
    var m = annuaire.membres.filter(function (x) { return x.id === id; })[0];
    if (!m) { return; }
    if (origine) { detailOrigine = origine; }
    detailCourant = m;
    detailContact = [];

    remplirAvatar($("d-avatar"), m);
    chargerPhotos([m.photo_path]).then(function (nouveau) {
      if (nouveau && detailCourant === m) { remplirAvatar($("d-avatar"), m); }
    });

    $("d-nom").textContent = nomComplet(m);
    $("d-sous").textContent = badge(m.statut) || "Membre";
    afficherMessage($("msg-detail"), "");

    var gerer = peutGerer();
    $("d-actions").hidden = !gerer;
    emailDetail = "";
    $("carte-acces").hidden = !(gerer && m.statut === "membre");

    if (gerer && m.statut === "membre") {
      $("acces-etat").textContent = "Chargement du statut d'accès…";

      SionApi.chargerStatutAcces(m.id)
        .then(function (r) {
          if (detailCourant !== m) { return; }

          m.compte_actif = r.compte_actif;
          m.mdp_temporaire = r.mdp_temporaire;
          m.acces_envoye_le = r.acces_envoye_le;

          afficherAcces(m);
        })
        .catch(function (err) {
          if (detailCourant !== m) { return; }

          $("acces-etat").textContent = "Impossible de charger le statut d'accès.";
          afficherMessage($("msg-detail"), SionApi.messageErreur(err));
        });
    }
    afficherConversion(m);
    $("carte-suivi-visiteur").hidden = !(gerer && m.statut === "visiteur");
    if (gerer && m.statut === "visiteur") { chargerSuiviVisiteur(m); }
    afficherStatut(m);
    $("form-nommer").hidden = true;
    $("btn-nommer").hidden = false;
    afficherResponsabilites();
    afficherDroits();
    redessinerInfos();
    montrer("detail");

    chargerResponsables()
      .then(function () {
        if (detailCourant !== m) { return; }
        redessinerInfos();
        afficherResponsabilites();
      })
      .catch(function () { /* les informations de base restent affichées */ });

    var requete = gerer ? SionApi.detailPrive(id) : SionApi.contactVisible(id);

    requete.then(function (c) {
      if (!c || detailCourant !== m) { return; }
      var lignes = [];
      if (gerer) {
        emailDetail = c.email || "";
        lignes.push(["Téléphone", formaterTelephone(c.telephone), c.telephone_whatsapp === true]);
        lignes.push(["Adresse e-mail", texte(c.email)]);
        lignes.push(["Baptême d'eau", ouiNon(c.bapteme_eau)]);
        lignes.push(["Baptême du Saint-Esprit", ouiNon(c.bapteme_esprit)]);
      } else {
        if (c.telephone) { lignes.push(["Téléphone", formaterTelephone(c.telephone), c.telephone_whatsapp === true]); }
        if (c.email) { lignes.push(["Adresse e-mail", c.email]); }
        if (c.bapteme_eau !== null && c.bapteme_eau !== undefined) {
          lignes.push(["Baptême d'eau", ouiNon(c.bapteme_eau)]);
        }
        if (c.bapteme_esprit !== null && c.bapteme_esprit !== undefined) {
          lignes.push(["Baptême du Saint-Esprit", ouiNon(c.bapteme_esprit)]);
        }
      }
      detailContact = lignes;
      redessinerInfos();
    }).catch(function () {
      /* les informations de base restent affichées */
    });
  }

  function chargerSuiviVisiteur(m) {
    var zone = $("liste-suivi-visiteur");
    zone.textContent = "";
    $("suivi-visiteur-vide").hidden = true;
    SionApi.listerSuivisVisiteur(m.id).then(function (lignes) {
      if (detailCourant !== m) { return; }
      zone.textContent = "";
      lignes.forEach(function (suivi) {
        var li = creer("li", "ligne-respons");
        var date = new Date(suivi.contact_date || suivi.created_at);
        var canal = { telephone: "Appel", whatsapp: "WhatsApp", visite: "Visite", autre: "Autre" }[suivi.channel] || suivi.channel;
        var resultat = {
          sans_reponse: "Pas de réponse",
          a_rappeler: "À rappeler",
          interesse: "Intéressé(e)",
          ne_souhaite_pas: "Ne souhaite pas intégrer SION",
          autre: "Autre"
        }[suivi.outcome] || suivi.outcome;
        li.appendChild(creer("strong", null, date.toLocaleString("fr-FR") + " · " + canal));
        li.appendChild(creer("p", "aide", resultat));
        if (suivi.notes) { li.appendChild(creer("p", null, suivi.notes)); }
        zone.appendChild(li);
      });
      $("suivi-visiteur-vide").hidden = lignes.length > 0;
    }).catch(function (err) {
      afficherMessage($("msg-suivi-visiteur"), SionApi.messageErreur(err));
    });
  }

  function initSuiviVisiteurs() {
    $("form-suivi-visiteur").addEventListener("submit", function (e) {
      e.preventDefault();
      var m = detailCourant;
      if (!m || m.statut !== "visiteur" || !peutGerer()) { return; }
      var bouton = $("btn-suivi-visiteur");
      afficherMessage($("msg-suivi-visiteur"), "");
      bouton.disabled = true;
      bouton.textContent = "Enregistrement…";
      SionApi.ajouterSuiviVisiteur(m.id, {
        channel: $("sv-canal").value,
        outcome: $("sv-resultat").value,
        notes: $("sv-notes").value.trim()
      }).then(function () {
        $("sv-notes").value = "";
        afficherMessage($("msg-suivi-visiteur"), "Le suivi a été enregistré.", "ok");
        chargerSuiviVisiteur(m);
      }).catch(function (err) {
        afficherMessage($("msg-suivi-visiteur"), SionApi.messageErreur(err));
      }).then(function () {
        bouton.disabled = false;
        bouton.textContent = "Enregistrer le suivi";
      });
    });
  }

  /* ---------- Personne de passage, désactivation, suppression ---------- */

  function afficherConversion(m) {
    var visible = peutGerer() && m.statut === "visiteur";
    $("carte-conversion").hidden = !visible;
    $("form-convertir").hidden = true;
    $("btn-convertir").hidden = false;
  }

  function afficherStatut(m) {
    var soiMeme = !!etat.membre && m.id === etat.membre.id;
    var peutD = peutDesactiver() && m.statut !== "visiteur" && !soiMeme;
    var peutS = peutSupprimer() && !soiMeme;
    $("carte-statut").hidden = !(peutD || peutS);
    if (!(peutD || peutS)) { return; }

    var etatTexte = "Personne de passage.";
    if (m.statut === "membre") { etatTexte = "Membre actif."; }
    if (m.statut === "desactive") { etatTexte = "Membre désactivé : il n'a plus accès à l'application."; }
    $("statut-etat").textContent = etatTexte;

    $("btn-desactiver").hidden = !peutD;
    $("btn-desactiver").textContent = m.statut === "desactive" ? "Réactiver ce membre" : "Désactiver ce membre";
    $("zone-suppression").hidden = !peutS;
    $("suppr-confirm").value = "";
    afficherMessage($("msg-suppr"), "");
  }

  function apresChangementStatut(m, message) {
    annuaire.charge = false;
    return chargerAnnuaire().then(function () {
      ouvrirDetail(m.id);
      afficherMessage($("msg-detail"), message, "ok");
    });
  }

  function initStatut() {
    // Transformer une personne de passage en membre
    $("btn-convertir").addEventListener("click", function () {
      remplirSelect($("conv-dept"), optionsDepartements(), "Aucun", "");
      var zone = $("conv-secondaires");
      zone.textContent = "";
      optionsDepartements().forEach(function (d) {
        var etiquette = creer("label", "ligne-case");
        var caseCochee = creer("input");
        caseCochee.type = "checkbox";
        caseCochee.value = d.valeur;
        etiquette.appendChild(caseCochee);
        etiquette.appendChild(document.createTextNode(" " + d.libelle));
        zone.appendChild(etiquette);
      });
      $("conv-email").value = "";
      $("conv-invite").value = "non";
      $("conv-inviteur-bloc").hidden = true;
      var convInviteur = $("conv-inviteur");
      convInviteur.textContent = "";
      var convVide = creer("option", "", "Choisir le membre…"); convVide.value = ""; convInviteur.appendChild(convVide);
      (annuaire.membres || []).filter(function (x) { return x.statut === "membre" && x.compte_actif === true && x.mdp_temporaire === false; })
        .sort(function (x, y) { return comparer(nomComplet(x), nomComplet(y)); }).forEach(function (x) {
          var option = creer("option", "", nomComplet(x)); option.value = x.id; convInviteur.appendChild(option);
        });
      afficherMessage($("msg-conv"), "");
      $("form-convertir").hidden = false;
      this.hidden = true;
    });

    $("conv-invite").addEventListener("change", function () {
      $("conv-inviteur-bloc").hidden = this.value !== "oui";
    });

    $("conv-dept").addEventListener("change", function () {
      var principal = this.value;
      var cases = $("conv-secondaires").querySelectorAll("input[type=checkbox]");
      for (var i = 0; i < cases.length; i++) {
        var identique = principal !== "" && cases[i].value === principal;
        if (identique) { cases[i].checked = false; }
        cases[i].disabled = identique;
      }
    });

    $("btn-conv-annuler").addEventListener("click", function () {
      $("form-convertir").hidden = true;
      $("btn-convertir").hidden = false;
    });

    $("form-convertir").addEventListener("submit", function (e) {
      e.preventDefault();
      var m = detailCourant;
      var zone = $("msg-conv");
      var bouton = $("btn-conv-ok");
      var email = $("conv-email").value.trim();
      if (!m) { return; }

      if (!/^[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+$/.test(email)) {
        afficherMessage(zone, "Une adresse e-mail valide est nécessaire pour envoyer l'accès SION.");
        return;
      }
      if ($("conv-invite").value === "oui" && !$("conv-inviteur").value) {
        afficherMessage(zone, "Sélectionnez le membre qui a invité cette personne.");
        return;
      }

      var secondaires = [];
      var cases = $("conv-secondaires").querySelectorAll("input[type=checkbox]");
      for (var i = 0; i < cases.length; i++) {
        if (cases[i].checked) { secondaires.push(Number(cases[i].value)); }
      }

      afficherMessage(zone, "");
      bouton.disabled = true;
      bouton.textContent = "Enregistrement…";

      SionApi.convertirVisiteur(
        m.id,
        email,
        $("conv-dept").value ? Number($("conv-dept").value) : null,
        secondaires
      )
        .then(function () {
          if ($("conv-invite").value === "oui") {
            return SionApi.attribuerInvitation(m.id, $("conv-inviteur").value);
          }
          return null;
        })
        .then(function () {
          return SionApi.creerCompte(m.id, email, "creer").then(
            function () { return { invitationEnvoyee: true }; },
            function (err) { return { invitationEnvoyee: false, erreurInvitation: err }; }
          );
        })
        .then(function (resultat) {
          var message = resultat.invitationEnvoyee
            ? nomComplet(m) + " est maintenant membre et son accès a été envoyé par e-mail."
            : "La personne est devenue membre, mais l'accès n'a pas été envoyé. Vous pourrez réessayer depuis sa fiche. " + SionApi.messageErreur(resultat.erreurInvitation);
          return apresChangementStatut(m, message);
        })
        .catch(function (err) {
          afficherMessage(zone, SionApi.messageErreur(err));
        })
        .then(function () {
          bouton.disabled = false;
          bouton.textContent = "Transformer en membre";
        });
    });

    // Désactiver / réactiver
    $("btn-desactiver").addEventListener("click", function () {
      var m = detailCourant;
      var bouton = this;
      if (!m) { return; }

      var reactiver = m.statut === "desactive";
      if (!reactiver && !window.confirm("Désactiver " + nomComplet(m) + " ? Il n'aura plus accès à l'application et ses responsabilités seront retirées.")) {
        return;
      }

      bouton.disabled = true;
      var action = reactiver ? SionApi.reactiverMembre(m.id) : SionApi.desactiverMembre(m.id);
      action
        .then(function () {
          return apresChangementStatut(
            m,
            reactiver ? nomComplet(m) + " a été réactivé." : nomComplet(m) + " a été désactivé."
          );
        })
        .catch(function (err) {
          afficherMessage($("msg-detail"), SionApi.messageErreur(err));
        })
        .then(function () { bouton.disabled = false; });
    });

    // Suppression définitive
    $("btn-supprimer").addEventListener("click", function () {
      var m = detailCourant;
      var zone = $("msg-suppr");
      var bouton = this;
      if (!m) { return; }

      if ($("suppr-confirm").value.trim().toUpperCase() !== "SUPPRIMER") {
        afficherMessage(zone, "Tapez SUPPRIMER pour confirmer la suppression.");
        return;
      }
      if (!window.confirm("Supprimer définitivement " + nomComplet(m) + " ? Cette action est irréversible.")) {
        return;
      }

      afficherMessage(zone, "");
      bouton.disabled = true;
      bouton.textContent = "Suppression…";

      SionApi.supprimerMembre(m.id)
        .then(function () {
          detailCourant = null;
          annuaire.charge = false;
          respons = { lignes: [], pasteurs: [] };
          return ouvrirMembres();
        })
        .then(function () {
          afficherMessage($("msg-membres"), "La fiche de " + nomComplet(m) + " a été supprimée.", "ok");
        })
        .catch(function (err) {
          afficherMessage(zone, SionApi.messageErreur(err));
        })
        .then(function () {
          bouton.disabled = false;
          bouton.textContent = "Supprimer définitivement";
        });
    });
  }

  /* ---------- Responsables et autorisations ---------- */

  function chargerResponsables() {
    return Promise.all([SionApi.listerResponsables(), SionApi.listerPasteurs()]).then(function (r) {
      respons.lignes = r[0];
      respons.pasteurs = r[1];
    });
  }

  function assurerAnnuaire() {
    return annuaire.charge ? Promise.resolve() : chargerAnnuaire();
  }

  function ajouterPersonnes(parent, personnes) {
    var liste = creer("ul", "groupe-personnes");
    personnes.forEach(function (p) {
      var li = creer("li");
      var bouton = creer("button", "item-membre");
      bouton.type = "button";

      var avatar = creer("span", "avatar avatar-petit");
      remplirAvatar(avatar, p);
      bouton.appendChild(avatar);

      var bloc = creer("span", "item-texte");
      bloc.appendChild(creer("strong", null, nomComplet(p)));
      bouton.appendChild(bloc);

      bouton.addEventListener("click", function () {
        assurerAnnuaire().then(function () { ouvrirDetail(p.id, "responsables"); });
      });
      li.appendChild(bouton);
      liste.appendChild(li);
    });
    parent.appendChild(liste);
  }

  function dessinerResponsables() {
    var zone = $("contenu-responsables");
    zone.textContent = "";

    var cartePasteur = creer("section", "carte");
    cartePasteur.appendChild(creer("h2", null, "Pasteur"));
    cartePasteur.appendChild(creer("p", "aide", "Premier responsable de tous les départements."));
    if (respons.pasteurs.length) {
      ajouterPersonnes(cartePasteur, respons.pasteurs.slice().sort(function (a, b) {
        return comparer(a.nom || "", b.nom || "");
      }));
    }
    zone.appendChild(cartePasteur);

    (reference.departements || []).slice()
      .sort(function (a, b) { return a.id - b.id; })
      .forEach(function (d) {
        var carte = creer("section", "carte");
        carte.appendChild(creer("h2", null, d.nom));

        var chefs = respons.lignes
          .filter(function (l) { return l.deptId === d.id && l.statut === "actif"; })
          .map(function (l) {
            return { id: l.membreId, prenom: l.prenom, nom: l.nom, photo_path: l.photo_path };
          })
          .sort(function (a, b) { return comparer(a.nom || "", b.nom || ""); });

        if (chefs.length) {
          ajouterPersonnes(carte, chefs);
        } else {
          carte.appendChild(creer("p", "aide", "Aucun responsable nommé pour le moment."));
        }
        zone.appendChild(carte);
      });
  }

  function ouvrirResponsables() {
    montrer("responsables");
    afficherMessage($("msg-responsables"), "");
    dessinerResponsables();

    return Promise.all([assurerAnnuaire(), chargerResponsables()])
      .then(function () {
        dessinerResponsables();
        var chemins = respons.pasteurs.map(function (p) { return p.photo_path; })
          .concat(respons.lignes.map(function (l) { return l.photo_path; }));
        return chargerPhotos(chemins);
      })
      .then(function (nouveau) {
        if (nouveau) { dessinerResponsables(); }
      })
      .catch(function (err) {
        afficherMessage($("msg-responsables"), SionApi.messageErreur(err));
      });
  }

  function afficherResponsabilites() {
    var m = detailCourant;
    var visible = !!m && m.statut === "membre" && peutNommer();
    $("carte-respons").hidden = !visible;
    if (!visible) { return; }

    var liste = $("liste-respons");
    liste.textContent = "";
    var siennes = respons.lignes.filter(function (l) { return l.membreId === m.id; });

    if (!siennes.length) {
      liste.appendChild(creer("li", "ligne-respons", "Aucune responsabilité pour le moment."));
    }
    siennes.forEach(function (l) {
      var li = creer("li", "ligne-respons");
      var libelle = nomDepartement(l.deptId) + (l.statut === "en_attente" ? " — en attente de photo" : "");
      li.appendChild(creer("span", null, libelle));
      if (estPasteur()) {
        var retirer = creer("button", "bouton-texte", "Retirer");
        retirer.type = "button";
        retirer.addEventListener("click", function () { retirerResponsabilite(m, l); });
        li.appendChild(retirer);
      }
      liste.appendChild(li);
    });

    $("aide-photo-respons").hidden = !!m.photo_path;
  }

  function retirerResponsabilite(m, ligne) {
    var libelle = nomDepartement(ligne.deptId);
    if (!window.confirm("Retirer la responsabilité « " + libelle + " » à " + nomComplet(m) + " ? Les droits associés seront supprimés.")) {
      return;
    }
    SionApi.retirerResponsable(m.id, ligne.deptId)
      .then(chargerResponsables)
      .then(function () {
        afficherResponsabilites();
        redessinerInfos();
        afficherMessage($("msg-detail"), "La responsabilité a été retirée.", "ok");
      })
      .catch(function (err) {
        afficherMessage($("msg-detail"), SionApi.messageErreur(err));
      });
  }

  function initResponsabilites() {
    $("btn-nommer").addEventListener("click", function () {
      var m = detailCourant;
      if (!m) { return; }

      var deja = respons.lignes
        .filter(function (l) { return l.membreId === m.id; })
        .map(function (l) { return l.deptId; });
      var disponibles = (reference.departements || []).slice()
        .sort(function (a, b) { return a.id - b.id; })
        .filter(function (d) { return deja.indexOf(d.id) === -1; });

      if (!disponibles.length) {
        afficherMessage($("msg-detail"), "Ce membre est déjà responsable de tous les départements.", "ok");
        return;
      }

      var zone = $("nommer-deps");
      zone.textContent = "";
      disponibles.forEach(function (d) {
        var etiquette = creer("label", "ligne-case");
        var caseCochee = creer("input");
        caseCochee.type = "checkbox";
        caseCochee.value = String(d.id);
        etiquette.appendChild(caseCochee);
        etiquette.appendChild(document.createTextNode(" " + d.nom));
        zone.appendChild(etiquette);
      });

      afficherMessage($("msg-nommer"), "");
      $("form-nommer").hidden = false;
      this.hidden = true;
    });

    $("btn-nommer-annuler").addEventListener("click", function () {
      $("form-nommer").hidden = true;
      $("btn-nommer").hidden = false;
    });

    $("form-nommer").addEventListener("submit", function (e) {
      e.preventDefault();
      var m = detailCourant;
      var zone = $("msg-nommer");
      var bouton = $("btn-nommer-ok");
      if (!m) { return; }

      var ids = [];
      var cases = $("nommer-deps").querySelectorAll("input[type=checkbox]");
      for (var i = 0; i < cases.length; i++) {
        if (cases[i].checked) { ids.push(Number(cases[i].value)); }
      }
      if (!ids.length) {
        afficherMessage(zone, "Choisissez au moins un département.");
        return;
      }

      afficherMessage(zone, "");
      bouton.disabled = true;
      bouton.textContent = "Enregistrement…";

      SionApi.nommerResponsable(m.id, ids)
        .then(function (resultat) {
          return chargerResponsables().then(function () { return resultat; });
        })
        .then(function (resultat) {
          $("form-nommer").hidden = true;
          $("btn-nommer").hidden = false;
          afficherResponsabilites();
          redessinerInfos();
          var attente = resultat && resultat.en_attente > 0;
          afficherMessage(
            $("msg-detail"),
            attente
              ? "Nomination enregistrée. Elle restera en attente jusqu'à l'ajout d'une photo de profil."
              : "Nomination confirmée.",
            "ok"
          );
        })
        .catch(function (err) {
          afficherMessage(zone, SionApi.messageErreur(err));
        })
        .then(function () {
          bouton.disabled = false;
          bouton.textContent = "Confirmer la nomination";
        });
    });
  }

  function afficherDroits() {
    var m = detailCourant;
    var visible = !!m && m.statut === "membre" && estPasteur();
    $("carte-droits").hidden = !visible;
    if (!visible) { return; }

    afficherMessage($("msg-droits"), "");
    $("liste-fonctions").textContent = "";
    $("liste-autorisations").textContent = "";

    Promise.all([SionApi.chargerFonctions(m.id), SionApi.chargerAutorisations(m.id)])
      .then(function (r) {
        if (detailCourant !== m) { return; }

        FONCTIONS.forEach(function (f) {
          var etiquette = creer("label", "ligne-case");
          var caseCochee = creer("input");
          caseCochee.type = "checkbox";
          caseCochee.value = f;
          caseCochee.checked = r[0].indexOf(f) !== -1;
          etiquette.appendChild(caseCochee);
          etiquette.appendChild(document.createTextNode(" " + f));
          $("liste-fonctions").appendChild(etiquette);
        });

        r[1].catalogue.forEach(function (a) {
          var etiquette = creer("label", "ligne-case");
          var caseCochee = creer("input");
          caseCochee.type = "checkbox";
          caseCochee.setAttribute("data-code", a.code);
          caseCochee.checked = r[1].accordees.indexOf(a.code) !== -1;
          etiquette.appendChild(caseCochee);
          etiquette.appendChild(document.createTextNode(" " + a.libelle));
          $("liste-autorisations").appendChild(etiquette);
          $("liste-autorisations").appendChild(creer("p", "aide ligne-aide", a.description));
        });
      })
      .catch(function (err) {
        afficherMessage($("msg-droits"), SionApi.messageErreur(err));
      });
  }

  function initDroits() {
    $("btn-fonctions").addEventListener("click", function () {
      var m = detailCourant;
      var bouton = this;
      if (!m) { return; }

      var choisies = [];
      var cases = $("liste-fonctions").querySelectorAll("input[type=checkbox]");
      for (var i = 0; i < cases.length; i++) {
        if (cases[i].checked) { choisies.push(cases[i].value); }
      }

      bouton.disabled = true;
      SionApi.definirFonctions(m.id, choisies)
        .then(function () {
          afficherMessage($("msg-droits"), "Les fonctions ont été enregistrées.", "ok");
          return (etat.membre && m.id === etat.membre.id) ? rafraichirFiche() : null;
        })
        .catch(function (err) {
          afficherMessage($("msg-droits"), SionApi.messageErreur(err));
        })
        .then(function () { bouton.disabled = false; });
    });

    $("liste-autorisations").addEventListener("change", function (e) {
      var caseCochee = e.target;
      var code = caseCochee.getAttribute && caseCochee.getAttribute("data-code");
      var m = detailCourant;
      if (!code || !m) { return; }

      var valeur = caseCochee.checked;
      caseCochee.disabled = true;

      SionApi.definirAutorisation(m.id, code, valeur)
        .then(function () {
          afficherMessage($("msg-droits"), "L'autorisation a été enregistrée.", "ok");
          return (etat.membre && m.id === etat.membre.id) ? rafraichirFiche() : null;
        })
        .catch(function (err) {
          caseCochee.checked = !valeur;
          afficherMessage($("msg-droits"), SionApi.messageErreur(err));
        })
        .then(function () { caseCochee.disabled = false; });
    });
  }

  /* ---------- Photo : choix, cadrage, envoi ---------- */

  function messagePhoto(texteMessage, type) {
    var zone = (cible && cible.retour === "detail") ? $("msg-detail") : $("msg-fiche");
    afficherMessage(zone, texteMessage, type);
  }

  function demarrerPhoto(membre, retour) {
    cible = { membre: membre, retour: retour };
    afficherMessage($("msg-fiche"), "");
    afficherMessage($("msg-detail"), "");
    $("champ-photo").value = "";
    $("champ-photo").click();
  }

  function fermerPhoto() {
    SionPhoto.reinitialiser();
    montrer(cible && cible.retour === "detail" ? "detail" : "fiche");
  }

  function initPhoto() {
    $("btn-photo").addEventListener("click", function () {
      demarrerPhoto(etat.membre, "fiche");
    });
    $("btn-photo-detail").addEventListener("click", function () {
      if (detailCourant) { demarrerPhoto(detailCourant, "detail"); }
    });

    $("champ-photo").addEventListener("change", function () {
      var fichier = this.files && this.files[0];
      if (!fichier || !cible) { return; }

      if (PHOTO_TYPES.indexOf(fichier.type) === -1) {
        messagePhoto("Format non pris en charge. Choisissez une photo JPG, PNG ou WebP.");
        return;
      }
      if (fichier.size > PHOTO_MAX) {
        messagePhoto("La photo ne doit pas dépasser 10 Mo.");
        return;
      }

      SionPhoto.charger(fichier)
        .then(function () {
          afficherMessage($("msg-photo"), "");
          montrer("photo");
          SionPhoto.dessiner();
        })
        .catch(function () {
          messagePhoto("Cette image ne peut pas être lue. Essayez une autre photo.");
        });
    });

    $("btn-photo-annuler").addEventListener("click", fermerPhoto);

    $("btn-photo-ok").addEventListener("click", function () {
      var bouton = this;
      bouton.disabled = true;
      bouton.textContent = "Enregistrement…";
      afficherMessage($("msg-photo"), "");

      SionPhoto.exporter()
        .then(function (blob) {
          return SionApi.envoyerPhoto(cible.membre.id, blob, cible.membre.photo_path);
        })
        .then(function (chemin) {
          cible.membre.photo_path = chemin;
          if (etat.membre && etat.membre.id === cible.membre.id) {
            etat.membre.photo_path = chemin;
          }
          annuaire.charge = false;
          return chargerPhotos([chemin]);
        })
        .then(function () {
          var retour = cible.retour;
          SionPhoto.reinitialiser();
          if (retour === "detail") {
            remplirAvatar($("d-avatar"), cible.membre);
            montrer("detail");
          } else {
            remplirAvatar($("avatar"), etat.membre);
            montrer("fiche");
          }
          messagePhoto("La photo a été enregistrée.", "ok");
        })
        .catch(function (err) {
          afficherMessage($("msg-photo"), SionApi.messageErreur(err));
        })
        .then(function () {
          bouton.disabled = false;
          bouton.textContent = "Enregistrer la photo";
        });
    });
  }

  /* ---------- Espace Familles ---------- */
  function dateNaissanceTexte(date) {
    return date ? new Date(date + "T12:00:00").toLocaleDateString("fr-FR", {day:"numeric",month:"long",year:"numeric"}) : "Date inconnue";
  }
  function ageEnAnnees(date) {
    var d=new Date(date+"T12:00:00"), n=new Date(), a=n.getFullYear()-d.getFullYear();
    if(n.getMonth()<d.getMonth()||(n.getMonth()===d.getMonth()&&n.getDate()<d.getDate()))a--;
    return Math.max(0,a);
  }
  function remplirSelectConjoints(membres,valeur) {
    var select=$("fam-conjoint"); select.textContent="";
    var videOption=creer("option","","Choisir le conjoint membre…"); videOption.value=""; select.appendChild(videOption);
    membres.filter(function(m){return m.id!==etat.membre.id&&m.statut==="membre"&&m.compte_actif===true&&m.mdp_temporaire===false;})
      .sort(function(a,b){return comparer(nomComplet(a),nomComplet(b));}).forEach(function(m){var o=creer("option","",nomComplet(m));o.value=m.id;select.appendChild(o);});
    select.value=valeur||"";
  }
  function preparerPhotoEnfant(fichier) {
    return new Promise(function(resolve,reject){
      var url=URL.createObjectURL(fichier),img=new Image();
      img.onload=function(){
        try{
          var c=document.createElement("canvas");c.width=512;c.height=512;
          var ctx=c.getContext("2d"),e=Math.max(512/img.naturalWidth,512/img.naturalHeight);
          var w=img.naturalWidth*e,h=img.naturalHeight*e;
          ctx.fillStyle="#FCF4E9";ctx.fillRect(0,0,512,512);
          ctx.drawImage(img,(512-w)/2,(512-h)/2,w,h);
          c.toBlob(function(blob){URL.revokeObjectURL(url);if(blob)resolve(blob);else reject(new Error("La photo n'a pas pu être préparée."));},"image/jpeg",0.85);
        }catch(err){URL.revokeObjectURL(url);reject(err);}
      };
      img.onerror=function(){URL.revokeObjectURL(url);reject(new Error("Image illisible."));};
      img.src=url;
    });
  }

  function afficherEnfantsFamille() {
    var zone=$("fam-enfants-liste"); zone.textContent="";
    if(!familleCourante.enfants.length){zone.appendChild(creer("p","aide","Aucun enfant enregistré pour le moment."));return;}
    familleCourante.enfants.forEach(function(enfant){
      var ligne=creer("article","carte carte-enfant");
      ligne.appendChild(creer("strong","",enfant.first_name+" "+enfant.last_name));
      if(enfant.photo_path){
        chargerPhotos([enfant.photo_path]).then(function(){
          if(photos.urls[enfant.photo_path]&&ligne.isConnected){
            var photo=creer("img","photo-enfant");photo.src=photos.urls[enfant.photo_path];photo.alt="Photo de "+enfant.first_name+" "+enfant.last_name;ligne.insertBefore(photo,ligne.firstChild);
          }
        });
      }
      ligne.appendChild(creer("p","aide",dateNaissanceTexte(enfant.date_of_birth)+" · "+ageEnAnnees(enfant.date_of_birth)+" an(s)"));
      var champPhoto=creer("input","champ-photo-enfant");champPhoto.type="file";champPhoto.accept="image/jpeg,image/png,image/webp";champPhoto.setAttribute("aria-label","Ajouter ou changer la photo de "+enfant.first_name);
      champPhoto.addEventListener("change",function(){
        var fichier=this.files&&this.files[0];if(!fichier)return;
        if(["image/jpeg","image/png","image/webp"].indexOf(fichier.type)===-1||fichier.size>10*1024*1024){afficherMessage($("msg-familles"),"Choisissez une photo JPG, PNG ou WebP de 10 Mo maximum.");this.value="";return;}
        champPhoto.disabled=true;
        preparerPhotoEnfant(fichier).then(function(blob){return SionApi.envoyerPhotoEnfant(enfant.id,blob,enfant.photo_path);})
          .then(function(chemin){enfant.photo_path=chemin;photos.urls[chemin]=null;delete photos.urls[chemin];return chargerPhotos([chemin]);})
          .then(function(){afficherEnfantsFamille();afficherMessage($("msg-familles"),"La photo de "+enfant.first_name+" a été mise à jour.","ok");})
          .catch(function(err){afficherMessage($("msg-familles"),SionApi.messageErreur(err));})
          .then(function(){champPhoto.disabled=false;champPhoto.value="";});
      });
      ligne.appendChild(champPhoto);
      var supprimer=creer("button","bouton bouton-secondaire","Retirer");supprimer.type="button";
      supprimer.addEventListener("click",function(){
        if(!window.confirm("Retirer "+enfant.first_name+" "+enfant.last_name+" de cette fiche familiale ?"))return;
        supprimer.disabled=true;
        SionApi.supprimerEnfant(enfant.id).then(function(){return SionApi.chargerFamille(etat.membre.id);})
          .then(function(r){familleCourante.enfants=r.enfants||[];$("fam-enfants").value=familleCourante.enfants.length?"oui":"non";$("fam-enfants-form-bloc").hidden=!familleCourante.enfants.length;return SionApi.enregistrerProfilFamille(etat.membre.id,{spouse_member_id:familleCourante.profil.spouse_member_id||null,spouse_name:familleCourante.profil.spouse_name||null,has_children:familleCourante.enfants.length>0});})
          .then(function(){familleCourante.profil.has_children=familleCourante.enfants.length>0;afficherEnfantsFamille();afficherArbreFamille();})
          .catch(function(err){afficherMessage($("msg-familles"),SionApi.messageErreur(err));supprimer.disabled=false;});
      }); ligne.appendChild(supprimer);zone.appendChild(ligne);
    });
  }
  function afficherArbreFamille() {
    var zone=$("fam-arbre");zone.textContent="";
    var couple=creer("div","fam-arbre-couple");
    couple.appendChild(creer("div","fam-arbre-personne",nomComplet(etat.membre)));
    var profil=familleCourante.profil||{},conjoint=null;
    if(profil.spouse_member_id)conjoint=familleCourante.membres.filter(function(m){return m.id===profil.spouse_member_id;})[0];
    var nomConjoint=conjoint?nomComplet(conjoint):(profil.spouse_name||"");
    if(nomConjoint)couple.appendChild(creer("div","fam-arbre-personne",nomConjoint));
    zone.appendChild(couple);
    if(familleCourante.enfants.length){
      zone.appendChild(creer("div","fam-arbre-lien","│"));
      var enfants=creer("div","fam-arbre-enfants");
      familleCourante.enfants.forEach(function(e){enfants.appendChild(creer("div","fam-arbre-enfant",e.first_name+" "+e.last_name));});
      zone.appendChild(enfants);
    }else zone.appendChild(creer("p","aide","Les enfants apparaîtront ici après leur enregistrement."));
  }

  function chargerEspaceFamilles() {
    if(!etat.membre)return;
    $("fam-nom-membre").textContent=nomComplet(etat.membre);
    $("fam-situation").textContent=etat.membre.situation_matrimoniale||"Situation matrimoniale non renseignée";
    afficherMessage($("msg-familles"),"");
    Promise.all([SionApi.chargerFamille(etat.membre.id),SionApi.listerMembres()]).then(function(r){
      familleCourante.profil=r[0].profil||{};familleCourante.enfants=r[0].enfants||[];familleCourante.membres=r[1]||[];
      var marie=etat.membre.situation_matrimoniale==="Marié(e)";
      $("fam-conjoint-bloc").hidden=!marie;
      $("fam-conjoint-membre").value=familleCourante.profil.spouse_member_id?"oui":"non";
      remplirSelectConjoints(familleCourante.membres,familleCourante.profil.spouse_member_id);
      $("fam-conjoint-select-bloc").hidden=!marie||$("fam-conjoint-membre").value!=="oui";
      $("fam-conjoint-nom-bloc").hidden=!marie||$("fam-conjoint-membre").value!=="non";
      $("fam-conjoint-nom").value=familleCourante.profil.spouse_name||"";
      $("fam-enfants").value=familleCourante.enfants.length||familleCourante.profil.has_children?"oui":"non";
      $("fam-enfants-form-bloc").hidden=$("fam-enfants").value!=="oui";afficherEnfantsFamille();afficherArbreFamille();
    }).catch(function(err){afficherMessage($("msg-familles"),SionApi.messageErreur(err));});
  }
  function chargerAnnuaireFamilles() {
    var zone=$("fam-annuaire-liste");zone.textContent="";
    if(!peutGerer()){$("fam-annuaire-bloc").hidden=true;return;}
    $("fam-annuaire-bloc").hidden=false;
    SionApi.listerFamilles().then(function(data){
      var membres={};data.membres.forEach(function(m){membres[m.id]=m;});
      var enfantsDeja={};
      if(!data.profils.length){zone.appendChild(creer("p","aide","Aucune fiche familiale enregistrée."));return;}
      var famillesTraitees={};
      data.profils.forEach(function(p){
        var cleFamille=[p.member_id,p.spouse_member_id||""].sort().join(":");
        if(famillesTraitees[cleFamille])return;famillesTraitees[cleFamille]=true;
        var m=membres[p.member_id];if(!m)return;
        var conjoint=p.spouse_member_id?membres[p.spouse_member_id]:null;
        var nom=nomComplet(m)+(conjoint?" et "+nomComplet(conjoint):(p.spouse_name?" et "+p.spouse_name:""));
        var enfants=data.enfants.filter(function(e){return e.parent_member_id===p.member_id||e.second_parent_member_id===p.member_id;});
        var carte=creer("article","carte carte-enfant");
        carte.appendChild(creer("strong","",nom));
        if(enfants.length){
          var liste=creer("ul","");
          enfants.forEach(function(e){
            if(enfantsDeja[e.id])return;enfantsDeja[e.id]=true;
            var li=creer("li","",e.first_name+" "+e.last_name+" · "+dateNaissanceTexte(e.date_of_birth)+" · "+ageEnAnnees(e.date_of_birth)+" an(s)");
            liste.appendChild(li);
          });
          carte.appendChild(liste);
        }else carte.appendChild(creer("p","aide","Aucun enfant renseigné."));
        zone.appendChild(carte);
      });
    }).catch(function(err){afficherMessage($("msg-familles"),SionApi.messageErreur(err));});
  }

  function ouvrirFamilles(){montrer("familles");chargerEspaceFamilles();chargerAnnuaireFamilles();}
  function initialiserFamilles() {
    $("fam-enfant-naissance").max = new Date().toISOString().slice(0, 10);
    $("fam-conjoint-membre").addEventListener("change",function(){$("fam-conjoint-select-bloc").hidden=this.value!=="oui";$("fam-conjoint-nom-bloc").hidden=this.value!=="non";});
    $("fam-enfants").addEventListener("change",function(){if(this.value==="non"&&familleCourante.enfants.length){this.value="oui";afficherMessage($("msg-familles"),"Retirez d'abord les enfants enregistrés si vous souhaitez indiquer que vous n'avez pas d'enfant.");return;}$("fam-enfants-form-bloc").hidden=this.value!=="oui";});
    $("form-famille").addEventListener("submit",function(e){
      e.preventDefault();var marie=etat.membre.situation_matrimoniale==="Marié(e)",membre=marie&&$("fam-conjoint-membre").value==="oui";
      var profil={spouse_member_id:membre?$("fam-conjoint").value:null,spouse_name:marie&&!membre?$("fam-conjoint-nom").value.trim()||null:null,has_children:$("fam-enfants").value==="oui"||familleCourante.enfants.length>0};
      if(membre&&!profil.spouse_member_id){afficherMessage($("msg-familles"),"Sélectionnez le conjoint dans la liste.");return;}
      var bouton=$("btn-famille-enregistrer");bouton.disabled=true;
      SionApi.enregistrerProfilFamille(etat.membre.id,profil).then(function(){familleCourante.profil=profil;afficherArbreFamille();afficherMessage($("msg-familles"),"Les informations familiales ont été enregistrées.","ok");})
        .catch(function(err){afficherMessage($("msg-familles"),SionApi.messageErreur(err));}).then(function(){bouton.disabled=false;});
    });
    $("form-ajout-enfant").addEventListener("submit",function(e){
      e.preventDefault();var prenom=$("fam-enfant-prenom").value.trim(),nom=$("fam-enfant-nom").value.trim(),naissance=$("fam-enfant-naissance").value;
      if(!prenom||!nom||!naissance){afficherMessage($("msg-familles"),"Renseignez le prénom, le nom et la date de naissance.");return;}
      if(naissance>new Date().toISOString().slice(0,10)){afficherMessage($("msg-familles"),"La date de naissance ne peut pas être dans le futur.");return;}
      var bouton=$("btn-enfant-ajouter");bouton.disabled=true;
      var marie=etat.membre.situation_matrimoniale==="Marié(e)",conjointMembre=marie&&$("fam-conjoint-membre").value==="oui";
      var profil={spouse_member_id:conjointMembre?$("fam-conjoint").value:null,spouse_name:marie&&!conjointMembre?$("fam-conjoint-nom").value.trim()||null:null,has_children:true};
      if(conjointMembre&&!profil.spouse_member_id){afficherMessage($("msg-familles"),"Sélectionnez le conjoint ou enregistrez d'abord les informations familiales.");bouton.disabled=false;return;}
      SionApi.enregistrerProfilFamille(etat.membre.id,profil).then(function(){familleCourante.profil=profil;return SionApi.ajouterEnfant(etat.membre.id,{first_name:prenom,last_name:nom,date_of_birth:naissance,second_parent_member_id:profil.spouse_member_id});})
        .then(function(){$("form-ajout-enfant").reset();return SionApi.chargerFamille(etat.membre.id);})
        .then(function(r){familleCourante.enfants=r.enfants||[];$("fam-enfants").value="oui";$("fam-enfants-form-bloc").hidden=false;afficherEnfantsFamille();afficherArbreFamille();afficherMessage($("msg-familles"),"L'enfant a été ajouté à la fiche familiale.","ok");})
        .catch(function(err){afficherMessage($("msg-familles"),SionApi.messageErreur(err));}).then(function(){bouton.disabled=false;});
    });
  }

  /* ---------- Module ÉCODIM ---------- */
  function ouvrirEcodim(){montrer("ecodim");chargerEspaceEcodim();}
  function chargerEspaceEcodim(){
    afficherMessage($("msg-ecodim"),"");
    SionApi.listerEnfantsEcodim().then(function(enfants){
      enfants=enfants||[];
      $("ecodim-total").textContent=String(enfants.length);
      var annee=new Date().getFullYear();
      $("ecodim-naissances").textContent=String(enfants.filter(function(e){return Number((e.date_of_birth||"").slice(0,4))===annee;}).length);
      var groupes=[0,0,0,0];
      enfants.forEach(function(e){var age=ageEnAnnees(e.date_of_birth);if(age<=5)groupes[0]++;else if(age<=11)groupes[1]++;else if(age<=17)groupes[2]++;else groupes[3]++;});
      $("ecodim-0-5").textContent=String(groupes[0]);$("ecodim-6-11").textContent=String(groupes[1]);$("ecodim-12-17").textContent=String(groupes[2]);$("ecodim-18plus").textContent=String(groupes[3]);
      var zone=$("ecodim-liste");zone.textContent="";
      if(!enfants.length){zone.appendChild(creer("p","aide","Aucun enfant enregistré dans les familles SION."));return;}
      enfants.forEach(function(e){
        var parent=Array.isArray(e.parent)?e.parent[0]:e.parent;
        var second=Array.isArray(e.second_parent)?e.second_parent[0]:e.second_parent;
        var parents=parent?(parent.prenom+" "+parent.nom):"Parent non renseigné";
        if(second)parents+=" · "+second.prenom+" "+second.nom;
        var ligne=creer("article","carte carte-enfant");
        ligne.appendChild(creer("strong","",e.first_name+" "+e.last_name));
        if(e.photo_path){
          chargerPhotos([e.photo_path]).then(function(){
            if(photos.urls[e.photo_path]&&ligne.isConnected){
              var photo=creer("img","photo-enfant");photo.src=photos.urls[e.photo_path];photo.alt="Photo de "+e.first_name+" "+e.last_name;ligne.insertBefore(photo,ligne.firstChild);
            }
          });
        }
        ligne.appendChild(creer("p","aide",dateNaissanceTexte(e.date_of_birth)+" · "+ageEnAnnees(e.date_of_birth)+" an(s)"));
        ligne.appendChild(creer("p","aide","Parent(s) : "+parents));
        zone.appendChild(ligne);
      });
    }).catch(function(err){afficherMessage($("msg-ecodim"),SionApi.messageErreur(err));});
  }


  /* ---------- Accès commun aux espaces départementaux ---------- */
  function verifierAccesDepartement(nom) {
    var departement = (reference.departements || []).filter(function (d) {
      return normaliser(d.nom) === normaliser(nom);
    })[0];
    if (!departement) {
      window.alert("Ce département n'est pas disponible.");
      return Promise.resolve(false);
    }
    return SionApi.listerResponsables().then(function (responsables) {
      var departementsMembre = Array.isArray(etat.departements) ? etat.departements : [];
      var fonctionsMembre = Array.isArray(etat.fonctions) ? etat.fonctions : [];
      var responsableActif = (responsables || []).some(function (r) {
        return Number(r.deptId) === Number(departement.id) &&
          r.membreId === etat.membre.id && r.statut === "actif";
      });
      var membreDuDepartement = departementsMembre.some(function (d) {
        return d.nom && normaliser(d.nom) === normaliser(departement.nom);
      });
      // La base conserve le libellé « Membre du Conseil » pour le département Conseil.
      var membreConseil = fonctionsMembre.indexOf("Membre du Conseil") !== -1 ||
        departementsMembre.some(function (d) {
          var nomDept = normaliser(d.nom || "");
          return nomDept === "conseil" || nomDept === "membre du conseil";
        });
      var permissionComptabilite = normaliser(departement.nom) === "comptabilite" && (Array.isArray(etat.permissions) ? etat.permissions : []).indexOf("gerer_comptabilite") !== -1;
      var accesAutorise = estPasteur() || membreConseil || membreDuDepartement || responsableActif || permissionComptabilite;
      if (!accesAutorise) {
        window.alert("Accès non autorisé : vous n'êtes pas membre de ce département et vous n'en êtes pas responsable. Seuls les membres concernés, les responsables autorisés, le Conseil et le Pasteur peuvent y accéder.");
        return false;
      }
      return true;
    }).catch(function (err) {
      window.alert("Impossible de vérifier vos autorisations. Vérifiez votre connexion puis réessayez.");
      console.error("[SION] Vérification d'accès au département :", err);
      return false;
    });
  }

  /* ---------- Tableau de bord des responsables départementaux ---------- */
  function ouvrirTableauDepartement(nom, accesDejaVerifie) {
    var departement = (reference.departements || []).filter(function (d) {
      return normaliser(d.nom) === normaliser(nom);
    })[0];
    if (!departement) {
      window.alert("Ce département n'est pas disponible.");
      return;
    }
    var ouvrir = function () {
      departementCourant = departement;
      montrer("departement");
      chargerTableauDepartement();
    };
    if (accesDejaVerifie) {
      ouvrir();
      return;
    }
    verifierAccesDepartement(nom).then(function (autorise) {
      if (autorise) ouvrir();
    });
  }

  function chargerTableauDepartement() {
    if (!departementCourant) return Promise.resolve();
    var nom = departementCourant.nom;
    $("dep-titre").textContent = nom;
    $("dep-date").textContent = new Date().toLocaleDateString("fr-FR", {
      weekday: "long", day: "numeric", month: "long", year: "numeric"
    });
    $("dep-chargement").hidden = false;
    $("dep-contenu").hidden = true;
    $("dep-erreur").hidden = true;
    var bouton = $("dep-actualiser");
    if (bouton && bouton.getAttribute("data-dep-lie") !== "oui") {
      bouton.setAttribute("data-dep-lie", "oui");
      bouton.addEventListener("click", function () {
        if (!this.disabled) {
          this.disabled = true;
          chargerTableauDepartement().then(function () { bouton.disabled = false; });
        }
      });
    }
    var recherche = $("dep-recherche");
    if (recherche && recherche.getAttribute("data-dep-lie") !== "oui") {
      recherche.setAttribute("data-dep-lie", "oui");
      recherche.addEventListener("input", rendreMembresDepartement);
    }
    return Promise.all([SionApi.listerMembres(), SionApi.listerResponsables()])
      .then(function (resultats) {
        var membres = resultats[0] || [];
        var responsables = (resultats[1] || []).filter(function (r) {
          return r.deptId === departementCourant.id && r.statut === "actif";
        });
        var actifs = membres.filter(function (m) {
          return m.statut === "membre" && m.compte_actif === true && m.mdp_temporaire !== true &&
            (m.departements || []).some(function (d) { return normaliser(d.nom) === normaliser(nom); });
        }).sort(function (a, b) { return comparer(nomComplet(a), nomComplet(b)); });
        var debutMois = new Date();
        debutMois.setDate(1);
        debutMois.setHours(0, 0, 0, 0);
        var nouveaux = actifs.filter(function (m) {
          var date = m.created_at ? new Date(m.created_at) : null;
          return date && !isNaN(date.getTime()) && date >= debutMois;
        });
        $("dep-total").textContent = String(actifs.length);
        $("dep-responsables").textContent = String(responsables.length);
        $("dep-nouveaux").textContent = String(nouveaux.length);
        var zoneResponsables = $("dep-responsables-liste");
        zoneResponsables.textContent = "";
        if (!responsables.length) {
          zoneResponsables.appendChild(creer("p", "dep-vide", "Aucun responsable actif enregistré."));
        } else {
          responsables.forEach(function (r) {
            var carte = creer("article", "dep-responsable");
            var avatar = creer("span", "dep-avatar");
            remplirAvatar(avatar, { prenom: r.prenom, nom: r.nom, photo_path: r.photo_path });
            carte.appendChild(avatar);
            carte.appendChild(creer("strong", "", [r.prenom, r.nom].filter(Boolean).join(" ")));
            carte.appendChild(creer("small", "", "Responsable du département"));
            if (r.photo_path) chargerPhotos([r.photo_path]).then(function () {
              if (photos.urls[r.photo_path] && avatar.isConnected) {
                remplirAvatar(avatar, { prenom: r.prenom, nom: r.nom, photo_path: r.photo_path });
              }
            });
            zoneResponsables.appendChild(carte);
          });
        }
        departementMembres = actifs;
        rendreMembresDepartement();
        if (window.SionDepartements && typeof window.SionDepartements.charger === "function") {
          window.SionDepartements.charger(departementCourant.id, membres, resultats[1] || []);
        }
        if (window.SionPointageGeneral && departementCourant.pointage === true) {
          var estResponsablePointage = responsables.some(function (r) { return r.membreId === etat.membre.id; });
          window.SionPointageGeneral.charger(departementCourant.id, membres, etat.membre.id, estResponsablePointage);
        } else {
          var pointageExistant = $("dep-pointage-general");
          if (pointageExistant) pointageExistant.remove();
        }
        $("dep-chargement").hidden = true;
        $("dep-contenu").hidden = false;
      })
      .catch(function (err) {
        console.error("[SION] Tableau de bord départemental :", err);
        $("dep-chargement").hidden = true;
        $("dep-erreur").textContent = "Les informations de ce département n'ont pas pu être chargées. Vérifiez la connexion puis actualisez.";
        $("dep-erreur").hidden = false;
      });
  }

  function rendreMembresDepartement() {
    var zone = $("dep-membres-liste");
    if (!zone) return;
    var membres = departementMembres || [];
    var terme = ($("dep-recherche") ? $("dep-recherche").value : "").trim().toLocaleLowerCase("fr-FR");
    membres = membres.filter(function (m) {
      return !terme || nomComplet(m).toLocaleLowerCase("fr-FR").indexOf(terme) !== -1;
    });
    zone.textContent = "";
    if (!membres.length) {
      zone.appendChild(creer("p", "dep-vide", "Aucun membre ne correspond à cette recherche."));
      return;
    }
    membres.forEach(function (m) {
      var ligne = creer("article", "dep-membre");
      var avatar = creer("span", "dep-avatar");
      remplirAvatar(avatar, m);
      ligne.appendChild(avatar);
      var texteMembre = creer("span", "dep-membre-texte");
      texteMembre.appendChild(creer("strong", "", nomComplet(m)));
      var affectation = (m.departements || []).filter(function (d) {
        return normaliser(d.nom) === normaliser(departementCourant.nom);
      })[0];
      texteMembre.appendChild(creer("small", "", affectation && affectation.principal ? "Département principal" : "Département secondaire"));
      ligne.appendChild(texteMembre);
      if (m.photo_path) chargerPhotos([m.photo_path]).then(function () {
        if (photos.urls[m.photo_path] && avatar.isConnected) remplirAvatar(avatar, m);
      });
      zone.appendChild(ligne);
    });
  }

  /* ---------- Module Ordre et Accueil : équipe ---------- */
  function ouvrirOrdreAccueil(){montrer("ordre-accueil");chargerEquipeOrdreAccueil();}
  function chargerEquipeOrdreAccueil(){
    $("btn-oa-membres").hidden = !peutGerer();
    afficherMessage($("msg-oa-equipe"),"");
    $("oa-invitations-bloc").hidden = !peutGerer();
    $("oa-invitations-stats").hidden = !peutGerer();
    if(peutGerer()){
      SionApi.listerBilanInvitations().then(function(lignes){
        var groupes={};
        (lignes||[]).forEach(function(x){
          if(!groupes[x.invited_by_member_id])groupes[x.invited_by_member_id]={nom:x.invitant,total:0,invites:[]};
          groupes[x.invited_by_member_id].total++;groupes[x.invited_by_member_id].invites.push(x.invite);
        });
        var classement=Object.keys(groupes).map(function(k){return groupes[k];}).sort(function(a,b){return b.total-a.total;});
        $("oa-invites").textContent=String((lignes||[]).length);
        $("oa-invitants").textContent=String(classement.length);
        var liste=$("oa-invitations-liste");liste.textContent="";
        if(!classement.length){liste.appendChild(creer("p","aide","Aucune invitation attribuée pour le moment."));return;}
        classement.forEach(function(g){
          var carte=creer("article","carte carte-enfant");
          carte.appendChild(creer("strong","",g.nom+" · "+g.total+" personne(s) invitée(s)"));
          carte.appendChild(creer("p","aide",g.invites.join(", ")));
          liste.appendChild(carte);
        });
      }).catch(function(err){afficherMessage($("msg-oa-equipe"),SionApi.messageErreur(err));});
    }
    SionApi.listerEquipeOrdreAccueil().then(function(equipe){
      $("oa-total").textContent=String(equipe.length);
      $("oa-responsables").textContent=String(equipe.filter(function(m){return m.responsable_ordre_accueil;}).length);
      var zone=$("oa-equipe-liste");zone.textContent="";
      if(!equipe.length){zone.appendChild(creer("p","aide","Aucun membre n'est encore affecté au département Ordre et Accueil."));return;}
      equipe.sort(function(a,b){return comparer(nomComplet(a),nomComplet(b));}).forEach(function(m){
        var carte=creer("article","carte carte-equipe-oa");
        var avatar=creer("span","avatar-equipe-oa");remplirAvatar(avatar,m);carte.appendChild(avatar);
        if(m.photo_path)chargerPhotos([m.photo_path]).then(function(){if(photos.urls[m.photo_path]&&avatar.isConnected){remplirAvatar(avatar,m);}});
        carte.appendChild(creer("strong","",nomComplet(m)));
        var roles=m.fonctions&&m.fonctions.length?m.fonctions.join(" · "):"Membre de l'équipe";
        carte.appendChild(creer("p","aide",roles));
        if(m.responsable_ordre_accueil)carte.appendChild(creer("span","badge-responsable-oa","Responsable du département"));
        else if(m.departement_principal)carte.appendChild(creer("span","badge-responsable-oa","Affectation principale"));
        zone.appendChild(carte);
      });
    }).catch(function(err){afficherMessage($("msg-oa-equipe"),SionApi.messageErreur(err));});
  }
  function initialiserOrdreAccueil(){
    $("btn-oa-actualiser").addEventListener("click",chargerEquipeOrdreAccueil);
    $("btn-oa-membres").addEventListener("click",ouvrirMembres);
  }

  /* ---------- Formulaire : ajout et modification d'une fiche ---------- */

  function formaterSaisieTelephone(valeur) {
    var chiffres = valeur.replace(/\D/g, "");
    if (chiffres.length > 10 && chiffres.indexOf("225") === 0) {
      chiffres = chiffres.slice(3);
    }
    chiffres = chiffres.slice(0, 10);
    return chiffres.replace(/(\d{2})(?=\d)/g, "$1 ");
  }

  function basculerPassage() {
    if (modeFiche.type !== "creation") { return; }
    var passage = $("a-passage").checked;
    $("a-membre-seulement").hidden = passage;
    $("a-invitation-bloc").hidden = false;
    $("a-invitation-question").hidden = passage;
    $("a-inviteur-bloc").hidden = passage ? false : $("a-invite").value !== "oui";
    $("a-aide-passage").hidden = !passage;
  }

  function mettreAJourSecondaires() {
    var principal = $("a-dept").value;
    var cases = $("a-secondaires").querySelectorAll("input[type=checkbox]");
    for (var i = 0; i < cases.length; i++) {
      var identique = principal !== "" && cases[i].value === principal;
      if (identique) { cases[i].checked = false; }
      cases[i].disabled = identique;
    }
  }

  function preparerFormulaire() {
    $("form-ajout").reset();
    remplirSelect($("a-situation"), optionsSituations(), "Choisir…", "");
    remplirSelect($("a-bapteme-eau"), optionsOuiNon(), "Choisir…", "");
    remplirSelect($("a-bapteme-esprit"), optionsOuiNon(), "Choisir…", "");
    remplirSelect($("a-commune"), optionsCommunes(), "Choisir…", "");
    remplirSelect($("a-dept"), optionsDepartements(), "Aucun", "");

    var zone = $("a-secondaires");
    zone.textContent = "";
    optionsDepartements().forEach(function (d) {
      var etiquette = creer("label", "ligne-case");
      var caseCochee = creer("input");
      caseCochee.type = "checkbox";
      caseCochee.value = d.valeur;
      caseCochee.setAttribute("data-nom", d.libelle);
      etiquette.appendChild(caseCochee);
      etiquette.appendChild(document.createTextNode(" " + d.libelle));
      zone.appendChild(etiquette);
    });

    var selectInviteur = $("a-inviteur");
    selectInviteur.textContent = "";
    var choixInviteur = creer("option", "", "Choisir le membre…");
    choixInviteur.value = "";
    selectInviteur.appendChild(choixInviteur);
    (annuaire.membres || []).filter(function (m) {
      return m.statut === "membre" && m.compte_actif === true && m.mdp_temporaire === false;
    }).sort(function (a, b) { return comparer(nomComplet(a), nomComplet(b)); }).forEach(function (m) {
      var option = creer("option", "", nomComplet(m));
      option.value = m.id;
      selectInviteur.appendChild(option);
    });
    $("a-invite").value = "non";
    $("a-invitation-bloc").hidden = false;
    $("a-invitation-question").hidden = false;
    $("a-inviteur-bloc").hidden = true;
    afficherMessage($("msg-ajout"), "");
  }

  function ouvrirAjout() {
    modeFiche = { type: "creation" };
    preparerFormulaire();
    $("titre-fiche").textContent = "Nouvelle fiche";
    $("btn-creer").textContent = "Enregistrer la fiche";
    $("a-ligne-passage").hidden = false;
    $("a-email-bloc").hidden = false;
    $("a-invitation-bloc").hidden = false;
    $("a-invitation-question").hidden = false;
    $("a-inviteur-bloc").hidden = $("a-invite").value !== "oui";
    basculerPassage();
    montrer("ajout");
  }

  function ouvrirModification() {
    var m = detailCourant;
    if (!m) { return; }
    afficherMessage($("msg-detail"), "");

    SionApi.detailPrive(m.id)
      .then(function (c) {
        c = c || {};
        modeFiche = { type: "modification", membre: m };
        preparerFormulaire();

        $("titre-fiche").textContent = "Modifier la fiche";
        $("btn-creer").textContent = "Enregistrer les modifications";
        $("a-ligne-passage").hidden = true;
        $("a-aide-passage").hidden = true;
        $("a-invitation-bloc").hidden = true;
        $("a-inviteur-bloc").hidden = true;
        $("a-email-bloc").hidden = true;
        $("a-invitation-bloc").hidden = true;
        $("a-membre-seulement").hidden = (m.statut !== "membre");

        $("a-prenom").value = m.prenom || "";
        $("a-nom").value = m.nom || "";
        $("a-tel").value = formaterSaisieTelephone((c.telephone || "").replace(/^\+225/, ""));
        $("a-whatsapp").checked = !!c.telephone_whatsapp;
        remplirSelect($("a-situation"), optionsSituations(), "Choisir…", m.situation_matrimoniale || "");
        remplirSelect($("a-commune"), optionsCommunes(), "Choisir…", m.commune || "");
        $("a-quartier").value = m.quartier || "";
        $("a-bapteme-eau").value = depuisBooleen(c.bapteme_eau);
        $("a-bapteme-esprit").value = depuisBooleen(c.bapteme_esprit);

        var principal = nomDepartementPrincipal(m.departements);
        var dep = (reference.departements || []).filter(function (d) { return d.nom === principal; })[0];
        $("a-dept").value = dep ? String(dep.id) : "";

        var secondaires = m.departements
          .filter(function (d) { return !d.principal; })
          .map(function (d) { return d.nom; });
        var cases = $("a-secondaires").querySelectorAll("input[type=checkbox]");
        for (var i = 0; i < cases.length; i++) {
          cases[i].checked = secondaires.indexOf(cases[i].getAttribute("data-nom")) !== -1;
        }
        mettreAJourSecondaires();

        montrer("ajout");
      })
      .catch(function (err) {
        afficherMessage($("msg-detail"), SionApi.messageErreur(err));
      });
  }

  function departementsChoisis() {
    var secondaires = [];
    var cases = $("a-secondaires").querySelectorAll("input[type=checkbox]");
    for (var i = 0; i < cases.length; i++) {
      if (cases[i].checked) { secondaires.push(Number(cases[i].value)); }
    }
    return secondaires;
  }

  function enregistrerModification(valeurs, zone, bouton) {
    var m = modeFiche.membre;

    SionApi.modifierMembre(m.id, {
      prenom: valeurs.prenom,
      nom: valeurs.nom,
      situation_matrimoniale: $("a-situation").value || null,
      commune: $("a-commune").value || null,
      quartier: $("a-quartier").value.trim() || null
    })
      .then(function () {
        return SionApi.modifierPrive(m.id, {
          telephone: "+225" + valeurs.chiffres,
          bapteme_eau: versBooleen($("a-bapteme-eau").value),
          bapteme_esprit: versBooleen($("a-bapteme-esprit").value),
          telephone_whatsapp: $("a-whatsapp").checked
        });
      })
      .then(function () {
        if (m.statut !== "membre") { return null; }
        return SionApi.definirDepartements(
          m.id,
          $("a-dept").value ? Number($("a-dept").value) : null,
          departementsChoisis()
        );
      })
      .then(function () {
        return chargerAnnuaire();
      })
      .then(function () {
        ouvrirDetail(m.id);
        afficherMessage($("msg-detail"), "Les modifications ont été enregistrées.", "ok");
        if (etat.membre && etat.membre.id === m.id) {
          return rafraichirFiche();
        }
        return null;
      })
      .catch(function (err) {
        afficherMessage(zone, SionApi.messageErreur(err));
      })
      .then(function () {
        bouton.disabled = false;
        bouton.textContent = "Enregistrer les modifications";
      });
  }

  function initAjout() {
    $("a-passage").addEventListener("change", basculerPassage);
    $("a-invite").addEventListener("change", function () {
      $("a-inviteur-bloc").hidden = this.value !== "oui" && !$("a-passage").checked;
    });
    $("a-dept").addEventListener("change", mettreAJourSecondaires);
    $("a-tel").addEventListener("input", function () {
      this.value = formaterSaisieTelephone(this.value);
    });
    $("btn-modifier-autre").addEventListener("click", ouvrirModification);

    $("btn-annuler-ajout").addEventListener("click", function () {
      if (modeFiche.type === "modification" && detailCourant) {
        montrer("detail");
      } else {
        ouvrirMembres();
      }
    });

    $("form-ajout").addEventListener("submit", function (e) {
      e.preventDefault();
      var zone = $("msg-ajout");
      var bouton = $("btn-creer");

      var prenom = $("a-prenom").value.trim();
      var nom = $("a-nom").value.trim();
      var chiffres = $("a-tel").value.replace(/\D/g, "");
      var passage = modeFiche.type === "creation" && $("a-passage").checked;

      if (!prenom || !nom) {
        afficherMessage(zone, "Le prénom et le nom sont obligatoires.");
        return;
      }
      if (chiffres.length !== 10) {
        afficherMessage(zone, "Le numéro doit comporter 10 chiffres après +225.");
        return;
      }
      var emailSaisi = $("a-email").value.trim().toLowerCase();
      if (modeFiche.type === "creation" && !passage && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emailSaisi)) {
        afficherMessage(zone, "Une adresse e-mail valide est nécessaire pour envoyer l'accès à l'application.");
        return;
      }
      if (modeFiche.type === "creation" && !passage && $("a-invite").value === "oui" && !$("a-inviteur").value) {
        afficherMessage(zone, "Sélectionnez le membre qui a invité cette personne.");
        return;
      }

      if (modeFiche.type === "modification") {
        afficherMessage(zone, "");
        bouton.disabled = true;
        bouton.textContent = "Enregistrement…";
        enregistrerModification({ prenom: prenom, nom: nom, chiffres: chiffres }, zone, bouton);
        return;
      }

      var doublon = annuaire.membres.some(function (m) {
        return normaliser(nomComplet(m)) === normaliser(prenom + " " + nom);
      });
      if (doublon && !window.confirm("Une fiche « " + prenom + " " + nom + " » existe déjà. Créer quand même cette nouvelle fiche ?")) {
        return;
      }

      afficherMessage(zone, "");
      bouton.disabled = true;
      bouton.textContent = "Enregistrement…";

      SionApi.creerFiche({
        nom: nom,
        prenom: prenom,
        telephone: "+225" + chiffres,
        situation: $("a-situation").value || null,
        baptemeEau: versBooleen($("a-bapteme-eau").value),
        baptemeEsprit: versBooleen($("a-bapteme-esprit").value),
        commune: $("a-commune").value || null,
        quartier: $("a-quartier").value.trim() || null,
        dePassage: passage,
        email: passage ? null : emailSaisi,
        deptPrincipal: (!passage && $("a-dept").value) ? Number($("a-dept").value) : null,
        deptSecondaires: passage ? [] : departementsChoisis(),
        telephoneWhatsapp: $("a-whatsapp").checked,
        aEteInvite: passage ? !!$("a-inviteur").value : $("a-invite").value === "oui",
        invitePar: $("a-inviteur").value || null
      })
        .then(function (membreId) {
          if (passage) return { membreId: membreId, invitationEnvoyee: false, erreurInvitation: null };
          return SionApi.creerCompte(membreId, emailSaisi, "creer").then(
            function () { return { membreId: membreId, invitationEnvoyee: true, erreurInvitation: null }; },
            function (err) { return { membreId: membreId, invitationEnvoyee: false, erreurInvitation: err }; }
          );
        })
        .then(function (resultat) {
          annuaire.charge = false;
          return ouvrirMembres().then(function () { return resultat; });
        })
        .then(function (resultat) {
          if (resultat.erreurInvitation) {
            afficherMessage($("msg-membres"), "La fiche a été créée, mais l'accès n'a pas pu être envoyé. Ouvrez la fiche dans « En attente » pour réessayer. " + SionApi.messageErreur(resultat.erreurInvitation));
          } else if (resultat.invitationEnvoyee) {
            afficherMessage($("msg-membres"), "La fiche de " + prenom + " " + nom + " a été créée et l'accès a été envoyé par e-mail.", "ok");
          } else {
            afficherMessage($("msg-membres"), "La personne de passage a été enregistrée sans compte.", "ok");
          }
        })
        .catch(function (err) {
          afficherMessage(zone, SionApi.messageErreur(err));
        })
        .then(function () {
          bouton.disabled = false;
          bouton.textContent = "Enregistrer la fiche";
        });
    });
  }

  /* ---------- Aide et support ---------- */

  function peutSupport() {
    return estPasteur() || etat.permissions.indexOf("gerer_support") !== -1;
  }

  function ouvrirAide() {
    $("li-tickets-recus").hidden = !peutSupport();
    montrer("aide");
  }

  function ouvrirSignalement(origine) {
    origineSignalement = origine || "aide";
    $("signaler-sujet").value = "";
    $("signaler-description").value = "";
    majCompteur($("signaler-description"), $("signaler-compteur"), 2000);
    afficherMessage($("msg-signaler"), "");
    $("signaler-contexte").textContent = contexteSignalement
      ? "Page concernée : " + contexteSignalement + " (enregistrée automatiquement)."
      : "";
    montrer("signaler");
  }

  function dessinerListeTickets(zone, lignes, avecAuteur) {
    zone.textContent = "";
    lignes.sort(plusRecentD).forEach(function (tk) {
      var li = creer("li");
      var bouton = creer("button", "item-membre");
      bouton.type = "button";
      var bloc = creer("span", "item-texte");
      var titre = creer("strong", null, extrait(tk.sujet, 60));
      titre.appendChild(creer("span", "badge", STATUTS_TICKET[tk.statut] || tk.statut));
      bloc.appendChild(titre);
      var sous = (avecAuteur ? (nomComplet(tk) || "Membre") + " · " : "") + dateHeure(tk.created_at);
      bloc.appendChild(creer("span", "item-sous", sous));
      bouton.appendChild(bloc);
      bouton.addEventListener("click", function () { ouvrirTicket(tk, avecAuteur ? "recus" : "mes"); });
      li.appendChild(bouton);
      zone.appendChild(li);
    });
  }

  function ouvrirMesTickets() {
    afficherMessage($("msg-tickets"), "");
    montrer("tickets");
    return SionApi.listerMesTickets(etat.membre.id)
      .then(function (lignes) {
        tickets.mes = lignes;
        dessinerListeTickets($("liste-mes-tickets"), tickets.mes.slice(), false);
        $("tickets-vide").hidden = tickets.mes.length > 0;
      })
      .catch(function (err) { afficherMessage($("msg-tickets"), SionApi.messageErreur(err)); });
  }

  function dessinerTicketsRecus() {
    var filtre = $("filtre-ticket").value;
    var lignes = tickets.recus.filter(function (tk) { return filtre === "tous" || tk.statut === filtre; });
    $("compteur-ticket").textContent = lignes.length + (lignes.length > 1 ? " signalements" : " signalement");
    dessinerListeTickets($("liste-tickets-recus"), lignes.slice(), true);
    $("tickets-recus-vide").hidden = lignes.length > 0;
  }

  function ouvrirTicketsRecus() {
    afficherMessage($("msg-tickets-recus"), "");
    montrer("tickets-recus");
    return SionApi.listerTicketsRecus()
      .then(function (lignes) {
        tickets.recus = lignes;
        dessinerTicketsRecus();
      })
      .catch(function (err) { afficherMessage($("msg-tickets-recus"), SionApi.messageErreur(err)); });
  }

  function chargerMessagesTicket() {
    var tk = ticketCourant;
    if (!tk) { return Promise.resolve(); }
    return SionApi.listerMessagesTicket(tk.id)
      .then(function (lignes) {
        if (ticketCourant !== tk) { return; }
        var estAuteur = tk.auteur === etat.membre.id;
        var zone = $("tk-messages");
        zone.textContent = "";

        lignes.sort(function (a, b) { return a.created_at < b.created_at ? -1 : 1; }).forEach(function (m) {
          var moi = m.expediteur === etat.membre.id;
          var qui = m.du_support ? "Support" : (nomComplet(tk) || "Le membre");
          if (moi) { qui = "Vous"; }
          if (!moi && !m.du_support && estAuteur) { qui = "Vous"; }
          var bloc = creer("div", "message-priere" + (moi ? " moi" : ""));
          bloc.appendChild(creer("p", "qui", qui + " · " + dateHeure(m.created_at)));
          bloc.appendChild(creer("p", "texte-long", m.contenu));
          zone.appendChild(bloc);
        });

        var support = peutSupport();
        var reponseSupport = lignes.some(function (m) { return m.du_support; });
        var peutEcrire = support || reponseSupport;
        $("tk-aucun-message").hidden = lignes.length > 0;
        $("tk-attente-support").hidden = peutEcrire;
        $("form-tk-message").hidden = !peutEcrire;
      })
      .catch(function (err) { afficherMessage($("msg-ticket"), SionApi.messageErreur(err)); });
  }

  function ouvrirTicket(tk, origine) {
    origineTicket = origine;
    ticketCourant = tk;
    var auteur = tk.auteur === etat.membre.id;

    $("tk-sujet").textContent = tk.sujet;
    $("tk-auteur").hidden = auteur;
    $("tk-auteur").textContent = auteur ? "" : "Signalement de " + (nomComplet(tk) || "un membre");
    $("tk-date").textContent = "Envoyé le " + dateHeure(tk.created_at);
    $("tk-contexte").hidden = !tk.contexte;
    $("tk-contexte").textContent = tk.contexte ? "Page concernée : " + tk.contexte : "";
    $("tk-statut").textContent = STATUTS_TICKET[tk.statut] || tk.statut;
    $("tk-description").textContent = tk.description;
    $("tk-statuts").hidden = !peutSupport();
    $("tk-select-statut").value = tk.statut;
    $("tk-message").value = "";
    $("tk-messages").textContent = "";
    $("tk-aucun-message").hidden = true;
    $("tk-attente-support").hidden = true;
    $("form-tk-message").hidden = true;
    afficherMessage($("msg-ticket"), "");
    afficherMessage($("msg-tk-message"), "");
    montrer("ticket");
    chargerMessagesTicket();
  }

  function initAide() {
    $("menu-aide").addEventListener("click", ouvrirAide);
    $("menu-faq").addEventListener("click", function () { montrer("faq"); });
    $("menu-guide").addEventListener("click", function () { montrer("guide"); });
    $("menu-aide-contacts").addEventListener("click", ouvrirContacts);
    $("menu-signaler").addEventListener("click", function () {
      contexteSignalement = "";
      ouvrirSignalement("aide");
    });
    $("menu-mes-tickets").addEventListener("click", ouvrirMesTickets);
    $("menu-tickets-recus").addEventListener("click", ouvrirTicketsRecus);
    $("filtre-ticket").addEventListener("change", dessinerTicketsRecus);

    // « Signaler » : accessible depuis toutes les pages, la page concernée est enregistrée
    var signalerPlus = $("menu-signaler-plus");
    if (signalerPlus) {
      signalerPlus.addEventListener("click", function () {
        contexteSignalement = "";
        ouvrirSignalement("plus");
      });
    }

    $("signaler-description").addEventListener("input", function () {
      majCompteur(this, $("signaler-compteur"), 2000);
    });

    $("form-signaler").addEventListener("submit", function (e) {
      e.preventDefault();
      var zone = $("msg-signaler");
      var bouton = $("btn-signaler-envoyer");
      var sujet = $("signaler-sujet").value.trim();
      var description = $("signaler-description").value.trim();

      if (sujet.length < 3) {
        afficherMessage(zone, "Le sujet doit comporter au moins 3 caractères.");
        return;
      }
      if (description.length < 5) {
        afficherMessage(zone, "Décrivez le problème en quelques mots (5 caractères minimum).");
        return;
      }

      afficherMessage(zone, "");
      bouton.disabled = true;
      bouton.textContent = "Envoi…";

      SionApi.creerTicket(sujet, description, contexteSignalement)
        .then(function () { return ouvrirMesTickets(); })
        .then(function () {
          afficherMessage($("msg-tickets"), "Votre signalement a été envoyé. Le support vous répondra ici.", "ok");
        })
        .catch(function (err) { afficherMessage(zone, SionApi.messageErreur(err)); })
        .then(function () {
          bouton.disabled = false;
          bouton.textContent = "Envoyer le signalement";
        });
    });

    $("btn-tk-statut").addEventListener("click", function () {
      var tk = ticketCourant;
      var bouton = this;
      if (!tk) { return; }
      var statut = $("tk-select-statut").value;
      bouton.disabled = true;
      SionApi.changerStatutTicket(tk.id, statut)
        .then(function () {
          tk.statut = statut;
          $("tk-statut").textContent = STATUTS_TICKET[statut];
          afficherMessage($("msg-ticket"), "Le statut est mis à jour : " + STATUTS_TICKET[statut] + ".", "ok");
        })
        .catch(function (err) { afficherMessage($("msg-ticket"), SionApi.messageErreur(err)); })
        .then(function () { bouton.disabled = false; });
    });

    $("form-tk-message").addEventListener("submit", function (e) {
      e.preventDefault();
      var tk = ticketCourant;
      var zone = $("msg-tk-message");
      var bouton = $("btn-tk-envoyer");
      var contenu = $("tk-message").value.trim();
      if (!tk) { return; }

      if (!contenu) {
        afficherMessage(zone, "Écrivez votre message.");
        return;
      }

      afficherMessage(zone, "");
      bouton.disabled = true;
      SionApi.envoyerMessageTicket(tk.id, contenu)
        .then(function () {
          $("tk-message").value = "";
          // une réponse du support fait passer un signalement « nouveau » en « en cours »
          if (peutSupport() && tk.statut === "nouveau") { tk.statut = "en_cours"; }
          $("tk-statut").textContent = STATUTS_TICKET[tk.statut] || tk.statut;
          $("tk-select-statut").value = tk.statut;
          return chargerMessagesTicket();
        })
        .catch(function (err) { afficherMessage(zone, SionApi.messageErreur(err)); })
        .then(function () { bouton.disabled = false; });
    });
  }

  /* ---------- Contacts de l'Église et bouton Soutenir ---------- */

  function urlSure(u) {
    return (typeof u === "string" && /^https:\/\/[^\s]+$/i.test(u)) ? u : "";
  }

  function emailSur(e) {
    return (typeof e === "string" && /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(e)) ? e : "";
  }

  function numeroSur(n) {
    return (typeof n === "string" && /^\+225\d{10}$/.test(n)) ? n : "";
  }

  function peutContacts() {
    return estPasteur() || etat.permissions.indexOf("gerer_contacts") !== -1;
  }

  function majSoutien() {
    var lien = parametres.ligne ? urlSure(parametres.ligne.lien_wave) : "";
    var connecte = VUES_CONNECTEES.indexOf(vueActuelle) !== -1;
    var visible = lien !== "" && connecte;
    var bouton = $("btn-soutien");

    if (lien) {
      bouton.setAttribute("href", lien);
    } else {
      bouton.removeAttribute("href");
    }
    bouton.hidden = !visible;

    document.body.classList.remove("avec-onglets");
    document.body.classList.toggle("avec-soutien", visible);
  }

  function rafraichirParametres() {
    return SionApi.listerParametres().then(function (p) {
      parametres = { ligne: p.ligne, reseaux: p.reseaux };
      majSoutien();
    });
  }

  function chargerParametres() {
    return rafraichirParametres().catch(function () { /* le bouton reste masqué */ });
  }

  function lienMaps() {
    var p = parametres.ligne || {};
    var lien = urlSure(p.lien_maps);
    if (lien) { return lien; }
    if (typeof p.coordonnees_gps === "string" && /^-?\d{1,2}(\.\d+)?, ?-?\d{1,3}(\.\d+)?$/.test(p.coordonnees_gps)) {
      return "https://www.google.com/maps?q=" + encodeURIComponent(p.coordonnees_gps.replace(/\s+/g, ""));
    }
    return "";
  }

  function ajouterLien(parent, texteLien, href, externe) {
    var a = creer("a", "lien-contact", texteLien);
    a.setAttribute("href", href);
    if (externe) {
      a.setAttribute("target", "_blank");
      a.setAttribute("rel", "noopener noreferrer");
    }
    parent.appendChild(a);
  }

  function adresseTexte() {
    var p = parametres.ligne || {};
    return [p.adresse, p.quartier, p.ville, p.pays].filter(Boolean).join(", ");
  }

  function partagerPosition() {
    var lien = lienMaps();
    var zone = $("msg-contacts");
    if (!lien) { return; }
    var texteP = "Église SION" + (adresseTexte() ? " — " + adresseTexte() : "");

    if (navigator.share) {
      navigator.share({ title: "Église SION", text: texteP, url: lien }).catch(function () {});
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(lien).then(
        function () { afficherMessage(zone, "Le lien de la localisation a été copié.", "ok"); },
        function () { afficherMessage(zone, "Lien de la localisation : " + lien, "ok"); }
      );
      return;
    }
    afficherMessage(zone, "Lien de la localisation : " + lien, "ok");
  }

  function dessinerContacts() {
    var p = parametres.ligne || {};
    var zone = $("contenu-contacts");
    zone.textContent = "";
    var rienAfficher = true;

    // Coordonnées
    var carteContacts = creer("section", "carte");
    carteContacts.appendChild(creer("h2", null, "Contacts"));
    var dl = creer("dl", "infos");
    var nbContacts = 0;

    function ligneContact(libelle, valeur, href, externe) {
      dl.appendChild(creer("dt", null, libelle));
      var dd = creer("dd");
      if (href && (libelle === "Secrétariat" || libelle === "WhatsApp")) {
        dd.appendChild(creer("span", "telephone-valeur", valeur));
        dd.appendChild(creerActionsTelephone(valeur, libelle === "WhatsApp"));
      } else if (href) { ajouterLien(dd, valeur, href, externe); }
      else { dd.textContent = valeur; }
      dl.appendChild(dd);
      nbContacts += 1;
    }

    if (p.email) {
      var mail = emailSur(p.email);
      ligneContact("Adresse e-mail", p.email, mail ? "mailto:" + mail : "", false);
    }
    if (p.telephone_secretariat) {
      var tel = numeroSur(p.telephone_secretariat);
      ligneContact("Secrétariat", formaterTelephone(p.telephone_secretariat), tel ? "tel:" + tel : "", false);
    }
    if (p.whatsapp) {
      var wa = numeroSur(p.whatsapp);
      ligneContact("WhatsApp", formaterTelephone(p.whatsapp), wa ? "https://wa.me/" + wa.replace("+", "") : "", true);
    }
    if (nbContacts) {
      carteContacts.appendChild(dl);
      zone.appendChild(carteContacts);
      rienAfficher = false;
    }

    // Réseaux sociaux (seuls les liens valides sont affichés)
    var reseaux = parametres.reseaux
      .filter(function (r) { return urlSure(r.url); })
      .sort(function (a, b) { return comparer(a.nom || "", b.nom || ""); });
    if (reseaux.length) {
      var carteReseaux = creer("section", "carte");
      carteReseaux.appendChild(creer("h2", null, "Réseaux sociaux"));
      var liste = creer("ul", "liste-simple");
      reseaux.forEach(function (r) {
        var li = creer("li", "ligne-respons");
        ajouterLien(li, r.nom, urlSure(r.url), true);
        liste.appendChild(li);
      });
      carteReseaux.appendChild(liste);
      zone.appendChild(carteReseaux);
      rienAfficher = false;
    }

    // Adresse et localisation
    var adresse = adresseTexte();
    var maps = lienMaps();
    if (adresse || maps) {
      var carteAdresse = creer("section", "carte");
      carteAdresse.appendChild(creer("h2", null, "Adresse"));
      if (adresse) { carteAdresse.appendChild(creer("p", null, adresse)); }
      if (maps) {
        var voir = creer("a", "bouton-lien", "Voir sur Google Maps");
        voir.setAttribute("href", maps);
        voir.setAttribute("target", "_blank");
        voir.setAttribute("rel", "noopener noreferrer");
        carteAdresse.appendChild(voir);

        var partager = creer("button", "bouton-lien", "Partager la position");
        partager.type = "button";
        partager.addEventListener("click", partagerPosition);
        carteAdresse.appendChild(partager);
      }
      zone.appendChild(carteAdresse);
      rienAfficher = false;
    }

    $("contacts-vide").hidden = !rienAfficher;
  }

  function ouvrirContacts() {
    afficherMessage($("msg-contacts"), "");
    $("btn-contacts-modifier").hidden = !peutContacts();
    montrer("contacts");
    dessinerContacts();
    return rafraichirParametres()
      .then(dessinerContacts)
      .catch(function (err) {
        afficherMessage($("msg-contacts"), SionApi.messageErreur(err));
      });
  }

  function remplirTelContact(id, valeur) {
    $(id).value = formaterSaisieTelephone((valeur || "").replace(/^\+225/, ""));
  }

  function dessinerReseauxForm() {
    var liste = $("ct-reseaux");
    liste.textContent = "";
    if (!parametres.reseaux.length) {
      liste.appendChild(creer("li", "ligne-respons", "Aucun réseau pour le moment."));
    }
    parametres.reseaux
      .slice()
      .sort(function (a, b) { return comparer(a.nom || "", b.nom || ""); })
      .forEach(function (r) {
        var li = creer("li", "ligne-respons");
        li.appendChild(creer("span", null, r.nom));
        var retirer = creer("button", "bouton-texte", "Retirer");
        retirer.type = "button";
        retirer.addEventListener("click", function () {
          if (!window.confirm("Retirer « " + r.nom + " » de la liste ?")) { return; }
          SionApi.retirerReseau(r.id)
            .then(rafraichirParametres)
            .then(dessinerReseauxForm)
            .catch(function (err) { afficherMessage($("msg-reseau"), SionApi.messageErreur(err)); });
        });
        li.appendChild(retirer);
        liste.appendChild(li);
      });
  }

  function ouvrirFormulaireContacts() {
    var p = parametres.ligne || {};
    $("ct-email").value = p.email || "";
    remplirTelContact("ct-secretariat", p.telephone_secretariat);
    remplirTelContact("ct-whatsapp", p.whatsapp);
    $("ct-pays").value = p.pays || "";
    $("ct-ville").value = p.ville || "";
    $("ct-quartier").value = p.quartier || "";
    $("ct-adresse").value = p.adresse || "";
    $("ct-maps").value = p.lien_maps || "";
    $("ct-gps").value = p.coordonnees_gps || "";
    $("ct-wave").value = p.lien_wave || "";
    $("ct-reseau-url").value = "";
    $("ct-reseau-autre").value = "";
    $("ct-reseau-nom").selectedIndex = 0;
    $("ct-autre-bloc").hidden = true;
    afficherMessage($("msg-ct-form"), "");
    afficherMessage($("msg-reseau"), "");
    dessinerReseauxForm();
    montrer("contacts-form");
  }

  function actualiserEtatNotifications() {
    var zone = $("push-statut");
    var activer = $("btn-push-activer");
    var desactiver = $("btn-push-desactiver");
    if (!window.SionPush) {
      zone.textContent = "Le service de notifications n'est pas chargé.";
      activer.hidden = true;
      desactiver.hidden = true;
      return;
    }

    var statut = SionPush.statut();
    if (statut === "granted") {
      zone.textContent = "Vérification de l'autorisation de ce compte…";
      activer.disabled = true;
      activer.hidden = false;
      desactiver.hidden = true;
      SionPush.estEnregistre().then(function (enregistre) {
        if (SionPush.statut() !== "granted") { return; }
        if (enregistre) {
          zone.textContent = "Cet appareil est autorisé pour ce compte. Il pourra recevoir ses notifications même après déconnexion.";
          activer.textContent = "Actualiser l'autorisation de ce compte";
          desactiver.hidden = false;
        } else {
          zone.textContent = "Les notifications sont autorisées sur Android, mais ce compte n'a pas encore été autorisé sur cet appareil.";
          activer.textContent = "Autoriser ce compte sur cet appareil";
          desactiver.hidden = true;
        }
        activer.disabled = false;
      }).catch(function () {
        zone.textContent = "Impossible de vérifier l'autorisation. Vérifiez votre connexion puis réessayez.";
        activer.textContent = "Réessayer";
        activer.disabled = false;
        desactiver.hidden = true;
      });
    } else if (statut === "denied") {
      zone.textContent = "Les notifications sont bloquées. Autorisez-les dans les réglages du navigateur pour les activer.";
      activer.textContent = "Notifications bloquées";
      activer.disabled = true;
      activer.hidden = false;
      desactiver.hidden = true;
    } else if (statut === "unsupported") {
      zone.textContent = "Ce navigateur ne prend pas en charge les notifications.";
      activer.hidden = true;
      desactiver.hidden = true;
    } else {
      zone.textContent = "Les notifications ne sont pas encore activées sur cet appareil.";
      activer.textContent = "Activer les notifications pour ce compte";
      activer.disabled = false;
      activer.hidden = false;
      desactiver.hidden = true;
    }
  }

  function initNotifications() {
    var activer = $("btn-push-activer");
    var desactiver = $("btn-push-desactiver");
    activer.addEventListener("click", function () {
      var zone = $("push-statut");
      activer.disabled = true;
      zone.textContent = "Activation des notifications en cours…";
      SionPush.activer().then(function () {
        zone.textContent = "Cet appareil est autorisé pour ce compte.";
        afficherMessage(zone, zone.textContent, "ok");
      }).catch(function (err) {
        afficherMessage(zone, (err && err.message) || "Impossible d'activer les notifications.", "erreur");
      }).then(function () {
        activer.disabled = false;
        actualiserEtatNotifications();
      });
    });
    desactiver.addEventListener("click", function () {
      if (!window.confirm("Retirer l’autorisation de notifications pour ce compte uniquement ? Les autres comptes autorisés sur cet appareil ne seront pas modifiés.")) { return; }
      desactiver.disabled = true;
      SionPush.desactiver().then(function () {
        afficherMessage($("push-statut"), "L’autorisation de ce compte a été retirée. Les autres comptes ne sont pas affectés.", "ok");
      }).catch(function (err) {
        afficherMessage($("push-statut"), (err && err.message) || "Impossible de désactiver les notifications.", "erreur");
      }).then(function () {
        desactiver.disabled = false;
        actualiserEtatNotifications();
      });
    });
    actualiserEtatNotifications();
  }



  /* ---------- Boîte de réception centralisée ---------- */

  function actualiserBadgeNotifications() {
    var badge = $("notifications-compteur");
    if (!badge) return;
    var nombre = boiteNotifications.lignes.filter(function (n) { return !n.read_at; }).length;
    badge.textContent = nombre > 99 ? "99+" : String(nombre);
    badge.hidden = nombre === 0;
    $("btn-notifications").setAttribute("aria-label",
      nombre ? "Notifications, " + nombre + " non lue(s)" : "Notifications");
  }

  function dateNotification(valeur) {
    var date = new Date(valeur);
    if (isNaN(date.getTime())) return "Date inconnue";
    return date.toLocaleString("fr-FR", {
      day: "2-digit", month: "2-digit", year: "numeric",
      hour: "2-digit", minute: "2-digit"
    });
  }

  function afficherListeNotifications() {
    var zone = $("liste-notifications");
    var message = $("msg-notifications");
    if (!zone || !message) return;

    zone.textContent = "";
    var lignes = boiteNotifications.lignes.filter(function (n) {
      return boiteNotifications.filtre === "nouvelles" ? !n.read_at : !!n.read_at;
    });

    $("btn-notifications-nouvelles").setAttribute("aria-pressed",
      boiteNotifications.filtre === "nouvelles" ? "true" : "false");
    $("btn-notifications-historique").setAttribute("aria-pressed",
      boiteNotifications.filtre === "historique" ? "true" : "false");

    if (!lignes.length) {
      message.hidden = false;
      message.textContent = boiteNotifications.filtre === "nouvelles"
        ? "Aucune nouvelle notification."
        : "L’historique est encore vide.";
      return;
    }

    message.hidden = true;
    lignes.forEach(function (notification) {
      var li = creer("li");
      var bouton = creer("button", "notification-entree");
      bouton.type = "button";
      var bloc = creer("span", "notification-entree-texte");
      bloc.appendChild(creer("strong", null, notification.title || "Notification SION"));
      bloc.appendChild(creer("span", "notification-entree-corps", notification.body || ""));
      bloc.appendChild(creer("span", "notification-entree-date", dateNotification(notification.created_at)));
      bouton.appendChild(bloc);
      if (!notification.read_at) {
        bouton.appendChild(creer("span", "notification-nouvelle", "Nouvelle"));
      }
      bouton.addEventListener("click", function () {
        ouvrirNotificationCentral(notification);
      });
      li.appendChild(bouton);
      zone.appendChild(li);
    });
  }

  function chargerBoiteNotifications() {
    var message = $("msg-notifications");
    if (vueActuelle === "notifications") {
      message.hidden = false;
      message.textContent = "Chargement des notifications…";
    }
    return SionApi.listerNotifications()
      .then(function (lignes) {
        boiteNotifications.lignes = lignes || [];
        boiteNotifications.charge = true;
        actualiserBadgeNotifications();
        if (vueActuelle === "notifications") afficherListeNotifications();
      })
      .catch(function (erreur) {
        if (vueActuelle === "notifications") {
          afficherMessage(message, SionApi.messageErreur(erreur));
        }
      });
  }

  function afficherDetailNotification(notification) {
    notificationCourante = notification;
    $("notification-detail-titre").textContent = notification.title || "Notification SION";
    $("notification-detail-corps").textContent = notification.body || "";
    $("notification-detail-date").textContent = dateNotification(notification.created_at);
    $("btn-notification-ouvrir-programme").hidden = !notification.programme_id;
    $("btn-notification-ouvrir-temoignage").hidden = !(notification.module === "temoignages" && notification.payload && notification.payload.temoignage_id);
    afficherMessage($("msg-notification-detail"), "");
    montrer("notification-detail");
  }

  function ouvrirNotificationCentral(notification) {
    if (notification.module === "actualites" && notification.payload && notification.payload.publication_id) {
      var publicationId = notification.payload.publication_id;
      var ouvrirPublication = function () {
        var url = new URL(window.location.href);
        url.search = "";
        url.searchParams.set("publication", publicationId);
        window.history.replaceState({}, document.title, url.pathname + url.search);
        montrer("accueil");
      };
      if (!notification.read_at) {
        SionApi.marquerNotificationLue(notification.id).then(function(resultat) {
          notification.read_at = resultat.read_at;
          actualiserBadgeNotifications();
          afficherListeNotifications();
          ouvrirPublication();
        }).catch(function() { ouvrirPublication(); });
      } else {
        ouvrirPublication();
      }
      return;
    }
    if (notification.module === "rendez-vous-pastoraux" && notification.payload && notification.payload.rdv_id) {
      montrer("rendez-vous-pastoraux");
      document.dispatchEvent(new CustomEvent("sion:ouvrir-module-rdv-pastoraux", {
        detail: { rdvId: notification.payload.rdv_id }
      }));
      if (!notification.read_at) {
        SionApi.marquerNotificationLue(notification.id).then(function(resultat) {
          notification.read_at = resultat.read_at;
          actualiserBadgeNotifications();
          afficherListeNotifications();
        }).catch(function(){});
      }
      return;
    }
    if (notification.module === "temoignages" && notification.payload && notification.payload.temoignage_id) {
      montrer("temoignages");
      document.dispatchEvent(new CustomEvent("sion:ouvrir-module-temoignages", {
        detail: { temoignageId: notification.payload.temoignage_id }
      }));
      if (!notification.read_at) {
        SionApi.marquerNotificationLue(notification.id).then(function(resultat) {
          notification.read_at = resultat.read_at;
          actualiserBadgeNotifications();
          afficherListeNotifications();
        }).catch(function(){});
      }
      return;
    }
    if (notification.read_at) {
      afficherDetailNotification(notification);
      return;
    }

    SionApi.marquerNotificationLue(notification.id)
      .then(function (resultat) {
        notification.read_at = resultat.read_at;
        actualiserBadgeNotifications();
        afficherListeNotifications();
        afficherDetailNotification(notification);
      })
      .catch(function (erreur) {
        afficherDetailNotification(notification);
        afficherMessage($("msg-notification-detail"),
          "La notification s’ouvre, mais sa lecture n’a pas pu être enregistrée : " +
          SionApi.messageErreur(erreur));
      });
  }

  function ouvrirBoiteNotifications() {
    boiteNotifications.filtre = "nouvelles";
    montrer("notifications");
    chargerBoiteNotifications();
  }

  function initBoiteNotifications() {
    $("btn-notifications").addEventListener("click", ouvrirBoiteNotifications);
    $("btn-notifications-nouvelles").addEventListener("click", function () {
      boiteNotifications.filtre = "nouvelles";
      afficherListeNotifications();
    });
    $("btn-notifications-historique").addEventListener("click", function () {
      boiteNotifications.filtre = "historique";
      afficherListeNotifications();
    });
    $("btn-notification-ouvrir-temoignage").addEventListener("click", function () {
      if (!notificationCourante || !notificationCourante.payload || !notificationCourante.payload.temoignage_id) return;
      montrer("temoignages");
      document.dispatchEvent(new CustomEvent("sion:ouvrir-module-temoignages", { detail: { temoignageId: notificationCourante.payload.temoignage_id } }));
    });
    $("btn-notification-ouvrir-programme").addEventListener("click", function () {
      if (!notificationCourante || !notificationCourante.programme_id) return;
      window.SionAfficherVueMusique();
      document.dispatchEvent(new CustomEvent("sion:ouvrir-programme-musique", {
        detail: { programmeId: notificationCourante.programme_id }
      }));
    });

    function actualiserDonneesPastoralesActives() {
      if (document.visibilityState !== "visible") return;
      chargerBoiteNotifications();
      if (vueActuelle === "dashboard-pasteur") chargerTableauPasteur();
    }

    window.addEventListener("sion:push", function () {
      chargerBoiteNotifications();
      if (vueActuelle === "dashboard-pasteur") chargerTableauPasteur();
    });

    // Le badge et l'agenda pastoral restent à jour même si le push est retardé
    // ou bloqué par le navigateur. Rafraîchissement uniquement lorsque l'app
    // est visible, sans interrompre la navigation.
    window.setInterval(actualiserDonneesPastoralesActives, 60000);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") actualiserDonneesPastoralesActives();
    });

    SionApi.surChangementSession(function (evenement) {
      if (evenement === "SIGNED_OUT") {
        boiteNotifications.lignes = [];
        boiteNotifications.charge = false;
        actualiserBadgeNotifications();
      } else if (evenement === "SIGNED_IN" || evenement === "INITIAL_SESSION") {
        chargerBoiteNotifications();
      }
    });
  }

  function initContacts() {
    $("menu-parametres").addEventListener("click", function () {
      actualiserEtatNotifications();
      montrer("parametres");
    });
    $("menu-contacts").addEventListener("click", ouvrirContacts);
    $("menu-parametres-conf").addEventListener("click", function () { ouvrirConfidentialite("parametres"); });
    $("btn-contacts-modifier").addEventListener("click", ouvrirFormulaireContacts);
    $("btn-ct-annuler").addEventListener("click", function () { ouvrirContacts(); });

    ["ct-secretariat", "ct-whatsapp"].forEach(function (id) {
      $(id).addEventListener("input", function () {
        this.value = formaterSaisieTelephone(this.value);
      });
    });

    $("ct-reseau-nom").addEventListener("change", function () {
      $("ct-autre-bloc").hidden = this.value !== "__autre";
    });

    $("form-contacts").addEventListener("submit", function (e) {
      e.preventDefault();
      var zone = $("msg-ct-form");
      var bouton = $("btn-ct-enregistrer");

      var email = $("ct-email").value.trim();
      if (email && !emailSur(email)) {
        afficherMessage(zone, "Saisissez une adresse e-mail valide.");
        return;
      }

      var numeros = {};
      var champsTel = [["ct-secretariat", "secrétariat"], ["ct-whatsapp", "WhatsApp"]];
      for (var i = 0; i < champsTel.length; i++) {
        var chiffres = $(champsTel[i][0]).value.replace(/\D/g, "");
        if (chiffres && chiffres.length !== 10) {
          afficherMessage(zone, "Le numéro du " + champsTel[i][1] + " doit comporter 10 chiffres après +225.");
          return;
        }
        numeros[champsTel[i][0]] = chiffres ? "+225" + chiffres : null;
      }

      var maps = $("ct-maps").value.trim();
      var wave = $("ct-wave").value.trim();
      var gps = $("ct-gps").value.trim();
      if (maps && !urlSure(maps)) {
        afficherMessage(zone, "Le lien Google Maps doit commencer par https://.");
        return;
      }
      if (wave && !urlSure(wave)) {
        afficherMessage(zone, "Le lien Wave doit commencer par https://.");
        return;
      }
      if (gps && !/^-?\d{1,2}(\.\d+)?, ?-?\d{1,3}(\.\d+)?$/.test(gps)) {
        afficherMessage(zone, "Les coordonnées GPS doivent ressembler à : 5.3599, -4.0083.");
        return;
      }

      var champs = {
        email: email || null,
        telephone_secretariat: numeros["ct-secretariat"],
        whatsapp: numeros["ct-whatsapp"],
        pays: $("ct-pays").value.trim() || null,
        ville: $("ct-ville").value.trim() || null,
        quartier: $("ct-quartier").value.trim() || null,
        adresse: $("ct-adresse").value.trim() || null,
        lien_maps: maps || null,
        coordonnees_gps: gps || null,
        lien_wave: wave || null
      };

      afficherMessage(zone, "");
      bouton.disabled = true;
      bouton.textContent = "Enregistrement…";

      SionApi.modifierParametres(champs)
        .then(rafraichirParametres)
        .then(function () {
          return ouvrirContacts();
        })
        .then(function () {
          afficherMessage($("msg-contacts"), "Les informations ont été enregistrées.", "ok");
        })
        .catch(function (err) {
          afficherMessage(zone, SionApi.messageErreur(err));
        })
        .then(function () {
          bouton.disabled = false;
          bouton.textContent = "Enregistrer";
        });
    });

    $("btn-ct-reseau-ajouter").addEventListener("click", function () {
      var zone = $("msg-reseau");
      var bouton = this;
      var choix = $("ct-reseau-nom").value;
      var nom = choix === "__autre" ? $("ct-reseau-autre").value.trim() : choix;
      var url = $("ct-reseau-url").value.trim();

      if (!nom) {
        afficherMessage(zone, "Saisissez le nom du réseau.");
        return;
      }
      if (!urlSure(url)) {
        afficherMessage(zone, "Le lien doit commencer par https://.");
        return;
      }

      afficherMessage(zone, "");
      bouton.disabled = true;
      SionApi.ajouterReseau(nom, url)
        .then(rafraichirParametres)
        .then(function () {
          $("ct-reseau-url").value = "";
          $("ct-reseau-autre").value = "";
          dessinerReseauxForm();
          afficherMessage(zone, "Le réseau a été ajouté.", "ok");
        })
        .catch(function (err) {
          afficherMessage(zone, SionApi.messageErreur(err));
        })
        .then(function () { bouton.disabled = false; });
    });
  }

  /* ---------- Sujets de prière ---------- */

  function peutRecevoirPriere() {
    // Les tableaux peuvent être absents sur un ancien profil ou une réponse partielle.
    var permissions = Array.isArray(etat.permissions) ? etat.permissions : [];
    var departements = Array.isArray(etat.departements) ? etat.departements : [];
    return estPasteur() ||
      (permissions.indexOf("gerer_priere") !== -1 &&
       departements.some(function (d) { return d && d.nom === "Intercession"; }));
  }

  function montrerPlus() {
    $("li-priere-recues").hidden = !peutRecevoirPriere();
    montrer("plus");
  }

  // Points d’entrée publics des vues hôtes.
  window.SionAfficherVuePlus = montrerPlus;
  window.SionAfficherVueMediatheque = function () { montrer("mediatheque"); };
  window.SionAfficherVueMusique = function () { montrer("musique"); };
  window.SionAfficherVueReunions = function () { montrer("reunions"); };
  // L’application ouvre la vue, puis demande au module d’afficher son panneau.
  // Cette fonction existe dès le chargement de app.js, sans dépendre de l'initialisation du module.
  window.SionOuvrirGroupeMusical = function () {
    montrer("musique");
    document.dispatchEvent(new CustomEvent("sion:ouvrir-module-musique"));

    // Ne jamais laisser une vue vide si le module n'a pas terminé son initialisation.
    var zoneMusique = document.querySelector("#vue-musique .contenu");
    var panneauMusique = zoneMusique && zoneMusique.firstElementChild;
    if (zoneMusique && (!panneauMusique || panneauMusique.hidden)) {
      var detail = window.SionMusicInitError ||
        "Le module n'a pas répondu à la demande d'ouverture (écouteur d'ouverture absent ou initialisation inachevée).";
      zoneMusique.textContent = "";
      var diagnostic = creer("section", "carte");
      diagnostic.appendChild(creer("h2", null, "Groupe musical indisponible"));
      diagnostic.appendChild(creer("p", "message erreur", "Le module musical n'a pas pu s'ouvrir."));
      diagnostic.appendChild(creer("p", "aide", "Diagnostic : " + detail));
      zoneMusique.appendChild(diagnostic);
      console.error("[SION Musique] Vue vide détectée :", detail);
    }
  };

  function dateHeure(iso) {
    var d = new Date(iso);
    return isNaN(d.getTime()) ? "" : d.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
  }

  function extrait(texteLong, n) {
    return texteLong.length > n ? texteLong.slice(0, n - 1) + "…" : texteLong;
  }

  function majCompteur(champ, zone, max) {
    var reste = max - champ.value.length;
    zone.textContent = reste + (reste > 1 ? " caractères restants" : " caractère restant");
  }

  function plusRecentD(a, b) {
    return a.created_at < b.created_at ? 1 : -1;
  }

  function dessinerListePrieres(zone, lignes, avecAuteur) {
    zone.textContent = "";
    lignes.sort(plusRecentD).forEach(function (s) {
      var li = creer("li");
      var bouton = creer("button", "item-membre");
      bouton.type = "button";

      var bloc = creer("span", "item-texte");
      var titre = creer("strong", null, avecAuteur ? (nomComplet(s) || "Membre") : extrait(s.contenu, 70));
      titre.appendChild(creer("span", "badge", STATUTS_PRIERE[s.statut] || s.statut));
      bloc.appendChild(titre);
      var sous = (avecAuteur ? extrait(s.contenu, 70) + " · " : "") + dateHeure(s.created_at);
      bloc.appendChild(creer("span", "item-sous", sous));
      bouton.appendChild(bloc);

      bouton.addEventListener("click", function () {
        ouvrirSujetPriere(s, avecAuteur ? "recues" : "mes");
      });
      li.appendChild(bouton);
      zone.appendChild(li);
    });
  }

  function dessinerMesPrieres() {
    dessinerListePrieres($("liste-mes-prieres"), prieres.mes.slice(), false);
    $("priere-vide").hidden = prieres.mes.length > 0;
  }

  function chargerMesPrieres() {
    return SionApi.listerMesSujets(etat.membre.id)
      .then(function (lignes) {
        prieres.mes = lignes;
        dessinerMesPrieres();
      })
      .catch(function (err) {
        afficherMessage($("msg-priere"), SionApi.messageErreur(err));
      });
  }

  function ouvrirPriere() {
    afficherMessage($("msg-priere"), "");
    majCompteur($("priere-texte"), $("priere-compteur"), 500);
    montrer("priere");
    return chargerMesPrieres();
  }

  function dessinerPrieresRecues() {
    var filtre = $("filtre-priere").value;
    var lignes = prieres.recues.filter(function (s) { return filtre === "tous" || s.statut === filtre; });
    $("compteur-priere").textContent = lignes.length + (lignes.length > 1 ? " sujets" : " sujet");
    dessinerListePrieres($("liste-prieres-recues"), lignes.slice(), true);
    $("priere-recues-vide").hidden = lignes.length > 0;
  }

  function ouvrirPrieresRecues() {
    afficherMessage($("msg-priere-recues"), "");
    montrer("priere-recues");
    return SionApi.listerSujetsRecus()
      .then(function (lignes) {
        prieres.recues = lignes;
        dessinerPrieresRecues();
      })
      .catch(function (err) {
        afficherMessage($("msg-priere-recues"), SionApi.messageErreur(err));
      });
  }

  function chargerMessagesPriere() {
    var s = sujetCourant;
    if (!s) { return Promise.resolve(); }
    return SionApi.listerMessagesPriere(s.id)
      .then(function (lignes) {
        if (sujetCourant !== s) { return; }
        var estAuteur = s.auteur === etat.membre.id;
        var zone = $("pd-messages");
        zone.textContent = "";

        lignes.sort(function (a, b) { return a.created_at < b.created_at ? -1 : 1; }).forEach(function (m) {
          var moi = m.expediteur === etat.membre.id;
          var qui = "Équipe d'intercession";
          if (moi) {
            qui = "Vous";
          } else if (!estAuteur && m.expediteur === s.auteur) {
            qui = nomComplet(s) || "Le membre";
          }
          var bloc = creer("div", "message-priere" + (moi ? " moi" : ""));
          bloc.appendChild(creer("p", "qui", qui + " · " + dateHeure(m.created_at)));
          bloc.appendChild(creer("p", "texte-long", m.contenu));
          zone.appendChild(bloc);
        });
        $("pd-aucun-message").hidden = lignes.length > 0;
      })
      .catch(function (err) {
        afficherMessage($("msg-priere-detail"), SionApi.messageErreur(err));
      });
  }

  function ouvrirSujetPriere(s, origine) {
    origineSujet = origine;
    sujetCourant = s;
    var auteur = s.auteur === etat.membre.id;

    $("pd-auteur").hidden = auteur;
    $("pd-auteur").textContent = auteur ? "" : "Demande de " + (nomComplet(s) || "un membre");
    $("btn-pd-fiche").hidden = auteur || !s.auteur;
    $("pd-date").textContent = "Envoyé le " + dateHeure(s.created_at);
    $("pd-statut").textContent = STATUTS_PRIERE[s.statut] || s.statut;
    $("pd-texte").textContent = s.contenu;
    $("pd-actions-auteur").hidden = !auteur;
    $("form-pd-modifier").hidden = true;
    $("pd-statuts").hidden = !peutRecevoirPriere();
    $("pd-select-statut").value = s.statut;
    $("pd-message").value = "";
    $("pd-messages").textContent = "";
    $("pd-aucun-message").hidden = true;
    afficherMessage($("msg-priere-detail"), "");
    afficherMessage($("msg-pd-message"), "");
    montrer("priere-detail");
    chargerMessagesPriere();
  }

  function mettreAJourSujetLocal(s) {
    [prieres.mes, prieres.recues].forEach(function (liste) {
      liste.forEach(function (x) {
        if (x.id === s.id) {
          x.contenu = s.contenu;
          x.statut = s.statut;
        }
      });
    });
  }

  function initPriere() {
    $("menu-priere").addEventListener("click", ouvrirPriere);
    $("menu-priere-recues").addEventListener("click", ouvrirPrieresRecues);
    $("btn-fiche-priere").addEventListener("click", ouvrirPriere);
    $("filtre-priere").addEventListener("change", dessinerPrieresRecues);

    $("priere-texte").addEventListener("input", function () {
      majCompteur(this, $("priere-compteur"), 500);
    });

    $("form-priere").addEventListener("submit", function (e) {
      e.preventDefault();
      var zone = $("msg-priere");
      var bouton = $("btn-priere-envoyer");
      var contenu = $("priere-texte").value.trim();

      if (!contenu) {
        afficherMessage(zone, "Écrivez votre sujet de prière.");
        return;
      }
      if (contenu.length > 500) {
        afficherMessage(zone, "Le sujet ne doit pas dépasser 500 caractères.");
        return;
      }

      afficherMessage(zone, "");
      bouton.disabled = true;
      bouton.textContent = "Envoi…";

      SionApi.creerSujet(contenu)
        .then(function () {
          $("priere-texte").value = "";
          majCompteur($("priere-texte"), $("priere-compteur"), 500);
          return chargerMesPrieres();
        })
        .then(function () {
          afficherMessage(zone, "Votre sujet a été envoyé. Il n'est visible que par vous et l'équipe d'Intercession autorisée.", "ok");
        })
        .catch(function (err) {
          afficherMessage(zone, SionApi.messageErreur(err));
        })
        .then(function () {
          bouton.disabled = false;
          bouton.textContent = "Envoyer";
        });
    });

    $("btn-pd-fiche").addEventListener("click", function () {
      var s = sujetCourant;
      if (!s) { return; }
      assurerAnnuaire().then(function () { ouvrirDetail(s.auteur, "membres"); });
    });

    $("btn-pd-modifier").addEventListener("click", function () {
      if (!sujetCourant) { return; }
      $("pd-edit").value = sujetCourant.contenu;
      afficherMessage($("msg-pd-modifier"), "");
      $("form-pd-modifier").hidden = false;
    });

    $("btn-pd-annuler").addEventListener("click", function () {
      $("form-pd-modifier").hidden = true;
    });

    $("form-pd-modifier").addEventListener("submit", function (e) {
      e.preventDefault();
      var s = sujetCourant;
      var zone = $("msg-pd-modifier");
      var bouton = $("btn-pd-enregistrer");
      var contenu = $("pd-edit").value.trim();
      if (!s) { return; }

      if (!contenu) {
        afficherMessage(zone, "Le sujet ne peut pas être vide.");
        return;
      }

      afficherMessage(zone, "");
      bouton.disabled = true;
      SionApi.modifierSujet(s.id, contenu)
        .then(function () {
          s.contenu = contenu;
          mettreAJourSujetLocal(s);
          $("pd-texte").textContent = contenu;
          $("form-pd-modifier").hidden = true;
          afficherMessage($("msg-priere-detail"), "Votre sujet a été modifié.", "ok");
        })
        .catch(function (err) {
          afficherMessage(zone, SionApi.messageErreur(err));
        })
        .then(function () { bouton.disabled = false; });
    });

    $("btn-pd-supprimer").addEventListener("click", function () {
      var s = sujetCourant;
      var bouton = this;
      if (!s) { return; }
      if (!window.confirm("Supprimer ce sujet de prière ? Il sera retiré de la boîte de réception et ne pourra pas être récupéré.")) {
        return;
      }
      bouton.disabled = true;
      SionApi.supprimerSujet(s.id)
        .then(function () {
          prieres.mes = prieres.mes.filter(function (x) { return x.id !== s.id; });
          sujetCourant = null;
          return ouvrirPriere();
        })
        .then(function () {
          afficherMessage($("msg-priere"), "Votre sujet a été supprimé.", "ok");
        })
        .catch(function (err) {
          afficherMessage($("msg-priere-detail"), SionApi.messageErreur(err));
        })
        .then(function () { bouton.disabled = false; });
    });

    $("btn-pd-statut").addEventListener("click", function () {
      var s = sujetCourant;
      var bouton = this;
      if (!s) { return; }
      var statut = $("pd-select-statut").value;

      bouton.disabled = true;
      SionApi.changerStatutPriere(s.id, statut)
        .then(function () {
          s.statut = statut;
          mettreAJourSujetLocal(s);
          $("pd-statut").textContent = STATUTS_PRIERE[statut];
          afficherMessage($("msg-priere-detail"), "Le statut est mis à jour : " + STATUTS_PRIERE[statut] + ".", "ok");
        })
        .catch(function (err) {
          afficherMessage($("msg-priere-detail"), SionApi.messageErreur(err));
        })
        .then(function () { bouton.disabled = false; });
    });

    $("form-pd-message").addEventListener("submit", function (e) {
      e.preventDefault();
      var s = sujetCourant;
      var zone = $("msg-pd-message");
      var bouton = $("btn-pd-envoyer");
      var contenu = $("pd-message").value.trim();
      if (!s) { return; }

      if (!contenu) {
        afficherMessage(zone, "Écrivez votre message.");
        return;
      }

      afficherMessage(zone, "");
      bouton.disabled = true;
      SionApi.envoyerMessagePriere(s.id, contenu)
        .then(function () {
          $("pd-message").value = "";
          return chargerMessagesPriere();
        })
        .catch(function (err) {
          afficherMessage(zone, SionApi.messageErreur(err));
        })
        .then(function () { bouton.disabled = false; });
    });
  }

  /* ---------- Événements ---------- */

  function peutEvenements() {
    return estPasteur() || etat.permissions.indexOf("gerer_evenements") !== -1;
  }

  function deuxChiffres(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function aujourdhui() {
    var d = new Date();
    return d.getFullYear() + "-" + deuxChiffres(d.getMonth() + 1) + "-" + deuxChiffres(d.getDate());
  }

  function dateUtc(iso) {
    var p = iso.split("-");
    return new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])));
  }

  function dateLongue(iso) {
    var texteDate = dateUtc(iso).toLocaleDateString("fr-FR", {
      weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC"
    });
    return texteDate.charAt(0).toUpperCase() + texteDate.slice(1);
  }

  function heureCourte(heure) {
    return heure ? heure.slice(0, 2) + " h " + heure.slice(3, 5) : "";
  }

  function cleEvenement(e) {
    return e.date_debut + " " + (e.heure_debut || "00:00:00");
  }

  function ouvrirEvenements() {
    var gerer = peutEvenements();
    $("btn-evt-ajouter").hidden = !gerer;
    montrer("evenements");
    if (!evenements.charge) {
      return chargerEvenements();
    }
    dessinerEvenements();
    return Promise.resolve();
  }

  function chargerEvenements() {
    return SionApi.listerEvenements()
      .then(function (lignes) {
        evenements.lignes = lignes;
        evenements.charge = true;
        dessinerEvenements();
      })
      .catch(function (err) {
        afficherMessage($("msg-evenements"), SionApi.messageErreur(err));
      });
  }

  function libelleStatutEvenement(statut, evenement) {
    if (evenement && statut !== "annule") {
      var dateFin = evenement.date_fin || evenement.date_debut;
      if (dateFin < aujourdhui()) { return "Passé"; }
      if (dateFin === aujourdhui()) { return "En cours"; }
    }
    return {
      programme: "Programmé",
      annule: "Annulé",
      termine: "Terminé",
      reporte: "Reporté"
    }[statut || "programme"] || "Programmé";
  }

  function texteDatesEvenement(e) {
    var debut = dateLongue(e.date_debut);
    if (e.date_fin && e.date_fin !== e.date_debut) {
      return debut + " au " + dateLongue(e.date_fin);
    }
    return debut;
  }

  function remplirListeEvenements(zone, liste) {
    zone.textContent = "";
    liste.forEach(function (e) {
      var bouton = creer("button", "item-evenement");
      bouton.type = "button";

      var date = creer("span", "evt-date");
      var d = dateUtc(e.date_debut);
      date.appendChild(creer("strong", null, String(d.getUTCDate())));
      date.appendChild(creer("span", null, d.toLocaleDateString("fr-FR", { month: "short", timeZone: "UTC" }).replace(".", "")));
      bouton.appendChild(date);

      var bloc = creer("span", "item-texte");
      bloc.appendChild(creer("strong", null, e.titre));
      var sous = [heureCourte(e.heure_debut), e.lieu].filter(Boolean).join(" · ");
      bloc.appendChild(creer("span", "item-sous", sous || texteDatesEvenement(e)));
      bloc.appendChild(creer("span", "evt-statut", libelleStatutEvenement(e.statut, e)));
      if (e.date_fin && e.date_fin !== e.date_debut) {
        bloc.appendChild(creer("span", "item-sous", "Du " + texteDatesEvenement(e)));
      }
      bouton.appendChild(bloc);
      bouton.addEventListener("click", function () { ouvrirEvenement(e.id); });
      zone.appendChild(bouton);
    });
  }

  function dessinerEvenements() {
    var aujour = aujourdhui();
    var recherche = ($("evt-recherche") ? $("evt-recherche").value : "").trim().toLocaleLowerCase("fr");
    var filtreStatut = $("evt-filtre-statut") ? $("evt-filtre-statut").value : "";
    var lignes = evenements.lignes.filter(function (e) {
      var texte = [e.titre, e.description, e.lieu, e.infos].filter(Boolean).join(" ").toLocaleLowerCase("fr");
      return (!recherche || texte.indexOf(recherche) !== -1)
        && (!filtreStatut || (e.statut || "programme") === filtreStatut);
    });
    var avenir = lignes.filter(function (e) {
      return e.statut !== "annule" && (e.date_fin || e.date_debut) > aujour;
    }).sort(function (a, b) { return cleEvenement(a) < cleEvenement(b) ? -1 : 1; });
    var enCours = lignes.filter(function (e) {
      return e.statut !== "annule" && (e.date_fin || e.date_debut) === aujour;
    }).sort(function (a, b) { return cleEvenement(a) < cleEvenement(b) ? -1 : 1; });
    var passes = lignes.filter(function (e) {
      return e.statut === "annule" || (e.date_fin || e.date_debut) < aujour;
    }).sort(function (a, b) { return cleEvenement(a) < cleEvenement(b) ? 1 : -1; });

    remplirListeEvenements($("liste-evt-avenir"), avenir);
    remplirListeEvenements($("liste-evt-encours"), enCours);
    remplirListeEvenements($("liste-evt-passes"), passes);
    $("titre-evt-avenir").hidden = avenir.length === 0;
    $("titre-evt-encours").hidden = enCours.length === 0;
    $("titre-evt-passes").hidden = passes.length === 0;
    $("evt-vide").hidden = lignes.length > 0;
    if ($("evt-resultats-vides")) {
      $("evt-resultats-vides").hidden = evenements.lignes.length === 0 || lignes.length > 0;
    }
  }

  function ouvrirEvenement(id) {
    var e = evenements.lignes.filter(function (x) { return x.id === id; })[0];
    if (!e) { return; }
    evenementCourant = e;

    $("evt-titre-detail").textContent = e.titre;
    $("evt-quand").textContent = texteDatesEvenement(e) + (e.heure_debut ? " à " + heureCourte(e.heure_debut) : "");
    $("evt-statut-detail").textContent = "Statut : " + libelleStatutEvenement(e.statut, e);

    var lignes = [];
    if (e.lieu) { lignes.push(["Lieu", e.lieu]); }
    if (e.description) { lignes.push(["Description", e.description]); }
    if (e.infos) { lignes.push(["Informations complémentaires", e.infos]); }
    var dl = $("evt-infos");
    dl.textContent = "";
    lignes.forEach(function (l) {
      dl.appendChild(creer("dt", null, l[0]));
      dl.appendChild(creer("dd", "texte-long", l[1]));
    });
    dl.hidden = lignes.length === 0;
    var zoneCiblage = $("evt-ciblage-detail");
    if (zoneCiblage) {
      zoneCiblage.textContent = "Chargement du public concerné…";
      Promise.all([
        SionApi.listerCiblageEvenement(e.id),
        SionApi.listerDepartementsEvenement()
      ]).then(function (resultats) {
        var c = resultats[0];
        var departements = resultats[1] || [];
        if (!zoneCiblage.isConnected || evenementCourant !== e) { return; }
        var depNoms = departements.filter(function (d) {
          return c.departmentIds.indexOf(d.id) !== -1;
        }).map(function (d) { return d.nom; });
        var nbIndividuels = c.memberIds.length;
        if (!depNoms.length && !nbIndividuels) {
          zoneCiblage.textContent = "Public concerné : tous les membres actifs.";
        } else {
          zoneCiblage.textContent = "Public concerné : " + (depNoms.length ? depNoms.join(", ") : "aucun département")
            + (nbIndividuels ? " · " + nbIndividuels + " participant(s) sélectionné(s) individuellement" : "");
        }
      }).catch(function () { zoneCiblage.textContent = ""; });
    }

    $("evt-actions").hidden = !peutEvenements();
    var bilanSection = $("evt-bilan-section");
    var evenementPasse = e.statut !== "annule" && (e.date_fin || e.date_debut) < aujourdhui();
    bilanSection.hidden = !evenementPasse;
    $("evt-bilan-lecture").textContent = e.bilan || "Aucun bilan n'a encore été rédigé.";
    $("evt-bilan-texte").value = e.bilan || "";
    $("evt-bilan-meta").textContent = e.bilan_updated_at
      ? "Dernière mise à jour : " + new Date(e.bilan_updated_at).toLocaleString("fr-FR")
      : "";
    $("evt-bilan-edition").hidden = true;
    if (evenementPasse) {
      SionApi.peutRedigerBilanEvenement(e.id).then(function (autorise) {
        if (evenementCourant !== e) { return; }
        $("evt-bilan-edition").hidden = !autorise;
      }).catch(function () { $("evt-bilan-edition").hidden = true; });
    }
    afficherMessage($("msg-evenement"), "");
    montrer("evenement");
  }

  function ajouterOptionCiblage(zone, texte, identifiant, selectionne, type) {
    var ligne = creer("label", "evt-option-cible");
    var caseCochee = creer("input");
    caseCochee.type = "checkbox";
    caseCochee.value = String(identifiant);
    caseCochee.checked = selectionne;
    caseCochee.addEventListener("change", function () {
      var cle = type === "departement" ? "departmentIds" : "memberIds";
      var valeur = type === "departement" ? Number(identifiant) : String(identifiant);
      var index = ciblageEvenement[cle].indexOf(valeur);
      if (caseCochee.checked && index === -1) { ciblageEvenement[cle].push(valeur); }
      if (!caseCochee.checked && index !== -1) { ciblageEvenement[cle].splice(index, 1); }
    });
    ligne.appendChild(caseCochee);
    ligne.appendChild(creer("span", null, texte));
    zone.appendChild(ligne);
  }

  function afficherChoixDepartementsEvenement() {
    var zone = $("evt-departements-choix");
    if (!zone) { return; }
    zone.textContent = "";
    optionsCiblageEvenement.departements.forEach(function (d) {
      ajouterOptionCiblage(zone, d.nom, d.id, ciblageEvenement.departmentIds.indexOf(d.id) !== -1, "departement");
    });
    if (!optionsCiblageEvenement.departements.length) {
      zone.appendChild(creer("p", "aide", "Aucun département disponible."));
    }
  }

  function afficherChoixParticipantsEvenement() {
    var zone = $("evt-participants-choix");
    if (!zone) { return; }
    var recherche = ($("evt-participants-recherche").value || "").trim().toLocaleLowerCase("fr");
    zone.textContent = "";
    var membres = optionsCiblageEvenement.membres.filter(function (m) {
      return !recherche || (m.prenom + " " + m.nom).toLocaleLowerCase("fr").indexOf(recherche) !== -1;
    });
    membres.forEach(function (m) {
      ajouterOptionCiblage(zone, m.prenom + " " + m.nom, m.id, ciblageEvenement.memberIds.indexOf(m.id) !== -1, "membre");
    });
    if (!membres.length) {
      zone.appendChild(creer("p", "aide", "Aucun membre ne correspond à cette recherche."));
    }
  }

  function afficherChoixRapporteursEvenement() {
    var zone = $("evt-rapporteurs-choix");
    if (!zone) { return; }
    zone.textContent = "";
    optionsCiblageEvenement.membres.forEach(function (m) {
      var ligne = creer("label", "evt-option-cible");
      var caseCochee = creer("input");
      caseCochee.type = "checkbox";
      caseCochee.value = String(m.id);
      caseCochee.checked = rapporteursEvenement.indexOf(m.id) !== -1;
      caseCochee.addEventListener("change", function () {
        var index = rapporteursEvenement.indexOf(m.id);
        if (caseCochee.checked && index === -1) { rapporteursEvenement.push(m.id); }
        if (!caseCochee.checked && index !== -1) { rapporteursEvenement.splice(index, 1); }
      });
      ligne.appendChild(caseCochee);
      ligne.appendChild(creer("span", null, m.prenom + " " + m.nom));
      zone.appendChild(ligne);
    });
    if (!optionsCiblageEvenement.membres.length) {
      zone.appendChild(creer("p", "aide", "Aucun membre actif disponible."));
    }
  }

  function ouvrirFormulaireEvenement(e) {
    modeEvenement = e ? { type: "modification", id: e.id } : { type: "creation" };
    rapporteursEvenement = [];
    $("titre-form-evt").textContent = e ? "Modifier l'événement" : "Nouvel événement";
    $("evt-titre").value = e ? e.titre : "";
    $("evt-date").value = e ? e.date_debut : "";
    $("evt-date-fin").value = e && e.date_fin ? e.date_fin : "";
    $("evt-statut").value = e && e.statut ? e.statut : "programme";
    $("evt-heure").value = e && e.heure_debut ? e.heure_debut.slice(0, 5) : "";
    $("evt-lieu").value = e && e.lieu ? e.lieu : "";
    $("evt-description").value = e && e.description ? e.description : "";
    $("evt-infos-saisie").value = e && e.infos ? e.infos : "";
    ciblageEvenement = { departmentIds: [], memberIds: [] };
    $("evt-participants-recherche").value = "";
    $("btn-evt-enregistrer").disabled = true;
    afficherMessage($("msg-evt-form"), "Chargement des départements et des membres…");
    montrer("evenement-form");
    Promise.all([
      SionApi.listerDepartementsEvenement(),
      SionApi.listerMembresEvenement(),
      e ? SionApi.listerCiblageEvenement(e.id) : Promise.resolve({ departmentIds: [], memberIds: [] }),
      e ? SionApi.listerRapporteursEvenement(e.id) : Promise.resolve([])
    ]).then(function (resultats) {
      optionsCiblageEvenement.departements = resultats[0] || [];
      optionsCiblageEvenement.membres = resultats[1] || [];
      ciblageEvenement = resultats[2] || { departmentIds: [], memberIds: [] };
      rapporteursEvenement = resultats[3] || [];
      afficherChoixDepartementsEvenement();
      afficherChoixParticipantsEvenement();
      afficherChoixRapporteursEvenement();
      afficherMessage($("msg-evt-form"), "");
      $("btn-evt-enregistrer").disabled = false;
    }).catch(function (err) {
      afficherMessage($("msg-evt-form"), "Impossible de charger les destinataires : " + SionApi.messageErreur(err));
      $("btn-evt-enregistrer").disabled = true;
    });
  }

  function initEvenements() {
    $("btn-evt-ajouter").addEventListener("click", function () { ouvrirFormulaireEvenement(null); });
    $("evt-recherche").addEventListener("input", dessinerEvenements);
    $("evt-filtre-statut").addEventListener("change", dessinerEvenements);
    $("evt-participants-recherche").addEventListener("input", afficherChoixParticipantsEvenement);
    $("btn-evt-bilan-enregistrer").addEventListener("click", function () {
      var e = evenementCourant;
      var bouton = this;
      if (!e) { return; }
      bouton.disabled = true;
      bouton.textContent = "Enregistrement…";
      SionApi.enregistrerBilanEvenement(e.id, $("evt-bilan-texte").value)
        .then(function () { return chargerEvenements(); })
        .then(function () { ouvrirEvenement(e.id); })
        .then(function () { afficherMessage($("msg-evenement"), "Le bilan a été enregistré.", "ok"); })
        .catch(function (err) { afficherMessage($("msg-evenement"), SionApi.messageErreur(err)); })
        .then(function () { bouton.disabled = false; bouton.textContent = "Enregistrer le bilan"; });
    });
    $("btn-evt-modifier").addEventListener("click", function () {
      if (evenementCourant) { ouvrirFormulaireEvenement(evenementCourant); }
    });

    $("btn-evt-annuler").addEventListener("click", function () {
      if (modeEvenement.type === "modification" && evenementCourant) {
        montrer("evenement");
      } else {
        ouvrirEvenements();
      }
    });

    $("btn-evt-supprimer").addEventListener("click", function () {
      var e = evenementCourant;
      var bouton = this;
      if (!e) { return; }
      if (!window.confirm("Supprimer l'événement « " + e.titre + " » ? Cette action est définitive.")) {
        return;
      }
      bouton.disabled = true;
      SionApi.supprimerEvenement(e.id)
        .then(function () {
          evenementCourant = null;
          return chargerEvenements();
        })
        .then(function () {
          ouvrirEvenements();
          afficherMessage($("msg-evenements"), "L'événement a été supprimé.", "ok");
        })
        .catch(function (err) {
          afficherMessage($("msg-evenement"), SionApi.messageErreur(err));
        })
        .then(function () { bouton.disabled = false; });
    });

    $("form-evenement").addEventListener("submit", function (ev) {
      ev.preventDefault();
      var zone = $("msg-evt-form");
      var bouton = $("btn-evt-enregistrer");

      var titre = $("evt-titre").value.trim();
      var date = $("evt-date").value;
      if (!titre) {
        afficherMessage(zone, "Le titre est obligatoire.");
        return;
      }
      if (!date) {
        afficherMessage(zone, "La date est obligatoire.");
        return;
      }

      var dateFin = $("evt-date-fin").value || null;
      if (dateFin && dateFin < date) {
        afficherMessage(zone, "La date de fin ne peut pas précéder la date de début.");
        return;
      }

      var champs = {
        titre: titre,
        date_debut: date,
        date_fin: dateFin,
        statut: $("evt-statut").value,
        heure_debut: $("evt-heure").value || null,
        lieu: $("evt-lieu").value.trim() || null,
        description: $("evt-description").value.trim() || null,
        infos: $("evt-infos-saisie").value.trim() || null
      };

      var creation = modeEvenement.type === "creation";
      var idModifie = modeEvenement.id;

      afficherMessage(zone, "");
      bouton.disabled = true;
      bouton.textContent = "Enregistrement…";

      var action = SionApi.enregistrerEvenement(champs, ciblageEvenement, creation ? null : idModifie, rapporteursEvenement);

      action
        .then(function (idCree) {
          return chargerEvenements().then(function () { return creation ? idCree : idModifie; });
        })
        .then(function (id) {
          if (creation) {
            ouvrirEvenements();
            afficherMessage($("msg-evenements"), "L'événement a été créé.", "ok");
          } else {
            ouvrirEvenement(id);
            afficherMessage($("msg-evenement"), "Les modifications ont été enregistrées.", "ok");
          }
        })
        .catch(function (err) {
          afficherMessage(zone, SionApi.messageErreur(err));
        })
        .then(function () {
          bouton.disabled = false;
          bouton.textContent = "Enregistrer";
        });
    });
  }

  /* ---------- Mot de passe oublié ---------- */

  var DELAI_RENVOI = 60;

  function arreterMinuteur() {
    if (minuteurRenvoi) {
      clearInterval(minuteurRenvoi);
      minuteurRenvoi = null;
    }
  }

  function demarrerDelaiRenvoi() {
    var bouton = $("btn-oubli-renvoyer");
    var reste = DELAI_RENVOI;
    arreterMinuteur();
    bouton.disabled = true;
    bouton.textContent = "Renvoyer un code (" + reste + " s)";

    minuteurRenvoi = setInterval(function () {
      reste -= 1;
      if (reste <= 0) {
        arreterMinuteur();
        bouton.disabled = false;
        bouton.textContent = "Renvoyer un code";
      } else {
        bouton.textContent = "Renvoyer un code (" + reste + " s)";
      }
    }, 1000);
  }

  function ouvrirOubli() {
    arreterMinuteur();
    $("oubli-email").value = $("champ-email").value.trim();
    $("oubli-code").value = "";
    $("oubli-mdp").value = "";
    $("oubli-mdp2").value = "";
    afficherMessage($("msg-oubli-1"), "");
    afficherMessage($("msg-oubli-2"), "");
    $("form-oubli-1").hidden = false;
    $("form-oubli-2").hidden = true;
    montrer("oubli");
  }

  function retourConnexion() {
    arreterMinuteur();
    montrer("connexion");
  }

  function initOubli() {
    $("btn-oubli").addEventListener("click", ouvrirOubli);

    $("btn-voir-mdp3").addEventListener("click", function () {
      var cache = $("oubli-mdp").type === "password";
      $("oubli-mdp").type = cache ? "text" : "password";
      $("oubli-mdp2").type = cache ? "text" : "password";
      this.textContent = cache ? "Masquer" : "Afficher";
    });

    $("oubli-code").addEventListener("input", function () {
      this.value = this.value.replace(/\D/g, "").slice(0, 6);
    });

    $("form-oubli-1").addEventListener("submit", function (e) {
      e.preventDefault();
      var zone = $("msg-oubli-1");
      var bouton = $("btn-oubli-envoyer");
      var email = $("oubli-email").value.trim();

      if (!/^[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+$/.test(email)) {
        afficherMessage(zone, "Saisissez une adresse e-mail valide.");
        return;
      }

      afficherMessage(zone, "");
      bouton.disabled = true;
      bouton.textContent = "Envoi en cours…";

      SionApi.demanderCode(email)
        .then(function () {
          oubliEmail = email;
          $("oubli-info").textContent =
            "Si cette adresse correspond à un compte, un code à 6 chiffres vient d'être envoyé à " +
            email + ". Il est valable 10 minutes.";
          $("form-oubli-1").hidden = true;
          $("form-oubli-2").hidden = false;
          afficherMessage($("msg-oubli-2"), "");
          demarrerDelaiRenvoi();
        })
        .catch(function (err) {
          afficherMessage(zone, SionApi.messageErreur(err));
        })
        .then(function () {
          bouton.disabled = false;
          bouton.textContent = "Recevoir un code";
        });
    });

    $("btn-oubli-renvoyer").addEventListener("click", function () {
      var zone = $("msg-oubli-2");
      afficherMessage(zone, "");
      this.disabled = true;

      SionApi.demanderCode(oubliEmail)
        .then(function () {
          afficherMessage(zone, "Un nouveau code a été envoyé. Les codes précédents ne fonctionnent plus.", "ok");
          demarrerDelaiRenvoi();
        })
        .catch(function (err) {
          afficherMessage(zone, SionApi.messageErreur(err));
          $("btn-oubli-renvoyer").disabled = false;
        });
    });

    $("form-oubli-2").addEventListener("submit", function (e) {
      e.preventDefault();
      var zone = $("msg-oubli-2");
      var bouton = $("btn-oubli-valider");
      var code = $("oubli-code").value.trim();
      var mdp = $("oubli-mdp").value;

      if (!/^\d{6}$/.test(code)) {
        afficherMessage(zone, "Saisissez le code à 6 chiffres reçu par e-mail.");
        return;
      }
      if (mdp.length < 10) {
        afficherMessage(zone, "Le mot de passe doit comporter au moins 10 caractères.");
        return;
      }
      if (!/[A-Za-z]/.test(mdp) || !/[0-9]/.test(mdp)) {
        afficherMessage(zone, "Le mot de passe doit contenir des lettres et au moins un chiffre.");
        return;
      }
      if (mdp !== $("oubli-mdp2").value) {
        afficherMessage(zone, "Les deux mots de passe ne sont pas identiques.");
        return;
      }

      afficherMessage(zone, "");
      bouton.disabled = true;
      bouton.textContent = "Enregistrement…";

      SionApi.reinitialiserMdp(oubliEmail, code, mdp)
        .then(function () {
          return SionApi.connecter(oubliEmail, mdp);
        })
        .then(function () {
          arreterMinuteur();
          $("oubli-code").value = "";
          $("oubli-mdp").value = "";
          $("oubli-mdp2").value = "";
          return chargerFiche();
        })
        .catch(function (err) {
          afficherMessage(zone, SionApi.messageErreur(err));
        })
        .then(function () {
          bouton.disabled = false;
          bouton.textContent = "Changer mon mot de passe";
        });
    });
  }

  /* ---------- Politique de confidentialité ---------- */

  function ouvrirConfidentialite(origine) {
    origineConfidentialite = origine;
    montrer("confidentialite");
  }

  function initConfidentialite() {
    $("lien-conf-connexion").addEventListener("click", function () { ouvrirConfidentialite("connexion"); });
    $("lien-conf-mdp").addEventListener("click", function () { ouvrirConfidentialite("mdp"); });
    $("lien-conf-fiche").addEventListener("click", function () { ouvrirConfidentialite("fiche"); });
  }

  /* ---------- Premier mot de passe personnel ---------- */

  function initMdp() {
    $("btn-voir-mdp2").addEventListener("click", function () {
      var cache = $("mdp-nouveau").type === "password";
      $("mdp-nouveau").type = cache ? "text" : "password";
      $("mdp-confirmation").type = cache ? "text" : "password";
      this.textContent = cache ? "Masquer" : "Afficher";
    });

    $("btn-mdp-quitter").addEventListener("click", deconnexion);

    $("form-mdp").addEventListener("submit", function (e) {
      e.preventDefault();
      var zone = $("msg-mdp");
      var bouton = $("btn-mdp-ok");
      var mdp = $("mdp-nouveau").value;

      if (mdp.length < 10) {
        afficherMessage(zone, "Le mot de passe doit comporter au moins 10 caractères.");
        return;
      }
      if (!/[A-Za-z]/.test(mdp) || !/[0-9]/.test(mdp)) {
        afficherMessage(zone, "Le mot de passe doit contenir des lettres et au moins un chiffre.");
        return;
      }
      if (mdp !== $("mdp-confirmation").value) {
        afficherMessage(zone, "Les deux mots de passe ne sont pas identiques.");
        return;
      }

      afficherMessage(zone, "");
      bouton.disabled = true;
      bouton.textContent = "Enregistrement…";

      SionApi.changerMdpInitial(mdp)
        .then(function () {
          return SionApi.connecter(utilisateurCourant.email, mdp);
        })
        .then(function () {
          $("mdp-nouveau").value = "";
          $("mdp-confirmation").value = "";
          return chargerFiche();
        })
        .catch(function (err) {
          afficherMessage(zone, SionApi.messageErreur(err));
        })
        .then(function () {
          bouton.disabled = false;
          bouton.textContent = "Enregistrer mon mot de passe";
        });
    });
  }

  /* ---------- Accès d'un membre (responsables) ---------- */

  function dateCourte(iso) {
    var d = new Date(iso);
    return isNaN(d.getTime()) ? "" : d.toLocaleDateString("fr-FR");
  }

  function afficherAcces(m) {
    var visible = peutGerer() && m.statut === "membre";
    $("carte-acces").hidden = !visible;
    $("form-acces").hidden = true;
    if (!visible) { return; }

    var bouton = $("btn-acces");
    if (!m.compte_actif) {
      $("acces-etat").textContent = "Aucun accès n'a été créé pour ce membre.";
      bouton.textContent = "Créer l'accès";
      bouton.hidden = false;
    } else if (m.mdp_temporaire) {
      var date = m.acces_envoye_le ? " le " + dateCourte(m.acces_envoye_le) : "";
      $("acces-etat").textContent = "Accès envoyé" + date + ". Le membre ne s'est pas encore connecté avec un mot de passe personnel.";
      bouton.textContent = "Renvoyer l'accès";
      bouton.hidden = false;
    } else {
      $("acces-etat").textContent = "Compte actif.";
      bouton.hidden = true;
    }
    afficherMessage($("msg-acces"), "");
  }

  function apresAcces(m, message) {
    annuaire.charge = false;
    return chargerAnnuaire().then(function () {
      ouvrirDetail(m.id);
      afficherMessage($("msg-detail"), message, "ok");
    });
  }

  function initAcces() {
    $("btn-acces").addEventListener("click", function () {
      var m = detailCourant;
      if (!m) { return; }

      if (m.compte_actif && m.mdp_temporaire) {
        if (!window.confirm("Envoyer un nouveau mot de passe temporaire à " + nomComplet(m) + " ? L'ancien ne fonctionnera plus.")) {
          return;
        }
        var bouton = this;
        bouton.disabled = true;
        SionApi.creerCompte(m.id, null, "renvoyer")
          .then(function (r) {
            return apresAcces(m, "Un nouvel accès a été envoyé à " + r.email + ".");
          })
          .catch(function (err) {
            afficherMessage($("msg-detail"), SionApi.messageErreur(err));
          })
          .then(function () { bouton.disabled = false; });
        return;
      }

      $("acces-email").value = emailDetail || "";
      afficherMessage($("msg-acces"), "");
      $("form-acces").hidden = false;
      this.hidden = true;
    });

    $("btn-acces-annuler").addEventListener("click", function () {
      $("form-acces").hidden = true;
      $("btn-acces").hidden = false;
    });

    $("form-acces").addEventListener("submit", function (e) {
      e.preventDefault();
      var m = detailCourant;
      var zone = $("msg-acces");
      var bouton = $("btn-acces-envoyer");
      var email = $("acces-email").value.trim();

      if (!m) { return; }
      if (!/^[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+$/.test(email)) {
        afficherMessage(zone, "Saisissez une adresse e-mail valide.");
        return;
      }

      afficherMessage(zone, "");
      bouton.disabled = true;
      bouton.textContent = "Envoi en cours…";

      SionApi.creerCompte(m.id, email, "creer")
        .then(function (r) {
          return apresAcces(m, "L'accès a été créé. Un e-mail a été envoyé à " + r.email + ".");
        })
        .catch(function (err) {
          afficherMessage(zone, SionApi.messageErreur(err));
        })
        .then(function () {
          bouton.disabled = false;
          bouton.textContent = "Créer le compte et envoyer l'e-mail";
        });
    });
  }

  /* ---------- Démarrage ---------- */

  function afficherVersion() {
    var libelle = "Version " + VERSION + " · api " + (SionApi.version || "ancienne");
    var zones = document.querySelectorAll(".version");
    for (var i = 0; i < zones.length; i++) { zones[i].textContent = libelle; }
  }

  function demarrer() {
    afficherVersion();
    initConnexion();
    initialiserNavigation();
    initEdition();
    initVisibilite();
    initMembres();
    initPhoto();
    initAjout();
    initialiserFamilles();
    initialiserOrdreAccueil();
    $("btn-ecodim-actualiser").addEventListener("click", chargerEspaceEcodim);
  initSuiviVisiteurs();
    initMdp();
    initAcces();
    initResponsabilites();
    initDroits();
    initStatut();
    initEvenements();
    initPriere();
    initContacts();
    initNotifications();
    initBoiteNotifications();
    if (window.SionPush) { SionPush.ecouter(); }
    initAide();
    initOubli();
    initConfidentialite();

    $("btn-deconnexion").addEventListener("click", deconnexion);
    $("btn-quitter").addEventListener("click", deconnexion);
    $("btn-reessayer").addEventListener("click", chargerFiche);
    $("onglet-fiche").addEventListener("click", function () {
      afficherMessage($("msg-fiche"), "");
      montrer("fiche");
    });
    $("onglet-membres").addEventListener("click", function () {
      afficherMessage($("msg-membres"), "");
      detailOrigine = "membres";
      ouvrirMembres();
    });
    $("onglet-evenements").addEventListener("click", function () {
      afficherMessage($("msg-evenements"), "");
      ouvrirEvenements();
    });
    $("onglet-plus").addEventListener("click", montrerPlus);
    $("menu-responsables").addEventListener("click", function () {
      detailOrigine = "responsables";
      ouvrirResponsables();
    });


    SionApi.surChangementSession(function (evenement) {
      if (evenement === "SIGNED_OUT") {
        historiqueVues = [];
        fermerNavigation();
        montrer("connexion");
      }
    });

    chargerFiche();
  }

  demarrer();

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(function () {});
  }
})();
