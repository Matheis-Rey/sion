(function () {
  "use strict";
  var departementId = null, membres = [], acteurId = null, responsable = false;
  var sessions = [], autorisations = [], sessionActive = null, zone = null;

  function el(tag, cls, value) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (value !== undefined && value !== null) n.textContent = String(value);
    return n;
  }
  function nom(m) {
    if (!m) return "Membre indisponible";
    return [m.prenom, m.nom].filter(Boolean).join(" ") || "Membre";
  }
  function dateFr(v) {
    if (!v) return "Date inconnue";
    var p = String(v).split("-");
    return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0] : v;
  }
  function heureFr(v) { return String(v || "").slice(0, 5); }
  function statutFr(v) { return v === "present" ? "Présent" : v === "absent" ? "Absent" : v === "retard" ? "Retard" : "Non pointé"; }
  function nomJoint(x) { return x && x.member ? nom(x.member) : "Membre"; }
  function dateHeure(v) {
    try { return new Date(v).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }); }
    catch (_) { return v || ""; }
  }
  function message(txt, erreur) {
    var n = el("p", "pg-message" + (erreur ? " erreur" : ""), txt);
    n.setAttribute("role", "status");
    return n;
  }
  function bouton(label, cls, action, disabled) {
    var b = el("button", cls, label);
    b.type = "button"; b.disabled = !!disabled; b.addEventListener("click", action);
    return b;
  }
  function appeler(promise, onOk, onError) {
    Promise.resolve(promise).then(onOk).catch(function (e) {
      console.error("[SION] Pointage général :", e);
      if (onError) onError(e);
    });
  }
  function peutPointer() {
    return responsable || autorisations.some(function (a) {
      return a.member_id === acteurId && !a.revoked_at;
    });
  }
  function retardPossible(s) {
    var debut = new Date(String(s.service_date) + "T" + heureFr(s.start_time) + ":00");
    return !isNaN(debut.getTime()) && Date.now() > debut.getTime();
  }
  function construire() {
    var existant = document.getElementById("dep-pointage-general");
    if (existant) existant.remove();
    zone = el("section", "dep-carte pg-section");
    zone.id = "dep-pointage-general";
    var head = el("div", "dep-entete");
    var titres = el("div");
    titres.appendChild(el("p", "dep-sur-titre", "SUIVI DES PRÉSENCES"));
    titres.appendChild(el("h2", "", "Pointage général"));
    head.appendChild(titres);
    zone.appendChild(head);
    zone.appendChild(el("p", "pg-aide", "Présent en vert · Absent en rouge · Retard en orange. Les membres du département consultent les résultats ; seuls le responsable et les personnes qu’il autorise peuvent pointer ou corriger."));
    if (responsable) {
      var form = el("form", "pg-form");
      form.id = "pg-session-form";
      var titre = el("label", "", "Intitulé de la séance");
      var champTitre = el("input", "dep-recherche"); champTitre.name = "title"; champTitre.value = "Culte"; champTitre.maxLength = 120; champTitre.required = true;
      titre.appendChild(champTitre); form.appendChild(titre);
      var ligne = el("div", "pg-form-grid");
      var d = el("label", "", "Date"); var date = el("input", "dep-recherche"); date.type = "date"; date.name = "service_date"; date.required = true; var now = new Date(); date.value = now.getFullYear() + "-" + String(now.getMonth()+1).padStart(2,"0") + "-" + String(now.getDate()).padStart(2,"0"); d.appendChild(date);
      var h = el("label", "", "Heure de début"); var heure = el("input", "dep-recherche"); heure.type = "time"; heure.name = "start_time"; heure.required = true; heure.value = "09:00"; h.appendChild(heure);
      ligne.appendChild(d); ligne.appendChild(h); form.appendChild(ligne);
      var submit = el("button", "bouton pg-create", "Créer la séance"); submit.type = "submit"; form.appendChild(submit);
      var msg = el("p", "pg-inline-message"); msg.id = "pg-session-message"; msg.hidden = true; form.appendChild(msg);
      form.addEventListener("submit", function (e) {
        e.preventDefault(); submit.disabled = true; msg.hidden = true;
        appeler(window.SionApi.creerSessionPointageGeneral({
          department_id: departementId, title: champTitre.value.trim(),
          service_date: date.value, start_time: heure.value
        }), function () { form.reset(); champTitre.value = "Culte"; heure.value = "09:00"; chargerSessions(); msg.textContent = "Séance créée."; msg.hidden = false; submit.disabled = false; },
        function (err) { msg.textContent = window.SionApi.messageErreur(err); msg.hidden = false; submit.disabled = false; });
      });
      zone.appendChild(form);
    }
    var liste = el("div", "pg-sessions");
    liste.id = "pg-sessions";
    zone.appendChild(liste);
    var auth = el("section", "pg-authorizations");
    auth.id = "pg-authorizations";
    if (responsable) zone.appendChild(auth);
    var anchor = document.getElementById("dep-espace-gestion");
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(zone, anchor.nextSibling);
    else document.getElementById("dep-contenu").appendChild(zone);
  }
  function chargerSessions() {
    var liste = document.getElementById("pg-sessions");
    if (!liste) return;
    liste.textContent = "Chargement des séances…";
    appeler(window.SionApi.listerSessionsPointageGeneral(departementId), function (rows) {
      sessions = rows || [];
      if (!sessions.length) {
        liste.textContent = "";
        liste.appendChild(message("Aucune séance de pointage n’a encore été créée pour ce département.", false));
        if (responsable) chargerAutorisations();
        return;
      }
      liste.textContent = "";
      sessions.forEach(function (s, index) {
        var card = el("article", "pg-session-card");
        var top = el("div", "pg-session-head");
        var title = el("div");
        title.appendChild(el("h3", "", s.title));
        title.appendChild(el("p", "pg-session-meta", dateFr(s.service_date) + " · " + heureFr(s.start_time)));
        top.appendChild(title);
        var count = (s.attendance || []).length;
        top.appendChild(el("span", "pg-count", count + " pointé(s)"));
        card.appendChild(top);
        var actions = el("div", "pg-session-actions");
        var open = bouton(sessionActive === s.id ? "Masquer les présences" : "Ouvrir le pointage", "bouton bouton-secondaire", function () {
          sessionActive = sessionActive === s.id ? null : s.id;
          chargerSessions();
        });
        actions.appendChild(open);
        var history = bouton("Historique", "bouton bouton-secondaire", function () { afficherHistorique(s, card); });
        actions.appendChild(history);
        card.appendChild(actions);
        if (sessionActive === s.id) rendrePointages(s, card);
        liste.appendChild(card);
      });
      if (responsable) chargerAutorisations();
    }, function () { liste.textContent = "Impossible de charger les séances. Vérifiez la connexion puis actualisez."; });
  }
  function rendrePointages(s, card) {
    var peut = peutPointer();
    var attendance = {};
    (s.attendance || []).forEach(function (x) { attendance[x.member_id] = x; });
    var wrap = el("div", "pg-attendance-list");
    membres.forEach(function (m) {
      var a = attendance[m.id] || null;
      var row = el("article", "pg-member-row" + (a ? " pg-" + a.status : ""));
      var identity = el("div", "pg-member-identity");
      identity.appendChild(el("strong", "", nom(m)));
      identity.appendChild(el("small", "pg-status-label", statutFr(a && a.status)));
      if (a) {
        var latest = (s.attendance || []).filter(function (x) { return x.member_id === m.id; })[0];
        if (latest && latest.updated_at) identity.appendChild(el("small", "pg-time", "Dernière action : " + dateHeure(latest.updated_at) + (latest.actor ? " · par " + nom(latest.actor) : "")));
      }
      row.appendChild(identity);
      if (peut) {
        var buttons = el("div", "pg-actions");
        [["present","Présent","pointage-present"],["absent","Absent","pointage-absent"],["retard","Retard","pointage-retard"]].forEach(function (st) {
          var b = bouton(st[1], "pointage-action " + st[2] + ((a && a.status === st[0]) ? " pointage-selectionne" : ""), function () {
            b.disabled = true;
            appeler(window.SionApi.enregistrerPointageGeneral({
              session_id: s.id, department_id: departementId, member_id: m.id, status: st[0]
            }), function () { chargerSessions(); }, function (err) { window.alert(window.SionApi.messageErreur(err)); b.disabled = false; });
          }, (st[0] === "retard" && !retardPossible(s)) || (a && a.status === st[0]));
          buttons.appendChild(b);
        });
        row.appendChild(buttons);
      }
      wrap.appendChild(row);
    });
    if (!peut) wrap.prepend(message("Consultation uniquement : vous n’avez pas reçu l’autorisation de pointage.", false));
    card.appendChild(wrap);
  }
  function afficherHistorique(s, card) {
    var ancien = card.querySelector(".pg-history");
    if (ancien) { ancien.remove(); return; }
    var bloc = el("div", "pg-history"); bloc.appendChild(el("h4", "", "Historique des pointages"));
    bloc.appendChild(el("p", "pg-aide", "Chaque création et chaque correction est conservée."));
    card.appendChild(bloc);
    appeler(window.SionApi.listerHistoriquePointageGeneral(s.id), function (events) {
      if (!events.length) { bloc.appendChild(el("p", "pg-aide", "Aucune modification enregistrée.")); return; }
      events.forEach(function (ev) {
        var changement = ev.old_status ? statutFr(ev.old_status) + " → " + statutFr(ev.new_status) : statutFr(ev.new_status);
        bloc.appendChild(el("p", "pg-history-line", nomJoint(ev) + " · " + changement + " · par " + nom(ev.actor) + " · " + dateHeure(ev.event_at)));
      });
    }, function () { bloc.appendChild(message("Historique indisponible.", true)); });
  }
  function chargerAutorisations() {
    var bloc = document.getElementById("pg-authorizations");
    if (!bloc) return;
    bloc.textContent = "";
    bloc.appendChild(el("h3", "", "Autorisations de pointage"));
    bloc.appendChild(el("p", "pg-aide", "Le responsable peut autoriser un ou plusieurs membres actifs de ce département. Il peut retirer une autorisation à tout moment."));
    var form = el("form", "pg-auth-form");
    var select = el("select", "dep-recherche"); select.required = true;
    var opt = el("option", "", "Choisir un membre…"); opt.value = ""; select.appendChild(opt);
    membres.filter(function (m) { return m.id !== acteurId; }).forEach(function (m) {
      var o = el("option", "", nom(m)); o.value = m.id; select.appendChild(o);
    });
    form.appendChild(select);
    var add = el("button", "bouton bouton-secondaire", "Autoriser"); add.type = "submit"; form.appendChild(add);
    form.addEventListener("submit", function (e) {
      e.preventDefault(); if (!select.value) return; add.disabled = true;
      appeler(window.SionApi.autoriserPointageGeneral(departementId, select.value), function () { chargerAutorisations(); }, function (err) { window.alert(window.SionApi.messageErreur(err)); add.disabled = false; });
    });
    bloc.appendChild(form);
    appeler(window.SionApi.listerAutorisationsPointageGeneral(departementId), function (rows) {
      autorisations = rows || [];
      var actives = autorisations.filter(function (a) { return !a.revoked_at; });
      if (!actives.length) bloc.appendChild(el("p", "pg-aide", "Aucune autorisation active."));
      actives.forEach(function (a) {
        var row = el("div", "pg-auth-row"); row.appendChild(el("strong", "", nomJoint(a)));
        row.appendChild(bouton("Retirer", "bouton bouton-secondaire", function () {
          if (!window.confirm("Retirer l’autorisation de pointage de " + nomJoint(a) + " ?")) return;
          appeler(window.SionApi.retirerAutorisationPointageGeneral(a.id), function () { chargerAutorisations(); }, function (err) { window.alert(window.SionApi.messageErreur(err)); });
        }));
        bloc.appendChild(row);
      });
      var details = el("details", "pg-auth-history"); details.appendChild(el("summary", "", "Historique des autorisations"));
      var history = el("div", "pg-history"); details.appendChild(history); bloc.appendChild(details);
      appeler(window.SionApi.listerHistoriqueAutorisationsPointageGeneral(departementId), function (events) {
        if (!events.length) history.appendChild(el("p", "pg-aide", "Aucun changement d’autorisation."));
        events.forEach(function (ev) { history.appendChild(el("p", "pg-history-line", nomJoint(ev) + " · " + (ev.action === "autorisation_accordee" ? "autorisé" : "autorisation retirée") + " par " + nom(ev.actor) + " · " + dateHeure(ev.event_at))); });
      });
    }, function (err) { bloc.appendChild(message(window.SionApi.messageErreur(err), true)); });
  }
  function charger(id, listeMembres, idActeur, estResponsable) {
    departementId = id; acteurId = idActeur; responsable = !!estResponsable;
    membres = (listeMembres || []).filter(function (m) {
      return m.statut === "membre" && m.compte_actif === true && m.mdp_temporaire !== true &&
        (m.departements || []).some(function (d) { return d.id === departementId; });
    }).sort(function (a, b) { return nom(a).localeCompare(nom(b), "fr"); });
    if (!membres.length) return;
    autorisations = [];
    construire();
    chargerSessions();
    if (!responsable) {
      appeler(window.SionApi.listerAutorisationsPointageGeneral(departementId), function (rows) { autorisations = rows || []; if (sessionActive) chargerSessions(); });
    }
  }
  window.SionPointageGeneral = { charger: charger };
})();