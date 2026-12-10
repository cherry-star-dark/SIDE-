-- ============================================================================
-- SIDE 3.1.1 | Separación entre licencias de prueba y comerciales
-- Requiere SIDE 3.1.0 (matriz de tamaños empresariales y precios).
-- No altera vigencias, folios, importes, estados ni tokens históricos.
-- ============================================================================
BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('public.side_license_requests') IS NULL
     OR to_regclass('public.side_organization_subscriptions') IS NULL
     OR to_regclass('public.side_license_tiers') IS NULL
     OR to_regclass('public.side_license_tier_prices') IS NULL
     OR to_regclass('public.side_license_plans') IS NULL
     OR to_regclass('public.side_license_events') IS NULL
     OR to_regclass('public.side_activation_tokens') IS NULL
     OR to_regclass('public.app_users') IS NULL
     OR to_regclass('public.organizations') IS NULL
     OR to_regclass('public.organization_memberships') IS NULL
     OR to_regprocedure('public.side_24_is_owner_super_admin()') IS NULL
     OR to_regprocedure('public.side_current_user_id()') IS NULL
     OR to_regprocedure('public.side_23_issue_activation_token(uuid)') IS NULL THEN
    RAISE EXCEPTION 'SIDE 3.1.1 requiere SIDE 3.1.0 y las funciones de licencias de SIDE. No se aplicó ningún cambio.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='side_license_requests' AND column_name='tier_code'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='side_organization_subscriptions' AND column_name='tier_code'
  ) THEN
    RAISE EXCEPTION 'No se encontraron las columnas tier_code de SIDE 3.1.0. Ejecuta primero la migración de niveles empresariales.';
  END IF;
END;
$preflight$;

-- La modalidad es independiente del tamaño empresarial y del estado.
-- Las licencias antiguas se conservan como comerciales por compatibilidad;
-- las dos emisiones de prueba conocidas se clasifican explícitamente abajo.
ALTER TABLE public.side_license_requests
  ADD COLUMN IF NOT EXISTS license_mode text NOT NULL DEFAULT 'commercial';
ALTER TABLE public.side_organization_subscriptions
  ADD COLUMN IF NOT EXISTS license_mode text NOT NULL DEFAULT 'commercial';

DO $constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.side_license_requests'::regclass
      AND conname='side_license_requests_license_mode_check'
  ) THEN
    ALTER TABLE public.side_license_requests
      ADD CONSTRAINT side_license_requests_license_mode_check
      CHECK (license_mode IN ('trial','commercial')) NOT VALID;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.side_organization_subscriptions'::regclass
      AND conname='side_org_subscriptions_license_mode_check'
  ) THEN
    ALTER TABLE public.side_organization_subscriptions
      ADD CONSTRAINT side_org_subscriptions_license_mode_check
      CHECK (license_mode IN ('trial','commercial')) NOT VALID;
  END IF;
END;
$constraints$;

ALTER TABLE public.side_license_requests
  VALIDATE CONSTRAINT side_license_requests_license_mode_check;
ALTER TABLE public.side_organization_subscriptions
  VALIDATE CONSTRAINT side_org_subscriptions_license_mode_check;

COMMENT ON COLUMN public.side_license_requests.license_mode IS
  'Modalidad de la licencia: trial (prueba) o commercial (comercial). No representa el estado de pago.';
COMMENT ON COLUMN public.side_organization_subscriptions.license_mode IS
  'Modalidad heredada de la solicitud: trial (prueba) o commercial (comercial). No representa el estado de vigencia.';

CREATE INDEX IF NOT EXISTS idx_side_license_requests_mode_created
  ON public.side_license_requests(license_mode,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_side_org_subscriptions_mode_status
  ON public.side_organization_subscriptions(license_mode,status,period_end);

DO $trial_precheck$
DECLARE
  v_request_count integer;
  v_org_count integer;
  v_subscription_count integer;
BEGIN
  SELECT count(*)::integer, count(DISTINCT organization_id)::integer
    INTO v_request_count, v_org_count
  FROM public.side_license_requests
  WHERE id IN (
    'ea19c009-26b8-401c-99e8-6b48ad123c64'::uuid,
    '536bea10-56bf-4479-b75a-a697cb9f11aa'::uuid
  ) AND folio LIKE 'SIDE-GRANT-%';

  SELECT count(DISTINCT s.request_id)::integer
    INTO v_subscription_count
  FROM public.side_organization_subscriptions s
  JOIN public.side_license_requests r ON r.id=s.request_id
  WHERE r.id IN (
    'ea19c009-26b8-401c-99e8-6b48ad123c64'::uuid,
    '536bea10-56bf-4479-b75a-a697cb9f11aa'::uuid
  ) AND r.folio LIKE 'SIDE-GRANT-%';

  IF v_request_count <> 2 OR v_org_count <> 1 OR v_subscription_count <> 2 THEN
    RAISE EXCEPTION 'No se identificaron exactamente las dos solicitudes SIDE-GRANT y sus suscripciones de prueba esperadas. No se modificó ninguna licencia.';
  END IF;
END;
$trial_precheck$;

-- Clasificación puntual de las dos licencias de prueba confirmadas por el
-- propietario. Se conservan tier_code NULL, importes, fechas, estados y folios.
UPDATE public.side_license_requests
SET license_mode='trial', tier_code=NULL
WHERE id IN (
  'ea19c009-26b8-401c-99e8-6b48ad123c64'::uuid,
  '536bea10-56bf-4479-b75a-a697cb9f11aa'::uuid
)
AND folio LIKE 'SIDE-GRANT-%';

UPDATE public.side_organization_subscriptions AS s
SET license_mode='trial', tier_code=NULL
WHERE s.request_id IN (
  'ea19c009-26b8-401c-99e8-6b48ad123c64'::uuid,
  '536bea10-56bf-4479-b75a-a697cb9f11aa'::uuid
)
AND EXISTS (
  SELECT 1 FROM public.side_license_requests r
  WHERE r.id=s.request_id
    AND r.folio LIKE 'SIDE-GRANT-%'
);

-- Una suscripción siempre hereda la modalidad y el tamaño de su solicitud.
CREATE OR REPLACE FUNCTION public.side_31_sync_subscription_tier()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public,pg_temp
AS $$
DECLARE
  v_request_tier text;
  v_request_mode text;
BEGIN
  SELECT r.tier_code, r.license_mode
    INTO v_request_tier, v_request_mode
  FROM public.side_license_requests r
  WHERE r.id=NEW.request_id;

  IF FOUND THEN
    NEW.tier_code := v_request_tier;
    NEW.license_mode := coalesce(v_request_mode,'commercial');
  ELSE
    NEW.license_mode := coalesce(NEW.license_mode,'commercial');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS side_31_subscription_tier_sync ON public.side_organization_subscriptions;
CREATE TRIGGER side_31_subscription_tier_sync
BEFORE INSERT ON public.side_organization_subscriptions
FOR EACH ROW EXECUTE FUNCTION public.side_31_sync_subscription_tier();

-- Emisión manual desde Super Admin. Las pruebas no generan cobros ni ventas.
-- Una prueba puede ser general (sin tamaño) o simular uno de los cuatro niveles.
-- Una emisión comercial de cortesía requiere un nivel empresarial explícito.
CREATE OR REPLACE FUNCTION public.side_31_create_superadmin_grant(
  p_organization_id uuid,
  p_plan_code text,
  p_recipient_email text,
  p_reason text,
  p_license_mode text,
  p_tier_code text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public,extensions,pg_temp
AS $$
DECLARE
  v_actor uuid;
  v_target_user uuid;
  v_target_auth uuid;
  v_target_email text;
  v_target_count integer;
  v_org_name text;
  v_plan public.side_license_plans%ROWTYPE;
  v_tier public.side_license_tiers%ROWTYPE;
  v_request_id uuid;
  v_folio text;
  v_reason text;
  v_email text := lower(trim(coalesce(p_recipient_email,'')));
  v_token_result jsonb;
  v_snapshot text;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.side_24_is_owner_super_admin(),false) THEN
    RAISE EXCEPTION 'Acceso denegado: solo el Super Admin propietario puede emitir licencias.';
  END IF;
  v_actor:=public.side_current_user_id();
  IF v_actor IS NULL THEN RAISE EXCEPTION 'No se pudo identificar al Super Admin.'; END IF;
  IF p_license_mode IS NULL OR p_license_mode NOT IN ('trial','commercial') THEN
    RAISE EXCEPTION 'Selecciona una modalidad válida: prueba o comercial.';
  END IF;
  IF p_license_mode='commercial' AND coalesce(trim(p_tier_code),'')='' THEN
    RAISE EXCEPTION 'Una licencia comercial requiere seleccionar un tamaño empresarial.';
  END IF;
  IF p_organization_id IS NULL THEN RAISE EXCEPTION 'Selecciona una organización.'; END IF;
  IF p_plan_code IS NULL OR trim(p_plan_code)='' THEN RAISE EXCEPTION 'Selecciona la duración de la licencia.'; END IF;
  v_reason:=trim(coalesce(p_reason,''));
  IF length(v_reason)<5 OR length(v_reason)>500 THEN
    RAISE EXCEPTION 'Escribe un motivo de entre 5 y 500 caracteres para auditar la emisión.';
  END IF;
  IF v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'Escribe un correo destinatario válido.';
  END IF;

  SELECT * INTO v_plan FROM public.side_license_plans
  WHERE plan_code=p_plan_code AND is_active=true AND price_amount>0;
  IF NOT FOUND THEN RAISE EXCEPTION 'La duración de licencia no existe, no está publicada o no tiene un precio base válido.'; END IF;

  IF nullif(trim(coalesce(p_tier_code,'')),'') IS NOT NULL THEN
    SELECT * INTO v_tier FROM public.side_license_tiers
    WHERE tier_code=p_tier_code AND is_active=true;
    IF NOT FOUND THEN RAISE EXCEPTION 'El tamaño empresarial seleccionado no está disponible.'; END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.side_license_tier_prices tp
      WHERE tp.tier_code=p_tier_code AND tp.plan_code=p_plan_code AND tp.is_active=true AND tp.price_amount>0
    ) THEN
      RAISE EXCEPTION 'La combinación de tamaño empresarial y duración no está publicada.';
    END IF;
  ELSE
    v_tier.tier_name:=NULL;
  END IF;

  SELECT o.name::text INTO v_org_name
  FROM public.organizations o WHERE o.id=p_organization_id;
  IF v_org_name IS NULL THEN RAISE EXCEPTION 'La organización seleccionada no existe.'; END IF;

  SELECT count(*)::integer INTO v_target_count
  FROM public.app_users u
  JOIN auth.users au ON au.id::text=u.external_user_id
  WHERE u.auth_provider='supabase'
    AND lower(trim(u.email))=v_email
    AND lower(trim(au.email))=v_email
    AND u.is_active=true
    AND au.email_confirmed_at IS NOT NULL;
  IF v_target_count=0 THEN
    RAISE EXCEPTION 'No se encontró un perfil SIDE activo, vinculado a Supabase y con correo confirmado para ese destinatario.';
  ELSIF v_target_count>1 THEN
    RAISE EXCEPTION 'Hay perfiles SIDE duplicados vinculados al correo destinatario. Corrige la identidad antes de emitir el token.';
  END IF;

  SELECT u.id,au.id,lower(trim(au.email))
  INTO v_target_user,v_target_auth,v_target_email
  FROM public.app_users u
  JOIN auth.users au ON au.id::text=u.external_user_id
  WHERE u.auth_provider='supabase'
    AND lower(trim(u.email))=v_email
    AND lower(trim(au.email))=v_email
    AND u.is_active=true
    AND au.email_confirmed_at IS NOT NULL;

  IF NOT EXISTS (
    SELECT 1 FROM public.organization_memberships om
    WHERE om.organization_id=p_organization_id
      AND om.user_id=v_target_user
      AND om.status='active'
      AND om.role IN ('owner','admin')
  ) THEN
    RAISE EXCEPTION 'La cuenta destinataria debe ser propietaria o administradora activa de la organización elegida.';
  END IF;

  v_folio:='SIDE-GRANT-'||to_char(now(),'YYYYMMDD')||'-'||upper(substr(encode(gen_random_bytes(5),'hex'),1,8));
  v_snapshot:=CASE WHEN p_license_mode='trial' THEN 'PRUEBA · ' ELSE 'COMERCIAL · ' END
    || coalesce(v_tier.tier_name||' · ','') || v_plan.plan_name;

  INSERT INTO public.side_license_requests(
    folio,organization_id,requested_by,requested_auth_uid,requester_email,
    plan_code,plan_name_snapshot,duration_months,amount_snapshot,currency_snapshot,
    status,assigned_to,assigned_role,reviewed_by,reviewed_at,review_note,payment_reference,
    tier_code,license_mode
  ) VALUES (
    v_folio,p_organization_id,v_target_user,v_target_auth,v_target_email,
    v_plan.plan_code,v_snapshot,v_plan.duration_months,0,v_plan.currency,
    'approved',v_actor,'super_admin',v_actor,now(),
    CASE WHEN p_license_mode='trial' THEN 'Licencia de prueba emitida por Super Admin: ' ELSE 'Licencia comercial de cortesía emitida por Super Admin: ' END||v_reason,
    'SUPER_ADMIN_GRANT',nullif(trim(coalesce(p_tier_code,'')),''),p_license_mode
  ) RETURNING id INTO v_request_id;

  INSERT INTO public.side_license_events(request_id,event_type,actor_user_id,details)
  VALUES(v_request_id,'license.manual_grant_created',v_actor,jsonb_build_object(
    'organization_name',v_org_name,
    'recipient_email',v_target_email,
    'plan_code',v_plan.plan_code,
    'license_mode',p_license_mode,
    'tier_code',nullif(trim(coalesce(p_tier_code,'')),''),
    'reason',v_reason,
    'amount',0,
    'counts_as_sale',false,
    'source','super_admin_dashboard',
    'identity_match','auth_provider+external_user_id',
    'recipient_membership','active_owner_or_admin'
  ));

  v_token_result:=public.side_23_issue_activation_token(v_request_id);
  RETURN v_token_result||jsonb_build_object(
    'issue_type','super_admin_manual',
    'organization_name',v_org_name,
    'plan_name',v_snapshot,
    'license_mode',p_license_mode,
    'tier_code',nullif(trim(coalesce(p_tier_code,'')),''),
    'tier_name',v_tier.tier_name,
    'reason',v_reason,
    'amount',0,
    'counts_as_sale',false
  );
END;
$$;

-- Compatibilidad con versiones anteriores: el RPC antiguo solo emitía
-- otorgamientos gratuitos desde Super Admin, por lo que se clasifican como
-- pruebas generales. El nuevo panel permite elegir modalidad y tamaño.
CREATE OR REPLACE FUNCTION public.side_24_create_activation_token(
  p_organization_id uuid,
  p_plan_code text,
  p_recipient_email text,
  p_reason text
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path=public,extensions,pg_temp
AS $$
  SELECT public.side_31_create_superadmin_grant(
    p_organization_id,p_plan_code,p_recipient_email,p_reason,'trial',NULL
  );
$$;

-- Resumen separado para que el panel no mezcle pruebas con licencias comerciales.
CREATE OR REPLACE FUNCTION public.side_31_license_mode_summary()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path=public,pg_temp
AS $$
BEGIN
  IF NOT coalesce(public.side_24_is_owner_super_admin(),false) THEN
    RAISE EXCEPTION 'Acceso denegado: solo el Super Admin propietario puede consultar el resumen de licencias.';
  END IF;
  RETURN jsonb_build_object(
    'commercial_active',(
      SELECT count(*) FROM public.side_organization_subscriptions s
      WHERE s.license_mode='commercial' AND s.status='active'
        AND s.period_start<=now() AND s.period_end>now()
    ),
    'trial_active',(
      SELECT count(*) FROM public.side_organization_subscriptions s
      WHERE s.license_mode='trial' AND s.status='active'
        AND s.period_start<=now() AND s.period_end>now()
    ),
    'commercial_scheduled',(
      SELECT count(*) FROM public.side_organization_subscriptions s
      WHERE s.license_mode='commercial' AND s.status='scheduled' AND s.period_start>now() AND s.period_end>now()
    ),
    'trial_scheduled',(
      SELECT count(*) FROM public.side_organization_subscriptions s
      WHERE s.license_mode='trial' AND s.status='scheduled' AND s.period_start>now() AND s.period_end>now()
    ),
    'commercial_requests',(
      SELECT count(*) FROM public.side_license_requests r WHERE r.license_mode='commercial'
    ),
    'trial_requests',(
      SELECT count(*) FROM public.side_license_requests r WHERE r.license_mode='trial'
    )
  );
END;
$$;

-- Exponer modalidad y nivel en el resultado de privilegios de la organización.
CREATE OR REPLACE FUNCTION public.side_31_get_license_entitlements(p_organization_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path=public,pg_temp
AS $$
DECLARE
  v_sub record;
  v_access jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.side_is_org_member(p_organization_id),false)
     AND NOT coalesce(public.side_23_current_platform_role() IN ('super_admin','admin'),false) THEN
    RAISE EXCEPTION 'No tienes acceso a esta organización.';
  END IF;
  v_access:=public.side_23_get_license_access(p_organization_id);
  SELECT s.id,s.plan_code,s.license_mode,s.tier_code,s.period_start,s.period_end,
         t.tier_name,t.features,t.limits
  INTO v_sub
  FROM public.side_organization_subscriptions s
  LEFT JOIN public.side_license_tiers t ON t.tier_code=s.tier_code
  WHERE s.organization_id=p_organization_id
    AND s.status IN ('active','scheduled')
    AND s.period_start<=now() AND s.period_end>now()
  ORDER BY s.period_end DESC LIMIT 1;
  RETURN coalesce(v_access,'{}'::jsonb)||jsonb_build_object(
    'license_mode',v_sub.license_mode,
    'license_mode_label',CASE WHEN v_sub.license_mode='trial' THEN 'Prueba' ELSE 'Comercial' END,
    'tier_code',v_sub.tier_code,
    'tier_name',v_sub.tier_name,
    'plan_code',v_sub.plan_code,
    'features',coalesce(v_sub.features,'[]'::jsonb),
    'limits',coalesce(v_sub.limits,'{}'::jsonb),
    'period_start',v_sub.period_start,
    'period_end',v_sub.period_end
  );
END;
$$;

REVOKE ALL ON FUNCTION public.side_31_create_superadmin_grant(uuid,text,text,text,text,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_31_license_mode_summary() FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_31_sync_subscription_tier() FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_24_create_activation_token(uuid,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.side_31_create_superadmin_grant(uuid,text,text,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_31_license_mode_summary() TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_31_get_license_entitlements(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_24_create_activation_token(uuid,text,text,text) TO authenticated;

COMMIT;
