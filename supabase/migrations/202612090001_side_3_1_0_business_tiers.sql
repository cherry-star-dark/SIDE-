-- ============================================================================
-- SIDE 3.1.0 | Niveles empresariales y matriz comercial
-- Conserva los códigos de duración históricos (monthly, bimonthly, ...).
-- Añade una dimensión independiente de tamaño empresarial (small/medium/large/
-- multinational), sin reescribir solicitudes, tokens ni suscripciones anteriores.
-- Requiere SIDE 3.0.0 y las migraciones 2.8.3 / 2.9.0.
-- ============================================================================
BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('public.side_license_plans') IS NULL
     OR to_regclass('public.side_license_requests') IS NULL
     OR to_regclass('public.side_activation_tokens') IS NULL
     OR to_regclass('public.side_organization_subscriptions') IS NULL
     OR to_regclass('public.side_license_events') IS NULL
     OR to_regclass('public.side_payment_settings') IS NULL
     OR to_regclass('public.app_users') IS NULL
     OR to_regclass('public.organizations') IS NULL
     OR to_regclass('public.organization_memberships') IS NULL
     OR to_regclass('public.side_28_workspace_invites') IS NULL
     OR to_regclass('public.side_28_workspace_member_roles') IS NULL
     OR to_regclass('public.side_28_project_members') IS NULL
     OR to_regprocedure('public.side_current_user_id()') IS NULL
     OR to_regprocedure('public.side_has_org_role(uuid,text[])') IS NULL
     OR to_regprocedure('public.side_is_org_member(uuid)') IS NULL
     OR to_regprocedure('public.side_23_get_license_access(uuid)') IS NULL
     OR to_regprocedure('public.side_23_current_platform_role()') IS NULL
     OR to_regprocedure('public.side_24_is_owner_super_admin()') IS NULL
     OR to_regprocedure('public.side_28_create_workspace_invite(uuid,text,text)') IS NULL
     OR to_regprocedure('public.side_28_redeem_workspace_invite(text)') IS NULL THEN
    RAISE EXCEPTION 'SIDE 3.1.0 requiere SIDE 2.8.3, SIDE 2.9.0 y SIDE 3.0.0. No se aplicó ningún cambio.';
  END IF;
END;
$preflight$;

-- Catálogo permanente de cuatro tamaños empresariales.
CREATE TABLE IF NOT EXISTS public.side_license_tiers (
  tier_code text PRIMARY KEY CHECK (tier_code IN ('small','medium','large','multinational')),
  tier_name text NOT NULL,
  description text NOT NULL,
  features jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(features)='array'),
  limits jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(limits)='object'),
  display_order smallint NOT NULL DEFAULT 1,
  is_active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.side_license_tier_prices (
  tier_code text NOT NULL REFERENCES public.side_license_tiers(tier_code) ON UPDATE CASCADE ON DELETE RESTRICT,
  plan_code text NOT NULL REFERENCES public.side_license_plans(plan_code) ON UPDATE CASCADE ON DELETE RESTRICT,
  price_amount numeric(14,2) NOT NULL CHECK (price_amount > 0),
  currency char(3) NOT NULL DEFAULT 'MXN' CHECK (currency ~ '^[A-Z]{3}$'),
  is_active boolean NOT NULL DEFAULT true,
  updated_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tier_code,plan_code)
);

INSERT INTO public.side_license_tiers(tier_code,tier_name,description,features,limits,display_order,is_active)
VALUES
('small','Pequeña','Para negocios que necesitan organizar su operación y controlar sus recursos.',
 '["Gestión de empresa y departamentos","Calendario, tareas y notificaciones","Documentos y seguimiento operativo","Presupuestos y control financiero","Centro de licencias y respaldos"]'::jsonb,
 '{"collaborators":5,"departments":2,"projects":5,"branches":1,"storage_gb":5}'::jsonb,1,true),
('medium','Mediana','Para empresas con varios departamentos y equipos de trabajo.',
 '["Todo lo incluido en Pequeña","Capacidad ampliada de colaboración","Analítica e informes ampliados","Planeación y control entre áreas","Reportes operativos avanzados"]'::jsonb,
 '{"collaborators":20,"departments":5,"projects":25,"branches":5,"storage_gb":20}'::jsonb,2,true),
('large','Grande','Para organizaciones con equipos y procesos administrativos complejos.',
 '["Todo lo incluido en Mediana","Mayor capacidad de colaboración","Inteligencia estratégica y análisis avanzado","Control operativo y aprobaciones","Supervisión ejecutiva"]'::jsonb,
 '{"collaborators":75,"departments":15,"projects":100,"branches":20,"storage_gb":100}'::jsonb,3,true),
('multinational','Multinacional','Para grupos empresariales que requieren capacidades y condiciones contractuales personalizadas.',
 '["Todo lo incluido en Grande","Capacidad empresarial ampliada","Configuración corporativa personalizada","Acompañamiento de implementación","Condiciones de soporte bajo contrato"]'::jsonb,
 '{"collaborators":250,"departments":null,"projects":null,"branches":null,"storage_gb":200}'::jsonb,4,true)
ON CONFLICT (tier_code) DO NOTHING;

-- Los períodos existentes se conservan y se reutilizan para formar la matriz 4 x 5.
INSERT INTO public.side_license_tier_prices(tier_code,plan_code,price_amount,currency,is_active)
VALUES
('small','monthly',499,'MXN',true),('small','bimonthly',978.04,'MXN',true),('small','quarterly',1422.15,'MXN',true),('small','semiannual',2694.60,'MXN',true),('small','annual',4990,'MXN',true),
('medium','monthly',1499,'MXN',true),('medium','bimonthly',2938.04,'MXN',true),('medium','quarterly',4272.15,'MXN',true),('medium','semiannual',8094.60,'MXN',true),('medium','annual',14990,'MXN',true),
('large','monthly',3999,'MXN',true),('large','bimonthly',7838.04,'MXN',true),('large','quarterly',11397.15,'MXN',true),('large','semiannual',21594.60,'MXN',true),('large','annual',39990,'MXN',true),
('multinational','monthly',9999,'MXN',true),('multinational','bimonthly',19598.04,'MXN',true),('multinational','quarterly',28497.15,'MXN',true),('multinational','semiannual',53994.60,'MXN',true),('multinational','annual',99990,'MXN',true)
ON CONFLICT (tier_code,plan_code) DO NOTHING;

-- Mantiene los cinco periodos base activos para compatibilidad con el control
-- de vencimiento y clientes antiguos; sus importes espejo representan Pequeña.
UPDATE public.side_license_plans lp
SET price_amount=tp.price_amount,currency=tp.currency,updated_at=now()
FROM public.side_license_tier_prices tp
WHERE tp.tier_code='small' AND tp.plan_code=lp.plan_code AND tp.is_active=true;

-- Solicitudes y suscripciones nuevas guardan el nivel empresarial. Las filas
-- históricas permanecen NULL para identificarlas como licencias anteriores.
ALTER TABLE public.side_license_requests
  ADD COLUMN IF NOT EXISTS tier_code text REFERENCES public.side_license_tiers(tier_code) ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE public.side_organization_subscriptions
  ADD COLUMN IF NOT EXISTS tier_code text REFERENCES public.side_license_tiers(tier_code) ON UPDATE CASCADE ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_side_org_subscriptions_tier
  ON public.side_organization_subscriptions(organization_id,tier_code,status,period_end);
CREATE INDEX IF NOT EXISTS idx_side_license_requests_tier
  ON public.side_license_requests(tier_code,created_at DESC);

-- Catálogo consultable por usuarios autenticados; las modificaciones se hacen
-- exclusivamente mediante funciones SECURITY DEFINER del Super Admin.
ALTER TABLE public.side_license_tiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_license_tier_prices ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.side_license_tiers,public.side_license_tier_prices TO authenticated;
DROP POLICY IF EXISTS side_31_read_license_tiers ON public.side_license_tiers;
CREATE POLICY side_31_read_license_tiers ON public.side_license_tiers
  FOR SELECT TO authenticated USING (is_active = true OR public.side_24_is_owner_super_admin());
DROP POLICY IF EXISTS side_31_read_tier_prices ON public.side_license_tier_prices;
CREATE POLICY side_31_read_tier_prices ON public.side_license_tier_prices
  FOR SELECT TO authenticated USING (is_active = true OR public.side_24_is_owner_super_admin());

-- Solicitud comercial nueva: valida identidad, rol, plan, precio y datos de cobro
-- en el servidor. El importe queda congelado en el folio como snapshot histórico.
CREATE OR REPLACE FUNCTION public.side_31_create_license_request(
  p_organization_id uuid,
  p_plan_code text,
  p_tier_code text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_actor uuid;
  v_email text;
  v_plan public.side_license_plans%ROWTYPE;
  v_tier public.side_license_tiers%ROWTYPE;
  v_price public.side_license_tier_prices%ROWTYPE;
  v_bank public.side_payment_settings%ROWTYPE;
  v_request public.side_license_requests%ROWTYPE;
BEGIN
  v_actor := public.side_current_user_id();
  IF auth.uid() IS NULL OR v_actor IS NULL THEN
    RAISE EXCEPTION 'Inicia sesión con tu cuenta SIDE para solicitar una licencia.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.app_users u
    WHERE u.id=v_actor AND u.auth_provider='supabase'
      AND u.external_user_id=auth.uid()::text AND u.is_active=true
  ) THEN
    RAISE EXCEPTION 'La cuenta SIDE no está vinculada correctamente con la sesión actual.';
  END IF;
  IF public.side_has_org_role(p_organization_id,ARRAY['owner','admin']::text[]) IS NOT TRUE THEN
    RAISE EXCEPTION 'Solo el propietario o administrador activo puede solicitar una licencia.';
  END IF;
  SELECT * INTO v_plan FROM public.side_license_plans
  WHERE plan_code=p_plan_code AND is_active=true;
  IF NOT FOUND THEN RAISE EXCEPTION 'El período de pago no está disponible.'; END IF;
  SELECT * INTO v_tier FROM public.side_license_tiers
  WHERE tier_code=p_tier_code AND is_active=true;
  IF NOT FOUND THEN RAISE EXCEPTION 'El tamaño empresarial seleccionado no está disponible.'; END IF;
  SELECT * INTO v_price FROM public.side_license_tier_prices
  WHERE tier_code=p_tier_code AND plan_code=p_plan_code AND is_active=true AND price_amount>0;
  IF NOT FOUND THEN RAISE EXCEPTION 'El precio de esta combinación de licencia no está publicado.'; END IF;
  SELECT * INTO v_bank FROM public.side_payment_settings WHERE id=1;
  IF NOT FOUND OR length(trim(coalesce(v_bank.bank_name,'')))<2
     OR length(trim(coalesce(v_bank.account_holder,'')))<2
     OR coalesce(v_bank.clabe,'') !~ '^[0-9]{18}$' THEN
    RAISE EXCEPTION 'El Super Admin todavía no ha configurado banco, titular y CLABE de 18 dígitos.';
  END IF;
  SELECT lower(trim(au.email)) INTO v_email FROM auth.users au
  WHERE au.id=auth.uid() AND au.email IS NOT NULL;
  IF coalesce(v_email,'')='' THEN RAISE EXCEPTION 'La sesión actual no tiene un correo de Supabase válido.'; END IF;

  INSERT INTO public.side_license_requests(
    folio,organization_id,requested_by,requested_auth_uid,requester_email,
    plan_code,plan_name_snapshot,duration_months,amount_snapshot,currency_snapshot,tier_code
  ) VALUES (
    'SIDE-'||to_char(now(),'YYYYMM')||'-'||upper(substr(encode(gen_random_bytes(6),'hex'),1,10)),
    p_organization_id,v_actor,auth.uid(),v_email,
    v_plan.plan_code,v_tier.tier_name||' · '||v_plan.plan_name,
    v_plan.duration_months,v_price.price_amount,v_price.currency,p_tier_code
  ) RETURNING * INTO v_request;

  INSERT INTO public.side_license_events(request_id,event_type,actor_user_id,details)
  VALUES(v_request.id,'request.created',v_actor,
    jsonb_build_object('folio',v_request.folio,'tier_code',p_tier_code,'tier_name',v_tier.tier_name,
      'plan_code',p_plan_code,'amount',v_price.price_amount,'currency',v_price.currency,
      'requester_email_source','auth.users'));

  RETURN jsonb_build_object(
    'request_id',v_request.id,'folio',v_request.folio,
    'plan_name',v_tier.tier_name||' · '||v_plan.plan_name,
    'tier_code',p_tier_code,'tier_name',v_tier.tier_name,
    'amount',v_price.price_amount,'currency',v_price.currency,
    'duration_months',v_plan.duration_months,
    'bank',jsonb_build_object('bank_name',v_bank.bank_name,'account_holder',v_bank.account_holder,
      'clabe',v_bank.clabe,'account_number',v_bank.account_number,'instructions',v_bank.instructions)
  );
END;
$$;

-- Compatibilidad: clientes anteriores que solo conocen el período compran el
-- nivel Pequeña. No se elimina la función RPC antigua ni su firma.
CREATE OR REPLACE FUNCTION public.side_23_create_license_request(p_organization_id uuid,p_plan_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,extensions,pg_temp AS $$
BEGIN
  RETURN public.side_31_create_license_request(p_organization_id,p_plan_code,'small');
END;
$$;

-- Actualización de un precio de la matriz 4 x 5, solo Super Admin propietario.
CREATE OR REPLACE FUNCTION public.side_31_update_tier_price(
  p_tier_code text,p_plan_code text,p_price numeric,p_currency text,p_is_active boolean
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,pg_temp AS $$
DECLARE v_actor uuid;
BEGIN
  IF NOT public.side_24_is_owner_super_admin() THEN
    RAISE EXCEPTION 'Solo el Super Admin propietario puede administrar los precios por tamaño empresarial.';
  END IF;
  IF p_price IS NULL OR p_price<=0 OR p_price>999999999
     OR p_currency IS DISTINCT FROM 'MXN' OR p_is_active IS NULL THEN
    RAISE EXCEPTION 'Precio, moneda o estado no válidos.';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.side_license_tiers WHERE tier_code=p_tier_code)
     OR NOT EXISTS(SELECT 1 FROM public.side_license_plans WHERE plan_code=p_plan_code) THEN
    RAISE EXCEPTION 'No existe el nivel empresarial o período indicado.';
  END IF;
  v_actor:=public.side_current_user_id();
  INSERT INTO public.side_license_tier_prices(tier_code,plan_code,price_amount,currency,is_active,updated_by,updated_at)
  VALUES(p_tier_code,p_plan_code,p_price,p_currency,p_is_active,v_actor,now())
  ON CONFLICT(tier_code,plan_code) DO UPDATE SET
    price_amount=EXCLUDED.price_amount,currency=EXCLUDED.currency,
    is_active=EXCLUDED.is_active,updated_by=EXCLUDED.updated_by,updated_at=now();
  -- El importe Pequeña también alimenta el precio histórico del periodo.
  -- La disponibilidad global del periodo se conserva independiente de cada nivel.
  IF p_tier_code='small' THEN
    UPDATE public.side_license_plans
    SET price_amount=p_price,currency=p_currency,updated_at=now()
    WHERE plan_code=p_plan_code;
  END IF;
  INSERT INTO public.side_license_events(event_type,actor_user_id,details)
  VALUES('tier_price.updated',v_actor,jsonb_build_object('tier_code',p_tier_code,'plan_code',p_plan_code,
    'price',p_price,'currency',p_currency,'is_active',p_is_active));
END;
$$;

-- Devuelve capacidades del periodo vigente para clientes autenticados de la
-- organización. Es informativo; las cuotas se deben aplicar en cada operación.
CREATE OR REPLACE FUNCTION public.side_31_get_license_entitlements(p_organization_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=public,pg_temp AS $$
DECLARE v_sub record; v_access jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.side_is_org_member(p_organization_id),false)
     AND NOT coalesce(public.side_23_current_platform_role() IN ('super_admin','admin'),false) THEN
    RAISE EXCEPTION 'No tienes acceso a esta organización.';
  END IF;
  v_access:=public.side_23_get_license_access(p_organization_id);
  SELECT s.id,s.plan_code,s.tier_code,s.period_start,s.period_end,t.tier_name,t.features,t.limits
  INTO v_sub
  FROM public.side_organization_subscriptions s
  LEFT JOIN public.side_license_tiers t ON t.tier_code=s.tier_code
  WHERE s.organization_id=p_organization_id AND s.status IN ('active','scheduled')
    AND s.period_start<=now() AND s.period_end>now()
  ORDER BY s.period_end DESC LIMIT 1;
  RETURN coalesce(v_access,'{}'::jsonb)||jsonb_build_object(
    'tier_code',v_sub.tier_code,'tier_name',v_sub.tier_name,
    'plan_code',v_sub.plan_code,'features',coalesce(v_sub.features,'[]'::jsonb),
    'limits',coalesce(v_sub.limits,'{}'::jsonb),
    'period_start',v_sub.period_start,'period_end',v_sub.period_end
  );
END;
$$;

-- Propaga el nivel de la solicitud a la suscripción al canjear el token, sin
-- reemplazar ni modificar la función de activación existente.
CREATE OR REPLACE FUNCTION public.side_31_sync_subscription_tier()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF NEW.tier_code IS NULL THEN
    SELECT r.tier_code INTO NEW.tier_code
    FROM public.side_license_requests r WHERE r.id=NEW.request_id;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS side_31_subscription_tier_sync ON public.side_organization_subscriptions;
CREATE TRIGGER side_31_subscription_tier_sync
BEFORE INSERT ON public.side_organization_subscriptions
FOR EACH ROW EXECUTE FUNCTION public.side_31_sync_subscription_tier();

-- Capacidad real de colaboradores según el nivel contratado. Para suscripciones
-- históricas sin tier_code se conserva el límite anterior de side_license_plans.
CREATE OR REPLACE FUNCTION public.side_28_create_workspace_invite(p_organization_id uuid,p_invited_email text,p_invited_role text DEFAULT 'member')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,extensions,pg_temp AS $$
DECLARE
  v_actor uuid:=public.side_current_user_id();
  v_email text:=lower(trim(coalesce(p_invited_email,'')));
  v_limit integer; v_seats integer; v_code text; v_invite public.side_28_workspace_invites%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR v_actor IS NULL THEN RAISE EXCEPTION 'Inicia sesión para invitar colaboradores.'; END IF;
  IF NOT public.side_has_org_role(p_organization_id,ARRAY['owner','admin']::text[]) THEN RAISE EXCEPTION 'Solo el propietario o administrador puede invitar colaboradores.'; END IF;
  IF v_email='' OR position('@' IN v_email)<2 THEN RAISE EXCEPTION 'Escribe un correo electrónico válido.'; END IF;
  IF p_invited_role NOT IN ('member','viewer') THEN RAISE EXCEPTION 'El rol de invitación no es válido.'; END IF;
  IF v_email=lower(coalesce(auth.jwt()->>'email','')) THEN RAISE EXCEPTION 'No puedes invitar tu propio correo.'; END IF;
  IF EXISTS (SELECT 1 FROM public.organization_memberships om JOIN public.app_users u ON u.id=om.user_id
    LEFT JOIN public.side_28_workspace_member_roles wr ON wr.organization_id=om.organization_id AND wr.user_id=om.user_id
    WHERE om.organization_id=p_organization_id AND om.status='active' AND lower(u.email)=v_email) THEN
    RAISE EXCEPTION 'Ese correo ya pertenece a la organización.';
  END IF;
  SELECT coalesce((t.limits->>'collaborators')::integer,lp.collaborator_seat_limit)
  INTO v_limit
  FROM public.side_organization_subscriptions s
  JOIN public.side_license_plans lp ON lp.plan_code=s.plan_code
  LEFT JOIN public.side_license_tiers t ON t.tier_code=s.tier_code
  WHERE s.organization_id=p_organization_id AND s.status='active' AND s.period_start<=now() AND s.period_end>now()
  ORDER BY s.period_end DESC LIMIT 1 FOR UPDATE OF s;
  IF NOT FOUND THEN RAISE EXCEPTION 'La organización necesita una licencia activa para invitar colaboradores.'; END IF;
  IF v_limit IS NULL THEN RAISE EXCEPTION 'El límite de colaboradores de esta licencia todavía no está configurado.'; END IF;
  SELECT count(*) INTO v_seats FROM public.organization_memberships om
  WHERE om.organization_id=p_organization_id AND om.status='active';
  v_seats:=v_seats+(SELECT count(*) FROM public.side_28_workspace_invites i
    WHERE i.organization_id=p_organization_id AND i.status='created' AND i.expires_at>now());
  IF v_seats>=v_limit THEN RAISE EXCEPTION 'La licencia alcanzó su capacidad de % colaboradores. Actualiza el nivel empresarial para invitar a más personas.',v_limit; END IF;
  UPDATE public.side_28_workspace_invites SET status='expired',updated_at=now()
  WHERE organization_id=p_organization_id AND invited_email=v_email AND status='created' AND expires_at<=now();
  IF EXISTS(SELECT 1 FROM public.side_28_workspace_invites WHERE organization_id=p_organization_id AND invited_email=v_email AND status='created' AND expires_at>now()) THEN
    RAISE EXCEPTION 'Ya existe una invitación pendiente para ese correo.';
  END IF;
  v_code:=upper(encode(gen_random_bytes(16),'hex'));
  INSERT INTO public.side_28_workspace_invites(organization_id,invited_email,invited_role,token_hash,token_hint,status,invited_by,expires_at)
  VALUES(p_organization_id,v_email,p_invited_role,encode(digest(v_code,'sha256'),'hex'),right(v_code,6),'created',v_actor,now()+interval '7 days')
  RETURNING * INTO v_invite;
  RETURN jsonb_build_object('invite_id',v_invite.id,'activation_code',v_code,'invited_email',v_email,'expires_at',v_invite.expires_at,'seat_limit',v_limit,'seats_used',v_seats+1);
END;
$$;

CREATE OR REPLACE FUNCTION public.side_28_redeem_workspace_invite(p_activation_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,extensions,pg_temp AS $$
DECLARE
  v_user uuid:=public.side_current_user_id();
  v_email text:=lower(trim(coalesce(auth.jwt()->>'email','')));
  v_inv public.side_28_workspace_invites%ROWTYPE;
  v_limit integer; v_seats integer;
BEGIN
  IF auth.uid() IS NULL OR v_user IS NULL OR v_email='' THEN RAISE EXCEPTION 'Inicia sesión en SIDE con tu correo confirmado antes de aceptar la invitación.'; END IF;
  SELECT * INTO v_inv FROM public.side_28_workspace_invites
  WHERE token_hash=encode(digest(upper(trim(coalesce(p_activation_code,''))),'sha256'),'hex') FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'El código de invitación no existe.'; END IF;
  IF v_inv.status='redeemed' THEN
    IF v_inv.redeemed_by=v_user THEN RETURN jsonb_build_object('status','already_redeemed','organization_id',v_inv.organization_id); END IF;
    RAISE EXCEPTION 'Este código ya fue utilizado.';
  END IF;
  IF v_inv.status='revoked' THEN RAISE EXCEPTION 'La invitación fue revocada.'; END IF;
  IF v_inv.status='expired' OR v_inv.expires_at<=now() THEN
    UPDATE public.side_28_workspace_invites SET status='expired',updated_at=now() WHERE id=v_inv.id;
    RAISE EXCEPTION 'La invitación venció. Solicita un código nuevo.';
  END IF;
  IF v_email<>v_inv.invited_email THEN RAISE EXCEPTION 'Inicia sesión con el correo al que fue enviada la invitación: %.',v_inv.invited_email; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.organizations o WHERE o.id=v_inv.organization_id AND o.status='active') THEN RAISE EXCEPTION 'La organización está suspendida o no disponible.'; END IF;
  SELECT coalesce((t.limits->>'collaborators')::integer,lp.collaborator_seat_limit)
  INTO v_limit
  FROM public.side_organization_subscriptions s
  JOIN public.side_license_plans lp ON lp.plan_code=s.plan_code
  LEFT JOIN public.side_license_tiers t ON t.tier_code=s.tier_code
  WHERE s.organization_id=v_inv.organization_id AND s.status='active' AND s.period_start<=now() AND s.period_end>now()
  ORDER BY s.period_end DESC LIMIT 1 FOR UPDATE OF s;
  IF v_limit IS NULL THEN RAISE EXCEPTION 'La licencia ya no tiene capacidad de colaboradores configurada o activa.'; END IF;
  SELECT count(*) INTO v_seats FROM public.organization_memberships om WHERE om.organization_id=v_inv.organization_id AND om.status='active';
  IF NOT EXISTS(SELECT 1 FROM public.organization_memberships om WHERE om.organization_id=v_inv.organization_id AND om.user_id=v_user AND om.status='active') AND v_seats>=v_limit THEN
    RAISE EXCEPTION 'La capacidad de la licencia se ocupó antes de aceptar esta invitación. Contacta al propietario.';
  END IF;
  IF EXISTS(SELECT 1 FROM public.organization_memberships om WHERE om.organization_id=v_inv.organization_id AND om.user_id=v_user AND om.status<>'active') THEN
    RAISE EXCEPTION 'Tu membresía anterior está suspendida. Contacta al propietario.';
  END IF;
  INSERT INTO public.organization_memberships(organization_id,user_id,role,status,invited_by,joined_at)
  VALUES(v_inv.organization_id,v_user,'viewer','active',v_inv.invited_by,now())
  ON CONFLICT (organization_id,user_id) DO NOTHING;
  INSERT INTO public.side_28_workspace_member_roles(organization_id,user_id,workspace_role)
  VALUES(v_inv.organization_id,v_user,v_inv.invited_role)
  ON CONFLICT (organization_id,user_id) DO UPDATE SET workspace_role=EXCLUDED.workspace_role,updated_at=now();
  INSERT INTO public.side_28_project_members(organization_id,project_id,user_id,role)
  SELECT p.organization_id,p.id,v_user,CASE WHEN v_inv.invited_role='viewer' THEN 'viewer' ELSE 'member' END
  FROM public.side_28_projects p WHERE p.organization_id=v_inv.organization_id
  ON CONFLICT (organization_id,project_id,user_id) DO UPDATE SET role=EXCLUDED.role;
  UPDATE public.side_28_workspace_invites SET status='redeemed',redeemed_by=v_user,redeemed_at=now(),updated_at=now() WHERE id=v_inv.id;
  INSERT INTO public.side_28_notifications(organization_id,recipient_user_id,category,title,body,action_section,entity_id)
  VALUES(v_inv.organization_id,v_inv.invited_by,'invitation','Invitación aceptada',v_email||' se unió al espacio colaborativo.','collaboration',v_inv.id);
  RETURN jsonb_build_object('status','active','organization_id',v_inv.organization_id,'role',v_inv.invited_role,'seat_limit',v_limit);
END;
$$;

REVOKE ALL ON FUNCTION public.side_31_create_license_request(uuid,text,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_31_update_tier_price(text,text,numeric,text,boolean) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_31_get_license_entitlements(uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_31_sync_subscription_tier() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.side_31_create_license_request(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_31_update_tier_price(text,text,numeric,text,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_31_get_license_entitlements(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_23_create_license_request(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_28_create_workspace_invite(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_28_redeem_workspace_invite(text) TO authenticated;

COMMIT;
