-- Correctif : les événements d'audit doivent être écrits après l'insertion de l'élément parent.
create or replace function public.department_entries_touch_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public, pg_temp
as $$
begin
  new.updated_at := now();
  new.updated_by := public.current_member_id();
  return new;
end;
$$;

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
      jsonb_build_object('entry_type', new.entry_type, 'title', new.title, 'description', new.description, 'status', new.status, 'starts_at', new.starts_at, 'due_at', new.due_at)
    );
    return new;
  end if;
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
drop trigger if exists department_entries_touch_updated_at on public.department_entries;
create trigger department_entries_touch_updated_at
before update on public.department_entries
for each row execute function public.department_entries_touch_updated_at();
create trigger department_entries_audit
after insert or update on public.department_entries
for each row execute function public.department_entries_audit();

drop function if exists public.department_entries_touch_and_audit();
