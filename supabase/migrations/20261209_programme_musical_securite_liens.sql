-- Corrections de sécurité et validation des liens du programme musical collaboratif.
ALTER FUNCTION public.creer_programme_musique_v2(date,time without time zone,text,text,text,jsonb)
  SECURITY DEFINER;
ALTER FUNCTION public.valider_repertoire_musique(uuid)
  SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.ajouter_chant_repertoire_musique(
  p_programme_id uuid, p_song_id uuid, p_titre text, p_url_chanson text,
  p_type_prestation text, p_lead_member_id uuid, p_tonalite text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $function$
DECLARE
  v_song_id uuid;
  v_participant_id uuid;
  v_occurrence_id uuid;
  v_url text;
  v_host text;
BEGIN
  IF NOT private.can_manage_music_repertoire(p_programme_id) THEN
    RAISE EXCEPTION 'Seul un Lead du programme ou le responsable musical peut préparer ce répertoire.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.music_programmes
    WHERE id = p_programme_id AND statut = 'valide' AND repertoire_statut = 'a_preparer'
  ) THEN
    RAISE EXCEPTION 'Ce programme n’est pas disponible pour la préparation du répertoire.';
  END IF;
  IF p_type_prestation IS NULL OR p_type_prestation NOT IN ('pre_culte','louange','adoration','sortie') THEN
    RAISE EXCEPTION 'Choisissez un moment de prestation valide.';
  END IF;
  IF p_tonalite IS NOT NULL AND p_tonalite NOT IN (
    'Do','Do dièse','Ré','Ré dièse','Mi','Fa','Fa dièse','Sol','Sol dièse','La','La dièse','Si'
  ) THEN
    RAISE EXCEPTION 'La tonalité sélectionnée est invalide.';
  END IF;

  SELECT id INTO v_participant_id
  FROM public.music_programme_participants
  WHERE programme_id = p_programme_id AND member_id = p_lead_member_id
    AND role = 'lead' AND type_lead = p_type_prestation
  LIMIT 1;
  IF v_participant_id IS NULL THEN
    RAISE EXCEPTION 'Le Lead choisi n’est pas affecté à ce moment du programme.';
  END IF;

  PERFORM set_config('sion.music_suppress_notifications', 'on', true);
  IF p_song_id IS NOT NULL THEN
    SELECT id INTO v_song_id
    FROM public.music_songs
    WHERE id = p_song_id AND actif IS TRUE;
    IF v_song_id IS NULL THEN
      RAISE EXCEPTION 'Ce chant est introuvable ou archivé.';
    END IF;
  ELSE
    IF NULLIF(btrim(p_titre), '') IS NULL THEN
      RAISE EXCEPTION 'Saisissez le titre du nouveau chant.';
    END IF;
    v_url := NULLIF(btrim(p_url_chanson), '');
    IF v_url IS NOT NULL THEN
      IF left(lower(v_url), 8) <> 'https://' AND left(lower(v_url), 7) <> 'http://' THEN
        RAISE EXCEPTION 'Le lien doit commencer par https:// ou http://.';
      END IF;
      v_host := lower(split_part(split_part(v_url, '://', 2), '/', 1));
      IF left(v_host, 4) = 'www.' THEN
        v_host := substr(v_host, 5);
      END IF;
      IF v_host NOT IN (
        'youtube.com','m.youtube.com','youtu.be','tiktok.com',
        'facebook.com','m.facebook.com','fb.watch'
      ) THEN
        RAISE EXCEPTION 'Le lien doit provenir de YouTube, TikTok ou Facebook.';
      END IF;
    END IF;
    INSERT INTO public.music_songs (titre, tonalite, mode, informations, url_chanson)
    VALUES (left(btrim(p_titre), 200), NULL, 'majeur', NULL, v_url)
    RETURNING id INTO v_song_id;
  END IF;

  INSERT INTO public.music_song_occurrences (
    song_id, programme_id, type_prestation, tonalite_utilisee, mode_utilise, ordre
  )
  SELECT v_song_id, p_programme_id, p_type_prestation, p_tonalite, 'majeur',
         COALESCE(max(ordre), 0) + 1
  FROM public.music_song_occurrences
  WHERE programme_id = p_programme_id AND type_prestation = p_type_prestation
  RETURNING id INTO v_occurrence_id;

  INSERT INTO public.music_song_occurrence_leads (
    occurrence_id, programme_id, type_prestation, participant_id, role, type_lead
  )
  VALUES (
    v_occurrence_id, p_programme_id, p_type_prestation, v_participant_id, 'lead', p_type_prestation
  );

  PERFORM set_config('sion.music_suppress_notifications', 'off', true);
  RETURN v_occurrence_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.ajouter_chant_repertoire_musique(uuid,uuid,text,text,text,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ajouter_chant_repertoire_musique(uuid,uuid,text,text,text,uuid,text) TO authenticated;
