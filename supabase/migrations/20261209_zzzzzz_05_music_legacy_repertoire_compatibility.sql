-- Backward compatibility for clients still using the previous v29 interface.
INSERT INTO public.music_reference_items(category,code,label,actif,ordre)
VALUES('moment','sortie','Offrande (compatibilité ancienne version)',true,999)
ON CONFLICT(category,code) DO UPDATE SET actif=true,label=EXCLUDED.label,updated_at=now();

CREATE OR REPLACE FUNCTION public.valider_repertoire_musique(p_programme_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_moment text; v_count integer;
BEGIN
 IF NOT public.peut_preparer_repertoire_musique(p_programme_id) THEN
  RAISE EXCEPTION 'Seul un Lead du programme ou le responsable musical peut valider ce répertoire.';
 END IF;
 SELECT count(DISTINCT pp.type_lead),min(pp.type_lead)
 INTO v_count,v_moment
 FROM public.music_programme_participants pp
 WHERE pp.programme_id=p_programme_id AND pp.role='lead';
 IF v_count<>1 THEN
  RAISE EXCEPTION 'Cette version de SION ne gère pas encore la validation séparée des moments. Actualisez l’application pour continuer.';
 END IF;
 PERFORM public.valider_moment_repertoire_musique(p_programme_id,v_moment);
END;
$function$;
REVOKE ALL ON FUNCTION public.valider_repertoire_musique(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.valider_repertoire_musique(uuid) TO authenticated;
