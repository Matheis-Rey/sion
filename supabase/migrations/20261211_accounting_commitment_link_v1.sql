-- Associer les règlements aux dettes/créances et mettre à jour le solde seulement après validation.

alter table public.accounting_transactions
  add column if not exists commitment_id uuid
  references public.accounting_commitments(id) on delete restrict;
create index if not exists accounting_transactions_commitment_idx
  on public.accounting_transactions(commitment_id, transaction_date desc)
  where commitment_id is not null;

alter table public.accounting_commitments
  drop constraint if exists accounting_commitments_check1;
alter table public.accounting_commitments
  add constraint accounting_commitments_settlement_status_check check (
    (status = 'settled' and settled_amount = amount)
    or (status = 'partial' and settled_amount > 0 and settled_amount < amount)
    or (status = 'open' and settled_amount = 0)
    or status = 'cancelled'
  );

create or replace function private.accounting_guard_commitment_settlement()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public, private
as $$
begin
  if (
    new.settled_amount is distinct from old.settled_amount
    or new.status is distinct from old.status
  ) and coalesce(current_setting('sion.accounting_commitment_payment', true),'') <> 'on' then
    raise exception 'Le solde d’une dette ou créance change uniquement après validation d’une opération comptable liée.';
  end if;
  return new;
end;
$$;

drop trigger if exists accounting_commitments_settlement_guard on public.accounting_commitments;
create trigger accounting_commitments_settlement_guard
before update on public.accounting_commitments
for each row execute function private.accounting_guard_commitment_settlement();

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
  v_commitment public.accounting_commitments%rowtype;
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
         or new.department_id is distinct from v_original.department_id
         or new.commitment_id is distinct from v_original.commitment_id then
        raise exception 'Une contrepassation doit annuler exactement une opération validée.';
      end if;
    end if;

    if new.commitment_id is not null then
      select * into v_commitment from public.accounting_commitments
      where id = new.commitment_id
      for update;
      if not found then
        raise exception 'Dette ou créance introuvable.';
      end if;
      if v_commitment.department_id is distinct from new.department_id then
        raise exception 'Le département de l’opération doit correspondre à celui de la dette ou créance.';
      end if;
      if new.reverses_transaction_id is null then
        if (v_commitment.kind = 'payable' and new.direction <> 'expense')
           or (v_commitment.kind = 'receivable' and new.direction <> 'income') then
          raise exception 'Le sens de l’opération ne correspond pas à la dette ou créance liée.';
        end if;
        if v_commitment.status not in ('open','partial')
           or new.amount > (v_commitment.amount - v_commitment.settled_amount) then
          raise exception 'Le montant dépasse le reste dû ou cette dette/créance est déjà soldée.';
        end if;
      end if;
    elsif new.reverses_transaction_id is not null and v_original.commitment_id is not null then
      raise exception 'La contrepassation doit rester liée à la dette ou créance d’origine.';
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

create or replace function private.accounting_apply_commitment_payment()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public, private
as $$
declare
  v_commitment public.accounting_commitments%rowtype;
  v_new_settled bigint;
  v_new_status text;
begin
  if old.status = 'pending' and new.status = 'validated' and new.commitment_id is not null then
    select * into v_commitment from public.accounting_commitments
    where id = new.commitment_id for update;
    if not found then
      raise exception 'Dette ou créance liée introuvable au moment de la validation.';
    end if;

    if new.reverses_transaction_id is null then
      v_new_settled := v_commitment.settled_amount + new.amount;
    else
      v_new_settled := v_commitment.settled_amount - new.amount;
    end if;

    if v_new_settled < 0 or v_new_settled > v_commitment.amount then
      raise exception 'Le règlement ne peut pas être appliqué au solde de cette dette ou créance.';
    end if;

    if v_new_settled = 0 then
      v_new_status := 'open';
    elsif v_new_settled = v_commitment.amount then
      v_new_status := 'settled';
    else
      v_new_status := 'partial';
    end if;

    perform set_config('sion.accounting_commitment_payment','on',true);
    update public.accounting_commitments
    set settled_amount = v_new_settled,
        status = v_new_status,
        updated_at = now()
    where id = new.commitment_id;
    perform set_config('sion.accounting_commitment_payment','off',true);
  end if;
  return new;
end;
$$;

drop trigger if exists accounting_commitment_payment_apply on public.accounting_transactions;
create trigger accounting_commitment_payment_apply
after update of status on public.accounting_transactions
for each row execute function private.accounting_apply_commitment_payment();
