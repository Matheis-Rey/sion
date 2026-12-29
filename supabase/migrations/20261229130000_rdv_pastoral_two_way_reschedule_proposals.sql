ALTER TABLE public.rdv_pastoraux
  ADD COLUMN IF NOT EXISTS report_proposition_debut_at timestamptz,
  ADD COLUMN IF NOT EXISTS report_proposition_fin_at timestamptz,
  ADD COLUMN IF NOT EXISTS report_proposition_statut text,
  ADD COLUMN IF NOT EXISTS report_proposition_motif text,
  ADD COLUMN IF NOT EXISTS report_proposition_par uuid REFERENCES public.members(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS report_contreproposition_debut_at timestamptz,
  ADD COLUMN IF NOT EXISTS report_contreproposition_fin_at timestamptz,
  ADD COLUMN IF NOT EXISTS report_contreproposition_par uuid REFERENCES public.members(id) ON DELETE SET NULL;

ALTER TABLE public.rdv_pastoraux
  DROP CONSTRAINT IF EXISTS rdv_pastoraux_report_proposition_statut_check;
ALTER TABLE public.rdv_pastoraux
  ADD CONSTRAINT rdv_pastoraux_report_proposition_statut_check
  CHECK (report_proposition_statut IS NULL OR report_proposition_statut IN ('attente_demandeur','attente_pasteur'));

CREATE INDEX IF NOT EXISTS rdv_pastoraux_proposition_debut_idx
  ON public.rdv_pastoraux(report_proposition_debut_at)
  WHERE report_proposition_statut IS NOT NULL;

CREATE OR REPLACE FUNCTION public.proposer_report_rdv_pastoral(
  p_rdv_id uuid,
  p_nouveau_debut timestamptz,
  p_motif text DEFAULT NULL
)
RETURNS public.rdv_pastoraux
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_me uuid;
  v_rdv public.rdv_pastoraux;
  v_dispo public.rdv_pastoraux_disponibilites;
  v_fin timestamptz;
  v_local timestamp;
  v_jour smallint;
  v_heure time;
  v_dest record;
BEGIN
  v_me := public.current_member_id();
  IF v_me IS NULL OR NOT public.is_active_member()
     OR NOT (public.is_pastor() OR public.has_permission('gerer_rendez_vous_pastoraux')) THEN
    RAISE EXCEPTION 'Vous n’êtes pas autorisé à proposer un report.' USING ERRCODE='42501';
  END IF;

  SELECT * INTO v_rdv FROM public.rdv_pastoraux WHERE id=p_rdv_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Rendez-vous introuvable.'; END IF;
  IF v_rdv.statut NOT IN ('en_attente','confirme','reporte') THEN
    RAISE EXCEPTION 'Ce rendez-vous ne peut plus être reporté.';
  END IF;
  IF p_nouveau_debut IS NULL OR p_nouveau_debut < now()+interval '48 hours' THEN
    RAISE EXCEPTION 'La nouvelle date doit être située au moins 48 heures à l’avance.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext((p_nouveau_debut AT TIME ZONE 'Africa/Abidjan')::date::text)::bigint);
  v_local := p_nouveau_debut AT TIME ZONE 'Africa/Abidjan';
  v_jour := extract(dow FROM v_local)::smallint;
  v_heure := v_local::time;

  SELECT * INTO v_dispo
  FROM public.rdv_pastoraux_disponibilites d
  WHERE d.actif=true AND d.jour_semaine=v_jour
    AND v_heure>=d.heure_debut
    AND v_heure+make_interval(mins=>d.duree_minutes)<=d.heure_fin
    AND (d.pause_debut IS NULL OR NOT (v_heure<d.pause_fin AND v_heure+make_interval(mins=>d.duree_minutes)>d.pause_debut))
    AND mod(extract(epoch FROM (v_heure-d.heure_debut))/60,d.duree_minutes)=0
  ORDER BY d.heure_debut LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cette date ne correspond pas aux disponibilités du Pasteur.'; END IF;

  v_fin := p_nouveau_debut+make_interval(mins=>v_dispo.duree_minutes);
  IF EXISTS (SELECT 1 FROM public.rdv_pastoraux_blocages b
    WHERE tstzrange(b.debut_at,b.fin_at,'[)') && tstzrange(p_nouveau_debut,v_fin,'[)')) THEN
    RAISE EXCEPTION 'Cette période est bloquée.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.rdv_pastoraux r
    WHERE r.id<>p_rdv_id
      AND (r.statut IN ('confirme','reporte') OR (r.statut='en_attente' AND r.hold_until>now()))
      AND tstzrange(r.debut_at,r.fin_at,'[)') && tstzrange(p_nouveau_debut,v_fin,'[)')) THEN
    RAISE EXCEPTION 'Ce créneau est déjà occupé.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.rdv_pastoraux r
    WHERE r.id<>p_rdv_id AND r.report_proposition_statut IS NOT NULL
      AND tstzrange(r.report_proposition_debut_at,r.report_proposition_fin_at,'[)') && tstzrange(p_nouveau_debut,v_fin,'[)')) THEN
    RAISE EXCEPTION 'Ce créneau fait déjà l’objet d’une autre proposition.';
  END IF;

  UPDATE public.rdv_pastoraux
  SET statut='en_attente', hold_until=NULL,
      report_proposition_debut_at=p_nouveau_debut,
      report_proposition_fin_at=v_fin,
      report_proposition_statut='attente_demandeur',
      report_proposition_motif=NULLIF(left(btrim(COALESCE(p_motif,'')),1000),''),
      report_proposition_par=v_me,
      report_contreproposition_debut_at=NULL,
      report_contreproposition_fin_at=NULL,
      report_contreproposition_par=NULL,
      rappel_24h_envoye_le=NULL,rappel_1h_envoye_le=NULL,modifie_le=now()
  WHERE id=p_rdv_id RETURNING * INTO v_rdv;

  INSERT INTO public.rdv_pastoraux_evenements(rdv_id,acteur_id,action,details)
  VALUES(v_rdv.id,v_me,'report_propose_par_pasteur',
    jsonb_build_object('ancienne_date',v_rdv.debut_at,'date_proposee',p_nouveau_debut,'motif',p_motif));

  PERFORM public.sion_notifier_rdv_pastoral(v_rdv.demandeur_id,
    'Nouvelle date proposée pour votre rendez-vous',
    'Le Pasteur vous propose une nouvelle date. Ouvrez SION pour accepter ou faire une contre-proposition.',
    v_rdv.id,'report_proposition_pasteur');

  RETURN v_rdv;
END;
$function$;

CREATE OR REPLACE FUNCTION public.repondre_proposition_report_rdv_pastoral(
  p_rdv_id uuid,
  p_decision text,
  p_contreproposition_debut timestamptz DEFAULT NULL
)
RETURNS public.rdv_pastoraux
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_me uuid;
  v_rdv public.rdv_pastoraux;
  v_dispo public.rdv_pastoraux_disponibilites;
  v_fin timestamptz;
  v_local timestamp;
  v_jour smallint;
  v_heure time;
  v_dest record;
  v_old timestamptz;
BEGIN
  v_me := public.current_member_id();
  IF v_me IS NULL OR NOT public.is_active_member() THEN
    RAISE EXCEPTION 'Accès réservé aux membres actifs.' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_rdv FROM public.rdv_pastoraux WHERE id=p_rdv_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Rendez-vous introuvable.'; END IF;

  IF p_decision IN ('accepter','contreproposer') THEN
    IF v_rdv.demandeur_id<>v_me OR v_rdv.report_proposition_statut<>'attente_demandeur' THEN
      RAISE EXCEPTION 'Aucune proposition du Pasteur ne vous attend.';
    END IF;
    IF p_decision='accepter' THEN
      v_old:=v_rdv.debut_at;
      UPDATE public.rdv_pastoraux
      SET debut_at=report_proposition_debut_at,fin_at=report_proposition_fin_at,
          statut='confirme',hold_until=NULL,traite_par=report_proposition_par,traite_le=now(),
          report_proposition_debut_at=NULL,report_proposition_fin_at=NULL,
          report_proposition_statut=NULL,report_proposition_motif=NULL,report_proposition_par=NULL,
          report_contreproposition_debut_at=NULL,report_contreproposition_fin_at=NULL,
          report_contreproposition_par=NULL,
          rappel_24h_envoye_le=NULL,rappel_1h_envoye_le=NULL,modifie_le=now()
      WHERE id=p_rdv_id RETURNING * INTO v_rdv;
      INSERT INTO public.rdv_pastoraux_evenements(rdv_id,acteur_id,action,details)
      VALUES(v_rdv.id,v_me,'report_proposition_acceptee',
        jsonb_build_object('ancienne_date',v_old,'nouvelle_date',v_rdv.debut_at));
      FOR v_dest IN SELECT DISTINCT m.id FROM public.members m
        WHERE m.compte_actif=true AND m.statut='membre' AND m.user_id IS NOT NULL
          AND (EXISTS(SELECT 1 FROM public.member_functions f WHERE f.member_id=m.id AND f.fonction='Pasteur')
            OR EXISTS(SELECT 1 FROM public.member_permissions p WHERE p.member_id=m.id AND p.permission='gerer_rendez_vous_pastoraux'))
      LOOP
        PERFORM public.sion_notifier_rdv_pastoral(v_dest.id,'Report accepté',
          'Le membre a accepté la nouvelle date proposée pour son rendez-vous.',v_rdv.id,'report_accepte_demandeur');
      END LOOP;
    ELSE
      IF p_contreproposition_debut IS NULL OR p_contreproposition_debut<now()+interval '48 hours' THEN
        RAISE EXCEPTION 'La contre-proposition doit être située au moins 48 heures à l’avance.';
      END IF;
      PERFORM pg_advisory_xact_lock(hashtext((p_contreproposition_debut AT TIME ZONE 'Africa/Abidjan')::date::text)::bigint);
      v_local:=p_contreproposition_debut AT TIME ZONE 'Africa/Abidjan';
      v_jour:=extract(dow FROM v_local)::smallint;v_heure:=v_local::time;
      SELECT * INTO v_dispo FROM public.rdv_pastoraux_disponibilites d
      WHERE d.actif=true AND d.jour_semaine=v_jour AND v_heure>=d.heure_debut
        AND v_heure+make_interval(mins=>d.duree_minutes)<=d.heure_fin
        AND (d.pause_debut IS NULL OR NOT(v_heure<d.pause_fin AND v_heure+make_interval(mins=>d.duree_minutes)>d.pause_debut))
        AND mod(extract(epoch FROM(v_heure-d.heure_debut))/60,d.duree_minutes)=0
      ORDER BY d.heure_debut LIMIT 1;
      IF NOT FOUND THEN RAISE EXCEPTION 'Cette contre-proposition ne correspond pas aux disponibilités du Pasteur.'; END IF;
      v_fin:=p_contreproposition_debut+make_interval(mins=>v_dispo.duree_minutes);
      IF EXISTS(SELECT 1 FROM public.rdv_pastoraux_blocages b WHERE tstzrange(b.debut_at,b.fin_at,'[)') && tstzrange(p_contreproposition_debut,v_fin,'[)')) THEN
        RAISE EXCEPTION 'Cette période est bloquée.';
      END IF;
      IF EXISTS(SELECT 1 FROM public.rdv_pastoraux r WHERE r.id<>p_rdv_id
        AND (r.statut IN ('confirme','reporte') OR (r.statut='en_attente' AND r.hold_until>now()))
        AND tstzrange(r.debut_at,r.fin_at,'[)') && tstzrange(p_contreproposition_debut,v_fin,'[)')) THEN
        RAISE EXCEPTION 'Ce créneau est déjà occupé.';
      END IF;
      IF EXISTS(SELECT 1 FROM public.rdv_pastoraux r WHERE r.id<>p_rdv_id AND r.report_proposition_statut IS NOT NULL
        AND tstzrange(r.report_proposition_debut_at,r.report_proposition_fin_at,'[)') && tstzrange(p_contreproposition_debut,v_fin,'[)')) THEN
        RAISE EXCEPTION 'Ce créneau fait déjà l’objet d’une autre proposition.';
      END IF;
      UPDATE public.rdv_pastoraux
      SET report_proposition_debut_at=p_contreproposition_debut,
          report_proposition_fin_at=v_fin,report_proposition_statut='attente_pasteur',
          report_contreproposition_debut_at=p_contreproposition_debut,
          report_contreproposition_fin_at=v_fin,report_contreproposition_par=v_me,
          modifie_le=now()
      WHERE id=p_rdv_id RETURNING * INTO v_rdv;
      INSERT INTO public.rdv_pastoraux_evenements(rdv_id,acteur_id,action,details)
      VALUES(v_rdv.id,v_me,'contreproposition_membre',jsonb_build_object('date_proposee',p_contreproposition_debut));
      FOR v_dest IN SELECT DISTINCT m.id FROM public.members m
        WHERE m.compte_actif=true AND m.statut='membre' AND m.user_id IS NOT NULL
          AND (EXISTS(SELECT 1 FROM public.member_functions f WHERE f.member_id=m.id AND f.fonction='Pasteur')
            OR EXISTS(SELECT 1 FROM public.member_permissions p WHERE p.member_id=m.id AND p.permission='gerer_rendez_vous_pastoraux'))
      LOOP
        PERFORM public.sion_notifier_rdv_pastoral(v_dest.id,'Contre-proposition de rendez-vous',
          'Le membre propose une autre date pour son rendez-vous pastoral. Ouvrez SION pour examiner sa proposition.',
          v_rdv.id,'report_contreproposition_membre');
      END LOOP;
    END IF;
  ELSIF p_decision='accepter_contreproposition' THEN
    IF NOT (public.is_pastor() OR public.has_permission('gerer_rendez_vous_pastoraux'))
       OR v_rdv.report_proposition_statut<>'attente_pasteur' THEN
      RAISE EXCEPTION 'Aucune contre-proposition ne peut être validée par votre compte.' USING ERRCODE='42501';
    END IF;
    v_old:=v_rdv.debut_at;
    UPDATE public.rdv_pastoraux
    SET debut_at=report_contreproposition_debut_at,fin_at=report_contreproposition_fin_at,
        statut='confirme',hold_until=NULL,traite_par=v_me,traite_le=now(),
        report_proposition_debut_at=NULL,report_proposition_fin_at=NULL,
        report_proposition_statut=NULL,report_proposition_motif=NULL,report_proposition_par=NULL,
        report_contreproposition_debut_at=NULL,report_contreproposition_fin_at=NULL,
        report_contreproposition_par=NULL,
        rappel_24h_envoye_le=NULL,rappel_1h_envoye_le=NULL,modifie_le=now()
    WHERE id=p_rdv_id RETURNING * INTO v_rdv;
    INSERT INTO public.rdv_pastoraux_evenements(rdv_id,acteur_id,action,details)
    VALUES(v_rdv.id,v_me,'contreproposition_acceptee_par_pasteur',
      jsonb_build_object('ancienne_date',v_old,'nouvelle_date',v_rdv.debut_at));
    PERFORM public.sion_notifier_rdv_pastoral(v_rdv.demandeur_id,'Contre-proposition acceptée',
      'Le Pasteur a accepté votre contre-proposition. Votre rendez-vous est confirmé à la nouvelle date.',
      v_rdv.id,'report_contreproposition_acceptee');
  ELSE
    RAISE EXCEPTION 'Décision de report inconnue.';
  END IF;
  RETURN v_rdv;
END;
$function$;

DROP FUNCTION IF EXISTS public.lister_rdv_pastoraux();
CREATE FUNCTION public.lister_rdv_pastoraux()
RETURNS TABLE(
 id uuid,demandeur_id uuid,demandeur_nom text,demandeur_prenom text,
 debut_at timestamptz,fin_at timestamptz,format text,motif text,motif_visible_assistant boolean,
 statut text,hold_until timestamptz,traite_par uuid,traite_le timestamptz,motif_decision text,
 annule_par uuid,annule_le timestamptz,cree_le timestamptz,modifie_le timestamptz,
 report_proposition_debut_at timestamptz,report_proposition_fin_at timestamptz,
 report_proposition_statut text,report_proposition_motif text,
 report_contreproposition_debut_at timestamptz,report_contreproposition_fin_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE v_me uuid;
BEGIN
 v_me:=public.current_member_id();
 IF v_me IS NULL OR NOT public.is_active_member() THEN RAISE EXCEPTION 'Accès réservé aux membres actifs.'; END IF;
 IF NOT (public.is_pastor() OR public.has_permission('gerer_rendez_vous_pastoraux')) THEN
  RETURN QUERY SELECT r.id,r.demandeur_id,m.nom,m.prenom,r.debut_at,r.fin_at,r.format,r.motif,
   r.motif_visible_assistant,r.statut,r.hold_until,r.traite_par,r.traite_le,r.motif_decision,
   r.annule_par,r.annule_le,r.cree_le,r.modifie_le,r.report_proposition_debut_at,
   r.report_proposition_fin_at,r.report_proposition_statut,r.report_proposition_motif,
   r.report_contreproposition_debut_at,r.report_contreproposition_fin_at
  FROM public.rdv_pastoraux r JOIN public.members m ON m.id=r.demandeur_id
  WHERE r.demandeur_id=v_me ORDER BY r.debut_at DESC;
 ELSE
  RETURN QUERY SELECT r.id,r.demandeur_id,m.nom,m.prenom,r.debut_at,r.fin_at,r.format,
   CASE WHEN public.is_pastor() OR r.motif_visible_assistant THEN r.motif ELSE NULL END,
   r.motif_visible_assistant,r.statut,r.hold_until,r.traite_par,r.traite_le,r.motif_decision,
   r.annule_par,r.annule_le,r.cree_le,r.modifie_le,r.report_proposition_debut_at,
   r.report_proposition_fin_at,r.report_proposition_statut,r.report_proposition_motif,
   r.report_contreproposition_debut_at,r.report_contreproposition_fin_at
  FROM public.rdv_pastoraux r JOIN public.members m ON m.id=r.demandeur_id ORDER BY r.debut_at ASC;
 END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.lister_creneaux_rdv_pastoral(p_debut date,p_fin date)
RETURNS TABLE(debut_at timestamptz,fin_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE v_me uuid;
BEGIN
 v_me:=public.current_member_id();
 IF v_me IS NULL OR NOT public.is_active_member() THEN RAISE EXCEPTION 'Accès réservé aux membres actifs.'; END IF;
 IF p_debut IS NULL OR p_fin IS NULL OR p_fin<p_debut OR p_fin>p_debut+interval '31 days' THEN
  RAISE EXCEPTION 'La période de recherche doit couvrir au maximum 31 jours.';
 END IF;
 RETURN QUERY
 SELECT slots.debut_at,slots.debut_at+make_interval(mins=>slots.duree_minutes)
 FROM (
  SELECT ((d.jour_date::date+d.heure_debut)+((g.n*d.duree_minutes)||' minutes')::interval) AT TIME ZONE 'Africa/Abidjan' AS debut_at,
   d.duree_minutes,d.pause_debut,d.pause_fin
  FROM (
   SELECT cal.jour_date,dis.heure_debut,dis.heure_fin,dis.duree_minutes,dis.pause_debut,dis.pause_fin
   FROM generate_series(p_debut::timestamp,p_fin::timestamp,interval '1 day') cal(jour_date)
   JOIN public.rdv_pastoraux_disponibilites dis ON dis.actif=true AND dis.jour_semaine=extract(dow FROM cal.jour_date)::smallint
  ) d
  CROSS JOIN LATERAL generate_series(0,floor(extract(epoch FROM(d.heure_fin-d.heure_debut))/60/d.duree_minutes)::integer-1) g(n)
 ) slots
 WHERE slots.debut_at>=now()+interval '48 hours'
  AND (slots.pause_debut IS NULL OR NOT (
   (slots.debut_at AT TIME ZONE 'Africa/Abidjan')::time<slots.pause_fin
   AND (slots.debut_at AT TIME ZONE 'Africa/Abidjan')::time+make_interval(mins=>slots.duree_minutes)>slots.pause_debut))
  AND NOT EXISTS(SELECT 1 FROM public.rdv_pastoraux_blocages b
   WHERE tstzrange(b.debut_at,b.fin_at,'[)') && tstzrange(slots.debut_at,slots.debut_at+make_interval(mins=>slots.duree_minutes),'[)'))
  AND NOT EXISTS(SELECT 1 FROM public.rdv_pastoraux r
   WHERE (r.statut IN ('confirme','reporte') OR (r.statut='en_attente' AND r.hold_until>now()))
    AND tstzrange(r.debut_at,r.fin_at,'[)') && tstzrange(slots.debut_at,slots.debut_at+make_interval(mins=>slots.duree_minutes),'[)'))
  AND NOT EXISTS(SELECT 1 FROM public.rdv_pastoraux r
   WHERE r.report_proposition_statut IS NOT NULL
    AND tstzrange(r.report_proposition_debut_at,r.report_proposition_fin_at,'[)') && tstzrange(slots.debut_at,slots.debut_at+make_interval(mins=>slots.duree_minutes),'[)'))
 ORDER BY slots.debut_at;
END;
$function$;

REVOKE ALL ON FUNCTION public.proposer_report_rdv_pastoral(uuid,timestamptz,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.repondre_proposition_report_rdv_pastoral(uuid,text,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.proposer_report_rdv_pastoral(uuid,timestamptz,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.repondre_proposition_report_rdv_pastoral(uuid,text,timestamptz) TO authenticated;
REVOKE ALL ON FUNCTION public.lister_rdv_pastoraux() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.lister_rdv_pastoraux() TO authenticated;
REVOKE ALL ON FUNCTION public.lister_creneaux_rdv_pastoral(date,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.lister_creneaux_rdv_pastoral(date,date) TO authenticated;