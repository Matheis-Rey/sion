
-- ============================================================
-- SION : AUTOMATISATION DES NOTIFICATIONS FCM
-- Migration : 20261209_fcm_push_triggers.sql
-- ============================================================

-- 1. Fonction centrale d'envoi vers l'Edge Function
CREATE OR REPLACE FUNCTION public.sion_enqueue_push(
    p_member_id uuid,
    p_title text,
    p_body text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_url text;
    v_key text;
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
        RAISE WARNING 'SION FCM : secrets Vault manquants.';
        RETURN;
    END IF;

    PERFORM net.http_post(
        url := v_url,
        body := jsonb_build_object(
            'member_id', p_member_id,
            'title', p_title,
            'body', p_body
        ),
        params := '{}'::jsonb,
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-sion-internal-key', v_key
        ),
        timeout_milliseconds := 10000
    );

EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'SION FCM : erreur lors de la mise en file : %', SQLERRM;
END;
$$;


-- 2. Nouveau sujet de prière :
-- Pasteurs + membres autorisés d'Intercession
CREATE OR REPLACE FUNCTION public.sion_notify_new_prayer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_member_id uuid;
BEGIN
    FOR v_member_id IN
        SELECT m.id
        FROM public.members m
        JOIN public.member_functions f
            ON f.member_id = m.id
        WHERE f.fonction = 'Pasteur'
          AND m.statut = 'membre'
          AND m.compte_actif IS TRUE

        UNION

        SELECT m.id
        FROM public.members m
        JOIN public.member_permissions mp
            ON mp.member_id = m.id
        JOIN public.member_departments md
            ON md.member_id = m.id
        JOIN public.departments d
            ON d.id = md.department_id
        WHERE mp.permission = 'gerer_priere'
          AND d.nom = 'Intercession'
          AND m.statut = 'membre'
          AND m.compte_actif IS TRUE
    LOOP
        PERFORM public.sion_enqueue_push(
            v_member_id,
            'Nouveau sujet de prière',
            'Un nouveau sujet de prière a été soumis.'
        );
    END LOOP;

    RETURN NEW;

EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'SION FCM : notification nouveau sujet : %', SQLERRM;
    RETURN NEW;
END;
$$;


-- 3. Changement de statut :
-- Notification de l'auteur du sujet
CREATE OR REPLACE FUNCTION public.sion_notify_prayer_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF OLD.statut IS DISTINCT FROM NEW.statut
       AND NEW.auteur IS NOT NULL THEN

        PERFORM public.sion_enqueue_push(
            NEW.auteur,
            'Mise à jour de votre sujet de prière',
            'Le statut de votre sujet de prière a été modifié : '
                || COALESCE(NEW.statut::text, 'Mis à jour')
        );
    END IF;

    RETURN NEW;

EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'SION FCM : notification changement statut : %', SQLERRM;
    RETURN NEW;
END;
$$;


-- 4. Nouvel événement :
-- Notification de tous les membres actifs
CREATE OR REPLACE FUNCTION public.sion_notify_new_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_member_id uuid;
    v_message text;
BEGIN
    v_message := 'Nouvel événement : '
        || COALESCE(NULLIF(NEW.titre, ''), 'Événement');

    IF NEW.date_debut IS NOT NULL THEN
        v_message := v_message
            || ' - ' || to_char(NEW.date_debut, 'DD/MM/YYYY');
    END IF;

    IF NEW.heure_debut IS NOT NULL THEN
        v_message := v_message
            || ' à ' || NEW.heure_debut::text;
    END IF;

    FOR v_member_id IN
        SELECT m.id
        FROM public.members m
        WHERE m.statut = 'membre'
          AND m.compte_actif IS TRUE
    LOOP
        PERFORM public.sion_enqueue_push(
            v_member_id,
            'Nouvel événement SION',
            v_message
        );
    END LOOP;

    RETURN NEW;

EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'SION FCM : notification nouvel événement : %', SQLERRM;
    RETURN NEW;
END;
$$;


-- 5. Installation des déclencheurs
-- Les déclencheurs d'audit existants restent intacts.

DROP TRIGGER IF EXISTS sion_push_new_prayer
ON public.sujets_priere;

CREATE TRIGGER sion_push_new_prayer
AFTER INSERT ON public.sujets_priere
FOR EACH ROW
EXECUTE FUNCTION public.sion_notify_new_prayer();


DROP TRIGGER IF EXISTS sion_push_prayer_status
ON public.sujets_priere;

CREATE TRIGGER sion_push_prayer_status
AFTER UPDATE OF statut ON public.sujets_priere
FOR EACH ROW
EXECUTE FUNCTION public.sion_notify_prayer_status();


DROP TRIGGER IF EXISTS sion_push_new_event
ON public.evenements;

CREATE TRIGGER sion_push_new_event
AFTER INSERT ON public.evenements
FOR EACH ROW
EXECUTE FUNCTION public.sion_notify_new_event();
