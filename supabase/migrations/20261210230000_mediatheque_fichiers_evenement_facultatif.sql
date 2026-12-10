-- Autoriser les médias ajoutés directement depuis les onglets Photos, Vidéos et Audios.
-- Les fichiers déjà rattachés à un événement restent inchangés.
alter table public.mediatheque_fichiers
  alter column evenement_id drop not null;

comment on column public.mediatheque_fichiers.evenement_id is
  'Événement associé au média ; NULL pour un ajout direct depuis un onglet de la médiathèque.';
