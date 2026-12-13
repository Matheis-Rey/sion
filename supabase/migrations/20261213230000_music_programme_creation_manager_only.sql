-- SION security fix: only the active music department leader may create a programme.
-- The check is server-side because this SECURITY DEFINER RPC bypasses table RLS.
CREATE OR REPLACE FUNCTION public.creer_programme_collaboratif_musique(
  p_date date,
  p_heure time without time zone,
  p_type_programme text,
  p_participants jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_programme_id uuid;
  v_actor_id uuid;
  v_item jsonb;
  v_member_id uuid;
  v_role text;
  v_type_lead text;
  v_signatures text[] := ARRAY[]::text[];
  v_signature text;
  v_count_leads integer := 0;
  v_recipient_id uuid;
  v_titre text;
BEGIN
  v_actor_id := public.current_member_id();

  -- Do not rely on the UI or on music-group membership alone.
  IF v_actor_id IS NULL OR NOT private.is_music_manager() THEN
    RAISE EXCEPTION 'Seule la responsable active du Groupe musical peut créer un programme.'
      USING ERRCODE = '42501';
  END IF;

  IF p_date IS NULL OR p_heure IS NULL THEN
    RAISE EXCEPTION 'La date et l’heure sont obligatoires.';
  END IF;
  IF p_type_programme IS NULL OR p_type_programme NOT IN ('culte','repetition') THEN
    RAISE EXCEPTION 'Type de programme invalide.';
  END IF;
  IF jsonb_typeof(p_participants) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'La liste des participants doit être un tableau.';
  END IF;
  IF jsonb_array_length(p_participants) = 0 THEN
    RAISE EXCEPTION 'Ajoutez au moins un Lead.';
  END IF;

  v_titre := CASE WHEN p_type_programme = 'culte' THEN 'Culte' ELSE 'Répétition' END;
  PERFORM set_config('sion.music_suppress_notifications','on',true);

  INSERT INTO public.music_programmes(
    date_programme,heure_debut,type_programme,statut,titre,valide_par,valide_le,repertoire_statut
  )
  VALUES(p_date,p_heure,p_type_programme,'valide',v_titre,v_actor_id,now(),'a_preparer')
  RETURNING id INTO v_programme_id;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_participants) LOOP
    v_member_id := NULLIF(v_item->>'member_id','')::uuid;
    v_role := NULLIF(v_item->>'role','');
    v_type_lead := NULLIF(v_item->>'type_lead','');

    IF v_member_id IS NULL THEN
      RAISE EXCEPTION 'Un participant n’a pas été sélectionné.';
    END IF;

    IF v_role = 'lead' THEN
      IF v_type_lead IS NULL OR NOT EXISTS(
        SELECT 1 FROM public.music_reference_items ri
        WHERE ri.category='moment' AND ri.code=v_type_lead AND ri.actif
      ) THEN
        RAISE EXCEPTION 'Chaque Lead doit avoir un moment actif attribué.';
      END IF;
      v_count_leads := v_count_leads + 1;
    ELSE
      IF v_role IS NULL OR v_type_lead IS NOT NULL OR NOT EXISTS(
        SELECT 1 FROM public.music_reference_items ri
        WHERE ri.category='instrument' AND ri.code=v_role AND ri.actif
      ) THEN
        RAISE EXCEPTION 'Instrument ou rôle musical invalide.';
      END IF;
    END IF;

    v_signature := v_member_id::text || '|' || v_role || '|' || COALESCE(v_type_lead,'');
    IF v_signature = ANY(v_signatures) THEN
      RAISE EXCEPTION 'Une affectation identique est en double.';
    END IF;
    v_signatures := array_append(v_signatures,v_signature);

    IF NOT EXISTS(
      SELECT 1
      FROM public.members m
      JOIN public.member_departments md ON md.member_id=m.id
      WHERE m.id=v_member_id
        AND m.statut='membre'
        AND m.compte_actif IS TRUE
        AND md.department_id=1
    ) THEN
      RAISE EXCEPTION 'Tous les participants doivent appartenir au Groupe musical.';
    END IF;

    INSERT INTO public.music_programme_participants(programme_id,member_id,role,type_lead)
    VALUES(v_programme_id,v_member_id,v_role,v_type_lead);
  END LOOP;

  IF v_count_leads = 0 THEN
    RAISE EXCEPTION 'Affectez au moins un Lead au programme.';
  END IF;

  PERFORM set_config('sion.music_suppress_notifications','off',true);

  FOR v_recipient_id IN
    SELECT DISTINCT m.id
    FROM public.music_programme_participants pp
    JOIN public.members m ON m.id=pp.member_id
    WHERE pp.programme_id=v_programme_id
      AND pp.role='lead'
      AND m.statut='membre'
      AND m.compte_actif IS TRUE
      AND m.id<>v_actor_id
  LOOP
    PERFORM private.emit_music_notification(
      v_recipient_id,v_actor_id,v_programme_id,
      'music_programmes',v_programme_id::text,'programme_created',
      'Nouveau programme musical',
      v_titre || ' · ' || to_char(p_date,'DD/MM/YYYY') || ' à ' ||
        to_char(p_heure,'HH24:MI') || '. Les Leads peuvent préparer leur répertoire.',
      'programme:' || v_programme_id::text || ':created'
    );
  END LOOP;

  RETURN v_programme_id;
END;
$function$;

-- Keep the RPC authenticated-only; authorization is enforced in its body.
REVOKE ALL ON FUNCTION public.creer_programme_collaboratif_musique(date,time without time zone,text,jsonb)
  FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.creer_programme_collaboratif_musique(date,time without time zone,text,jsonb)
  TO authenticated;
