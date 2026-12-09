(function () {
  "use strict";

  var menuItem, menuListe, panneau, message, zoneProgrammes, zoneChants, zoneHistorique, zoneParametres;
  var listeProgrammes, listeChants, listeHistorique, formulaireProgramme, formulaireChant, zoneDetail;
  var membres = [], programmes = [], chants = [], lignesLeads = [], lignesInstrumentistes = [];
  var zoneLeads, zoneInstrumentistes, programmeOuvert = null, membreConnecteId = null;
  var estPasteur = false, estMembreMusique = false, estResponsableMusique = false, lectureSeule = true;
  var ongletActif = "programmes";
  var referencesMusique = { moments: [], instruments: [] };

  var TONALITES = ["Do", "Do dièse", "Ré", "Ré dièse", "Mi", "Fa", "Fa dièse", "Sol", "Sol dièse", "La", "La dièse", "Si"];
  var MOMENTS = [
    ["pre_culte", "Pré-culte"], ["louange", "Louange"],
    ["adoration", "Adoration"], ["offrande", "Offrande"]
  ];
  var ROLES_INSTRUMENTS = [
    ["batteur", "Batterie"], ["pianiste", "Piano"], ["guitariste_solo", "Guitare solo"],
    ["guitariste_rythmique", "Guitare rythmique"], ["bassiste", "Basse"],
    ["percussionniste", "Percussions"], ["clavier", "Clavier"], ["choriste", "Choriste"],
    ["violoniste", "Violon"], ["saxophoniste", "Saxophone"],
    ["trompettiste", "Trompette"], ["autre_instrumentiste", "Autre instrument"]
  ];


  function creer(tag, classe, texte) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texte !== undefined && texte !== null) e.textContent = texte;
    return e;
  }

  function bouton(texte, classe, action) {
    var b = creer("button", classe || "bouton bouton-secondaire", texte);
    b.type = "button";
    b.addEventListener("click", action);
    return b;
  }

  function champ(label, type, valeur, max) {
    var bloc = creer("div", "champ-musique");
    var id = "musique-" + Math.random().toString(36).slice(2);
    var l = creer("label", null, label);
    l.htmlFor = id;
    var input = document.createElement(type === "textarea" ? "textarea" : "input");
    input.id = id;
    if (type !== "textarea") input.type = type;
    if (max) input.maxLength = max;
    if (valeur !== undefined && valeur !== null) input.value = valeur;
    bloc.appendChild(l);
    bloc.appendChild(input);
    return { bloc: bloc, input: input };
  }

  function selectChamp(label, options, valeur) {
    var bloc = creer("div", "champ-musique");
    var id = "musique-" + Math.random().toString(36).slice(2);
    var l = creer("label", null, label);
    l.htmlFor = id;
    var select = document.createElement("select");
    select.id = id;
    options.forEach(function (o) {
      var option = document.createElement("option");
      option.value = o[0];
      option.textContent = o[1];
      if (o[0] === valeur) option.selected = true;
      select.appendChild(option);
    });
    bloc.appendChild(l);
    bloc.appendChild(select);
    return { bloc: bloc, input: select };
  }

  function statut(texte, erreur) {
    message.hidden = !texte;
    message.textContent = texte || "";
    message.className = erreur ? "message erreur" : "message";
  }

  function lienVideoValide(valeur) {
    try {
      var url = new URL((valeur || "").trim());
      var domaines = [
        "youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be",
        "tiktok.com", "www.tiktok.com", "facebook.com", "www.facebook.com",
        "m.facebook.com", "fb.watch"
      ];
      return url.protocol === "https:" && domaines.indexOf(url.hostname.toLowerCase()) !== -1;
    } catch (e) {
      return false;
    }
  }

  function dateFr(date, heure) {
    if (!date) return "Date non précisée";
    var d = new Date(date + "T00:00:00");
    var s = isNaN(d.getTime()) ? date : d.toLocaleDateString("fr-FR", {
      weekday: "long", day: "2-digit", month: "long", year: "numeric"
    });
    return s + (heure ? " · " + heure.slice(0, 5) : "");
  }

  function nomMembre(id) {
    var m = membres.filter(function (x) { return x.id === id; })[0];
    return m ? [m.prenom, m.nom].filter(Boolean).join(" ") : "Membre du groupe";
  }

  function remplirOptions(select, options, valeur) {
    var ancien = valeur !== undefined ? valeur : select.value;
    select.textContent = "";
    options.forEach(function (item) {
      var option = document.createElement("option");
      option.value = item[0]; option.textContent = item[1]; select.appendChild(option);
    });
    if (Array.prototype.some.call(select.options, function (o) { return o.value === ancien; })) select.value = ancien;
  }

  function appliquerReferences(refs) {
    referencesMusique = refs || referencesMusique;
    if (referencesMusique.moments && referencesMusique.moments.length) {
      MOMENTS = referencesMusique.moments.map(function (x) { return [x.code, x.label]; });
    }
    if (referencesMusique.instruments && referencesMusique.instruments.length) {
      ROLES_INSTRUMENTS = referencesMusique.instruments.map(function (x) { return [x.code, x.label]; });
    }
    lignesLeads.forEach(function (x) { remplirOptions(x.moment.input, MOMENTS, x.moment.input.value || "louange"); });
    lignesInstrumentistes.forEach(function (x) { remplirOptions(x.role.input, ROLES_INSTRUMENTS, x.role.input.value); });
  }

  function codeReference(label) {
    return (label || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 48);
  }

  function libelleMoment(code) {
    var ref = (referencesMusique.all || []).filter(function (x) { return x.category === "moment" && x.code === code; })[0];
    var m = MOMENTS.filter(function (x) { return x[0] === code; })[0];
    return ref ? ref.label : (m ? m[1] : code || "");
  }

  function libelleRole(role) {
    if (role === "lead") return "Lead";
    var ref = (referencesMusique.all || []).filter(function (x) { return x.category === "instrument" && x.code === role; })[0];
    var r = ROLES_INSTRUMENTS.filter(function (x) { return x[0] === role; })[0];
    if (ref) return ref.label;
    if (r) return r[1];
    return role === "guitariste" ? "Guitare" : role;
  }

  function optionsMembres(select) {
    var valeur = select.value;
    select.textContent = "";
    var vide = document.createElement("option");
    vide.value = "";
    vide.textContent = membres.length ? "Choisir un membre" : "Aucun membre disponible";
    select.appendChild(vide);
    membres.forEach(function (m) {
      var option = document.createElement("option");
      option.value = m.id;
      option.textContent = [m.prenom, m.nom].filter(Boolean).join(" ");
      select.appendChild(option);
    });
    if (membres.some(function (m) { return m.id === valeur; })) select.value = valeur;
  }

  function rafraichirOptionsParticipants() {
    lignesLeads.concat(lignesInstrumentistes).forEach(function (ligne) {
      optionsMembres(ligne.membre.input);
    });
  }

  function ajouterLigneLead() {
    var bloc = creer("article", "carte");
    var membre = selectChamp("Lead", [], "");
    var moment = selectChamp("Moment du Lead", MOMENTS, "louange");
    var actions = creer("div", "actions");
    actions.appendChild(bouton("Retirer", "bouton bouton-danger", function () {
      if (bloc.parentNode) bloc.parentNode.removeChild(bloc);
      lignesLeads = lignesLeads.filter(function (x) { return x.bloc !== bloc; });
    }));
    bloc.appendChild(membre.bloc);
    bloc.appendChild(moment.bloc);
    bloc.appendChild(actions);
    zoneLeads.appendChild(bloc);
    lignesLeads.push({ bloc: bloc, membre: membre, moment: moment });
    optionsMembres(membre.input);
  }

  function ajouterLigneInstrumentiste() {
    var bloc = creer("article", "carte");
    var membre = selectChamp("Instrumentiste", [], "");
    var role = selectChamp("Instrument / rôle", ROLES_INSTRUMENTS, "batteur");
    var actions = creer("div", "actions");
    actions.appendChild(bouton("Retirer", "bouton bouton-danger", function () {
      if (bloc.parentNode) bloc.parentNode.removeChild(bloc);
      lignesInstrumentistes = lignesInstrumentistes.filter(function (x) { return x.bloc !== bloc; });
    }));
    bloc.appendChild(membre.bloc);
    bloc.appendChild(role.bloc);
    bloc.appendChild(actions);
    zoneInstrumentistes.appendChild(bloc);
    lignesInstrumentistes.push({ bloc: bloc, membre: membre, role: role });
    optionsMembres(membre.input);
  }

  function chargerProgrammes() {
    statut("Chargement des programmes…");
    Promise.all([
      SionApi.listerProgrammesMusique(),
      SionApi.listerMembresMusique(),
      SionApi.listerChantsMusique(),
      SionApi.listerReferencesMusique()
    ]).then(function (r) {
      programmes = r[0] || []; membres = r[1] || []; chants = r[2] || [];
      appliquerReferences(r[3] || {});
      rafraichirOptionsParticipants(); afficherProgrammes(); statut("");
    }).catch(function (e) { statut(SionApi.messageErreur(e), true); });
  }

  function afficherProgrammes() {
    listeProgrammes.textContent = "";
    if (!programmes.length) {
      listeProgrammes.appendChild(creer("p", "aide", "Aucun programme musical enregistré."));
      return;
    }
    programmes.forEach(function (p) {
      var carte = creer("article", "carte");
      carte.appendChild(creer("h3", null, p.titre || (p.type_programme === "repetition" ? "Répétition" : "Culte")));
      carte.appendChild(creer("p", "fonctions", dateFr(p.date_programme, p.heure_debut)));
      carte.appendChild(creer("p", "aide", p.type_programme === "repetition" ? "Répétition" : "Culte"));
      var etat = p.repertoire_statut === "valide" ? "Répertoire validé" :
        p.repertoire_statut === "en_preparation" ? "Répertoire en préparation" : "Répertoire à préparer";
      carte.appendChild(creer("p", "aide", etat));
      carte.appendChild(bouton("Voir le programme et le répertoire", "bouton bouton-secondaire", function () {
        afficherDetailProgramme(p);
      }));
      if (!lectureSeule && p.statut !== "annule") {
        carte.appendChild(bouton("Annuler le programme", "bouton bouton-danger", function () {
          if (!window.confirm("Annuler ce programme musical ?")) return;
          SionApi.annulerProgrammeMusique(p.id).then(chargerProgrammes)
            .catch(function (e) { statut(SionApi.messageErreur(e), true); });
        }));
      }
      listeProgrammes.appendChild(carte);
    });
  }

  function afficherDetailProgramme(p) {
    programmeOuvert = p; zoneDetail.textContent = ""; zoneDetail.hidden = false;
    zoneDetail.appendChild(creer("h3", null, "Programme — " + (p.titre || dateFr(p.date_programme, p.heure_debut))));
    zoneDetail.appendChild(creer("p", "fonctions", dateFr(p.date_programme, p.heure_debut)));
    zoneDetail.appendChild(creer("p", "aide", p.type_programme === "repetition" ? "Répétition" : "Culte"));
    statut("Chargement de l'équipe et du répertoire…");
    Promise.all([
      SionApi.listerParticipantsMusique(p.id), SionApi.listerOccurrencesMusique(p.id),
      SionApi.peutPreparerRepertoireMusique(p.id), SionApi.listerChantsMusique(),
      SionApi.listerValidationsMomentsMusique(p.id)
    ]).then(function (r) {
      var participants=r[0]||[], occurrences=r[1]||[], peutPreparer=!!r[2], validations=r[4]||[];
      chants=r[3]||[];
      var equipe=creer("section","carte"); equipe.appendChild(creer("h4",null,"Leads et instrumentistes"));
      if(!participants.length) equipe.appendChild(creer("p","aide","Aucun participant."));
      participants.forEach(function(part){
        var personne=part.membre;
        var nom=personne?[personne.prenom,personne.nom].filter(Boolean).join(" "):nomMembre(part.member_id);
        var detail=part.role==="lead"?"Lead · "+libelleMoment(part.type_lead):libelleRole(part.role);
        equipe.appendChild(creer("p","aide",nom+" — "+detail));
      });
      zoneDetail.appendChild(equipe);
      var repertoire=creer("section","carte"); repertoire.appendChild(creer("h4",null,"Répertoire des chants"));
      if(p.repertoire_statut!=="valide"&&!peutPreparer){
        repertoire.appendChild(creer("p","aide","Le répertoire est en préparation. Il sera visible par tous les membres après validation de tous les moments."));
      } else {
        afficherListeOccurrences(repertoire,occurrences,peutPreparer,p,participants,validations);
      }
      if(peutPreparer&&p.repertoire_statut!=="valide") repertoire.appendChild(construireFormulaireAjoutChant(p,participants));
      else if(p.repertoire_statut==="valide") repertoire.appendChild(creer("p","aide","Tous les moments sont validés · "+(p.repertoire_valide_le?new Date(p.repertoire_valide_le).toLocaleString("fr-FR"):"")));
      zoneDetail.appendChild(repertoire); statut("");
    }).catch(function(e){statut(SionApi.messageErreur(e),true);});
  }

  function afficherListeOccurrences(parent, occurrences, peutPreparer, programme, participants, validations) {
    var leads=(participants||[]).filter(function(x){return x.role==="lead";});
    if(!leads.length){parent.appendChild(creer("p","aide","Aucun Lead n'est affecté à ce programme."));return;}
    var moments=[];
    leads.forEach(function(l){if(moments.indexOf(l.type_lead)===-1)moments.push(l.type_lead);});
    moments.sort(function(a,b){return MOMENTS.findIndex(function(x){return x[0]===a;})-MOMENTS.findIndex(function(x){return x[0]===b;});});
    moments.forEach(function(momentCode){
      var groupe=creer("section","carte");
      var momentLeads=leads.filter(function(x){return x.type_lead===momentCode;});
      var noms=momentLeads.map(function(l){return l.membre?[l.membre.prenom,l.membre.nom].filter(Boolean).join(" "):nomMembre(l.member_id);});
      groupe.appendChild(creer("h4",null,libelleMoment(momentCode)+" — Leads : "+noms.join(", ")));
      var chantsMoment=occurrences.filter(function(o){return o.type_prestation===momentCode;});
      if(!chantsMoment.length)groupe.appendChild(creer("p","aide","Aucun chant ajouté pour ce moment."));
      chantsMoment.forEach(function(occ,i){
        var carte=creer("article","carte");
        carte.appendChild(creer("strong",null,(i+1)+". "+(occ.titre_utilise||(occ.chant&&occ.chant.titre)||"Chant")));
        carte.appendChild(creer("p","fonctions",(occ.tonalite_utilisee||"Tonalité à compléter")+" · "+(occ.mode_utilise==="mineur"?"Mineur":"Majeur")));
        var nomsResponsables=(occ.responsables||[]).map(function(x){return x.nom;});
        if(nomsResponsables.length)carte.appendChild(creer("p","aide","Lead du chant : "+nomsResponsables.join(", ")));
        if(occ.notes)carte.appendChild(creer("p","aide",occ.notes));
        var lien=occ.lien_utilise||(occ.chant&&occ.chant.lien_externe);
        if(lien){var a=creer("a","lien-musique","Ouvrir le lien du chant");a.href=lien;a.target="_blank";a.rel="noopener noreferrer";carte.appendChild(a);}
        if(peutPreparer){
          var edition=creer("form","actions");edition.hidden=true;
          var tonalite=selectChamp("Tonalité",[["","À définir plus tard"]].concat(TONALITES.map(function(x){return[x,x];})),occ.tonalite_utilisee||"");
          var enregistrer=creer("button","bouton","Enregistrer la tonalité");enregistrer.type="submit";
          var modifier=bouton("Modifier la tonalité","bouton bouton-secondaire",function(){edition.hidden=!edition.hidden;});
          edition.appendChild(tonalite.bloc);edition.appendChild(enregistrer);
          edition.addEventListener("submit",function(e){e.preventDefault();enregistrer.disabled=true;
            SionApi.modifierTonaliteOccurrenceMusique(occ.id,tonalite.input.value).then(function(){afficherDetailProgramme(programme);})
            .catch(function(err){statut(SionApi.messageErreur(err),true);enregistrer.disabled=false;});});
          carte.appendChild(modifier);carte.appendChild(edition);
        }
        groupe.appendChild(carte);
      });
      var validation=(validations||[]).filter(function(x){return x.type_moment===momentCode;})[0];
      if(validation){
        groupe.appendChild(creer("p","aide","Moment validé par "+validation.validateur+" · "+new Date(validation.validated_at).toLocaleString("fr-FR")));
      }else{
        var peutValider=estResponsableMusique||momentLeads.some(function(x){return x.member_id===membreConnecteId;});
        if(peutValider&&peutPreparer&&chantsMoment.length){
          groupe.appendChild(bouton("Valider le répertoire de "+libelleMoment(momentCode),"bouton",function(){
            if(!window.confirm("Valider le répertoire du moment « "+libelleMoment(momentCode)+" » ?"))return;
            var btn=this;btn.disabled=true;
            SionApi.validerMomentRepertoireMusique(programme.id,momentCode).then(function(toutValide){
              statut(toutValide?"Tous les répertoires sont validés. Le groupe musical va recevoir la notification.":"Moment validé. Les autres Leads doivent encore valider leur moment.");
              return SionApi.listerProgrammesMusique().then(function(lignes){
                programmes=lignes||[];var maj=programmes.filter(function(x){return x.id===programme.id;})[0]||programme;
                afficherDetailProgramme(maj);afficherProgrammes();
              });
            }).catch(function(err){statut(SionApi.messageErreur(err),true);btn.disabled=false;});
          }));
        }
      }
      parent.appendChild(groupe);
    });
  }

  function construireFormulaireAjoutChant(programme, participants) {
    var form = creer("form", "carte");
    form.noValidate = true;
    form.appendChild(creer("h4", null, "Préparer le répertoire"));
    form.appendChild(creer("p", "aide", "Vous pouvez préparer les chants de tous les Leads du programme. Chaque ajout crée une nouvelle entrée d'historique pour cette utilisation."));
    var choix = [["__nouveau__", "Ajouter une nouvelle chanson"]].concat(chants.map(function (c) {
      return [c.id, c.titre];
    }));
    var source = selectChamp("Chanson", choix, "__nouveau__");
    var titre = champ("Titre de la chanson", "text", "", 200);
    var lien = champ("Lien YouTube, TikTok ou Facebook (https://)", "url", "", 1000);
    var momentOptions = participants.filter(function (x) { return x.role === "lead"; })
      .map(function (x) { return [x.type_lead, libelleMoment(x.type_lead)]; })
      .filter(function (x, i, a) { return a.findIndex(function (y) { return y[0] === x[0]; }) === i; });
    var moment = selectChamp("Moment du chant", momentOptions, momentOptions.length ? momentOptions[0][0] : "");
    var leads = participants.filter(function (x) { return x.role === "lead"; });
    var lead = selectChamp("Lead responsable du chant", [], "");
    var tonalite = selectChamp("Tonalité (facultative)", [["", "À définir plus tard"]].concat(TONALITES.map(function (x) { return [x, x]; })), "");
    var mode = selectChamp("Mode", [["majeur", "Majeur"], ["mineur", "Mineur"]], "majeur");
    var notes = champ("Notes (facultatif)", "textarea", "", 1000);
    [source, titre, lien, moment, lead, tonalite, mode, notes].forEach(function (x) { form.appendChild(x.bloc); });

    function remplirLeads() {
      var valeur = lead.input.value;
      lead.input.textContent = "";
      leads.filter(function (x) { return x.type_lead === moment.input.value; }).forEach(function (x) {
        var o = document.createElement("option");
        o.value = x.id;
        o.textContent = x.membre ? [x.membre.prenom, x.membre.nom].filter(Boolean).join(" ") : nomMembre(x.member_id);
        lead.input.appendChild(o);
      });
      if (Array.prototype.some.call(lead.input.options, function (o) { return o.value === valeur; })) lead.input.value = valeur;
    }
    function afficherSource() {
      var nouveau = source.input.value === "__nouveau__";
      titre.bloc.hidden = !nouveau;
      titre.input.required = nouveau;
      if (!nouveau) {
        var selected = chants.filter(function (x) { return x.id === source.input.value; })[0];
        titre.input.value = selected ? selected.titre : "";
        lien.input.value = selected ? (selected.lien_externe || "") : "";
        if (selected) {
          tonalite.input.value = selected.tonalite || "";
          mode.input.value = selected.mode || "majeur";
        }
      } else {
        titre.input.value = "";
        lien.input.value = "";
      }
    }
    source.input.addEventListener("change", afficherSource);
    moment.input.addEventListener("change", remplirLeads);
    afficherSource();
    remplirLeads();

    var ajouter = creer("button", "bouton", "Ajouter cette chanson");
    ajouter.type = "submit";
    form.appendChild(ajouter);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!lead.input.value) {
        statut("Aucun Lead n'est affecté au moment choisi.", true);
        return;
      }
      var nouveau = source.input.value === "__nouveau__";
      if (nouveau && !titre.input.value.trim()) {
        statut("Le titre de la chanson est obligatoire.", true);
        return;
      }
      if (nouveau && !lien.input.value.trim()) {
        statut("Ajoutez un lien YouTube, TikTok ou Facebook pour cette nouvelle chanson.", true);
        return;
      }
      if (lien.input.value.trim() && !lienVideoValide(lien.input.value)) {
        statut("Le lien doit provenir de YouTube, TikTok ou Facebook et commencer par https://.", true);
        return;
      }
      ajouter.disabled = true;
      SionApi.ajouterChantRepertoireMusique({
        programme_id: programme.id,
        song_id: nouveau ? null : source.input.value,
        titre: nouveau ? titre.input.value.trim() : null,
        lien: lien.input.value.trim() || null,
        tonalite: tonalite.input.value,
        mode: mode.input.value,
        type_prestation: moment.input.value,
        participant_id: lead.input.value,
        notes: notes.input.value.trim()
      }).then(function () {
        statut("Chanson ajoutée au répertoire.");
        afficherDetailProgramme(programme);
      }).catch(function (err) {
        statut(SionApi.messageErreur(err), true);
        ajouter.disabled = false;
      });
    });
    return form;
  }

  function construireFormulaireProgramme() {
    formulaireProgramme = creer("form", "carte");
    formulaireProgramme.noValidate = true;
    formulaireProgramme.appendChild(creer("h3", null, "Créer un programme musical"));
    var date = champ("Date", "date");
    var heure = champ("Heure", "time");
    var type = selectChamp("Type de programme", [["culte", "Culte"], ["repetition", "Répétition"]], "culte");
    [date, heure, type].forEach(function (x) { formulaireProgramme.appendChild(x.bloc); });

    formulaireProgramme.appendChild(creer("h4", null, "Leads"));
    formulaireProgramme.appendChild(creer("p", "aide", "Choisissez chaque Lead et le moment qu'il dirigera."));
    zoneLeads = creer("div");
    formulaireProgramme.appendChild(zoneLeads);
    formulaireProgramme.appendChild(bouton("+ Ajouter un Lead", "bouton bouton-secondaire", ajouterLigneLead));

    formulaireProgramme.appendChild(creer("h4", null, "Instrumentistes"));
    formulaireProgramme.appendChild(creer("p", "aide", "Choisissez les membres et leurs instruments."));
    zoneInstrumentistes = creer("div");
    formulaireProgramme.appendChild(zoneInstrumentistes);
    formulaireProgramme.appendChild(bouton("+ Ajouter un instrumentiste", "bouton bouton-secondaire", ajouterLigneInstrumentiste));

    var submit = creer("button", "bouton", "Valider le programme et notifier le groupe");
    submit.type = "submit";
    formulaireProgramme.appendChild(submit);
    formulaireProgramme.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!date.input.value || !heure.input.value) {
        statut("La date et l'heure sont obligatoires.", true);
        return;
      }
      var participants = [], signatures = {};
      for (var i = 0; i < lignesLeads.length; i++) {
        var l = lignesLeads[i], id = l.membre.input.value, moment = l.moment.input.value;
        if (!id) continue;
                var key = id + "|lead|" + moment;
        if (signatures[key]) { statut("Cette personne est déjà affectée à ce moment.", true); return; }
        signatures[key] = true;
        participants.push({ member_id: id, role: "lead", type_lead: moment });
      }
      for (var j = 0; j < lignesInstrumentistes.length; j++) {
        var x = lignesInstrumentistes[j], memberId = x.membre.input.value, role = x.role.input.value;
        if (!memberId) continue;
        var signature = memberId + "|" + role;
        if (signatures[signature]) { statut("Cette personne possède déjà cette affectation dans le programme.", true); return; }
        signatures[signature] = true;
        participants.push({ member_id: memberId, role: role, type_lead: null });
      }
      if (!lignesLeads.length || !participants.some(function (x) { return x.role === "lead"; })) {
        statut("Affectez au moins un Lead au programme.", true);
        return;
      }
      submit.disabled = true;
      SionApi.creerProgrammeMusiqueV2({
        date: date.input.value,
        heure: heure.input.value,
        type_programme: type.input.value,
        participants: participants
      }).then(function () {
        formulaireProgramme.reset();
        zoneLeads.textContent = "";
        zoneInstrumentistes.textContent = "";
        lignesLeads = [];
        lignesInstrumentistes = [];
        ajouterLigneLead();
        statut("Programme créé. Les autres membres du groupe musical ont été notifiés.");
        chargerProgrammes();
      }).catch(function (err) {
        statut(SionApi.messageErreur(err), true);
      }).finally(function () { submit.disabled = false; });
    });
    ajouterLigneLead();
    return formulaireProgramme;
  }

  function chargerChants() {
    statut("Chargement du catalogue…");
    SionApi.listerChantsMusique().then(function (lignes) {
      chants = lignes || [];
      afficherChants();
      statut("");
    }).catch(function (e) { statut(SionApi.messageErreur(e), true); });
  }

  function afficherChants() {
    listeChants.textContent = "";
    if (!chants.length) listeChants.appendChild(creer("p", "aide", "Aucune chanson dans le catalogue."));
    chants.forEach(function (chant) {
      var carte = creer("article", "carte");
      carte.appendChild(creer("strong", null, chant.titre));
      carte.appendChild(creer("p", "aide", "Tonalité de référence : " + (chant.tonalite || "À définir") + " · " + (chant.mode === "mineur" ? "Mineur" : "Majeur")));
      if (chant.lien_externe) {
        var a = creer("a", "lien-musique", "Ouvrir le lien");
        a.href = chant.lien_externe; a.target = "_blank"; a.rel = "noopener noreferrer";
        carte.appendChild(a);
      }
      if (!lectureSeule) {
        carte.appendChild(bouton("Modifier la fiche du chant", "bouton bouton-secondaire", function () {
          var titre = window.prompt("Titre du chant :", chant.titre);
          if (titre === null) return;
          var tonalite = window.prompt("Tonalité de référence :", chant.tonalite);
          if (tonalite === null || TONALITES.indexOf(tonalite.trim()) === -1) {
            statut("Tonalité non reconnue.", true); return;
          }
          var mode = window.prompt("Mode : majeur ou mineur", chant.mode);
          if (mode === null || ["majeur","mineur"].indexOf(mode.trim().toLowerCase()) === -1) {
            statut("Mode invalide.", true); return;
          }
          var infos = window.prompt("Informations complémentaires :", chant.informations || "");
          if (infos === null) return;
          SionApi.modifierChantMusique(chant.id, {
            titre: titre.trim(), tonalite: tonalite.trim(), mode: mode.trim().toLowerCase(), informations: infos.trim()
          }).then(chargerChants).catch(function (e) { statut(SionApi.messageErreur(e), true); });
        }));
      }
      listeChants.appendChild(carte);
    });
  }

  function construireFormulaireChant() {
    formulaireChant = creer("form", "carte");
    formulaireChant.noValidate = true;
    formulaireChant.appendChild(creer("h3", null, "Ajouter une chanson au catalogue"));
    var titre = champ("Titre", "text", "", 200);
    var lien = champ("Lien YouTube, TikTok ou Facebook", "url", "", 1000);
    var tonalite = selectChamp("Tonalité de référence (facultative)", [["", "À définir plus tard"]].concat(TONALITES.map(function (x) { return [x,x]; })), "");
    var mode = selectChamp("Mode", [["majeur","Majeur"],["mineur","Mineur"]], "majeur");
    [titre,lien,tonalite,mode].forEach(function (x) { formulaireChant.appendChild(x.bloc); });
    var submit = creer("button", "bouton", "Ajouter au catalogue");
    submit.type = "submit";
    formulaireChant.appendChild(submit);
    formulaireChant.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!titre.input.value.trim() || !lien.input.value.trim()) {
        statut("Le titre et le lien de la chanson sont obligatoires.", true); return;
      }
      if (!lienVideoValide(lien.input.value)) {
        statut("Le lien doit être une adresse HTTPS YouTube, TikTok ou Facebook.", true); return;
      }
      submit.disabled = true;
      SionApi.creerChantMusique({
        titre: titre.input.value.trim(), lien_externe: lien.input.value.trim(),
        tonalite: tonalite.input.value, mode: mode.input.value
      }).then(function () {
        formulaireChant.reset(); chargerChants(); statut("Chanson ajoutée au catalogue.");
      }).catch(function (err) { statut(SionApi.messageErreur(err), true); })
        .finally(function () { submit.disabled = false; });
    });
    return formulaireChant;
  }

  function chargerHistorique() {
    statut("Chargement de l'historique…");
    SionApi.listerHistoriqueChantsMusique().then(function (lignes) {
      listeHistorique.textContent = "";
      if (!lignes.length) listeHistorique.appendChild(creer("p", "aide", "Aucun répertoire validé dans l'historique."));
      lignes.forEach(function (l) {
        var carte = creer("article", "carte");
        carte.appendChild(creer("strong", null, l.titre_chant));
        carte.appendChild(creer("p", "fonctions", libelleMoment(l.type_prestation) + " · " + (l.tonalite_utilisee || "Tonalité à compléter") + " · " +
          (l.mode_utilise === "mineur" ? "Mineur" : "Majeur")));
        if (l.programme) carte.appendChild(creer("p", "aide", dateFr(l.programme.date_programme, l.programme.heure_debut)));
        (l.responsables || []).forEach(function (nom) { carte.appendChild(creer("p", "aide", "Lead : " + nom)); });
        if (l.lien_externe) {
          var a = creer("a", "lien-musique", "Ouvrir le lien du chant");
          a.href = l.lien_externe; a.target = "_blank"; a.rel = "noopener noreferrer";
          carte.appendChild(a);
        }
        listeHistorique.appendChild(carte);
      });
      statut("");
    }).catch(function (e) { statut(SionApi.messageErreur(e), true); });
  }

  function chargerParametresMusique() {
    zoneParametres.textContent = "";
    zoneParametres.appendChild(creer("h3", null, "Paramètres du groupe musical"));
    zoneParametres.appendChild(creer("p", "aide", "Le responsable musical peut gérer les moments de prestation et les instruments. Les éléments archivés restent conservés dans les anciens programmes."));
    var form = creer("form", "carte");
    var categorie = selectChamp("Liste à gérer", [["moment", "Moments du Lead"], ["instrument", "Instruments"]], "moment");
    var libelle = champ("Nom du nouvel élément", "text", "", 80);
    var ajouter = creer("button", "bouton", "Ajouter");
    ajouter.type = "submit";
    form.appendChild(categorie.bloc); form.appendChild(libelle.bloc); form.appendChild(ajouter);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var nom = libelle.input.value.trim(), code = codeReference(nom);
      if (!nom || !code) { statut("Saisissez un nom valide.", true); return; }
      ajouter.disabled = true;
      SionApi.enregistrerReferenceMusique({ category: categorie.input.value, code: code, label: nom, ordre: 100 })
        .then(function () { libelle.input.value = ""; statut("Élément ajouté."); return chargerParametresMusique(); })
        .then(chargerProgrammes)
        .catch(function (err) { statut(SionApi.messageErreur(err), true); })
        .finally(function () { ajouter.disabled = false; });
    });
    zoneParametres.appendChild(form);
    SionApi.listerReferencesMusique().then(function (refs) {
      appliquerReferences(refs);
      [["moment", "Moments du Lead"], ["instrument", "Instruments"]].forEach(function (groupe) {
        groupe.push((refs.all || []).filter(function (x) { return x.category === groupe[0] && !(x.category === "moment" && x.code === "sortie"); }));
        var section = creer("section", "carte");
        section.appendChild(creer("h4", null, groupe[1]));
        groupe[2].forEach(function (item) {
          var ligne = creer("div", "actions");
          var nom = champ("Libellé", "text", item.label, 80);
          var enregistrer = bouton("Enregistrer", "bouton bouton-secondaire", function () {
            if (!nom.input.value.trim()) { statut("Le libellé ne peut pas être vide.", true); return; }
            enregistrer.disabled = true;
            SionApi.enregistrerReferenceMusique({
              id: item.id, category: item.category, code: item.code,
              label: nom.input.value.trim(), ordre: item.ordre
            }).then(function () { statut("Paramètre mis à jour."); return chargerParametresMusique(); })
              .then(chargerProgrammes)
              .catch(function (err) { statut(SionApi.messageErreur(err), true); })
              .finally(function () { enregistrer.disabled = false; });
          });
          var actionReference = bouton(item.actif ? "Archiver" : "Réactiver", item.actif ? "bouton bouton-danger" : "bouton bouton-secondaire", function () {
            if (item.actif) {
              var actifs = groupe[2].filter(function (x) { return x.actif; });
              if (actifs.length <= 1) { statut("Conservez au moins un élément actif dans chaque liste.", true); return; }
              if (!window.confirm("Archiver « " + item.label + " » ? Il ne sera plus proposé dans les nouveaux programmes.")) return;
              actionReference.disabled = true;
              SionApi.archiverReferenceMusique(item.id).then(function () {
                statut("Élément archivé."); return chargerParametresMusique();
              }).then(chargerProgrammes)
                .catch(function (err) { statut(SionApi.messageErreur(err), true); })
                .finally(function () { actionReference.disabled = false; });
            } else {
              actionReference.disabled = true;
              SionApi.enregistrerReferenceMusique({id:item.id,category:item.category,code:item.code,label:nom.input.value.trim()||item.label,ordre:item.ordre})
                .then(function(){statut("Élément réactivé.");return chargerParametresMusique();})
                .then(chargerProgrammes)
                .catch(function(err){statut(SionApi.messageErreur(err),true);})
                .finally(function(){actionReference.disabled=false;});
            }
          });
          ligne.appendChild(nom.bloc); ligne.appendChild(enregistrer); ligne.appendChild(actionReference);
          section.appendChild(ligne);
        });
        zoneParametres.appendChild(section);
      });
      statut("");
    }).catch(function (err) { statut(SionApi.messageErreur(err), true); });
  }

  function choisirOnglet(nom) {
    ongletActif = nom;
    var boutons = panneau.querySelectorAll("[data-musique-onglet]");
    boutons.forEach(function (b) {
      b.setAttribute("aria-pressed", b.getAttribute("data-musique-onglet") === nom ? "true" : "false");
    });
    zoneProgrammes.hidden = nom !== "programmes";
    zoneChants.hidden = nom !== "chants";
    zoneHistorique.hidden = nom !== "historique";
    zoneParametres.hidden = nom !== "parametres";
    zoneDetail.hidden = true;
    if (nom === "programmes") chargerProgrammes();
    if (nom === "chants") chargerChants();
    if (nom === "historique") chargerHistorique();
    if (nom === "parametres" && estResponsableMusique) chargerParametresMusique();
  }

  function initialiserInterface(contenu) {
    menuItem = creer("li");
    menuItem.hidden = true;
    var menu = creer("button", "item-menu");
    menu.type = "button";
    menu.appendChild(creer("strong", null, "Groupe musical"));
    menu.appendChild(creer("span", null, "Programmes, Leads, instrumentistes et répertoire"));
    menuItem.appendChild(menu);
    menuListe.appendChild(menuItem);

    panneau = creer("section", "carte");
    panneau.hidden = true;
    panneau.appendChild(bouton("← Retour au menu Plus", "bouton-texte", function () {
      panneau.hidden = true; menuListe.hidden = false; statut("");
    }));
    panneau.appendChild(creer("h2", null, "Espace du Groupe musical"));
    panneau.appendChild(creer("p", "aide", "Tout membre du groupe musical peut créer un programme. La préparation et la validation du répertoire sont réservées aux Leads du programme et au responsable musical."));
    message = creer("p", "message");
    message.setAttribute("role", "status");
    message.setAttribute("aria-live", "polite");
    message.hidden = true;
    panneau.appendChild(message);

    var nav = creer("div", "actions");
    [["programmes","Programmes"],["chants","Catalogue des chants"],["historique","Historique des chants"],["parametres","Paramètres"]].forEach(function (x) {
      var b = bouton(x[1], "bouton bouton-secondaire", function () { choisirOnglet(x[0]); });
      b.setAttribute("data-musique-onglet", x[0]);
      if (x[0] === "parametres") b.hidden = true;
      nav.appendChild(b);
    });
    panneau.appendChild(nav);

    zoneProgrammes = creer("div");
    zoneDetail = creer("section", "carte");
    zoneDetail.hidden = true;
    zoneChants = creer("div"); zoneChants.hidden = true;
    zoneHistorique = creer("div"); zoneHistorique.hidden = true;
    zoneParametres = creer("div"); zoneParametres.hidden = true;
    listeProgrammes = creer("div");
    listeChants = creer("div");
    listeHistorique = creer("div");
    zoneProgrammes.appendChild(listeProgrammes);
    zoneChants.appendChild(listeChants);
    panneau.appendChild(zoneProgrammes);
    panneau.appendChild(zoneDetail);
    panneau.appendChild(zoneChants);
    panneau.appendChild(zoneHistorique);
    panneau.appendChild(zoneParametres);
    zoneHistorique.appendChild(creer("h3", null, "Historique des utilisations validées"));
    zoneHistorique.appendChild(listeHistorique);
    contenu.appendChild(panneau);

    menu.addEventListener("click", function () {
      menuListe.hidden = true; panneau.hidden = false; choisirOnglet(ongletActif);
    });
    var plus = document.getElementById("onglet-plus");
    if (plus) plus.addEventListener("click", function () {
      menuListe.hidden = false; panneau.hidden = true;
    });
  }

  function actualiserAcces() {
    SionApi.utilisateur().then(function (user) {
      if (!user) return null;
      return SionApi.chargerMaFiche(user.id);
    }).then(function (fiche) {
      if (!fiche || !fiche.membre || !fiche.membre.compte_actif || fiche.membre.statut !== "membre") {
        estPasteur = false; estMembreMusique = false; estResponsableMusique = false; lectureSeule = true; membreConnecteId = null;
        if (menuItem) menuItem.hidden = true;
        var ongletParametres = panneau && panneau.querySelector('[data-musique-onglet="parametres"]');
        if (ongletParametres) ongletParametres.hidden = true;
        return;
      }
      membreConnecteId = fiche.membre.id;
      estPasteur = (fiche.fonctions || []).indexOf("Pasteur") !== -1;
      estMembreMusique = (fiche.departements || []).some(function (d) { return d.nom === "Groupe musical"; });
      lectureSeule = estPasteur || !estMembreMusique;
      menuItem.hidden = !(estPasteur || estMembreMusique);
      return SionApi.listerResponsables().catch(function () { return []; }).then(function (responsables) {
        estResponsableMusique = (responsables || []).some(function (x) {
          return x.membreId === membreConnecteId && String(x.deptId) === "1" && x.statut === "actif";
        });
        var onglet = panneau.querySelector('[data-musique-onglet="parametres"]');
        if (onglet) onglet.hidden = !estResponsableMusique;
        if (formulaireProgramme) formulaireProgramme.hidden = lectureSeule;
        if (formulaireChant) formulaireChant.hidden = lectureSeule;
        if (menuItem.hidden) { panneau.hidden = true; menuListe.hidden = false; }
      });
    }).catch(function () {
      menuItem.hidden = true; panneau.hidden = true;
    });
  }

  function initialiser() {
    if (!window.SionApi) return;
    var vuePlus = document.getElementById("vue-plus");
    var contenu = vuePlus && vuePlus.querySelector(".contenu");
    menuListe = vuePlus && vuePlus.querySelector(".menu-liste");
    if (!contenu || !menuListe) return;
    initialiserInterface(contenu);
    construireFormulaireProgramme();
    construireFormulaireChant();
    zoneProgrammes.insertBefore(formulaireProgramme, listeProgrammes);
    zoneChants.appendChild(formulaireChant);
    formulaireProgramme.hidden = true;
    formulaireChant.hidden = true;
    SionApi.surChangementSession(function (event) {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "INITIAL_SESSION") {
        Promise.resolve().then(actualiserAcces);
      }
    });
    actualiserAcces();

    document.addEventListener("sion:ouvrir-programme-musique", function (event) {
      var programmeId = event.detail && event.detail.programmeId;
      if (!programmeId) return;
      menuListe.hidden = true;
      panneau.hidden = false;
      choisirOnglet("programmes");
      statut("Ouverture du programme…");
      SionApi.listerProgrammesMusique().then(function (lignes) {
        programmes = lignes || [];
        var cible = programmes.filter(function (x) { return x.id === programmeId; })[0];
        afficherProgrammes();
        if (cible) afficherDetailProgramme(cible);
        else statut("Ce programme n'est plus disponible.", true);
      }).catch(function (err) { statut(SionApi.messageErreur(err), true); });
    });
  }


  document.addEventListener("sion:ouvrir-programme-musique", function (event) {
    var programmeId = event && event.detail && event.detail.programmeId;
    if (!programmeId || !menuItem || menuItem.hidden || !panneau) return;
    menuListe.hidden = true;
    panneau.hidden = false;
    choisirOnglet("programmes");
    statut("Ouverture du programme…");
    SionApi.listerProgrammesMusique().then(function (lignes) {
      programmes = lignes || [];
      var programme = programmes.filter(function (x) { return x.id === programmeId; })[0];
      if (!programme) {
        statut("Ce programme n’est plus disponible.", true);
        return;
      }
      afficherDetailProgramme(programme);
    }).catch(function (err) { statut(SionApi.messageErreur(err), true); });
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialiser);
  else initialiser();
})();