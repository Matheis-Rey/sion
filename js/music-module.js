(function () {
  "use strict";

  var menuItem, menuListe, panneau, contenuPanneau, message, zoneProgrammes;
  var zoneChants, zoneHistorique, zoneDetail, listeProgrammes, listeChants, listeHistorique, formulaireProgramme, formulaireChant;
  var membres = [], programmes = [], chants = [];
  var zoneLignesParticipants, lignesParticipantsProgramme = [];
  var zoneLignesChants, lignesChantsProgramme = [];
  var programmeOuvert = null;
  var estPasteur = false, estMembreMusique = false, lectureSeule = true;
  var ongletActif = "programmes";

  var TONALITES = ["Do", "Do dièse", "Ré", "Ré dièse", "Mi", "Fa", "Fa dièse", "Sol", "Sol dièse", "La", "La dièse", "Si"];
  var ROLES = [
    ["lead", "Lead"],
    ["batteur", "Batteur"],
    ["bassiste", "Bassiste"],
    ["soliste", "Soliste"],
    ["guitariste", "Guitariste"],
    ["pianiste", "Pianiste"],
    ["choriste", "Choriste"]
  ];
  var TYPES_LEAD = [
    ["pre_culte", "Avant-culte"],
    ["louange", "Louange"],
    ["adoration", "Adoration"],
    ["sortie", "Sortie"]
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

  function libelleRole(role, typeLead) {
    var r = ROLES.filter(function (x) { return x[0] === role; })[0];
    var t = TYPES_LEAD.filter(function (x) { return x[0] === typeLead; })[0];
    return (r ? r[1] : role) + (t ? " · " + t[1] : "");
  }

  function chargerProgrammes() {
    statut("Chargement des programmes…");
    SionApi.listerProgrammesMusique().then(function (lignes) {
      programmes = lignes || [];
      var chargementEdition = lectureSeule
        ? Promise.resolve([[], []])
        : Promise.all([SionApi.listerMembresMusique(), SionApi.listerChantsMusique()]);
      return chargementEdition.then(function (donnees) {
        membres = donnees[0] || [];
        chants = donnees[1] || [];
        rafraichirOptionsParticipants();
        rafraichirOptionsChants();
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
      carte.appendChild(creer("h3", null, p.titre || "Programme musical"));
      carte.appendChild(creer("p", "fonctions", dateFr(p.date_programme, p.heure_debut)));
      carte.appendChild(creer("p", "aide", p.type_programme === "repetition" ? "Répétition" : "Culte"));
      carte.appendChild(creer("p", "aide", "Statut : " + (p.statut === "valide" ? "Validé" : p.statut === "annule" ? "Annulé" : "Brouillon")));
      if (p.notes) carte.appendChild(creer("p", "texte-long", p.notes));
      var actions = creer("div", "actions");
      actions.appendChild(bouton("Voir les participants", "bouton bouton-secondaire", function () {
        afficherDetailProgramme(p);
      }));
      if (!lectureSeule && p.statut !== "annule") {
        if (p.statut === "brouillon") {
          actions.appendChild(bouton("Valider", "bouton", function () {
            if (!window.confirm("Valider ce programme ?")) return;
            SionApi.validerProgrammeMusique(p.id).then(chargerProgrammes).catch(function (e) {
              statut(SionApi.messageErreur(e), true);
            });
          }));
        }
        actions.appendChild(bouton("Annuler", "bouton bouton-danger", function () {
          if (!window.confirm("Annuler ce programme musical ?")) return;
          SionApi.annulerProgrammeMusique(p.id).then(function () {
            programmeOuvert = null;
            zoneDetail.hidden = true;
            chargerProgrammes();
          }).catch(function (e) {
            statut(SionApi.messageErreur(e), true);
          });
        }));
      }
      carte.appendChild(actions);
      listeProgrammes.appendChild(carte);
    });
  }

  function afficherDetailProgramme(p) {
    programmeOuvert = p;
    zoneDetail.textContent = "";
    zoneDetail.hidden = false;
    zoneDetail.appendChild(creer("h3", null, "Équipe du programme — " + (p.titre || dateFr(p.date_programme, p.heure_debut))));
    zoneDetail.appendChild(creer("p", "aide", p.type_programme === "repetition" ? "Répétition" : "Culte"));
    var liste = creer("div", "liste");
    zoneDetail.appendChild(liste);
    statut("Chargement des participants…");
    Promise.all([
      SionApi.listerParticipantsMusique(p.id),
      lectureSeule ? Promise.resolve(membres) :
        (membres.length ? Promise.resolve(membres) : SionApi.listerMembresMusique()),
      SionApi.listerOccurrencesMusique(p.id),
      SionApi.listerChantsMusique()
    ]).then(function (resultats) {
      membres = resultats[1] || [];
      liste.textContent = "";
      var participants = resultats[0] || [];
      var occurrences = resultats[2] || [];
      chants = resultats[3] || [];
      if (!participants.length) liste.appendChild(creer("p", "aide", "Aucun participant affecté."));
      participants.forEach(function (part) {
        var ligne = creer("article", "carte");
        var personne = part.membre;
        var nom = personne ? [personne.prenom, personne.nom].filter(Boolean).join(" ") : nomMembre(part.member_id);
        ligne.appendChild(creer("strong", null, nom || "Membre du groupe"));
        ligne.appendChild(creer("p", "aide", libelleRole(part.role, part.type_lead)));
        if (!lectureSeule) {
          ligne.appendChild(bouton("Retirer", "bouton bouton-danger", function () {
            if (!window.confirm("Retirer ce participant du programme ?")) return;
            SionApi.retirerParticipantMusique(part.id).then(function () {
              afficherDetailProgramme(p);
            }).catch(function (e) { statut(SionApi.messageErreur(e), true); });
          }));
        }
        liste.appendChild(ligne);
      });
      afficherOccurrencesProgramme(zoneDetail, p, participants, occurrences);
      statut("");
    }).catch(function (e) {
      statut(SionApi.messageErreur(e), true);
    });
  }


  function afficherOccurrencesProgramme(parent, programme, participants, occurrences) {
    var section = creer("section", "carte");
    section.appendChild(creer("h3", null, "Chants prévus dans ce programme"));
    if (!occurrences.length) section.appendChild(creer("p", "aide", "Aucun chant n'est encore associé à ce programme."));
    occurrences.forEach(function (occ) {
      var carte = creer("article", "carte");
      var titre = occ.chant ? occ.chant.titre : "Chant";
      var type = TYPES_LEAD.filter(function (x) { return x[0] === occ.type_prestation; })[0];
      carte.appendChild(creer("h4", null, (occ.ordre ? occ.ordre + ". " : "") + titre));
      carte.appendChild(creer("p", "fonctions", (type ? type[1] : occ.type_prestation) + " · " + occ.tonalite_utilisee + " · " + (occ.mode_utilise === "mineur" ? "Mineur" : "Majeur")));
      if (occ.notes) carte.appendChild(creer("p", "aide", occ.notes));
      var responsables = occ.responsables || [];
      responsables.forEach(function (r) {
        carte.appendChild(creer("p", "aide", "Lead : " + r.nom));
      });
      if (!responsables.length) {
        carte.appendChild(creer("p", "aide", "Aucun Lead n'est affecté à ce chant pour ce moment."));
      }
      if (!lectureSeule) {
        carte.appendChild(bouton("Retirer ce chant du programme", "bouton bouton-danger", function () {
          if (!window.confirm("Retirer ce chant de ce programme ?")) return;
          SionApi.retirerOccurrenceMusique(occ.id).then(function () {
            afficherDetailProgramme(programme);
          }).catch(function (e) { statut(SionApi.messageErreur(e), true); });
        }));
      }
      section.appendChild(carte);
    });

    if (!lectureSeule) {
      var form = creer("form", "carte");
      form.appendChild(creer("h4", null, "Ajouter un chant au programme"));
      if (!chants.length) {
        form.appendChild(creer("p", "aide", "Ajoutez d'abord des chants dans le répertoire."));
      } else {
        var song = selectChamp("Chant", chants.map(function (ch) { return [ch.id, ch.titre]; }));
        var prestation = selectChamp("Moment de prestation", TYPES_LEAD, "louange");
        var tonalite = selectChamp("Tonalité utilisée", TONALITES.map(function (x) { return [x, x]; }), "Do");
        var mode = selectChamp("Mode", [["majeur", "Majeur"], ["mineur", "Mineur"]], "majeur");
        var notes = champ("Notes (facultatif)", "textarea", "", 1000);
        [song, prestation, tonalite, mode, notes].forEach(function (x) { form.appendChild(x.bloc); });
        var submit = creer("button", "bouton", "Ajouter au programme");
        submit.type = "submit";
        form.appendChild(submit);
        form.addEventListener("submit", function (e) {
          e.preventDefault();
          submit.disabled = true;
          SionApi.ajouterOccurrenceMusique({
            song_id: song.input.value,
            programme_id: programme.id,
            type_prestation: prestation.input.value,
            tonalite_utilisee: tonalite.input.value,
            mode_utilise: mode.input.value,
            ordre: occurrences.length + 1,
            notes: notes.input.value.trim()
          }).then(function () {
            afficherDetailProgramme(programme);
          }).catch(function (err) {
            statut(SionApi.messageErreur(err), true);
            submit.disabled = false;
          });
        });
      }
      section.appendChild(form);
    }
    parent.appendChild(section);
  }

  function rafraichirOptionsParticipants() {
    lignesParticipantsProgramme.forEach(function (ligne) {
      var select = ligne.membre.input;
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
    });
  }

  function ajouterLigneParticipant() {
    var ligne = creer("article", "carte");
    var membre = selectChamp("Participant", [], "");
    var role = selectChamp("Rôle", ROLES, "lead");
    var moment = selectChamp("Moment du Lead", TYPES_LEAD, "louange");
    var actions = creer("div", "actions");
    actions.appendChild(bouton("Retirer cette affectation", "bouton bouton-danger", function () {
      if (ligne.parentNode) ligne.parentNode.removeChild(ligne);
      lignesParticipantsProgramme = lignesParticipantsProgramme.filter(function (x) { return x.bloc !== ligne; });
    }));
    ligne.appendChild(membre.bloc);
    ligne.appendChild(role.bloc);
    ligne.appendChild(moment.bloc);
    ligne.appendChild(actions);
    role.input.addEventListener("change", function () {
      moment.bloc.hidden = role.input.value !== "lead";
    });
    moment.bloc.hidden = false;
    zoneLignesParticipants.appendChild(ligne);
    lignesParticipantsProgramme.push({ bloc: ligne, membre: membre, role: role, moment: moment });
    rafraichirOptionsParticipants();
  }

  function rafraichirOptionsChants() {
    lignesChantsProgramme.forEach(function (ligne) {
      var select = ligne.chant.input;
      var valeur = select.value;
      select.textContent = "";
      var vide = document.createElement("option");
      vide.value = "";
      vide.textContent = chants.length ? "Choisir un chant" : "Aucun chant actif dans le répertoire";
      select.appendChild(vide);
      chants.forEach(function (chant) {
        var option = document.createElement("option");
        option.value = chant.id;
        option.textContent = chant.titre;
        select.appendChild(option);
      });
      if (chants.some(function (chant) { return chant.id === valeur; })) select.value = valeur;
    });
  }

  function ajouterLigneChant() {
    var ligne = creer("article", "carte");
    var chant = selectChamp("Chant du répertoire", [], "");
    var moment = selectChamp("Moment de prestation", TYPES_LEAD, "louange");
    var tonalite = selectChamp("Tonalité", TONALITES.map(function (x) { return [x, x]; }), "Do");
    var mode = selectChamp("Mode", [["majeur", "Majeur"], ["mineur", "Mineur"]], "majeur");
    var notes = champ("Notes pour ce chant (facultatif)", "textarea", "", 1000);
    var actions = creer("div", "actions");
    actions.appendChild(bouton("Retirer ce chant", "bouton bouton-danger", function () {
      if (ligne.parentNode) ligne.parentNode.removeChild(ligne);
      lignesChantsProgramme = lignesChantsProgramme.filter(function (x) { return x.bloc !== ligne; });
    }));
    [chant, moment, tonalite, mode, notes, { bloc: actions }].forEach(function (x) { ligne.appendChild(x.bloc); });
    zoneLignesChants.appendChild(ligne);
    lignesChantsProgramme.push({ bloc: ligne, chant: chant, moment: moment, tonalite: tonalite, mode: mode, notes: notes });
    rafraichirOptionsChants();
  }

  function construireFormulaireProgramme() {
    formulaireProgramme = creer("form", "carte");
    formulaireProgramme.noValidate = true;
    formulaireProgramme.appendChild(creer("h3", null, "Préparer et valider un programme"));
    var type = selectChamp("Type de programme", [["culte", "Culte"], ["repetition", "Répétition"]], "culte");
    var d = champ("Date du programme", "date");
    var h = champ("Heure de début", "time");
    var t = champ("Titre (facultatif)", "text", "", 120);
    var n = champ("Notes (facultatif)", "textarea", "", 1500);
    [type, d, h, t, n].forEach(function (x) { formulaireProgramme.appendChild(x.bloc); });

    formulaireProgramme.appendChild(creer("h4", null, "Participants, Leads et instrumentistes"));
    formulaireProgramme.appendChild(creer("p", "aide", "Ajoutez une ligne par affectation. Une même personne peut avoir plusieurs rôles et assurer plusieurs moments comme Lead."));
    zoneLignesParticipants = creer("div");
    formulaireProgramme.appendChild(zoneLignesParticipants);
    formulaireProgramme.appendChild(bouton("+ Ajouter un participant ou un rôle", "bouton bouton-secondaire", ajouterLigneParticipant));
    ajouterLigneParticipant();

    formulaireProgramme.appendChild(creer("h4", null, "Chants du programme"));
    formulaireProgramme.appendChild(creer("p", "aide", "Ajoutez les chants, leur moment, leur tonalité et leur mode. Les Leads déjà affectés au même moment seront associés automatiquement."));
    zoneLignesChants = creer("div");
    formulaireProgramme.appendChild(zoneLignesChants);
    formulaireProgramme.appendChild(bouton("+ Ajouter un chant au programme", "bouton bouton-secondaire", ajouterLigneChant));

    var submit = creer("button", "bouton", "Valider le programme complet");
    submit.type = "submit";
    formulaireProgramme.appendChild(submit);
    formulaireProgramme.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!d.input.value || !h.input.value) {
        statut("La date et l'heure sont obligatoires.", true);
        return;
      }
      var participants = [];
      var signatures = {};
      for (var i = 0; i < lignesParticipantsProgramme.length; i++) {
        var ligne = lignesParticipantsProgramme[i];
        var memberId = ligne.membre.input.value;
        var roleValue = ligne.role.input.value;
        var momentValue = roleValue === "lead" ? ligne.moment.input.value : null;
        if (!memberId) {
          statut("Choisissez un membre pour chaque affectation ou retirez la ligne vide.", true);
          return;
        }
        var signature = memberId + "|" + roleValue + "|" + (momentValue || "");
        if (signatures[signature]) {
          statut("Une même affectation ne peut pas être ajoutée deux fois.", true);
          return;
        }
        signatures[signature] = true;
        participants.push({ member_id: memberId, role: roleValue, type_lead: momentValue });
      }
      if (type.input.value === "culte" && !participants.some(function (p) { return p.role === "lead"; })) {
        statut("Pour un culte, affectez au moins un Lead à un moment de prestation.", true);
        return;
      }
      var chantsProgramme = [];
      for (var j = 0; j < lignesChantsProgramme.length; j++) {
        var ligneChant = lignesChantsProgramme[j];
        if (!ligneChant.chant.input.value) {
          statut("Choisissez un chant pour chaque ligne ou retirez la ligne vide.", true);
          return;
        }
        var momentChant = ligneChant.moment.input.value;
        if (type.input.value === "culte" && !participants.some(function (p) {
          return p.role === "lead" && p.type_lead === momentChant;
        })) {
          statut("Aucun Lead n'est affecté au moment choisi pour l'un des chants.", true);
          return;
        }
        chantsProgramme.push({
          song_id: ligneChant.chant.input.value,
          type_prestation: momentChant,
          tonalite_utilisee: ligneChant.tonalite.input.value,
          mode_utilise: ligneChant.mode.input.value,
          notes: ligneChant.notes.input.value.trim()
        });
      }
      submit.disabled = true;
      SionApi.creerProgrammeCompletMusique({
        date: d.input.value,
        heure: h.input.value,
        type_programme: type.input.value,
        titre: t.input.value.trim(),
        notes: n.input.value.trim(),
        participants: participants,
        chants: chantsProgramme
      }).then(function () {
        formulaireProgramme.reset();
        zoneLignesParticipants.textContent = "";
        lignesParticipantsProgramme = [];
        ajouterLigneParticipant();
        zoneLignesChants.textContent = "";
        lignesChantsProgramme = [];
        statut("Programme complet validé avec ses participants et ses affectations.");
        chargerProgrammes();
      }).catch(function (err) {
        statut(SionApi.messageErreur(err), true);
      }).finally(function () { submit.disabled = false; });
    });
    return formulaireProgramme;
  }

  function chargerChants() {
    statut("Chargement du répertoire…");
    SionApi.listerChantsMusique().then(function (lignes) {
      chants = lignes || [];
      afficherChants();
      statut("");
    }).catch(function (e) {
      statut(SionApi.messageErreur(e), true);
    });
  }

  function afficherChants() {
    listeChants.textContent = "";
    if (!chants.length) {
      listeChants.appendChild(creer("p", "aide", "Le répertoire ne contient aucun chant actif."));
      return;
    }
    chants.forEach(function (chant) {
      var carte = creer("article", "carte");
      carte.appendChild(creer("h3", null, chant.titre));
      carte.appendChild(creer("p", "fonctions", "Tonalité : " + chant.tonalite + " · " + (chant.mode === "mineur" ? "Mineur" : "Majeur")));
      if (chant.informations) carte.appendChild(creer("p", "texte-long", chant.informations));
      if (!lectureSeule) {
        var actions = creer("div", "actions");
        actions.appendChild(bouton("Modifier", "bouton bouton-secondaire", function () {
          modifierChant(chant);
        }));
        actions.appendChild(bouton("Archiver", "bouton bouton-danger", function () {
          if (!window.confirm("Archiver « " + chant.titre + " » ? Le chant ne sera plus proposé dans le répertoire actif.")) return;
          SionApi.archiverChantMusique(chant.id).then(chargerChants).catch(function (e) {
            statut(SionApi.messageErreur(e), true);
          });
        }));
        carte.appendChild(actions);
      }
      listeChants.appendChild(carte);
    });
  }


  function chargerHistorique() {
    statut("Chargement de l'historique des chants…");
    SionApi.listerHistoriqueChantsMusique().then(function (lignes) {
      afficherHistorique(lignes || []);
      statut("");
    }).catch(function (e) {
      statut(SionApi.messageErreur(e), true);
    });
  }

  function afficherHistorique(lignes) {
    listeHistorique.textContent = "";
    if (!lignes.length) {
      listeHistorique.appendChild(creer("p", "aide", "Aucun chant n'a encore été programmé."));
      return;
    }
    lignes.forEach(function (ligne) {
      var carte = creer("article", "carte");
      carte.appendChild(creer("h3", null, ligne.titre_chant || "Chant"));
      var p = ligne.programme || {};
      carte.appendChild(creer("p", "fonctions", dateFr(p.date_programme, p.heure_debut)));
      var type = TYPES_LEAD.filter(function (x) { return x[0] === ligne.type_prestation; })[0];
      carte.appendChild(creer("p", "aide", (type ? type[1] : ligne.type_prestation) + " · " + ligne.tonalite_utilisee + " · " + (ligne.mode_utilise === "mineur" ? "Mineur" : "Majeur")));
      if (p.titre) carte.appendChild(creer("p", "aide", "Programme : " + p.titre));
      listeHistorique.appendChild(carte);
    });
  }

  function modifierChant(chant) {
    var titre = window.prompt("Titre du chant :", chant.titre);
    if (titre === null) return;
    titre = titre.trim();
    if (!titre) { statut("Le titre ne peut pas être vide.", true); return; }
    var tonalite = window.prompt("Tonalité (Do, Do dièse, Ré, Ré dièse, Mi, Fa, Fa dièse, Sol, Sol dièse, La, La dièse, Si) :", chant.tonalite);
    if (tonalite === null) return;
    if (TONALITES.indexOf(tonalite.trim()) === -1) {
      statut("Tonalité non reconnue. Utilisez une tonalité de la liste.", true);
      return;
    }
    var mode = window.prompt("Mode : majeur ou mineur", chant.mode);
    if (mode === null) return;
    mode = mode.trim().toLowerCase();
    if (mode !== "majeur" && mode !== "mineur") {
      statut("Le mode doit être « majeur » ou « mineur ».", true);
      return;
    }
    var infos = window.prompt("Informations, lien audio ou notes (facultatif) :", chant.informations || "");
    if (infos === null) return;
    SionApi.modifierChantMusique(chant.id, {
      titre: titre, tonalite: tonalite.trim(), mode: mode, informations: infos.trim()
    }).then(chargerChants).catch(function (e) { statut(SionApi.messageErreur(e), true); });
  }

  function construireFormulaireChant() {
    formulaireChant = creer("form", "carte");
    formulaireChant.noValidate = true;
    formulaireChant.appendChild(creer("h3", null, "Ajouter un chant au répertoire"));
    var t = champ("Titre du chant", "text", "", 200);
    var ton = selectChamp("Tonalité", TONALITES.map(function (x) { return [x, x]; }), "Do");
    var mode = selectChamp("Mode", [["majeur", "Majeur"], ["mineur", "Mineur"]], "majeur");
    var infos = champ("Lien audio / vidéo ou informations (facultatif)", "textarea", "", 1500);
    [t, ton, mode, infos].forEach(function (x) { formulaireChant.appendChild(x.bloc); });
    var submit = creer("button", "bouton", "Enregistrer le chant");
    submit.type = "submit";
    formulaireChant.appendChild(submit);
    formulaireChant.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!t.input.value.trim()) {
        statut("Le titre du chant est obligatoire.", true);
        return;
      }
      submit.disabled = true;
      SionApi.creerChantMusique({
        titre: t.input.value.trim(), tonalite: ton.input.value,
        mode: mode.input.value, informations: infos.input.value.trim()
      }).then(function () {
        formulaireChant.reset();
        statut("Chant ajouté au répertoire.");
        chargerChants();
      }).catch(function (err) {
        statut(SionApi.messageErreur(err), true);
      }).finally(function () { submit.disabled = false; });
    });
    return formulaireChant;
  }

  function choisirOnglet(nom) {
    ongletActif = nom;
    var boutons = panneau.querySelectorAll("[data-musique-onglet]");
    boutons.forEach(function (b) {
      var actif = b.getAttribute("data-musique-onglet") === nom;
      b.setAttribute("aria-pressed", actif ? "true" : "false");
    });
    zoneProgrammes.hidden = nom !== "programmes";
    zoneChants.hidden = nom !== "chants";
    zoneHistorique.hidden = nom !== "historique";
    zoneDetail.hidden = true;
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
    menu.appendChild(creer("span", null, "Programmes, participants et répertoire de chants"));
    menuItem.appendChild(menu);
    menuListe.appendChild(menuItem);

    panneau = creer("section", "carte");
    panneau.hidden = true;
    var retour = bouton("← Retour au menu Plus", "bouton-texte", function () {
      panneau.hidden = true;
      menuListe.hidden = false;
      statut("");
    });
    panneau.appendChild(retour);
    panneau.appendChild(creer("h2", null, "Espace du Groupe musical"));
    panneau.appendChild(creer("p", "aide", "Gestion des programmes et du répertoire musical. Les modifications sont réservées aux membres du Groupe musical."));
    message = creer("p", "message");
    message.setAttribute("role", "status");
    message.setAttribute("aria-live", "polite");
    message.hidden = true;
    panneau.appendChild(message);

    var nav = creer("div", "actions");
    var tabProgrammes = bouton("Programmes", "bouton bouton-secondaire", function () { choisirOnglet("programmes"); });
    tabProgrammes.setAttribute("data-musique-onglet", "programmes");
    var tabChants = bouton("Répertoire de chants", "bouton bouton-secondaire", function () { choisirOnglet("chants"); });
    tabChants.setAttribute("data-musique-onglet", "chants");
    var tabHistorique = bouton("Historique des chants", "bouton bouton-secondaire", function () { choisirOnglet("historique"); });
    tabHistorique.setAttribute("data-musique-onglet", "historique");
    nav.appendChild(tabProgrammes);
    nav.appendChild(tabChants);
    nav.appendChild(tabHistorique);
    panneau.appendChild(nav);

    contenuPanneau = creer("div");
    zoneProgrammes = creer("div");
    zoneDetail = creer("section", "carte");
    zoneDetail.hidden = true;
    zoneChants = creer("div");
    zoneChants.hidden = true;
    zoneHistorique = creer("div");
    zoneHistorique.hidden = true;
    listeProgrammes = creer("div");
    listeChants = creer("div");
    listeHistorique = creer("div");
    contenuPanneau.appendChild(zoneProgrammes);
    contenuPanneau.appendChild(zoneDetail);
    contenuPanneau.appendChild(zoneChants);
    contenuPanneau.appendChild(zoneHistorique);
    zoneProgrammes.appendChild(listeProgrammes);
    zoneChants.appendChild(listeChants);
    zoneHistorique.appendChild(creer("h3", null, "Historique des chants programmés"));
    zoneHistorique.appendChild(listeHistorique);
    panneau.appendChild(contenuPanneau);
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
      estMembreMusique = (fiche.departements || []).some(function (d) {
        return d.nom === "Groupe musical";
      });
      lectureSeule = estPasteur || !estMembreMusique;
      menuItem.hidden = !(estPasteur || estMembreMusique);
      if (formulaireProgramme) formulaireProgramme.hidden = lectureSeule;
      if (formulaireChant) formulaireChant.hidden = lectureSeule;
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
    construireFormulaireProgramme();
    construireFormulaireChant();
    zoneProgrammes.insertBefore(formulaireProgramme, listeProgrammes);
    zoneChants.insertBefore(formulaireChant, listeChants);
    formulaireProgramme.hidden = true;
    formulaireChant.hidden = true;

    SionApi.surChangementSession(function (event) {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "INITIAL_SESSION") {
        Promise.resolve().then(actualiserAcces);
      }
    });
    actualiserAcces();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialiser);
  } else {
    initialiser();
  }
})();