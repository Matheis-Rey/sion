-- SION — Enregistrement sécurisé des appareils FCM
-- À exécuter une seule fois dans Supabase SQL Editor.

BEGIN;

CREATE TABLE IF NOT EXISTS public.member_push_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  installation_id text NOT NULL UNIQUE,
  platform text NOT NULL CHECK (platform IN ('android', 'ios', 'web', 'unknown')),
  user_agent text,
  actif boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT member_push_devices_installation_id_length CHECK (length(installation_id) BETWEEN 10 AND 128),
  CONSTRAINT member_push_devices_user_agent_length CHECK (user_agent IS NULL OR length(user_agent) <= 500)
);

CREATE INDEX IF NOT EXISTS idx_member_push_devices_member_active
  ON public.member_push_devices (member_id, actif);

ALTER TABLE public.member_push_devices ENABLE ROW LEVEL SECURITY;

-- Aucun accès direct aux identifiants d’installation depuis le navigateur.
-- Un identifiant ne peut changer de membre que si son ancien enregistrement a été désactivé.
REVOKE ALL ON TABLE public.member_push_devices FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.member_push_devices TO service_role;

CREATE OR REPLACE FUNCTION public.register_push_device(
  p_installation_id text,
  p_platform text,
  p_user_agent text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_member_id uuid;
  v_rows integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.session_ok() THEN
    RAISE EXCEPTION 'Session non autorisée.' USING ERRCODE = '42501';
  END IF;

  v_member_id := public.current_member_id();
  IF v_member_id IS NULL THEN
    RAISE EXCEPTION 'Aucun membre associé à cette session.' USING ERRCODE = '42501';
  END IF;

  IF p_installation_id IS NULL OR length(trim(p_installation_id)) < 10 OR length(p_installation_id) > 128 THEN
    RAISE EXCEPTION 'Identifiant d’installation Firebase invalide.' USING ERRCODE = '22023';
  END IF;

  IF p_platform IS NULL OR p_platform NOT IN ('android', 'ios', 'web', 'unknown') THEN
    RAISE EXCEPTION 'Plateforme invalide.' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.members m
    WHERE m.id = v_member_id
      AND m.user_id = auth.uid()
      AND m.compte_actif = true
      AND m.statut = 'membre'
  ) THEN
    RAISE EXCEPTION 'Compte membre inactif.' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.member_push_devices
    (member_id, installation_id, platform, user_agent, actif, created_at, updated_at, last_seen_at)
  VALUES
    (v_member_id, trim(p_installation_id), p_platform, left(p_user_agent, 500), true, now(), now(), now())
  ON CONFLICT (installation_id) DO UPDATE
    SET platform = EXCLUDED.platform,
        user_agent = EXCLUDED.user_agent,
        actif = true,
        updated_at = now(),
        last_seen_at = now()
    WHERE public.member_push_devices.member_id = EXCLUDED.member_id
       OR public.member_push_devices.actif = false;

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN
    RAISE EXCEPTION 'Cet appareil est déjà associé à un autre compte.' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.disable_push_device(p_installation_id text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_member_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.session_ok() THEN
    RAISE EXCEPTION 'Session non autorisée.' USING ERRCODE = '42501';
  END IF;

  v_member_id := public.current_member_id();
  IF v_member_id IS NULL OR p_installation_id IS NULL THEN
    RETURN false;
  END IF;

  UPDATE public.member_push_devices
  SET actif = false, updated_at = now()
  WHERE member_id = v_member_id AND installation_id = p_installation_id;

  RETURN FOUND;
END;
$$;

ALTER FUNCTION public.register_push_device(text, text, text) OWNER TO postgres;
ALTER FUNCTION public.disable_push_device(text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.register_push_device(text, text, text) FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.disable_push_device(text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.register_push_device(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.disable_push_device(text) TO authenticated;

COMMIT;

