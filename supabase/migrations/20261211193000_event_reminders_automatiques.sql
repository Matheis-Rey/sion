-- SION : rappels automatiques du module Événements
-- Horaires en heure de Côte d'Ivoire (Africa/Abidjan, UTC+0).
-- Mardi 18:00 et vendredi 18:00 : événements à venir dans les 7 jours.
-- Chaque veille d'événement à 08:00 : rappel individuel.

CREATE TABLE IF NOT EXISTS private.event_reminder_deliveries (
  event_id uuid NOT NULL REFERENCES public.evenements(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  reminder_type text NOT NULL CHECK (
    reminder_type IN ('weekly_tuesday', 'weekly_friday', 'day_before')
  ),
  event_date date NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, member_id, reminder_type, event_date)
);

REVOKE ALL ON TABLE private.event_reminder_deliveries FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.send_event_reminders(
  p_run_date date,
  p_slot text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  r record;
  v_reminder_type text;
  v_title text;
  v_body text;
  v_count integer := 0;
BEGIN
  IF p_run_date IS NULL OR p_slot NOT IN ('morning', 'evening') THEN
    RAISE EXCEPTION 'Paramètres de rappel d''événement invalides.';
  END IF;

  IF p_slot = 'morning' THEN
    IF extract(isodow FROM p_run_date) = 2 THEN
      v_reminder_type := 'weekly_tuesday';
    ELSIF extract(isodow FROM p_run_date) = 5 THEN
      v_reminder_type := 'weekly_friday';
    ELSE
      RETURN 0;
    END IF;
    v_title := 'Rappel des événements à venir';
  ELSE
    v_reminder_type := 'day_before';
    v_title := 'Rappel : événement demain';
  END IF;

  FOR r IN
    SELECT
      e.id AS event_id,
      e.titre,
      e.date_debut,
      e.heure_debut,
      e.lieu,
      m.id AS member_id
    FROM public.evenements e
    JOIN public.members m
      ON m.statut = 'membre'
     AND m.compte_actif IS TRUE
    JOIN (
      SELECT DISTINCT d.member_id
      FROM public.member_push_devices d
      WHERE d.actif IS TRUE
    ) enabled_devices
      ON enabled_devices.member_id = m.id
    WHERE
      (
        (p_slot = 'morning'
          AND e.date_debut > p_run_date
          AND e.date_debut <= p_run_date + 7)
        OR
        (p_slot = 'evening'
          AND e.date_debut = p_run_date + 1)
      )
    ORDER BY e.date_debut, e.heure_debut NULLS LAST, e.titre, m.id
  LOOP
    v_body := CASE
      WHEN v_reminder_type = 'day_before'
        THEN 'Demain : ' || COALESCE(NULLIF(btrim(r.titre), ''), 'Événement')
      ELSE COALESCE(NULLIF(btrim(r.titre), ''), 'Événement à venir')
    END;

    v_body := v_body || ' — ' || to_char(r.date_debut, 'DD/MM/YYYY');

    IF r.heure_debut IS NOT NULL THEN
      v_body := v_body || ' à ' || to_char(r.heure_debut, 'HH24:MI');
    END IF;

    IF NULLIF(btrim(r.lieu), '') IS NOT NULL THEN
      v_body := v_body || ' — ' || btrim(r.lieu);
    END IF;

    INSERT INTO private.event_reminder_deliveries (
      event_id, member_id, reminder_type, event_date
    )
    VALUES (r.event_id, r.member_id, v_reminder_type, r.date_debut)
    ON CONFLICT DO NOTHING;

    IF FOUND THEN
      PERFORM public.sion_enqueue_push(
        r.member_id,
        v_title,
        left(v_body, 500)
      );
      v_count := v_count + 1;
    END IF;
  END LOOP;

  RETURN v_count;
END;
$function$;

REVOKE ALL ON FUNCTION private.send_event_reminders(date, text)
  FROM PUBLIC, anon, authenticated;

-- 08:00 : rappels individuels la veille de chaque événement.
SELECT cron.schedule(
  'sion-event-reminders-morning',
  '0 8 * * *',
  $$SELECT private.send_event_reminders(
      (now() AT TIME ZONE 'Africa/Abidjan')::date,
      'evening'
    );$$
);

-- 18:00 le mardi et le vendredi : récapitulatif des événements à venir.
SELECT cron.schedule(
  'sion-event-reminders-evening',
  '0 18 * * *',
  $$SELECT private.send_event_reminders(
      (now() AT TIME ZONE 'Africa/Abidjan')::date,
      'morning'
    );$$
);
