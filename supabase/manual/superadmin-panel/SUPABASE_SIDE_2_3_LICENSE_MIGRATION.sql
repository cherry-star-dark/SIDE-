-- ============================================================================
-- SIDE 2.3 | Licencias, comprobantes de transferencia y activación por token
-- No integra pasarelas de pago ni APIs bancarias. Los pagos se verifican
-- manualmente fuera de SIDE y el administrador revisa el comprobante.
-- Ejecutar después de las migraciones SIDE 2.0, 2.1 y 2.2.
-- ============================================================================
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;
-- En Supabase pgcrypto puede estar instalado en extensions o en public; las
-- funciones SECURITY DEFINER que lo utilizan incluyen ambos esquemas en search_path.

DO $$
BEGIN
  IF to_regclass('public.app_users') IS NULL OR to_regclass('public.organizations') IS NULL
     OR to_regprocedure('public.side_current_user_id()') IS NULL
     OR to_regprocedure('public.side_has_org_role(uuid,text[])') IS NULL THEN
    RAISE EXCEPTION 'SIDE 2.3 requiere las migraciones CORE y SIDE 2.0/2.1/2.2 aplicadas.';
  END IF;
END $$;

-- Administradores globales de la plataforma. Su acceso es perpetuo, separado
-- de las suscripciones de empresas. El rol super_admin no se asigna desde UI.
CREATE TABLE IF NOT EXISTS public.side_platform_admins (
  user_id uuid PRIMARY KEY REFERENCES public.app_users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('super_admin','admin')),
  permissions jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS side_platform_single_active_super_admin
  ON public.side_platform_admins ((role)) WHERE role = 'super_admin' AND is_active = true;

CREATE TABLE IF NOT EXISTS public.side_license_plans (
  plan_code text PRIMARY KEY CHECK (plan_code IN ('monthly','bimonthly','quarterly','semiannual','annual')),
  plan_name text NOT NULL,
  duration_months integer NOT NULL CHECK (duration_months IN (1,2,3,6,12)),
  price_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (price_amount >= 0),
  currency char(3) NOT NULL DEFAULT 'MXN' CHECK (currency ~ '^[A-Z]{3}$'),
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.side_license_plans(plan_code,plan_name,duration_months,price_amount,currency,is_active) VALUES
 ('monthly','Mensual',1,0,'MXN',false),
 ('bimonthly','Bimestral',2,0,'MXN',false),
 ('quarterly','Trimestral',3,0,'MXN',false),
 ('semiannual','Semestral',6,0,'MXN',false),
 ('annual','Anual',12,0,'MXN',false)
ON CONFLICT (plan_code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.side_payment_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  bank_name text NOT NULL DEFAULT '',
  account_holder text NOT NULL DEFAULT '',
  clabe text NOT NULL DEFAULT '',
  account_number text NOT NULL DEFAULT '',
  instructions text NOT NULL DEFAULT 'Realiza la transferencia desde tu banca y adjunta el comprobante en SIDE.',
  updated_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.side_payment_settings(id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.side_license_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  enforcement_enabled boolean NOT NULL DEFAULT false,
  token_validity_days integer NOT NULL DEFAULT 7 CHECK (token_validity_days = 7),
  super_admin_sla_hours integer NOT NULL DEFAULT 24 CHECK (super_admin_sla_hours = 24),
  max_replacements integer NOT NULL DEFAULT 3 CHECK (max_replacements = 3),
  updated_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.side_license_settings(id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.side_license_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  folio text NOT NULL UNIQUE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  requested_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  requested_auth_uid uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  requester_email text NOT NULL,
  plan_code text NOT NULL REFERENCES public.side_license_plans(plan_code),
  plan_name_snapshot text NOT NULL,
  duration_months integer NOT NULL CHECK (duration_months IN (1,2,3,6,12)),
  amount_snapshot numeric(14,2) NOT NULL CHECK (amount_snapshot >= 0),
  currency_snapshot char(3) NOT NULL,
  status text NOT NULL DEFAULT 'awaiting_payment'
    CHECK (status IN ('awaiting_payment','awaiting_super_admin','awaiting_admin','approved','rejected','token_pending_send','token_issued','replacement_pending','replacement_pending_admin','activated','cancelled')),
  payment_reference text,
  receipt_object_path text,
  receipt_submitted_at timestamptz,
  assigned_to uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  assigned_role text CHECK (assigned_role IN ('super_admin','admin')),
  super_admin_deadline timestamptz,
  escalated_at timestamptz,
  reviewed_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  review_note text,
  replacement_count integer NOT NULL DEFAULT 0 CHECK (replacement_count BETWEEN 0 AND 3),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_side_license_requests_org ON public.side_license_requests(organization_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_side_license_requests_queue ON public.side_license_requests(status,assigned_role,super_admin_deadline);
CREATE INDEX IF NOT EXISTS idx_side_license_requests_assignee ON public.side_license_requests(assigned_to,status);

CREATE TABLE IF NOT EXISTS public.side_activation_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.side_license_requests(id) ON DELETE RESTRICT,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  token_hint text NOT NULL CHECK (length(token_hint) = 6),
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created','sent','expired','redeemed','revoked')),
  replacement_number integer NOT NULL DEFAULT 0 CHECK (replacement_number BETWEEN 0 AND 3),
  issued_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  sent_at timestamptz,
  expires_at timestamptz,
  redeemed_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  redeemed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_side_activation_tokens_request ON public.side_activation_tokens(request_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_side_activation_tokens_expiry ON public.side_activation_tokens(status,expires_at);

CREATE TABLE IF NOT EXISTS public.side_organization_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  request_id uuid NOT NULL REFERENCES public.side_license_requests(id) ON DELETE RESTRICT,
  plan_code text NOT NULL REFERENCES public.side_license_plans(plan_code),
  status text NOT NULL CHECK (status IN ('active','scheduled','expired','cancelled')),
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL CHECK (period_end > period_start),
  created_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_side_org_subscriptions_period ON public.side_organization_subscriptions(organization_id,status,period_start,period_end);

CREATE TABLE IF NOT EXISTS public.side_license_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid REFERENCES public.side_license_requests(id) ON DELETE RESTRICT,
  token_id uuid REFERENCES public.side_activation_tokens(id) ON DELETE SET NULL,
  event_type text NOT NULL,
  actor_user_id uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_side_license_events_request ON public.side_license_events(request_id,created_at DESC);

-- Helpers de rol: nunca se basan en un correo o en una bandera editable desde el cliente.
CREATE OR REPLACE FUNCTION public.side_23_current_platform_role()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT p.role FROM public.side_platform_admins p
  WHERE p.user_id=public.side_current_user_id() AND p.is_active=true LIMIT 1;
$$;
CREATE OR REPLACE FUNCTION public.side_23_is_platform_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT EXISTS(SELECT 1 FROM public.side_platform_admins p WHERE p.user_id=public.side_current_user_id() AND p.is_active=true);
$$;
CREATE OR REPLACE FUNCTION public.side_23_is_super_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT EXISTS(SELECT 1 FROM public.side_platform_admins p WHERE p.user_id=public.side_current_user_id() AND p.role='super_admin' AND p.is_active=true);
$$;
CREATE OR REPLACE FUNCTION public.side_23_admin_has_permission(p_permission text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT EXISTS(SELECT 1 FROM public.side_platform_admins p WHERE p.user_id=public.side_current_user_id() AND p.role='admin' AND p.is_active=true AND coalesce((p.permissions->>p_permission)::boolean,false)=true);
$$;

ALTER TABLE public.side_platform_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_license_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_payment_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_license_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_license_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_activation_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_organization_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_license_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS side_platform_admins_super_select ON public.side_platform_admins;
CREATE POLICY side_platform_admins_super_select ON public.side_platform_admins FOR SELECT TO authenticated USING (public.side_23_is_super_admin());
DROP POLICY IF EXISTS side_license_plans_select ON public.side_license_plans;
CREATE POLICY side_license_plans_select ON public.side_license_plans FOR SELECT TO authenticated USING (is_active OR public.side_23_is_super_admin());
DROP POLICY IF EXISTS side_payment_settings_select ON public.side_payment_settings;
CREATE POLICY side_payment_settings_select ON public.side_payment_settings FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS side_license_settings_super_select ON public.side_license_settings;
CREATE POLICY side_license_settings_super_select ON public.side_license_settings FOR SELECT TO authenticated USING (public.side_23_is_super_admin());
DROP POLICY IF EXISTS side_license_requests_select_own_or_assigned ON public.side_license_requests;
CREATE POLICY side_license_requests_select_own_or_assigned ON public.side_license_requests FOR SELECT TO authenticated USING (
  requested_by=public.side_current_user_id()
  OR public.side_23_is_super_admin()
  OR (assigned_to=public.side_current_user_id() AND assigned_role='admin' AND escalated_at IS NOT NULL
      AND (public.side_23_admin_has_permission('review_payments') OR public.side_23_admin_has_permission('issue_tokens')))
);
DROP POLICY IF EXISTS side_activation_tokens_select_admin_or_owner ON public.side_activation_tokens;
CREATE POLICY side_activation_tokens_select_admin_or_owner ON public.side_activation_tokens FOR SELECT TO authenticated USING (
  public.side_23_is_super_admin()
  OR EXISTS(SELECT 1 FROM public.side_license_requests r WHERE r.id=request_id AND r.requested_by=public.side_current_user_id())
  OR EXISTS(SELECT 1 FROM public.side_license_requests r WHERE r.id=request_id AND r.assigned_to=public.side_current_user_id()
      AND r.assigned_role='admin' AND r.escalated_at IS NOT NULL AND public.side_23_admin_has_permission('issue_tokens'))
);
DROP POLICY IF EXISTS side_org_subscriptions_select_member ON public.side_organization_subscriptions;
CREATE POLICY side_org_subscriptions_select_member ON public.side_organization_subscriptions FOR SELECT TO authenticated USING (
  public.side_is_org_member(organization_id) OR public.side_23_is_super_admin()
);
DROP POLICY IF EXISTS side_license_events_select_owner_or_admin ON public.side_license_events;
CREATE POLICY side_license_events_select_owner_or_admin ON public.side_license_events FOR SELECT TO authenticated USING (
  public.side_23_is_super_admin()
  OR EXISTS(SELECT 1 FROM public.side_license_requests r WHERE r.id=request_id AND r.requested_by=public.side_current_user_id())
  OR EXISTS(SELECT 1 FROM public.side_license_requests r WHERE r.id=request_id AND r.assigned_to=public.side_current_user_id()
      AND r.assigned_role='admin' AND r.escalated_at IS NOT NULL AND (public.side_23_admin_has_permission('review_payments') OR public.side_23_admin_has_permission('issue_tokens')))
);

-- Storage privado. La estructura de objetos es auth.uid()/request_id/archivo.
-- El admin delegado no ve comprobantes antes de que el sistema le transfiera la solicitud.
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('side-license-receipts','side-license-receipts',false,10485760,ARRAY['application/pdf','image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO UPDATE SET public=false,file_size_limit=10485760,allowed_mime_types=EXCLUDED.allowed_mime_types;
DROP POLICY IF EXISTS side_license_receipts_upload_own_pending ON storage.objects;
CREATE POLICY side_license_receipts_upload_own_pending ON storage.objects FOR INSERT TO authenticated WITH CHECK (
  bucket_id='side-license-receipts'
  AND (storage.foldername(name))[1]=auth.uid()::text
  AND EXISTS(SELECT 1 FROM public.side_license_requests r WHERE r.id::text=(storage.foldername(name))[2] AND r.requested_auth_uid=auth.uid() AND r.status='awaiting_payment')
);
DROP POLICY IF EXISTS side_license_receipts_read_owner_admin ON storage.objects;
CREATE POLICY side_license_receipts_read_owner_admin ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id='side-license-receipts' AND (
    (storage.foldername(name))[1]=auth.uid()::text
    OR public.side_23_is_super_admin()
    OR EXISTS(SELECT 1 FROM public.side_license_requests r WHERE r.id::text=(storage.foldername(name))[2]
      AND r.assigned_to=public.side_current_user_id() AND r.assigned_role='admin' AND r.escalated_at IS NOT NULL
      AND (public.side_23_admin_has_permission('review_payments') OR public.side_23_admin_has_permission('issue_tokens')))
  )
);

-- Crear solicitud y asignar folio. No se mueve dinero ni se consulta un banco.
CREATE OR REPLACE FUNCTION public.side_23_create_license_request(p_organization_id uuid,p_plan_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions,pg_temp AS $$
DECLARE v_actor uuid; v_user_email text; v_plan public.side_license_plans%ROWTYPE; v_bank public.side_payment_settings%ROWTYPE; v_request public.side_license_requests%ROWTYPE;
BEGIN
  v_actor:=public.side_current_user_id();
  IF v_actor IS NULL OR NOT public.side_has_org_role(p_organization_id,ARRAY['owner','admin']::text[]) THEN RAISE EXCEPTION 'Solo el propietario o administrador de la empresa puede solicitar una licencia.'; END IF;
  SELECT * INTO v_plan FROM public.side_license_plans WHERE plan_code=p_plan_code AND is_active=true;
  IF NOT FOUND OR v_plan.price_amount<=0 THEN RAISE EXCEPTION 'Este plan todavía no está disponible para compra.'; END IF;
  SELECT * INTO v_bank FROM public.side_payment_settings WHERE id=1;
  IF v_bank.bank_name='' OR v_bank.account_holder='' OR v_bank.clabe='' THEN RAISE EXCEPTION 'El administrador todavía no ha configurado los datos bancarios.'; END IF;
  SELECT email INTO v_user_email FROM public.app_users WHERE id=v_actor;
  IF coalesce(v_user_email,'')='' THEN RAISE EXCEPTION 'La cuenta no tiene un correo asociado.'; END IF;
  INSERT INTO public.side_license_requests(
    folio,organization_id,requested_by,requested_auth_uid,requester_email,plan_code,plan_name_snapshot,duration_months,amount_snapshot,currency_snapshot
  ) VALUES (
    'SIDE-'||to_char(now(),'YYYYMM')||'-'||upper(substr(encode(gen_random_bytes(6),'hex'),1,10)),
    p_organization_id,v_actor,auth.uid(),v_user_email,v_plan.plan_code,v_plan.plan_name,v_plan.duration_months,v_plan.price_amount,v_plan.currency
  ) RETURNING * INTO v_request;
  INSERT INTO public.side_license_events(request_id,event_type,actor_user_id,details) VALUES(v_request.id,'request.created',v_actor,jsonb_build_object('folio',v_request.folio,'plan',v_plan.plan_code,'amount',v_plan.price_amount,'currency',v_plan.currency));
  RETURN jsonb_build_object('request_id',v_request.id,'folio',v_request.folio,'plan_name',v_plan.plan_name,'amount',v_plan.price_amount,'currency',v_plan.currency,
    'bank',jsonb_build_object('bank_name',v_bank.bank_name,'account_holder',v_bank.account_holder,'clabe',v_bank.clabe,'account_number',v_bank.account_number,'instructions',v_bank.instructions));
END; $$;

CREATE OR REPLACE FUNCTION public.side_23_submit_payment_receipt(p_request_id uuid,p_object_path text,p_payment_reference text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_actor uuid; v_request public.side_license_requests%ROWTYPE; v_super uuid;
BEGIN
  v_actor:=public.side_current_user_id();
  SELECT * INTO v_request FROM public.side_license_requests WHERE id=p_request_id FOR UPDATE;
  IF NOT FOUND OR v_request.requested_by<>v_actor OR v_request.requested_auth_uid<>auth.uid() THEN RAISE EXCEPTION 'La solicitud no pertenece a tu cuenta.'; END IF;
  IF v_request.status<>'awaiting_payment' THEN RAISE EXCEPTION 'La solicitud ya no está esperando un comprobante.'; END IF;
  IF p_object_path NOT LIKE auth.uid()::text||'/'||p_request_id::text||'/%' THEN RAISE EXCEPTION 'La ruta del comprobante no corresponde a tu solicitud.'; END IF;
  IF NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='side-license-receipts' AND name=p_object_path) THEN RAISE EXCEPTION 'No se encontró el comprobante cargado.'; END IF;
  SELECT user_id INTO v_super FROM public.side_platform_admins WHERE role='super_admin' AND is_active=true LIMIT 1;
  UPDATE public.side_license_requests SET status='awaiting_super_admin',receipt_object_path=p_object_path,receipt_submitted_at=now(),payment_reference=nullif(trim(coalesce(p_payment_reference,'')),''),assigned_to=v_super,assigned_role='super_admin',super_admin_deadline=now()+interval '24 hours',escalated_at=NULL,updated_at=now() WHERE id=p_request_id;
  INSERT INTO public.side_license_events(request_id,event_type,actor_user_id,details) VALUES(p_request_id,'payment.receipt_submitted',v_actor,jsonb_build_object('reference',p_payment_reference,'assigned_role','super_admin'));
END; $$;

CREATE OR REPLACE FUNCTION public.side_23_process_escalations()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_admin uuid; v_count integer:=0; r record;
BEGIN
  SELECT a.user_id INTO v_admin FROM public.side_platform_admins a
  WHERE a.role='admin' AND a.is_active=true AND coalesce((a.permissions->>'review_payments')::boolean,false)=true AND coalesce((a.permissions->>'issue_tokens')::boolean,false)=true
  ORDER BY a.created_at,a.user_id LIMIT 1;
  IF v_admin IS NULL THEN RETURN 0; END IF;
  FOR r IN SELECT id,status FROM public.side_license_requests
    WHERE assigned_role='super_admin' AND super_admin_deadline<=now() AND status IN ('awaiting_super_admin','replacement_pending')
    FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE public.side_license_requests SET assigned_to=v_admin,assigned_role='admin',escalated_at=now(),status=CASE WHEN r.status='replacement_pending' THEN 'replacement_pending_admin' ELSE 'awaiting_admin' END,updated_at=now() WHERE id=r.id;
    INSERT INTO public.side_license_events(request_id,event_type,details) VALUES(r.id,'request.escalated_to_admin',jsonb_build_object('admin_user_id',v_admin,'reason','super_admin_no_response_24h'));
    v_count:=v_count+1;
  END LOOP;
  RETURN v_count;
END; $$;

CREATE OR REPLACE FUNCTION public.side_23_list_license_requests()
RETURNS TABLE(request_id uuid,folio text,organization_id uuid,organization_name text,requester_email text,plan_code text,plan_name text,amount numeric,currency char(3),status text,receipt_object_path text,receipt_submitted_at timestamptz,assigned_to uuid,assigned_role text,super_admin_deadline timestamptz,escalated_at timestamptz,replacement_count integer,review_note text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_actor uuid; v_role text;
BEGIN
  v_actor:=public.side_current_user_id(); v_role:=public.side_23_current_platform_role();
  IF v_role IS NULL THEN RAISE EXCEPTION 'No tienes permisos de administración de licencias.'; END IF;
  PERFORM public.side_23_process_escalations();
  RETURN QUERY SELECT r.id,r.folio,r.organization_id,o.name,r.requester_email,r.plan_code,r.plan_name_snapshot,r.amount_snapshot,r.currency_snapshot,r.status,r.receipt_object_path,r.receipt_submitted_at,r.assigned_to,r.assigned_role,r.super_admin_deadline,r.escalated_at,r.replacement_count,r.review_note
  FROM public.side_license_requests r JOIN public.organizations o ON o.id=r.organization_id
  WHERE (v_role='super_admin') OR (v_role='admin' AND r.assigned_role='admin' AND r.assigned_to=v_actor)
  ORDER BY CASE WHEN r.status IN ('awaiting_super_admin','awaiting_admin','replacement_pending','replacement_pending_admin') THEN 0 ELSE 1 END,r.created_at DESC LIMIT 300;
END; $$;

CREATE OR REPLACE FUNCTION public.side_23_review_license_request(p_request_id uuid,p_decision text,p_note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_actor uuid; v_role text; v_request public.side_license_requests%ROWTYPE;
BEGIN
  v_actor:=public.side_current_user_id(); v_role:=public.side_23_current_platform_role();
  SELECT * INTO v_request FROM public.side_license_requests WHERE id=p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No existe la solicitud.'; END IF;
  IF v_role='admin' AND (NOT public.side_23_admin_has_permission('review_payments') OR NOT (v_request.assigned_role='admin' AND v_request.assigned_to=v_actor AND v_request.status='awaiting_admin' AND v_request.escalated_at IS NOT NULL)) THEN RAISE EXCEPTION 'El administrador solo puede revisar solicitudes transferidas y con permiso de revisión.'; END IF;
  IF v_role NOT IN ('admin','super_admin') THEN RAISE EXCEPTION 'No tienes permisos para revisar solicitudes.'; END IF;
  IF v_role='super_admin' AND v_request.status NOT IN ('awaiting_super_admin','awaiting_admin') THEN RAISE EXCEPTION 'La solicitud no está pendiente de revisión de pago.'; END IF;
  IF p_decision NOT IN ('approve','reject') THEN RAISE EXCEPTION 'Decisión no válida.'; END IF;
  UPDATE public.side_license_requests SET status=CASE WHEN p_decision='approve' THEN 'approved' ELSE 'rejected' END,reviewed_by=v_actor,reviewed_at=now(),review_note=nullif(trim(coalesce(p_note,'')),''),updated_at=now() WHERE id=p_request_id;
  INSERT INTO public.side_license_events(request_id,event_type,actor_user_id,details) VALUES(p_request_id,CASE WHEN p_decision='approve' THEN 'payment.approved' ELSE 'payment.rejected' END,v_actor,jsonb_build_object('note',p_note,'reviewer_role',v_role));
END; $$;

CREATE OR REPLACE FUNCTION public.side_23_issue_activation_token(p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions,pg_temp AS $$
DECLARE v_actor uuid; v_role text; v_request public.side_license_requests%ROWTYPE; v_raw text; v_token_id uuid; v_replacement integer;
BEGIN
  v_actor:=public.side_current_user_id(); v_role:=public.side_23_current_platform_role();
  SELECT * INTO v_request FROM public.side_license_requests WHERE id=p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No existe la solicitud.'; END IF;
  IF v_role='admin' AND (NOT public.side_23_admin_has_permission('issue_tokens') OR NOT (v_request.assigned_role='admin' AND v_request.assigned_to=v_actor AND v_request.escalated_at IS NOT NULL)) THEN RAISE EXCEPTION 'El administrador solo puede emitir tokens para solicitudes transferidas y con permiso de emisión.'; END IF;
  IF v_role NOT IN ('admin','super_admin') THEN RAISE EXCEPTION 'No tienes permisos para emitir tokens.'; END IF;
  IF v_request.status NOT IN ('approved','replacement_pending','replacement_pending_admin','token_pending_send') THEN RAISE EXCEPTION 'La solicitud debe estar aprobada o tener una sustitución autorizada.'; END IF;
  IF v_request.status='token_pending_send' AND NOT EXISTS(SELECT 1 FROM public.side_activation_tokens WHERE request_id=p_request_id AND status='created') THEN RAISE EXCEPTION 'No existe un token pendiente de envío que pueda recuperarse.'; END IF;
  IF EXISTS(SELECT 1 FROM public.side_activation_tokens WHERE request_id=p_request_id AND status='sent' AND expires_at>now()) THEN RAISE EXCEPTION 'Ya existe un token vigente para esta solicitud.'; END IF;
  SELECT id,replacement_number INTO v_token_id,v_replacement FROM public.side_activation_tokens WHERE request_id=p_request_id AND status='created' ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF v_token_id IS NULL THEN
    IF v_request.status IN ('replacement_pending','replacement_pending_admin') THEN
      IF v_request.replacement_count>=3 THEN RAISE EXCEPTION 'La solicitud agotó sus tres sustituciones permitidas.'; END IF;
      v_replacement:=v_request.replacement_count+1;
      UPDATE public.side_license_requests SET replacement_count=v_replacement,status='token_pending_send',updated_at=now() WHERE id=p_request_id;
    ELSE
      v_replacement:=0;
      UPDATE public.side_license_requests SET status='token_pending_send',updated_at=now() WHERE id=p_request_id;
    END IF;
  END IF;
  v_raw:=upper(encode(gen_random_bytes(24),'hex'));
  IF v_token_id IS NULL THEN
    INSERT INTO public.side_activation_tokens(request_id,organization_id,token_hash,token_hint,status,replacement_number,issued_by)
    VALUES(p_request_id,v_request.organization_id,encode(digest(v_raw,'sha256'),'hex'),right(v_raw,6),'created',v_replacement,v_actor) RETURNING id INTO v_token_id;
  ELSE
    UPDATE public.side_activation_tokens SET token_hash=encode(digest(v_raw,'sha256'),'hex'),token_hint=right(v_raw,6),issued_by=v_actor,created_at=now() WHERE id=v_token_id;
  END IF;
  INSERT INTO public.side_license_events(request_id,token_id,event_type,actor_user_id,details) VALUES(p_request_id,v_token_id,'token.created',v_actor,jsonb_build_object('replacement_number',v_replacement));
  RETURN jsonb_build_object('token_id',v_token_id,'activation_code',v_raw,'requester_email',v_request.requester_email,'folio',v_request.folio,'replacement_number',v_replacement);
END; $$;

CREATE OR REPLACE FUNCTION public.side_23_mark_activation_token_sent(p_token_id uuid)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_actor uuid; v_role text; v_token public.side_activation_tokens%ROWTYPE; v_request public.side_license_requests%ROWTYPE; v_expiry timestamptz;
BEGIN
  v_actor:=public.side_current_user_id(); v_role:=public.side_23_current_platform_role();
  SELECT * INTO v_token FROM public.side_activation_tokens WHERE id=p_token_id FOR UPDATE;
  IF NOT FOUND OR v_token.status<>'created' THEN RAISE EXCEPTION 'El token no existe o ya fue enviado.'; END IF;
  SELECT * INTO v_request FROM public.side_license_requests WHERE id=v_token.request_id;
  IF v_role='admin' AND (NOT public.side_23_admin_has_permission('issue_tokens') OR NOT (v_request.assigned_role='admin' AND v_request.assigned_to=v_actor AND v_request.escalated_at IS NOT NULL)) THEN RAISE EXCEPTION 'No puedes enviar tokens de una solicitud no transferida o sin permiso de emisión.'; END IF;
  IF v_role NOT IN ('admin','super_admin') THEN RAISE EXCEPTION 'No tienes permisos para enviar tokens.'; END IF;
  v_expiry:=now()+interval '7 days';
  UPDATE public.side_activation_tokens SET status='sent',sent_at=now(),expires_at=v_expiry WHERE id=p_token_id;
  UPDATE public.side_license_requests SET status='token_issued',updated_at=now() WHERE id=v_token.request_id;
  INSERT INTO public.side_license_events(request_id,token_id,event_type,actor_user_id,details) VALUES(v_request.id,p_token_id,'token.marked_sent',v_actor,jsonb_build_object('expires_at',v_expiry,'delivery','manual_email'));
  RETURN v_expiry;
END; $$;

CREATE OR REPLACE FUNCTION public.side_23_request_token_replacement(p_request_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_actor uuid; v_request public.side_license_requests%ROWTYPE; v_token public.side_activation_tokens%ROWTYPE; v_super uuid;
BEGIN
  v_actor:=public.side_current_user_id();
  SELECT * INTO v_request FROM public.side_license_requests WHERE id=p_request_id FOR UPDATE;
  IF NOT FOUND OR NOT public.side_has_org_role(v_request.organization_id,ARRAY['owner','admin']::text[]) THEN RAISE EXCEPTION 'No tienes permisos de propietario o administrador para esta empresa.'; END IF;
  IF v_request.status<>'token_issued' THEN RAISE EXCEPTION 'La solicitud no tiene un token enviado pendiente de activar.'; END IF;
  SELECT * INTO v_token FROM public.side_activation_tokens WHERE request_id=p_request_id ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND OR v_token.status NOT IN ('sent','expired') OR v_token.expires_at IS NULL OR v_token.expires_at>now() OR v_token.redeemed_at IS NOT NULL THEN RAISE EXCEPTION 'La sustitución solo está disponible cuando el token enviado ya caducó y no fue utilizado.'; END IF;
  IF v_request.replacement_count>=3 THEN RAISE EXCEPTION 'Ya utilizaste las tres sustituciones permitidas para esta compra.'; END IF;
  UPDATE public.side_activation_tokens SET status='expired' WHERE id=v_token.id;
  SELECT user_id INTO v_super FROM public.side_platform_admins WHERE role='super_admin' AND is_active=true LIMIT 1;
  UPDATE public.side_license_requests SET status='replacement_pending',assigned_to=v_super,assigned_role='super_admin',super_admin_deadline=now()+interval '24 hours',escalated_at=NULL,updated_at=now() WHERE id=p_request_id;
  INSERT INTO public.side_license_events(request_id,token_id,event_type,actor_user_id,details) VALUES(p_request_id,v_token.id,'token.replacement_requested',v_actor,jsonb_build_object('used_replacements',v_request.replacement_count,'maximum',3));
END; $$;

CREATE OR REPLACE FUNCTION public.side_23_redeem_activation_token(p_activation_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions,pg_temp AS $$
DECLARE v_actor uuid; v_token public.side_activation_tokens%ROWTYPE; v_request public.side_license_requests%ROWTYPE; v_base timestamptz; v_end timestamptz; v_subscription uuid;
BEGIN
  v_actor:=public.side_current_user_id();
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Inicia sesión para activar tu licencia.'; END IF;
  SELECT * INTO v_token FROM public.side_activation_tokens WHERE token_hash=encode(digest(upper(trim(coalesce(p_activation_code,''))),'sha256'),'hex') FOR UPDATE;
  IF NOT FOUND OR v_token.status<>'sent' THEN RAISE EXCEPTION 'El código no existe, no fue enviado o ya fue utilizado.'; END IF;
  IF v_token.expires_at<=now() THEN UPDATE public.side_activation_tokens SET status='expired' WHERE id=v_token.id; RAISE EXCEPTION 'El código caducó. Solicita una sustitución desde tu panel de licencias.'; END IF;
  SELECT * INTO v_request FROM public.side_license_requests WHERE id=v_token.request_id;
  IF v_request.requested_by<>v_actor OR NOT public.side_has_org_role(v_token.organization_id,ARRAY['owner','admin']::text[]) THEN RAISE EXCEPTION 'Este código no pertenece a tu cuenta o no tienes el rol requerido.'; END IF;
  SELECT max(period_end) INTO v_base FROM public.side_organization_subscriptions WHERE organization_id=v_token.organization_id AND status IN ('active','scheduled') AND period_end>now();
  v_base:=greatest(coalesce(v_base,now()),now());
  v_end:=v_base+make_interval(months=>v_request.duration_months);
  UPDATE public.side_activation_tokens SET status='redeemed',redeemed_by=v_actor,redeemed_at=now() WHERE id=v_token.id;
  INSERT INTO public.side_organization_subscriptions(organization_id,request_id,plan_code,status,period_start,period_end,created_by)
  VALUES(v_token.organization_id,v_request.id,v_request.plan_code,CASE WHEN v_base>now() THEN 'scheduled' ELSE 'active' END,v_base,v_end,v_actor) RETURNING id INTO v_subscription;
  UPDATE public.side_license_requests SET status='activated',updated_at=now() WHERE id=v_request.id;
  INSERT INTO public.side_license_events(request_id,token_id,event_type,actor_user_id,details) VALUES(v_request.id,v_token.id,'subscription.activated',v_actor,jsonb_build_object('subscription_id',v_subscription,'period_start',v_base,'period_end',v_end));
  RETURN jsonb_build_object('subscription_id',v_subscription,'period_start',v_base,'period_end',v_end,'plan_code',v_request.plan_code);
END; $$;

CREATE OR REPLACE FUNCTION public.side_23_expire_subscriptions()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_count integer;
BEGIN
  UPDATE public.side_organization_subscriptions SET status='expired'
  WHERE status IN ('active','scheduled') AND period_end<=now();
  GET DIAGNOSTICS v_count=ROW_COUNT;
  UPDATE public.side_activation_tokens SET status='expired' WHERE status='sent' AND expires_at<=now();
  RETURN v_count;
END; $$;

CREATE OR REPLACE FUNCTION public.side_23_get_license_access(p_organization_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_role text; v_enforced boolean; v_start timestamptz; v_end timestamptz; v_admin boolean; v_has boolean;
BEGIN
  v_role:=public.side_23_current_platform_role(); v_admin:=v_role IN ('super_admin','admin');
  SELECT enforcement_enabled INTO v_enforced FROM public.side_license_settings WHERE id=1;
  IF p_organization_id IS NOT NULL AND v_role IS DISTINCT FROM 'super_admin' AND NOT public.side_is_org_member(p_organization_id) THEN RAISE EXCEPTION 'No tienes acceso a esta organización.'; END IF;
  SELECT period_start,period_end INTO v_start,v_end FROM public.side_organization_subscriptions
  WHERE organization_id=p_organization_id AND status IN ('active','scheduled') AND period_start<=now() AND period_end>now()
  ORDER BY period_end DESC LIMIT 1;
  v_has:=coalesce(v_enforced,false)=false OR v_admin OR v_end IS NOT NULL;
  RETURN jsonb_build_object('platform_role',v_role,'is_platform_admin',v_admin,'enforcement_enabled',coalesce(v_enforced,false),'has_access',v_has,'period_start',v_start,'period_end',v_end);
END; $$;

CREATE OR REPLACE FUNCTION public.side_23_update_payment_settings(p_bank_name text,p_account_holder text,p_clabe text,p_account_number text,p_instructions text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_actor uuid;
BEGIN
  IF NOT public.side_23_is_super_admin() THEN RAISE EXCEPTION 'Solo el Super Admin puede modificar los datos bancarios.'; END IF;
  IF length(trim(p_bank_name)) NOT BETWEEN 2 AND 100 OR length(trim(p_account_holder)) NOT BETWEEN 2 AND 160 OR p_clabe !~ '^[0-9]{18}$' THEN RAISE EXCEPTION 'Banco, titular o CLABE no válidos. La CLABE debe contener 18 dígitos.'; END IF;
  v_actor:=public.side_current_user_id();
  UPDATE public.side_payment_settings SET bank_name=trim(p_bank_name),account_holder=trim(p_account_holder),clabe=p_clabe,account_number=coalesce(trim(p_account_number),''),instructions=coalesce(trim(p_instructions),''),updated_by=v_actor,updated_at=now() WHERE id=1;
END; $$;

CREATE OR REPLACE FUNCTION public.side_23_update_license_plan(p_plan_code text,p_price numeric,p_currency text,p_is_active boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF NOT public.side_23_is_super_admin() THEN RAISE EXCEPTION 'Solo el Super Admin puede configurar los planes.'; END IF;
  IF p_price<0 OR p_currency !~ '^[A-Z]{3}$' OR (p_is_active AND p_price<=0) THEN RAISE EXCEPTION 'El precio, moneda o estado del plan no son válidos.'; END IF;
  UPDATE public.side_license_plans SET price_amount=p_price,currency=p_currency,is_active=p_is_active,updated_at=now() WHERE plan_code=p_plan_code;
  IF NOT FOUND THEN RAISE EXCEPTION 'Plan no encontrado.'; END IF;
END; $$;

CREATE OR REPLACE FUNCTION public.side_23_set_license_enforcement(p_enabled boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF NOT public.side_23_is_super_admin() THEN RAISE EXCEPTION 'Solo el Super Admin puede activar o desactivar el control de licencias.'; END IF;
  UPDATE public.side_license_settings SET enforcement_enabled=p_enabled,updated_by=public.side_current_user_id(),updated_at=now() WHERE id=1;
  INSERT INTO public.side_license_events(request_id,event_type,actor_user_id,details)
  VALUES(NULL,'platform.license_enforcement_changed',public.side_current_user_id(),jsonb_build_object('enabled',p_enabled));
END; $$;

CREATE OR REPLACE FUNCTION public.side_23_upsert_platform_admin(p_email text,p_review_payments boolean,p_issue_tokens boolean,p_is_active boolean DEFAULT true)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_target uuid;
BEGIN
  IF NOT public.side_23_is_super_admin() THEN RAISE EXCEPTION 'Solo el Super Admin puede administrar usuarios de plataforma.'; END IF;
  SELECT id INTO v_target FROM public.app_users WHERE lower(email)=lower(trim(p_email)) AND is_active=true LIMIT 1;
  IF v_target IS NULL THEN RAISE EXCEPTION 'No se encontró una cuenta SIDE activa con ese correo.'; END IF;
  IF EXISTS(SELECT 1 FROM public.side_platform_admins WHERE user_id=v_target AND role='super_admin') THEN RAISE EXCEPTION 'El Super Admin propietario no puede modificarse desde esta pantalla.'; END IF;
  INSERT INTO public.side_platform_admins(user_id,role,permissions,is_active,created_by)
  VALUES(v_target,'admin',jsonb_build_object('review_payments',p_review_payments,'issue_tokens',p_issue_tokens,'manage_admins',false,'manage_payment_settings',false),p_is_active,public.side_current_user_id())
  ON CONFLICT(user_id) DO UPDATE SET role='admin',permissions=EXCLUDED.permissions,is_active=EXCLUDED.is_active,updated_at=now();
END; $$;

CREATE OR REPLACE FUNCTION public.side_23_list_platform_admins()
RETURNS TABLE(user_id uuid,email text,role text,permissions jsonb,is_active boolean,created_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF NOT public.side_23_is_super_admin() THEN RAISE EXCEPTION 'Solo el Super Admin puede consultar administradores.'; END IF;
  RETURN QUERY SELECT p.user_id,u.email,p.role,p.permissions,p.is_active,p.created_at FROM public.side_platform_admins p JOIN public.app_users u ON u.id=p.user_id ORDER BY p.role,p.created_at;
END; $$;

-- Grants: el cliente usa publishable key + sesión; las escrituras pasan por RPC.
REVOKE ALL ON public.side_platform_admins,public.side_license_plans,public.side_payment_settings,public.side_license_settings,public.side_license_requests,public.side_activation_tokens,public.side_organization_subscriptions,public.side_license_events FROM anon;
GRANT SELECT ON public.side_license_plans,public.side_payment_settings,public.side_license_requests,public.side_activation_tokens,public.side_organization_subscriptions,public.side_license_events TO authenticated;
GRANT SELECT ON public.side_platform_admins,public.side_license_settings TO authenticated;

REVOKE ALL ON FUNCTION public.side_23_current_platform_role() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_23_is_platform_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_23_is_super_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_23_admin_has_permission(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_23_expire_subscriptions() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_23_create_license_request(uuid,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_23_submit_payment_receipt(uuid,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_23_process_escalations() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_23_list_license_requests() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_23_review_license_request(uuid,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_23_issue_activation_token(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_23_mark_activation_token_sent(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_23_request_token_replacement(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_23_redeem_activation_token(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_23_get_license_access(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_23_update_payment_settings(text,text,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_23_update_license_plan(text,numeric,text,boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_23_set_license_enforcement(boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_23_upsert_platform_admin(text,boolean,boolean,boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_23_list_platform_admins() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.side_23_current_platform_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_23_is_platform_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_23_is_super_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_23_admin_has_permission(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_23_expire_subscriptions() TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_23_create_license_request(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_23_submit_payment_receipt(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_23_process_escalations() TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_23_list_license_requests() TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_23_review_license_request(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_23_issue_activation_token(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_23_mark_activation_token_sent(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_23_request_token_replacement(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_23_redeem_activation_token(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_23_get_license_access(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_23_update_payment_settings(text,text,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_23_update_license_plan(text,numeric,text,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_23_set_license_enforcement(boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_23_upsert_platform_admin(text,boolean,boolean,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_23_list_platform_admins() TO authenticated;

CREATE OR REPLACE FUNCTION public.side_23_run_maintenance()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_escalated integer; v_expired integer;
BEGIN
  v_escalated:=public.side_23_process_escalations();
  v_expired:=public.side_23_expire_subscriptions();
  RETURN v_escalated+v_expired;
END; $$;
REVOKE ALL ON FUNCTION public.side_23_run_maintenance() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.side_23_run_maintenance() TO authenticated;

-- Escalación automática: la interfaz también ejecuta el mismo procedimiento al
-- consultar la bandeja. Si pg_cron está habilitado, se agenda cada cinco minutos.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name='pg_cron') THEN
    BEGIN
      EXECUTE 'CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog';
      IF to_regclass('cron.job') IS NOT NULL THEN
        EXECUTE 'GRANT USAGE ON SCHEMA cron TO postgres';
        EXECUTE 'GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA cron TO postgres';
      END IF;
      IF to_regclass('cron.job') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname='side-23-escalate-license-requests') THEN
        PERFORM cron.schedule('side-23-escalate-license-requests','*/5 * * * *','select public.side_23_run_maintenance();');
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'pg_cron no quedó programado. Habilita pg_cron en Supabase Extensions; la bandeja también procesará vencimientos al consultarse. Detalle: %',SQLERRM;
    END;
  ELSE
    RAISE NOTICE 'pg_cron no está disponible. La bandeja procesará las transferencias de SLA al consultarse; habilita pg_cron para automatización continua.';
  END IF;
END $$;

COMMIT;

-- BOOTSTRAP MANUAL DEL SUPER ADMIN (ejecutar una sola vez desde SQL Editor):
-- 1) SELECT id,email FROM public.app_users WHERE lower(email)=lower('TU_CORREO');
-- 2) Copia el id resultante y ejecuta:
-- INSERT INTO public.side_platform_admins(user_id,role,permissions,is_active)
-- VALUES ('UUID_DE_TU_APP_USER','super_admin','{"all":true}',true)
-- ON CONFLICT(user_id) DO UPDATE SET role='super_admin',permissions='{"all":true}',is_active=true,updated_at=now();
-- No concedas role=super_admin a administradores delegados.
