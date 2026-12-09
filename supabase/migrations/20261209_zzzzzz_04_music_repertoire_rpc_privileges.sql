-- Keep the legacy RPC callable for the currently deployed v29 client.
REVOKE ALL ON FUNCTION public.valider_moment_repertoire_musique(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.valider_moment_repertoire_musique(uuid,text) TO authenticated;
REVOKE ALL ON FUNCTION public.valider_repertoire_musique(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.valider_repertoire_musique(uuid) TO authenticated;
