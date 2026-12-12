-- SION : notifications et rappels des tâches départementales.
-- Les notifications sont conservées dans la boîte centralisée même si FCM est indisponible.
-- Rappels quotidiens à 08:00, heure de Côte d'Ivoire (Africa/Abidjan, UTC+0).

CREATE TABLE IF NOT EXISTS private.department_task_notification_deliveries (
  event_key text PRIMARY KEY,
  entry_id uuid NOT NULL REFERENCES public.department_entries(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  notification_type text NOT NULL CHECK (
    notification_type IN ('assigned', 'status_changed', 'due_today', 'due_tomorrow', 'overdue')
  ),
  sent_at timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON TABLE private.department_task_notification_deliveries
  FROM PUBLIC, anon, authenticated;

-- Point d'entrée privé : écrit d'abord dans la boîte SION, puis tente l'envoi FCM.
CREATE OR REPLACE FUNCTION private.emit_department_task_notification(
  p_entry_id uuid,
  p_recipient_id uuid,
  p_notification_type text,
  p_event_key text,
  p_title text,
  p_body text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_department_id smallint;
  v_url text;
  v_key text;
  v_payload jsonb;
BEGIN
  IF p_entry_id IS NULL OR p_recipient_id IS NULL
     OR NULLIF(btrim(p_event_key), '') IS NULL
     OR NULLIF(btrim(p_title), '') IS NULL
     OR NULLIF(btrim(p_body), '') IS NULL THEN
    RETURN false;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.members m
    WHERE m.id = p_recipient_id
      AND m.statut = 'membre'
      AND m.compte_actif IS TRUE
      AND m.mdp_temporaire IS FALSE
  ) THEN
    RETURN false;
  END IF;

  SELECT de.department_id
    INTO v_department_id
  FROM public.department_entries de
  WHERE de.id = p_entry_id
    AND de.entry_type = 'task';

  IF v_department_id IS NULL THEN
    RETURN false;
  END IF;

  INSERT INTO private.department_task_notification_deliveries (
    event_key, entry_id, recipient_id, notification_type
  )
  VALUES (p_event_key, p_entry_id, p_recipient_id, p_notification_type)
  ON CONFLICT (event_key) DO NOTHING;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  v_payload := jsonb_build_object(
    'module', 'departements',
    'department_id', v_department_id,
    'entry_id', p_entry_id,
    'notification_type', p_notification_type
  );

  INSERT INTO public.sion_notifications (
    recipient_id, title, body, module, payload
  )
  VALUES (
    p_recipient_id,
    left(btrim(p_title), 120),
    left(btrim(p_body), 500),
    'departements',
    v_payload
  );

  -- FCM est secondaire : une panne push ne supprime jamais la notification interne.
  BEGIN
    SELECT decrypted_secret INTO v_url
    FROM vault.decrypted_secrets
    WHERE name = 'SION_PUSH_FUNCTION_URL'
    LIMIT 1;

    SELECT decrypted_secret INTO v_key
    FROM vault.decrypted_secrets
    WHERE name = 'SION_INTERNAL_PUSH_KEY'
    LIMIT 1;

    IF v_url IS NULL OR v_key IS NULL THEN
      RAISE WARNING 'SION tâches : secrets FCM Vault manquants. Notification conservée dans SION.';
      RETURN true;
    END IF;

    PERFORM net.http_post(
      url := v_url,
      body := jsonb_build_object(
        'member_id', p_recipient_id,
        'title', left(btrim(p_title), 120),
        'body', left(btrim(p_body), 500),
        'programme_id', NULL,
        'module', 'departements',
        'payload', v_payload
      ),
      params := '{}'::jsonb,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-sion-internal-key', v_key
      ),
      timeout_milliseconds := 10000
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'SION tâches : erreur FCM : %', SQLERRM;
  END;

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION private.emit_department_task_notification(
  uuid, uuid, text, text, text, text
) FROM PUBLIC, anon, authenticated;

-- Attribution initiale ou réaffectation : le membre assigné est averti.
-- Changement de statut : les responsables actifs et le créateur sont informés.
CREATE OR REPLACE FUNCTION private.on_department_task_progress_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_title text;
  v_department_name text;
  v_due_at timestamptz;
  v_created_by uuid;
  v_actor_id uuid;
  v_actor_name text;
  v_status_label text;
  v_event_key text;
  r record;
BEGIN
  SELECT de.title, de.due_at, de.created_by, d.nom
    INTO v_title, v_due_at, v_created_by, v_department_name
  FROM public.department_entries de
  JOIN public.departments d ON d.id = de.department_id
  WHERE de.id = NEW.entry_id
    AND de.entry_type = 'task';

  IF v_title IS NULL THEN
    RETURN NEW;
  END IF;

  v_actor_id := public.current_member_id();

  IF TG_OP = 'INSERT'
     OR NEW.assigned_member_id IS DISTINCT FROM OLD.assigned_member_id THEN
    IF NEW.assigned_member_id IS NOT NULL THEN
      v_event_key := txid_current()::text || ':assigned:' ||
        NEW.entry_id::text || ':' || NEW.assigned_member_id::text;
      PERFORM private.emit_department_task_notification(
        NEW.entry_id,
        NEW.assigned_member_id,
        'assigned',
        v_event_key,
        'Nouvelle tâche attribuée',
        'Vous avez reçu la tâche « ' || left(v_title, 220) || ' » dans le département ' ||
          COALESCE(v_department_name, '') ||
          CASE WHEN v_due_at IS NOT NULL THEN
            '. Échéance : ' || to_char(v_due_at AT TIME ZONE 'Africa/Abidjan', 'DD/MM/YYYY à HH24:MI')
          ELSE '.' END
      );
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    v_status_label := CASE NEW.status
      WHEN 'open' THEN 'À faire'
      WHEN 'in_progress' THEN 'En cours'
      WHEN 'completed' THEN 'Terminée'
      WHEN 'cancelled' THEN 'Annulée'
      ELSE NEW.status
    END;

    SELECT NULLIF(btrim(concat_ws(' ', m.prenom, m.nom)), '')
      INTO v_actor_name
    FROM public.members m
    WHERE m.id = v_actor_id;

    FOR r IN
      SELECT DISTINCT recipients.member_id
      FROM (
        SELECT dl.member_id
        FROM public.department_leaders dl
        WHERE dl.department_id = NEW.department_id
          AND dl.statut = 'actif'
        UNION
        SELECT v_created_by
        WHERE v_created_by IS NOT NULL
      ) AS recipients
      WHERE recipients.member_id IS NOT NULL
        AND recipients.member_id <> COALESCE(v_actor_id, '00000000-0000-0000-0000-000000000000'::uuid)
        AND recipients.member_id <> NEW.assigned_member_id
    LOOP
      v_event_key := txid_current()::text || ':status:' ||
        NEW.entry_id::text || ':' || r.member_id::text;
      PERFORM private.emit_department_task_notification(
        NEW.entry_id,
        r.member_id,
        'status_changed',
        v_event_key,
        'Mise à jour d’une tâche départementale',
        'La tâche « ' || left(v_title, 220) || ' » est maintenant « ' ||
          v_status_label || ' »' ||
          CASE WHEN v_actor_name IS NOT NULL THEN ' (mise à jour par ' || v_actor_name || ')' ELSE '' END ||
          ' — ' || COALESCE(v_department_name, 'Département') || '.'
      );
    END LOOP;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.on_department_task_progress_notification()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS department_task_progress_notifications
  ON public.department_task_progress;
CREATE TRIGGER department_task_progress_notifications
AFTER INSERT OR UPDATE OF assigned_member_id, status
ON public.department_task_progress
FOR EACH ROW
EXECUTE FUNCTION private.on_department_task_progress_notification();

-- Synchronise une réaffectation faite sur la fiche de tâche avec le suivi individuel.
CREATE OR REPLACE FUNCTION private.sync_department_task_assignee()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.entry_type = 'task'
     AND NEW.assigned_member_id IS DISTINCT FROM OLD.assigned_member_id THEN
    IF NEW.assigned_member_id IS NULL THEN
      DELETE FROM public.department_task_progress
      WHERE entry_id = NEW.id;
    ELSE
      INSERT INTO public.department_task_progress (
        entry_id, department_id, assigned_member_id, status
      )
      VALUES (
        NEW.id, NEW.department_id, NEW.assigned_member_id, NEW.status
      )
      ON CONFLICT (entry_id) DO UPDATE
        SET assigned_member_id = EXCLUDED.assigned_member_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.sync_department_task_assignee()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS department_task_assignee_sync
  ON public.department_entries;
CREATE TRIGGER department_task_assignee_sync
AFTER UPDATE OF assigned_member_id
ON public.department_entries
FOR EACH ROW
EXECUTE FUNCTION private.sync_department_task_assignee();

-- Rappels quotidiens : échéance aujourd'hui, demain, ou tâche passée en retard.
-- Chaque destinataire ne reçoit qu'une fois chaque rappel pour une échéance donnée.
CREATE OR REPLACE FUNCTION private.send_department_task_reminders(
  p_run_date date
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  task record;
  recipient record;
  v_kind text;
  v_title text;
  v_body text;
  v_count integer := 0;
  v_event_key text;
BEGIN
  IF p_run_date IS NULL THEN
    RAISE EXCEPTION 'Date de rappel invalide.';
  END IF;

  FOR task IN
    SELECT
      de.id AS entry_id,
      de.department_id,
      de.title,
      de.due_at,
      tp.assigned_member_id,
      d.nom AS department_name,
      (de.due_at AT TIME ZONE 'Africa/Abidjan')::date AS due_date
    FROM public.department_entries de
    JOIN public.department_task_progress tp
      ON tp.entry_id = de.id
     AND tp.department_id = de.department_id
    JOIN public.departments d ON d.id = de.department_id
    WHERE de.entry_type = 'task'
      AND de.due_at IS NOT NULL
      AND tp.status IN ('open', 'in_progress')
      AND (de.due_at AT TIME ZONE 'Africa/Abidjan')::date <= p_run_date + 1
    ORDER BY de.due_at, de.id
  LOOP
    v_kind := CASE
      WHEN task.due_date < p_run_date THEN 'overdue'
      WHEN task.due_date = p_run_date THEN 'due_today'
      ELSE 'due_tomorrow'
    END;

    v_title := CASE v_kind
      WHEN 'overdue' THEN 'Tâche départementale en retard'
      WHEN 'due_today' THEN 'Échéance d’une tâche aujourd’hui'
      ELSE 'Échéance d’une tâche demain'
    END;

    v_body := CASE v_kind
      WHEN 'overdue' THEN 'La tâche « ' || left(task.title, 220) ||
        ' » est en retard depuis le ' || to_char(task.due_date, 'DD/MM/YYYY') || '.'
      WHEN 'due_today' THEN 'La tâche « ' || left(task.title, 220) ||
        ' » arrive à échéance aujourd’hui.'
      ELSE 'La tâche « ' || left(task.title, 220) ||
        ' » arrive à échéance demain.'
    END;
    v_body := v_body || ' Département : ' || COALESCE(task.department_name, 'Département') || '.';

    FOR recipient IN
      SELECT task.assigned_member_id AS member_id
      UNION
      SELECT dl.member_id
      FROM public.department_leaders dl
      WHERE dl.department_id = task.department_id
        AND dl.statut = 'actif'
    LOOP
      v_event_key := 'reminder:' || task.entry_id::text || ':' ||
        recipient.member_id::text || ':' || v_kind || ':' || task.due_date::text;

      IF private.emit_department_task_notification(
        task.entry_id,
        recipient.member_id,
        v_kind,
        v_event_key,
        v_title,
        v_body
      ) THEN
        v_count := v_count + 1;
      END IF;
    END LOOP;
  END LOOP;

  RETURN v_count;
END;
$function$;

REVOKE ALL ON FUNCTION private.send_department_task_reminders(date)
  FROM PUBLIC, anon, authenticated;

-- Job unique quotidien à 08:00 (Côte d'Ivoire, UTC+0).
SELECT cron.schedule(
  'sion-department-task-reminders',
  '0 8 * * *',
  $$SELECT private.send_department_task_reminders(
      (now() AT TIME ZONE 'Africa/Abidjan')::date
    );$$
);
