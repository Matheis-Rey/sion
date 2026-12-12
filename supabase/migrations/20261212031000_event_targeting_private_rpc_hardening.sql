-- Keep the privileged event-save implementation outside the exposed Data API schema.
ALTER FUNCTION public.enregistrer_evenement(uuid,text,text,date,date,time,text,text,text,smallint[],uuid[]) SET SCHEMA private;
GRANT USAGE ON SCHEMA private TO authenticated;
REVOKE ALL ON FUNCTION private.enregistrer_evenement(uuid,text,text,date,date,time,text,text,text,smallint[],uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.enregistrer_evenement(uuid,text,text,date,date,time,text,text,text,smallint[],uuid[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.enregistrer_evenement(
  p_event_id uuid,p_titre text,p_description text,p_date_debut date,p_date_fin date,p_heure_debut time,
  p_lieu text,p_infos text,p_statut text,p_department_ids smallint[],p_member_ids uuid[]
)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path TO ''
AS $function$
  SELECT private.enregistrer_evenement(
    p_event_id,p_titre,p_description,p_date_debut,p_date_fin,p_heure_debut,p_lieu,p_infos,p_statut,p_department_ids,p_member_ids
  );
$function$;
REVOKE ALL ON FUNCTION public.enregistrer_evenement(uuid,text,text,date,date,time,text,text,text,smallint[],uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enregistrer_evenement(uuid,text,text,date,date,time,text,text,text,smallint[],uuid[]) TO authenticated;
