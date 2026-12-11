create or replace function private.is_department_attendance_operator(p_department_id smallint)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(public.session_ok(), false)
    and (
      coalesce(private.is_department_attendance_manager(p_department_id), false)
      or (
        exists (
          select 1 from public.member_departments md
          join public.members m on m.id = md.member_id
          where md.member_id = public.current_member_id()
            and md.department_id = p_department_id
            and m.statut = 'membre' and m.compte_actif is true
        )
        and exists (
          select 1 from public.department_attendance_authorizations a
          where a.department_id = p_department_id
            and a.member_id = public.current_member_id()
            and a.revoked_at is null
        )
      )
    );
$$;
revoke all on function private.is_department_attendance_operator(smallint) from public, anon;
grant execute on function private.is_department_attendance_operator(smallint) to authenticated;