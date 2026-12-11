-- Pièces justificatives privées de la comptabilité.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values (
  'accounting-receipts',
  'accounting-receipts',
  false,
  10485760,
  array['application/pdf','image/jpeg','image/png','image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = 10485760,
    allowed_mime_types = array['application/pdf','image/jpeg','image/png','image/webp'];

drop policy if exists accounting_receipts_upload_temp on storage.objects;
create policy accounting_receipts_upload_temp
on storage.objects for insert to authenticated
with check (
  bucket_id = 'accounting-receipts'
  and (storage.foldername(name))[1] = 'temp'
  and (storage.foldername(name))[2] = public.current_member_id()::text
  and (
    public.has_permission('gerer_comptabilite')
    or exists (
      select 1 from public.department_leaders dl
      where dl.member_id = public.current_member_id() and dl.statut = 'actif'
    )
  )
);

drop policy if exists accounting_receipts_read_linked on storage.objects;
create policy accounting_receipts_read_linked
on storage.objects for select to authenticated
using (
  bucket_id = 'accounting-receipts'
  and exists (
    select 1 from public.accounting_transactions t
    where t.receipt_path = storage.objects.name
  )
);

drop policy if exists accounting_receipts_cleanup_unlinked on storage.objects;
create policy accounting_receipts_cleanup_unlinked
on storage.objects for delete to authenticated
using (
  bucket_id = 'accounting-receipts'
  and (storage.foldername(name))[1] = 'temp'
  and (storage.foldername(name))[2] = public.current_member_id()::text
  and not exists (
    select 1 from public.accounting_transactions t
    where t.receipt_path = storage.objects.name
  )
);
