drop policy if exists accounting_period_closures_read on public.accounting_period_closures;
create policy accounting_period_closures_read on public.accounting_period_closures
for select to authenticated
using (
  public.has_permission('gerer_comptabilite')
  or exists (
    select 1 from public.department_leaders dl
    where dl.member_id = public.current_member_id()
      and dl.statut = 'actif'
  )
);
