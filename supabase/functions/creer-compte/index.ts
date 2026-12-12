


// SION - Fonction « creer-compte »
// Crée (ou renvoie) l'accès d'un membre : compte de connexion + mot de passe temporaire envoyé par e-mail Gmail.

import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";

const URL_PROJET = Deno.env.get("SUPABASE_URL") ?? "";
const CLE_ANON = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
const CLE_SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const GMAIL_USER = Deno.env.get("GMAIL_USER") ?? "";
const GMAIL_MDP = Deno.env.get("GMAIL_APP_PASSWORD") ?? "";
const URL_APP = Deno.env.get("APP_URL") ?? "https://matheis-rey.github.io/sion/";
const NOM_EXPEDITEUR = Deno.env.get("EXPEDITEUR_NOM") ?? "Église SION";
const VALIDITE_JOURS = 7;

const CORS = {
  "Access-Control-Allow-Origin": new URL(URL_APP).origin,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

function reponse(statut: number, corps: Record<string, unknown>): Response {
  return new Response(JSON.stringify(corps), {
    status: statut,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

/* ---------- Mot de passe temporaire ---------- */

const MAJ = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const MIN = "abcdefghijkmnpqrstuvwxyz";
const CHIFFRES = "23456789";

function aleatoire(n: number): number {
  const max = Math.floor(0x100000000 / n) * n;
  const tampon = new Uint32Array(1);
  do {
    crypto.getRandomValues(tampon);
  } while (tampon[0] >= max);
  return tampon[0] % n;
}

function motDePasseTemporaire(): string {
  const tous = MAJ + MIN + CHIFFRES;
  const car = [MAJ[aleatoire(MAJ.length)], MIN[aleatoire(MIN.length)], CHIFFRES[aleatoire(CHIFFRES.length)]];
  while (car.length < 12) {
    car.push(tous[aleatoire(tous.length)]);
  }
  for (let i = car.length - 1; i > 0; i--) {
    const j = aleatoire(i + 1);
    [car[i], car[j]] = [car[j], car[i]];
  }
  return car.join("");
}

/* ---------- E-mail ---------- */

function echapper(texte: string): string {
  return texte
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function dateLongue(d: Date): string {
  return d.toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Africa/Abidjan",
  });
}

function composerMessage(prenom: string, email: string, mdp: string, expire: Date) {
  const date = dateLongue(expire);

  const texte = [
    `Bonjour ${prenom},`,
    "",
    "L'Église SION vous a créé un accès à son application.",
    "",
    `Adresse de l'application : ${URL_APP}`,
    `Identifiant (adresse e-mail) : ${email}`,
    `Mot de passe temporaire : ${mdp}`,
    "",
    `Ce mot de passe est valable jusqu'au ${date}. À votre première connexion, vous devrez choisir un nouveau mot de passe personnel.`,
    "Ne communiquez ce mot de passe à personne.",
    "",
    "Installer l'application sur votre téléphone :",
    "- Android (Chrome) : ouvrez l'adresse ci-dessus, touchez le menu ⋮ puis « Ajouter à l'écran d'accueil » ou « Installer l'application ».",
    "- iPhone (Safari) : ouvrez l'adresse, touchez le bouton Partager puis « Sur l'écran d'accueil ».",
    "",
    "Si vous n'êtes pas concerné par ce message, ignorez-le.",
    "",
    "Église SION",
  ].join("\n");

  const html = `
<div style="font-family:Arial,Helvetica,sans-serif;color:#1F2A24;max-width:560px">
  <p>Bonjour ${echapper(prenom)},</p>
  <p>L'Église SION vous a créé un accès à son application.</p>
  <table style="border-collapse:collapse;margin:16px 0">
    <tr><td style="padding:6px 12px 6px 0;color:#7A5C12">Adresse</td><td><a href="${echapper(URL_APP)}">${echapper(URL_APP)}</a></td></tr>
    <tr><td style="padding:6px 12px 6px 0;color:#7A5C12">Identifiant</td><td>${echapper(email)}</td></tr>
    <tr><td style="padding:6px 12px 6px 0;color:#7A5C12">Mot de passe temporaire</td><td style="font-family:monospace;font-size:18px;font-weight:bold">${echapper(mdp)}</td></tr>
  </table>
  <p>Ce mot de passe est valable jusqu'au <strong>${echapper(date)}</strong>. À votre première connexion, vous devrez choisir un nouveau mot de passe personnel. Ne le communiquez à personne.</p>
  <p><strong>Installer l'application sur votre téléphone</strong></p>
  <ul>
    <li>Android (Chrome) : ouvrez l'adresse, touchez le menu ⋮ puis « Ajouter à l'écran d'accueil » ou « Installer l'application ».</li>
    <li>iPhone (Safari) : ouvrez l'adresse, touchez Partager puis « Sur l'écran d'accueil ».</li>
  </ul>
  <p style="color:#555">Si vous n'êtes pas concerné par ce message, ignorez-le.</p>
  <p>Église SION</p>
</div>`;

  return { texte, html };
}

async function envoyerMail(destinataire: string, sujet: string, texte: string, html: string) {
  if (!GMAIL_USER || !GMAIL_MDP) {
    throw new Error("Envoi d'e-mails non configuré");
  }
  const client = new SMTPClient({
    connection: {
      hostname: "smtp.gmail.com",
      port: 465,
      tls: true,
      auth: { username: GMAIL_USER, password: GMAIL_MDP },
    },
  });
  try {
    await client.send({
      from: `${NOM_EXPEDITEUR} <${GMAIL_USER}>`,
      to: destinataire,
      subject: sujet,
      content: texte,
      html,
    });
  } finally {
    try { await client.close(); } catch { /* sans importance */ }
  }
}

/* ---------- Traitement ---------- */

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS });
  }
  if (req.method !== "POST") {
    return reponse(405, { error: "Méthode non autorisée." });
  }

  const entete = req.headers.get("Authorization") ?? "";
  if (!entete.startsWith("Bearer ")) {
    return reponse(401, { error: "Connexion requise." });
  }

  // 1. Qui appelle ?
  const appelant = createClient(URL_PROJET, CLE_ANON, {
    global: { headers: { Authorization: entete } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: u, error: eu } = await appelant.auth.getUser();
  if (eu || !u?.user) {
    return reponse(401, { error: "Session invalide. Reconnectez-vous." });
  }

  // 2. A-t-il le droit ? (vérifié par la base de données, pas par l'interface)
  const { data: autorise, error: ep } = await appelant.rpc("has_permission", { p: "gerer_membres" });
  if (ep || autorise !== true) {
    return reponse(403, { error: "Vous n'avez pas l'autorisation de créer des accès." });
  }

  // 3. Requête
  let corps: Record<string, unknown>;
  try {
    corps = await req.json();
  } catch {
    return reponse(400, { error: "Requête invalide." });
  }
  const membreId = String(corps?.membre_id ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(membreId)) {
    return reponse(400, { error: "Membre invalide." });
  }
  const renvoi = corps?.action === "renvoyer";

  const admin = createClient(URL_PROJET, CLE_SERVICE, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: membre, error: em } = await admin
    .from("members")
    .select("id, prenom, nom, statut, user_id, compte_actif, mdp_temporaire")
    .eq("id", membreId)
    .maybeSingle();
  if (em) {
    return reponse(500, { error: "Erreur du serveur. Réessayez." });
  }
  if (!membre) {
    return reponse(404, { error: "Membre introuvable." });
  }
  if (membre.statut !== "membre") {
    return reponse(400, { error: "Seul un membre peut recevoir un accès. Une personne de passage n'a pas de compte." });
  }

  const expire = new Date(Date.now() + VALIDITE_JOURS * 24 * 3600 * 1000);
  const mdp = motDePasseTemporaire();
  const metaTemporaire = { must_change_password: true, temp_expires_at: expire.toISOString() };

  /* ----- Renvoi d'un accès en attente ----- */
  if (membre.user_id) {
    if (!renvoi || !membre.mdp_temporaire) {
      return reponse(409, { error: "Ce membre a déjà un compte actif." });
    }

    const { data: existant } = await admin.auth.admin.getUserById(membre.user_id);
    const emailCompte = existant?.user?.email;
    if (!emailCompte) {
      return reponse(500, { error: "Compte introuvable. Contactez l'administrateur." });
    }

    const { error: ee } = await admin.auth.admin.updateUserById(membre.user_id, {
      password: mdp,
      app_metadata: metaTemporaire,
    });
    if (ee) {
      return reponse(500, { error: "Le nouveau mot de passe n'a pas pu être créé. Réessayez." });
    }

    const message = composerMessage(membre.prenom, emailCompte, mdp, expire);
    try {
      await envoyerMail(emailCompte, "Votre accès à l'application SION", message.texte, message.html);
    } catch {
      return reponse(502, { error: "L'e-mail n'a pas pu être envoyé. Réessayez dans quelques instants." });
    }

    await admin.from("members").update({ acces_envoye_le: new Date().toISOString() }).eq("id", membreId);
    await admin.from("audit_log").insert({
      actor: u.user.id,
      action: "ACCOUNT_RESEND",
      table_name: "members",
      record_id: membreId,
      new_values: { email: emailCompte },
    });
    return reponse(200, { ok: true, email: emailCompte });
  }

  /* ----- Création d'un nouvel accès ----- */
  const { data: prive } = await admin
    .from("member_private")
    .select("email")
    .eq("member_id", membreId)
    .maybeSingle();

  const saisi = typeof corps?.email === "string" ? corps.email.trim().toLowerCase() : "";
  const email = saisi || String(prive?.email ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return reponse(400, { error: "Une adresse e-mail valide est nécessaire pour créer l'accès." });
  }

  const { data: cree, error: ec } = await admin.auth.admin.createUser({
    email,
    password: mdp,
    email_confirm: true,
    app_metadata: metaTemporaire,
  });
  if (ec || !cree?.user) {
    const texte = (ec?.message ?? "").toLowerCase();
    if (texte.includes("already") || texte.includes("registered") || texte.includes("exists")) {
      return reponse(409, { error: "Cette adresse e-mail est déjà utilisée par un autre compte." });
    }
    return reponse(500, { error: "Le compte n'a pas pu être créé. Réessayez." });
  }
  const idCompte = cree.user.id;

  const annuler = async () => {
    await admin.auth.admin.deleteUser(idCompte);
    await admin
      .from("members")
      .update({ user_id: null, compte_actif: false, mdp_temporaire: false, acces_envoye_le: null })
      .eq("id", membreId);
  };

  const { error: eu2 } = await admin
    .from("members")
    .update({
      user_id: idCompte,
      compte_actif: true,
      mdp_temporaire: true,
      acces_envoye_le: new Date().toISOString(),
    })
    .eq("id", membreId)
    .is("user_id", null);
  if (eu2) {
    await annuler();
    return reponse(500, { error: "Le compte n'a pas pu être relié à la fiche. Réessayez." });
  }

  await admin.from("member_private").update({ email }).eq("member_id", membreId);

  const message = composerMessage(membre.prenom, email, mdp, expire);
  try {
    await envoyerMail(email, "Votre accès à l'application SION", message.texte, message.html);
  } catch {
    await annuler();
    return reponse(502, {
      error: "L'e-mail n'a pas pu être envoyé, donc aucun accès n'a été créé. Vérifiez l'adresse puis réessayez.",
    });
  }

  await admin.from("audit_log").insert({
    actor: u.user.id,
    action: "ACCOUNT_CREATE",
    table_name: "members",
    record_id: membreId,
    new_values: { email },
  });

  return reponse(200, { ok: true, email });
});





