insert into public.autorisations_catalogue(code,libelle,description)
values (
  'publier_actualites',
  'Publier les actualités',
  'Publier des annonces dans le fil commun de SION et choisir si elles concernent toute l’Église ou un département.'
)
on conflict (code) do update
set libelle = excluded.libelle,
    description = excluded.description;
