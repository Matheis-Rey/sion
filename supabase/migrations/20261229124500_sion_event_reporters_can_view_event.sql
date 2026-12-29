CREATE OR REPLACE FUNCTION private.peut_voir_evenement(p_evenement_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT public.is_active_member()
     AND (
       public.is_pastor()
       OR public.has_permission('gerer_evenements')
       OR (
         NOT EXISTS (SELECT 1 FROM public.evenement_departements ed WHERE ed.evenement_id=p_evenement_id)
         AND NOT EXISTS (SELECT 1 FROM public.evenement_participants ep WHERE ep.evenement_id=p_evenement_id)
       )
       OR EXISTS (
         SELECT 1 FROM public.evenement_participants ep
         WHERE ep.evenement_id=p_evenement_id AND ep.member_id=public.current_member_id()
       )
       OR EXISTS (
         SELECT 1 FROM public.evenement_departements ed
         JOIN public.member_departments md ON md.department_id=ed.department_id
         WHERE ed.evenement_id=p_evenement_id AND md.member_id=public.current_member_id()
       )
       OR EXISTS (
         SELECT 1 FROM public.evenement_rapporteurs er
         WHERE er.evenement_id=p_evenement_id AND er.member_id=public.current_member_id()
       )
     );
$function$;

REVOKE ALL ON FUNCTION private.peut_voir_evenement(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.peut_voir_evenement(uuid) TO authenticated;