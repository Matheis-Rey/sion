(function () {
  "use strict";
  var boutonMenu = document.getElementById("menu-reunions");
  var boutonCreer = document.getElementById("reunions-creer");
  var boutonRejoindre = document.getElementById("reunions-rejoindre");
  var boutonQuitter = document.getElementById("reunions-quitter");
  var boutonPartager = document.getElementById("reunions-partager");
  var boutonCopier = document.getElementById("reunions-copier");
  var champTitre = document.getElementById("reunions-titre");
  var champCode = document.getElementById("reunions-code");
  var zoneMessage = document.getElementById("reunions-message");
  var zoneActive = document.getElementById("reunions-active");
  var zoneDemarrage = document.getElementById("reunions-demarrage");
  var iframe = document.getElementById("reunions-jitsi");
  var salleActuelle = "";
  var titreActuel = "";
  if (!boutonMenu || !boutonCreer || !iframe) return;

  function peutCreerReunion() {
    return typeof window.SionPeutCreerReunion === "function" && window.SionPeutCreerReunion();
  }
  function actualiserDroits() {
    var autorise = peutCreerReunion();
    boutonCreer.hidden = !autorise;
    champTitre.hidden = !autorise;
    var labelTitre = document.querySelector('label[for="reunions-titre"]');
    if (labelTitre) labelTitre.hidden = !autorise;
    var titreCreation = zoneDemarrage.querySelector("h2");
    if (titreCreation) titreCreation.hidden = !autorise;
    var separateur = zoneDemarrage.querySelector(".reunions-separateur");
    if (separateur) separateur.hidden = !autorise;
    return autorise;
  }

  function message(texte, type) {
    zoneMessage.textContent = texte || "";
    zoneMessage.className = "message " + (type || "erreur");
    zoneMessage.hidden = !texte;
  }
  function lienSalle(code) { return "https://meet.jit.si/" + encodeURIComponent(code); }
  function genererCode() {
    if (!window.crypto || !window.crypto.getRandomValues) {
      throw new Error("La génération sécurisée d'un code de salle n'est pas disponible sur cet appareil.");
    }
    var octets = new Uint8Array(12);
    window.crypto.getRandomValues(octets);
    var hex = Array.prototype.map.call(octets, function (n) {
      return n.toString(16).padStart(2, "0");
    }).join("").toUpperCase();
    return "SION-" + hex;
  }
  function extraireCode(valeur) {
    var saisie = String(valeur || "").trim();
    if (!saisie) return "";
    try {
      if (/^https:\/\//i.test(saisie)) {
        var url = new URL(saisie);
        if (url.hostname !== "meet.jit.si" || !url.pathname || url.pathname === "/") return "";
        saisie = decodeURIComponent(url.pathname.replace(/^\/+|\/+$/g, ""));
      }
    } catch (_) { return ""; }
    return /^[A-Za-z0-9_-]{5,100}$/.test(saisie) ? saisie : "";
  }
  function ouvrirSalle(code, titre) {
    salleActuelle = code;
    titreActuel = titre || "Réunion SION";
    document.getElementById("reunions-titre-actif").textContent = titreActuel;
    document.getElementById("reunions-code-actif").textContent = code;
    document.getElementById("reunions-partage-message").textContent = "";
    iframe.src = lienSalle(code) + "#config.prejoinPageEnabled=true&config.startWithAudioMuted=true&config.startWithVideoMuted=true";
    zoneDemarrage.hidden = true;
    zoneActive.hidden = false;
    message("");
  }
  function quitterSalle() {
    iframe.src = "about:blank";
    salleActuelle = "";
    titreActuel = "";
    zoneActive.hidden = true;
    zoneDemarrage.hidden = false;
    document.getElementById("reunions-partage-message").textContent = "";
  }
  function copierLien() {
    if (!salleActuelle) return;
    var url = lienSalle(salleActuelle);
    var statut = document.getElementById("reunions-partage-message");
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () {
        statut.textContent = "Lien copié. Vous pouvez l'envoyer aux participants.";
      }).catch(function () {
        statut.textContent = "Copie impossible sur cet appareil. Code de la salle : " + salleActuelle;
      });
    } else {
      statut.textContent = "Copie non disponible. Code de la salle : " + salleActuelle;
    }
  }
  function partager() {
    if (!salleActuelle) return;
    var url = lienSalle(salleActuelle);
    if (navigator.share) {
      navigator.share({ title: titreActuel, text: "Rejoindre la réunion SION : " + titreActuel, url: url })
        .then(function () {
          document.getElementById("reunions-partage-message").textContent = "Menu de partage ouvert.";
        }).catch(function () {});
    } else { copierLien(); }
  }
  actualiserDroits();
  boutonMenu.addEventListener("click", function () {
    if (typeof window.SionAfficherVueReunions === "function") {
      window.SionAfficherVueReunions();
      actualiserDroits();
      message("");
    }
  });
  boutonCreer.addEventListener("click", function () {
    if (!peutCreerReunion()) {
      message("La création des réunions est réservée au Pasteur et aux membres qu’il a explicitement autorisés.");
      actualiserDroits();
      return;
    }
    var titre = champTitre.value.trim();
    if (titre.length < 3) {
      message("Donnez un nom de réunion d'au moins 3 caractères.");
      champTitre.focus();
      return;
    }
    try { ouvrirSalle(genererCode(), titre); }
    catch (erreur) { message(erreur.message || "Impossible de créer la salle."); }
  });
  boutonRejoindre.addEventListener("click", function () {
    var code = extraireCode(champCode.value);
    if (!code) {
      message("Saisissez un code de salle valide ou un lien meet.jit.si complet.");
      champCode.focus();
      return;
    }
    ouvrirSalle(code, "Réunion SION");
  });
  boutonQuitter.addEventListener("click", quitterSalle);
  boutonPartager.addEventListener("click", partager);
  boutonCopier.addEventListener("click", copierLien);
  window.addEventListener("pagehide", function () { iframe.src = "about:blank"; });
})();
