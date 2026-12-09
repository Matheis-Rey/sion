-- SION : programme musical en deux phases (équipe puis répertoire collaboratif).
-- Les anciennes utilisations de chants restent intactes dans l'historique.

ALTER TABLE public.music_programmes
  ADD COLUMN IF NOT EXISTS repertoire_statut text NOT NULL DEFAULT 'a_preparer',
  ADD COLUMN IF NOT EXISTS repertoire_valide_par uuid REFERENCES public.members(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS repertoire_valide_le timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.music_programmes'::regclass
      AND conname = 'music_programmes_repertoire_statut_check'
  ) THEN
    ALTER TABLE public.music_programmes
      ADD CONSTRAINT music_programmes_repertoire_statut_check
      CHECK (repertoire_statut IN ('a_preparer', 'en_preparation', 'valide'));
  END IF;
END $$;

ALTER TABLE public.music_songs
  ALTER COLUMN tonalite DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS url_chanson text;

ALTER TABLE public.music_song_occurrences
  ALTER COLUMN tonalite_utilisee DROP NOT NULL;

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.music_programme_participants'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%role%'
  LOOP
    EXECUTE format('ALTER TABLE public.music_programme_participants DROP CONSTRAINT %I', r.conname);
  END LOOP;
  ALTER TABLE public.music_programme_participants
    ADD CONSTRAINT music_programme_participants_role_check
    CHECK (role IN (
      'lead','batterie','piano','guitare_solo','guitare_rythmique','basse','choriste',
      'batteur','bassiste','soliste','guitariste','pianiste','guitariste_solo',
      'guitariste_rythmique','clavier','percussionniste','violoniste','saxophoniste',
      'trompettiste','autre_instrumentiste'
    ));
END $$;

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.music_notifications'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%event_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.music_notifications DROP CONSTRAINT %I', r.conname);
  END LOOP;
  ALTER TABLE public.music_notifications
    ADD CONSTRAINT music_notifications_event_type_check
    CHECK (event_type IN (
      'programme_created','programme_updated','programme_schedule_changed',
      'programme_validated','programme_cancelled','programme_deleted',
      'participant_added','participant_removed','participant_changed',
      'song_added','song_removed','song_catalog_changed','song_set_changed',
      'lead_changed','programme_reminder','repertoire_validated'
    ));
END $$;

CREATE INDEX IF NOT EXISTS music_occurrences_programme_order_idx
  ON public.music_song_occurrences(programme_id, ordre, ajoute_le);

CREATE OR REPLACE FUNCTION private.emit_music_notification(
  p_recipient_id uuid,
  p_actor_id uuid,
  p_programme_id uuid,
  p_source_table text,
  p_source_id text,
  p_event_type text,
  p_title text,
  p_body text,
  p_dedupe_scope text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_notification_id uuid;
  v_dedupe_key text;
BEGIN
  IF current_setting('sion.music_suppress_notifications', true) = 'on'
     OR p_recipient_id IS NULL
     OR p_recipient_id = p_actor_id THEN
    RETURN;
  END IF;

  v_dedupe_key :=
    txid_current()::text || ':' ||
    COALESCE(p_dedupe_scope, p_source_table || ':' || p_source_id) ||
    ':' || p_recipient_id::text;

  INSERT INTO public.music_notifications (
    recipient_id, actor_id, programme_id, source_table, source_id,
    event_type, title, body, dedupe_key, payload
  )
  VALUES (
    p_recipient_id, p_actor_id, p_programme_id, p_source_table, p_source_id,
    p_event_type, left(p_title, 120), left(p_body, 500), v_dedupe_key,
    jsonb_build_object('module', 'musique', 'event_type', p_event_type, 'programme_id', p_programme_id)
  )
  ON CONFLICT (recipient_id, dedupe_key) DO NOTHING
  RETURNING id INTO v_notification_id;

  IF v_notification_id IS NOT NULL THEN
    PERFORM public.sion_enqueue_push(p_recipient_id, left(p_title, 120), left(p_body, 500));
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION private.is_music_manager()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT public.session_ok()
     AND public.is_active_member()
     AND NOT public.is_pastor()
     AND EXISTS (
       SELECT 1 FROM public.department_leaders dl
       WHERE dl.member_id = public.current_member_id()
         AND dl.department_id = 1 AND dl.statut = 'actif'
     );
$function$;

CREATE OR REPLACE FUNCTION private.can_manage_music_repertoire(p_programme_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT private.is_music_member()
     AND (
       private.is_music_manager()
       OR EXISTS (
         SELECT 1 FROM public.music_programme_participants p
         WHERE p.programme_id = p_programme_id
           AND p.member_id = public.current_member_id()
           AND p.role = 'lead'
       )
     );
$function$;

CREATE OR REPLACE FUNCTION public.peut_preparer_repertoire_musique(p_programme_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO ''
AS $function$
  SELECT private.can_manage_music_repertoire(p_programme_id);
$function$;

CREATE OR REPLACE FUNCTION public.creer_programme_musique_v2(
  p_date date, p_heure time without time zone, p_type_programme text,
  p_titre text, p_notes text, p_participants jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $function$
DECLARE
  v_programme_id uuid;
  v_actor_id uuid;
  v_item jsonb;
  v_member_id uuid;
  v_role text;
  v_type_lead text;
  v_recipient_id uuid;
  v_lead_count integer := 0;
BEGIN
  IF NOT private.is_music_member() THEN
    RAISE EXCEPTION 'Seuls les membres actifs du Groupe musical peuvent créer un programme.';
  END IF;
  IF p_date IS NULL OR p_heure IS NULL THEN
    RAISE EXCEPTION 'La date et l’heure sont obligatoires.';
  END IF;
  IF p_type_programme NOT IN ('culte', 'repetition') THEN
    RAISE EXCEPTION 'Choisissez Culte ou Répétition.';
  END IF;
  IF jsonb_typeof(p_participants) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_participants) = 0 THEN
    RAISE EXCEPTION 'Ajoutez au moins un membre à l’équipe.';
  END IF;

  v_actor_id := public.current_member_id();
  PERFORM set_config('sion.music_suppress_notifications', 'on', true);

  INSERT INTO public.music_programmes (
    date_programme, heure_debut, type_programme, statut, titre, notes, valide_par, valide_le
  )
  VALUES (
    p_date, p_heure, p_type_programme, 'brouillon',
    COALESCE(NULLIF(btrim(p_titre), ''), CASE WHEN p_type_programme = 'culte' THEN 'Culte' ELSE 'Répétition' END),
    NULLIF(btrim(p_notes), ''), v_actor_id, now()
  )
  RETURNING id INTO v_programme_id;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_participants)
  LOOP
    v_member_id := NULLIF(v_item->>'member_id', '')::uuid;
    v_role := NULLIF(v_item->>'role', '');
    v_type_lead := NULLIF(v_item->>'type_lead', '');
    IF v_member_id IS NULL THEN RAISE EXCEPTION 'Un membre doit être sélectionné pour chaque affectation.'; END IF;
    IF v_role IS NULL OR v_role NOT IN (
      'lead','batterie','piano','guitare_solo','guitare_rythmique','basse','choriste',
      'batteur','bassiste','soliste','guitariste','pianiste'
    ) THEN RAISE EXCEPTION 'Un rôle instrumental ou musical est invalide.'; END IF;
    IF v_role = 'lead' AND (v_type_lead IS NULL OR v_type_lead NOT IN ('pre_culte','louange','adoration','sortie')) THEN
      RAISE EXCEPTION 'Chaque Lead doit avoir un moment attribué.';
    END IF;
    IF v_role <> 'lead' AND v_type_lead IS NOT NULL THEN
      RAISE EXCEPTION 'Un moment de prestation ne peut être affecté qu’à un Lead.';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.members m
      JOIN public.member_departments md ON md.member_id = m.id
      WHERE m.id = v_member_id AND m.statut = 'membre'
        AND m.compte_actif IS TRUE AND md.department_id = 1
    ) THEN RAISE EXCEPTION 'Un membre sélectionné ne possède pas un compte actif dans le Groupe musical.'; END IF;

    INSERT INTO public.music_programme_participants (programme_id, member_id, role, type_lead)
    VALUES (v_programme_id, v_member_id, v_role, v_type_lead);
    IF v_role = 'lead' THEN v_lead_count := v_lead_count + 1; END IF;
  END LOOP;

  IF v_lead_count = 0 THEN RAISE EXCEPTION 'Affectez au moins un Lead au programme.'; END IF;

  UPDATE public.music_programmes SET statut = 'valide' WHERE id = v_programme_id;
  PERFORM set_config('sion.music_suppress_notifications', 'off', true);

  FOR v_recipient_id IN
    SELECT DISTINCT m.id FROM public.members m
    JOIN public.member_departments md ON md.member_id = m.id
    WHERE md.department_id = 1 AND m.statut = 'membre'
      AND m.compte_actif IS TRUE AND m.id <> v_actor_id
      AND NOT EXISTS (SELECT 1 FROM public.member_functions mf WHERE mf.member_id = m.id AND mf.fonction = 'Pasteur')
  LOOP
    PERFORM private.emit_music_notification(
      v_recipient_id, v_actor_id, v_programme_id, 'music_programmes', v_programme_id::text,
      'programme_created', 'Nouveau programme musical',
      COALESCE(NULLIF(btrim(p_titre), ''), CASE WHEN p_type_programme = 'culte' THEN 'Culte' ELSE 'Répétition' END)
      || ' · ' || to_char(p_date, 'DD/MM/YYYY') || ' à ' || to_char(p_heure, 'HH24:MI')
      || '. Les Leads peuvent préparer le répertoire.',
      'programme:' || v_programme_id::text || ':created'
    );
  END LOOP;
  RETURN v_programme_id;
END;
$function$;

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
BEGIN
  IF NOT private.can_manage_music_repertoire(p_programme_id) THEN
    RAISE EXCEPTION 'Seul un Lead du programme ou le responsable musical peut préparer ce répertoire.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.music_programmes
    WHERE id = p_programme_id AND statut = 'valide' AND repertoire_statut = 'a_preparer'
  ) THEN RAISE EXCEPTION 'Ce programme n’est pas disponible pour la préparation du répertoire.'; END IF;
  IF p_type_prestation NOT IN ('pre_culte','louange','adoration','sortie') THEN
    RAISE EXCEPTION 'Choisissez un moment de prestation valide.';
  END IF;
  IF p_tonalite IS NOT NULL AND p_tonalite NOT IN (
    'Do','Do dièse','Ré','Ré dièse','Mi','Fa','Fa dièse','Sol','Sol dièse','La','La dièse','Si'
  ) THEN RAISE EXCEPTION 'La tonalité sélectionnée est invalide.'; END IF;

  SELECT id INTO v_participant_id
  FROM public.music_programme_participants
  WHERE programme_id = p_programme_id AND member_id = p_lead_member_id
    AND role = 'lead' AND type_lead = p_type_prestation LIMIT 1;
  IF v_participant_id IS NULL THEN
    RAISE EXCEPTION 'Le Lead choisi n’est pas affecté à ce moment du programme.';
  END IF;

  PERFORM set_config('sion.music_suppress_notifications', 'on', true);
  IF p_song_id IS NOT NULL THEN
    SELECT id INTO v_song_id FROM public.music_songs WHERE id = p_song_id AND actif IS TRUE;
    IF v_song_id IS NULL THEN RAISE EXCEPTION 'Ce chant est introuvable ou archivé.'; END IF;
  ELSE
    IF NULLIF(btrim(p_titre), '') IS NULL THEN RAISE EXCEPTION 'Saisissez le titre du nouveau chant.'; END IF;
    v_url := NULLIF(btrim(p_url_chanson), '');
    IF v_url IS NOT NULL AND v_url !~* '^https?://([a-z0-9-]+\\.)*(youtube\\.com|youtu\\.be|tiktok\\.com|facebook\\.com|fb\\.watch)(/|$)' THEN
      RAISE EXCEPTION 'Le lien doit provenir de YouTube, TikTok ou Facebook.';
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
  ) VALUES (
    v_occurrence_id, p_programme_id, p_type_prestation, v_participant_id, 'lead', p_type_prestation
  );
  PERFORM set_config('sion.music_suppress_notifications', 'off', true);
  RETURN v_occurrence_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.modifier_tonalite_occurrence_musique(
  p_occurrence_id uuid, p_tonalite text
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $function$
BEGIN
  IF NOT private.is_music_member() THEN RAISE EXCEPTION 'Accès réservé aux membres du Groupe musical.'; END IF;
  IF p_tonalite IS NOT NULL AND p_tonalite NOT IN (
    'Do','Do dièse','Ré','Ré dièse','Mi','Fa','Fa dièse','Sol','Sol dièse','La','La dièse','Si'
  ) THEN RAISE EXCEPTION 'La tonalité sélectionnée est invalide.'; END IF;
  PERFORM set_config('sion.music_suppress_notifications', 'on', true);
  UPDATE public.music_song_occurrences SET tonalite_utilisee = p_tonalite WHERE id = p_occurrence_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cette utilisation de chant est introuvable.'; END IF;
  PERFORM set_config('sion.music_suppress_notifications', 'off', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.valider_repertoire_musique(p_programme_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $function$
DECLARE
  v_actor_id uuid;
  v_titre text;
  v_recipient_id uuid;
  v_count integer;
BEGIN
  IF NOT private.can_manage_music_repertoire(p_programme_id) THEN
    RAISE EXCEPTION 'Seul un Lead du programme ou le responsable musical peut valider le répertoire.';
  END IF;
  SELECT titre INTO v_titre FROM public.music_programmes
  WHERE id = p_programme_id AND statut = 'valide' AND repertoire_statut = 'a_preparer';
  IF NOT FOUND THEN RAISE EXCEPTION 'Répertoire introuvable ou déjà validé.'; END IF;
  SELECT count(*) INTO v_count FROM public.music_song_occurrences WHERE programme_id = p_programme_id;
  IF v_count = 0 THEN RAISE EXCEPTION 'Ajoutez au moins une chanson avant de valider le répertoire.'; END IF;

  v_actor_id := public.current_member_id();
  PERFORM set_config('sion.music_suppress_notifications', 'on', true);
  UPDATE public.music_programmes
  SET repertoire_statut = 'valide', repertoire_valide_par = v_actor_id, repertoire_valide_le = now()
  WHERE id = p_programme_id;
  PERFORM set_config('sion.music_suppress_notifications', 'off', true);

  FOR v_recipient_id IN
    SELECT DISTINCT m.id FROM public.members m
    JOIN public.member_departments md ON md.member_id = m.id
    WHERE md.department_id = 1 AND m.statut = 'membre'
      AND m.compte_actif IS TRUE AND m.id <> v_actor_id
      AND NOT EXISTS (SELECT 1 FROM public.member_functions mf WHERE mf.member_id = m.id AND mf.fonction = 'Pasteur')
  LOOP
    PERFORM private.emit_music_notification(
      v_recipient_id, v_actor_id, p_programme_id, 'music_programmes', p_programme_id::text,
      'repertoire_validated', 'Répertoire musical disponible',
      'Le répertoire de « ' || COALESCE(v_titre, 'votre programme') ||
      ' » est validé. Consultez les chants, leurs tonalités et leurs Leads.',
      'programme:' || p_programme_id::text || ':repertoire:validated'
    );
  END LOOP;
END;
$function$;

REVOKE ALL ON FUNCTION public.peut_preparer_repertoire_musique(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.creer_programme_musique_v2(date,time without time zone,text,text,text,jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ajouter_chant_repertoire_musique(uuid,uuid,text,text,text,uuid,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.modifier_tonalite_occurrence_musique(uuid,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.valider_repertoire_musique(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.peut_preparer_repertoire_musique(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.creer_programme_musique_v2(date,time without time zone,text,text,text,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ajouter_chant_repertoire_musique(uuid,uuid,text,text,text,uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.modifier_tonalite_occurrence_musique(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.valider_repertoire_musique(uuid) TO authenticated;
