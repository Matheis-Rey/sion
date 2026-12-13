/* SION — état réseau et socle du mode hors ligne.
 * Cette première étape n'enregistre volontairement aucune mutation métier.
 * Les écritures Supabase restent bloquées par les contrôles réseau existants.
 */
(function () {
  "use strict";
  var bandeau = null;
  var minuteur = null;
  var serveurIndisponible = false;

  function creerBandeau() {
    if (bandeau || !document.body) return;
    bandeau = document.createElement("div");
    bandeau.id = "sion-etat-reseau";
    bandeau.className = "sion-etat-reseau";
    bandeau.setAttribute("role", "status");
    bandeau.setAttribute("aria-live", "polite");
    bandeau.hidden = true;
    var barre = document.getElementById("barre");
    if (barre && barre.parentNode) barre.parentNode.insertBefore(bandeau, barre.nextSibling);
    else document.body.insertBefore(bandeau, document.body.firstChild);
  }

  function afficher(horsLigne, retabli) {
    creerBandeau();
    if (!bandeau) return;
    if (minuteur) { clearTimeout(minuteur); minuteur = null; }
    if (horsLigne) {
      bandeau.textContent = "Mode hors ligne — SION peut afficher les fichiers déjà chargés. Les modifications nécessitant le serveur ne sont pas enregistrées : attendez le retour du réseau avant de valider.";
      bandeau.classList.add("est-hors-ligne");
      bandeau.classList.remove("est-retabli");
      bandeau.hidden = false;
      return;
    }
    if (retabli) {
      bandeau.textContent = "Réseau rétabli — le serveur SION sera vérifié lors de votre prochaine opération.";
      bandeau.classList.remove("est-hors-ligne");
      bandeau.classList.add("est-retabli");
      bandeau.hidden = false;
      minuteur = setTimeout(function () {
        if (bandeau) bandeau.hidden = true;
      }, 4500);
      return;
    }
    bandeau.hidden = true;
    bandeau.classList.remove("est-hors-ligne", "est-retabli");
  }

  function verifier() { afficher(!navigator.onLine, false); }

  function signalerErreurReseau(erreur) {
    var message = String((erreur && erreur.message) || "").toLowerCase();
    var reseau = !!(erreur && erreur.status === 0) ||
      message.indexOf("failed to fetch") !== -1 ||
      message.indexOf("networkerror") !== -1 ||
      message.indexOf("load failed") !== -1;
    if (!reseau) return;
    serveurIndisponible = true;
    creerBandeau();
    if (!bandeau) return;
    if (minuteur) { clearTimeout(minuteur); minuteur = null; }
    bandeau.textContent = navigator.onLine
      ? "Le serveur SION ne répond pas. Vérifiez votre connexion puis réessayez. Vos modifications ne sont pas enregistrées."
      : "Mode hors ligne — SION peut afficher les fichiers déjà chargés. Les modifications nécessitant le serveur ne sont pas enregistrées.";
    bandeau.classList.add("est-hors-ligne");
    bandeau.classList.remove("est-retabli");
    bandeau.hidden = false;
  }

  function signalerReponseServeur() {
    if (!serveurIndisponible) return;
    serveurIndisponible = false;
    afficher(false, true);
    if (bandeau) bandeau.textContent = "Connexion au serveur SION rétablie.";
  }
  window.addEventListener("offline", function () { afficher(true, false); });
  window.addEventListener("online", function () {
    if (serveurIndisponible) {
      creerBandeau();
      if (bandeau) bandeau.textContent = "Réseau détecté — en attente d’une réponse du serveur SION.";
      return;
    }
    afficher(false, true);
  });
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", verifier, { once: true });
  } else {
    verifier();
  }
  window.SionOffline = {
    estEnLigne: function () { return navigator.onLine; },
    actualiserEtat: verifier,
    signalerErreurReseau: signalerErreurReseau,
    signalerReponseServeur: signalerReponseServeur,
    serveurEstIndisponible: function () { return serveurIndisponible; }
  };
})();
