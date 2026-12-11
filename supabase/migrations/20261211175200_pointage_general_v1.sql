-- Pointage général par département : sessions, statuts, autorisations nominatives et audit immuable.

create table if not exists public.department_attendance_sessions (
  id uuid primary key default gen_random_uuid(),
  department_id smallint not null references public.departments(id) on delete restrict,
  title text not null default 'Culte' check (char_length(btrim(title)) between 1 and 120),
  service_date date not null,
  start_time time not null,
  created_by uuid not null default public.current_member_id() references public.members(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists department_attendance_sessions_department_date_idx
  on public.department_attendance_sessions(department_id, service_date desc, start_time desc);

create table if not exists public.department_attendance_authorizations (
  id uuid primary key default gen_random_uuid(),
  department_id smallint not null references public.departments(id) on delete restrict,
  member_id uuid not null references public.members(id) on delete restrict,
  granted_by uuid not null references public.members(id) on delete restrict,
  granted_at timestamptz not null default now(),
  revoked_by uuid references public.members(id) on delete restrict,
  revoked_at timestamptz,
  constraint department_attendance_auth_revocation_pair
    check ((revoked_at is null and revoked_by is null) or (revoked_at is not null and revoked_by is not null))
);
create unique index if not exists department_attendance_one_active_authorization
  on public.department_attendance_authorizations(department_id, member_id) where revoked_at is null;

create table if not exists public.department_attendance (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.department_attendance_sessions(id) on delete restrict,
  department_id smallint not null references public.departments(id) on delete restrict,
  member_id uuid not null references public.members(id) on delete restrict,
  status text not null check (status in ('present','absent','retard')),
  marked_by uuid not null references public.members(id) on delete restrict,
  marked_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(session_id, member_id)
);

create table if not exists public.department_attendance_events (
  id uuid primary key default gen_random_uuid(),
  attendance_id uuid not null references public.department_attendance(id) on delete restrict,
  session_id uuid not null references public.department_attendance_sessions(id) on delete restrict,
  department_id smallint not null references public.departments(id) on delete restrict,
  member_id uuid not null references public.members(id) on delete restrict,
  old_status text check (old_status is null or old_status in ('present','absent','retard')),
  new_status text not null check (new_status in ('present','absent','retard')),
  actor_id uuid not null references public.members(id) on delete restrict,
  event_at timestamptz not null default now(),
  action text not null check (action in ('creation','correction'))
);

create table if not exists public.department_attendance_authorization_events (
  id uuid primary key default gen_random_uuid(),
  authorization_id uuid not null references public.department_attendance_authorizations(id) on delete restrict,
  department_id smallint not null references public.departments(id) on delete restrict,
  member_id uuid not null references public.members(id) on delete restrict,
  action text not null check (action in ('autorisation_accordee','autorisation_retiree')),
  actor_id uuid not null references public.members(id) on delete restrict,
  event_at timestamptz not null default now()
);

create index if not exists department_attendance_department_session_idx
  on public.department_attendance(department_id, session_id, member_id);
create index if not exists department_attendance_events_department_time_idx
  on public.department_attendance_events(department_id, event_at desc);
create index if not exists department_attendance_events_session_time_idx
  on public.department_attendance_events(session_id, event_at desc);
create index if not exists department_attendance_auth_events_department_time_idx
  on public.department_attendance_authorization_events(department_id, event_at desc);

create or replace function private.is_department_attendance_manager(p_department_id smallint)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(public.session_ok(), false) and exists (
    select 1 from public.department_leaders dl
    where dl.member_id = public.current_member_id()
      and dl.department_id = p_department_id
      and dl.statut = 'actif'
  );
$$;

create or replace function private.is_department_attendance_operator(p_department_id smallint)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(private.is_department_attendance_manager(p_department_id), false)
    or (coalesce(public.session_ok(), false) and exists (
      select 1 from public.department_attendance_authorizations a
      where a.department_id = p_department_id
        and a.member_id = public.current_member_id()
        and a.revoked_at is null
    ));
$$;

create or replace function private.guard_department_attendance_session()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if not coalesce(public.session_ok(), false)
     or not private.is_department_attendance_manager(new.department_id) then
    raise exception 'Seul le responsable du département peut créer ou modifier une séance de pointage.'
      using errcode = '42501';
  end if;
  if not exists (select 1 from public.departments d where d.id = new.department_id and d.pointage is true) then
    raise exception 'Le pointage n’est pas activé pour ce département.';
  end if;
  if tg_op = 'INSERT' then
    new.created_by := public.current_member_id();
    new.created_at := now();
  else
    if new.id <> old.id or new.department_id <> old.department_id
       or new.created_by <> old.created_by or new.created_at <> old.created_at then
      raise exception 'L’identité de la séance ne peut pas être modifiée.';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create or replace function private.guard_department_attendance_authorization()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if not private.is_department_attendance_manager(new.department_id) then
      raise exception 'Seul le responsable du département peut accorder une autorisation de pointage.'
        using errcode = '42501';
    end if;
    if new.member_id = public.current_member_id() then
      raise exception 'Le responsable dispose déjà du droit de pointage.';
    end if;
    if not exists (
      select 1 from public.member_departments md
      join public.members m on m.id = md.member_id
      where md.member_id = new.member_id
        and md.department_id = new.department_id
        and m.statut = 'membre' and m.compte_actif is true
    ) then
      raise exception 'La personne désignée doit être un membre actif de ce département.';
    end if;
    new.granted_by := public.current_member_id();
    new.granted_at := now();
    new.revoked_by := null;
    new.revoked_at := null;
  else
    if new.id <> old.id or new.department_id <> old.department_id
       or new.member_id <> old.member_id or new.granted_by <> old.granted_by
       or new.granted_at <> old.granted_at then
      raise exception 'L’identité de cette autorisation ne peut pas être modifiée.';
    end if;
    if old.revoked_at is not null then
      raise exception 'Cette autorisation a déjà été retirée.';
    end if;
    if not private.is_department_attendance_manager(old.department_id) then
      raise exception 'Seul le responsable du département peut retirer une autorisation.'
        using errcode = '42501';
    end if;
    new.revoked_by := public.current_member_id();
    new.revoked_at := now();
  end if;
  return new;
end;
$$;

create or replace function private.log_department_attendance_authorization()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.department_attendance_authorization_events
    (authorization_id, department_id, member_id, action, actor_id)
  values (new.id, new.department_id, new.member_id,
    case when tg_op = 'INSERT' then 'autorisation_accordee' else 'autorisation_retiree' end,
    public.current_member_id());
  return new;
end;
$$;

create or replace function private.guard_department_attendance()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_department_id smallint;
  v_session_date date;
  v_start_time time;
  v_actor uuid;
begin
  select s.department_id, s.service_date, s.start_time
    into v_department_id, v_session_date, v_start_time
  from public.department_attendance_sessions s
  where s.id = new.session_id;

  if v_department_id is null or new.department_id <> v_department_id then
    raise exception 'La séance de pointage sélectionnée est invalide.';
  end if;
  if not private.is_department_attendance_operator(v_department_id) then
    raise exception 'Vous n’êtes pas autorisé à effectuer ou corriger ce pointage.'
      using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.member_departments md
    join public.members m on m.id = md.member_id
    where md.member_id = new.member_id
      and md.department_id = v_department_id
      and m.statut = 'membre' and m.compte_actif is true
  ) then
    raise exception 'Ce membre actif n’appartient pas à ce département.';
  end if;

  v_actor := public.current_member_id();
  if tg_op = 'INSERT' then
    new.marked_by := v_actor;
    new.marked_at := now();
  else
    if new.id <> old.id or new.session_id <> old.session_id
       or new.department_id <> old.department_id or new.member_id <> old.member_id then
      raise exception 'La séance et le membre associés à un pointage ne peuvent pas être remplacés.';
    end if;
    new.marked_by := v_actor;
    new.marked_at := old.marked_at;
  end if;
  if new.status = 'retard'
     and (now() at time zone 'Africa/Abidjan') <= (v_session_date + v_start_time) then
    raise exception 'Le statut Retard ne peut être enregistré qu’après l’heure de début de la séance.';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create or replace function private.log_department_attendance()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.department_attendance_events
    (attendance_id, session_id, department_id, member_id, old_status, new_status, actor_id, action)
  values (new.id, new.session_id, new.department_id, new.member_id,
    case when tg_op = 'UPDATE' then old.status else null end,
    new.status, new.marked_by,
    case when tg_op = 'UPDATE' then 'correction' else 'creation' end);
  return new;
end;
$$;

drop trigger if exists department_attendance_sessions_guard on public.department_attendance_sessions;
create trigger department_attendance_sessions_guard
before insert or update on public.department_attendance_sessions
for each row execute function private.guard_department_attendance_session();

drop trigger if exists department_attendance_authorization_guard on public.department_attendance_authorizations;
create trigger department_attendance_authorization_guard
before insert or update on public.department_attendance_authorizations
for each row execute function private.guard_department_attendance_authorization();
drop trigger if exists department_attendance_authorization_log on public.department_attendance_authorizations;
create trigger department_attendance_authorization_log
after insert or update on public.department_attendance_authorizations
for each row execute function private.log_department_attendance_authorization();

drop trigger if exists department_attendance_guard on public.department_attendance;
create trigger department_attendance_guard
before insert or update on public.department_attendance
for each row execute function private.guard_department_attendance();
drop trigger if exists department_attendance_log on public.department_attendance;
create trigger department_attendance_log
after insert or update on public.department_attendance
for each row execute function private.log_department_attendance();

alter table public.department_attendance_sessions enable row level security;
alter table public.department_attendance_authorizations enable row level security;
alter table public.department_attendance enable row level security;
alter table public.department_attendance_events enable row level security;
alter table public.department_attendance_authorization_events enable row level security;

drop policy if exists department_attendance_sessions_read on public.department_attendance_sessions;
create policy department_attendance_sessions_read on public.department_attendance_sessions
for select to authenticated using (
  (select public.session_ok()) and (
    (select public.is_pastor()) or exists (
      select 1 from public.member_departments md
      where md.member_id = (select public.current_member_id())
        and md.department_id = department_attendance_sessions.department_id
    )
  )
);
drop policy if exists department_attendance_sessions_write on public.department_attendance_sessions;
create policy department_attendance_sessions_write on public.department_attendance_sessions
for all to authenticated using (
  private.is_department_attendance_manager(department_id)
) with check (
  private.is_department_attendance_manager(department_id)
);

drop policy if exists department_attendance_authorizations_read on public.department_attendance_authorizations;
create policy department_attendance_authorizations_read on public.department_attendance_authorizations
for select to authenticated using (
  (select public.session_ok()) and (
    private.is_department_attendance_manager(department_id)
    or member_id = (select public.current_member_id())
    or (select public.is_pastor())
  )
);
drop policy if exists department_attendance_authorizations_insert on public.department_attendance_authorizations;
create policy department_attendance_authorizations_insert on public.department_attendance_authorizations
for insert to authenticated with check (private.is_department_attendance_manager(department_id));
drop policy if exists department_attendance_authorizations_update on public.department_attendance_authorizations;
create policy department_attendance_authorizations_update on public.department_attendance_authorizations
for update to authenticated using (private.is_department_attendance_manager(department_id))
with check (private.is_department_attendance_manager(department_id));

drop policy if exists department_attendance_read on public.department_attendance;
create policy department_attendance_read on public.department_attendance
for select to authenticated using (
  (select public.session_ok()) and (
    (select public.is_pastor()) or exists (
      select 1 from public.member_departments md
      where md.member_id = (select public.current_member_id())
        and md.department_id = department_attendance.department_id
    )
  )
);
drop policy if exists department_attendance_insert on public.department_attendance;
create policy department_attendance_insert on public.department_attendance
for insert to authenticated with check (private.is_department_attendance_operator(department_id));
drop policy if exists department_attendance_update on public.department_attendance;
create policy department_attendance_update on public.department_attendance
for update to authenticated using (private.is_department_attendance_operator(department_id))
with check (private.is_department_attendance_operator(department_id));

drop policy if exists department_attendance_events_read on public.department_attendance_events;
create policy department_attendance_events_read on public.department_attendance_events
for select to authenticated using (
  (select public.session_ok()) and (
    (select public.is_pastor()) or exists (
      select 1 from public.member_departments md
      where md.member_id = (select public.current_member_id())
        and md.department_id = department_attendance_events.department_id
    )
  )
);
drop policy if exists department_attendance_authorization_events_read on public.department_attendance_authorization_events;
create policy department_attendance_authorization_events_read on public.department_attendance_authorization_events
for select to authenticated using (
  (select public.session_ok()) and (
    private.is_department_attendance_manager(department_id)
    or member_id = (select public.current_member_id())
    or (select public.is_pastor())
  )
);

revoke all on public.department_attendance_sessions, public.department_attendance_authorizations,
  public.department_attendance, public.department_attendance_events,
  public.department_attendance_authorization_events from anon, authenticated;
grant select, insert, update on public.department_attendance_sessions to authenticated;
grant select, insert, update on public.department_attendance_authorizations to authenticated;
grant select, insert, update on public.department_attendance to authenticated;
grant select on public.department_attendance_events, public.department_attendance_authorization_events to authenticated;
grant usage on schema private to authenticated;
revoke all on function private.is_department_attendance_manager(smallint) from public, anon;
revoke all on function private.is_department_attendance_operator(smallint) from public, anon;
grant execute on function private.is_department_attendance_manager(smallint) to authenticated;
grant execute on function private.is_department_attendance_operator(smallint) to authenticated;
