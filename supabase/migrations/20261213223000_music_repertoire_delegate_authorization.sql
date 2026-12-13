-- Autoriser la responsable musicale et les personnes expressément autorisées
-- à préparer et valider le répertoire à la place d'une Lead indisponible.
INSERT INTO public.autorisations_catalogue(code,libelle,description)
VALUES ('remplacer_lead_repertoire_musique','Préparer le répertoire à la place d’une Lead',
'Renseigner et valider le répertoire d’un moment musical au nom de la Lead affectée, lorsque celle-ci est indisponible.')
ON CONFLICT (code) DO UPDATE SET libelle=EXCLUDED.libelle, description=EXCLUDED.description;

CREATE OR REPLACE FUNCTION private.is_music_manager()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
  SELECT public.session_ok()
     AND (
       public.has_permission('remplacer_lead_repertoire_musique')
       OR EXISTS (
         SELECT 1 FROM public.department_leaders dl
         WHERE dl.member_id=public.current_member_id()
           AND dl.department_id=1 AND dl.statut='actif'
       )
     );
$function$;

CREATE OR REPLACE FUNCTION private.can_edit_music_moment(p_programme_id uuid,p_type_moment text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
  SELECT public.session_ok()
     AND (private.is_music_member() OR public.has_permission('remplacer_lead_repertoire_musique'))
     AND (
       private.is_music_manager()
       OR EXISTS (
         SELECT 1 FROM public.music_programme_participants pp
         WHERE pp.programme_id=p_programme_id
           AND pp.member_id=public.current_member_id()
           AND pp.role='lead' AND pp.type_lead=p_type_moment
       )
     );
$function$;

CREATE OR REPLACE FUNCTION public.peut_preparer_repertoire_musique(p_programme_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
  SELECT (private.is_music_member() OR public.has_permission('remplacer_lead_repertoire_musique'))
    AND EXISTS (SELECT 1 FROM public.music_programmes mp WHERE mp.id=p_programme_id AND mp.statut='valide')
    AND (
      EXISTS (SELECT 1 FROM public.music_programme_participants pp
        WHERE pp.programme_id=p_programme_id AND pp.member_id=public.current_member_id() AND pp.role='lead')
      OR private.is_music_manager()
    );
$function$;

CREATE OR REPLACE FUNCTION public.valider_moment_repertoire_musique(p_programme_id uuid, p_type_moment text)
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

  IF NOT (private.is_music_member() OR public.has_permission('remplacer_lead_repertoire_musique')) OR v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autorisation insuffisante.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.music_reference_items ri
    WHERE ri.category = 'moment' AND ri.code = p_type_moment
  ) THEN
    RAISE EXCEPTION 'Moment de répertoire invalide.';
  END IF;

  SELECT private.is_music_manager() INTO v_is_manager;

  IF NOT v_is_manager AND NOT EXISTS(
    SELECT 1 FROM public.music_programme_participants pp
    WHERE pp.programme_id = p_programme_id
      AND pp.member_id = v_actor_id
      AND pp.role = 'lead'
      AND pp.type_lead = p_type_moment
  ) THEN
    RAISE EXCEPTION 'Seul un Lead de ce moment peut valider son répertoire.';
  END IF;

  IF NOT EXISTS(
    SELECT 1 FROM public.music_programmes mp
    WHERE mp.id = p_programme_id
      AND mp.statut = 'valide'
      AND mp.repertoire_statut IN ('a_preparer','en_preparation')
  ) THEN
    RAISE EXCEPTION 'Programme introuvable ou répertoire déjà finalisé.';
  END IF;

  IF NOT EXISTS(
    SELECT 1 FROM public.music_song_occurrences o
    WHERE o.programme_id = p_programme_id
      AND o.type_prestation = p_type_moment
  ) THEN
    RAISE EXCEPTION 'Ajoutez au moins un chant à ce moment avant de le valider.';
  END IF;

  INSERT INTO public.music_repertoire_moment_validations(programme_id,type_moment,validated_by)
  VALUES(p_programme_id,p_type_moment,v_actor_id)
  ON CONFLICT(programme_id,type_moment) DO NOTHING;

  GET DIAGNOSTICS v_rows = ROW_COUNT;

  -- Une seule notification est créée pour la première validation de ce moment.
  IF v_rows > 0 THEN
    SELECT mp.titre, mp.date_programme, mp.heure_debut, mp.type_programme
    INTO v_titre, v_date, v_heure, v_type_programme
    FROM public.music_programmes mp
    WHERE mp.id = p_programme_id;

    SELECT concat_ws(' ', m.prenom, m.nom)
    INTO v_lead_name
    FROM public.music_programme_participants pp
    JOIN public.members m ON m.id = pp.member_id
    WHERE pp.programme_id = p_programme_id
      AND pp.role = 'lead'
      AND pp.type_lead = p_type_moment
    ORDER BY pp.ajoute_le
    LIMIT 1;

    v_moment_label := CASE p_type_moment
      WHEN 'pre_culte' THEN 'Prélude / Pré-culte'
      WHEN 'louange' THEN 'Louange'
      WHEN 'adoration' THEN 'Adoration'
      WHEN 'offrande' THEN 'Offrande'
      WHEN 'sortie' THEN 'Offrande'
      ELSE p_type_moment
    END;

    SELECT string_agg(
      left(
        COALESCE(o.titre_utilise, s.titre, 'Chant')
        || ' (' || COALESCE(o.tonalite_utilisee, 'tonalité à définir')
        || ', ' || CASE WHEN o.mode_utilise = 'mineur' THEN 'Mineur' ELSE 'Majeur' END
        || CASE WHEN NULLIF(btrim(o.notes), '') IS NOT NULL
             THEN ' — ' || left(btrim(o.notes), 70) ELSE '' END,
        150
      ),
      ' ; ' ORDER BY o.ordre NULLS LAST, o.ajoute_le
    )
    INTO v_chants
    FROM public.music_song_occurrences o
    LEFT JOIN public.music_songs s ON s.id = o.song_id
    WHERE o.programme_id = p_programme_id
      AND o.type_prestation = p_type_moment;

    v_body :=
      (CASE WHEN v_type_programme = 'repetition' THEN 'Répétition' ELSE 'Culte' END)
      || ' · ' || to_char(v_date, 'DD/MM/YYYY')
      || ' à ' || to_char(v_heure, 'HH24:MI')
      || '. Lead : ' || COALESCE(NULLIF(v_lead_name, ''), 'non précisé')
      || '. ' || v_moment_label || ' validé. Chants : '
      || COALESCE(v_chants, 'répertoire mis à jour');

    FOR v_recipient_id IN
      SELECT DISTINCT m.id
      FROM public.members m
      JOIN public.member_departments md ON md.member_id = m.id
      WHERE md.department_id = 1
        AND m.statut = 'membre'
        AND m.compte_actif IS TRUE
        AND m.id <> v_actor_id
    LOOP
      PERFORM private.emit_music_notification(
        v_recipient_id,
        v_actor_id,
        p_programme_id,
        'music_repertoire_moment_validations',
        p_programme_id::text || ':' || p_type_moment,
        'repertoire_moment_validated',
        'Répertoire validé · ' || v_moment_label,
        v_body,
        'programme:' || p_programme_id::text || ':moment:' || p_type_moment
      );
    END LOOP;
  END IF;

  SELECT count(DISTINCT pp.type_lead)
  INTO v_moments_total
  FROM public.music_programme_participants pp
  WHERE pp.programme_id = p_programme_id AND pp.role = 'lead';

  SELECT count(*)
  INTO v_moments_valides
  FROM public.music_repertoire_moment_validations rv
  WHERE rv.programme_id = p_programme_id;

  IF v_moments_total > 0 AND v_moments_valides >= v_moments_total THEN
    UPDATE public.music_programmes
    SET repertoire_statut = 'valide',
        repertoire_valide_par = v_actor_id,
        repertoire_valide_le = now()
    WHERE id = p_programme_id
      AND repertoire_statut IN ('a_preparer','en_preparation');

    IF FOUND THEN
      SELECT titre INTO v_titre
      FROM public.music_programmes
      WHERE id = p_programme_id;

      FOR v_recipient_id IN
        SELECT DISTINCT m.id
        FROM public.members m
        JOIN public.member_departments md ON md.member_id = m.id
        WHERE md.department_id = 1
          AND m.statut = 'membre'
          AND m.compte_actif IS TRUE
          AND m.id <> v_actor_id
      LOOP
        PERFORM private.emit_music_notification(
          v_recipient_id,
          v_actor_id,
          p_programme_id,
          'music_programmes',
          p_programme_id::text,
          'repertoire_validated',
          'Répertoire musical complet',
          'Le répertoire de « ' || COALESCE(v_titre,'votre programme') ||
            ' » est complet. Consultez les chants, leurs tonalités et leurs Leads.',
          'programme:' || p_programme_id::text || ':repertoire:validated'
        );
      END LOOP;
      RETURN true;
    END IF;
  END IF;

  RETURN false;
END;
$function$

CREATE OR REPLACE FUNCTION public.valider_repertoire_musique(p_programme_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_actor_id uuid;
  v_is_manager boolean;
  v_moment text;
  v_validations integer := 0;
BEGIN
  v_actor_id := public.current_member_id();

  IF v_actor_id IS NULL OR NOT public.peut_preparer_repertoire_musique(p_programme_id) THEN
    RAISE EXCEPTION 'Seul un Lead du programme ou le responsable musical peut valider ce répertoire.';
  END IF;

  SELECT private.is_music_manager() INTO v_is_manager;

  IF NOT EXISTS (
    SELECT 1 FROM public.music_programme_participants pp
    WHERE pp.programme_id = p_programme_id AND pp.role = 'lead'
  ) THEN
    RAISE EXCEPTION 'Ce programme ne comporte aucun moment de Lead.';
  END IF;

  FOR v_moment IN
    SELECT DISTINCT pp.type_lead
    FROM public.music_programme_participants pp
    WHERE pp.programme_id = p_programme_id
      AND pp.role = 'lead'
      AND pp.type_lead IS NOT NULL
      AND (v_is_manager OR pp.member_id = v_actor_id)
      AND NOT EXISTS (
        SELECT 1 FROM public.music_repertoire_moment_validations rv
        WHERE rv.programme_id = p_programme_id
          AND rv.type_moment = pp.type_lead
      )
    ORDER BY pp.type_lead
  LOOP
    PERFORM public.valider_moment_repertoire_musique(p_programme_id, v_moment);
    v_validations := v_validations + 1;
  END LOOP;

  IF v_validations = 0 AND NOT v_is_manager AND NOT EXISTS (
    SELECT 1 FROM public.music_programme_participants pp
    WHERE pp.programme_id = p_programme_id
      AND pp.member_id = v_actor_id
      AND pp.role = 'lead'
  ) THEN
    RAISE EXCEPTION 'Aucun moment de répertoire ne vous est attribué pour ce programme.';
  END IF;
END;
$function$


REVOKE ALL ON FUNCTION private.is_music_manager() FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION private.can_edit_music_moment(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.is_music_manager() TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_edit_music_moment(uuid,text) TO authenticated;
REVOKE ALL ON FUNCTION public.peut_preparer_repertoire_musique(uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.valider_moment_repertoire_musique(uuid,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.valider_repertoire_musique(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.peut_preparer_repertoire_musique(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.valider_moment_repertoire_musique(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.valider_repertoire_musique(uuid) TO authenticated;
