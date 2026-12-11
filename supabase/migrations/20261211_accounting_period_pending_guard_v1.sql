create or replace function private.accounting_guard_period_closure()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public, private
as $$
begin
  if new.period_end >= current_date then
    raise exception 'Une période ne peut être clôturée qu’après son dernier jour.';
  end if;
  if exists (
    select 1 from public.accounting_period_closures c
    where new.period_start <= c.period_end
      and new.period_end >= c.period_start
  ) then
    raise exception 'Cette période chevauche une période déjà clôturée.';
  end if;
  if exists (
    select 1 from public.accounting_transactions t
    where t.transaction_date between new.period_start and new.period_end
      and t.status = 'pending'
  ) then
    raise exception 'Des opérations sont encore en attente dans cette période. Valide-les ou rejette-les avant la clôture.';
  end if;
  return new;
end;
$$;
