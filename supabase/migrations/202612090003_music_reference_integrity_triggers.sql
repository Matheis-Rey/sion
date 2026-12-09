-- Enforce the configurable reference catalogue for every participant write.
INSERT INTO public.music_reference_items(category,code,label,actif,ordre) VALUES
 ('instrument','soliste','Soliste',false,900),
 ('instrument','guitariste','Guitariste',false,901),
 ('instrument','pianiste_legacy','Pianiste (ancien code)',false,902),
 ('instrument','batterie','Batterie (ancien code)',false,903),
 ('instrument','piano','Piano (ancien code)',false,904),
 ('instrument','guitare_solo','Guitare solo (ancien code)',false,905),
 ('instrument','guitare_rythmique','Guitare rythmique (ancien code)',false,906),
 ('instrument','basse','Basse (ancien code)',false,907)
ON CONFLICT(category,code) DO NOTHING;

ALTER TABLE public.music_programme_participants
 ADD CONSTRAINT music_participant_role_moment_coherence
 CHECK ((role='lead' AND type_lead IS NOT NULL) OR (role<>'lead' AND type_lead IS NULL));

CREATE OR REPLACE FUNCTION private.validate_music_participant_reference()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
 IF NEW.role='lead' THEN
  IF NEW.type_lead IS NULL OR NOT EXISTS(
   SELECT 1 FROM public.music_reference_items ri
   WHERE ri.category='moment' AND ri.code=NEW.type_lead AND ri.actif
  ) THEN RAISE EXCEPTION 'Le moment du Lead doit être actif dans les paramètres du groupe musical.'; END IF;
 ELSE
  IF NEW.type_lead IS NOT NULL THEN RAISE EXCEPTION 'Seul un Lead peut recevoir un moment de prestation.'; END IF;
  IF NOT EXISTS(
   SELECT 1 FROM public.music_reference_items ri
   WHERE ri.category='instrument' AND ri.code=NEW.role AND ri.actif
  ) THEN RAISE EXCEPTION 'Cet instrument ou rôle n’est plus actif dans les paramètres du groupe musical.'; END IF;
 END IF;
 RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_validate_music_participant_reference ON public.music_programme_participants;
CREATE TRIGGER trg_validate_music_participant_reference
BEFORE INSERT OR UPDATE OF role,type_lead ON public.music_programme_participants
FOR EACH ROW EXECUTE FUNCTION private.validate_music_participant_reference();

CREATE OR REPLACE FUNCTION private.validate_music_occurrence_reference()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
 IF NOT EXISTS(
  SELECT 1 FROM public.music_reference_items ri
  WHERE ri.category='moment' AND ri.code=NEW.type_prestation
 ) THEN RAISE EXCEPTION 'Moment de chant inconnu dans les paramètres du groupe musical.'; END IF;
 RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_validate_music_occurrence_reference ON public.music_song_occurrences;
CREATE TRIGGER trg_validate_music_occurrence_reference
BEFORE INSERT OR UPDATE OF type_prestation ON public.music_song_occurrences
FOR EACH ROW EXECUTE FUNCTION private.validate_music_occurrence_reference();
