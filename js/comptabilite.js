(function () {
  "use strict";
  var root = document.getElementById("comptabilite-contenu");
  var menu = document.getElementById("menu-comptabilite");
  var donnees = null;
  var onglet = "accueil";
  var charge = false;
  var chargement = false;
  var message = "";

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];
    });
  }
  function fcfa(v) {
    return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(Number(v || 0)) + " F CFA";
  }
  function dateFr(v) {
    if (!v) return "—";
    var d = new Date(v + (String(v).length === 10 ? "T12:00:00" : ""));
    return isNaN(d.getTime()) ? esc(v) : d.toLocaleDateString("fr-FR");
  }
  function dateHeure(v) {
    if (!v) return "—";
    var d = new Date(v);
    return isNaN(d.getTime()) ? "—" : d.toLocaleString("fr-FR");
  }
  function nomMembre(m) {
    return m ? [m.prenom, m.nom].filter(Boolean).join(" ") : "—";
  }
  function departementsComptables() {
    return (donnees.access.departements || []).map(function (x) {
      return { id: Number(x.department_id || (x.department && x.department.id)), nom: x.department && x.department.nom || "Département" };
    }).filter(function (x) { return Number.isFinite(x.id) && x.id > 0; });
  }
  function champDepartementComptable(label) {
    if (donnees.access.centralAdmin) return '<p class="compta-note full">Périmètre : comptabilité générale de l’Église. Aucune caisse départementale n’est incluse.</p>';
    var ds = departementsComptables();
    if (ds.length === 1) return '<input type="hidden" name="department_id" value="' + ds[0].id + '"><p class="compta-note full">' + esc(label || "Département") + ' : ' + esc(ds[0].nom) + '</p>';
    return '<label>' + esc(label || "Département") + '<select name="department_id" required>' + ds.map(function (d) { return '<option value="' + d.id + '">' + esc(d.nom) + '</option>'; }).join("") + '</select></label>';
  }
  function departementIdComptable(data) {
    if (donnees.access.centralAdmin) return null;
    var id = data && data.department_id ? Number(data.department_id) : (departementsComptables()[0] || {}).id;
    return Number.isFinite(id) ? id : null;
  }
  function statutLabel(s) {
    return s === "validated" ? "Validée" : s === "rejected" ? "Rejetée" : "En attente";
  }
  function statutClasse(s) {
    return s === "validated" ? "ok" : s === "rejected" ? "ko" : "attente";
  }
  function operationsValidees() {
    return (donnees.operations || []).filter(function (o) { return o.status === "validated"; });
  }
  function total(list, direction) {
    return list.filter(function (o) { return !direction || o.direction === direction; })
      .reduce(function (n, o) { return n + Number(o.amount || 0); }, 0);
  }
  function totalCaisses() {
    return (donnees.comptes || []).reduce(function (n, a) {
      var net = operationsValidees().filter(function (o) { return o.account_id === a.id && String(o.transaction_date) >= String(a.opening_balance_date); })
        .reduce(function (s, o) { return s + (o.direction === "income" ? 1 : -1) * Number(o.amount); }, 0);
      return n + Number(a.opening_balance || 0) + net;
    }, 0);
  }
  function tabs() {
    var base = [
      ["dashboard","Vue d'ensemble","▦"],
      ["operations","Opérations","↕"],
      ["caisses","Caisses et comptes","▣"]
    ];
    if (donnees.access.admin) {
      base = base.concat([
        ["budgets","Budgets","▤"],["projets","Projets","◇"],
        ["engagements","Dettes et créances","⇄"],["rapports","Rapports","▥"],
        ["clotures","Clôtures","▣"],["historique","Historique","◷"]
      ]);
      if (donnees.access.centralAdmin) base.push(["wave","Paiement Wave","↗"]);
    } else {
      base.push(["historique","Historique","◷"]);
    }
    return base;
  }
  function navHtml() {
    return '<nav class="compta-tabs' + (onglet === "accueil" ? " compta-tabs-accueil" : "") + '" aria-label="Rubriques comptabilité">' + tabs().map(function (t) {
      return '<button type="button" data-compta-tab="' + t[0] + '" class="' + (onglet === t[0] ? "actif" : "") + '"><span>' + t[2] + '</span>' + t[1] + '</button>';
    }).join("") + '</nav>';
  }
  function tableauVide(txt, colspan) {
    return '<tr><td colspan="' + (colspan || 5) + '" class="compta-vide">' + esc(txt) + '</td></tr>';
  }
  function tableOperations(list, actions) {
    if (!list.length) return '<div class="compta-empty">Aucune opération pour le moment.</div>';
    return '<div class="compta-table-wrap"><table class="compta-table"><thead><tr><th>Date</th><th>Nature</th><th>Catégorie / Description</th><th>Caisse</th><th>Montant</th><th>État</th>' + (actions ? '<th>Actions</th>' : '') + '</tr></thead><tbody>' +
      list.map(function (o) {
        var actionsHtml = "";
        if (actions && donnees.access.admin && o.status === "pending") {
          actionsHtml = '<button type="button" class="compta-mini-action" data-valider="' + o.id + '">Valider</button><button type="button" class="compta-mini-action danger" data-rejeter="' + o.id + '">Rejeter</button>';
        } else if (actions && donnees.access.admin && o.status === "validated" && !o.reverses_transaction_id) {
          actionsHtml = '<button type="button" class="compta-mini-action danger" data-contrepasser="' + o.id + '">Corriger</button>';
        }
        return '<tr><td>' + dateFr(o.transaction_date) + '<small>Saisie : ' + dateHeure(o.entered_at) + '</small></td><td><span class="compta-type ' + o.direction + '">' + (o.direction === "income" ? "Recette" : "Dépense") + '</span></td><td><strong>' + esc(o.category && o.category.label || "Catégorie") + '</strong><small>' + esc(o.description) + '</small>' + (o.counterparty ? '<small>Interlocuteur : ' + esc(o.counterparty) + '</small>' : '') + (o.commitment ? '<small>Lié à : ' + (o.commitment.kind==="payable"?"Dette · ":"Créance · ") + esc(o.commitment.label) + '</small>' : '') + (o.project ? '<small>Projet : ' + esc(o.project.name) + '</small>' : '') + (o.receipt_url ? '<small><a class="compta-receipt" href="' + esc(o.receipt_url) + '" target="_blank" rel="noopener noreferrer">Voir le justificatif</a></small>' : '') + '<small>Par : ' + esc(nomMembre(o.entrant)) + '</small>' + (o.rejection_reason ? '<small class="compta-rejection">Motif : ' + esc(o.rejection_reason) + '</small>' : '') + (o.reverses_transaction_id ? '<small>Contrepassation liée à : ' + esc(o.reverses_transaction_id) + '</small>' : '') + '</td><td>' + esc(o.account && o.account.name || "—") + '</td><td class="compta-montant ' + o.direction + '">' + (o.direction === "income" ? "+" : "−") + fcfa(o.amount) + '</td><td><span class="compta-status ' + statutClasse(o.status) + '">' + statutLabel(o.status) + '</span>' + (o.validateur ? '<small>Par : ' + esc(nomMembre(o.validateur)) + '</small>' : '') + '</td>' + (actions ? '<td class="compta-actions">' + actionsHtml + '</td>' : '') + '</tr>';
      }).join("") + '</tbody></table></div>';
  }
  function dashboardHtml() {
    var valides = operationsValidees();
    var now = new Date();
    var mois = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0");
    var duMois = valides.filter(function (o) { return String(o.transaction_date).slice(0,7) === mois; });
    var attente = donnees.operations.filter(function (o) { return o.status === "pending"; }).length;
    var recettes = total(duMois, "income");
    var depenses = total(duMois, "expense");
    return '<div class="compta-kpis">' +
      '<article><span>Recettes du mois</span><strong class="positif">' + fcfa(recettes) + '</strong><small>Opérations validées</small></article>' +
      '<article><span>Dépenses du mois</span><strong class="negatif">' + fcfa(depenses) + '</strong><small>Opérations validées</small></article>' +
      '<article><span>Solde des caisses visibles</span><strong>' + fcfa(totalCaisses()) + '</strong><small>Soldes d’ouverture + mouvements validés</small></article>' +
      '<article><span>À valider</span><strong>' + attente + '</strong><small>Opérations en attente</small></article></div>' +
      '<section class="compta-card"><div class="compta-card-head"><div><span class="compta-eyebrow">SUIVI FINANCIER</span><h2>Dernières opérations</h2></div><button type="button" class="compta-link" data-compta-tab="operations">Tout voir</button></div>' +
      tableOperations(donnees.operations.slice(0,7), true) + '</section>' +
      '<section class="compta-card"><div class="compta-card-head"><div><span class="compta-eyebrow">RÉPARTITION</span><h2>État des caisses</h2></div></div>' +
      (donnees.comptes.length ? '<div class="compta-account-list">' + donnees.comptes.map(function (a) {
        var net = operationsValidees().filter(function (o) { return o.account_id === a.id && String(o.transaction_date) >= String(a.opening_balance_date); }).reduce(function (s,o) { return s + (o.direction === "income" ? 1 : -1) * Number(o.amount); },0);
        return '<div><span class="compta-account-icon">▣</span><span><strong>' + esc(a.name) + '</strong><small>' + (a.scope === "central" ? "Caisse centrale" : "Caisse · " + esc(a.department && a.department.nom || "Département")) + '</small></span><b>' + fcfa(Number(a.opening_balance || 0) + net) + '</b></div>';
      }).join("") + '</div>' : '<div class="compta-empty">Aucune caisse accessible.</div>') + '</section>';
  }
  function formOperationHtml() {
    var cats = donnees.categories.filter(function (c) { return c.direction === "income"; });
    var accounts = donnees.comptes;
    var commitments = donnees.access.admin ? donnees.engagements.filter(function(e){return e.status==="open"||e.status==="partial";}) : [];
    var commitmentField = donnees.access.admin ? '<label>Dette / créance liée (facultatif)<select name="commitment_id"><option value="">Aucun règlement lié</option>' + commitments.map(function(e){return '<option value="'+e.id+'">'+(e.kind==="payable"?"Dette à payer · ":"Créance à recevoir · ")+esc(e.label)+' · Reste '+fcfa(Number(e.amount)-Number(e.settled_amount))+'</option>';}).join("") + '</select></label>' : '';
    var projectField = donnees.access.admin ? '<label>Projet lié (facultatif)<select name="project_id"><option value="">Aucun projet lié</option>' + donnees.projets.filter(function(p){return p.status!=="completed"&&p.status!=="cancelled";}).map(function(p){return '<option value="'+p.id+'">'+esc(p.name)+'</option>';}).join("") + '</select></label>' : '';
    return (accounts.length ? '' : '<p class="compta-note">' + (donnees.access.centralAdmin ? "Aucune caisse centrale n’est encore disponible. Crée-la dans « Caisses et comptes »." : "Aucune caisse n’est encore disponible. Le responsable habilité peut créer la caisse de ce département dans « Caisses et comptes ». Elle restera indépendante de la comptabilité générale de l’Église.") + '</p>') + '<section class="compta-card"><div class="compta-card-head"><div><span class="compta-eyebrow">SAISIE COMPTABLE</span><h2>Enregistrer une opération</h2></div></div>' +
      '<form class="compta-form" data-compta-form="operation">' +
      '<label>Type d’opération<select name="direction" required><option value="income">Recette</option><option value="expense">Dépense</option></select></label>' +
      '<label>Catégorie<select name="category_id" required>' + cats.map(function (c) { return '<option value="' + c.id + '">' + esc(c.label) + '</option>'; }).join("") + '</select></label>' +
      '<label>Caisse / compte<select name="account_id" required>' + accounts.map(function (a) { return '<option value="' + a.id + '">' + esc(a.name) + (a.department && a.department.nom ? " · " + esc(a.department.nom) : "") + '</option>'; }).join("") + '</select></label>' +
      commitmentField + projectField +
      '<label>Montant (FCFA)<input name="amount" type="number" min="1" step="1" inputmode="numeric" required placeholder="Ex. 25000"></label>' +
      '<label>Date de l’opération<input name="transaction_date" type="date" value="' + new Date().toISOString().slice(0,10) + '" required></label>' +
      '<label>Mode de paiement<select name="payment_method"><option value="cash">Espèces</option><option value="wave">Wave (saisie manuelle)</option><option value="orange_money">Orange Money</option><option value="mtn_money">MTN Mobile Money</option><option value="bank_transfer">Virement bancaire</option><option value="check">Chèque</option><option value="other">Autre</option></select></label>' +
      '<label>Description<input name="description" maxlength="240" required placeholder="Objet de l’opération"></label>' +
      '<label>Personne / organisme (facultatif)<input name="counterparty" maxlength="160" placeholder="Nom du bénéficiaire ou donateur"></label>' +
      '<label>Référence (facultatif)<input name="reference" maxlength="120" placeholder="N° reçu, référence de transfert…"></label>' +
      '<label>Justificatif (PDF ou image, 10 Mo max)<input name="justificatif" type="file" accept="application/pdf,image/jpeg,image/png,image/webp"></label>' +
      '<p class="compta-note full">L’opération sera d’abord enregistrée « En attente ». La comptabilité devra la vérifier et la valider avant son intégration aux soldes.</p>' +
      '<div class="compta-form-actions full"><button class="bouton" type="submit">Enregistrer l’opération</button><span class="compta-form-message" role="status"></span></div></form></section>';
  }
  function operationsHtml() {
    var pending = donnees.operations.filter(function (o) { return o.status === "pending"; });
    var history = donnees.operations.filter(function (o) { return o.status !== "pending"; });
    return (donnees.access.centralAdmin ? '' : '<div class="compta-note">Cette comptabilité est autonome : les opérations sont enregistrées, validées et suivies dans le périmètre de ton département, sans être transmises à la comptabilité générale de l’Église.</div>') + formOperationHtml() +
      '<section class="compta-card"><div class="compta-card-head"><div><span class="compta-eyebrow">VALIDATION</span><h2>Opérations en attente (' + pending.length + ')</h2></div></div>' +
      tableOperations(pending, true) + '</section><section class="compta-card"><div class="compta-card-head"><div><span class="compta-eyebrow">REGISTRE</span><h2>Opérations traitées</h2></div></div>' + tableOperations(history, true) + '</section>';
  }
  function caissesHtml() {
    var form = donnees.access.admin ? '<section class="compta-card"><h2>Créer une caisse ou un compte</h2><form class="compta-form" data-compta-form="caisse">' +
      '<label>Nom<input name="name" required maxlength="100" placeholder="Ex. Caisse du département"></label><label>Code interne<input name="code" required maxlength="40" placeholder="CAISSE-INTERNE"></label>' +
      '<label>Type<select name="account_type"><option value="cash">Espèces</option><option value="wave">Wave</option><option value="mobile_money">Mobile Money</option><option value="bank">Banque</option><option value="other">Autre</option></select></label>' +
      champDepartementComptable("Département") +
      (donnees.access.centralAdmin ? '' : '<p class="compta-note full">Cette caisse appartient uniquement à ce département. Elle est indépendante de la comptabilité générale de l’Église et des caisses des autres départements.</p>') +
      '<label>Solde d’ouverture (FCFA)<input name="opening_balance" type="number" min="0" step="1" value="0" required></label>' +
      '<label>Date du solde initial<input name="opening_balance_date" type="date" value="' + new Date().toISOString().slice(0,10) + '" required></label>' +
      '<div class="compta-form-actions full"><button class="bouton" type="submit">Créer la caisse</button><span class="compta-form-message" role="status"></span></div></form></section>' : '';
    return form + '<section class="compta-card"><h2>Caisses et comptes accessibles</h2><div class="compta-account-list">' + donnees.comptes.map(function (a) {
      var net = operationsValidees().filter(function(o){return o.account_id===a.id && String(o.transaction_date)>=String(a.opening_balance_date);}).reduce(function(s,o){return s+(o.direction==="income"?1:-1)*Number(o.amount);},0);
      return '<div><span class="compta-account-icon">▣</span><span><strong>' + esc(a.name) + '</strong><small>' + (a.scope === "central" ? "Centrale" : "Département : " + esc(a.department && a.department.nom || "—")) + ' · ' + esc(a.account_type) + '</small><small>Ouverture : ' + fcfa(a.opening_balance) + ' au ' + dateFr(a.opening_balance_date) + '</small></span><b>' + fcfa(Number(a.opening_balance || 0) + net) + '</b></div>';
    }).join("") + '</div></section>';
  }
  function budgetsHtml() {
    return '<section class="compta-card"><h2>Créer un budget</h2><form class="compta-form" data-compta-form="budget"><label>Intitulé<input name="name" required maxlength="120" placeholder="Budget annuel fonctionnement"></label><label>Catégorie<select name="category_id"><option value="">Toutes les catégories</option>' + donnees.categories.filter(function(c){return c.direction==="expense";}).map(function(c){return '<option value="'+c.id+'">'+esc(c.label)+'</option>';}).join("") + '</select></label>' + champDepartementComptable("Périmètre du budget") + '<label>Montant prévu (FCFA)<input name="amount" type="number" min="1" required></label><label>Début<input name="start_date" type="date" required></label><label>Fin<input name="end_date" type="date" required></label><div class="compta-form-actions full"><button class="bouton" type="submit">Enregistrer le budget</button><span class="compta-form-message" role="status"></span></div></form></section>' +
      '<section class="compta-card"><h2>Budgets enregistrés</h2>' + (donnees.budgets.length ? '<div class="compta-table-wrap"><table class="compta-table"><thead><tr><th>Budget</th><th>Catégorie</th><th>Période</th><th>Prévision</th></tr></thead><tbody>' + donnees.budgets.map(function(b){return '<tr><td><strong>'+esc(b.name)+'</strong><small>'+(b.department&&b.department.nom?esc(b.department.nom):"Église entière")+'</small></td><td>'+esc(b.category&&b.category.label||"Toutes")+'</td><td>'+dateFr(b.start_date)+' – '+dateFr(b.end_date)+'</td><td>'+fcfa(b.amount)+'</td></tr>';}).join("")+'</tbody></table></div>' : '<div class="compta-empty">Aucun budget enregistré.</div>') + '</section>';
  }
  function projetsHtml() {
    return '<section class="compta-card"><h2>Créer un projet</h2><form class="compta-form" data-compta-form="projet"><label>Nom du projet<input name="name" required maxlength="140" placeholder="Ex. Projet du département"></label><label>Budget cible (FCFA)<input name="target_amount" type="number" min="0"></label>' + champDepartementComptable("Périmètre du projet") + '<label>Date de début<input name="start_date" type="date"></label><label>Date de fin<input name="end_date" type="date"></label><label>État<select name="status"><option value="planned">Prévu</option><option value="active">En cours</option><option value="paused">En pause</option><option value="completed">Terminé</option></select></label><label class="full">Description<textarea name="description" rows="3" maxlength="1000"></textarea></label><div class="compta-form-actions full"><button class="bouton" type="submit">Créer le projet</button><span class="compta-form-message" role="status"></span></div></form></section>' +
      '<section class="compta-card"><h2>Projets</h2>' + (donnees.projets.length ? '<div class="compta-project-list">' + donnees.projets.map(function(p){var ops=operationsValidees().filter(function(o){return o.project_id===p.id;});var recettes=total(ops,"income"),depenses=total(ops,"expense");return '<article><span class="compta-status '+(p.status==="completed"?"ok":"attente")+'">'+esc(p.status)+'</span><h3>'+esc(p.name)+'</h3><p>'+esc(p.description||"")+'</p><strong>'+(p.target_amount?fcfa(p.target_amount):"Budget non défini")+'</strong><div class="compta-project-finance"><small>Recettes liées : '+fcfa(recettes)+'</small><small>Dépenses liées : '+fcfa(depenses)+'</small><small>Solde net : '+fcfa(recettes-depenses)+'</small></div><small>'+(p.department&&p.department.nom?esc(p.department.nom):"Projet de l’église")+'</small></article>';}).join("")+'</div>' : '<div class="compta-empty">Aucun projet enregistré.</div>') + '</section>';
  }
  function engagementsHtml() {
    return '<section class="compta-card"><h2>Ajouter une dette ou une créance</h2><form class="compta-form" data-compta-form="engagement"><label>Nature<select name="kind"><option value="payable">Dette à payer</option><option value="receivable">Créance à recevoir</option></select></label><label>Intitulé<input name="label" required maxlength="160"></label><label>Personne / organisme<input name="counterparty" maxlength="160"></label><label>Montant total (FCFA)<input name="amount" type="number" min="1" required></label><label>Échéance<input name="due_date" type="date"></label>' + champDepartementComptable("Périmètre de l’engagement") + '<label>Projet lié<select name="project_id"><option value="">Aucun</option>'+donnees.projets.map(function(p){return '<option value="'+p.id+'">'+esc(p.name)+'</option>';}).join("")+'</select></label><label class="full">Note<textarea name="note" rows="2"></textarea></label><div class="compta-form-actions full"><button class="bouton" type="submit">Enregistrer</button><span class="compta-form-message" role="status"></span></div></form></section>' +
      '<section class="compta-card"><h2>Suivi des dettes et créances</h2><p class="compta-note">Pour enregistrer un règlement, crée une recette ou une dépense dans « Opérations » et associe-la à la dette ou créance concernée. Le solde sera actualisé après validation de l’opération.</p>' + (donnees.engagements.length ? '<div class="compta-table-wrap"><table class="compta-table"><thead><tr><th>Nature</th><th>Intitulé</th><th>Échéance</th><th>Montant</th><th>Déjà réglé</th><th>Reste</th><th>État</th></tr></thead><tbody>'+donnees.engagements.map(function(e){var reste=Number(e.amount)-Number(e.settled_amount);return '<tr><td>'+ (e.kind==="payable"?"Dette":"Créance") +'</td><td><strong>'+esc(e.label)+'</strong><small>'+esc(e.counterparty||"")+'</small></td><td>'+dateFr(e.due_date)+'</td><td>'+fcfa(e.amount)+'</td><td>'+fcfa(e.settled_amount)+'</td><td>'+fcfa(reste)+'</td><td>'+esc(e.status)+'</td></tr>';}).join("")+'</tbody></table></div>' : '<div class="compta-empty">Aucune dette ou créance enregistrée.</div>') + '</section>';
  }
  function rapportsHtml() {
    var valides = operationsValidees();
    var now = new Date();
    var today = now.toISOString().slice(0,10);
    var month = today.slice(0,7);
    var year = today.slice(0,4);
    var jour = valides.filter(function(o){return String(o.transaction_date)===today;});
    var mois = valides.filter(function(o){return String(o.transaction_date).slice(0,7)===month;});
    var annee = valides.filter(function(o){return String(o.transaction_date).slice(0,4)===year;});
    var parCat = {};
    annee.forEach(function(o){var key=(o.direction==="income"?"Recettes · ":"Dépenses · ")+(o.category&&o.category.label||"Autre");parCat[key]=(parCat[key]||0)+Number(o.amount);});
    var parMois = {};
    annee.forEach(function(o){var m=String(o.transaction_date).slice(0,7);if(!parMois[m])parMois[m]={income:0,expense:0};parMois[m][o.direction]+=Number(o.amount);});
    var budgetHtml = donnees.budgets.filter(function(b){return b.start_date<=today && b.end_date>=today;}).map(function(b){
      var depenses=valides.filter(function(o){return o.direction==="expense" && o.transaction_date>=b.start_date && o.transaction_date<=b.end_date && (!b.category_id || o.category_id===b.category_id) && (!b.department_id || o.department_id===b.department_id);}).reduce(function(s,o){return s+Number(o.amount);},0);
      var pct=Math.min(100,Math.round(depenses/Number(b.amount)*100));
      return '<div class="compta-budget-line"><span><strong>'+esc(b.name)+'</strong><small>'+fcfa(depenses)+' consommés sur '+fcfa(b.amount)+'</small></span><b>'+pct+'%</b><div><i style="width:'+pct+'%"></i></div></div>';
    }).join("");
    return '<section class="compta-card"><div class="compta-card-head"><div><span class="compta-eyebrow">RAPPORTS · '+year+'</span><h2>Synthèse financière</h2></div><button type="button" class="compta-link" data-export-rapport>Exporter en CSV</button></div><div class="compta-report-total"><div><small>Recettes du jour</small><strong class="positif">'+fcfa(total(jour,"income"))+'</strong></div><div><small>Dépenses du jour</small><strong class="negatif">'+fcfa(total(jour,"expense"))+'</strong></div><div><small>Résultat du jour</small><strong>'+fcfa(total(jour,"income")-total(jour,"expense"))+'</strong></div><div><small>Recettes du mois</small><strong class="positif">'+fcfa(total(mois,"income"))+'</strong></div><div><small>Dépenses du mois</small><strong class="negatif">'+fcfa(total(mois,"expense"))+'</strong></div><div><small>Résultat annuel</small><strong>'+fcfa(total(annee,"income")-total(annee,"expense"))+'</strong></div></div></section>' +
      '<section class="compta-card"><h2>Évolution mensuelle</h2>' + (Object.keys(parMois).length ? '<div class="compta-table-wrap"><table class="compta-table"><thead><tr><th>Mois</th><th>Recettes</th><th>Dépenses</th><th>Solde</th></tr></thead><tbody>'+Object.keys(parMois).sort().map(function(m){var x=parMois[m];return '<tr><td>'+esc(m)+'</td><td class="positif">'+fcfa(x.income)+'</td><td class="negatif">'+fcfa(x.expense)+'</td><td>'+fcfa(x.income-x.expense)+'</td></tr>';}).join("")+'</tbody></table></div>' : '<div class="compta-empty">Aucune opération validée cette année.</div>') + '</section>' +
      '<section class="compta-card"><h2>Détail par catégorie</h2>' + (Object.keys(parCat).length ? '<div class="compta-report-list">'+Object.keys(parCat).sort().map(function(k){return '<div><span>'+esc(k)+'</span><strong>'+fcfa(parCat[k])+'</strong></div>';}).join("")+'</div>' : '<div class="compta-empty">Aucune opération validée cette année.</div>') + '</section>' +
      '<section class="compta-card"><h2>Suivi de consommation des budgets en cours</h2>' + (budgetHtml || '<div class="compta-empty">Aucun budget actif à ce jour.</div>') + '</section>';
  }
  function exporterRapportCSV() {
    var annee = String(new Date().getFullYear());
    var lignes = [["Date","Type","Catégorie","Description","Caisse","Montant FCFA","Mode de paiement","Interlocuteur","Référence","Saisi par","Validé par"]];
    operationsValidees().filter(function(o){return String(o.transaction_date).slice(0,4)===annee;}).forEach(function(o){
      lignes.push([
        o.transaction_date,
        o.direction==="income"?"Recette":"Dépense",
        o.category&&o.category.label||"",
        o.description||"",
        o.account&&o.account.name||"",
        Number(o.amount||0),
        o.payment_method||"",
        o.counterparty||"",
        o.reference||"",
        nomMembre(o.entrant),
        nomMembre(o.validateur)
      ]);
    });
    function csv(v) { return '"'+String(v==null?"":v).replace(/"/g,'""')+'"'; }
    var contenu = "\uFEFF" + lignes.map(function(row){return row.map(csv).join(";");}).join("\r\n");
    var blob = new Blob([contenu],{type:"text/csv;charset=utf-8;"});
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "SION-rapport-comptable-"+annee+".csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }
  function cloturesHtml() {
    return '<section class="compta-card"><h2>Clôturer une période</h2><p class="compta-note">La clôture ne concerne que ce périmètre comptable ; elle ne bloque pas les opérations des autres départements ni celles de l’Église.</p><form class="compta-form" data-compta-form="cloture"><label>Début de période<input name="period_start" type="date" required></label><label>Fin de période<input name="period_end" type="date" required></label><label class="full">Note / motif (facultatif)<textarea name="note" rows="2" maxlength="500"></textarea></label><div class="compta-form-actions full"><button class="bouton" type="submit">Clôturer la période</button><span class="compta-form-message" role="status"></span></div></form></section>' +
      '<section class="compta-card"><h2>Périodes clôturées</h2>' + (donnees.clotures.length ? '<div class="compta-history-list">'+donnees.clotures.map(function(c){return '<article><span class="compta-history-dot"></span><div><strong>'+dateFr(c.period_start)+' au '+dateFr(c.period_end)+'</strong><small>Clôturée le '+dateHeure(c.closed_at)+'</small><small>'+esc(c.note||"Aucune note")+'</small></div></article>';}).join("")+'</div>' : '<div class="compta-empty">Aucune période clôturée.</div>') + '</section>';
  }
  function historiqueHtml() {
    var items = (donnees.historique || []).map(function(e){
      return {
        date:e.event_at, actor:e.actor, title:e.event_type==="created"?"Opération enregistrée":e.event_type==="validated"?"Opération validée":"Opération rejetée",
        detail:"Opération · "+e.transaction_id, reason:e.new_data && e.new_data.rejection_reason || ""
      };
    });
    (donnees.auditAdmin || []).forEach(function(e){
      var labels = {
        accounting_accounts:"Caisse ou compte", accounting_categories:"Catégorie",
        accounting_budgets:"Budget", accounting_projects:"Projet",
        accounting_commitments:"Dette ou créance", accounting_period_closures:"Clôture de période",
        accounting_payment_settings:"Paramètres de paiement"
      };
      var action = e.action==="created"?"créé(e)":e.action==="updated"?"modifié(e)":"supprimé(e)";
      items.push({
        date:e.event_at, actor:e.actor,
        title:(labels[e.entity_type]||"Paramètre comptable")+" "+action,
        detail:"Référence : "+e.entity_id
      });
    });
    items.sort(function(a,b){return new Date(b.date)-new Date(a.date);});
    items = items.slice(0,300);
    return '<section class="compta-card"><h2>Journal des actions</h2><p class="compta-muted">Les opérations, validations, rejets, corrections et modifications des paramètres laissent une trace horodatée.</p>' +
      (items.length ? '<div class="compta-history-list">'+items.map(function(e){return '<article><span class="compta-history-dot"></span><div><strong>'+esc(e.title)+'</strong><small>'+esc(nomMembre(e.actor))+' · '+dateHeure(e.date)+'</small><small>'+esc(e.detail)+'</small>'+(e.reason?'<small class="compta-rejection">Motif : '+esc(e.reason)+'</small>':'')+'</div></article>';}).join("")+'</div>' : '<div class="compta-empty">Aucune action enregistrée.</div>') + '</section>';
  }
  function waveHtml() {
    var lien = donnees.paiement && donnees.paiement.wave_receive_link;
    return '<section class="compta-card compta-wave-card"><span class="compta-wave-logo">W</span><div><span class="compta-eyebrow">PAIEMENTS EXTERNES</span><h2>Wave · Dîmes et offrandes</h2><p>La zone est réservée. Le lien Wave de l’église sera ajouté lorsqu’il sera récupéré. En attendant, les paiements ne sont pas lancés ni confirmés automatiquement dans SION.</p>' +
      (lien ? '<p class="compta-note">Un lien de réception est configuré, mais le bouton reste désactivé jusqu’à activation manuelle par la comptabilité.</p>' : '<span class="compta-status attente">Configuration en attente</span>') + '</div></section>';
  }
  function accueilComptaHtml() {
    return '<section class="compta-accueil"><span class="compta-eyebrow">ESPACE FINANCIER</span><h2>Que souhaitez-vous consulter ?</h2><p>Choisissez une rubrique pour afficher ses informations.</p><div class="compta-accueil-actions">' + tabs().map(function (t) {
      return '<button type="button" data-compta-tab="' + t[0] + '" class="compta-accueil-action"><span>' + t[2] + '</span><strong>' + esc(t[1]) + '</strong><small>Ouvrir cette rubrique</small></button>';
    }).join("") + '</div></section>';
  }
  function render() {
    if (!donnees || !root) return;
    var content = onglet === "accueil" ? accueilComptaHtml() :
      onglet === "dashboard" ? dashboardHtml() :
      onglet === "operations" ? operationsHtml() :
      onglet === "caisses" ? caissesHtml() :
      onglet === "budgets" ? budgetsHtml() :
      onglet === "projets" ? projetsHtml() :
      onglet === "engagements" ? engagementsHtml() :
      onglet === "rapports" ? rapportsHtml() :
      onglet === "clotures" ? cloturesHtml() :
      onglet === "historique" ? historiqueHtml() : waveHtml();
    root.innerHTML = '<header class="compta-header"><div><span class="compta-eyebrow">SION · GESTION FINANCIÈRE</span><h1>' + (donnees.access.centralAdmin ? "Comptabilité générale de l’Église" : "Comptabilité autonome du département") + '</h1><p>' + (donnees.access.centralAdmin ? "Finances générales de l’Église, indépendantes des caisses départementales." : "Gestion autonome des recettes, dépenses, budgets et soldes de ton département.") + '</p></div><span class="compta-currency">FCFA · XOF</span></header>' +
      navHtml() + (message ? '<p class="compta-alert" role="status">' + esc(message) + '</p>' : '') + content;
  }
  function formData(form) {
    var o = {};
    new FormData(form).forEach(function(v,k){o[k]=v;});
    return o;
  }
  function numOrNull(v) { return v === "" || v == null ? null : Number(v); }
  function setFormMessage(form, text) {
    var node = form.querySelector(".compta-form-message");
    if (node) node.textContent = text;
  }
  function recharger() {
    chargement = true;
    return window.SionApi.listerComptabilite().then(function (d) {
      donnees = d;
      chargement = false;
      charge = true;
      if (onglet !== "accueil" && !tabs().some(function(t){return t[0]===onglet;})) onglet = "accueil";
      render();
    }).catch(function (e) {
      chargement = false;
      message = window.SionApi.messageErreur ? window.SionApi.messageErreur(e) : (e.message || "Chargement impossible.");
      if (root) root.innerHTML = '<div class="compta-alert">' + esc(message) + '</div>';
    });
  }
  function ouvrir() {
    onglet = "accueil";
    message = "";
    if (!charge || !donnees) {
      root.innerHTML = '<div class="compta-loading">Chargement de la comptabilité…</div>';
      recharger();
    } else render();
  }
  function onClick(e) {
    var exportRapport = e.target.closest("[data-export-rapport]");
    if (exportRapport) { exporterRapportCSV(); return; }
    var tab = e.target.closest("[data-compta-tab]");
    if (tab) { onglet = tab.getAttribute("data-compta-tab"); message = ""; render(); return; }
    var valider = e.target.closest("[data-valider]");
    if (valider) {
      window.SionApi.traiterOperationComptable(valider.getAttribute("data-valider"),"validated").then(recharger).catch(function(err){message=err.message;render();}); return;
    }
    var rejeter = e.target.closest("[data-rejeter]");
    if (rejeter) {
      var motif = window.prompt("Indique le motif du rejet :");
      if (!motif) return;
      window.SionApi.traiterOperationComptable(rejeter.getAttribute("data-rejeter"),"rejected",motif).then(recharger).catch(function(err){message=err.message;render();}); return;
    }
    var corriger = e.target.closest("[data-contrepasser]");
    if (corriger) {
      if (!window.confirm("Créer une contrepassation complète de cette opération ? L’écriture initiale restera dans l’historique.")) return;
      var motifCorrection = window.prompt("Indique le motif de la correction :");
      if (!motifCorrection || !motifCorrection.trim()) return;
      var op = donnees.operations.find(function(o){return o.id===corriger.getAttribute("data-contrepasser");});
      if (op) window.SionApi.contrepasserOperationComptable(op,motifCorrection.trim()).then(function(){message="Contrepassation créée et envoyée en attente de validation.";return recharger();}).catch(function(err){message=err.message;render();});
    }
  }
  function actualiserFormulaireOperation(form, commitment) {
    var projectSelect = form.querySelector("[name='project_id']");
    var project = projectSelect && projectSelect.value ? donnees.projets.find(function(p){return p.id===projectSelect.value;}) : null;
    var direction = commitment ? (commitment.kind === "payable" ? "expense" : "income") : form.querySelector("[name='direction']").value;
    form.querySelector("[name='direction']").value = direction;
    var categories = donnees.categories.filter(function(c){return c.direction===direction;});
    form.querySelector("[name='category_id']").innerHTML = categories.map(function(c){return '<option value="'+c.id+'">'+esc(c.label)+'</option>';}).join("");
    var comptes = donnees.comptes;
    var departmentCible = commitment ? commitment.department_id : project ? project.department_id : null;
    if (commitment && project && commitment.department_id !== project.department_id) {
      comptes = [];
    } else if (commitment || project) {
      comptes = comptes.filter(function(a){
        return departmentCible
          ? a.scope==="department" && Number(a.department_id)===Number(departmentCible)
          : a.scope==="central";
      });
    }
    if (commitment) {
      var restant = Number(commitment.amount)-Number(commitment.settled_amount);
      form.querySelector("[name='amount']").max = String(restant);
      if (!form.querySelector("[name='description']").value) form.querySelector("[name='description']").value = "Règlement : "+commitment.label;
    } else {
      form.querySelector("[name='amount']").removeAttribute("max");
      if (project && !form.querySelector("[name='description']").value) form.querySelector("[name='description']").value = "Opération projet : "+project.name;
    }
    form.querySelector("[name='account_id']").innerHTML = comptes.map(function(a){return '<option value="'+a.id+'">'+esc(a.name)+(a.department&&a.department.nom?" · "+esc(a.department.nom):"")+'</option>';}).join("");
  }
  function onChange(e) {
    if (e.target.name === "direction" || e.target.name === "commitment_id" || e.target.name === "project_id") {
      var form = e.target.closest("form[data-compta-form='operation']");
      if (!form) return;
      var id = form.querySelector("[name='commitment_id']");
      var engagement = id && id.value ? donnees.engagements.find(function(x){return x.id===id.value;}) : null;
      actualiserFormulaireOperation(form, engagement);
    }

  }
  function onSubmit(e) {
    var form = e.target.closest("form[data-compta-form]");
    if (!form) return;
    e.preventDefault();
    var type = form.getAttribute("data-compta-form");
    var d = formData(form);
    setFormMessage(form, "Enregistrement…");
    var action;
    if (type === "operation") {
      if (!donnees.comptes.length) { setFormMessage(form, donnees.access.centralAdmin ? "Aucune caisse centrale n’est encore disponible. Crée-la dans « Caisses et comptes »." : "Aucune caisse n’est encore disponible. Crée d’abord la caisse de ton département dans « Caisses et comptes »."); return; }
      var account = donnees.comptes.find(function(a){return a.id===d.account_id;});
      var departmentId = account && account.scope === "department" ? account.department_id : null;
      action = window.SionApi.creerOperationComptable({
        direction:d.direction, category_id:d.category_id, account_id:d.account_id,
        department_id:departmentId, amount:Number(d.amount), currency:"XOF",
        transaction_date:d.transaction_date, payment_method:d.payment_method,
        description:d.description.trim(), counterparty:d.counterparty.trim()||null,
        reference:d.reference.trim()||null, commitment_id:d.commitment_id||null, project_id:d.project_id||null, status:"pending"
      }, d.justificatif);
    } else if (type === "caisse") {
      action = window.SionApi.creerCaisseComptable({
        code:d.code.trim().toUpperCase().replace(/\s+/g,"_"), name:d.name.trim(),
        account_type:d.account_type,
        scope:donnees.access.centralAdmin ? "central" : "department",
        department_id:donnees.access.centralAdmin ? null : departementIdComptable(d),
        opening_balance:Number(d.opening_balance), opening_balance_date:d.opening_balance_date
      });
    } else if (type === "budget") {
      action = window.SionApi.creerBudgetComptable({
        name:d.name.trim(), category_id:d.category_id||null, department_id:departementIdComptable(d),
        amount:Number(d.amount), start_date:d.start_date, end_date:d.end_date
      });
    } else if (type === "projet") {
      action = window.SionApi.creerProjetComptable({
        name:d.name.trim(), target_amount:numOrNull(d.target_amount), department_id:departementIdComptable(d),
        start_date:d.start_date||null, end_date:d.end_date||null, status:d.status, description:d.description||null
      });
    } else if (type === "cloture") {
      action = window.SionApi.cloturerPeriodeComptable({ period_start:d.period_start, period_end:d.period_end, department_id:departementIdComptable(d), note:d.note||null });
    } else if (type === "engagement") {
      action = window.SionApi.creerEngagementComptable({
        kind:d.kind, label:d.label.trim(), counterparty:d.counterparty.trim()||null,
        amount:Number(d.amount), due_date:d.due_date||null, department_id:departementIdComptable(d),
        project_id:d.project_id||null, note:d.note||null
      });
    }
    if (!action) return;
    action.then(function(){
      message = type === "operation" && d.justificatif && d.justificatif.size ? "Opération et justificatif enregistrés." : "Enregistrement effectué.";
      return recharger();
    }).catch(function(err){
      setFormMessage(form, window.SionApi.messageErreur ? window.SionApi.messageErreur(err) : err.message);
    });
  }
  function verifierAcces() {
    if (!window.SionApi || !menu) return;
    window.SionApi.accesComptabilite().then(function(){ menu.hidden = false; }).catch(function(){ menu.hidden = true; });
  }
  document.addEventListener("sion:ouvrir-module-comptabilite", ouvrir);
  if (root) {
    root.addEventListener("click", onClick);
    root.addEventListener("change", onChange);
    root.addEventListener("submit", onSubmit);
  }
  if (window.SionApi && window.SionApi.surChangementSession) {
    window.SionApi.surChangementSession(function (event) {
      charge = false; donnees = null; onglet = "dashboard";
      if (event === "SIGNED_OUT") { if (menu) menu.hidden = true; }
      else verifierAcces();
    });
  }
  document.addEventListener("DOMContentLoaded", verifierAcces);
})();