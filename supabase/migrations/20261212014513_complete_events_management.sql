ALTER TABLE public.evenements ADD COLUMN IF NOT EXISTS date_fin date, ADD COLUMN IF NOT EXISTS statut text NOT NULL DEFAULT 'programme';
DO $constraints$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.evenements'::regclass AND conname='evenements_statut_check') THEN ALTER TABLE public.evenements ADD CONSTRAINT evenements_statut_check CHECK (statut IN ('programme','annule','termine','reporte')); END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.evenements'::regclass AND conname='evenements_dates_check') THEN ALTER TABLE public.evenements ADD CONSTRAINT evenements_dates_check CHECK (date_fin IS NULL OR date_fin >= date_debut); END IF;
END; $constraints$;
CREATE INDEX IF NOT EXISTS evenements_statut_date_idx ON public.evenements (statut,date_debut,date_fin);
CREATE OR REPLACE FUNCTION private.send_event_reminders(p_run_date date,p_slot text) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE r record; v_reminder_type text; v_title text; v_body text; v_count integer:=0;
BEGIN
 IF p_run_date IS NULL OR p_slot NOT IN ('morning','evening') THEN RAISE EXCEPTION 'Paramètres de rappel d''événement invalides.'; END IF;
 IF p_slot='morning' THEN
  IF extract(isodow FROM p_run_date)=2 THEN v_reminder_type:='weekly_tuesday'; ELSIF extract(isodow FROM p_run_date)=5 THEN v_reminder_type:='weekly_friday'; ELSE RETURN 0; END IF;
  v_title:='Rappel des événements à venir';
 ELSE v_reminder_type:='day_before'; v_title:='Rappel : événement demain'; END IF;
 FOR r IN
  SELECT e.id AS event_id,e.titre,e.date_debut,e.date_fin,e.heure_debut,e.lieu,m.id AS member_id
  FROM public.evenements e JOIN public.members m ON m.statut='membre' AND m.compte_actif IS TRUE
  JOIN (SELECT DISTINCT d.member_id FROM public.member_push_devices d WHERE d.actif IS TRUE) enabled_devices ON enabled_devices.member_id=m.id
  WHERE e.statut IN ('programme','reporte') AND (
   (p_slot='morning' AND e.date_debut>p_run_date AND e.date_debut<=p_run_date+7)
   OR (p_slot='evening' AND e.date_debut=p_run_date+1))
  ORDER BY e.date_debut,e.heure_debut NULLS LAST,e.titre,m.id
 LOOP
  v_body:=CASE WHEN v_reminder_type='day_before' THEN 'Demain : '||COALESCE(NULLIF(btrim(r.titre),''),'Événement') ELSE COALESCE(NULLIF(btrim(r.titre),''),'Événement à venir') END;
  v_body:=v_body||' — '||to_char(r.date_debut,'DD/MM/YYYY');
  IF r.date_fin IS NOT NULL AND r.date_fin>r.date_debut THEN v_body:=v_body||' au '||to_char(r.date_fin,'DD/MM/YYYY'); END IF;
  IF r.heure_debut IS NOT NULL THEN v_body:=v_body||' à '||to_char(r.heure_debut,'HH24:MI'); END IF;
  IF NULLIF(btrim(r.lieu),'') IS NOT NULL THEN v_body:=v_body||' — '||btrim(r.lieu); END IF;
  INSERT INTO private.event_reminder_deliveries(event_id,member_id,reminder_type,event_date) VALUES(r.event_id,r.member_id,v_reminder_type,r.date_debut) ON CONFLICT DO NOTHING;
  IF FOUND THEN PERFORM public.sion_enqueue_push(r.member_id,v_title,left(v_body,500)); v_count:=v_count+1; END IF;
 END LOOP; RETURN v_count;
END; $function$;
REVOKE ALL ON FUNCTION private.send_event_reminders(date,text) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.sion_notify_event_update() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE v_member_id uuid; v_title text; v_message text; v_actor uuid;
BEGIN
 IF NEW.titre IS NOT DISTINCT FROM OLD.titre AND NEW.description IS NOT DISTINCT FROM OLD.description AND NEW.date_debut IS NOT DISTINCT FROM OLD.date_debut AND NEW.date_fin IS NOT DISTINCT FROM OLD.date_fin AND NEW.heure_debut IS NOT DISTINCT FROM OLD.heure_debut AND NEW.lieu IS NOT DISTINCT FROM OLD.lieu AND NEW.infos IS NOT DISTINCT FROM OLD.infos AND NEW.statut IS NOT DISTINCT FROM OLD.statut THEN RETURN NEW; END IF;
 v_actor:=public.current_member_id();
 IF NEW.statut='annule' AND OLD.statut IS DISTINCT FROM NEW.statut THEN v_title:='Événement annulé'; v_message:='L’événement « '||left(NEW.titre,180)||' » a été annulé.';
 ELSIF NEW.statut='reporte' OR NEW.date_debut IS DISTINCT FROM OLD.date_debut OR NEW.date_fin IS DISTINCT FROM OLD.date_fin THEN
  v_title:='Événement reporté ou reprogrammé'; v_message:='Les dates de « '||left(NEW.titre,180)||' » ont été modifiées : '||to_char(NEW.date_debut,'DD/MM/YYYY')||CASE WHEN NEW.date_fin IS NOT NULL AND NEW.date_fin>NEW.date_debut THEN ' au '||to_char(NEW.date_fin,'DD/MM/YYYY') ELSE '' END||'.';
 ELSE v_title:='Événement modifié'; v_message:='Les informations de « '||left(NEW.titre,180)||' » ont été mises à jour.'; END IF;
 FOR v_member_id IN SELECT m.id FROM public.members m WHERE m.statut='membre' AND m.compte_actif IS TRUE AND m.id IS DISTINCT FROM v_actor LOOP
  PERFORM public.sion_enqueue_push(v_member_id,v_title,left(v_message,500));
 END LOOP; RETURN NEW;
EXCEPTION WHEN OTHERS THEN RAISE WARNING 'SION : notification de modification d’événement : %',SQLERRM; RETURN NEW;
END; $function$;
REVOKE ALL ON FUNCTION public.sion_notify_event_update() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS sion_push_event_update ON public.evenements;
CREATE TRIGGER sion_push_event_update AFTER UPDATE OF titre,description,date_debut,date_fin,heure_debut,lieu,infos,statut ON public.evenements FOR EACH ROW EXECUTE FUNCTION public.sion_notify_event_update();