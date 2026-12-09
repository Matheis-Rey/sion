-- Any change to a moment's song list invalidates that moment's previous approval.
CREATE OR REPLACE FUNCTION private.reset_music_moment_validation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
 IF TG_OP='INSERT' THEN
  DELETE FROM public.music_repertoire_moment_validations
  WHERE programme_id=NEW.programme_id AND type_moment=NEW.type_prestation;
  RETURN NEW;
 ELSIF TG_OP='DELETE' THEN
  DELETE FROM public.music_repertoire_moment_validations
  WHERE programme_id=OLD.programme_id AND type_moment=OLD.type_prestation;
  RETURN OLD;
 ELSE
  IF OLD.programme_id IS DISTINCT FROM NEW.programme_id OR OLD.type_prestation IS DISTINCT FROM NEW.type_prestation
     OR OLD.song_id IS DISTINCT FROM NEW.song_id THEN
   DELETE FROM public.music_repertoire_moment_validations
   WHERE (programme_id=OLD.programme_id AND type_moment=OLD.type_prestation)
      OR (programme_id=NEW.programme_id AND type_moment=NEW.type_prestation);
  END IF;
  RETURN NEW;
 END IF;
END;
$function$;

DROP TRIGGER IF EXISTS trg_reset_music_moment_validation ON public.music_song_occurrences;
CREATE TRIGGER trg_reset_music_moment_validation
AFTER INSERT OR DELETE OR UPDATE OF programme_id,type_prestation,song_id
ON public.music_song_occurrences
FOR EACH ROW EXECUTE FUNCTION private.reset_music_moment_validation();
