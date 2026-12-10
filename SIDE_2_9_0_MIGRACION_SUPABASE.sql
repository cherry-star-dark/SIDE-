-- SIDE 2.9.0 | Planeación avanzada, Copiloto local, reportes e integraciones
-- Requiere SIDE CORE + 2.8.3 colaborativo + 2.8.4 control operativo.
-- Esta migración no modifica precios, licencias, tokens ni datos históricos.
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.organizations') IS NULL
     OR to_regclass('public.app_users') IS NULL
     OR to_regclass('public.organization_memberships') IS NULL
     OR to_regclass('public.side_28_projects') IS NULL
     OR to_regclass('public.side_28_tasks') IS NULL
     OR to_regclass('public.side_284_approval_requests') IS NULL
     OR to_regclass('public.side_284_documents') IS NULL
     OR to_regprocedure('public.side_current_user_id()') IS NULL
     OR to_regprocedure('public.side_is_org_member(uuid)') IS NULL
     OR to_regprocedure('public.side_28_is_workspace_editor(uuid)') IS NULL
     OR to_regprocedure('public.side_28_is_workspace_manager(uuid)') IS NULL THEN
    RAISE EXCEPTION 'SIDE 2.9.0 requiere CORE, SIDE 2.8.3 y SIDE 2.8.4. No se aplicó ningún cambio.';
  END IF;
END $$;

-- 1. Plantillas reutilizables de proyectos. Las plantillas globales son de solo lectura.
CREATE TABLE IF NOT EXISTS public.side_290_project_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'general',
  tasks jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_system boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(trim(name)) BETWEEN 2 AND 140),
  CHECK (length(description)<=2000),
  CHECK (jsonb_typeof(tasks)='array' AND jsonb_array_length(tasks)<=100),
  CHECK (is_system = (organization_id IS NULL))
);
CREATE INDEX IF NOT EXISTS side_290_templates_org_idx
  ON public.side_290_project_templates(organization_id,is_active,name);

INSERT INTO public.side_290_project_templates(name,description,category,tasks,is_system)
SELECT seed.name,seed.description,seed.category,seed.tasks,true
FROM (VALUES
  ('Lanzamiento de producto','Plan de trabajo para preparar y presentar un producto.','Comercial',
    '[{"title":"Definir alcance y propuesta de valor","description":"Documentar alcance, público y diferenciadores.","priority":"high","day_offset":2},{"title":"Validar costos y presupuesto","description":"Revisar costos previstos y presupuesto autorizado.","priority":"high","day_offset":5},{"title":"Preparar materiales de lanzamiento","description":"Organizar materiales, responsables y calendario.","priority":"medium","day_offset":12},{"title":"Revisar resultados iniciales","description":"Comparar resultados observados con los objetivos.","priority":"medium","day_offset":30}]'::jsonb),
  ('Mejora de procesos','Plantilla para diagnosticar y mejorar un proceso operativo.','Operaciones',
    '[{"title":"Documentar proceso actual","description":"Registrar pasos, entradas, responsables y salidas.","priority":"high","day_offset":2},{"title":"Identificar cuellos de botella","description":"Reunir evidencia y causas probables.","priority":"high","day_offset":5},{"title":"Proponer mejoras y responsables","description":"Definir acciones, recursos y responsables.","priority":"medium","day_offset":9},{"title":"Medir resultados de la mejora","description":"Comparar indicadores antes y después.","priority":"medium","day_offset":21}]'::jsonb),
  ('Apertura de sucursal','Lista de trabajo de preparación para una nueva sucursal.','Expansión',
    '[{"title":"Definir alcance y presupuesto","description":"Aprobar ubicación, inversión y calendario.","priority":"critical","day_offset":3},{"title":"Preparar instalaciones y servicios","description":"Verificar condiciones físicas y servicios requeridos.","priority":"high","day_offset":12},{"title":"Asignar personal y capacitación","description":"Definir responsables, turnos y capacitación.","priority":"high","day_offset":20},{"title":"Validar preparación para apertura","description":"Comprobar pendientes y autorizaciones antes de iniciar.","priority":"critical","day_offset":30}]'::jsonb)
) AS seed(name,description,category,tasks)
WHERE NOT EXISTS (
  SELECT 1 FROM public.side_290_project_templates existing
  WHERE existing.organization_id IS NULL AND existing.name=seed.name
);

-- 2. Crear un proyecto y sus tareas iniciales en una sola transacción.
CREATE OR REPLACE FUNCTION public.side_290_create_project_from_template(
  p_organization_id uuid,
  p_template_id uuid,
  p_project_name text,
  p_start_date date DEFAULT current_date
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,pg_temp AS $$
DECLARE
  v_actor uuid:=public.side_current_user_id();
  v_template public.side_290_project_templates%ROWTYPE;
  v_project_id uuid;
  v_task jsonb;
  v_task_count integer:=0;
  v_max_day integer:=0;
BEGIN
  IF auth.uid() IS NULL OR v_actor IS NULL THEN RAISE EXCEPTION 'Inicia sesión para crear un proyecto.'; END IF;
  IF NOT public.side_28_is_workspace_editor(p_organization_id) THEN RAISE EXCEPTION 'Tu rol no permite crear proyectos en esta organización.'; END IF;
  IF length(trim(coalesce(p_project_name,'')))<2 THEN RAISE EXCEPTION 'Escribe un nombre de proyecto de al menos dos caracteres.'; END IF;
  SELECT * INTO v_template FROM public.side_290_project_templates
   WHERE id=p_template_id AND is_active=true AND (organization_id IS NULL OR organization_id=p_organization_id);
  IF NOT FOUND THEN RAISE EXCEPTION 'La plantilla no existe o no está disponible para esta organización.'; END IF;
  SELECT coalesce(max(
    CASE WHEN coalesce(item.value->>'day_offset','') ~ '^[0-9]{1,4}$'
      THEN least((item.value->>'day_offset')::integer,3650) ELSE 0 END
  ),0) INTO v_max_day
  FROM jsonb_array_elements(v_template.tasks) AS item(value);
  INSERT INTO public.side_28_projects(organization_id,name,description,status,priority,start_date,due_date,created_by)
  VALUES(p_organization_id,trim(p_project_name),v_template.description,'planning','medium',p_start_date,
    CASE WHEN p_start_date IS NULL THEN NULL ELSE p_start_date + least(v_max_day,3650) END,v_actor)
  RETURNING id INTO v_project_id;
  FOR v_task IN SELECT item.value FROM jsonb_array_elements(v_template.tasks) AS item(value) LOOP
    INSERT INTO public.side_28_tasks(organization_id,project_id,title,description,status,priority,due_at,created_by)
    VALUES(
      p_organization_id,v_project_id,
      left(coalesce(nullif(trim(v_task->>'title'),''),'Actividad de proyecto'),180),
      left(coalesce(v_task->>'description',''),5000),'todo',
      CASE WHEN v_task->>'priority' IN ('low','medium','high','critical') THEN v_task->>'priority' ELSE 'medium' END,
      CASE WHEN p_start_date IS NULL THEN NULL ELSE
        ((p_start_date + CASE WHEN coalesce(v_task->>'day_offset','') ~ '^[0-9]{1,4}$'
          THEN least((v_task->>'day_offset')::integer,3650) ELSE 0 END)::timestamp AT TIME ZONE 'UTC') END,
      v_actor
    );
    v_task_count:=v_task_count+1;
  END LOOP;
  RETURN jsonb_build_object('project_id',v_project_id,'task_count',v_task_count,'template_name',v_template.name);
END; $$;

-- Crear proyecto en blanco con el mismo permiso de edición colaborativa.
-- La política heredada de INSERT de side_28_projects solo admite managers;
-- esta función permite a los colaboradores con rol editor crear sin ampliar RLS.
CREATE OR REPLACE FUNCTION public.side_290_create_blank_project(
  p_organization_id uuid,
  p_project_name text,
  p_description text DEFAULT '',
  p_start_date date DEFAULT NULL,
  p_due_date date DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,pg_temp AS $$
DECLARE
  v_actor uuid:=public.side_current_user_id();
  v_project_id uuid;
BEGIN
  IF auth.uid() IS NULL OR v_actor IS NULL THEN
    RAISE EXCEPTION 'Inicia sesión para crear un proyecto.';
  END IF;
  IF NOT public.side_28_is_workspace_editor(p_organization_id) THEN
    RAISE EXCEPTION 'Tu rol no permite crear proyectos en esta organización.';
  END IF;
  IF length(trim(coalesce(p_project_name,''))) NOT BETWEEN 2 AND 180 THEN
    RAISE EXCEPTION 'El nombre del proyecto debe contener entre 2 y 180 caracteres.';
  END IF;
  IF length(coalesce(p_description,''))>5000 THEN
    RAISE EXCEPTION 'La descripción no puede superar 5000 caracteres.';
  END IF;
  IF p_start_date IS NOT NULL AND p_due_date IS NOT NULL AND p_due_date<p_start_date THEN
    RAISE EXCEPTION 'La fecha objetivo no puede ser anterior a la fecha de inicio.';
  END IF;
  INSERT INTO public.side_28_projects(organization_id,name,description,status,priority,start_date,due_date,created_by)
  VALUES(p_organization_id,trim(p_project_name),coalesce(p_description,''),'planning','medium',p_start_date,p_due_date,v_actor)
  RETURNING id INTO v_project_id;
  RETURN jsonb_build_object('project_id',v_project_id,'status','created');
END; $$;

-- 3. Registro de integraciones y outbox. No almacena secretos en el cliente.
CREATE TABLE IF NOT EXISTS public.side_290_integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  integration_name text NOT NULL,
  endpoint_url text NOT NULL,
  event_types text[] NOT NULL DEFAULT '{}',
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(trim(integration_name)) BETWEEN 2 AND 100),
  CHECK (endpoint_url ~ '^https://'),
  CHECK (cardinality(event_types) BETWEEN 1 AND 20),
  CHECK (event_types <@ ARRAY['project.created','project.updated','task.created','task.updated','approval.reviewed']::text[])
);
CREATE INDEX IF NOT EXISTS side_290_integrations_org_idx
  ON public.side_290_integrations(organization_id,is_active,created_at DESC);

CREATE TABLE IF NOT EXISTS public.side_290_integration_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  integration_id uuid NOT NULL REFERENCES public.side_290_integrations(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  entity_id uuid,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','delivered','failed','skipped')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 100),
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  delivered_at timestamptz
);
CREATE INDEX IF NOT EXISTS side_290_outbox_org_status_idx
  ON public.side_290_integration_events(organization_id,status,created_at DESC);

CREATE OR REPLACE FUNCTION public.side_290_enqueue_integration_event()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,pg_temp AS $$
DECLARE
  v_row jsonb:=to_jsonb(NEW);
  v_org uuid:=(v_row->>'organization_id')::uuid;
  v_id uuid:=(v_row->>'id')::uuid;
  v_event text;
  v_payload jsonb;
BEGIN
  IF TG_TABLE_NAME='side_28_projects' THEN v_event:=CASE WHEN TG_OP='INSERT' THEN 'project.created' ELSE 'project.updated' END;
  ELSIF TG_TABLE_NAME='side_28_tasks' THEN v_event:=CASE WHEN TG_OP='INSERT' THEN 'task.created' ELSE 'task.updated' END;
  ELSE v_event:='approval.reviewed';
  END IF;
  v_payload:=jsonb_build_object('event',v_event,'organization_id',v_org,'entity_id',v_id,'occurred_at',now(),'record',v_row - 'created_by');
  INSERT INTO public.side_290_integration_events(organization_id,integration_id,event_type,entity_id,payload)
  SELECT v_org,i.id,v_event,v_id,v_payload
  FROM public.side_290_integrations i
  WHERE i.organization_id=v_org AND i.is_active=true AND v_event=ANY(i.event_types);
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS side_290_project_event ON public.side_28_projects;
CREATE TRIGGER side_290_project_event AFTER INSERT OR UPDATE ON public.side_28_projects
FOR EACH ROW EXECUTE FUNCTION public.side_290_enqueue_integration_event();
DROP TRIGGER IF EXISTS side_290_task_event ON public.side_28_tasks;
CREATE TRIGGER side_290_task_event AFTER INSERT OR UPDATE ON public.side_28_tasks
FOR EACH ROW EXECUTE FUNCTION public.side_290_enqueue_integration_event();
DROP TRIGGER IF EXISTS side_290_approval_event ON public.side_284_approval_requests;
CREATE TRIGGER side_290_approval_event AFTER UPDATE OF status ON public.side_284_approval_requests
FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION public.side_290_enqueue_integration_event();

-- 4. Resumen del dashboard con estado explícito de acceso; no entrega métricas si
--    la sesión carece de vínculo o membresía activa. Evita tarjetas en cero engañosas.
CREATE OR REPLACE FUNCTION public.side_290_dashboard_summary(p_organization_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=public,pg_temp AS $$
DECLARE
  v_actor uuid:=public.side_current_user_id();
  v_projects_total integer; v_projects_active integer; v_tasks_total integer; v_tasks_completed integer;
  v_tasks_open integer; v_tasks_overdue integer; v_pending integer; v_approved integer; v_rejected integer;
  v_documents integer; v_recent jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RETURN jsonb_build_object('status','unauthenticated','message','Inicia sesión para consultar el dashboard.'); END IF;
  IF v_actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.app_users u WHERE u.id=v_actor AND u.auth_provider='supabase' AND u.external_user_id=auth.uid()::text AND u.is_active=true) THEN
    RETURN jsonb_build_object('status','user_link_missing','message','La cuenta autenticada no está vinculada correctamente con el usuario interno de SIDE. Cierra sesión y vuelve a ingresar.');
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.organization_memberships om WHERE om.organization_id=p_organization_id AND om.user_id=v_actor AND om.status='active') THEN
    RETURN jsonb_build_object('status','access_denied','message','Esta cuenta no tiene una membresía activa en la organización seleccionada. Selecciona otra empresa o solicita al propietario que te invite.');
  END IF;
  SELECT count(*),count(*) FILTER (WHERE status='active') INTO v_projects_total,v_projects_active
    FROM public.side_28_projects WHERE organization_id=p_organization_id;
  SELECT count(*),count(*) FILTER (WHERE status='completed'),count(*) FILTER (WHERE status NOT IN ('completed','cancelled')),
    count(*) FILTER (WHERE due_at<now() AND status NOT IN ('completed','cancelled'))
    INTO v_tasks_total,v_tasks_completed,v_tasks_open,v_tasks_overdue
    FROM public.side_28_tasks WHERE organization_id=p_organization_id;
  SELECT count(*) FILTER (WHERE status='pending'),count(*) FILTER (WHERE status='approved'),count(*) FILTER (WHERE status='rejected')
    INTO v_pending,v_approved,v_rejected FROM public.side_284_approval_requests WHERE organization_id=p_organization_id;
  SELECT count(*) INTO v_documents FROM public.side_284_documents WHERE organization_id=p_organization_id;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title,'status',status,'due_at',due_at) ORDER BY updated_at DESC),'[]'::jsonb)
    INTO v_recent FROM (SELECT id,title,status,due_at,updated_at FROM public.side_28_tasks WHERE organization_id=p_organization_id ORDER BY updated_at DESC LIMIT 8) q;
  RETURN jsonb_build_object('status','ok','projects_total',v_projects_total,'projects_active',v_projects_active,
    'tasks_total',v_tasks_total,'tasks_completed',v_tasks_completed,'tasks_open',v_tasks_open,'tasks_overdue',v_tasks_overdue,
    'approvals_pending',v_pending,'approvals_approved',v_approved,'approvals_rejected',v_rejected,'documents_total',v_documents,
    'completion_percent',CASE WHEN v_tasks_total=0 THEN 0 ELSE round(v_tasks_completed::numeric*100/v_tasks_total)::integer END,
    'recent_tasks',v_recent);
END; $$;

-- 5. Mantener disponible la revisión de solicitudes de licencia para cuentas autenticadas.
DO $$
BEGIN
  IF to_regprocedure('public.side_23_review_license_request(uuid,text,text)') IS NULL THEN
    RAISE EXCEPTION 'Falta side_23_review_license_request(uuid,text,text). Aplica primero la migración SIDE 2.7.2.';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.side_23_review_license_request(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.side_23_review_license_request(uuid,text,text) TO authenticated;
DO $$ BEGIN IF to_regprocedure('public.side_284_review_approval(uuid,text,text)') IS NULL THEN RAISE EXCEPTION 'Falta side_284_review_approval(uuid,text,text). Aplica la migración SIDE 2.8.4.'; END IF; END $$;
REVOKE ALL ON FUNCTION public.side_284_review_approval(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.side_284_review_approval(uuid,text,text) TO authenticated;

-- 6. Acceso y seguridad: las pantallas de lectura no aceptan escrituras directas sin rol.
ALTER TABLE public.side_290_project_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_290_integrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_290_integration_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS side_290_templates_select ON public.side_290_project_templates;
CREATE POLICY side_290_templates_select ON public.side_290_project_templates FOR SELECT TO authenticated
USING (organization_id IS NULL OR public.side_is_org_member(organization_id));
DROP POLICY IF EXISTS side_290_templates_insert ON public.side_290_project_templates;
CREATE POLICY side_290_templates_insert ON public.side_290_project_templates FOR INSERT TO authenticated
WITH CHECK (organization_id IS NOT NULL AND created_by=public.side_current_user_id() AND public.side_28_is_workspace_manager(organization_id) AND is_system=false);
DROP POLICY IF EXISTS side_290_templates_update ON public.side_290_project_templates;
CREATE POLICY side_290_templates_update ON public.side_290_project_templates FOR UPDATE TO authenticated
USING (organization_id IS NOT NULL AND public.side_28_is_workspace_manager(organization_id))
WITH CHECK (organization_id IS NOT NULL AND public.side_28_is_workspace_manager(organization_id) AND is_system=false);
DROP POLICY IF EXISTS side_290_templates_delete ON public.side_290_project_templates;
CREATE POLICY side_290_templates_delete ON public.side_290_project_templates FOR DELETE TO authenticated
USING (organization_id IS NOT NULL AND public.side_28_is_workspace_manager(organization_id) AND is_system=false);

DROP POLICY IF EXISTS side_290_integrations_select ON public.side_290_integrations;
CREATE POLICY side_290_integrations_select ON public.side_290_integrations FOR SELECT TO authenticated
USING (public.side_28_is_workspace_manager(organization_id));
DROP POLICY IF EXISTS side_290_integrations_insert ON public.side_290_integrations;
CREATE POLICY side_290_integrations_insert ON public.side_290_integrations FOR INSERT TO authenticated
WITH CHECK (created_by=public.side_current_user_id() AND public.side_28_is_workspace_manager(organization_id));
DROP POLICY IF EXISTS side_290_integrations_update ON public.side_290_integrations;
CREATE POLICY side_290_integrations_update ON public.side_290_integrations FOR UPDATE TO authenticated
USING (public.side_28_is_workspace_manager(organization_id)) WITH CHECK (public.side_28_is_workspace_manager(organization_id));
DROP POLICY IF EXISTS side_290_integrations_delete ON public.side_290_integrations;
CREATE POLICY side_290_integrations_delete ON public.side_290_integrations FOR DELETE TO authenticated
USING (public.side_28_is_workspace_manager(organization_id));

DROP POLICY IF EXISTS side_290_events_select ON public.side_290_integration_events;
CREATE POLICY side_290_events_select ON public.side_290_integration_events FOR SELECT TO authenticated
USING (public.side_28_is_workspace_manager(organization_id));

REVOKE ALL ON FUNCTION public.side_290_create_project_from_template(uuid,uuid,text,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.side_290_create_project_from_template(uuid,uuid,text,date) TO authenticated;
REVOKE ALL ON FUNCTION public.side_290_create_blank_project(uuid,text,text,date,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.side_290_create_blank_project(uuid,text,text,date,date) TO authenticated;
REVOKE ALL ON FUNCTION public.side_290_dashboard_summary(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.side_290_dashboard_summary(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.side_290_enqueue_integration_event() FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.side_290_project_templates TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.side_290_integrations TO authenticated;
GRANT SELECT ON public.side_290_integration_events TO authenticated;

COMMIT;
