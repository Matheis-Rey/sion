create or replace function private.guard_department_attendance_authorization()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if not private.is_department_attendance_manager(new.department_id) then
      raise exception 'Seul le responsable du département peut accorder une autorisation de pointage.'
        using errcode = '42501';
    end if;
    if new.member_id = public.current_member_id() then
      raise exception 'Le responsable dispose déjà du droit de pointage.';
    end if;
    if not exists (
      select 1 from public.member_departments md
      join public.members m on m.id = md.member_id
      where md.member_id = new.member_id
        and md.department_id = new.department_id
        and m.statut = 'membre'
        and m.user_id is not null
        and m.compte_actif is true
        and coalesce(m.mdp_temporaire, false) = false
    ) then
      raise exception 'La personne désignée doit être un membre actif du département avec un compte prêt à se connecter.';
    end if;
    new.granted_by := public.current_member_id();
    new.granted_at := now();
    new.revoked_by := null;
    new.revoked_at := null;
  else
    if new.id <> old.id or new.department_id <> old.department_id
       or new.member_id <> old.member_id or new.granted_by <> old.granted_by
       or new.granted_at <> old.granted_at then
      raise exception 'L’identité de cette autorisation ne peut pas être modifiée.';
    end if;
    if old.revoked_at is not null then
      raise exception 'Cette autorisation a déjà été retirée.';
    end if;
    if not private.is_department_attendance_manager(old.department_id) then
      raise exception 'Seul le responsable du département peut retirer une autorisation.'
        using errcode = '42501';
    end if;
    new.revoked_by := public.current_member_id();
    new.revoked_at := now();
  end if;
  return new;
end;
$$;

create or replace function private.guard_department_attendance()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_department_id smallint;
  v_session_date date;
  v_start_time time;
begin
  select s.department_id, s.service_date, s.start_time
    into v_department_id, v_session_date, v_start_time
  from public.department_attendance_sessions s
  where s.id = new.session_id;

  if v_department_id is null or new.department_id <> v_department_id then
    raise exception 'La séance de pointage sélectionnée est invalide.';
  end if;
  if not private.is_department_attendance_operator(v_department_id) then
    raise exception 'Vous n’êtes pas autorisé à effectuer ou corriger ce pointage.'
      using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.member_departments md
    join public.members m on m.id = md.member_id
    where md.member_id = new.member_id
      and md.department_id = v_department_id
      and m.statut = 'membre'
  ) then
    raise exception 'Cette fiche membre n’appartient pas à ce département.';
  end if;

  if tg_op = 'INSERT' then
    new.marked_by := public.current_member_id();
    new.marked_at := now();
  else
    if new.id <> old.id or new.session_id <> old.session_id
       or new.department_id <> old.department_id or new.member_id <> old.member_id then
      raise exception 'La séance et le membre associés à un pointage ne peuvent pas être remplacés.';
    end if;
    new.marked_by := public.current_member_id();
    new.marked_at := old.marked_at;
  end if;

  if new.status = 'retard'
     and (now() at time zone 'Africa/Abidjan') <= (v_session_date + v_start_time) then
    raise exception 'Le statut Retard ne peut être enregistré qu’après l’heure de début de la séance.';
  end if;
  new.updated_at := now();
  return new;
end;
$$;