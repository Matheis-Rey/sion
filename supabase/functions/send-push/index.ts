import { createClient } from "npm:@supabase/supabase-js@2";
import { importPKCS8, SignJWT } from "npm:jose@5.9.6";

const PROJECT_ID = Deno.env.get("FIREBASE_PROJECT_ID") ?? "";
const CLIENT_EMAIL = Deno.env.get("FIREBASE_CLIENT_EMAIL") ?? "";
const PRIVATE_KEY_RAW = Deno.env.get("FIREBASE_PRIVATE_KEY") ?? "";
const INTERNAL_KEY = Deno.env.get("SION_INTERNAL_PUSH_KEY") ?? "";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY =
  Deno.env.get("SION_SUPABASE_SERVICE_ROLE_KEY") ??
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}

async function googleAccessToken() {
  const privateKeyPem = PRIVATE_KEY_RAW.replace(/\\n/g, "\n");
  const privateKey = await importPKCS8(privateKeyPem, "RS256");

  const now = Math.floor(Date.now() / 1000);

  const assertion = new SignJWT({
    scope: "https://www.googleapis.com/auth/firebase.messaging",
  })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(CLIENT_EMAIL)
    .setSubject(CLIENT_EMAIL)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt(now)
    .setExpirationTime(now + 3600);

  const signedAssertion = await assertion.sign(privateKey);
  const response = await fetch(
    "https://oauth2.googleapis.com/token",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: signedAssertion,
      }),
    },
  );

  const result = await response.json();

  if (!response.ok || !result.access_token) {
    throw new Error("Impossible d'obtenir le jeton OAuth Google.");
  }

  return result.access_token as string;
}

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return json({ error: "Méthode non autorisée." }, 405);
  }

  if (
    !INTERNAL_KEY ||
    request.headers.get("x-sion-internal-key") !== INTERNAL_KEY
  ) {
    return json({ error: "Accès refusé." }, 401);
  }

  if (
    !PROJECT_ID ||
    !CLIENT_EMAIL ||
    !PRIVATE_KEY_RAW ||
    !SUPABASE_URL ||
    !SUPABASE_SERVICE_ROLE_KEY
  ) {
    return json({ error: "Configuration serveur incomplète." }, 500);
  }

  let input: Record<string, unknown>;

  try {
    input = await request.json();
  } catch {
    return json({ error: "Corps JSON invalide." }, 400);
  }

  const memberId =
    typeof input.member_id === "string" ? input.member_id.trim() : "";

  const rawTitle =
    typeof input.title === "string" ? input.title.trim() : "";

  const rawBody =
    typeof input.body === "string" ? input.body.trim() : "";

  const rawProgrammeId =
    typeof input.programme_id === "string" ? input.programme_id.trim() : "";
  const programmeId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(rawProgrammeId)
    ? rawProgrammeId
    : "";
  const programmeUrl = programmeId
    ? `https://matheis-rey.github.io/sion/?musicProgramme=${encodeURIComponent(programmeId)}`
    : "";
  const rawModule = typeof input.module === "string" ? input.module.trim() : "";
  const rawPublicationId = typeof input.publication_id === "string" ? input.publication_id.trim() : "";
  const publicationId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(rawPublicationId) ? rawPublicationId : "";
  const publicationUrl = rawModule === "actualites" && publicationId
    ? `https://matheis-rey.github.io/sion/?publication=${encodeURIComponent(publicationId)}`
    : "";

  if (!memberId || !rawTitle || !rawBody) {
    return json({
      error: "member_id, title et body sont obligatoires.",
    }, 400);
  }

  // Les historiques peuvent conserver des textes plus longs (jusqu'à 120/500).
  // FCM reçoit un aperçu compatible avec les limites de notification SION (80/180).
  const title = Array.from(rawTitle).slice(0, 80).join("");
  const body = Array.from(rawBody).slice(0, 180).join("");

  const supabase = createClient(
    SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    },
  );

  // Ne jamais envoyer de push à un membre désactivé, même si un ancien appareil est encore actif.
  const { data: recipient, error: recipientError } = await supabase
    .from("members")
    .select("id, user_id, statut, compte_actif")
    .eq("id", memberId)
    .maybeSingle();

  if (recipientError) {
    return json({ error: "Impossible de vérifier le compte destinataire." }, 500);
  }

  if (!recipient || !recipient.user_id || recipient.statut !== "membre" || recipient.compte_actif !== true) {
    return json({ sent: 0, failed: 0, total: 0, message: "Compte membre inactif." });
  }

  const { data: devices, error: queryError } = await supabase
    .from("member_push_devices")
    .select("id, installation_id")
    .eq("member_id", memberId)
    .eq("actif", true)
    .limit(500);

  if (queryError) {
    return json({
      error: "Impossible de charger les appareils destinataires.",
    }, 500);
  }

  if (!devices?.length) {
    return json({
      sent: 0,
      failed: 0,
      message: "Aucun appareil actif.",
    });
  }

  try {
    const accessToken = await googleAccessToken();

    let sent = 0;
    let failed = 0;

    for (const device of devices) {
      const response = await fetch(
        `https://fcm.googleapis.com/v1/projects/${PROJECT_ID}/messages:send`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            message: {
              fid: device.installation_id,
              notification: {
                title,
                body,
              },
              data: {
                title,
                body,
                ...(programmeId ? { programme_id: programmeId, url: programmeUrl } : {}),\n                ...(publicationUrl ? { module: "actualites", publication_id: publicationId, url: publicationUrl } : {}),
              },
              webpush: {
                notification: {
                  icon: "/icons/icon-192.png",
                },
                ...((programmeUrl || publicationUrl) ? { fcmOptions: { link: publicationUrl || programmeUrl } } : {}),
              },
            },
          }),
        },
      );

      if (response.ok) {
        sent++;
      } else {
        failed++;

        const details = await response.json().catch(() => ({}));
        const errorText = JSON.stringify(details);

        if (
          errorText.includes("UNREGISTERED") ||
          errorText.includes("registration-token-not-registered") ||
          errorText.includes("FID_NOT_FOUND")
        ) {
          await supabase
            .from("member_push_devices")
            .update({
              actif: false,
              updated_at: new Date().toISOString(),
            })
            .eq("id", device.id);
        }
      }
    }

    return json({
      sent,
      failed,
      total: devices.length,
    });
  } catch (_error) {
    return json({
      error:
        "Échec de l'envoi FCM. Vérifiez les secrets et les autorisations Firebase.",
    }, 502);
  }
});
