-- Retire l'ancienne fonction de trigger remplacée par les fonctions séparées.
drop function if exists public.department_entries_touch_and_audit();
