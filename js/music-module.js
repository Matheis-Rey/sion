(function () {
  "use strict";

  var menuItem, menuListe, panneau, message, zoneProgrammes, zoneChants, zoneHistorique, zoneBilan;
  var listeProgrammes, listeChants, listeHistorique, listeBilan, formulaireProgramme, formulaireChant, zoneDetail;
  var membres = [], programmes = [], chants = [], lignesLeads = [], lignesInstrumentistes = [];
  var zoneLeads, zoneInstrumentistes, programmeOuvert = null, membreConnecteId = null;
  var estPasteur = false, estMembreMusique = false, estResponsableMusique = false, estDelegueRepertoire = false, lectureSeule = true;
  var ongletActif = "";
  var navRubriques = null;
  var filtreProgrammesActif = "tous";
  var bilanLignes = [], bilanMembres = [], bilanDebut = "", bilanFin = "", bilanLeadId = "", bilanVue = "frequence";
  var programmeDeepLinkEnCours = false;
  var historiqueOngletsMusique = [], retourOngletMusiqueEnCours = false;
  var zonePresences, zoneDisponibilites, zoneCotisations, zoneComptabilite, boutonComptabilite, zoneGestionDelegations;
  var estOperateurPointage = false, estOperateurCotisation = false;

  var TONALITES = ["Do", "Do dièse", "Ré", "Ré dièse", "Mi", "Fa", "Fa dièse", "Sol", "Sol dièse", "La", "La dièse", "Si"];
  var MOMENTS = [
    ["pre_culte", "Prélude / Pré-culte"],
    ["louange", "Louange"],
    ["adoration", "Adoration"],
    ["offrande", "Offrande"]
  ];
  var ROLES_INSTRUMENTS = [
    ["batteur", "Batterie"], ["pianiste", "Piano"], ["guitariste_solo", "Guitare solo"],
    ["guitariste_rythmique", "Guitare rythmique"], ["bassiste", "Basse"],
    ["percussionniste", "Percussions"], ["clavier", "Clavier"],
    ["choriste", "Choriste"], ["violoniste", "Violon"],
    ["saxophoniste", "Saxophone"], ["trompettiste", "Trompette"],
    ["autre_instrumentiste", "Autre instrument"]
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

  function infoCreationProgramme(programme) {
    if (!programme || !programme.cree_le) return "Enregistrement : date indisponible";
    var date = new Date(programme.cree_le);
    var dateTexte = isNaN(date.getTime()) ? "date inconnue" : date.toLocaleString("fr-FR", {
      day: "2-digit", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit"
    });
    return "Enregistré par : " + nomMembre(programme.cree_par) + " · le " + dateTexte;
  }

  function infoModificationProgramme(programme) {
    if (!programme || !programme.modifie_par || !programme.modifie_le) return "";
    var date = new Date(programme.modifie_le);
    if (isNaN(date.getTime())) return "";
    return "Dernière modification par : " + nomMembre(programme.modifie_par) + " · le " +
      date.toLocaleString("fr-FR", {
        day: "2-digit", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit"
      });
  }

  function libelleMoment(code) {
    if (code === "sortie") return "Offrande";
    var m = MOMENTS.filter(function (x) { return x[0] === code; })[0];
    return m ? m[1] : code || "";
  }

  function libelleRole(role) {
    if (role === "lead") return "Lead";
    var r = ROLES_INSTRUMENTS.filter(function (x) { return x[0] === role; })[0];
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
      SionApi.listerChantsMusique()
    ]).then(function (r) {
      programmes = r[0] || [];
      membres = r[1] || [];
      chants = r[2] || [];
      chargerGestionDelegationsRepertoire();
      rafraichirOptionsParticipants();
      afficherProgrammes();
      statut("");
    }).catch(function (e) { statut(SionApi.messageErreur(e), true); });
  }

  function afficherProgrammes() {
    listeProgrammes.textContent = "";
    var aujourdHui = new Date().toISOString().slice(0, 10);
    var enCours = programmes.filter(function (p) {
      return p.statut !== "annule" && p.date_programme === aujourdHui;
    });
    var aVenir = programmes.filter(function (p) {
      return p.statut !== "annule" && p.date_programme > aujourdHui && enCours.indexOf(p) === -1;
    });
    var passes = programmes.filter(function (p) {
      return p.statut !== "annule" && p.date_programme < aujourdHui && enCours.indexOf(p) === -1;
    });
    function afficherGroupe(cle, titre, lignes, vide) {
      var section = creer("section", "musique-groupe-programmes");
      section.setAttribute("data-programme-groupe", cle);
      section.appendChild(creer("h3", null, titre));
      if (!lignes.length) section.appendChild(creer("p", "aide musique-etat-vide", vide));
      lignes.forEach(function (p) {
        var carte = creer("article", "carte musique-programme-carte");
        carte.appendChild(creer("h4", null, p.titre || (p.type_programme === "repetition" ? "Répétition" : "Culte")));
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
        section.appendChild(carte);
      });
      listeProgrammes.appendChild(section);
    }
    afficherGroupe("en-cours", "Programme en cours", enCours, "Aucun programme en cours.");
    afficherGroupe("a-venir", "Programme à venir", aVenir, "Aucun programme à venir.");
    afficherGroupe("passes", "Historique des programmes", passes, "Aucun programme passé.");
    appliquerFiltreProgrammes();
  }

  function appliquerFiltreProgrammes() {
    if (!listeProgrammes) return;
    Array.prototype.forEach.call(listeProgrammes.querySelectorAll(".musique-groupe-programmes"), function (groupe) {
      groupe.hidden = filtreProgrammesActif !== "tous" &&
        groupe.getAttribute("data-programme-groupe") !== filtreProgrammesActif;
    });
    // Le formulaire de création reste uniquement dans la vue globale « Tout ».
    // Les filtres À venir et Historique présentent exclusivement leurs résultats ou leur état vide.
    if (formulaireProgramme) formulaireProgramme.hidden = filtreProgrammesActif !== "tous" || lectureSeule;
  }

  function afficherGestionDelegationsRepertoire(parent, autorisations) {
    if (!estResponsableMusique) return;
    var section = creer("section", "carte");
    section.appendChild(creer("h4", null, "Personnes autorisées à préparer les répertoires"));
    section.appendChild(creer("p", "aide", "La responsable peut déléguer la préparation et la validation des répertoires à un membre actif du Groupe musical. Chaque action reste enregistrée au nom de son auteur."));
    var dejaAutorises = (autorisations || []).map(function (x) { return x.member_id; });
    var disponibles = membres.filter(function (m) { return dejaAutorises.indexOf(m.id) === -1; });
    if (disponibles.length) {
      var choix = selectChamp("Ajouter une personne autorisée", disponibles.map(function (m) {
        return [m.id, [m.prenom,m.nom].filter(Boolean).join(" ")];
      }), disponibles[0].id);
      var accorder = bouton("Autoriser cette personne", "bouton", function () {
        if (!choix.input.value) return;
        accorder.disabled = true;
        SionApi.accorderAutorisationRepertoireMusique(choix.input.value)
          .then(function () { chargerGestionDelegationsRepertoire(); statut("Autorisation accordée."); })
          .catch(function (err) { statut(SionApi.messageErreur(err), true); accorder.disabled = false; });
      });
      section.appendChild(choix.bloc);
      section.appendChild(accorder);
    } else {
      section.appendChild(creer("p", "aide", "Tous les membres actifs du Groupe musical sont déjà autorisés ou aucun autre membre n'est disponible."));
    }
    if (autorisations && autorisations.length) {
      autorisations.forEach(function (a) {
        var ligne = creer("div", "actions");
        ligne.appendChild(creer("span", "aide", a.member_name || nomMembre(a.member_id)));
        ligne.appendChild(bouton("Retirer", "bouton bouton-danger", function () {
          if (!window.confirm("Retirer l'autorisation de " + (a.member_name || "ce membre") + " ?")) return;
          SionApi.retirerAutorisationRepertoireMusique(a.member_id)
            .then(function () { chargerGestionDelegationsRepertoire(); statut("Autorisation retirée."); })
            .catch(function (err) { statut(SionApi.messageErreur(err), true); });
        }));
        section.appendChild(ligne);
      });
    } else {
      section.appendChild(creer("p", "aide", "Aucune délégation active."));
    }
    parent.appendChild(section);
  }

  function chargerGestionDelegationsRepertoire() {
    if (!zoneGestionDelegations) return;
    zoneGestionDelegations.textContent = "";
    if (!estResponsableMusique) return;
    SionApi.listerAutorisationsRepertoireMusique().then(function (autorisations) {
      zoneGestionDelegations.textContent = "";
      afficherGestionDelegationsRepertoire(zoneGestionDelegations, autorisations || []);
    }).catch(function (err) {
      statut(SionApi.messageErreur(err), true);
    });
  }

  function afficherDetailProgramme(p, messageApres) {
    programmeOuvert = p;
    zoneDetail.textContent = "";
    zoneDetail.hidden = false;
    zoneDetail.appendChild(creer("h3", null, "Programme — " + (p.titre || dateFr(p.date_programme, p.heure_debut))));
    zoneDetail.appendChild(creer("p", "fonctions", dateFr(p.date_programme, p.heure_debut)));
    zoneDetail.appendChild(creer("p", "aide", infoCreationProgramme(p)));
    var modificationDetail = infoModificationProgramme(p);
    if (modificationDetail) zoneDetail.appendChild(creer("p", "aide", modificationDetail));
    zoneDetail.appendChild(creer("p", "aide", p.type_programme === "repetition" ? "Répétition" : "Culte"));
    statut("Chargement de l'équipe et du répertoire…");

    Promise.all([
      SionApi.listerParticipantsMusique(p.id),
      SionApi.listerOccurrencesMusique(p.id),
      SionApi.peutPreparerRepertoireMusique(p.id),
      SionApi.listerChantsMusique(),
      SionApi.listerValidationsMomentsMusique(p.id),
      SionApi.estDelegueRepertoireMusique()
    ]).then(function (r) {
      var participants = r[0] || [];
      var occurrences = r[1] || [];
      var peutPreparer = !!r[2];
      chants = r[3] || [];
      var validations = r[4] || [];
      estDelegueRepertoire = !!r[5];

      var equipe = creer("section", "carte");
      equipe.appendChild(creer("h4", null, "Leads et instrumentistes"));
      if (!participants.length) equipe.appendChild(creer("p", "aide", "Aucun participant."));
      participants.forEach(function (part) {
        var personne = part.membre;
        var nom = personne ? [personne.prenom, personne.nom].filter(Boolean).join(" ") : nomMembre(part.member_id);
        var detail = part.role === "lead" ? "Lead · " + libelleMoment(part.type_lead) : libelleRole(part.role);
        equipe.appendChild(creer("p", "aide", nom + " — " + detail));
      });
      zoneDetail.appendChild(equipe);


      var repertoire = creer("section", "carte");
      repertoire.appendChild(creer("h4", null, "Répertoire des chants"));
      // Les membres du Groupe musical voient immédiatement chaque moment validé.
      // Les règles RLS masquent les chants des moments qui ne sont pas encore validés.
      afficherListeOccurrences(repertoire, occurrences, peutPreparer, p, participants, validations);

      if (peutPreparer && p.repertoire_statut !== "valide") {
        repertoire.appendChild(construireFormulaireAjoutChant(p, participants));
      } else if (p.repertoire_statut === "valide") {
        repertoire.appendChild(creer("p", "aide", "Répertoire validé · " +
          (p.repertoire_valide_le ? new Date(p.repertoire_valide_le).toLocaleString("fr-FR") : "")));
      }
      zoneDetail.appendChild(repertoire);
      statut(messageApres || "");
    }).catch(function (e) { statut(SionApi.messageErreur(e), true); });
  }

  function afficherListeOccurrences(parent, occurrences, peutPreparer, programme, participants, validations) {
    var leads = (participants || []).filter(function (x) { return x.role === "lead"; });
    if (!leads.length) {
      parent.appendChild(creer("p", "aide", "Aucun Lead n'est affecté à ce programme."));
      return;
    }

    leads.forEach(function (lead) {
      var groupe = creer("section", "carte");
      var nomLead = lead.membre
        ? [lead.membre.prenom, lead.membre.nom].filter(Boolean).join(" ")
        : nomMembre(lead.member_id);
      groupe.appendChild(creer("h4", null, libelleMoment(lead.type_lead) + " — Lead : " + nomLead));

      var chantsLead = occurrences.filter(function (occ) {
        return occ.type_prestation === lead.type_lead &&
          (occ.responsables || []).some(function (r) { return r.participant_id === lead.id; });
      });

      if (!chantsLead.length) {
        groupe.appendChild(creer("p", "aide", peutPreparer
          ? "Aucun chant attribué à ce Lead pour le moment."
          : "Répertoire en attente de validation par le Lead."));
      }

      chantsLead.forEach(function (occ, i) {
        var carte = creer("article", "carte");
        carte.appendChild(creer("strong", null, (i + 1) + ". " +
          (occ.titre_utilise || (occ.chant && occ.chant.titre) || "Chant")));
        carte.appendChild(creer("p", "fonctions",
          (occ.tonalite_utilisee || "Tonalité à compléter") + " · " +
          (occ.mode_utilise === "mineur" ? "Mineur" : "Majeur")));
        if (occ.notes) carte.appendChild(creer("p", "aide", occ.notes));
        if (occ.ajouteur_nom || occ.ajoute_le) carte.appendChild(creer("p", "aide", "Ajouté par : " + (occ.ajouteur_nom || "Auteur non renseigné") + (occ.ajoute_le ? " · le " + new Date(occ.ajoute_le).toLocaleString("fr-FR") : "")));
        if (occ.modificateur_nom || occ.modifie_le) carte.appendChild(creer("p", "aide", "Modifié par : " + (occ.modificateur_nom || "Auteur non renseigné") + (occ.modifie_le ? " · le " + new Date(occ.modifie_le).toLocaleString("fr-FR") : "")));
        var lien = occ.lien_utilise || (occ.chant && occ.chant.lien_externe);
        if (lien) {
          var a = creer("a", "lien-musique", "Ouvrir le lien du chant");
          a.href = lien;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          carte.appendChild(a);
        }
        if (peutPreparer) {
          var edition = creer("form", "actions");
          edition.hidden = true;
          var tonalite = selectChamp("Tonalité", [["", "À définir plus tard"]].concat(
            TONALITES.map(function (x) { return [x,x]; })
          ), occ.tonalite_utilisee || "");
          var enregistrer = creer("button", "bouton", "Enregistrer la tonalité");
          enregistrer.type = "submit";
          var modifier = bouton("Modifier la tonalité", "bouton bouton-secondaire", function () {
            edition.hidden = !edition.hidden;
          });
          edition.appendChild(tonalite.bloc);
          edition.appendChild(enregistrer);
          edition.addEventListener("submit", function (e) {
            e.preventDefault();
            enregistrer.disabled = true;
            SionApi.modifierTonaliteOccurrenceMusique(occ.id, tonalite.input.value)
              .then(function () { afficherDetailProgramme(programme); })
              .catch(function (err) {
                statut(SionApi.messageErreur(err), true);
                enregistrer.disabled = false;
              });
          });
          carte.appendChild(modifier);
          carte.appendChild(edition);
        }
        groupe.appendChild(carte);
      });
      var validationMoment = (validations || []).filter(function (v) {
        return v.type_moment === lead.type_lead;
      })[0];
      if (validationMoment) {
        var validateur = validationMoment.validateur ? [validationMoment.validateur.prenom, validationMoment.validateur.nom].filter(Boolean).join(" ") : nomMembre(validationMoment.validated_by);
        var dateValidation = validationMoment.validated_at ? new Date(validationMoment.validated_at).toLocaleString("fr-FR") : "";
        groupe.appendChild(creer("p", "message ok", "Répertoire de ce moment validé par " + validateur + (dateValidation ? " · le " + dateValidation : "") + "."));
      } else if (
        peutPreparer &&
        programme.repertoire_statut !== "valide" &&
        chantsLead.length > 0 &&
        (estResponsableMusique || estDelegueRepertoire || lead.member_id === membreConnecteId)
      ) {
        var validerMoment = bouton("Valider le répertoire de " + libelleMoment(lead.type_lead), "bouton", function () {
          if (!window.confirm("Confirmer que le répertoire de " + libelleMoment(lead.type_lead) + " est terminé ?")) return;
          validerMoment.disabled = true;
          SionApi.validerMomentRepertoireMusique(programme.id, lead.type_lead)
            .then(function (complet) {
              return SionApi.listerProgrammesMusique().then(function (lignes) {
                programmes = lignes || [];
                var programmeMaj = programmes.filter(function (x) { return x.id === programme.id; })[0] || programme;
                afficherProgrammes();
                afficherDetailProgramme(programmeMaj, complet
                  ? "Tous les moments sont validés : le répertoire complet est disponible pour le groupe."
                  : "Moment validé. Le groupe musical a été notifié et le programme est mis à jour.");
              });
            })
            .catch(function (err) {
              statut(SionApi.messageErreur(err), true);
              validerMoment.disabled = false;
            });
        });
        groupe.appendChild(validerMoment);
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
      var participants = [], signatures = {}, momentsAffectes = {};
      for (var i = 0; i < lignesLeads.length; i++) {
        var l = lignesLeads[i], id = l.membre.input.value, moment = l.moment.input.value;
        if (!id) continue;
        if (momentsAffectes[moment]) {
          statut("Un seul Lead peut être affecté à chaque moment du programme.", true);
          return;
        }
        momentsAffectes[moment] = true;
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
        statut("Programme créé. Les Leads concernés ont été notifiés.");
        chargerProgrammes();
      }).catch(function (err) {
        statut(SionApi.messageErreur(err), true);
      }).finally(function () { submit.disabled = false; });
    });
    ajouterLigneLead();
    return formulaireProgramme;
  }

  function chargerChants() {
    statut("Chargement du recueil…");
    SionApi.listerRecueilChantsMusique().then(function (lignes) {
      afficherChants(lignes || []);
      statut("");
    }).catch(function (e) { statut(SionApi.messageErreur(e), true); });
  }

  function afficherChants(lignes) {
    listeChants.textContent = "";
    var groupes = MOMENTS.map(function (moment) {
      return { id: moment[0], titre: moment[1], chants: (lignes || []).filter(function (l) {
        return l.type_prestation === moment[0];
      }) };
    });
    var total = groupes.reduce(function (n, g) { return n + g.chants.length; }, 0);
    if (!total) {
      listeChants.appendChild(creer("p", "aide", "Les chants ajoutés aux programmes apparaîtront ici, classés par moment du culte."));
      return;
    }
    groupes.forEach(function (g) {
      var section = creer("section", "musique-recueil-groupe");
      section.appendChild(creer("h3", null, g.titre));
      if (!g.chants.length) section.appendChild(creer("p", "aide", "Aucun chant pour ce moment."));
      g.chants.sort(function (a, b) {
        var da = a.programme && a.programme.date_programme || "";
        var db = b.programme && b.programme.date_programme || "";
        return db.localeCompare(da) || (a.ordre || 0) - (b.ordre || 0);
      }).forEach(function (chant) {
        var carte = creer("article", "carte musique-recueil-carte");
        carte.appendChild(creer("strong", null, chant.titre_chant));
        carte.appendChild(creer("p", "fonctions", "Tonalité : " + (chant.tonalite_utilisee || "À définir")));
        if (chant.programme && chant.programme.date_programme) {
          carte.appendChild(creer("p", "aide", "Date : " + dateFr(chant.programme.date_programme, null)));
        }
        section.appendChild(carte);
      });
      listeChants.appendChild(section);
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
      if (!lignes.length) listeHistorique.appendChild(creer("p", "aide", "Aucun chant utilisé dans un programme validé."));
      lignes.forEach(function (l) {
        var carte = creer("article", "carte musique-historique-carte");
        carte.appendChild(creer("strong", null, l.titre_chant));
        carte.appendChild(creer("p", "fonctions", (l.tonalite_utilisee || "Tonalité à compléter") +
          (l.mode_utilise === "mineur" ? " · Mineur" : " · Majeur")));
        if (l.programme) carte.appendChild(creer("p", "aide", dateFr(l.programme.date_programme, l.programme.heure_debut)));
        (l.responsables || []).forEach(function (nom) { carte.appendChild(creer("p", "aide", "Lead : " + nom)); });
        if (l.lien_externe) {
          var a = creer("a", "lien-musique", "Ouvrir le lien du chant");
          a.href = l.lien_externe; a.target = "_blank"; a.rel = "noopener noreferrer";
          carte.appendChild(a);
        }
        if (!lectureSeule) {
          var ouvrirAttribution = bouton("Attribuer", "bouton bouton-secondaire", function () {
            if (carte.querySelector(".musique-attribution-form")) return;
            ouvrirAttribution.disabled = true;
            var form = creer("form", "musique-attribution-form");
            form.appendChild(creer("h4", null, "Réutiliser ce chant dans un programme"));
            var programme = selectChamp("Programme à préparer", [["", "Chargement des programmes…"]], "");
            var membre = selectChamp("Attribuer à", [["", "Choisir un membre"]], "");
            var tonalite = selectChamp("Tonalité", [["", "À définir plus tard"]].concat(TONALITES.map(function (x) { return [x,x]; })), l.tonalite_utilisee || "");
            [programme, membre, tonalite].forEach(function (x) { form.appendChild(x.bloc); });
            var aide = creer("p", "aide", "Choisissez un programme encore en préparation, puis le Lead et le moment correspondant.");
            form.appendChild(aide);
            var confirmer = creer("button", "bouton", "Ajouter au programme");
            confirmer.type = "submit";
            confirmer.disabled = true;
            var annuler = bouton("Fermer", "bouton bouton-texte", function () { form.remove(); ouvrirAttribution.disabled = false; });
            form.appendChild(confirmer);
            form.appendChild(annuler);
            carte.appendChild(form);
            SionApi.listerProgrammesMusique().then(function (programmesDisponibles) {
              var cibles = (programmesDisponibles || []).filter(function (p) {
                return p.statut === "valide" && p.repertoire_statut !== "valide" && p.statut !== "annule";
              });
              programme.input.textContent = "";
              programme.input.appendChild(new Option(cibles.length ? "Choisir un programme" : "Aucun programme à préparer", ""));
              cibles.forEach(function (p) {
                programme.input.appendChild(new Option((p.titre || (p.type_programme === "repetition" ? "Répétition" : "Culte")) +
                  " — " + dateFr(p.date_programme, p.heure_debut), p.id));
              });
              function chargerLeads() {
                membre.input.textContent = "";
                membre.input.appendChild(new Option("Choisir un membre", ""));
                var cible = cibles.filter(function (p) { return p.id === programme.input.value; })[0];
                if (!cible) return Promise.resolve([]);
                return SionApi.listerParticipantsMusique(cible.id).then(function (parts) {
                  var leads = (parts || []).filter(function (p) { return p.role === "lead"; });
                  leads.forEach(function (p) {
                    var nom = p.member_id === membreConnecteId ? "Moi" :
                      (p.membre ? [p.membre.prenom, p.membre.nom].filter(Boolean).join(" ") : nomMembre(p.member_id));
                    membre.input.appendChild(new Option(nom + " — " + libelleMoment(p.type_lead), p.id));
                  });
                  if (!leads.length) aide.textContent = "Aucun Lead n'est affecté à ce programme.";
                  form._leads = leads;
                  return leads;
                });
              }
              programme.input.addEventListener("change", function () {
                chargerLeads().then(function (leads) { confirmer.disabled = !leads.length; })
                  .catch(function (err) { statut(SionApi.messageErreur(err), true); confirmer.disabled = true; });
              });
              if (!cibles.length) aide.textContent = "Créez d'abord un programme, puis vous pourrez y attribuer ce chant.";
              ouvrirAttribution.disabled = false;
              form.addEventListener("submit", function (e) {
                e.preventDefault();
                var participantId = membre.input.value;
                var participant = form._leads && form._leads.filter(function (p) { return p.id === participantId; })[0];
                if (!programme.input.value || !participant) {
                  statut("Choisissez un programme et un Lead.", true); return;
                }
                confirmer.disabled = true;
                SionApi.ajouterChantRepertoireMusique({
                  programme_id: programme.input.value,
                  song_id: l.song_id,
                  titre: null,
                  lien: l.lien_externe || null,
                  tonalite: tonalite.input.value,
                  mode: l.mode_utilise || "majeur",
                  type_prestation: participant.type_lead,
                  participant_id: participant.id,
                  notes: null
                }).then(function () {
                  statut("Chant attribué au programme.");
                  form.remove();
                  choisirOnglet("programmes");
                  var cible = cibles.filter(function (p) { return p.id === programme.input.value; })[0];
                  if (cible) afficherDetailProgramme(cible);
                }).catch(function (err) {
                  statut(SionApi.messageErreur(err), true);
                  confirmer.disabled = false;
                });
              });
            }).catch(function (err) {
              aide.textContent = SionApi.messageErreur(err);
              ouvrirAttribution.disabled = false;
            });
          });
          carte.appendChild(ouvrirAttribution);
        }
        listeHistorique.appendChild(carte);
      });
      var recherche = zoneHistorique.querySelector('input[type="search"]');
      if (recherche && recherche.value.trim()) {
        var terme = recherche.value.trim().toLocaleLowerCase("fr");
        Array.prototype.forEach.call(listeHistorique.children, function (carte) {
          carte.hidden = !carte.textContent.toLocaleLowerCase("fr").includes(terme);
        });
      }
      statut("");
    }).catch(function (e) { statut(SionApi.messageErreur(e), true); });
  }

  function dateLocaleISO(date) {
    var annee = date.getFullYear();
    var mois = String(date.getMonth() + 1).padStart(2, "0");
    var jour = String(date.getDate()).padStart(2, "0");
    return annee + "-" + mois + "-" + jour;
  }

  function dateDebutPeriode(mois) {
    var maintenant = new Date();
    if (mois === 1) return new Date(maintenant.getFullYear(), maintenant.getMonth(), 1);
    var debut = new Date(maintenant);
    var jour = debut.getDate();
    debut.setDate(1);
    debut.setMonth(debut.getMonth() - mois);
    var dernierJour = new Date(debut.getFullYear(), debut.getMonth() + 1, 0).getDate();
    debut.setDate(Math.min(jour, dernierJour));
    return debut;
  }

  function appliquerPeriodeBilan(mois) {
    bilanDebut = dateLocaleISO(dateDebutPeriode(mois));
    bilanFin = dateLocaleISO(new Date());
    var champsDates = zoneBilan.querySelectorAll('input[type="date"]');
    if (champsDates[0]) champsDates[0].value = bilanDebut;
    if (champsDates[1]) champsDates[1].value = bilanFin;
    afficherBilan();
  }

  function afficherBilan() {
    if (!listeBilan) return;
    listeBilan.textContent = "";
    var debut = bilanDebut || dateLocaleISO(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
    var fin = bilanFin || dateLocaleISO(new Date());
    var lignes = bilanLignes.filter(function (ligne) {
      return ligne.date_programme && ligne.date_programme >= debut && ligne.date_programme <= fin;
    });
    var selection = bilanLeadId;
    var parLead = {};
    lignes.forEach(function (ligne) {
      (ligne.leads || []).forEach(function (lead) {
        if (selection && lead.member_id !== selection) return;
        var moment = lead.type_lead || ligne.type_prestation;
        if (["pre_culte","louange","adoration","offrande"].indexOf(moment) === -1) return;
        if (!parLead[lead.member_id]) parLead[lead.member_id] = { id: lead.member_id, nom: lead.nom, moments: {}, programmes: {}, tonalites: {} };
        var stats = parLead[lead.member_id];
        var cleProgramme = ligne.programme_id + "|" + moment;
        stats.programmes[cleProgramme] = { moment: moment };
        var tonalite = (ligne.tonalite_utilisee || "Non renseignée").trim();
        var mode = ligne.mode_utilise || "majeur";
        var cleTonalite = tonalite + "|" + mode;
        stats.tonalites[cleTonalite] = (stats.tonalites[cleTonalite] || 0) + 1;
      });
    });
    var momentOrdre = [["pre_culte","Prélude / Pré-culte"],["louange","Louange"],["adoration","Adoration"],["offrande","Offrande"]];
    Object.keys(parLead).forEach(function (id) {
      var stats = parLead[id];
      Object.keys(stats.programmes).forEach(function (cle) {
        var moment = stats.programmes[cle].moment;
        stats.moments[moment] = (stats.moments[moment] || 0) + 1;
      });
    });
    var totalApparitions = 0;
    var totalChants = 0;
    Object.keys(parLead).forEach(function (id) {
      totalApparitions += Object.keys(parLead[id].programmes).length;
      Object.keys(parLead[id].tonalites).forEach(function (cle) { totalChants += parLead[id].tonalites[cle]; });
    });
    var resume = creer("div", "musique-bilan-resume");
    resume.appendChild(creer("strong", null, bilanLeadId ? "Bilan du Lead sélectionné" : "Bilan de tous les Leads"));
    resume.appendChild(creer("p", "aide", totalApparitions + " prestation(s) leadée(s) · " + totalChants + " chant(s) attribué(s)"));
    listeBilan.appendChild(resume);
    if (!Object.keys(parLead).length) {
      listeBilan.appendChild(creer("p", "aide", "Aucune donnée validée pour ce Lead et cette période."));
      return;
    }
    if (bilanVue === "frequence") {
      Object.keys(parLead).sort(function (a,b) { return parLead[a].nom.localeCompare(parLead[b].nom,"fr"); }).forEach(function (id) {
        var stats = parLead[id];
        var carte = creer("article", "carte musique-bilan-carte");
        carte.appendChild(creer("h4", null, stats.nom));
        momentOrdre.forEach(function (moment) {
          var nombre = stats.moments[moment[0]] || 0;
          var ligne = creer("div", "musique-bilan-ligne");
          ligne.appendChild(creer("span", null, moment[1]));
          ligne.appendChild(creer("strong", null, String(nombre) + " fois"));
          carte.appendChild(ligne);
        });
        var total = Object.keys(stats.programmes).length;
        carte.appendChild(creer("p", "fonctions", "Total : " + total + " prestation(s) leadée(s)"));
        listeBilan.appendChild(carte);
      });
    } else {
      Object.keys(parLead).sort(function (a,b) { return parLead[a].nom.localeCompare(parLead[b].nom,"fr"); }).forEach(function (id) {
        var stats = parLead[id];
        var carte = creer("article", "carte musique-bilan-carte");
        carte.appendChild(creer("h4", null, stats.nom));
        var cles = Object.keys(stats.tonalites).sort(function (a,b) { return stats.tonalites[b] - stats.tonalites[a]; });
        if (!cles.length) carte.appendChild(creer("p", "aide", "Aucune tonalité enregistrée."));
        cles.forEach(function (cle) {
          var morceaux = cle.split("|");
          var ligne = creer("div", "musique-bilan-ligne");
          ligne.appendChild(creer("span", null, morceaux[0] + (morceaux[0] === "Non renseignée" ? "" : " · " + (morceaux[1] === "mineur" ? "Mineur" : "Majeur"))));
          ligne.appendChild(creer("strong", null, stats.tonalites[cle] + " chant(s)"));
          carte.appendChild(ligne);
        });
      listeBilan.appendChild(carte);
      });
    }
  }

  function chargerBilan() {
    statut("Chargement du bilan musical…");
    Promise.all([SionApi.listerMembresMusique(), SionApi.listerBilanLeadsMusique()])
      .then(function (resultats) {
        bilanMembres = resultats[0] || [];
        bilanLignes = resultats[1] || [];
        var selectLead = zoneBilan.querySelector("[data-bilan-lead]");
        if (selectLead) {
          var valeur = selectLead.value || bilanLeadId;
          selectLead.textContent = "";
          var tous = document.createElement("option");
          tous.value = "";
          tous.textContent = "Tous les Leads";
          selectLead.appendChild(tous);
          bilanMembres.forEach(function (m) {
            var option = document.createElement("option");
            option.value = m.id;
            option.textContent = [m.prenom, m.nom].filter(Boolean).join(" ");
            selectLead.appendChild(option);
          });
          selectLead.value = valeur;
        }
        afficherBilan();
        statut("");
      }).catch(function (e) { statut(SionApi.messageErreur(e), true); });
  }

  function construireBilan() {
    zoneBilan = creer("div");
    zoneBilan.hidden = true;
    zoneBilan.appendChild(creer("h3", null, "Bilan musical"));
    zoneBilan.appendChild(creer("p", "aide", "Analyse basée sur les répertoires validés et les tonalités enregistrées."));
    var filtres = creer("section", "carte musique-bilan-filtres");
    var selectLead = selectChamp("Lead", [["","Tous les Leads"]], "");
    selectLead.input.setAttribute("data-bilan-lead", "true");
    selectLead.input.addEventListener("change", function () { bilanLeadId = selectLead.input.value; afficherBilan(); });
    filtres.appendChild(selectLead.bloc);
    var raccourcis = creer("div", "musique-bilan-periodes");
    [["1","Mois en cours"],["2","2 mois"],["3","3 mois"],["6","6 mois"],["12","12 mois"]].forEach(function (x) {
      raccourcis.appendChild(bouton(x[1], "musique-sous-navigation-item", function () {
        appliquerPeriodeBilan(Number(x[0]));
        raccourcis.querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", b === this ? "true" : "false"); }, this);
      }));
    });
    filtres.appendChild(raccourcis);
    var dates = creer("div", "musique-bilan-dates");
    var debut = champ("Du", "date", "", 10);
    var fin = champ("Au", "date", "", 10);
    debut.input.setAttribute("aria-label", "Date de début du bilan");
    fin.input.setAttribute("aria-label", "Date de fin du bilan");
    debut.input.value = bilanDebut;
    fin.input.value = bilanFin;
    debut.input.addEventListener("change", function () {
      bilanDebut = debut.input.value;
      if (bilanFin && bilanDebut > bilanFin) { bilanFin = bilanDebut; fin.input.value = bilanFin; }
      afficherBilan();
    });
    fin.input.addEventListener("change", function () {
      bilanFin = fin.input.value;
      if (bilanDebut && bilanFin < bilanDebut) { bilanDebut = bilanFin; debut.input.value = bilanDebut; }
      afficherBilan();
    });
    dates.appendChild(debut.bloc); dates.appendChild(fin.bloc);
    filtres.appendChild(dates);
    zoneBilan.appendChild(filtres);
    var sousNav = creer("div", "musique-sous-navigation");
    [["frequence","Fréquence des Leads"],["tonalites","Tonalités"]].forEach(function (x) {
      var b = bouton(x[1], "musique-sous-navigation-item", function () {
        bilanVue = x[0];
        sousNav.querySelectorAll("button").forEach(function (btn) { btn.setAttribute("aria-pressed", btn === b ? "true" : "false"); });
        afficherBilan();
      });
      b.setAttribute("aria-pressed", x[0] === bilanVue ? "true" : "false");
      sousNav.appendChild(b);
    });
    zoneBilan.appendChild(sousNav);
    listeBilan = creer("div");
    zoneBilan.appendChild(listeBilan);
    bilanDebut = dateLocaleISO(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
    bilanFin = dateLocaleISO(new Date());
    debut.input.value = bilanDebut; fin.input.value = bilanFin;
    return zoneBilan;
  }


  function libelleStatutPointage(s) {
    return s === "present" ? "Présent" : s === "retard" ? "En retard" : s === "absent" ? "Absent" : "Non pointé";
  }

  function chargerPresences() {
    zonePresences.textContent = "";
    zonePresences.appendChild(creer("h3", null, "Présences du groupe musical"));
    zonePresences.appendChild(creer("p", "aide", "Le pointage concerne les membres actifs du Groupe musical. Le statut En retard ne peut être enregistré qu’après l’heure de début du programme."));
    var blocChoix = creer("div", "champ-musique");
    var label = creer("label", null, "Programme");
    var select = document.createElement("select");
    select.appendChild(new Option("Choisir un programme", ""));
    programmes.filter(function (p) { return p.statut !== "annule"; }).forEach(function (p) {
      select.appendChild(new Option((p.titre || (p.type_programme === "repetition" ? "Répétition" : "Culte")) +
        " — " + dateFr(p.date_programme, p.heure_debut), p.id));
    });
    blocChoix.appendChild(label); blocChoix.appendChild(select);
    zonePresences.appendChild(blocChoix);
    var roster = creer("div");
    zonePresences.appendChild(roster);
    var historique = creer("section", "carte");
    zonePresences.appendChild(historique);
    var panneauAutorisations = creer("section", "carte");
    if (estResponsableMusique) zonePresences.appendChild(panneauAutorisations);

    function chargerPourProgramme() {
      roster.textContent = "";
      historique.textContent = "";
      var p = programmes.filter(function (x) { return x.id === select.value; })[0];
      if (!p) return;
      roster.appendChild(creer("p", "aide", "Début prévu : " + dateFr(p.date_programme, p.heure_debut)));
      var lignesPointage = [], evenementsPointage = [];
      Promise.all([
        SionApi.listerPointagesMusique(p.id),
        SionApi.listerHistoriquePointagesMusique(p.id)
      ]).then(function (r) {
        lignesPointage = r[0] || [];
        evenementsPointage = r[1] || [];
        if (!membres.length) {
          return SionApi.listerMembresMusique().then(function (l) { membres = l || []; });
        }
      }).then(function () {
        var parMembre = {};
        lignesPointage.forEach(function (x) { parMembre[x.member_id] = x; });
        roster.textContent = "";
        membres.forEach(function (m) {
          var ligne = creer("article", "carte musique-presence-ligne");
          var nom = [m.prenom, m.nom].filter(Boolean).join(" ");
          ligne.appendChild(creer("strong", null, nom));
          var point = parMembre[m.id];
          var etat = creer("p", "aide", "Statut : " + libelleStatutPointage(point && point.status));
          ligne.appendChild(etat);
          if (point && point.updated_at) {
            ligne.appendChild(creer("p", "aide", "Dernière mise à jour : " + new Date(point.updated_at).toLocaleString("fr-FR", { timeZone: "Africa/Abidjan" })));
          }
          if (point && point.status) ligne.classList.add("musique-presence-" + point.status);
          if (estOperateurPointage) {
            var actionsPointage = creer("div", "musique-pointage-actions");
            var debutProgramme = new Date(p.date_programme + "T" + (p.heure_debut || "00:00:00"));
            var retardAutorise = !isNaN(debutProgramme.getTime()) && Date.now() > debutProgramme.getTime();
            [
              ["present", "Présent", "pointage-present"],
              ["retard", "En retard", "pointage-retard"],
              ["absent", "Absent", "pointage-absent"]
            ].forEach(function (option) {
              var dejaChoisi = !!point && point.status === option[0];
              var action = bouton(option[1], "bouton pointage-action " + option[2] +
                (dejaChoisi ? " pointage-selectionne" : ""), function () {
                actionsPointage.querySelectorAll("button").forEach(function (b) { b.disabled = true; });
                SionApi.enregistrerPointageMusique(p.id, m.id, option[0])
                  .then(function () {
                    statut("Pointage de " + nom + " enregistré : " + option[1] + ". L’opération est conservée dans l’historique.");
                    chargerPourProgramme();
                  })
                  .catch(function (e) {
                    statut(SionApi.messageErreur(e), true);
                    actionsPointage.querySelectorAll("button").forEach(function (b) { b.disabled = false; });
                  });
              });
              action.setAttribute("aria-pressed", dejaChoisi ? "true" : "false");
              if (option[0] === "retard" && !retardAutorise) {
                action.disabled = true;
                action.title = "Le retard ne peut être enregistré qu’après l’heure de début du programme.";
              }
              actionsPointage.appendChild(action);
            });
            ligne.appendChild(actionsPointage);
          }
          roster.appendChild(ligne);
        });
        historique.appendChild(creer("h4", null, "Historique des pointages"));
        if (!evenementsPointage.length) historique.appendChild(creer("p", "aide", "Aucune opération enregistrée."));
        evenementsPointage.forEach(function (ev) {
          var membre = (ev.membre || {});
          var auteur = (ev.auteur || {});
          var nomM = [membre.prenom, membre.nom].filter(Boolean).join(" ") || "Membre";
          var nomA = [auteur.prenom, auteur.nom].filter(Boolean).join(" ") || "Utilisateur";
          var avant = ev.old_status ? libelleStatutPointage(ev.old_status) + " → " : "";
          historique.appendChild(creer("p", "aide",
            new Date(ev.event_at).toLocaleString("fr-FR", { timeZone: "Africa/Abidjan" }) +
            " — " + nomA + " : " + nomM + " — " + avant + libelleStatutPointage(ev.new_status)));
        });
      }).catch(function (e) { statut(SionApi.messageErreur(e), true); });
    }
    select.addEventListener("change", chargerPourProgramme);
    if (programmes.length) select.value = programmes[0].id;
    if (select.value) chargerPourProgramme();
    else roster.appendChild(creer("p", "aide", "Aucun programme disponible."));

    if (estResponsableMusique) {
      panneauAutorisations.appendChild(creer("h4", null, "Personnes autorisées à pointer"));
      panneauAutorisations.appendChild(creer("p", "aide", "Seul le responsable musical peut accorder ou retirer ces droits."));
      var choixMembre = selectChamp("Désigner un membre", [["", "Choisir un membre"]].concat(
        membres.filter(function (m) { return m.id !== membreConnecteId; }).map(function (m) {
          return [m.id, [m.prenom, m.nom].filter(Boolean).join(" ")];
        })), "");
      var accorder = bouton("Accorder le droit de pointage", "bouton bouton-secondaire", function () {
        if (!choixMembre.input.value) { statut("Choisissez un membre.", true); return; }
        accorder.disabled = true;
        SionApi.accorderAutorisationPointageMusique(choixMembre.input.value)
          .then(function () { statut("Autorisation accordée."); chargerPresences(); })
          .catch(function (e) { statut(SionApi.messageErreur(e), true); accorder.disabled = false; });
      });
      panneauAutorisations.appendChild(choixMembre.bloc); panneauAutorisations.appendChild(accorder);
      SionApi.listerAutorisationsPointageMusique().then(function (rows) {
        (rows || []).forEach(function (a) {
          var nom = a.membre ? [a.membre.prenom, a.membre.nom].filter(Boolean).join(" ") : "Membre";
          var ligne = creer("p", "aide", nom + (a.revoked_at ? " — autorisation retirée" : " — autorisé"));
          if (!a.revoked_at) ligne.appendChild(bouton("Retirer", "bouton bouton-danger", function () {
            SionApi.retirerAutorisationPointageMusique(a.id).then(function () {
              statut("Autorisation retirée."); chargerPresences();
            }).catch(function (e) { statut(SionApi.messageErreur(e), true); });
          }));
          panneauAutorisations.appendChild(ligne);
        });
      }).catch(function (e) { statut(SionApi.messageErreur(e), true); });
      SionApi.listerHistoriqueAutorisationsPointageMusique().then(function (events) {
        panneauAutorisations.appendChild(creer("h4", null, "Historique des autorisations"));
        (events || []).forEach(function (ev) {
          var m = ev.membre || {}, a = ev.auteur || {};
          panneauAutorisations.appendChild(creer("p", "aide",
            new Date(ev.event_at).toLocaleString("fr-FR", { timeZone: "Africa/Abidjan" }) +
            " — " + [a.prenom, a.nom].filter(Boolean).join(" ") + " : " +
            [m.prenom, m.nom].filter(Boolean).join(" ") + " — " +
            (ev.action === "autorisation_accordee" ? "droit accordé" : "droit retiré")));
        });
      }).catch(function (e) { statut(SionApi.messageErreur(e), true); });
    }
  }

  function chargerDisponibilites() {
    zoneDisponibilites.textContent = "";
    zoneDisponibilites.appendChild(creer("h3", null, "Disponibilités et compatibilité"));
    zoneDisponibilites.appendChild(creer("p", "aide", "Chaque membre déclare ses disponibilités par date et plage horaire. La compatibilité est vérifiée à l’heure exacte de début du programme."));
    var form = creer("form", "carte");
    var editId = null;
    var date = champ("Date", "date");
    var debut = champ("Début du créneau", "time");
    var fin = champ("Fin du créneau", "time");
    var etat = selectChamp("Disponibilité", [["disponible", "Disponible"], ["indisponible", "Indisponible"]], "disponible");
    var note = champ("Note (facultatif)", "text", "", 250);
    [date, debut, fin, etat, note].forEach(function (x) { form.appendChild(x.bloc); });
    form.hidden = lectureSeule;
    var enregistrer = creer("button", "bouton", "Enregistrer ma disponibilité");
    enregistrer.type = "submit"; form.appendChild(enregistrer);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!date.input.value || !debut.input.value || !fin.input.value || debut.input.value >= fin.input.value) {
        statut("Indiquez une date et une plage horaire valide.", true); return;
      }
      enregistrer.disabled = true;
      SionApi.enregistrerDisponibiliteMusique({
        id: editId,
        date: date.input.value, debut: debut.input.value, fin: fin.input.value,
        status: etat.input.value, note: note.input.value.trim(), member_id: membreConnecteId
      }).then(function () {
        statut(editId ? "Disponibilité modifiée et historisée." : "Disponibilité enregistrée et historisée.");
        editId = null;
        chargerDisponibilites();
      }).catch(function (err) { statut(SionApi.messageErreur(err), true); enregistrer.disabled = false; });
    });
    zoneDisponibilites.appendChild(form);

    var compat = creer("section", "carte");
    compat.appendChild(creer("h4", null, "Vérifier la compatibilité d’un programme"));
    var prog = selectChamp("Programme", [["", "Choisir un programme"]].concat(programmes.map(function (p) {
      return [p.id, (p.titre || (p.type_programme === "repetition" ? "Répétition" : "Culte")) + " — " + dateFr(p.date_programme, p.heure_debut)];
    })), "");
    compat.appendChild(prog.bloc);
    var resultats = creer("div"); compat.appendChild(resultats);
    zoneDisponibilites.appendChild(compat);

    var liste = creer("section", "carte");
    liste.appendChild(creer("h4", null, "Déclarations du groupe"));
    zoneDisponibilites.appendChild(liste);
    SionApi.listerDisponibilitesMusique().then(function (rows) {
      rows = rows || [];
      if (!rows.length) liste.appendChild(creer("p", "aide", "Aucune disponibilité déclarée pour le moment."));
      rows.forEach(function (x) {
        var nom = x.membre ? [x.membre.prenom, x.membre.nom].filter(Boolean).join(" ") : "Membre";
        var item = creer("article", "musique-disponibilite-ligne");
        item.appendChild(creer("p", null, nom + " — " + x.availability_date + " · " + x.starts_at.slice(0,5) + " à " + x.ends_at.slice(0,5)));
        item.appendChild(creer("p", "aide", (x.status === "disponible" ? "Disponible" : "Indisponible") + (x.note ? " — " + x.note : "")));
        item.appendChild(bouton("Voir l’historique", "bouton bouton-secondaire", function () {
          SionApi.listerHistoriqueDisponibilitesMusique(x.id).then(function (events) {
            var details = (events || []).map(function (ev) {
              var auteur = ev.auteur || {};
              return new Date(ev.event_at).toLocaleString("fr-FR", { timeZone: "Africa/Abidjan" }) +
                " — " + [auteur.prenom, auteur.nom].filter(Boolean).join(" ") +
                " — " + (ev.action === "creation" ? "Déclaration créée" :
                  ev.action === "suppression" ? "Déclaration archivée" : "Déclaration modifiée") +
                " — " + (ev.old_status ? ev.old_status + " → " : "") + ev.new_status;
            });
            window.alert(details.length ? details.join("\
") : "Aucun historique.");
          }).catch(function (err) { statut(SionApi.messageErreur(err), true); });
        }));
        if (x.member_id === membreConnecteId) {
          item.appendChild(bouton("Modifier", "bouton bouton-secondaire", function () {
            editId = x.id;
            date.input.value = x.availability_date;
            debut.input.value = x.starts_at.slice(0,5);
            fin.input.value = x.ends_at.slice(0,5);
            etat.input.value = x.status;
            note.input.value = x.note || "";
            enregistrer.textContent = "Enregistrer les modifications";
            form.scrollIntoView({ behavior: "smooth", block: "start" });
          }));
          item.appendChild(bouton("Archiver ma déclaration", "bouton bouton-danger", function () {
            SionApi.supprimerDisponibiliteMusique(x.id).then(function () {
              statut("Déclaration archivée et historisée."); chargerDisponibilites();
            }).catch(function (e) { statut(SionApi.messageErreur(e), true); });
          }));
        }
        liste.appendChild(item);
      });
      function afficherCompatibilite() {
        resultats.textContent = "";
        var p = programmes.filter(function (x) { return x.id === prog.input.value; })[0];
        if (!p) return;
        var heure = p.heure_debut.slice(0,5);
        resultats.appendChild(creer("p", "aide", "Évaluation au " + dateFr(p.date_programme, p.heure_debut) + " :"));
        membres.forEach(function (m) {
          var matches = rows.filter(function (x) {
            return x.member_id === m.id && x.availability_date === p.date_programme &&
              x.starts_at.slice(0,5) <= heure && x.ends_at.slice(0,5) > heure;
          });
          var statutCompat = !matches.length ? "Disponibilité non renseignée" :
            (matches.some(function (x) { return x.status === "indisponible"; }) ? "Conflit : indisponible" : "Disponible");
          var ligne = creer("p", "aide", [m.prenom, m.nom].filter(Boolean).join(" ") + " — " + statutCompat);
          if (statutCompat.indexOf("Conflit") === 0) ligne.className = "message erreur";
          resultats.appendChild(ligne);
        });
      }
      prog.input.addEventListener("change", afficherCompatibilite);
    }).catch(function (e) { statut(SionApi.messageErreur(e), true); });
  }

  function chargerCotisations() {
    zoneCotisations.textContent = "";
    zoneCotisations.appendChild(creer("h3", null, "Cotisations du Groupe musical"));
    zoneCotisations.appendChild(creer("p", "aide",
      "Suivi des cotisations mensuelles et spontanées. Les paiements sont saisis manuellement. Toute correction passe par une annulation tracée ; aucune écriture financière n’est supprimée."));
    var filtreMois = champ("Mois à consulter", "month", new Date().toISOString().slice(0,7));
    zoneCotisations.appendChild(filtreMois.bloc);
    var contenu = creer("div");
    zoneCotisations.appendChild(contenu);
    statut("Chargement des cotisations…");

    Promise.all([
      SionApi.listerBaremesCotisationsMusique(),
      SionApi.listerEcrituresCotisationsMusique(),
      SionApi.listerHistoriqueCotisationsMusique(),
      SionApi.listerHistoriqueBaremesCotisationsMusique(),
      (estOperateurCotisation || estPasteur) ? SionApi.listerMembresMusique() : Promise.resolve([])
    ]).then(function (r) {
      var baremes = r[0] || [], ecritures = r[1] || [], historique = r[2] || [], historiqueBaremes = r[3] || [];
      var listeMembres = r[4] || [];
      if (listeMembres.length) membres = listeMembres;
      contenu.textContent = "";

      function montant(n) {
        return Math.round(Number(n || 0)).toLocaleString("fr-FR") + " FCFA";
      }
      function nom(id) {
        var m = membres.filter(function (x) { return x.id === id; })[0];
        return m ? [m.prenom,m.nom].filter(Boolean).join(" ") : "Membre";
      }
      function moisCourant() {
        var v = filtreMois.input.value || new Date().toISOString().slice(0,7);
        return v + "-01";
      }
      function baremePour(memberId, mois) {
        return baremes.filter(function (x) { return x.member_id === memberId && x.effective_month <= mois; })
          .sort(function (a,b) {
            var ordre = b.effective_month.localeCompare(a.effective_month);
            return ordre || (b.created_at || "").localeCompare(a.created_at || "");
          })[0] || null;
      }
      function rafraichir() { chargerCotisations(); }

      var mois = moisCourant();
      var visibles = (estOperateurCotisation || estPasteur)
        ? membres.slice()
        : [{id:membreConnecteId, prenom:"Ma", nom:"situation"}];
      var paiementsMois = ecritures.filter(function (x) {
        return x.entry_type === "mensuelle" && x.period_month === mois;
      });
      var totalAttendu = 0, totalMensuel = 0;
      var resume = creer("section", "carte");
      resume.appendChild(creer("h4", null, "Résumé — " + mois.slice(0,7)));
      var lignesResume = creer("div", "musique-cotisations-resume");
      visibles.forEach(function (m) {
        var b = baremePour(m.id, mois);
        if (b) totalAttendu += Number(b.monthly_amount);
      });
      totalMensuel = paiementsMois.reduce(function (s,x) { return s + Number(x.amount); }, 0);
      lignesResume.appendChild(creer("p", null, "Montant mensuel attendu : " + montant(totalAttendu)));
      lignesResume.appendChild(creer("p", null, "Paiements mensuels enregistrés : " + montant(totalMensuel)));
      lignesResume.appendChild(creer("p", null, "Reste global : " + montant(Math.max(0,totalAttendu-totalMensuel))));
      resume.appendChild(lignesResume);
      contenu.appendChild(resume);

      var situation = creer("section", "carte");
      situation.appendChild(creer("h4", null, "Situation par membre"));
      visibles.forEach(function (m) {
        var b = baremePour(m.id, mois);
        var du = b ? Number(b.monthly_amount) : 0;
        var verse = paiementsMois.filter(function (x) { return x.member_id === m.id; })
          .reduce(function (s,x) { return s + Number(x.amount); }, 0);
        var reste = du - verse;
        var ligne = creer("article", "carte musique-cotisation-ligne");
        ligne.appendChild(creer("strong", null, (m.prenom || "Ma") + " " + (m.nom || "situation")));
        ligne.appendChild(creer("p", "aide", "Cotisation mensuelle : " + (b ? montant(du) : "Non définie")));
        ligne.appendChild(creer("p", "aide", "Payé : " + montant(verse)));
        ligne.appendChild(creer("p", reste > 0 ? "message erreur" : "message",
          reste > 0 ? "Reste à payer : " + montant(reste) : (b ? "Situation soldée" : "Aucun barème défini")));
        situation.appendChild(ligne);
      });
      contenu.appendChild(situation);

      if (estOperateurCotisation) {
        var gestionBareme = creer("form", "carte");
        gestionBareme.appendChild(creer("h4", null, "Définir le montant mensuel"));
        var membreBareme = selectChamp("Membre", [["","Choisir un membre"]].concat(membres.map(function(m){
          return [m.id,[m.prenom,m.nom].filter(Boolean).join(" ")];
        })),"");
        var montantBareme = champ("Montant mensuel (FCFA)", "number", "", 12);
        montantBareme.input.min = "0"; montantBareme.input.step = "1";
        var dateEffet = champ("Applicable à partir du mois", "month", filtreMois.input.value);
        [membreBareme,montantBareme,dateEffet].forEach(function(x){gestionBareme.appendChild(x.bloc);});
        var btnBareme = creer("button","bouton","Enregistrer le barème"); btnBareme.type="submit"; gestionBareme.appendChild(btnBareme);
        gestionBareme.addEventListener("submit",function(ev){
          ev.preventDefault();
          if(!membreBareme.input.value || montantBareme.input.value==="" || Number(montantBareme.input.value)<0 || !dateEffet.input.value){
            statut("Renseignez le membre, le montant et le mois d’effet.",true); return;
          }
          btnBareme.disabled=true;
          SionApi.enregistrerBaremeCotisationMusique({member_id:membreBareme.input.value,monthly_amount:Number(montantBareme.input.value),effective_month:dateEffet.input.value+"-01"})
            .then(function(){statut("Nouveau barème enregistré et historisé.");rafraichir();})
            .catch(function(e){statut(SionApi.messageErreur(e),true);btnBareme.disabled=false;});
        });
        contenu.appendChild(gestionBareme);

        var gestionPaiement = creer("form","carte");
        gestionPaiement.appendChild(creer("h4",null,"Enregistrer un paiement"));
        var membrePaiement = selectChamp("Membre", [["","Choisir un membre"]].concat(membres.map(function(m){
          return [m.id,[m.prenom,m.nom].filter(Boolean).join(" ")];
        })),"");
        var typePaiement = selectChamp("Type de contribution",[["mensuelle","Cotisation mensuelle"],["spontanee","Contribution spontanée"]],"mensuelle");
        var montantPaiement = champ("Montant reçu (FCFA)","number","",12);
        montantPaiement.input.min="1"; montantPaiement.input.step="1";
        var modePaiement = selectChamp("Mode de paiement",[["especes","Espèces"],["mobile_money","Mobile Money"]],"especes");
        var reference = champ("Référence Mobile Money (obligatoire pour Mobile Money)","text","",120);
        var notePaiement = champ("Note (facultatif)","text","",250);
        [membrePaiement,typePaiement,montantPaiement,modePaiement,reference,notePaiement].forEach(function(x){gestionPaiement.appendChild(x.bloc);});
        var btnPaiement=creer("button","bouton","Enregistrer le paiement");btnPaiement.type="submit";gestionPaiement.appendChild(btnPaiement);
        modePaiement.input.addEventListener("change",function(){
          reference.input.required=modePaiement.input.value==="mobile_money";
        });
        gestionPaiement.addEventListener("submit",function(ev){
          ev.preventDefault();
          if(modePaiement.input.value==="mobile_money" && !reference.input.value.trim()){
            statut("La référence de transaction est obligatoire pour Mobile Money.",true);return;
          }
          if(!membrePaiement.input.value || !Number.isInteger(Number(montantPaiement.input.value)) || Number(montantPaiement.input.value)<=0){
            statut("Choisissez un membre et indiquez un montant entier supérieur à zéro.",true);return;
          }
          btnPaiement.disabled=true;
          SionApi.enregistrerPaiementCotisationMusique({
            member_id:membrePaiement.input.value,entry_type:typePaiement.input.value,
            period_month:typePaiement.input.value==="mensuelle"?mois:null,
            amount:Number(montantPaiement.input.value),payment_method:modePaiement.input.value,
            transaction_reference:reference.input.value.trim(),note:notePaiement.input.value.trim()
          }).then(function(){statut("Paiement enregistré. L’écriture est conservée dans le journal.");rafraichir();})
            .catch(function(e){statut(SionApi.messageErreur(e),true);btnPaiement.disabled=false;});
        });
        contenu.appendChild(gestionPaiement);
      }

      var registre = creer("section","carte");
      registre.appendChild(creer("h4",null,"Registre des paiements et contributions"));
      var entriesVisibles = ecritures.filter(function(x){
        return (estOperateurCotisation || estPasteur || x.member_id===membreConnecteId) &&
          (x.entry_type==="mensuelle" ? x.period_month===mois : (x.recorded_at||"").slice(0,7)===mois.slice(0,7));
      });
      if(!entriesVisibles.length) registre.appendChild(creer("p","aide","Aucune écriture pour ce mois."));
      entriesVisibles.forEach(function(x){
        var ligne=creer("article","carte musique-cotisation-ligne");
        var membreNom=x.membre?[x.membre.prenom,x.membre.nom].filter(Boolean).join(" "):nom(x.member_id);
        var type=x.entry_type==="mensuelle"?"Cotisation mensuelle":"Contribution spontanée";
        ligne.appendChild(creer("strong",null,membreNom+" — "+type));
        ligne.appendChild(creer("p","aide",montant(x.amount)+" · "+(x.amount<0?"Annulation":(x.payment_method==="especes"?"Espèces":"Mobile Money"))));
        ligne.appendChild(creer("p","aide",new Date(x.recorded_at).toLocaleString("fr-FR",{timeZone:"Africa/Abidjan"})+(x.transaction_reference?" · Réf. "+x.transaction_reference:"")));
        if(x.note) ligne.appendChild(creer("p","aide",x.note));
        var dejaAnnule=ecritures.some(function(y){return y.reverses_entry_id===x.id;});
        if(estOperateurCotisation && x.amount>0 && !dejaAnnule){
          ligne.appendChild(bouton("Annuler cette écriture", "bouton bouton-danger",function(){
            var raison=window.prompt("Motif de l’annulation (obligatoire) :");
            if(!raison || !raison.trim()) return;
            SionApi.annulerPaiementCotisationMusique(x.id,raison.trim())
              .then(function(){statut("Écriture annulée par une contre-écriture. L’historique est conservé.");rafraichir();})
              .catch(function(e){statut(SionApi.messageErreur(e),true);});
          }));
        }
        registre.appendChild(ligne);
      });
      contenu.appendChild(registre);

      if(estResponsableMusique){
        var autorisations=creer("section","carte");
        autorisations.appendChild(creer("h4",null,"Personnes autorisées à gérer les cotisations"));
        autorisations.appendChild(creer("p","aide","Le responsable musical peut accorder ou retirer ces droits."));
        var choix=selectChamp("Désigner un membre", [["","Choisir un membre"]].concat(membres.filter(function(m){return m.id!==membreConnecteId;}).map(function(m){return [m.id,[m.prenom,m.nom].filter(Boolean).join(" ")];})),"");
        var accorder=bouton("Accorder l’autorisation","bouton bouton-secondaire",function(){
          if(!choix.input.value){statut("Choisissez un membre.",true);return;}
          accorder.disabled=true;
          SionApi.accorderAutorisationCotisationsMusique(choix.input.value).then(function(){statut("Autorisation accordée.");rafraichir();})
            .catch(function(e){statut(SionApi.messageErreur(e),true);accorder.disabled=false;});
        });
        autorisations.appendChild(choix.bloc);autorisations.appendChild(accorder);
        SionApi.listerAutorisationsCotisationsMusique().then(function(rows){
          (rows||[]).forEach(function(a){
            var nm=a.membre?[a.membre.prenom,a.membre.nom].filter(Boolean).join(" "):"Membre";
            var l=creer("p","aide",nm+(a.revoked_at?" — droit retiré":" — autorisé"));
            if(!a.revoked_at)l.appendChild(bouton("Retirer","bouton bouton-danger",function(){
              SionApi.retirerAutorisationCotisationsMusique(a.id).then(function(){statut("Autorisation retirée.");rafraichir();})
                .catch(function(e){statut(SionApi.messageErreur(e),true);});
            }));
            autorisations.appendChild(l);
          });
        }).catch(function(e){statut(SionApi.messageErreur(e),true);});
        SionApi.listerHistoriqueAutorisationsCotisationsMusique().then(function(events){
          autorisations.appendChild(creer("h4",null,"Historique des autorisations"));
          (events||[]).forEach(function(ev){
            var mm=ev.membre||{},aa=ev.auteur||{};
            autorisations.appendChild(creer("p","aide",new Date(ev.event_at).toLocaleString("fr-FR",{timeZone:"Africa/Abidjan"})+
              " — "+[aa.prenom,aa.nom].filter(Boolean).join(" ")+" : "+[mm.prenom,mm.nom].filter(Boolean).join(" ")+
              " — "+(ev.action==="autorisation"?"droit accordé":"droit retiré")));
          });
        }).catch(function(e){statut(SionApi.messageErreur(e),true);});
      }

      var hist=creer("section","carte");
      hist.appendChild(creer("h4",null,"Journal des opérations financières"));
      var histVis=historique.filter(function(x){return estOperateurCotisation||estPasteur||x.member_id===membreConnecteId;});
      if(!histVis.length)hist.appendChild(creer("p","aide","Aucune opération dans l’historique."));
      histVis.slice(0,100).forEach(function(ev){
        var mm=ev.membre||{},aa=ev.auteur||{};
        hist.appendChild(creer("p","aide",new Date(ev.event_at).toLocaleString("fr-FR",{timeZone:"Africa/Abidjan"})+
          " — "+[aa.prenom,aa.nom].filter(Boolean).join(" ")+" : "+[mm.prenom,mm.nom].filter(Boolean).join(" ")+
          " — "+(ev.amount<0?"Annulation ":"Paiement ")+montant(ev.amount)));
      });
      var baremesVisibles = historiqueBaremes.filter(function(x){return estOperateurCotisation||estPasteur||x.member_id===membreConnecteId;});
      baremesVisibles.slice(0,100).forEach(function(ev){
        var mm=ev.membre||{},aa=ev.auteur||{};
        hist.appendChild(creer("p","aide",new Date(ev.event_at).toLocaleString("fr-FR",{timeZone:"Africa/Abidjan"})+
          " — "+[aa.prenom,aa.nom].filter(Boolean).join(" ")+" : "+[mm.prenom,mm.nom].filter(Boolean).join(" ")+
          " — Barème mensuel fixé à "+montant(ev.monthly_amount)+" à partir de "+ev.effective_month));
      });
      contenu.appendChild(hist);
      statut("");
    }).catch(function(e){statut(SionApi.messageErreur(e),true);});
    filtreMois.input.addEventListener("change",chargerCotisations);
  }

  function chargerComptabilite() {
    zoneComptabilite.textContent = "";
    zoneComptabilite.appendChild(creer("h3", null, "Comptabilité du Groupe musical"));
    zoneComptabilite.appendChild(creer("p", "aide",
      "Les recettes proviennent automatiquement des cotisations et contributions déjà enregistrées. Les dépenses sont suivies séparément. Le solde présenté ici concerne uniquement le Groupe musical."));
    if (!estOperateurCotisation && !estPasteur) {
      statut("Accès réservé au responsable musical, aux personnes autorisées et au Pasteur en lecture seule.", true);
      return;
    }

    var filtreMois = champ("Mois du rapport", "month", new Date().toISOString().slice(0, 7));
    zoneComptabilite.appendChild(filtreMois.bloc);
    var contenu = creer("div");
    zoneComptabilite.appendChild(contenu);
    statut("Chargement de la comptabilité…");

    Promise.all([
      SionApi.listerEcrituresCotisationsMusique(),
      SionApi.listerDepensesMusique(),
      SionApi.listerHistoriqueDepensesMusique()
    ]).then(function (resultats) {
      var ecritures = resultats[0] || [];
      var depenses = resultats[1] || [];
      var historique = resultats[2] || [];
      contenu.textContent = "";

      function montant(n) {
        return Math.round(Number(n || 0)).toLocaleString("fr-FR") + " FCFA";
      }
      function nomMembre(m) {
        return m ? [m.prenom, m.nom].filter(Boolean).join(" ") : "Membre";
      }
      function moisSelectionne() {
        return filtreMois.input.value || new Date().toISOString().slice(0, 7);
      }
      function ecritureDansMois(x, mois) {
        // Le rapport comptable suit la date réelle d'encaissement, pas le mois de cotisation dû.
        return (x.recorded_at || "").slice(0, 7) === mois;
      }
      function rafraichir() { chargerComptabilite(); }

      var mois = moisSelectionne();
      var recettesMois = ecritures.filter(function (x) { return ecritureDansMois(x, mois); });
      var depensesMois = depenses.filter(function (x) { return (x.expense_date || "").slice(0, 7) === mois; });
      var totalRecettes = recettesMois.reduce(function (s, x) { return s + Number(x.amount || 0); }, 0);
      var sortiesBrutes = depensesMois.filter(function (x) { return Number(x.amount) > 0; })
        .reduce(function (s, x) { return s + Number(x.amount); }, 0);
      var annulationsDepenses = depensesMois.filter(function (x) { return Number(x.amount) < 0; })
        .reduce(function (s, x) { return s + Math.abs(Number(x.amount)); }, 0);
      var totalDepenses = depensesMois.reduce(function (s, x) { return s + Number(x.amount || 0); }, 0);
      var solde = totalRecettes - totalDepenses;
      var recettesGlobales = ecritures.reduce(function (s, x) { return s + Number(x.amount || 0); }, 0);
      var depensesGlobales = depenses.reduce(function (s, x) { return s + Number(x.amount || 0); }, 0);
      var soldeGlobal = recettesGlobales - depensesGlobales;

      var resume = creer("section", "carte");
      resume.appendChild(creer("h4", null, "Rapport mensuel — " + mois));
      resume.appendChild(creer("p", null, "Entrées nettes du mois : " + montant(totalRecettes)));
      resume.appendChild(creer("p", null, "Dépenses nettes du mois : " + montant(totalDepenses)));
      resume.appendChild(creer("p", null, "Solde du mois : " + montant(solde)));
      resume.appendChild(creer("p", null, "Solde disponible cumulé : " + montant(soldeGlobal)));
      resume.appendChild(creer("p", "aide", "Dépenses brutes : " + montant(sortiesBrutes) +
        " · Annulations de dépenses : " + montant(annulationsDepenses)));
      contenu.appendChild(resume);

      var recettes = creer("section", "carte");
      recettes.appendChild(creer("h4", null, "Entrées — cotisations et contributions"));
      if (!recettesMois.length) {
        recettes.appendChild(creer("p", "aide", "Aucune entrée enregistrée pour ce mois."));
      }
      recettesMois.forEach(function (x) {
        var ligne = creer("article", "carte musique-cotisation-ligne");
        var type = x.entry_type === "mensuelle" ? "Cotisation mensuelle" : "Don / contribution spontanée";
        ligne.appendChild(creer("strong", null, nomMembre(x.membre) + " — " + type));
        ligne.appendChild(creer("p", "aide", montant(x.amount) + " · " +
          (x.amount < 0 ? "Annulation" : (x.payment_method === "especes" ? "Espèces" : "Mobile Money"))));
        ligne.appendChild(creer("p", "aide", new Date(x.recorded_at).toLocaleString("fr-FR", { timeZone: "Africa/Abidjan" })));
        if (x.note) ligne.appendChild(creer("p", "aide", x.note));
        recettes.appendChild(ligne);
      });
      contenu.appendChild(recettes);

      if (estOperateurCotisation) {
        var formulaire = creer("form", "carte");
        formulaire.appendChild(creer("h4", null, "Enregistrer une dépense"));
        formulaire.appendChild(creer("p", "aide",
          "Une dépense enregistrée ne peut pas être effacée ni modifiée. En cas d’erreur, une annulation motivée sera ajoutée au journal."));
        var categorie = selectChamp("Catégorie", [
          ["materiel", "Matériel et équipement"],
          ["entretien", "Réparation et entretien"],
          ["transport", "Transport"],
          ["fonctionnement", "Fonctionnement"],
          ["autre", "Autre dépense"]
        ], "materiel");
        var description = champ("Description de la dépense", "text", "", 300);
        var beneficiaire = champ("Bénéficiaire / fournisseur (facultatif)", "text", "", 160);
        var dateDefautDepense = mois === new Date().toISOString().slice(0, 7)
          ? new Date().toISOString().slice(0, 10) : mois + "-01";
        var dateDepense = champ("Date de la dépense", "date", dateDefautDepense);
        var montantDepense = champ("Montant payé (FCFA)", "number", "", 14);
        montantDepense.input.min = "1";
        montantDepense.input.step = "1";
        var mode = selectChamp("Mode de paiement", [["especes", "Espèces"], ["mobile_money", "Mobile Money"]], "especes");
        var reference = champ("Référence Mobile Money", "text", "", 120);
        var justificatif = champ("Référence du justificatif (facultatif)", "text", "", 160);
        var note = champ("Note complémentaire (facultatif)", "text", "", 300);
        [categorie, description, beneficiaire, dateDepense, montantDepense, mode, reference, justificatif, note]
          .forEach(function (x) { formulaire.appendChild(x.bloc); });
        reference.input.required = false;
        reference.bloc.hidden = mode.input.value !== "mobile_money";
        mode.input.addEventListener("change", function () {
          reference.bloc.hidden = mode.input.value !== "mobile_money";
          reference.input.required = mode.input.value === "mobile_money";
        });
        var enregistrer = creer("button", "bouton", "Enregistrer la dépense");
        enregistrer.type = "submit";
        formulaire.appendChild(enregistrer);
        formulaire.addEventListener("submit", function (ev) {
          ev.preventDefault();
          var valeur = Number(montantDepense.input.value);
          if (!description.input.value.trim() || !dateDepense.input.value ||
              !Number.isInteger(valeur) || valeur <= 0) {
            statut("Renseignez une description, une date et un montant entier supérieur à zéro.", true);
            return;
          }
          if (mode.input.value === "mobile_money" && !reference.input.value.trim()) {
            statut("La référence de transaction est obligatoire pour Mobile Money.", true);
            return;
          }
          enregistrer.disabled = true;
          SionApi.enregistrerDepenseMusique({
            category: categorie.input.value,
            description: description.input.value.trim(),
            beneficiary: beneficiaire.input.value.trim(),
            expense_date: dateDepense.input.value,
            amount: valeur,
            payment_method: mode.input.value,
            transaction_reference: reference.input.value.trim(),
            receipt_reference: justificatif.input.value.trim(),
            note: note.input.value.trim()
          }).then(function () {
            statut("Dépense enregistrée. L’écriture et son historique sont conservés.");
            rafraichir();
          }).catch(function (e) {
            statut(SionApi.messageErreur(e), true);
            enregistrer.disabled = false;
          });
        });
        contenu.appendChild(formulaire);
      } else {
        contenu.appendChild(creer("p", "aide", "Consultation en lecture seule : le Pasteur ne peut ni enregistrer ni annuler une dépense."));
      }

      var registre = creer("section", "carte");
      registre.appendChild(creer("h4", null, "Registre des dépenses"));
      var libelles = {
        materiel: "Matériel et équipement", entretien: "Réparation et entretien",
        transport: "Transport", fonctionnement: "Fonctionnement", autre: "Autre dépense"
      };
      if (!depensesMois.length) {
        registre.appendChild(creer("p", "aide", "Aucune dépense enregistrée pour ce mois."));
      }
      depensesMois.forEach(function (x) {
        var ligne = creer("article", "carte musique-cotisation-ligne");
        ligne.appendChild(creer("strong", null, (libelles[x.category] || "Dépense") + " — " + x.description));
        ligne.appendChild(creer("p", "aide", montant(x.amount) + " · " +
          (x.amount < 0 ? "Annulation" : (x.payment_method === "especes" ? "Espèces" : "Mobile Money"))));
        ligne.appendChild(creer("p", "aide", x.expense_date +
          (x.beneficiary ? " · Bénéficiaire : " + x.beneficiary : "")));
        if (x.transaction_reference) ligne.appendChild(creer("p", "aide", "Référence : " + x.transaction_reference));
        if (x.receipt_reference) ligne.appendChild(creer("p", "aide", "Justificatif : " + x.receipt_reference));
        if (x.note) ligne.appendChild(creer("p", "aide", x.note));
        if (x.auteur) ligne.appendChild(creer("p", "aide", "Saisi par : " + nomMembre(x.auteur)));
        var dejaAnnulee = depenses.some(function (y) { return y.reverses_expense_id === x.id; });
        if (estOperateurCotisation && Number(x.amount) > 0 && !dejaAnnulee) {
          ligne.appendChild(bouton("Annuler cette dépense", "bouton bouton-danger", function () {
            var raison = window.prompt("Motif obligatoire de l’annulation :");
            if (!raison || !raison.trim()) return;
            SionApi.annulerDepenseMusique(x.id, raison.trim()).then(function () {
              statut("Dépense annulée par une contre-écriture. L’historique est conservé.");
              rafraichir();
            }).catch(function (e) { statut(SionApi.messageErreur(e), true); });
          }));
        }
        registre.appendChild(ligne);
      });
      contenu.appendChild(registre);

      var journal = creer("section", "carte");
      journal.appendChild(creer("h4", null, "Journal d’audit des dépenses"));
      var evenementsMois = historique.filter(function (x) {
        return (x.event_at || "").slice(0, 7) === mois;
      });
      if (!evenementsMois.length) {
        journal.appendChild(creer("p", "aide", "Aucune opération dans le journal pour ce mois."));
      }
      evenementsMois.slice(0, 150).forEach(function (x) {
        var auteur = nomMembre(x.auteur);
        journal.appendChild(creer("p", "aide",
          new Date(x.event_at).toLocaleString("fr-FR", { timeZone: "Africa/Abidjan" }) +
          " — " + auteur + " — " + (x.amount < 0 ? "Annulation : " : "Dépense : ") +
          (libelles[x.category] || "Autre dépense") + " — " + montant(x.amount)));
      });
      contenu.appendChild(journal);
      statut("");
    }).catch(function (e) {
      statut(SionApi.messageErreur(e), true);
      contenu.appendChild(creer("p", "aide", "Impossible de charger le rapport comptable."));
    });

    filtreMois.input.addEventListener("change", chargerComptabilite);
  }

  function choisirOnglet(nom) {
    ongletActif = nom;
    if (navRubriques) navRubriques.hidden = true;
    var boutons = panneau.querySelectorAll("[data-musique-onglet]");
    boutons.forEach(function (b) {
      b.setAttribute("aria-pressed", b.getAttribute("data-musique-onglet") === nom ? "true" : "false");
    });
    zoneProgrammes.hidden = nom !== "programmes";
    zoneChants.hidden = nom !== "chants";
    zoneHistorique.hidden = nom !== "historique";
    zoneBilan.hidden = nom !== "bilan";
    zonePresences.hidden = nom !== "presences";
    zoneDisponibilites.hidden = nom !== "disponibilites";
    zoneCotisations.hidden = nom !== "cotisations";
    zoneComptabilite.hidden = nom !== "comptabilite";
    zoneDetail.hidden = true;
    if (nom === "programmes") chargerProgrammes();
    if (nom === "chants") chargerChants();
    if (nom === "historique") chargerHistorique();
    if (nom === "bilan") chargerBilan();
    if (nom === "presences") chargerPresences();
    if (nom === "disponibilites") chargerDisponibilites();
    if (nom === "cotisations") chargerCotisations();
    if (nom === "comptabilite") chargerComptabilite();
  }

  function retourNavigationMusique() {
    var vueMusique = document.getElementById("vue-musique");
    if (!vueMusique || vueMusique.hidden || !panneau || panneau.hidden) return false;
    if (zoneDetail && !zoneDetail.hidden) {
      zoneDetail.hidden = true;
      programmeOuvert = null;
      statut("");
      return true;
    }
    if (ongletActif) {
      ongletActif = "";
      [zoneProgrammes, zoneChants, zoneHistorique, zoneBilan, zonePresences,
        zoneDisponibilites, zoneCotisations, zoneComptabilite].forEach(function (zone) {
        if (zone) zone.hidden = true;
      });
      if (navRubriques) navRubriques.hidden = false;
      statut("");
      return true;
    }
    return false;
  }

  window.SionMusicRetour = retourNavigationMusique;

  function initialiserInterface(contenu) {
    menuItem = creer("li");
    menuItem.hidden = true;
    var menu = creer("button", "item-menu");
    menu.id = "menu-groupe-musical";
    menu.type = "button";
    menu.appendChild(creer("strong", null, "Groupe musical"));
    menu.appendChild(creer("span", null, "Programmes, répertoire, présences, cotisations et comptabilité"));
    menuItem.appendChild(menu);
    menuListe.appendChild(menuItem);

    panneau = creer("section", "carte");
    panneau.hidden = true;
    panneau.appendChild(creer("h2", null, "Espace du Groupe musical"));
  
    message = creer("p", "message");
    message.setAttribute("role", "status");
    message.setAttribute("aria-live", "polite");
    message.hidden = true;
    panneau.appendChild(message);

    var nav = creer("nav", "musique-navigation");
    navRubriques = nav;
    nav.setAttribute("aria-label", "Rubriques du groupe musical");
    [["programmes","📅","Programme"],["presences","✓","Présences"],["disponibilites","🗓","Disponibilités"],["cotisations","💰","Cotisations"],["comptabilite","💼","Comptabilité"],["chants","📖","Répertoire des chants"],["historique","🕒","Historique"],["bilan","📊","Bilan"]].forEach(function (x) {
      var b = bouton("", "musique-navigation-item", function () { choisirOnglet(x[0]); });
      var icone = creer("span", "musique-navigation-icon", x[1]);
      icone.setAttribute("aria-hidden", "true");
      b.appendChild(icone);
      b.appendChild(creer("span", "musique-navigation-label", x[2]));
      b.setAttribute("data-musique-onglet", x[0]);
      b.setAttribute("aria-pressed", x[0] === ongletActif ? "true" : "false");
      if (x[0] === "comptabilite") { boutonComptabilite = b; b.hidden = true; }
      nav.appendChild(b);
    });
    panneau.appendChild(nav);

    zoneProgrammes = creer("div", "musique-zone-programmes");
    zoneDetail = creer("section", "carte");
    zoneDetail.hidden = true;
    zoneChants = creer("div"); zoneChants.hidden = true;
    zoneHistorique = creer("div"); zoneHistorique.hidden = true;
    zonePresences = creer("div"); zonePresences.hidden = true;
    zoneDisponibilites = creer("div"); zoneDisponibilites.hidden = true;
    zoneCotisations = creer("div"); zoneCotisations.hidden = true;
    zoneComptabilite = creer("div"); zoneComptabilite.hidden = true;
    listeProgrammes = creer("div");
    listeChants = creer("div");
    listeHistorique = creer("div");
    zoneGestionDelegations = creer("div", "musique-gestion-delegations");
    zoneProgrammes.appendChild(zoneGestionDelegations);
    var sousNavProgrammes = creer("div", "musique-sous-navigation");
    [["tous","Tout"],["en-cours","En cours"],["a-venir","À venir"],["passes","Historique"]].forEach(function (x) {
      var b = bouton(x[1], "musique-sous-navigation-item", function () {
        filtreProgrammesActif = x[0] === "tous" ? "tous" : x[0];
        appliquerFiltreProgrammes();
        sousNavProgrammes.querySelectorAll("button").forEach(function (btn) {
          btn.setAttribute("aria-pressed", btn === b ? "true" : "false");
        });
      });
      b.setAttribute("aria-pressed", x[0] === "tous" ? "true" : "false");
      sousNavProgrammes.appendChild(b);
    });
    zoneProgrammes.appendChild(sousNavProgrammes);
    zoneProgrammes.appendChild(listeProgrammes);
    zoneChants.appendChild(listeChants);
    panneau.appendChild(zoneProgrammes);
    panneau.appendChild(zoneDetail);
    panneau.appendChild(zoneChants);
    panneau.appendChild(zoneHistorique);
    panneau.appendChild(zonePresences);
    panneau.appendChild(zoneDisponibilites);
    panneau.appendChild(zoneCotisations);
    panneau.appendChild(zoneComptabilite);
    panneau.appendChild(construireBilan());
    zoneHistorique.appendChild(creer("h3", null, "Historique des chants"));
    var rechercheHistorique = champ("Rechercher un chant", "search", "", 200);
    rechercheHistorique.input.placeholder = "Saisir le titre d’un chant…";
    zoneHistorique.appendChild(rechercheHistorique.bloc);
    rechercheHistorique.input.addEventListener("input", function () {
      var q = rechercheHistorique.input.value.trim().toLocaleLowerCase("fr");
      Array.prototype.forEach.call(listeHistorique.children, function (carte) {
        carte.hidden = !!q && !carte.textContent.toLocaleLowerCase("fr").includes(q);
      });
    });
    zoneHistorique.appendChild(listeHistorique);
    contenu.appendChild(panneau);

    function ouvrirModuleMusique() {
      if (!menuItem || !menuListe || !panneau) {
        console.error("[SION Musique] Module non initialisé.");
        return;
      }
      var vueMusique = document.getElementById("vue-musique");
      if (!vueMusique) {
        console.error("[SION Musique] Vue dédiée introuvable.");
        return;
      }
      // La navigation vers la vue est pilotée exclusivement par app.js.
      // Le module ne fait ici qu'afficher son contenu.
      if (vueMusique.hidden && typeof window.SionAfficherVueMusique === "function") {
        window.SionAfficherVueMusique();
      }
      menuListe.hidden = true;
      panneau.hidden = false;
      historiqueOngletsMusique = [];
      ongletActif = "";
      [zoneProgrammes, zoneChants, zoneHistorique, zoneBilan, zonePresences,
        zoneDisponibilites, zoneCotisations, zoneComptabilite, zoneDetail].forEach(function (zone) {
        if (zone) zone.hidden = true;
      });
      if (navRubriques) navRubriques.hidden = false;
      statut("");
      var homeMusique = document.getElementById("accueil-musique");
      if (homeMusique) homeMusique.setAttribute("aria-current", "page");
    }
    menu.addEventListener("click", function () {
      window.SionOuvrirGroupeMusical();
    });
    document.addEventListener("sion:ouvrir-module-musique", ouvrirModuleMusique);
    var plus = document.getElementById("onglet-plus");
    if (plus) plus.addEventListener("click", function () {
      menuListe.hidden = false; panneau.hidden = true;
      var homeMusique = document.getElementById("accueil-musique");
      if (homeMusique) homeMusique.removeAttribute("aria-current");
    });
  }

  function actualiserAcces() {
    return SionApi.utilisateur().then(function (user) {
      if (!user) return null;
      return SionApi.chargerMaFiche(user.id);
    }).then(function (fiche) {
      if (!fiche || !fiche.membre || !fiche.membre.compte_actif || fiche.membre.statut !== "membre") {
        estPasteur = false; estMembreMusique = false; estResponsableMusique = false; estDelegueRepertoire = false; estOperateurPointage = false; estOperateurCotisation = false; lectureSeule = true; membreConnecteId = null;
        if (boutonComptabilite) boutonComptabilite.hidden = true;
        if (menuItem) menuItem.hidden = true;
          var navSection = document.getElementById("nav-section-departements");
        var homeMusic = document.getElementById("accueil-musique");
        if (homeMusic) homeMusic.hidden = true;
        return;
      }
      membreConnecteId = fiche.membre.id;
      estPasteur = (fiche.fonctions || []).indexOf("Pasteur") !== -1;
      estMembreMusique = (fiche.departements || []).some(function (d) {
        return (d.nom || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("fr") === "groupe musical";
      });
      lectureSeule = estPasteur || !estMembreMusique;
      menuItem.hidden = !(estPasteur || estMembreMusique);
      var navSection = document.getElementById("nav-section-departements");
      var homeMusic = document.getElementById("accueil-musique");
      if (homeMusic) homeMusic.hidden = menuItem.hidden;
      if (formulaireProgramme) formulaireProgramme.hidden = lectureSeule;
      if (formulaireChant) formulaireChant.hidden = lectureSeule;
      if (menuItem.hidden) { panneau.hidden = true; menuListe.hidden = false; }
      estResponsableMusique = false;
      estOperateurPointage = false;
      estOperateurCotisation = false;
      if (boutonComptabilite) boutonComptabilite.hidden = !estPasteur;
      if (estMembreMusique && !estPasteur) {
        return Promise.all([
          SionApi.listerResponsables(),
          SionApi.listerAutorisationsPointageMusique(),
          SionApi.listerAutorisationsCotisationsMusique()
        ]).then(function (r) {
          estResponsableMusique = (r[0] || []).some(function (x) {
            return x.membreId === membreConnecteId && x.deptId === 1 && x.statut === "actif";
          });
          estOperateurPointage = estResponsableMusique || (r[1] || []).some(function (x) {
            return x.member_id === membreConnecteId && !x.revoked_at;
          });
          estOperateurCotisation = estResponsableMusique || (r[2] || []).some(function (x) {
            return x.member_id === membreConnecteId && !x.revoked_at;
          });
          if (boutonComptabilite) boutonComptabilite.hidden = !(estPasteur || estOperateurCotisation);
        }).catch(function () {
          estResponsableMusique = false;
          estOperateurPointage = false;
          estOperateurCotisation = false;
          if (boutonComptabilite) boutonComptabilite.hidden = true;
        });
      }
    }).catch(function () {
      estResponsableMusique = false;
      estDelegueRepertoire = false;
      if (boutonComptabilite) boutonComptabilite.hidden = true;
      menuItem.hidden = true; panneau.hidden = true;
      var navSection = document.getElementById("nav-section-departements");
      var homeMusic = document.getElementById("accueil-musique");
      if (homeMusic) homeMusic.hidden = true;
    });
  }

  function initialiser() {
    window.SionMusicInitError = "";
    var vuePlus = document.getElementById("vue-plus");
    var vueMusique = document.getElementById("vue-musique");
    var contenu = vueMusique && vueMusique.querySelector(".contenu");
    menuListe = vuePlus && vuePlus.querySelector(".menu-liste");

    if (!window.SionApi) {
      window.SionMusicInitError = "L'API SION n'est pas disponible au démarrage du module.";
      console.error("[SION Musique] " + window.SionMusicInitError);
      return;
    }
    if (!contenu || !menuListe) {
      window.SionMusicInitError = "Conteneur de la vue Musique ou menu Plus introuvable.";
      console.error("[SION Musique] " + window.SionMusicInitError);
      return;
    }

    try {
      initialiserInterface(contenu);
      construireFormulaireProgramme();
      construireFormulaireChant();
      zoneProgrammes.insertBefore(formulaireProgramme, listeProgrammes);
      zoneChants.appendChild(formulaireChant);
      formulaireProgramme.hidden = true;
      formulaireChant.hidden = true;
      SionApi.surChangementSession(function (event) {
        if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "INITIAL_SESSION") {
          Promise.resolve().then(actualiserAcces).then(ouvrirProgrammeDepuisLien);
        }
      });
      actualiserAcces().then(ouvrirProgrammeDepuisLien);
    } catch (erreur) {
      window.SionMusicInitError = erreur && erreur.message ? erreur.message : String(erreur);
      console.error("[SION Musique] Échec de l'initialisation :", erreur);
    }
  }

  function ouvrirProgrammeDepuisLien() {
    var programmeId = new URLSearchParams(window.location.search).get("musicProgramme");
    if (!programmeId || programmeDeepLinkEnCours || !menuItem || menuItem.hidden) return;
    programmeDeepLinkEnCours = true;
    document.dispatchEvent(new CustomEvent("sion:ouvrir-programme-musique", {
      detail: { programmeId: programmeId }
    }));
  }

  document.addEventListener("sion:ouvrir-programme-musique", function (event) {
    var programmeId = event && event.detail && event.detail.programmeId;
    if (!programmeId || !menuItem || menuItem.hidden || !panneau) return;
    menuListe.hidden = true;
    panneau.hidden = false;
    historiqueOngletsMusique = [];
    ongletActif = "";
    choisirOnglet("programmes");
    statut("Ouverture du programme…");
    SionApi.listerProgrammesMusique().then(function (lignes) {
      programmes = lignes || [];
      var programme = programmes.filter(function (x) { return x.id === programmeId; })[0];
      if (!programme) {
        programmeDeepLinkEnCours = false;
        statut("Ce programme n’est plus disponible.", true);
        return;
      }
      if (programmeDeepLinkEnCours) {
        var url = new URL(window.location.href);
        url.searchParams.delete("musicProgramme");
        window.history.replaceState({}, "", url.pathname + url.search + url.hash);
        programmeDeepLinkEnCours = false;
      }
      afficherDetailProgramme(programme);
    }).catch(function (err) {
      programmeDeepLinkEnCours = false;
      statut(SionApi.messageErreur(err), true);
    });
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialiser);
  else initialiser();
})();