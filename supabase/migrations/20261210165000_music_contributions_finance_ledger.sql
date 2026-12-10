-- SION — Cotisations du Groupe musical
create table if not exists public.music_member_dues (
 id uuid primary key default gen_random_uuid(),
 member_id uuid not null references public.members(id),
 effective_month date not null check(extract(day from effective_month)=1),
 monthly_amount bigint not null check(monthly_amount>=0),
 created_by uuid, created_at timestamptz not null default now(),
 unique(member_id,effective_month)
);
create table if not exists public.music_contribution_entries (
 id uuid primary key default gen_random_uuid(),
 member_id uuid not null references public.members(id),
 entry_type text not null check(entry_type in ('mensuelle','spontanee')),
 period_month date,
 amount bigint not null check(amount<>0),
 payment_method text check(payment_method in ('especes','mobile_money')),
 transaction_reference text, note text,
 reverses_entry_id uuid unique references public.music_contribution_entries(id),
 recorded_by uuid, recorded_at timestamptz not null default now(),
 check((entry_type='mensuelle' and period_month is not null and extract(day from period_month)=1)
    or (entry_type='spontanee' and period_month is null)),
 check((amount>0 and payment_method is not null and reverses_entry_id is null)
    or (amount<0 and reverses_entry_id is not null))
);
create table if not exists public.music_finance_authorizations (
 id uuid primary key default gen_random_uuid(), member_id uuid not null references public.members(id),
 granted_by uuid, granted_at timestamptz not null default now(), revoked_by uuid, revoked_at timestamptz
);
create table if not exists public.music_finance_authorization_events (
 id uuid primary key default gen_random_uuid(), authorization_id uuid not null references public.music_finance_authorizations(id),
 member_id uuid not null references public.members(id), action text not null check(action in ('autorisation','retrait')),
 actor_id uuid, event_at timestamptz not null default now()
);
create table if not exists public.music_member_dues_events (
 id uuid primary key default gen_random_uuid(), dues_id uuid not null references public.music_member_dues(id),
 member_id uuid not null references public.members(id), effective_month date not null, monthly_amount bigint not null,
 actor_id uuid, event_at timestamptz not null default now()
);
create table if not exists public.music_contribution_entry_events (
 id uuid primary key default gen_random_uuid(), entry_id uuid not null references public.music_contribution_entries(id),
 member_id uuid not null references public.members(id), entry_type text not null, period_month date,
 amount bigint not null, payment_method text, transaction_reference text, reverses_entry_id uuid,
 actor_id uuid, event_at timestamptz not null default now()
);
create or replace function private.is_music_finance_manager()
returns boolean language sql stable security definer set search_path=public,private as $$
 select coalesce(public.session_ok(),false) and coalesce(private.is_music_member(),false)
 and coalesce(private.is_music_attendance_manager(),false);
$$;
create or replace function private.is_music_finance_operator()
returns boolean language sql stable security definer set search_path=public,private as $$
 select coalesce(public.session_ok(),false) and coalesce(private.is_music_member(),false)
 and (coalesce(private.is_music_attendance_manager(),false) or exists(
   select 1 from public.music_finance_authorizations a
   where a.member_id=public.current_member_id() and a.revoked_at is null));
$$;
create or replace function private.guard_music_finance_authorization()
returns trigger language plpgsql security definer set search_path=public,private as $$
begin
 if not private.is_music_finance_manager() then raise exception 'Seul le responsable musical peut gérer les autorisations financières.'; end if;
 if not exists(select 1 from public.member_departments md join public.members m on m.id=md.member_id
   where md.member_id=new.member_id and md.department_id=1 and m.statut='membre' and m.compte_actif=true)
 then raise exception 'La personne désignée doit être un membre actif du Groupe musical.'; end if;
 if tg_op='INSERT' then
   new.granted_by:=public.current_member_id(); new.granted_at:=now(); new.revoked_by:=null; new.revoked_at:=null; return new;
 end if;
 if old.revoked_at is not null then raise exception 'Cette autorisation a déjà été retirée.'; end if;
 if new.member_id<>old.member_id or new.granted_by is distinct from old.granted_by or new.granted_at is distinct from old.granted_at
 then raise exception 'Les informations initiales de cette autorisation sont immuables.'; end if;
 new.revoked_by:=public.current_member_id(); new.revoked_at:=now(); return new;
end $$;
create or replace function private.log_music_finance_authorization()
returns trigger language plpgsql security definer set search_path=public,private as $$
begin
 insert into public.music_finance_authorization_events(authorization_id,member_id,action,actor_id)
 values(new.id,new.member_id,case when tg_op='INSERT' then 'autorisation' else 'retrait' end,public.current_member_id());
 return new;
end $$;
create or replace function private.guard_music_member_dues()
returns trigger language plpgsql security definer set search_path=public,private as $$
begin
 if tg_op<>'INSERT' then raise exception 'Les barèmes sont immuables : créez une nouvelle version.'; end if;
 if not private.is_music_finance_operator() then raise exception 'Droit de gestion des cotisations requis.'; end if;
 if not exists(select 1 from public.member_departments md join public.members m on m.id=md.member_id
   where md.member_id=new.member_id and md.department_id=1 and m.statut='membre' and m.compte_actif=true)
 then raise exception 'Le membre sélectionné n’appartient pas au Groupe musical.'; end if;
 new.created_by:=public.current_member_id(); new.created_at:=now(); return new;
end $$;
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
create or replace function private.log_music_member_dues()
returns trigger language plpgsql security definer set search_path=public,private as $$
begin
 insert into public.music_member_dues_events(dues_id,member_id,effective_month,monthly_amount,actor_id)
 values(new.id,new.member_id,new.effective_month,new.monthly_amount,public.current_member_id()); return new;
end $$;
create or replace function private.log_music_contribution_entry()
returns trigger language plpgsql security definer set search_path=public,private as $$
begin
 insert into public.music_contribution_entry_events(entry_id,member_id,entry_type,period_month,amount,payment_method,transaction_reference,reverses_entry_id,actor_id)
 values(new.id,new.member_id,new.entry_type,new.period_month,new.amount,new.payment_method,new.transaction_reference,new.reverses_entry_id,public.current_member_id()); return new;
end $$;
create or replace function private.deny_music_finance_audit_mutation()
returns trigger language plpgsql security definer set search_path=public,private as $$
begin raise exception 'Le journal financier est immuable.'; end $$;
create trigger trg_music_finance_auth_guard before insert or update on public.music_finance_authorizations for each row execute function private.guard_music_finance_authorization();
create trigger trg_music_finance_auth_log after insert or update on public.music_finance_authorizations for each row execute function private.log_music_finance_authorization();
create trigger trg_music_member_dues_guard before insert or update or delete on public.music_member_dues for each row execute function private.guard_music_member_dues();
create trigger trg_music_member_dues_log after insert on public.music_member_dues for each row execute function private.log_music_member_dues();
create trigger trg_music_contribution_guard before insert or update or delete on public.music_contribution_entries for each row execute function private.guard_music_contribution_entry();
create trigger trg_music_contribution_log after insert on public.music_contribution_entries for each row execute function private.log_music_contribution_entry();
create trigger trg_music_finance_auth_events_immutable before update or delete on public.music_finance_authorization_events for each row execute function private.deny_music_finance_audit_mutation();
create trigger trg_music_member_dues_events_immutable before update or delete on public.music_member_dues_events for each row execute function private.deny_music_finance_audit_mutation();
create trigger trg_music_contribution_events_immutable before update or delete on public.music_contribution_entry_events for each row execute function private.deny_music_finance_audit_mutation();
alter table public.music_member_dues enable row level security;
alter table public.music_contribution_entries enable row level security;
alter table public.music_finance_authorizations enable row level security;
alter table public.music_finance_authorization_events enable row level security;
alter table public.music_member_dues_events enable row level security;
alter table public.music_contribution_entry_events enable row level security;
create policy music_member_dues_read on public.music_member_dues for select to authenticated using(member_id=public.current_member_id() or private.is_music_finance_operator() or (public.session_ok() and public.is_pastor()));
create policy music_member_dues_insert on public.music_member_dues for insert to authenticated with check(private.is_music_finance_operator());
create policy music_member_dues_no_update on public.music_member_dues for update to authenticated using(false) with check(false);
create policy music_member_dues_no_delete on public.music_member_dues for delete to authenticated using(false);
create policy music_contribution_entries_read on public.music_contribution_entries for select to authenticated using(member_id=public.current_member_id() or private.is_music_finance_operator() or (public.session_ok() and public.is_pastor()));
create policy music_contribution_entries_insert on public.music_contribution_entries for insert to authenticated with check(private.is_music_finance_operator());
create policy music_contribution_entries_no_update on public.music_contribution_entries for update to authenticated using(false) with check(false);
create policy music_contribution_entries_no_delete on public.music_contribution_entries for delete to authenticated using(false);
create policy music_finance_authorizations_read on public.music_finance_authorizations for select to authenticated using(private.is_music_finance_manager() or member_id=public.current_member_id() or (public.session_ok() and public.is_pastor()));
create policy music_finance_authorizations_insert on public.music_finance_authorizations for insert to authenticated with check(private.is_music_finance_manager());
create policy music_finance_authorizations_update on public.music_finance_authorizations for update to authenticated using(private.is_music_finance_manager()) with check(private.is_music_finance_manager());
create policy music_finance_authorizations_no_delete on public.music_finance_authorizations for delete to authenticated using(false);
create policy music_finance_authorization_events_read on public.music_finance_authorization_events for select to authenticated using(private.is_music_finance_operator() or (public.session_ok() and public.is_pastor()));
create policy music_member_dues_events_read on public.music_member_dues_events for select to authenticated using(private.is_music_finance_operator() or (public.session_ok() and public.is_pastor()));
create policy music_contribution_entry_events_read on public.music_contribution_entry_events for select to authenticated using(private.is_music_finance_operator() or (public.session_ok() and public.is_pastor()));
revoke all on public.music_member_dues,public.music_contribution_entries,public.music_finance_authorizations,public.music_finance_authorization_events,public.music_member_dues_events,public.music_contribution_entry_events from anon;
grant select,insert on public.music_member_dues,public.music_contribution_entries to authenticated;
grant select,insert,update on public.music_finance_authorizations to authenticated;
grant select on public.music_finance_authorization_events,public.music_member_dues_events,public.music_contribution_entry_events to authenticated;
grant execute on function private.is_music_finance_manager() to authenticated;
grant execute on function private.is_music_finance_operator() to authenticated;
