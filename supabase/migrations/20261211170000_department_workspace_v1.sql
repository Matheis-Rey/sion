-- Espace opérationnel des départements : annonces, activités et tâches.
create table if not exists public.department_entries (
  id uuid primary key default gen_random_uuid(),
  department_id smallint not null references public.departments(id) on delete restrict,
  entry_type text not null check (entry_type in ('announcement','activity','task')),
  title text not null check (char_length(btrim(title)) between 1 and 140),
  description text,
  status text not null,
  starts_at timestamptz,
  due_at timestamptz,
  created_by uuid not null default public.current_member_id() references public.members(id) on delete restrict,
  updated_by uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint department_entries_status_by_type check (
    (entry_type = 'announcement' and status in ('draft','published','archived')) or
    (entry_type = 'activity' and status in ('planned','completed','cancelled')) or
    (entry_type = 'task' and status in ('open','in_progress','completed','cancelled'))
  ),
  constraint department_entries_dates_by_type check (
    (entry_type = 'announcement' and starts_at is null and due_at is null) or
    (entry_type = 'activity' and starts_at is not null and due_at is null) or
    (entry_type = 'task' and starts_at is null)
  )
);

create table if not exists public.department_entry_events (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.department_entries(id) on delete restrict,
  department_id smallint not null references public.departments(id) on delete restrict,
  action text not null check (action in ('created','updated','status_changed')),
  actor_id uuid references public.members(id) on delete set null,
  event_at timestamptz not null default now(),
  old_values jsonb,
  new_values jsonb
);

create index if not exists department_entries_department_created_idx
  on public.department_entries (department_id, created_at desc);
create index if not exists department_entries_department_type_status_idx
  on public.department_entries (department_id, entry_type, status);
create index if not exists department_entry_events_department_event_idx
  on public.department_entry_events (department_id, event_at desc);
create index if not exists department_entry_events_entry_event_idx
  on public.department_entry_events (entry_id, event_at desc);

alter table public.department_entries enable row level security;
alter table public.department_entry_events enable row level security;

grant select, insert, update on public.department_entries to authenticated;
grant select, insert on public.department_entry_events to authenticated;

create policy department_entries_read_department
on public.department_entries for select to authenticated
using (
  (select public.session_ok()) and (
    (select public.is_pastor()) or exists (
      select 1 from public.member_departments md
      where md.member_id = (select public.current_member_id())
        and md.department_id = department_entries.department_id
    )
  )
);

create policy department_entries_leader_insert
on public.department_entries for insert to authenticated
with check (
  (select public.session_ok()) and (
    (select public.is_pastor()) or exists (
      select 1 from public.department_leaders dl
      where dl.member_id = (select public.current_member_id())
        and dl.department_id = department_entries.department_id
        and dl.statut = 'actif'
    )
  )
);

create policy department_entries_leader_update
on public.department_entries for update to authenticated
using (
  (select public.session_ok()) and (
    (select public.is_pastor()) or exists (
      select 1 from public.department_leaders dl
      where dl.member_id = (select public.current_member_id())
        and dl.department_id = department_entries.department_id
        and dl.statut = 'actif'
    )
  )
)
with check (
  (select public.session_ok()) and (
    (select public.is_pastor()) or exists (
      select 1 from public.department_leaders dl
      where dl.member_id = (select public.current_member_id())
        and dl.department_id = department_entries.department_id
        and dl.statut = 'actif'
    )
  )
);

create policy department_entry_events_read_department
on public.department_entry_events for select to authenticated
using (
  (select public.session_ok()) and (
    (select public.is_pastor()) or exists (
      select 1 from public.member_departments md
      where md.member_id = (select public.current_member_id())
        and md.department_id = department_entry_events.department_id
    )
  )
);

create policy department_entry_events_insert_leader
on public.department_entry_events for insert to authenticated
with check (
  (select public.session_ok()) and (
    (select public.is_pastor()) or exists (
      select 1 from public.department_leaders dl
      where dl.member_id = (select public.current_member_id())
        and dl.department_id = department_entry_events.department_id
        and dl.statut = 'actif'
    )
  )
);

-- Cette fonction sera remplacée dans la migration corrective suivante.
create or replace function public.department_entries_touch_and_audit()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_action text;
begin
  if tg_op = 'INSERT' then
    insert into public.department_entry_events (
      entry_id, department_id, action, actor_id, new_values
    ) values (
      new.id, new.department_id, 'created', public.current_member_id(),
      jsonb_build_object(
        'entry_type', new.entry_type, 'title', new.title,
        'description', new.description, 'status', new.status,
        'starts_at', new.starts_at, 'due_at', new.due_at
      )
    );
    return new;
  end if;
  new.updated_at := now();
  new.updated_by := public.current_member_id();
  v_action := case when old.status is distinct from new.status then 'status_changed' else 'updated' end;
  insert into public.department_entry_events (
    entry_id, department_id, action, actor_id, old_values, new_values
  ) values (
    new.id, new.department_id, v_action, public.current_member_id(),
    jsonb_build_object('entry_type', old.entry_type, 'title', old.title, 'description', old.description, 'status', old.status, 'starts_at', old.starts_at, 'due_at', old.due_at),
    jsonb_build_object('entry_type', new.entry_type, 'title', new.title, 'description', new.description, 'status', new.status, 'starts_at', new.starts_at, 'due_at', new.due_at)
  );
  return new;
end;
$$;

drop trigger if exists department_entries_touch_and_audit on public.department_entries;
create trigger department_entries_touch_and_audit
before insert or update on public.department_entries
for each row execute function public.department_entries_touch_and_audit();
