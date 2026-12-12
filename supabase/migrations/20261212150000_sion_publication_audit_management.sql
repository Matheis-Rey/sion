-- SION : historique immuable des publications et droits de gestion de leurs auteurs.
create table if not exists public.sion_publication_audit (
  id uuid primary key default gen_random_uuid(),
  publication_id uuid not null,
  actor_member_id uuid,
  action text not null check (action in ('creation','modification','suppression')),
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);
create index if not exists sion_publication_audit_created_idx on public.sion_publication_audit(created_at desc);
create index if not exists sion_publication_audit_publication_idx on public.sion_publication_audit(publication_id,created_at desc);
alter table public.sion_publication_audit enable row level security;
revoke all on public.sion_publication_audit from anon,authenticated;
grant select on public.sion_publication_audit to authenticated;
drop policy if exists sion_publication_audit_read_leadership on public.sion_publication_audit;
create policy sion_publication_audit_read_leadership on public.sion_publication_audit for select to authenticated using (
 public.is_active_member() and (public.is_pastor() or exists (
  select 1 from public.member_departments md join public.departments d on d.id=md.department_id
  where md.member_id=public.current_member_id() and (d.id=7 or lower(d.nom) like '%conseil%')
 ))
);
drop policy if exists sion_publications_select_own_for_management on public.sion_publications;
create policy sion_publications_select_own_for_management on public.sion_publications for select to authenticated using (
 public.is_active_member() and statut='publie' and (expire_le is null or expire_le>now())
 and (supprimer_le is null or supprimer_le>now()) and cree_par=public.current_member_id()
 and (public.is_pastor() or public.has_permission('publier_actualites'))
 and (
  evenement_id is null or public.is_pastor()
  or (
   not exists (select 1 from public.evenement_departements ed where ed.evenement_id=sion_publications.evenement_id)
   and not exists (select 1 from public.evenement_participants ep where ep.evenement_id=sion_publications.evenement_id)
  )
  or exists (select 1 from public.evenement_participants ep where ep.evenement_id=sion_publications.evenement_id and ep.member_id=public.current_member_id())
  or exists (
   select 1 from public.evenement_departements ed
   join public.member_departments md on md.department_id=ed.department_id
   where ed.evenement_id=sion_publications.evenement_id and md.member_id=public.current_member_id()
  )
 );

create or replace function private.sion_auditer_publication() returns trigger language plpgsql security definer set search_path = '' as $function$
begin
 if tg_op='INSERT' then
  insert into public.sion_publication_audit(publication_id,actor_member_id,action,after_data) values(new.id,public.current_member_id(),'creation',to_jsonb(new)); return new;
 elsif tg_op='UPDATE' then
  insert into public.sion_publication_audit(publication_id,actor_member_id,action,before_data,after_data) values(new.id,public.current_member_id(),'modification',to_jsonb(old),to_jsonb(new)); return new;
 elsif tg_op='DELETE' then
  -- Keep the audit trail but purge deleted business content and media references.
  update public.sion_publication_audit
  set before_data = case when before_data is null then null else before_data - array['titre','contenu','fichier_id','evenement_id','temoignage_id','enseignement_id']::text[] end,
      after_data = case when after_data is null then null else after_data - array['titre','contenu','fichier_id','evenement_id','temoignage_id','enseignement_id']::text[] end
  where publication_id=old.id;
  insert into public.sion_publication_audit(publication_id,actor_member_id,action,before_data)
  values(old.id,public.current_member_id(),'suppression',
    to_jsonb(old) - array['titre','contenu','fichier_id','evenement_id','temoignage_id','enseignement_id']::text[]);
  return old;
 end if; return null;
end; $function$;
revoke all on function private.sion_auditer_publication() from public,anon,authenticated;
drop trigger if exists sion_publications_audit on public.sion_publications;
create trigger sion_publications_audit after insert or update or delete on public.sion_publications for each row execute function private.sion_auditer_publication();
