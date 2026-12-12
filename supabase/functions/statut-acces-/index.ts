
import { createClient } from "npm:@supabase/supabase-js@2.118.0";

const URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY =
  Deno.env.get("SUPABASE_ANON_KEY") ??
  Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const APP_URL =
  Deno.env.get("APP_URL") ?? "https://matheis-rey.github.io/sion/";

const ORIGIN = new URL(APP_URL).origin;

const headers = {
  "Access-Control-Allow-Origin": ORIGIN,
  "Access-Control-Allow-Headers":
    "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function reponse(status: number, contenu: unknown) {
  return new Response(JSON.stringify(contenu), {
    status,
    headers,
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers });
  }

  if (req.method !== "POST") {
    return reponse(405, { error: "Méthode non autorisée." });
  }

  if (req.headers.get("Origin") !== ORIGIN) {
    return reponse(403, { error: "Origine non autorisée." });
  }

  try {
    const authorization = req.headers.get("Authorization") ?? "";
    const token = authorization.replace(/^Bearer\s+/i, "");

    if (!token) {
      return reponse(401, { error: "Connexion requise." });
    }

    const appelant = createClient(URL, ANON_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
      global: {
        headers: { Authorization: `Bearer ${token}` },
      },
    });

    const { data: utilisateur, error: erreurAuth } =
      await appelant.auth.getUser(token);

    if (erreurAuth || !utilisateur.user) {
      return reponse(401, { error: "Session invalide." });
    }

    const { data: autorise, error: erreurPermission } =
      await appelant.rpc("has_permission", {
        p: "gerer_membres",
      });

    if (erreurPermission || autorise !== true) {
      return reponse(403, { error: "Permission refusée." });
    }

    const corps = await req.json();
    const membreId = corps?.membre_id;

    if (
      typeof membreId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(membreId)
    ) {
      return reponse(400, { error: "Identifiant de membre invalide." });
    }

    const admin = createClient(URL, SERVICE_ROLE_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const { data: membre, error } = await admin
      .from("members")
      .select("id, compte_actif, mdp_temporaire, acces_envoye_le")
      .eq("id", membreId)
      .maybeSingle();

    if (error) {
      console.error("Erreur de lecture du statut d'accès :", error);
      return reponse(500, { error: "Impossible de lire le statut d'accès." });
    }

    if (!membre) {
      return reponse(404, { error: "Membre introuvable." });
    }

    return reponse(200, {
      ok: true,
      compte_actif: membre.compte_actif,
      mdp_temporaire: membre.mdp_temporaire,
      acces_envoye_le: membre.acces_envoye_le,
    });
  } catch (error) {
    console.error("Erreur statut-acces :", error);
    return reponse(500, { error: "Une erreur interne est survenue." });
  }
});
