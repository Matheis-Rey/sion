-- Indexes for accounting foreign keys and leaner RLS policy evaluation.
create index if not exists accounting_accounts_created_by_idx on public.accounting_accounts(created_by);
create index if not exists accounting_accounts_department_id_idx on public.accounting_accounts(department_id);
create index if not exists accounting_admin_events_actor_id_idx on public.accounting_admin_events(actor_id);
create index if not exists accounting_budgets_category_id_idx on public.accounting_budgets(category_id);
create index if not exists accounting_budgets_created_by_idx on public.accounting_budgets(created_by);
create index if not exists accounting_budgets_department_id_idx on public.accounting_budgets(department_id);
create index if not exists accounting_commitments_created_by_idx on public.accounting_commitments(created_by);
create index if not exists accounting_commitments_department_id_idx on public.accounting_commitments(department_id);
create index if not exists accounting_commitments_project_id_idx on public.accounting_commitments(project_id);
create index if not exists accounting_payment_settings_updated_by_idx on public.accounting_payment_settings(updated_by);
create index if not exists accounting_period_closures_closed_by_idx on public.accounting_period_closures(closed_by);
create index if not exists accounting_projects_created_by_idx on public.accounting_projects(created_by);
create index if not exists accounting_projects_department_id_idx on public.accounting_projects(department_id);
create index if not exists accounting_transaction_events_actor_id_idx on public.accounting_transaction_events(actor_id);
create index if not exists accounting_transactions_category_direction_idx on public.accounting_transactions(category_id,direction);
create index if not exists accounting_transactions_entered_by_idx on public.accounting_transactions(entered_by);
create index if not exists accounting_transactions_validated_by_idx on public.accounting_transactions(validated_by);
create index if not exists accounting_transactions_reversal_idx on public.accounting_transactions(reverses_transaction_id);

-- Split write policies from SELECT policies to avoid redundant permissive SELECT paths.
drop policy if exists accounting_accounts_admin_write on public.accounting_accounts;
create policy accounting_accounts_admin_insert on public.accounting_accounts
for insert to authenticated with check (public.has_permission('gerer_comptabilite'));
create policy accounting_accounts_admin_update on public.accounting_accounts
for update to authenticated using (public.has_permission('gerer_comptabilite'))
with check (public.has_permission('gerer_comptabilite'));

drop policy if exists accounting_categories_admin_write on public.accounting_categories;
create policy accounting_categories_admin_insert on public.accounting_categories
for insert to authenticated with check (public.has_permission('gerer_comptabilite'));
create policy accounting_categories_admin_update on public.accounting_categories
for update to authenticated using (public.has_permission('gerer_comptabilite'))
with check (public.has_permission('gerer_comptabilite'));
create policy accounting_categories_admin_delete on public.accounting_categories
for delete to authenticated using (public.has_permission('gerer_comptabilite'));

drop policy if exists accounting_budgets_admin_write on public.accounting_budgets;
create policy accounting_budgets_admin_insert on public.accounting_budgets
for insert to authenticated with check (public.has_permission('gerer_comptabilite'));
create policy accounting_budgets_admin_update on public.accounting_budgets
for update to authenticated using (public.has_permission('gerer_comptabilite'))
with check (public.has_permission('gerer_comptabilite'));
create policy accounting_budgets_admin_delete on public.accounting_budgets
for delete to authenticated using (public.has_permission('gerer_comptabilite'));

drop policy if exists accounting_projects_admin_write on public.accounting_projects;
create policy accounting_projects_admin_insert on public.accounting_projects
for insert to authenticated with check (public.has_permission('gerer_comptabilite'));
create policy accounting_projects_admin_update on public.accounting_projects
for update to authenticated using (public.has_permission('gerer_comptabilite'))
with check (public.has_permission('gerer_comptabilite'));
create policy accounting_projects_admin_delete on public.accounting_projects
for delete to authenticated using (public.has_permission('gerer_comptabilite'));

drop policy if exists accounting_commitments_admin_write on public.accounting_commitments;
create policy accounting_commitments_admin_insert on public.accounting_commitments
for insert to authenticated with check (public.has_permission('gerer_comptabilite'));
create policy accounting_commitments_admin_update on public.accounting_commitments
for update to authenticated using (public.has_permission('gerer_comptabilite'))
with check (public.has_permission('gerer_comptabilite'));
create policy accounting_commitments_admin_delete on public.accounting_commitments
for delete to authenticated using (public.has_permission('gerer_comptabilite'));
