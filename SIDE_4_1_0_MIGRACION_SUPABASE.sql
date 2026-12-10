-- SIDE 4.1.0 | Operación avanzada, automatización, auditoría, capacitación e integraciones
-- Requiere que SIDE 4.0.0 y las migraciones 3.0.0–3.1.2 ya estén aplicadas.
-- No modifica precios, periodos, folios, tokens ni suscripciones históricas.
-- El catálogo de integraciones no almacena claves, contraseñas ni tokens externos.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.side_400_workspace_records') IS NULL
     OR to_regclass('public.side_28_notifications') IS NULL
     OR to_regclass('public.organization_memberships') IS NULL
     OR to_regclass('public.app_users') IS NULL
     OR to_regprocedure('public.side_is_org_member(uuid)') IS NULL
     OR to_regprocedure('public.side_300_can_edit(uuid)') IS NULL
     OR to_regprocedure('public.side_current_user_id()') IS NULL
     OR to_regprocedure('public.side_23_current_platform_role()') IS NULL
     OR to_regprocedure('public.side_23_get_license_access(uuid)') IS NULL
     OR to_regprocedure('public.side_40_has_feature(uuid,text)') IS NULL THEN
    RAISE EXCEPTION 'SIDE 4.1.0 requiere SIDE 4.0.0 y las migraciones anteriores. No se aplicó ningún cambio.';
  END IF;
END $$;

-- 1) Capacidades avanzadas diferenciadas por nivel.
UPDATE public.side_license_tiers
SET feature_matrix = jsonb_set(
  coalesce(feature_matrix, '{}'::jsonb),
  '{capabilities}',
  CASE tier_code
    WHEN 'small' THEN jsonb_build_object(
      'marketing_roi', false, 'crm_quotes', false, 'crm_pipeline', false,
      'resource_optimization', false, 'automation_execution', false,
      'training_assessments', false, 'scenario_comparison', false,
      'audit_export', false, 'integration_catalog', true
    )
    WHEN 'medium' THEN jsonb_build_object(
      'marketing_roi', true, 'crm_quotes', true, 'crm_pipeline', true,
      'resource_optimization', false, 'automation_execution', true,
      'training_assessments', true, 'scenario_comparison', true,
      'audit_export', true, 'integration_catalog', true
    )
    WHEN 'large' THEN jsonb_build_object(
      'marketing_roi', true, 'crm_quotes', true, 'crm_pipeline', true,
      'resource_optimization', true, 'automation_execution', true,
      'training_assessments', true, 'scenario_comparison', true,
      'audit_export', true, 'integration_catalog', true
    )
    WHEN 'multinational' THEN jsonb_build_object(
      'marketing_roi', true, 'crm_quotes', true, 'crm_pipeline', true,
      'resource_optimization', true, 'automation_execution', true,
      'training_assessments', true, 'scenario_comparison', true,
      'audit_export', true, 'integration_catalog', true
    )
    ELSE coalesce(feature_matrix->'capabilities','{}'::jsonb)
  END,
  true
), updated_at = now()
WHERE tier_code IN ('small','medium','large','multinational');

-- 1.1) Expone la matriz completa al cliente para que el cambio de nivel se refleje en vivo.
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

CREATE OR REPLACE FUNCTION public.side_41_has_capability(p_organization_id uuid, p_capability text)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=public,pg_temp AS $$
DECLARE v_capabilities jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.side_is_org_member(p_organization_id),false) THEN
    RETURN false;
  END IF;
  IF p_capability NOT IN (
    'marketing_roi','crm_quotes','crm_pipeline','resource_optimization',
    'automation_execution','training_assessments','scenario_comparison',
    'audit_export','integration_catalog'
  ) THEN
    RETURN false;
  END IF;
  SELECT t.feature_matrix->'capabilities' INTO v_capabilities
  FROM public.side_organization_subscriptions s
  JOIN public.side_license_tiers t ON t.tier_code=coalesce(s.tier_code,'small')
  WHERE s.organization_id=p_organization_id
    AND s.status='active' AND s.period_start<=now() AND s.period_end>now()
  ORDER BY s.period_end DESC LIMIT 1;
  RETURN coalesce((v_capabilities->>p_capability)::boolean,false);
END;
$$;

-- 2) Bitácora inmutable de altas, modificaciones y archivados en el centro 4.0.
CREATE TABLE IF NOT EXISTS public.side_410_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  record_id uuid NOT NULL REFERENCES public.side_400_workspace_records(id) ON DELETE RESTRICT,
  action text NOT NULL CHECK (action IN ('created','updated','archived')),
  record_type text NOT NULL,
  record_title text NOT NULL,
  actor_user_id uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  change_summary text NOT NULL DEFAULT '',
  old_values jsonb,
  new_values jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS side_410_audit_org_date_idx
  ON public.side_410_audit_log(organization_id,created_at DESC);
CREATE INDEX IF NOT EXISTS side_410_audit_record_idx
  ON public.side_410_audit_log(organization_id,record_id,created_at DESC);

CREATE OR REPLACE FUNCTION public.side_41_audit_workspace_record()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,pg_temp AS $$
DECLARE v_action text; v_old jsonb; v_new jsonb; v_type text; v_title text; v_org uuid; v_id uuid;
BEGIN
  IF TG_OP='INSERT' THEN
    v_action:='created'; v_old:=NULL; v_new:=to_jsonb(NEW);
    v_type:=NEW.record_type; v_title:=NEW.title; v_org:=NEW.organization_id; v_id:=NEW.id;
  ELSE
    v_old:=to_jsonb(OLD); v_new:=to_jsonb(NEW);
    v_type:=NEW.record_type; v_title:=NEW.title; v_org:=NEW.organization_id; v_id:=NEW.id;
    v_action:=CASE WHEN OLD.status IS DISTINCT FROM 'archived' AND NEW.status='archived' THEN 'archived' ELSE 'updated' END;
    IF v_old->'payload'=v_new->'payload' AND OLD.status=NEW.status AND OLD.title=NEW.title AND OLD.description IS NOT DISTINCT FROM NEW.description THEN
      RETURN NEW;
    END IF;
  END IF;
  INSERT INTO public.side_410_audit_log(
    organization_id,record_id,action,record_type,record_title,actor_user_id,
    change_summary,old_values,new_values
  ) VALUES (
    v_org,v_id,v_action,v_type,v_title,public.side_current_user_id(),
    CASE v_action WHEN 'created' THEN 'Registro creado.' WHEN 'archived' THEN 'Registro archivado.' ELSE 'Registro modificado.' END,
    CASE WHEN v_old IS NULL THEN NULL ELSE jsonb_build_object('status',v_old->'status','payload',v_old->'payload','title',v_old->'title') END,
    jsonb_build_object('status',v_new->'status','payload',v_new->'payload','title',v_new->'title')
  );
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS side_410_workspace_audit ON public.side_400_workspace_records;
CREATE TRIGGER side_410_workspace_audit
AFTER INSERT OR UPDATE ON public.side_400_workspace_records
FOR EACH ROW EXECUTE FUNCTION public.side_41_audit_workspace_record();

ALTER TABLE public.side_410_audit_log ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.side_410_audit_log TO authenticated;
DROP POLICY IF EXISTS side_410_audit_select ON public.side_410_audit_log;
CREATE POLICY side_410_audit_select ON public.side_410_audit_log
FOR SELECT TO authenticated USING (
  public.side_is_org_member(organization_id)
  AND public.side_300_can_edit(organization_id)
  AND public.side_41_has_capability(organization_id,'audit_export')
);
REVOKE INSERT,UPDATE,DELETE ON public.side_410_audit_log FROM anon,authenticated;

-- 3) Catálogo de integraciones. Guarda únicamente metadatos no sensibles.
CREATE TABLE IF NOT EXISTS public.side_410_integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('google_workspace','microsoft_365','meta_ads','google_ads','accounting_api','smtp')),
  display_name text NOT NULL,
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','pending','disabled')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(organization_id,provider)
);
CREATE INDEX IF NOT EXISTS side_410_integrations_org_idx
  ON public.side_410_integrations(organization_id,updated_at DESC);
ALTER TABLE public.side_410_integrations ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE ON public.side_410_integrations TO authenticated;
DROP POLICY IF EXISTS side_410_integrations_select ON public.side_410_integrations;
CREATE POLICY side_410_integrations_select ON public.side_410_integrations
FOR SELECT TO authenticated USING (public.side_is_org_member(organization_id));
DROP POLICY IF EXISTS side_410_integrations_insert ON public.side_410_integrations;
CREATE POLICY side_410_integrations_insert ON public.side_410_integrations
FOR INSERT TO authenticated WITH CHECK (
  public.side_is_org_member(organization_id)
  AND public.side_300_can_edit(organization_id)
  AND public.side_41_has_capability(organization_id,'integration_catalog')
  AND created_by=public.side_current_user_id()
);
DROP POLICY IF EXISTS side_410_integrations_update ON public.side_410_integrations;
CREATE POLICY side_410_integrations_update ON public.side_410_integrations
FOR UPDATE TO authenticated USING (
  public.side_is_org_member(organization_id) AND public.side_300_can_edit(organization_id)
) WITH CHECK (
  public.side_is_org_member(organization_id) AND public.side_300_can_edit(organization_id)
  AND public.side_41_has_capability(organization_id,'integration_catalog')
);

CREATE OR REPLACE FUNCTION public.side_41_guard_integration()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,pg_temp AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.side_is_org_member(NEW.organization_id),false)
     OR NOT coalesce(public.side_300_can_edit(NEW.organization_id),false) THEN
    RAISE EXCEPTION 'No tienes permisos para administrar integraciones de esta organización.';
  END IF;
  IF NOT public.side_41_has_capability(NEW.organization_id,'integration_catalog') THEN
    RAISE EXCEPTION 'Tu licencia no incluye el catálogo de integraciones.';
  END IF;
  IF NEW.metadata ?| ARRAY['access_token','refresh_token','client_secret','password','api_key','secret'] THEN
    RAISE EXCEPTION 'No almacenes secretos o credenciales en el catálogo de integraciones. Configúralos mediante un servicio backend seguro.';
  END IF;
  NEW.updated_at:=now();
  IF TG_OP='INSERT' THEN NEW.created_by:=public.side_current_user_id(); END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS side_410_integration_guard ON public.side_410_integrations;
CREATE TRIGGER side_410_integration_guard BEFORE INSERT OR UPDATE ON public.side_410_integrations
FOR EACH ROW EXECUTE FUNCTION public.side_41_guard_integration();

-- 4) Resultados de evaluaciones de capacitación y certificados internos.
CREATE TABLE IF NOT EXISTS public.side_410_training_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  training_record_id uuid NOT NULL REFERENCES public.side_400_workspace_records(id) ON DELETE CASCADE,
  learner_user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
  score integer NOT NULL CHECK (score BETWEEN 0 AND 100),
  passed boolean NOT NULL DEFAULT false,
  certificate_code text,
  completed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS side_410_training_org_user_idx
  ON public.side_410_training_results(organization_id,learner_user_id,completed_at DESC);

-- La respuesta correcta se mantiene en una tabla protegida y no se expone al alumnado.
CREATE TABLE IF NOT EXISTS public.side_410_training_assessment_keys (
  training_record_id uuid PRIMARY KEY REFERENCES public.side_400_workspace_records(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  correct_option text NOT NULL CHECK (correct_option IN ('A','B','C','D')),
  passing_score integer NOT NULL DEFAULT 80 CHECK (passing_score BETWEEN 1 AND 100),
  created_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.side_410_training_assessment_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.side_410_training_assessment_keys FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.side_41_set_training_assessment_key(
  p_training_record_id uuid,
  p_correct_option text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,pg_temp AS $$
DECLARE v_training public.side_400_workspace_records%ROWTYPE; v_pass integer;
BEGIN
  SELECT * INTO v_training FROM public.side_400_workspace_records
  WHERE id=p_training_record_id AND record_type='training_item' AND feature_key='training' AND status<>'archived';
  IF NOT FOUND THEN RAISE EXCEPTION 'No se encontró el curso.'; END IF;
  IF auth.uid() IS NULL OR NOT public.side_is_org_member(v_training.organization_id)
     OR NOT public.side_300_can_edit(v_training.organization_id) THEN
    RAISE EXCEPTION 'No tienes permisos para configurar la evaluación.';
  END IF;
  IF NOT public.side_41_has_capability(v_training.organization_id,'training_assessments') THEN
    RAISE EXCEPTION 'Tu licencia no incluye evaluaciones de capacitación.';
  END IF;
  IF v_training.payload->'assessment' IS NULL THEN RAISE EXCEPTION 'El curso no contiene una evaluación.'; END IF;
  IF upper(trim(coalesce(p_correct_option,''))) NOT IN ('A','B','C','D') THEN RAISE EXCEPTION 'La respuesta correcta debe ser A, B, C o D.'; END IF;
  v_pass:=greatest(1,least(100,coalesce(nullif(v_training.payload->'assessment'->>'passing_score','')::integer,80)));
  INSERT INTO public.side_410_training_assessment_keys(training_record_id,organization_id,correct_option,passing_score,created_by)
  VALUES(v_training.id,v_training.organization_id,upper(trim(p_correct_option)),v_pass,public.side_current_user_id())
  ON CONFLICT(training_record_id) DO UPDATE SET correct_option=excluded.correct_option,passing_score=excluded.passing_score,created_by=excluded.created_by,updated_at=now();
END;
$$;
ALTER TABLE public.side_410_training_results ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.side_410_training_results TO authenticated;
DROP POLICY IF EXISTS side_410_training_results_select ON public.side_410_training_results;
CREATE POLICY side_410_training_results_select ON public.side_410_training_results
FOR SELECT TO authenticated USING (
  public.side_is_org_member(organization_id)
  AND (learner_user_id=public.side_current_user_id() OR public.side_300_can_edit(organization_id))
);
REVOKE INSERT,UPDATE,DELETE ON public.side_410_training_results FROM anon,authenticated;

CREATE OR REPLACE FUNCTION public.side_41_submit_training_assessment(
  p_training_record_id uuid,
  p_answer text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,pg_temp AS $$
DECLARE
  v_user uuid; v_training public.side_400_workspace_records%ROWTYPE;
  v_assessment jsonb; v_correct text; v_score integer; v_pass_score integer;
  v_passed boolean; v_certificate text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Debes iniciar sesión.'; END IF;
  v_user:=public.side_current_user_id();
  SELECT * INTO v_training FROM public.side_400_workspace_records
  WHERE id=p_training_record_id AND record_type='training_item' AND feature_key='training' AND status<>'archived';
  IF NOT FOUND THEN RAISE EXCEPTION 'No se encontró el curso o está archivado.'; END IF;
  IF NOT public.side_is_org_member(v_training.organization_id) THEN RAISE EXCEPTION 'No perteneces a esta organización.'; END IF;
  IF NOT public.side_41_has_capability(v_training.organization_id,'training_assessments') THEN
    RAISE EXCEPTION 'Tu licencia no incluye evaluaciones y certificados.';
  END IF;
  v_assessment:=v_training.payload->'assessment';
  IF v_assessment IS NULL OR coalesce(v_assessment->>'question','')='' THEN
    RAISE EXCEPTION 'Este curso no tiene evaluación configurada.';
  END IF;
  SELECT correct_option,passing_score INTO v_correct,v_pass_score
  FROM public.side_410_training_assessment_keys WHERE training_record_id=v_training.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'El curso no tiene una clave de evaluación configurada.'; END IF;
  v_score:=CASE WHEN upper(trim(coalesce(p_answer,'')))=v_correct THEN 100 ELSE 0 END;
  v_passed:=v_score>=v_pass_score;
  v_certificate:=CASE WHEN v_passed THEN 'SIDE-'||to_char(now(),'YYYYMMDD')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,10)) ELSE NULL END;
  INSERT INTO public.side_410_training_results(organization_id,training_record_id,learner_user_id,score,passed,certificate_code)
  VALUES(v_training.organization_id,v_training.id,v_user,v_score,v_passed,v_certificate);
  RETURN jsonb_build_object('score',v_score,'passed',v_passed,'certificate_code',v_certificate,'passing_score',v_pass_score);
END;
$$;

-- 5) Registro de ejecuciones para evitar notificaciones duplicadas.
CREATE TABLE IF NOT EXISTS public.side_410_automation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  rule_id uuid NOT NULL REFERENCES public.side_400_workspace_records(id) ON DELETE CASCADE,
  source_record_id uuid NOT NULL REFERENCES public.side_400_workspace_records(id) ON DELETE CASCADE,
  event_key text NOT NULL,
  message text NOT NULL,
  fired_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(rule_id,event_key)
);
CREATE INDEX IF NOT EXISTS side_410_automation_org_date_idx
  ON public.side_410_automation_runs(organization_id,fired_at DESC);
ALTER TABLE public.side_410_automation_runs ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.side_410_automation_runs TO authenticated;
DROP POLICY IF EXISTS side_410_automation_runs_select ON public.side_410_automation_runs;
CREATE POLICY side_410_automation_runs_select ON public.side_410_automation_runs
FOR SELECT TO authenticated USING (public.side_is_org_member(organization_id) AND public.side_300_can_edit(organization_id));
REVOKE INSERT,UPDATE,DELETE ON public.side_410_automation_runs FROM anon,authenticated;

-- 5) Motor de reglas compartido por la ejecución manual y el programador.
CREATE OR REPLACE FUNCTION public.side_41_execute_automation_rules_internal(p_organization_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,pg_temp AS $$
DECLARE
  v_rule record; v_source record; v_trigger text; v_threshold numeric;
  v_created integer:=0; v_evaluated integer:=0; v_event_key text; v_message text; v_inserted integer; v_frequency text; v_window text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.side_organization_subscriptions s
    JOIN public.side_license_tiers t ON t.tier_code=coalesce(s.tier_code,'small')
    WHERE s.organization_id=p_organization_id AND s.status='active'
      AND s.period_start<=now() AND s.period_end>now()
      AND coalesce((t.feature_matrix->'capabilities'->>'automation_execution')::boolean,false)
  ) THEN
    RETURN jsonb_build_object('rules_evaluated',0,'notifications_created',0,'skipped','license_without_automation');
  END IF;

  FOR v_rule IN
    SELECT id,title,payload FROM public.side_400_workspace_records
    WHERE organization_id=p_organization_id AND record_type='automation_rule'
      AND feature_key='automation' AND status='active' AND coalesce((payload->>'enabled')::boolean,false)
      AND NOT is_simulation
  LOOP
    v_evaluated:=v_evaluated+1;
    v_trigger:=coalesce(v_rule.payload->>'trigger_code','overdue_followup');
    v_threshold:=coalesce(nullif(v_rule.payload->>'threshold_pct','')::numeric,60);
    v_frequency:=coalesce(v_rule.payload->>'frequency','daily');
    v_window:=CASE v_frequency WHEN 'weekly' THEN date_trunc('week',current_date)::date::text WHEN 'monthly' THEN date_trunc('month',current_date)::date::text ELSE current_date::text END;
    FOR v_source IN
      SELECT r.id,r.title,r.record_type,r.payload
      FROM public.side_400_workspace_records r
      WHERE r.organization_id=p_organization_id AND r.status<>'archived' AND NOT r.is_simulation
        AND (
          (v_trigger='overdue_followup' AND r.record_type='crm_contact'
            AND coalesce(r.payload->>'next_followup','')<>''
            AND (r.payload->>'next_followup')::date<current_date
            AND coalesce(r.payload->>'stage','lead') NOT IN ('customer','inactive'))
          OR (v_trigger='campaign_over_budget' AND r.record_type='marketing_campaign'
            AND coalesce(nullif(r.payload->>'budget','')::numeric,0)>0
            AND coalesce(nullif(r.payload->>'actual_spend','')::numeric,0) >= coalesce(nullif(r.payload->>'budget','')::numeric,0)*(v_threshold/100))
          OR (v_trigger='campaign_ending' AND r.record_type='marketing_campaign'
            AND coalesce(r.payload->>'end_date','')<>''
            AND (r.payload->>'end_date')::date BETWEEN current_date AND current_date+7)
          OR (v_trigger='resource_underutilized' AND r.record_type='resource_plan'
            AND coalesce(nullif(r.payload->>'utilization_pct','')::numeric,100) < v_threshold)
        )
    LOOP
      v_event_key:=v_source.id::text||':'||v_frequency||':'||v_window;
      v_message:=CASE v_trigger
        WHEN 'overdue_followup' THEN 'Seguimiento comercial vencido: '||v_source.title
        WHEN 'campaign_over_budget' THEN 'Campaña en el umbral de presupuesto: '||v_source.title
        WHEN 'campaign_ending' THEN 'Campaña próxima a finalizar: '||v_source.title
        WHEN 'resource_underutilized' THEN 'Recurso con baja utilización: '||v_source.title
        ELSE 'Evento detectado: '||v_source.title END;
      INSERT INTO public.side_410_automation_runs(organization_id,rule_id,source_record_id,event_key,message)
      VALUES(p_organization_id,v_rule.id,v_source.id,v_event_key,v_message)
      ON CONFLICT(rule_id,event_key) DO NOTHING;
      GET DIAGNOSTICS v_inserted=ROW_COUNT;
      IF v_inserted>0 THEN
        INSERT INTO public.side_28_notifications(organization_id,recipient_user_id,category,title,body,action_section,entity_id)
        SELECT p_organization_id,om.user_id,'system','SIDE · Regla de automatización',v_message,'growth',v_source.id
        FROM public.organization_memberships om
        WHERE om.organization_id=p_organization_id AND om.status='active';
        v_created:=v_created+1;
      END IF;
    END LOOP;
  END LOOP;
  RETURN jsonb_build_object('rules_evaluated',v_evaluated,'notifications_created',v_created,'evaluated_at',now());
END;
$$;

CREATE OR REPLACE FUNCTION public.side_41_execute_automation_rules(p_organization_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,pg_temp AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.side_is_org_member(p_organization_id),false)
     OR NOT coalesce(public.side_300_can_edit(p_organization_id),false) THEN
    RAISE EXCEPTION 'No tienes permisos para ejecutar reglas en esta organización.';
  END IF;
  IF NOT public.side_41_has_capability(p_organization_id,'automation_execution') THEN
    RAISE EXCEPTION 'La ejecución de reglas está disponible desde la licencia Mediana.';
  END IF;
  RETURN public.side_41_execute_automation_rules_internal(p_organization_id);
END;
$$;

-- Ejecutor de servicio para Supabase Cron. No está disponible para clientes autenticados.
CREATE OR REPLACE FUNCTION public.side_41_run_automation_rules_scheduled()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,pg_temp AS $$
DECLARE v_org record; v_result jsonb; v_organizations integer:=0; v_notifications integer:=0;
BEGIN
  FOR v_org IN
    SELECT DISTINCT r.organization_id
    FROM public.side_400_workspace_records r
    JOIN public.side_organization_subscriptions s ON s.organization_id=r.organization_id
    JOIN public.side_license_tiers t ON t.tier_code=coalesce(s.tier_code,'small')
    WHERE r.record_type='automation_rule' AND r.status='active'
      AND coalesce((r.payload->>'enabled')::boolean,false) AND NOT r.is_simulation
      AND s.status='active' AND s.period_start<=now() AND s.period_end>now()
      AND coalesce((t.feature_matrix->'capabilities'->>'automation_execution')::boolean,false)
  LOOP
    v_result:=public.side_41_execute_automation_rules_internal(v_org.organization_id);
    v_organizations:=v_organizations+1;
    v_notifications:=v_notifications+coalesce((v_result->>'notifications_created')::integer,0);
  END LOOP;
  RETURN jsonb_build_object('organizations_evaluated',v_organizations,'notifications_created',v_notifications,'executed_at',now());
END;
$$;

-- Si pg_cron ya está habilitado en Supabase, programa una revisión cada 30 minutos.
-- Si no está habilitado, la ejecución manual desde SIDE sigue disponible.
DO $schedule$
DECLARE v_job_id bigint;
BEGIN
  IF to_regclass('cron.job') IS NOT NULL THEN
    FOR v_job_id IN SELECT jobid FROM cron.job WHERE jobname='side-41-automation-every-30m' LOOP
      PERFORM cron.unschedule(v_job_id);
    END LOOP;
    PERFORM cron.schedule('side-41-automation-every-30m','*/30 * * * *','select public.side_41_run_automation_rules_scheduled();');
    RAISE NOTICE 'SIDE 4.1.0: automatización programada cada 30 minutos mediante pg_cron.';
  ELSE
    RAISE NOTICE 'SIDE 4.1.0: pg_cron no está habilitado. Puedes habilitarlo en Supabase o ejecutar las reglas manualmente desde SIDE.';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'SIDE 4.1.0: no se pudo programar pg_cron (%). La ejecución manual permanece disponible.',SQLERRM;
END;
$schedule$;

-- 6) Validación de capacidades en servidor, además de la interfaz.
CREATE OR REPLACE FUNCTION public.side_41_guard_workspace_capabilities()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,pg_temp AS $$
BEGIN
  IF NEW.record_type='marketing_campaign'
     AND (coalesce(nullif(NEW.payload->>'actual_spend','')::numeric,0)>0
       OR coalesce(nullif(NEW.payload->>'attributed_revenue','')::numeric,0)>0)
     AND NOT public.side_41_has_capability(NEW.organization_id,'marketing_roi') THEN
    RAISE EXCEPTION 'El ROI y el seguimiento de inversión de marketing están disponibles desde la licencia Mediana.';
  END IF;
  IF NEW.record_type='crm_contact'
     AND (coalesce(nullif(NEW.payload->>'quote_amount','')::numeric,0)>0 OR coalesce(NEW.payload->>'quote_reference','')<>'')
     AND NOT public.side_41_has_capability(NEW.organization_id,'crm_quotes') THEN
    RAISE EXCEPTION 'Las cotizaciones CRM están disponibles desde la licencia Mediana.';
  END IF;
  IF NEW.record_type='resource_plan'
     AND coalesce(nullif(NEW.payload->>'utilization_pct','')::numeric,0)>0
     AND NOT public.side_41_has_capability(NEW.organization_id,'resource_optimization') THEN
    RAISE EXCEPTION 'La optimización avanzada de recursos está disponible desde la licencia Grande.';
  END IF;
  IF NEW.record_type='automation_rule' AND coalesce((NEW.payload->>'enabled')::boolean,false)
     AND NOT public.side_41_has_capability(NEW.organization_id,'automation_execution') THEN
    RAISE EXCEPTION 'La activación de reglas está disponible desde la licencia Mediana.';
  END IF;
  IF NEW.record_type='training_item' AND NEW.payload->'assessment' IS NOT NULL
     AND NOT public.side_41_has_capability(NEW.organization_id,'training_assessments') THEN
    RAISE EXCEPTION 'Las evaluaciones de capacitación están disponibles desde la licencia Mediana.';
  END IF;
  IF NEW.record_type='crm_contact'
     AND ((TG_OP='INSERT' AND coalesce(NEW.payload->>'stage','lead')<>'lead')
       OR (TG_OP='UPDATE' AND OLD.payload->>'stage' IS DISTINCT FROM NEW.payload->>'stage'))
     AND NOT public.side_41_has_capability(NEW.organization_id,'crm_pipeline') THEN
    RAISE EXCEPTION 'El pipeline CRM avanzado está disponible desde la licencia Mediana.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS side_410_workspace_capabilities ON public.side_400_workspace_records;
CREATE TRIGGER side_410_workspace_capabilities
BEFORE INSERT OR UPDATE ON public.side_400_workspace_records
FOR EACH ROW EXECUTE FUNCTION public.side_41_guard_workspace_capabilities();

REVOKE ALL ON FUNCTION public.side_41_has_capability(uuid,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_41_execute_automation_rules(uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_41_execute_automation_rules_internal(uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.side_41_run_automation_rules_scheduled() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.side_41_submit_training_assessment(uuid,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_41_set_training_assessment_key(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.side_41_has_capability(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_41_execute_automation_rules(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_41_run_automation_rules_scheduled() TO service_role;
GRANT EXECUTE ON FUNCTION public.side_41_submit_training_assessment(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_41_set_training_assessment_key(uuid,text) TO authenticated;

COMMIT;
