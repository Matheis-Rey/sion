(function(){
"use strict";
var api=window.SionApi,root,events=[],files=[],manager=false,activeMember=false,filter="photo",used=0,quota=1073741824,albumTimer=null,albumIndex=0,albumPhotos=[];
function el(t,c,s){var n=document.createElement(t);if(c)n.className=c;if(s!==undefined)n.textContent=s;return n;}
function button(s,c,fn){var b=el("button",c||"bouton-secondaire",s);b.type="button";b.addEventListener("click",fn);return b;}
function msg(s,k){var n=document.getElementById("mediatheque-msg");if(n){n.textContent=s||"";n.className="message "+(k||"info");n.hidden=!s;}}
function bytes(n){return n>1048576?(n/1048576).toFixed(1)+" Mo":Math.round(n/1024)+" Ko";}
function dateFR(d){return d?d.split("-").reverse().join("/"):"";}
function eventDate(e){return e.date_evenement||"";}
function sortEvents(a,b){return eventDate(b).localeCompare(eventDate(a))||String(b.created_at||"").localeCompare(String(a.created_at||""));}
function sortFiles(a,b){return String(b.created_at||b.date_creation||"").localeCompare(String(a.created_at||a.date_creation||""));}
function eventFiles(ev,type){return files.filter(function(f){return f.evenement_id===ev.id&&f.type_fichier===type;}).sort(sortFiles);}
function stopAlbum(){if(albumTimer){clearInterval(albumTimer);albumTimer=null;}}
function closeViewer(){stopAlbum();var v=document.getElementById("media-viewer");if(v)v.remove();}
function viewerBase(title){closeViewer();var v=el("div","media-viewer");v.id="media-viewer";v.setAttribute("role","dialog");v.setAttribute("aria-modal","true");var panel=el("div","media-viewer-panel");var top=el("div","media-viewer-top");top.appendChild(el("h2","",title));top.appendChild(button("Fermer","media-viewer-close",closeViewer));panel.appendChild(top);v.appendChild(panel);v.addEventListener("click",function(e){if(e.target===v)closeViewer();});document.addEventListener("keydown",escapeViewer,{once:true});document.body.appendChild(v);return panel;}
function escapeViewer(e){if(e.key==="Escape")closeViewer();}
function initMenu(){}
function build(){
 root=document.getElementById("mediatheque-contenu");if(!root)return;root.textContent="";
 root.appendChild(el("h1","titre-page","Médiathèque"));
 root.appendChild(el("p","aide","Photos, vidéos et enregistrements de la vie de l’Église, classés du plus récent au plus ancien."));
 var m=el("p","message");m.id="mediatheque-msg";m.hidden=true;m.setAttribute("role","status");root.appendChild(m);
 var q=el("section","mediatheque-quota");q.appendChild(el("strong","","Stockage utilisé"));var bar=el("div","mediatheque-bar"),fill=el("span");fill.id="media-fill";bar.appendChild(fill);q.appendChild(bar);var ql=el("small");ql.id="media-quota-label";q.appendChild(ql);root.appendChild(q);
 var nav=el("nav","mediatheque-filtres");[["photo","Photos"],["video","Vidéos"],["audio","Audios"],["summary","Résumés"]].forEach(function(x){var b=button(x[1],"mediatheque-filtre",function(){filter=x[0];draw();});b.dataset.filter=x[0];b.setAttribute("aria-pressed",x[0]===filter?"true":"false");nav.appendChild(b);});root.appendChild(nav);
 var search=el("section","mediatheque-search");search.appendChild(el("label","","Filtrer par date d’événement"));var date=el("input");date.type="date";date.id="media-date";search.appendChild(date);search.appendChild(button("Valider","bouton-secondaire",draw));search.appendChild(button("Effacer","bouton-texte",function(){date.value="";draw();}));root.appendChild(search);
 var create=el("section","carte");create.id="media-create";create.appendChild(button("＋ Créer un événement","bouton",function(){eventForm();}));root.appendChild(create);
 var form=el("section","carte");form.id="media-form";form.hidden=true;root.appendChild(form);
 var admin=el("section","");admin.id="media-admin-events";root.appendChild(admin);
 var list=el("div");list.id="media-events";root.appendChild(list);
}
function eventForm(ev){
 var f=document.getElementById("media-form");f.textContent="";f.hidden=false;f.appendChild(el("h2","",ev?"Modifier l’événement":"Nouvel événement"));
 var title=el("input");title.value=ev?ev.titre:"";title.maxLength=160;title.placeholder="Titre";
 var date=el("input");date.type="date";date.value=ev?ev.date_evenement:new Date().toISOString().slice(0,10);
 var type=el("select");["culte","répétition","conférence","séminaire","évangélisation","jeunesse","autre"].forEach(function(t){var o=el("option","",t);o.value=t;type.appendChild(o);});type.value=ev?ev.type_activite:"culte";
 var desc=el("textarea");desc.rows=2;desc.placeholder="Description facultative";desc.value=ev?ev.description||"":"";
 var summary=el("textarea");summary.rows=5;summary.placeholder="Résumé écrit du culte ou de l’activité";summary.value=ev?ev.resume_culte||"":"";
 [["Titre",title],["Date",date],["Type d’activité",type],["Description",desc],["Résumé écrit du culte ou de l’activité",summary]].forEach(function(p){var l=el("label","mediatheque-field",p[0]);l.appendChild(p[1]);f.appendChild(l);});
 f.appendChild(el("h3","sous-titre-page","Ajouter des fichiers à cet événement"));
 f.appendChild(el("p","aide","Vous pouvez sélectionner plusieurs fichiers. Les fichiers seront envoyés après l’enregistrement de l’événement."));
 var selections=[];
 [
  {type:"photo",label:"Photos",accept:"image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp",max:10485760,multiple:true},
  {type:"video",label:"Vidéos",accept:"video/mp4,video/webm,.mp4,.webm",max:52428800,multiple:true},
  {type:"audio",label:"Audios",accept:"audio/mpeg,audio/mp4,audio/aac,audio/ogg,audio/wav,audio/x-wav,.mp3,.m4a,.aac,.ogg,.wav",max:52428800,multiple:true}
 ].forEach(function(spec){
  var l=el("label","mediatheque-field","Fichiers "+spec.label+" ( "+(spec.max/1048576)+" Mo maximum par fichier )");
  var input=el("input","mediatheque-event-file");input.type="file";input.accept=spec.accept;input.multiple=spec.multiple;
  var info=el("small","mediatheque-file-info","Aucun fichier sélectionné");
  input.addEventListener("change",function(){var chosen=Array.prototype.slice.call(input.files||[]);info.textContent=chosen.length?chosen.length+" fichier(s) sélectionné(s) : "+chosen.map(function(x){return x.name;}).join(", "):"Aucun fichier sélectionné";});
  l.appendChild(input);l.appendChild(info);f.appendChild(l);selections.push({type:spec.type,input:input,max:spec.max});
 });
 var save=button("Enregistrer l’événement et envoyer les fichiers","bouton",function(){
  if(!title.value.trim()||!date.value){msg("Le titre et la date sont obligatoires.","erreur");return;}
  var pending=[];
  selections.forEach(function(s){Array.prototype.forEach.call(s.input.files||[],function(file){
   var allowed=s.type==="photo"?["image/jpeg","image/png","image/webp"]:s.type==="video"?["video/mp4","video/webm"]:["audio/mpeg","audio/mp4","audio/aac","audio/ogg","audio/wav","audio/x-wav"];
   if(file.size<=0||file.size>s.max||allowed.indexOf(file.type)===-1){pending.push({invalid:true,name:file.name,type:s.type,max:s.max});}
   else pending.push({file:file,type:s.type});
  });});
  if(pending.some(function(x){return x.invalid;})){var bad=pending.filter(function(x){return x.invalid;})[0];msg("Fichier non accepté : "+bad.name+". Vérifiez le format et la limite de "+(bad.max/1048576)+" Mo.","erreur");return;}
  if(selections[0].input.files.length>5){msg("Vous pouvez ajouter 5 photos maximum à la fois.","erreur");return;}
  save.disabled=true;save.textContent="Enregistrement et envoi…";
  var data={titre:title.value.trim(),date_evenement:date.value,type_activite:type.value,description:desc.value.trim()||null,resume_culte:summary.value.trim()||null};
  (ev?api.modifierEvenementMediatheque(ev.id,data):api.creerEvenementMediatheque(data))
   .then(function(savedEvent){
    var chain=Promise.resolve();
    pending.forEach(function(item){chain=chain.then(function(){msg("Envoi de "+item.file.name+"…");return api.envoyerFichierMediatheque(item.file,savedEvent.id,item.type);});});
    return chain.then(function(){f.hidden=true;msg(pending.length?"Événement et fichiers enregistrés.":"Événement enregistré.","succes");return refresh();})
     .catch(function(error){f.hidden=true;return refresh().then(function(){msg("L’événement a été enregistré, mais l’envoi d’un fichier a échoué : "+(error.message||"erreur inconnue")+". Vous pourrez réessayer depuis les boutons d’ajout de médias de cet événement.","erreur");});});
   })
   .catch(function(error){msg(error.message||"Enregistrement impossible.","erreur");})
   .then(function(){save.disabled=false;save.textContent="Enregistrer l’événement et envoyer les fichiers";});
 });
 f.appendChild(save);
 f.appendChild(button("Annuler","bouton-texte",function(){f.hidden=true;}));
}
function upload(event,type){
 var input=el("input");input.type="file";input.hidden=true;input.multiple=true;input.accept=type==="photo"?"image/jpeg,image/png,image/webp":type==="audio"?"audio/mpeg,audio/mp4,audio/aac,audio/ogg,audio/wav,audio/x-wav": "video/mp4,video/webm";
 input.addEventListener("change",function(){var chosen=Array.prototype.slice.call(input.files||[]),max=type==="photo"?10485760:52428800;if(type==="photo"&&chosen.length>5){msg("5 photos maximum par envoi.","erreur");input.value="";return;}if(chosen.some(function(x){return x.size>max;})){msg(type==="photo"?"10 Mo maximum par photo.":"50 Mo maximum par fichier.","erreur");input.value="";return;}var p=Promise.resolve();chosen.forEach(function(file){p=p.then(function(){msg("Envoi de "+file.name+"…");return api.envoyerFichierMediatheque(file,event.id,type);});});p.then(function(){msg("Fichier(s) ajouté(s).","succes");return refresh();}).catch(function(e){msg(e.message||"Envoi impossible.","erreur");refresh();});input.value="";});return input;
}
function deleteButton(f){return manager?button("Supprimer","bouton-texte bouton-danger-texte",function(){if(confirm("Supprimer définitivement ce fichier ?"))api.supprimerFichierMediatheque(f.id).then(refresh).catch(function(e){msg(e.message,"erreur");});}):null;}
function openVideo(f){var p=viewerBase(f.nom_fichier),v=el("video","media-video-player");v.controls=true;v.autoplay=true;v.playsInline=true;v.preload="auto";v.src=f.url;p.appendChild(v);}
function openAlbum(ev,photos){
 albumPhotos=photos.slice();albumIndex=0;var p=viewerBase(ev.titre+" · "+dateFR(ev.date_evenement)),stage=el("div","media-album-stage"),img=el("img","media-album-main");img.alt="Photo de l’album";stage.appendChild(img);p.appendChild(stage);
 var controls=el("div","media-album-controls"),counter=el("span","media-album-counter");function show(){if(!albumPhotos.length)return;img.src=albumPhotos[albumIndex].url;counter.textContent=(albumIndex+1)+" / "+albumPhotos.length;}controls.appendChild(button("‹","media-arrow",function(){albumIndex=(albumIndex-1+albumPhotos.length)%albumPhotos.length;show();}));controls.appendChild(counter);controls.appendChild(button("›","media-arrow",function(){albumIndex=(albumIndex+1)%albumPhotos.length;show();}));p.appendChild(controls);
 var thumbs=el("div","media-album-thumbs");albumPhotos.forEach(function(f,i){var t=el("button","media-album-thumb");t.type="button";var im=el("img");im.src=f.url;im.alt=f.nom_fichier;t.appendChild(im);t.addEventListener("click",function(){albumIndex=i;show();});thumbs.appendChild(t);});p.appendChild(thumbs);show();albumTimer=setInterval(function(){albumIndex=(albumIndex+1)%albumPhotos.length;show();},5000);
}
function photoAlbumCard(ev,photos){
 var c=el("button","media-gallery-card media-photo-album");c.type="button";var stage=el("div","media-gallery-preview"),img=el("img");img.src=photos[0].url;img.alt="Aperçu de "+ev.titre;stage.appendChild(img);c.appendChild(stage);c.appendChild(el("strong","",ev.titre));c.appendChild(el("small","",dateFR(ev.date_evenement)+" · "+photos.length+" photo(s)"));c.addEventListener("click",function(){openAlbum(ev,photos);});
 if(photos.length>1){var i=0;var timer=setInterval(function(){if(!c.isConnected){clearInterval(timer);return;}i=(i+1)%photos.length;img.src=photos[i].url;},5000);}
 return c;
}
function videoCard(f,ev){
 var c=el("button","media-gallery-card media-video-card");c.type="button";var stage=el("div","media-gallery-preview"),v=el("video");v.src=f.url;v.muted=true;v.defaultMuted=true;v.autoplay=true;v.loop=true;v.playsInline=true;v.preload="metadata";v.setAttribute("aria-label","Aperçu animé de "+f.nom_fichier);stage.appendChild(v);stage.appendChild(el("span","media-play-mark","▶"));c.appendChild(stage);c.appendChild(el("strong","",f.nom_fichier));c.appendChild(el("small","",dateFR(ev.date_evenement)+" · "+ev.titre));c.addEventListener("click",function(){openVideo(f);});return c;
}
function audioCard(f,ev){var c=el("article","media-audio-card");var top=el("div","");top.appendChild(el("strong","",f.nom_fichier));top.appendChild(el("small","",dateFR(ev.date_evenement)+" · "+ev.titre));c.appendChild(top);var a=el("audio");a.controls=true;a.preload="none";a.src=f.url;c.appendChild(a);var del=deleteButton(f);if(del)c.appendChild(del);return c;}
function renderPhotos(rows){
 var grid=el("div","media-gallery-grid"),count=0;rows.forEach(function(ev){var photos=eventFiles(ev,"photo");if(photos.length){grid.appendChild(photoAlbumCard(ev,photos));count++;}});if(count)rootList().appendChild(grid);return count;
}
function rootList(){return document.getElementById("media-events");}
function renderDateResults(rows,list){
 var count=0;
 rows.forEach(function(ev){
  var group=el("article","carte mediatheque-event");
  group.appendChild(el("h2","",ev.titre));
  group.appendChild(el("p","mediatheque-event-meta",dateFR(ev.date_evenement)+" · "+ev.type_activite));
  var photos=eventFiles(ev,"photo");
  if(photos.length){group.appendChild(el("h3","","Photos"));group.appendChild(photoAlbumCard(ev,photos));count+=photos.length;}
  var videos=eventFiles(ev,"video");
  if(videos.length){group.appendChild(el("h3","","Vidéos"));videos.forEach(function(f){group.appendChild(videoCard(f,ev));count++;});}
  var audios=eventFiles(ev,"audio");
  if(audios.length){group.appendChild(el("h3","","Audios"));audios.forEach(function(f){group.appendChild(audioCard(f,ev));count++;});}
  if((ev.resume_culte||"").trim()){group.appendChild(el("h3","","Résumé"));group.appendChild(el("p","mediatheque-summary",ev.resume_culte));count++;}
  if(group.children.length>2)list.appendChild(group);
 });
 return count;
}
function draw(){
 var list=rootList();if(!list)return;list.textContent="";var admin=document.getElementById("media-admin-events");admin.textContent="";admin.hidden=!manager;if(manager){admin.appendChild(el("h2","sous-titre-page","Ajouter ou gérer les médias"));events.slice().sort(sortEvents).forEach(function(ev){var box=el("article","carte mediatheque-event");box.appendChild(el("strong","",ev.titre+" · "+dateFR(ev.date_evenement)));var tools=el("div","mediatheque-upload");[["photo","＋ Photos"],["audio","＋ Audio"],["video","＋ Vidéo"]].forEach(function(x){var lab=el("label","mediatheque-upload-label",x[1]);lab.appendChild(upload(ev,x[0]));tools.appendChild(lab);});box.appendChild(tools);var actions=el("div","mediatheque-upload");actions.appendChild(button("Modifier","bouton-secondaire",function(){eventForm(ev);}));actions.appendChild(button("Supprimer l’événement","bouton-texte bouton-danger-texte",function(){if(confirm("Supprimer cet événement et tous ses fichiers ?"))api.supprimerEvenementMediatheque(ev.id).then(refresh).catch(function(e){msg(e.message,"erreur");});}));box.appendChild(actions);admin.appendChild(box);});}document.querySelectorAll(".mediatheque-filtre").forEach(function(b){b.setAttribute("aria-pressed",b.dataset.filter===filter?"true":"false");});
 var d=document.getElementById("media-date").value,rows=events.slice().sort(sortEvents).filter(function(e){return !d||e.date_evenement===d;}),count=0;
 if(d){count=renderDateResults(rows,list);}
 else if(filter==="photo"){count=renderPhotos(rows);}
 else if(filter==="video"){var grid=el("div","media-gallery-grid");rows.forEach(function(ev){eventFiles(ev,"video").forEach(function(f){grid.appendChild(videoCard(f,ev));count++;});});if(count)list.appendChild(grid);}
 else if(filter==="audio"){rows.forEach(function(ev){eventFiles(ev,"audio").forEach(function(f){list.appendChild(audioCard(f,ev));count++;});});}
 else if(filter==="summary"){rows.forEach(function(ev){if((ev.resume_culte||"").trim()){var c=el("article","carte mediatheque-event");c.appendChild(el("h2","",ev.titre));c.appendChild(el("p","mediatheque-event-meta",dateFR(ev.date_evenement)+" · "+ev.type_activite));c.appendChild(el("p","mediatheque-summary",ev.resume_culte));list.appendChild(c);count++;}});}
 if(!count)list.appendChild(el("p","aide",d?"Aucun contenu pour cette date.":"Aucun contenu dans cette rubrique pour le moment."));
 var pct=Math.min(100,Math.round(used/quota*100));document.getElementById("media-fill").style.width=pct+"%";document.getElementById("media-quota-label").textContent=bytes(used)+" utilisés sur "+bytes(quota)+" ("+pct+"%).";
}
function refresh(){return api.listerMediatheque().then(function(d){events=(d.events||[]).slice().sort(sortEvents);files=(d.files||[]).slice().sort(sortFiles);used=Number(d.used_bytes||0);quota=Number(d.quota_bytes||quota);manager=!!d.can_manage;document.getElementById("media-create").hidden=!manager;draw();}).catch(function(e){msg(e.message||"Chargement impossible.","erreur");});}
function open(){if(window.SionAfficherVueMediatheque)window.SionAfficherVueMediatheque();refresh();}
function access(){return api.utilisateur().then(function(u){if(!u){activeMember=false;manager=false;return;}return api.chargerMaFiche(u.id).then(function(f){activeMember=!!(f&&f.membre&&f.membre.compte_actif&&f.membre.statut==="membre");manager=activeMember&&((f.fonctions||[]).indexOf("Pasteur")!==-1||(f.permissions||[]).indexOf("gerer_mediatheque")!==-1);});}).catch(function(){activeMember=false;manager=false;});}
function init(){if(!api)return;initMenu();build();document.addEventListener("sion:ouvrir-module-mediatheque",open);api.surChangementSession(function(e){if(["SIGNED_IN","SIGNED_OUT","INITIAL_SESSION"].indexOf(e)!==-1)access().then(function(){if(activeMember)refresh();});});access().then(function(){if(activeMember)api.initialiserMediatheque().then(function(){if(!document.getElementById("vue-mediatheque").hidden)refresh();}).catch(function(e){msg(e.message,"erreur");});});}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();