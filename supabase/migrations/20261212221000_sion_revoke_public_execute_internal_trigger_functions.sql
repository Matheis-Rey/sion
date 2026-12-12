-- Trigger functions are invoked by PostgreSQL triggers and must not be callable as RPCs.
REVOKE EXECUTE ON FUNCTION public.department_entries_audit() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.department_entries_touch_updated_at() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.department_task_progress_audit() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.department_task_progress_create() FROM PUBLIC;

-- New public-schema functions created by migrations must receive explicit grants.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
