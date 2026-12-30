(function () {
  "use strict";

  var cfg = window.SION_CONFIG;

  // Noms EXACTS des fonctions déployées dans Supabase (Edge Functions).
  // Attention : la fonction du mot de passe est déployée avec un tiret final.
  var FONCTION_CREER_COMPTE = "creer-compte";
  var FONCTION_CHANGER_MDP = "changer-mdp-initial-";
  var FONCTION_REINITIALISER_MDP = "reinitialiser-mdp-";
  var FONCTION_SUPPRIMER_MEMBRE = "supprimer-membre";
  var FONCTION_STATUT_ACCES = "statut-acces-";

  var client = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false
    }
  });

  function verifier(reponse) {
    if (reponse.error) {
      throw reponse.error;
    }
    return reponse.data;
  }

  function depNom(lien) {
    var dep = Array.isArray(lien.departments) ? lien.departments[0] : lien.departments;
    return dep ? dep.nom : "";
  }

  function messageErreur(err) {
    var texte = ((err && err.message) || "").toLowerCase();
    var code = err && err.code;

    if (code === "FN") {
      if (texte.indexOf("ce membre a déjà un compte actif") !== -1) {
        return "Un compte actif existe déjà pour ce membre. Aucun nouvel e-mail n'a été envoyé. Le renvoi est possible uniquement si son mot de passe est encore temporaire.";
      }
      return err.message;
    }
    if (navigator.onLine && err && (err.name === "FunctionsFetchError" ||
        texte.indexOf("failed to send a request") !== -1)) {
      return "Le service du serveur n'a pas répondu. Réessayez dans un instant ; si le problème continue, prévenez l'administrateur de l'application.";
    }
    if (!navigator.onLine || texte.indexOf("failed to send a request") !== -1 ||
        texte.indexOf("failed to fetch") !== -1 ||
        texte.indexOf("networkerror") !== -1 || texte.indexOf("load failed") !== -1) {
      return "Pas de connexion Internet. Vérifiez votre réseau puis réessayez.";
    }
    if (texte.indexOf("invalid login credentials") !== -1) {
      return "Adresse e-mail ou mot de passe incorrect.";
    }
    if (texte.indexOf("email not confirmed") !== -1) {
      return "Cette adresse e-mail n'est pas encore confirmée.";
    }
    if (texte.indexOf("rate limit") !== -1 || texte.indexOf("too many") !== -1) {
      return "Trop de tentatives. Patientez quelques minutes puis réessayez.";
    }
    // Refus de la base de données (règles de sécurité) : message toujours en français
    if (texte.indexOf("row-level security") !== -1 || texte.indexOf("permission denied") !== -1) {
      return "Vous n'avez pas l'autorisation d'effectuer cette action.";
    }
    // Messages écrits en français par les règles du serveur
    if (code === "P0001" || code === "42501") {
      return err.message;
    }
    if (code === "23505") {
      return "Ce numéro de téléphone est déjà enregistré.";
    }
    if (texte.indexOf("exceeded the maximum") !== -1 || texte.indexOf("too large") !== -1) {
      return "La photo est trop volumineuse.";
    }
    if (texte.indexOf("mime type") !== -1) {
      return "Format de photo non pris en charge.";
    }
    if (code === "23514") {
      return "Le numéro doit être au format +225 suivi de 10 chiffres.";
    }
    if (texte.indexOf("permission denied") !== -1 || texte.indexOf("row-level security") !== -1) {
      return "Vous n'avez pas l'autorisation d'effectuer cette action.";
    }
    return "Une erreur est survenue. Veuillez réessayer.";
  }

  /* ---------- Session ---------- */

  function connecter(email, motDePasse) {
    return client.auth
      .signInWithPassword({ email: email, password: motDePasse })
      .then(verifier);
  }

  function deconnecter() {
    return client.auth.signOut();
  }

  function utilisateur() {
    return client.auth.getSession().then(function (reponse) {
      var session = verifier(reponse).session;
      return session ? session.user : null;
    });
  }

  function surChangementSession(rappel) {
    client.auth.onAuthStateChange(function (evenement) {
      rappel(evenement);
    });
  }

  /* ---------- Ma fiche ---------- */

  function chargerMaFiche(userId) {
    return client
      .from("members")
      .select("id, user_id, nom, prenom, situation_matrimoniale, commune, quartier, photo_path, statut, compte_actif, created_by, created_at, updated_at")
      .eq("user_id", userId)
      .maybeSingle()
      .then(verifier)
      .then(function (membre) {
        if (!membre || !membre.compte_actif || membre.statut !== "membre") {
          return { membre: membre, prive: null, fonctions: [], departements: [], permissions: [] };
        }
        return Promise.all([
          client.from("member_private").select("*").eq("member_id", membre.id).maybeSingle(),
          client.from("member_functions").select("fonction").eq("member_id", membre.id),
          client.from("member_departments").select("principal, departments(nom)").eq("member_id", membre.id),
          client.from("member_permissions").select("permission").eq("member_id", membre.id)
        ]).then(function (r) {
          var fonctions = verifier(r[1]).map(function (l) { return l.fonction; });
          var departements = verifier(r[2]).map(function (l) {
            return { nom: depNom(l), principal: !!l.principal };
          });
          var resultat = {
            membre: membre,
            prive: verifier(r[0]),
            fonctions: fonctions,
            departements: departements,
            departements_accessibles: departements.slice(),
            permissions: verifier(r[3]).map(function (l) { return l.permission; })
          };
          // Le Pasteur supervise tous les départements sans modifier ses affectations personnelles.
          if (fonctions.indexOf("Pasteur") !== -1) {
            return client.from("departments").select("id, nom").order("nom").then(verifier).then(function (tous) {
              resultat.departements_accessibles = tous.map(function (d) {
                return { nom: d.nom, principal: false };
              });
              return resultat;
            });
          }
          return resultat;
        });
      });
  }

  function modifierMembre(membreId, champs) {
    return client
      .from("members")
      .update(champs)
      .eq("id", membreId)
      .select("id")
      .then(verifier)
      .then(function (lignes) {
        if (!lignes || lignes.length === 0) {
          throw new Error("permission denied");
        }
      });
  }

  function modifierPrive(membreId, champs) {
    return client
      .from("member_private")
      .update(champs)
      .eq("member_id", membreId)
      .select("member_id")
      .then(verifier)
      .then(function (lignes) {
        if (!lignes || lignes.length === 0) {
          throw new Error("permission denied");
        }
      });
  }

  /* ---------- Listes de référence ---------- */

  function listerCommunes() {
    return client
      .from("communes")
      .select("nom")
      .eq("actif", true)
      .then(verifier)
      .then(function (lignes) {
        return lignes.map(function (l) { return l.nom; });
      });
  }

  function listerDepartements() {
    return client
      .from("departments")
      .select("id, nom, pointage")
      .then(verifier);
  }

  /* ---------- Annuaire ---------- */

  function listerMembres() {
    return Promise.all([
      client.from("members").select("id, user_id, nom, prenom, situation_matrimoniale, commune, quartier, photo_path, statut, compte_actif, mdp_temporaire, visiteur_converti_le, created_at"),
      client.from("member_departments").select("member_id, department_id, principal, departments(nom)")
    ]).then(function (r) {
      var membres = verifier(r[0]);
      var liens = verifier(r[1]);
      var parMembre = {};

      liens.forEach(function (l) {
        if (!parMembre[l.member_id]) { parMembre[l.member_id] = []; }
        parMembre[l.member_id].push({ id: l.department_id, nom: depNom(l), principal: !!l.principal });
      });

      return membres.map(function (m) {
        m.departements = parMembre[m.id] || [];
        m.aCompteConnecte = !!m.user_id && m.compte_actif === true && m.mdp_temporaire !== true && m.statut === "membre";
        delete m.user_id;
        return m;
      });
    });
  }

  function contactVisible(membreId) {
    return client
      .rpc("contact_visible", { p_member: membreId })
      .then(verifier)
      .then(function (lignes) {
        return lignes && lignes.length ? lignes[0] : null;
      });
  }

  function detailPrive(membreId) {
    return client
      .from("member_private")
      .select("*")
      .eq("member_id", membreId)
      .maybeSingle()
      .then(verifier);
  }

  function creerFiche(p) {
    return client
      .rpc("creer_fiche", {
        p_nom: p.nom,
        p_prenom: p.prenom,
        p_telephone: p.telephone,
        p_situation: p.situation,
        p_bapteme_eau: p.baptemeEau,
        p_bapteme_esprit: p.baptemeEsprit,
        p_commune: p.commune,
        p_quartier: p.quartier,
        p_de_passage: p.dePassage,
        p_email: p.email,
        p_dept_principal: p.deptPrincipal,
        p_dept_secondaires: p.deptSecondaires
      })
      .then(verifier)
      .then(function (membreId) {
        var actions = [
          client.from("member_private")
            .update({ telephone_whatsapp: p.telephoneWhatsapp === true })
            .eq("member_id", membreId)
            .then(verifier)
        ];
        if (p.aEteInvite === true && p.invitePar) {
          actions.push(client.from("member_invitation_attributions")
            .insert({ member_id: membreId, invited_by_member_id: p.invitePar })
            .then(verifier));
        }
        return Promise.all(actions).then(function () { return membreId; });
      });
  }

  function attribuerInvitation(membreId, invitantId) {
    return client.from("member_invitation_attributions")
      .insert({ member_id: membreId, invited_by_member_id: invitantId })
      .then(verifier);
  }

  function listerBilanInvitations() {
    return Promise.all([
      client.from("member_invitation_attributions")
        .select("member_id, invited_by_member_id, created_at")
        .order("created_at", { ascending: false })
        .then(verifier),
      listerMembres()
    ]).then(function (r) {
      var membres = {};
      (r[1] || []).forEach(function (m) { membres[m.id] = m; });
      return (r[0] || []).map(function (x) {
        var invite = membres[x.member_id], invitant = membres[x.invited_by_member_id];
        return {
          member_id: x.member_id,
          invited_by_member_id: x.invited_by_member_id,
          created_at: x.created_at,
          invite: invite ? nomCompletApi(invite) : "Membre non disponible",
          invitant: invitant ? nomCompletApi(invitant) : "Membre non disponible"
        };
      });
    });
  }

  function nomCompletApi(m) {
    return ((m.prenom || "") + " " + (m.nom || "")).trim();
  }

  function listerEquipeOrdreAccueil() {
    return Promise.all([
      listerMembres(),
      client.from("member_functions").select("member_id, fonction").then(verifier),
      listerResponsables()
    ]).then(function (r) {
      var fonctions = {}, responsables = {};
      (r[1] || []).forEach(function (x) {
        if (!fonctions[x.member_id]) fonctions[x.member_id] = [];
        fonctions[x.member_id].push(x.fonction);
      });
      (r[2] || []).forEach(function (x) {
        if (x.deptId === 5 && x.statut === "actif") responsables[x.membreId] = true;
      });
      return (r[0] || []).filter(function (m) {
        return m.statut === "membre" && m.compte_actif === true && m.mdp_temporaire === false &&
          ((m.departements || []).some(function (d) { return d.nom === "Ordre et Accueil"; }) || responsables[m.id] === true);
      }).map(function (m) {
        m.fonctions = fonctions[m.id] || [];
        m.responsable_ordre_accueil = responsables[m.id] === true;
        var dep = (m.departements || []).filter(function (d) { return d.nom === "Ordre et Accueil"; })[0];
        m.departement_principal = !!(dep && dep.principal);
        return m;
      });
    });
  }

  /* ---------- Responsables, fonctions et autorisations ---------- */

  function listerResponsables() {
    return client
      .from("department_leaders")
      .select("member_id, department_id, statut, members!member_id(prenom, nom, photo_path)")
      .then(verifier)
      .then(function (lignes) {
        return lignes.filter(function (l) { return !!l.members; }).map(function (l) {
          var m = Array.isArray(l.members) ? l.members[0] : l.members;
          return {
            membreId: l.member_id,
            deptId: l.department_id,
            statut: l.statut,
            prenom: m ? m.prenom : "",
            nom: m ? m.nom : "",
            photo_path: m ? m.photo_path : null
          };
        });
      });
  }


  /* ---------- Pointage général par département ---------- */
  function listerSessionsPointageGeneral(departementId) {
    return client.from("department_attendance_sessions")
      .select("id, department_id, title, service_date, start_time, created_at, attendance:department_attendance(id, member_id, status, marked_at, updated_at, marked_by, member:members!department_attendance_member_id_fkey(prenom, nom), actor:members!department_attendance_marked_by_fkey(prenom, nom))")
      .eq("department_id", departementId)
      .order("service_date", { ascending: false })
      .order("start_time", { ascending: false })
      .limit(40).then(verifier);
  }
  function creerSessionPointageGeneral(payload) {
    return client.from("department_attendance_sessions").insert(payload)
      .select("id, department_id, title, service_date, start_time, created_at").single().then(verifier);
  }
  function enregistrerPointageGeneral(payload) {
    return client.from("department_attendance")
      .upsert(payload, { onConflict: "session_id,member_id" })
      .select("id, session_id, department_id, member_id, status, marked_at, updated_at, marked_by")
      .single().then(verifier);
  }
  function listerAutorisationsPointageGeneral(departementId) {
    return client.from("department_attendance_authorizations")
      .select("id, department_id, member_id, granted_at, revoked_at, member:members!department_attendance_authorizations_member_id_fkey(prenom, nom), grantor:members!department_attendance_authorizations_granted_by_fkey(prenom, nom), revoker:members!department_attendance_authorizations_revoked_by_fkey(prenom, nom)")
      .eq("department_id", departementId).order("granted_at", { ascending: false }).limit(200).then(verifier);
  }
  function autoriserPointageGeneral(departementId, membreId) {
    return client.from("department_attendance_authorizations")
      .insert({ department_id: departementId, member_id: membreId })
      .select("id").single().then(verifier);
  }
  function retirerAutorisationPointageGeneral(id) {
    return client.from("department_attendance_authorizations")
      .update({ revoked_at: new Date().toISOString() }).eq("id", id)
      .is("revoked_at", null).select("id").single().then(verifier);
  }
  function listerHistoriquePointageGeneral(sessionId) {
    return client.from("department_attendance_events")
      .select("id, old_status, new_status, action, event_at, member:members!department_attendance_events_member_id_fkey(prenom, nom), actor:members!department_attendance_events_actor_id_fkey(prenom, nom)")
      .eq("session_id", sessionId).order("event_at", { ascending: false }).limit(500).then(verifier);
  }
  function listerHistoriqueAutorisationsPointageGeneral(departementId) {
    return client.from("department_attendance_authorization_events")
      .select("id, action, event_at, member:members!department_attendance_authorization_events_member_id_fkey(prenom, nom), actor:members!department_attendance_authorization_events_actor_id_fkey(prenom, nom)")
      .eq("department_id", departementId).order("event_at", { ascending: false }).limit(200).then(verifier);
  }

  function listerEntreesDepartement(departementId) {
    return client
      .from("department_entries")
      .select("id, department_id, entry_type, title, description, status, starts_at, due_at, assigned_member_id, created_by, updated_by, created_at, updated_at, assigned_member:members!department_entries_assigned_member_id_fkey(prenom, nom), task_progress:department_task_progress(entry_id, status, assigned_member_id, updated_at, assigned_member:members!department_task_progress_assigned_member_id_fkey(prenom, nom))")
      .eq("department_id", departementId)
      .order("created_at", { ascending: false })
      .limit(100)
      .then(verifier);
  }

  function creerEntreeDepartement(payload) {
    return client
      .from("department_entries")
      .insert(payload)
      .select("id, department_id, entry_type, title, description, status, starts_at, due_at, assigned_member_id, created_by, updated_by, created_at, updated_at")
      .single()
      .then(verifier);
  }

  function modifierEntreeDepartement(id, changements) {
    return client
      .from("department_entries")
      .update(changements)
      .eq("id", id)
      .select("id, department_id, entry_type, title, description, status, starts_at, due_at, assigned_member_id, created_by, updated_by, created_at, updated_at")
      .single()
      .then(verifier);
  }

  function listerMesTachesDepartement(membreId) {
    return client
      .from("department_task_progress")
      .select("entry_id, department_id, assigned_member_id, status, updated_at, department_entries!inner(id, title, description, due_at, created_at, departments(nom))")
      .eq("assigned_member_id", membreId)
      .order("updated_at", { ascending: false })
      .limit(100)
      .then(verifier);
  }

  function modifierStatutTacheDepartement(entryId, status) {
    return client
      .from("department_task_progress")
      .update({ status: status })
      .eq("entry_id", entryId)
      .select("entry_id, status, assigned_member_id, updated_at")
      .single()
      .then(verifier);
  }

  function listerHistoriqueEntreesDepartement(departementId) {
    return client
      .from("department_entry_events")
      .select("id, entry_id, department_id, action, actor_id, event_at, old_values, new_values, members!department_entry_events_actor_id_fkey(prenom, nom)")
      .eq("department_id", departementId)
      .order("event_at", { ascending: false })
      .limit(50)
      .then(verifier);
  }

  function listerPasteurs() {
    return client.rpc("liste_pasteurs").then(verifier);
  }

  function nommerResponsable(membreId, departements) {
    return client
      .rpc("nommer_responsable", { p_member: membreId, p_departements: departements })
      .then(verifier);
  }

  function retirerResponsable(membreId, departementId) {
    return client
      .rpc("retirer_responsable", { p_member: membreId, p_departement: departementId })
      .then(verifier);
  }

  function chargerFonctions(membreId) {
    return client
      .from("member_functions")
      .select("fonction")
      .eq("member_id", membreId)
      .then(verifier)
      .then(function (lignes) {
        return lignes.map(function (l) { return l.fonction; });
      });
  }

  function chargerAutorisations(membreId) {
    return Promise.all([
      client.from("autorisations_catalogue").select("code, libelle, description"),
      client.from("member_permissions").select("permission").eq("member_id", membreId)
    ]).then(function (r) {
      return {
        catalogue: verifier(r[0]),
        accordees: verifier(r[1]).map(function (l) { return l.permission; })
      };
    });
  }

  function definirFonctions(membreId, fonctions) {
    return client
      .rpc("definir_fonctions", { p_member: membreId, p_fonctions: fonctions })
      .then(verifier);
  }

  function definirAutorisation(membreId, code, actif) {
    return client
      .rpc("definir_autorisation", { p_member: membreId, p_code: code, p_actif: actif })
      .then(verifier);
  }

  /* ---------- Aide et support ---------- */

  function creerTicket(sujet, description, contexte) {
    return client
      .rpc("creer_ticket", { p_sujet: sujet, p_description: description, p_contexte: contexte || null })
      .then(verifier);
  }

  function listerMesTickets(membreId) {
    return client
      .from("tickets_support")
      .select("id, sujet, description, contexte, statut, created_at, auteur")
      .eq("auteur", membreId)
      .then(verifier);
  }

  function listerTicketsRecus() {
    return client
      .from("tickets_support")
      .select("id, sujet, description, contexte, statut, created_at, auteur, members!auteur(prenom, nom)")
      .then(verifier)
      .then(function (lignes) {
        return lignes.map(function (l) {
          var m = Array.isArray(l.members) ? l.members[0] : l.members;
          l.prenom = m ? m.prenom : "";
          l.nom = m ? m.nom : "";
          delete l.members;
          return l;
        });
      });
  }

  function listerMessagesTicket(ticketId) {
    return client
      .from("messages_support")
      .select("id, expediteur, du_support, contenu, created_at")
      .eq("ticket_id", ticketId)
      .then(verifier);
  }

  function envoyerMessageTicket(ticketId, contenu) {
    return client
      .rpc("envoyer_message_support", { p_ticket: ticketId, p_contenu: contenu })
      .then(verifier);
  }

  function changerStatutTicket(ticketId, statut) {
    return client
      .rpc("changer_statut_ticket", { p_ticket: ticketId, p_statut: statut })
      .then(verifier);
  }

  /* ---------- Contacts de l'Église ---------- */

  function listerParametres() {
    return Promise.all([
      client.from("parametres_eglise").select("*").eq("id", 1).maybeSingle(),
      client.from("reseaux_sociaux").select("id, nom, url")
    ]).then(function (r) {
      return { ligne: verifier(r[0]), reseaux: verifier(r[1]) };
    });
  }

  function modifierParametres(champs) {
    return client
      .from("parametres_eglise")
      .update(champs)
      .eq("id", 1)
      .select("id")
      .then(verifier)
      .then(function (lignes) {
        if (!lignes || lignes.length === 0) {
          throw new Error("permission denied");
        }
      });
  }

  function ajouterReseau(nom, url) {
    return client
      .from("reseaux_sociaux")
      .insert({ nom: nom, url: url })
      .select("id")
      .then(verifier)
      .then(function (lignes) {
        if (!lignes || lignes.length === 0) {
          throw new Error("permission denied");
        }
      });
  }

  function retirerReseau(id) {
    return client
      .from("reseaux_sociaux")
      .delete()
      .eq("id", id)
      .select("id")
      .then(verifier)
      .then(function (lignes) {
        if (!lignes || lignes.length === 0) {
          throw new Error("permission denied");
        }
      });
  }

  /* ---------- Sujets de prière ---------- */

  function listerMesSujets(membreId) {
    return client
      .from("sujets_priere")
      .select("id, contenu, statut, created_at, auteur")
      .eq("auteur", membreId)
      .then(verifier);
  }

  function listerSujetsRecus() {
    return client
      .from("sujets_priere")
      .select("id, contenu, statut, created_at, auteur, members!auteur(prenom, nom, photo_path)")
      .then(verifier)
      .then(function (lignes) {
        return lignes.map(function (l) {
          var m = Array.isArray(l.members) ? l.members[0] : l.members;
          l.prenom = m ? m.prenom : "";
          l.nom = m ? m.nom : "";
          l.photo_path = m ? m.photo_path : null;
          delete l.members;
          return l;
        });
      });
  }

  function creerSujet(contenu) {
    return client
      .from("sujets_priere")
      .insert({ contenu: contenu })
      .select("id")
      .then(verifier)
      .then(function (lignes) {
        if (!lignes || lignes.length === 0) {
          throw new Error("permission denied");
        }
        return lignes[0].id;
      });
  }

  function modifierSujet(id, contenu) {
    return client
      .from("sujets_priere")
      .update({ contenu: contenu })
      .eq("id", id)
      .select("id")
      .then(verifier)
      .then(function (lignes) {
        if (!lignes || lignes.length === 0) {
          throw new Error("permission denied");
        }
      });
  }

  function supprimerSujet(id) {
    return client
      .from("sujets_priere")
      .delete()
      .eq("id", id)
      .select("id")
      .then(verifier)
      .then(function (lignes) {
        if (!lignes || lignes.length === 0) {
          throw new Error("permission denied");
        }
      });
  }

  function changerStatutPriere(id, statut) {
    return client.rpc("changer_statut_priere", { p_id: id, p_statut: statut }).then(verifier);
  }

  function listerMessagesPriere(sujetId) {
    return client
      .from("messages_priere")
      .select("id, expediteur, contenu, created_at")
      .eq("sujet_id", sujetId)
      .then(verifier);
  }

  function envoyerMessagePriere(sujetId, contenu) {
    return client
      .from("messages_priere")
      .insert({ sujet_id: sujetId, contenu: contenu })
      .select("id")
      .then(verifier)
      .then(function (lignes) {
        if (!lignes || lignes.length === 0) {
          throw new Error("permission denied");
        }
      });
  }

  /* ---------- Événements ---------- */

  var COLONNES_EVENEMENT = "id, titre, description, date_debut, date_fin, heure_debut, lieu, infos, statut, bilan, bilan_updated_at, bilan_updated_by, created_at, updated_at";

  function listerEvenements() {
    return client.from("evenements").select(COLONNES_EVENEMENT).then(verifier);
  }

  function creerEvenement(champs) {
    return client
      .from("evenements")
      .insert(champs)
      .select("id")
      .then(verifier)
      .then(function (lignes) {
        if (!lignes || lignes.length === 0) {
          throw new Error("permission denied");
        }
        return lignes[0].id;
      });
  }

  function modifierEvenement(id, champs) {
    return client
      .from("evenements")
      .update(champs)
      .eq("id", id)
      .select("id")
      .then(verifier)
      .then(function (lignes) {
        if (!lignes || lignes.length === 0) {
          throw new Error("permission denied");
        }
      });
  }

  function listerDepartementsEvenement() {
    return client.from("departments").select("id, nom").order("nom").then(verifier);
  }

  function listerMembresEvenement() {
    return client.from("members")
      .select("id, nom, prenom")
      .eq("statut", "membre")
      .eq("compte_actif", true)
      .eq("mdp_temporaire", false)
      .not("user_id", "is", null)
      .order("nom")
      .order("prenom")
      .then(verifier);
  }

  function listerCiblageEvenement(evenementId) {
    return Promise.all([
      client.from("evenement_departements").select("department_id").eq("evenement_id", evenementId),
      client.from("evenement_participants").select("member_id").eq("evenement_id", evenementId)
    ]).then(function (reponses) {
      return {
        departmentIds: verifier(reponses[0]).map(function (x) { return x.department_id; }),
        memberIds: verifier(reponses[1]).map(function (x) { return x.member_id; })
      };
    });
  }

  function listerRapporteursEvenement(evenementId) {
    return client.rpc("lister_rapporteurs_evenement", { p_event_id: evenementId }).then(verifier);
  }

  function peutRedigerBilanEvenement(evenementId) {
    return client.rpc("peut_rediger_bilan_evenement", { p_event_id: evenementId }).then(verifier);
  }

  function enregistrerBilanEvenement(evenementId, bilan) {
    return client.rpc("enregistrer_bilan_evenement", { p_event_id: evenementId, p_bilan: bilan || "" }).then(verifier);
  }

  function enregistrerEvenement(champs, ciblage, evenementId, rapporteurIds) {
    ciblage = ciblage || {};
    return client.rpc("enregistrer_evenement_avec_rapporteurs", {
      p_event_id: evenementId || null,
      p_titre: champs.titre,
      p_description: champs.description || null,
      p_date_debut: champs.date_debut,
      p_date_fin: champs.date_fin || null,
      p_heure_debut: champs.heure_debut || null,
      p_lieu: champs.lieu || null,
      p_infos: champs.infos || null,
      p_statut: champs.statut || "programme",
      p_department_ids: ciblage.departmentIds || [],
      p_member_ids: ciblage.memberIds || [],
      p_rapporteur_ids: rapporteurIds || []
    }).then(verifier);
  }

  function supprimerEvenement(id) {
    return client
      .from("evenements")
      .delete()
      .eq("id", id)
      .select("id")
      .then(verifier)
      .then(function (lignes) {
        if (!lignes || lignes.length === 0) {
          throw new Error("permission denied");
        }
      });
  }

  /* ---------- Statut des membres ---------- */

  function listerSuivisVisiteur(membreId) {
    return client.from("visitor_followups")
      .select("id, contact_date, channel, outcome, notes, created_at")
      .eq("member_id", membreId)
      .order("contact_date", { ascending: false })
      .then(verifier);
  }

  function ajouterSuiviVisiteur(membreId, suivi) {
    return client.from("visitor_followups")
      .insert({
        member_id: membreId,
        channel: suivi.channel,
        outcome: suivi.outcome,
        notes: suivi.notes || null
      })
      .select("id, contact_date, channel, outcome, notes, created_at")
      .single()
      .then(verifier);
  }

  function convertirVisiteur(membreId, email, principal, secondaires) {
    return client
      .rpc("convertir_visiteur", {
        p_member: membreId,
        p_email: email,
        p_dept_principal: principal,
        p_dept_secondaires: secondaires
      })
      .then(verifier);
  }

  function desactiverMembre(membreId) {
    return client.rpc("desactiver_membre", { p_member: membreId }).then(verifier);
  }

  function reactiverMembre(membreId) {
    return client.rpc("reactiver_membre", { p_member: membreId }).then(verifier);
  }

  function supprimerMembre(membreId) {
    return appelerFonction(FONCTION_SUPPRIMER_MEMBRE, { membre_id: membreId });
  }

  /* ---------- Fonctions serveur (accès et mot de passe) ---------- */

  function appelerFonction(nom, corps) {
    return client.functions.invoke(nom, { body: corps }).then(function (r) {
      if (!r.error) {
        return r.data;
      }
      var contexte = r.error.context;
      if (contexte && typeof contexte.json === "function") {
        return contexte.json().then(
          function (j) {
            var e = new Error((j && j.error) || "Une erreur est survenue. Veuillez réessayer.");
            e.code = "FN";
            throw e;
          },
          function () { throw r.error; }
        );
      }
      throw r.error;
    });
  }

  function creerCompte(membreId, email, action) {
    return appelerFonction(FONCTION_CREER_COMPTE, {
      membre_id: membreId,
      email: email || null,
      action: action || "creer"
    });
  }

  function chargerStatutAcces(membreId) {
    return appelerFonction(FONCTION_STATUT_ACCES, { membre_id: membreId });
  }

  function demanderCode(email) {
    return appelerFonction(FONCTION_REINITIALISER_MDP, { action: "demander", email: email });
  }

  function reinitialiserMdp(email, code, motDePasse) {
    return appelerFonction(FONCTION_REINITIALISER_MDP, {
      action: "verifier",
      email: email,
      code: code,
      password: motDePasse
    });
  }

  function changerMdpInitial(motDePasse) {
    return appelerFonction(FONCTION_CHANGER_MDP, { password: motDePasse });
  }

  /* ---------- Photos de profil ---------- */

  function envoyerPhoto(membreId, blob, ancienChemin) {
    var chemin = membreId + "/" + Date.now() + ".jpg";
    var depot = client.storage.from("avatars");

    return depot
      .upload(chemin, blob, { contentType: "image/jpeg", upsert: false })
      .then(function (r) {
        if (r.error) { throw r.error; }
        return modifierMembre(membreId, { photo_path: chemin }).catch(function (err) {
          depot.remove([chemin]);
          throw err;
        });
      })
      .then(function () {
        if (ancienChemin) {
          depot.remove([ancienChemin]);
        }
        return chemin;
      });
  }

  /* ---------- Familles et enfants ---------- */

  function chargerFamille(membreId) {
    return Promise.all([
      client.from("member_family_profiles")
        .select("member_id, spouse_member_id, spouse_name, has_children")
        .eq("member_id", membreId).maybeSingle(),
      client.from("family_children")
        .select("id, parent_member_id, second_parent_member_id, first_name, last_name, date_of_birth, photo_path, created_at")
        .or("parent_member_id.eq." + membreId + ",second_parent_member_id.eq." + membreId)
        .order("date_of_birth", { ascending: true })
    ]).then(function (r) {
      return { profil: verifier(r[0]), enfants: verifier(r[1]) || [] };
    });
  }

  function enregistrerProfilFamille(membreId, profil) {
    return client.from("member_family_profiles")
      .upsert({
        member_id: membreId,
        spouse_member_id: profil.spouse_member_id || null,
        spouse_name: profil.spouse_name || null,
        has_children: profil.has_children === true,
        updated_at: new Date().toISOString()
      }, { onConflict: "member_id" })
      .select("member_id")
      .single()
      .then(verifier);
  }

  function ajouterEnfant(membreId, enfant) {
    return client.from("family_children")
      .insert({
        parent_member_id: membreId,
        second_parent_member_id: enfant.second_parent_member_id || null,
        first_name: enfant.first_name,
        last_name: enfant.last_name,
        date_of_birth: enfant.date_of_birth
      })
      .select("id, parent_member_id, second_parent_member_id, first_name, last_name, date_of_birth, photo_path, created_at")
      .single()
      .then(verifier);
  }

  function modifierEnfant(enfantId, champs) {
    return client.from("family_children")
      .update(champs)
      .eq("id", enfantId)
      .select("id")
      .single()
      .then(verifier);
  }

  function supprimerEnfant(enfantId) {
    return client.from("family_children").select("id, photo_path").eq("id", enfantId).maybeSingle()
      .then(verifier)
      .then(function (enfant) {
        if (!enfant) return null;
        var suppression = enfant.photo_path
          ? client.storage.from("avatars").remove([enfant.photo_path]).then(function (r) { if (r.error) throw r.error; })
          : Promise.resolve();
        return suppression.then(function () {
          return client.from("family_children").delete().eq("id", enfantId).select("id").then(verifier);
        });
      });
  }

  function listerFamilles() {
    return Promise.all([
      client.from("member_family_profiles").select("member_id, spouse_member_id, spouse_name, has_children, updated_at"),
      client.from("family_children").select("id, parent_member_id, second_parent_member_id, first_name, last_name, date_of_birth, photo_path").order("date_of_birth", { ascending: true }),
      listerMembres()
    ]).then(function (r) {
      return { profils: verifier(r[0]) || [], enfants: verifier(r[1]) || [], membres: r[2] || [] };
    });
  }

  function listerEnfantsEcodim() {
    return client.from("family_children")
      .select("id, parent_member_id, second_parent_member_id, first_name, last_name, date_of_birth, photo_path, created_at, parent:members!family_children_parent_member_id_fkey(prenom, nom), second_parent:members!family_children_second_parent_member_id_fkey(prenom, nom)")
      .order("date_of_birth", { ascending: true })
      .then(verifier);
  }

  function envoyerPhotoEnfant(enfantId, blob, ancienChemin) {
    var chemin = "children/" + enfantId + "/" + Date.now() + ".jpg";
    var depot = client.storage.from("avatars");
    return depot.upload(chemin, blob, { contentType: "image/jpeg", upsert: false })
      .then(function (r) {
        if (r.error) throw r.error;
        return modifierEnfant(enfantId, { photo_path: chemin }).catch(function (err) {
          depot.remove([chemin]);
          throw err;
        });
      })
      .then(function () {
        if (ancienChemin) depot.remove([ancienChemin]);
        return chemin;
      });
  }

  function urlsPhotos(chemins) {
    if (!chemins.length) {
      return Promise.resolve({});
    }
    return client.storage
      .from("avatars")
      .createSignedUrls(chemins, 3600)
      .then(verifier)
      .then(function (lignes) {
        var carte = {};
        lignes.forEach(function (l) {
          if (l.signedUrl && !l.error) { carte[l.path] = l.signedUrl; }
        });
        return carte;
      });
  }

  function definirDepartements(membreId, principal, secondaires) {
    return client
      .rpc("definir_departements", {
        p_member: membreId,
        p_principal: principal,
        p_secondaires: secondaires
      })
      .then(verifier);
  }

  /* ---------- Notifications Push (FCM) ---------- */

  function enregistrerAppareilPush(installationId, plateforme, agent) {
    return client.rpc("register_push_device", {
      p_installation_id: installationId,
      p_platform: plateforme,
      p_user_agent: agent || null
    }).then(verifier);
  }

  function desactiverAppareilPush(installationId) {
    return client.rpc("disable_push_device", { p_installation_id: installationId }).then(verifier);
  }

  // Vérifie l'autorisation du compte courant sans jamais la créer.
  function appareilPushAutorise(installationId) {
    if (!installationId) { return Promise.resolve(false); }
    return client.rpc("push_device_is_registered", {
      p_installation_id: installationId
    }).then(verifier).then(function (autorise) {
      return autorise === true;
    });
  }

  // Un renouvellement FCM ne met à jour que les associations déjà autorisées.
  function actualiserAppareilPush(installationId, plateforme, agent) {
    return appareilPushAutorise(installationId).then(function (autorise) {
      if (!autorise) { return false; }
      return enregistrerAppareilPush(installationId, plateforme, agent);
    });
  }

  function listerNotifications() {
    return client
      .from("sion_notifications")
      .select("id, title, body, module, programme_id, payload, created_at, read_at")
      .order("created_at", { ascending: false })
      .limit(1000)
      .then(verifier);
  }

  function marquerNotificationLue(notificationId) {
    return client
      .from("sion_notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("id", notificationId)
      .is("read_at", null)
      .select("id, read_at")
      .then(verifier)
      .then(function (lignes) {
        if (lignes && lignes.length) return lignes[0];
        return client
          .from("sion_notifications")
          .select("id, read_at")
          .eq("id", notificationId)
          .maybeSingle()
          .then(verifier)
          .then(function (notification) {
            if (!notification || !notification.read_at) {
              throw new Error("Impossible de confirmer la lecture de cette notification.");
            }
            return notification;
          });
      });
  }

    function listerNotificationsMusique() {
    return client
      .from("music_notifications")
      .select("id, programme_id, event_type, title, body, created_at, read_at")
      .order("created_at", { ascending: false })
      .limit(100)
      .then(verifier);
  }

  function marquerNotificationMusiqueLue(notificationId) {
    return client
      .from("music_notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("id", notificationId)
      .is("read_at", null)
      .select("id, read_at")
      .then(verifier)
      .then(function (lignes) {
        if (lignes && lignes.length) return lignes[0];

        // Une autre ouverture a peut-être déjà marqué la notification.
        return client
          .from("music_notifications")
          .select("id, read_at")
          .eq("id", notificationId)
          .maybeSingle()
          .then(verifier)
          .then(function (notification) {
            if (!notification || !notification.read_at) {
              throw new Error("Impossible de confirmer la lecture de cette notification.");
            }
            return notification;
          });
      });
  }


  /* ---------- Module Musique : programmes, participants et chants ---------- */

  function listerMembresMusique() {
    return listerMembres().then(function (membres) {
      return membres.filter(function (m) {
        return m.statut === "membre" && m.compte_actif === true &&
          (m.departements || []).some(function (d) {
            return d.nom === "Groupe musical";
          });
      });
    });
  }

  function listerPointagesMusique(programmeId) {
    return client.from("music_attendance")
      .select("id, programme_id, member_id, status, marked_at, updated_at, member:members!music_attendance_member_id_fkey(id, nom, prenom), auteur:members!music_attendance_marked_by_fkey(id, nom, prenom)")
      .eq("programme_id", programmeId)
      .order("marked_at", { ascending: true })
      .then(verifier);
  }

  function enregistrerPointageMusique(programmeId, membreId, status) {
    return client.from("music_attendance")
      .upsert({ programme_id: programmeId, member_id: membreId, status: status },
        { onConflict: "programme_id,member_id" })
      .select("id, programme_id, member_id, status, marked_at, updated_at")
      .single().then(verifier);
  }

  function listerHistoriquePointagesMusique(programmeId) {
    return client.from("music_attendance_events")
      .select("id, programme_id, member_id, old_status, new_status, actor_id, event_at, action, membre:members!music_attendance_events_member_id_fkey(prenom, nom), auteur:members!music_attendance_events_actor_id_fkey(prenom, nom)")
      .eq("programme_id", programmeId)
      .order("event_at", { ascending: false }).limit(200).then(verifier);
  }

  function listerAutorisationsPointageMusique() {
    return client.from("music_attendance_authorizations")
      .select("id, member_id, granted_at, revoked_at, membre:members!music_attendance_authorizations_member_id_fkey(prenom, nom)")
      .order("granted_at", { ascending: false }).then(verifier);
  }

  function accorderAutorisationPointageMusique(membreId) {
    return client.from("music_attendance_authorizations")
      .insert({ member_id: membreId })
      .select("id").single().then(verifier);
  }

  function retirerAutorisationPointageMusique(id) {
    return client.from("music_attendance_authorizations")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", id).is("revoked_at", null)
      .select("id").then(verifier).then(verifierLignesModifiees);
  }

  function listerHistoriqueAutorisationsPointageMusique() {
    return client.from("music_attendance_authorization_events")
      .select("id, authorization_id, member_id, action, actor_id, event_at, membre:members!music_attendance_authorization_events_member_id_fkey(prenom, nom), auteur:members!music_attendance_authorization_events_actor_id_fkey(prenom, nom)")
      .order("event_at", { ascending: false }).limit(100).then(verifier);
  }

  function listerDisponibilitesMusique(dateDebut, dateFin) {
    var requete = client.from("music_availability")
      .select("id, member_id, availability_date, starts_at, ends_at, status, note, updated_at, membre:members!music_availability_member_id_fkey(prenom, nom)")
      .is("archived_at", null).order("availability_date", { ascending: true }).order("starts_at", { ascending: true });
    if (dateDebut) requete = requete.gte("availability_date", dateDebut);
    if (dateFin) requete = requete.lte("availability_date", dateFin);
    return requete.limit(500).then(verifier);
  }

  function enregistrerDisponibiliteMusique(p) {
    var donnees = {
      availability_date: p.date, starts_at: p.debut, ends_at: p.fin,
      status: p.status, note: p.note || null
    };
    var requete = p.id
      ? client.from("music_availability").update(donnees).eq("id", p.id)
      : client.from("music_availability").insert(Object.assign(donnees, { member_id: p.member_id }));
    return requete.select("id").single().then(verifier);
  }

  function supprimerDisponibiliteMusique(id) {
    return client.from("music_availability").update({ archived_at: new Date().toISOString() })
      .eq("id", id).is("archived_at", null).select("id")
      .then(verifier).then(verifierLignesModifiees);
  }

  function listerHistoriqueDisponibilitesMusique(disponibiliteId) {
    return client.from("music_availability_events")
      .select("id, availability_id, member_id, old_status, new_status, old_date, new_date, old_starts_at, new_starts_at, old_ends_at, new_ends_at, actor_id, event_at, action, auteur:members!music_availability_events_actor_id_fkey(prenom, nom)")
      .eq("availability_id", disponibiliteId)
      .order("event_at", { ascending: false }).limit(100).then(verifier);
  }

  /* ---------- Cotisations du Groupe musical ---------- */

  function listerBaremesCotisationsMusique() {
    return client.from("music_member_dues")
      .select("id, member_id, effective_month, monthly_amount, created_by, created_at, membre:members!music_member_dues_member_id_fkey(prenom, nom), auteur:members!music_member_dues_created_by_fkey(prenom, nom)")
      .order("effective_month", { ascending: false }).limit(1000).then(verifier);
  }

  function listerHistoriqueBaremesCotisationsMusique() {
    return client.from("music_member_dues_events")
      .select("id, dues_id, member_id, effective_month, monthly_amount, actor_id, event_at, membre:members!music_member_dues_events_member_id_fkey(prenom, nom), auteur:members!music_member_dues_events_actor_id_fkey(prenom, nom)")
      .order("event_at", { ascending: false }).limit(200).then(verifier);
  }

  function listerEcrituresCotisationsMusique() {
    return client.from("music_contribution_entries")
      .select("id, member_id, entry_type, period_month, amount, payment_method, transaction_reference, note, reverses_entry_id, recorded_by, recorded_at, membre:members!music_contribution_entries_member_id_fkey(prenom, nom), auteur:members!music_contribution_entries_recorded_by_fkey(prenom, nom)")
      .order("recorded_at", { ascending: false }).limit(1000).then(verifier);
  }

  function enregistrerBaremeCotisationMusique(p) {
    return client.from("music_member_dues")
      .insert({ member_id: p.member_id, effective_month: p.effective_month, monthly_amount: p.monthly_amount })
      .select("id").single().then(verifier);
  }

  function enregistrerPaiementCotisationMusique(p) {
    return client.from("music_contribution_entries")
      .insert({
        member_id: p.member_id, entry_type: p.entry_type,
        period_month: p.entry_type === "mensuelle" ? p.period_month : null,
        amount: p.amount, payment_method: p.payment_method,
        transaction_reference: p.transaction_reference || null, note: p.note || null
      }).select("id").single().then(verifier);
  }

  function annulerPaiementCotisationMusique(id, raison) {
    return client.from("music_contribution_entries").select("*").eq("id", id).single()
      .then(verifier).then(function (original) {
        if (original.amount <= 0) throw new Error("Seul un paiement initial peut être annulé.");
        return client.from("music_contribution_entries").insert({
          member_id: original.member_id, entry_type: original.entry_type,
          period_month: original.period_month, amount: -original.amount,
          reverses_entry_id: original.id, note: raison || "Annulation/correction"
        }).select("id").single().then(verifier);
      });
  }

  function listerAutorisationsCotisationsMusique() {
    return client.from("music_finance_authorizations")
      .select("id, member_id, granted_at, revoked_at, membre:members!music_finance_authorizations_member_id_fkey(prenom, nom)")
      .order("granted_at", { ascending: false }).then(verifier);
  }

  function accorderAutorisationCotisationsMusique(memberId) {
    return client.from("music_finance_authorizations").insert({ member_id: memberId })
      .select("id").single().then(verifier);
  }

  function retirerAutorisationCotisationsMusique(id) {
    return client.from("music_finance_authorizations").update({ revoked_at: new Date().toISOString() })
      .eq("id", id).is("revoked_at", null).select("id").then(verifier).then(verifierLignesModifiees);
  }

  function listerHistoriqueAutorisationsCotisationsMusique() {
    return client.from("music_finance_authorization_events")
      .select("id, member_id, action, actor_id, event_at, membre:members!music_finance_authorization_events_member_id_fkey(prenom, nom), auteur:members!music_finance_authorization_events_actor_id_fkey(prenom, nom)")
      .order("event_at", { ascending: false }).limit(100).then(verifier);
  }

  function listerHistoriqueCotisationsMusique() {
    return client.from("music_contribution_entry_events")
      .select("id, entry_id, member_id, entry_type, period_month, amount, payment_method, transaction_reference, reverses_entry_id, actor_id, event_at, membre:members!music_contribution_entry_events_member_id_fkey(prenom, nom), auteur:members!music_contribution_entry_events_actor_id_fkey(prenom, nom)")
      .order("event_at", { ascending: false }).limit(200).then(verifier);
  }

  function listerDepensesMusique() {
    return client.from("music_expense_entries")
      .select("id, category, description, beneficiary, expense_date, amount, payment_method, transaction_reference, receipt_reference, note, reverses_expense_id, recorded_by, recorded_at, auteur:members!music_expense_entries_recorded_by_fkey(prenom, nom)")
      .order("expense_date", { ascending: false })
      .order("recorded_at", { ascending: false }).limit(1000).then(verifier);
  }

  function listerHistoriqueDepensesMusique() {
    return client.from("music_expense_entry_events")
      .select("id, expense_id, category, description, beneficiary, expense_date, amount, payment_method, transaction_reference, receipt_reference, note, reverses_expense_id, actor_id, event_at, auteur:members!music_expense_entry_events_actor_id_fkey(prenom, nom)")
      .order("event_at", { ascending: false }).limit(500).then(verifier);
  }

  function enregistrerDepenseMusique(p) {
    return client.from("music_expense_entries")
      .insert({
        category: p.category,
        description: p.description,
        beneficiary: p.beneficiary || null,
        expense_date: p.expense_date,
        amount: p.amount,
        payment_method: p.payment_method,
        transaction_reference: p.transaction_reference || null,
        receipt_reference: p.receipt_reference || null,
        note: p.note || null
      }).select("id").single().then(verifier);
  }

  function annulerDepenseMusique(id, raison) {
    return client.from("music_expense_entries").select("*").eq("id", id).single()
      .then(verifier).then(function (original) {
        if (original.amount <= 0) throw new Error("Seule une dépense initiale peut être annulée.");
        return client.from("music_expense_entries").insert({
          category: original.category,
          description: original.description,
          beneficiary: original.beneficiary,
          expense_date: new Date().toISOString().slice(0, 10),
          amount: -original.amount,
          receipt_reference: original.receipt_reference,
          note: raison || "Annulation/correction",
          reverses_expense_id: original.id
        }).select("id").single().then(verifier);
      });
  }

  function verifierLignesModifiees(lignes) {
    if (!lignes || lignes.length === 0) {
      throw new Error("permission denied");
    }
    return lignes;
  }

  function listerProgrammesMusique() {
    return client.from("music_programmes")
      .select("id, date_programme, heure_debut, type_programme, statut, titre, notes, repertoire_statut, repertoire_valide_par, repertoire_valide_le, cree_par, cree_le, modifie_par, modifie_le")
      .order("date_programme", { ascending: false })
      .order("heure_debut", { ascending: false })
      .limit(100)
      .then(verifier);
  }

  function creerProgrammeMusiqueV2(p) {
    return client.rpc("creer_programme_collaboratif_musique", {
      p_date: p.date,
      p_heure: p.heure,
      p_type_programme: p.type_programme,
      p_participants: p.participants || []
    }).then(verifier);
  }

  function peutPreparerRepertoireMusique(programmeId) {
    return client.rpc("peut_preparer_repertoire_musique", { p_programme_id: programmeId }).then(verifier);
  }

  function estDelegueRepertoireMusique() {
    return client.rpc("est_delegue_repertoire_musique").then(verifier);
  }

  function listerAutorisationsRepertoireMusique() {
    return client.rpc("lister_delegations_repertoire_musique").then(verifier);
  }

  function accorderAutorisationRepertoireMusique(memberId) {
    return client.rpc("accorder_delegation_repertoire_musique", { p_member_id: memberId }).then(verifier);
  }

  function retirerAutorisationRepertoireMusique(memberId) {
    return client.rpc("retirer_delegation_repertoire_musique", { p_member_id: memberId }).then(verifier);
  }

  function ajouterChantRepertoireMusique(p) {
    return client.rpc("ajouter_chant_programme_musique", {
      p_programme_id: p.programme_id,
      p_song_id: p.song_id || null,
      p_titre: p.titre || null,
      p_lien: p.lien || null,
      p_tonalite: p.tonalite || null,
      p_mode: p.mode || "majeur",
      p_type_prestation: p.type_prestation,
      p_participant_id: p.participant_id,
      p_notes: p.notes || null
    }).then(verifier);
  }

  function modifierTonaliteOccurrenceMusique(occurrenceId, tonalite) {
    return client.rpc("modifier_tonalite_occurrence_musique", {
      p_occurrence_id: occurrenceId, p_tonalite: tonalite || null
    }).then(verifier);
  }

  function validerRepertoireMusique(programmeId) {
    return client.rpc("valider_repertoire_musique", { p_programme_id: programmeId }).then(verifier);
  }

  function listerValidationsMomentsMusique(programmeId) {
    return client.from("music_repertoire_moment_validations")
      .select("type_moment, validated_by, validated_at, validateur:members!music_repertoire_moment_validations_validated_by_fkey(prenom, nom)")
      .eq("programme_id", programmeId)
      .then(verifier);
  }

  function validerMomentRepertoireMusique(programmeId, typeMoment) {
    return client.rpc("valider_moment_repertoire_musique", {
      p_programme_id: programmeId,
      p_type_moment: typeMoment
    }).then(verifier);
  }

  function creerProgrammeMusique(p) {
    return client.from("music_programmes")
      .insert({
        date_programme: p.date,
        heure_debut: p.heure,
        titre: p.titre || null,
        notes: p.notes || null
      })
      .select("id, date_programme, heure_debut, statut, titre, notes")
      .single()
      .then(verifier);
  }

  function creerProgrammeCompletMusique(p) {
    return client.rpc("creer_programme_complet_musique", {
      p_date: p.date,
      p_heure: p.heure,
      p_type_programme: p.type_programme,
      p_titre: p.titre || null,
      p_notes: p.notes || null,
      p_participants: p.participants || [],
      p_chants: p.chants || []
    }).then(verifier);
  }

  function modifierProgrammeMusique(id, p) {
    return client.from("music_programmes")
      .update({
        date_programme: p.date,
        heure_debut: p.heure,
        titre: p.titre || null,
        notes: p.notes || null
      })
      .eq("id", id)
      .select("id")
      .then(verifier)
      .then(verifierLignesModifiees);
  }

  function validerProgrammeMusique(id) {
    return client.rpc("valider_programme_musique", {
      p_programme_id: id
    }).then(verifier);
  }

  function annulerProgrammeMusique(id) {
    return client.rpc("annuler_programme_musique", {
      p_programme_id: id
    }).then(verifier);
  }

  function listerParticipantsMusique(programmeId) {
    return client.from("music_programme_participants")
      .select("id, programme_id, member_id, role, type_lead, ajoute_le, members!music_programme_participants_member_id_fkey(id, nom, prenom)")
      .eq("programme_id", programmeId)
      .order("ajoute_le", { ascending: true })
      .then(verifier)
      .then(function (lignes) {
        return lignes.map(function (l) {
          var m = Array.isArray(l.members) ? l.members[0] : l.members;
          l.membre = m || null;
          delete l.members;
          return l;
        });
      });
  }

  function ajouterParticipantMusique(p) {
    return client.from("music_programme_participants")
      .insert({
        programme_id: p.programme_id,
        member_id: p.member_id,
        role: p.role,
        type_lead: p.role === "lead" ? p.type_lead : null
      })
      .select("id")
      .single()
      .then(verifier);
  }

  function retirerParticipantMusique(id) {
    return client.from("music_song_occurrence_leads")
      .delete()
      .eq("participant_id", id)
      .then(verifier)
      .then(function () {
        return client.from("music_programme_participants")
          .delete()
          .eq("id", id)
          .select("id")
          .then(verifier)
          .then(verifierLignesModifiees);
      });
  }

  function listerChantsMusique() {
    return client.from("music_songs")
      .select("id, titre, tonalite, mode, informations, lien_externe, url_chanson, actif, cree_le, modifie_le")
      .eq("actif", true).order("titre", { ascending: true }).limit(500).then(verifier)
      .then(function (lignes) {
        return lignes.map(function (chant) {
          chant.lien_externe = chant.lien_externe || chant.url_chanson || null;
          delete chant.url_chanson;
          return chant;
        });
      });
  }

  function creerChantMusique(p) {
    return client.rpc("creer_chant_musique", {
      p_titre: p.titre,
      p_lien: p.lien_externe,
      p_tonalite: p.tonalite || null,
      p_mode: p.mode || "majeur"
    }).then(verifier);
  }

  function modifierChantMusique(id, p) {
    return client.from("music_songs")
      .update({
        titre: p.titre,
        tonalite: p.tonalite,
        mode: p.mode,
        informations: p.informations || null
      })
      .eq("id", id)
      .select("id")
      .then(verifier)
      .then(verifierLignesModifiees);
  }

  function archiverChantMusique(id) {
    return client.from("music_songs")
      .update({ actif: false })
      .eq("id", id)
      .select("id")
      .then(verifier)
      .then(verifierLignesModifiees);
  }

  function listerOccurrencesMusique(programmeId) {
    return client.from("music_song_occurrences")
      .select("id, song_id, programme_id, type_prestation, tonalite_utilisee, mode_utilise, ordre, notes, titre_utilise, lien_utilise, ajoute_le, ajoute_par, modifie_par, modifie_le, ajouteur:members!music_song_occurrences_ajoute_par_fkey(prenom, nom), modificateur:members!music_song_occurrences_modifie_par_fkey(prenom, nom), music_song_occurrence_leads(id, participant_id, type_prestation, music_programme_participants!music_occurrence_lead_participant_fk(id, member_id, members!music_programme_participants_member_id_fkey(prenom, nom)))")
      .eq("programme_id", programmeId)
      .order("ordre", { ascending: true, nullsFirst: false })
      .order("ajoute_le", { ascending: true })
      .then(verifier)
      .then(function (lignes) {
        return lignes.map(function (l) {
          l.chant = { id: l.song_id, titre: l.titre_utilise, lien_externe: l.lien_utilise };
          l.ajouteur_nom = l.ajouteur ? [l.ajouteur.prenom,l.ajouteur.nom].filter(Boolean).join(" ") : null;
          l.modificateur_nom = l.modificateur ? [l.modificateur.prenom,l.modificateur.nom].filter(Boolean).join(" ") : null;
          delete l.ajouteur; delete l.modificateur;
          l.responsables = (l.music_song_occurrence_leads || []).map(function (lead) {
            var part = Array.isArray(lead.music_programme_participants) ? lead.music_programme_participants[0] : lead.music_programme_participants;
            var membre = part && (Array.isArray(part.members) ? part.members[0] : part.members);
            return { id: lead.id, participant_id: lead.participant_id, member_id: part ? part.member_id : null,
              type_prestation: lead.type_prestation,
              nom: membre ? [membre.prenom, membre.nom].filter(Boolean).join(" ") : "Lead" };
          });
          delete l.music_song_occurrence_leads;
          return l;
        });
      });
  }

  function listerHistoriqueChantsMusique() {
    return client.from("music_song_occurrences")
      .select("id, song_id, programme_id, type_prestation, tonalite_utilisee, mode_utilise, ordre, ajoute_le, titre_utilise, lien_utilise, music_programmes!music_occurrence_programme_fk!inner(date_programme, heure_debut, titre, repertoire_statut), music_song_occurrence_leads(type_prestation, music_programme_participants!music_occurrence_lead_participant_fk(member_id, members!music_programme_participants_member_id_fkey(prenom, nom)))")
      .eq("music_programmes.repertoire_statut", "valide")
      .order("ajoute_le", { ascending: false }).limit(500).then(verifier)
      .then(function (lignes) {
        return lignes.map(function (l) {
          var programme = Array.isArray(l.music_programmes) ? l.music_programmes[0] : l.music_programmes;
          l.titre_chant = l.titre_utilise || "Chant";
          l.lien_externe = l.lien_utilise || null;
          l.programme = programme || null;
          l.responsables = (l.music_song_occurrence_leads || []).map(function (lead) {
            var part = Array.isArray(lead.music_programme_participants) ? lead.music_programme_participants[0] : lead.music_programme_participants;
            var membre = part && (Array.isArray(part.members) ? part.members[0] : part.members);
            return membre ? [membre.prenom, membre.nom].filter(Boolean).join(" ") : "Lead";
          });
          delete l.music_programmes; delete l.music_song_occurrence_leads;
          return l;
        });
      });
  }


  function listerRecueilChantsMusique() {
    return client.from("music_song_occurrences")
      .select("id, song_id, programme_id, type_prestation, tonalite_utilisee, mode_utilise, ordre, ajoute_le, titre_utilise, music_programmes!music_occurrence_programme_fk!inner(date_programme, heure_debut, titre)")
      .order("ajoute_le", { ascending: false }).limit(1000).then(verifier)
      .then(function (lignes) {
        return lignes.map(function (l) {
          var programme = Array.isArray(l.music_programmes) ? l.music_programmes[0] : l.music_programmes;
          l.titre_chant = l.titre_utilise || "Chant";
          l.programme = programme || null;
          delete l.music_programmes;
          return l;
        });
      });
  }

  function listerBilanLeadsMusique() {
    return client.from("music_song_occurrences")
      .select("id, programme_id, type_prestation, tonalite_utilisee, mode_utilise, titre_utilise, music_programmes!music_occurrence_programme_fk!inner(date_programme, repertoire_statut), music_song_occurrence_leads(type_prestation, music_programme_participants!music_occurrence_lead_participant_fk(member_id, members!music_programme_participants_member_id_fkey(prenom, nom)))")
      .eq("music_programmes.repertoire_statut", "valide")
      .order("ajoute_le", { ascending: false })
      .limit(5000)
      .then(verifier)
      .then(function (lignes) {
        return lignes.map(function (l) {
          var programme = Array.isArray(l.music_programmes) ? l.music_programmes[0] : l.music_programmes;
          var leads = (l.music_song_occurrence_leads || []).map(function (lead) {
            var part = Array.isArray(lead.music_programme_participants) ? lead.music_programme_participants[0] : lead.music_programme_participants;
            var membre = part && (Array.isArray(part.members) ? part.members[0] : part.members);
            return {
              member_id: part ? part.member_id : null,
              nom: membre ? [membre.prenom, membre.nom].filter(Boolean).join(" ") : "Lead",
              type_lead: lead.type_prestation || l.type_prestation
            };
          }).filter(function (lead) { return !!lead.member_id; });
          return {
            id: l.id,
            programme_id: l.programme_id,
            date_programme: programme ? programme.date_programme : null,
            type_prestation: l.type_prestation,
            tonalite_utilisee: l.tonalite_utilisee,
            mode_utilise: l.mode_utilise || "majeur",
            titre_chant: l.titre_utilise || "Chant",
            leads: leads
          };
        });
      });
  }

  function ajouterOccurrenceMusique(p) {
    return client.from("music_song_occurrences")
      .insert({
        song_id: p.song_id,
        programme_id: p.programme_id,
        type_prestation: p.type_prestation,
        tonalite_utilisee: p.tonalite_utilisee,
        mode_utilise: p.mode_utilise || "majeur",
        ordre: p.ordre || null,
        notes: p.notes || null
      })
      .select("id")
      .single()
      .then(verifier)
      .then(function (occurrence) {
        return listerParticipantsMusique(p.programme_id).then(function (participants) {
          var leads = participants.filter(function (part) {
            return part.role === "lead" && part.type_lead === p.type_prestation;
          });
          return Promise.all(leads.map(function (part) {
            return ajouterResponsableOccurrenceMusique({
              occurrence_id: occurrence.id,
              programme_id: p.programme_id,
              type_prestation: p.type_prestation,
              participant_id: part.id
            });
          })).then(function () { return occurrence; });
        });
      });
  }

  function retirerOccurrenceMusique(id) {
    return client.from("music_song_occurrence_leads")
      .delete()
      .eq("occurrence_id", id)
      .then(verifier)
      .then(function () {
        return client.from("music_song_occurrences")
          .delete()
          .eq("id", id)
          .select("id")
          .then(verifier)
          .then(verifierLignesModifiees);
      });
  }

  function ajouterResponsableOccurrenceMusique(p) {
    return client.from("music_song_occurrence_leads")
      .insert({
        occurrence_id: p.occurrence_id,
        programme_id: p.programme_id,
        type_prestation: p.type_prestation,
        participant_id: p.participant_id,
        role: "lead",
        type_lead: p.type_prestation
      })
      .select("id")
      .single()
      .then(verifier);
  }

  function retirerResponsableOccurrenceMusique(id) {
    return client.from("music_song_occurrence_leads")
      .delete()
      .eq("id", id)
      .select("id")
      .then(verifier)
      .then(verifierLignesModifiees);
  }


  /* ---------- Médiathèque ---------- */
  function mediathequeAction(body) {
    return client.functions.invoke("mediatheque", { body: body }).then(function (r) {
      if (r.error) throw new Error(r.data && r.data.error ? r.data.error : r.error.message);
      if (r.data && r.data.error) throw new Error(r.data.error);
      return r.data;
    });
  }
  function listerMediatheque() { return mediathequeAction({action:"list"}); }
  function initialiserMediatheque() { return mediathequeAction({action:"init"}); }
  function publierEnseignementMediatheque(data) { return mediathequeAction(Object.assign({action:"teaching_publish"}, data)); }
  function reagirEnseignementMediatheque(id, emoji) { return mediathequeAction({action:"teaching_react", enseignement_id:id, emoji:emoji}); }
  function commenterEnseignementMediatheque(id, contenu) { return mediathequeAction({action:"teaching_comment", enseignement_id:id, contenu:contenu}); }
  function supprimerFichierMediatheque(id) { return mediathequeAction({action:"delete_file",item_id:id}); }
  function supprimerEvenementMediatheque(id) { return mediathequeAction({action:"delete_event",evenement_id:id}); }
  function creerEvenementMediatheque(data) {
    return client.from("mediatheque_evenements").insert(data).select("*").single().then(function(r){if(r.error)throw r.error;return r.data;});
  }
  function modifierEvenementMediatheque(id,data) {
    return client.from("mediatheque_evenements").update(data).eq("id",id).select("*").single().then(function(r){if(r.error)throw r.error;return r.data;});
  }
  function envoyerFichierMediatheque(file,eventId,type,onProgress,telechargementAutorise) {
    return mediathequeAction({action:"prepare_upload",evenement_id:eventId||null,type_fichier:type,nom_fichier:file.name,type_mime:file.type,taille_octets:file.size,telechargement_autorise:telechargementAutorise!==false})
      .then(function(p){
        var encodedPath=p.path.split("/").map(encodeURIComponent).join("/");
        var url=cfg.SUPABASE_URL+"/storage/v1/object/upload/sign/mediatheque/"+encodedPath+"?token="+encodeURIComponent(p.token);
        return new Promise(function(resolve,reject){
          var xhr=new XMLHttpRequest();
          xhr.open("PUT",url,true);
          xhr.setRequestHeader("Content-Type",file.type);
          xhr.setRequestHeader("cache-control","max-age=3600");
          xhr.upload.onprogress=function(event){
            if(onProgress&&event.lengthComputable)onProgress({loaded:event.loaded,total:event.total,percent:Math.min(100,Math.round(event.loaded/event.total*100))});
          };
          xhr.onload=function(){
            if(xhr.status>=200&&xhr.status<300){resolve();}
            else{
              var detail="Téléversement refusé (HTTP "+xhr.status+").";
              try{var body=JSON.parse(xhr.responseText||"{}");detail=body.message||body.error||detail;}catch(e){}
              reject(new Error(detail));
            }
          };
          xhr.onerror=function(){reject(new Error("Connexion interrompue pendant le téléversement."));};
          xhr.onabort=function(){reject(new Error("Téléversement annulé."));};
          xhr.send(file);
        }).then(function(){return mediathequeAction({action:"confirm_upload",item_id:p.item_id});})
          .catch(function(e){return mediathequeAction({action:"cancel_upload",item_id:p.item_id}).catch(function(){}).then(function(){throw e;});});
      });
  }


  /* ---------- Témoignages ---------- */
  function listerTemoignages() {
    return client.from("temoignages_visibles")
      .select("id,auteur_id,type_temoignage,contenu_texte,audio_path,afficher_nom,statut,soumis_le,decision_par,decision_le,motif_refus,publie_le")
      .order("soumis_le", { ascending: false }).limit(300).then(verifier);
  }
  function deposerTemoignageEcrit(texte, afficherNom) {
    return utilisateur().then(function(u) {
      if (!u) throw new Error("Session absente.");
      return chargerMaFiche(u.id).then(function(ctx) {
        if (!ctx.membre || !ctx.membre.id) throw new Error("Compte membre actif nécessaire.");
        var id = window.crypto && crypto.randomUUID ? crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,function(ch){var r=Math.random()*16|0;return (ch==="x"?r:(r&3|8)).toString(16);});
        return client.from("temoignages").insert({
          id:id,auteur_id:ctx.membre.id,type_temoignage:"ecrit",
          contenu_texte:String(texte||"").trim(),afficher_nom:afficherNom===true
        }).then(verifier).then(function(){
          return client.from("temoignages_visibles").select("id,statut,soumis_le").eq("id",id).single().then(verifier);
        });
      });
    });
  }
  function deposerTemoignageAudio(file, afficherNom) {
    return utilisateur().then(function(u) {
      if (!u) throw new Error("Session absente.");
      return chargerMaFiche(u.id).then(function(ctx) {
        if (!ctx.membre || !ctx.membre.id) throw new Error("Compte membre actif nécessaire.");
        var id = window.crypto && crypto.randomUUID ? crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,function(ch){var r=Math.random()*16|0;return (ch==="x"?r:(r&3|8)).toString(16);});
        var ext = file.type.indexOf("ogg")>=0 ? "ogg" : file.type.indexOf("mp4")>=0 ? "m4a" : file.type.indexOf("mpeg")>=0 ? "mp3" : "webm";
        var path = ctx.membre.id + "/" + id + "." + ext;
        return client.from("temoignages").insert({
          id:id,auteur_id:ctx.membre.id,type_temoignage:"audio",audio_path:path,afficher_nom:afficherNom===true
        }).then(verifier).then(function() {
          return client.storage.from("temoignages-audio").upload(path,file,{contentType:(file.type||"audio/webm").split(";")[0],upsert:false});
        }).then(verifier).then(function(){
          return client.from("temoignages_visibles").select("id,statut,soumis_le").eq("id",id).single().then(verifier);
        });
      });
    });
  }
  function urlAudioTemoignage(path) {
    return client.storage.from("temoignages-audio").createSignedUrl(path,3600)
      .then(verifier).then(function(r){return r.signedUrl;});
  }
  function deciderTemoignage(id, decision, motif) {
    return client.rpc("decider_temoignage",{p_temoignage_id:id,p_decision:decision,p_motif:motif||null}).then(verifier);
  }
  function reagirTemoignage(id, emoji) {
    return client.rpc("react_temoignage",{p_temoignage_id:id,p_emoji:emoji}).then(verifier);
  }
  function listerReactionsTemoignages(ids) {
    if (!ids || !ids.length) return Promise.resolve([]);
    return client.from("temoignage_reactions").select("id,temoignage_id,member_id,emoji,created_at")
      .in("temoignage_id",ids).then(verifier);
  }


  /* ---------- Rendez-vous pastoraux ---------- */
  function listerRdvPastoraux() {
    return client.rpc("lister_rdv_pastoraux").then(verifier);
  }
  function listerCreneauxRdvPastoral(debut, fin) {
    return client.rpc("lister_creneaux_rdv_pastoral",{p_debut:debut,p_fin:fin}).then(verifier);
  }
  function demanderRdvPastoral(debutAt, format, motif, motifVisibleAssistant) {
    return client.rpc("demander_rdv_pastoral",{
      p_debut_at:debutAt,p_format:format,p_motif:motif,
      p_motif_visible_assistant:motifVisibleAssistant===true
    }).then(verifier);
  }
  function traiterRdvPastoral(id, action, nouveauDebut, motif) {
    return client.rpc("traiter_rdv_pastoral_securise",{
      p_rdv_id:id,p_action:action,p_nouveau_debut:nouveauDebut||null,p_motif:motif||null
    }).then(verifier);
  }
  function annulerRdvPastoral(id) {
    return client.rpc("annuler_rdv_pastoral",{p_rdv_id:id}).then(verifier);
  }
  function reporterRdvPastoral(id, nouveauDebut) {
    return client.rpc("reporter_rdv_pastoral",{p_rdv_id:id,p_nouveau_debut:nouveauDebut}).then(verifier);
  }
  function proposerReportRdvPastoral(id, nouveauDebut, motif) {
    return client.rpc("proposer_report_rdv_pastoral",{p_rdv_id:id,p_nouveau_debut:nouveauDebut,p_motif:motif||null}).then(verifier);
  }
  function repondrePropositionReportRdvPastoral(id, decision, contrepropositionDebut) {
    return client.rpc("repondre_proposition_report_rdv_pastoral",{
      p_rdv_id:id,p_decision:decision,p_contreproposition_debut:contrepropositionDebut||null
    }).then(verifier);
  }
  function listerEvenementsRdvPastoral(id) {
    return client.rpc("lister_evenements_rdv_pastoral",{p_rdv_id:id}).then(verifier);
  }
  function listerDisponibilitesRdvPastoral() {
    return client.from("rdv_pastoraux_disponibilites").select("*")
      .order("jour_semaine").order("heure_debut").then(verifier);
  }
  function creerDisponibiliteRdvPastoral(data) {
    return client.from("rdv_pastoraux_disponibilites").insert(data).select("*").single().then(verifier);
  }
  function supprimerDisponibiliteRdvPastoral(id) {
    return client.from("rdv_pastoraux_disponibilites").delete().eq("id",id).then(verifier);
  }
  function listerBlocagesRdvPastoral() {
    return client.from("rdv_pastoraux_blocages").select("*").order("debut_at").then(verifier);
  }
  function creerBlocageRdvPastoral(data) {
    return client.from("rdv_pastoraux_blocages").insert(data).select("*").single().then(verifier);
  }
  function supprimerBlocageRdvPastoral(id) {
    return client.from("rdv_pastoraux_blocages").delete().eq("id",id).then(verifier);
  }


  // Comptabilité générale SION — distincte du grand livre du Groupe musical.
  function accesComptabilite() {
    return client.rpc("has_permission", { p: "gerer_comptabilite" }).then(function (r) {
      verifier(r);
      if (r.data) return { admin: true, centralAdmin: true, departements: [] };
      return client.rpc("current_member_id").then(function (m) {
        verifier(m);
        if (!m.data) throw new Error("Accès comptable réservé aux personnes autorisées.");
        return client.from("department_leaders")
          .select("department_id, department:departments(id,nom)")
          .eq("member_id", m.data).eq("statut", "actif")
          .then(function (d) {
            verifier(d);
            if (!d.data || !d.data.length) throw new Error("Accès comptable réservé aux personnes autorisées.");
            return { admin: true, centralAdmin: false, departements: d.data || [] };
          });
      });
    });
  }
  function listerComptabilite() {
    return accesComptabilite().then(function (access) {
      var jobs = [
        client.from("accounting_accounts").select("*, department:departments(nom)").order("name"),
        client.from("accounting_categories").select("*").eq("active", true).order("direction").order("label"),
        client.from("accounting_transactions").select("*, category:accounting_categories(label,code), account:accounting_accounts(name), department:departments(nom), commitment:accounting_commitments(label,kind), project:accounting_projects(name), entrant:members!accounting_transactions_entered_by_fkey(prenom,nom), validateur:members!accounting_transactions_validated_by_fkey(prenom,nom)").order("transaction_date", { ascending: false }).order("entered_at", { ascending: false }),
        client.from("accounting_transaction_events").select("*, actor:members!accounting_transaction_events_actor_id_fkey(prenom,nom)").order("event_at", { ascending: false }).limit(300),
        client.from("departments").select("id,nom").order("nom")
      ];
      if (access.admin) {
        jobs.push(client.from("accounting_projects").select("*, department:departments(nom)").order("created_at", { ascending: false }));
        jobs.push(client.from("accounting_budgets").select("*, category:accounting_categories(label), department:departments(nom)").order("start_date", { ascending: false }));
        jobs.push(client.from("accounting_commitments").select("*, department:departments(nom), project:accounting_projects(name)").order("due_date"));
        jobs.push(client.from("accounting_period_closures").select("*").order("period_start", { ascending: false }));
        jobs.push(client.from("accounting_admin_events").select("*, actor:members!accounting_admin_events_actor_id_fkey(prenom,nom)").order("event_at", { ascending: false }).limit(300));
      }
      if (access.centralAdmin) {
        jobs.push(client.from("accounting_payment_settings").select("*").eq("id", 1).maybeSingle());
      }
      return Promise.all(jobs).then(function (results) {
        results.forEach(verifier);
        var result = {
          access: access,
          comptes: results[0].data || [],
          categories: results[1].data || [],
          operations: results[2].data || [],
          historique: results[3].data || [],
          departements: results[4].data || [],
          projets: access.admin ? (results[5].data || []) : [],
          budgets: access.admin ? (results[6].data || []) : [],
          engagements: access.admin ? (results[7].data || []) : [],
          clotures: access.admin ? (results[8].data || []) : [],
          paiement: access.centralAdmin ? results[10].data : null,
          auditAdmin: access.admin ? (results[9].data || []) : []
        };
        var paths = result.operations.map(function(o){return o.receipt_path;}).filter(Boolean);
        if (!paths.length) return result;
        return client.storage.from("accounting-receipts").createSignedUrls(paths, 3600)
          .then(verifier)
          .then(function(urls){
            var byPath = {};
            (urls || []).forEach(function(u){byPath[u.path]=u.signedUrl;});
            result.operations.forEach(function(o){o.receipt_url=byPath[o.receipt_path]||null;});
            return result;
          }).catch(function(){return result;});
      });
    });
  }
  function creerOperationComptable(data, file) {
    var piece = file && file.size ? file : null;
    var mimeAutorises = ["application/pdf","image/jpeg","image/png","image/webp"];
    if (piece && (!mimeAutorises.includes(piece.type) || piece.size > 10485760)) {
      return Promise.reject(new Error("Le justificatif doit être un PDF ou une image JPG, PNG ou WEBP de 10 Mo maximum."));
    }
    var cheminPromise = piece ? client.rpc("current_member_id").then(verifier).then(function(memberId){
      if (!memberId) throw new Error("Session membre introuvable.");
      var extension = piece.type === "application/pdf" ? "pdf" : piece.type === "image/png" ? "png" : piece.type === "image/webp" ? "webp" : "jpg";
      var chemin = "temp/" + memberId + "/" + Date.now() + "-" + Math.random().toString(36).slice(2,10) + "." + extension;
      return client.storage.from("accounting-receipts").upload(chemin,piece,{contentType:piece.type,upsert:false})
        .then(verifier).then(function(){return chemin;});
    }) : Promise.resolve(null);
    return cheminPromise.then(function(chemin){
      if (chemin) data.receipt_path = chemin;
      return client.from("accounting_transactions").insert(data).select("*").single().then(verifier).catch(function(err){
        if (chemin) client.storage.from("accounting-receipts").remove([chemin]);
        throw err;
      });
    });
  }
  function traiterOperationComptable(id, decision, motif) {
    var data = { status: decision };
    if (decision === "rejected") data.rejection_reason = motif;
    return client.from("accounting_transactions").update(data).eq("id", id).select("*").single().then(verifier);
  }
  function contrepasserOperationComptable(original, motif) {
    var codeCategorie = original.direction === "income" ? "OTHER_EXPENSE" : "OTHER_INCOME";
    return client.from("accounting_categories").select("id").eq("code", codeCategorie).single().then(verifier).then(function (categorie) {
      return client.from("accounting_transactions").insert({
        direction: original.direction === "income" ? "expense" : "income",
        category_id: categorie.id,
        account_id: original.account_id,
        department_id: original.department_id,
        amount: original.amount,
        currency: "XOF",
        transaction_date: new Date().toISOString().slice(0,10),
        payment_method: original.payment_method,
        reference: original.reference || null,
        description: "Contrepassation de l’opération " + original.id + " — Motif : " + String(motif || "").trim(),
        counterparty: original.counterparty || null,
        reverses_transaction_id: original.id,
        commitment_id: original.commitment_id || null,
        project_id: original.project_id || null
      }).select("*").single().then(verifier);
    });
  }
  function creerCaisseComptable(data) {
    return client.from("accounting_accounts").insert(data).select("*").single().then(verifier);
  }
  function creerBudgetComptable(data) {
    return client.from("accounting_budgets").insert(data).select("*").single().then(verifier);
  }
  function creerProjetComptable(data) {
    return client.from("accounting_projects").insert(data).select("*").single().then(verifier);
  }
  function creerEngagementComptable(data) {
    return client.from("accounting_commitments").insert(data).select("*").single().then(verifier);
  }

  function cloturerPeriodeComptable(data) {
    return client.from("accounting_period_closures").insert(data).select("*").single().then(verifier);
  }
  function enregistrerLienWaveComptable(lien) {
    return client.from("accounting_payment_settings").update({
      wave_receive_link: lien || null,
      wave_payment_enabled: false,
      wave_mode: "manual"
    }).eq("id", 1).select("*").single().then(verifier);
  }

  /* ---------- Fil d'actualite SION ---------- */
  function listerPublicationsActualites() {
    return client.from("sion_publications").select("*")
      .eq("statut","publie")
      .order("est_epinglee",{ascending:false})
      .order("publie_le",{ascending:false})
      .limit(40).then(verifier);
  }
  function chargerPublicationActualite(id) {
    return client.from("sion_publications").select("*").eq("id",id).maybeSingle().then(verifier);
  }
  function listerReactionsActualites(ids) {
    if (!ids || !ids.length) return Promise.resolve([]);
    return client.from("sion_publication_reactions").select("*")
      .in("publication_id",ids).then(verifier);
  }
  function listerCommentairesActualites(ids) {
    if (!ids || !ids.length) return Promise.resolve([]);
    return client.from("sion_publication_comments").select("*")
      .in("publication_id",ids).order("created_at",{ascending:true}).then(verifier);
  }
  function publierActualite(data) {
    // Ne pas demander de representation : un publieur hors du departement cible
    // ne doit pas obtenir un acces de lecture a une annonce qui ne le concerne pas.
    return client.from("sion_publications").insert(data).then(verifier);
  }
  function modifierActualite(publicationId,data) {
    // Retour minimal : une date d'expiration passée peut rendre la ligne invisible
    // immédiatement après l'enregistrement, sans annuler la modification.
    return client.from("sion_publications").update(data).eq("id",publicationId).select("id").single().then(verifier);
  }
  function supprimerActualite(publicationId) {
    return client.from("sion_publications").delete().eq("id",publicationId).select("id").single().then(verifier);
  }
  function listerHistoriquePublicationsActualites(limit) {
    return client.from("sion_publication_audit").select("*")
      .order("created_at",{ascending:false}).limit(Math.min(Number(limit)||50,100)).then(verifier);
  }
  function basculerReactionActualite(publicationId,memberId,emoji) {
    return client.from("sion_publication_reactions").select("id")
      .eq("publication_id",publicationId).eq("member_id",memberId).eq("emoji",emoji)
      .maybeSingle().then(verifier).then(function(existing) {
        if (existing) return client.from("sion_publication_reactions").delete().eq("id",existing.id).then(verifier);
        return client.from("sion_publication_reactions").insert({
          publication_id:publicationId,member_id:memberId,emoji:emoji
        }).select("id").single().then(verifier);
      });
  }
  function marquerNotificationsActualiteLues(publicationId) {
    return client.from("sion_notifications").update({read_at:new Date().toISOString()})
      .eq("module","actualites").filter("payload->>publication_id","eq",publicationId)
      .is("read_at",null).select("id").then(verifier);
  }
  function commenterActualite(publicationId,memberId,contenu) {
    var value=String(contenu||"").trim();
    if (!value || value.length>90) return Promise.reject(new Error("Le commentaire doit contenir entre 1 et 90 caractères."));
    return client.from("sion_publication_comments").insert({
      publication_id:publicationId,member_id:memberId,contenu:value
    }).select("*").single().then(verifier);
  }

  window.SionApi = {
    version: "54",
    listerPublicationsActualites:listerPublicationsActualites,
    chargerPublicationActualite:chargerPublicationActualite,
    listerReactionsActualites:listerReactionsActualites,
    listerCommentairesActualites:listerCommentairesActualites,
    publierActualite:publierActualite,
    modifierActualite:modifierActualite,
    supprimerActualite:supprimerActualite,
    listerHistoriquePublicationsActualites:listerHistoriquePublicationsActualites,
    basculerReactionActualite:basculerReactionActualite,
    commenterActualite:commenterActualite,
    marquerNotificationsActualiteLues:marquerNotificationsActualiteLues,
    accesComptabilite: accesComptabilite,
    listerComptabilite: listerComptabilite,
    creerOperationComptable: creerOperationComptable,
    traiterOperationComptable: traiterOperationComptable,
    contrepasserOperationComptable: contrepasserOperationComptable,
    creerCaisseComptable: creerCaisseComptable,
    creerBudgetComptable: creerBudgetComptable,
    creerProjetComptable: creerProjetComptable,
    creerEngagementComptable: creerEngagementComptable,
    cloturerPeriodeComptable: cloturerPeriodeComptable,
    enregistrerLienWaveComptable: enregistrerLienWaveComptable,
    listerRdvPastoraux:listerRdvPastoraux, listerCreneauxRdvPastoral:listerCreneauxRdvPastoral, demanderRdvPastoral:demanderRdvPastoral, traiterRdvPastoral:traiterRdvPastoral, annulerRdvPastoral:annulerRdvPastoral, reporterRdvPastoral:reporterRdvPastoral, proposerReportRdvPastoral:proposerReportRdvPastoral, repondrePropositionReportRdvPastoral:repondrePropositionReportRdvPastoral, listerEvenementsRdvPastoral:listerEvenementsRdvPastoral, listerDisponibilitesRdvPastoral:listerDisponibilitesRdvPastoral, creerDisponibiliteRdvPastoral:creerDisponibiliteRdvPastoral, supprimerDisponibiliteRdvPastoral:supprimerDisponibiliteRdvPastoral, listerBlocagesRdvPastoral:listerBlocagesRdvPastoral, creerBlocageRdvPastoral:creerBlocageRdvPastoral, supprimerBlocageRdvPastoral:supprimerBlocageRdvPastoral,
    listerMediatheque:listerMediatheque, initialiserMediatheque:initialiserMediatheque,
    listerTemoignages:listerTemoignages, deposerTemoignageEcrit:deposerTemoignageEcrit, deposerTemoignageAudio:deposerTemoignageAudio, urlAudioTemoignage:urlAudioTemoignage, deciderTemoignage:deciderTemoignage, reagirTemoignage:reagirTemoignage, listerReactionsTemoignages:listerReactionsTemoignages,
    publierEnseignementMediatheque:publierEnseignementMediatheque, reagirEnseignementMediatheque:reagirEnseignementMediatheque, commenterEnseignementMediatheque:commenterEnseignementMediatheque,
    creerEvenementMediatheque:creerEvenementMediatheque, modifierEvenementMediatheque:modifierEvenementMediatheque,
    envoyerFichierMediatheque:envoyerFichierMediatheque, supprimerFichierMediatheque:supprimerFichierMediatheque,
    supprimerEvenementMediatheque:supprimerEvenementMediatheque,
    connecter: connecter,
    deconnecter: deconnecter,
    utilisateur: utilisateur,
    surChangementSession: surChangementSession,
    chargerMaFiche: chargerMaFiche,
    modifierMembre: modifierMembre,
    modifierPrive: modifierPrive,
    listerCommunes: listerCommunes,
    listerDepartements: listerDepartements,
    listerMembres: listerMembres,
    contactVisible: contactVisible,
    detailPrive: detailPrive,
    creerFiche: creerFiche,
    envoyerPhoto: envoyerPhoto,
    urlsPhotos: urlsPhotos,
    definirDepartements: definirDepartements,
    listerResponsables: listerResponsables,
    listerSessionsPointageGeneral: listerSessionsPointageGeneral,
    creerSessionPointageGeneral: creerSessionPointageGeneral,
    enregistrerPointageGeneral: enregistrerPointageGeneral,
    listerAutorisationsPointageGeneral: listerAutorisationsPointageGeneral,
    autoriserPointageGeneral: autoriserPointageGeneral,
    retirerAutorisationPointageGeneral: retirerAutorisationPointageGeneral,
    listerHistoriquePointageGeneral: listerHistoriquePointageGeneral,
    listerHistoriqueAutorisationsPointageGeneral: listerHistoriqueAutorisationsPointageGeneral,
    listerEntreesDepartement: listerEntreesDepartement,
    listerMesTachesDepartement: listerMesTachesDepartement,
    modifierStatutTacheDepartement: modifierStatutTacheDepartement,
    creerEntreeDepartement: creerEntreeDepartement,
    modifierEntreeDepartement: modifierEntreeDepartement,
    listerHistoriqueEntreesDepartement: listerHistoriqueEntreesDepartement,
    listerPasteurs: listerPasteurs,
    nommerResponsable: nommerResponsable,
    retirerResponsable: retirerResponsable,
    chargerFonctions: chargerFonctions,
    chargerAutorisations: chargerAutorisations,
    definirFonctions: definirFonctions,
    definirAutorisation: definirAutorisation,
    creerCompte: creerCompte,
    chargerStatutAcces: chargerStatutAcces,
    changerMdpInitial: changerMdpInitial,
    creerTicket: creerTicket,
    listerMesTickets: listerMesTickets,
    listerTicketsRecus: listerTicketsRecus,
    listerMessagesTicket: listerMessagesTicket,
    envoyerMessageTicket: envoyerMessageTicket,
    changerStatutTicket: changerStatutTicket,
    listerParametres: listerParametres,
    modifierParametres: modifierParametres,
    ajouterReseau: ajouterReseau,
    retirerReseau: retirerReseau,
    listerMesSujets: listerMesSujets,
    listerSujetsRecus: listerSujetsRecus,
    creerSujet: creerSujet,
    modifierSujet: modifierSujet,
    supprimerSujet: supprimerSujet,
    changerStatutPriere: changerStatutPriere,
    listerMessagesPriere: listerMessagesPriere,
    envoyerMessagePriere: envoyerMessagePriere,
    listerEvenements: listerEvenements,
    listerRapporteursEvenement: listerRapporteursEvenement,
    peutRedigerBilanEvenement: peutRedigerBilanEvenement,
    enregistrerBilanEvenement: enregistrerBilanEvenement,
    listerDepartementsEvenement: listerDepartementsEvenement,
    listerMembresEvenement: listerMembresEvenement,
    listerCiblageEvenement: listerCiblageEvenement,
    enregistrerEvenement: enregistrerEvenement,
    creerEvenement: creerEvenement,
    modifierEvenement: modifierEvenement,
    supprimerEvenement: supprimerEvenement,
    convertirVisiteur: convertirVisiteur,
    listerSuivisVisiteur: listerSuivisVisiteur,
    ajouterSuiviVisiteur: ajouterSuiviVisiteur,
    desactiverMembre: desactiverMembre,
    reactiverMembre: reactiverMembre,
    supprimerMembre: supprimerMembre,
    demanderCode: demanderCode,
    reinitialiserMdp: reinitialiserMdp,
    messageErreur: messageErreur,
    enregistrerAppareilPush: enregistrerAppareilPush,
    desactiverAppareilPush: desactiverAppareilPush,
    appareilPushAutorise: appareilPushAutorise,
    actualiserAppareilPush: actualiserAppareilPush,
    listerNotifications: listerNotifications,
    marquerNotificationLue: marquerNotificationLue,
    listerNotificationsMusique: listerNotificationsMusique,
    marquerNotificationMusiqueLue: marquerNotificationMusiqueLue,
    listerMembresMusique: listerMembresMusique,
    listerPointagesMusique: listerPointagesMusique,
    enregistrerPointageMusique: enregistrerPointageMusique,
    listerHistoriquePointagesMusique: listerHistoriquePointagesMusique,
    listerAutorisationsPointageMusique: listerAutorisationsPointageMusique,
    listerHistoriqueAutorisationsPointageMusique: listerHistoriqueAutorisationsPointageMusique,
    accorderAutorisationPointageMusique: accorderAutorisationPointageMusique,
    retirerAutorisationPointageMusique: retirerAutorisationPointageMusique,
    listerDisponibilitesMusique: listerDisponibilitesMusique,
    enregistrerDisponibiliteMusique: enregistrerDisponibiliteMusique,
    supprimerDisponibiliteMusique: supprimerDisponibiliteMusique,
    listerHistoriqueDisponibilitesMusique: listerHistoriqueDisponibilitesMusique,
    listerBaremesCotisationsMusique: listerBaremesCotisationsMusique,
    listerHistoriqueBaremesCotisationsMusique: listerHistoriqueBaremesCotisationsMusique,
    listerEcrituresCotisationsMusique: listerEcrituresCotisationsMusique,
    enregistrerBaremeCotisationMusique: enregistrerBaremeCotisationMusique,
    enregistrerPaiementCotisationMusique: enregistrerPaiementCotisationMusique,
    annulerPaiementCotisationMusique: annulerPaiementCotisationMusique,
    listerAutorisationsCotisationsMusique: listerAutorisationsCotisationsMusique,
    accorderAutorisationCotisationsMusique: accorderAutorisationCotisationsMusique,
    retirerAutorisationCotisationsMusique: retirerAutorisationCotisationsMusique,
    listerHistoriqueAutorisationsCotisationsMusique: listerHistoriqueAutorisationsCotisationsMusique,
    listerHistoriqueCotisationsMusique: listerHistoriqueCotisationsMusique,
    listerDepensesMusique: listerDepensesMusique,
    listerHistoriqueDepensesMusique: listerHistoriqueDepensesMusique,
    enregistrerDepenseMusique: enregistrerDepenseMusique,
    annulerDepenseMusique: annulerDepenseMusique,
    listerProgrammesMusique: listerProgrammesMusique,
    creerProgrammeMusique: creerProgrammeMusique,
    creerProgrammeCompletMusique: creerProgrammeCompletMusique,
    creerProgrammeMusiqueV2: creerProgrammeMusiqueV2,
    peutPreparerRepertoireMusique: peutPreparerRepertoireMusique,
    estDelegueRepertoireMusique: estDelegueRepertoireMusique,
    listerAutorisationsRepertoireMusique: listerAutorisationsRepertoireMusique,
    accorderAutorisationRepertoireMusique: accorderAutorisationRepertoireMusique,
    retirerAutorisationRepertoireMusique: retirerAutorisationRepertoireMusique,
    ajouterChantRepertoireMusique: ajouterChantRepertoireMusique,
    modifierTonaliteOccurrenceMusique: modifierTonaliteOccurrenceMusique,
    validerRepertoireMusique: validerRepertoireMusique,
    listerValidationsMomentsMusique: listerValidationsMomentsMusique,
    validerMomentRepertoireMusique: validerMomentRepertoireMusique,
    modifierProgrammeMusique: modifierProgrammeMusique,
    validerProgrammeMusique: validerProgrammeMusique,
    annulerProgrammeMusique: annulerProgrammeMusique,
    listerParticipantsMusique: listerParticipantsMusique,
    ajouterParticipantMusique: ajouterParticipantMusique,
    retirerParticipantMusique: retirerParticipantMusique,
    listerChantsMusique: listerChantsMusique,
    creerChantMusique: creerChantMusique,
    modifierChantMusique: modifierChantMusique,
    archiverChantMusique: archiverChantMusique,
    listerHistoriqueChantsMusique: listerHistoriqueChantsMusique,
    listerRecueilChantsMusique: listerRecueilChantsMusique,
    listerBilanLeadsMusique: listerBilanLeadsMusique,
    listerOccurrencesMusique: listerOccurrencesMusique,
    ajouterOccurrenceMusique: ajouterOccurrenceMusique,
    retirerOccurrenceMusique: retirerOccurrenceMusique,
    ajouterResponsableOccurrenceMusique: ajouterResponsableOccurrenceMusique,
    retirerResponsableOccurrenceMusique: retirerResponsableOccurrenceMusique
  };
})();
