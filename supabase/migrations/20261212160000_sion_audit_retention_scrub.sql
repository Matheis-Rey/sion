-- Purge le contenu des snapshots d'audit lorsqu'une publication est supprimée.
create or replace function private.sion_auditer_publication()
returns trigger language plpgsql security definer set search_path = '' as $function$
begin
 if tg_op='INSERT' then
  insert into public.sion_publication_audit(publication_id,actor_member_id,action,after_data)
  values(new.id,public.current_member_id(),'creation',to_jsonb(new)); return new;
 elsif tg_op='UPDATE' then
  insert into public.sion_publication_audit(publication_id,actor_member_id,action,before_data,after_data)
  values(new.id,public.current_member_id(),'modification',to_jsonb(old),to_jsonb(new)); return new;
 elsif tg_op='DELETE' then
  update public.sion_publication_audit
  set before_data = case when before_data is null then null else before_data - array['titre','contenu','fichier_id','evenement_id','temoignage_id','enseignement_id']::text[] end,
      after_data = case when after_data is null then null else after_data - array['titre','contenu','fichier_id','evenement_id','temoignage_id','enseignement_id']::text[] end
  where publication_id=old.id;
  insert into public.sion_publication_audit(publication_id,actor_member_id,action,before_data)
  values(old.id,public.current_member_id(),'suppression',to_jsonb(old) - array['titre','contenu','fichier_id','evenement_id','temoignage_id','enseignement_id']::text[]);
  return old;
 end if;
 return null;
end; $function$;
revoke all on function private.sion_auditer_publication() from public,anon,authenticated;
