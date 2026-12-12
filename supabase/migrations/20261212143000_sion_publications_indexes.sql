-- Indexes des cles etrangeres du fil SION et ordre reel du fil.
create index if not exists sion_publications_cree_par_idx
  on public.sion_publications(cree_par);
create index if not exists sion_publications_fichier_idx
  on public.sion_publications(fichier_id)
  where fichier_id is not null;
create index if not exists sion_publications_evenement_idx
  on public.sion_publications(evenement_id)
  where evenement_id is not null;
create index if not exists sion_publications_temoignage_idx
  on public.sion_publications(temoignage_id)
  where temoignage_id is not null;
create index if not exists sion_publications_enseignement_idx
  on public.sion_publications(enseignement_id)
  where enseignement_id is not null;
create index if not exists sion_publication_reactions_member_idx
  on public.sion_publication_reactions(member_id);
create index if not exists sion_publication_comments_member_idx
  on public.sion_publication_comments(member_id);
drop index if exists public.sion_publications_feed_idx;
create index if not exists sion_publications_feed_idx
  on public.sion_publications(statut, est_epinglee desc, publie_le desc);
