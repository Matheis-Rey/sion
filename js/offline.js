/* SION — état réseau et socle du mode hors ligne.
 * Cette première étape n'enregistre volontairement aucune mutation métier.
 * Les écritures Supabase restent bloquées par les contrôles réseau existants.
 */
(function () {
  "use strict";
  var bandeau = null;
  var minuteur = null;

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
      bandeau.textContent = "Connexion rétablie — vous pouvez reprendre vos opérations.";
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
  window.addEventListener("offline", function () { afficher(true, false); });
  window.addEventListener("online", function () { afficher(false, true); });
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", verifier, { once: true });
  } else {
    verifier();
  }
  window.SionOffline = {
    estEnLigne: function () { return navigator.onLine; },
    actualiserEtat: verifier
  };
})();
