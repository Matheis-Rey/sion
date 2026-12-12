-- Assistants can process appointments but must not receive hidden request reasons
-- in the composite row returned by the decision RPC.
CREATE OR REPLACE FUNCTION public.traiter_rdv_pastoral_securise(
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
  v_rdv := public.traiter_rdv_pastoral(p_rdv_id,p_action,p_nouveau_debut,p_motif);
  IF NOT public.is_pastor() AND NOT v_rdv.motif_visible_assistant THEN
    v_rdv.motif := NULL;
  END IF;
  RETURN v_rdv;
END;
$function$;

REVOKE ALL ON FUNCTION public.traiter_rdv_pastoral(uuid,text,timestamptz,text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.traiter_rdv_pastoral_securise(uuid,text,timestamptz,text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.traiter_rdv_pastoral_securise(uuid,text,timestamptz,text)
  TO authenticated;
