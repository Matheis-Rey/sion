-- All current buckets are private; anonymous sessions must not access storage metadata or objects.
REVOKE ALL PRIVILEGES ON TABLE storage.objects FROM anon, PUBLIC;
REVOKE ALL PRIVILEGES ON TABLE storage.buckets FROM anon, PUBLIC;
