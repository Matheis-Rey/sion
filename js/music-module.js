(function () {
  "use strict";

  var menuItem, menuListe, panneau, message, zoneProgrammes, zoneChants, zoneHistorique;
  var listeProgrammes, listeChants, listeHistorique, formulaireProgramme, listeDetail;
  var membres = [], programmes = [], chants = [];
  var programmeOuvert = null;
  var estPasteur = false, estMembreMusique = false, lectureSeule = true;
  var ongletActif = "programmes";
  var TONALITES = ["Do", "Do dièse", "Ré", "Ré dièse", "Mi", "Fa", "Fa dièse", "Sol", "Sol dièse", "La", "La dièse", "Si"];
  var MOMENTS = [
    ["pre_culte", "Pré-culte"],
    ["louange", "Louange"],
    ["adoration", "Adoration"],
    ["sortie", "Sortie"]
  ];
  var ROLES_INSTRUMENTS = [
    ["batterie", "Batterie"],
    ["piano", "Piano"],
    ["guitare_solo", "Guitare solo"],
    ["guitare_rythmique", "Guitare rythmique"],
    ["basse", "Basse"],
    ["choriste", "Choriste"]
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

  function champ(label, type, valeur, max, placeholder) {
    var bloc = creer("div", "champ-musique");
    var id = "musique-" + Math.random().toString(36).slice(2);
    var l = creer("label", null, label);
    l.htmlFor = id;
    var input = document.createElement(type === "textarea" ? "textarea" : "input");
    input.id = id;
    if (type !== "textarea") input.type = type;
    if (max) input.maxLength = max;
    if (valeur !== undefined && valeur !== null) input.value = valeur;
    if (placeholder) input.placeholder = placeholder;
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
    (options || []).forEach(function (o) {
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

  function libelleMoment(code) {
    var x = MOMENTS.filter(function (m) { return m[0] === code; })[0];
    return x ? x[1] : (code || "Moment non précisé");
  }

  function libelleRole(code) {
    if (code === "lead") return "Lead";
    var x = ROLES_INSTRUMENTS.filter(function (r) { return r[0] === code; })[0];
    var anciens = { batteur: "Batterie", bassiste: "Basse", soliste: "Guitare solo", guitariste: "Guitare", pianiste: "Piano" };
    return x ? x[1] : (anciens[code] || code || "Instrumentiste");
  }

  function nomProgramme(p) {
    return p.titre || (p.type_programme === "repetition" ? "Répétition" : "Culte");
  }

  function chargerDonneesBase() {
    var appels = [SionApi.listerMembresMusique(), SionApi.listerChantsMusique()];
    return Promise.all(appels).then(function (r) {
      membres = r[0] || [];
      chants = r[1] || [];
    });
  }

  function chargerProgrammes() {
    statut("Chargement des programmes…");
    SionApi.listerProgrammesMusique().then(function (lignes) {
      programmes = lignes || [];
      return (estMembreMusique ? chargerDonneesBase() : Promise.resolve()).then(function () {
        afficherProgrammes();
        statut("");
      });
    }).catch(function (e) {
      statut(SionApi.messageErreur(e), true);
    });
  }

  function afficherProgrammes() {
    listeProgrammes.textContent = "";
    if (!programmes.length) {
      listeProgrammes.appendChild(creer("p", "aide", "Aucun programme musical enregistré."));
      return;
    }
    programmes.forEach(function (p) {
      var carte = creer("article", "carte");
      carte.appendChild(creer("h3", null, nomProgramme(p)));
      carte.appendChild(creer("p", "fonctions", dateFr(p.date_programme, p.heure_debut)));
      carte.appendChild(creer("p", "aide", p.type_programme === "repetition" ? "Répétition" : "Culte"));
      carte.appendChild(creer("p", "aide", p.repertoire_statut === "valide" ? "Répertoire : validé" : "Répertoire : en préparation"));
      var actions = creer("div", "actions");
      actions.appendChild(bouton("Ouvrir le programme", "bouton bouton-secondaire", function () {
        afficherDetailProgramme(p);
      }));
      carte.appendChild(actions);
      listeProgrammes.appendChild(carte);
    });
  }

  function ajouterLigneLead(zone, lignes) {
    var ligne = creer("article", "carte musique-ligne-affectation");
    var personne = selectChamp("Lead", [["", "Choisir un membre"]].concat(membres.map(function (m) {
      return [m.id, [m.prenom, m.nom].filter(Boolean).join(" ")];
    })), "");
    var moment = selectChamp("Moment du Lead", MOMENTS, "louange");
    ligne.appendChild(personne.bloc);
    ligne.appendChild(moment.bloc);
    ligne.appendChild(bouton("Retirer", "bouton bouton-danger", function () {
      if (ligne.parentNode) ligne.parentNode.removeChild(ligne);
      var i = lignes.indexOf(obj);
      if (i >= 0) lignes.splice(i, 1);
    }));
    var obj = { bloc: ligne, personne: personne, moment: moment };
    lignes.push(obj);
    zone.appendChild(ligne);
  }

  function ajouterLigneInstrument(zone, lignes) {
    var ligne = creer("article", "carte musique-ligne-affectation");
    var personne = selectChamp("Instrumentiste", [["", "Choisir un membre"]].concat(membres.map(function (m) {
      return [m.id, [m.prenom, m.nom].filter(Boolean).join(" ")];
    })), "");
    var role = selectChamp("Instrument / rôle", ROLES_INSTRUMENTS, "batterie");
    ligne.appendChild(personne.bloc);
    ligne.appendChild(role.bloc);
    var obj = { bloc: ligne, personne: personne, role: role };
    ligne.appendChild(bouton("Retirer", "bouton bouton-danger", function () {
      if (ligne.parentNode) ligne.parentNode.removeChild(ligne);
      var i = lignes.indexOf(obj);
      if (i >= 0) lignes.splice(i, 1);
    }));
    lignes.push(obj);
    zone.appendChild(ligne);
  }

  function construireFormulaireProgramme() {
    formulaireProgramme = creer("form", "carte");
    formulaireProgramme.noValidate = true;
    formulaireProgramme.appendChild(creer("h3", null, "Créer un programme musical"));
    var date = champ("Date", "date");
    var heure = champ("Heure", "time");
    var type = selectChamp("Type de programme", [["culte", "Culte"], ["repetition", "Répétition"]], "culte");
    [date, heure, type].forEach(function (x) { formulaireProgramme.appendChild(x.bloc); });

    var zoneLeads = creer("div");
    var leads = [];
    formulaireProgramme.appendChild(creer("h4", null, "Leads"));
    formulaireProgramme.appendChild(creer("p", "aide", "Attribuez un Lead à chaque moment du programme."));
    formulaireProgramme.appendChild(zoneLeads);
    formulaireProgramme.appendChild(bouton("+ Ajouter un Lead", "bouton bouton-secondaire", function () {
      ajouterLigneLead(zoneLeads, leads);
    }));
    ajouterLigneLead(zoneLeads, leads);

    var zoneInstruments = creer("div");
    var instruments = [];
    formulaireProgramme.appendChild(creer("h4", null, "Instrumentistes"));
    formulaireProgramme.appendChild(zoneInstruments);
    formulaireProgramme.appendChild(bouton("+ Ajouter un instrumentiste", "bouton bouton-secondaire", function () {
      ajouterLigneInstrument(zoneInstruments, instruments);
    }));

    var submit = creer("button", "bouton", "Valider le programme");
    submit.type = "submit";
    formulaireProgramme.appendChild(submit);
    formulaireProgramme.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!date.input.value || !heure.input.value) {
        statut("La date et l’heure du programme sont obligatoires.", true);
        return;
      }
      if (!leads.length) {
        statut("Ajoutez au moins un Lead.", true);
        return;
      }
      var participants = [];
      var signatures = {};
      for (var i = 0; i < leads.length; i++) {
        var l = leads[i];
        if (!l.personne.input.value) {
          statut("Sélectionnez un membre pour chaque Lead ou retirez la ligne vide.", true);
          return;
        }
        var keyLead = l.personne.input.value + "|lead|" + l.moment.input.value;
        if (signatures[keyLead]) {
          statut("Cette personne est déjà affectée comme Lead à ce moment.", true);
          return;
        }
        signatures[keyLead] = true;
        participants.push({
          member_id: l.personne.input.value,
          role: "lead",
          type_lead: l.moment.input.value
        });
      }
      for (var j = 0; j < instruments.length; j++) {
        var ins = instruments[j];
        if (!ins.personne.input.value) {
          statut("Sélectionnez un membre pour chaque instrumentiste ou retirez la ligne vide.", true);
          return;
        }
        var keyInstrument = ins.personne.input.value + "|" + ins.role.input.value;
        if (signatures[keyInstrument]) {
          statut("Cette personne possède déjà cette affectation dans le programme.", true);
          return;
        }
        signatures[keyInstrument] = true;
        participants.push({
          member_id: ins.personne.input.value,
          role: ins.role.input.value,
          type_lead: null
        });
      }

      submit.disabled = true;
      statut("Création et validation du programme…");
      SionApi.creerProgrammeMusiqueV2({
        date: date.input.value,
        heure: heure.input.value,
        type_programme: type.input.value,
        participants: participants
      }).then(function (id) {
        formulaireProgramme.reset();
        zoneLeads.textContent = "";
        zoneInstruments.textContent = "";
        leads.length = 0;
        instruments.length = 0;
        ajouterLigneLead(zoneLeads, leads);
        statut("Programme créé. Les autres membres du groupe musical ont été notifiés.");
        return SionApi.listerProgrammesMusique().then(function (lignes) {
          programmes = lignes || [];
          afficherProgrammes();
          var p = programmes.filter(function (x) { return x.id === id; })[0];
          if (p) afficherDetailProgramme(p);
        });
      }).catch(function (err) {
        statut(SionApi.messageErreur(err), true);
      }).finally(function () {
        submit.disabled = false;
      });
    });
    return formulaireProgramme;
  }

  function lienChant(parent, url) {
    if (!url) return;
    var a = creer("a", "lien-contact", "Ouvrir le lien du chant");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    parent.appendChild(a);
  }

  function afficherDetailProgramme(p) {
    programmeOuvert = p;
    zoneDetailProgramme(p);
  }

  function zoneDetailProgramme(p) {
    listeDetail.textContent = "";
    zoneProgrammes.querySelector(".detail-programme").hidden = false;
    var entete = creer("section", "carte");
    entete.appendChild(creer("h3", null, nomProgramme(p)));
    entete.appendChild(creer("p", "fonctions", dateFr(p.date_programme, p.heure_debut)));
    entete.appendChild(creer("p", "aide", p.type_programme === "repetition" ? "Répétition" : "Culte"));
    entete.appendChild(creer("p", "aide", p.repertoire_statut === "valide" ? "Répertoire validé" : "Répertoire à préparer"));
    entete.appendChild(bouton("← Retour aux programmes", "bouton-texte", function () {
      zoneProgrammes.querySelector(".detail-programme").hidden = true;
    }));
    listeDetail.appendChild(entete);
    statut("Chargement de l’équipe et du répertoire…");

    Promise.all([
      SionApi.listerParticipantsMusique(p.id),
      SionApi.listerOccurrencesMusique(p.id),
      SionApi.listerChantsMusique(),
      lectureSeule ? Promise.resolve(false) : SionApi.peutPreparerRepertoireMusique(p.id)
    ]).then(function (r) {
      var participants = r[0] || [];
      var occurrences = r[1] || [];
      chants = r[2] || [];
      var peutPreparer = r[3] === true;
      var leads = participants.filter(function (x) { return x.role === "lead"; });
      var instruments = participants.filter(function (x) { return x.role !== "lead"; });

      var sectionLeads = creer("section", "carte");
      sectionLeads.appendChild(creer("h3", null, "Leads"));
      if (!leads.length) sectionLeads.appendChild(creer("p", "aide", "Aucun Lead affecté."));
      leads.forEach(function (x) {
        var m = x.membre || {};
        sectionLeads.appendChild(creer("p", "texte-long",
          [m.prenom, m.nom].filter(Boolean).join(" ") + " — " + libelleMoment(x.type_lead)));
      });
      listeDetail.appendChild(sectionLeads);

      var sectionInstruments = creer("section", "carte");
      sectionInstruments.appendChild(creer("h3", null, "Instrumentistes"));
      if (!instruments.length) sectionInstruments.appendChild(creer("p", "aide", "Aucun instrumentiste affecté."));
      instruments.forEach(function (x) {
        var m = x.membre || {};
        sectionInstruments.appendChild(creer("p", "texte-long",
          [m.prenom, m.nom].filter(Boolean).join(" ") + " — " + libelleRole(x.role)));
      });
      listeDetail.appendChild(sectionInstruments);

      afficherRepertoire(p, occurrences, leads, peutPreparer);
      statut("");
    }).catch(function (e) {
      statut(SionApi.messageErreur(e), true);
    });
  }

  function afficherRepertoire(programme, occurrences, leads, peutPreparer) {
    var section = creer("section", "carte");
    section.appendChild(creer("h3", null, "Répertoire des chants"));
    if (!occurrences.length) {
      section.appendChild(creer("p", "aide", "Aucun chant ajouté pour le moment."));
    }

    occurrences.forEach(function (occ) {
      var carte = creer("article", "carte");
      carte.appendChild(creer("h4", null, (occ.ordre ? occ.ordre + ". " : "") + (occ.chant ? occ.chant.titre : "Chant")));
      carte.appendChild(creer("p", "aide", libelleMoment(occ.type_prestation)));
      var responsables = occ.responsables || [];
      carte.appendChild(creer("p", "fonctions", "Lead : " + (responsables.map(function (x) { return x.nom; }).join(", ") || "Non attribué")));
      if (occ.tonalite_utilisee) {
        carte.appendChild(creer("p", "aide", "Tonalité : " + occ.tonalite_utilisee));
      } else {
        carte.appendChild(creer("p", "aide", "Tonalité à compléter"));
      }
      if (occ.chant) lienChant(carte, occ.chant.url_chanson);

      if (!lectureSeule) {
        var tonalite = selectChamp("Tonalité utilisée", [["", "À définir"]].concat(TONALITES.map(function (x) { return [x, x]; })), occ.tonalite_utilisee || "");
        var saveKey = bouton("Enregistrer la tonalité", "bouton bouton-secondaire", function () {
          saveKey.disabled = true;
          SionApi.modifierTonaliteOccurrenceMusique(occ.id, tonalite.input.value || null)
            .then(function () { statut("Tonalité mise à jour."); zoneDetailProgramme(programme); })
            .catch(function (e) { statut(SionApi.messageErreur(e), true); saveKey.disabled = false; });
        });
        carte.appendChild(tonalite.bloc);
        carte.appendChild(saveKey);
      }
      section.appendChild(carte);
    });

    if (peutPreparer && programme.repertoire_statut !== "valide") {
      var form = creer("form", "carte");
      form.noValidate = true;
      form.appendChild(creer("h4", null, "Ajouter une chanson"));
      form.appendChild(creer("p", "aide", "Vous pouvez ajouter un nouveau chant ou réutiliser un chant déjà présent dans le catalogue et l’historique. Chaque ajout crée une nouvelle ligne d’historique pour ce programme."));

      var songOptions = [["", "Nouveau chant…"]].concat(chants.map(function (x) {
        return [x.id, x.titre];
      }));
      var song = selectChamp("Choisir un chant existant (facultatif)", songOptions, "");
      var titre = champ("Titre du nouveau chant", "text", "", 200);
      var url = champ("Lien YouTube, TikTok ou Facebook", "url", "", 1000, "https://…");
      var moment = selectChamp("Moment du chant", MOMENTS, leads.length ? leads[0].type_lead : "louange");
      var lead = selectChamp("Lead responsable de ce chant", [], "");
      var tonalite = selectChamp("Tonalité (facultative)", [["", "À définir plus tard"]].concat(TONALITES.map(function (x) { return [x, x]; })), "");
      [song, titre, url, moment, lead, tonalite].forEach(function (x) { form.appendChild(x.bloc); });

      function rafraichirLeads() {
        var momentChoisi = moment.input.value;
        lead.input.textContent = "";
        var disponibles = leads.filter(function (x) { return x.type_lead === momentChoisi; });
        var vide = document.createElement("option");
        vide.value = "";
        vide.textContent = disponibles.length ? "Choisir un Lead" : "Aucun Lead affecté à ce moment";
        lead.input.appendChild(vide);
        disponibles.forEach(function (x) {
          var m = x.membre || {};
          var option = document.createElement("option");
          option.value = x.member_id;
          option.textContent = [m.prenom, m.nom].filter(Boolean).join(" ");
          lead.input.appendChild(option);
        });
      }
      function rafraichirModeChant() {
        var nouveau = !song.input.value;
        titre.bloc.hidden = !nouveau;
        url.bloc.hidden = !nouveau;
      }
      song.input.addEventListener("change", rafraichirModeChant);
      moment.input.addEventListener("change", rafraichirLeads);
      rafraichirModeChant();
      rafraichirLeads();

      var add = creer("button", "bouton", "Ajouter une chanson");
      add.type = "submit";
      form.appendChild(add);
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        if (!lead.input.value) {
          statut("Sélectionnez le Lead responsable de cette chanson.", true);
          return;
        }
        if (!song.input.value && !titre.input.value.trim()) {
          statut("Saisissez le titre du nouveau chant ou sélectionnez un chant existant.", true);
          return;
        }
        add.disabled = true;
        SionApi.ajouterChantRepertoireMusique({
          programme_id: programme.id,
          song_id: song.input.value || null,
          titre: titre.input.value.trim(),
          url_chanson: url.input.value.trim(),
          type_prestation: moment.input.value,
          lead_member_id: lead.input.value,
          tonalite: tonalite.input.value || null
        }).then(function () {
          statut("Chanson ajoutée au répertoire.");
          return SionApi.listerProgrammesMusique().then(function (lignes) {
            programmes = lignes || [];
            programmeOuvert = programmes.filter(function (x) { return x.id === programme.id; })[0] || programme;
            zoneDetailProgramme(programmeOuvert);
          });
        }).catch(function (e) {
          statut(SionApi.messageErreur(e), true);
          add.disabled = false;
        });
      });
      section.appendChild(form);

      var valider = bouton("Valider le répertoire", "bouton", function () {
        if (!window.confirm("Valider définitivement le répertoire de ce programme et notifier les membres du groupe musical ?")) return;
        valider.disabled = true;
        SionApi.validerRepertoireMusique(programme.id).then(function () {
          return SionApi.listerProgrammesMusique().then(function (lignes) {
            programmes = lignes || [];
            programmeOuvert = programmes.filter(function (x) { return x.id === programme.id; })[0] || programme;
            statut("Répertoire validé. Les autres membres du groupe musical ont été notifiés.");
            zoneDetailProgramme(programmeOuvert);
            afficherProgrammes();
          });
        }).catch(function (e) {
          statut(SionApi.messageErreur(e), true);
          valider.disabled = false;
        });
      });
      section.appendChild(valider);
    } else if (programme.repertoire_statut === "valide") {
      section.appendChild(creer("p", "fonctions", "Répertoire validé · les membres peuvent consulter la liste des chants."));
    } else if (!peutPreparer) {
      section.appendChild(creer("p", "aide", "La préparation du répertoire est réservée aux Leads du programme et au responsable musical."));
    }
    listeDetail.appendChild(section);
  }

  function chargerChants() {
    statut("Chargement du catalogue…");
    SionApi.listerChantsMusique().then(function (lignes) {
      chants = lignes || [];
      listeChants.textContent = "";
      if (!chants.length) listeChants.appendChild(creer("p", "aide", "Aucun chant dans le catalogue. Les nouveaux chants seront ajoutés lors de la préparation d’un programme."));
      chants.forEach(function (x) {
        var carte = creer("article", "carte");
        carte.appendChild(creer("h3", null, x.titre));
        carte.appendChild(creer("p", "aide", x.tonalite ? "Tonalité de référence : " + x.tonalite : "Tonalité de référence non renseignée"));
        lienChant(carte, x.url_chanson);
        listeChants.appendChild(carte);
      });
      statut("");
    }).catch(function (e) { statut(SionApi.messageErreur(e), true); });
  }

  function chargerHistorique() {
    statut("Chargement de l’historique…");
    SionApi.listerHistoriqueChantsMusique().then(function (lignes) {
      listeHistorique.textContent = "";
      if (!lignes.length) listeHistorique.appendChild(creer("p", "aide", "Aucune utilisation de chant enregistrée."));
      lignes.forEach(function (x) {
        var carte = creer("article", "carte");
        carte.appendChild(creer("h3", null, x.titre_chant || "Chant"));
        var p = x.programme || {};
        carte.appendChild(creer("p", "fonctions", dateFr(p.date_programme, p.heure_debut)));
        carte.appendChild(creer("p", "aide", libelleMoment(x.type_prestation)));
        carte.appendChild(creer("p", "aide", "Lead : " + ((x.responsables || []).join(", ") || "Non renseigné")));
        carte.appendChild(creer("p", "aide", "Tonalité : " + (x.tonalite_utilisee || "À compléter")));
        if (p.titre) carte.appendChild(creer("p", "aide", "Programme : " + p.titre));
        lienChant(carte, x.url_chanson);
        listeHistorique.appendChild(carte);
      });
      statut("");
    }).catch(function (e) { statut(SionApi.messageErreur(e), true); });
  }

  function choisirOnglet(nom) {
    ongletActif = nom;
    panneau.querySelectorAll("[data-musique-onglet]").forEach(function (b) {
      b.setAttribute("aria-pressed", b.getAttribute("data-musique-onglet") === nom ? "true" : "false");
    });
    zoneProgrammes.hidden = nom !== "programmes";
    zoneChants.hidden = nom !== "chants";
    zoneHistorique.hidden = nom !== "historique";
    if (nom === "programmes") chargerProgrammes();
    if (nom === "chants") chargerChants();
    if (nom === "historique") chargerHistorique();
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
      panneau.hidden = true;
      menuListe.hidden = false;
      statut("");
    }));
    panneau.appendChild(creer("h2", null, "Espace du Groupe musical"));
    panneau.appendChild(creer("p", "aide", "Le programme est créé en premier. Les Leads préparent ensuite le répertoire, qui est validé séparément."));
    message = creer("p", "message");
    message.setAttribute("role", "status");
    message.setAttribute("aria-live", "polite");
    message.hidden = true;
    panneau.appendChild(message);

    var nav = creer("div", "actions");
    [["programmes", "Programmes"], ["chants", "Catalogue de chants"], ["historique", "Historique des chants"]].forEach(function (item) {
      var b = bouton(item[1], "bouton bouton-secondaire", function () { choisirOnglet(item[0]); });
      b.setAttribute("data-musique-onglet", item[0]);
      nav.appendChild(b);
    });
    panneau.appendChild(nav);

    zoneProgrammes = creer("div");
    zoneChants = creer("div");
    zoneChants.hidden = true;
    zoneHistorique = creer("div");
    zoneHistorique.hidden = true;
    formulaireProgramme = null;
    listeProgrammes = creer("div");
    listeChants = creer("div");
    listeHistorique = creer("div");
    var detail = creer("section", "detail-programme");
    detail.hidden = true;
    listeDetail = creer("div");
    detail.appendChild(listeDetail);
    zoneProgrammes.appendChild(zoneProgrammesFormulaire = creer("div"));
    zoneProgrammes.appendChild(detail);
    zoneProgrammes.appendChild(listeProgrammes);
    zoneChants.appendChild(creer("h3", null, "Catalogue des chants"));
    zoneChants.appendChild(listeChants);
    zoneHistorique.appendChild(creer("h3", null, "Historique des chants programmés"));
    zoneHistorique.appendChild(listeHistorique);
    panneau.appendChild(zoneProgrammes);
    panneau.appendChild(zoneChants);
    panneau.appendChild(zoneHistorique);
    contenu.appendChild(panneau);

    menu.addEventListener("click", function () {
      menuListe.hidden = true;
      panneau.hidden = false;
      choisirOnglet(ongletActif);
    });
    var plus = document.getElementById("onglet-plus");
    if (plus) plus.addEventListener("click", function () {
      menuListe.hidden = false;
      panneau.hidden = true;
    });
  }

  function actualiserAcces() {
    SionApi.utilisateur().then(function (user) {
      if (!user) return null;
      return SionApi.chargerMaFiche(user.id);
    }).then(function (fiche) {
      if (!fiche || !fiche.membre || !fiche.membre.compte_actif || fiche.membre.statut !== "membre") {
        estPasteur = false;
        estMembreMusique = false;
        lectureSeule = true;
        if (menuItem) menuItem.hidden = true;
        return;
      }
      estPasteur = (fiche.fonctions || []).indexOf("Pasteur") !== -1;
      estMembreMusique = (fiche.departements || []).some(function (d) { return d.nom === "Groupe musical"; });
      lectureSeule = estPasteur || !estMembreMusique;
      menuItem.hidden = !(estPasteur || estMembreMusique);
      if (formulaireProgramme) formulaireProgramme.hidden = lectureSeule;
      if (menuItem.hidden) {
        panneau.hidden = true;
        menuListe.hidden = false;
      }
    }).catch(function () {
      menuItem.hidden = true;
      panneau.hidden = true;
    });
  }

  function initialiser() {
    if (!window.SionApi) return;
    var vuePlus = document.getElementById("vue-plus");
    var contenu = vuePlus && vuePlus.querySelector(".contenu");
    menuListe = vuePlus && vuePlus.querySelector(".menu-liste");
    if (!contenu || !menuListe) return;
    initialiserInterface(contenu);
    formulaireProgramme = construireFormulaireProgramme();
    zoneProgrammesFormulaire.appendChild(formulaireProgramme);
    formulaireProgramme.hidden = true;
    SionApi.surChangementSession(function (event) {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "INITIAL_SESSION") {
        Promise.resolve().then(actualiserAcces);
      }
    });
    actualiserAcces();
  }

  var zoneProgrammesFormulaire;
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialiser);
  } else {
    initialiser();
  }
})();