-- Event calendars and their targeting lists follow the selected audience.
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
     );
$function$;

REVOKE ALL ON FUNCTION private.peut_voir_evenement(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.peut_voir_evenement(uuid) TO authenticated;

DROP POLICY IF EXISTS evenements_lecture ON public.evenements;
CREATE POLICY evenements_lecture ON public.evenements
  FOR SELECT TO authenticated USING (private.peut_voir_evenement(id));

DROP POLICY IF EXISTS evenement_departements_lecture ON public.evenement_departements;
CREATE POLICY evenement_departements_lecture ON public.evenement_departements
  FOR SELECT TO authenticated USING (private.peut_voir_evenement(evenement_id));

DROP POLICY IF EXISTS evenement_participants_lecture ON public.evenement_participants;
CREATE POLICY evenement_participants_lecture ON public.evenement_participants
  FOR SELECT TO authenticated USING (private.peut_voir_evenement(evenement_id));
