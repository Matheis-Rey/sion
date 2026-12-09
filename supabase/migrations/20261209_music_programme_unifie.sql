-- Programme musical complet : type, équipe et Leads saisis avant validation.
-- Cette migration a été appliquée au projet Supabase SION.

ALTER TABLE public.music_programmes
  ADD COLUMN IF NOT EXISTS type_programme text NOT NULL DEFAULT 'culte';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.music_programmes'::regclass
      AND conname = 'music_programmes_type_programme_check'
  ) THEN
    ALTER TABLE public.music_programmes
      ADD CONSTRAINT music_programmes_type_programme_check
      CHECK (type_programme IN ('culte', 'repetition'));
  END IF;
END $$;

ALTER TABLE public.music_programme_participants
  DROP CONSTRAINT IF EXISTS music_participant_unique_role;

CREATE UNIQUE INDEX IF NOT EXISTS music_participant_unique_nonlead
  ON public.music_programme_participants (programme_id, member_id, role)
  WHERE role <> 'lead';

CREATE UNIQUE INDEX IF NOT EXISTS music_participant_unique_lead_moment
  ON public.music_programme_participants (programme_id, member_id, role, type_lead)
  WHERE role = 'lead';

DROP FUNCTION IF EXISTS public.creer_programme_complet_musique(date, time without time zone, text, text, text, jsonb);

CREATE OR REPLACE FUNCTION public.creer_programme_complet_musique(
  p_date date,
  p_heure time without time zone,
  p_type_programme text,
  p_titre text,
  p_notes text,
  p_participants jsonb,
  p_chants jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $function$
DECLARE
  v_programme_id uuid;
  v_item jsonb;
  v_member_id uuid;
  v_role text;
  v_type_lead text;
  v_song_id uuid;
  v_type_prestation text;
  v_tonalite text;
  v_mode text;
  v_notes_chant text;
  v_occurrence_id uuid;
  v_ordre smallint := 0;
BEGIN
  IF NOT private.is_music_member() THEN
    RAISE EXCEPTION 'Autorisation insuffisante.';
  END IF;
  IF p_date IS NULL OR p_heure IS NULL THEN
    RAISE EXCEPTION 'La date et l’heure sont obligatoires.';
  END IF;
  IF p_type_programme NOT IN ('culte', 'repetition') THEN
    RAISE EXCEPTION 'Le type de programme doit être Culte ou Répétition.';
  END IF;
  IF jsonb_typeof(p_participants) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'La liste des participants est invalide.';
  END IF;
  IF jsonb_array_length(p_participants) = 0 THEN
    RAISE EXCEPTION 'Ajoutez au moins un participant avant de valider.';
  END IF;
  IF jsonb_typeof(p_chants) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'La liste des chants est invalide.';
  END IF;

  INSERT INTO public.music_programmes (
    date_programme, heure_debut, type_programme, statut, titre, notes
  )
  VALUES (
    p_date, p_heure, p_type_programme, 'brouillon',
    COALESCE(NULLIF(btrim(p_titre), ''), CASE WHEN p_type_programme = 'culte' THEN 'Culte' ELSE 'Répétition' END),
    NULLIF(btrim(p_notes), '')
  )
  RETURNING id INTO v_programme_id;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_participants)
  LOOP
    v_member_id := NULLIF(v_item->>'member_id', '')::uuid;
    v_role := NULLIF(v_item->>'role', '');
    v_type_lead := NULLIF(v_item->>'type_lead', '');
    IF v_member_id IS NULL THEN
      RAISE EXCEPTION 'Un participant ne possède pas de membre sélectionné.';
    END IF;
    IF v_role IS NULL OR v_role NOT IN ('lead', 'batteur', 'bassiste', 'soliste', 'guitariste', 'pianiste', 'choriste') THEN
      RAISE EXCEPTION 'Un rôle musical est invalide.';
    END IF;
    IF v_role = 'lead' AND (v_type_lead IS NULL OR v_type_lead NOT IN ('pre_culte', 'louange', 'adoration', 'sortie')) THEN
      RAISE EXCEPTION 'Chaque Lead doit être associé à un moment.';
    END IF;
    IF v_role <> 'lead' AND v_type_lead IS NOT NULL THEN
      RAISE EXCEPTION 'Seul un Lead peut être associé à un moment de prestation.';
    END IF;
    IF NOT EXISTS (
      SELECT 1
      FROM public.members m
      JOIN public.member_departments md ON md.member_id = m.id
      JOIN public.departments d ON d.id = md.department_id
      WHERE m.id = v_member_id AND m.statut = 'membre' AND d.nom = 'Groupe musical'
    ) THEN
      RAISE EXCEPTION 'Un participant sélectionné ne fait pas partie du Groupe musical.';
    END IF;
    INSERT INTO public.music_programme_participants (programme_id, member_id, role, type_lead)
    VALUES (v_programme_id, v_member_id, v_role, v_type_lead);
  END LOOP;

  IF p_type_programme = 'culte' AND NOT EXISTS (
    SELECT 1 FROM public.music_programme_participants
    WHERE programme_id = v_programme_id AND role = 'lead'
  ) THEN
    RAISE EXCEPTION 'Pour un culte, affectez au moins un Lead.';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_chants)
  LOOP
    v_song_id := NULLIF(v_item->>'song_id', '')::uuid;
    v_type_prestation := NULLIF(v_item->>'type_prestation', '');
    v_tonalite := NULLIF(v_item->>'tonalite_utilisee', '');
    v_mode := NULLIF(v_item->>'mode_utilise', '');
    v_notes_chant := NULLIF(btrim(v_item->>'notes'), '');
    IF v_song_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.music_songs WHERE id = v_song_id AND actif = true
    ) THEN
      RAISE EXCEPTION 'Un chant sélectionné est introuvable ou archivé.';
    END IF;
    IF v_type_prestation IS NULL OR v_type_prestation NOT IN ('pre_culte', 'louange', 'adoration', 'sortie') THEN
      RAISE EXCEPTION 'Un moment de prestation est invalide.';
    END IF;
    IF v_tonalite IS NULL OR v_tonalite NOT IN ('Do', 'Do dièse', 'Ré', 'Ré dièse', 'Mi', 'Fa', 'Fa dièse', 'Sol', 'Sol dièse', 'La', 'La dièse', 'Si') THEN
      RAISE EXCEPTION 'Une tonalité de chant est invalide.';
    END IF;
    IF v_mode IS NULL OR v_mode NOT IN ('majeur', 'mineur') THEN
      RAISE EXCEPTION 'Le mode du chant doit être majeur ou mineur.';
    END IF;
    IF p_type_programme = 'culte' AND NOT EXISTS (
      SELECT 1 FROM public.music_programme_participants
      WHERE programme_id = v_programme_id AND role = 'lead' AND type_lead = v_type_prestation
    ) THEN
      RAISE EXCEPTION 'Aucun Lead n’est affecté au moment choisi pour un chant.';
    END IF;

    v_ordre := v_ordre + 1;
    INSERT INTO public.music_song_occurrences (
      song_id, programme_id, type_prestation, tonalite_utilisee, mode_utilise, ordre, notes
    )
    VALUES (
      v_song_id, v_programme_id, v_type_prestation, v_tonalite, v_mode, v_ordre, v_notes_chant
    )
    RETURNING id INTO v_occurrence_id;

    INSERT INTO public.music_song_occurrence_leads (
      occurrence_id, programme_id, type_prestation, participant_id, role, type_lead
    )
    SELECT v_occurrence_id, v_programme_id, v_type_prestation, p.id, 'lead', v_type_prestation
    FROM public.music_programme_participants p
    WHERE p.programme_id = v_programme_id AND p.role = 'lead' AND p.type_lead = v_type_prestation;
  END LOOP;

  PERFORM public.valider_programme_musique(v_programme_id);
  RETURN v_programme_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.creer_programme_complet_musique(date, time without time zone, text, text, text, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.creer_programme_complet_musique(date, time without time zone, text, text, text, jsonb, jsonb) TO authenticated;
