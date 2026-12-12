-- Programme preparation notices are for assigned Leads only.
CREATE OR REPLACE FUNCTION public.creer_programme_collaboratif_musique(
  p_date date,p_heure time without time zone,p_type_programme text,p_participants jsonb
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
  v_programme_id uuid;v_actor_id uuid;v_item jsonb;v_member_id uuid;v_role text;
  v_type_lead text;v_signatures text[]:=ARRAY[]::text[];v_signature text;
  v_count_leads integer:=0;v_recipient_id uuid;v_titre text;
BEGIN
  IF NOT private.is_music_member() THEN RAISE EXCEPTION 'Seuls les membres actifs du Groupe musical peuvent créer un programme.'; END IF;
  IF p_date IS NULL OR p_heure IS NULL THEN RAISE EXCEPTION 'La date et l’heure sont obligatoires.'; END IF;
  IF p_type_programme IS NULL OR p_type_programme NOT IN ('culte','repetition') THEN RAISE EXCEPTION 'Type de programme invalide.'; END IF;
  IF jsonb_typeof(p_participants) IS DISTINCT FROM 'array' OR jsonb_array_length(p_participants)=0 THEN RAISE EXCEPTION 'Ajoutez au moins un Lead.'; END IF;
  v_actor_id:=public.current_member_id();
  v_titre:=CASE WHEN p_type_programme='culte' THEN 'Culte' ELSE 'Répétition' END;
  PERFORM set_config('sion.music_suppress_notifications','on',true);
  INSERT INTO public.music_programmes(date_programme,heure_debut,type_programme,statut,titre,valide_par,valide_le,repertoire_statut)
  VALUES(p_date,p_heure,p_type_programme,'valide',v_titre,v_actor_id,now(),'a_preparer') RETURNING id INTO v_programme_id;
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_participants) LOOP
    v_member_id:=NULLIF(v_item->>'member_id','')::uuid;
    v_role:=NULLIF(v_item->>'role','');
    v_type_lead:=NULLIF(v_item->>'type_lead','');
    IF v_member_id IS NULL THEN RAISE EXCEPTION 'Un participant n’a pas été sélectionné.'; END IF;
    IF v_role='lead' THEN
      IF v_type_lead IS NULL OR NOT EXISTS(SELECT 1 FROM public.music_reference_items ri WHERE ri.category='moment' AND ri.code=v_type_lead AND ri.actif)
      THEN RAISE EXCEPTION 'Chaque Lead doit avoir un moment actif attribué.'; END IF;
      v_count_leads:=v_count_leads+1;
    ELSE
      IF v_type_lead IS NOT NULL THEN RAISE EXCEPTION 'Un moment ne peut être attribué qu’à un Lead.'; END IF;
      IF NOT EXISTS(SELECT 1 FROM public.music_reference_items ri WHERE ri.category='instrument' AND ri.code=v_role AND ri.actif)
      THEN RAISE EXCEPTION 'Instrument ou rôle musical invalide.'; END IF;
    END IF;
    v_signature:=v_member_id::text||'|'||v_role||'|'||COALESCE(v_type_lead,'');
    IF v_signature=ANY(v_signatures) THEN RAISE EXCEPTION 'Une affectation identique est en double.'; END IF;
    v_signatures:=array_append(v_signatures,v_signature);
    IF NOT EXISTS(SELECT 1 FROM public.members m JOIN public.member_departments md ON md.member_id=m.id
      WHERE m.id=v_member_id AND m.statut='membre' AND m.compte_actif IS TRUE AND md.department_id=1)
    THEN RAISE EXCEPTION 'Tous les participants doivent appartenir au Groupe musical.'; END IF;
    INSERT INTO public.music_programme_participants(programme_id,member_id,role,type_lead)
    VALUES(v_programme_id,v_member_id,v_role,v_type_lead);
  END LOOP;
  IF v_count_leads=0 THEN RAISE EXCEPTION 'Affectez au moins un Lead au programme.'; END IF;
  PERFORM set_config('sion.music_suppress_notifications','off',true);
  FOR v_recipient_id IN
    SELECT DISTINCT m.id
    FROM public.music_programme_participants pp
    JOIN public.members m ON m.id=pp.member_id
    WHERE pp.programme_id=v_programme_id AND pp.role='lead'
      AND m.statut='membre' AND m.compte_actif IS TRUE AND m.id<>v_actor_id
  LOOP
    PERFORM private.emit_music_notification(v_recipient_id,v_actor_id,v_programme_id,
      'music_programmes',v_programme_id::text,'programme_created','Nouveau programme musical',
      v_titre||' · '||to_char(p_date,'DD/MM/YYYY')||' à '||to_char(p_heure,'HH24:MI')||'. Les Leads peuvent préparer leur répertoire.',
      'programme:'||v_programme_id::text||':created');
  END LOOP;
  RETURN v_programme_id;
END;
$function$;

-- Disable every registered device as soon as its member account is deactivated.
CREATE OR REPLACE FUNCTION private.disable_push_devices_for_inactive_member()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
  IF NEW.compte_actif IS NOT TRUE OR NEW.statut IS DISTINCT FROM 'membre' THEN
    UPDATE public.member_push_devices SET actif=false,updated_at=now()
    WHERE member_id=NEW.id AND actif IS TRUE;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.disable_push_devices_for_inactive_member() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS trg_members_disable_push_devices ON public.members;
CREATE TRIGGER trg_members_disable_push_devices
AFTER UPDATE OF statut,compte_actif ON public.members
FOR EACH ROW
WHEN (OLD.statut IS DISTINCT FROM NEW.statut OR OLD.compte_actif IS DISTINCT FROM NEW.compte_actif)
EXECUTE FUNCTION private.disable_push_devices_for_inactive_member();

-- A Pastor who is personally assigned as a Lead may mark only their own notification as read.
DROP POLICY IF EXISTS music_notifications_mark_read ON public.music_notifications;
CREATE POLICY music_notifications_mark_read
ON public.music_notifications FOR UPDATE TO authenticated
USING (public.session_ok() AND recipient_id=public.current_member_id())
WITH CHECK (public.session_ok() AND recipient_id=public.current_member_id() AND read_at IS NOT NULL);
