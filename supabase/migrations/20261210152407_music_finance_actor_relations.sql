-- Relations pour afficher les auteurs des opérations financières.
alter table public.music_member_dues add constraint music_member_dues_created_by_fkey foreign key(created_by) references public.members(id);
alter table public.music_contribution_entries add constraint music_contribution_entries_recorded_by_fkey foreign key(recorded_by) references public.members(id);
alter table public.music_finance_authorization_events add constraint music_finance_authorization_events_actor_id_fkey foreign key(actor_id) references public.members(id);
alter table public.music_member_dues_events add constraint music_member_dues_events_actor_id_fkey foreign key(actor_id) references public.members(id);
alter table public.music_contribution_entry_events add constraint music_contribution_entry_events_actor_id_fkey foreign key(actor_id) references public.members(id);