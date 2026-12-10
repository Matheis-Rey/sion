-- SION / Familles et ÉCODIM : profils familiaux, enfants et photos liées aux parents

create table if not exists public.member_family_profiles (
  member_id uuid primary key references public.members(id) on delete cascade,
  spouse_member_id uuid references public.members(id) on delete set null,
  spouse_name text,
  has_children boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint member_family_spouse_not_self check (spouse_member_id is null or spouse_member_id <> member_id),
  constraint member_family_spouse_one_source check (spouse_member_id is null or spouse_name is null)
);
create index if not exists member_family_spouse_idx on public.member_family_profiles(spouse_member_id) where spouse_member_id is not null;

create table if not exists public.family_children (
  id uuid primary key default gen_random_uuid(),
  parent_member_id uuid not null references public.members(id) on delete cascade,
  second_parent_member_id uuid references public.members(id) on delete set null,
  first_name text not null check (length(btrim(first_name)) between 1 and 60),
  last_name text not null check (length(btrim(last_name)) between 1 and 60),
  date_of_birth date not null check (date_of_birth <= current_date),
  photo_path text,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists family_children_parent_idx on public.family_children(parent_member_id);
create index if not exists family_children_second_parent_idx on public.family_children(second_parent_member_id) where second_parent_member_id is not null;
create index if not exists family_children_birth_idx on public.family_children(date_of_birth);

create or replace function public.valider_second_parent_enfant()
returns trigger language plpgsql security definer
set search_path = 'pg_catalog', 'public', 'pg_temp'
as $$
declare v_conjoint uuid;
begin
  if new.second_parent_member_id is null then return new; end if;
  select spouse_member_id into v_conjoint from public.member_family_profiles where member_id = new.parent_member_id;
  if v_conjoint is distinct from new.second_parent_member_id then
    raise exception 'Le deuxième parent doit correspondre au conjoint membre enregistré sur la fiche familiale.';
  end if;
  return new;
end;
$$;
revoke all on function public.valider_second_parent_enfant() from public, anon, authenticated;
drop trigger if exists family_children_validate_second_parent on public.family_children;
create trigger family_children_validate_second_parent
before insert or update of parent_member_id, second_parent_member_id on public.family_children
for each row execute function public.valider_second_parent_enfant();

alter table public.member_family_profiles enable row level security;
alter table public.family_children enable row level security;

drop policy if exists member_family_profiles_select on public.member_family_profiles;
create policy member_family_profiles_select on public.member_family_profiles for select to authenticated
using (member_id = public.current_member_id() or spouse_member_id = public.current_member_id() or public.has_permission('gerer_membres'));
drop policy if exists member_family_profiles_insert on public.member_family_profiles;
create policy member_family_profiles_insert on public.member_family_profiles for insert to authenticated
with check (member_id = public.current_member_id() or public.has_permission('gerer_membres'));
drop policy if exists member_family_profiles_update on public.member_family_profiles;
create policy member_family_profiles_update on public.member_family_profiles for update to authenticated
using (member_id = public.current_member_id() or public.has_permission('gerer_membres'))
with check (member_id = public.current_member_id() or public.has_permission('gerer_membres'));

drop policy if exists family_children_select on public.family_children;
create policy family_children_select on public.family_children for select to authenticated
using (parent_member_id = public.current_member_id() or second_parent_member_id = public.current_member_id() or public.has_permission('gerer_membres'));
drop policy if exists family_children_insert on public.family_children;
create policy family_children_insert on public.family_children for insert to authenticated
with check (
  (parent_member_id = public.current_member_id() and
    (second_parent_member_id is null or exists (
      select 1 from public.member_family_profiles fp
      where fp.member_id = parent_member_id and fp.spouse_member_id = second_parent_member_id
    )))
  or public.has_permission('gerer_membres')
);
drop policy if exists family_children_update on public.family_children;
create policy family_children_update on public.family_children for update to authenticated
using (parent_member_id = public.current_member_id() or second_parent_member_id = public.current_member_id() or public.has_permission('gerer_membres'))
with check (parent_member_id = public.current_member_id() or second_parent_member_id = public.current_member_id() or public.has_permission('gerer_membres'));
drop policy if exists family_children_delete on public.family_children;
create policy family_children_delete on public.family_children for delete to authenticated
using (parent_member_id = public.current_member_id() or second_parent_member_id = public.current_member_id() or public.has_permission('gerer_membres'));

grant select, insert, update, delete on public.member_family_profiles to authenticated;
grant select, insert, update, delete on public.family_children to authenticated;

drop policy if exists avatars_ajout on storage.objects;
create policy avatars_ajout on storage.objects for insert to authenticated
with check (
 bucket_id = 'avatars' and (
  (storage.foldername(name))[1] = (public.current_member_id())::text
  or public.has_permission('gerer_membres')
  or ((storage.foldername(name))[1] = 'children' and exists (
    select 1 from public.family_children fc where fc.id::text = (storage.foldername(name))[2]
    and (fc.parent_member_id = public.current_member_id() or fc.second_parent_member_id = public.current_member_id())
  ))
));
drop policy if exists avatars_modification on storage.objects;
create policy avatars_modification on storage.objects for update to authenticated
using (
 bucket_id = 'avatars' and (
  (storage.foldername(name))[1] = (public.current_member_id())::text
  or public.has_permission('gerer_membres')
  or ((storage.foldername(name))[1] = 'children' and exists (
    select 1 from public.family_children fc where fc.id::text = (storage.foldername(name))[2]
    and (fc.parent_member_id = public.current_member_id() or fc.second_parent_member_id = public.current_member_id())
  ))
))
with check (
 bucket_id = 'avatars' and (
  (storage.foldername(name))[1] = (public.current_member_id())::text
  or public.has_permission('gerer_membres')
  or ((storage.foldername(name))[1] = 'children' and exists (
    select 1 from public.family_children fc where fc.id::text = (storage.foldername(name))[2]
    and (fc.parent_member_id = public.current_member_id() or fc.second_parent_member_id = public.current_member_id())
  ))
));
drop policy if exists avatars_suppression on storage.objects;
create policy avatars_suppression on storage.objects for delete to authenticated
using (
 bucket_id = 'avatars' and (
  (storage.foldername(name))[1] = (public.current_member_id())::text
  or public.has_permission('gerer_membres')
  or ((storage.foldername(name))[1] = 'children' and exists (
    select 1 from public.family_children fc where fc.id::text = (storage.foldername(name))[2]
    and (fc.parent_member_id = public.current_member_id() or fc.second_parent_member_id = public.current_member_id())
  ))
));

insert into public.departments (id, code, nom, pointage)
select coalesce(max(id),0)+1, 'ecodim', 'ÉCODIM', false from public.departments
on conflict (code) do update set nom = excluded.nom, pointage = excluded.pointage;
-- Accès de lecture à l'ÉCODIM pour les membres affectés à ce département.
drop policy if exists family_children_select on public.family_children;
create policy family_children_select on public.family_children
for select to authenticated
using (
  parent_member_id = public.current_member_id()
  or second_parent_member_id = public.current_member_id()
  or public.has_permission('gerer_membres')
  or exists (
    select 1 from public.member_departments md
    where md.member_id = public.current_member_id()
      and md.department_id = 9
  )
);


alter table public.family_children
  drop constraint if exists family_children_photo_path_scope;
alter table public.family_children
  add constraint family_children_photo_path_scope
  check (photo_path is null or photo_path like ('children/' || id::text || '/%'));


create or replace function public.synchroniser_conjoint_famille()
returns trigger
language plpgsql
security definer
set search_path = 'pg_catalog', 'public', 'pg_temp'
as $$
declare
  v_ancien uuid;
  v_conjoint_existant uuid;
begin
  if tg_op = 'UPDATE' then v_ancien := old.spouse_member_id; end if;

  if new.spouse_member_id is not null then
    if not exists (
      select 1 from public.members m
      where m.id = new.spouse_member_id
        and m.statut = 'membre'
        and m.compte_actif = true
        and m.mdp_temporaire = false
    ) then
      raise exception 'Le conjoint sélectionné doit être un membre actif de SION.';
    end if;

    select spouse_member_id into v_conjoint_existant
    from public.member_family_profiles
    where member_id = new.spouse_member_id;
    if v_conjoint_existant is not null and v_conjoint_existant <> new.member_id then
      raise exception 'Ce membre est déjà rattaché à un autre conjoint.';
    end if;

    insert into public.member_family_profiles(member_id, spouse_member_id, spouse_name, has_children, updated_at)
    values (new.spouse_member_id, new.member_id, null, false, now())
    on conflict (member_id) do update
      set spouse_member_id = excluded.spouse_member_id,
          spouse_name = null,
          updated_at = now();
  end if;

  if v_ancien is not null and v_ancien is distinct from new.spouse_member_id then
    update public.member_family_profiles
    set spouse_member_id = null, spouse_name = null, updated_at = now()
    where member_id = v_ancien and spouse_member_id = new.member_id;
  end if;
  return new;
end;
$$;
revoke all on function public.synchroniser_conjoint_famille() from public, anon, authenticated;
drop trigger if exists member_family_sync_spouse on public.member_family_profiles;
create trigger member_family_sync_spouse
after insert or update of spouse_member_id, spouse_name
on public.member_family_profiles
for each row execute function public.synchroniser_conjoint_famille();


-- Version sans récursion : synchronise le conjoint et le lien de parenté des enfants existants.
create or replace function public.synchroniser_conjoint_famille()
returns trigger
language plpgsql
security definer
set search_path = 'pg_catalog', 'public', 'pg_temp'
as $$
declare
  v_ancien uuid;
  v_conjoint_existant uuid;
begin
  if tg_op = 'UPDATE' then v_ancien := old.spouse_member_id; end if;

  if new.spouse_member_id is not null then
    if not exists (
      select 1 from public.members m
      where m.id = new.spouse_member_id
        and m.statut = 'membre'
        and m.compte_actif = true
        and m.mdp_temporaire = false
    ) then
      raise exception 'Le conjoint sélectionné doit être un membre actif de SION.';
    end if;

    select spouse_member_id into v_conjoint_existant
    from public.member_family_profiles
    where member_id = new.spouse_member_id;
    if v_conjoint_existant is not null and v_conjoint_existant <> new.member_id then
      raise exception 'Ce membre est déjà rattaché à un autre conjoint.';
    end if;

    if not exists (
      select 1 from public.member_family_profiles
      where member_id = new.spouse_member_id and spouse_member_id = new.member_id
    ) then
      insert into public.member_family_profiles(member_id, spouse_member_id, spouse_name, has_children, updated_at)
      values (new.spouse_member_id, new.member_id, null, false, now())
      on conflict (member_id) do update
        set spouse_member_id = excluded.spouse_member_id,
            spouse_name = null,
            updated_at = now();
    end if;

    update public.family_children
    set second_parent_member_id = new.spouse_member_id, updated_at = now()
    where parent_member_id = new.member_id and second_parent_member_id is null;
  end if;

  if v_ancien is not null and v_ancien is distinct from new.spouse_member_id then
    update public.member_family_profiles
    set spouse_member_id = null, spouse_name = null, updated_at = now()
    where member_id = v_ancien and spouse_member_id = new.member_id;

    update public.family_children
    set second_parent_member_id = null, updated_at = now()
    where parent_member_id = new.member_id and second_parent_member_id = v_ancien;
  end if;
  return new;
end;
$$;
revoke all on function public.synchroniser_conjoint_famille() from public, anon, authenticated;


-- Les membres de l'équipe Ordre et Accueil peuvent consulter les fonctions de leurs collègues.
drop policy if exists functions_lecture_ordre_accueil on public.member_functions;
create policy functions_lecture_ordre_accueil on public.member_functions
for select to authenticated
using (
  public.has_permission('gerer_membres')
  or exists (
    select 1 from public.member_departments mine
    where mine.member_id = public.current_member_id()
      and mine.department_id = 5
  ) and exists (
    select 1 from public.member_departments target
    where target.member_id = member_functions.member_id
      and target.department_id = 5
  )
);

-- Le Pasteur conserve les droits de gestion prévus dans l'interface SION.
drop policy if exists member_family_profiles_select on public.member_family_profiles;
create policy member_family_profiles_select on public.member_family_profiles for select to authenticated
using (member_id=public.current_member_id() or spouse_member_id=public.current_member_id() or public.has_permission('gerer_membres') or public.is_pastor());
drop policy if exists member_family_profiles_insert on public.member_family_profiles;
create policy member_family_profiles_insert on public.member_family_profiles for insert to authenticated
with check (member_id=public.current_member_id() or public.has_permission('gerer_membres') or public.is_pastor());
drop policy if exists member_family_profiles_update on public.member_family_profiles;
create policy member_family_profiles_update on public.member_family_profiles for update to authenticated
using (member_id=public.current_member_id() or public.has_permission('gerer_membres') or public.is_pastor())
with check (member_id=public.current_member_id() or public.has_permission('gerer_membres') or public.is_pastor());

drop policy if exists family_children_select on public.family_children;
create policy family_children_select on public.family_children for select to authenticated
using (
 parent_member_id=public.current_member_id() or second_parent_member_id=public.current_member_id()
 or public.has_permission('gerer_membres') or public.is_pastor()
 or exists(select 1 from public.member_departments md where md.member_id=public.current_member_id() and md.department_id=9)
);
drop policy if exists family_children_insert on public.family_children;
create policy family_children_insert on public.family_children for insert to authenticated
with check (
 (parent_member_id=public.current_member_id() and (second_parent_member_id is null or exists(
   select 1 from public.member_family_profiles fp where fp.member_id=parent_member_id and fp.spouse_member_id=second_parent_member_id
 )))
 or public.has_permission('gerer_membres') or public.is_pastor()
);
drop policy if exists family_children_update on public.family_children;
create policy family_children_update on public.family_children for update to authenticated
using(parent_member_id=public.current_member_id() or second_parent_member_id=public.current_member_id() or public.has_permission('gerer_membres') or public.is_pastor())
with check(parent_member_id=public.current_member_id() or second_parent_member_id=public.current_member_id() or public.has_permission('gerer_membres') or public.is_pastor());
drop policy if exists family_children_delete on public.family_children;
create policy family_children_delete on public.family_children for delete to authenticated
using(parent_member_id=public.current_member_id() or second_parent_member_id=public.current_member_id() or public.has_permission('gerer_membres') or public.is_pastor());

drop policy if exists functions_lecture_ordre_accueil on public.member_functions;
create policy functions_lecture_ordre_accueil on public.member_functions for select to authenticated
using (
 public.has_permission('gerer_membres') or public.is_pastor()
 or (exists(select 1 from public.member_departments mine where mine.member_id=public.current_member_id() and mine.department_id=5)
     and exists(select 1 from public.member_departments target where target.member_id=member_functions.member_id and target.department_id=5))
);

drop policy if exists avatars_ajout on storage.objects;
create policy avatars_ajout on storage.objects for insert to authenticated
with check(bucket_id='avatars' and (
 (storage.foldername(name))[1]=(public.current_member_id())::text
 or public.has_permission('gerer_membres') or public.is_pastor()
 or ((storage.foldername(name))[1]='children' and exists(
   select 1 from public.family_children fc where fc.id::text=(storage.foldername(name))[2]
   and (fc.parent_member_id=public.current_member_id() or fc.second_parent_member_id=public.current_member_id())
 ))
));
drop policy if exists avatars_modification on storage.objects;
create policy avatars_modification on storage.objects for update to authenticated
using(bucket_id='avatars' and (
 (storage.foldername(name))[1]=(public.current_member_id())::text
 or public.has_permission('gerer_membres') or public.is_pastor()
 or ((storage.foldername(name))[1]='children' and exists(
   select 1 from public.family_children fc where fc.id::text=(storage.foldername(name))[2]
   and (fc.parent_member_id=public.current_member_id() or fc.second_parent_member_id=public.current_member_id())
 ))
))
with check(bucket_id='avatars' and (
 (storage.foldername(name))[1]=(public.current_member_id())::text
 or public.has_permission('gerer_membres') or public.is_pastor()
 or ((storage.foldername(name))[1]='children' and exists(
   select 1 from public.family_children fc where fc.id::text=(storage.foldername(name))[2]
   and (fc.parent_member_id=public.current_member_id() or fc.second_parent_member_id=public.current_member_id())
 ))
));
drop policy if exists avatars_suppression on storage.objects;
create policy avatars_suppression on storage.objects for delete to authenticated
using(bucket_id='avatars' and (
 (storage.foldername(name))[1]=(public.current_member_id())::text
 or public.has_permission('gerer_membres') or public.is_pastor()
 or ((storage.foldername(name))[1]='children' and exists(
   select 1 from public.family_children fc where fc.id::text=(storage.foldername(name))[2]
   and (fc.parent_member_id=public.current_member_id() or fc.second_parent_member_id=public.current_member_id())
 ))
));


-- Protéger les dossiers enfants contre une suppression accidentelle du parent.
alter table public.family_children drop constraint if exists family_children_parent_member_id_fkey;
alter table public.family_children
  add constraint family_children_parent_member_id_fkey
  foreign key (parent_member_id) references public.members(id) on delete restrict;

-- Attribution des invitations séparée des données visibles dans l'annuaire général.
create table if not exists public.member_invitation_attributions (
  member_id uuid primary key references public.members(id) on delete cascade,
  invited_by_member_id uuid not null references public.members(id) on delete restrict,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  constraint member_invitation_not_self check (member_id <> invited_by_member_id)
);
create index if not exists member_invitation_inviter_idx
  on public.member_invitation_attributions(invited_by_member_id);

alter table public.member_invitation_attributions enable row level security;
drop policy if exists invitation_attributions_select on public.member_invitation_attributions;
create policy invitation_attributions_select on public.member_invitation_attributions
for select to authenticated using (public.has_permission('gerer_membres') or public.is_pastor());
drop policy if exists invitation_attributions_insert on public.member_invitation_attributions;
create policy invitation_attributions_insert on public.member_invitation_attributions
for insert to authenticated with check (
  (public.has_permission('gerer_membres') or public.is_pastor())
  and created_by = auth.uid()
  and exists (
    select 1 from public.members inviter
    where inviter.id = invited_by_member_id
      and inviter.statut = 'membre'
      and inviter.compte_actif = true
      and inviter.mdp_temporaire = false
  )
);
drop policy if exists invitation_attributions_update on public.member_invitation_attributions;
create policy invitation_attributions_update on public.member_invitation_attributions
for update to authenticated
using (public.has_permission('gerer_membres') or public.is_pastor())
with check (public.has_permission('gerer_membres') or public.is_pastor());
drop policy if exists invitation_attributions_delete on public.member_invitation_attributions;
create policy invitation_attributions_delete on public.member_invitation_attributions
for delete to authenticated using (public.has_permission('gerer_membres') or public.is_pastor());
grant select, insert, update, delete on public.member_invitation_attributions to authenticated;

alter table public.members drop constraint if exists members_invitation_coherence;
drop index if exists public.members_invite_par_idx;
alter table public.members drop column if exists a_ete_invite;
alter table public.members drop column if exists invite_par;


-- Vérifier que la personne invitée est bien une fiche de membre et l'invitant un membre actif.
drop policy if exists invitation_attributions_insert on public.member_invitation_attributions;
create policy invitation_attributions_insert on public.member_invitation_attributions
for insert to authenticated with check (
  (public.has_permission('gerer_membres') or public.is_pastor())
  and created_by = auth.uid()
  and exists (
    select 1 from public.members invitee
    where invitee.id = member_id and invitee.statut = 'membre'
  )
  and exists (
    select 1 from public.members inviter
    where inviter.id = invited_by_member_id
      and inviter.statut = 'membre'
      and inviter.compte_actif = true
      and inviter.mdp_temporaire = false
  )
);

-- Empêcher les rattachements simultanés d'un même conjoint à plusieurs profils.
create unique index if not exists member_family_spouse_unique_idx
on public.member_family_profiles(spouse_member_id)
where spouse_member_id is not null;