begin;

create table if not exists public.music_expense_entries (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category = any (array[
    'materiel'::text, 'entretien'::text, 'transport'::text,
    'fonctionnement'::text, 'autre'::text
  ])),
  description text not null check (length(trim(description)) between 1 and 300),
  beneficiary text,
  expense_date date not null,
  amount bigint not null check (amount <> 0),
  payment_method text,
  transaction_reference text,
  receipt_reference text,
  note text,
  reverses_expense_id uuid references public.music_expense_entries(id),
  recorded_by uuid references public.members(id),
  recorded_at timestamptz not null default now(),
  constraint music_expense_amount_method_check check (
    (amount > 0 and payment_method is not null and reverses_expense_id is null)
    or (amount < 0 and reverses_expense_id is not null)
  ),
  constraint music_expense_payment_method_check check (
    payment_method is null or payment_method = any (array['especes'::text, 'mobile_money'::text])
  ),
  constraint music_expense_entries_reverses_expense_id_key unique (reverses_expense_id)
);

create index if not exists music_expense_entries_date_idx
  on public.music_expense_entries (expense_date desc, recorded_at desc);
create index if not exists music_expense_entries_recorded_at_idx
  on public.music_expense_entries (recorded_at desc);

create table if not exists public.music_expense_entry_events (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.music_expense_entries(id),
  category text not null,
  description text not null,
  beneficiary text,
  expense_date date not null,
  amount bigint not null,
  payment_method text,
  transaction_reference text,
  receipt_reference text,
  note text,
  reverses_expense_id uuid,
  actor_id uuid references public.members(id),
  event_at timestamptz not null default now()
);

create index if not exists music_expense_entry_events_expense_idx
  on public.music_expense_entry_events (expense_id, event_at desc);
create index if not exists music_expense_entry_events_event_at_idx
  on public.music_expense_entry_events (event_at desc);

create or replace function private.guard_music_expense_entry()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'private'
as $function$
declare
  original public.music_expense_entries%rowtype;
begin
  if tg_op <> 'INSERT' then
    raise exception 'Écriture immuable : effectuez une annulation tracée.';
  end if;

  if not private.is_music_finance_operator() then
    raise exception 'Droit de gestion financière du Groupe musical requis.';
  end if;

  if new.amount > 0 then
    if new.payment_method is null or new.reverses_expense_id is not null then
      raise exception 'Mode de paiement requis pour une dépense.';
    end if;
    if new.payment_method = 'mobile_money'
      and nullif(trim(new.transaction_reference), '') is null then
      raise exception 'La référence de transaction est obligatoire pour un paiement Mobile Money.';
    end if;
  else
    if new.reverses_expense_id is null then
      raise exception 'Une annulation doit référencer la dépense initiale.';
    end if;

    select * into original
    from public.music_expense_entries
    where id = new.reverses_expense_id;

    if not found
      or original.amount <= 0
      or original.category <> new.category
      or new.amount <> -original.amount then
      raise exception 'L’annulation ne correspond pas à la dépense initiale.';
    end if;

    if exists (
      select 1 from public.music_expense_entries
      where reverses_expense_id = original.id
    ) then
      raise exception 'Cette dépense a déjà été annulée.';
    end if;

    new.payment_method := null;
    new.transaction_reference := null;
  end if;

  new.recorded_by := public.current_member_id();
  new.recorded_at := now();
  return new;
end;
$function$;

create or replace function private.log_music_expense_entry()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'private'
as $function$
begin
  insert into public.music_expense_entry_events (
    expense_id, category, description, beneficiary, expense_date,
    amount, payment_method, transaction_reference, receipt_reference,
    note, reverses_expense_id, actor_id
  ) values (
    new.id, new.category, new.description, new.beneficiary, new.expense_date,
    new.amount, new.payment_method, new.transaction_reference, new.receipt_reference,
    new.note, new.reverses_expense_id, public.current_member_id()
  );
  return new;
end;
$function$;

create or replace function private.deny_music_expense_audit_mutation()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'private'
as $function$
begin
  raise exception 'Le journal financier est immuable.';
end;
$function$;

drop trigger if exists trg_music_expense_entry_guard on public.music_expense_entries;
create trigger trg_music_expense_entry_guard
before insert or update or delete on public.music_expense_entries
for each row execute function private.guard_music_expense_entry();

drop trigger if exists trg_music_expense_entry_log on public.music_expense_entries;
create trigger trg_music_expense_entry_log
after insert on public.music_expense_entries
for each row execute function private.log_music_expense_entry();

drop trigger if exists trg_music_expense_entry_events_immutable on public.music_expense_entry_events;
create trigger trg_music_expense_entry_events_immutable
before update or delete on public.music_expense_entry_events
for each row execute function private.deny_music_expense_audit_mutation();

alter table public.music_expense_entries enable row level security;
alter table public.music_expense_entry_events enable row level security;

drop policy if exists music_expense_entries_read on public.music_expense_entries;
create policy music_expense_entries_read
on public.music_expense_entries for select to authenticated
using (
  private.is_music_finance_operator()
  or (public.session_ok() and public.is_pastor())
);

drop policy if exists music_expense_entries_insert on public.music_expense_entries;
create policy music_expense_entries_insert
on public.music_expense_entries for insert to authenticated
with check (private.is_music_finance_operator());

drop policy if exists music_expense_entries_no_update on public.music_expense_entries;
create policy music_expense_entries_no_update
on public.music_expense_entries for update to authenticated
using (false) with check (false);

drop policy if exists music_expense_entries_no_delete on public.music_expense_entries;
create policy music_expense_entries_no_delete
on public.music_expense_entries for delete to authenticated
using (false);

drop policy if exists music_expense_entry_events_read on public.music_expense_entry_events;
create policy music_expense_entry_events_read
on public.music_expense_entry_events for select to authenticated
using (
  private.is_music_finance_operator()
  or (public.session_ok() and public.is_pastor())
);

grant select, insert on public.music_expense_entries to authenticated;
revoke update, delete on public.music_expense_entries from anon, authenticated;
grant select on public.music_expense_entry_events to authenticated;
revoke insert, update, delete on public.music_expense_entry_events from anon, authenticated;

comment on table public.music_expense_entries is
  'Dépenses internes du Groupe musical. Écritures immuables ; toute annulation est une contre-écriture tracée.';
comment on table public.music_expense_entry_events is
  'Journal immuable des opérations sur les dépenses internes du Groupe musical.';

notify pgrst, 'reload schema';

commit;