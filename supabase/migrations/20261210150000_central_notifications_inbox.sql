-- Boîte de réception centralisée SION : toutes les notifications FCM, avec historique.
CREATE TABLE IF NOT EXISTS public.sion_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 500),
  module text NOT NULL DEFAULT 'general',
  programme_id uuid NULL REFERENCES public.music_programmes(id) ON DELETE SET NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz NULL,
  legacy_music_notification_id uuid NULL UNIQUE
);

CREATE INDEX IF NOT EXISTS sion_notifications_recipient_created_idx
  ON public.sion_notifications (recipient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sion_notifications_unread_idx
  ON public.sion_notifications (recipient_id, created_at DESC)
  WHERE read_at IS NULL;

ALTER TABLE public.sion_notifications ENABLE ROW LEVEL SECURITY;

DO $policy$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'sion_notifications'
      AND policyname = 'sion_notifications_read_own'
  ) THEN
    CREATE POLICY sion_notifications_read_own
      ON public.sion_notifications
      FOR SELECT TO authenticated
      USING (recipient_id = (SELECT public.current_member_id()));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'sion_notifications'
      AND policyname = 'sion_notifications_update_own'
  ) THEN
    CREATE POLICY sion_notifications_update_own
      ON public.sion_notifications
      FOR UPDATE TO authenticated
      USING (recipient_id = (SELECT public.current_member_id()))
      WITH CHECK (recipient_id = (SELECT public.current_member_id()));
  END IF;
END
$policy$;

GRANT SELECT ON public.sion_notifications TO authenticated;
GRANT UPDATE (read_at) ON public.sion_notifications TO authenticated;

-- Reprendre l'historique musical existant sans supprimer ni modifier l'ancienne table.
INSERT INTO public.sion_notifications
  (recipient_id, title, body, module, programme_id, payload, created_at, read_at, legacy_music_notification_id)
SELECT
  recipient_id, title, body, 'musique', programme_id, payload, created_at, read_at, id
FROM public.music_notifications
ON CONFLICT (legacy_music_notification_id) DO NOTHING;

-- Point d'entrée unique : la ligne est conservée même si l'envoi FCM échoue ou n'est pas configuré.
CREATE OR REPLACE FUNCTION public.sion_enqueue_push(
  p_member_id uuid,
  p_title text,
  p_body text,
  p_programme_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_url text;
  v_key text;
  v_module text;
BEGIN
  IF p_member_id IS NULL OR NULLIF(btrim(p_title), '') IS NULL
     OR NULLIF(btrim(p_body), '') IS NULL THEN
    RETURN;
  END IF;

  v_module := CASE
    WHEN p_programme_id IS NOT NULL THEN 'musique'
    WHEN p_title ILIKE '%prière%' THEN 'priere'
    WHEN p_title ILIKE '%événement%' THEN 'evenements'
    WHEN p_title ILIKE '%musical%' OR p_title ILIKE '%chant%'
      OR p_title ILIKE '%programme%' THEN 'musique'
    ELSE 'general'
  END;

  INSERT INTO public.sion_notifications
    (recipient_id, title, body, module, programme_id, payload)
  VALUES
    (p_member_id, left(btrim(p_title),120), left(btrim(p_body),500),
     v_module, p_programme_id,
     jsonb_build_object('module',v_module,'programme_id',p_programme_id));

  -- L'échec de FCM ne doit pas annuler la notification enregistrée dans l'application.
  BEGIN
    SELECT decrypted_secret INTO v_url
    FROM vault.decrypted_secrets
    WHERE name = 'SION_PUSH_FUNCTION_URL'
    LIMIT 1;

    SELECT decrypted_secret INTO v_key
    FROM vault.decrypted_secrets
    WHERE name = 'SION_INTERNAL_PUSH_KEY'
    LIMIT 1;

    IF v_url IS NULL OR v_key IS NULL THEN
      RAISE WARNING 'SION FCM : secrets Vault manquants. Notification conservée dans la boîte SION.';
      RETURN;
    END IF;

    PERFORM net.http_post(
      url := v_url,
      body := jsonb_build_object(
        'member_id', p_member_id,
        'title', p_title,
        'body', p_body,
        'programme_id', p_programme_id
      ),
      params := '{}'::jsonb,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-sion-internal-key', v_key
      ),
      timeout_milliseconds := 10000
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'SION FCM : erreur lors de la mise en file : %', SQLERRM;
  END;
END;
$function$;

-- Compatibilité avec les déclencheurs historiques à trois paramètres.
CREATE OR REPLACE FUNCTION public.sion_enqueue_push(
  p_member_id uuid,
  p_title text,
  p_body text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  PERFORM public.sion_enqueue_push(p_member_id, p_title, p_body, NULL::uuid);
END;
$function$;

REVOKE ALL ON FUNCTION public.sion_enqueue_push(uuid,text,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sion_enqueue_push(uuid,text,text,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sion_enqueue_push(uuid,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.sion_enqueue_push(uuid,text,text,uuid) TO service_role;

-- Chaque notification musicale rejoint aussi la boîte commune, tout en gardant
-- music_notifications intact pour préserver les fonctions et l'historique existants.
CREATE OR REPLACE FUNCTION private.emit_music_notification(
  p_recipient_id uuid,
  p_actor_id uuid,
  p_programme_id uuid,
  p_source_table text,
  p_source_id text,
  p_event_type text,
  p_title text,
  p_body text,
  p_dedupe_scope text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_notification_id uuid;
  v_dedupe_key text;
  v_body text;
BEGIN
  IF current_setting('sion.music_suppress_notifications', true) = 'on'
     OR p_recipient_id IS NULL
     OR p_recipient_id = p_actor_id THEN
    RETURN;
  END IF;

  v_body := CASE WHEN p_event_type = 'programme_created'
    THEN left(p_body,390) || ' Les Leads peuvent maintenant préparer le répertoire.'
    ELSE p_body END;

  v_dedupe_key := txid_current()::text || ':' ||
    COALESCE(p_dedupe_scope,p_source_table || ':' || p_source_id) || ':' ||
    p_recipient_id::text;

  INSERT INTO public.music_notifications(
    recipient_id,actor_id,programme_id,source_table,source_id,
    event_type,title,body,dedupe_key,payload
  )
  VALUES(
    p_recipient_id,p_actor_id,p_programme_id,p_source_table,p_source_id,
    p_event_type,left(p_title,120),left(v_body,500),v_dedupe_key,
    jsonb_build_object('module','musique','event_type',p_event_type,
      'programme_id',p_programme_id,'source_id',p_source_id)
  )
  ON CONFLICT(recipient_id,dedupe_key) DO NOTHING
  RETURNING id INTO v_notification_id;

  IF v_notification_id IS NOT NULL THEN
    PERFORM public.sion_enqueue_push(
      p_recipient_id,left(p_title,120),left(v_body,500),p_programme_id
    );
  END IF;
END;
$function$;
