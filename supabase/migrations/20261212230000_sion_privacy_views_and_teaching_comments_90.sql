-- Keep anonymous testimony authors hidden even from direct PostgREST table queries.
ALTER VIEW public.temoignages_visibles
  SET (security_invoker = false, security_barrier = true);

REVOKE SELECT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON TABLE public.temoignages FROM authenticated, anon, PUBLIC;
GRANT INSERT ON TABLE public.temoignages TO authenticated;

-- Appointment reasons must be read through the RPC that applies motif visibility rules.
REVOKE ALL PRIVILEGES ON TABLE public.rdv_pastoraux FROM authenticated, anon, PUBLIC;
REVOKE ALL PRIVILEGES ON TABLE public.rdv_pastoraux_evenements FROM authenticated, anon, PUBLIC;

-- The agreed maximum comment length for media teachings is 90 characters.
ALTER TABLE public.mediatheque_enseignement_commentaires
  DROP CONSTRAINT IF EXISTS mediatheque_enseignement_commentaires_contenu_check;
ALTER TABLE public.mediatheque_enseignement_commentaires
  ADD CONSTRAINT mediatheque_enseignement_commentaires_contenu_check
  CHECK (char_length(btrim(contenu)) BETWEEN 1 AND 90);
