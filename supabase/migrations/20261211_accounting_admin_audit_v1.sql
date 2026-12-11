-- Journal transversal des modifications de paramétrage comptable.
create table if not exists public.accounting_admin_events (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  entity_id text not null,
  action text not null check (action in ('created','updated','deleted')),
  actor_id uuid references public.members(id) on delete set null,
  event_at timestamptz not null default now(),
  old_data jsonb,
  new_data jsonb
);
create index if not exists accounting_admin_events_entity_idx
  on public.accounting_admin_events(entity_type, entity_id, event_at desc);
create index if not exists accounting_admin_events_date_idx
  on public.accounting_admin_events(event_at desc);

alter table public.accounting_admin_events enable row level security;
drop policy if exists accounting_admin_events_read on public.accounting_admin_events;
create policy accounting_admin_events_read on public.accounting_admin_events
for select to authenticated
using (public.has_permission('gerer_comptabilite'));
grant select on public.accounting_admin_events to authenticated;

create or replace function private.accounting_log_admin_event()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_id text;
  v_action text;
begin
  if tg_op = 'INSERT' then
    v_new := to_jsonb(new);
    v_id := v_new->>'id';
    v_action := 'created';
  elsif tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
    v_new := to_jsonb(new);
    v_id := coalesce(v_new->>'id', v_old->>'id');
    v_action := 'updated';
  else
    v_old := to_jsonb(old);
    v_id := v_old->>'id';
    v_action := 'deleted';
  end if;

  insert into public.accounting_admin_events
    (entity_type, entity_id, action, actor_id, old_data, new_data)
  values
    (tg_table_name, coalesce(v_id,'unknown'), v_action, public.current_member_id(), v_old, v_new);

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists accounting_accounts_admin_audit on public.accounting_accounts;
create trigger accounting_accounts_admin_audit after insert or update or delete on public.accounting_accounts
for each row execute function private.accounting_log_admin_event();

drop trigger if exists accounting_categories_admin_audit on public.accounting_categories;
create trigger accounting_categories_admin_audit after insert or update or delete on public.accounting_categories
for each row execute function private.accounting_log_admin_event();

drop trigger if exists accounting_budgets_admin_audit on public.accounting_budgets;
create trigger accounting_budgets_admin_audit after insert or update or delete on public.accounting_budgets
for each row execute function private.accounting_log_admin_event();

drop trigger if exists accounting_projects_admin_audit on public.accounting_projects;
create trigger accounting_projects_admin_audit after insert or update or delete on public.accounting_projects
for each row execute function private.accounting_log_admin_event();

drop trigger if exists accounting_commitments_admin_audit on public.accounting_commitments;
create trigger accounting_commitments_admin_audit after insert or update or delete on public.accounting_commitments
for each row execute function private.accounting_log_admin_event();

drop trigger if exists accounting_period_closures_admin_audit on public.accounting_period_closures;
create trigger accounting_period_closures_admin_audit after insert or update or delete on public.accounting_period_closures
for each row execute function private.accounting_log_admin_event();

drop trigger if exists accounting_payment_settings_admin_audit on public.accounting_payment_settings;
create trigger accounting_payment_settings_admin_audit after insert or update or delete on public.accounting_payment_settings
for each row execute function private.accounting_log_admin_event();
