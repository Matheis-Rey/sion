-- Complète les colonnes de catalogue et d'historique avant de créer les RPC.
ALTER TABLE public.music_songs
  ADD COLUMN IF NOT EXISTS lien_externe text;

ALTER TABLE public.music_song_occurrences
  ADD COLUMN IF NOT EXISTS titre_utilise text,
  ADD COLUMN IF NOT EXISTS lien_utilise text;

UPDATE public.music_song_occurrences o
SET titre_utilise = s.titre
FROM public.music_songs s
WHERE s.id = o.song_id AND o.titre_utilise IS NULL;

ALTER TABLE public.music_song_occurrences
  ALTER COLUMN titre_utilise SET NOT NULL;

ALTER TABLE public.music_song_occurrences
  DROP CONSTRAINT IF EXISTS music_song_occurrences_titre_utilise_check;
ALTER TABLE public.music_song_occurrences
  ADD CONSTRAINT music_song_occurrences_titre_utilise_check
  CHECK (char_length(btrim(titre_utilise)) BETWEEN 1 AND 200);

-- Complète les valeurs d'état et les rôles instrumentaux du formulaire collaboratif.
ALTER TABLE public.music_programmes
  DROP CONSTRAINT IF EXISTS music_programmes_repertoire_statut_check;
ALTER TABLE public.music_programmes
  ADD CONSTRAINT music_programmes_repertoire_statut_check
  CHECK (repertoire_statut IN ('a_preparer','en_preparation','valide'));

ALTER TABLE public.music_programme_participants
  DROP CONSTRAINT IF EXISTS music_programme_participants_role_check;
ALTER TABLE public.music_programme_participants
  ADD CONSTRAINT music_programme_participants_role_check
  CHECK (role IN (
    'lead','batteur','bassiste','soliste','guitariste','pianiste','choriste',
    'guitariste_solo','guitariste_rythmique','clavier','percussionniste',
    'violoniste','saxophoniste','trompettiste','autre_instrumentiste',
    'batterie','piano','guitare_solo','guitare_rythmique','basse'
  ));

CREATE OR REPLACE FUNCTION private.emit_music_notification(
  p_recipient_id uuid,p_actor_id uuid,p_programme_id uuid,
  p_source_table text,p_source_id text,p_event_type text,
  p_title text,p_body text,p_dedupe_scope text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_notification_id uuid;
  v_dedupe_key text;
  v_body text;
BEGIN
  IF current_setting('sion.music_suppress_notifications', true) = 'on'
     OR p_recipient_id IS NULL
     OR p_recipient_id = p_actor_id THEN
    RETURN;
  END IF;

  v_body := CASE WHEN p_event_type = 'programme_created'
    THEN left(p_body,390) || ' Les Leads peuvent maintenant préparer le répertoire.'
    ELSE p_body END;

  v_dedupe_key := txid_current()::text || ':' ||
    COALESCE(p_dedupe_scope,p_source_table || ':' || p_source_id) || ':' || p_recipient_id::text;

  INSERT INTO public.music_notifications(
    recipient_id,actor_id,programme_id,source_table,source_id,
    event_type,title,body,dedupe_key,payload
  )
  VALUES(
    p_recipient_id,p_actor_id,p_programme_id,p_source_table,p_source_id,
    p_event_type,left(p_title,120),left(v_body,500),v_dedupe_key,
    jsonb_build_object('module','musique','event_type',p_event_type,
      'programme_id',p_programme_id,'source_id',p_source_id)
  )
  ON CONFLICT(recipient_id,dedupe_key) DO NOTHING
  RETURNING id INTO v_notification_id;

  IF v_notification_id IS NOT NULL THEN
    PERFORM public.sion_enqueue_push(p_recipient_id,left(p_title,120),left(v_body,500));
  END IF;
END;
$function$;

-- SION : fiabilisation du workflow collaboratif du répertoire musical.
-- Une seule notification à la création du programme et une seule à la validation du répertoire.
-- Chaque occurrence conserve son titre, son lien, sa tonalité et son Lead dans l'historique.

ALTER TABLE public.music_songs DROP CONSTRAINT IF EXISTS music_songs_lien_externe_check;
ALTER TABLE public.music_songs ADD CONSTRAINT music_songs_lien_externe_check
CHECK (lien_externe IS NULL OR (
  char_length(lien_externe) <= 1000
  AND left(lower(lien_externe), 8) = 'https://'
  AND lower(split_part(split_part(lien_externe, '://', 2), '/', 1)) IN (
    'youtube.com','www.youtube.com','m.youtube.com','youtu.be',
    'tiktok.com','www.tiktok.com','facebook.com','www.facebook.com','m.facebook.com','fb.watch'
  )
));

ALTER TABLE public.music_song_occurrences DROP CONSTRAINT IF EXISTS music_song_occurrences_lien_utilise_check;
ALTER TABLE public.music_song_occurrences ADD CONSTRAINT music_song_occurrences_lien_utilise_check
CHECK (lien_utilise IS NULL OR (
  char_length(lien_utilise) <= 1000
  AND left(lower(lien_utilise), 8) = 'https://'
  AND lower(split_part(split_part(lien_utilise, '://', 2), '/', 1)) IN (
    'youtube.com','www.youtube.com','m.youtube.com','youtu.be',
    'tiktok.com','www.tiktok.com','facebook.com','www.facebook.com','m.facebook.com','fb.watch'
  )
));

CREATE OR REPLACE FUNCTION public.creer_programme_collaboratif_musique(
  p_date date,p_heure time without time zone,p_type_programme text,p_participants jsonb
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
  v_programme_id uuid; v_actor_id uuid; v_item jsonb; v_member_id uuid;
  v_role text; v_type_lead text; v_signatures text[] := ARRAY[]::text[];
  v_signature text; v_count_leads integer := 0; v_recipient_id uuid; v_titre text;
BEGIN
  IF NOT private.is_music_member() THEN RAISE EXCEPTION 'Seuls les membres actifs du Groupe musical peuvent créer un programme.'; END IF;
  IF p_date IS NULL OR p_heure IS NULL THEN RAISE EXCEPTION 'La date et l’heure sont obligatoires.'; END IF;
  IF p_type_programme IS NULL OR p_type_programme NOT IN ('culte','repetition') THEN RAISE EXCEPTION 'Type de programme invalide.'; END IF;
  IF jsonb_typeof(p_participants) IS DISTINCT FROM 'array' OR jsonb_array_length(p_participants)=0 THEN
    RAISE EXCEPTION 'Ajoutez au moins un Lead.';
  END IF;

  v_actor_id := public.current_member_id();
  v_titre := CASE WHEN p_type_programme='culte' THEN 'Culte' ELSE 'Répétition' END;
  PERFORM set_config('sion.music_suppress_notifications','on',true);
  INSERT INTO public.music_programmes(date_programme,heure_debut,type_programme,statut,titre,valide_par,valide_le,repertoire_statut)
  VALUES(p_date,p_heure,p_type_programme,'valide',v_titre,v_actor_id,now(),'a_preparer')
  RETURNING id INTO v_programme_id;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_participants) LOOP
    v_member_id := NULLIF(v_item->>'member_id','')::uuid;
    v_role := NULLIF(v_item->>'role','');
    v_type_lead := NULLIF(v_item->>'type_lead','');
    IF v_member_id IS NULL THEN RAISE EXCEPTION 'Un participant n’a pas été sélectionné.'; END IF;
    IF v_role IS NULL OR v_role NOT IN (
      'lead','batteur','bassiste','soliste','guitariste','pianiste','choriste',
      'guitariste_solo','guitariste_rythmique','clavier','percussionniste',
      'violoniste','saxophoniste','trompettiste','autre_instrumentiste'
    ) THEN RAISE EXCEPTION 'Un rôle musical est invalide.'; END IF;
    IF v_role='lead' THEN
      IF v_type_lead IS NULL OR v_type_lead NOT IN('pre_culte','louange','adoration','sortie') THEN
        RAISE EXCEPTION 'Chaque Lead doit avoir un moment attribué.';
      END IF;
      v_count_leads := v_count_leads+1;
    ELSIF v_type_lead IS NOT NULL THEN RAISE EXCEPTION 'Un moment ne peut être attribué qu’à un Lead.';
    END IF;
    v_signature := v_member_id::text || '|' || v_role || '|' || COALESCE(v_type_lead,'');
    IF v_signature=ANY(v_signatures) THEN RAISE EXCEPTION 'Une affectation identique est en double.'; END IF;
    v_signatures := array_append(v_signatures,v_signature);
    IF NOT EXISTS (
      SELECT 1 FROM public.members m JOIN public.member_departments md ON md.member_id=m.id
      WHERE m.id=v_member_id AND m.statut='membre' AND m.compte_actif IS TRUE AND md.department_id=1
    ) THEN RAISE EXCEPTION 'Tous les participants doivent appartenir au Groupe musical.'; END IF;
    INSERT INTO public.music_programme_participants(programme_id,member_id,role,type_lead)
    VALUES(v_programme_id,v_member_id,v_role,v_type_lead);
  END LOOP;
  IF v_count_leads=0 THEN RAISE EXCEPTION 'Affectez au moins un Lead au programme.'; END IF;
  PERFORM set_config('sion.music_suppress_notifications','off',true);

  FOR v_recipient_id IN
    SELECT DISTINCT m.id FROM public.members m JOIN public.member_departments md ON md.member_id=m.id
    WHERE md.department_id=1 AND m.statut='membre' AND m.compte_actif IS TRUE AND m.id<>v_actor_id
      AND NOT EXISTS(SELECT 1 FROM public.member_functions mf WHERE mf.member_id=m.id AND mf.fonction='Pasteur')
  LOOP
    PERFORM private.emit_music_notification(
      v_recipient_id,v_actor_id,v_programme_id,'music_programmes',v_programme_id::text,
      'programme_created','Nouveau programme musical',
      v_titre || ' · ' || to_char(p_date,'DD/MM/YYYY') || ' à ' || to_char(p_heure,'HH24:MI') || '.',
      'programme:' || v_programme_id::text || ':created'
    );
  END LOOP;
  RETURN v_programme_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.ajouter_chant_programme_musique(
  p_programme_id uuid,p_song_id uuid,p_titre text,p_lien text,p_tonalite text,
  p_mode text,p_type_prestation text,p_participant_id uuid,p_notes text DEFAULT NULL
)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path TO ''
AS $function$
DECLARE v_song_id uuid; v_titre text; v_lien text; v_host text; v_occurrence_id uuid;
BEGIN
  IF NOT public.peut_preparer_repertoire_musique(p_programme_id) THEN
    RAISE EXCEPTION 'Seul un Lead du programme ou le responsable musical peut préparer ce répertoire.';
  END IF;
  IF p_tonalite IS NOT NULL AND p_tonalite NOT IN (
    'Do','Do dièse','Ré','Ré dièse','Mi','Fa','Fa dièse','Sol','Sol dièse','La','La dièse','Si'
  ) THEN RAISE EXCEPTION 'La tonalité sélectionnée est invalide.'; END IF;
  IF COALESCE(p_mode,'majeur') NOT IN('majeur','mineur') THEN RAISE EXCEPTION 'Mode musical invalide.'; END IF;
  IF p_type_prestation IS NULL OR p_type_prestation NOT IN('pre_culte','louange','adoration','sortie') THEN
    RAISE EXCEPTION 'Moment de prestation invalide.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.music_programme_participants pp
    WHERE pp.id=p_participant_id AND pp.programme_id=p_programme_id AND pp.role='lead' AND pp.type_lead=p_type_prestation
  ) THEN RAISE EXCEPTION 'Le Lead choisi ne correspond pas au moment sélectionné.'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.music_programmes mp
    WHERE mp.id=p_programme_id AND mp.statut='valide' AND mp.repertoire_statut IN('a_preparer','en_preparation')
  ) THEN RAISE EXCEPTION 'Ce répertoire est déjà validé ou indisponible.'; END IF;

  PERFORM set_config('sion.music_suppress_notifications','on',true);
  IF p_song_id IS NOT NULL THEN
    SELECT s.id,s.titre,COALESCE(NULLIF(btrim(p_lien),''),s.lien_externe)
    INTO v_song_id,v_titre,v_lien FROM public.music_songs s WHERE s.id=p_song_id AND s.actif IS TRUE;
    IF v_song_id IS NULL THEN RAISE EXCEPTION 'Chant introuvable ou archivé.'; END IF;
  ELSE
    v_titre := NULLIF(btrim(p_titre),''); v_lien := NULLIF(btrim(p_lien),'');
    IF v_titre IS NULL OR char_length(v_titre)>200 THEN RAISE EXCEPTION 'Le titre du chant est obligatoire (200 caractères maximum).'; END IF;
    IF v_lien IS NULL OR char_length(v_lien)>1000 OR left(lower(v_lien),8)<>'https://' THEN
      RAISE EXCEPTION 'Ajoutez un lien HTTPS YouTube, TikTok ou Facebook.';
    END IF;
    v_host := lower(split_part(split_part(v_lien,'://',2),'/',1));
    IF v_host NOT IN('youtube.com','www.youtube.com','m.youtube.com','youtu.be','tiktok.com','www.tiktok.com','facebook.com','www.facebook.com','m.facebook.com','fb.watch') THEN
      RAISE EXCEPTION 'Le lien doit provenir de YouTube, TikTok ou Facebook.';
    END IF;
    INSERT INTO public.music_songs(titre,tonalite,mode,lien_externe)
    VALUES(v_titre,p_tonalite,COALESCE(p_mode,'majeur'),v_lien) RETURNING id INTO v_song_id;
  END IF;
  IF v_lien IS NOT NULL THEN
    IF char_length(v_lien)>1000 OR left(lower(v_lien),8)<>'https://' THEN RAISE EXCEPTION 'Lien HTTPS invalide.'; END IF;
    v_host := lower(split_part(split_part(v_lien,'://',2),'/',1));
    IF v_host NOT IN('youtube.com','www.youtube.com','m.youtube.com','youtu.be','tiktok.com','www.tiktok.com','facebook.com','www.facebook.com','m.facebook.com','fb.watch') THEN
      RAISE EXCEPTION 'Le lien doit provenir de YouTube, TikTok ou Facebook.';
    END IF;
  END IF;

  INSERT INTO public.music_song_occurrences(
    song_id,programme_id,type_prestation,tonalite_utilisee,mode_utilise,ordre,notes,titre_utilise,lien_utilise
  )
  VALUES(
    v_song_id,p_programme_id,p_type_prestation,p_tonalite,COALESCE(p_mode,'majeur'),
    COALESCE((SELECT max(o.ordre)+1 FROM public.music_song_occurrences o WHERE o.programme_id=p_programme_id),1),
    NULLIF(btrim(p_notes),''),v_titre,v_lien
  ) RETURNING id INTO v_occurrence_id;
  INSERT INTO public.music_song_occurrence_leads(occurrence_id,programme_id,type_prestation,participant_id,role,type_lead)
  VALUES(v_occurrence_id,p_programme_id,p_type_prestation,p_participant_id,'lead',p_type_prestation);
  UPDATE public.music_programmes SET repertoire_statut='en_preparation'
  WHERE id=p_programme_id AND repertoire_statut='a_preparer';
  PERFORM set_config('sion.music_suppress_notifications','off',true);
  RETURN v_occurrence_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.modifier_tonalite_occurrence_musique(p_occurrence_id uuid,p_tonalite text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path TO ''
AS $function$
DECLARE v_programme_id uuid;
BEGIN
  IF p_tonalite IS NOT NULL AND p_tonalite NOT IN (
    'Do','Do dièse','Ré','Ré dièse','Mi','Fa','Fa dièse','Sol','Sol dièse','La','La dièse','Si'
  ) THEN RAISE EXCEPTION 'La tonalité sélectionnée est invalide.'; END IF;
  SELECT programme_id INTO v_programme_id FROM public.music_song_occurrences WHERE id=p_occurrence_id;
  IF v_programme_id IS NULL OR NOT public.peut_preparer_repertoire_musique(v_programme_id) THEN
    RAISE EXCEPTION 'Seul un Lead du programme ou le responsable musical peut modifier cette tonalité.';
  END IF;
  PERFORM set_config('sion.music_suppress_notifications','on',true);
  UPDATE public.music_song_occurrences SET tonalite_utilisee=p_tonalite
  WHERE id=p_occurrence_id AND EXISTS(SELECT 1 FROM public.music_programmes mp WHERE mp.id=v_programme_id AND mp.statut='valide');
  IF NOT FOUND THEN RAISE EXCEPTION 'Chant introuvable ou programme indisponible.'; END IF;
  PERFORM set_config('sion.music_suppress_notifications','off',true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.valider_repertoire_musique(p_programme_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_count integer; v_actor_id uuid; v_recipient_id uuid; v_titre text;
BEGIN
  IF NOT public.peut_preparer_repertoire_musique(p_programme_id) THEN
    RAISE EXCEPTION 'Seul un Lead du programme ou le responsable musical peut valider le répertoire.';
  END IF;
  SELECT titre INTO v_titre FROM public.music_programmes
  WHERE id=p_programme_id AND statut='valide' AND repertoire_statut IN('a_preparer','en_preparation');
  IF NOT FOUND THEN RAISE EXCEPTION 'Ce répertoire est introuvable ou déjà validé.'; END IF;
  SELECT count(*) INTO v_count FROM public.music_song_occurrences WHERE programme_id=p_programme_id;
  IF v_count=0 THEN RAISE EXCEPTION 'Ajoutez au moins un chant avant de valider le répertoire.'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.music_song_occurrences o
    WHERE o.programme_id=p_programme_id
      AND NOT EXISTS(SELECT 1 FROM public.music_song_occurrence_leads l WHERE l.occurrence_id=o.id)
  ) THEN RAISE EXCEPTION 'Chaque chant doit être attribué à un Lead avant validation.'; END IF;

  v_actor_id := public.current_member_id();
  PERFORM set_config('sion.music_suppress_notifications','on',true);
  UPDATE public.music_programmes
  SET repertoire_statut='valide',repertoire_valide_par=v_actor_id,repertoire_valide_le=now()
  WHERE id=p_programme_id AND repertoire_statut IN('a_preparer','en_preparation');
  IF NOT FOUND THEN RAISE EXCEPTION 'Impossible de valider ce répertoire.'; END IF;
  PERFORM set_config('sion.music_suppress_notifications','off',true);

  FOR v_recipient_id IN
    SELECT DISTINCT m.id FROM public.members m JOIN public.member_departments md ON md.member_id=m.id
    WHERE md.department_id=1 AND m.statut='membre' AND m.compte_actif IS TRUE AND m.id<>v_actor_id
      AND NOT EXISTS(SELECT 1 FROM public.member_functions mf WHERE mf.member_id=m.id AND mf.fonction='Pasteur')
  LOOP
    PERFORM private.emit_music_notification(
      v_recipient_id,v_actor_id,p_programme_id,'music_programmes',p_programme_id::text,
      'repertoire_validated','Répertoire musical validé',
      'Le répertoire de « ' || COALESCE(v_titre,'votre programme') ||
      ' » est disponible. Consultez la liste des chants, leurs tonalités et leurs Leads.',
      'programme:' || p_programme_id::text || ':repertoire:validated'
    );
  END LOOP;
END;
$function$;

-- Désactive les anciens RPC monolithiques : le workflow passe désormais par deux étapes.
REVOKE ALL ON FUNCTION public.creer_programme_musique_v2(date,time without time zone,text,text,text,jsonb) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.creer_programme_complet_musique(date,time without time zone,text,text,text,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.ajouter_chant_repertoire_musique(uuid,uuid,text,text,text,uuid,text) FROM PUBLIC,anon,authenticated;

REVOKE ALL ON FUNCTION public.creer_programme_collaboratif_musique(date,time without time zone,text,jsonb) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.ajouter_chant_programme_musique(uuid,uuid,text,text,text,text,text,uuid,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.modifier_tonalite_occurrence_musique(uuid,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.valider_repertoire_musique(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.creer_programme_collaboratif_musique(date,time without time zone,text,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ajouter_chant_programme_musique(uuid,uuid,text,text,text,text,text,uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.modifier_tonalite_occurrence_musique(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.valider_repertoire_musique(uuid) TO authenticated;

-- Retire les anciennes RPC de création/saisie simultanée pour imposer le nouveau workflow en deux phases.
REVOKE ALL ON FUNCTION public.creer_programme_musique_v2(date,time without time zone,text,text,text,jsonb) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.creer_programme_complet_musique(date,time without time zone,text,text,text,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.ajouter_chant_repertoire_musique(uuid,uuid,text,text,text,uuid,text) FROM PUBLIC,anon,authenticated;
