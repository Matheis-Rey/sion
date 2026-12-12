-- Le département Comptabilité garde son propre livre départemental.
-- Être responsable de Comptabilité ne donne PAS accès à la caisse centrale de l'Église.
-- L'accès au livre central reste réservé au Pasteur et aux permissions centrales explicites.
CREATE OR REPLACE FUNCTION public.has_permission(p text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  SELECT public.session_ok() AND (
    public.is_pastor()
    OR EXISTS (
      SELECT 1
      FROM public.members m
      JOIN public.member_permissions mp ON mp.member_id = m.id
      WHERE m.user_id = auth.uid()
        AND m.compte_actif
        AND m.statut = 'membre'
        AND mp.permission = p
    )
  );
$function$;
