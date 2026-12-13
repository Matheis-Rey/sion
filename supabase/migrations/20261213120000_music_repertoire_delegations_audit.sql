-- SION: délégation encadrée de préparation et validation des répertoires musicaux.
-- Les responsables actifs du Groupe musical accordent et retirent les délégations.
CREATE TABLE IF NOT EXISTS public.music_repertoire_delegates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid NOT NULL UNIQUE REFERENCES public.members(id) ON DELETE CASCADE,
  granted_by uuid NOT NULL REFERENCES public.members(id) ON DELETE RESTRICT,
  granted_at timestamptz NOT NULL DEFAULT now(),
  revoked_by uuid REFERENCES public.members(id) ON DELETE RESTRICT,
  revoked_at timestamptz
);
CREATE INDEX IF NOT EXISTS music_repertoire_delegates_active_idx
  ON public.music_repertoire_delegates(member_id) WHERE revoked_at IS NULL;
ALTER TABLE public.music_repertoire_delegates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.music_repertoire_delegates FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.est_delegue_repertoire_musique()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  SELECT public.current_member_id() IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.music_repertoire_delegates d
      WHERE d.member_id=public.current_member_id() AND d.revoked_at IS NULL)
    AND private.is_music_member();
$function$;
REVOKE ALL ON FUNCTION public.est_delegue_repertoire_musique() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.est_delegue_repertoire_musique() TO authenticated;

CREATE OR REPLACE FUNCTION public.lister_delegations_repertoire_musique()
RETURNS TABLE(member_id uuid, member_name text, granted_by uuid, granted_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.department_leaders dl
    WHERE dl.member_id=public.current_member_id() AND dl.department_id=1 AND dl.statut='actif') THEN
    RAISE EXCEPTION 'Seule la responsable active du Groupe musical peut gérer ces autorisations.';
  END IF;
  RETURN QUERY
    SELECT d.member_id, concat_ws(' ',m.prenom,m.nom)::text, d.granted_by, d.granted_at
    FROM public.music_repertoire_delegates d
    JOIN public.members m ON m.id=d.member_id
    WHERE d.revoked_at IS NULL
    ORDER BY m.nom,m.prenom;
END;
$function$;
REVOKE ALL ON FUNCTION public.lister_delegations_repertoire_musique() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lister_delegations_repertoire_musique() TO authenticated;

CREATE OR REPLACE FUNCTION public.accorder_delegation_repertoire_musique(p_member_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_actor uuid := public.current_member_id();
BEGIN
  IF v_actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.department_leaders dl
    WHERE dl.member_id=v_actor AND dl.department_id=1 AND dl.statut='actif') THEN
    RAISE EXCEPTION 'Seule la responsable active du Groupe musical peut accorder une autorisation.';
  END IF;
  IF p_member_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.members m JOIN public.member_departments md ON md.member_id=m.id
    WHERE m.id=p_member_id AND m.statut='membre' AND m.compte_actif IS TRUE AND md.department_id=1
  ) THEN RAISE EXCEPTION 'Choisissez un membre actif du Groupe musical.'; END IF;
  INSERT INTO public.music_repertoire_delegates(member_id,granted_by,granted_at,revoked_by,revoked_at)
  VALUES(p_member_id,v_actor,now(),NULL,NULL)
  ON CONFLICT(member_id) DO UPDATE SET granted_by=EXCLUDED.granted_by,
    granted_at=now(),revoked_by=NULL,revoked_at=NULL;
END;
$function$;
REVOKE ALL ON FUNCTION public.accorder_delegation_repertoire_musique(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accorder_delegation_repertoire_musique(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.retirer_delegation_repertoire_musique(p_member_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.department_leaders dl
    WHERE dl.member_id=public.current_member_id() AND dl.department_id=1 AND dl.statut='actif') THEN
    RAISE EXCEPTION 'Seule la responsable active du Groupe musical peut retirer une autorisation.';
  END IF;
  UPDATE public.music_repertoire_delegates
  SET revoked_by=public.current_member_id(),revoked_at=now()
  WHERE member_id=p_member_id AND revoked_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cette autorisation est déjà retirée ou introuvable.'; END IF;
END;
$function$;
REVOKE ALL ON FUNCTION public.retirer_delegation_repertoire_musique(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.retirer_delegation_repertoire_musique(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.peut_preparer_repertoire_musique(p_programme_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
 SELECT private.is_music_member()
 AND EXISTS(SELECT 1 FROM public.music_programmes mp WHERE mp.id=p_programme_id AND mp.statut='valide')
 AND (
   EXISTS(SELECT 1 FROM public.music_programme_participants pp WHERE pp.programme_id=p_programme_id
     AND pp.member_id=public.current_member_id() AND pp.role='lead')
   OR EXISTS(SELECT 1 FROM public.department_leaders dl WHERE dl.member_id=public.current_member_id()
     AND dl.department_id=1 AND dl.statut='actif')
   OR EXISTS(SELECT 1 FROM public.music_repertoire_delegates d WHERE d.member_id=public.current_member_id()
     AND d.revoked_at IS NULL)
 );
$function$;
REVOKE ALL ON FUNCTION public.peut_preparer_repertoire_musique(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.peut_preparer_repertoire_musique(uuid) TO authenticated;

-- Audit nominatif de chaque ajout et modification de chant.
ALTER TABLE public.music_song_occurrences
  ADD COLUMN IF NOT EXISTS ajoute_par uuid REFERENCES public.members(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS modifie_par uuid REFERENCES public.members(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS modifie_le timestamptz;
CREATE OR REPLACE FUNCTION private.audit_music_repertoire_occurrence()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
  IF TG_OP='INSERT' THEN
    NEW.ajoute_par := public.current_member_id();
  ELSIF TG_OP='UPDATE' THEN
    NEW.modifie_par := public.current_member_id();
    NEW.modifie_le := now();
  END IF;
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS trg_music_repertoire_occurrence_audit ON public.music_song_occurrences;
CREATE TRIGGER trg_music_repertoire_occurrence_audit
BEFORE INSERT OR UPDATE ON public.music_song_occurrences
FOR EACH ROW EXECUTE FUNCTION private.audit_music_repertoire_occurrence();

-- La validation d'un moment accepte aussi le délégataire actif.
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
  v_is_delegate boolean;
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
  SELECT EXISTS(SELECT 1 FROM public.music_repertoire_delegates d WHERE d.member_id=v_actor_id AND d.revoked_at IS NULL) INTO v_is_delegate;
  IF NOT v_is_manager AND NOT v_is_delegate AND NOT EXISTS(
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

-- Le bouton de validation globale permet au délégataire de terminer les moments restants.
CREATE OR REPLACE FUNCTION public.valider_repertoire_musique(p_programme_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor_id uuid;
  v_is_manager boolean;
  v_is_delegate boolean;
  v_moment text;
  v_validations integer := 0;
BEGIN
  v_actor_id := public.current_member_id();
  IF v_actor_id IS NULL OR NOT public.peut_preparer_repertoire_musique(p_programme_id) THEN
    RAISE EXCEPTION 'Seul un Lead du programme ou le responsable musical peut valider ce répertoire.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.department_leaders dl
    WHERE dl.member_id = v_actor_id AND dl.department_id = 1 AND dl.statut = 'actif'
  ) INTO v_is_manager;

  IF NOT EXISTS (
    SELECT 1 FROM public.music_programme_participants pp
    WHERE pp.programme_id = p_programme_id AND pp.role = 'lead'
  ) THEN
    RAISE EXCEPTION 'Ce programme ne comporte aucun moment de Lead.';
  END IF;

  SELECT EXISTS(SELECT 1 FROM public.music_repertoire_delegates d WHERE d.member_id=v_actor_id AND d.revoked_at IS NULL) INTO v_is_delegate;

  FOR v_moment IN
    SELECT DISTINCT pp.type_lead
    FROM public.music_programme_participants pp
    WHERE pp.programme_id = p_programme_id
      AND pp.role = 'lead'
      AND pp.type_lead IS NOT NULL
      AND (v_is_manager OR v_is_delegate OR pp.member_id = v_actor_id)
      AND NOT EXISTS (
        SELECT 1 FROM public.music_repertoire_moment_validations rv
        WHERE rv.programme_id = p_programme_id AND rv.type_moment = pp.type_lead
      )
    ORDER BY pp.type_lead
  LOOP
    PERFORM public.valider_moment_repertoire_musique(p_programme_id, v_moment);
    v_validations := v_validations + 1;
  END LOOP;

  IF v_validations = 0 AND NOT v_is_manager AND NOT EXISTS (
    SELECT 1 FROM public.music_programme_participants pp
    WHERE pp.programme_id = p_programme_id AND pp.member_id = v_actor_id AND pp.role = 'lead'
  ) THEN
    RAISE EXCEPTION 'Aucun moment de répertoire ne vous est attribué pour ce programme.';
  END IF;
END;
$function$;
