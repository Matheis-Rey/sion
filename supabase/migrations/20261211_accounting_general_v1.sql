-- SION V3.7 — Comptabilité générale v1
-- Module indépendant des écritures du Groupe musical.
-- FCFA/XOF, accès contrôlés par RLS, opérations non supprimables et journal d'audit.

create table if not exists public.accounting_accounts (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  account_type text not null check (account_type in ('cash','wave','mobile_money','bank','other')),
  scope text not null default 'central' check (scope in ('central','department')),
  department_id smallint references public.departments(id) on delete restrict,
  opening_balance bigint not null default 0 check (opening_balance >= 0),
  opening_balance_date date not null default current_date,
  active boolean not null default true,
  created_by uuid references public.members(id) on delete set null default public.current_member_id(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint accounting_accounts_scope_department_check check (
    (scope = 'central' and department_id is null) or
    (scope = 'department' and department_id is not null)
  )
);

create table if not exists public.accounting_categories (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  label text not null,
  direction text not null check (direction in ('income','expense')),
  active boolean not null default true,
  system_category boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, direction)
);

create table if not exists public.accounting_transactions (
  id uuid primary key default gen_random_uuid(),
  direction text not null check (direction in ('income','expense')),
  category_id uuid not null,
  account_id uuid not null references public.accounting_accounts(id) on delete restrict,
  department_id smallint references public.departments(id) on delete restrict,
  amount bigint not null check (amount > 0),
  currency text not null default 'XOF' check (currency = 'XOF'),
  transaction_date date not null default current_date,
  payment_method text not null default 'cash'
    check (payment_method in ('cash','wave','orange_money','mtn_money','bank_transfer','check','other')),
  reference text,
  description text not null,
  counterparty text,
  receipt_path text,
  status text not null default 'pending'
    check (status in ('pending','validated','rejected')),
  entered_by uuid not null default public.current_member_id() references public.members(id) on delete restrict,
  entered_at timestamptz not null default now(),
  validated_by uuid references public.members(id) on delete restrict,
  validated_at timestamptz,
  rejection_reason text,
  reverses_transaction_id uuid references public.accounting_transactions(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint accounting_transactions_category_direction_fk
    foreign key (category_id, direction)
    references public.accounting_categories(id, direction),
  constraint accounting_transactions_validation_check check (
    (status = 'validated' and validated_by is not null and validated_at is not null) or
    (status <> 'validated' and validated_by is null and validated_at is null)
  ),
  constraint accounting_transactions_rejection_check check (
    (status = 'rejected' and nullif(trim(rejection_reason),'') is not null) or
    (status <> 'rejected' and rejection_reason is null)
  )
);

create unique index if not exists accounting_transactions_one_reversal
  on public.accounting_transactions(reverses_transaction_id)
  where reverses_transaction_id is not null;
create index if not exists accounting_transactions_date_idx
  on public.accounting_transactions(transaction_date desc, created_at desc);
create index if not exists accounting_transactions_department_idx
  on public.accounting_transactions(department_id, transaction_date desc);
create index if not exists accounting_transactions_account_idx
  on public.accounting_transactions(account_id, transaction_date desc);

create table if not exists public.accounting_transaction_events (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.accounting_transactions(id) on delete restrict,
  event_type text not null check (event_type in ('created','validated','rejected')),
  actor_id uuid references public.members(id) on delete set null,
  event_at timestamptz not null default now(),
  old_data jsonb,
  new_data jsonb
);
create index if not exists accounting_transaction_events_transaction_idx
  on public.accounting_transaction_events(transaction_id, event_at desc);

create table if not exists public.accounting_budgets (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category_id uuid references public.accounting_categories(id) on delete restrict,
  department_id smallint references public.departments(id) on delete restrict,
  amount bigint not null check (amount > 0),
  start_date date not null,
  end_date date not null,
  note text,
  created_by uuid not null default public.current_member_id() references public.members(id) on delete restrict,
  created_at timestamptz not null default now(),
  check (end_date >= start_date)
);

create table if not exists public.accounting_projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  target_amount bigint check (target_amount is null or target_amount >= 0),
  start_date date,
  end_date date,
  status text not null default 'planned' check (status in ('planned','active','paused','completed','cancelled')),
  department_id smallint references public.departments(id) on delete restrict,
  created_by uuid not null default public.current_member_id() references public.members(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date)
);

create table if not exists public.accounting_commitments (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('payable','receivable')),
  label text not null,
  counterparty text,
  amount bigint not null check (amount > 0),
  settled_amount bigint not null default 0 check (settled_amount >= 0 and settled_amount <= amount),
  due_date date,
  department_id smallint references public.departments(id) on delete restrict,
  project_id uuid references public.accounting_projects(id) on delete restrict,
  status text not null default 'open' check (status in ('open','partial','settled','cancelled')),
  note text,
  created_by uuid not null default public.current_member_id() references public.members(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (status = 'settled' and settled_amount = amount) or
    (status = 'partial' and settled_amount > 0 and settled_amount < amount) or
    (status in ('open','cancelled'))
  )
);

create table if not exists public.accounting_period_closures (
  id uuid primary key default gen_random_uuid(),
  period_start date not null,
  period_end date not null,
  note text,
  closed_by uuid not null default public.current_member_id() references public.members(id) on delete restrict,
  closed_at timestamptz not null default now(),
  check (period_end >= period_start),
  unique (period_start, period_end)
);

create table if not exists public.accounting_payment_settings (
  id smallint primary key default 1 check (id = 1),
  wave_receive_link text,
  wave_payment_enabled boolean not null default false,
  wave_mode text not null default 'manual' check (wave_mode in ('manual','api')),
  updated_by uuid references public.members(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.accounting_payment_settings (id, wave_payment_enabled, wave_mode)
values (1, false, 'manual') on conflict (id) do nothing;

-- Catégories initiales : elles peuvent être complétées par l'équipe comptable.
insert into public.accounting_categories (code,label,direction,system_category) values
 ('TITHES','Dîmes','income',true),
 ('OFFERINGS','Offrandes','income',true),
 ('DONATIONS','Dons','income',true),
 ('PROJECT_CONTRIBUTIONS','Contributions aux projets','income',true),
 ('OTHER_INCOME','Autres recettes','income',true),
 ('OPERATING','Fonctionnement','expense',true),
 ('UTILITIES','Eau et électricité','expense',true),
 ('MAINTENANCE','Entretien et réparations','expense',true),
 ('TRANSPORT','Transport','expense',true),
 ('SOCIAL_ASSISTANCE','Aide sociale','expense',true),
 ('EVENTS','Événements','expense',true),
 ('EQUIPMENT','Matériel et équipements','expense',true),
 ('SERVICES','Prestations et services','expense',true),
 ('OTHER_EXPENSE','Autres dépenses','expense',true)
on conflict (code) do nothing;

insert into public.accounting_accounts (code,name,account_type,scope)
values ('CENTRAL_CASH','Caisse centrale','cash','central')
on conflict (code) do nothing;

-- Vérifications d'intégrité avant écriture : caisse/département cohérents,
-- opérations de contrepassation exactes et respect des périodes clôturées.
create or replace function private.accounting_guard_transaction()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public, private
as $$
declare
  v_scope text;
  v_department_id smallint;
  v_original public.accounting_transactions%rowtype;
begin
  if tg_op = 'INSERT' then
    if new.entered_by is distinct from public.current_member_id() then
      raise exception 'L’auteur de l’opération doit être le compte connecté.';
    end if;

    select a.scope, a.department_id into v_scope, v_department_id
    from public.accounting_accounts a
    where a.id = new.account_id and a.active = true;

    if not found then
      raise exception 'La caisse ou le compte sélectionné est indisponible.';
    end if;
    if (v_scope = 'central' and new.department_id is not null)
       or (v_scope = 'department' and new.department_id is distinct from v_department_id) then
      raise exception 'La caisse sélectionnée ne correspond pas au département de l’opération.';
    end if;

    if exists (
      select 1 from public.accounting_period_closures c
      where new.transaction_date between c.period_start and c.period_end
    ) then
      raise exception 'Cette période comptable est clôturée.';
    end if;

    if new.reverses_transaction_id is not null then
      select * into v_original from public.accounting_transactions
      where id = new.reverses_transaction_id and status = 'validated';
      if not found
         or new.direction = v_original.direction
         or new.amount <> v_original.amount
         or new.account_id <> v_original.account_id
         or new.department_id is distinct from v_original.department_id then
        raise exception 'Une contrepassation doit annuler exactement une opération validée.';
      end if;
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if old.status <> 'pending' or new.status not in ('validated','rejected') then
      raise exception 'Seule une opération en attente peut être validée ou rejetée.';
    end if;
    if (to_jsonb(new) - 'status' - 'validated_by' - 'validated_at' - 'rejection_reason')
       is distinct from
       (to_jsonb(old) - 'status' - 'validated_by' - 'validated_at' - 'rejection_reason') then
      raise exception 'Les données d’une opération sont immuables. Créez une contrepassation pour corriger.';
    end if;
    if exists (
      select 1 from public.accounting_period_closures c
      where old.transaction_date between c.period_start and c.period_end
    ) then
      raise exception 'Cette période comptable est clôturée.';
    end if;
    if new.status = 'validated' then
      new.validated_by := public.current_member_id();
      new.validated_at := now();
      new.rejection_reason := null;
    else
      new.validated_by := null;
      new.validated_at := null;
      if nullif(trim(new.rejection_reason),'') is null then
        raise exception 'Un motif est obligatoire pour rejeter une opération.';
      end if;
    end if;
    return new;
  end if;
  return null;
end;
$$;

drop trigger if exists accounting_transactions_guard on public.accounting_transactions;
create trigger accounting_transactions_guard
before insert or update on public.accounting_transactions
for each row execute function private.accounting_guard_transaction();

-- Journal d'audit : une ligne à chaque création ou changement d'état.
create or replace function private.accounting_log_transaction_event()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_event text;
begin
  if tg_op = 'INSERT' then
    v_event := 'created';
    insert into public.accounting_transaction_events
      (transaction_id,event_type,actor_id,new_data)
    values
      (new.id,v_event,public.current_member_id(),to_jsonb(new));
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.status = 'validated' then
      v_event := 'validated';
    else
      v_event := 'rejected';
    end if;
    insert into public.accounting_transaction_events
      (transaction_id,event_type,actor_id,old_data,new_data)
    values
      (new.id,v_event,public.current_member_id(),to_jsonb(old),to_jsonb(new));
    return new;
  end if;
  return null;
end;
$$;

create or replace function private.accounting_deny_audit_mutation()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public, private
as $$
begin
  raise exception 'Le journal comptable est immuable.';
end;
$$;

drop trigger if exists accounting_transactions_audit on public.accounting_transactions;
create trigger accounting_transactions_audit
after insert or update on public.accounting_transactions
for each row execute function private.accounting_log_transaction_event();

drop trigger if exists accounting_transaction_events_immutable on public.accounting_transaction_events;
create trigger accounting_transaction_events_immutable
before update or delete on public.accounting_transaction_events
for each row execute function private.accounting_deny_audit_mutation();

-- RLS : Pasteur et personnes disposant du droit comptable = vue générale.
-- Un responsable de département ne voit et ne saisit que les opérations de son département.
alter table public.accounting_accounts enable row level security;
alter table public.accounting_categories enable row level security;
alter table public.accounting_transactions enable row level security;
alter table public.accounting_transaction_events enable row level security;
alter table public.accounting_budgets enable row level security;
alter table public.accounting_projects enable row level security;
alter table public.accounting_commitments enable row level security;
alter table public.accounting_period_closures enable row level security;
alter table public.accounting_payment_settings enable row level security;

create policy accounting_accounts_read on public.accounting_accounts
for select to authenticated
using (
  public.has_permission('gerer_comptabilite')
  or (scope = 'department' and exists (
    select 1 from public.department_leaders dl
    where dl.department_id = accounting_accounts.department_id
      and dl.member_id = public.current_member_id() and dl.statut = 'actif'
  ))
);
create policy accounting_accounts_admin_write on public.accounting_accounts
for all to authenticated
using (public.has_permission('gerer_comptabilite'))
with check (public.has_permission('gerer_comptabilite'));

create policy accounting_categories_read on public.accounting_categories
for select to authenticated
using (public.has_permission('gerer_comptabilite') or public.is_active_member());
create policy accounting_categories_admin_write on public.accounting_categories
for all to authenticated
using (public.has_permission('gerer_comptabilite'))
with check (public.has_permission('gerer_comptabilite'));

create policy accounting_transactions_read on public.accounting_transactions
for select to authenticated
using (
  public.has_permission('gerer_comptabilite')
  or (department_id is not null and exists (
    select 1 from public.department_leaders dl
    where dl.department_id = accounting_transactions.department_id
      and dl.member_id = public.current_member_id() and dl.statut = 'actif'
  ))
);
create policy accounting_transactions_insert on public.accounting_transactions
for insert to authenticated
with check (
  status = 'pending'
  and entered_by = public.current_member_id()
  and (
    public.has_permission('gerer_comptabilite')
    or (department_id is not null and exists (
      select 1 from public.department_leaders dl
      where dl.department_id = accounting_transactions.department_id
        and dl.member_id = public.current_member_id() and dl.statut = 'actif'
    ))
  )
);
create policy accounting_transactions_validate on public.accounting_transactions
for update to authenticated
using (public.has_permission('gerer_comptabilite'))
with check (public.has_permission('gerer_comptabilite'));

create policy accounting_transaction_events_read on public.accounting_transaction_events
for select to authenticated
using (
  public.has_permission('gerer_comptabilite')
  or exists (
    select 1 from public.accounting_transactions t
    where t.id = accounting_transaction_events.transaction_id
      and t.department_id is not null
      and exists (
        select 1 from public.department_leaders dl
        where dl.department_id = t.department_id
          and dl.member_id = public.current_member_id() and dl.statut = 'actif'
      )
  )
);

create policy accounting_budgets_read on public.accounting_budgets
for select to authenticated
using (
  public.has_permission('gerer_comptabilite')
  or (department_id is not null and exists (
    select 1 from public.department_leaders dl
    where dl.department_id = accounting_budgets.department_id
      and dl.member_id = public.current_member_id() and dl.statut = 'actif'
  ))
);
create policy accounting_budgets_admin_write on public.accounting_budgets
for all to authenticated
using (public.has_permission('gerer_comptabilite'))
with check (public.has_permission('gerer_comptabilite'));

create policy accounting_projects_read on public.accounting_projects
for select to authenticated
using (
  public.has_permission('gerer_comptabilite')
  or (department_id is not null and exists (
    select 1 from public.department_leaders dl
    where dl.department_id = accounting_projects.department_id
      and dl.member_id = public.current_member_id() and dl.statut = 'actif'
  ))
);
create policy accounting_projects_admin_write on public.accounting_projects
for all to authenticated
using (public.has_permission('gerer_comptabilite'))
with check (public.has_permission('gerer_comptabilite'));

create policy accounting_commitments_read on public.accounting_commitments
for select to authenticated
using (
  public.has_permission('gerer_comptabilite')
  or (department_id is not null and exists (
    select 1 from public.department_leaders dl
    where dl.department_id = accounting_commitments.department_id
      and dl.member_id = public.current_member_id() and dl.statut = 'actif'
  ))
);
create policy accounting_commitments_admin_write on public.accounting_commitments
for all to authenticated
using (public.has_permission('gerer_comptabilite'))
with check (public.has_permission('gerer_comptabilite'));

create policy accounting_period_closures_read on public.accounting_period_closures
for select to authenticated
using (public.has_permission('gerer_comptabilite'));
create policy accounting_period_closures_insert on public.accounting_period_closures
for insert to authenticated
with check (public.has_permission('gerer_comptabilite'));

create policy accounting_payment_settings_admin on public.accounting_payment_settings
for all to authenticated
using (public.has_permission('gerer_comptabilite'))
with check (public.has_permission('gerer_comptabilite'));

-- Permissions SQL explicites : les politiques RLS restent la barrière finale.
grant select, insert, update on public.accounting_accounts to authenticated;
grant select on public.accounting_categories to authenticated;
grant insert, update, delete on public.accounting_categories to authenticated;
grant select, insert, update on public.accounting_transactions to authenticated;
grant select on public.accounting_transaction_events to authenticated;
grant select, insert, update, delete on public.accounting_budgets to authenticated;
grant select, insert, update, delete on public.accounting_projects to authenticated;
grant select, insert, update, delete on public.accounting_commitments to authenticated;
grant select, insert on public.accounting_period_closures to authenticated;
grant select, insert, update on public.accounting_payment_settings to authenticated;
