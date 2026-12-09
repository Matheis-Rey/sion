-- SION: autorisations Push explicites par compte et par appareil.
-- Un même identifiant Firebase peut appartenir à plusieurs membres,
-- mais un membre ne peut avoir qu'une seule ligne par installation.

ALTER TABLE public.member_push_devices
  DROP CONSTRAINT IF EXISTS member_push_devices_installation_id_key;

ALTER TABLE public.member_push_devices
  ADD CONSTRAINT member_push_devices_member_installation_key
  UNIQUE (member_id, installation_id);

CREATE OR REPLACE FUNCTION public.register_push_device(
  p_installation_id text,
  p_platform text,
  p_user_agent text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_member_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.session_ok() THEN
    RAISE EXCEPTION 'Session non autorisée.' USING ERRCODE = '42501';
  END IF;

  v_member_id := public.current_member_id();
  IF v_member_id IS NULL THEN
    RAISE EXCEPTION 'Aucun membre associé à cette session.' USING ERRCODE = '42501';
  END IF;

  IF p_installation_id IS NULL
     OR length(trim(p_installation_id)) < 10
     OR length(p_installation_id) > 128 THEN
    RAISE EXCEPTION 'Identifiant d’installation Firebase invalide.'
      USING ERRCODE = '22023';
  END IF;

  IF p_platform IS NULL
     OR p_platform NOT IN ('android', 'ios', 'web', 'unknown') THEN
    RAISE EXCEPTION 'Plateforme invalide.' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.members m
    WHERE m.id = v_member_id
      AND m.user_id = auth.uid()
      AND m.compte_actif = true
      AND m.statut = 'membre'
  ) THEN
    RAISE EXCEPTION 'Compte membre inactif.' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.member_push_devices (
    member_id, installation_id, platform, user_agent,
    actif, created_at, updated_at, last_seen_at
  )
  VALUES (
    v_member_id, trim(p_installation_id), p_platform,
    left(p_user_agent, 500), true, now(), now(), now()
  )
  ON CONFLICT ON CONSTRAINT member_push_devices_member_installation_key
  DO UPDATE SET
    platform = EXCLUDED.platform,
    user_agent = EXCLUDED.user_agent,
    actif = true,
    updated_at = now(),
    last_seen_at = now();

  RETURN jsonb_build_object('success', true);
END;
$function$;

-- Cette fonction vérifie une autorisation existante sans jamais la créer.
CREATE OR REPLACE FUNCTION public.push_device_is_registered(
  p_installation_id text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_member_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.session_ok()
     OR p_installation_id IS NULL THEN
    RETURN false;
  END IF;

  v_member_id := public.current_member_id();
  IF v_member_id IS NULL THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.member_push_devices d
    WHERE d.member_id = v_member_id
      AND d.installation_id = trim(p_installation_id)
      AND d.actif = true
  );
END;
$function$;

-- Seuls les utilisateurs authentifiés peuvent appeler ces RPC.
REVOKE ALL ON FUNCTION public.register_push_device(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_push_device(text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.disable_push_device(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.disable_push_device(text) TO authenticated;

REVOKE ALL ON FUNCTION public.push_device_is_registered(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.push_device_is_registered(text) TO authenticated;

COMMENT ON CONSTRAINT member_push_devices_member_installation_key
  ON public.member_push_devices
  IS 'Une autorisation Push par membre et par installation Firebase.';
