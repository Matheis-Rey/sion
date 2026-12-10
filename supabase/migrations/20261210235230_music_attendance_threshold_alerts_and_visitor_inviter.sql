-- Seuils mensuels de présence du Groupe musical et attribution des visiteurs.
-- Une alerte est créée une seule fois par personne, par seuil et par mois.
create schema if not exists private;

create table if not exists private.music_attendance_threshold_alerts (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  month_start date not null,
  threshold_type text not null check (threshold_type in ('absence', 'retard')),
  numerator integer not null check (numerator >= 0),
  denominator integer not null check (denominator > 0),
  percentage numeric(6,2) not null,
  created_at timestamptz not null default now(),
  constraint music_attendance_threshold_alerts_once
    unique (member_id, month_start, threshold_type)
);

alter table private.music_attendance_threshold_alerts enable row level security;
revoke all on private.music_attendance_threshold_alerts from public, anon, authenticated;
grant all on private.music_attendance_threshold_alerts to service_role;

create or replace function private.emit_music_attendance_threshold_alert(
  p_member_id uuid,
  p_month_start date,
  p_threshold_type text,
  p_numerator integer,
  p_denominator integer,
  p_limit numeric
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_alert_id uuid;
  v_member_name text;
  v_title text;
  v_body text;
  v_percentage numeric(6,2);
  v_recipient uuid;
begin
  if p_denominator <= 0 then
    return;
  end if;
  if p_numerator::numeric / p_denominator <= p_limit then
    return;
  end if;

  select btrim(concat_ws(' ', m.prenom, m.nom))
    into v_member_name
  from public.members m
  where m.id = p_member_id
    and m.statut = 'membre'
    and m.compte_actif = true;

  if v_member_name is null or v_member_name = '' then
    return;
  end if;

  v_percentage := round(100.0 * p_numerator / p_denominator, 2);

  insert into private.music_attendance_threshold_alerts
    (member_id, month_start, threshold_type, numerator, denominator, percentage)
  values
    (p_member_id, p_month_start, p_threshold_type, p_numerator, p_denominator, v_percentage)
  on conflict (member_id, month_start, threshold_type) do nothing
  returning id into v_alert_id;

  if v_alert_id is null then
    return;
  end if;

  v_title := 'Alerte de présence – Groupe musical';
  if p_threshold_type = 'absence' then
    v_body := format(
      '%s a dépassé le seuil mensuel autorisé d’absences : %s%% (%s/%s pointages). Seuil toléré : 20%%.',
      v_member_name, replace(v_percentage::text, '.', ','), p_numerator, p_denominator
    );
  else
    v_body := format(
      '%s a dépassé le seuil mensuel autorisé de retards : %s%% (%s/%s pointages). Seuil toléré : 10%%.',
      v_member_name, replace(v_percentage::text, '.', ','), p_numerator, p_denominator
    );
  end if;

  for v_recipient in
    select distinct md.member_id
    from public.member_departments md
    join public.members m on m.id = md.member_id
    where md.department_id = 1
      and m.statut = 'membre'
      and m.compte_actif = true
      and m.mdp_temporaire = false
  loop
    perform public.sion_enqueue_push(v_recipient, v_title, v_body, null::uuid);
  end loop;
end;
$function$;

revoke all on function private.emit_music_attendance_threshold_alert(uuid,date,text,integer,integer,numeric)
  from public, anon, authenticated;

create or replace function private.check_music_attendance_monthly_thresholds()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_programme_date date;
  v_month_start date;
  v_total integer;
  v_absences integer;
  v_retards integer;
begin
  select mp.date_programme
    into v_programme_date
  from public.music_programmes mp
  where mp.id = new.programme_id
    and mp.statut <> 'annule';

  if v_programme_date is null then
    return new;
  end if;

  v_month_start := date_trunc('month', v_programme_date)::date;

  select
    count(*)::integer,
    count(*) filter (where ma.status = 'absent')::integer,
    count(*) filter (where ma.status = 'retard')::integer
  into v_total, v_absences, v_retards
  from public.music_attendance ma
  join public.music_programmes mp on mp.id = ma.programme_id
  where ma.member_id = new.member_id
    and mp.statut <> 'annule'
    and mp.date_programme >= v_month_start
    and mp.date_programme < (v_month_start + interval '1 month')::date
    and ma.status in ('present', 'absent', 'retard');

  if v_total > 0 then
    perform private.emit_music_attendance_threshold_alert(
      new.member_id, v_month_start, 'absence', v_absences, v_total, 0.20
    );
    perform private.emit_music_attendance_threshold_alert(
      new.member_id, v_month_start, 'retard', v_retards, v_total, 0.10
    );
  end if;

  return new;
end;
$function$;

revoke all on function private.check_music_attendance_monthly_thresholds() from public, anon, authenticated;

drop trigger if exists music_attendance_monthly_thresholds on public.music_attendance;
create trigger music_attendance_monthly_thresholds
after insert or update of status on public.music_attendance
for each row execute function private.check_music_attendance_monthly_thresholds();

-- Une personne de passage peut aussi être attribuée à son invitant.
drop policy if exists invitation_attributions_insert on public.member_invitation_attributions;
create policy invitation_attributions_insert
on public.member_invitation_attributions
for insert to authenticated
with check (
  (public.has_permission('gerer_membres') or public.is_pastor())
  and created_by = auth.uid()
  and exists (
    select 1 from public.members invitee
    where invitee.id = member_invitation_attributions.member_id
      and invitee.statut in ('membre', 'visiteur')
  )
  and exists (
    select 1 from public.members inviter
    where inviter.id = member_invitation_attributions.invited_by_member_id
      and inviter.statut = 'membre'
      and inviter.compte_actif = true
      and inviter.mdp_temporaire = false
  )
);
