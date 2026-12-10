create or replace function private.guard_music_attendance()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_actor uuid; v_start timestamp;
begin
  if not private.is_music_attendance_operator() then raise exception 'Vous n’êtes pas autorisé à effectuer ou corriger un pointage.' using errcode = '42501'; end if;
  v_actor := public.current_member_id();
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.member_departments md join public.members m on m.id=md.member_id where md.member_id=new.member_id and md.department_id=1 and m.compte_actif and m.statut='membre') then raise exception 'Ce membre ne fait pas partie du groupe musical.'; end if;
    new.marked_by:=v_actor; new.marked_at:=now(); new.updated_at:=now();
  else
    if new.id<>old.id or new.programme_id<>old.programme_id or new.member_id<>old.member_id then raise exception 'Le programme et le membre associés à un pointage ne peuvent pas être remplacés.'; end if;
    new.marked_by:=v_actor; new.marked_at:=old.marked_at; new.updated_at:=now();
  end if;
  if new.status='retard' then
    select (mp.date_programme+mp.heure_debut) into v_start from public.music_programmes mp where mp.id=new.programme_id;
    if v_start is null or (now() at time zone 'Africa/Abidjan')<=v_start then raise exception 'Le statut En retard ne peut être enregistré qu’après l’heure de début du programme.'; end if;
  end if;
  return new;
end; $$;
create or replace function private.guard_music_attendance_authorization()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_music_attendance_manager() then raise exception 'Seul le responsable musical peut gérer les autorisations de pointage.' using errcode='42501'; end if;
  if tg_op='INSERT' then
    if new.member_id=public.current_member_id() then raise exception 'Le responsable musical dispose déjà de cette autorisation.'; end if;
    if not exists(select 1 from public.member_departments md join public.members m on m.id=md.member_id where md.member_id=new.member_id and md.department_id=1 and m.compte_actif and m.statut='membre') then raise exception 'La personne désignée doit être membre actif du groupe musical.'; end if;
    new.granted_by:=public.current_member_id(); new.granted_at:=now(); new.revoked_by:=null; new.revoked_at:=null;
  else
    if new.id<>old.id or new.member_id<>old.member_id then raise exception 'L’identité de cette autorisation ne peut pas être modifiée.'; end if;
    if old.revoked_at is not null then raise exception 'Cette autorisation a déjà été retirée.'; end if;
    new.granted_by:=old.granted_by; new.granted_at:=old.granted_at; new.revoked_by:=public.current_member_id(); new.revoked_at:=now();
  end if;
  return new;
end; $$;