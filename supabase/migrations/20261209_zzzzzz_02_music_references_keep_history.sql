-- Preserve the labels and usability of archived reference values in existing programmes.
CREATE OR REPLACE FUNCTION public.ajouter_chant_programme_musique(p_programme_id uuid,p_song_id uuid,p_titre text,p_lien text,p_tonalite text,p_mode text,p_type_prestation text,p_participant_id uuid,p_notes text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SET search_path TO ''
AS $function$
DECLARE v_song_id uuid; v_titre text; v_lien text; v_host text; v_occurrence_id uuid;
BEGIN
 IF NOT public.peut_preparer_repertoire_musique(p_programme_id) THEN RAISE EXCEPTION 'Seul un Lead du programme ou le responsable musical peut préparer ce répertoire.'; END IF;
 IF p_tonalite IS NOT NULL AND p_tonalite NOT IN('Do','Do dièse','Ré','Ré dièse','Mi','Fa','Fa dièse','Sol','Sol dièse','La','La dièse','Si') THEN RAISE EXCEPTION 'La tonalité sélectionnée est invalide.'; END IF;
 IF COALESCE(p_mode,'majeur') NOT IN('majeur','mineur') THEN RAISE EXCEPTION 'Mode musical invalide.'; END IF;
 IF p_type_prestation IS NULL OR NOT EXISTS(SELECT 1 FROM public.music_reference_items ri WHERE ri.category='moment' AND ri.code=p_type_prestation) THEN RAISE EXCEPTION 'Moment de prestation invalide.'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.music_programme_participants pp WHERE pp.id=p_participant_id AND pp.programme_id=p_programme_id AND pp.role='lead' AND pp.type_lead=p_type_prestation) THEN RAISE EXCEPTION 'Le Lead choisi ne correspond pas au moment sélectionné.'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.music_programmes mp WHERE mp.id=p_programme_id AND mp.statut='valide' AND mp.repertoire_statut IN('a_preparer','en_preparation')) THEN RAISE EXCEPTION 'Ce répertoire est déjà validé ou indisponible.'; END IF;
 PERFORM set_config('sion.music_suppress_notifications','on',true);
 IF p_song_id IS NOT NULL THEN
  SELECT s.id,s.titre,COALESCE(NULLIF(btrim(p_lien),''),s.lien_externe) INTO v_song_id,v_titre,v_lien FROM public.music_songs s WHERE s.id=p_song_id AND s.actif IS TRUE;
  IF v_song_id IS NULL THEN RAISE EXCEPTION 'Chant introuvable ou archivé.'; END IF;
 ELSE
  v_titre:=NULLIF(btrim(p_titre),''); v_lien:=NULLIF(btrim(p_lien),'');
  IF v_titre IS NULL OR char_length(v_titre)>200 THEN RAISE EXCEPTION 'Le titre du chant est obligatoire (200 caractères maximum).'; END IF;
  IF v_lien IS NULL OR char_length(v_lien)>1000 OR left(lower(v_lien),8)<>'https://' THEN RAISE EXCEPTION 'Ajoutez un lien HTTPS YouTube, TikTok ou Facebook.'; END IF;
  v_host:=lower(split_part(split_part(v_lien,'://',2),'/',1));
  IF v_host NOT IN('youtube.com','www.youtube.com','m.youtube.com','youtu.be','tiktok.com','www.tiktok.com','facebook.com','www.facebook.com','m.facebook.com','fb.watch') THEN RAISE EXCEPTION 'Le lien doit provenir de YouTube, TikTok ou Facebook.'; END IF;
  INSERT INTO public.music_songs(titre,tonalite,mode,lien_externe) VALUES(v_titre,p_tonalite,COALESCE(p_mode,'majeur'),v_lien) RETURNING id INTO v_song_id;
 END IF;
 IF v_lien IS NOT NULL THEN
  IF char_length(v_lien)>1000 OR left(lower(v_lien),8)<>'https://' THEN RAISE EXCEPTION 'Lien HTTPS invalide.'; END IF;
  v_host:=lower(split_part(split_part(v_lien,'://',2),'/',1));
  IF v_host NOT IN('youtube.com','www.youtube.com','m.youtube.com','youtu.be','tiktok.com','www.tiktok.com','facebook.com','www.facebook.com','m.facebook.com','fb.watch') THEN RAISE EXCEPTION 'Le lien doit provenir de YouTube, TikTok ou Facebook.'; END IF;
 END IF;
 INSERT INTO public.music_song_occurrences(song_id,programme_id,type_prestation,tonalite_utilisee,mode_utilise,ordre,notes,titre_utilise,lien_utilise)
 VALUES(v_song_id,p_programme_id,p_type_prestation,p_tonalite,COALESCE(p_mode,'majeur'),
 COALESCE((SELECT max(o.ordre)+1 FROM public.music_song_occurrences o WHERE o.programme_id=p_programme_id),1),
 NULLIF(btrim(p_notes),''),v_titre,v_lien) RETURNING id INTO v_occurrence_id;
 INSERT INTO public.music_song_occurrence_leads(occurrence_id,programme_id,type_prestation,participant_id,role,type_lead)
 VALUES(v_occurrence_id,p_programme_id,p_type_prestation,p_participant_id,'lead',p_type_prestation);
 UPDATE public.music_programmes SET repertoire_statut='en_preparation' WHERE id=p_programme_id AND repertoire_statut='a_preparer';
 PERFORM set_config('sion.music_suppress_notifications','off',true);
 RETURN v_occurrence_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.valider_moment_repertoire_musique(p_programme_id uuid,p_type_moment text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_actor_id uuid; v_is_manager boolean; v_moments_total integer; v_moments_valides integer; v_titre text; v_recipient_id uuid;
BEGIN
 v_actor_id:=public.current_member_id();
 IF NOT private.is_music_member() OR v_actor_id IS NULL THEN RAISE EXCEPTION 'Autorisation insuffisante.'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.music_reference_items ri WHERE ri.category='moment' AND ri.code=p_type_moment) THEN RAISE EXCEPTION 'Moment de répertoire invalide.'; END IF;
 SELECT EXISTS(SELECT 1 FROM public.department_leaders dl WHERE dl.member_id=v_actor_id AND dl.department_id=1 AND dl.statut='actif') INTO v_is_manager;
 IF NOT v_is_manager AND NOT EXISTS(SELECT 1 FROM public.music_programme_participants pp WHERE pp.programme_id=p_programme_id AND pp.member_id=v_actor_id AND pp.role='lead' AND pp.type_lead=p_type_moment)
 THEN RAISE EXCEPTION 'Seul un Lead de ce moment peut valider son répertoire.'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.music_programmes mp WHERE mp.id=p_programme_id AND mp.statut='valide' AND mp.repertoire_statut IN('a_preparer','en_preparation'))
 THEN RAISE EXCEPTION 'Programme introuvable ou répertoire déjà finalisé.'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.music_song_occurrences o WHERE o.programme_id=p_programme_id AND o.type_prestation=p_type_moment)
 THEN RAISE EXCEPTION 'Ajoutez au moins un chant à ce moment avant de le valider.'; END IF;
 INSERT INTO public.music_repertoire_moment_validations(programme_id,type_moment,validated_by) VALUES(p_programme_id,p_type_moment,v_actor_id)
 ON CONFLICT(programme_id,type_moment) DO NOTHING;
 SELECT count(DISTINCT pp.type_lead) INTO v_moments_total FROM public.music_programme_participants pp WHERE pp.programme_id=p_programme_id AND pp.role='lead';
 SELECT count(*) INTO v_moments_valides FROM public.music_repertoire_moment_validations rv WHERE rv.programme_id=p_programme_id;
 IF v_moments_total>0 AND v_moments_valides>=v_moments_total THEN
  UPDATE public.music_programmes SET repertoire_statut='valide',repertoire_valide_par=v_actor_id,repertoire_valide_le=now()
  WHERE id=p_programme_id AND repertoire_statut IN('a_preparer','en_preparation');
  IF FOUND THEN
   SELECT titre INTO v_titre FROM public.music_programmes WHERE id=p_programme_id;
   FOR v_recipient_id IN SELECT DISTINCT m.id FROM public.members m JOIN public.member_departments md ON md.member_id=m.id
    WHERE md.department_id=1 AND m.statut='membre' AND m.compte_actif IS TRUE AND m.id<>v_actor_id
    AND NOT EXISTS(SELECT 1 FROM public.member_functions mf WHERE mf.member_id=m.id AND mf.fonction='Pasteur')
   LOOP
    PERFORM private.emit_music_notification(v_recipient_id,v_actor_id,p_programme_id,'music_programmes',p_programme_id::text,
     'repertoire_validated','Répertoire musical validé','Le répertoire de « '||COALESCE(v_titre,'votre programme')||' » est complet. Consultez les chants, leurs tonalités et leurs Leads.',
     'programme:'||p_programme_id::text||':repertoire:validated');
   END LOOP;
   RETURN true;
  END IF;
 END IF;
 RETURN false;
END;
$function$;
REVOKE ALL ON FUNCTION public.valider_moment_repertoire_musique(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.valider_moment_repertoire_musique(uuid,text) TO authenticated;
