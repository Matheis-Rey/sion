-- Remove legacy broad admin policies that would otherwise OR-bypass scoped RLS.
drop policy if exists accounting_accounts_admin_insert on public.accounting_accounts;
drop policy if exists accounting_accounts_admin_update on public.accounting_accounts;

drop policy if exists accounting_budgets_admin_delete on public.accounting_budgets;
drop policy if exists accounting_budgets_admin_insert on public.accounting_budgets;
drop policy if exists accounting_budgets_admin_update on public.accounting_budgets;

drop policy if exists accounting_projects_admin_delete on public.accounting_projects;
drop policy if exists accounting_projects_admin_insert on public.accounting_projects;
drop policy if exists accounting_projects_admin_update on public.accounting_projects;

drop policy if exists accounting_commitments_admin_delete on public.accounting_commitments;
drop policy if exists accounting_commitments_admin_insert on public.accounting_commitments;
drop policy if exists accounting_commitments_admin_update on public.accounting_commitments;
