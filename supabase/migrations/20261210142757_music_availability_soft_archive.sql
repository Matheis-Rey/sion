alter table public.music_availability add column if not exists archived_at timestamptz;
create or replace function private.log_music_availability()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.music_availability_events
    (availability_id, member_id, old_status, new_status, old_date, new_date, old_starts_at, new_starts_at, old_ends_at, new_ends_at, actor_id, action)
  values (new.id, new.member_id, old.status, new.status, old.availability_date, new.availability_date,
    old.starts_at, new.starts_at, old.ends_at, new.ends_at, public.current_member_id(),
    case when old.archived_at is null and new.archived_at is not null then 'suppression'
         when tg_op = 'INSERT' then 'creation' else 'modification' end);
  return new;
end; $$;