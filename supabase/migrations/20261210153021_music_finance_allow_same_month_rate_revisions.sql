-- Permettre une nouvelle version du barème pour corriger un montant du même mois.
alter table public.music_member_dues drop constraint if exists music_member_dues_member_month_unique;
alter table public.music_member_dues drop constraint if exists music_member_dues_member_id_effective_month_key;