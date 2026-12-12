
// SION - Fonction « changer-mdp-initial »
// Permet au membre de remplacer son mot de passe temporaire par un mot de passe personnel.

import { createClient } from "npm:@supabase/supabase-js@2.118.0";

const URL_PROJET = Deno.env.get("SUPABASE_URL") ?? "";
const CLE_ANON = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
const CLE_SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const URL_APP = Deno.env.get("APP_URL") ?? "https://matheis-rey.github.io/sion/";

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

  const appelant = createClient(URL_PROJET, CLE_ANON, {
    global: { headers: { Authorization: entete } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: u, error: eu } = await appelant.auth.getUser();
  if (eu || !u?.user) {
    return reponse(401, { error: "Session invalide. Reconnectez-vous." });
  }
  const utilisateur = u.user;
  const meta = (utilisateur.app_metadata ?? {}) as Record<string, unknown>;

  if (meta.must_change_password !== true) {
    return reponse(400, { error: "Aucun changement de mot de passe initial n'est demandé pour ce compte." });
  }

  const expiration = typeof meta.temp_expires_at === "string" ? Date.parse(meta.temp_expires_at) : NaN;
  if (!Number.isNaN(expiration) && Date.now() > expiration) {
    return reponse(403, {
      error: "Votre mot de passe temporaire a expiré. Demandez à un responsable de vous renvoyer un accès.",
    });
  }

  let corps: Record<string, unknown>;
  try {
    corps = await req.json();
  } catch {
    return reponse(400, { error: "Requête invalide." });
  }
  const motDePasse = typeof corps?.password === "string" ? corps.password : "";

  if (motDePasse.length < 10 || motDePasse.length > 128) {
    return reponse(400, { error: "Le mot de passe doit comporter entre 10 et 128 caractères." });
  }
  if (!/[A-Za-z]/.test(motDePasse) || !/[0-9]/.test(motDePasse)) {
    return reponse(400, { error: "Le mot de passe doit contenir des lettres et au moins un chiffre." });
  }

  // Le nouveau mot de passe doit être différent du mot de passe temporaire
  if (utilisateur.email) {
    const test = createClient(URL_PROJET, CLE_ANON, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error: identique } = await test.auth.signInWithPassword({
      email: utilisateur.email,
      password: motDePasse,
    });
    if (!identique) {
      return reponse(400, { error: "Choisissez un mot de passe différent du mot de passe temporaire." });
    }
  }

  const admin = createClient(URL_PROJET, CLE_SERVICE, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { error: ee } = await admin.auth.admin.updateUserById(utilisateur.id, {
    password: motDePasse,
    app_metadata: { must_change_password: false, temp_expires_at: null },
  });
  if (ee) {
    return reponse(500, { error: "Le mot de passe n'a pas pu être enregistré. Réessayez." });
  }

  await admin.from("members").update({ mdp_temporaire: false }).eq("user_id", utilisateur.id);
  await admin.from("audit_log").insert({
    actor: utilisateur.id,
    action: "PASSWORD_CHANGED_FIRST_LOGIN",
    table_name: "members",
    record_id: utilisateur.id,
  });

  return reponse(200, { ok: true });
});
















