(function(){
"use strict";
var api=window.SionApi, root=null, ctx=null, rows=[], members=[], reactions=[], recorder=null, stream=null, recordedBlob=null, timer=null, seconds=0;
var EMOJIS=["🙏","🥰","🤗","🤩","❤️","💯","👌","✌️","🤝","💪"];
function el(tag,cls,txt){var n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n;}
function btn(txt,fn,cls){var b=el("button",cls||"bouton-secondaire",txt);b.type="button";b.addEventListener("click",fn);return b;}
function note(txt,type){var n=root.querySelector("#temoignages-message");n.textContent=txt||"";n.className="message "+(type||"info");n.hidden=!txt;}
function nom(id){var m=members.find(function(x){return x.id===id;});return m?[m.prenom,m.nom].filter(Boolean).join(" "):"Membre";}
function date(v){return v?new Date(v).toLocaleString("fr-FR",{dateStyle:"short",timeStyle:"short"}):"";}
function peutValider(){return (ctx.fonctions||[]).indexOf("Pasteur")>=0||(ctx.permissions||[]).indexOf("gerer_temoignages")>=0;}
function stopTracks(){if(stream){stream.getTracks().forEach(function(t){t.stop();});stream=null;}}
function stopTimer(){if(timer){clearInterval(timer);timer=null;}}
function recordingUI(box){
 var controls=el("div","temoignage-record-controls");
 var start=btn("● Commencer l’enregistrement",async function(){
  try{
   if(!window.MediaRecorder||!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)throw new Error("Ce navigateur ne permet pas l’enregistrement audio. Essaie avec Chrome à jour.");
   stream=await navigator.mediaDevices.getUserMedia({audio:true});
   var options={};if(window.MediaRecorder.isTypeSupported("audio/webm;codecs=opus"))options.mimeType="audio/webm;codecs=opus";
   recorder=new MediaRecorder(stream,options);var chunks=[];
   recorder.ondataavailable=function(e){if(e.data&&e.data.size)chunks.push(e.data);};
   recorder.onstop=function(){recordedBlob=new Blob(chunks,{type:(recorder.mimeType||"audio/webm").split(";")[0]});stopTracks();stopTimer();drawPreview(box);};
   recorder.start();seconds=0;clock.textContent="00:00";start.hidden=true;finish.hidden=false;
   timer=setInterval(function(){seconds++;clock.textContent=String(Math.floor(seconds/60)).padStart(2,"0")+":"+String(seconds%60).padStart(2,"0");},1000);
  }catch(e){note(e.message||"Autorisation du microphone refusée.","erreur");}
 });
 var finish=btn("■ Terminer l’enregistrement",function(){if(recorder&&recorder.state!=="inactive")recorder.stop();finish.disabled=true;});
 finish.hidden=true;var clock=el("strong","temoignage-clock","00:00");
 controls.append(start,finish,clock);box.appendChild(controls);
}
function drawPreview(box){
 var old=box.querySelector(".temoignage-preview");if(old)old.remove();
 if(!recordedBlob)return;
 var wrap=el("div","temoignage-preview");wrap.appendChild(el("p","","Écoute ton enregistrement avant de l’envoyer :"));
 var audio=el("audio");audio.controls=true;audio.src=URL.createObjectURL(recordedBlob);wrap.appendChild(audio);
 wrap.appendChild(btn("Supprimer l’enregistrement",function(){if(audio.src)URL.revokeObjectURL(audio.src);recordedBlob=null;box.textContent="";recordingUI(box);note("Enregistrement supprimé. Tu peux en faire un nouveau.","info");}));
 wrap.appendChild(btn("Recommencer",function(){if(audio.src)URL.revokeObjectURL(audio.src);recordedBlob=null;box.textContent="";recordingUI(box);}));
 box.appendChild(wrap);
}
function submitForm(){
 var card=el("section","carte temoignage-form");card.appendChild(el("h2","","Déposer un témoignage"));
 var choice=el("div","temoignage-choice");choice.appendChild(el("p","","Quel format souhaites-tu ?"));
 var format=el("select");[["audio","Témoignage audio"],["ecrit","Témoignage écrit"]].forEach(function(x){var o=el("option","",x[1]);o.value=x[0];format.appendChild(o);});choice.appendChild(format);card.appendChild(choice);
 var identity=el("label","temoignage-anonymat");var anon=el("input");anon.type="checkbox";anon.checked=false;identity.append(anon,document.createTextNode(" Publier anonymement (mon nom ne sera pas affiché)"));card.appendChild(identity);
 var text=el("textarea");text.rows=6;text.maxLength=10000;text.placeholder="Raconte ton témoignage…";text.hidden=true;card.appendChild(text);
 var rec=el("section","temoignage-recorder");card.appendChild(rec);recordingUI(rec);
 format.addEventListener("change",function(){text.hidden=format.value!=="ecrit";rec.hidden=format.value!=="audio";});
 text.hidden=true;rec.hidden=false;
 card.appendChild(btn("Soumettre le témoignage",async function(){
  try{
   var result;
   if(format.value==="ecrit"){
    if(!text.value.trim())throw new Error("Écris ton témoignage avant de le soumettre.");
    result=await api.deposerTemoignageEcrit(text.value, !anon.checked);
   }else{
    if(!recordedBlob)throw new Error("Enregistre et réécoute ton témoignage avant de le soumettre.");
    if(recordedBlob.size>25*1024*1024)throw new Error("L’enregistrement dépasse la limite de 25 Mo.");
    var file=new File([recordedBlob],"temoignage-"+Date.now()+".webm",{type:recordedBlob.type||"audio/webm"});
    result=await api.deposerTemoignageAudio(file,!anon.checked);
   }
   note("Témoignage envoyé. Il est maintenant en attente de validation.","succes");recordedBlob=null;await refresh();
  }catch(e){note(e.message||"Impossible d’envoyer le témoignage.","erreur");}
 },"bouton"));
 return card;
}
function item(row){
 var card=el("article","carte temoignage-card");card.dataset.temoignageId=row.id;var title=row.type_temoignage==="audio"?"Témoignage audio":"Témoignage écrit";
 card.appendChild(el("h3","",title));
 var who=row.afficher_nom?nom(row.auteur_id):(peutValider()||row.auteur_id===ctx.membre.id?"Auteur : "+nom(row.auteur_id):"Anonyme");
 card.appendChild(el("p","temoignage-meta",(row.afficher_nom?"Publié par ":"Publié anonymement · ")+who+" · "+date(row.soumis_le)));
 var status={en_attente:"En attente de validation",valide:"Publié",refuse:"Refusé"}[row.statut]||row.statut;
 card.appendChild(el("span","temoignage-status",status));
 if(row.type_temoignage==="ecrit")card.appendChild(el("p","temoignage-text",row.contenu_texte||""));
 if(row.type_temoignage==="audio"){
  var audio=el("audio");audio.controls=true;audio.preload="none";audio.setAttribute("aria-label","Écouter le témoignage");
  api.urlAudioTemoignage(row.audio_path).then(function(url){audio.src=url;}).catch(function(){audio.hidden=true;});
  card.appendChild(audio);
 }
 if(row.statut==="valide"||row.statut==="refuse"){
  card.appendChild(el("p","temoignage-meta","Décision de "+nom(row.decision_par)+" · "+date(row.decision_le)));
 }
 if(row.statut==="refuse"&&row.motif_refus)card.appendChild(el("p","temoignage-refusal","Motif : "+row.motif_refus));
 if(row.statut==="en_attente"&&peutValider()){
  var actions=el("div","temoignage-actions");
  actions.appendChild(btn("Valider et publier",async function(){try{await api.deciderTemoignage(row.id,"valide");note("Témoignage publié. Les membres ont été notifiés.","succes");await refresh();}catch(e){note(e.message,"erreur");}},"bouton"));
  actions.appendChild(btn("Refuser",async function(){var motif=window.prompt("Indique le motif du refus :");if(motif===null)return;if(!motif.trim()){note("Le motif du refus est obligatoire.","erreur");return;}try{await api.deciderTemoignage(row.id,"refuse",motif);note("Témoignage refusé. La décision est enregistrée.","succes");await refresh();}catch(e){note(e.message,"erreur");}}));
  card.appendChild(actions);
 }
 if(row.statut==="valide"){
  var box=el("div","temoignage-reactions");var list=reactions.filter(function(r){return r.temoignage_id===row.id;});
  EMOJIS.forEach(function(emoji){var count=list.filter(function(r){return r.emoji===emoji;}).length;var mine=list.some(function(r){return r.member_id===ctx.membre.id&&r.emoji===emoji;});
   box.appendChild(btn(emoji+" "+(count||""),async function(){try{await api.reagirTemoignage(row.id,emoji);await refresh();}catch(e){note(e.message,"erreur");}},mine?"temoignage-reaction active":"temoignage-reaction"));
  });card.appendChild(box);
 }
 return card;
}
async function refresh(){
 try{
  var all=await api.listerTemoignages();rows=all||[];
  var visible=rows.filter(function(r){return r.statut==="valide"||r.auteur_id===ctx.membre.id|| (r.statut!=="valide"&&peutValider());});
  var ids=visible.filter(function(r){return r.statut==="valide";}).map(function(r){return r.id;});
  reactions=await api.listerReactionsTemoignages(ids);
  var list=root.querySelector("#temoignages-liste");list.textContent="";
  if(!visible.length)list.appendChild(el("p","aide","Aucun témoignage pour le moment."));
  visible.forEach(function(row){list.appendChild(item(row));});
 }catch(e){note(e.message||"Impossible de charger les témoignages.","erreur");}
}
async function open(event){
 root=document.getElementById("temoignages-contenu");if(!root)return;
 root.textContent="";root.appendChild(el("h1","titre-page","Témoignages"));
 root.appendChild(el("p","aide","Partageons les témoignages de ce que Dieu accomplit. Les témoignages sont vérifiés avant publication."));
 var msg=el("p","message");msg.id="temoignages-message";msg.hidden=true;msg.setAttribute("role","status");root.appendChild(msg);
 var form=submitForm();root.appendChild(form);
 var section=el("section","temoignage-list-section");section.appendChild(el("h2","","Témoignages publiés et suivis"));
 var list=el("div");list.id="temoignages-liste";section.appendChild(list);root.appendChild(section);
 try{
  var u=await api.utilisateur();if(!u)throw new Error("Session absente.");
  ctx=await api.chargerMaFiche(u.id);if(!ctx.membre)throw new Error("Compte membre actif nécessaire.");
  members=await api.listerMembres();await refresh();
  var target=event&&event.detail&&event.detail.temoignageId;
  if(target){var targetCard=root.querySelector('[data-temoignage-id="'+target+'"]');if(targetCard){targetCard.scrollIntoView({behavior:"smooth",block:"center"});targetCard.classList.add("temoignage-highlight");}}
 }catch(e){note(e.message||"Impossible d’ouvrir les témoignages.","erreur");}
}
document.addEventListener("sion:ouvrir-module-temoignages",open);
})();
