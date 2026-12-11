-- Ajouter la permission comptable au catalogue existant de SION.
insert into public.autorisations_catalogue (code, libelle, description)
values (
  'gerer_comptabilite',
  'Gérer la comptabilité générale',
  'Accéder à la comptabilité générale de l’église : enregistrer, consulter et valider les opérations, gérer les caisses, budgets, projets et rapports.'
)
on conflict (code) do update
set libelle = excluded.libelle,
    description = excluded.description;
