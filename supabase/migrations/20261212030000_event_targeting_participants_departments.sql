-- Ciblage des événements par département et par membre.
CREATE TABLE IF NOT EXISTS public.evenement_departements (
  evenement_id uuid NOT NULL REFERENCES public.evenements(id) ON DELETE CASCADE,
  department_id smallint NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (evenement_id, department_id)
);
CREATE TABLE IF NOT EXISTS public.evenement_participants (
  evenement_id uuid NOT NULL REFERENCES public.evenements(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (evenement_id, member_id)
);
CREATE INDEX IF NOT EXISTS evenement_departements_department_idx ON public.evenement_departements(department_id, evenement_id);
CREATE INDEX IF NOT EXISTS evenement_participants_member_idx ON public.evenement_participants(member_id, evenement_id);
ALTER TABLE public.evenement_departements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evenement_participants ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS evenement_departements_lecture ON public.evenement_departements;
CREATE POLICY evenement_departements_lecture ON public.evenement_departements FOR SELECT TO authenticated USING (public.is_active_member());
DROP POLICY IF EXISTS evenement_participants_lecture ON public.evenement_participants;
CREATE POLICY evenement_participants_lecture ON public.evenement_participants FOR SELECT TO authenticated USING (public.is_active_member());
GRANT SELECT ON public.evenement_departements, public.evenement_participants TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.evenement_departements, public.evenement_participants FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.sion_notify_new_event()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_member_id uuid; v_message text;
BEGIN
  IF current_setting('sion.skip_event_push', true) = '1' THEN RETURN NEW; END IF;
  v_message := 'Nouvel événement : ' || COALESCE(NULLIF(NEW.titre, ''), 'Événement');
  IF NEW.date_debut IS NOT NULL THEN v_message := v_message || ' - ' || to_char(NEW.date_debut, 'DD/MM/YYYY'); END IF;
  IF NEW.heure_debut IS NOT NULL THEN v_message := v_message || ' à ' || NEW.heure_debut::text; END IF;
  FOR v_member_id IN
    SELECT DISTINCT m.id FROM public.members m
    WHERE m.statut='membre' AND m.compte_actif IS TRUE
      AND (
        (NOT EXISTS (SELECT 1 FROM public.evenement_departements ed WHERE ed.evenement_id=NEW.id)
         AND NOT EXISTS (SELECT 1 FROM public.evenement_participants ep WHERE ep.evenement_id=NEW.id))
        OR EXISTS (SELECT 1 FROM public.evenement_participants ep WHERE ep.evenement_id=NEW.id AND ep.member_id=m.id)
        OR EXISTS (SELECT 1 FROM public.member_departments md JOIN public.evenement_departements ed ON ed.department_id=md.department_id
                   WHERE ed.evenement_id=NEW.id AND md.member_id=m.id)
      )
  LOOP
    PERFORM public.sion_enqueue_push(v_member_id,'Nouvel événement SION',v_message);
  END LOOP;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RAISE WARNING 'SION FCM : notification nouvel événement : %',SQLERRM; RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.sion_notify_event_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_member_id uuid; v_title text; v_message text; v_actor uuid;
BEGIN
  IF current_setting('sion.skip_event_push', true) = '1' THEN RETURN NEW; END IF;
  IF NEW.titre IS NOT DISTINCT FROM OLD.titre AND NEW.description IS NOT DISTINCT FROM OLD.description
     AND NEW.date_debut IS NOT DISTINCT FROM OLD.date_debut AND NEW.date_fin IS NOT DISTINCT FROM OLD.date_fin
     AND NEW.heure_debut IS NOT DISTINCT FROM OLD.heure_debut AND NEW.lieu IS NOT DISTINCT FROM OLD.lieu
     AND NEW.infos IS NOT DISTINCT FROM OLD.infos AND NEW.statut IS NOT DISTINCT FROM OLD.statut THEN RETURN NEW; END IF;
  v_actor:=public.current_member_id();
  IF NEW.statut='annule' AND OLD.statut IS DISTINCT FROM NEW.statut THEN
    v_title:='Événement annulé'; v_message:='L’événement « '||left(NEW.titre,180)||' » a été annulé.';
  ELSIF NEW.statut='reporte' OR NEW.date_debut IS DISTINCT FROM OLD.date_debut OR NEW.date_fin IS DISTINCT FROM OLD.date_fin THEN
    v_title:='Événement reporté ou reprogrammé';
    v_message:='Les dates de « '||left(NEW.titre,180)||' » ont été modifiées : '||to_char(NEW.date_debut,'DD/MM/YYYY')
      ||CASE WHEN NEW.date_fin IS NOT NULL AND NEW.date_fin>NEW.date_debut THEN ' au '||to_char(NEW.date_fin,'DD/MM/YYYY') ELSE '' END||'.';
  ELSE v_title:='Événement modifié'; v_message:='Les informations de « '||left(NEW.titre,180)||' » ont été mises à jour.';
  END IF;
  FOR v_member_id IN
    SELECT DISTINCT m.id FROM public.members m
    WHERE m.statut='membre' AND m.compte_actif IS TRUE AND m.id IS DISTINCT FROM v_actor
      AND (
        (NOT EXISTS (SELECT 1 FROM public.evenement_departements ed WHERE ed.evenement_id=NEW.id)
         AND NOT EXISTS (SELECT 1 FROM public.evenement_participants ep WHERE ep.evenement_id=NEW.id))
        OR EXISTS (SELECT 1 FROM public.evenement_participants ep WHERE ep.evenement_id=NEW.id AND ep.member_id=m.id)
        OR EXISTS (SELECT 1 FROM public.member_departments md JOIN public.evenement_departements ed ON ed.department_id=md.department_id
                   WHERE ed.evenement_id=NEW.id AND md.member_id=m.id)
      )
  LOOP PERFORM public.sion_enqueue_push(v_member_id,v_title,left(v_message,500)); END LOOP;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RAISE WARNING 'SION : notification de modification d’événement : %',SQLERRM; RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enregistrer_evenement(
  p_event_id uuid,p_titre text,p_description text,p_date_debut date,p_date_fin date,p_heure_debut time,
  p_lieu text,p_infos text,p_statut text,p_department_ids smallint[],p_member_ids uuid[]
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_event_id uuid; v_actor uuid; v_title text; v_message text; v_member_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_permission('gerer_evenements') THEN
    RAISE EXCEPTION 'Vous n’êtes pas autorisé à gérer les événements.' USING ERRCODE='42501';
  END IF;
  IF NULLIF(btrim(p_titre),'') IS NULL OR p_date_debut IS NULL THEN RAISE EXCEPTION 'Le titre et la date de début sont obligatoires.'; END IF;
  IF p_date_fin IS NOT NULL AND p_date_fin<p_date_debut THEN RAISE EXCEPTION 'La date de fin ne peut pas précéder la date de début.'; END IF;
  IF COALESCE(p_statut,'programme') NOT IN ('programme','annule','termine','reporte') THEN RAISE EXCEPTION 'Statut d’événement invalide.'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(COALESCE(p_department_ids,ARRAY[]::smallint[])) x(id)
             WHERE NOT EXISTS (SELECT 1 FROM public.departments d WHERE d.id=x.id)) THEN
    RAISE EXCEPTION 'Un département sélectionné est invalide.';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(COALESCE(p_member_ids,ARRAY[]::uuid[])) x(id)
             WHERE NOT EXISTS (SELECT 1 FROM public.members m WHERE m.id=x.id AND m.statut='membre' AND m.compte_actif IS TRUE
                               AND m.mdp_temporaire IS FALSE AND m.user_id IS NOT NULL)) THEN
    RAISE EXCEPTION 'Un participant sélectionné est invalide ou inactif.';
  END IF;
  v_actor:=public.current_member_id();
  PERFORM set_config('sion.skip_event_push','1',true);
  IF p_event_id IS NULL THEN
    INSERT INTO public.evenements(titre,description,date_debut,date_fin,heure_debut,lieu,infos,statut,cree_par)
    VALUES (btrim(p_titre),NULLIF(btrim(COALESCE(p_description,'')),''),p_date_debut,p_date_fin,p_heure_debut,
      NULLIF(btrim(COALESCE(p_lieu,'')),''),NULLIF(btrim(COALESCE(p_infos,'')),''),COALESCE(p_statut,'programme'),v_actor)
    RETURNING id INTO v_event_id;
  ELSE
    UPDATE public.evenements SET titre=btrim(p_titre),description=NULLIF(btrim(COALESCE(p_description,'')),''),
      date_debut=p_date_debut,date_fin=p_date_fin,heure_debut=p_heure_debut,lieu=NULLIF(btrim(COALESCE(p_lieu,'')),''),
      infos=NULLIF(btrim(COALESCE(p_infos,'')),''),statut=COALESCE(p_statut,'programme')
    WHERE id=p_event_id RETURNING id INTO v_event_id;
    IF v_event_id IS NULL THEN RAISE EXCEPTION 'Événement introuvable.'; END IF;
  END IF;
  DELETE FROM public.evenement_departements WHERE evenement_id=v_event_id;
  DELETE FROM public.evenement_participants WHERE evenement_id=v_event_id;
  INSERT INTO public.evenement_departements(evenement_id,department_id)
    SELECT v_event_id,x.id FROM (SELECT DISTINCT unnest(COALESCE(p_department_ids,ARRAY[]::smallint[])) id) x;
  INSERT INTO public.evenement_participants(evenement_id,member_id)
    SELECT v_event_id,x.id FROM (SELECT DISTINCT unnest(COALESCE(p_member_ids,ARRAY[]::uuid[])) id) x;
  IF p_event_id IS NULL THEN
    v_title:='Nouvel événement SION';
    v_message:='Nouvel événement : '||btrim(p_titre)||' - '||to_char(p_date_debut,'DD/MM/YYYY')
      ||CASE WHEN p_heure_debut IS NOT NULL THEN ' à '||to_char(p_heure_debut,'HH24:MI') ELSE '' END;
  ELSIF p_statut='annule' THEN
    v_title:='Événement annulé'; v_message:='L’événement « '||left(p_titre,180)||' » a été annulé.';
  ELSIF p_statut='reporte' THEN
    v_title:='Événement reporté ou reprogrammé';
    v_message:='Les dates de « '||left(p_titre,180)||' » ont été modifiées : '||to_char(p_date_debut,'DD/MM/YYYY')
      ||CASE WHEN p_date_fin IS NOT NULL AND p_date_fin>p_date_debut THEN ' au '||to_char(p_date_fin,'DD/MM/YYYY') ELSE '' END||'.';
  ELSE v_title:='Événement modifié'; v_message:='Les informations de « '||left(p_titre,180)||' » ont été mises à jour.';
  END IF;
  FOR v_member_id IN
    SELECT DISTINCT m.id FROM public.members m
    WHERE m.statut='membre' AND m.compte_actif IS TRUE AND (p_event_id IS NULL OR m.id IS DISTINCT FROM v_actor)
      AND (
        (NOT EXISTS (SELECT 1 FROM public.evenement_departements ed WHERE ed.evenement_id=v_event_id)
         AND NOT EXISTS (SELECT 1 FROM public.evenement_participants ep WHERE ep.evenement_id=v_event_id))
        OR EXISTS (SELECT 1 FROM public.evenement_participants ep WHERE ep.evenement_id=v_event_id AND ep.member_id=m.id)
        OR EXISTS (SELECT 1 FROM public.member_departments md JOIN public.evenement_departements ed ON ed.department_id=md.department_id
                   WHERE ed.evenement_id=v_event_id AND md.member_id=m.id)
      )
  LOOP PERFORM public.sion_enqueue_push(v_member_id,v_title,left(v_message,500)); END LOOP;
  RETURN v_event_id;
END;
$function$;
REVOKE ALL ON FUNCTION public.enregistrer_evenement(uuid,text,text,date,date,time,text,text,text,smallint[],uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.enregistrer_evenement(uuid,text,text,date,date,time,text,text,text,smallint[],uuid[]) TO authenticated;

CREATE OR REPLACE FUNCTION private.send_event_reminders(p_run_date date,p_slot text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE r record; v_reminder_type text; v_title text; v_body text; v_count integer:=0;
BEGIN
  IF p_run_date IS NULL OR p_slot NOT IN ('morning','evening') THEN RAISE EXCEPTION 'Paramètres de rappel d''événement invalides.'; END IF;
  IF p_slot='morning' THEN
    IF extract(isodow FROM p_run_date)=2 THEN v_reminder_type:='weekly_tuesday';
    ELSIF extract(isodow FROM p_run_date)=5 THEN v_reminder_type:='weekly_friday'; ELSE RETURN 0; END IF;
    v_title:='Rappel des événements à venir';
  ELSE v_reminder_type:='day_before'; v_title:='Rappel : événement demain'; END IF;
  FOR r IN
    SELECT e.id AS event_id,e.titre,e.date_debut,e.date_fin,e.heure_debut,e.lieu,m.id AS member_id
    FROM public.evenements e
    JOIN public.members m ON m.statut='membre' AND m.compte_actif IS TRUE
    JOIN (SELECT DISTINCT d.member_id FROM public.member_push_devices d WHERE d.actif IS TRUE) enabled_devices ON enabled_devices.member_id=m.id
    WHERE e.statut IN ('programme','reporte')
      AND ((p_slot='morning' AND e.date_debut>p_run_date AND e.date_debut<=p_run_date+7)
        OR (p_slot='evening' AND e.date_debut=p_run_date+1))
      AND (
        (NOT EXISTS (SELECT 1 FROM public.evenement_departements ed WHERE ed.evenement_id=e.id)
         AND NOT EXISTS (SELECT 1 FROM public.evenement_participants ep WHERE ep.evenement_id=e.id))
        OR EXISTS (SELECT 1 FROM public.evenement_participants ep WHERE ep.evenement_id=e.id AND ep.member_id=m.id)
        OR EXISTS (SELECT 1 FROM public.member_departments md JOIN public.evenement_departements ed ON ed.department_id=md.department_id
                   WHERE ed.evenement_id=e.id AND md.member_id=m.id)
      )
    ORDER BY e.date_debut,e.heure_debut NULLS LAST,e.titre,m.id
  LOOP
    v_body:=CASE WHEN v_reminder_type='day_before' THEN 'Demain : '||COALESCE(NULLIF(btrim(r.titre),''),'Événement')
      ELSE COALESCE(NULLIF(btrim(r.titre),''),'Événement à venir') END;
    v_body:=v_body||' — '||to_char(r.date_debut,'DD/MM/YYYY');
    IF r.date_fin IS NOT NULL AND r.date_fin>r.date_debut THEN v_body:=v_body||' au '||to_char(r.date_fin,'DD/MM/YYYY'); END IF;
    IF r.heure_debut IS NOT NULL THEN v_body:=v_body||' à '||to_char(r.heure_debut,'HH24:MI'); END IF;
    IF NULLIF(btrim(r.lieu),'') IS NOT NULL THEN v_body:=v_body||' — '||btrim(r.lieu); END IF;
    INSERT INTO private.event_reminder_deliveries(event_id,member_id,reminder_type,event_date)
      VALUES(r.event_id,r.member_id,v_reminder_type,r.date_debut) ON CONFLICT DO NOTHING;
    IF FOUND THEN PERFORM public.sion_enqueue_push(r.member_id,v_title,left(v_body,500)); v_count:=v_count+1; END IF;
  END LOOP;
  RETURN v_count;
END;
$function$;
