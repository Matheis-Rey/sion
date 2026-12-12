-- Scope the administrative accounting audit trail to the owning ledger.
drop policy if exists accounting_admin_events_read on public.accounting_admin_events;
create policy accounting_admin_events_read on public.accounting_admin_events
for select to authenticated
using (
  (
    public.has_permission('gerer_comptabilite')
    and (
      (entity_type = 'accounting_accounts' and exists (
        select 1 from public.accounting_accounts a
        where a.id::text = accounting_admin_events.entity_id and a.scope = 'central' and a.department_id is null
      ))
      or (entity_type = 'accounting_budgets' and exists (
        select 1 from public.accounting_budgets b
        where b.id::text = accounting_admin_events.entity_id and b.department_id is null
      ))
      or (entity_type = 'accounting_projects' and exists (
        select 1 from public.accounting_projects p
        where p.id::text = accounting_admin_events.entity_id and p.department_id is null
      ))
      or (entity_type = 'accounting_commitments' and exists (
        select 1 from public.accounting_commitments c
        where c.id::text = accounting_admin_events.entity_id and c.department_id is null
      ))
      or (entity_type = 'accounting_period_closures' and exists (
        select 1 from public.accounting_period_closures c
        where c.id::text = accounting_admin_events.entity_id and c.department_id is null
      ))
      or entity_type in ('accounting_categories','accounting_payment_settings')
    )
  )
  or
  (
    (entity_type = 'accounting_accounts' and exists (
      select 1 from public.accounting_accounts a join public.department_leaders dl on dl.department_id = a.department_id
      where a.id::text = accounting_admin_events.entity_id and a.scope = 'department'
        and dl.member_id = public.current_member_id() and dl.statut = 'actif'
    ))
    or (entity_type = 'accounting_budgets' and exists (
      select 1 from public.accounting_budgets b join public.department_leaders dl on dl.department_id = b.department_id
      where b.id::text = accounting_admin_events.entity_id
        and dl.member_id = public.current_member_id() and dl.statut = 'actif'
    ))
    or (entity_type = 'accounting_projects' and exists (
      select 1 from public.accounting_projects p join public.department_leaders dl on dl.department_id = p.department_id
      where p.id::text = accounting_admin_events.entity_id
        and dl.member_id = public.current_member_id() and dl.statut = 'actif'
    ))
    or (entity_type = 'accounting_commitments' and exists (
      select 1 from public.accounting_commitments c join public.department_leaders dl on dl.department_id = c.department_id
      where c.id::text = accounting_admin_events.entity_id
        and dl.member_id = public.current_member_id() and dl.statut = 'actif'
    ))
    or (entity_type = 'accounting_period_closures' and exists (
      select 1 from public.accounting_period_closures c join public.department_leaders dl on dl.department_id = c.department_id
      where c.id::text = accounting_admin_events.entity_id
        and dl.member_id = public.current_member_id() and dl.statut = 'actif'
    ))
  )
);
