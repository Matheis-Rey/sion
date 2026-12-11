-- Affectation des tâches à un membre et suivi individuel du statut.
-- Les membres assignés ne modifient que le statut dans une table dédiée.
-- Les responsables conservent le contrôle des contenus du département.

alter table public.department_entries
  add column if not exists assigned_member_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'department_entries_assignee_department_fkey'
      and conrelid = 'public.department_entries'::regclass
  ) then
    alter table public.department_entries
      add constraint department_entries_assignee_department_fkey
      foreign key (assigned_member_id, department_id)
      references public.member_departments(member_id, department_id)
      on delete restrict;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'department_entries_assigned_member_id_fkey'
      and conrelid = 'public.department_entries'::regclass
  ) then
    alter table public.department_entries
      add constraint department_entries_assigned_member_id_fkey
      foreign key (assigned_member_id)
      references public.members(id)
      on delete restrict;
  end if;
end $$;

do $
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'department_entries_id_department_id_key'
      and conrelid = 'public.department_entries'::regclass
  ) then
    alter table public.department_entries
      add constraint department_entries_id_department_id_key unique (id, department_id);
  end if;
end $;

alter table public.department_entry_events
  drop constraint if exists department_entry_events_action_check;
alter table public.department_entry_events
  add constraint department_entry_events_action_check
  check (action in ('created','updated','status_changed','assigned'));

-- L'accès UPDATE au contenu principal reste réservé aux responsables et au Pasteur.
drop policy if exists department_entries_update_leader_or_assignee on public.department_entries;
drop policy if exists department_entries_leader_update on public.department_entries;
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

revoke update on public.department_entries from authenticated;
grant update (title, description, status, starts_at, due_at)
  on public.department_entries to authenticated;

create table if not exists public.department_task_progress (
  entry_id uuid primary key,
  department_id smallint not null references public.departments(id) on delete restrict,
  assigned_member_id uuid not null references public.members(id) on delete restrict,
  status text not null default 'open' check (status in ('open','in_progress','completed','cancelled')),
  assigned_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.members(id) on delete set null,
  constraint department_task_progress_member_department_fkey
    foreign key (assigned_member_id, department_id)
    references public.member_departments(member_id, department_id)
    on delete restrict,
  constraint department_task_progress_entry_department_fkey
    foreign key (entry_id, department_id)
    references public.department_entries(id, department_id)
    on delete cascade
);

insert into public.department_task_progress (
  entry_id, department_id, assigned_member_id, status
)
select id, department_id, assigned_member_id, status
from public.department_entries
where entry_type = 'task' and assigned_member_id is not null
on conflict (entry_id) do nothing;

create index if not exists department_task_progress_assignee_idx
  on public.department_task_progress(assigned_member_id, status);
create index if not exists department_task_progress_department_idx
  on public.department_task_progress(department_id, status);

alter table public.department_task_progress enable row level security;
grant select, insert on public.department_task_progress to authenticated;
revoke update on public.department_task_progress from authenticated;
grant update(status) on public.department_task_progress to authenticated;

drop policy if exists department_task_progress_read_department on public.department_task_progress;
create policy department_task_progress_read_department
on public.department_task_progress for select to authenticated
using (
  (select public.session_ok()) and (
    (select public.is_pastor()) or exists (
      select 1 from public.member_departments md
      where md.member_id = (select public.current_member_id())
        and md.department_id = department_task_progress.department_id
    )
  )
);

drop policy if exists department_task_progress_insert_leader on public.department_task_progress;
create policy department_task_progress_insert_leader
on public.department_task_progress for insert to authenticated
with check (
  (select public.session_ok()) and (
    (select public.is_pastor()) or exists (
      select 1 from public.department_leaders dl
      where dl.member_id = (select public.current_member_id())
        and dl.department_id = department_task_progress.department_id
        and dl.statut = 'actif'
    )
  )
);

drop policy if exists department_task_progress_update_leader_or_assignee on public.department_task_progress;
create policy department_task_progress_update_leader_or_assignee
on public.department_task_progress for update to authenticated
using (
  (select public.session_ok()) and (
    (select public.is_pastor()) or exists (
      select 1 from public.department_leaders dl
      where dl.member_id = (select public.current_member_id())
        and dl.department_id = department_task_progress.department_id
        and dl.statut = 'actif'
    ) or department_task_progress.assigned_member_id = (select public.current_member_id())
  )
)
with check (
  (select public.session_ok()) and (
    (select public.is_pastor()) or exists (
      select 1 from public.department_leaders dl
      where dl.member_id = (select public.current_member_id())
        and dl.department_id = department_task_progress.department_id
        and dl.statut = 'actif'
    ) or department_task_progress.assigned_member_id = (select public.current_member_id())
  )
);

create or replace function public.department_task_progress_create()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if new.entry_type = 'task' and new.assigned_member_id is not null then
    insert into public.department_task_progress (
      entry_id, department_id, assigned_member_id, status
    ) values (
      new.id, new.department_id, new.assigned_member_id, new.status
    );
  end if;
  return new;
end;
$$;

drop trigger if exists department_task_progress_create on public.department_entries;
create trigger department_task_progress_create
after insert on public.department_entries
for each row execute function public.department_task_progress_create();

create or replace function public.department_task_progress_audit()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_title text;
begin
  new.updated_at := now();
  new.updated_by := public.current_member_id();
  if old.status is distinct from new.status then
    select title into v_title
    from public.department_entries
    where id = new.entry_id;
    insert into public.department_entry_events (
      entry_id, department_id, action, actor_id, old_values, new_values
    ) values (
      new.entry_id, new.department_id, 'status_changed', public.current_member_id(),
      jsonb_build_object('title', v_title, 'status', old.status, 'assigned_member_id', old.assigned_member_id),
      jsonb_build_object('title', v_title, 'status', new.status, 'assigned_member_id', new.assigned_member_id)
    );
  end if;
  return new;
end;
$$;

drop trigger if exists department_task_progress_audit on public.department_task_progress;
create trigger department_task_progress_audit
before update on public.department_task_progress
for each row execute function public.department_task_progress_audit();

drop policy if exists department_entry_events_insert_leader on public.department_entry_events;
drop policy if exists department_entry_events_insert_actor on public.department_entry_events;
create policy department_entry_events_insert_actor
on public.department_entry_events for insert to authenticated
with check (
  (select public.session_ok()) and (
    (select public.is_pastor()) or exists (
      select 1 from public.department_leaders dl
      where dl.member_id = (select public.current_member_id())
        and dl.department_id = department_entry_events.department_id
        and dl.statut = 'actif'
    ) or exists (
      select 1 from public.department_task_progress tp
      where tp.entry_id = department_entry_events.entry_id
        and tp.department_id = department_entry_events.department_id
        and tp.assigned_member_id = (select public.current_member_id())
    )
  )
);

create or replace function public.department_entries_audit()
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
        'starts_at', new.starts_at, 'due_at', new.due_at,
        'assigned_member_id', new.assigned_member_id
      )
    );
    return new;
  end if;

  v_action := case
    when old.assigned_member_id is distinct from new.assigned_member_id then 'assigned'
    when old.status is distinct from new.status then 'status_changed'
    else 'updated'
  end;

  insert into public.department_entry_events (
    entry_id, department_id, action, actor_id, old_values, new_values
  ) values (
    new.id, new.department_id, v_action, public.current_member_id(),
    jsonb_build_object(
      'entry_type', old.entry_type, 'title', old.title,
      'description', old.description, 'status', old.status,
      'starts_at', old.starts_at, 'due_at', old.due_at,
      'assigned_member_id', old.assigned_member_id
    ),
    jsonb_build_object(
      'entry_type', new.entry_type, 'title', new.title,
      'description', new.description, 'status', new.status,
      'starts_at', new.starts_at, 'due_at', new.due_at,
      'assigned_member_id', new.assigned_member_id
    )
  );
  return new;
end;
$$;

-- Les responsables actifs ont accès à l'espace opérationnel même si leur affectation
-- de membre n'est pas présente dans member_departments.
drop policy if exists department_entries_read_department on public.department_entries;
create policy department_entries_read_department
on public.department_entries for select to authenticated
using (
  (select public.session_ok()) and (
    (select public.is_pastor()) or exists (
      select 1 from public.member_departments md
      where md.member_id = (select public.current_member_id())
        and md.department_id = department_entries.department_id
    ) or exists (
      select 1 from public.department_leaders dl
      where dl.member_id = (select public.current_member_id())
        and dl.department_id = department_entries.department_id
        and dl.statut = 'actif'
    )
  )
);

drop policy if exists department_task_progress_read_department on public.department_task_progress;
create policy department_task_progress_read_department
on public.department_task_progress for select to authenticated
using (
  (select public.session_ok()) and (
    (select public.is_pastor()) or exists (
      select 1 from public.member_departments md
      where md.member_id = (select public.current_member_id())
        and md.department_id = department_task_progress.department_id
    ) or exists (
      select 1 from public.department_leaders dl
      where dl.member_id = (select public.current_member_id())
        and dl.department_id = department_task_progress.department_id
        and dl.statut = 'actif'
    )
  )
);

drop policy if exists department_task_progress_insert_leader on public.department_task_progress;
create policy department_task_progress_insert_leader
on public.department_task_progress for insert to authenticated
with check (
  (select public.session_ok()) and (
    (select public.is_pastor()) or (
      exists (
        select 1 from public.department_leaders dl
        where dl.member_id = (select public.current_member_id())
          and dl.department_id = department_task_progress.department_id
          and dl.statut = 'actif'
      ) and exists (
        select 1 from public.department_entries de
        where de.id = department_task_progress.entry_id
          and de.department_id = department_task_progress.department_id
          and de.entry_type = 'task'
      )
    )
  )
);

drop policy if exists department_entry_events_read_department on public.department_entry_events;
create policy department_entry_events_read_department
on public.department_entry_events for select to authenticated
using (
  (select public.session_ok()) and (
    (select public.is_pastor()) or exists (
      select 1 from public.member_departments md
      where md.member_id = (select public.current_member_id())
        and md.department_id = department_entry_events.department_id
    ) or exists (
      select 1 from public.department_leaders dl
      where dl.member_id = (select public.current_member_id())
        and dl.department_id = department_entry_events.department_id
        and dl.statut = 'actif'
    )
  )
);
