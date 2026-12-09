-- Notifications immédiates à chaque validation de moment, avec lien direct vers le programme.
CREATE OR REPLACE FUNCTION public.sion_enqueue_push(
  p_member_id uuid, p_title text, p_body text, p_programme_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE v_url text; v_key text;
BEGIN
  SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets
  WHERE name = 'SION_PUSH_FUNCTION_URL' LIMIT 1;
  SELECT decrypted_secret INTO v_key FROM vault.decrypted_secrets
  WHERE name = 'SION_INTERNAL_PUSH_KEY' LIMIT 1;
  IF v_url IS NULL OR v_key IS NULL THEN
    RAISE WARNING 'SION FCM : secrets Vault manquants.';
    RETURN;
  END IF;
  PERFORM net.http_post(
    url := v_url,
    body := jsonb_build_object(
      'member_id', p_member_id, 'title', p_title, 'body', p_body,
      'programme_id', p_programme_id
    ),
    params := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-sion-internal-key', v_key
    ),
    timeout_milliseconds := 10000
  );
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'SION FCM : erreur lors de la mise en file : %', SQLERRM;
END;
$function$;

REVOKE ALL ON FUNCTION public.sion_enqueue_push(uuid, text, text, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sion_enqueue_push(uuid, text, text, uuid)
  TO service_role;

CREATE OR REPLACE FUNCTION private.emit_music_notification(
  p_recipient_id uuid, p_actor_id uuid, p_programme_id uuid,
  p_source_table text, p_source_id text, p_event_type text,
  p_title text, p_body text, p_dedupe_scope text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE v_notification_id uuid; v_dedupe_key text; v_body text;
BEGIN
  IF current_setting('sion.music_suppress_notifications', true) = 'on'
     OR p_recipient_id IS NULL OR p_recipient_id = p_actor_id THEN
    RETURN;
  END IF;
  v_body := CASE WHEN p_event_type = 'programme_created'
    THEN left(p_body,390) || ' Les Leads peuvent maintenant préparer le répertoire.'
    ELSE p_body END;
  v_dedupe_key := txid_current()::text || ':' ||
    COALESCE(p_dedupe_scope,p_source_table || ':' || p_source_id) || ':' ||
    p_recipient_id::text;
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
    PERFORM public.sion_enqueue_push(
      p_recipient_id,left(p_title,120),left(v_body,500),p_programme_id
    );
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.valider_moment_repertoire_musique(
  p_programme_id uuid, p_type_moment text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor_id uuid;
  v_is_manager boolean;
  v_moments_total integer;
  v_moments_valides integer;
  v_titre text;
  v_recipient_id uuid;
  v_rows integer;
  v_date date;
  v_heure time;
  v_type_programme text;
  v_lead_name text;
  v_moment_label text;
  v_chants text;
  v_body text;
BEGIN
  v_actor_id := public.current_member_id();
  IF NOT private.is_music_member() OR v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autorisation insuffisante.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.music_reference_items ri
    WHERE ri.category='moment' AND ri.code=p_type_moment
  ) THEN
    RAISE EXCEPTION 'Moment de répertoire invalide.';
  END IF;
  SELECT EXISTS(
    SELECT 1 FROM public.department_leaders dl
    WHERE dl.member_id=v_actor_id AND dl.department_id=1 AND dl.statut='actif'
  ) INTO v_is_manager;
  IF NOT v_is_manager AND NOT EXISTS(
    SELECT 1 FROM public.music_programme_participants pp
    WHERE pp.programme_id=p_programme_id AND pp.member_id=v_actor_id
      AND pp.role='lead' AND pp.type_lead=p_type_moment
  ) THEN
    RAISE EXCEPTION 'Seul un Lead de ce moment peut valider son répertoire.';
  END IF;
  IF NOT EXISTS(
    SELECT 1 FROM public.music_programmes mp
    WHERE mp.id=p_programme_id AND mp.statut='valide'
      AND mp.repertoire_statut IN('a_preparer','en_preparation')
  ) THEN
    RAISE EXCEPTION 'Programme introuvable ou répertoire déjà finalisé.';
  END IF;
  IF NOT EXISTS(
    SELECT 1 FROM public.music_song_occurrences o
    WHERE o.programme_id=p_programme_id AND o.type_prestation=p_type_moment
  ) THEN
    RAISE EXCEPTION 'Ajoutez au moins un chant à ce moment avant de le valider.';
  END IF;

  INSERT INTO public.music_repertoire_moment_validations(programme_id,type_moment,validated_by)
  VALUES(p_programme_id,p_type_moment,v_actor_id)
  ON CONFLICT(programme_id,type_moment) DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;

  IF v_rows > 0 THEN
    SELECT mp.titre,mp.date_programme,mp.heure_debut,mp.type_programme
    INTO v_titre,v_date,v_heure,v_type_programme
    FROM public.music_programmes mp WHERE mp.id=p_programme_id;

    SELECT concat_ws(' ',m.prenom,m.nom) INTO v_lead_name
    FROM public.music_programme_participants pp
    JOIN public.members m ON m.id=pp.member_id
    WHERE pp.programme_id=p_programme_id AND pp.role='lead'
      AND pp.type_lead=p_type_moment
    ORDER BY pp.ajoute_le LIMIT 1;

    v_moment_label := CASE p_type_moment
      WHEN 'pre_culte' THEN 'Prélude / Pré-culte'
      WHEN 'louange' THEN 'Louange'
      WHEN 'adoration' THEN 'Adoration'
      WHEN 'offrande' THEN 'Offrande'
      WHEN 'sortie' THEN 'Offrande'
      ELSE p_type_moment END;

    SELECT string_agg(
      left(
        COALESCE(o.titre_utilise,s.titre,'Chant')
        || ' (' || COALESCE(o.tonalite_utilisee,'tonalité à définir')
        || ', ' || CASE WHEN o.mode_utilise='mineur' THEN 'Mineur' ELSE 'Majeur' END
        || CASE WHEN NULLIF(btrim(o.notes),'') IS NOT NULL
          THEN ' — ' || left(btrim(o.notes),70) ELSE '' END,
        150
      ),
      ' ; ' ORDER BY o.ordre NULLS LAST,o.ajoute_le
    ) INTO v_chants
    FROM public.music_song_occurrences o
    LEFT JOIN public.music_songs s ON s.id=o.song_id
    WHERE o.programme_id=p_programme_id AND o.type_prestation=p_type_moment;

    v_body :=
      (CASE WHEN v_type_programme='repetition' THEN 'Répétition' ELSE 'Culte' END)
      || ' · ' || to_char(v_date,'DD/MM/YYYY')
      || ' à ' || to_char(v_heure,'HH24:MI')
      || '. Lead : ' || COALESCE(NULLIF(v_lead_name,''),'non précisé')
      || '. ' || v_moment_label || ' validé. Chants : '
      || COALESCE(v_chants,'répertoire mis à jour');

    FOR v_recipient_id IN
      SELECT DISTINCT m.id FROM public.members m
      JOIN public.member_departments md ON md.member_id=m.id
      WHERE md.department_id=1 AND m.statut='membre'
        AND m.compte_actif IS TRUE AND m.id<>v_actor_id
    LOOP
      PERFORM private.emit_music_notification(
        v_recipient_id,v_actor_id,p_programme_id,
        'music_repertoire_moment_validations',
        p_programme_id::text || ':' || p_type_moment,
        'repertoire_moment_validated',
        'Répertoire validé · ' || v_moment_label,
        v_body,
        'programme:' || p_programme_id::text || ':moment:' || p_type_moment
      );
    END LOOP;
  END IF;

  SELECT count(DISTINCT pp.type_lead) INTO v_moments_total
  FROM public.music_programme_participants pp
  WHERE pp.programme_id=p_programme_id AND pp.role='lead';
  SELECT count(*) INTO v_moments_valides
  FROM public.music_repertoire_moment_validations rv
  WHERE rv.programme_id=p_programme_id;

  IF v_moments_total>0 AND v_moments_valides>=v_moments_total THEN
    UPDATE public.music_programmes
    SET repertoire_statut='valide',repertoire_valide_par=v_actor_id,repertoire_valide_le=now()
    WHERE id=p_programme_id AND repertoire_statut IN('a_preparer','en_preparation');
    IF FOUND THEN
      SELECT titre INTO v_titre FROM public.music_programmes WHERE id=p_programme_id;
      FOR v_recipient_id IN
        SELECT DISTINCT m.id FROM public.members m
        JOIN public.member_departments md ON md.member_id=m.id
        WHERE md.department_id=1 AND m.statut='membre'
          AND m.compte_actif IS TRUE AND m.id<>v_actor_id
      LOOP
        PERFORM private.emit_music_notification(
          v_recipient_id,v_actor_id,p_programme_id,
          'music_programmes',p_programme_id::text,'repertoire_validated',
          'Répertoire musical complet',
          'Le répertoire de « ' || COALESCE(v_titre,'votre programme')
            || ' » est complet. Consultez les chants, leurs tonalités et leurs Leads.',
          'programme:' || p_programme_id::text || ':repertoire:validated'
        );
      END LOOP;
      RETURN true;
    END IF;
  END IF;
  RETURN false;
END;
$function$;

-- Un membre peut lire uniquement les chants dont le moment est validé,
-- sauf les Leads/responsables autorisés qui préparent le répertoire.
DROP POLICY IF EXISTS music_group_repertoire_read ON public.music_song_occurrences;
CREATE POLICY music_group_repertoire_read
ON public.music_song_occurrences FOR SELECT
USING (
  private.is_music_member()
  AND (
    EXISTS (SELECT 1 FROM public.music_programmes mp
      WHERE mp.id=music_song_occurrences.programme_id AND mp.repertoire_statut='valide')
    OR public.peut_preparer_repertoire_musique(music_song_occurrences.programme_id)
    OR EXISTS (SELECT 1 FROM public.music_repertoire_moment_validations rv
      WHERE rv.programme_id=music_song_occurrences.programme_id
        AND rv.type_moment=music_song_occurrences.type_prestation)
  )
);

DROP POLICY IF EXISTS music_group_repertoire_lead_read ON public.music_song_occurrence_leads;
CREATE POLICY music_group_repertoire_lead_read
ON public.music_song_occurrence_leads FOR SELECT
USING (
  private.is_music_member()
  AND (
    EXISTS (SELECT 1 FROM public.music_programmes mp
      WHERE mp.id=music_song_occurrence_leads.programme_id AND mp.repertoire_statut='valide')
    OR public.peut_preparer_repertoire_musique(music_song_occurrence_leads.programme_id)
    OR EXISTS (SELECT 1 FROM public.music_repertoire_moment_validations rv
      WHERE rv.programme_id=music_song_occurrence_leads.programme_id
        AND rv.type_moment=music_song_occurrence_leads.type_prestation)
  )
);
