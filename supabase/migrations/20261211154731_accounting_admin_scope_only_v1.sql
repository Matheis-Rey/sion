-- Restrict all church-wide accounting management data to authorized accounting users.
drop policy if exists accounting_projects_read on public.accounting_projects;
create policy accounting_projects_read on public.accounting_projects
for select to authenticated using (public.has_permission('gerer_comptabilite'));

drop policy if exists accounting_budgets_read on public.accounting_budgets;
create policy accounting_budgets_read on public.accounting_budgets
for select to authenticated using (public.has_permission('gerer_comptabilite'));

drop policy if exists accounting_commitments_read on public.accounting_commitments;
create policy accounting_commitments_read on public.accounting_commitments
for select to authenticated using (public.has_permission('gerer_comptabilite'));

drop policy if exists accounting_period_closures_read on public.accounting_period_closures;
create policy accounting_period_closures_read on public.accounting_period_closures
for select to authenticated using (public.has_permission('gerer_comptabilite'));
