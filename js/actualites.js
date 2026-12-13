(function(){
"use strict";
var api=window.SionApi,root=null,ctx=null,membres=[],departements=[],publications=[],reactions=[],commentaires=[],mediaData={files:[],teachings:[]},evenements=[],temoignages=[],chargement=false;
var EMOJIS=["🙏","🥰","🤗","🤩","❤️","💯","👌","✌️","🤝","💪"];
function el(tag,cls,txt){var n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n;}
function btn(txt,fn,cls){var b=el("button",cls||"actualites-action",txt);b.type="button";b.addEventListener("click",fn);return b;}
function date(v){return v?new Date(v).toLocaleString("fr-FR",{dateStyle:"medium",timeStyle:"short"}):"";}
function nom(id){var m=membres.find(function(x){return x.id===id;});return m?[m.prenom,m.nom].filter(Boolean).join(" "):"Membre de l'Église";}
function note(t,type){var n=root&&root.querySelector("#actualites-message");if(n){n.textContent=t||"";n.className="message "+(type||"info");n.hidden=!t;}}
function rendreFilHorsLigne(rows){
 root.textContent="";
 var head=el("div","actualites-entete");
 head.append(el("h2","","Fil d’actualité"),el("p","","Copie locale des publications déjà consultées sur cet appareil."));
 root.appendChild(head);
 var warning=el("p","message info","Consultation hors ligne : ces informations correspondent à votre dernier chargement et peuvent avoir changé. Les réactions, commentaires et pièces jointes ne sont pas disponibles sans connexion.");
 root.appendChild(warning);
 var list=el("div","actualites-liste actualites-liste-hors-ligne");
 if(!rows||!rows.length){list.appendChild(el("p","actualites-vide","Aucune publication enregistrée pour une consultation hors ligne."));root.appendChild(list);return;}
 rows.forEach(function(p){
  var card=el("article","actualites-publication");
  card.appendChild(el("small","",date(p.publie_le)));
  if(p.est_epinglee)card.appendChild(el("span","actualites-tag epingle","Épinglée"));
  if(p.est_important)card.appendChild(el("span","actualites-tag important","Important"));
  if(p.titre)card.appendChild(el("h3","actualites-titre",p.titre));
  if(p.contenu)card.appendChild(el("p","actualites-texte",p.contenu));
  list.appendChild(card);
 });
 root.appendChild(list);
}
function peutPublier(){return !!ctx&&(ctx.fonctions||[]).indexOf("Pasteur")>=0||(!!ctx&&(ctx.permissions||[]).indexOf("publier_actualites")>=0);}
function composer(){
 var card=el("form","actualites-composer");card.addEventListener("submit",async function(e){
  e.preventDefault();var titre=card.querySelector("[name=titre]").value.trim(),contenu=card.querySelector("[name=contenu]").value.trim();
  var audience=card.querySelector("[name=audience]").value,dep=card.querySelector("[name=departement]").value;
  if(!titre&&!contenu){note("Ajoute un titre ou un message avant de publier.","erreur");return;}
  if(audience==="departement"&&!dep){note("Choisis le département destinataire.","erreur");return;}
  var exp=card.querySelector("[name=expire_le]").value,del=card.querySelector("[name=supprimer_le]").value;
  if(exp&&del&&new Date(del)<new Date(exp)){note("La date de suppression doit être postérieure à la date de masquage.","erreur");return;}
  var submit=card.querySelector("button[type=submit]");submit.disabled=true;
  try{
   var payload={type_publication:"annonce",titre:titre||null,contenu:contenu||null,audience_type:audience,department_id:audience==="departement"?Number(dep):null,est_important:card.querySelector("[name=important]").checked,est_epinglee:card.querySelector("[name=epinglee]").checked,expire_le:card.querySelector("[name=expire_le]").value?new Date(card.querySelector("[name=expire_le]").value).toISOString():null,supprimer_le:card.querySelector("[name=supprimer_le]").value?new Date(card.querySelector("[name=supprimer_le]").value).toISOString():null};
   await api.publierActualite(payload);
   card.reset();card.querySelector("[name=departement]").disabled=true;
   note("Annonce publiée. Elle est visible uniquement par les destinataires choisis.","succes");await refresh();
  }catch(err){note(err.message||"Publication impossible. Vérifie tes autorisations.","erreur");}
  finally{submit.disabled=false;}
 });
 card.appendChild(el("h2","","Publier une annonce"));
 var title=el("input");title.name="titre";title.type="text";title.maxLength=140;title.placeholder="Titre de l'annonce (facultatif)";
 var body=el("textarea");body.name="contenu";body.rows=4;body.maxLength=5000;body.placeholder="Écris ton annonce pour l'Église…";
 var audience=el("select");audience.name="audience";[["eglise","Toute l'Église"],["departement","Un département"]].forEach(function(x){var o=el("option","",x[1]);o.value=x[0];audience.appendChild(o);});
 var dep=el("select");dep.name="departement";dep.disabled=true;var blank=el("option","","Choisir le département");blank.value="";dep.appendChild(blank);
 departements.forEach(function(d){var o=el("option","",d.nom);o.value=d.id;dep.appendChild(o);});
 audience.addEventListener("change",function(){dep.disabled=audience.value!=="departement";});
 var row=el("div","actualites-composer-ciblage");row.append(audience,dep);
 // Les événements, médias, témoignages validés et enseignements sont publiés automatiquement
 // dans le fil par le serveur : le formulaire ci-dessous sert uniquement aux annonces.
 var label=el("label","actualites-important");var important=el("input");important.type="checkbox";important.name="important";label.append(important,document.createTextNode(" Annonce importante (notification aux destinataires)"));
 var pinLabel=el("label","actualites-important");var pin=el("input");pin.type="checkbox";pin.name="epinglee";pinLabel.append(pin,document.createTextNode(" Épingler en haut du fil"));
 var retention=el("div","actualites-retention");var expiry=el("label","","Masquer à partir du");var expiryInput=el("input");expiryInput.type="datetime-local";expiryInput.name="expire_le";expiry.appendChild(expiryInput);
 var deletion=el("label","","Supprimer définitivement le");var deletionInput=el("input");deletionInput.type="datetime-local";deletionInput.name="supprimer_le";deletion.appendChild(deletionInput);retention.append(expiry,deletion);
 var submit=el("button","bouton","Publier");submit.type="submit";
 card.append(title,body,row,label,pinLabel,retention,submit);return card;
}
function gestionPublieurs(){
 if(!ctx||(ctx.fonctions||[]).indexOf("Pasteur")<0)return null;
 var card=el("section","actualites-gestion");card.appendChild(el("h3","","Personnes autorisées à publier"));
 card.appendChild(el("p","","Le Pasteur peut désigner ou retirer les membres autorisés à publier des annonces."));
 var select=el("select");select.setAttribute("aria-label","Choisir un membre à autoriser");
 var first=el("option","","Choisir un membre");first.value="";select.appendChild(first);
 membres.filter(function(m){return m.aCompteConnecte;}).sort(function(a,b){return (a.prenom+" "+a.nom).localeCompare(b.prenom+" "+b.nom,"fr");}).forEach(function(m){
  var o=el("option","",[m.prenom,m.nom].filter(Boolean).join(" "));o.value=m.id;select.appendChild(o);
 });
 var line=el("label","actualites-permission");var check=el("input");check.type="checkbox";check.disabled=true;line.append(check,document.createTextNode(" Autoriser à publier dans le fil d’actualité"));
 var status=el("p","actualites-permission-status","Sélectionne un membre pour consulter son autorisation.");
 select.addEventListener("change",async function(){
  check.disabled=true;check.checked=false;
  if(!select.value){status.textContent="Sélectionne un membre pour consulter son autorisation.";return;}
  status.textContent="Vérification de l’autorisation…";
  try{var data=await api.chargerAutorisations(select.value);check.checked=(data.accordees||[]).indexOf("publier_actualites")>=0;check.disabled=false;status.textContent=check.checked?"Cette personne peut publier.":"Cette personne ne peut pas publier.";}
  catch(err){status.textContent=err.message||"Impossible de vérifier cette autorisation.";}
 });
 check.addEventListener("change",async function(){
  if(!select.value)return;check.disabled=true;
  try{await api.definirAutorisation(select.value,"publier_actualites",check.checked);status.textContent=check.checked?"Autorisation accordée.":"Autorisation retirée.";}
  catch(err){check.checked=!check.checked;status.textContent=err.message||"Modification impossible.";}
  finally{check.disabled=false;}
 });
 card.append(select,line,status);return card;
}
function peutGererPublication(p){
 return !!ctx&&!!ctx.membre&&(
  (ctx.fonctions||[]).indexOf("Pasteur")>=0||
  ((ctx.permissions||[]).indexOf("publier_actualites")>=0&&p.cree_par===ctx.membre.id)||
  (!!p.temoignage_id&&(ctx.permissions||[]).indexOf("gerer_temoignages")>=0)
 );
}
function valeurDateLocale(value){
 if(!value)return "";
 var d=new Date(value);if(isNaN(d.getTime()))return "";
 d.setMinutes(d.getMinutes()-d.getTimezoneOffset());
 return d.toISOString().slice(0,16);
}
function editeurPublication(p){
 var panel=el("form","actualites-editeur");panel.hidden=true;
 var heading=el("strong","","Modifier la publication");
 var title=el("input");title.type="text";title.maxLength=140;title.value=p.titre||"";title.placeholder="Titre";title.setAttribute("aria-label","Titre de la publication");
 var content=el("textarea");content.rows=4;content.maxLength=5000;content.value=p.contenu||"";content.placeholder="Contenu";content.setAttribute("aria-label","Contenu de la publication");
 var audience=el("select");
 [["eglise","Toute l'Église"],["departement","Un département"]].forEach(function(x){var o=el("option","",x[1]);o.value=x[0];audience.appendChild(o);});
 audience.value=p.audience_type||"eglise";audience.setAttribute("aria-label","Audience de la publication");
 var dep=el("select");var empty=el("option","","Choisir le département");empty.value="";dep.appendChild(empty);
 departements.forEach(function(d){var o=el("option","",d.nom);o.value=d.id;dep.appendChild(o);});
 dep.value=p.department_id?String(p.department_id):"";dep.setAttribute("aria-label","Département destinataire");
 dep.disabled=audience.value!=="departement";
 audience.addEventListener("change",function(){dep.disabled=audience.value!=="departement";});
 var expiry=el("input");expiry.type="datetime-local";expiry.value=valeurDateLocale(p.expire_le);expiry.min=valeurDateLocale(new Date().toISOString());expiry.setAttribute("aria-label","Date de masquage");
 var deletion=el("input");deletion.type="datetime-local";deletion.value=valeurDateLocale(p.supprimer_le);deletion.min=valeurDateLocale(new Date().toISOString());deletion.setAttribute("aria-label","Date de suppression");
 var important=el("input");important.type="checkbox";important.checked=!!p.est_important;
 var pin=el("input");pin.type="checkbox";pin.checked=!!p.est_epinglee;
 var impLabel=el("label","actualites-edit-check");impLabel.append(important,document.createTextNode(" Annonce importante"));
 var pinLabel=el("label","actualites-edit-check");pinLabel.append(pin,document.createTextNode(" Épingler en haut"));
 var dates=el("div","actualites-edit-dates");
 var expLabel=el("label","","Masquer à partir du");expLabel.appendChild(expiry);
 var delLabel=el("label","","Supprimer définitivement le");delLabel.appendChild(deletion);dates.append(expLabel,delLabel);
 var save=el("button","actualites-envoyer","Enregistrer");save.type="submit";
 var cancel=btn("Annuler",function(){panel.hidden=true;},"actualites-edit-cancel");
 panel.addEventListener("submit",async function(e){
  e.preventDefault();
  if(!title.value.trim()&&!content.value.trim()&&!p.fichier_id&&!p.evenement_id&&!p.temoignage_id&&!p.enseignement_id){note("La publication doit contenir un titre, un message ou un contenu associé.","erreur");return;}
  var maintenant=Date.now();
  if(expiry.value&&new Date(expiry.value).getTime()<=maintenant){note("La date de masquage doit être dans le futur. Pour retirer immédiatement la publication, utilise Supprimer.","erreur");return;}
  if(deletion.value&&new Date(deletion.value).getTime()<=maintenant){note("La date de suppression doit être dans le futur.","erreur");return;}
  if(audience.value==="departement"&&!dep.value){note("Choisis le département destinataire.","erreur");return;}
  if(expiry.value&&deletion.value&&new Date(deletion.value)<new Date(expiry.value)){note("La date de suppression doit être postérieure à la date de masquage.","erreur");return;}
  save.disabled=true;
  try{
   await api.modifierActualite(p.id,{
    titre:title.value.trim()||null,contenu:content.value.trim()||null,
    audience_type:audience.value,department_id:audience.value==="departement"?Number(dep.value):null,
    est_important:important.checked,est_epinglee:pin.checked,
    expire_le:expiry.value?new Date(expiry.value).toISOString():null,
    supprimer_le:deletion.value?new Date(deletion.value).toISOString():null
   });
   note("Publication modifiée. La modification est enregistrée dans l'historique.","succes");
   await refresh();
  }catch(err){note(err.message||"Modification impossible. Vérifie tes droits.","erreur");}
  finally{save.disabled=false;}
 });
 panel.append(heading,title,content,audience,dep,dates,impLabel,pinLabel,save,cancel);
 return panel;
}
function historiquePublications(){
 var panel=el("section","actualites-historique");panel.hidden=true;
 var head=el("div","actualites-historique-head");head.appendChild(el("strong","","Historique des publications"));
 var close=btn("Fermer",function(){panel.hidden=true;},"actualites-edit-cancel");head.appendChild(close);panel.appendChild(head);
 var list=el("div","actualites-historique-liste");list.textContent="Ouvre l'historique pour charger les opérations.";panel.appendChild(list);
 var loaded=false,loading=false;
 panel.charger=function(){
  if(loaded||loading)return;
  loading=true;list.textContent="Chargement de l'historique…";
  api.listerHistoriquePublicationsActualites(60).then(function(rows){
   loaded=true;loading=false;list.textContent="";
   if(!rows.length){list.appendChild(el("p","","Aucune opération enregistrée pour le moment."));return;}
   rows.forEach(function(row){
    var item=el("article","actualites-historique-item");
    var labels={creation:"Publication créée",modification:"Publication modifiée",suppression:"Publication supprimée"};
    var data=row.after_data||row.before_data||{};
    var typeLabels={annonce:"Annonce",photo:"Photo",video:"Vidéo",audio:"Audio",evenement:"Événement",temoignage:"Témoignage",enseignement:"Enseignement"};
    item.append(el("strong","",labels[row.action]||row.action),el("small","",date(row.created_at)+" · "+(row.actor_member_id?nom(row.actor_member_id):"Système")));
    item.appendChild(el("p","",data.titre||("Publication · "+(typeLabels[data.type_publication]||"Contenu archivé"))));
    if(row.action==="modification"&&row.before_data&&row.after_data){
     var before=row.before_data,after=row.after_data,changes=[];
     if((before.titre||"")!==(after.titre||""))changes.push("Titre");
     if((before.contenu||"")!==(after.contenu||""))changes.push("Message");
     if((before.audience_type||"")!==(after.audience_type||"")||before.department_id!==after.department_id)changes.push("Destinataires");
     if(!!before.est_important!==!!after.est_important)changes.push("Importance");
     if(!!before.est_epinglee!==!!after.est_epinglee)changes.push("Épinglage");
     if((before.expire_le||"")!==(after.expire_le||"")||(before.supprimer_le||"")!==(after.supprimer_le||""))changes.push("Dates de visibilité/suppression");
     item.appendChild(el("small","","Éléments modifiés : "+(changes.join(", ")||"Mise à jour des données")));
    }
    item.appendChild(el("small","","Référence : "+row.publication_id));
    list.appendChild(item);
   });
  }).catch(function(err){
   loading=false;list.textContent="";
   list.appendChild(el("p","","Historique indisponible : "+(err.message||"erreur inconnue")));
   list.appendChild(btn("Réessayer",function(){panel.charger();},"actualites-edit-button"));
  });
 };
 return panel;
}
function rendrePieceJointe(card,p){
 if(p.fichier_id){
  var file=(mediaData.files||[]).find(function(x){return x.id===p.fichier_id;});if(!file)return;
  var wrap=el("div","actualites-piece-jointe");
  if(file.type_fichier==="photo"&&file.url){var img=el("img","actualites-photo");img.src=file.url;img.alt=file.nom_fichier||"Photo de l'Église";img.loading="lazy";wrap.appendChild(img);}
  else if(file.type_fichier==="video"&&file.url){
   var video=el("video","actualites-video");video.src=file.url;video.muted=true;video.loop=true;video.playsInline=true;video.preload="metadata";video.controls=true;if(file.telechargement_autorise!==true)video.setAttribute("controlsList","nodownload");
   video.addEventListener("click",function(){video.muted=false;video.controls=true;});
   if("IntersectionObserver" in window){var observer=new IntersectionObserver(function(entries){entries.forEach(function(entry){if(entry.isIntersecting&&entry.intersectionRatio>=0.6){video.play().catch(function(){});}else video.pause();});},{threshold:[0,0.6,1]});observer.observe(video);}
   wrap.appendChild(video);
  }else if(file.type_fichier==="audio"&&file.url){var audio=el("audio","actualites-audio");audio.src=file.url;audio.controls=true;audio.preload="none";if(file.telechargement_autorise!==true)audio.setAttribute("controlsList","nodownload");wrap.appendChild(audio);}
  if(file.nom_fichier)wrap.appendChild(el("small","actualites-fichier-nom",file.nom_fichier));
  if(file.telechargement_autorise===true&&file.download_url){var dl=el("a","actualites-telecharger","Télécharger");dl.href=file.download_url;dl.rel="noopener";wrap.appendChild(dl);}
  card.appendChild(wrap);return;
 }
 if(p.evenement_id){
  var ev=evenements.find(function(x){return x.id===p.evenement_id;});if(ev){var box=el("div","actualites-piece-jointe actualites-evenement");box.appendChild(el("strong","","📅 "+ev.titre));box.appendChild(el("p","",new Date(ev.date_debut+"T00:00:00").toLocaleDateString("fr-FR")+(ev.heure_debut?" · "+ev.heure_debut.slice(0,5):"")));if(ev.lieu)box.appendChild(el("small","",ev.lieu));if(ev.description)box.appendChild(el("p","",ev.description));card.appendChild(box);}return;
 }
 if(p.temoignage_id){
  var tm=temoignages.find(function(x){return x.id===p.temoignage_id;});if(tm){var box=el("div","actualites-piece-jointe actualites-temoignage");box.appendChild(el("strong","","Témoignage"));if(tm.afficher_nom)box.appendChild(el("small","",nom(tm.auteur_id)));if(tm.contenu_texte)box.appendChild(el("p","",tm.contenu_texte));if(tm.type_temoignage==="audio"&&tm.audio_path){var audio=el("audio","actualites-audio");audio.controls=true;audio.preload="none";api.urlAudioTemoignage(tm.audio_path).then(function(url){audio.src=url;}).catch(function(){});box.appendChild(audio);}card.appendChild(box);}return;
 }
 if(p.enseignement_id){
  var te=(mediaData.teachings||[]).find(function(x){return x.id===p.enseignement_id;});if(te){var box=el("div","actualites-piece-jointe actualites-enseignement");box.appendChild(el("strong","","📖 "+te.theme));if(te.references_bibliques&&te.references_bibliques.length)box.appendChild(el("small","",te.references_bibliques.join(" · ")));box.appendChild(el("p","",te.contenu));var offline=el("a","actualites-telecharger","Télécharger pour lecture hors ligne");offline.href="data:text/plain;charset=utf-8,"+encodeURIComponent(te.theme+"\n"+(te.references_bibliques||[]).join(" · ")+"\n\n"+te.contenu);offline.download="enseignement-"+String(te.date_enseignement||"sion")+".txt";box.appendChild(offline);card.appendChild(box);}
 }
}
function render(){
 root.textContent="";
 var head=el("div","actualites-entete");head.append(el("h2","","Fil d'actualité"),el("p","","Les annonces et informations qui te concernent dans la vie de l'Église."));
 var actions=el("div","actualites-actions");
 var fonctionsCompte=(ctx&&ctx.fonctions)||[];
 actions.appendChild(btn("▦ Dashboard",function(){document.dispatchEvent(new CustomEvent("sion:ouvrir-dashboard"));},"actualites-dashboard-link"));
 actions.appendChild(btn("↻ Actualiser",refresh,"actualites-refresh"));head.appendChild(actions);root.appendChild(head);
 var peutVoirHistorique=!!ctx&&(
  (ctx.fonctions||[]).indexOf("Pasteur")>=0||
  (ctx.departements||[]).some(function(d){return String(d.nom||"").toLowerCase().indexOf("conseil")>=0;})
 );
 if(peutVoirHistorique){
  var historyButton=btn("Historique",function(){var panel=root.querySelector(".actualites-historique");panel.hidden=!panel.hidden;if(!panel.hidden&&panel.charger)panel.charger();},"actualites-history-button");
  head.appendChild(historyButton);root.appendChild(historiquePublications());
 }
 var message=el("p","message");message.id="actualites-message";message.hidden=true;root.appendChild(message);
 if(peutPublier())root.appendChild(composer());
 var gestion=gestionPublieurs();if(gestion)root.appendChild(gestion);
 var list=el("div","actualites-liste");list.id="actualites-liste";root.appendChild(list);
 if(!publications.length){list.appendChild(el("p","actualites-vide","Aucune actualité à afficher pour le moment."));return;}
 publications.forEach(function(p){
  var card=el("article","actualites-publication");card.dataset.id=p.id;
  var top=el("div","actualites-publication-top");var by=el("div","actualites-auteur");
  by.append(el("strong","",p.temoignage_id?"Témoignage":nom(p.cree_par)),el("small","",date(p.publie_le)));
  top.appendChild(by);
  var tags=el("div","actualites-tags");
  var audienceLabel=p.evenement_id?"Événement · visibilité selon les destinataires de l'agenda":(p.audience_type==="eglise"?"Toute l'Église":(departements.find(function(d){return d.id===p.department_id;})||{}).nom||"Département");
  tags.appendChild(el("span","actualites-tag",audienceLabel));
  if(p.est_important)tags.appendChild(el("span","actualites-tag important","Important"));
  if(p.est_epinglee)tags.appendChild(el("span","actualites-tag epingle","Épinglée"));
  top.appendChild(tags);card.appendChild(top);
  if(p.titre)card.appendChild(el("h3","actualites-titre",p.titre));
  if(p.contenu)card.appendChild(el("p","actualites-texte",p.contenu));
  rendrePieceJointe(card,p);
  if(peutGererPublication(p)){
   var management=el("div","actualites-gestion-publication");
   var editButton=btn("Modifier",function(){editor.hidden=!editor.hidden;},"actualites-edit-button");
   var editor=editeurPublication(p);
   var deleteButton=btn("Supprimer",async function(){
    if(!window.confirm("Supprimer définitivement cette publication et ses réactions/commentaires ?"))return;
    deleteButton.disabled=true;
    try{await api.supprimerActualite(p.id);note("Publication supprimée. L'opération reste dans l'historique.","succes");await refresh();}
    catch(err){note(err.message||"Suppression impossible. Vérifie tes droits.","erreur");deleteButton.disabled=false;}
   },"actualites-delete-button");
   management.append(editButton,deleteButton);card.append(management,editor);
  }
  var rs=reactions.filter(function(r){return r.publication_id===p.id;});
  var reactionBox=el("div","actualites-reactions");
  EMOJIS.forEach(function(emoji){
   var mine=rs.some(function(r){return r.member_id===ctx.membre.id&&r.emoji===emoji;});
   var count=rs.filter(function(r){return r.emoji===emoji;}).length;
   reactionBox.appendChild(btn(emoji+(count?" "+count:""),async function(){
    try{await api.basculerReactionActualite(p.id,ctx.membre.id,emoji);await refresh();}
    catch(err){note(err.message||"Réaction impossible.","erreur");}
   },mine?"actualites-reaction active":"actualites-reaction"));
  });card.appendChild(reactionBox);
  var comments=commentaires.filter(function(c){return c.publication_id===p.id;});
  var commentList=el("div","actualites-commentaires");
  comments.forEach(function(c){var line=el("p","actualites-commentaire");line.append(el("strong","",nom(c.member_id)),document.createTextNode(" "+c.contenu));commentList.appendChild(line);});
  if(comments.length)card.appendChild(commentList);
  var form=el("form","actualites-comment-form");var input=el("input");input.type="text";input.maxLength=90;input.placeholder="Écrire un commentaire…";input.setAttribute("aria-label","Commentaire de 90 caractères maximum");
  var count=el("small","actualites-compteur","0/90");input.addEventListener("input",function(){count.textContent=input.value.length+"/90";});
  var send=el("button","actualites-envoyer","Envoyer");send.type="submit";
  form.addEventListener("submit",async function(e){e.preventDefault();var value=input.value.trim();if(!value)return;if(value.length>90){note("Le commentaire est limité à 90 caractères.","erreur");return;}send.disabled=true;
   try{await api.commenterActualite(p.id,ctx.membre.id,value);await refresh();}
   catch(err){note(err.message||"Commentaire impossible.","erreur");}
   finally{send.disabled=false;}
  });
  form.append(input,count,send);card.appendChild(form);list.appendChild(card);
 });
 var targetId=new URLSearchParams(window.location.search).get("publication");
 if(targetId){var target=Array.prototype.find.call(list.children,function(item){return item.dataset&&item.dataset.id===targetId;});if(target){target.scrollIntoView({behavior:"smooth",block:"center"});api.marquerNotificationsActualiteLues(targetId).catch(function(){});window.history.replaceState({},document.title,window.location.pathname);}}
}
async function refresh(){
 if(chargement||!root)return;chargement=true;
 try{
  var ids=publications.map(function(p){return p.id;});
  publications=await api.listerPublicationsActualites();
  if(window.SionOfflineStore){try{await window.SionOfflineStore.enregistrer("actualites","fil-principal",publications);}catch(cacheErreur){console.warn("[SION] Cache du fil non disponible :",cacheErreur);}}
  ids=publications.map(function(p){return p.id;});
  var r=await Promise.all([api.listerReactionsActualites(ids),api.listerCommentairesActualites(ids)]);
  reactions=r[0]||[];commentaires=r[1]||[];render();
 }catch(err){note(err.message||"Impossible de charger le fil d'actualité.","erreur");}
 finally{chargement=false;}
}
async function open(){
 root=document.getElementById("accueil-fil-actualite");if(!root)return;
 root.textContent="";root.appendChild(el("p","actualites-chargement","Chargement du fil d'actualité…"));
 try{
  var user=await api.utilisateur();if(!user)throw new Error("Session absente.");
  if(window.SionOfflineStore)await window.SionOfflineStore.ouvrirPourUtilisateur(user.id);
  publications=await api.listerPublicationsActualites();
  if(window.SionOfflineStore)await window.SionOfflineStore.enregistrer("actualites","fil-principal",publications);
  var data=await Promise.all([api.chargerMaFiche(user.id),api.listerMembres(),api.listerDepartements(),api.listerMediatheque(),api.listerEvenements(),api.listerTemoignages()]);
  ctx=data[0];membres=data[1]||[];departements=data[2]||[];mediaData=data[3]||{files:[],teachings:[]};evenements=data[4]||[];temoignages=(data[5]||[]).filter(function(t){return t.statut==="valide"||t.statut==="publie";});
  if(!ctx.membre||!ctx.membre.compte_actif)throw new Error("Un compte membre actif est nécessaire.");
  var deepLinkId=new URLSearchParams(window.location.search).get("publication");
  if(deepLinkId&&!publications.some(function(p){return p.id===deepLinkId;})){
   var linked=await api.chargerPublicationActualite(deepLinkId);
   if(linked)publications.unshift(linked);
  }
  var ids=publications.map(function(p){return p.id;});
  var r=await Promise.all([api.listerReactionsActualites(ids),api.listerCommentairesActualites(ids)]);
  reactions=r[0]||[];commentaires=r[1]||[];render();
 }catch(err){
  var serveurHS=window.SionOffline&&typeof window.SionOffline.serveurEstIndisponible==="function"&&window.SionOffline.serveurEstIndisponible();
  if((!navigator.onLine||serveurHS)&&window.SionOfflineStore){
   try{
    var entrees=await window.SionOfflineStore.lister("actualites");
    var copie=(entrees||[]).find(function(item){return item.key==="fil-principal";});
    if(copie&&Date.now()-copie.updatedAt<=7*24*60*60*1000){rendreFilHorsLigne(copie.data);return;}
    if(copie&&typeof window.SionOfflineStore.supprimer==="function"){
     await window.SionOfflineStore.supprimer("actualites","fil-principal");
    }
   }catch(stockageErreur){console.warn("[SION] Lecture ou nettoyage du fil local impossible :",stockageErreur);}
  }
  root.textContent="";var msg=el("p","message erreur",err.message||"Le fil d'actualité est indisponible.");root.appendChild(msg);
 }
}
document.addEventListener("sion:ouvrir-fil-actualite",open);
})();
