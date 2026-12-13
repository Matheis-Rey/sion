-- Suivi des effectifs présents par culte pour Ordre et Accueil.
create table if not exists public.church_service_attendance_counts (
  id uuid primary key default gen_random_uuid(),
  service_date date not null,
  service_name text not null default 'Culte',
  adults_count integer not null check (adults_count >= 0),
  children_count integer not null check (children_count >= 0),
  created_by uuid not null default public.current_member_id() references public.members(id),
  updated_by uuid not null default public.current_member_id() references public.members(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint church_service_attendance_counts_name_check check (length(trim(service_name)) between 1 and 100),
  constraint church_service_attendance_counts_unique unique (service_date, service_name)
);
create index if not exists church_service_attendance_counts_date_idx
  on public.church_service_attendance_counts(service_date desc);

alter table public.church_service_attendance_counts enable row level security;
revoke all on public.church_service_attendance_counts from anon;
grant select, insert, update on public.church_service_attendance_counts to authenticated;

drop policy if exists church_service_counts_read on public.church_service_attendance_counts;
create policy church_service_counts_read on public.church_service_attendance_counts
for select to authenticated
using (
  public.is_active_member()
  and (
    public.is_pastor()
    or exists (
      select 1
      from public.department_leaders dl
      join public.departments d on d.id = dl.department_id
      where dl.member_id = public.current_member_id()
        and dl.statut = 'actif'
        and lower(trim(d.nom)) = lower('Ordre et Accueil')
    )
  )
);

drop policy if exists church_service_counts_insert on public.church_service_attendance_counts;
create policy church_service_counts_insert on public.church_service_attendance_counts
for insert to authenticated
with check (
  public.is_active_member()
  and exists (
    select 1
    from public.department_leaders dl
    join public.departments d on d.id = dl.department_id
    where dl.member_id = public.current_member_id()
      and dl.statut = 'actif'
      and lower(trim(d.nom)) = lower('Ordre et Accueil')
  )
  and created_by = public.current_member_id()
  and updated_by = public.current_member_id()
);

drop policy if exists church_service_counts_update on public.church_service_attendance_counts;
create policy church_service_counts_update on public.church_service_attendance_counts
for update to authenticated
using (
  public.is_active_member()
  and exists (
    select 1
    from public.department_leaders dl
    join public.departments d on d.id = dl.department_id
    where dl.member_id = public.current_member_id()
      and dl.statut = 'actif'
      and lower(trim(d.nom)) = lower('Ordre et Accueil')
  )
)
with check (
  public.is_active_member()
  and exists (
    select 1
    from public.department_leaders dl
    join public.departments d on d.id = dl.department_id
    where dl.member_id = public.current_member_id()
      and dl.statut = 'actif'
      and lower(trim(d.nom)) = lower('Ordre et Accueil')
  )
  and created_by = (select created_by from public.church_service_attendance_counts old_row where old_row.id = id)
  and updated_by = public.current_member_id()
);

create or replace function public.guard_church_service_attendance_counts()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := public.current_member_id();
    new.created_at := now();
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  new.updated_by := public.current_member_id();
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_guard_church_service_attendance_counts on public.church_service_attendance_counts;
create trigger trg_guard_church_service_attendance_counts
before insert or update on public.church_service_attendance_counts
for each row execute function public.guard_church_service_attendance_counts();

comment on table public.church_service_attendance_counts is
  'Effectifs agrégés adultes/enfants présents à chaque culte, saisis par les responsables Ordre et Accueil.';
