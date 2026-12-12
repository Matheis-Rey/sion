(function(){
"use strict";
var api=window.SionApi,root,events=[],files=[],teachings=[],teachingReactions=[],teachingComments=[],memberId="",manager=false,activeMember=false,view="home",activeFolder="",activeDate="",used=0,quota=1073741824,albumTimer=null,albumIndex=0,albumPhotos=[];
function el(t,c,s){var n=document.createElement(t);if(c)n.className=c;if(s!==undefined)n.textContent=s;return n;}
function fileDateISO(f){return String(f.created_at||f.date_creation||"").slice(0,10);}
function fileDateFR(f){return dateFR(fileDateISO(f));}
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
function rootList(){return document.getElementById("media-events");}
function initMenu(){}
function build(){
 root=document.getElementById("mediatheque-contenu");if(!root)return;root.textContent="";
 root.appendChild(el("h1","titre-page","Médiathèque"));
 root.appendChild(el("p","aide","Retrouve les photos, vidéos et audios de l’Église, rangés dans des dossiers par date."));
 var m=el("p","message");m.id="mediatheque-msg";m.hidden=true;m.setAttribute("role","status");root.appendChild(m);
 var prog=el("section","media-upload-progress");prog.id="media-upload-progress";prog.hidden=true;
 var pn=el("strong");pn.id="media-upload-name";prog.appendChild(pn);
 var pd=el("small");pd.id="media-upload-detail";prog.appendChild(pd);
 var pb=el("progress");pb.id="media-upload-bar";pb.max=100;pb.value=0;prog.appendChild(pb);
 var pp=el("span","media-upload-percent","0%");pp.id="media-upload-percent";prog.appendChild(pp);root.appendChild(prog);
 var q=el("section","mediatheque-quota");q.appendChild(el("strong","","Stockage utilisé"));var bar=el("div","mediatheque-bar"),fill=el("span");fill.id="media-fill";bar.appendChild(fill);q.appendChild(bar);var ql=el("small");ql.id="media-quota-label";q.appendChild(ql);root.appendChild(q);
 var actions=el("section","media-actions-grid");actions.id="media-actions";
 actions.appendChild(button("＋ Ajouter un événement","bouton media-action-primary",function(){if(!manager){msg("Tu n’as pas l’autorisation de créer un événement. Contacte le Pasteur ou un responsable autorisé.","erreur");return;}eventForm();}));
 var teachingPublish=button("＋ Publier un enseignement","bouton-secondaire media-action-teaching",function(){if(!manager)return;teachingForm();});teachingPublish.id="media-teaching-publish";actions.appendChild(teachingPublish);
 [["photo","＋ Upload photo","media-action-photo"],["video","＋ Upload vidéo","media-action-video"],["audio","＋ Upload audio","media-action-audio"]].forEach(function(x){
  actions.appendChild(button(x[1],"bouton-secondaire media-action-upload "+x[2],function(){if(!manager){msg("Tu n’as pas l’autorisation d’ajouter des fichiers. Contacte le Pasteur ou un responsable autorisé.","erreur");return;}directUpload(x[0]);}));
 });
 root.appendChild(actions);
 var downloadPolicy=el("label","mediatheque-field","Téléchargement des nouveaux fichiers");var downloadSelect=el("select");downloadSelect.id="media-download-policy";[["yes","Autorisé pour les membres"],["no","Interdit aux membres"]].forEach(function(x){var o=el("option","",x[1]);o.value=x[0];downloadSelect.appendChild(o);});downloadPolicy.appendChild(downloadSelect);downloadPolicy.appendChild(el("small","aide","Ce réglage s’applique aux photos et vidéos ajoutées avec les boutons ci-dessus."));root.appendChild(downloadPolicy);
 var form=el("section","carte");form.id="media-form";form.hidden=true;root.appendChild(form);
 var search=el("section","mediatheque-search media-date-search");search.appendChild(el("label","","Rechercher tous les contenus d’une date"));var date=el("input");date.type="date";date.id="media-date";search.appendChild(date);search.appendChild(button("Rechercher","bouton-secondaire",function(){if(!date.value){msg("Choisis une date pour lancer la recherche.","erreur");return;}view="date-results";activeDate=date.value;draw();}));search.appendChild(button("Effacer","bouton-texte",function(){date.value="";view="home";activeDate="";draw();}));root.appendChild(search);
 var folderTitle=el("div","media-folder-heading");folderTitle.id="media-folder-heading";root.appendChild(folderTitle);
 var folders=el("section","media-folders-grid");folders.id="media-folders-grid";root.appendChild(folders);
 var list=el("div");list.id="media-events";root.appendChild(list);
 var admin=el("details","media-admin-details");admin.id="media-admin-details";
 var summary=el("summary","","Gérer les événements");admin.appendChild(summary);
 var adminList=el("section","");adminList.id="media-admin-events";admin.appendChild(adminList);root.appendChild(admin);
}
function showUploadProgress(file,detail,pct){
 var box=document.getElementById("media-upload-progress");if(!box)return;
 box.hidden=false;document.getElementById("media-upload-name").textContent=file?file.name:"Téléversement";
 document.getElementById("media-upload-detail").textContent=detail||"";
 document.getElementById("media-upload-bar").value=Math.max(0,Math.min(100,Number(pct)||0));
 document.getElementById("media-upload-percent").textContent=Math.max(0,Math.min(100,Number(pct)||0))+"%";
}
function allowedFiles(chosen,type){
 var max=type==="photo"?10485760:52428800;
 var allowed=type==="photo"?["image/jpeg","image/png","image/webp"]:type==="video"?["video/mp4","video/webm"]:["audio/mpeg","audio/mp4","audio/aac","audio/ogg","audio/wav","audio/x-wav"];
 if(type==="photo"&&chosen.length>5)return "Vous pouvez ajouter 5 photos maximum à la fois.";
 for(var i=0;i<chosen.length;i++){
  if(chosen[i].size<=0||chosen[i].size>max||allowed.indexOf(chosen[i].type)===-1)return "Fichier non accepté : "+chosen[i].name+". Vérifiez le format et la limite de "+(max/1048576)+" Mo.";
 }
 return "";
}
function uploadItems(items,eventId){
 if(!items.length)return Promise.resolve();
 var chain=Promise.resolve(),last=items[items.length-1].file;
 items.forEach(function(item){
  chain=chain.then(function(){
   showUploadProgress(item.file,"Préparation du téléversement…",0);
   return api.envoyerFichierMediatheque(item.file,eventId,item.type,function(p){
    showUploadProgress(item.file,"Téléversement en cours…",p.percent);
   },item.telechargementAutorise!==false);
  }).then(function(){showUploadProgress(item.file,"Fichier transféré et enregistré.",100);});
 });
 return chain.then(function(){
  showUploadProgress(last,items.length+" fichier(s) téléversé(s) avec succès.",100);
  msg(items.length+" fichier(s) ajouté(s) à la médiathèque.","succes");
  return refresh();
 }).catch(function(error){
  showUploadProgress(last,"Échec du téléversement : "+(error.message||"erreur inconnue"),0);
  msg("Le téléversement a échoué : "+(error.message||"erreur inconnue"),"erreur");
  return refresh().then(function(){throw error;});
 });
}
function uploadFiles(fileList,eventId,type,telechargementAutorise){
 var chosen=Array.prototype.slice.call(fileList||[]);if(!chosen.length)return Promise.resolve();
 var invalid=allowedFiles(chosen,type);if(invalid){msg(invalid,"erreur");return Promise.reject(new Error(invalid));}
 if(telechargementAutorise===undefined){var pref=document.getElementById("media-download-policy");telechargementAutorise=!pref||pref.value!=="no";}
 return uploadItems(chosen.map(function(file){return {file:file,type:type,telechargementAutorise:telechargementAutorise};}),eventId||null);
}
function upload(event,type){
 var input=el("input");input.type="file";input.hidden=true;input.multiple=true;input.accept=type==="photo"?"image/jpeg,image/png,image/webp":type==="audio"?"audio/mpeg,audio/mp4,audio/aac,audio/ogg,audio/wav,audio/x-wav":"video/mp4,video/webm";
 input.addEventListener("change",function(){uploadFiles(input.files,event?event.id:null,type).catch(function(){});input.value="";});return input;
}
function directUpload(type){
 var input=el("input");input.type="file";input.multiple=true;input.accept=type==="photo"?"image/jpeg,image/png,image/webp":type==="audio"?"audio/mpeg,audio/mp4,audio/aac,audio/ogg,audio/wav,audio/x-wav":"video/mp4,video/webm";
 document.body.appendChild(input);
 input.addEventListener("change",function(){uploadFiles(input.files,null,type).catch(function(){});input.value="";input.remove();});
 input.addEventListener("cancel",function(){input.remove();});
 input.click();
}
function eventForm(ev){
 var f=document.getElementById("media-form");f.textContent="";f.hidden=false;f.appendChild(el("h2","",ev?"Modifier l’événement":"Ajouter un événement"));
 var title=el("input");title.value=ev?ev.titre:"";title.maxLength=160;title.placeholder="Titre de l’événement";
 var date=el("input");date.type="date";date.value=ev?ev.date_evenement:new Date().toISOString().slice(0,10);
 var type=el("select");["culte","répétition","conférence","séminaire","évangélisation","jeunesse","autre"].forEach(function(t){var o=el("option","",t);o.value=t;type.appendChild(o);});type.value=ev?ev.type_activite:"culte";
 var desc=el("textarea");desc.rows=2;desc.placeholder="Description facultative";desc.value=ev?ev.description||"":"";
 var summary=el("textarea");summary.rows=5;summary.placeholder="Résumé écrit du culte ou de l’activité";summary.value=ev?ev.resume_culte||"":"";
 [["Titre",title],["Date",date],["Type d’activité",type],["Description",desc],["Résumé",summary]].forEach(function(p){var l=el("label","mediatheque-field",p[0]);l.appendChild(p[1]);f.appendChild(l);});
 f.appendChild(el("h3","sous-titre-page","Photos, vidéos et audios"));
 f.appendChild(el("p","aide","Ajoutez ici les fichiers liés à cet événement. Vous pourrez aussi les ajouter plus tard depuis les onglets Photos, Vidéos ou Audios."));
 var selections=[];
 var fileDownloadPolicy=el("label","mediatheque-field","Téléchargement des photos et vidéos de cet événement");var eventDownload=el("select");[["yes","Autorisé pour les membres"],["no","Interdit aux membres"]].forEach(function(x){var o=el("option","",x[1]);o.value=x[0];eventDownload.appendChild(o);});fileDownloadPolicy.appendChild(eventDownload);fileDownloadPolicy.appendChild(el("small","aide","Choisissez si les membres pourront télécharger les fichiers que vous ajoutez ici."));f.appendChild(fileDownloadPolicy);
 [
  {type:"photo",label:"Photos",accept:"image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp",max:10485760},
  {type:"video",label:"Vidéos",accept:"video/mp4,video/webm,.mp4,.webm",max:52428800},
  {type:"audio",label:"Audios",accept:"audio/mpeg,audio/mp4,audio/aac,audio/ogg,audio/wav,audio/x-wav,.mp3,.m4a,.aac,.ogg,.wav",max:52428800}
 ].forEach(function(spec){
  var l=el("label","mediatheque-field","Ajouter "+spec.label+" ( "+(spec.max/1048576)+" Mo maximum par fichier )");
  var input=el("input","mediatheque-event-file");input.type="file";input.accept=spec.accept;input.multiple=true;
  var info=el("small","mediatheque-file-info","Aucun fichier sélectionné");
  input.addEventListener("change",function(){var chosen=Array.prototype.slice.call(input.files||[]);info.textContent=chosen.length?chosen.length+" fichier(s) : "+chosen.map(function(x){return x.name;}).join(", "):"Aucun fichier sélectionné";});
  l.appendChild(input);l.appendChild(info);f.appendChild(l);selections.push({type:spec.type,input:input});
 });
 var save=button("Enregistrer l’événement","bouton",function(){
  if(!title.value.trim()||!date.value){msg("Le titre et la date sont obligatoires.","erreur");return;}
  var pending=[];
  selections.forEach(function(s){
   var chosen=Array.prototype.slice.call(s.input.files||[]),invalid=allowedFiles(chosen,s.type);
   if(invalid)pending.push({invalid:invalid});
   chosen.forEach(function(file){pending.push({file:file,type:s.type,telechargementAutorise:eventDownload.value!=="no"});});
  });
  var bad=pending.filter(function(x){return x.invalid;})[0];if(bad){msg(bad.invalid,"erreur");return;}
  var photoCount=pending.filter(function(x){return x.type==="photo";}).length;if(photoCount>5){msg("Vous pouvez ajouter 5 photos maximum à la fois.","erreur");return;}
  save.disabled=true;save.textContent="Enregistrement…";
  var data={titre:title.value.trim(),date_evenement:date.value,type_activite:type.value,description:desc.value.trim()||null,resume_culte:summary.value.trim()||null};
  (ev?api.modifierEvenementMediatheque(ev.id,data):api.creerEvenementMediatheque(data))
   .then(function(savedEvent){
    f.hidden=true;
    if(!pending.length){msg("Événement enregistré.","succes");return refresh();}
    save.textContent="Téléversement des fichiers…";
    return uploadItems(pending,savedEvent.id).catch(function(error){
     msg("L’événement est enregistré, mais un fichier n’a pas pu être téléversé : "+(error.message||"erreur inconnue")+". Vous pouvez réessayer depuis l’onglet correspondant.","erreur");
    });
   })
   .catch(function(error){msg(error.message||"Enregistrement impossible.","erreur");})
   .then(function(){save.disabled=false;save.textContent="Enregistrer l’événement";});
 });
 f.appendChild(save);
 f.appendChild(button("Annuler","bouton-texte",function(){f.hidden=true;}));
}
function teachingForm(){
 var f=document.getElementById("media-form");f.textContent="";f.hidden=false;
 f.appendChild(el("h2","","Publier un enseignement"));
 var date=el("input");date.type="date";date.value=new Date().toISOString().slice(0,10);
 var theme=el("input");theme.maxLength=160;theme.placeholder="Ex. : La puissance de la prière";
 var refs=el("div","media-teaching-refs"),refInputs=[];
 function addRef(value){var line=el("div","media-teaching-ref-row"),input=el("input");input.type="text";input.maxLength=100;input.placeholder="Ex. : Matthieu 7:7";input.value=value||"";line.appendChild(input);var remove=button("Retirer","bouton-texte",function(){line.remove();refInputs=refInputs.filter(function(x){return x!==input;});});line.appendChild(remove);refs.appendChild(line);refInputs.push(input);}
 var content=el("textarea");content.rows=12;content.maxLength=30000;content.placeholder="Rédige ici le contenu complet de l’enseignement…";
 [["Date de l’enseignement",date],["Thème / titre",theme]].forEach(function(p){var l=el("label","mediatheque-field",p[0]);l.appendChild(p[1]);f.appendChild(l);});
 f.appendChild(el("h3","","Références bibliques"));
 f.appendChild(el("p","aide","Ajoute une référence à la fois. Tu peux en ajouter jusqu’à 10."));
 f.appendChild(refs);addRef("");f.appendChild(button("＋ Ajouter une référence","bouton-secondaire",function(){if(refInputs.length>=10){msg("10 références maximum.","erreur");return;}addRef("");}));
 var bodyLabel=el("label","mediatheque-field","Contenu de l’enseignement");bodyLabel.appendChild(content);f.appendChild(bodyLabel);
 var save=button("Valider et publier","bouton",function(){
  var references=refInputs.map(function(x){return x.value.trim();}).filter(Boolean);
  if(!date.value||!theme.value.trim()||!content.value.trim()||!references.length){msg("La date, le thème, au moins une référence et le contenu sont obligatoires.","erreur");return;}
  if(refInputs.some(function(x){return x.value.trim().length>100;})){msg("Une référence ne peut pas dépasser 100 caractères.","erreur");return;}
  save.disabled=true;save.textContent="Publication…";
  api.publierEnseignementMediatheque({date_enseignement:date.value,theme:theme.value.trim(),references_bibliques:references,contenu:content.value.trim()})
   .then(function(){f.hidden=true;view="folder-date";activeFolder="teaching";activeDate=date.value;msg("Enseignement publié avec succès.","succes");return refresh();})
   .catch(function(e){msg(e.message||"Publication impossible.","erreur");})
   .then(function(){save.disabled=false;save.textContent="Valider et publier";});
 });
 f.appendChild(save);f.appendChild(button("Annuler","bouton-texte",function(){f.hidden=true;}));
}
function teachingCard(t){
 var card=el("article","carte media-teaching-card");
 card.appendChild(el("h3","",t.theme));
 card.appendChild(el("p","media-teaching-meta",dateFR(t.date_enseignement)+" · "+(t.auteur_nom||"Membre")));
 var refs=el("div","media-teaching-bible-refs");refs.appendChild(el("strong","","Références bibliques : "));
 (t.references_bibliques||[]).forEach(function(ref,i){if(i)refs.appendChild(el("span",""," · "));refs.appendChild(el("span","",ref));});card.appendChild(refs);
 card.appendChild(el("p","media-teaching-content",t.contenu));
 var reactionBox=el("div","media-teaching-reactions"),counts={};
 teachingReactions.filter(function(r){return r.enseignement_id===t.id;}).forEach(function(r){counts[r.emoji]=(counts[r.emoji]||0)+1;});
 ["🙏","🥰","🤗","🤩","❤️","💯","👌","✌️","🤝","💪"].forEach(function(emoji){
  var mine=teachingReactions.some(function(r){return r.enseignement_id===t.id&&r.member_id===memberId&&r.emoji===emoji;});
  var b=button(emoji+" "+(counts[emoji]||""),"media-teaching-reaction"+(mine?" is-selected":""),function(){b.disabled=true;api.reagirEnseignementMediatheque(t.id,emoji).then(refresh).catch(function(e){b.disabled=false;msg(e.message||"Réaction impossible.","erreur");});});
  b.setAttribute("aria-pressed",mine?"true":"false");reactionBox.appendChild(b);
 });
 card.appendChild(reactionBox);
 var comments=teachingComments.filter(function(c){return c.enseignement_id===t.id;}).slice().sort(function(a,b){return String(a.created_at).localeCompare(String(b.created_at));});
 var commentArea=el("div","media-teaching-comments");commentArea.appendChild(el("strong","","Commentaires ("+comments.length+")"));
 comments.forEach(function(c){var line=el("p","media-teaching-comment");line.appendChild(el("b","",c.auteur_nom||"Membre"));line.appendChild(el("span",""," : "+c.contenu));commentArea.appendChild(line);});
 var form=el("div","media-teaching-comment-form"),input=el("input");input.type="text";input.maxLength=30;input.placeholder="Ton commentaire (30 caractères max)";var counter=el("small","","0/30");input.addEventListener("input",function(){counter.textContent=input.value.length+"/30";});
 var send=button("Envoyer","bouton-secondaire",function(){var value=input.value.trim();if(!value||value.length>30){msg("Le commentaire doit contenir entre 1 et 30 caractères.","erreur");return;}send.disabled=true;api.commenterEnseignementMediatheque(t.id,value).then(refresh).catch(function(e){send.disabled=false;msg(e.message||"Commentaire impossible.","erreur");});});
 form.appendChild(input);form.appendChild(counter);form.appendChild(send);commentArea.appendChild(form);card.appendChild(commentArea);
 return card;
}
function deleteButton(f){return manager?button("Supprimer","bouton-texte bouton-danger-texte",function(){if(confirm("Supprimer définitivement ce fichier ?"))api.supprimerFichierMediatheque(f.id).then(refresh).catch(function(e){msg(e.message,"erreur");});}):null;}
function downloadButton(f){if(f.telechargement_autorise===false||!f.download_url)return null;var a=el("a","bouton-secondaire media-download-link","Télécharger");a.href=f.download_url;a.target="_blank";a.rel="noopener";return a;}
function openVideo(f){var p=viewerBase(f.nom_fichier),v=el("video","media-video-player");v.controls=true;v.autoplay=true;v.playsInline=true;v.preload="auto";if(f.telechargement_autorise===false)v.setAttribute("controlsList","nodownload");v.src=f.url;p.appendChild(v);var d=downloadButton(f);if(d)p.appendChild(d);}
function openAlbum(ev,photos){
 albumPhotos=photos.slice();albumIndex=0;var p=viewerBase(ev.titre+" · "+dateFR(ev.date_evenement)),stage=el("div","media-album-stage"),img=el("img","media-album-main");img.alt="Photo de l’album";stage.appendChild(img);p.appendChild(stage);
 var controls=el("div","media-album-controls"),counter=el("span","media-album-counter");function show(){if(!albumPhotos.length)return;img.src=albumPhotos[albumIndex].url;counter.textContent=(albumIndex+1)+" / "+albumPhotos.length;var old=p.querySelector(".media-download-link");if(old)old.remove();var d=downloadButton(albumPhotos[albumIndex]);if(d)p.appendChild(d);}controls.appendChild(button("‹","media-arrow",function(){albumIndex=(albumIndex-1+albumPhotos.length)%albumPhotos.length;show();}));controls.appendChild(counter);controls.appendChild(button("›","media-arrow",function(){albumIndex=(albumIndex+1)%albumPhotos.length;show();}));p.appendChild(controls);
 var currentDownload=downloadButton(albumPhotos[0]);if(currentDownload)p.appendChild(currentDownload);var thumbs=el("div","media-album-thumbs");albumPhotos.forEach(function(f,i){var t=el("button","media-album-thumb");t.type="button";var im=el("img");im.src=f.url;im.alt=f.nom_fichier;t.appendChild(im);t.addEventListener("click",function(){albumIndex=i;show();});thumbs.appendChild(t);});p.appendChild(thumbs);show();albumTimer=setInterval(function(){albumIndex=(albumIndex+1)%albumPhotos.length;show();},5000);
}
function photoAlbumCard(ev,photos){
 var c=el("button","media-gallery-card media-photo-album");c.type="button";var stage=el("div","media-gallery-preview"),img=el("img");img.src=photos[0].url;img.alt="Aperçu de "+ev.titre;stage.appendChild(img);c.appendChild(stage);c.appendChild(el("strong","",ev.titre));c.appendChild(el("small","",dateFR(ev.date_evenement)+" · "+photos.length+" photo(s)"));c.addEventListener("click",function(){openAlbum(ev,photos);});
 if(photos.length>1){var i=0;var timer=setInterval(function(){if(!c.isConnected){clearInterval(timer);return;}i=(i+1)%photos.length;img.src=photos[i].url;},5000);}
 return c;
}
function standalonePhotoCard(f){
 var wrap=el("article","media-independent-card"),c=el("button","media-gallery-card media-single-photo");c.type="button";var stage=el("div","media-gallery-preview"),img=el("img");img.src=f.url;img.alt=f.nom_fichier;stage.appendChild(img);c.appendChild(stage);c.appendChild(el("strong","",f.nom_fichier));c.appendChild(el("small","","Ajouté le "+fileDateFR(f)));
 c.addEventListener("click",function(){var p=viewerBase(f.nom_fichier),im=el("img","media-album-main");im.src=f.url;im.alt=f.nom_fichier;p.appendChild(im);var d=downloadButton(f);if(d)p.appendChild(d);});wrap.appendChild(c);var del=deleteButton(f);if(del)wrap.appendChild(del);return wrap;
}
function videoCard(f,ev){
 var c=el("button","media-gallery-card media-video-card");c.type="button";var stage=el("div","media-gallery-preview"),v=el("video");v.src=f.url;v.muted=true;v.defaultMuted=true;v.autoplay=false;v.loop=true;v.playsInline=true;v.preload="metadata";v.setAttribute("aria-label","Aperçu animé de "+f.nom_fichier);stage.appendChild(v);stage.appendChild(el("span","media-play-mark","▶"));c.appendChild(stage);c.appendChild(el("strong","",f.nom_fichier));c.appendChild(el("small","",ev?dateFR(ev.date_evenement)+" · "+ev.titre:"Ajouté le "+fileDateFR(f)));
 if("IntersectionObserver" in window){var observer=new IntersectionObserver(function(entries){entries.forEach(function(entry){if(!entry.target.isConnected){observer.unobserve(entry.target);return;}if(entry.isIntersecting&&entry.intersectionRatio>=0.6){var play=entry.target.play();if(play&&play.catch)play.catch(function(){});}else{entry.target.pause();}});},{threshold:[0,0.6,1]});observer.observe(v);}
 c.addEventListener("click",function(){openVideo(f);});
 if(!ev){var wrap=el("article","media-independent-card");wrap.appendChild(c);var del=deleteButton(f);if(del)wrap.appendChild(del);return wrap;}return c;
}
function audioCard(f,ev){var c=el("article","media-audio-card");var top=el("div","");top.appendChild(el("strong","",f.nom_fichier));top.appendChild(el("small","",ev?dateFR(ev.date_evenement)+" · "+ev.titre:"Ajouté le "+fileDateFR(f)));c.appendChild(top);var a=el("audio");a.controls=true;a.preload="none";a.src=f.url;if(f.telechargement_autorise===false)a.setAttribute("controlsList","nodownload");c.appendChild(a);var dl=downloadButton(f);if(dl)c.appendChild(dl);var del=deleteButton(f);if(del)c.appendChild(del);return c;}
function renderPhotos(rows){
 var grid=el("div","media-gallery-grid"),count=0;
 rows.forEach(function(ev){var photos=eventFiles(ev,"photo");if(photos.length){grid.appendChild(photoAlbumCard(ev,photos));count++;}});
 files.filter(function(f){return !f.evenement_id&&f.type_fichier==="photo"&&f.url;}).sort(sortFiles).forEach(function(f){grid.appendChild(standalonePhotoCard(f));count++;});
 if(count)rootList().appendChild(grid);return count;
}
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
function folderLabel(type){return type==="photo"?"Photos":type==="video"?"Vidéos":type==="audio"?"Audios":type==="teaching"?"Enseignements":"Résumés";}
function folderIcon(type){return type==="photo"?"▧":type==="video"?"▶":type==="audio"?"♫":type==="teaching"?"📖":"▤";}
function filesForEvent(ev,type){return type==="summary"?((ev.resume_culte||"").trim()?1:0):eventFiles(ev,type).length;}
function dateGroups(type){
 var map={};
 if(type==="teaching"){teachings.forEach(function(t){var d=t.date_enseignement;if(!d)return;if(!map[d])map[d]={date:d,count:0,events:[]};map[d].count++;});return Object.keys(map).sort().reverse().map(function(d){return map[d];});}
 events.forEach(function(ev){var d=eventDate(ev);if(!d||!filesForEvent(ev,type))return;if(!map[d])map[d]={date:d,count:0,events:[]};map[d].count+=filesForEvent(ev,type);map[d].events.push(ev);});
 if(type!=="summary")files.forEach(function(f){if(f.evenement_id||f.type_fichier!==type||!f.url)return;var d=fileDateISO(f);if(!d)return;if(!map[d])map[d]={date:d,count:0,events:[]};map[d].count++;});
 return Object.keys(map).sort().reverse().map(function(d){return map[d];});
}
function renderFolderHome(){
 var host=document.getElementById("media-folders-grid");host.textContent="";
 var types=[["photo","Photos","Images des cultes et activités"],["video","Vidéos","Enregistrements vidéo"],["audio","Audios","Prédications et enregistrements"],["summary","Résumés","Notes et résumés des activités"],["teaching","Enseignements","Études et enseignements bibliques"]];
 types.forEach(function(t){
  var groups=dateGroups(t[0]),total=groups.reduce(function(n,g){return n+g.count;},0);
  var card=button("","media-folder-card",function(){view="folder";activeFolder=t[0];activeDate="";draw();});
  var icon=el("span","media-folder-icon",folderIcon(t[0]));card.appendChild(icon);
  var body=el("span","media-folder-copy");body.appendChild(el("strong","",t[1]));body.appendChild(el("small","",t[2]));body.appendChild(el("small","media-folder-count",groups.length+" dossier(s) · "+total+" élément(s)"));card.appendChild(body);card.appendChild(el("span","media-folder-chevron","›"));host.appendChild(card);
 });
}
function renderFolderDates(){
 var host=document.getElementById("media-folders-grid");host.textContent="";
 var heading=document.getElementById("media-folder-heading");heading.textContent="";
 heading.appendChild(button("‹ Retour aux dossiers","bouton-texte",function(){view="home";activeDate="";draw();}));
 heading.appendChild(el("h2","",folderLabel(activeFolder)));
 var groups=dateGroups(activeFolder);
 if(!groups.length){rootList().appendChild(el("p","aide","Aucun contenu dans ce dossier pour le moment."));return;}
 groups.forEach(function(g){
  var card=button("","media-date-folder",function(){view="folder-date";activeDate=g.date;draw();});
  card.appendChild(el("span","media-date-folder-icon","📁"));
  var info=el("span","media-folder-copy");info.appendChild(el("strong","",new Date(g.date+"T12:00:00").toLocaleDateString("fr-FR",{weekday:"long",day:"numeric",month:"long",year:"numeric"})));info.appendChild(el("small","",g.count+" élément(s)"));card.appendChild(info);card.appendChild(el("span","media-folder-chevron","›"));host.appendChild(card);
 });
}
function renderFolderDate(){
 var heading=document.getElementById("media-folder-heading");heading.textContent="";
 heading.appendChild(button("‹ Retour à "+folderLabel(activeFolder),"bouton-texte",function(){view="folder";activeDate="";draw();}));
 heading.appendChild(el("h2","",new Date(activeDate+"T12:00:00").toLocaleDateString("fr-FR",{weekday:"long",day:"numeric",month:"long",year:"numeric"})));
 var list=rootList(),rows=events.filter(function(ev){return eventDate(ev)===activeDate;}).sort(sortEvents),count=0;
 if(activeFolder==="photo"){
  var grid=el("div","media-gallery-grid");
  rows.forEach(function(ev){var photos=eventFiles(ev,"photo");if(photos.length){grid.appendChild(photoAlbumCard(ev,photos));count+=photos.length;}});
  if(count)list.appendChild(grid);
 } else if(activeFolder==="video"){
  var gridVideo=el("div","media-gallery-grid");
  rows.forEach(function(ev){eventFiles(ev,"video").forEach(function(f){gridVideo.appendChild(videoCard(f,ev));count++;});});
  if(count)list.appendChild(gridVideo);
 } else if(activeFolder==="audio"){
  rows.forEach(function(ev){eventFiles(ev,"audio").forEach(function(f){list.appendChild(audioCard(f,ev));count++;});});
 } else if(activeFolder==="teaching"){
  teachings.filter(function(t){return t.date_enseignement===activeDate;}).forEach(function(t){list.appendChild(teachingCard(t));count++;});
 } else {
  rows.forEach(function(ev){if((ev.resume_culte||"").trim()){var c=el("article","carte mediatheque-event");c.appendChild(el("h3","",ev.titre));c.appendChild(el("p","mediatheque-summary",ev.resume_culte));list.appendChild(c);count++;}});
 }
 if(activeFolder!=="summary"){
  files.filter(function(f){return !f.evenement_id&&f.type_fichier===activeFolder&&fileDateISO(f)===activeDate&&f.url;}).sort(sortFiles).forEach(function(f){
   if(activeFolder==="photo")list.appendChild(standalonePhotoCard(f));
   else if(activeFolder==="video")list.appendChild(videoCard(f,null));
   else list.appendChild(audioCard(f,null));
   count++;
  });
 }
 if(!count)list.appendChild(el("p","aide","Aucun contenu pour cette date."));
}
function draw(){
 var list=rootList();if(!list)return;list.textContent="";
 var admin=document.getElementById("media-admin-events");admin.textContent="";
 var adminDetails=document.getElementById("media-admin-details");adminDetails.hidden=!manager;
 var publishButton=document.getElementById("media-teaching-publish");if(publishButton)publishButton.hidden=!manager;
 if(manager){
  events.slice().sort(sortEvents).forEach(function(ev){
   var box=el("article","carte mediatheque-event");box.appendChild(el("strong","",ev.titre+" · "+dateFR(ev.date_evenement)));
   var tools=el("div","mediatheque-upload");
   [["photo","＋ Photos"],["video","＋ Vidéos"],["audio","＋ Audios"]].forEach(function(x){var lab=el("label","mediatheque-upload-label",x[1]);lab.appendChild(upload(ev,x[0]));tools.appendChild(lab);});
   box.appendChild(tools);var actions=el("div","mediatheque-upload");
   actions.appendChild(button("Modifier","bouton-secondaire",function(){eventForm(ev);}));
   actions.appendChild(button("Supprimer l’événement","bouton-texte bouton-danger-texte",function(){if(confirm("Supprimer cet événement et tous ses fichiers ?"))api.supprimerEvenementMediatheque(ev.id).then(refresh).catch(function(e){msg(e.message,"erreur");});}));
   box.appendChild(actions);admin.appendChild(box);
  });
 }
 var heading=document.getElementById("media-folder-heading");heading.textContent="";
 var folders=document.getElementById("media-folders-grid");folders.hidden=view==="folder-date"||view==="date-results";
 if(view==="home"){renderFolderHome();}
 else if(view==="folder"){renderFolderDates();}
 else if(view==="folder-date"){renderFolderDate();}
 else if(view==="date-results"){
  heading.appendChild(button("‹ Retour à la médiathèque","bouton-texte",function(){view="home";activeDate="";draw();}));
  heading.appendChild(el("h2","", "Résultats du "+dateFR(activeDate)));
  var rows=events.filter(function(e){return e.date_evenement===activeDate;}).sort(sortEvents),count=renderDateResults(rows,list);
  teachings.filter(function(t){return t.date_enseignement===activeDate;}).forEach(function(t){list.appendChild(teachingCard(t));count++;});
  files.filter(function(f){return !f.evenement_id&&fileDateISO(f)===activeDate&&f.url;}).forEach(function(f){
   if(f.type_fichier==="photo")list.appendChild(standalonePhotoCard(f));
   else if(f.type_fichier==="video")list.appendChild(videoCard(f,null));
   else if(f.type_fichier==="audio")list.appendChild(audioCard(f,null));
   count++;
  });
  if(!count)list.appendChild(el("p","aide","Aucun contenu pour cette date."));
 }
 var pct=Math.min(100,Math.round(used/quota*100));document.getElementById("media-fill").style.width=pct+"%";document.getElementById("media-quota-label").textContent=bytes(used)+" utilisés sur "+bytes(quota)+" ("+pct+"%).";
}
function refresh(){return api.listerMediatheque().then(function(d){events=(d.events||[]).slice().sort(sortEvents);files=(d.files||[]).slice().sort(sortFiles);teachings=(d.teachings||[]).slice();teachingReactions=(d.teaching_reactions||[]).slice();teachingComments=(d.teaching_comments||[]).slice();memberId=d.member_id||"";used=Number(d.used_bytes||0);quota=Number(d.quota_bytes||quota);manager=!!d.can_manage;draw();}).catch(function(e){msg(e.message||"Chargement impossible.","erreur");});}
function open(){view="home";activeFolder="";activeDate="";if(window.SionAfficherVueMediatheque)window.SionAfficherVueMediatheque();refresh();}
function access(){return api.utilisateur().then(function(u){if(!u){activeMember=false;manager=false;return;}return api.chargerMaFiche(u.id).then(function(f){activeMember=!!(f&&f.membre&&f.membre.compte_actif&&f.membre.statut==="membre");manager=activeMember&&((f.fonctions||[]).indexOf("Pasteur")!==-1||(f.permissions||[]).indexOf("gerer_mediatheque")!==-1);});}).catch(function(){activeMember=false;manager=false;});}
function init(){if(!api)return;initMenu();build();document.addEventListener("sion:ouvrir-module-mediatheque",open);api.surChangementSession(function(e){if(["SIGNED_IN","SIGNED_OUT","INITIAL_SESSION"].indexOf(e)!==-1)access().then(function(){if(activeMember)refresh();});});access().then(function(){if(activeMember)api.initialiserMediatheque().then(function(){if(!document.getElementById("vue-mediatheque").hidden)refresh();}).catch(function(e){msg(e.message,"erreur");});});}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();