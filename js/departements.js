(function () {
  "use strict";

  var departementId = null;
  var entrees = [];
  var historique = [];
  var statuts = {
    announcement: { draft: "Brouillon", published: "Publié", archived: "Archivé" },
    activity: { planned: "À venir", completed: "Terminée", cancelled: "Annulée" },
    task: { open: "À faire", in_progress: "En cours", completed: "Terminée", cancelled: "Annulée" }
  };
  var libelles = { announcement: "Annonce", activity: "Activité", task: "Tâche" };

  function el(id) { return document.getElementById(id); }
  function creer(tag, classe, texte) {
    var node = document.createElement(tag);
    if (classe) node.className = classe;
    if (texte !== undefined && texte !== null) node.textContent = texte;
    return node;
  }
  function dateLocale(value) {
    if (!value) return "";
    var d = new Date(value);
    return isNaN(d.getTime()) ? "" : d.toLocaleString("fr-FR", {
      day: "2-digit", month: "short", year: "numeric",
      hour: "2-digit", minute: "2-digit"
    });
  }
  function afficherMessage(message, erreur) {
    var zone = el("dep-entry-message");
    if (!zone) return;
    zone.textContent = message || "";
    zone.hidden = !message;
    zone.classList.toggle("dep-entry-message-erreur", !!erreur);
  }
  function statutsPour(type) {
    return statuts[type] || statuts.task;
  }
  function actualiserChampDate() {
    var type = el("dep-entry-type").value;
    el("dep-entry-date-wrap").hidden = type === "announcement";
    el("dep-entry-date-label").textContent = type === "activity" ? "Date et heure de l'activité" : "Échéance de la tâche";
    el("dep-entry-date").required = type !== "announcement";
    el("dep-entry-date").value = "";
  }
  function rendreEntrees() {
    var zone = el("dep-entries-list");
    if (!zone) return;
    zone.textContent = "";
    if (!entrees.length) {
      zone.appendChild(creer("p", "dep-vide", "Aucune annonce, activité ou tâche enregistrée pour ce département."));
      return;
    }
    entrees.forEach(function (entry) {
      var carte = creer("article", "dep-entry-card");
      var haut = creer("div", "dep-entry-head");
      var type = creer("span", "dep-entry-type", libelles[entry.entry_type] || "Élément");
      var date = entry.starts_at || entry.due_at;
      var quand = creer("small", "dep-entry-date", date ? (entry.entry_type === "task" ? "Échéance : " : "Prévu : ") + dateLocale(date) : "");
      haut.appendChild(type);
      haut.appendChild(quand);
      carte.appendChild(haut);
      carte.appendChild(creer("h3", "dep-entry-title", entry.title));
      if (entry.description) carte.appendChild(creer("p", "dep-entry-description", entry.description));
      var actions = creer("div", "dep-entry-actions");
      var select = document.createElement("select");
      select.className = "dep-entry-status";
      select.setAttribute("aria-label", "Statut de " + entry.title);
      Object.keys(statutsPour(entry.entry_type)).forEach(function (key) {
        var option = document.createElement("option");
        option.value = key;
        option.textContent = statutsPour(entry.entry_type)[key];
        select.appendChild(option);
      });
      select.value = entry.status;
      var save = creer("button", "dep-entry-save", "Enregistrer le statut");
      save.type = "button";
      save.addEventListener("click", function () {
        if (select.value === entry.status || save.disabled) return;
        save.disabled = true;
        afficherMessage("");
        SionApi.modifierEntreeDepartement(entry.id, { status: select.value })
          .then(charger)
          .then(function () { afficherMessage("Statut mis à jour."); })
          .catch(function (err) { afficherMessage(SionApi.messageErreur(err), true); })
          .then(function () { save.disabled = false; });
      });
      actions.appendChild(select);
      actions.appendChild(save);
      carte.appendChild(actions);
      carte.appendChild(creer("small", "dep-entry-meta", "Créé le " + dateLocale(entry.created_at)));
      zone.appendChild(carte);
    });
  }
  function rendreHistorique() {
    var zone = el("dep-entry-history");
    if (!zone) return;
    zone.textContent = "";
    if (!historique.length) {
      zone.appendChild(creer("p", "dep-vide", "Aucune modification enregistrée pour le moment."));
      return;
    }
    historique.forEach(function (event) {
      var membre = event.members;
      if (Array.isArray(membre)) membre = membre[0];
      var nom = membre ? [membre.prenom, membre.nom].filter(Boolean).join(" ") : "Compte non disponible";
      var valeurs = event.new_values || event.old_values || {};
      var action = event.action === "created" ? "a créé" : (event.action === "status_changed" ? "a changé le statut de" : "a modifié");
      zone.appendChild(creer("p", "dep-entry-history-line", nom + " " + action + " « " + (valeurs.title || "un élément") + " » · " + dateLocale(event.event_at)));
    });
  }
  function charger() {
    if (!departementId) return Promise.resolve();
    return Promise.all([
      SionApi.listerEntreesDepartement(departementId),
      SionApi.listerHistoriqueEntreesDepartement(departementId)
    ]).then(function (resultats) {
      entrees = resultats[0] || [];
      historique = resultats[1] || [];
      rendreEntrees();
      rendreHistorique();
    });
  }
  function initialiser() {
    var form = el("dep-entry-form");
    if (!form || form.getAttribute("data-lie") === "oui") return;
    form.setAttribute("data-lie", "oui");
    el("dep-entry-type").addEventListener("change", actualiserChampDate);
    actualiserChampDate();
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      if (!departementId) return;
      var type = el("dep-entry-type").value;
      var titre = el("dep-entry-title").value.trim();
      var description = el("dep-entry-description").value.trim();
      var date = el("dep-entry-date").value;
      if (!titre || (type !== "announcement" && !date)) {
        afficherMessage("Renseignez le titre et la date demandée.", true);
        return;
      }
      var payload = {
        department_id: departementId,
        entry_type: type,
        title: titre,
        description: description || null,
        status: type === "announcement" ? "published" : (type === "activity" ? "planned" : "open"),
        starts_at: type === "activity" ? new Date(date).toISOString() : null,
        due_at: type === "task" ? new Date(date).toISOString() : null
      };
      var submit = el("dep-entry-submit");
      submit.disabled = true;
      afficherMessage("");
      SionApi.creerEntreeDepartement(payload)
        .then(function () {
          form.reset();
          actualiserChampDate();
          return charger();
        })
        .then(function () { afficherMessage("Élément enregistré."); })
        .catch(function (err) { afficherMessage(SionApi.messageErreur(err), true); })
        .then(function () { submit.disabled = false; });
    });
  }
  window.SionDepartements = {
    charger: function (id) {
      departementId = id;
      initialiser();
      afficherMessage("");
      return charger().catch(function (err) {
        afficherMessage("Impossible de charger le suivi du département. " + SionApi.messageErreur(err), true);
      });
    }
  };
})();