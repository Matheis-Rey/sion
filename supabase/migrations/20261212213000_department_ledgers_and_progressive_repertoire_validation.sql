-- SION: caisses autonomes par département et validation musicale progressive.
-- La caisse centrale de l'Église reste distincte des livres des départements.
-- Le département Comptabilité possède lui aussi son propre livre départemental.

INSERT INTO public.accounting_accounts
  (code, name, account_type, scope, department_id, opening_balance, opening_balance_date, active)
SELECT
  'DEP-' || d.code,
  'Caisse départementale — ' || d.nom,
  'cash',
  'department',
  d.id,
  0,
  current_date,
  true
FROM public.departments d
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name,
    account_type = EXCLUDED.account_type,
    scope = 'department',
    department_id = EXCLUDED.department_id,
    active = true;

-- Chaque Lead peut valider les moments qui lui sont attribués.
-- Le responsable musical actif peut valider tous les moments.
-- La finalisation globale est effectuée par valider_moment_repertoire_musique
-- lorsque tous les moments attribués aux Leads sont validés.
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
    SELECT 1
    FROM public.department_leaders dl
    WHERE dl.member_id = v_actor_id
      AND dl.department_id = 1
      AND dl.statut = 'actif'
  ) INTO v_is_manager;

  FOR v_moment IN
    SELECT DISTINCT pp.type_lead
    FROM public.music_programme_participants pp
    WHERE pp.programme_id = p_programme_id
      AND pp.role = 'lead'
      AND pp.type_lead IS NOT NULL
      AND (v_is_manager OR pp.member_id = v_actor_id)
    ORDER BY pp.type_lead
  LOOP
    PERFORM public.valider_moment_repertoire_musique(p_programme_id, v_moment);
    v_validations := v_validations + 1;
  END LOOP;

  IF v_validations = 0 THEN
    RAISE EXCEPTION 'Aucun moment de répertoire ne vous est attribué pour ce programme.';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.valider_repertoire_musique(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.valider_repertoire_musique(uuid) TO authenticated;
