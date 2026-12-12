-- SION : socle du fil d'actualite commun, avec ciblage strict par departement.
create table if not exists public.sion_publications (
  id uuid primary key default gen_random_uuid(),
  type_publication text not null default 'annonce'
    check (type_publication in ('annonce','photo','video','audio','evenement','temoignage','enseignement')),
  titre text,
  contenu text,
  audience_type text not null default 'eglise'
    check (audience_type in ('eglise','departement')),
  department_id smallint references public.departments(id) on delete restrict,
  fichier_id uuid references public.mediatheque_fichiers(id) on delete set null,
  evenement_id uuid references public.evenements(id) on delete set null,
  temoignage_id uuid references public.temoignages(id) on delete set null,
  enseignement_id uuid references public.mediatheque_enseignements(id) on delete set null,
  cree_par uuid not null default public.current_member_id() references public.members(id) on delete restrict,
  statut text not null default 'publie' check (statut in ('brouillon','publie','archive')),
  est_important boolean not null default false,
  est_epinglee boolean not null default false,
  publie_le timestamptz not null default now(),
  expire_le timestamptz,
  supprimer_le timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sion_publications_ciblage_ck check (
    (audience_type = 'eglise' and department_id is null)
    or (audience_type = 'departement' and department_id is not null)
  ),
  constraint sion_publications_expiration_ck check (
    expire_le is null or supprimer_le is null or supprimer_le >= expire_le
  )
);

create index if not exists sion_publications_feed_idx
  on public.sion_publications (statut, publie_le desc);
create index if not exists sion_publications_department_idx
  on public.sion_publications (department_id, publie_le desc)
  where audience_type = 'departement';
create index if not exists sion_publications_cleanup_idx
  on public.sion_publications (supprimer_le)
  where supprimer_le is not null;

create table if not exists public.sion_publication_reactions (
  id uuid primary key default gen_random_uuid(),
  publication_id uuid not null references public.sion_publications(id) on delete cascade,
  member_id uuid not null default public.current_member_id() references public.members(id) on delete cascade,
  emoji text not null check (emoji in ('🙏','🥰','🤗','🤩','❤️','💯','👌','✌️','🤝','💪')),
  created_at timestamptz not null default now(),
  unique (publication_id, member_id, emoji)
);
create index if not exists sion_publication_reactions_pub_idx
  on public.sion_publication_reactions(publication_id);

create table if not exists public.sion_publication_comments (
  id uuid primary key default gen_random_uuid(),
  publication_id uuid not null references public.sion_publications(id) on delete cascade,
  member_id uuid not null default public.current_member_id() references public.members(id) on delete cascade,
  contenu text not null check (char_length(btrim(contenu)) between 1 and 90),
  created_at timestamptz not null default now()
);
create index if not exists sion_publication_comments_pub_idx
  on public.sion_publication_comments(publication_id, created_at);

alter table public.sion_publications enable row level security;
alter table public.sion_publication_reactions enable row level security;
alter table public.sion_publication_comments enable row level security;

drop policy if exists sion_publications_select_visible on public.sion_publications;
create policy sion_publications_select_visible on public.sion_publications
for select to authenticated
using (
  public.is_active_member()
  and statut = 'publie'
  and (expire_le is null or expire_le > now())
  and (supprimer_le is null or supprimer_le > now())
  and (
    audience_type = 'eglise'
    or public.is_pastor()
    or exists (
      select 1 from public.member_departments md
      where md.member_id = public.current_member_id()
        and md.department_id = sion_publications.department_id
    )
    or exists (
      select 1 from public.member_departments conseil
      join public.departments d on d.id = conseil.department_id
      where conseil.member_id = public.current_member_id()
        and (d.id = 7 or lower(d.nom) like '%conseil%')
    )
  )
  and (
    evenement_id is null
    or public.is_pastor()
    or (
      not exists (select 1 from public.evenement_departements ed where ed.evenement_id = sion_publications.evenement_id)
      and not exists (select 1 from public.evenement_participants ep where ep.evenement_id = sion_publications.evenement_id)
    )
    or exists (
      select 1 from public.evenement_participants ep
      where ep.evenement_id = sion_publications.evenement_id
        and ep.member_id = public.current_member_id()
    )
    or exists (
      select 1 from public.evenement_departements ed
      join public.member_departments md on md.department_id = ed.department_id
      where ed.evenement_id = sion_publications.evenement_id
        and md.member_id = public.current_member_id()
    )
  )
);
drop policy if exists sion_publications_insert_authorized on public.sion_publications;
create policy sion_publications_insert_authorized on public.sion_publications
for insert to authenticated
with check (
  public.is_active_member()
  and cree_par = public.current_member_id()
  and (public.is_pastor() or public.has_permission('publier_actualites'))
);

drop policy if exists sion_publications_update_authorized on public.sion_publications;
create policy sion_publications_update_authorized on public.sion_publications
for update to authenticated
using (
  public.is_active_member()
  and (public.is_pastor() or (public.has_permission('publier_actualites') and cree_par = public.current_member_id()))
)
with check (
  public.is_active_member()
  and (public.is_pastor() or (public.has_permission('publier_actualites') and cree_par = public.current_member_id()))
);

drop policy if exists sion_publications_delete_authorized on public.sion_publications;
create policy sion_publications_delete_authorized on public.sion_publications
for delete to authenticated
using (
  public.is_active_member()
  and (public.is_pastor() or (public.has_permission('publier_actualites') and cree_par = public.current_member_id()))
);

drop policy if exists sion_publication_reactions_select_visible on public.sion_publication_reactions;
create policy sion_publication_reactions_select_visible on public.sion_publication_reactions
for select to authenticated
using (exists (
  select 1 from public.sion_publications p
  where p.id = publication_id
));
drop policy if exists sion_publication_reactions_insert_visible on public.sion_publication_reactions;
create policy sion_publication_reactions_insert_visible on public.sion_publication_reactions
for insert to authenticated
with check (
  public.is_active_member()
  and member_id = public.current_member_id()
  and exists (select 1 from public.sion_publications p where p.id = publication_id)
);
drop policy if exists sion_publication_reactions_delete_own on public.sion_publication_reactions;
create policy sion_publication_reactions_delete_own on public.sion_publication_reactions
for delete to authenticated
using (member_id = public.current_member_id());
drop policy if exists sion_publication_reactions_update_own on public.sion_publication_reactions;
create policy sion_publication_reactions_update_own on public.sion_publication_reactions
for update to authenticated
using (member_id = public.current_member_id())
with check (member_id = public.current_member_id());

drop policy if exists sion_publication_comments_select_visible on public.sion_publication_comments;
create policy sion_publication_comments_select_visible on public.sion_publication_comments
for select to authenticated
using (exists (
  select 1 from public.sion_publications p
  where p.id = publication_id
));
drop policy if exists sion_publication_comments_insert_visible on public.sion_publication_comments;
create policy sion_publication_comments_insert_visible on public.sion_publication_comments
for insert to authenticated
with check (
  public.is_active_member()
  and member_id = public.current_member_id()
  and char_length(btrim(contenu)) between 1 and 90
  and exists (select 1 from public.sion_publications p where p.id = publication_id)
);
drop policy if exists sion_publication_comments_delete_own on public.sion_publication_comments;
create policy sion_publication_comments_delete_own on public.sion_publication_comments
for delete to authenticated
using (
  member_id = public.current_member_id()
  or public.is_pastor()
  or public.has_permission('publier_actualites')
);

grant select, insert, update, delete on public.sion_publications to authenticated;
grant select, insert, update, delete on public.sion_publication_reactions to authenticated;
grant select, insert, delete on public.sion_publication_comments to authenticated;

create or replace function private.sion_notifier_publication_importante()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_dest record;
  v_url text;
  v_key text;
  v_title text;
  v_body text;
begin
  if new.statut <> 'publie' or not new.est_important then
    return new;
  end if;

  v_title := left(coalesce(nullif(btrim(new.titre), ''), 'Annonce importante SION'), 120);
  v_body := left(coalesce(nullif(btrim(new.contenu), ''), 'Une nouvelle information importante est disponible dans votre espace SION.'), 500);

  for v_dest in
    select m.id
    from public.members m
    where m.statut = 'membre' and m.compte_actif = true
      and m.mdp_temporaire = false and m.user_id is not null
      and (
        new.audience_type = 'eglise'
        or private.sion_is_pastor_member(m.id)
        or exists (
          select 1 from public.member_departments md
          where md.member_id = m.id and md.department_id = new.department_id
        )
        or exists (
          select 1 from public.member_departments md
          join public.departments d on d.id = md.department_id
          where md.member_id = m.id and (d.id = 7 or lower(d.nom) like '%conseil%')
        )
      )
      and (
        new.evenement_id is null
        or private.sion_is_pastor_member(m.id)
        or (
          not exists (select 1 from public.evenement_departements ed where ed.evenement_id = new.evenement_id)
          and not exists (select 1 from public.evenement_participants ep where ep.evenement_id = new.evenement_id)
        )
        or exists (
          select 1 from public.evenement_participants ep
          where ep.evenement_id = new.evenement_id and ep.member_id = m.id
        )
        or exists (
          select 1 from public.evenement_departements ed
          join public.member_departments md on md.department_id = ed.department_id
          where ed.evenement_id = new.evenement_id and md.member_id = m.id
        )
      )
  loop
    insert into public.sion_notifications(recipient_id,title,body,module,payload)
    values (
      v_dest.id, v_title, v_body, 'actualites',
      jsonb_build_object('module','actualites','publication_id',new.id)
    );

    begin
      select decrypted_secret into v_url
      from vault.decrypted_secrets where name = 'SION_PUSH_FUNCTION_URL' limit 1;
      select decrypted_secret into v_key
      from vault.decrypted_secrets where name = 'SION_INTERNAL_PUSH_KEY' limit 1;
      if v_url is not null and v_key is not null then
        perform net.http_post(
          url := v_url,
          body := jsonb_build_object(
            'member_id',v_dest.id,'title',v_title,'body',v_body,
            'programme_id',null,'module','actualites','publication_id',new.id
          ),
          params := '{}'::jsonb,
          headers := jsonb_build_object('Content-Type','application/json','x-sion-internal-key',v_key),
          timeout_milliseconds := 10000
        );
      end if;
    exception when others then
      raise warning 'SION actualites : push non envoye pour % : %',v_dest.id,sqlerrm;
    end;
  end loop;
  return new;
end;
$function$;

-- Teste l'appartenance d'un membre au rôle Pasteur sans exposer la fonction au client.
create or replace function private.sion_is_pastor_member(p_member_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1 from public.member_functions mf
    where mf.member_id = p_member_id and mf.fonction = 'Pasteur'
  );
$function$;

revoke all on function private.sion_is_pastor_member(uuid) from public, anon, authenticated;
revoke all on function private.sion_notifier_publication_importante() from public, anon, authenticated;
drop trigger if exists sion_publication_important_push on public.sion_publications;
create trigger sion_publication_important_push
after insert on public.sion_publications
for each row execute function private.sion_notifier_publication_importante();
