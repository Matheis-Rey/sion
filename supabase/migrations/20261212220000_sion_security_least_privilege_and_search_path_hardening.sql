-- SION security hardening: keep unauthenticated clients out of application data.
-- All public application tables have RLS enabled and no anon policies.
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM anon;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM anon;

-- Apply the same least-privilege baseline to future objects created by migrations.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL PRIVILEGES ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL PRIVILEGES ON SEQUENCES FROM anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM anon;

-- Pin search_path for the three functions flagged by the security advisor.
ALTER FUNCTION public.session_ok() SET search_path = '';
ALTER FUNCTION public.touch_updated_at() SET search_path = '';
ALTER FUNCTION public.verifier_photo() SET search_path = '';

-- btree_gist is relocatable; keep extensions outside the exposed public schema.
ALTER EXTENSION btree_gist SET SCHEMA extensions;
