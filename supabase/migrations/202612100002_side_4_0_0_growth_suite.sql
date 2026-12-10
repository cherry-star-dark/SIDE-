-- SIDE 4.0.0 | Centro de crecimiento e inteligencia empresarial
-- Añade simulaciones aisladas, marketing, CRM, recursos, reglas, diagnósticos,
-- capacitación e informes de inteligencia con cuotas según licencia.
-- Requiere SIDE 3.1.0, 3.1.1, 3.1.2 y Suite Empresarial 3.0.0.
-- No altera solicitudes, pagos, tokens, fechas ni suscripciones históricas.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.organizations') IS NULL
     OR to_regclass('public.side_license_tiers') IS NULL
     OR to_regclass('public.side_organization_subscriptions') IS NULL
     OR to_regprocedure('public.side_is_org_member(uuid)') IS NULL
     OR to_regprocedure('public.side_300_can_edit(uuid)') IS NULL
     OR to_regprocedure('public.side_current_user_id()') IS NULL
     OR to_regprocedure('public.side_31_get_license_entitlements(uuid)') IS NULL THEN
    RAISE EXCEPTION 'SIDE 4.0.0 requiere las migraciones SIDE 3.0.0 y 3.1.0–3.1.2. No se aplicó ningún cambio.';
  END IF;
END $$;

ALTER TABLE public.side_license_tiers
  ADD COLUMN IF NOT EXISTS feature_matrix jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Cada nivel obtiene los ocho módulos; la diferencia está en profundidad y cuotas.
UPDATE public.side_license_tiers
SET feature_matrix = CASE tier_code
  WHEN 'small' THEN jsonb_build_object(
    'features', jsonb_build_object('simulations','basic','marketing','essential','crm','essential','resources','basic','automation','basic','diagnostics','basic','training','individual','intelligence','summary'),
    'limits', jsonb_build_object('simulations',1,'marketing',2,'crm',100,'resources',5,'automation',3,'diagnostics',1,'training',5,'intelligence',5)
  )
  WHEN 'medium' THEN jsonb_build_object(
    'features', jsonb_build_object('simulations','comparative','marketing','advanced','crm','follow_up','resources','planning','automation','expanded','diagnostics','departmental','training','teams','intelligence','extended'),
    'limits', jsonb_build_object('simulations',3,'marketing',10,'crm',1000,'resources',25,'automation',10,'diagnostics',5,'training',20,'intelligence',25)
  )
  WHEN 'large' THEN jsonb_build_object(
    'features', jsonb_build_object('simulations','multi_scenario','marketing','multichannel','crm','advanced_pipeline','resources','optimization','automation','advanced','diagnostics','integral','training','corporate','intelligence','executive'),
    'limits', jsonb_build_object('simulations',10,'marketing',50,'crm',10000,'resources',100,'automation',50,'diagnostics',20,'training',75,'intelligence',100)
  )
  WHEN 'multinational' THEN jsonb_build_object(
    'features', jsonb_build_object('simulations','corporate','marketing','multimarket','crm','multi_entity','resources','consolidated','automation','custom','diagnostics','multi_entity','training','global','intelligence','corporate'),
    'limits', jsonb_build_object('simulations',25,'marketing',250,'crm',100000,'resources',500,'automation',200,'diagnostics',120,'training',250,'intelligence',500)
  )
  ELSE feature_matrix
END,
updated_at = now()
WHERE tier_code IN ('small','medium','large','multinational');

-- Mantiene las descripciones comerciales y añade los nuevos beneficios sin borrar los existentes.
UPDATE public.side_license_tiers
SET description = CASE tier_code
  WHEN 'small' THEN 'Para negocios pequeños que quieren organizar sus operaciones, controlar recursos, atender clientes y probar decisiones con un entorno simulado.'
  WHEN 'medium' THEN 'Para empresas en expansión que coordinan departamentos, campañas, clientes, recursos y escenarios comparativos.'
  WHEN 'large' THEN 'Para organizaciones con procesos complejos que requieren análisis ejecutivo, control de campañas y simulaciones multiescenario.'
  WHEN 'multinational' THEN 'Para grupos empresariales que coordinan entidades y mercados, con capacidades consolidadas y condiciones corporativas personalizables.'
  ELSE description END,
features = (
  SELECT jsonb_agg(DISTINCT value)
  FROM jsonb_array_elements(features || jsonb_build_array(
    'Entornos simulados aislados',
    'Centro de marketing y campañas',
    'CRM y seguimiento de prospectos',
    'Gestión y planificación de recursos',
    'Reglas de automatización documentadas',
    'Diagnóstico y planes de mejora',
    'Centro de capacitación',
    'SIDE Intelligence con resúmenes basados en datos registrados'
  ) || CASE tier_code
    WHEN 'small' THEN jsonb_build_array('1 entorno simulado','2 campañas','100 contactos CRM','5 planes de recursos','3 reglas de automatización')
    WHEN 'medium' THEN jsonb_build_array('3 entornos simulados','10 campañas','1,000 contactos CRM','25 planes de recursos','10 reglas de automatización')
    WHEN 'large' THEN jsonb_build_array('10 entornos simulados','50 campañas','10,000 contactos CRM','100 planes de recursos','50 reglas de automatización')
    WHEN 'multinational' THEN jsonb_build_array('25 entornos simulados','250 campañas','100,000 contactos CRM','500 planes de recursos','200 reglas de automatización')
    ELSE '[]'::jsonb END) AS items(value)
),
updated_at = now()
WHERE tier_code IN ('small','medium','large','multinational');

CREATE TABLE IF NOT EXISTS public.side_400_workspace_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  record_type text NOT NULL CHECK (record_type IN (
    'simulation_environment','marketing_campaign','crm_contact','resource_plan',
    'automation_rule','business_diagnosis','training_item','business_insight'
  )),
  feature_key text NOT NULL CHECK (feature_key IN (
    'simulations','marketing','crm','resources','automation','diagnostics','training','intelligence'
  )),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 2 AND 180),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 5000),
  status text NOT NULL DEFAULT 'planned' CHECK (status IN ('draft','planned','active','in_progress','completed','paused','archived')),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload) = 'object'),
  is_simulation boolean NOT NULL DEFAULT false,
  simulation_environment_id uuid,
  created_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT side_400_org_id_unique UNIQUE (organization_id,id),
  CONSTRAINT side_400_simulation_consistency CHECK (
    (record_type='simulation_environment' AND is_simulation=true AND simulation_environment_id IS NULL)
    OR (record_type<>'simulation_environment' AND is_simulation=false AND simulation_environment_id IS NULL)
    OR (record_type<>'simulation_environment' AND is_simulation=true AND simulation_environment_id IS NOT NULL)
  ),
  CONSTRAINT side_400_environment_fk FOREIGN KEY (organization_id,simulation_environment_id)
    REFERENCES public.side_400_workspace_records(organization_id,id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS side_400_org_type_idx
  ON public.side_400_workspace_records(organization_id,record_type,status,created_at DESC);
CREATE INDEX IF NOT EXISTS side_400_org_feature_idx
  ON public.side_400_workspace_records(organization_id,feature_key,is_simulation,created_at DESC);
CREATE INDEX IF NOT EXISTS side_400_environment_idx
  ON public.side_400_workspace_records(organization_id,simulation_environment_id,created_at DESC)
  WHERE simulation_environment_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.side_40_has_feature(p_organization_id uuid,p_feature_key text)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=public,pg_temp AS $$
DECLARE v_matrix jsonb; v_tier text;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.side_is_org_member(p_organization_id),false) THEN
    RETURN false;
  END IF;
  IF p_feature_key NOT IN ('simulations','marketing','crm','resources','automation','diagnostics','training','intelligence') THEN
    RETURN false;
  END IF;
  SELECT coalesce(s.tier_code,'small'),t.feature_matrix
    INTO v_tier,v_matrix
  FROM public.side_organization_subscriptions s
  LEFT JOIN public.side_license_tiers t ON t.tier_code=coalesce(s.tier_code,'small')
  WHERE s.organization_id=p_organization_id
    AND s.status='active' AND s.period_start<=now() AND s.period_end>now()
  ORDER BY s.period_end DESC LIMIT 1;
  IF NOT FOUND THEN RETURN false; END IF;
  RETURN coalesce(v_matrix->'features'->>p_feature_key,'') <> '';
END;
$$;

CREATE OR REPLACE FUNCTION public.side_40_feature_limit(p_organization_id uuid,p_feature_key text)
RETURNS integer
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=public,pg_temp AS $$
DECLARE v_matrix jsonb; v_limit integer;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.side_is_org_member(p_organization_id),false) THEN
    RETURN 0;
  END IF;
  SELECT t.feature_matrix INTO v_matrix
  FROM public.side_organization_subscriptions s
  LEFT JOIN public.side_license_tiers t ON t.tier_code=coalesce(s.tier_code,'small')
  WHERE s.organization_id=p_organization_id
    AND s.status='active' AND s.period_start<=now() AND s.period_end>now()
  ORDER BY s.period_end DESC LIMIT 1;
  IF NOT FOUND THEN RETURN 0; END IF;
  v_limit := nullif(v_matrix->'limits'->>p_feature_key,'')::integer;
  RETURN coalesce(v_limit,0);
END;
$$;

CREATE OR REPLACE FUNCTION public.side_40_guard_workspace_record()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,pg_temp AS $$
DECLARE
  v_limit_key text;
  v_feature_limit integer;
  v_used bigint;
  v_check_quota boolean := false;
  v_environment public.side_400_workspace_records%ROWTYPE;
BEGIN
  IF TG_OP='UPDATE' THEN
    IF NEW.organization_id IS DISTINCT FROM OLD.organization_id THEN
      RAISE EXCEPTION 'Un registro no puede trasladarse a otra organización.';
    END IF;
    IF NEW.record_type IS DISTINCT FROM OLD.record_type
       OR NEW.feature_key IS DISTINCT FROM OLD.feature_key
       OR NEW.is_simulation IS DISTINCT FROM OLD.is_simulation
       OR NEW.simulation_environment_id IS DISTINCT FROM OLD.simulation_environment_id THEN
      RAISE EXCEPTION 'No se puede cambiar el tipo o el entorno de un registro después de guardarlo.';
    END IF;
  END IF;
  IF auth.uid() IS NULL OR NOT coalesce(public.side_is_org_member(NEW.organization_id),false) THEN
    RAISE EXCEPTION 'No perteneces a esta organización.';
  END IF;
  IF NOT coalesce(public.side_300_can_edit(NEW.organization_id),false) THEN
    RAISE EXCEPTION 'Tu rol no permite crear o modificar registros en este centro.';
  END IF;
  IF NOT public.side_40_has_feature(NEW.organization_id,NEW.feature_key) THEN
    RAISE EXCEPTION 'Tu licencia no tiene habilitado el módulo solicitado o no está vigente.';
  END IF;
  IF NEW.is_simulation AND NOT public.side_40_has_feature(NEW.organization_id,'simulations') THEN
    RAISE EXCEPTION 'Tu licencia no permite utilizar entornos simulados.';
  END IF;

  IF NEW.record_type='simulation_environment' THEN
    IF NEW.feature_key<>'simulations' OR NEW.is_simulation IS DISTINCT FROM true OR NEW.simulation_environment_id IS NOT NULL THEN
      RAISE EXCEPTION 'La configuración del entorno simulado no es válida.';
    END IF;
    v_limit_key := 'simulations';
  ELSE
    IF NEW.record_type='marketing_campaign' AND NEW.feature_key<>'marketing'
       OR NEW.record_type='crm_contact' AND NEW.feature_key<>'crm'
       OR NEW.record_type='resource_plan' AND NEW.feature_key<>'resources'
       OR NEW.record_type='automation_rule' AND NEW.feature_key<>'automation'
       OR NEW.record_type='business_diagnosis' AND NEW.feature_key<>'diagnostics'
       OR NEW.record_type='training_item' AND NEW.feature_key<>'training'
       OR NEW.record_type='business_insight' AND NEW.feature_key<>'intelligence' THEN
      RAISE EXCEPTION 'El tipo de registro no corresponde al módulo seleccionado.';
    END IF;
    IF NEW.is_simulation AND NEW.status<>'archived' THEN
      SELECT * INTO v_environment FROM public.side_400_workspace_records e
      WHERE e.id=NEW.simulation_environment_id AND e.organization_id=NEW.organization_id
        AND e.record_type='simulation_environment' AND e.is_simulation=true AND e.status<>'archived';
      IF NOT FOUND THEN RAISE EXCEPTION 'El entorno simulado no existe, está archivado o pertenece a otra empresa.'; END IF;
    ELSIF NEW.is_simulation AND NEW.simulation_environment_id IS NULL THEN
      RAISE EXCEPTION 'Selecciona un entorno simulado válido.';
    ELSIF NOT NEW.is_simulation AND NEW.simulation_environment_id IS NOT NULL THEN
      RAISE EXCEPTION 'Los registros reales no pueden apuntar a un entorno simulado.';
    END IF;
    v_limit_key := NEW.feature_key;
  END IF;

  v_feature_limit := public.side_40_feature_limit(NEW.organization_id,v_limit_key);
  IF v_feature_limit <= 0 THEN RAISE EXCEPTION 'No se pudo determinar la cuota de este módulo para la licencia vigente.'; END IF;

  IF TG_OP='INSERT' THEN
    v_check_quota := (NEW.status<>'archived');
  ELSE
    v_check_quota := (OLD.status='archived' AND NEW.status<>'archived');
  END IF;

  IF v_check_quota THEN
    -- Serializa las altas por organización y tipo para evitar superar cuotas con inserciones simultáneas.
    PERFORM pg_advisory_xact_lock(hashtext(NEW.organization_id::text),hashtext(NEW.record_type));
    SELECT count(*) INTO v_used
    FROM public.side_400_workspace_records r
    WHERE r.organization_id=NEW.organization_id
      AND r.feature_key=NEW.feature_key
      AND r.record_type=NEW.record_type
      AND r.status<>'archived';
    IF v_used >= v_feature_limit THEN
      RAISE EXCEPTION 'Se alcanzó el límite de % registros para este módulo en tu licencia. Actualiza tu plan o archiva registros que ya no utilices.',v_feature_limit;
    END IF;
  END IF;

  IF TG_OP='INSERT' THEN
    NEW.created_by := public.side_current_user_id();
  ELSE
    NEW.created_by := OLD.created_by;
    NEW.updated_by := public.side_current_user_id();
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS side_40_workspace_record_guard ON public.side_400_workspace_records;
CREATE TRIGGER side_40_workspace_record_guard
BEFORE INSERT OR UPDATE ON public.side_400_workspace_records
FOR EACH ROW EXECUTE FUNCTION public.side_40_guard_workspace_record();

ALTER TABLE public.side_400_workspace_records ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE ON public.side_400_workspace_records TO authenticated;
DROP POLICY IF EXISTS side_400_workspace_records_select ON public.side_400_workspace_records;
CREATE POLICY side_400_workspace_records_select ON public.side_400_workspace_records
FOR SELECT TO authenticated USING (public.side_is_org_member(organization_id));
DROP POLICY IF EXISTS side_400_workspace_records_insert ON public.side_400_workspace_records;
CREATE POLICY side_400_workspace_records_insert ON public.side_400_workspace_records
FOR INSERT TO authenticated WITH CHECK (
  public.side_is_org_member(organization_id)
  AND public.side_300_can_edit(organization_id)
  AND public.side_40_has_feature(organization_id,feature_key)
  AND (NOT is_simulation OR public.side_40_has_feature(organization_id,'simulations'))
);
DROP POLICY IF EXISTS side_400_workspace_records_update ON public.side_400_workspace_records;
CREATE POLICY side_400_workspace_records_update ON public.side_400_workspace_records
FOR UPDATE TO authenticated USING (
  public.side_is_org_member(organization_id) AND public.side_300_can_edit(organization_id)
) WITH CHECK (
  public.side_is_org_member(organization_id) AND public.side_300_can_edit(organization_id)
  AND public.side_40_has_feature(organization_id,feature_key)
  AND (NOT is_simulation OR public.side_40_has_feature(organization_id,'simulations'))
);

-- Entitlements devuelven la matriz de nivel para que la interfaz pueda mostrar
-- cuotas y privilegios; la protección efectiva permanece en RLS y en el trigger.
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
  SELECT s.id,s.plan_code,s.tier_code,s.period_start,s.period_end,t.tier_name,t.features,t.limits,t.feature_matrix
  INTO v_sub
  FROM public.side_organization_subscriptions s
  LEFT JOIN public.side_license_tiers t ON t.tier_code=coalesce(s.tier_code,'small')
  WHERE s.organization_id=p_organization_id AND s.status IN ('active','scheduled')
    AND s.period_start<=now() AND s.period_end>now()
  ORDER BY s.period_end DESC LIMIT 1;
  RETURN coalesce(v_access,'{}'::jsonb)||jsonb_build_object(
    'tier_code',coalesce(v_sub.tier_code,'small'),'tier_name',coalesce(v_sub.tier_name,'Pequeña'),
    'plan_code',v_sub.plan_code,'features',coalesce(v_sub.features,'[]'::jsonb),
    'limits',coalesce(v_sub.limits,'{}'::jsonb),'feature_matrix',coalesce(v_sub.feature_matrix,'{}'::jsonb),
    'period_start',v_sub.period_start,'period_end',v_sub.period_end
  );
END;
$$;

REVOKE ALL ON FUNCTION public.side_40_has_feature(uuid,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_40_feature_limit(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.side_40_has_feature(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_40_feature_limit(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_31_get_license_entitlements(uuid) TO authenticated;

COMMIT;
