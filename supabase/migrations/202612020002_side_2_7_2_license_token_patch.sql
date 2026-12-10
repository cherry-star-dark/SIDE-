-- ============================================================================
-- SIDE 2.7.2 | Activación de licencias y endurecimiento de generación de tokens
-- Requiere SIDE 2.7.1, licencias SIDE 2.3 y permisos globales SIDE 2.4.
-- No elimina datos, no revoca tokens existentes y no muestra códigos ni hashes.
-- ============================================================================
BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('public.app_users') IS NULL
     OR to_regclass('public.organizations') IS NULL
     OR to_regclass('public.organization_memberships') IS NULL
     OR to_regclass('public.side_platform_admins') IS NULL
     OR to_regclass('public.side_license_plans') IS NULL
     OR to_regclass('public.side_payment_settings') IS NULL
     OR to_regclass('public.side_license_settings') IS NULL
     OR to_regclass('public.side_license_requests') IS NULL
     OR to_regclass('public.side_activation_tokens') IS NULL
     OR to_regclass('public.side_organization_subscriptions') IS NULL
     OR to_regclass('public.side_license_events') IS NULL
     OR to_regprocedure('public.side_current_user_id()') IS NULL
     OR to_regprocedure('public.side_has_org_role(uuid,text[])') IS NULL
     OR to_regprocedure('public.side_23_current_platform_role()') IS NULL
     OR to_regprocedure('public.side_23_admin_has_permission(text)') IS NULL
     OR to_regprocedure('public.side_23_is_super_admin()') IS NULL
     OR to_regprocedure('public.side_24_is_owner_super_admin()') IS NULL
     OR to_regprocedure('public.side_23_issue_activation_token(uuid)') IS NULL
     OR to_regprocedure('public.side_23_mark_activation_token_sent(uuid)') IS NULL
     OR to_regprocedure('public.side_23_review_license_request(uuid,text,text)') IS NULL
     OR to_regprocedure('public.side_23_redeem_activation_token(text)') IS NULL THEN
    RAISE EXCEPTION 'SIDE 2.7.2 requiere las migraciones CORE, 2.3, 2.4, 2.7.0 y 2.7.1. No se modificó ningún dato.';
  END IF;

  IF (
    SELECT count(*) FROM information_schema.columns
    WHERE table_schema='public' AND table_name='app_users'
      AND column_name IN ('email','is_active','auth_provider','external_user_id')
  ) <> 4 OR (
    SELECT count(*) FROM information_schema.columns
    WHERE table_schema='public' AND table_name='side_license_requests'
      AND column_name IN ('requested_auth_uid','requester_email','assigned_role','assigned_to','escalated_at','status','replacement_count')
  ) <> 7 OR (
    SELECT count(*) FROM information_schema.columns
    WHERE table_schema='public' AND table_name='side_activation_tokens'
      AND column_name IN ('token_hash','token_hint','status','replacement_number','issued_by','sent_at','expires_at','redeemed_by','redeemed_at')
  ) <> 9 OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='organization_memberships' AND column_name='role'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='organization_memberships' AND column_name='status'
  ) THEN
    RAISE EXCEPTION 'El esquema de identidad, solicitudes, tokens o membresías no coincide con SIDE 2.7.2. No se modificó ningún dato.';
  END IF;
END;
$preflight$;

-- ---------------------------------------------------------------------------
-- 0. Solicitud de licencia: enlazar el folio con la identidad Supabase real y
--    guardar el correo autenticado, no un correo antiguo del perfil SIDE.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.side_23_create_license_request(
  p_organization_id uuid,
  p_plan_code text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_actor uuid;
  v_user_email text;
  v_plan public.side_license_plans%ROWTYPE;
  v_bank public.side_payment_settings%ROWTYPE;
  v_request public.side_license_requests%ROWTYPE;
BEGIN
  v_actor := public.side_current_user_id();
  IF auth.uid() IS NULL OR v_actor IS NULL THEN
    RAISE EXCEPTION 'Inicia sesión con tu cuenta SIDE para solicitar una licencia.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.app_users u
    WHERE u.id = v_actor
      AND u.auth_provider = 'supabase'
      AND u.external_user_id = auth.uid()::text
      AND u.is_active = true
  ) THEN
    RAISE EXCEPTION 'La cuenta SIDE no está vinculada correctamente a la sesión actual. Cierra sesión y vuelve a entrar; si persiste, contacta al soporte.';
  END IF;

  IF public.side_has_org_role(p_organization_id, ARRAY['owner', 'admin']::text[]) IS NOT TRUE THEN
    RAISE EXCEPTION 'Solo el propietario o administrador activo de la empresa puede solicitar una licencia.';
  END IF;

  SELECT * INTO v_plan
  FROM public.side_license_plans
  WHERE plan_code = p_plan_code AND is_active = true AND price_amount > 0;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El plan no está publicado o todavía no tiene un precio mayor que cero.';
  END IF;

  SELECT * INTO v_bank
  FROM public.side_payment_settings
  WHERE id = 1;
  IF NOT FOUND OR length(trim(coalesce(v_bank.bank_name, ''))) < 2
     OR length(trim(coalesce(v_bank.account_holder, ''))) < 2
     OR coalesce(v_bank.clabe, '') !~ '^[0-9]{18}$' THEN
    RAISE EXCEPTION 'El Super Admin todavía no ha configurado banco, titular y CLABE de 18 dígitos.';
  END IF;

  SELECT lower(trim(au.email)) INTO v_user_email
  FROM auth.users au
  WHERE au.id = auth.uid() AND au.email IS NOT NULL;
  IF coalesce(v_user_email, '') = '' THEN
    RAISE EXCEPTION 'La sesión actual no tiene un correo de Supabase válido para recibir el token.';
  END IF;

  INSERT INTO public.side_license_requests(
    folio, organization_id, requested_by, requested_auth_uid, requester_email,
    plan_code, plan_name_snapshot, duration_months, amount_snapshot, currency_snapshot
  ) VALUES (
    'SIDE-' || to_char(now(), 'YYYYMM') || '-' || upper(substr(encode(gen_random_bytes(6), 'hex'), 1, 10)),
    p_organization_id, v_actor, auth.uid(), v_user_email,
    v_plan.plan_code, v_plan.plan_name, v_plan.duration_months, v_plan.price_amount, v_plan.currency
  ) RETURNING * INTO v_request;

  INSERT INTO public.side_license_events(request_id, event_type, actor_user_id, details)
  VALUES (
    v_request.id, 'request.created', v_actor,
    jsonb_build_object(
      'folio', v_request.folio,
      'plan', v_plan.plan_code,
      'amount', v_plan.price_amount,
      'currency', v_plan.currency,
      'identity_match', 'app_users.external_user_id=auth.uid()',
      'requester_email_source', 'auth.users'
    )
  );

  RETURN jsonb_build_object(
    'request_id', v_request.id,
    'folio', v_request.folio,
    'plan_name', v_plan.plan_name,
    'amount', v_plan.price_amount,
    'currency', v_plan.currency,
    'bank', jsonb_build_object(
      'bank_name', v_bank.bank_name,
      'account_holder', v_bank.account_holder,
      'clabe', v_bank.clabe,
      'account_number', v_bank.account_number,
      'instructions', v_bank.instructions
    )
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 1. Revisión de pagos: solo Super Admin o administrador delegado autorizado.
--    Se valida explícitamente NULL para impedir que un usuario normal atraviese
--    un IF v_role NOT IN (...) cuyo resultado sería NULL.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.side_23_review_license_request(
  p_request_id uuid,
  p_decision text,
  p_note text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_actor uuid;
  v_role text;
  v_request public.side_license_requests%ROWTYPE;
  v_note text := trim(coalesce(p_note, ''));
BEGIN
  v_actor := public.side_current_user_id();
  v_role := public.side_23_current_platform_role();

  IF auth.uid() IS NULL OR v_actor IS NULL THEN
    RAISE EXCEPTION 'Inicia sesión para revisar solicitudes de licencia.';
  END IF;
  IF v_role IS NULL OR v_role NOT IN ('admin', 'super_admin') THEN
    RAISE EXCEPTION 'Acceso denegado: solo el Super Admin o un administrador delegado autorizado puede revisar pagos.';
  END IF;

  SELECT * INTO v_request
  FROM public.side_license_requests
  WHERE id = p_request_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No existe la solicitud.'; END IF;

  IF p_decision IS NULL OR p_decision NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'La decisión debe ser approve o reject.';
  END IF;
  IF p_decision = 'reject' AND length(v_note) < 5 THEN
    RAISE EXCEPTION 'Escribe un motivo de rechazo de al menos cinco caracteres.';
  END IF;

  IF v_role = 'admin' THEN
    IF NOT coalesce(public.side_23_admin_has_permission('review_payments'), false)
       OR v_request.assigned_role IS DISTINCT FROM 'admin'
       OR v_request.assigned_to IS DISTINCT FROM v_actor
       OR v_request.status IS DISTINCT FROM 'awaiting_admin'
       OR v_request.escalated_at IS NULL THEN
      RAISE EXCEPTION 'El administrador solo puede revisar solicitudes transferidas por el sistema y con permiso de revisión.';
    END IF;
  ELSIF v_role = 'super_admin' THEN
    IF NOT coalesce(public.side_23_is_super_admin(), false) THEN
      RAISE EXCEPTION 'La sesión no está registrada como Super Admin activo.';
    END IF;
    IF v_request.status NOT IN ('awaiting_super_admin', 'awaiting_admin') THEN
      RAISE EXCEPTION 'La solicitud no está pendiente de revisión de pago.';
    END IF;
  END IF;

  UPDATE public.side_license_requests
  SET status = CASE WHEN p_decision = 'approve' THEN 'approved' ELSE 'rejected' END,
      reviewed_by = v_actor,
      reviewed_at = now(),
      review_note = nullif(v_note, ''),
      updated_at = now()
  WHERE id = p_request_id;

  INSERT INTO public.side_license_events(request_id, event_type, actor_user_id, details)
  VALUES (
    p_request_id,
    CASE WHEN p_decision = 'approve' THEN 'payment.approved' ELSE 'payment.rejected' END,
    v_actor,
    jsonb_build_object('note', nullif(v_note, ''), 'reviewer_role', v_role)
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. Generación de token: bloqueo explícito a usuarios sin rol, validación de
--    delegación, bloqueo de tokens vigentes y recuperación de un token creado.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.side_23_issue_activation_token(p_request_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_actor uuid;
  v_role text;
  v_request public.side_license_requests%ROWTYPE;
  v_raw text;
  v_token_id uuid;
  v_replacement integer;
BEGIN
  v_actor := public.side_current_user_id();
  v_role := public.side_23_current_platform_role();

  IF auth.uid() IS NULL OR v_actor IS NULL THEN
    RAISE EXCEPTION 'Inicia sesión para generar tokens de activación.';
  END IF;
  IF v_role IS NULL OR v_role NOT IN ('admin', 'super_admin') THEN
    RAISE EXCEPTION 'Acceso denegado: no tienes permisos de plataforma para generar tokens.';
  END IF;

  SELECT * INTO v_request
  FROM public.side_license_requests
  WHERE id = p_request_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No existe la solicitud.'; END IF;

  IF v_role = 'admin' THEN
    IF NOT coalesce(public.side_23_admin_has_permission('issue_tokens'), false)
       OR v_request.assigned_role IS DISTINCT FROM 'admin'
       OR v_request.assigned_to IS DISTINCT FROM v_actor
       OR v_request.escalated_at IS NULL THEN
      RAISE EXCEPTION 'El administrador solo puede emitir tokens de solicitudes transferidas por el sistema y con permiso de emisión.';
    END IF;
  ELSIF v_role = 'super_admin' THEN
    IF NOT coalesce(public.side_23_is_super_admin(), false) THEN
      RAISE EXCEPTION 'La sesión no está registrada como Super Admin activo.';
    END IF;
  END IF;

  IF v_request.status NOT IN ('approved', 'replacement_pending', 'replacement_pending_admin', 'token_pending_send') THEN
    RAISE EXCEPTION 'La solicitud debe estar aprobada o tener una sustitución autorizada.';
  END IF;
  IF v_role = 'admin' AND v_request.status = 'replacement_pending' THEN
    RAISE EXCEPTION 'La sustitución todavía no ha sido transferida al administrador.';
  END IF;
  IF v_request.status = 'token_pending_send'
     AND NOT EXISTS (
       SELECT 1 FROM public.side_activation_tokens
       WHERE request_id = p_request_id AND status = 'created'
     ) THEN
    RAISE EXCEPTION 'No existe un token pendiente de envío que pueda recuperarse. Solicita una nueva revisión.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.side_activation_tokens
    WHERE request_id = p_request_id
      AND status = 'sent'
      AND (expires_at IS NULL OR expires_at > now())
  ) THEN
    RAISE EXCEPTION 'Ya existe un token enviado que todavía no ha caducado para esta solicitud.';
  END IF;

  SELECT id, replacement_number
  INTO v_token_id, v_replacement
  FROM public.side_activation_tokens
  WHERE request_id = p_request_id AND status = 'created'
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF v_token_id IS NULL THEN
    IF v_request.status IN ('replacement_pending', 'replacement_pending_admin') THEN
      IF v_request.replacement_count >= 3 THEN
        RAISE EXCEPTION 'La solicitud agotó sus tres sustituciones permitidas.';
      END IF;
      v_replacement := v_request.replacement_count + 1;
    ELSE
      v_replacement := 0;
    END IF;
  END IF;

  UPDATE public.side_license_requests
  SET status = 'token_pending_send',
      replacement_count = CASE
        WHEN v_token_id IS NULL AND v_request.status IN ('replacement_pending', 'replacement_pending_admin') THEN v_replacement
        ELSE replacement_count
      END,
      updated_at = now()
  WHERE id = p_request_id;

  v_raw := upper(encode(gen_random_bytes(24), 'hex'));

  IF v_token_id IS NULL THEN
    INSERT INTO public.side_activation_tokens(
      request_id, organization_id, token_hash, token_hint, status, replacement_number, issued_by
    ) VALUES (
      p_request_id, v_request.organization_id, encode(digest(v_raw, 'sha256'), 'hex'),
      right(v_raw, 6), 'created', v_replacement, v_actor
    ) RETURNING id INTO v_token_id;
  ELSE
    UPDATE public.side_activation_tokens
    SET token_hash = encode(digest(v_raw, 'sha256'), 'hex'),
        token_hint = right(v_raw, 6),
        issued_by = v_actor,
        created_at = now()
    WHERE id = v_token_id;
  END IF;

  INSERT INTO public.side_license_events(request_id, token_id, event_type, actor_user_id, details)
  VALUES (
    p_request_id, v_token_id, 'token.created', v_actor,
    jsonb_build_object('replacement_number', v_replacement, 'issuer_role', v_role)
  );

  RETURN jsonb_build_object(
    'token_id', v_token_id,
    'activation_code', v_raw,
    'requester_email', v_request.requester_email,
    'folio', v_request.folio,
    'replacement_number', v_replacement
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Confirmación de envío: se exige rol y solicitud en estado pendiente.
--    La ventana de siete días inicia únicamente después de esta confirmación.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.side_23_mark_activation_token_sent(p_token_id uuid)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_actor uuid;
  v_role text;
  v_token public.side_activation_tokens%ROWTYPE;
  v_request public.side_license_requests%ROWTYPE;
  v_expiry timestamptz;
BEGIN
  v_actor := public.side_current_user_id();
  v_role := public.side_23_current_platform_role();

  IF auth.uid() IS NULL OR v_actor IS NULL THEN
    RAISE EXCEPTION 'Inicia sesión para confirmar el envío del token.';
  END IF;
  IF v_role IS NULL OR v_role NOT IN ('admin', 'super_admin') THEN
    RAISE EXCEPTION 'Acceso denegado: no tienes permisos de plataforma para confirmar envíos.';
  END IF;

  SELECT * INTO v_token
  FROM public.side_activation_tokens
  WHERE id = p_token_id
  FOR UPDATE;
  IF NOT FOUND OR v_token.status <> 'created' THEN
    RAISE EXCEPTION 'El token no existe o ya fue enviado.';
  END IF;

  SELECT * INTO v_request
  FROM public.side_license_requests
  WHERE id = v_token.request_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'No existe la solicitud asociada al token.'; END IF;
  IF v_request.status IS DISTINCT FROM 'token_pending_send' THEN
    RAISE EXCEPTION 'La solicitud ya no está pendiente de envío de token.';
  END IF;

  IF v_role = 'admin' THEN
    IF NOT coalesce(public.side_23_admin_has_permission('issue_tokens'), false)
       OR v_request.assigned_role IS DISTINCT FROM 'admin'
       OR v_request.assigned_to IS DISTINCT FROM v_actor
       OR v_request.escalated_at IS NULL THEN
      RAISE EXCEPTION 'No puedes enviar tokens de una solicitud no transferida o sin permiso de emisión.';
    END IF;
  ELSIF v_role = 'super_admin' THEN
    IF NOT coalesce(public.side_23_is_super_admin(), false) THEN
      RAISE EXCEPTION 'La sesión no está registrada como Super Admin activo.';
    END IF;
  END IF;

  v_expiry := now() + interval '7 days';
  UPDATE public.side_activation_tokens
  SET status = 'sent', sent_at = now(), expires_at = v_expiry
  WHERE id = p_token_id AND status = 'created';
  IF NOT FOUND THEN RAISE EXCEPTION 'El token cambió de estado. Actualiza la bandeja y vuelve a revisar.'; END IF;

  UPDATE public.side_license_requests
  SET status = 'token_issued', updated_at = now()
  WHERE id = v_request.id;

  INSERT INTO public.side_license_events(request_id, token_id, event_type, actor_user_id, details)
  VALUES (
    v_request.id, p_token_id, 'token.marked_sent', v_actor,
    jsonb_build_object('expires_at', v_expiry, 'delivery', 'manual_confirmed', 'sender_role', v_role)
  );

  RETURN v_expiry;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Canje: tolera espacios/guiones al pegar; distingue estados; es idempotente
--    para la misma cuenta y serializa activaciones de una misma organización.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.side_23_redeem_activation_token(p_activation_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_actor uuid;
  v_code text;
  v_token public.side_activation_tokens%ROWTYPE;
  v_request public.side_license_requests%ROWTYPE;
  v_base timestamptz;
  v_end timestamptz;
  v_subscription uuid;
  v_plan_code text;
BEGIN
  v_actor := public.side_current_user_id();
  IF auth.uid() IS NULL OR v_actor IS NULL THEN
    RAISE EXCEPTION 'Inicia sesión para activar tu licencia.';
  END IF;

  v_code := upper(regexp_replace(trim(coalesce(p_activation_code, '')), '[[:space:]]', '', 'g'));
  v_code := replace(v_code, '-', '');
  IF v_code !~ '^[A-F0-9]{48}$' THEN
    RAISE EXCEPTION 'El código debe contener los 48 caracteres del token de activación.';
  END IF;

  SELECT * INTO v_token
  FROM public.side_activation_tokens
  WHERE token_hash = encode(digest(v_code, 'sha256'), 'hex')
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No encontramos ese token. Comprueba que copiaste el código completo.';
  END IF;

  SELECT * INTO v_request
  FROM public.side_license_requests
  WHERE id = v_token.request_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La solicitud asociada al token no existe. Contacta al Super Admin.';
  END IF;

  IF v_request.requested_by IS DISTINCT FROM v_actor
     OR v_request.requested_auth_uid IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Este token no corresponde a la cuenta SIDE destinataria. Entra con el correo al que se emitió.';
  END IF;

  IF v_token.status = 'redeemed' THEN
    IF v_token.redeemed_by IS DISTINCT FROM v_actor THEN
      RAISE EXCEPTION 'Este token ya fue utilizado por otra cuenta. Contacta al Super Admin si consideras que es un error.';
    END IF;

    SELECT s.id, s.period_start, s.period_end, s.plan_code
    INTO v_subscription, v_base, v_end, v_plan_code
    FROM public.side_organization_subscriptions s
    WHERE s.request_id = v_token.request_id
    ORDER BY s.created_at DESC
    LIMIT 1;

    IF v_subscription IS NULL THEN
      RAISE EXCEPTION 'El token figura como utilizado por tu cuenta, pero no encontramos su suscripción. Requiere revisión del Super Admin.';
    END IF;

    RETURN jsonb_build_object(
      'status', 'already_redeemed_by_you',
      'subscription_id', v_subscription,
      'period_start', v_base,
      'period_end', v_end,
      'plan_code', v_plan_code,
      'already_active', true
    );
  END IF;

  IF v_token.status = 'created' THEN
    RAISE EXCEPTION 'El token fue generado, pero todavía no se confirmó su envío. Solicita al Super Admin que registre el envío.';
  ELSIF v_token.status = 'expired' OR (v_token.status = 'sent' AND (v_token.expires_at IS NULL OR v_token.expires_at <= now())) THEN
    IF v_token.status = 'sent' THEN
      UPDATE public.side_activation_tokens SET status = 'expired' WHERE id = v_token.id;
    END IF;
    RETURN jsonb_build_object(
      'status', 'expired',
      'message', 'El token caducó. Solicita una sustitución desde el panel de licencias.'
    );
  ELSIF v_token.status = 'revoked' THEN
    RAISE EXCEPTION 'Este token fue revocado por el Super Admin. Solicita una nueva emisión.';
  ELSIF v_token.status <> 'sent' THEN
    RAISE EXCEPTION 'El token no está disponible para activación. Estado actual: %.', v_token.status;
  END IF;

  IF public.side_has_org_role(v_token.organization_id, ARRAY['owner', 'admin']::text[]) IS NOT TRUE THEN
    RAISE EXCEPTION 'La cuenta destinataria necesita un rol de propietario o administrador activo en la empresa para activar esta licencia.';
  END IF;

  PERFORM 1 FROM public.organizations WHERE id = v_token.organization_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'La empresa asociada al token ya no existe.'; END IF;

  SELECT max(period_end) INTO v_base
  FROM public.side_organization_subscriptions
  WHERE organization_id = v_token.organization_id
    AND status IN ('active', 'scheduled')
    AND period_end > now();
  v_base := greatest(coalesce(v_base, now()), now());
  v_end := v_base + make_interval(months => v_request.duration_months);

  UPDATE public.side_activation_tokens
  SET status = 'redeemed', redeemed_by = v_actor, redeemed_at = now()
  WHERE id = v_token.id AND status = 'sent';
  IF NOT FOUND THEN RAISE EXCEPTION 'El token cambió de estado. Actualiza la página e inténtalo otra vez.'; END IF;

  INSERT INTO public.side_organization_subscriptions(
    organization_id, request_id, plan_code, status, period_start, period_end, created_by
  ) VALUES (
    v_token.organization_id,
    v_request.id,
    v_request.plan_code,
    CASE WHEN v_base > now() THEN 'scheduled' ELSE 'active' END,
    v_base,
    v_end,
    v_actor
  ) RETURNING id INTO v_subscription;

  UPDATE public.side_license_requests
  SET status = 'activated', updated_at = now()
  WHERE id = v_request.id;

  INSERT INTO public.side_license_events(request_id, token_id, event_type, actor_user_id, details)
  VALUES (
    v_request.id, v_token.id, 'subscription.activated', v_actor,
    jsonb_build_object('subscription_id', v_subscription, 'period_start', v_base, 'period_end', v_end)
  );

  RETURN jsonb_build_object(
    'status', 'activated',
    'subscription_id', v_subscription,
    'period_start', v_base,
    'period_end', v_end,
    'plan_code', v_request.plan_code,
    'already_active', false
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. Emisión directa por Super Admin: validar identidad exacta y pertenencia
--    activa de la cuenta destinataria a la organización seleccionada.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.side_24_create_activation_token(
  p_organization_id uuid,
  p_plan_code text,
  p_recipient_email text,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_actor uuid;
  v_target_user uuid;
  v_target_auth uuid;
  v_target_email text;
  v_target_count integer;
  v_org_name text;
  v_plan public.side_license_plans%ROWTYPE;
  v_request_id uuid;
  v_folio text;
  v_reason text;
  v_email text := lower(trim(coalesce(p_recipient_email, '')));
  v_token_result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.side_24_is_owner_super_admin(), false) THEN
    RAISE EXCEPTION 'Acceso denegado: solo la cuenta propietaria Super Admin puede emitir tokens directos.';
  END IF;

  v_actor := public.side_current_user_id();
  v_reason := trim(coalesce(p_reason, ''));
  IF v_actor IS NULL THEN RAISE EXCEPTION 'No se pudo identificar la cuenta SIDE del Super Admin.'; END IF;
  IF p_organization_id IS NULL THEN RAISE EXCEPTION 'Selecciona una organización.'; END IF;
  IF p_plan_code IS NULL OR trim(p_plan_code) = '' THEN RAISE EXCEPTION 'Selecciona un plan.'; END IF;
  IF length(v_reason) < 5 OR length(v_reason) > 500 THEN
    RAISE EXCEPTION 'Escribe un motivo de entre 5 y 500 caracteres para auditar la emisión.';
  END IF;
  IF v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'Escribe un correo destinatario válido.';
  END IF;

  SELECT o.name::text INTO v_org_name
  FROM public.organizations o
  WHERE o.id = p_organization_id;
  IF v_org_name IS NULL THEN RAISE EXCEPTION 'La organización seleccionada no existe.'; END IF;

  SELECT * INTO v_plan
  FROM public.side_license_plans
  WHERE plan_code = p_plan_code AND is_active = true AND price_amount > 0;
  IF NOT FOUND THEN RAISE EXCEPTION 'El plan no existe, no está publicado o no tiene un precio válido.'; END IF;

  SELECT count(*)::integer INTO v_target_count
  FROM public.app_users u
  JOIN auth.users au ON au.id::text = u.external_user_id
  WHERE u.auth_provider = 'supabase'
    AND lower(trim(u.email)) = v_email
    AND lower(trim(au.email)) = v_email
    AND u.is_active = true
    AND au.email_confirmed_at IS NOT NULL;

  IF v_target_count = 0 THEN
    RAISE EXCEPTION 'No se encontró un perfil SIDE activo, vinculado a su cuenta Supabase y con correo confirmado para ese destinatario.';
  ELSIF v_target_count > 1 THEN
    RAISE EXCEPTION 'Hay perfiles SIDE duplicados vinculados al correo destinatario. Corrige la identidad de esa cuenta antes de emitir el token.';
  END IF;

  SELECT u.id, au.id, lower(trim(au.email))
  INTO v_target_user, v_target_auth, v_target_email
  FROM public.app_users u
  JOIN auth.users au ON au.id::text = u.external_user_id
  WHERE u.auth_provider = 'supabase'
    AND lower(trim(u.email)) = v_email
    AND lower(trim(au.email)) = v_email
    AND u.is_active = true
    AND au.email_confirmed_at IS NOT NULL;

  IF NOT EXISTS (
    SELECT 1
    FROM public.organization_memberships om
    WHERE om.organization_id = p_organization_id
      AND om.user_id = v_target_user
      AND om.status = 'active'
      AND om.role IN ('owner', 'admin')
  ) THEN
    RAISE EXCEPTION 'La cuenta destinataria debe ser propietaria o administradora activa de la organización elegida. No se generó ningún token.';
  END IF;

  v_folio := 'SIDE-GRANT-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(encode(gen_random_bytes(5), 'hex'), 1, 8));

  INSERT INTO public.side_license_requests(
    folio, organization_id, requested_by, requested_auth_uid, requester_email,
    plan_code, plan_name_snapshot, duration_months, amount_snapshot,
    currency_snapshot, status, assigned_to, assigned_role,
    reviewed_by, reviewed_at, review_note, payment_reference
  ) VALUES (
    v_folio, p_organization_id, v_target_user, v_target_auth, v_target_email,
    v_plan.plan_code, v_plan.plan_name, v_plan.duration_months, 0,
    v_plan.currency, 'approved', v_actor, 'super_admin',
    v_actor, now(), 'Emisión directa autorizada por Super Admin: ' || v_reason,
    'SUPER_ADMIN_GRANT'
  ) RETURNING id INTO v_request_id;

  INSERT INTO public.side_license_events(request_id, event_type, actor_user_id, details)
  VALUES (
    v_request_id, 'license.manual_grant_created', v_actor,
    jsonb_build_object(
      'organization_name', v_org_name,
      'recipient_email', v_target_email,
      'plan_code', v_plan.plan_code,
      'reason', v_reason,
      'amount', 0,
      'source', 'super_admin_dashboard',
      'identity_match', 'auth_provider+external_user_id',
      'recipient_membership', 'active_owner_or_admin'
    )
  );

  v_token_result := public.side_23_issue_activation_token(v_request_id);
  RETURN v_token_result || jsonb_build_object(
    'issue_type', 'super_admin_manual',
    'organization_name', v_org_name,
    'plan_name', v_plan.plan_name,
    'reason', v_reason
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. Control de acceso/licencias: bool definido y activación protegida para
--    evitar bloquear empresas antes de configurar precio y cuenta de cobro.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.side_23_get_license_access(p_organization_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_role text;
  v_enforced boolean;
  v_start timestamptz;
  v_end timestamptz;
  v_admin boolean;
  v_has boolean;
BEGIN
  v_role := public.side_23_current_platform_role();
  v_admin := coalesce(v_role IN ('super_admin', 'admin'), false);

  SELECT enforcement_enabled INTO v_enforced
  FROM public.side_license_settings
  WHERE id = 1;
  v_enforced := coalesce(v_enforced, false);

  IF p_organization_id IS NOT NULL
     AND NOT v_admin
     AND NOT coalesce(public.side_is_org_member(p_organization_id), false) THEN
    RAISE EXCEPTION 'No tienes acceso a esta organización.';
  END IF;

  SELECT period_start, period_end INTO v_start, v_end
  FROM public.side_organization_subscriptions
  WHERE organization_id = p_organization_id
    AND status IN ('active', 'scheduled')
    AND period_start <= now()
    AND period_end > now()
  ORDER BY period_end DESC
  LIMIT 1;

  v_has := NOT v_enforced OR v_admin OR v_end IS NOT NULL;
  RETURN jsonb_build_object(
    'platform_role', v_role,
    'is_platform_admin', v_admin,
    'enforcement_enabled', v_enforced,
    'has_access', coalesce(v_has, false),
    'period_start', v_start,
    'period_end', v_end
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.side_23_set_license_enforcement(p_enabled boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid;
  v_bank public.side_payment_settings%ROWTYPE;
BEGIN
  v_actor := public.side_current_user_id();
  IF auth.uid() IS NULL OR v_actor IS NULL OR NOT coalesce(public.side_23_is_super_admin(), false) THEN
    RAISE EXCEPTION 'Solo el Super Admin autenticado puede activar o desactivar el control de licencias.';
  END IF;

  IF p_enabled IS NULL THEN
    RAISE EXCEPTION 'Indica si deseas activar o desactivar el control de licencias.';
  END IF;

  IF p_enabled THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.side_license_plans
      WHERE is_active = true AND price_amount > 0
    ) THEN
      RAISE EXCEPTION 'Publica al menos un plan con precio mayor que cero antes de activar el control de licencias.';
    END IF;

    SELECT * INTO v_bank
    FROM public.side_payment_settings
    WHERE id = 1;
    IF NOT FOUND OR length(trim(coalesce(v_bank.bank_name, ''))) < 2
       OR length(trim(coalesce(v_bank.account_holder, ''))) < 2
       OR coalesce(v_bank.clabe, '') !~ '^[0-9]{18}$' THEN
      RAISE EXCEPTION 'Configura banco, titular y CLABE de 18 dígitos antes de activar el control de licencias.';
    END IF;
  END IF;

  INSERT INTO public.side_license_settings(id, enforcement_enabled, updated_by, updated_at)
  VALUES (1, p_enabled, v_actor, now())
  ON CONFLICT (id) DO UPDATE
  SET enforcement_enabled = EXCLUDED.enforcement_enabled,
      updated_by = EXCLUDED.updated_by,
      updated_at = now();

  INSERT INTO public.side_license_events(request_id, event_type, actor_user_id, details)
  VALUES (
    NULL, 'platform.license_enforcement_changed', v_actor,
    jsonb_build_object('enabled', p_enabled)
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 7. Permisos RPC: las funciones de administración son autenticadas, y sus
--    propios controles SQL verifican el rol en cada ejecución.
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.side_23_create_license_request(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.side_23_review_license_request(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.side_23_issue_activation_token(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.side_23_mark_activation_token_sent(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.side_23_redeem_activation_token(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.side_24_create_activation_token(uuid, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.side_23_get_license_access(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.side_23_set_license_enforcement(boolean) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.side_23_create_license_request(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_23_review_license_request(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_23_issue_activation_token(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_23_mark_activation_token_sent(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_23_redeem_activation_token(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_24_create_activation_token(uuid, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_23_get_license_access(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_23_set_license_enforcement(boolean) TO authenticated;

COMMIT;
