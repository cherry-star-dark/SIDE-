-- ============================================================================
-- SIDE 2.4.0 | Dashboard Super Admin + emisión directa de tokens
-- Requisito: SIDE 2.3.0 y su migración SUPABASE_SIDE_2_3_LICENSE_MIGRATION.sql.
-- La UI nunca concede el rol. Todas las operaciones se validan en Supabase.
-- ============================================================================
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.app_users') IS NULL
     OR to_regclass('public.organizations') IS NULL
     OR to_regclass('public.side_platform_admins') IS NULL
     OR to_regclass('public.side_license_requests') IS NULL
     OR to_regclass('public.side_activation_tokens') IS NULL
     OR to_regclass('public.side_organization_subscriptions') IS NULL
     OR to_regprocedure('public.side_23_is_super_admin()') IS NULL
     OR to_regprocedure('public.side_23_issue_activation_token(uuid)') IS NULL THEN
    RAISE EXCEPTION 'SIDE 2.4 requiere SIDE 2.3 instalada y el Super Admin registrado.';
  END IF;
END $$;

-- El dashboard 2.4 queda reservado a la cuenta propietaria indicada.
-- Además del correo, exige el registro super_admin activo en side_platform_admins.
CREATE OR REPLACE FUNCTION public.side_24_is_owner_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.side_platform_admins p
    JOIN public.app_users u ON u.id = p.user_id
    WHERE p.user_id = public.side_current_user_id()
      AND p.role = 'super_admin'
      AND p.is_active = true
      AND lower(trim(u.email)) = lower('leonardocima9@gmail.com')
      AND u.is_active = true
  );
$$;

-- Resumen global: solo la cuenta propietaria puede consultar indicadores.
CREATE OR REPLACE FUNCTION public.side_24_super_admin_dashboard()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF NOT public.side_24_is_owner_super_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: esta consola es exclusiva de la cuenta propietaria leonardocima9@gmail.com.';
  END IF;

  -- Actualiza vencimientos y transferencias de SLA al abrir el dashboard.
  PERFORM public.side_23_process_escalations();
  PERFORM public.side_23_expire_subscriptions();

  SELECT jsonb_build_object(
    'generated_at', now(),
    'organizations_total', (SELECT count(*) FROM public.organizations),
    'users_total', (SELECT count(*) FROM public.app_users WHERE is_active = true),
    'platform_admins_active', (SELECT count(*) FROM public.side_platform_admins WHERE is_active = true),
    'requests_total', (SELECT count(*) FROM public.side_license_requests),
    'requests_waiting_review', (
      SELECT count(*) FROM public.side_license_requests
      WHERE status IN ('awaiting_super_admin','awaiting_admin','replacement_pending','replacement_pending_admin')
    ),
    'requests_ready_for_token', (
      SELECT count(*) FROM public.side_license_requests
      WHERE status IN ('approved','replacement_pending','replacement_pending_admin','token_pending_send')
    ),
    'subscriptions_active', (
      SELECT count(*) FROM public.side_organization_subscriptions
      WHERE status = 'active' AND period_start <= now() AND period_end > now()
    ),
    'subscriptions_expiring_7d', (
      SELECT count(*) FROM public.side_organization_subscriptions
      WHERE status = 'active' AND period_end > now() AND period_end <= now() + interval '7 days'
    ),
    'tokens_created', (SELECT count(*) FROM public.side_activation_tokens WHERE status = 'created'),
    'tokens_sent', (SELECT count(*) FROM public.side_activation_tokens WHERE status = 'sent' AND expires_at > now()),
    'tokens_redeemed', (SELECT count(*) FROM public.side_activation_tokens WHERE status = 'redeemed'),
    'tokens_expired', (
      SELECT count(*) FROM public.side_activation_tokens
      WHERE status = 'expired' OR (status = 'sent' AND expires_at <= now())
    ),
    'recent_events', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'event_id', e.id,
        'event_type', e.event_type,
        'created_at', e.created_at,
        'actor_email', a.email,
        'folio', r.folio,
        'details', e.details
      ) ORDER BY e.created_at DESC)
      FROM (
        SELECT id, request_id, actor_user_id, event_type, details, created_at
        FROM public.side_license_events
        ORDER BY created_at DESC
        LIMIT 12
      ) e
      LEFT JOIN public.app_users a ON a.id = e.actor_user_id
      LEFT JOIN public.side_license_requests r ON r.id = e.request_id
    ), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$$;

-- Selector de organizaciones. El dashboard no necesita acceso directo de tabla.
CREATE OR REPLACE FUNCTION public.side_24_list_organizations()
RETURNS TABLE(organization_id uuid, organization_name text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.side_24_is_owner_super_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: solo la cuenta propietaria puede consultar organizaciones globales.';
  END IF;

  RETURN QUERY
  SELECT o.id, o.name::text
  FROM public.organizations o
  ORDER BY lower(o.name), o.id;
END;
$$;

-- Historial reciente: nunca entrega el token completo ni su hash.
CREATE OR REPLACE FUNCTION public.side_24_list_activation_tokens()
RETURNS TABLE(
  token_id uuid,
  folio text,
  organization_name text,
  requester_email text,
  plan_name text,
  token_hint text,
  status text,
  replacement_number integer,
  created_at timestamptz,
  sent_at timestamptz,
  expires_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.side_24_is_owner_super_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: solo la cuenta propietaria puede consultar el historial global de tokens.';
  END IF;

  RETURN QUERY
  SELECT t.id, r.folio, o.name::text, r.requester_email,
         r.plan_name_snapshot, t.token_hint, t.status,
         t.replacement_number, t.created_at, t.sent_at, t.expires_at
  FROM public.side_activation_tokens t
  JOIN public.side_license_requests r ON r.id = t.request_id
  JOIN public.organizations o ON o.id = t.organization_id
  ORDER BY t.created_at DESC
  LIMIT 40;
END;
$$;

-- Emisión directa de cortesía/administrativa desde el dashboard.
-- La cuenta destino debe existir y estar confirmada; el canje sigue exigiendo
-- que esa cuenta sea owner/admin de la organización (RPC 2.3 de canje).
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
  v_org_name text;
  v_plan public.side_license_plans%ROWTYPE;
  v_request_id uuid;
  v_folio text;
  v_reason text;
  v_token_result jsonb;
BEGIN
  IF NOT public.side_24_is_owner_super_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: solo la cuenta propietaria puede emitir tokens directos.';
  END IF;

  v_actor := public.side_current_user_id();
  v_reason := trim(coalesce(p_reason, ''));
  IF v_actor IS NULL THEN RAISE EXCEPTION 'No se pudo identificar la sesión del Super Admin.'; END IF;
  IF p_organization_id IS NULL THEN RAISE EXCEPTION 'Selecciona una organización.'; END IF;
  IF p_plan_code IS NULL OR trim(p_plan_code) = '' THEN RAISE EXCEPTION 'Selecciona un plan.'; END IF;
  IF length(v_reason) < 5 OR length(v_reason) > 500 THEN
    RAISE EXCEPTION 'Escribe un motivo de entre 5 y 500 caracteres para auditar la emisión.';
  END IF;

  SELECT o.name::text INTO v_org_name
  FROM public.organizations o
  WHERE o.id = p_organization_id;
  IF v_org_name IS NULL THEN RAISE EXCEPTION 'La organización seleccionada no existe.'; END IF;

  SELECT * INTO v_plan
  FROM public.side_license_plans
  WHERE plan_code = p_plan_code AND is_active = true;
  IF NOT FOUND THEN RAISE EXCEPTION 'El plan no existe o no está publicado.'; END IF;

  SELECT u.id, au.id, lower(trim(u.email))
  INTO v_target_user, v_target_auth, v_target_email
  FROM public.app_users u
  JOIN auth.users au ON lower(au.email) = lower(u.email)
  WHERE lower(trim(u.email)) = lower(trim(coalesce(p_recipient_email, '')))
    AND u.is_active = true
    AND au.email_confirmed_at IS NOT NULL
  LIMIT 1;

  IF v_target_user IS NULL OR v_target_auth IS NULL THEN
    RAISE EXCEPTION 'No se encontró una cuenta SIDE activa y con correo confirmado para ese destinatario.';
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
    v_request_id,
    'license.manual_grant_created',
    v_actor,
    jsonb_build_object(
      'organization_name', v_org_name,
      'recipient_email', v_target_email,
      'plan_code', v_plan.plan_code,
      'reason', v_reason,
      'amount', 0,
      'source', 'super_admin_dashboard'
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

REVOKE ALL ON FUNCTION public.side_24_is_owner_super_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.side_24_super_admin_dashboard() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.side_24_list_organizations() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.side_24_list_activation_tokens() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.side_24_create_activation_token(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.side_24_is_owner_super_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_24_super_admin_dashboard() TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_24_list_organizations() TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_24_list_activation_tokens() TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_24_create_activation_token(uuid, text, text, text) TO authenticated;

COMMIT;

-- Verificación de la cuenta propietaria. Debe mostrar role=super_admin e is_active=true.
SELECT u.email, p.user_id, p.role, p.is_active, p.permissions
FROM public.side_platform_admins p
JOIN public.app_users u ON u.id = p.user_id
WHERE lower(u.email) = lower('leonardocima9@gmail.com');
