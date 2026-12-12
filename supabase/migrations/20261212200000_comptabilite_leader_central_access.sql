-- Le responsable actif du département Comptabilité administre le grand livre général de l'Église.
-- Cette habilitation ne donne aucun accès aux caisses départementales des autres équipes.
create or replace function public.has_permission(p text)
returns boolean
language sql
stable
security definer
set search_path to 'pg_catalog', 'public', 'pg_temp'
as $function$
  select public.session_ok() and (
    public.is_pastor()
    or exists (
      select 1
      from public.members m
      join public.member_permissions mp on mp.member_id = m.id
      where m.user_id = auth.uid()
        and m.compte_actif
        and m.statut = 'membre'
        and mp.permission = p
    )
    or (
      p = 'gerer_comptabilite'
      and exists (
        select 1
        from public.department_leaders dl
        join public.members m on m.id = dl.member_id
        join public.departments d on d.id = dl.department_id
        where m.user_id = auth.uid()
          and m.compte_actif
          and m.statut = 'membre'
          and d.code = 'comptabilite'
          and dl.statut = 'actif'
      )
    )
  );
$function$;
