
-- Présences, autorisations de pointage, disponibilités et journal d'audit du Groupe musical.
create table if not exists public.music_attendance_authorizations (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete restrict,
  granted_by uuid not null references public.members(id) on delete restrict,
  granted_at timestamptz not null default now(),
  revoked_by uuid references public.members(id) on delete restrict,
  revoked_at timestamptz,
  constraint music_attendance_auth_revocation_pair check (
    (revoked_at is null and revoked_by is null) or
    (revoked_at is not null and revoked_by is not null)
  )
);
create unique index if not exists music_attendance_one_active_authorization
  on public.music_attendance_authorizations(member_id) where revoked_at is null;

create table if not exists public.music_attendance (
  id uuid primary key default gen_random_uuid(),
  programme_id uuid not null references public.music_programmes(id) on delete restrict,
  member_id uuid not null references public.members(id) on delete restrict,
  status text not null check (status in ('present','absent','retard')),
  marked_by uuid not null references public.members(id) on delete restrict,
  marked_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(programme_id, member_id)
);
create table if not exists public.music_attendance_events (
  id uuid primary key default gen_random_uuid(),
  attendance_id uuid not null references public.music_attendance(id) on delete restrict,
  programme_id uuid not null references public.music_programmes(id) on delete restrict,
  member_id uuid not null references public.members(id) on delete restrict,
  old_status text,
  new_status text not null check (new_status in ('present','absent','retard')),
  actor_id uuid not null references public.members(id) on delete restrict,
  event_at timestamptz not null default now(),
  action text not null check (action in ('creation','correction'))
);
create table if not exists public.music_attendance_authorization_events (
  id uuid primary key default gen_random_uuid(),
  authorization_id uuid not null references public.music_attendance_authorizations(id) on delete restrict,
  member_id uuid not null references public.members(id) on delete restrict,
  action text not null check (action in ('autorisation_accordee','autorisation_retiree')),
  actor_id uuid not null references public.members(id) on delete restrict,
  event_at timestamptz not null default now()
);
create table if not exists public.music_availability (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete restrict,
  availability_date date not null,
  starts_at time not null,
  ends_at time not null,
  status text not null check (status in ('disponible','indisponible')),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint music_availability_valid_slot check (starts_at < ends_at)
);
create index if not exists music_availability_date_member_idx
  on public.music_availability(availability_date, member_id, starts_at, ends_at);
create table if not exists public.music_availability_events (
  id uuid primary key default gen_random_uuid(),
  availability_id uuid not null references public.music_availability(id) on delete restrict,
  member_id uuid not null references public.members(id) on delete restrict,
  old_status text,
  new_status text not null check (new_status in ('disponible','indisponible')),
  old_date date,
  new_date date not null,
  old_starts_at time,
  new_starts_at time not null,
  old_ends_at time,
  new_ends_at time not null,
  actor_id uuid not null references public.members(id) on delete restrict,
  event_at timestamptz not null default now(),
  action text not null check (action in ('creation','modification','suppression'))
);

create or replace function private.is_music_attendance_operator()
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.session_ok() and private.is_music_member() and (
    exists (select 1 from public.department_leaders dl
      where dl.member_id = public.current_member_id()
        and dl.department_id = 1 and dl.statut = 'actif')
    or exists (select 1 from public.music_attendance_authorizations a
      where a.member_id = public.current_member_id() and a.revoked_at is null)
  );
$$;
create or replace function private.is_music_attendance_manager()
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.session_ok() and private.is_music_member()
    and exists (select 1 from public.department_leaders dl
      where dl.member_id = public.current_member_id()
        and dl.department_id = 1 and dl.statut = 'actif');
$$;

create or replace function private.guard_music_attendance()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_actor uuid; v_start timestamp;
begin
  if not private.is_music_attendance_operator() then
    raise exception 'Vous n’êtes pas autorisé à effectuer ou corriger un pointage.' using errcode = '42501';
  end if;
  v_actor := public.current_member_id();
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.member_departments md
      join public.members m on m.id = md.member_id
      where md.member_id = new.member_id and md.department_id = 1
        and m.compte_actif and m.statut = 'membre') then
      raise exception 'Ce membre ne fait pas partie du groupe musical.';
    end if;
    new.marked_by := v_actor; new.marked_at := now(); new.updated_at := now();
  else
    new.marked_by := v_actor; new.updated_at := now();
  end if;
  if new.status = 'retard' then
    select (mp.date_programme + mp.heure_debut) into v_start
      from public.music_programmes mp where mp.id = new.programme_id;
    if v_start is null or (now() at time zone 'Africa/Abidjan') <= v_start then
      raise exception 'Le statut En retard ne peut être enregistré qu’après l’heure de début du programme.';
    end if;
  end if;
  return new;
end;
$$;
create or replace function private.log_music_attendance()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.music_attendance_events
    (attendance_id, programme_id, member_id, old_status, new_status, actor_id, action)
  values (new.id, new.programme_id, new.member_id,
    case when tg_op = 'UPDATE' then old.status else null end,
    new.status, new.marked_by,
    case when tg_op = 'UPDATE' then 'correction' else 'creation' end);
  return new;
end;
$$;
create or replace function private.log_music_attendance_authorization()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.music_attendance_authorization_events
      (authorization_id, member_id, action, actor_id)
    values (new.id, new.member_id, 'autorisation_accordee', new.granted_by);
  elsif old.revoked_at is null and new.revoked_at is not null then
    insert into public.music_attendance_authorization_events
      (authorization_id, member_id, action, actor_id)
    values (new.id, new.member_id, 'autorisation_retiree', new.revoked_by);
  end if;
  return new;
end;
$$;
create or replace function private.guard_music_attendance_authorization()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_music_attendance_manager() then
    raise exception 'Seul le responsable musical peut gérer les autorisations de pointage.' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    if new.member_id = public.current_member_id() then
      raise exception 'Le responsable musical dispose déjà de cette autorisation.';
    end if;
    if not exists (select 1 from public.member_departments md
      join public.members m on m.id = md.member_id
      where md.member_id = new.member_id and md.department_id = 1
        and m.compte_actif and m.statut = 'membre') then
      raise exception 'La personne désignée doit être membre actif du groupe musical.';
    end if;
    new.granted_by := public.current_member_id(); new.granted_at := now();
    new.revoked_by := null; new.revoked_at := null;
  else
    if old.revoked_at is not null then raise exception 'Cette autorisation a déjà été retirée.'; end if;
    new.member_id := old.member_id; new.granted_by := old.granted_by;
    new.granted_at := old.granted_at; new.revoked_by := public.current_member_id();
    new.revoked_at := now();
  end if;
  return new;
end;
$$;
create or replace function private.guard_music_availability()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if not public.session_ok() or not private.is_music_member()
    or public.current_member_id() <> coalesce(new.member_id, old.member_id) then
    raise exception 'Vous ne pouvez modifier que vos propres disponibilités.' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create or replace function private.log_music_availability()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.music_availability_events
    (availability_id, member_id, old_status, new_status, old_date, new_date,
     old_starts_at, new_starts_at, old_ends_at, new_ends_at, actor_id, action)
  values (coalesce(new.id, old.id), coalesce(new.member_id, old.member_id),
    case when tg_op = 'INSERT' then null else old.status end,
    case when tg_op = 'DELETE' then old.status else new.status end,
    case when tg_op = 'INSERT' then null else old.availability_date end,
    case when tg_op = 'DELETE' then old.availability_date else new.availability_date end,
    case when tg_op = 'INSERT' then null else old.starts_at end,
    case when tg_op = 'DELETE' then old.starts_at else new.starts_at end,
    case when tg_op = 'INSERT' then null else old.ends_at end,
    case when tg_op = 'DELETE' then old.ends_at else new.ends_at end,
    public.current_member_id(),
    case when tg_op = 'INSERT' then 'creation'
         when tg_op = 'DELETE' then 'suppression' else 'modification' end);
  return coalesce(new, old);
end;
$$;

drop trigger if exists music_attendance_guard on public.music_attendance;
create trigger music_attendance_guard before insert or update on public.music_attendance
for each row execute function private.guard_music_attendance();
drop trigger if exists music_attendance_log on public.music_attendance;
create trigger music_attendance_log after insert or update on public.music_attendance
for each row execute function private.log_music_attendance();
drop trigger if exists music_attendance_authorization_guard on public.music_attendance_authorizations;
create trigger music_attendance_authorization_guard before insert or update on public.music_attendance_authorizations
for each row execute function private.guard_music_attendance_authorization();
drop trigger if exists music_attendance_authorization_log on public.music_attendance_authorizations;
create trigger music_attendance_authorization_log after insert or update on public.music_attendance_authorizations
for each row execute function private.log_music_attendance_authorization();
drop trigger if exists music_availability_guard on public.music_availability;
create trigger music_availability_guard before insert or update on public.music_availability
for each row execute function private.guard_music_availability();
drop trigger if exists music_availability_log on public.music_availability;
create trigger music_availability_log after insert or update or delete on public.music_availability
for each row execute function private.log_music_availability();

alter table public.music_attendance_authorizations enable row level security;
alter table public.music_attendance enable row level security;
alter table public.music_attendance_events enable row level security;
alter table public.music_attendance_authorization_events enable row level security;
alter table public.music_availability enable row level security;
alter table public.music_availability_events enable row level security;

drop policy if exists music_attendance_authorizations_read on public.music_attendance_authorizations;
create policy music_attendance_authorizations_read on public.music_attendance_authorizations
for select to authenticated using (private.is_music_member() or (public.session_ok() and public.is_pastor()));
drop policy if exists music_attendance_authorizations_insert on public.music_attendance_authorizations;
create policy music_attendance_authorizations_insert on public.music_attendance_authorizations
for insert to authenticated with check (private.is_music_attendance_manager());
drop policy if exists music_attendance_authorizations_update on public.music_attendance_authorizations;
create policy music_attendance_authorizations_update on public.music_attendance_authorizations
for update to authenticated using (private.is_music_attendance_manager()) with check (private.is_music_attendance_manager());

drop policy if exists music_attendance_read on public.music_attendance;
create policy music_attendance_read on public.music_attendance
for select to authenticated using (private.is_music_member() or (public.session_ok() and public.is_pastor()));
drop policy if exists music_attendance_insert on public.music_attendance;
create policy music_attendance_insert on public.music_attendance
for insert to authenticated with check (private.is_music_attendance_operator());
drop policy if exists music_attendance_update on public.music_attendance;
create policy music_attendance_update on public.music_attendance
for update to authenticated using (private.is_music_attendance_operator()) with check (private.is_music_attendance_operator());

drop policy if exists music_attendance_events_read on public.music_attendance_events;
create policy music_attendance_events_read on public.music_attendance_events
for select to authenticated using (private.is_music_member() or (public.session_ok() and public.is_pastor()));
drop policy if exists music_attendance_authorization_events_read on public.music_attendance_authorization_events;
create policy music_attendance_authorization_events_read on public.music_attendance_authorization_events
for select to authenticated using (private.is_music_member() or (public.session_ok() and public.is_pastor()));

drop policy if exists music_availability_read on public.music_availability;
create policy music_availability_read on public.music_availability
for select to authenticated using (private.is_music_member() or (public.session_ok() and public.is_pastor()));
drop policy if exists music_availability_insert on public.music_availability;
create policy music_availability_insert on public.music_availability
for insert to authenticated with check (private.is_music_member() and member_id = public.current_member_id());
drop policy if exists music_availability_update on public.music_availability;
create policy music_availability_update on public.music_availability
for update to authenticated using (private.is_music_member() and member_id = public.current_member_id())
with check (private.is_music_member() and member_id = public.current_member_id());
drop policy if exists music_availability_delete on public.music_availability;
create policy music_availability_delete on public.music_availability
for delete to authenticated using (private.is_music_member() and member_id = public.current_member_id());
drop policy if exists music_availability_events_read on public.music_availability_events;
create policy music_availability_events_read on public.music_availability_events
for select to authenticated using (private.is_music_member() or (public.session_ok() and public.is_pastor()));

revoke all on public.music_attendance_authorizations, public.music_attendance,
  public.music_attendance_events, public.music_attendance_authorization_events,
  public.music_availability, public.music_availability_events from anon, authenticated;
grant select, insert, update on public.music_attendance_authorizations to authenticated;
grant select, insert, update on public.music_attendance to authenticated;
grant select on public.music_attendance_events, public.music_attendance_authorization_events to authenticated;
grant select, insert, update, delete on public.music_availability to authenticated;
grant select on public.music_availability_events to authenticated;
grant usage on schema private to authenticated;
grant execute on function private.is_music_attendance_operator() to authenticated;
grant execute on function private.is_music_attendance_manager() to authenticated;
