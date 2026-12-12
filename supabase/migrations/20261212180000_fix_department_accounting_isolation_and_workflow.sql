-- SION: séparation stricte des comptabilités départementales et générale.
-- Chaque responsable gère uniquement les livres de ses départements.
-- La comptabilité générale de l'Église ne voit que les opérations centrales.

-- Blocages transversaux constatés lors des tests.
grant update on public.department_entries to authenticated;
grant update on public.department_task_progress to authenticated;

-- La validation d'un moment du répertoire musical émet un événement dédié.
alter table public.music_notifications
  drop constraint if exists music_notifications_event_type_check;
alter table public.music_notifications
  add constraint music_notifications_event_type_check
  check (event_type = any (array[
    'programme_created','programme_updated','programme_schedule_changed',
    'programme_validated','programme_cancelled','programme_deleted',
    'participant_added','participant_removed','participant_changed',
    'song_added','song_removed','song_catalog_changed','song_set_changed',
    'lead_changed','programme_reminder','repertoire_validated',
    'repertoire_moment_validated'
  ]));

-- Une clôture appartient soit à la comptabilité générale (NULL), soit à un seul département.
alter table public.accounting_period_closures
  add column if not exists department_id smallint
  references public.departments(id) on delete restrict;

alter table public.accounting_period_closures
  drop constraint if exists accounting_period_closures_period_start_period_end_key;

create unique index if not exists accounting_period_closures_scope_period_uidx
  on public.accounting_period_closures (coalesce(department_id, 0), period_start, period_end);

-- Les périodes clôturées et les écritures en attente sont vérifiées dans le même périmètre comptable.
do $migration$
declare
  v_def text;
  v_old text;
  v_new text;
begin
  select pg_get_functiondef('private.accounting_guard_transaction()'::regprocedure) into v_def;
  v_old := 'where new.transaction_date between c.period_start and c.period_end';
  if position(v_old in v_def) = 0 then
    raise exception 'Impossible de retrouver le contrôle de clôture INSERT de accounting_guard_transaction.';
  end if;
  v_def := replace(v_def,
    v_old,
    'where c.department_id is not distinct from new.department_id and new.transaction_date between c.period_start and c.period_end');
  v_old := 'where old.transaction_date between c.period_start and c.period_end';
  if position(v_old in v_def) = 0 then
    raise exception 'Impossible de retrouver le contrôle de clôture UPDATE de accounting_guard_transaction.';
  end if;
  v_def := replace(v_def,
    v_old,
    'where c.department_id is not distinct from old.department_id and old.transaction_date between c.period_start and c.period_end');
  execute v_def;

  select pg_get_functiondef('private.accounting_guard_period_closure()'::regprocedure) into v_def;
  v_old := 'where new.period_start <= c.period_end';
  if position(v_old in v_def) = 0 then
    raise exception 'Impossible de retrouver le contrôle de chevauchement des clôtures.';
  end if;
  v_def := replace(v_def,
    v_old,
    'where c.department_id is not distinct from new.department_id and new.period_start <= c.period_end');
  v_old := 'where t.transaction_date between new.period_start and new.period_end';
  if position(v_old in v_def) = 0 then
    raise exception 'Impossible de retrouver le contrôle des opérations en attente.';
  end if;
  v_def := replace(v_def,
    v_old,
    'where t.department_id is not distinct from new.department_id and t.transaction_date between new.period_start and new.period_end');
  execute v_def;
end
$migration$;

-- Comptes/caisse: le central ne voit que le central; un responsable ne voit que ses propres caisses.
drop policy if exists accounting_accounts_read on public.accounting_accounts;
drop policy if exists accounting_accounts_admin_write on public.accounting_accounts;
create policy accounting_accounts_read on public.accounting_accounts
for select to authenticated
using (
  (scope = 'central' and department_id is null and public.has_permission('gerer_comptabilite'))
  or
  (scope = 'department' and department_id is not null and exists (
    select 1 from public.department_leaders dl
    where dl.department_id = accounting_accounts.department_id
      and dl.member_id = public.current_member_id() and dl.statut = 'actif'
  ))
);
create policy accounting_accounts_central_write on public.accounting_accounts
for all to authenticated
using (scope = 'central' and department_id is null and public.has_permission('gerer_comptabilite'))
with check (scope = 'central' and department_id is null and public.has_permission('gerer_comptabilite'));
create policy accounting_accounts_department_write on public.accounting_accounts
for all to authenticated
using (scope = 'department' and department_id is not null and exists (
  select 1 from public.department_leaders dl
  where dl.department_id = accounting_accounts.department_id
    and dl.member_id = public.current_member_id() and dl.statut = 'actif'
))
with check (scope = 'department' and department_id is not null and exists (
  select 1 from public.department_leaders dl
  where dl.department_id = accounting_accounts.department_id
    and dl.member_id = public.current_member_id() and dl.statut = 'actif'
));

-- Écritures: aucun partage entre le grand livre de l'Église et les grands livres départementaux.
drop policy if exists accounting_transactions_read on public.accounting_transactions;
drop policy if exists accounting_transactions_insert on public.accounting_transactions;
drop policy if exists accounting_transactions_validate on public.accounting_transactions;
create policy accounting_transactions_read on public.accounting_transactions
for select to authenticated
using (
  (department_id is null and public.has_permission('gerer_comptabilite'))
  or
  (department_id is not null and exists (
    select 1 from public.department_leaders dl
    where dl.department_id = accounting_transactions.department_id
      and dl.member_id = public.current_member_id() and dl.statut = 'actif'
  ))
);
create policy accounting_transactions_insert on public.accounting_transactions
for insert to authenticated
with check (
  status = 'pending' and entered_by = public.current_member_id()
  and (
    (department_id is null and public.has_permission('gerer_comptabilite')
      and exists (select 1 from public.accounting_accounts a
        where a.id = accounting_transactions.account_id and a.scope = 'central' and a.department_id is null))
    or
    (department_id is not null and exists (
      select 1 from public.department_leaders dl
      where dl.department_id = accounting_transactions.department_id
        and dl.member_id = public.current_member_id() and dl.statut = 'actif'
    ) and exists (select 1 from public.accounting_accounts a
      where a.id = accounting_transactions.account_id and a.scope = 'department'
        and a.department_id = accounting_transactions.department_id))
  )
);
create policy accounting_transactions_validate on public.accounting_transactions
for update to authenticated
using (
  (department_id is null and public.has_permission('gerer_comptabilite'))
  or
  (department_id is not null and exists (
    select 1 from public.department_leaders dl
    where dl.department_id = accounting_transactions.department_id
      and dl.member_id = public.current_member_id() and dl.statut = 'actif'
  ))
)
with check (
  (department_id is null and public.has_permission('gerer_comptabilite'))
  or
  (department_id is not null and exists (
    select 1 from public.department_leaders dl
    where dl.department_id = accounting_transactions.department_id
      and dl.member_id = public.current_member_id() and dl.statut = 'actif'
  ))
);

drop policy if exists accounting_transaction_events_read on public.accounting_transaction_events;
create policy accounting_transaction_events_read on public.accounting_transaction_events
for select to authenticated
using (
  (exists (select 1 from public.accounting_transactions t
    where t.id = accounting_transaction_events.transaction_id
      and t.department_id is null)
    and public.has_permission('gerer_comptabilite'))
  or
  exists (select 1 from public.accounting_transactions t
    join public.department_leaders dl on dl.department_id = t.department_id
    where t.id = accounting_transaction_events.transaction_id
      and t.department_id is not null
      and dl.member_id = public.current_member_id() and dl.statut = 'actif')
);

-- Budgets, projets et engagements restent dans le livre de leur propriétaire.
drop policy if exists accounting_budgets_read on public.accounting_budgets;
drop policy if exists accounting_budgets_admin_write on public.accounting_budgets;
create policy accounting_budgets_read on public.accounting_budgets
for select to authenticated
using (
  (department_id is null and public.has_permission('gerer_comptabilite'))
  or (department_id is not null and exists (
    select 1 from public.department_leaders dl
    where dl.department_id = accounting_budgets.department_id
      and dl.member_id = public.current_member_id() and dl.statut = 'actif'
  ))
);
create policy accounting_budgets_scope_write on public.accounting_budgets
for all to authenticated
using (
  (department_id is null and public.has_permission('gerer_comptabilite'))
  or (department_id is not null and exists (
    select 1 from public.department_leaders dl
    where dl.department_id = accounting_budgets.department_id
      and dl.member_id = public.current_member_id() and dl.statut = 'actif'
  ))
)
with check (
  (department_id is null and public.has_permission('gerer_comptabilite'))
  or (department_id is not null and exists (
    select 1 from public.department_leaders dl
    where dl.department_id = accounting_budgets.department_id
      and dl.member_id = public.current_member_id() and dl.statut = 'actif'
  ))
);

drop policy if exists accounting_projects_read on public.accounting_projects;
drop policy if exists accounting_projects_admin_write on public.accounting_projects;
create policy accounting_projects_read on public.accounting_projects
for select to authenticated
using (
  (department_id is null and public.has_permission('gerer_comptabilite'))
  or (department_id is not null and exists (
    select 1 from public.department_leaders dl
    where dl.department_id = accounting_projects.department_id
      and dl.member_id = public.current_member_id() and dl.statut = 'actif'
  ))
);
create policy accounting_projects_scope_write on public.accounting_projects
for all to authenticated
using (
  (department_id is null and public.has_permission('gerer_comptabilite'))
  or (department_id is not null and exists (
    select 1 from public.department_leaders dl
    where dl.department_id = accounting_projects.department_id
      and dl.member_id = public.current_member_id() and dl.statut = 'actif'
  ))
)
with check (
  (department_id is null and public.has_permission('gerer_comptabilite'))
  or (department_id is not null and exists (
    select 1 from public.department_leaders dl
    where dl.department_id = accounting_projects.department_id
      and dl.member_id = public.current_member_id() and dl.statut = 'actif'
  ))
);

drop policy if exists accounting_commitments_read on public.accounting_commitments;
drop policy if exists accounting_commitments_admin_write on public.accounting_commitments;
create policy accounting_commitments_read on public.accounting_commitments
for select to authenticated
using (
  (department_id is null and public.has_permission('gerer_comptabilite'))
  or (department_id is not null and exists (
    select 1 from public.department_leaders dl
    where dl.department_id = accounting_commitments.department_id
      and dl.member_id = public.current_member_id() and dl.statut = 'actif'
  ))
);
create policy accounting_commitments_scope_write on public.accounting_commitments
for all to authenticated
using (
  (department_id is null and public.has_permission('gerer_comptabilite'))
  or (department_id is not null and exists (
    select 1 from public.department_leaders dl
    where dl.department_id = accounting_commitments.department_id
      and dl.member_id = public.current_member_id() and dl.statut = 'actif'
  ))
)
with check (
  (department_id is null and public.has_permission('gerer_comptabilite'))
  or (department_id is not null and exists (
    select 1 from public.department_leaders dl
    where dl.department_id = accounting_commitments.department_id
      and dl.member_id = public.current_member_id() and dl.statut = 'actif'
  ))
);

drop policy if exists accounting_period_closures_read on public.accounting_period_closures;
drop policy if exists accounting_period_closures_insert on public.accounting_period_closures;
create policy accounting_period_closures_read on public.accounting_period_closures
for select to authenticated
using (
  (department_id is null and public.has_permission('gerer_comptabilite'))
  or (department_id is not null and exists (
    select 1 from public.department_leaders dl
    where dl.department_id = accounting_period_closures.department_id
      and dl.member_id = public.current_member_id() and dl.statut = 'actif'
  ))
);
create policy accounting_period_closures_insert on public.accounting_period_closures
for insert to authenticated
with check (
  (department_id is null and public.has_permission('gerer_comptabilite'))
  or (department_id is not null and exists (
    select 1 from public.department_leaders dl
    where dl.department_id = accounting_period_closures.department_id
      and dl.member_id = public.current_member_id() and dl.statut = 'actif'
  ))
);

-- Les catégories et les paramètres Wave restent gérés par la comptabilité générale.
