-- SIDE 2.7.1 — Parche de corrección de tokens y vista global de departamentos
-- Requiere SIDE 2.7.0 y sus tablas/RPC base instaladas.
-- No elimina registros ni revela tokens completos en consultas de diagnóstico.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.app_users') IS NULL
     OR to_regclass('public.organizations') IS NULL
     OR to_regclass('public.organization_memberships') IS NULL
     OR to_regclass('public.side_license_plans') IS NULL
     OR to_regclass('public.side_activation_tokens') IS NULL
     OR to_regclass('public.side_license_requests') IS NULL
     OR to_regclass('public.side_organization_subscriptions') IS NULL
     OR to_regclass('public.side_license_events') IS NULL
     OR to_regclass('public.side_department_invites') IS NULL
     OR to_regclass('public.side_department_memberships') IS NULL
     OR to_regclass('public.side_department_requests') IS NULL
     OR to_regclass('public.side_department_audit') IS NULL
     OR to_regclass('public.side_departments') IS NULL
     OR to_regprocedure('public.side_current_user_id()') IS NULL
     OR to_regprocedure('public.side_has_org_role(uuid,text[])') IS NULL
     OR to_regprocedure('public.side_23_issue_activation_token(uuid)') IS NULL
     OR to_regprocedure('public.side_24_is_owner_super_admin()') IS NULL THEN
    RAISE EXCEPTION 'SIDE 2.7.1 requiere que las migraciones CORE, 2.3, 2.4 y 2.7.0 estén instaladas, incluidas sus tablas y funciones base. No se modificó ningún dato.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='app_users' AND column_name='auth_provider')
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='app_users' AND column_name='external_user_id')
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='app_users' AND column_name='is_active')
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='side_license_requests' AND column_name='requested_auth_uid')
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='side_department_invites' AND column_name='redeemed_by') THEN
    RAISE EXCEPTION 'El esquema CORE/SIDE no contiene las columnas de identidad o canje esperadas. No se modificó ningún dato.';
  END IF;
END;
$$;

-- -----------------------------------------------------------------------------
-- 1) Emisión directa de licencias: relacionar el perfil con auth.uid(),
--    no solo con el correo. Esto evita que un perfil duplicado por correo
--    quede asociado a la solicitud equivocada.
-- -----------------------------------------------------------------------------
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
  IF NOT public.side_24_is_owner_super_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: solo la cuenta propietaria puede emitir tokens directos.';
  END IF;

  v_actor := public.side_current_user_id();
  v_reason := trim(coalesce(p_reason, ''));
  IF v_actor IS NULL OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'No se pudo identificar la sesión autenticada del Super Admin.';
  END IF;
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
  WHERE plan_code = p_plan_code AND is_active = true;
  IF NOT FOUND THEN RAISE EXCEPTION 'El plan no existe o no está publicado.'; END IF;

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
    RAISE EXCEPTION 'Hay perfiles SIDE duplicados vinculados al correo destinatario. Corrige la identidad de esa cuenta antes de emitir el token; no se modificó ningún perfil.';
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
    v_request_id,
    'license.manual_grant_created',
    v_actor,
    jsonb_build_object(
      'organization_name', v_org_name,
      'recipient_email', v_target_email,
      'plan_code', v_plan.plan_code,
      'reason', v_reason,
      'amount', 0,
      'source', 'super_admin_dashboard',
      'identity_match', 'auth_provider+external_user_id'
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

-- -----------------------------------------------------------------------------
-- 2) Canje de licencia: errores diferenciados y reintento idempotente si el
--    mismo usuario ya canjeó el token. Un reintento no crea otra suscripción.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.side_23_redeem_activation_token(p_activation_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_actor uuid;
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

  SELECT * INTO v_token
  FROM public.side_activation_tokens
  WHERE token_hash = encode(digest(upper(trim(coalesce(p_activation_code, ''))), 'sha256'), 'hex')
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No encontramos ese token. Comprueba que copiaste el código completo y sin espacios.';
  END IF;

  SELECT * INTO v_request
  FROM public.side_license_requests
  WHERE id = v_token.request_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'La solicitud asociada al token no existe. Contacta al Super Admin.'; END IF;

  IF v_request.requested_by IS DISTINCT FROM v_actor
     OR v_request.requested_auth_uid IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Este token no corresponde a la cuenta SIDE que recibió la invitación.';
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
    RAISE EXCEPTION 'El token fue generado, pero el Super Admin todavía no confirmó su envío. Solicita que registre el envío antes de activarlo.';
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

  IF NOT public.side_has_org_role(v_token.organization_id, ARRAY['owner','admin']::text[]) THEN
    RAISE EXCEPTION 'Este token no corresponde a tu cuenta autenticada o tu cuenta no tiene rol de propietario/administrador en la empresa.';
  END IF;

  SELECT max(period_end) INTO v_base
  FROM public.side_organization_subscriptions
  WHERE organization_id = v_token.organization_id
    AND status IN ('active','scheduled')
    AND period_end > now();
  v_base := greatest(coalesce(v_base, now()), now());
  v_end := v_base + make_interval(months => v_request.duration_months);

  UPDATE public.side_activation_tokens
  SET status = 'redeemed', redeemed_by = v_actor, redeemed_at = now()
  WHERE id = v_token.id;

  INSERT INTO public.side_organization_subscriptions(
    organization_id, request_id, plan_code, status, period_start, period_end, created_by
  ) VALUES (
    v_token.organization_id, v_request.id, v_request.plan_code,
    CASE WHEN v_base > now() THEN 'scheduled' ELSE 'active' END,
    v_base, v_end, v_actor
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

-- -----------------------------------------------------------------------------
-- 3) Invitaciones departamentales: estado de expiración persistente y reintento
--    idempotente para el mismo usuario autenticado.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.side_27_redeem_department_invite(p_activation_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $$
DECLARE
  v_user uuid := public.side_current_user_id();
  v_email text := lower(trim(coalesce(auth.jwt() ->> 'email', '')));
  v_inv public.side_department_invites%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR v_user IS NULL THEN
    RAISE EXCEPTION 'Inicia sesión en SIDE antes de aceptar una invitación.';
  END IF;

  SELECT * INTO v_inv
  FROM public.side_department_invites
  WHERE token_hash = encode(digest(upper(trim(coalesce(p_activation_code, ''))), 'sha256'), 'hex')
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No encontramos ese código de invitación. Comprueba que copiaste el código completo.';
  END IF;

  IF v_email = '' OR v_email <> v_inv.invited_email THEN
    RAISE EXCEPTION 'Inicia sesión con el mismo correo al que fue enviada la invitación.';
  END IF;

  IF v_inv.status = 'redeemed' THEN
    IF v_inv.redeemed_by = v_user
       AND EXISTS (SELECT 1 FROM public.organization_memberships om WHERE om.organization_id=v_inv.organization_id AND om.user_id=v_user AND om.status='active')
       AND EXISTS (SELECT 1 FROM public.side_department_memberships dm WHERE dm.organization_id=v_inv.organization_id AND dm.department_id=v_inv.department_id AND dm.user_id=v_user AND dm.status='active') THEN
      RETURN jsonb_build_object(
        'organization_id', v_inv.organization_id,
        'department_id', v_inv.department_id,
        'department_role', v_inv.department_role,
        'permissions', v_inv.permissions,
        'status', 'active',
        'already_redeemed', true
      );
    ELSIF v_inv.redeemed_by = v_user THEN
      RAISE EXCEPTION 'La invitación fue aceptada anteriormente, pero tu acceso está suspendido o fue retirado. Contacta al propietario para reactivarlo.';
    END IF;
    RAISE EXCEPTION 'Este código ya fue utilizado por otra cuenta.';
  ELSIF v_inv.status = 'revoked' THEN
    RAISE EXCEPTION 'Esta invitación fue revocada. Solicita una nueva al propietario.';
  ELSIF v_inv.status = 'expired' OR v_inv.expires_at <= now() THEN
    IF v_inv.status IN ('created', 'sent') THEN
      UPDATE public.side_department_invites SET status = 'expired', updated_at = now() WHERE id = v_inv.id;
    END IF;
    RETURN jsonb_build_object(
      'status', 'expired',
      'message', 'La invitación venció. Solicita una nueva al propietario.'
    );
  ELSIF v_inv.status NOT IN ('created', 'sent') THEN
    RAISE EXCEPTION 'La invitación no está disponible para activación. Estado: %.', v_inv.status;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.organizations o
    JOIN public.side_departments d ON d.organization_id = o.id
    WHERE o.id = v_inv.organization_id
      AND o.status = 'active'
      AND d.id = v_inv.department_id
      AND d.is_active = true
  ) THEN
    RAISE EXCEPTION 'La empresa o el departamento fue suspendido. Solicita una nueva invitación cuando se reactive.';
  END IF;

  INSERT INTO public.organization_memberships(organization_id, user_id, role, status, invited_by, joined_at)
  VALUES (v_inv.organization_id, v_user, 'viewer', 'active', v_inv.invited_by, now())
  ON CONFLICT (organization_id, user_id) DO NOTHING;

  IF NOT EXISTS (
    SELECT 1 FROM public.organization_memberships
    WHERE organization_id = v_inv.organization_id
      AND user_id = v_user
      AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'Tu membresía empresarial está suspendida. Contacta al propietario.';
  END IF;

  INSERT INTO public.side_department_memberships(
    organization_id, department_id, user_id, department_role, permissions, status, invited_by
  ) VALUES (
    v_inv.organization_id, v_inv.department_id, v_user, v_inv.department_role,
    v_inv.permissions, 'active', v_inv.invited_by
  )
  ON CONFLICT (organization_id, department_id, user_id) DO UPDATE
    SET department_role = EXCLUDED.department_role,
        permissions = EXCLUDED.permissions,
        status = 'active',
        updated_at = now(),
        invited_by = EXCLUDED.invited_by;

  UPDATE public.side_department_invites
  SET status = 'redeemed', redeemed_by = v_user, redeemed_at = now(), updated_at = now()
  WHERE id = v_inv.id;

  INSERT INTO public.side_department_audit(organization_id, department_id, actor_user_id, action, entity_type, entity_id)
  VALUES (v_inv.organization_id, v_inv.department_id, v_user, 'department.invitation.redeemed', 'department_membership', v_user::text);

  RETURN jsonb_build_object(
    'organization_id', v_inv.organization_id,
    'department_id', v_inv.department_id,
    'department_role', v_inv.department_role,
    'permissions', v_inv.permissions,
    'status', 'active',
    'already_redeemed', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.side_23_redeem_activation_token(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.side_23_redeem_activation_token(text) TO authenticated;
REVOKE ALL ON FUNCTION public.side_24_create_activation_token(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.side_24_create_activation_token(uuid, text, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.side_27_redeem_department_invite(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.side_27_redeem_department_invite(text) TO authenticated;

-- -----------------------------------------------------------------------------
-- 4) Vista global de Super Admin: solo cifras agregadas y catálogo de áreas.
--    No expone nombres, correos, registros ni contenidos departamentales.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.side_27_superadmin_department_overview()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.side_24_is_owner_super_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: el resumen global de departamentos es exclusivo del Super Admin.';
  END IF;

  SELECT jsonb_build_object(
    'generated_at', now(),
    'organizations_total', (SELECT count(*) FROM public.organizations),
    'departments_total', (SELECT count(*) FROM public.side_departments),
    'departments_active', (SELECT count(*) FROM public.side_departments WHERE is_active = true),
    'members_active', (SELECT count(DISTINCT (m.organization_id, m.user_id)) FROM public.side_department_memberships m JOIN public.organization_memberships om ON om.organization_id=m.organization_id AND om.user_id=m.user_id AND om.status='active' WHERE m.status = 'active'),
    'invites_pending', (SELECT count(*) FROM public.side_department_invites WHERE status IN ('created','sent') AND expires_at > now()),
    'invites_redeemed', (SELECT count(*) FROM public.side_department_invites WHERE status = 'redeemed'),
    'requests_pending', (SELECT count(*) FROM public.side_department_requests WHERE status IN ('pending','in_progress')),
    'organizations', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'organization_id', o.id,
          'organization_name', o.name,
          'organization_status', o.status,
          'departments_total', (SELECT count(*) FROM public.side_departments d WHERE d.organization_id = o.id),
          'departments_active', (SELECT count(*) FROM public.side_departments d WHERE d.organization_id = o.id AND d.is_active = true),
          'members_active', (SELECT count(DISTINCT m.user_id) FROM public.side_department_memberships m JOIN public.organization_memberships om ON om.organization_id=m.organization_id AND om.user_id=m.user_id AND om.status='active' WHERE m.organization_id = o.id AND m.status = 'active'),
          'invites_pending', (SELECT count(*) FROM public.side_department_invites i WHERE i.organization_id = o.id AND i.status IN ('created','sent') AND i.expires_at > now()),
          'requests_pending', (SELECT count(*) FROM public.side_department_requests r WHERE r.organization_id = o.id AND r.status IN ('pending','in_progress')),
          'departments', COALESCE((
            SELECT jsonb_agg(
              jsonb_build_object(
                'department_id', d.id,
                'department_code', d.department_code,
                'department_name', d.name,
                'is_active', d.is_active,
                'members_active', (SELECT count(*) FROM public.side_department_memberships m JOIN public.organization_memberships om ON om.organization_id=m.organization_id AND om.user_id=m.user_id AND om.status='active' WHERE m.organization_id = d.organization_id AND m.department_id = d.id AND m.status = 'active'),
                'invites_pending', (SELECT count(*) FROM public.side_department_invites i WHERE i.organization_id = d.organization_id AND i.department_id = d.id AND i.status IN ('created','sent') AND i.expires_at > now()),
                'requests_pending', (SELECT count(*) FROM public.side_department_requests r WHERE r.organization_id = d.organization_id AND r.target_department_id = d.id AND r.status IN ('pending','in_progress'))
              ) ORDER BY d.name
            )
            FROM public.side_departments d
            WHERE d.organization_id = o.id
          ), '[]'::jsonb)
        ) ORDER BY o.name
      )
      FROM public.organizations o
    ), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.side_27_superadmin_department_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.side_27_superadmin_department_overview() TO authenticated;

COMMIT;
