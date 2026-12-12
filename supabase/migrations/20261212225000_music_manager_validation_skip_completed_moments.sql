-- Skip already validated moments so a manager can finish only the remaining moments
-- without attempting a second validation after the programme has been finalized.
CREATE OR REPLACE FUNCTION public.valider_repertoire_musique(p_programme_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor_id uuid;
  v_is_manager boolean;
  v_moment text;
  v_validations integer := 0;
BEGIN
  v_actor_id := public.current_member_id();
  IF v_actor_id IS NULL OR NOT public.peut_preparer_repertoire_musique(p_programme_id) THEN
    RAISE EXCEPTION 'Seul un Lead du programme ou le responsable musical peut valider ce répertoire.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.department_leaders dl
    WHERE dl.member_id = v_actor_id AND dl.department_id = 1 AND dl.statut = 'actif'
  ) INTO v_is_manager;

  IF NOT EXISTS (
    SELECT 1 FROM public.music_programme_participants pp
    WHERE pp.programme_id = p_programme_id AND pp.role = 'lead'
  ) THEN
    RAISE EXCEPTION 'Ce programme ne comporte aucun moment de Lead.';
  END IF;

  FOR v_moment IN
    SELECT DISTINCT pp.type_lead
    FROM public.music_programme_participants pp
    WHERE pp.programme_id = p_programme_id
      AND pp.role = 'lead'
      AND pp.type_lead IS NOT NULL
      AND (v_is_manager OR pp.member_id = v_actor_id)
      AND NOT EXISTS (
        SELECT 1 FROM public.music_repertoire_moment_validations rv
        WHERE rv.programme_id = p_programme_id AND rv.type_moment = pp.type_lead
      )
    ORDER BY pp.type_lead
  LOOP
    PERFORM public.valider_moment_repertoire_musique(p_programme_id, v_moment);
    v_validations := v_validations + 1;
  END LOOP;

  IF v_validations = 0 AND NOT v_is_manager AND NOT EXISTS (
    SELECT 1 FROM public.music_programme_participants pp
    WHERE pp.programme_id = p_programme_id AND pp.member_id = v_actor_id AND pp.role = 'lead'
  ) THEN
    RAISE EXCEPTION 'Aucun moment de répertoire ne vous est attribué pour ce programme.';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.valider_repertoire_musique(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.valider_repertoire_musique(uuid) TO authenticated;
