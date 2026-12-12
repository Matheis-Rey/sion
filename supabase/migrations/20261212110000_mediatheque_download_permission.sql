alter table public.mediatheque_fichiers
  add column if not exists telechargement_autorise boolean not null default true;

comment on column public.mediatheque_fichiers.telechargement_autorise is
  'Autorise ou non le téléchargement du fichier par les membres dans l’interface SION.';
