-- SION : prévenir l'auteur lorsqu'un témoignage est refusé.

CREATE OR REPLACE FUNCTION public.sion_enqueue_temoignage_push(
  p_member_id uuid,
  p_title text,
  p_body text,
  p_temoignage_id uuid,
  p_action text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_url text;
  v_key text;
BEGIN
  IF p_member_id IS NULL OR p_temoignage_id IS NULL
     OR p_action NOT IN ('validation', 'publication', 'refus')
     OR NULLIF(btrim(p_title), '') IS NULL
     OR NULLIF(btrim(p_body), '') IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.sion_notifications (
    recipient_id, title, body, module, payload
  )
  VALUES (
    p_member_id,
    left(btrim(p_title), 120),
    left(btrim(p_body), 500),
    'temoignages',
    jsonb_build_object(
      'module', 'temoignages',
      'temoignage_id', p_temoignage_id,
      'action', p_action
    )
  );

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
      RAISE WARNING 'SION FCM témoignages : secrets Vault manquants; notification conservée dans SION.';
      RETURN;
    END IF;

    PERFORM net.http_post(
      url := v_url,
      body := jsonb_build_object(
        'member_id', p_member_id,
        'title', left(btrim(p_title), 120),
        'body', left(btrim(p_body), 500),
        'programme_id', NULL,
        'module', 'temoignages',
        'temoignage_id', p_temoignage_id,
        'action', p_action
      ),
      params := '{}'::jsonb,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-sion-internal-key', v_key
      ),
      timeout_milliseconds := 10000
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'SION FCM témoignages : échec de mise en file : %', SQLERRM;
  END;
END;
$function$;

CREATE OR REPLACE FUNCTION public.decider_temoignage(
  p_temoignage_id uuid,
  p_decision text,
  p_motif text DEFAULT NULL::text
)
RETURNS public.temoignages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid;
  v_row public.temoignages;
  v_dest record;
BEGIN
  v_actor := public.current_member_id();

  IF v_actor IS NULL OR NOT public.is_active_member() THEN
    RAISE EXCEPTION 'Accès réservé aux membres actifs.';
  END IF;

  IF NOT (public.is_pastor() OR public.has_permission('gerer_temoignages')) THEN
    RAISE EXCEPTION 'Vous ne disposez pas de l’autorisation de validation.';
  END IF;

  IF p_decision NOT IN ('valide', 'refuse') THEN
    RAISE EXCEPTION 'Décision invalide.';
  END IF;

  IF p_decision = 'refuse'
     AND (p_motif IS NULL OR length(trim(p_motif)) = 0) THEN
    RAISE EXCEPTION 'Le motif du refus est obligatoire.';
  END IF;

  UPDATE public.temoignages
  SET statut = p_decision,
      decision_par = v_actor,
      decision_le = now(),
      motif_refus = CASE WHEN p_decision = 'refuse' THEN trim(p_motif) ELSE NULL END,
      publie_le = CASE WHEN p_decision = 'valide' THEN now() ELSE NULL END
  WHERE id = p_temoignage_id
    AND statut = 'en_attente'
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ce témoignage a déjà été traité ou est introuvable.';
  END IF;

  INSERT INTO public.temoignage_evenements (
    temoignage_id, acteur_id, action, details
  )
  VALUES (
    v_row.id, v_actor, p_decision,
    jsonb_build_object(
      'motif',
      CASE WHEN p_decision = 'refuse' THEN trim(p_motif) ELSE NULL END
    )
  );

  IF p_decision = 'valide' THEN
    FOR v_dest IN
      SELECT m.id
      FROM public.members m
      WHERE m.compte_actif = true
        AND m.statut = 'membre'
        AND m.user_id IS NOT NULL
    LOOP
      PERFORM public.sion_enqueue_temoignage_push(
        v_dest.id,
        'Nouveau témoignage disponible',
        CASE WHEN v_row.afficher_nom
          THEN 'Un membre a partagé un témoignage. Vous pouvez maintenant l’écouter ou le lire.'
          ELSE 'Un témoignage anonyme vient d’être publié. Vous pouvez maintenant l’écouter ou le lire.'
        END,
        v_row.id,
        'publication'
      );
    END LOOP;
  ELSE
    PERFORM public.sion_enqueue_temoignage_push(
      v_row.auteur_id,
      'Votre témoignage n’a pas été publié',
      'Motif du refus : ' || left(trim(p_motif), 430),
      v_row.id,
      'refus'
    );
  END IF;

  RETURN v_row;
END;
$function$;
