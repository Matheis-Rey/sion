-- SION / Ordre et Accueil: phone actions and visitor follow-up
alter table public.member_private
  add column if not exists telephone_whatsapp boolean not null default false;

alter table public.members
  add column if not exists visiteur_converti_le timestamptz;

create table if not exists public.visitor_followups (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  contact_date timestamptz not null default now(),
  channel text not null default 'telephone'
    check (channel in ('telephone','whatsapp','visite','autre')),
  outcome text not null
    check (outcome in ('sans_reponse','a_rappeler','interesse','ne_souhaite_pas','autre')),
  notes text,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);

create index if not exists visitor_followups_member_date_idx
  on public.visitor_followups(member_id, contact_date desc);

alter table public.visitor_followups enable row level security;

drop policy if exists visitor_followups_lecture on public.visitor_followups;
create policy visitor_followups_lecture
  on public.visitor_followups for select to authenticated
  using (public.has_permission('gerer_membres'));

drop policy if exists visitor_followups_ajout on public.visitor_followups;
create policy visitor_followups_ajout
  on public.visitor_followups for insert to authenticated
  with check (public.has_permission('gerer_membres') and created_by = auth.uid());

drop policy if exists visitor_followups_modification on public.visitor_followups;
create policy visitor_followups_modification
  on public.visitor_followups for update to authenticated
  using (public.has_permission('gerer_membres'))
  with check (public.has_permission('gerer_membres'));

grant select, insert, update on public.visitor_followups to authenticated;

drop function if exists public.contact_visible(uuid);
create function public.contact_visible(p_member uuid)
returns table (
  telephone text,
  email text,
  bapteme_eau boolean,
  bapteme_esprit boolean,
  telephone_whatsapp boolean
)
language sql
stable
security definer
set search_path to 'pg_catalog', 'public', 'pg_temp'
as $function$
  select
    case when mp.show_telephone then mp.telephone end,
    case when mp.show_email then mp.email end,
    case when mp.show_baptemes then mp.bapteme_eau end,
    case when mp.show_baptemes then mp.bapteme_esprit end,
    case when mp.show_telephone then mp.telephone_whatsapp else false end
  from public.member_private mp
  join public.members m on m.id = mp.member_id
  where mp.member_id = p_member
    and m.statut = 'membre'
    and public.is_active_member()
$function$;

revoke all on function public.contact_visible(uuid) from public;
revoke all on function public.contact_visible(uuid) from public, anon;
grant execute on function public.contact_visible(uuid) to authenticated;

revoke all on function public.convertir_visiteur(uuid, text, smallint, smallint[]) from public, anon;
grant execute on function public.convertir_visiteur(uuid, text, smallint, smallint[]) to authenticated;

create or replace function public.convertir_visiteur(
  p_member uuid,
  p_email text,
  p_dept_principal smallint,
  p_dept_secondaires smallint[]
)
returns void
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'pg_temp'
as $function$
declare
  v_email text := nullif(lower(btrim(p_email)), '');
  v_dep smallint;
begin
  if not public.has_permission('gerer_membres') then
    raise exception 'Vous n''avez pas l''autorisation de modifier les fiches.' using errcode = '42501';
  end if;

  if not exists (select 1 from public.members where id = p_member and statut = 'visiteur') then
    raise exception 'Cette personne de passage est introuvable.' using errcode = 'P0002';
  end if;

  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Adresse e-mail invalide.';
  end if;

  if p_dept_principal is not null
     and not exists (select 1 from public.departments where id = p_dept_principal) then
    raise exception 'Département inconnu.';
  end if;

  update public.members
  set statut = 'membre', visiteur_converti_le = now()
  where id = p_member;

  update public.member_private set email = v_email where member_id = p_member;

  if p_dept_principal is not null then
    insert into public.member_departments (member_id, department_id, principal)
    values (p_member, p_dept_principal, true);
  end if;

  foreach v_dep in array coalesce(p_dept_secondaires, '{}'::smallint[]) loop
    if v_dep is distinct from p_dept_principal
       and exists (select 1 from public.departments where id = v_dep) then
      insert into public.member_departments (member_id, department_id, principal)
      values (p_member, v_dep, false)
      on conflict do nothing;
    end if;
  end loop;
end;
$function$;


-- Pending accounts and visitors remain invisible to ordinary active members.
drop policy if exists members_lecture on public.members;
create policy members_lecture on public.members
for select
using (
  ((user_id = auth.uid()) and session_ok())
  or (
    statut = 'membre'
    and compte_actif = true
    and mdp_temporaire = false
    and user_id is not null
    and is_active_member()
  )
  or has_permission('gerer_membres')
  or (
    has_permission('desactiver_membres')
    and statut = 'membre' and compte_actif = true
    and mdp_temporaire = false and user_id is not null
  )
  or (
    has_permission('supprimer_membres')
    and statut = 'membre' and compte_actif = true
    and mdp_temporaire = false and user_id is not null
  )
);

drop policy if exists member_departments_lecture on public.member_departments;
create policy member_departments_lecture on public.member_departments
for select
using (
  has_permission('gerer_membres')
  or (
    is_active_member()
    and exists (
      select 1 from public.members m
      where m.id = member_id
        and m.statut = 'membre'
        and m.compte_actif = true
        and m.mdp_temporaire = false
        and m.user_id is not null
    )
  )
);


-- Private data from pending records is only available to the pastor/member managers.
drop policy if exists private_lecture on public.member_private;
create policy private_lecture on public.member_private
for select
using (
  member_id = current_member_id()
  or has_permission('gerer_membres')
  or (
    has_permission('voir_donnees_privees')
    and exists (
      select 1 from public.members m
      where m.id = member_private.member_id
        and m.statut = 'membre'
        and m.compte_actif = true
        and m.mdp_temporaire = false
        and m.user_id is not null
    )
  )
);


-- Attribution de l'invitation : un membre actif peut être identifié comme invitant.
alter table public.members
  add column if not exists a_ete_invite boolean not null default false,
  add column if not exists invite_par uuid references public.members(id) on delete set null;

create index if not exists members_invite_par_idx on public.members(invite_par)
  where invite_par is not null;

alter table public.members
  drop constraint if exists members_invitation_coherence;
alter table public.members
  add constraint members_invitation_coherence
  check ((a_ete_invite = true and invite_par is not null) or (a_ete_invite = false and invite_par is null));
