-- Publier automatiquement dans le fil SION les contenus validés ou publiés.
-- Chaque contenu source ne possède qu'une seule publication de fil.
create unique index if not exists sion_publications_evenement_unique
  on public.sion_publications (evenement_id) where evenement_id is not null;
create unique index if not exists sion_publications_fichier_unique
  on public.sion_publications (fichier_id) where fichier_id is not null;
create unique index if not exists sion_publications_temoignage_unique
  on public.sion_publications (temoignage_id) where temoignage_id is not null;
create unique index if not exists sion_publications_enseignement_unique
  on public.sion_publications (enseignement_id) where enseignement_id is not null;

create or replace function private.sion_feed_sync_evenement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_author uuid;
begin
  if tg_op = 'DELETE' then
    delete from public.sion_publications where evenement_id = old.id;
    return old;
  end if;

  v_author := coalesce(new.cree_par, public.current_member_id());
  if v_author is null then
    return new;
  end if;

  insert into public.sion_publications (
    type_publication, titre, contenu, audience_type, department_id,
    evenement_id, cree_par, statut, est_important, est_epinglee, publie_le
  ) values (
    'evenement', null, null, 'eglise', null,
    new.id, v_author, 'publie', false, false, coalesce(new.created_at, now())
  )
  on conflict (evenement_id) where evenement_id is not null
  do update set
    cree_par = excluded.cree_par,
    statut = 'publie',
    updated_at = now();

  return new;
end;
$function$;

create or replace function private.sion_feed_sync_fichier()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_author uuid;
begin
  if tg_op = 'DELETE' then
    delete from public.sion_publications where fichier_id = old.id;
    return old;
  end if;

  if new.statut <> 'ready' or new.type_fichier not in ('photo','video','audio') then
    delete from public.sion_publications where fichier_id = new.id;
    return new;
  end if;

  v_author := coalesce(new.ajoute_par, public.current_member_id());
  if v_author is null then
    return new;
  end if;

  insert into public.sion_publications (
    type_publication, titre, contenu, audience_type, department_id,
    fichier_id, cree_par, statut, est_important, est_epinglee, publie_le
  ) values (
    new.type_fichier, null, null, 'eglise', null,
    new.id, v_author, 'publie', false, false, coalesce(new.created_at, now())
  )
  on conflict (fichier_id) where fichier_id is not null
  do update set
    cree_par = excluded.cree_par,
    statut = 'publie',
    updated_at = now();

  return new;
end;
$function$;

create or replace function private.sion_feed_sync_enseignement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op = 'DELETE' then
    delete from public.sion_publications where enseignement_id = old.id;
    return old;
  end if;

  insert into public.sion_publications (
    type_publication, titre, contenu, audience_type, department_id,
    enseignement_id, cree_par, statut, est_important, est_epinglee, publie_le
  ) values (
    'enseignement', null, null, 'eglise', null,
    new.id, new.auteur_id, 'publie', false, false, coalesce(new.created_at, now())
  )
  on conflict (enseignement_id) where enseignement_id is not null
  do update set
    cree_par = excluded.cree_par,
    statut = 'publie',
    updated_at = now();

  return new;
end;
$function$;

create or replace function private.sion_feed_sync_temoignage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op = 'DELETE' then
    delete from public.sion_publications where temoignage_id = old.id;
    return old;
  end if;

  -- Un témoignage n'entre dans le fil qu'après validation.
  -- decision_par est l'identité du modérateur, jamais celle de l'auteur :
  -- cela évite de révéler l'auteur d'un témoignage anonyme via cree_par.
  if new.statut not in ('valide','publie') or new.decision_par is null then
    delete from public.sion_publications where temoignage_id = new.id;
    return new;
  end if;

  insert into public.sion_publications (
    type_publication, titre, contenu, audience_type, department_id,
    temoignage_id, cree_par, statut, est_important, est_epinglee, publie_le
  ) values (
    'temoignage', null, null, 'eglise', null,
    new.id, new.decision_par, 'publie', false, false, coalesce(new.publie_le, new.decision_le, now())
  )
  on conflict (temoignage_id) where temoignage_id is not null
  do update set
    cree_par = excluded.cree_par,
    statut = 'publie',
    updated_at = now();

  return new;
end;
$function$;

revoke all on function private.sion_feed_sync_evenement() from public, anon, authenticated;
revoke all on function private.sion_feed_sync_fichier() from public, anon, authenticated;
revoke all on function private.sion_feed_sync_enseignement() from public, anon, authenticated;
revoke all on function private.sion_feed_sync_temoignage() from public, anon, authenticated;

drop trigger if exists sion_feed_evenements_sync on public.evenements;
create trigger sion_feed_evenements_sync
after insert or update or delete on public.evenements
for each row execute function private.sion_feed_sync_evenement();

drop trigger if exists sion_feed_fichiers_sync on public.mediatheque_fichiers;
create trigger sion_feed_fichiers_sync
after insert or update or delete on public.mediatheque_fichiers
for each row execute function private.sion_feed_sync_fichier();

drop trigger if exists sion_feed_enseignements_sync on public.mediatheque_enseignements;
create trigger sion_feed_enseignements_sync
after insert or update or delete on public.mediatheque_enseignements
for each row execute function private.sion_feed_sync_enseignement();

drop trigger if exists sion_feed_temoignages_sync on public.temoignages;
create trigger sion_feed_temoignages_sync
after insert or update or delete on public.temoignages
for each row execute function private.sion_feed_sync_temoignage();

-- Rattraper les contenus déjà présents avant l'activation des déclencheurs.
insert into public.sion_publications (
  type_publication, titre, contenu, audience_type, department_id,
  evenement_id, cree_par, statut, est_important, est_epinglee, publie_le
)
select 'evenement', null, null, 'eglise', null,
       e.id, e.cree_par, 'publie', false, false, e.created_at
from public.evenements e
where e.cree_par is not null
on conflict (evenement_id) where evenement_id is not null do nothing;

insert into public.sion_publications (
  type_publication, titre, contenu, audience_type, department_id,
  fichier_id, cree_par, statut, est_important, est_epinglee, publie_le
)
select f.type_fichier, null, null, 'eglise', null,
       f.id, f.ajoute_par, 'publie', false, false, f.created_at
from public.mediatheque_fichiers f
where f.statut = 'ready'
  and f.type_fichier in ('photo','video','audio')
  and f.ajoute_par is not null
on conflict (fichier_id) where fichier_id is not null do nothing;

insert into public.sion_publications (
  type_publication, titre, contenu, audience_type, department_id,
  enseignement_id, cree_par, statut, est_important, est_epinglee, publie_le
)
select 'enseignement', null, null, 'eglise', null,
       e.id, e.auteur_id, 'publie', false, false, e.created_at
from public.mediatheque_enseignements e
on conflict (enseignement_id) where enseignement_id is not null do nothing;

insert into public.sion_publications (
  type_publication, titre, contenu, audience_type, department_id,
  temoignage_id, cree_par, statut, est_important, est_epinglee, publie_le
)
select 'temoignage', null, null, 'eglise', null,
       t.id, t.decision_par, 'publie', false, false, coalesce(t.publie_le, t.decision_le, now())
from public.temoignages t
where t.statut in ('valide','publie')
  and t.decision_par is not null
on conflict (temoignage_id) where temoignage_id is not null do nothing;
