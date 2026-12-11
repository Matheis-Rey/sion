alter table public.accounting_transactions
  add column if not exists project_id uuid
  references public.accounting_projects(id) on delete restrict;
create index if not exists accounting_transactions_project_id_idx
  on public.accounting_transactions(project_id);

CREATE OR REPLACE FUNCTION private.accounting_guard_transaction()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  v_scope text;
  v_department_id smallint;
  v_opening_date date;
  v_original public.accounting_transactions%rowtype;
  v_commitment public.accounting_commitments%rowtype;
  v_pending_amount bigint;
  v_project public.accounting_projects%rowtype;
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
         or new.commitment_id is distinct from v_original.commitment_id
         or new.project_id is distinct from v_original.project_id then
        raise exception 'Une contrepassation doit annuler exactement une opération validée.';
      end if;
      if position('Motif :' in new.description) = 0
         or length(trim(split_part(new.description,'Motif :',2))) = 0 then
        raise exception 'Un motif détaillé est obligatoire pour toute contrepassation.';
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
        select coalesce(sum(t.amount),0) into v_pending_amount
        from public.accounting_transactions t
        where t.commitment_id = new.commitment_id
          and t.status = 'pending'
          and t.reverses_transaction_id is null;
        if v_commitment.status not in ('open','partial')
           or new.amount > (v_commitment.amount - v_commitment.settled_amount - v_pending_amount) then
          raise exception 'Le montant dépasse le reste disponible après prise en compte des règlements en attente.';
        end if;
      end if;
    elsif new.reverses_transaction_id is not null and v_original.commitment_id is not null then
      raise exception 'La contrepassation doit rester liée à la dette ou créance d’origine.';
    end if;

    if new.project_id is not null then
      select * into v_project from public.accounting_projects
      where id = new.project_id;
      if not found then
        raise exception 'Projet comptable introuvable.';
      end if;
      if v_project.department_id is distinct from new.department_id then
        raise exception 'Le département de l’opération doit correspondre à celui du projet.';
      end if;
      if v_project.status in ('completed','cancelled') and new.reverses_transaction_id is null then
        raise exception 'Ce projet est clôturé et ne peut plus recevoir de nouvelles opérations.';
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
$function$
;
