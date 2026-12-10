-- Autoriser chaque membre à consulter l'historique de ses propres cotisations.
drop policy if exists music_member_dues_events_read on public.music_member_dues_events;
create policy music_member_dues_events_read on public.music_member_dues_events for select to authenticated
using(member_id=public.current_member_id() or private.is_music_finance_operator() or (public.session_ok() and public.is_pastor()));
drop policy if exists music_contribution_entry_events_read on public.music_contribution_entry_events;
create policy music_contribution_entry_events_read on public.music_contribution_entry_events for select to authenticated
using(member_id=public.current_member_id() or private.is_music_finance_operator() or (public.session_ok() and public.is_pastor()));
