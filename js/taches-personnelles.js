(function () {
  "use strict";

  var dernierMembre = null;
  var derniereMaj = 0;
  var enCours = null;
  var statuts = {
    open: "À faire",
    in_progress: "En cours",
    completed: "Terminée",
    cancelled: "Annulée"
  };

  function el(id) { return document.getElementById(id); }
  function creer(tag, classe, texte) {
    var node = document.createElement(tag);
    if (classe) node.className = classe;
    if (texte !== undefined && texte !== null) node.textContent = texte;
    return node;
  }
  function dateLocale(value) {
    if (!value) return "Sans échéance";
    var date = new Date(value);
    return isNaN(date.getTime()) ? "Sans échéance" : date.toLocaleString("fr-FR", {
      day: "2-digit", month: "short", year: "numeric",
      hour: "2-digit", minute: "2-digit"
    });
  }
  function afficher(taches) {
    var section = el("accueil-section-mes-taches");
    var zone = el("accueil-mes-taches");
    if (!section || !zone) return;
    section.hidden = !taches.length;
    zone.textContent = "";
    if (!taches.length) return;
    taches.forEach(function (tache) {
      var carte = creer("article", "tache-personnelle-carte");
      var entry = Array.isArray(tache.department_entries) ? tache.department_entries[0] : tache.department_entries;
      if (!entry) return;
      var dept = Array.isArray(entry.departments) ? entry.departments[0] : entry.departments;
      carte.appendChild(creer("small", "tache-personnelle-departement", dept ? dept.nom : "Département"));
      carte.appendChild(creer("strong", "tache-personnelle-titre", entry.title));
      if (entry.description) carte.appendChild(creer("p", "tache-personnelle-description", entry.description));
      carte.appendChild(creer("small", "tache-personnelle-echeance", "Échéance : " + dateLocale(entry.due_at)));
      var actions = creer("div", "tache-personnelle-actions");
      var select = document.createElement("select");
      select.className = "tache-personnelle-statut";
      select.setAttribute("aria-label", "Statut de la tâche " + tache.title);
      Object.keys(statuts).forEach(function (key) {
        var option = document.createElement("option");
        option.value = key;
        option.textContent = statuts[key];
        select.appendChild(option);
      });
      select.value = tache.status;
      var save = creer("button", "tache-personnelle-enregistrer", "Mettre à jour");
      save.type = "button";
      save.addEventListener("click", function () {
        if (select.value === tache.status || save.disabled) return;
        save.disabled = true;
        SionApi.modifierStatutTacheDepartement(tache.entry_id, select.value)
          .then(function () { return charger(dernierMembre, true); })
          .catch(function (err) {
            var message = SionApi.messageErreur(err);
            save.textContent = message || "Réessayer";
          })
          .then(function () { save.disabled = false; });
      });
      actions.appendChild(select);
      actions.appendChild(save);
      carte.appendChild(actions);
      zone.appendChild(carte);
    });
  }
  function charger(membreId, forcer) {
    if (!membreId || !el("accueil-mes-taches")) return Promise.resolve();
    var maintenant = Date.now();
    if (!forcer && dernierMembre === membreId && maintenant - derniereMaj < 20000) {
      return enCours || Promise.resolve();
    }
    dernierMembre = membreId;
    enCours = SionApi.listerMesTachesDepartement(membreId).then(function (taches) {
      derniereMaj = Date.now();
      afficher(taches || []);
    }).catch(function (err) {
      var section = el("accueil-section-mes-taches");
      var zone = el("accueil-mes-taches");
      if (section && zone) {
        section.hidden = false;
        zone.textContent = "";
        zone.appendChild(creer("p", "tache-personnelle-erreur", "Impossible de charger vos tâches. " + SionApi.messageErreur(err)));
      }
    }).then(function () { enCours = null; });
    return enCours;
  }
  window.SionTachesPersonnelles = { charger: charger };
})();