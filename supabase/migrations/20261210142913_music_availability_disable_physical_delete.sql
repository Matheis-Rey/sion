drop policy if exists music_availability_delete on public.music_availability;
revoke delete on public.music_availability from anon, authenticated;