(function () {
"use strict";
var cfg=window.SION_CONFIG;
var client=window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
var endpoint=cfg.SUPABASE_URL+"/functions/v1/inscription-membre";
var params=new URLSearchParams(location.search);
var token=params.get("token");
var $=function(id){return document.getElementById(id);};
var deps={1:"Groupe musical",2:"Évangélisation",3:"Intercession",4:"Délivrance",5:"Ordre et Accueil",6:"Jeunesse",7:"Conseil",8:"Comptabilité",9:"ÉCODIM"};
function message(zone,text,ok){zone.hidden=false;zone.className=ok?"insc-success":"insc-error";zone.textContent=text;}
async function call(action,data){
 var sessionResult=await client.auth.getSession();
 var session=sessionResult.data&&sessionResult.data.session;
 var headers={"Content-Type":"application/json","apikey":cfg.SUPABASE_KEY};
 if(session&&session.access_token)headers.Authorization="Bearer "+session.access_token;
 var response=await fetch(endpoint,{method:"POST",headers:headers,body:JSON.stringify(Object.assign({action:action},data||{}))});
 var result=await response.json().catch(function(){return {};});
 if(!response.ok)throw new Error(result.error||"Une erreur est survenue.");
 return result;
}
function formatDate(v){return v?new Date(v).toLocaleString("fr-FR"):"";}
function renderRequests(rows,manager){
 var zone=$("requests-list");zone.textContent="";
 if(!rows.length){zone.textContent="Aucune demande à traiter pour le moment.";return;}
 rows.forEach(function(r){
  var item=document.createElement("article");item.className="insc-row";
  var title=document.createElement("strong");title.textContent=r.prenom+" "+r.nom;item.appendChild(title);
  var detail=document.createElement("p");detail.textContent=r.telephone+(r.email?" · "+r.email:"")+" · "+formatDate(r.created_at);item.appendChild(detail);
  var extra=document.createElement("p");extra.textContent=[r.commune,r.quartier].filter(Boolean).join(" — ")||"Lieu non renseigné";item.appendChild(extra);
  var dept=document.createElement("p");dept.textContent="Départements secondaires : "+((r.departments||[]).map(function(d){return deps[d.department_id]+" ("+(d.status==="en_attente"?"en attente":d.status==="approuvee"?"accepté":"refusé")+")";}).join(", ")||"Aucun")+" · Fiche : "+r.status;item.appendChild(dept);
  var actions=document.createElement("div");actions.className="insc-actions";
  if(manager&&["en_attente","en_revision"].includes(r.status)){
   var approve=document.createElement("button");approve.type="button";approve.className="bouton";approve.textContent="Valider et créer la fiche";
   approve.addEventListener("click",async function(){if(!confirm("Créer la fiche officielle de "+r.prenom+" "+r.nom+" ?"))return;approve.disabled=true;try{var result=await call("approve",{id:r.id});var confirmation="Fiche créée dans l’annuaire SION. La demande a été retirée de la liste. "+(result.account_message||"Le statut du compte n’a pas pu être confirmé.");message($("staff-message"),confirmation,result.account_created===true);await loadRequests();}catch(e){message($("staff-message"),e.message,false);approve.disabled=false;}});
   var reject=document.createElement("button");reject.type="button";reject.className="bouton bouton-secondaire";reject.textContent="Refuser";
   reject.addEventListener("click",async function(){var note=prompt("Motif du refus (facultatif) :")||"";if(!confirm("Confirmer le refus de cette demande ?"))return;reject.disabled=true;try{await call("reject",{id:r.id,note:note});await loadRequests();}catch(e){message($("staff-message"),e.message,false);reject.disabled=false;}});
   actions.append(approve,reject);
  }
  (r.departments||[]).filter(function(d){return d.status==="en_attente";}).forEach(function(d){
   ["approve","reject"].forEach(function(decision){var b=document.createElement("button");b.type="button";b.className="bouton bouton-secondaire";b.textContent=decision==="approve"?"Accepter le département":"Refuser le département";b.addEventListener("click",async function(){b.disabled=true;try{await call("department_decide",{id:r.id,department_id:d.department_id,decision:decision});await loadRequests();}catch(e){message($("staff-message"),e.message,false);b.disabled=false;}});actions.appendChild(b);});});
  }
  if(actions.children.length)item.appendChild(actions);
  zone.appendChild(item);
 });
}
async function loadPendingAccess(){
 var zone=$("access-list");
 if(!zone)return;
 zone.textContent="Vérification des accès…";
 try{
  var result=await call("list_access_pending");
  var rows=result.pending_access||[];
  zone.textContent="";
  if(!rows.length){zone.textContent="Aucune fiche en attente d’identifiants.";return;}
  rows.forEach(function(r){
   var item=document.createElement("article");item.className="insc-row";
   var title=document.createElement("strong");title.textContent=r.prenom+" "+r.nom;item.appendChild(title);
   var detail=document.createElement("p");detail.textContent=r.email||"Aucune adresse e-mail enregistrée";item.appendChild(detail);
   var status=document.createElement("p");status.textContent=r.temporary_password?"Compte créé · mot de passe temporaire non encore remplacé":"Fiche créée · aucun accès de connexion";item.appendChild(status);
   var send=document.createElement("button");send.type="button";send.className="bouton";send.textContent=r.temporary_password?"Renvoyer les identifiants temporaires":"Créer l’accès et envoyer les identifiants";
   send.addEventListener("click",async function(){
    var email=(r.email||"").trim();
    if(!email)email=(prompt("Adresse e-mail à utiliser pour "+r.prenom+" "+r.nom+" :")||"").trim();
    if(!email)return;
    if(!/^[^@\\s]+@[^@\\s.]+(?:\\.[^@\\s.]+)+$/.test(email)){message($("staff-message"),"Adresse e-mail invalide.",false);return;}
    var action=r.temporary_password?"renvoyer":"creer";
    if(!confirm((action==="renvoyer"?"Renvoyer un nouveau mot de passe temporaire à ":"Créer l’accès et envoyer les identifiants à ")+email+" ?"))return;
    send.disabled=true;
    try{
     var sessionResult=await client.auth.getSession();
     var session=sessionResult.data&&sessionResult.data.session;
     if(!session)throw new Error("Session expirée. Reconnectez-vous à SION.");
     var response=await fetch(cfg.SUPABASE_URL+"/functions/v1/creer-compte",{method:"POST",headers:{"Content-Type":"application/json","apikey":cfg.SUPABASE_KEY,"Authorization":"Bearer "+session.access_token},body:JSON.stringify({membre_id:r.member_id,email:email,action:action})});
     var result=await response.json().catch(function(){return {};});
     if(!response.ok||result.ok!==true)throw new Error(result.error||"L’envoi des identifiants a échoué.");
     message($("staff-message"),"Identifiants temporaires envoyés à "+(result.email||email)+". La personne devra choisir son mot de passe personnel à sa première connexion.",true);
     await loadPendingAccess();
    }catch(e){message($("staff-message"),e.message,false);send.disabled=false;}
   });
   item.appendChild(send);zone.appendChild(item);
  });
 }catch(e){zone.textContent="Impossible de charger les fiches en attente d’accès : "+e.message;}
}
async function loadRequests(){
 $("requests-list").textContent="Chargement…";
 try{var r=await call("list");renderRequests(r.requests||[],r.manager===true);if(r.manager===true)await loadPendingAccess();}
 catch(e){$("requests-list").textContent="";message($("staff-message"),e.message,false);}
}
async function start(){
 if(token){$("public-panel").hidden=false;return;}
 if(params.get("gestion")==="1"){
  $("staff-panel").hidden=false;
  var s=await client.auth.getSession();
  if(!s.data.session){message($("staff-message"),"Connectez-vous d’abord à SION dans un autre onglet, puis revenez ici.",false);$("generate-link").disabled=true;$("refresh-requests").disabled=true;return;}
  $("generate-link").addEventListener("click",async function(){this.disabled=true;try{var r=await call("create_invite");var link=location.origin+location.pathname+"?token="+r.token;$("share-link").value=link;$("link-result").hidden=false;message($("staff-message"),"Nouveau lien créé. L’ancien lien est maintenant révoqué.",true);}catch(e){message($("staff-message"),e.message,false);}finally{this.disabled=false;}});
  $("copy-link").addEventListener("click",async function(){try{await navigator.clipboard.writeText($("share-link").value);message($("staff-message"),"Lien copié.",true);}catch(e){$("share-link").select();message($("staff-message"),"Sélectionnez le lien puis copiez-le.",false);}});
  $("refresh-requests").addEventListener("click",loadRequests);await loadRequests();return;
 }
 $("no-link").hidden=false;
}
$("registration-form").addEventListener("submit",async function(e){
 e.preventDefault();var button=$("r-submit");var phone=$("r-phone").value.replace(/\D/g,"");
 if(phone.length!==10){message($("public-message"),"Saisissez les 10 chiffres de votre numéro de téléphone.",false);return;}
 button.disabled=true;button.textContent="Envoi…";
 try{var result=await call("submit",{token:token,prenom:$("r-prenom").value.trim(),nom:$("r-nom").value.trim(),telephone:phone,email:$("r-email").value.trim(),situation:$("r-situation").value||null,commune:$("r-commune").value.trim(),quartier:$("r-quartier").value.trim(),department_ids:Array.from(document.querySelectorAll('input[name="r-department"]:checked')).map(function(x){return Number(x.value);}),website:$("r-website").value});message($("public-message"),result.message||"Demande envoyée.",true);$("registration-form").reset();$("registration-form").querySelectorAll("input,select,button").forEach(function(x){x.disabled=true;});}
 catch(err){message($("public-message"),err.message,false);}
 finally{button.disabled=false;button.textContent="Envoyer ma demande";}
});
start().catch(function(e){$("staff-panel").hidden=false;message($("staff-message"),e.message,false);});
})();