-- Historique des événements et rédaction sécurisée des bilans.
ALTER TABLE public.evenements
  ADD COLUMN IF NOT EXISTS bilan text,
  ADD COLUMN IF NOT EXISTS bilan_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS bilan_updated_by uuid REFERENCES public.members(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.evenement_rapporteurs (
  evenement_id uuid NOT NULL REFERENCES public.evenements(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (evenement_id, member_id)
);

CREATE INDEX IF NOT EXISTS evenement_rapporteurs_member_idx
  ON public.evenement_rapporteurs(member_id);

ALTER TABLE public.evenement_rapporteurs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.evenement_rapporteurs FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.peut_rediger_bilan_evenement(p_event_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT auth.uid() IS NOT NULL
    AND public.is_active_member()
    AND (
      public.is_pastor()
      OR EXISTS (
        SELECT 1 FROM public.evenements e
        WHERE e.id = p_event_id
          AND e.cree_par = public.current_member_id()
      )
      OR EXISTS (
        SELECT 1 FROM public.evenement_rapporteurs er
        WHERE er.evenement_id = p_event_id
          AND er.member_id = public.current_member_id()
      )
    );
$function$;

CREATE OR REPLACE FUNCTION private.lister_rapporteurs_evenement(p_event_id uuid)
RETURNS uuid[]
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_ids uuid[];
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_active_member()
     OR NOT (
       public.is_pastor()
       OR public.has_permission('gerer_evenements')
       OR EXISTS (
         SELECT 1 FROM public.evenements e
         WHERE e.id = p_event_id AND e.cree_par = public.current_member_id()
       )
     ) THEN
    RAISE EXCEPTION 'Accès à la désignation des rapporteurs refusé.' USING ERRCODE='42501';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.evenements WHERE id = p_event_id) THEN
    RAISE EXCEPTION 'Événement introuvable.';
  END IF;

  SELECT COALESCE(array_agg(er.member_id ORDER BY er.member_id), ARRAY[]::uuid[])
    INTO v_ids
  FROM public.evenement_rapporteurs er
  WHERE er.evenement_id = p_event_id;

  RETURN v_ids;
END;
$function$;

CREATE OR REPLACE FUNCTION private.definir_rapporteurs_evenement(
  p_event_id uuid,
  p_member_ids uuid[]
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_active_member()
     OR NOT (
       public.is_pastor()
       OR public.has_permission('gerer_evenements')
       OR EXISTS (
         SELECT 1 FROM public.evenements e
         WHERE e.id = p_event_id AND e.cree_par = public.current_member_id()
       )
     ) THEN
    RAISE EXCEPTION 'Vous ne pouvez pas désigner les rapporteurs de cet événement.' USING ERRCODE='42501';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.evenements WHERE id = p_event_id) THEN
    RAISE EXCEPTION 'Événement introuvable.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(COALESCE(p_member_ids, ARRAY[]::uuid[])) x(id)
    WHERE NOT EXISTS (
      SELECT 1 FROM public.members m
      WHERE m.id = x.id AND m.statut = 'membre' AND m.compte_actif IS TRUE
    )
  ) THEN
    RAISE EXCEPTION 'Un rapporteur sélectionné est invalide ou inactif.';
  END IF;

  DELETE FROM public.evenement_rapporteurs WHERE evenement_id = p_event_id;
  INSERT INTO public.evenement_rapporteurs(evenement_id, member_id)
  SELECT p_event_id, x.id
  FROM (SELECT DISTINCT unnest(COALESCE(p_member_ids, ARRAY[]::uuid[])) AS id) x;
END;
$function$;

CREATE OR REPLACE FUNCTION private.enregistrer_evenement_avec_rapporteurs(
  p_event_id uuid,
  p_titre text,
  p_description text,
  p_date_debut date,
  p_date_fin date,
  p_heure_debut time without time zone,
  p_lieu text,
  p_infos text,
  p_statut text,
  p_department_ids smallint[],
  p_member_ids uuid[],
  p_rapporteur_ids uuid[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_event_id uuid;
BEGIN
  v_event_id := private.enregistrer_evenement(
    p_event_id, p_titre, p_description, p_date_debut, p_date_fin,
    p_heure_debut, p_lieu, p_infos, p_statut, p_department_ids, p_member_ids
  );
  PERFORM private.definir_rapporteurs_evenement(v_event_id, p_rapporteur_ids);
  RETURN v_event_id;
END;
$function$;

CREATE OR REPLACE FUNCTION private.enregistrer_bilan_evenement(
  p_event_id uuid,
  p_bilan text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_member_id uuid;
BEGIN
  v_member_id := public.current_member_id();
  IF auth.uid() IS NULL OR v_member_id IS NULL OR NOT public.is_active_member()
     OR NOT private.peut_rediger_bilan_evenement(p_event_id) THEN
    RAISE EXCEPTION 'Vous n’êtes pas autorisé à rédiger le bilan de cet événement.' USING ERRCODE='42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.evenements e
    WHERE e.id = p_event_id
      AND e.statut <> 'annule'
      AND COALESCE(e.date_fin, e.date_debut) < CURRENT_DATE
  ) THEN
    RAISE EXCEPTION 'Le bilan pourra être rédigé lorsque l’événement sera passé.';
  END IF;

  UPDATE public.evenements
  SET bilan = NULLIF(btrim(COALESCE(p_bilan, '')), ''),
      bilan_updated_at = now(),
      bilan_updated_by = v_member_id,
      updated_at = now()
  WHERE id = p_event_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Événement introuvable.';
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.peut_rediger_bilan_evenement(p_event_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $function$
  SELECT private.peut_rediger_bilan_evenement(p_event_id);
$function$;

CREATE OR REPLACE FUNCTION public.lister_rapporteurs_evenement(p_event_id uuid)
RETURNS uuid[]
LANGUAGE sql
STABLE
SET search_path = ''
AS $function$
  SELECT private.lister_rapporteurs_evenement(p_event_id);
$function$;

CREATE OR REPLACE FUNCTION public.enregistrer_evenement_avec_rapporteurs(
  p_event_id uuid,
  p_titre text,
  p_description text,
  p_date_debut date,
  p_date_fin date,
  p_heure_debut time without time zone,
  p_lieu text,
  p_infos text,
  p_statut text,
  p_department_ids smallint[],
  p_member_ids uuid[],
  p_rapporteur_ids uuid[]
)
RETURNS uuid
LANGUAGE sql
SET search_path = ''
AS $function$
  SELECT private.enregistrer_evenement_avec_rapporteurs(
    p_event_id, p_titre, p_description, p_date_debut, p_date_fin,
    p_heure_debut, p_lieu, p_infos, p_statut, p_department_ids, p_member_ids, p_rapporteur_ids
  );
$function$;

CREATE OR REPLACE FUNCTION public.enregistrer_bilan_evenement(p_event_id uuid, p_bilan text)
RETURNS void
LANGUAGE sql
SET search_path = ''
AS $function$
  SELECT private.enregistrer_bilan_evenement(p_event_id, p_bilan);
$function$;

REVOKE ALL ON FUNCTION private.peut_rediger_bilan_evenement(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.lister_rapporteurs_evenement(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.definir_rapporteurs_evenement(uuid, uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.enregistrer_evenement_avec_rapporteurs(uuid,text,text,date,date,time without time zone,text,text,text,smallint[],uuid[],uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.enregistrer_bilan_evenement(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.peut_rediger_bilan_evenement(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.lister_rapporteurs_evenement(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.definir_rapporteurs_evenement(uuid, uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION private.enregistrer_evenement_avec_rapporteurs(uuid,text,text,date,date,time without time zone,text,text,text,smallint[],uuid[],uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION private.enregistrer_bilan_evenement(uuid,text) TO authenticated;

REVOKE ALL ON FUNCTION public.peut_rediger_bilan_evenement(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.lister_rapporteurs_evenement(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.enregistrer_evenement_avec_rapporteurs(uuid,text,text,date,date,time without time zone,text,text,text,smallint[],uuid[],uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.enregistrer_bilan_evenement(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.peut_rediger_bilan_evenement(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.lister_rapporteurs_evenement(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.enregistrer_evenement_avec_rapporteurs(uuid,text,text,date,date,time without time zone,text,text,text,smallint[],uuid[],uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.enregistrer_bilan_evenement(uuid,text) TO authenticated;
