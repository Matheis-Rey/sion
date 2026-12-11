-- SION - Module Témoignages
-- Migration consolidée de référence. Déjà appliquée sur le projet Supabase SION.
create table if not exists public.temoignages (
 id uuid primary key default gen_random_uuid(),
 auteur_id uuid not null references public.members(id) on delete restrict,
 type_temoignage text not null check(type_temoignage in ('audio','ecrit')),
 contenu_texte text,
 audio_path text,
 afficher_nom boolean not null default true,
 statut text not null default 'en_attente' check(statut in ('en_attente','valide','refuse')),
 soumis_le timestamptz not null default now(),
 decision_par uuid references public.members(id) on delete set null,
 decision_le timestamptz,
 motif_refus text,
 publie_le timestamptz,
 constraint temoignages_format_coherent check(
  (type_temoignage='audio' and audio_path is not null and contenu_texte is null)
  or (type_temoignage='ecrit' and contenu_texte is not null and length(trim(contenu_texte))>0 and audio_path is null)
 ),
 constraint temoignages_decision_coherente check(
  (statut='en_attente' and decision_par is null and decision_le is null and motif_refus is null and publie_le is null)
  or (statut='valide' and decision_par is not null and decision_le is not null and publie_le is not null and motif_refus is null)
  or (statut='refuse' and decision_par is not null and decision_le is not null and publie_le is null and motif_refus is not null and length(trim(motif_refus))>0)
 )
);
create table if not exists public.temoignage_reactions(
 id uuid primary key default gen_random_uuid(),
 temoignage_id uuid not null references public.temoignages(id) on delete cascade,
 member_id uuid not null references public.members(id) on delete cascade,
 emoji text not null check(emoji in ('🙏','🥰','🤗','🤩','❤️','💯','👌','✌️','🤝','💪')),
 created_at timestamptz not null default now(),
 unique(temoignage_id,member_id)
);
create table if not exists public.temoignage_evenements(
 id bigint generated always as identity primary key,
 temoignage_id uuid not null references public.temoignages(id) on delete cascade,
 acteur_id uuid references public.members(id) on delete set null,
 action text not null check(action in ('soumis','valide','refuse','reaction_ajoutee','reaction_modifiee','reaction_retiree')),
 details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create index if not exists idx_temoignages_statut_date on public.temoignages(statut,soumis_le desc);
create index if not exists idx_temoignages_auteur_date on public.temoignages(auteur_id,soumis_le desc);
create index if not exists idx_temoignage_reactions_temoignage on public.temoignage_reactions(temoignage_id);

alter table public.temoignages enable row level security;
alter table public.temoignage_reactions enable row level security;
alter table public.temoignage_evenements enable row level security;

insert into public.autorisations_catalogue(code,libelle,description)
values('gerer_temoignages','Valider les témoignages','Consulter les témoignages en attente et les valider ou les refuser.')
on conflict(code) do nothing;

drop policy if exists temoignages_lecture on public.temoignages;
create policy temoignages_lecture on public.temoignages for select to authenticated
using(public.is_active_member() and (
 auteur_id=public.current_member_id() or statut='valide'
 or (statut in ('en_attente','refuse') and (public.is_pastor() or public.has_permission('gerer_temoignages')))
));
drop policy if exists temoignages_depot on public.temoignages;
create policy temoignages_depot on public.temoignages for insert to authenticated
with check(public.is_active_member() and auteur_id=public.current_member_id()
 and statut='en_attente' and decision_par is null and decision_le is null
 and publie_le is null and motif_refus is null
 and ((type_temoignage='ecrit' and audio_path is null)
   or (type_temoignage='audio' and audio_path like public.current_member_id()::text||'/%'))
);

drop policy if exists temoignages_reactions_lecture on public.temoignage_reactions;
create policy temoignages_reactions_lecture on public.temoignage_reactions for select to authenticated
using(public.is_active_member() and exists(select 1 from public.temoignages t where t.id=temoignage_id and t.statut='valide'));
drop policy if exists temoignages_reactions_ajout on public.temoignage_reactions;
create policy temoignages_reactions_ajout on public.temoignage_reactions for insert to authenticated
with check(public.is_active_member() and member_id=public.current_member_id()
 and exists(select 1 from public.temoignages t where t.id=temoignage_id and t.statut='valide'));
drop policy if exists temoignages_reactions_modif on public.temoignage_reactions;
create policy temoignages_reactions_modif on public.temoignage_reactions for update to authenticated
using(member_id=public.current_member_id())
with check(member_id=public.current_member_id()
 and exists(select 1 from public.temoignages t where t.id=temoignage_id and t.statut='valide'));
drop policy if exists temoignages_reactions_suppr on public.temoignage_reactions;
create policy temoignages_reactions_suppr on public.temoignage_reactions for delete to authenticated
using(member_id=public.current_member_id());

drop policy if exists temoignages_evenements_lecture on public.temoignage_evenements;
create policy temoignages_evenements_lecture on public.temoignage_evenements for select to authenticated
using(public.is_active_member() and (acteur_id=public.current_member_id()
 or public.is_pastor() or public.has_permission('gerer_temoignages')));

create or replace function public.notifier_temoignage_soumis()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_dest record;
begin
 insert into public.temoignage_evenements(temoignage_id,acteur_id,action,details)
 values(new.id,new.auteur_id,'soumis',jsonb_build_object('type',new.type_temoignage,'anonyme',not new.afficher_nom));
 for v_dest in
  select m.id from public.members m
  where m.compte_actif=true and m.statut='membre' and m.user_id is not null
   and (exists(select 1 from public.member_functions f where f.member_id=m.id and f.fonction='Pasteur')
    or exists(select 1 from public.member_permissions p where p.member_id=m.id and p.permission='gerer_temoignages'))
 loop
  insert into public.sion_notifications(recipient_id,title,body,module,payload)
  values(v_dest.id,'Nouveau témoignage à valider','Un membre a soumis un témoignage. Ouvrez le module Témoignages pour le consulter.',
   'temoignages',jsonb_build_object('temoignage_id',new.id,'action','validation'));
 end loop;
 return new;
end; $$;
drop trigger if exists trg_temoignage_soumis on public.temoignages;
create trigger trg_temoignage_soumis after insert on public.temoignages
for each row execute function public.notifier_temoignage_soumis();

create or replace function public.decider_temoignage(p_temoignage_id uuid,p_decision text,p_motif text default null)
returns public.temoignages language plpgsql security definer set search_path=''
as $$
declare v_actor uuid; v_row public.temoignages; v_dest record;
begin
 v_actor:=public.current_member_id();
 if v_actor is null or not public.is_active_member() then raise exception 'Accès réservé aux membres actifs.'; end if;
 if not(public.is_pastor() or public.has_permission('gerer_temoignages')) then raise exception 'Vous ne disposez pas de l’autorisation de validation.'; end if;
 if p_decision not in('valide','refuse') then raise exception 'Décision invalide.'; end if;
 if p_decision='refuse' and (p_motif is null or length(trim(p_motif))=0) then raise exception 'Le motif du refus est obligatoire.'; end if;
 update public.temoignages set statut=p_decision,decision_par=v_actor,decision_le=now(),
  motif_refus=case when p_decision='refuse' then trim(p_motif) else null end,
  publie_le=case when p_decision='valide' then now() else null end
 where id=p_temoignage_id and statut='en_attente' returning * into v_row;
 if not found then raise exception 'Ce témoignage a déjà été traité ou est introuvable.'; end if;
 insert into public.temoignage_evenements(temoignage_id,acteur_id,action,details)
 values(v_row.id,v_actor,p_decision,jsonb_build_object('motif',case when p_decision='refuse' then trim(p_motif) else null end));
 if p_decision='valide' then
  for v_dest in select m.id from public.members m where m.compte_actif=true and m.statut='membre' and m.user_id is not null
  loop
   insert into public.sion_notifications(recipient_id,title,body,module,payload)
   values(v_dest.id,'Nouveau témoignage disponible',
    case when v_row.afficher_nom then 'Un membre a partagé un témoignage. Vous pouvez maintenant l’écouter ou le lire.'
     else 'Un témoignage anonyme vient d’être publié. Vous pouvez maintenant l’écouter ou le lire.' end,
    'temoignages',jsonb_build_object('temoignage_id',v_row.id,'action','publication'));
  end loop;
 end if;
 return v_row;
end; $$;
revoke all on function public.decider_temoignage(uuid,text,text) from public,anon;
grant execute on function public.decider_temoignage(uuid,text,text) to authenticated;

create or replace function public.react_temoignage(p_temoignage_id uuid,p_emoji text)
returns public.temoignage_reactions language plpgsql security definer set search_path=''
as $$
declare v_actor uuid; v_old text; v_row public.temoignage_reactions;
begin
 v_actor:=public.current_member_id();
 if v_actor is null or not public.is_active_member() then raise exception 'Accès réservé aux membres actifs.'; end if;
 if p_emoji not in('🙏','🥰','🤗','🤩','❤️','💯','👌','✌️','🤝','💪') then raise exception 'Emoji non autorisé.'; end if;
 if not exists(select 1 from public.temoignages where id=p_temoignage_id and statut='valide') then raise exception 'Ce témoignage n’est pas publié.'; end if;
 select emoji into v_old from public.temoignage_reactions where temoignage_id=p_temoignage_id and member_id=v_actor;
 if v_old=p_emoji then
  delete from public.temoignage_reactions where temoignage_id=p_temoignage_id and member_id=v_actor;
  insert into public.temoignage_evenements(temoignage_id,acteur_id,action,details) values(p_temoignage_id,v_actor,'reaction_retiree',jsonb_build_object('emoji',p_emoji));
  return null;
 end if;
 insert into public.temoignage_reactions(temoignage_id,member_id,emoji) values(p_temoignage_id,v_actor,p_emoji)
 on conflict(temoignage_id,member_id) do update set emoji=excluded.emoji,created_at=now() returning * into v_row;
 insert into public.temoignage_evenements(temoignage_id,acteur_id,action,details)
 values(p_temoignage_id,v_actor,case when v_old is null then 'reaction_ajoutee' else 'reaction_modifiee' end,jsonb_build_object('emoji',p_emoji));
 return v_row;
end; $$;
revoke all on function public.react_temoignage(uuid,text) from public,anon;
grant execute on function public.react_temoignage(uuid,text) to authenticated;

create or replace view public.temoignages_visibles as
select t.id,
 case when t.afficher_nom or t.auteur_id=public.current_member_id() or public.is_pastor() or public.has_permission('gerer_temoignages')
  then t.auteur_id else null end as auteur_id,
 t.type_temoignage,t.contenu_texte,t.audio_path,t.afficher_nom,t.statut,t.soumis_le,
 t.decision_par,t.decision_le,t.motif_refus,t.publie_le
from public.temoignages t
where public.is_active_member() and (t.auteur_id=public.current_member_id() or t.statut='valide'
 or (t.statut in('en_attente','refuse') and (public.is_pastor() or public.has_permission('gerer_temoignages'))));
revoke all on public.temoignages_visibles from authenticated;
grant select on public.temoignages_visibles to authenticated;
revoke select on public.temoignages from authenticated;

drop policy if exists temoignages_reactions_lecture on public.temoignage_reactions;
create policy temoignages_reactions_lecture on public.temoignage_reactions for select to authenticated
using(public.is_active_member() and exists(select 1 from public.temoignages_visibles t where t.id=temoignage_id and t.statut='valide'));
drop policy if exists temoignages_reactions_ajout on public.temoignage_reactions;
create policy temoignages_reactions_ajout on public.temoignage_reactions for insert to authenticated
with check(public.is_active_member() and member_id=public.current_member_id()
 and exists(select 1 from public.temoignages_visibles t where t.id=temoignage_id and t.statut='valide'));
drop policy if exists temoignages_reactions_modif on public.temoignage_reactions;
create policy temoignages_reactions_modif on public.temoignage_reactions for update to authenticated
using(member_id=public.current_member_id())
with check(member_id=public.current_member_id()
 and exists(select 1 from public.temoignages_visibles t where t.id=temoignage_id and t.statut='valide'));

revoke update,delete on public.temoignages from authenticated;
revoke insert,update,delete on public.temoignages_visibles from authenticated;
revoke insert,update,delete on public.temoignage_reactions from authenticated;
grant select on public.temoignage_reactions to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('temoignages-audio','temoignages-audio',false,26214400,array['audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/aac','audio/wav','audio/3gpp'])
on conflict(id) do update set public=false,file_size_limit=26214400,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists temoignages_audio_upload on storage.objects;
create policy temoignages_audio_upload on storage.objects for insert to authenticated
with check(bucket_id='temoignages-audio' and (storage.foldername(name))[1]=public.current_member_id()::text
 and public.is_active_member() and exists(select 1 from public.temoignages_visibles t
  where t.audio_path=name and t.auteur_id=public.current_member_id() and t.statut='en_attente'));
drop policy if exists temoignages_audio_read on storage.objects;
create policy temoignages_audio_read on storage.objects for select to authenticated
using(bucket_id='temoignages-audio' and public.is_active_member() and exists(select 1 from public.temoignages_visibles t
 where t.audio_path=name and (t.auteur_id=public.current_member_id() or t.statut='valide'
  or (t.statut in('en_attente','refuse') and (public.is_pastor() or public.has_permission('gerer_temoignages'))))));
drop policy if exists temoignages_audio_delete on storage.objects;
create policy temoignages_audio_delete on storage.objects for delete to authenticated
using(bucket_id='temoignages-audio' and (storage.foldername(name))[1]=public.current_member_id()::text
 and public.is_active_member() and exists(select 1 from public.temoignages_visibles t
  where t.audio_path=name and t.auteur_id=public.current_member_id() and t.statut='en_attente'));

grant insert on public.temoignages to authenticated;
grant select on public.temoignage_evenements to authenticated;
