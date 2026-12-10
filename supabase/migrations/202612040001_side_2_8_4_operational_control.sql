-- SIDE 2.8.4 | Organización y control operativo
-- Requiere el núcleo SIDE 2.7 y la migración SIDE 2.8.3.
-- No altera precios, licencias, tokens ni registros históricos.
-- Las aprobaciones registran decisiones; no ejecutan pagos, compras ni gastos.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.organizations') IS NULL
     OR to_regclass('public.app_users') IS NULL
     OR to_regclass('public.organization_memberships') IS NULL
     OR to_regclass('public.side_28_projects') IS NULL
     OR to_regclass('public.side_28_tasks') IS NULL
     OR to_regprocedure('public.side_current_user_id()') IS NULL
     OR to_regprocedure('public.side_is_org_member(uuid)') IS NULL
     OR to_regprocedure('public.side_28_is_workspace_editor(uuid)') IS NULL
     OR to_regprocedure('public.side_28_is_workspace_manager(uuid)') IS NULL THEN
    RAISE EXCEPTION 'SIDE 2.8.4 requiere SIDE 2.7 y la migración SIDE 2.8.3. No se aplicó ningún cambio.';
  END IF;
END $$;

-- 1. Ampliación de tareas existentes: no se crea un segundo catálogo de tareas.
ALTER TABLE public.side_28_tasks
  ADD COLUMN IF NOT EXISTS start_at timestamptz,
  ADD COLUMN IF NOT EXISTS estimated_hours numeric(10,2),
  ADD COLUMN IF NOT EXISTS actual_hours numeric(10,2),
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'general',
  ADD COLUMN IF NOT EXISTS completion_notes text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='side_28_tasks_estimated_hours_check' AND conrelid='public.side_28_tasks'::regclass) THEN
    ALTER TABLE public.side_28_tasks ADD CONSTRAINT side_28_tasks_estimated_hours_check CHECK (estimated_hours IS NULL OR estimated_hours BETWEEN 0 AND 10000);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='side_28_tasks_actual_hours_check' AND conrelid='public.side_28_tasks'::regclass) THEN
    ALTER TABLE public.side_28_tasks ADD CONSTRAINT side_28_tasks_actual_hours_check CHECK (actual_hours IS NULL OR actual_hours BETWEEN 0 AND 10000);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='side_28_tasks_completion_notes_check' AND conrelid='public.side_28_tasks'::regclass) THEN
    ALTER TABLE public.side_28_tasks ADD CONSTRAINT side_28_tasks_completion_notes_check CHECK (length(completion_notes)<=5000);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.side_284_task_subtasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES public.side_28_tasks(id) ON DELETE CASCADE,
  title text NOT NULL,
  completed boolean NOT NULL DEFAULT false,
  completed_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  completed_at timestamptz,
  created_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(trim(title)) BETWEEN 2 AND 240)
);
CREATE INDEX IF NOT EXISTS side_284_task_subtasks_task_idx
  ON public.side_284_task_subtasks(organization_id,task_id,created_at);

CREATE TABLE IF NOT EXISTS public.side_284_task_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES public.side_28_tasks(id) ON DELETE CASCADE,
  comment_text text NOT NULL,
  created_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(trim(comment_text)) BETWEEN 1 AND 5000)
);
CREATE INDEX IF NOT EXISTS side_284_task_comments_task_idx
  ON public.side_284_task_comments(organization_id,task_id,created_at);

-- 2. Gestión documental. Los archivos se guardan en un bucket privado, no en URLs públicas.
CREATE TABLE IF NOT EXISTS public.side_284_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'general' CHECK (category IN ('general','contracts','finance','projects','hr','policies')),
  file_name text NOT NULL,
  storage_path text NOT NULL UNIQUE,
  content_type text NOT NULL DEFAULT 'application/octet-stream',
  byte_size bigint NOT NULL CHECK (byte_size BETWEEN 1 AND 20971520),
  version integer NOT NULL DEFAULT 1 CHECK (version>=1),
  created_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(trim(title)) BETWEEN 2 AND 180),
  CHECK (length(description)<=2000),
  CHECK (storage_path LIKE organization_id::text || '/%')
);
CREATE INDEX IF NOT EXISTS side_284_documents_org_category_idx
  ON public.side_284_documents(organization_id,category,created_at DESC);

-- 3. Solicitudes de autorización (gastos, compras y actividades).
CREATE TABLE IF NOT EXISTS public.side_284_approval_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  request_type text NOT NULL CHECK (request_type IN ('expense','purchase','activity')),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  amount numeric(16,2),
  currency text NOT NULL DEFAULT 'MXN',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled')),
  created_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  assigned_approver uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  reviewed_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  review_note text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(trim(title)) BETWEEN 2 AND 180),
  CHECK (length(description)<=5000),
  CHECK (amount IS NULL OR amount>=0),
  CHECK (currency ~ '^[A-Z]{3}$'),
  CHECK (review_note IS NULL OR length(review_note)<=2000)
);
CREATE INDEX IF NOT EXISTS side_284_approval_org_status_idx
  ON public.side_284_approval_requests(organization_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS side_284_approval_creator_idx
  ON public.side_284_approval_requests(organization_id,created_by,created_at DESC);

CREATE TABLE IF NOT EXISTS public.side_284_approval_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  request_id uuid NOT NULL REFERENCES public.side_284_approval_requests(id) ON DELETE CASCADE,
  actor_user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  event_type text NOT NULL CHECK (event_type IN ('submitted','approved','rejected','cancelled')),
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(note)<=2000)
);
CREATE INDEX IF NOT EXISTS side_284_approval_events_request_idx
  ON public.side_284_approval_events(organization_id,request_id,created_at);

-- 4. Función de revisión: exige rol aprobador, evita la autoaprobación y exige motivo de rechazo.
CREATE OR REPLACE FUNCTION public.side_284_review_approval(
  p_request_id uuid,
  p_decision text,
  p_reason text DEFAULT ''
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,pg_temp AS $$
DECLARE
  v_actor uuid:=public.side_current_user_id();
  v_request public.side_284_approval_requests%ROWTYPE;
  v_decision text:=lower(trim(coalesce(p_decision,'')));
  v_reason text:=trim(coalesce(p_reason,''));
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'No se pudo identificar tu usuario SIDE.'; END IF;
  SELECT * INTO v_request FROM public.side_284_approval_requests WHERE id=p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'La solicitud no existe.'; END IF;
  IF NOT public.side_28_is_workspace_manager(v_request.organization_id) THEN
    RAISE EXCEPTION 'Solo un propietario, administrador o responsable autorizado puede resolver solicitudes.';
  END IF;
  IF v_request.created_by=v_actor THEN RAISE EXCEPTION 'Para mantener la separación de funciones, no puedes aprobar tu propia solicitud.'; END IF;
  IF v_request.status<>'pending' THEN RAISE EXCEPTION 'La solicitud ya fue resuelta o cancelada.'; END IF;
  IF v_decision NOT IN ('approved','rejected') THEN RAISE EXCEPTION 'La decisión debe ser approved o rejected.'; END IF;
  IF v_decision='rejected' AND length(v_reason)<4 THEN RAISE EXCEPTION 'Indica un motivo de rechazo de al menos cuatro caracteres.'; END IF;
  UPDATE public.side_284_approval_requests
    SET status=v_decision,reviewed_by=v_actor,reviewed_at=now(),review_note=CASE WHEN v_reason='' THEN NULL ELSE left(v_reason,2000) END,updated_at=now()
    WHERE id=p_request_id;
  INSERT INTO public.side_284_approval_events(organization_id,request_id,actor_user_id,event_type,note)
    VALUES(v_request.organization_id,v_request.id,v_actor,v_decision,coalesce(v_reason,''));
  INSERT INTO public.side_28_notifications(organization_id,recipient_user_id,category,title,body,action_section,entity_id)
    VALUES(v_request.organization_id,v_request.created_by,'system',
      CASE WHEN v_decision='approved' THEN 'Solicitud aprobada' ELSE 'Solicitud rechazada' END,
      v_request.title||CASE WHEN v_decision='approved' THEN ' fue aprobada.' ELSE ' fue rechazada.' END,
      'approvals',v_request.id);
  RETURN jsonb_build_object('id',v_request.id,'status',v_decision,'reviewed_at',now());
END; $$;

-- 5. Dashboard de control operativo, calculado en el servidor y limitado a la organización actual.
CREATE OR REPLACE FUNCTION public.side_284_dashboard_summary(p_organization_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=public,pg_temp AS $$
DECLARE
  v_projects_total integer; v_projects_active integer; v_tasks_total integer; v_tasks_completed integer;
  v_tasks_open integer; v_tasks_overdue integer; v_pending integer; v_approved integer; v_rejected integer;
  v_documents integer; v_recent jsonb;
BEGIN
  IF NOT public.side_is_org_member(p_organization_id) THEN RAISE EXCEPTION 'No perteneces a esta organización.'; END IF;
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
  RETURN jsonb_build_object(
    'projects_total',v_projects_total,'projects_active',v_projects_active,
    'tasks_total',v_tasks_total,'tasks_completed',v_tasks_completed,'tasks_open',v_tasks_open,'tasks_overdue',v_tasks_overdue,
    'approvals_pending',v_pending,'approvals_approved',v_approved,'approvals_rejected',v_rejected,
    'documents_total',v_documents,
    'completion_percent',CASE WHEN v_tasks_total=0 THEN 0 ELSE round(v_tasks_completed::numeric*100/v_tasks_total)::integer END,
    'recent_tasks',v_recent,'generated_at',now()
  );
END; $$;

-- 6. Control de acceso a los registros nuevos.
ALTER TABLE public.side_284_task_subtasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_284_task_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_284_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_284_approval_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_284_approval_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS side_284_subtasks_select ON public.side_284_task_subtasks;
CREATE POLICY side_284_subtasks_select ON public.side_284_task_subtasks FOR SELECT TO authenticated
USING (public.side_is_org_member(organization_id) AND EXISTS (SELECT 1 FROM public.side_28_tasks t WHERE t.id=task_id AND t.organization_id=side_284_task_subtasks.organization_id AND public.side_28_can_access_project(t.organization_id,t.project_id)));
DROP POLICY IF EXISTS side_284_subtasks_insert ON public.side_284_task_subtasks;
CREATE POLICY side_284_subtasks_insert ON public.side_284_task_subtasks FOR INSERT TO authenticated
WITH CHECK (created_by=public.side_current_user_id() AND public.side_28_is_workspace_editor(organization_id) AND EXISTS (SELECT 1 FROM public.side_28_tasks t WHERE t.id=task_id AND t.organization_id=side_284_task_subtasks.organization_id AND public.side_28_can_access_project(t.organization_id,t.project_id)));
DROP POLICY IF EXISTS side_284_subtasks_update ON public.side_284_task_subtasks;
CREATE POLICY side_284_subtasks_update ON public.side_284_task_subtasks FOR UPDATE TO authenticated
USING (public.side_28_is_workspace_editor(organization_id) AND EXISTS (SELECT 1 FROM public.side_28_tasks t WHERE t.id=task_id AND t.organization_id=side_284_task_subtasks.organization_id AND public.side_28_can_access_project(t.organization_id,t.project_id)))
WITH CHECK (public.side_28_is_workspace_editor(organization_id));
DROP POLICY IF EXISTS side_284_subtasks_delete ON public.side_284_task_subtasks;
CREATE POLICY side_284_subtasks_delete ON public.side_284_task_subtasks FOR DELETE TO authenticated
USING (public.side_28_is_workspace_manager(organization_id));

DROP POLICY IF EXISTS side_284_comments_select ON public.side_284_task_comments;
CREATE POLICY side_284_comments_select ON public.side_284_task_comments FOR SELECT TO authenticated
USING (public.side_is_org_member(organization_id) AND EXISTS (SELECT 1 FROM public.side_28_tasks t WHERE t.id=task_id AND t.organization_id=side_284_task_comments.organization_id AND public.side_28_can_access_project(t.organization_id,t.project_id)));
DROP POLICY IF EXISTS side_284_comments_insert ON public.side_284_task_comments;
CREATE POLICY side_284_comments_insert ON public.side_284_task_comments FOR INSERT TO authenticated
WITH CHECK (created_by=public.side_current_user_id() AND public.side_28_is_workspace_editor(organization_id) AND EXISTS (SELECT 1 FROM public.side_28_tasks t WHERE t.id=task_id AND t.organization_id=side_284_task_comments.organization_id AND public.side_28_can_access_project(t.organization_id,t.project_id)));

DROP POLICY IF EXISTS side_284_documents_select ON public.side_284_documents;
CREATE POLICY side_284_documents_select ON public.side_284_documents FOR SELECT TO authenticated
USING (public.side_is_org_member(organization_id));
DROP POLICY IF EXISTS side_284_documents_insert ON public.side_284_documents;
CREATE POLICY side_284_documents_insert ON public.side_284_documents FOR INSERT TO authenticated
WITH CHECK (created_by=public.side_current_user_id() AND public.side_28_is_workspace_editor(organization_id) AND storage_path LIKE organization_id::text||'/%');
DROP POLICY IF EXISTS side_284_documents_delete ON public.side_284_documents;
CREATE POLICY side_284_documents_delete ON public.side_284_documents FOR DELETE TO authenticated
USING (created_by=public.side_current_user_id() OR public.side_28_is_workspace_manager(organization_id));

DROP POLICY IF EXISTS side_284_approval_select ON public.side_284_approval_requests;
CREATE POLICY side_284_approval_select ON public.side_284_approval_requests FOR SELECT TO authenticated
USING (public.side_is_org_member(organization_id) AND (created_by=public.side_current_user_id() OR assigned_approver=public.side_current_user_id() OR public.side_28_is_workspace_manager(organization_id)));
DROP POLICY IF EXISTS side_284_approval_insert ON public.side_284_approval_requests;
CREATE POLICY side_284_approval_insert ON public.side_284_approval_requests FOR INSERT TO authenticated
WITH CHECK (created_by=public.side_current_user_id() AND public.side_28_is_workspace_editor(organization_id));
DROP POLICY IF EXISTS side_284_approval_events_select ON public.side_284_approval_events;
CREATE POLICY side_284_approval_events_select ON public.side_284_approval_events FOR SELECT TO authenticated
USING (public.side_is_org_member(organization_id) AND EXISTS (SELECT 1 FROM public.side_284_approval_requests r WHERE r.id=request_id AND (r.created_by=public.side_current_user_id() OR r.assigned_approver=public.side_current_user_id() OR public.side_28_is_workspace_manager(r.organization_id))));

-- 7. Bucket privado para documentos y políticas de Storage acotadas por organización.
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('side-company-documents','side-company-documents',false,20971520,NULL)
ON CONFLICT (id) DO UPDATE SET public=false,file_size_limit=20971520;

CREATE OR REPLACE FUNCTION public.side_284_storage_org_allowed(p_name text,p_write boolean DEFAULT false)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=public,storage,pg_temp AS $$
DECLARE v_folder text; v_org uuid;
BEGIN
  v_folder:=split_part(coalesce(p_name,''),'/',1);
  IF v_folder !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RETURN false; END IF;
  v_org:=v_folder::uuid;
  IF p_write THEN RETURN public.side_28_is_workspace_editor(v_org); END IF;
  RETURN public.side_is_org_member(v_org);
END; $$;

DROP POLICY IF EXISTS side_284_storage_select ON storage.objects;
CREATE POLICY side_284_storage_select ON storage.objects FOR SELECT TO authenticated
USING (bucket_id='side-company-documents' AND public.side_284_storage_org_allowed(name,false));
DROP POLICY IF EXISTS side_284_storage_insert ON storage.objects;
CREATE POLICY side_284_storage_insert ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id='side-company-documents' AND public.side_284_storage_org_allowed(name,true));
CREATE OR REPLACE FUNCTION public.side_284_storage_delete_allowed(p_name text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=public,pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.side_284_documents d
    WHERE d.storage_path=p_name
      AND (d.created_by=public.side_current_user_id() OR public.side_28_is_workspace_manager(d.organization_id))
  );
$$;
DROP POLICY IF EXISTS side_284_storage_delete ON storage.objects;
CREATE POLICY side_284_storage_delete ON storage.objects FOR DELETE TO authenticated
USING (bucket_id='side-company-documents' AND public.side_284_storage_org_allowed(name,true) AND public.side_284_storage_delete_allowed(name));

REVOKE ALL ON FUNCTION public.side_284_review_approval(uuid,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_284_dashboard_summary(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_284_storage_org_allowed(text,boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_284_storage_delete_allowed(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.side_284_review_approval(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_284_dashboard_summary(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_284_storage_org_allowed(text,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_284_storage_delete_allowed(text) TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.side_284_task_subtasks TO authenticated;
GRANT SELECT,INSERT ON public.side_284_task_comments TO authenticated;
GRANT SELECT,INSERT,DELETE ON public.side_284_documents TO authenticated;
GRANT SELECT,INSERT ON public.side_284_approval_requests TO authenticated;
GRANT SELECT ON public.side_284_approval_events TO authenticated;

COMMIT;
