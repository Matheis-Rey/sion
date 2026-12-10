-- SION / Familles : limiter la lecture des photos d'enfants aux personnes autorisées.
-- Les photos de profil des membres conservent la visibilité habituelle.
-- Les photos rangées sous children/<id-enfant>/ ne sont accessibles qu'aux
-- parents liés, au Pasteur, aux gestionnaires de membres et à l'équipe ÉCODIM.

drop policy if exists avatars_lecture on storage.objects;

create policy avatars_lecture
on storage.objects
for select
to authenticated
using (
  bucket_id = 'avatars'
  and public.is_active_member()
  and (
    (storage.foldername(name))[1] is distinct from 'children'
    or public.has_permission('gerer_membres')
    or public.is_pastor()
    or exists (
      select 1
      from public.family_children fc
      where fc.id::text = (storage.foldername(name))[2]
        and (
          fc.parent_member_id = public.current_member_id()
          or fc.second_parent_member_id = public.current_member_id()
        )
    )
    or exists (
      select 1
      from public.member_departments md
      where md.member_id = public.current_member_id()
        and md.department_id = 9
    )
  )
);
