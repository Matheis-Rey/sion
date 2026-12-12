-- Each Lead may edit only the moment assigned to them; the active music leader can supervise all moments.
CREATE OR REPLACE FUNCTION private.is_music_manager()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT public.session_ok()
     AND EXISTS (
       SELECT 1 FROM public.department_leaders dl
       WHERE dl.member_id = public.current_member_id()
         AND dl.department_id = 1
         AND dl.statut = 'actif'
     );
$function$;

CREATE OR REPLACE FUNCTION private.can_edit_music_moment(p_programme_id uuid, p_type_moment text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT public.session_ok()
     AND private.is_music_member()
     AND (
       private.is_music_manager()
       OR EXISTS (
         SELECT 1 FROM public.music_programme_participants pp
         WHERE pp.programme_id = p_programme_id
           AND pp.member_id = public.current_member_id()
           AND pp.role = 'lead'
           AND pp.type_lead = p_type_moment
       )
     );
$function$;

REVOKE ALL ON FUNCTION private.is_music_manager() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.can_edit_music_moment(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_music_manager() TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_edit_music_moment(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.ajouter_chant_programme_musique(
  p_programme_id uuid,p_song_id uuid,p_titre text,p_lien text,p_tonalite text,
  p_mode text,p_type_prestation text,p_participant_id uuid,p_notes text DEFAULT NULL
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  v_actor_id uuid;
  v_participant_member uuid;
  v_song_id uuid;
  v_titre text;
  v_lien text;
  v_host text;
  v_occurrence_id uuid;
BEGIN
  v_actor_id := public.current_member_id();
  IF v_actor_id IS NULL OR NOT private.can_edit_music_moment(p_programme_id,p_type_prestation) THEN
    RAISE EXCEPTION 'Vous ne pouvez préparer que les moments qui vous sont attribués.';
  END IF;

  SELECT pp.member_id INTO v_participant_member
  FROM public.music_programme_participants pp
  WHERE pp.id=p_participant_id AND pp.programme_id=p_programme_id
    AND pp.role='lead' AND pp.type_lead=p_type_prestation;
  IF v_participant_member IS NULL THEN
    RAISE EXCEPTION 'Le Lead choisi ne correspond pas au moment sélectionné.';
  END IF;
  IF NOT private.is_music_manager() AND v_participant_member<>v_actor_id THEN
    RAISE EXCEPTION 'Un Lead ne peut pas ajouter un chant au nom d’un autre Lead.';
  END IF;

  IF p_tonalite IS NOT NULL AND p_tonalite NOT IN
    ('Do','Do dièse','Ré','Ré dièse','Mi','Fa','Fa dièse','Sol','Sol dièse','La','La dièse','Si') THEN
    RAISE EXCEPTION 'La tonalité sélectionnée est invalide.';
  END IF;
  IF COALESCE(p_mode,'majeur') NOT IN ('majeur','mineur') THEN
    RAISE EXCEPTION 'Mode musical invalide.';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.music_reference_items ri
    WHERE ri.category='moment' AND ri.code=p_type_prestation AND ri.actif) THEN
    RAISE EXCEPTION 'Moment de prestation invalide.';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.music_programmes mp WHERE mp.id=p_programme_id
    AND mp.statut='valide' AND mp.repertoire_statut IN ('a_preparer','en_preparation')) THEN
    RAISE EXCEPTION 'Ce répertoire est déjà validé ou indisponible.';
  END IF;

  PERFORM set_config('sion.music_suppress_notifications','on',true);
  IF p_song_id IS NOT NULL THEN
    SELECT s.id,s.titre,COALESCE(NULLIF(btrim(p_lien),''),s.lien_externe)
      INTO v_song_id,v_titre,v_lien
    FROM public.music_songs s WHERE s.id=p_song_id AND s.actif IS TRUE;
    IF v_song_id IS NULL THEN RAISE EXCEPTION 'Chant introuvable ou archivé.'; END IF;
  ELSE
    v_titre:=NULLIF(btrim(p_titre),'');
    v_lien:=NULLIF(btrim(p_lien),'');
    IF v_titre IS NULL OR char_length(v_titre)>200 THEN
      RAISE EXCEPTION 'Le titre du chant est obligatoire (200 caractères maximum).';
    END IF;
    IF v_lien IS NULL OR char_length(v_lien)>1000 OR left(lower(v_lien),8)<>'https://' THEN
      RAISE EXCEPTION 'Ajoutez un lien HTTPS YouTube, TikTok ou Facebook.';
    END IF;
    v_host:=lower(split_part(split_part(v_lien,'://',2),'/',1));
    IF v_host NOT IN ('youtube.com','www.youtube.com','m.youtube.com','youtu.be',
      'tiktok.com','www.tiktok.com','facebook.com','www.facebook.com','m.facebook.com','fb.watch') THEN
      RAISE EXCEPTION 'Le lien doit provenir de YouTube, TikTok ou Facebook.';
    END IF;
    INSERT INTO public.music_songs(titre,tonalite,mode,lien_externe)
    VALUES(v_titre,p_tonalite,COALESCE(p_mode,'majeur'),v_lien) RETURNING id INTO v_song_id;
  END IF;

  IF v_lien IS NOT NULL THEN
    IF char_length(v_lien)>1000 OR left(lower(v_lien),8)<>'https://' THEN RAISE EXCEPTION 'Lien HTTPS invalide.'; END IF;
    v_host:=lower(split_part(split_part(v_lien,'://',2),'/',1));
    IF v_host NOT IN ('youtube.com','www.youtube.com','m.youtube.com','youtu.be',
      'tiktok.com','www.tiktok.com','facebook.com','www.facebook.com','m.facebook.com','fb.watch') THEN
      RAISE EXCEPTION 'Le lien doit provenir de YouTube, TikTok ou Facebook.';
    END IF;
  END IF;

  INSERT INTO public.music_song_occurrences(
    song_id,programme_id,type_prestation,tonalite_utilisee,mode_utilise,ordre,notes,titre_utilise,lien_utilise
  ) VALUES (
    v_song_id,p_programme_id,p_type_prestation,p_tonalite,COALESCE(p_mode,'majeur'),
    COALESCE((SELECT max(o.ordre)+1 FROM public.music_song_occurrences o WHERE o.programme_id=p_programme_id),1),
    NULLIF(btrim(p_notes),''),v_titre,v_lien
  ) RETURNING id INTO v_occurrence_id;

  INSERT INTO public.music_song_occurrence_leads(
    occurrence_id,programme_id,type_prestation,participant_id,role,type_lead
  ) VALUES(v_occurrence_id,p_programme_id,p_type_prestation,p_participant_id,'lead',p_type_prestation);

  UPDATE public.music_programmes SET repertoire_statut='en_preparation'
  WHERE id=p_programme_id AND repertoire_statut='a_preparer';
  PERFORM set_config('sion.music_suppress_notifications','off',true);
  RETURN v_occurrence_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.modifier_tonalite_occurrence_musique(p_occurrence_id uuid,p_tonalite text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE v_programme_id uuid; v_type_moment text;
BEGIN
  IF p_tonalite IS NOT NULL AND p_tonalite NOT IN
    ('Do','Do dièse','Ré','Ré dièse','Mi','Fa','Fa dièse','Sol','Sol dièse','La','La dièse','Si') THEN
    RAISE EXCEPTION 'La tonalité sélectionnée est invalide.';
  END IF;
  SELECT o.programme_id,o.type_prestation INTO v_programme_id,v_type_moment
  FROM public.music_song_occurrences o WHERE o.id=p_occurrence_id;
  IF v_programme_id IS NULL OR NOT private.can_edit_music_moment(v_programme_id,v_type_moment) THEN
    RAISE EXCEPTION 'Vous ne pouvez modifier que la tonalité des chants de vos moments attribués.';
  END IF;
  PERFORM set_config('sion.music_suppress_notifications','on',true);
  UPDATE public.music_song_occurrences SET tonalite_utilisee=p_tonalite
  WHERE id=p_occurrence_id AND EXISTS(
    SELECT 1 FROM public.music_programmes mp WHERE mp.id=v_programme_id
      AND mp.statut='valide' AND mp.repertoire_statut IN ('a_preparer','en_preparation')
  );
  IF NOT FOUND THEN RAISE EXCEPTION 'Chant introuvable ou programme indisponible.'; END IF;
  PERFORM set_config('sion.music_suppress_notifications','off',true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.creer_chant_musique(
  p_titre text,p_lien text,p_tonalite text DEFAULT NULL,p_mode text DEFAULT 'majeur'
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE v_titre text:=NULLIF(btrim(p_titre),''); v_lien text:=NULLIF(btrim(p_lien),''); v_host text; v_id uuid;
BEGIN
  IF public.current_member_id() IS NULL OR NOT private.is_music_member() THEN
    RAISE EXCEPTION 'Accès réservé aux membres actifs du Groupe musical.';
  END IF;
  IF v_titre IS NULL OR char_length(v_titre)>200 THEN RAISE EXCEPTION 'Le titre du chant est obligatoire (200 caractères maximum).'; END IF;
  IF v_lien IS NULL OR char_length(v_lien)>1000 OR left(lower(v_lien),8)<>'https://' THEN
    RAISE EXCEPTION 'Ajoutez un lien HTTPS YouTube, TikTok ou Facebook.';
  END IF;
  v_host:=lower(split_part(split_part(v_lien,'://',2),'/',1));
  IF v_host NOT IN ('youtube.com','www.youtube.com','m.youtube.com','youtu.be',
    'tiktok.com','www.tiktok.com','facebook.com','www.facebook.com','m.facebook.com','fb.watch') THEN
    RAISE EXCEPTION 'Le lien doit provenir de YouTube, TikTok ou Facebook.';
  END IF;
  IF p_tonalite IS NOT NULL AND p_tonalite NOT IN
    ('Do','Do dièse','Ré','Ré dièse','Mi','Fa','Fa dièse','Sol','Sol dièse','La','La dièse','Si') THEN
    RAISE EXCEPTION 'Tonalité invalide.';
  END IF;
  IF COALESCE(p_mode,'majeur') NOT IN ('majeur','mineur') THEN RAISE EXCEPTION 'Mode musical invalide.'; END IF;
  INSERT INTO public.music_songs(titre,tonalite,mode,lien_externe)
  VALUES(v_titre,p_tonalite,COALESCE(p_mode,'majeur'),v_lien) RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.ajouter_chant_programme_musique(uuid,uuid,text,text,text,text,text,uuid,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.modifier_tonalite_occurrence_musique(uuid,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.creer_chant_musique(text,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ajouter_chant_programme_musique(uuid,uuid,text,text,text,text,text,uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.modifier_tonalite_occurrence_musique(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.creer_chant_musique(text,text,text,text) TO authenticated;

DROP POLICY IF EXISTS music_group_full_access ON public.music_programmes;
DROP POLICY IF EXISTS music_group_read ON public.music_programmes;
CREATE POLICY music_group_read ON public.music_programmes FOR SELECT TO authenticated USING (private.is_music_member());
DROP POLICY IF EXISTS music_group_full_access ON public.music_programme_participants;
DROP POLICY IF EXISTS music_group_participants_read ON public.music_programme_participants;
CREATE POLICY music_group_participants_read ON public.music_programme_participants FOR SELECT TO authenticated USING (private.is_music_member());
DROP POLICY IF EXISTS music_group_full_access ON public.music_songs;
DROP POLICY IF EXISTS music_group_songs_read ON public.music_songs;
CREATE POLICY music_group_songs_read ON public.music_songs FOR SELECT TO authenticated USING (private.is_music_member());

DROP POLICY IF EXISTS music_group_repertoire_read ON public.music_song_occurrences;
CREATE POLICY music_group_repertoire_read ON public.music_song_occurrences FOR SELECT TO authenticated
USING (
  private.is_music_member() AND (
    EXISTS(SELECT 1 FROM public.music_programmes mp WHERE mp.id=music_song_occurrences.programme_id AND mp.repertoire_statut='valide')
    OR private.can_edit_music_moment(programme_id,type_prestation)
    OR EXISTS(SELECT 1 FROM public.music_repertoire_moment_validations rv
      WHERE rv.programme_id=music_song_occurrences.programme_id AND rv.type_moment=music_song_occurrences.type_prestation)
  )
);

DROP POLICY IF EXISTS music_group_repertoire_lead_read ON public.music_song_occurrence_leads;
CREATE POLICY music_group_repertoire_lead_read ON public.music_song_occurrence_leads FOR SELECT TO authenticated
USING (
  private.is_music_member() AND (
    EXISTS(SELECT 1 FROM public.music_programmes mp WHERE mp.id=music_song_occurrence_leads.programme_id AND mp.repertoire_statut='valide')
    OR private.can_edit_music_moment(programme_id,type_prestation)
    OR EXISTS(SELECT 1 FROM public.music_repertoire_moment_validations rv
      WHERE rv.programme_id=music_song_occurrence_leads.programme_id AND rv.type_moment=music_song_occurrence_leads.type_prestation)
  )
);

DROP POLICY IF EXISTS music_song_occurrences_insert ON public.music_song_occurrences;
DROP POLICY IF EXISTS music_song_occurrences_update ON public.music_song_occurrences;
DROP POLICY IF EXISTS music_song_occurrences_delete ON public.music_song_occurrences;
DROP POLICY IF EXISTS music_group_repertoire_insert ON public.music_song_occurrences;
DROP POLICY IF EXISTS music_group_repertoire_update ON public.music_song_occurrences;
DROP POLICY IF EXISTS music_group_repertoire_delete ON public.music_song_occurrences;
DROP POLICY IF EXISTS music_group_repertoire_lead_insert ON public.music_song_occurrence_leads;
DROP POLICY IF EXISTS music_group_repertoire_lead_update ON public.music_song_occurrence_leads;
DROP POLICY IF EXISTS music_group_repertoire_lead_delete ON public.music_song_occurrence_leads;

REVOKE INSERT,UPDATE,DELETE ON public.music_programmes FROM authenticated;
REVOKE INSERT,UPDATE,DELETE ON public.music_programme_participants FROM authenticated;
REVOKE INSERT,UPDATE,DELETE ON public.music_songs FROM authenticated;
REVOKE INSERT,UPDATE,DELETE ON public.music_song_occurrences FROM authenticated;
REVOKE INSERT,UPDATE,DELETE ON public.music_song_occurrence_leads FROM authenticated;
GRANT SELECT ON public.music_programmes,public.music_programme_participants,public.music_songs,
  public.music_song_occurrences,public.music_song_occurrence_leads TO authenticated;
