-- Défense en profondeur : les RPC de délégation utilisent l'identité appelante et les politiques RLS.
DROP POLICY IF EXISTS music_repertoire_delegates_select ON public.music_repertoire_delegates;
DROP POLICY IF EXISTS music_repertoire_delegates_insert ON public.music_repertoire_delegates;
DROP POLICY IF EXISTS music_repertoire_delegates_update ON public.music_repertoire_delegates;
CREATE POLICY music_repertoire_delegates_select
  ON public.music_repertoire_delegates FOR SELECT TO authenticated
  USING (member_id=public.current_member_id() OR private.is_music_manager());
CREATE POLICY music_repertoire_delegates_insert
  ON public.music_repertoire_delegates FOR INSERT TO authenticated
  WITH CHECK (private.is_music_manager());
CREATE POLICY music_repertoire_delegates_update
  ON public.music_repertoire_delegates FOR UPDATE TO authenticated
  USING (private.is_music_manager())
  WITH CHECK (private.is_music_manager());
GRANT SELECT, INSERT, UPDATE ON public.music_repertoire_delegates TO authenticated;

CREATE OR REPLACE FUNCTION public.est_delegue_repertoire_musique()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO ''
AS $function$
  SELECT public.current_member_id() IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.music_repertoire_delegates d
      WHERE d.member_id=public.current_member_id() AND d.revoked_at IS NULL)
    AND private.is_music_member();
$function$;

CREATE OR REPLACE FUNCTION public.lister_delegations_repertoire_musique()
RETURNS TABLE(member_id uuid, member_name text, granted_by uuid, granted_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path TO ''
AS $function$
BEGIN
  IF NOT private.is_music_manager() THEN
    RAISE EXCEPTION 'Seule la responsable active du Groupe musical peut gérer ces autorisations.';
  END IF;
  RETURN QUERY
    SELECT d.member_id, concat_ws(' ',m.prenom,m.nom)::text, d.granted_by, d.granted_at
    FROM public.music_repertoire_delegates d
    JOIN public.members m ON m.id=d.member_id
    WHERE d.revoked_at IS NULL
    ORDER BY m.nom,m.prenom;
END;
$function$;

CREATE OR REPLACE FUNCTION public.accorder_delegation_repertoire_musique(p_member_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path TO ''
AS $function$
DECLARE v_actor uuid := public.current_member_id();
BEGIN
  IF v_actor IS NULL OR NOT private.is_music_manager() THEN
    RAISE EXCEPTION 'Seule la responsable active du Groupe musical peut accorder une autorisation.';
  END IF;
  IF p_member_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.members m JOIN public.member_departments md ON md.member_id=m.id
    WHERE m.id=p_member_id AND m.statut='membre' AND m.compte_actif IS TRUE AND md.department_id=1
  ) THEN RAISE EXCEPTION 'Choisissez un membre actif du Groupe musical.'; END IF;
  INSERT INTO public.music_repertoire_delegates(member_id,granted_by,granted_at,revoked_by,revoked_at)
  VALUES(p_member_id,v_actor,now(),NULL,NULL)
  ON CONFLICT(member_id) DO UPDATE SET granted_by=EXCLUDED.granted_by,
    granted_at=now(),revoked_by=NULL,revoked_at=NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.retirer_delegation_repertoire_musique(p_member_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path TO ''
AS $function$
BEGIN
  IF NOT private.is_music_manager() THEN
    RAISE EXCEPTION 'Seule la responsable active du Groupe musical peut retirer une autorisation.';
  END IF;
  UPDATE public.music_repertoire_delegates
  SET revoked_by=public.current_member_id(),revoked_at=now()
  WHERE member_id=p_member_id AND revoked_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cette autorisation est déjà retirée ou introuvable.'; END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.est_delegue_repertoire_musique() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.lister_delegations_repertoire_musique() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.accorder_delegation_repertoire_musique(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.retirer_delegation_repertoire_musique(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.est_delegue_repertoire_musique() TO authenticated;
GRANT EXECUTE ON FUNCTION public.lister_delegations_repertoire_musique() TO authenticated;
GRANT EXECUTE ON FUNCTION public.accorder_delegation_repertoire_musique(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.retirer_delegation_repertoire_musique(uuid) TO authenticated;
