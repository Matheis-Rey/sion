-- The view itself stays SECURITY INVOKER. A narrowly scoped reader function performs
-- the authorized filtering and masks anonymous author IDs.
CREATE OR REPLACE FUNCTION public.lister_temoignages_visibles()
RETURNS TABLE(
  id uuid,auteur_id uuid,type_temoignage text,contenu_texte text,audio_path text,
  afficher_nom boolean,statut text,soumis_le timestamptz,decision_par uuid,
  decision_le timestamptz,motif_refus text,publie_le timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
  SELECT
    t.id,
    CASE
      WHEN t.afficher_nom OR t.auteur_id=public.current_member_id()
        OR public.is_pastor() OR public.has_permission('gerer_temoignages')
      THEN t.auteur_id ELSE NULL::uuid
    END,
    t.type_temoignage,t.contenu_texte,t.audio_path,t.afficher_nom,t.statut,
    t.soumis_le,t.decision_par,t.decision_le,t.motif_refus,t.publie_le
  FROM public.temoignages t
  WHERE public.is_active_member()
    AND (
      t.auteur_id=public.current_member_id()
      OR t.statut='valide'
      OR (t.statut IN ('en_attente','refuse')
          AND (public.is_pastor() OR public.has_permission('gerer_temoignages')))
    )
  ORDER BY t.soumis_le DESC;
$function$;

REVOKE ALL ON FUNCTION public.lister_temoignages_visibles() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lister_temoignages_visibles() TO authenticated;

CREATE OR REPLACE VIEW public.temoignages_visibles
WITH (security_invoker=true, security_barrier=true)
AS SELECT * FROM public.lister_temoignages_visibles();

GRANT SELECT ON public.temoignages_visibles TO authenticated;
