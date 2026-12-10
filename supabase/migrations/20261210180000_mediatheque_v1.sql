-- Médiathèque SION : événements, contenus et droits d'accès.
insert into public.autorisations_catalogue (code, libelle, description)
values (
  'gerer_mediatheque',
  'Gérer la médiathèque',
  'Publier, modifier et supprimer les événements, photos, audios, vidéos et résumés de la médiathèque.'
)
on conflict (code) do update
set libelle = excluded.libelle,
    description = excluded.description;

create table if not exists public.mediatheque_evenements (
  id uuid primary key default gen_random_uuid(),
  date_evenement date not null,
  titre text not null check (length(trim(titre)) between 2 and 160),
  type_activite text not null default 'culte' check (length(trim(type_activite)) between 2 and 60),
  description text,
  resume_culte text,
  cree_par uuid references public.members(id) on delete set null,
  modifie_par uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists mediatheque_evenements_date_idx
  on public.mediatheque_evenements (date_evenement desc, created_at desc);

create table if not exists public.mediatheque_fichiers (
  id uuid primary key default gen_random_uuid(),
  evenement_id uuid not null references public.mediatheque_evenements(id) on delete cascade,
  type_fichier text not null check (type_fichier in ('photo','audio','video')),
  chemin_stockage text not null unique,
  nom_fichier text not null,
  type_mime text not null,
  taille_octets bigint not null check (taille_octets > 0 and taille_octets <= 52428800),
  statut text not null default 'pending' check (statut in ('pending','ready')),
  ajoute_par uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists mediatheque_fichiers_evenement_idx
  on public.mediatheque_fichiers (evenement_id, created_at desc);
create index if not exists mediatheque_fichiers_fifo_idx
  on public.mediatheque_fichiers (type_fichier, created_at asc)
  where statut = 'ready';

alter table public.mediatheque_evenements enable row level security;
alter table public.mediatheque_fichiers enable row level security;

grant select, insert, update, delete on public.mediatheque_evenements to authenticated;
grant select, insert, update, delete on public.mediatheque_fichiers to authenticated;

drop policy if exists mediatheque_evenements_lecture on public.mediatheque_evenements;
create policy mediatheque_evenements_lecture
on public.mediatheque_evenements for select to authenticated
using (public.current_member_id() is not null);

drop policy if exists mediatheque_evenements_creation on public.mediatheque_evenements;
create policy mediatheque_evenements_creation
on public.mediatheque_evenements for insert to authenticated
with check (
  public.has_permission('gerer_mediatheque')
  and (cree_par is null or cree_par = public.current_member_id())
);

drop policy if exists mediatheque_evenements_modification on public.mediatheque_evenements;
create policy mediatheque_evenements_modification
on public.mediatheque_evenements for update to authenticated
using (public.has_permission('gerer_mediatheque'))
with check (public.has_permission('gerer_mediatheque'));

drop policy if exists mediatheque_evenements_suppression on public.mediatheque_evenements;
create policy mediatheque_evenements_suppression
on public.mediatheque_evenements for delete to authenticated
using (public.has_permission('gerer_mediatheque'));

drop policy if exists mediatheque_fichiers_lecture on public.mediatheque_fichiers;
create policy mediatheque_fichiers_lecture
on public.mediatheque_fichiers for select to authenticated
using (public.current_member_id() is not null);

drop policy if exists mediatheque_fichiers_creation on public.mediatheque_fichiers;
create policy mediatheque_fichiers_creation
on public.mediatheque_fichiers for insert to authenticated
with check (public.has_permission('gerer_mediatheque'));

drop policy if exists mediatheque_fichiers_modification on public.mediatheque_fichiers;
create policy mediatheque_fichiers_modification
on public.mediatheque_fichiers for update to authenticated
using (public.has_permission('gerer_mediatheque'))
with check (public.has_permission('gerer_mediatheque'));

drop policy if exists mediatheque_fichiers_suppression on public.mediatheque_fichiers;
create policy mediatheque_fichiers_suppression
on public.mediatheque_fichiers for delete to authenticated
using (public.has_permission('gerer_mediatheque'));

-- Appelée exclusivement par l'Edge Function avec la clé service_role.
create or replace function public.mediatheque_storage_usage_bytes()
returns bigint
language sql
security definer
set search_path = ''
as $$
  select coalesce(sum(coalesce(nullif(metadata->>'size','')::bigint, 0)), 0)::bigint
  from storage.objects;
$$;

revoke all on function public.mediatheque_storage_usage_bytes() from public, anon, authenticated;
grant execute on function public.mediatheque_storage_usage_bytes() to service_role;

-- Les résumés et les photos ne sont jamais supprimés par la politique de capacité.
