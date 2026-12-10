import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const BUCKET = "mediatheque";
const QUOTA_BYTES = 1024 * 1024 * 1024;
const MAX_FILE_BYTES = 50 * 1024 * 1024;
const PHOTO_MAX_BYTES = 10 * 1024 * 1024;
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const MIME_TYPES = [
  "image/jpeg", "image/png", "image/webp",
  "audio/mpeg", "audio/mp4", "audio/aac", "audio/ogg", "audio/wav", "audio/x-wav",
  "video/mp4", "video/webm"
];

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false }
});

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-api-version",
  "Access-Control-Max-Age": "86400"
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8" }
  });
}

async function contexte(request: Request) {
  const header = request.headers.get("Authorization") || "";
  const token = header.replace(/^Bearer\s+/i, "");
  if (!token) throw new Error("Session absente. Reconnectez-vous.");
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  if (authError || !auth.user) throw new Error("Session invalide. Reconnectez-vous.");
  const mustChange = auth.user.app_metadata?.must_change_password;
  if (mustChange !== false && mustChange !== "false") {
    throw new Error("Veuillez d'abord terminer le changement de votre mot de passe initial.");
  }
  const { data: member, error: memberError } = await admin
    .from("members")
    .select("id, statut, compte_actif")
    .eq("user_id", auth.user.id)
    .maybeSingle();
  if (memberError || !member || !member.compte_actif || member.statut !== "membre") {
    throw new Error("Un compte membre actif est nécessaire pour accéder à la médiathèque.");
  }
  const [{ data: roles }, { data: permissions }] = await Promise.all([
    admin.from("member_functions").select("fonction").eq("member_id", member.id),
    admin.from("member_permissions").select("permission").eq("member_id", member.id)
  ]);
  const pasteur = (roles || []).some((r: any) => r.fonction === "Pasteur");
  const gerer = pasteur || (permissions || []).some((p: any) => p.permission === "gerer_mediatheque");
  return { user: auth.user, member, gerer };
}

async function assurerBucket() {
  const { data, error } = await admin.storage.getBucket(BUCKET);
  if (data) return;
  const { error: createError } = await admin.storage.createBucket(BUCKET, {
    public: false,
    fileSizeLimit: MAX_FILE_BYTES,
    allowedMimeTypes: MIME_TYPES
  });
  if (createError && !/already exists|duplicate/i.test(createError.message || "")) {
    throw new Error("Impossible de préparer le stockage privé de la médiathèque.");
  }
}

async function supprimerObjets(rows: any[]) {
  if (!rows.length) return 0;
  let deleted = 0;
  for (const row of rows) {
    const { error } = await admin.storage.from(BUCKET).remove([row.chemin_stockage]);
    if (error) continue;
    const { error: dbError } = await admin.from("mediatheque_fichiers").delete().eq("id", row.id);
    if (!dbError) deleted += Number(row.taille_octets || 0);
  }
  return deleted;
}

async function nettoyerExpires() {
  const cutoff = new Date(Date.now() - RETENTION_MS).toISOString();
  const { data, error } = await admin
    .from("mediatheque_fichiers")
    .select("id, chemin_stockage, taille_octets")
    .in("type_fichier", ["audio", "video"])
    .eq("statut", "ready")
    .lt("created_at", cutoff)
    .order("created_at", { ascending: true });
  if (error || !data?.length) return 0;
  return await supprimerObjets(data);
}

async function usageStockage() {
  const { data, error } = await admin.rpc("mediatheque_storage_usage_bytes");
  if (error) throw new Error("Impossible de vérifier l'espace de stockage.");
  return Number(data || 0);
}

async function libererEspace(tailleDemandee: number) {
  let used = await usageStockage();
  if (used + tailleDemandee <= QUOTA_BYTES) return;
  const { data: audios, error: audioError } = await admin
    .from("mediatheque_fichiers")
    .select("id, chemin_stockage, taille_octets")
    .eq("type_fichier", "audio").eq("statut", "ready")
    .order("created_at", { ascending: true });
  if (audioError) throw new Error("Impossible de préparer le nettoyage des audios.");
  for (const row of audios || []) {
    await supprimerObjets([row]);
    used = await usageStockage();
    if (used + tailleDemandee <= QUOTA_BYTES) return;
  }
  const { data: videos, error: videoError } = await admin
    .from("mediatheque_fichiers")
    .select("id, chemin_stockage, taille_octets")
    .eq("type_fichier", "video").eq("statut", "ready")
    .order("created_at", { ascending: true });
  if (videoError) throw new Error("Impossible de préparer le nettoyage des vidéos.");
  for (const row of videos || []) {
    await supprimerObjets([row]);
    used = await usageStockage();
    if (used + tailleDemandee <= QUOTA_BYTES) return;
  }
  throw new Error("Espace insuffisant : les audios et vidéos les plus anciens ont déjà été supprimés. Aucune photo ni aucun résumé n'a été supprimé.");
}

async function signer(row: any) {
  const { data, error } = await admin.storage.from(BUCKET)
    .createSignedUrl(row.chemin_stockage, 60 * 60);
  return { ...row, url: error ? null : data?.signedUrl || null };
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (request.method !== "POST") return json({ error: "Méthode non autorisée." }, 405);
  if (!SUPABASE_URL || !SERVICE_KEY) return json({ error: "Configuration serveur incomplète." }, 500);
  try {
    const input = await request.json();
    const action = String(input.action || "");

    // Tâche planifiée : seule la clé dédiée autorise le nettoyage automatique.
    if (action === "cleanup") {
      const cronKey = Deno.env.get("SION_MEDIATHEQUE_CRON_KEY") ?? "";
      if (!cronKey || request.headers.get("x-sion-cron-key") !== cronKey) {
        return json({ error: "Accès de planification refusé." }, 401);
      }
      await assurerBucket();
      const deletedBytes = await nettoyerExpires();
      return json({ ok: true, deleted_bytes: deletedBytes });
    }

    const ctx = await contexte(request);

    if (action !== "list" && action !== "init" && !ctx.gerer) {
      return json({ error: "Seul le Pasteur ou une personne autorisée peut gérer la médiathèque." }, 403);
    }
    await assurerBucket();

    if (action === "init") {
      await nettoyerExpires();
      const used = await usageStockage();
      return json({ ok: true, used_bytes: used, quota_bytes: QUOTA_BYTES, can_manage: ctx.gerer });
    }

    if (action === "list") {
      await nettoyerExpires();
      const [{ data: events, error: eventError }, { data: files, error: fileError }] = await Promise.all([
        admin.from("mediatheque_evenements").select("*").order("date_evenement", { ascending: false }).order("created_at", { ascending: false }),
        admin.from("mediatheque_fichiers").select("*").eq("statut", "ready").order("created_at", { ascending: false })
      ]);
      if (eventError || fileError) throw new Error("Impossible de charger la médiathèque.");
      const signed = await Promise.all((files || []).map(signer));
      return json({ events: events || [], files: signed, used_bytes: await usageStockage(), quota_bytes: QUOTA_BYTES, can_manage: ctx.gerer });
    }

    if (action === "prepare_upload") {
      const type = String(input.type_fichier || "");
      const eventId = String(input.evenement_id || "").trim();
      const name = String(input.nom_fichier || "fichier").slice(0, 180);
      const mime = String(input.type_mime || "");
      const size = Number(input.taille_octets || 0);
      if (!["photo", "audio", "video"].includes(type) || !Number.isSafeInteger(size) || size <= 0 || size > MAX_FILE_BYTES) {
        return json({ error: "Informations de fichier invalides." }, 400);
      }
      if (type === "photo" && size > PHOTO_MAX_BYTES) return json({ error: "Chaque photo doit faire 10 Mo maximum." }, 400);
      if (!MIME_TYPES.includes(mime) || (type === "photo" && !mime.startsWith("image/")) || (type === "audio" && !mime.startsWith("audio/")) || (type === "video" && !mime.startsWith("video/"))) {
        return json({ error: "Format de fichier non autorisé." }, 400);
      }
      if (eventId) {
        const { data: event } = await admin.from("mediatheque_evenements").select("id").eq("id", eventId).maybeSingle();
        if (!event) return json({ error: "Événement introuvable." }, 404);
      }
      await nettoyerExpires();
      await libererEspace(size);
      const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase().replace(/[^a-z0-9]/g, "") : "bin";
      const path = `${eventId || "independent"}/${crypto.randomUUID()}.${ext || "bin"}`;
      const { data: signed, error: signedError } = await admin.storage.from(BUCKET).createSignedUploadUrl(path);
      if (signedError || !signed) throw new Error("Impossible de préparer l'envoi du fichier.");
      const { data: item, error: insertError } = await admin.from("mediatheque_fichiers").insert({
        evenement_id: eventId || null, type_fichier: type, chemin_stockage: path,
        nom_fichier: name, type_mime: mime, taille_octets: size,
        statut: "pending", ajoute_par: ctx.member.id
      }).select("id").single();
      if (insertError || !item) {
        await admin.storage.from(BUCKET).remove([path]);
        throw new Error("Impossible d'enregistrer le fichier.");
      }
      return json({ path, token: signed.token, item_id: item.id });
    }

    if (action === "confirm_upload") {
      const itemId = String(input.item_id || "");
      const { data, error } = await admin.from("mediatheque_fichiers")
        .update({ statut: "ready" }).eq("id", itemId).eq("ajoute_par", ctx.member.id)
        .eq("statut", "pending").select("id").maybeSingle();
      if (error || !data) throw new Error("Impossible de confirmer le fichier envoyé.");
      return json({ ok: true });
    }

    if (action === "cancel_upload") {
      const itemId = String(input.item_id || "");
      const { data } = await admin.from("mediatheque_fichiers")
        .select("id, chemin_stockage").eq("id", itemId).eq("ajoute_par", ctx.member.id).maybeSingle();
      if (data) {
        await admin.storage.from(BUCKET).remove([data.chemin_stockage]);
        await admin.from("mediatheque_fichiers").delete().eq("id", itemId);
      }
      return json({ ok: true });
    }

    if (action === "delete_file") {
      const itemId = String(input.item_id || "");
      const { data: item, error } = await admin.from("mediatheque_fichiers")
        .select("id, chemin_stockage").eq("id", itemId).maybeSingle();
      if (error || !item) return json({ error: "Fichier introuvable." }, 404);
      const { error: removeError } = await admin.storage.from(BUCKET).remove([item.chemin_stockage]);
      if (removeError) throw new Error("Le fichier n'a pas pu être supprimé du stockage.");
      const { error: deleteError } = await admin.from("mediatheque_fichiers").delete().eq("id", itemId);
      if (deleteError) throw new Error("Le fichier a été retiré du stockage mais son enregistrement n'a pas pu être supprimé.");
      return json({ ok: true });
    }

    if (action === "delete_event") {
      const eventId = String(input.evenement_id || "");
      const { data: files, error } = await admin.from("mediatheque_fichiers")
        .select("id, chemin_stockage").eq("evenement_id", eventId);
      if (error) throw new Error("Impossible de récupérer les fichiers de cet événement.");
      const paths = (files || []).map((f: any) => f.chemin_stockage);
      if (paths.length) {
        const { error: removeError } = await admin.storage.from(BUCKET).remove(paths);
        if (removeError) throw new Error("Les fichiers de l'événement n'ont pas pu être supprimés.");
      }
      const { error: deleteError } = await admin.from("mediatheque_evenements").delete().eq("id", eventId);
      if (deleteError) throw new Error("Impossible de supprimer cet événement.");
      return json({ ok: true });
    }

    return json({ error: "Action inconnue." }, 400);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Une erreur est survenue." }, 400);
  }
});
