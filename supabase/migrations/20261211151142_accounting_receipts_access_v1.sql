drop policy if exists accounting_receipts_read_linked on storage.objects;
create policy accounting_receipts_read_linked
on storage.objects for select to authenticated
using (
  bucket_id = 'accounting-receipts'
  and (
    exists (
      select 1 from public.accounting_transactions t
      where t.receipt_path = storage.objects.name
    )
    or (
      (storage.foldername(name))[1] = 'temp'
      and (storage.foldername(name))[2] = public.current_member_id()::text
      and not exists (
        select 1 from public.accounting_transactions t
        where t.receipt_path = storage.objects.name
      )
    )
  )
);
