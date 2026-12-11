-- SION — intégrité complémentaire du registre comptable.
create or replace function private.accounting_guard_transaction()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public, private
as $$
declare
  v_scope text;
  v_department_id smallint;
  v_opening_date date;
  v_original public.accounting_transactions%rowtype;
begin
  if tg_op = 'INSERT' then
    if new.entered_by is distinct from public.current_member_id() then
      raise exception 'L’auteur de l’opération doit être le compte connecté.';
    end if;

    select a.scope, a.department_id, a.opening_balance_date
      into v_scope, v_department_id, v_opening_date
    from public.accounting_accounts a
    where a.id = new.account_id and a.active = true;

    if not found then
      raise exception 'La caisse ou le compte sélectionné est indisponible.';
    end if;
    if (v_scope = 'central' and new.department_id is not null)
       or (v_scope = 'department' and new.department_id is distinct from v_department_id) then
      raise exception 'La caisse sélectionnée ne correspond pas au département de l’opération.';
    end if;
    if new.transaction_date < v_opening_date then
      raise exception 'La date de l’opération ne peut pas précéder la date du solde d’ouverture de la caisse.';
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

create or replace function private.accounting_guard_period_closure()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public, private
as $$
begin
  if exists (
    select 1 from public.accounting_period_closures c
    where new.period_start <= c.period_end
      and new.period_end >= c.period_start
  ) then
    raise exception 'Cette période chevauche une période déjà clôturée.';
  end if;
  return new;
end;
$$;

drop trigger if exists accounting_period_closures_guard on public.accounting_period_closures;
create trigger accounting_period_closures_guard
before insert on public.accounting_period_closures
for each row execute function private.accounting_guard_period_closure();
