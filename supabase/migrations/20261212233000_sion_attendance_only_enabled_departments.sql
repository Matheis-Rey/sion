-- Only departments explicitly enabled for attendance may manage or mark attendance.
CREATE OR REPLACE FUNCTION private.is_department_attendance_manager(p_department_id smallint)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
  SELECT COALESCE(public.session_ok(),false)
     AND EXISTS (
       SELECT 1 FROM public.departments d
       JOIN public.department_leaders dl ON dl.department_id=d.id
       WHERE d.id=p_department_id AND d.pointage IS TRUE
         AND dl.member_id=public.current_member_id() AND dl.statut='actif'
     );
$function$;

CREATE OR REPLACE FUNCTION private.is_department_attendance_operator(p_department_id smallint)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
  SELECT COALESCE(public.session_ok(),false)
     AND EXISTS (SELECT 1 FROM public.departments d WHERE d.id=p_department_id AND d.pointage IS TRUE)
     AND (
       private.is_department_attendance_manager(p_department_id)
       OR (
         EXISTS (
           SELECT 1 FROM public.member_departments md
           JOIN public.members m ON m.id=md.member_id
           WHERE md.member_id=public.current_member_id() AND md.department_id=p_department_id
             AND m.statut='membre' AND m.compte_actif IS TRUE
         )
         AND EXISTS (
           SELECT 1 FROM public.department_attendance_authorizations a
           WHERE a.department_id=p_department_id AND a.member_id=public.current_member_id()
             AND a.revoked_at IS NULL
         )
       )
     );
$function$;

REVOKE ALL ON FUNCTION private.is_department_attendance_manager(smallint) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_department_attendance_operator(smallint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_department_attendance_manager(smallint) TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_department_attendance_operator(smallint) TO authenticated;
