-- Keep the deployed catalogue form compatible while enforcing member, link and metadata checks.
DROP POLICY IF EXISTS music_group_songs_insert ON public.music_songs;
CREATE POLICY music_group_songs_insert
ON public.music_songs
FOR INSERT TO authenticated
WITH CHECK (
  private.is_music_member()
  AND actif IS TRUE
  AND char_length(btrim(titre)) BETWEEN 1 AND 200
  AND lien_externe IS NOT NULL
  AND char_length(lien_externe)<=1000
  AND left(lower(lien_externe),8)='https://'
  AND lower(split_part(split_part(lien_externe,'://',2),'/',1)) IN (
    'youtube.com','www.youtube.com','m.youtube.com','youtu.be',
    'tiktok.com','www.tiktok.com','facebook.com','www.facebook.com','m.facebook.com','fb.watch'
  )
  AND (tonalite IS NULL OR tonalite IN ('Do','Do dièse','Ré','Ré dièse','Mi','Fa','Fa dièse','Sol','Sol dièse','La','La dièse','Si'))
  AND COALESCE(mode,'majeur') IN ('majeur','mineur')
);
GRANT INSERT ON public.music_songs TO authenticated;
