-- Réautorisations possibles après révocation.
alter table public.music_finance_authorizations drop constraint if exists music_finance_authorizations_one_per_member;
create unique index if not exists music_finance_authorizations_one_active_per_member
 on public.music_finance_authorizations(member_id) where revoked_at is null;