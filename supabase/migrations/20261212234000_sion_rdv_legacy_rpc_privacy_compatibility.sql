-- Keep the pre-existing RPC name working for deployed clients, but mask private reasons.
DO $rename$
BEGIN
  IF to_regprocedure('public.traiter_rdv_pastoral(uuid,text,timestamp with time zone,text)') IS NOT NULL
     AND to_regprocedure('public.traiter_rdv_pastoral_unfiltered(uuid,text,timestamp with time zone,text)') IS NULL THEN
    EXECUTE 'ALTER FUNCTION public.traiter_rdv_pastoral(uuid,text,timestamptz,text) RENAME TO traiter_rdv_pastoral_unfiltered';
  END IF;
END;
$rename$;

CREATE OR REPLACE FUNCTION public.traiter_rdv_pastoral(
  p_rdv_id uuid,
  p_action text,
  p_nouveau_debut timestamptz DEFAULT NULL,
  p_motif text DEFAULT NULL
)
RETURNS public.rdv_pastoraux
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_rdv public.rdv_pastoraux;
BEGIN
  v_rdv := public.traiter_rdv_pastoral_unfiltered(p_rdv_id,p_action,p_nouveau_debut,p_motif);
  IF NOT public.is_pastor() AND NOT v_rdv.motif_visible_assistant THEN
    v_rdv.motif := NULL;
  END IF;
  RETURN v_rdv;
END;
$function$;

REVOKE ALL ON FUNCTION public.traiter_rdv_pastoral_unfiltered(uuid,text,timestamptz,text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.traiter_rdv_pastoral(uuid,text,timestamptz,text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.traiter_rdv_pastoral(uuid,text,timestamptz,text)
  TO authenticated;
