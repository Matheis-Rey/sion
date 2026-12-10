-- Verrouiller la boîte de notifications : le membre peut lire ses lignes et modifier uniquement read_at.
REVOKE ALL ON TABLE public.sion_notifications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.sion_notifications TO authenticated;
GRANT UPDATE (read_at) ON TABLE public.sion_notifications TO authenticated;
