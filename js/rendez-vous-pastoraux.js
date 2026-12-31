(function(){
"use strict";
var api=window.SionApi,root=null,ctx=null,rows=[],slots=[],dispos=[],blocks=[];
var DAYS=["Dimanche","Lundi","Mardi","Mercredi","Jeudi","Vendredi","Samedi"];
function el(tag,cls,txt){var n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n;}
function btn(txt,fn,cls){var b=el("button",cls||"bouton-secondaire",txt);b.type="button";b.addEventListener("click",fn);return b;}
function field(label,control){var w=el("label","rdv-field");w.appendChild(el("span","",label));w.appendChild(control);return w;}
function input(type,value){var n=el("input");n.type=type;if(value!==undefined)n.value=value;return n;}
function note(txt,type){var n=root.querySelector("#rdv-message");n.textContent=txt||"";n.className="message "+(type||"info");n.hidden=!txt;}
function manager(){return (ctx.fonctions||[]).indexOf("Pasteur")>=0||(ctx.permissions||[]).indexOf("gerer_rendez_vous_pastoraux")>=0;}
function pastor(){return !!(ctx&&ctx.fonctions&&(ctx.fonctions||[]).indexOf("Pasteur")>=0);}
function date(v){return v?new Date(v).toLocaleString("fr-FR",{dateStyle:"medium",timeStyle:"short"}):"";}
function localDate(d){var x=new Date(d.getTime()-d.getTimezoneOffset()*60000);return x.toISOString().slice(0,10);}
function labelStatus(s,proposal){if(proposal==="attente_demandeur")return "Nouvelle date à valider";if(proposal==="attente_pasteur")return "Contre-proposition à examiner";return ({en_attente:"En attente",confirme:"Confirmé",refuse:"Refusé",reporte:"Reporté",annule:"Annulé",termine:"Terminé",non_honore:"Non honoré"})[s]||s;}
function addTitle(parent,t){parent.appendChild(el("h2","rdv-section-title",t));}
function buildRequest(){
 var card=el("section","carte rdv-card");addTitle(card,"Prendre un rendez-vous");
 card.appendChild(el("p","aide","Choisis une date dans l’agenda, puis un créneau horaire libre. Les rendez-vous sont proposés au moins 48 heures à l’avance."));
 var now=new Date();var start=new Date(now.getTime()+48*3600000);var end=new Date(start.getTime()+30*86400000);
 var day=input("date",localDate(start));day.min=localDate(start);day.max=localDate(end);
 card.appendChild(field("Jour du rendez-vous",day));
 var select=el("select","");select.appendChild(new Option("Choisis d’abord une date",""));card.appendChild(field("Créneau horaire disponible",select));
 day.addEventListener("change",async function(){select.value="";if(day.value)await loadSlots(day.value,day.value,select);});
 var format=el("select");format.appendChild(new Option("En présentiel","presentiel"));format.appendChild(new Option("Par téléphone","telephone"));card.appendChild(field("Mode du rendez-vous",format));
 var motif=el("textarea");motif.rows=4;motif.maxLength=2000;motif.placeholder="Explique brièvement l’objet de ta demande.";card.appendChild(field("Motif du rendez-vous",motif));
 var consent=el("input");consent.type="checkbox";var consentLabel=el("label","rdv-consent");consentLabel.appendChild(consent);consentLabel.appendChild(el("span","","J’autorise la personne désignée à consulter le motif de ma demande. Sans cet accord, seul le Pasteur pourra le lire."));card.appendChild(consentLabel);
 card.appendChild(btn("Valider ma demande",async function(){
  try{if(!select.value)throw new Error("Sélectionne un créneau horaire disponible.");if(!motif.value.trim())throw new Error("Indique le motif du rendez-vous.");
   await api.demanderRdvPastoral(select.value,format.value,motif.value,consent.checked);
   note("Demande envoyée. Le créneau est réservé temporairement pendant 2 heures, en attendant le traitement.","succes");
   motif.value="";select.value="";await refresh();await loadSlots(day.value,day.value,select);
  }catch(e){note(e.message||"Impossible d’envoyer la demande.","erreur");}
 },"bouton"));
 return card;
}
async function loadSlots(debut,fin,select){
 try{if(!debut||!fin)throw new Error("Choisis une date.");
 slots=await api.listerCreneauxRdvPastoral(debut,fin);
 select.textContent="";select.appendChild(new Option(slots.length?"Sélectionner un créneau horaire":"Aucun créneau disponible ce jour",""));
 slots.forEach(function(s){select.appendChild(new Option(new Date(s.debut_at).toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"})+" – "+new Date(s.fin_at).toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"}),s.debut_at));});
 if(!slots.length)note("Aucun créneau disponible ce jour. Choisis une autre date.","info");
 }catch(e){note(e.message||"Impossible de charger les créneaux.","erreur");}
}
async function choisirNouvelleDate(titre,container){
 return new Promise(function(resolve){
  var panel=el("section","rdv-proposal-picker");
  panel.appendChild(el("h4","",titre));
  var now=new Date(),minDate=new Date(now.getTime()+48*3600000),maxDate=new Date(minDate.getTime()+30*86400000);
  var day=input("date",localDate(minDate));day.min=localDate(minDate);day.max=localDate(maxDate);
  var slot=el("select");slot.appendChild(new Option("Choisis d’abord une date",""));
  panel.appendChild(field("Date",day));
  panel.appendChild(field("Heure",slot));
  var actions=el("div","rdv-actions");
  var cancel=btn("Annuler",function(){panel.remove();resolve(null);});
  var confirmBtn=btn("Proposer cette date",function(){
   if(!slot.value){note("Sélectionne un créneau horaire disponible.","erreur");return;}
   var selected=slot.value;panel.remove();resolve(selected);
  },"bouton");
  actions.appendChild(confirmBtn);actions.appendChild(cancel);panel.appendChild(actions);
  day.addEventListener("change",async function(){slot.value="";if(day.value)await loadSlots(day.value,day.value,slot);});
  var actionsAnchor=container.querySelector(":scope > .rdv-actions");
  if(actionsAnchor)container.insertBefore(panel,actionsAnchor);else container.appendChild(panel);
  panel.scrollIntoView({behavior:"smooth",block:"nearest"});
  loadSlots(day.value,day.value,slot);
 });
}
function appointment(row){
 var card=el("article","carte rdv-appointment");card.dataset.rdvId=row.id;
 var pending=!!row.report_proposition_statut;
 var head=el("div","rdv-appointment-head");
 head.appendChild(el("h3","",manager()?[row.demandeur_prenom,row.demandeur_nom].filter(Boolean).join(" "):"Mon rendez-vous"));
 head.appendChild(el("span","rdv-status rdv-status-"+(pending?"reporte":row.statut),labelStatus(row.statut,row.report_proposition_statut)));
 card.appendChild(head);
 card.appendChild(el("p","rdv-date",date(row.debut_at)+" · "+date(row.fin_at)));
 card.appendChild(el("p","rdv-meta",row.format==="telephone"?"Par téléphone":"En présentiel"));
 if(row.motif)card.appendChild(el("p","rdv-motif",row.motif));
 else if(manager()&&!pastor()&&!row.motif_visible_assistant)card.appendChild(el("p","rdv-private","Motif masqué : le membre n’a pas autorisé son partage."));
 if(row.motif_decision)card.appendChild(el("p","rdv-meta","Note : "+row.motif_decision));
 if(row.traite_le)card.appendChild(el("p","rdv-meta","Traité le "+date(row.traite_le)));
 if(row.report_proposition_statut==="attente_demandeur"){
  card.appendChild(el("p","rdv-proposal","Le Pasteur propose : "+date(row.report_proposition_debut_at)+" – "+date(row.report_proposition_fin_at)));
  if(row.report_proposition_motif)card.appendChild(el("p","rdv-meta","Message du Pasteur : "+row.report_proposition_motif));
  if(!manager()){
   card.appendChild(el("p","aide","Cette nouvelle date n’est pas encore confirmée. Accepte-la ou propose une autre date."));
  }else{
   card.appendChild(el("p","aide","En attente de la réponse du membre."));
  }
 }
 if(row.report_proposition_statut==="attente_pasteur"){
  card.appendChild(el("p","rdv-proposal","Contre-proposition du membre : "+date(row.report_contreproposition_debut_at)+" – "+date(row.report_contreproposition_fin_at)));
  card.appendChild(el("p","aide",manager()?"Le membre attend votre validation.":"Votre contre-proposition a été transmise au Pasteur."));
 }
 var actions=el("div","rdv-actions");
 if(manager()&&row.report_proposition_statut==="attente_pasteur"){
  actions.appendChild(btn("Valider la contre-proposition",async function(){
   try{await api.repondrePropositionReportRdvPastoral(row.id,"accepter_contreproposition");note("Contre-proposition acceptée. Le rendez-vous est confirmé.","succes");await refresh();}
   catch(e){note(e.message||"Impossible de valider cette contre-proposition.","erreur");}
  },"bouton"));
  actions.appendChild(btn("Proposer une autre date",async function(){
   var d=await choisirNouvelleDate("Nouvelle proposition du Pasteur",card);if(!d)return;
   try{await api.proposerReportRdvPastoral(row.id,d,"Nouvelle proposition du Pasteur.");note("Nouvelle date proposée au membre.","succes");await refresh();}
   catch(e){note(e.message||"Impossible de proposer cette date.","erreur");}
  }));
 }
 if(!manager()&&row.report_proposition_statut==="attente_demandeur"){
  actions.appendChild(btn("Accepter la nouvelle date",async function(){
   try{await api.repondrePropositionReportRdvPastoral(row.id,"accepter");note("Nouvelle date acceptée. Votre rendez-vous est confirmé.","succes");await refresh();}
   catch(e){note(e.message||"Impossible d’accepter cette date.","erreur");}
  },"bouton"));
  actions.appendChild(btn("Faire une contre-proposition",async function(){
   var d=await choisirNouvelleDate("Votre contre-proposition",card);if(!d)return;
   try{await api.repondrePropositionReportRdvPastoral(row.id,"contreproposer",d);note("Contre-proposition envoyée au Pasteur.","succes");await refresh();}
   catch(e){note(e.message||"Impossible d’envoyer cette contre-proposition.","erreur");}
  }));
 }
 if(manager()&&!pending&&["en_attente","confirme","reporte"].indexOf(row.statut)>=0){
  if(row.statut==="en_attente"){
   actions.appendChild(btn("Confirmer",async function(){await action(row,"confirme");},"bouton"));
   actions.appendChild(btn("Refuser",async function(){var m=prompt("Motif du refus :");if(m===null)return;await action(row,"refuse",null,m);}));
  }
  actions.appendChild(btn("Proposer une nouvelle date",async function(){
   var d=await choisirNouvelleDate("Nouvelle date proposée par le Pasteur",card);if(!d)return;
   try{await api.proposerReportRdvPastoral(row.id,d,"Report proposé par le Pasteur.");note("Proposition envoyée au membre. Le rendez-vous attend sa réponse.","succes");await refresh();}
   catch(e){note(e.message||"Impossible de proposer cette date.","erreur");}
  }));
  actions.appendChild(btn("Annuler",async function(){var m=prompt("Motif de l’annulation (facultatif) :");if(m===null)return;await action(row,"annule",null,m);}));
  if(row.statut!=="en_attente"&&new Date(row.fin_at)<new Date()){
   actions.appendChild(btn("Terminé",async function(){await action(row,"termine");}));
   actions.appendChild(btn("Non honoré",async function(){await action(row,"non_honore");}));
  }
 }
 if(!manager()&&!pending&&["en_attente","confirme","reporte"].indexOf(row.statut)>=0&&new Date(row.debut_at).getTime()-Date.now()>=12*3600000){
  actions.appendChild(btn("Annuler ma demande",async function(){if(!confirm("Confirmer l’annulation de ce rendez-vous ?"))return;try{await api.annulerRdvPastoral(row.id);note("Rendez-vous annulé.","succes");await refresh();}catch(e){note(e.message,"erreur");}}));
 }
 actions.appendChild(btn("Historique",async function(){try{var events=await api.listerEvenementsRdvPastoral(row.id);var lines=events.map(function(e){return date(e.cree_le)+" · "+(e.acteur_prenom||"Système")+" "+(e.acteur_nom||"")+" · "+e.action;});alert(lines.join("\n")||"Aucun historique.");}catch(e){note(e.message,"erreur");}}));
 card.appendChild(actions);return card;
}
async function action(row,a,nouveau,motif){try{await api.traiterRdvPastoral(row.id,a,nouveau,motif);note("Action enregistrée. L’historique a été mis à jour.","succes");await refresh();}catch(e){note(e.message||"Action impossible.","erreur");}}
async function loadAvailability(){
 var wrap=root.querySelector("#rdv-disponibilites");if(!wrap)return;
 try{dispos=await api.listerDisponibilitesRdvPastoral();wrap.textContent="";
 if(!dispos.length)wrap.appendChild(el("p","aide","Aucune disponibilité hebdomadaire configurée."));
 dispos.forEach(function(d){var line=el("div","rdv-config-line",DAYS[d.jour_semaine]+" · "+d.heure_debut.slice(0,5)+"–"+d.heure_fin.slice(0,5)+" · "+d.duree_minutes+" min"+(d.pause_debut?" · Pause "+d.pause_debut.slice(0,5)+"–"+d.pause_fin.slice(0,5):""));line.appendChild(btn("Supprimer",async function(){if(!confirm("Supprimer cette disponibilité ?"))return;try{await api.supprimerDisponibiliteRdvPastoral(d.id);await loadAvailability();}catch(e){note(e.message,"erreur");}}));wrap.appendChild(line);});
 }catch(e){note(e.message||"Impossible de charger les disponibilités.","erreur");}
}
function buildManager(){
 var card=el("section","carte rdv-card");addTitle(card,pastor()?"Gérer les disponibilités":"Rendez-vous pastoraux");card.appendChild(el("p","aide","Les demandes, confirmations et changements sont historisés. Le motif reste masqué à l’assistant sauf accord du membre."));
 var filters=el("div","rdv-manager-filtres");filters.setAttribute("role","group");filters.setAttribute("aria-label","Filtrer les rendez-vous");
 [["attente","En attente"],["confirme","Confirmés"],["passes","Passés"]].forEach(function(item,index){var b=btn(item[1]+" ",function(){filters.querySelectorAll("button").forEach(function(x){x.classList.toggle("actif",x===b);});renderManagerAppointments(item[0]);},"rdv-manager-filtre"+(index===0?" actif":""));b.dataset.rdvManagerFilter=item[0];var count=el("strong","rdv-manager-count","0");count.dataset.rdvManagerCount=item[0];b.appendChild(count);filters.appendChild(b);});
 card.appendChild(filters);
 var list=el("div");list.id="rdv-liste";card.appendChild(list);
 if(pastor()){
  var config=el("section","rdv-config");addTitle(config,"Disponibilités hebdomadaires");
  var day=el("select");DAYS.forEach(function(x,i){day.appendChild(new Option(x,String(i)));});
  var from=input("time","09:00"),to=input("time","17:00"),duration=el("select");[15,30,45,60,90,120].forEach(function(n){duration.appendChild(new Option(n+" min",String(n)));});
  var pauseFrom=input("time"),pauseTo=input("time");
  var grid=el("div","rdv-grid");grid.appendChild(field("Jour",day));grid.appendChild(field("Début",from));grid.appendChild(field("Fin",to));grid.appendChild(field("Durée",duration));grid.appendChild(field("Pause début (facultatif)",pauseFrom));grid.appendChild(field("Pause fin",pauseTo));config.appendChild(grid);
  config.appendChild(btn("Ajouter cette disponibilité",async function(){try{if((pauseFrom.value&&!pauseTo.value)||(!pauseFrom.value&&pauseTo.value))throw new Error("Renseigne les deux heures de pause ou laisse les deux vides.");await api.creerDisponibiliteRdvPastoral({jour_semaine:Number(day.value),heure_debut:from.value,heure_fin:to.value,duree_minutes:Number(duration.value),pause_debut:pauseFrom.value||null,pause_fin:pauseTo.value||null,cree_par:ctx.membre.id});note("Disponibilité enregistrée.","succes");await loadAvailability();}catch(e){note(e.message||"Impossible d’enregistrer la disponibilité.","erreur");}},"bouton"));
  var disp=el("div");disp.id="rdv-disponibilites";config.appendChild(disp);card.appendChild(config);
  var block=el("section","rdv-config");addTitle(block,"Bloquer une période");
  var bstart=input("datetime-local"),bend=input("datetime-local"),reason=el("input");reason.type="text";reason.maxLength=300;reason.placeholder="Motif (facultatif)";
  var bgrid=el("div","rdv-grid");bgrid.appendChild(field("Du",bstart));bgrid.appendChild(field("Au",bend));bgrid.appendChild(field("Note interne",reason));block.appendChild(bgrid);
  block.appendChild(btn("Bloquer cette période",async function(){try{if(!bstart.value||!bend.value||new Date(bend.value)<=new Date(bstart.value))throw new Error("Vérifie les dates du blocage.");await api.creerBlocageRdvPastoral({debut_at:new Date(bstart.value).toISOString(),fin_at:new Date(bend.value).toISOString(),motif:reason.value||null,motif_visible_assistant:false,cree_par:ctx.membre.id});note("Période bloquée.","succes");reason.value="";}catch(e){note(e.message||"Impossible de bloquer cette période.","erreur");}},"bouton"));card.appendChild(block);
 }
 return card;
}
function renderManagerAppointments(filter){
 var list=root&&root.querySelector("#rdv-liste");if(!list)return;
 var now=new Date();
 function past(r){return ["termine","non_honore"].indexOf(r.statut)>=0||(r.fin_at&&new Date(r.fin_at)<now);}
 function pending(r){return !past(r)&&(r.statut==="en_attente"||!!r.report_proposition_statut);}
 function confirmed(r){return !past(r)&&!pending(r)&&["confirme","reporte"].indexOf(r.statut)>=0;}
 var groups={attente:rows.filter(pending).sort(function(a,b){return new Date(a.debut_at)-new Date(b.debut_at);}),confirme:rows.filter(confirmed).sort(function(a,b){return new Date(a.debut_at)-new Date(b.debut_at);}),passes:rows.filter(past).sort(function(a,b){return new Date(b.debut_at)-new Date(a.debut_at);})};
 Object.keys(groups).forEach(function(key){var counter=root.querySelector('[data-rdv-manager-count="'+key+'"]');if(counter)counter.textContent=groups[key].length;});
 filter=filter||((root.querySelector(".rdv-manager-filtre.actif")||{}).dataset||{}).rdvManagerFilter||"attente";
 list.textContent="";
 var titles={attente:"Rendez-vous en attente",confirme:"Rendez-vous confirmés",passes:"Rendez-vous passés"};
 var empty={attente:"Aucune demande en attente.",confirme:"Aucun rendez-vous confirmé.",passes:"Aucun rendez-vous passé."};
 addTitle(list,titles[filter]||titles.attente);
 var selected=groups[filter]||[];
 if(!selected.length)list.appendChild(el("p","aide",empty[filter]||empty.attente));
 selected.forEach(function(r){list.appendChild(appointment(r));});
}
async function refresh(){
 try{
  rows=await api.listerRdvPastoraux()||[];
  var list=root.querySelector("#rdv-liste");if(!list)list=root.querySelector("#rdv-mes-liste");
  if(manager()){renderManagerAppointments();return;}
  rows.sort(function(a,b){return new Date(a.debut_at).getTime()-new Date(b.debut_at).getTime();});
  if(list){list.textContent="";var upcoming=rows.filter(function(r){return ["annule","refuse","termine","non_honore"].indexOf(r.statut)<0;});var history=rows.filter(function(r){return ["annule","refuse","termine","non_honore"].indexOf(r.statut)>=0;});
   addTitle(list,"Rendez-vous à venir et demandes");if(!upcoming.length)list.appendChild(el("p","aide","Aucun rendez-vous à afficher."));upcoming.forEach(function(r){list.appendChild(appointment(r));});
   if(history.length){addTitle(list,"Historique");history.forEach(function(r){list.appendChild(appointment(r));});}
  }
 }catch(e){note(e.message||"Impossible de charger les rendez-vous.","erreur");}
}
async function open(event){
 root=document.getElementById("rendez-vous-pastoraux-contenu");if(!root)return;
 root.textContent="";root.appendChild(el("h1","titre-page","Rendez-vous pastoraux"));
 var msg=el("p","message");msg.id="rdv-message";msg.hidden=true;msg.setAttribute("role","status");root.appendChild(msg);
 try{
  var u=await api.utilisateur();if(!u)throw new Error("Session absente.");ctx=await api.chargerMaFiche(u.id);if(!ctx.membre)throw new Error("Compte membre actif nécessaire.");
  if(manager()){root.appendChild(buildManager());}else{root.appendChild(buildRequest());var list=el("section","rdv-card");list.id="rdv-mes-liste";root.appendChild(list);}
  await refresh();if(pastor())await loadAvailability();
  var target=event&&event.detail&&event.detail.rdvId;
  if(target){var targetCard=root.querySelector('[data-rdv-id="'+target+'"]');if(targetCard){targetCard.scrollIntoView({behavior:"smooth",block:"center"});targetCard.classList.add("rdv-highlight");}}
  if(!manager()){
   var day=root.querySelector('input[type="date"]'),select=root.querySelector("select");
   if(day&&select&&day.value)await loadSlots(day.value,day.value,select);
  }
 }catch(e){note(e.message||"Impossible d’ouvrir les rendez-vous pastoraux.","erreur");}
}
document.addEventListener("sion:ouvrir-module-rdv-pastoraux",open);
window.SionRdvPastorauxAccueil={charger:async function(){
 var zone=document.getElementById("accueil-rdv-disponibilites");if(!zone||!api)return;
 try{
  var data=await api.listerDisponibilitesRdvPastoral();if(!zone.isConnected)return;zone.textContent="";
  if(!data||!data.length){zone.appendChild(el("p","aide","Aucune disponibilité publiée pour le moment."));return;}
  data.sort(function(a,b){return Number(a.jour_semaine)-Number(b.jour_semaine)||String(a.heure_debut).localeCompare(String(b.heure_debut));});
  data.forEach(function(d){var line=el("div","rdv-home-day");line.appendChild(el("strong","",DAYS[d.jour_semaine]||"Jour"));line.appendChild(el("span","",d.heure_debut.slice(0,5)+" – "+d.heure_fin.slice(0,5)));zone.appendChild(line);});
 }catch(e){if(zone.isConnected){zone.textContent="";zone.appendChild(el("p","aide","Les disponibilités ne peuvent pas être chargées pour le moment."));}}
}};

})();