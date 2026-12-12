// SION - Fonction « supprimer-membre »
// Supprime définitivement un membre : photos, compte de connexion et fiche.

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

  // 1. Qui appelle ?
  const appelant = createClient(URL_PROJET, CLE_ANON, {
    global: { headers: { Authorization: entete } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: u, error: eu } = await appelant.auth.getUser();
  if (eu || !u?.user) {
    return reponse(401, { error: "Session invalide. Reconnectez-vous." });
  }

  // 2. A-t-il le droit de supprimer ? (vérifié par la base de données)
  const { data: autorise, error: ep } = await appelant.rpc("has_permission", { p: "supprimer_membres" });
  if (ep || autorise !== true) {
    return reponse(403, { error: "Vous n'avez pas l'autorisation de supprimer un membre." });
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

  const admin = createClient(URL_PROJET, CLE_SERVICE, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: membre, error: em } = await admin
    .from("members")
    .select("id, prenom, nom, statut, user_id")
    .eq("id", membreId)
    .maybeSingle();
  if (em) {
    return reponse(500, { error: "Erreur du serveur. Réessayez." });
  }
  if (!membre) {
    return reponse(404, { error: "Membre introuvable." });
  }

  // 4. Protections
  if (membre.user_id && membre.user_id === u.user.id) {
    return reponse(400, { error: "Vous ne pouvez pas supprimer votre propre compte ici." });
  }
  const { data: fonctions } = await admin
    .from("member_functions")
    .select("fonction")
    .eq("member_id", membreId)
    .eq("fonction", "Pasteur");
  if (Array.isArray(fonctions) && fonctions.length > 0) {
    return reponse(400, {
      error: "Ce membre est Pasteur. Retirez d'abord sa fonction de Pasteur avant de le supprimer.",
    });
  }

  // 5. Photos
  const depot = admin.storage.from("avatars");
  const { data: fichiers } = await depot.list(membreId);
  if (Array.isArray(fichiers) && fichiers.length > 0) {
    const { error: er } = await depot.remove(fichiers.map((f: { name: string }) => `${membreId}/${f.name}`));
    if (er) {
      return reponse(500, { error: "Les photos n'ont pas pu être supprimées. Aucune donnée n'a été supprimée. Réessayez." });
    }
  }

  // 6. Compte de connexion
  if (membre.user_id) {
    const { error: ec } = await admin.auth.admin.deleteUser(membre.user_id);
    if (ec) {
      return reponse(500, { error: "Le compte de connexion n'a pas pu être supprimé. Réessayez." });
    }
  }

  // 7. Fiche (les informations privées, fonctions, départements et responsabilités suivent)
  const { error: ef } = await admin.from("members").delete().eq("id", membreId);
  if (ef) {
    return reponse(500, { error: "La fiche n'a pas pu être supprimée. Réessayez." });
  }

  // 8. Trace de la suppression : qui, quand, quel membre, quelle action
  await admin.from("audit_log").insert({
    actor: u.user.id,
    action: "MEMBER_DELETE",
    table_name: "members",
    record_id: membreId,
    old_values: { prenom: membre.prenom, nom: membre.nom, statut: membre.statut },
  });

  return reponse(200, { ok: true });
});