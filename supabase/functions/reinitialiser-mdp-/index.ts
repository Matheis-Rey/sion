// SION - Fonction « reinitialiser-mdp »
// Mot de passe oublié : code à 6 chiffres envoyé par e-mail (valable 10 minutes, 5 essais maximum).

import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";

const URL_PROJET = Deno.env.get("SUPABASE_URL") ?? "";
const CLE_SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const GMAIL_USER = Deno.env.get("GMAIL_USER") ?? "";
const GMAIL_MDP = Deno.env.get("GMAIL_APP_PASSWORD") ?? "";
const URL_APP = Deno.env.get("APP_URL") ?? "https://matheis-rey.github.io/sion/";
const NOM_EXPEDITEUR = Deno.env.get("EXPEDITEUR_NOM") ?? "Église SION";

const VALIDITE_MINUTES = 10;
const ESSAIS_MAX = 5;
const MAX_PAR_UTILISATEUR = 3;   // codes par heure et par compte
const MAX_PAR_IP = 10;           // demandes par heure et par adresse IP
const MAX_GLOBAL = 60;           // codes par heure pour toute l'application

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

/* ---------- Outils ---------- */

function aleatoire(n: number): number {
  const max = Math.floor(0x100000000 / n) * n;
  const tampon = new Uint32Array(1);
  do {
    crypto.getRandomValues(tampon);
  } while (tampon[0] >= max);
  return tampon[0] % n;
}

function codeSixChiffres(): string {
  return String(aleatoire(1000000)).padStart(6, "0");
}

function hex(octets: Uint8Array): string {
  return Array.from(octets).map((o) => o.toString(16).padStart(2, "0")).join("");
}

async function empreinte(sel: string, code: string): Promise<string> {
  const donnees = new TextEncoder().encode(`${sel}:${code}`);
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", donnees)));
}

function selAleatoire(): string {
  const octets = new Uint8Array(16);
  crypto.getRandomValues(octets);
  return hex(octets);
}

function memeTexte(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function echapper(texte: string): string {
  return texte
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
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

function composerCode(prenom: string, code: string) {
  const texte = [
    `Bonjour ${prenom},`,
    "",
    "Vous avez demandé à réinitialiser votre mot de passe de l'application SION.",
    "",
    `Votre code : ${code}`,
    "",
    `Ce code est valable ${VALIDITE_MINUTES} minutes et ne peut être utilisé qu'une seule fois.`,
    "Ne le communiquez à personne.",
    "",
    "Si vous n'êtes pas à l'origine de cette demande, ignorez ce message : votre mot de passe reste inchangé.",
    "",
    "Église SION",
  ].join("\n");

  const html = `
<div style="font-family:Arial,Helvetica,sans-serif;color:#1F2A24;max-width:560px">
  <p>Bonjour ${echapper(prenom)},</p>
  <p>Vous avez demandé à réinitialiser votre mot de passe de l'application SION.</p>
  <p style="margin:20px 0">Votre code :<br>
    <span style="font-family:monospace;font-size:32px;font-weight:bold;letter-spacing:6px">${echapper(code)}</span></p>
  <p>Ce code est valable <strong>${VALIDITE_MINUTES} minutes</strong> et ne peut être utilisé qu'une seule fois. Ne le communiquez à personne.</p>
  <p style="color:#555">Si vous n'êtes pas à l'origine de cette demande, ignorez ce message : votre mot de passe reste inchangé.</p>
  <p>Église SION</p>
</div>`;

  return { texte, html };
}

/* ---------- Traitement ---------- */

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS });
  }
  if (req.method !== "POST") {
    return reponse(405, { error: "Méthode non autorisée." });
  }

  let corps: Record<string, unknown>;
  try {
    const brut = await req.text();
    if (brut.length > 4000) {
      return reponse(413, { error: "Requête trop volumineuse." });
    }
    corps = JSON.parse(brut);
  } catch {
    return reponse(400, { error: "Requête invalide." });
  }

  const action = corps?.action;
  const email = typeof corps?.email === "string" ? corps.email.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+$/.test(email)) {
    return reponse(400, { error: "Saisissez une adresse e-mail valide." });
  }

  const admin = createClient(URL_PROJET, CLE_SERVICE, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const maintenant = Date.now();
  const uneHeure = new Date(maintenant - 3600 * 1000).toISOString();
  const unJour = new Date(maintenant - 24 * 3600 * 1000).toISOString();

  // Nettoyage des anciens codes
  await admin.from("codes_reinitialisation").delete().lt("cree_le", unJour);

  const { data: comptes } = await admin.rpc("trouver_compte", { p_email: email });
  const compte = Array.isArray(comptes) && comptes.length ? comptes[0] : null;

  /* ===== Demande d'un code ===== */
  if (action === "demander") {
    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "inconnue";

    const parIp = await admin
      .from("codes_reinitialisation")
      .select("id", { count: "exact", head: true })
      .eq("ip", ip)
      .gte("cree_le", uneHeure);
    if ((parIp.count ?? 0) >= MAX_PAR_IP) {
      return reponse(429, { error: "Trop de demandes. Réessayez dans une heure." });
    }
    const global = await admin
      .from("codes_reinitialisation")
      .select("id", { count: "exact", head: true })
      .gte("cree_le", uneHeure);
    if ((global.count ?? 0) >= MAX_GLOBAL) {
      return reponse(429, { error: "Le service est momentanément saturé. Réessayez plus tard." });
    }

    // Réponse identique que le compte existe ou non (aucune information donnée à un inconnu)
    if (!compte) {
      return reponse(200, { ok: true });
    }

    const parCompte = await admin
      .from("codes_reinitialisation")
      .select("id", { count: "exact", head: true })
      .eq("user_id", compte.user_id)
      .gte("cree_le", uneHeure);
    if ((parCompte.count ?? 0) >= MAX_PAR_UTILISATEUR) {
      return reponse(200, { ok: true });
    }

    // Un nouveau code annule les précédents
    await admin
      .from("codes_reinitialisation")
      .update({ utilise: true })
      .eq("user_id", compte.user_id)
      .eq("utilise", false);

    const code = codeSixChiffres();
    const sel = selAleatoire();
    const { data: ligne, error: ei } = await admin
      .from("codes_reinitialisation")
      .insert({
        user_id: compte.user_id,
        code_hash: await empreinte(sel, code),
        sel,
        expire_le: new Date(maintenant + VALIDITE_MINUTES * 60 * 1000).toISOString(),
        ip,
      })
      .select("id")
      .maybeSingle();
    if (ei || !ligne) {
      return reponse(500, { error: "Le code n'a pas pu être créé. Réessayez." });
    }

    const message = composerCode(compte.prenom, code);
    try {
      await envoyerMail(email, "Votre code de vérification SION", message.texte, message.html);
    } catch {
      await admin.from("codes_reinitialisation").delete().eq("id", ligne.id);
      return reponse(502, { error: "L'e-mail n'a pas pu être envoyé. Réessayez dans quelques instants." });
    }

    return reponse(200, { ok: true });
  }

  /* ===== Vérification du code et nouveau mot de passe ===== */
  if (action === "verifier") {
    const code = typeof corps?.code === "string" ? corps.code.trim() : "";
    const motDePasse = typeof corps?.password === "string" ? corps.password : "";

    if (!/^\d{6}$/.test(code)) {
      return reponse(400, { error: "Le code comporte 6 chiffres." });
    }
    if (motDePasse.length < 10 || motDePasse.length > 128) {
      return reponse(400, { error: "Le mot de passe doit comporter entre 10 et 128 caractères." });
    }
    if (!/[A-Za-z]/.test(motDePasse) || !/[0-9]/.test(motDePasse)) {
      return reponse(400, { error: "Le mot de passe doit contenir des lettres et au moins un chiffre." });
    }

    const refus = "Code incorrect ou expiré. Demandez un nouveau code.";
    if (!compte) {
      return reponse(400, { error: refus });
    }

    const { data: ligne } = await admin
      .from("codes_reinitialisation")
      .select("id, code_hash, sel, expire_le, essais")
      .eq("user_id", compte.user_id)
      .eq("utilise", false)
      .order("cree_le", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!ligne) {
      return reponse(400, { error: refus });
    }

    if (Date.parse(ligne.expire_le) < maintenant) {
      await admin.rpc("consommer_code", { p_id: ligne.id });
      return reponse(400, { error: "Ce code a expiré. Demandez-en un nouveau." });
    }

    // L'essai est compté avant la comparaison : impossible de dépasser 5 essais, même en parallèle
    const { data: essais } = await admin.rpc("noter_essai_code", { p_id: ligne.id });
    const nombre = typeof essais === "number" ? essais : ESSAIS_MAX;
    if (nombre > ESSAIS_MAX) {
      return reponse(429, { error: "Trop d'essais. Demandez un nouveau code." });
    }

    const attendu = String(ligne.code_hash);
    const recu = await empreinte(String(ligne.sel), code);
    if (!memeTexte(attendu, recu)) {
      const restants = ESSAIS_MAX - nombre;
      if (restants <= 0) {
        await admin.rpc("consommer_code", { p_id: ligne.id });
        return reponse(400, { error: "Code incorrect. Trop d'essais : demandez un nouveau code." });
      }
      return reponse(400, {
        error: `Code incorrect. Il vous reste ${restants} essai${restants > 1 ? "s" : ""}.`,
      });
    }

    // Usage unique
    const { data: consomme } = await admin.rpc("consommer_code", { p_id: ligne.id });
    if (consomme !== true) {
      return reponse(400, { error: refus });
    }

    const { error: ee } = await admin.auth.admin.updateUserById(compte.user_id, {
      password: motDePasse,
      app_metadata: { must_change_password: false, temp_expires_at: null },
    });
    if (ee) {
      return reponse(500, { error: "Le mot de passe n'a pas pu être enregistré. Réessayez." });
    }

    await admin.from("members").update({ mdp_temporaire: false }).eq("user_id", compte.user_id);
    await admin.from("audit_log").insert({
      actor: compte.user_id,
      action: "PASSWORD_RESET_OTP",
      table_name: "members",
      record_id: String(compte.user_id),
    });

    return reponse(200, { ok: true });
  }

  return reponse(400, { error: "Requête invalide." });
});