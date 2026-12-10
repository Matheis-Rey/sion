(function(){
"use strict";
var api=window.SionApi, menu, root, events=[], files=[], manager=false, filter="all", used=0, quota=1073741824;
function node(tag,cls,txt){var e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e;}
function btn(txt,cls,fn){var b=node("button",cls||"bouton-secondaire",txt);b.type="button";b.addEventListener("click",fn);return b;}
function msg(txt,kind){var e=document.getElementById("mediatheque-msg");if(e){e.textContent=txt||"";e.className="message "+(kind||"info");e.hidden=!txt;}}
function bytes(n){return n>1048576?(n/1048576).toFixed(1)+" Mo":Math.round(n/1024)+" Ko";}
function dateFR(d){return d?d.split("-").reverse().join("/"):"";}
function initMenu(){
 var list=document.querySelector("#vue-plus .menu-liste");if(!list)return;
 var li=node("li");li.hidden=true;menu=li;var b=node("button","item-menu");b.id="menu-mediatheque";b.type="button";
 b.appendChild(node("strong","","Médiathèque"));b.appendChild(node("span","","Photos, audios, vidéos et résumés des cultes"));
 b.addEventListener("click",open);li.appendChild(b);list.insertBefore(li,list.firstChild);
}
function build(){
 root=document.getElementById("mediatheque-contenu");if(!root)return;root.textContent="";
 root.appendChild(node("h1","titre-page","Médiathèque"));
 root.appendChild(node("p","aide","Les contenus sont classés par événement et par date."));
 var m=node("p","message");m.id="mediatheque-msg";m.hidden=true;m.setAttribute("role","status");root.appendChild(m);
 var q=node("section","mediatheque-quota");q.appendChild(node("strong","","Stockage utilisé"));
 var bar=node("div","mediatheque-bar"),fill=node("span");fill.id="media-fill";bar.appendChild(fill);q.appendChild(bar);
 var ql=node("small");ql.id="media-quota-label";q.appendChild(ql);root.appendChild(q);
 var nav=node("nav","mediatheque-filtres");
 [["all","Tout"],["photo","Photos"],["audio","Audios"],["video","Vidéos"],["summary","Résumés"]].forEach(function(x){
  var b=btn(x[1],"mediatheque-filtre",function(){filter=x[0];draw();});b.dataset.filter=x[0];b.setAttribute("aria-pressed",filter===x[0]?"true":"false");nav.appendChild(b);
 });root.appendChild(nav);
 var search=node("section","mediatheque-search");search.appendChild(node("label","","Rechercher par date de l’événement"));
 var date=node("input");date.type="date";date.id="media-date";search.appendChild(date);
 search.appendChild(btn("Valider","bouton-secondaire",draw));search.appendChild(btn("Effacer","bouton-texte",function(){date.value="";draw();}));root.appendChild(search);
 var create=node("section","carte");create.id="media-create";create.appendChild(btn("＋ Créer un événement","bouton",function(){eventForm();}));root.appendChild(create);
 var form=node("section","carte");form.id="media-form";form.hidden=true;root.appendChild(form);
 var list=node("div");list.id="media-events";root.appendChild(list);
}
function eventForm(ev){
 var f=document.getElementById("media-form");f.textContent="";f.hidden=false;f.appendChild(node("h2","",ev?"Modifier l’événement":"Nouvel événement"));
 var title=node("input");title.value=ev?ev.titre:"";title.maxLength=160;title.placeholder="Titre";
 var date=node("input");date.type="date";date.value=ev?ev.date_evenement:new Date().toISOString().slice(0,10);
 var type=node("select");["culte","répétition","conférence","séminaire","évangélisation","jeunesse","autre"].forEach(function(t){var o=node("option","",t);o.value=t;type.appendChild(o);});type.value=ev?ev.type_activite:"culte";
 var desc=node("textarea");desc.rows=2;desc.placeholder="Description facultative";desc.value=ev?ev.description||"":"";
 var summary=node("textarea");summary.rows=5;summary.placeholder="Résumé écrit du culte ou de l’activité";summary.value=ev?ev.resume_culte||"":"";
 [["Titre",title],["Date",date],["Type d’activité",type],["Description",desc],["Résumé",summary]].forEach(function(p){var l=node("label","mediatheque-field",p[0]);l.appendChild(p[1]);f.appendChild(l);});
 f.appendChild(btn("Enregistrer","bouton",function(){
  if(!title.value.trim()||!date.value){msg("Le titre et la date sont obligatoires.","erreur");return;}
  var data={titre:title.value.trim(),date_evenement:date.value,type_activite:type.value,description:desc.value.trim()||null,resume_culte:summary.value.trim()||null};
  (ev?api.modifierEvenementMediatheque(ev.id,data):api.creerEvenementMediatheque(data)).then(function(){f.hidden=true;msg("Événement enregistré.","succes");return refresh();}).catch(function(e){msg(e.message,"erreur");});
 }));
 f.appendChild(btn("Annuler","bouton-texte",function(){f.hidden=true;}));
}
function upload(event,type){
 var input=node("input");input.type="file";input.hidden=true;input.multiple=type==="photo";
 input.accept=type==="photo"?"image/jpeg,image/png,image/webp":type==="audio"?"audio/*":"video/mp4,video/webm";
 input.addEventListener("change",function(){
  var chosen=Array.prototype.slice.call(input.files||[]),max=type==="photo"?10485760:52428800;
  if(type==="photo"&&chosen.length>5){msg("5 photos maximum par envoi.","erreur");input.value="";return;}
  if(chosen.some(function(x){return x.size>max;})){msg(type==="photo"?"10 Mo maximum par photo.":"50 Mo maximum par fichier.","erreur");input.value="";return;}
  var p=Promise.resolve();chosen.forEach(function(file){p=p.then(function(){msg("Envoi de "+file.name+"…");return api.envoyerFichierMediatheque(file,event.id,type);});});
  p.then(function(){msg("Fichier(s) ajouté(s).","succes");return refresh();}).catch(function(e){msg(e.message||"Envoi impossible.","erreur");refresh();});input.value="";
 });return input;
}
function fileView(f){
 var c=node("article","mediatheque-file");c.appendChild(node("strong","",f.nom_fichier));c.appendChild(node("small","",bytes(f.taille_octets)+(f.type_fichier==="photo"?"":" · 30 jours")));
 if(f.url){if(f.type_fichier==="photo"){var im=node("img","mediatheque-photo");im.src=f.url;im.alt=f.nom_fichier;c.appendChild(im);}
 else if(f.type_fichier==="audio"){var a=node("audio");a.controls=true;a.preload="none";a.src=f.url;c.appendChild(a);}
 else{var v=node("video");v.controls=true;v.preload="metadata";v.playsInline=true;v.src=f.url;c.appendChild(v);}}
 if(manager)c.appendChild(btn("Supprimer","bouton-texte bouton-danger-texte",function(){if(confirm("Supprimer définitivement ce fichier ?"))api.supprimerFichierMediatheque(f.id).then(refresh).catch(function(e){msg(e.message,"erreur");});}));
 return c;
}
function eventView(ev){
 var rows=files.filter(function(f){return f.evenement_id===ev.id;});
 var shown=rows.filter(function(f){return filter==="all"||(filter!=="summary"&&f.type_fichier===filter);});
 var hasSummary=!!(ev.resume_culte||"").trim();
 if(filter==="summary"&&!hasSummary)return null;if(filter!=="all"&&filter!=="summary"&&!shown.length)return null;
 var c=node("article","carte mediatheque-event"),head=node("div","mediatheque-event-head"),left=node("div");
 left.appendChild(node("h2","",ev.titre));left.appendChild(node("p","mediatheque-event-meta",dateFR(ev.date_evenement)+" · "+ev.type_activite));
 if(ev.description)left.appendChild(node("p","",ev.description));head.appendChild(left);
 if(manager){var actions=node("div","mediatheque-event-actions");actions.appendChild(btn("Modifier","bouton-secondaire",function(){eventForm(ev);}));
 actions.appendChild(btn("Supprimer l’événement","bouton-texte bouton-danger-texte",function(){if(confirm("Supprimer l’événement et tous ses fichiers ?"))api.supprimerEvenementMediatheque(ev.id).then(refresh).catch(function(e){msg(e.message,"erreur");});}));head.appendChild(actions);}
 c.appendChild(head);
 if(hasSummary&&(filter==="all"||filter==="summary")){var s=node("section","mediatheque-summary");s.appendChild(node("h3","","Résumé du culte"));s.appendChild(node("p","",ev.resume_culte));c.appendChild(s);}
 if(manager&&filter!=="summary"){var up=node("div","mediatheque-upload");[["photo","＋ Photo"],["audio","＋ Audio"],["video","＋ Vidéo"]].forEach(function(x){var l=node("label","mediatheque-upload-label",x[1]);l.appendChild(upload(ev,x[0]));up.appendChild(l);});c.appendChild(up);}
 if(shown.length){var grid=node("div","mediatheque-files");shown.forEach(function(f){grid.appendChild(fileView(f));});c.appendChild(grid);}
 else if(filter!=="summary")c.appendChild(node("p","aide","Aucun fichier dans cette rubrique."));
 return c;
}
function draw(){
 var list=document.getElementById("media-events");if(!list)return;list.textContent="";
 document.querySelectorAll(".mediatheque-filtre").forEach(function(b){b.setAttribute("aria-pressed",b.dataset.filter===filter?"true":"false");});
 var d=document.getElementById("media-date").value, rows=events.filter(function(e){return !d||e.date_evenement===d;});
 rows.forEach(function(e){var card=eventView(e);if(card)list.appendChild(card);});
 if(!list.children.length)list.appendChild(node("p","aide",d?"Aucun contenu pour cette date d’événement.":"Aucun contenu dans cette rubrique."));
 var pct=Math.min(100,Math.round(used/quota*100));document.getElementById("media-fill").style.width=pct+"%";document.getElementById("media-quota-label").textContent=bytes(used)+" utilisés sur "+bytes(quota)+" ("+pct+"%).";
 document.querySelectorAll(".mediatheque-filtre").forEach(function(b){b.setAttribute("aria-pressed",b.dataset.filter===filter?"true":"false");});
}
function refresh(){return api.listerMediatheque().then(function(d){events=d.events||[];files=d.files||[];used=Number(d.used_bytes||0);quota=Number(d.quota_bytes||quota);manager=!!d.can_manage;document.getElementById("media-create").hidden=!manager;draw();}).catch(function(e){msg(e.message||"Chargement impossible.","erreur");});}
function open(){if(window.SionAfficherVueMediatheque)window.SionAfficherVueMediatheque();refresh();}
function access(){return api.utilisateur().then(function(u){if(!u){if(menu)menu.hidden=true;return;}return api.chargerMaFiche(u.id).then(function(f){var active=!!(f&&f.membre&&f.membre.compte_actif&&f.membre.statut==="membre");manager=active&&((f.fonctions||[]).indexOf("Pasteur")!==-1||(f.permissions||[]).indexOf("gerer_mediatheque")!==-1);if(menu)menu.hidden=!active;});}).catch(function(){if(menu)menu.hidden=true;});}
function init(){if(!api)return;initMenu();build();api.surChangementSession(function(e){if(["SIGNED_IN","SIGNED_OUT","INITIAL_SESSION"].indexOf(e)!==-1)access().then(function(){if(menu&&!menu.hidden)refresh();});});access().then(function(){if(menu&&!menu.hidden)api.initialiserMediatheque().then(function(){if(!document.getElementById("vue-mediatheque").hidden)refresh();}).catch(function(e){msg(e.message,"erreur");});});}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();
