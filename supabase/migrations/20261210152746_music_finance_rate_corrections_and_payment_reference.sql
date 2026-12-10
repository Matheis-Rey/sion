alter table public.music_member_dues drop constraint if exists music_member_dues_member_month_unique;
alter table public.music_member_dues drop constraint if exists music_member_dues_member_id_effective_month_key;
create index if not exists music_member_dues_lookup_idx on public.music_member_dues(member_id,effective_month desc,created_at desc);
create index if not exists music_contribution_entries_member_period_idx on public.music_contribution_entries(member_id,period_month,recorded_at desc);
create index if not exists music_contribution_entries_recorded_at_idx on public.music_contribution_entries(recorded_at desc);

create or replace function private.guard_music_contribution_entry()
returns trigger language plpgsql security definer set search_path=public,private as $$
declare original public.music_contribution_entries%rowtype;
begin
 if tg_op<>'INSERT' then raise exception 'Écriture immuable : effectuez une annulation tracée.'; end if;
 if not private.is_music_finance_operator() then raise exception 'Droit de gestion des cotisations requis.'; end if;
 if not exists(select 1 from public.member_departments md join public.members m on m.id=md.member_id
   where md.member_id=new.member_id and md.department_id=1 and m.statut='membre' and m.compte_actif=true)
 then raise exception 'Le membre sélectionné n’appartient pas au Groupe musical.'; end if;
 if new.amount>0 then
   if new.payment_method is null or new.reverses_entry_id is not null then raise exception 'Mode de paiement requis.'; end if;
   if new.payment_method='mobile_money' and nullif(trim(new.transaction_reference),'') is null
   then raise exception 'La référence de transaction est obligatoire pour un paiement Mobile Money.'; end if;
 else
   if new.reverses_entry_id is null then raise exception 'Une annulation doit référencer le paiement initial.'; end if;
   select * into original from public.music_contribution_entries where id=new.reverses_entry_id;
   if not found or original.amount<=0 or original.member_id<>new.member_id or original.entry_type<>new.entry_type
    or original.period_month is distinct from new.period_month or new.amount<>-original.amount
   then raise exception 'L’annulation ne correspond pas au paiement initial.'; end if;
   if exists(select 1 from public.music_contribution_entries where reverses_entry_id=original.id)
   then raise exception 'Ce paiement a déjà été annulé.'; end if;
   new.payment_method:=null; new.transaction_reference:=null;
 end if;
 new.recorded_by:=public.current_member_id(); new.recorded_at:=now(); return new;
end $$;