-- ============================================================================
-- SIDE 2.6.0 | Centro de Control Global Super Admin
-- Requiere SIDE 2.3 y 2.4 instaladas. Aplicar UNA VEZ en Supabase SQL Editor.
-- El panel global lee todas las organizaciones con autorización y auditoría.
-- No expone credenciales, hashes de tokens ni secretos.
-- ============================================================================
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.app_users') IS NULL
     OR to_regclass('public.organizations') IS NULL
     OR to_regclass('public.organization_memberships') IS NULL
     OR to_regclass('public.side_license_plans') IS NULL
     OR to_regclass('public.side_workspace_state') IS NULL
     OR to_regprocedure('public.side_current_user_id()') IS NULL
     OR to_regprocedure('public.side_24_is_owner_super_admin()') IS NULL THEN
    RAISE EXCEPTION 'SIDE 2.6 requiere CORE, workspace 1.7 y SIDE 2.3/2.4 instaladas.';
  END IF;
END $$;

ALTER TABLE public.side_license_plans
  ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.side_26_admin_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  target_user_id uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  organization_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (length(trim(event_type)) BETWEEN 3 AND 100),
  entity_type text NOT NULL DEFAULT 'platform',
  entity_id text,
  reason text NOT NULL DEFAULT '',
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_side_26_admin_events_created ON public.side_26_admin_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_side_26_admin_events_target ON public.side_26_admin_events(target_user_id,created_at DESC);

CREATE TABLE IF NOT EXISTS public.side_26_policy_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_key text NOT NULL CHECK (policy_key IN ('terms','privacy','acceptable_use','restrictions')),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 5 AND 180),
  version_number integer NOT NULL CHECK (version_number > 0),
  content_markdown text NOT NULL CHECK (length(trim(content_markdown)) BETWEEN 50 AND 30000),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  requires_acceptance boolean NOT NULL DEFAULT true,
  effective_at timestamptz,
  published_at timestamptz,
  published_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  created_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(policy_key,version_number)
);
CREATE UNIQUE INDEX IF NOT EXISTS side_26_one_draft_per_policy
  ON public.side_26_policy_documents(policy_key) WHERE status='draft';
CREATE INDEX IF NOT EXISTS idx_side_26_policies_status ON public.side_26_policy_documents(status,policy_key,version_number DESC);

CREATE TABLE IF NOT EXISTS public.side_26_policy_acceptances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_id uuid NOT NULL REFERENCES public.side_26_policy_documents(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(policy_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_side_26_policy_acceptance_user ON public.side_26_policy_acceptances(user_id,accepted_at DESC);

ALTER TABLE public.side_26_admin_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_26_policy_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_26_policy_acceptances ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.side_26_admin_events,public.side_26_policy_documents,public.side_26_policy_acceptances FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.side_26_is_current_account_active()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT coalesce((
    SELECT u.is_active FROM public.app_users u
    WHERE u.id=public.side_current_user_id()
    LIMIT 1
  ),false);
$$;

CREATE OR REPLACE FUNCTION public.side_26_check_account_access()
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.side_26_is_current_account_active() THEN
    RAISE EXCEPTION 'La cuenta SIDE está suspendida o no está habilitada. Contacta al soporte de la plataforma.';
  END IF;
  RETURN true;
END; $$;

-- Bloqueo transversal en todas las tablas públicas que ya usan RLS y organization_id.
-- El estado suspendido bloquea operaciones por organización, incluso en una sesión existente.
DO $$
DECLARE v_table record;
BEGIN
  FOR v_table IN
    SELECT c.relname
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind='r' AND c.relrowsecurity=true
      AND EXISTS (
        SELECT 1 FROM pg_attribute a
        WHERE a.attrelid=c.oid AND a.attname='organization_id'
          AND a.attnum>0 AND NOT a.attisdropped
      )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS side_26_active_account_gate ON public.%I',v_table.relname);
    EXECUTE format(
      'CREATE POLICY side_26_active_account_gate ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (public.side_26_is_current_account_active()) WITH CHECK (public.side_26_is_current_account_active())',
      v_table.relname
    );
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.side_26_super_admin_overview()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_accounts jsonb; v_orgs jsonb; v_counts jsonb:='{}'::jsonb; v_collab jsonb:='{}'::jsonb; v_table text; v_count bigint;
BEGIN
  IF NOT public.side_24_is_owner_super_admin() THEN RAISE EXCEPTION 'Acceso exclusivo del Super Admin propietario.'; END IF;

  SELECT coalesce(jsonb_agg(x.item ORDER BY x.email),'[]'::jsonb) INTO v_accounts FROM (
    SELECT u.email,
      jsonb_build_object(
        'user_id',u.id,'email',u.email,'is_active',u.is_active,
        'organization_count',count(DISTINCT m.organization_id),
        'memberships',coalesce(jsonb_agg(DISTINCT jsonb_build_object('organization_id',o.id,'organization_name',o.name,'role',m.role)) FILTER (WHERE o.id IS NOT NULL),'[]'::jsonb),
        'is_creator',coalesce(bool_or(m.role='owner'),false)
      ) AS item
    FROM public.app_users u
    LEFT JOIN public.organization_memberships m ON m.user_id=u.id
    LEFT JOIN public.organizations o ON o.id=m.organization_id
    GROUP BY u.id,u.email,u.is_active
  ) x;

  SELECT coalesce(jsonb_agg(x.item ORDER BY x.organization_name),'[]'::jsonb) INTO v_orgs FROM (
    SELECT o.name AS organization_name,
      jsonb_build_object(
        'organization_id',o.id,'organization_name',o.name,
        'members',count(m.user_id),
        'creators',coalesce(jsonb_agg(DISTINCT u.email) FILTER (WHERE m.role='owner' AND u.email IS NOT NULL),'[]'::jsonb)
      ) AS item
    FROM public.organizations o
    LEFT JOIN public.organization_memberships m ON m.organization_id=o.id
    LEFT JOIN public.app_users u ON u.id=m.user_id
    GROUP BY o.id,o.name
  ) x;

  FOR v_table IN
    SELECT DISTINCT c.table_name FROM information_schema.columns c
    JOIN pg_tables t ON t.schemaname=c.table_schema AND t.tablename=c.table_name
    WHERE c.table_schema='public' AND c.column_name='organization_id' AND t.rowsecurity=true
      AND c.table_name NOT LIKE 'side_26_%' ORDER BY c.table_name
  LOOP
    EXECUTE format('SELECT count(*) FROM public.%I',v_table) INTO v_count;
    v_counts := v_counts || jsonb_build_object(v_table,v_count);
  END LOOP;

  IF to_regclass('public.side_26_decision_polls') IS NOT NULL THEN
    SELECT jsonb_build_object(
      'polls_total',(SELECT count(*) FROM public.side_26_decision_polls),
      'polls_open',(SELECT count(*) FROM public.side_26_decision_polls WHERE status='open'),
      'polls_closed',(SELECT count(*) FROM public.side_26_decision_polls WHERE status='closed'),
      'votes_total',(SELECT count(*) FROM public.side_26_decision_poll_votes)
    ) INTO v_collab;
  END IF;

  INSERT INTO public.side_26_admin_events(actor_user_id,event_type,entity_type,reason,details)
  VALUES(public.side_current_user_id(),'admin.global_overview_viewed','platform','Consulta del resumen global',jsonb_build_object('source','super_admin_dashboard'));

  RETURN jsonb_build_object(
    'generated_at',now(),'accounts',v_accounts,'organizations',v_orgs,
    'module_counts',v_counts,'collaborative_decisions',v_collab,
    'summary',jsonb_build_object(
      'accounts_total',(SELECT count(*) FROM public.app_users),
      'accounts_active',(SELECT count(*) FROM public.app_users WHERE is_active=true),
      'organizations_total',(SELECT count(*) FROM public.organizations),
      'creators_total',(SELECT count(DISTINCT user_id) FROM public.organization_memberships WHERE role='owner')
    )
  );
END; $$;

CREATE OR REPLACE FUNCTION public.side_26_global_org_snapshot(p_organization_id uuid,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_org jsonb; v_members jsonb; v_counts jsonb:='{}'::jsonb; v_table text; v_count bigint;
BEGIN
  IF NOT public.side_24_is_owner_super_admin() THEN RAISE EXCEPTION 'Acceso exclusivo del Super Admin propietario.'; END IF;
  IF length(trim(coalesce(p_reason,'')))<10 THEN RAISE EXCEPTION 'Describe el motivo de la consulta global (mínimo 10 caracteres).'; END IF;
  SELECT jsonb_build_object('organization_id',o.id,'organization_name',o.name) INTO v_org
  FROM public.organizations o WHERE o.id=p_organization_id;
  IF v_org IS NULL THEN RAISE EXCEPTION 'La organización seleccionada no existe.'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('user_id',u.id,'email',u.email,'role',m.role,'is_active',u.is_active) ORDER BY u.email),'[]'::jsonb)
  INTO v_members FROM public.organization_memberships m JOIN public.app_users u ON u.id=m.user_id
  WHERE m.organization_id=p_organization_id;
  FOR v_table IN
    SELECT DISTINCT c.table_name FROM information_schema.columns c
    JOIN pg_tables t ON t.schemaname=c.table_schema AND t.tablename=c.table_name
    WHERE c.table_schema='public' AND c.column_name='organization_id' AND t.rowsecurity=true
      AND c.table_name NOT LIKE 'side_26_%' ORDER BY c.table_name
  LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE organization_id=$1',v_table) INTO v_count USING p_organization_id;
    v_counts := v_counts || jsonb_build_object(v_table,v_count);
  END LOOP;
  INSERT INTO public.side_26_admin_events(actor_user_id,organization_id,event_type,entity_type,entity_id,reason,details)
  VALUES(public.side_current_user_id(),p_organization_id,'admin.global_organization_snapshot','organization',p_organization_id::text,trim(p_reason),jsonb_build_object('module_counts',v_counts));
  RETURN jsonb_build_object('organization',v_org,'members',v_members,'module_counts',v_counts,'generated_at',now());
END; $$;

CREATE OR REPLACE FUNCTION public.side_26_global_module_rows(p_organization_id uuid,p_module_key text,p_reason text,p_limit integer DEFAULT 30)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_tables text[]; v_table text; v_rows jsonb; v_result jsonb:='{}'::jsonb;
BEGIN
  IF NOT public.side_24_is_owner_super_admin() THEN RAISE EXCEPTION 'Acceso exclusivo del Super Admin propietario.'; END IF;
  IF length(trim(coalesce(p_reason,'')))<10 THEN RAISE EXCEPTION 'Describe el motivo de la consulta de registros (mínimo 10 caracteres).'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.organizations WHERE id=p_organization_id) THEN RAISE EXCEPTION 'Organización no encontrada.'; END IF;
  IF p_limit IS NULL OR p_limit<1 OR p_limit>50 THEN RAISE EXCEPTION 'El límite debe estar entre 1 y 50 registros por tabla.'; END IF;
  CASE p_module_key
    WHEN 'all' THEN
      SELECT coalesce(array_agg(DISTINCT c.table_name ORDER BY c.table_name),'{}'::text[]) INTO v_tables
      FROM information_schema.columns c JOIN pg_tables t ON t.schemaname=c.table_schema AND t.tablename=c.table_name
      WHERE c.table_schema='public' AND c.column_name='organization_id' AND t.rowsecurity=true
        AND c.table_name NOT LIKE 'side_26_%';
    WHEN 'accounting' THEN v_tables:=ARRAY['accounting_accounts','accounting_journal_entries','accounting_journal_lines','accounting_import_batches','accounting_service_catalog'];
    WHEN 'planning' THEN v_tables:=ARRAY['business_plans','business_plan_actions','decisions','decision_options','critical_events','improvement_plans','improvement_tasks'];
    WHEN 'budget' THEN v_tables:=ARRAY['budgets','budget_lines','budget_categories'];
    WHEN 'imports' THEN v_tables:=ARRAY['side_master_imports'];
    WHEN 'licenses' THEN v_tables:=ARRAY['side_license_requests','side_activation_tokens','side_organization_subscriptions'];
    WHEN 'finance' THEN v_tables:=ARRAY['financial_records','expenses'];
    ELSE RAISE EXCEPTION 'Apartado global no permitido.';
  END CASE;
  FOREACH v_table IN ARRAY v_tables LOOP
    IF to_regclass(format('%I.%I','public',v_table)) IS NOT NULL
       AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=v_table AND column_name='organization_id') THEN
      EXECUTE format(
        'SELECT coalesce(jsonb_agg(to_jsonb(q) - ARRAY[''password_hash'',''token_hash'',''secret'',''api_key'',''access_token'',''refresh_token'',''clabe'',''account_number'']::text[]),''[]''::jsonb) FROM (SELECT * FROM public.%I WHERE organization_id=$1 LIMIT $2) q',
        v_table
      ) INTO v_rows USING p_organization_id,p_limit;
      v_result:=v_result || jsonb_build_object(v_table,coalesce(v_rows,'[]'::jsonb));
    END IF;
  END LOOP;
  INSERT INTO public.side_26_admin_events(actor_user_id,organization_id,event_type,entity_type,entity_id,reason,details)
  VALUES(public.side_current_user_id(),p_organization_id,'admin.global_module_records_viewed','module',p_module_key,trim(p_reason),jsonb_build_object('tables',v_tables,'limit_per_table',p_limit));
  RETURN jsonb_build_object('organization_id',p_organization_id,'module_key',p_module_key,'records',v_result,'limit_per_table',p_limit,'generated_at',now());
END; $$;

CREATE OR REPLACE FUNCTION public.side_26_set_account_status(p_user_id uuid,p_suspend boolean,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_actor uuid; v_email text; v_active boolean;
BEGIN
  IF NOT public.side_24_is_owner_super_admin() THEN RAISE EXCEPTION 'Acceso exclusivo del Super Admin propietario.'; END IF;
  v_actor:=public.side_current_user_id();
  IF p_user_id IS NULL OR p_user_id=v_actor THEN RAISE EXCEPTION 'No puedes suspender ni modificar tu propia cuenta desde este apartado.'; END IF;
  IF length(trim(coalesce(p_reason,'')))<10 OR length(trim(p_reason))>1000 THEN RAISE EXCEPTION 'El motivo debe contener entre 10 y 1000 caracteres.'; END IF;
  SELECT u.email,u.is_active INTO v_email,v_active FROM public.app_users u WHERE u.id=p_user_id FOR UPDATE;
  IF v_email IS NULL THEN RAISE EXCEPTION 'La cuenta seleccionada no existe.'; END IF;
  IF EXISTS(SELECT 1 FROM public.side_platform_admins p WHERE p.user_id=p_user_id AND p.role='super_admin' AND p.is_active=true)
     OR lower(v_email)=lower('leonardocima9@gmail.com') THEN
    RAISE EXCEPTION 'La cuenta Super Admin propietaria está protegida y no puede suspenderse desde esta operación.';
  END IF;
  UPDATE public.app_users SET is_active=NOT p_suspend WHERE id=p_user_id;
  INSERT INTO public.side_26_admin_events(actor_user_id,target_user_id,event_type,entity_type,entity_id,reason,details)
  VALUES(v_actor,p_user_id,CASE WHEN p_suspend THEN 'account.suspended' ELSE 'account.reactivated' END,'account',p_user_id::text,trim(p_reason),jsonb_build_object('email',v_email,'previous_is_active',v_active,'is_active',NOT p_suspend));
  RETURN jsonb_build_object('user_id',p_user_id,'email',v_email,'is_active',NOT p_suspend,'event',CASE WHEN p_suspend THEN 'suspended' ELSE 'reactivated' END);
END; $$;

CREATE OR REPLACE FUNCTION public.side_26_update_license_plan(p_plan_code text,p_plan_name text,p_description text,p_price numeric,p_currency text,p_is_active boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF NOT public.side_24_is_owner_super_admin() THEN RAISE EXCEPTION 'Solo el Super Admin propietario puede administrar los planes.'; END IF;
  IF length(trim(coalesce(p_plan_name,''))) NOT BETWEEN 3 AND 80
     OR length(coalesce(p_description,''))>500 OR p_price<0
     OR p_currency !~ '^[A-Z]{3}$' OR (p_is_active AND p_price<=0) THEN
    RAISE EXCEPTION 'Nombre, descripción, precio, moneda o estado del plan no válidos.';
  END IF;
  UPDATE public.side_license_plans SET plan_name=trim(p_plan_name),description=trim(coalesce(p_description,'')),
    price_amount=p_price,currency=p_currency,is_active=p_is_active,updated_at=now()
  WHERE plan_code=p_plan_code;
  IF NOT FOUND THEN RAISE EXCEPTION 'Plan no encontrado. Los tipos y duraciones base se mantienen para proteger las licencias históricas.'; END IF;
  INSERT INTO public.side_26_admin_events(actor_user_id,event_type,entity_type,entity_id,reason,details)
  VALUES(public.side_current_user_id(),'license.plan_updated','license_plan',p_plan_code,'Actualización de plan desde Super Admin',
    jsonb_build_object('plan_name',trim(p_plan_name),'description',trim(coalesce(p_description,'')),'price',p_price,'currency',p_currency,'is_active',p_is_active));
END; $$;

CREATE OR REPLACE FUNCTION public.side_26_admin_list_policies()
RETURNS SETOF public.side_26_policy_documents LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF NOT public.side_24_is_owner_super_admin() THEN RAISE EXCEPTION 'Acceso exclusivo del Super Admin propietario.'; END IF;
  RETURN QUERY SELECT * FROM public.side_26_policy_documents ORDER BY policy_key,version_number DESC;
END; $$;

CREATE OR REPLACE FUNCTION public.side_26_save_policy_draft(p_policy_key text,p_title text,p_content_markdown text,p_requires_acceptance boolean DEFAULT true)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_id uuid; v_version integer;
BEGIN
  IF NOT public.side_24_is_owner_super_admin() THEN RAISE EXCEPTION 'Solo el Super Admin propietario puede editar políticas.'; END IF;
  IF p_policy_key NOT IN ('terms','privacy','acceptable_use','restrictions') OR length(trim(coalesce(p_title,''))) NOT BETWEEN 5 AND 180 OR length(trim(coalesce(p_content_markdown,''))) NOT BETWEEN 50 AND 30000 THEN
    RAISE EXCEPTION 'Tipo, título o contenido de política no válidos.';
  END IF;
  SELECT id INTO v_id FROM public.side_26_policy_documents WHERE policy_key=p_policy_key AND status='draft' ORDER BY version_number DESC LIMIT 1;
  IF v_id IS NOT NULL THEN
    UPDATE public.side_26_policy_documents SET title=trim(p_title),content_markdown=trim(p_content_markdown),requires_acceptance=coalesce(p_requires_acceptance,true),updated_at=now() WHERE id=v_id;
  ELSE
    SELECT coalesce(max(version_number),0)+1 INTO v_version FROM public.side_26_policy_documents WHERE policy_key=p_policy_key;
    INSERT INTO public.side_26_policy_documents(policy_key,title,version_number,content_markdown,requires_acceptance,created_by)
    VALUES(p_policy_key,trim(p_title),v_version,trim(p_content_markdown),coalesce(p_requires_acceptance,true),public.side_current_user_id()) RETURNING id INTO v_id;
  END IF;
  INSERT INTO public.side_26_admin_events(actor_user_id,event_type,entity_type,entity_id,reason,details)
  VALUES(public.side_current_user_id(),'policy.draft_saved','policy',v_id::text,'Guardado de borrador legal',jsonb_build_object('policy_key',p_policy_key));
  RETURN v_id;
END; $$;

CREATE OR REPLACE FUNCTION public.side_26_update_policy_draft(p_policy_id uuid,p_title text,p_content_markdown text,p_requires_acceptance boolean DEFAULT true)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF NOT public.side_24_is_owner_super_admin() THEN RAISE EXCEPTION 'Solo el Super Admin propietario puede editar políticas.'; END IF;
  IF length(trim(coalesce(p_title,''))) NOT BETWEEN 5 AND 180 OR length(trim(coalesce(p_content_markdown,''))) NOT BETWEEN 50 AND 30000 THEN
    RAISE EXCEPTION 'Título o contenido de política no válidos.';
  END IF;
  UPDATE public.side_26_policy_documents SET title=trim(p_title),content_markdown=trim(p_content_markdown),
    requires_acceptance=coalesce(p_requires_acceptance,true),updated_at=now()
  WHERE id=p_policy_id AND status='draft';
  IF NOT FOUND THEN RAISE EXCEPTION 'Solo se puede editar un borrador.'; END IF;
  INSERT INTO public.side_26_admin_events(actor_user_id,event_type,entity_type,entity_id,reason)
  VALUES(public.side_current_user_id(),'policy.draft_updated','policy',p_policy_id::text,'Edición de borrador legal');
END; $$;

CREATE OR REPLACE FUNCTION public.side_26_publish_policy(p_policy_id uuid,p_effective_at timestamptz DEFAULT now())
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_key text; v_status text;
BEGIN
  IF NOT public.side_24_is_owner_super_admin() THEN RAISE EXCEPTION 'Solo el Super Admin propietario puede publicar políticas.'; END IF;
  SELECT policy_key,status INTO v_key,v_status FROM public.side_26_policy_documents WHERE id=p_policy_id FOR UPDATE;
  IF v_key IS NULL OR v_status<>'draft' THEN RAISE EXCEPTION 'Solo puede publicarse un borrador existente.'; END IF;
  UPDATE public.side_26_policy_documents SET status='archived',updated_at=now()
  WHERE policy_key=v_key AND status='published';
  UPDATE public.side_26_policy_documents SET status='published',effective_at=coalesce(p_effective_at,now()),published_at=now(),published_by=public.side_current_user_id(),updated_at=now()
  WHERE id=p_policy_id;
  INSERT INTO public.side_26_admin_events(actor_user_id,event_type,entity_type,entity_id,reason,details)
  VALUES(public.side_current_user_id(),'policy.published','policy',p_policy_id::text,'Publicación de política revisada',jsonb_build_object('policy_key',v_key));
END; $$;

CREATE OR REPLACE FUNCTION public.side_26_list_published_policies()
RETURNS TABLE(policy_id uuid,policy_key text,title text,version_number integer,content_markdown text,requires_acceptance boolean,accepted_at timestamptz,published_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF NOT public.side_26_is_current_account_active() THEN RAISE EXCEPTION 'La cuenta no está habilitada.'; END IF;
  RETURN QUERY SELECT p.id,p.policy_key,p.title,p.version_number,p.content_markdown,p.requires_acceptance,a.accepted_at,p.published_at
  FROM public.side_26_policy_documents p
  LEFT JOIN public.side_26_policy_acceptances a ON a.policy_id=p.id AND a.user_id=public.side_current_user_id()
  WHERE p.status='published' AND p.effective_at<=now()
  ORDER BY p.policy_key;
END; $$;

CREATE OR REPLACE FUNCTION public.side_26_accept_policy(p_policy_id uuid)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_accepted timestamptz; v_user uuid;
BEGIN
  IF NOT public.side_26_is_current_account_active() THEN RAISE EXCEPTION 'La cuenta no está habilitada.'; END IF;
  v_user:=public.side_current_user_id();
  IF NOT EXISTS(SELECT 1 FROM public.side_26_policy_documents WHERE id=p_policy_id AND status='published' AND effective_at<=now() AND requires_acceptance=true) THEN
    RAISE EXCEPTION 'La política no está publicada o no requiere aceptación.';
  END IF;
  INSERT INTO public.side_26_policy_acceptances(policy_id,user_id) VALUES(p_policy_id,v_user)
  ON CONFLICT(policy_id,user_id) DO NOTHING;
  SELECT accepted_at INTO v_accepted FROM public.side_26_policy_acceptances WHERE policy_id=p_policy_id AND user_id=v_user;
  RETURN v_accepted;
END; $$;

CREATE OR REPLACE FUNCTION public.side_26_list_admin_events(p_limit integer DEFAULT 50)
RETURNS SETOF public.side_26_admin_events LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF NOT public.side_24_is_owner_super_admin() THEN RAISE EXCEPTION 'Acceso exclusivo del Super Admin propietario.'; END IF;
  RETURN QUERY SELECT * FROM public.side_26_admin_events ORDER BY created_at DESC LIMIT greatest(1,least(coalesce(p_limit,50),200));
END; $$;

-- Borradores iniciales. No se publican automáticamente: requieren datos reales y revisión jurídica.
INSERT INTO public.side_26_policy_documents(policy_key,title,version_number,content_markdown,status,requires_acceptance)
VALUES
('terms','Términos y condiciones de uso de SIDE',1,'BORRADOR PARA REVISIÓN JURÍDICA. Completa la identidad y domicilio del operador de SIDE, alcance del servicio, disponibilidad, licencias, pagos, renovaciones, cancelaciones, soporte, propiedad intelectual, limitación de responsabilidad, ley aplicable y procedimiento de contacto. No publiques este documento hasta completar y revisar sus datos.', 'draft',true),
('privacy','Aviso de privacidad de SIDE',1,'BORRADOR PARA REVISIÓN JURÍDICA. Completa la identidad del responsable, datos personales tratados, finalidades, transferencias, conservación, medidas de seguridad, derechos de las personas, canal de solicitudes y cambios al aviso. Describe con precisión los proveedores y servicios conectados a SIDE. No publiques este documento sin revisión jurídica y de privacidad.', 'draft',true),
('acceptable_use','Política de uso aceptable de SIDE',1,'BORRADOR PARA REVISIÓN. Define usos permitidos, responsabilidades de administradores y usuarios, titularidad de los datos, uso de automatización, reporte de incidentes, cooperación con investigaciones legítimas y medidas proporcionales ante incumplimientos. No publiques hasta completar el alcance operativo.', 'draft',true),
('restrictions','Política de restricciones y actividades prohibidas',1,'BORRADOR PARA REVISIÓN. Prohíbe el uso de SIDE para actividades ilícitas, fraude, suplantación, acceso no autorizado, extracción de datos ajenos, distribución de malware, acoso, explotación de vulnerabilidades o vulneración de derechos. Define revisión de reportes, preservación de evidencia, notificación cuando sea legalmente posible, suspensión proporcional y proceso de apelación. No publiques hasta revisar el texto.', 'draft',true)
ON CONFLICT(policy_key,version_number) DO NOTHING;

-- SIDE 2.6 | Decisiones colaborativas y votación directa
-- Tablas normalizadas: los votos nunca se guardan en localStorage ni en JSONB de workspace.

CREATE TABLE IF NOT EXISTS public.side_26_decision_polls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  decision_id bigint NOT NULL CHECK (decision_id > 0),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 3 AND 160),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 1200),
  voting_rule text NOT NULL CHECK (voting_rule IN ('simple_majority','absolute_majority','unanimous')),
  ballot_mode text NOT NULL CHECK (ballot_mode IN ('secret','named')),
  close_mode text NOT NULL CHECK (close_mode IN ('all_voted','deadline','manual')),
  quorum_percent numeric(5,2) NOT NULL DEFAULT 50 CHECK (quorum_percent BETWEEN 0 AND 100),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed','cancelled')),
  closes_at timestamptz,
  total_eligible integer NOT NULL DEFAULT 0 CHECK (total_eligible >= 0),
  result jsonb,
  created_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  CONSTRAINT side_26_poll_deadline_mode CHECK ((close_mode = 'deadline' AND closes_at IS NOT NULL) OR (close_mode <> 'deadline' AND closes_at IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_side_26_decision_polls_org_decision
  ON public.side_26_decision_polls(organization_id, decision_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_side_26_decision_polls_open_deadline
  ON public.side_26_decision_polls(closes_at) WHERE status='open' AND close_mode='deadline';

CREATE TABLE IF NOT EXISTS public.side_26_decision_poll_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id uuid NOT NULL REFERENCES public.side_26_decision_polls(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  label text NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 180),
  sort_order integer NOT NULL CHECK (sort_order BETWEEN 1 AND 6),
  UNIQUE(poll_id,id),
  UNIQUE(poll_id,sort_order)
);

CREATE TABLE IF NOT EXISTS public.side_26_decision_poll_eligible (
  poll_id uuid NOT NULL REFERENCES public.side_26_decision_polls(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  eligible_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(poll_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_side_26_poll_eligible_org_user
  ON public.side_26_decision_poll_eligible(organization_id,user_id);

CREATE TABLE IF NOT EXISTS public.side_26_decision_poll_votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id uuid NOT NULL,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  option_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT side_26_one_vote_per_user UNIQUE(poll_id,user_id),
  CONSTRAINT side_26_poll_vote_eligible_fk FOREIGN KEY(poll_id,user_id)
    REFERENCES public.side_26_decision_poll_eligible(poll_id,user_id) ON DELETE RESTRICT,
  CONSTRAINT side_26_poll_vote_option_fk FOREIGN KEY(poll_id,option_id)
    REFERENCES public.side_26_decision_poll_options(poll_id,id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_side_26_poll_votes_poll ON public.side_26_decision_poll_votes(poll_id,option_id);

CREATE TABLE IF NOT EXISTS public.side_26_decision_poll_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id uuid NOT NULL REFERENCES public.side_26_decision_polls(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  author_user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  comment_text text NOT NULL CHECK (length(trim(comment_text)) BETWEEN 3 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_side_26_poll_comments_poll ON public.side_26_decision_poll_comments(poll_id,created_at);

CREATE TABLE IF NOT EXISTS public.side_26_decision_poll_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id uuid REFERENCES public.side_26_decision_polls(id) ON DELETE SET NULL,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (length(trim(event_type)) BETWEEN 3 AND 100),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_side_26_poll_events_org_created
  ON public.side_26_decision_poll_events(organization_id,created_at DESC);

ALTER TABLE public.side_26_decision_polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_26_decision_poll_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_26_decision_poll_eligible ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_26_decision_poll_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_26_decision_poll_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_26_decision_poll_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.side_26_decision_polls,public.side_26_decision_poll_options,
  public.side_26_decision_poll_eligible,public.side_26_decision_poll_votes,
  public.side_26_decision_poll_comments,public.side_26_decision_poll_events
  FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.side_26_finalize_decision_poll(p_poll_id uuid,p_force boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
  v_poll public.side_26_decision_polls%ROWTYPE;
  v_actor uuid;
  v_eligible integer;
  v_votes integer;
  v_top_count integer;
  v_top_ties integer;
  v_winner_id uuid;
  v_winner_label text;
  v_options jsonb;
  v_named_votes jsonb := '[]'::jsonb;
  v_outcome text;
  v_label text;
  v_participation numeric(6,2);
  v_result jsonb;
BEGIN
  SELECT * INTO v_poll FROM public.side_26_decision_polls WHERE id=p_poll_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Votación no encontrada.'; END IF;
  IF v_poll.status <> 'open' THEN RETURN coalesce(v_poll.result,jsonb_build_object('outcome','already_closed')); END IF;
  v_actor:=public.side_current_user_id();

  IF p_force THEN
    IF v_actor IS NULL OR NOT public.side_is_org_member(v_poll.organization_id) OR (v_poll.created_by <> v_actor AND NOT public.side_has_org_role(v_poll.organization_id,ARRAY['owner','admin','manager']::text[])) THEN
      RAISE EXCEPTION 'Solo quien creó la votación o un responsable de la organización puede cerrarla manualmente.';
    END IF;
  ELSE
    IF v_poll.close_mode='manual' THEN RETURN jsonb_build_object('status','open','reason','manual_close_required'); END IF;
    IF v_poll.close_mode='deadline' AND (v_poll.closes_at IS NULL OR v_poll.closes_at > now()) THEN
      RETURN jsonb_build_object('status','open','reason','deadline_not_reached');
    END IF;
    IF v_poll.close_mode='all_voted' THEN
      SELECT count(*) INTO v_votes FROM public.side_26_decision_poll_votes WHERE poll_id=p_poll_id;
      IF v_votes < v_poll.total_eligible THEN RETURN jsonb_build_object('status','open','reason','waiting_for_all_votes'); END IF;
    END IF;
  END IF;

  SELECT count(*) INTO v_eligible FROM public.side_26_decision_poll_eligible WHERE poll_id=p_poll_id;
  SELECT count(*) INTO v_votes FROM public.side_26_decision_poll_votes WHERE poll_id=p_poll_id;
  v_participation:=CASE WHEN v_eligible=0 THEN 0 ELSE round(100.0*v_votes/v_eligible,2) END;

  WITH option_counts AS (
    SELECT o.id,o.label,o.sort_order,count(v.id)::integer AS vote_count
    FROM public.side_26_decision_poll_options o
    LEFT JOIN public.side_26_decision_poll_votes v ON v.poll_id=o.poll_id AND v.option_id=o.id
    WHERE o.poll_id=p_poll_id
    GROUP BY o.id,o.label,o.sort_order
  )
  SELECT
    coalesce(jsonb_agg(jsonb_build_object(
      'option_id',id,'label',label,'votes',vote_count,
      'percent',CASE WHEN v_votes=0 THEN 0 ELSE round(100.0*vote_count/v_votes,2) END
    ) ORDER BY sort_order),'[]'::jsonb),
    coalesce(max(vote_count),0),
    count(*) FILTER (WHERE vote_count=(SELECT max(oc2.vote_count) FROM option_counts oc2))
  INTO v_options,v_top_count,v_top_ties
  FROM option_counts;

  WITH option_counts AS (
    SELECT o.id,o.label,o.sort_order,count(v.id)::integer AS vote_count
    FROM public.side_26_decision_poll_options o
    LEFT JOIN public.side_26_decision_poll_votes v ON v.poll_id=o.poll_id AND v.option_id=o.id
    WHERE o.poll_id=p_poll_id GROUP BY o.id,o.label,o.sort_order
  )
  SELECT id,label INTO v_winner_id,v_winner_label FROM option_counts
  ORDER BY vote_count DESC,sort_order ASC LIMIT 1;

  IF v_votes=0 THEN v_outcome:='no_votes';
  ELSIF v_eligible=0 THEN v_outcome:='no_eligible';
  ELSIF v_participation < v_poll.quorum_percent THEN v_outcome:='no_quorum';
  ELSIF v_top_ties>1 THEN v_outcome:='tie';
  ELSIF v_poll.voting_rule='simple_majority' AND v_top_count <= v_votes/2.0 THEN v_outcome:='no_majority';
  ELSIF v_poll.voting_rule='absolute_majority' AND v_top_count <= v_eligible/2.0 THEN v_outcome:='no_majority';
  ELSIF v_poll.voting_rule='unanimous' AND (v_votes<>v_eligible OR v_top_count<>v_eligible) THEN v_outcome:='no_unanimity';
  ELSE v_outcome:='decision'; END IF;

  v_label:=CASE v_outcome
    WHEN 'decision' THEN 'Decisión tomada'
    WHEN 'tie' THEN 'Empate: se requiere segunda vuelta'
    WHEN 'no_quorum' THEN 'No se alcanzó el quórum mínimo'
    WHEN 'no_majority' THEN 'No se alcanzó la mayoría requerida'
    WHEN 'no_unanimity' THEN 'No se alcanzó la unanimidad'
    WHEN 'no_eligible' THEN 'No hubo participantes elegibles'
    ELSE 'La votación terminó sin votos'
  END;

  IF v_poll.ballot_mode='named' THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'voter_email',u.email,'option_label',o.label,'voted_at',v.created_at
    ) ORDER BY u.email),'[]'::jsonb)
    INTO v_named_votes
    FROM public.side_26_decision_poll_votes v
    JOIN public.app_users u ON u.id=v.user_id
    JOIN public.side_26_decision_poll_options o ON o.id=v.option_id AND o.poll_id=v.poll_id
    WHERE v.poll_id=p_poll_id;
  END IF;

  v_result:=jsonb_build_object(
    'outcome',v_outcome,'outcome_label',v_label,
    'winner_option_id',CASE WHEN v_outcome='decision' THEN v_winner_id ELSE NULL END,
    'winner_label',CASE WHEN v_outcome='decision' THEN v_winner_label ELSE NULL END,
    'votes_cast',v_votes,'eligible_count',v_eligible,'participation_percent',v_participation,
    'options',v_options,'named_votes',v_named_votes,'closed_at',now()
  );
  UPDATE public.side_26_decision_polls SET status='closed',closed_at=now(),result=v_result WHERE id=p_poll_id;
  INSERT INTO public.side_26_decision_poll_events(poll_id,organization_id,actor_user_id,event_type,details)
  VALUES(p_poll_id,v_poll.organization_id,v_actor,'poll.closed',jsonb_build_object('outcome',v_outcome,'votes_cast',v_votes,'eligible_count',v_eligible,'automatic',NOT p_force));
  RETURN v_result;
END; $$;

CREATE OR REPLACE FUNCTION public.side_26_create_decision_poll(
  p_organization_id uuid,p_decision_id bigint,p_title text,p_description text,p_options jsonb,
  p_voting_rule text,p_ballot_mode text,p_close_mode text,p_closes_at timestamptz,p_quorum_percent numeric DEFAULT 50
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_actor uuid; v_poll uuid; v_option_count integer; v_unique_count integer; v_eligible integer;
BEGIN
  v_actor:=public.side_current_user_id();
  IF v_actor IS NULL OR NOT public.side_26_is_current_account_active() THEN RAISE EXCEPTION 'La cuenta no está habilitada.'; END IF;
  IF NOT public.side_is_org_member(p_organization_id) THEN RAISE EXCEPTION 'No perteneces a esta organización.'; END IF;
  IF p_decision_id IS NULL OR p_decision_id<=0 THEN RAISE EXCEPTION 'El expediente de decisión no es válido.'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.side_workspace_state w
    CROSS JOIN LATERAL jsonb_array_elements(coalesce(w.payload->'decisions','[]'::jsonb)) AS d(value)
    WHERE w.organization_id=p_organization_id AND d.value->>'id'=p_decision_id::text
  ) THEN RAISE EXCEPTION 'El expediente ya no existe en el espacio de trabajo de esta organización.'; END IF;
  IF length(trim(coalesce(p_title,''))) NOT BETWEEN 3 AND 160 OR length(coalesce(p_description,''))>1200 THEN RAISE EXCEPTION 'Título o contexto de votación no válidos.'; END IF;
  IF p_options IS NULL OR jsonb_typeof(p_options)<>'array' THEN RAISE EXCEPTION 'Las opciones deben enviarse como una lista.'; END IF;
  v_option_count:=jsonb_array_length(p_options);
  IF v_option_count<2 OR v_option_count>6 THEN RAISE EXCEPTION 'La votación requiere entre 2 y 6 opciones.'; END IF;
  SELECT count(DISTINCT lower(trim(x.value))) INTO v_unique_count FROM jsonb_array_elements_text(p_options) AS x(value);
  IF v_unique_count<>v_option_count OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(p_options) AS x(value) WHERE length(trim(x.value)) NOT BETWEEN 1 AND 180) THEN
    RAISE EXCEPTION 'Las opciones deben ser únicas y contener entre 1 y 180 caracteres.';
  END IF;
  IF p_voting_rule NOT IN ('simple_majority','absolute_majority','unanimous') OR p_ballot_mode NOT IN ('secret','named') OR p_close_mode NOT IN ('all_voted','deadline','manual') THEN
    RAISE EXCEPTION 'La regla, el tipo de voto o el cierre no son válidos.';
  END IF;
  IF p_quorum_percent IS NULL OR p_quorum_percent<0 OR p_quorum_percent>100 THEN RAISE EXCEPTION 'El quórum debe estar entre 0 y 100.'; END IF;
  IF (p_close_mode='deadline' AND (p_closes_at IS NULL OR p_closes_at<=now() OR p_closes_at>now()+interval '90 days'))
     OR (p_close_mode<>'deadline' AND p_closes_at IS NOT NULL) THEN
    RAISE EXCEPTION 'La fecha límite debe estar entre ahora y los próximos 90 días y solo se usa en el cierre por plazo.';
  END IF;

  INSERT INTO public.side_26_decision_polls(organization_id,decision_id,title,description,voting_rule,ballot_mode,close_mode,quorum_percent,closes_at,created_by)
  VALUES(p_organization_id,p_decision_id,trim(p_title),trim(coalesce(p_description,'')),p_voting_rule,p_ballot_mode,p_close_mode,p_quorum_percent,p_closes_at,v_actor)
  RETURNING id INTO v_poll;

  INSERT INTO public.side_26_decision_poll_eligible(poll_id,organization_id,user_id)
  SELECT v_poll,p_organization_id,m.user_id
  FROM public.organization_memberships m
  JOIN public.app_users u ON u.id=m.user_id AND u.is_active=true
  WHERE m.organization_id=p_organization_id
  ON CONFLICT(poll_id,user_id) DO NOTHING;
  SELECT count(*) INTO v_eligible FROM public.side_26_decision_poll_eligible WHERE poll_id=v_poll;
  IF v_eligible=0 OR NOT EXISTS(SELECT 1 FROM public.side_26_decision_poll_eligible WHERE poll_id=v_poll AND user_id=v_actor) THEN
    RAISE EXCEPTION 'No se pudo determinar una lista válida de participantes activos.';
  END IF;
  UPDATE public.side_26_decision_polls SET total_eligible=v_eligible WHERE id=v_poll;

  INSERT INTO public.side_26_decision_poll_options(poll_id,organization_id,label,sort_order)
  SELECT v_poll,p_organization_id,trim(x.value),x.ordinality::integer
  FROM jsonb_array_elements_text(p_options) WITH ORDINALITY AS x(value,ordinality);

  INSERT INTO public.side_26_decision_poll_events(poll_id,organization_id,actor_user_id,event_type,details)
  VALUES(v_poll,p_organization_id,v_actor,'poll.created',jsonb_build_object('decision_id',p_decision_id,'eligible_count',v_eligible,'options',v_option_count));
  RETURN v_poll;
END; $$;

CREATE OR REPLACE FUNCTION public.side_26_list_decision_polls(p_organization_id uuid,p_decision_id bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_actor uuid; v_poll_id uuid; v_result jsonb;
BEGIN
  v_actor:=public.side_current_user_id();
  IF v_actor IS NULL OR NOT public.side_26_is_current_account_active() THEN RAISE EXCEPTION 'La cuenta no está habilitada.'; END IF;
  IF NOT public.side_is_org_member(p_organization_id) THEN RAISE EXCEPTION 'No perteneces a esta organización.'; END IF;

  FOR v_poll_id IN SELECT id FROM public.side_26_decision_polls
    WHERE organization_id=p_organization_id AND decision_id=p_decision_id AND status='open'
      AND close_mode='deadline' AND closes_at<=now()
  LOOP
    PERFORM public.side_26_finalize_decision_poll(v_poll_id,false);
  END LOOP;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id',p.id,'title',p.title,'description',p.description,'voting_rule',p.voting_rule,
    'ballot_mode',p.ballot_mode,'close_mode',p.close_mode,'quorum_percent',p.quorum_percent,
    'status',p.status,'closes_at',p.closes_at,'created_at',p.created_at,
    'eligible_count',p.total_eligible,
    'votes_count',(SELECT count(*) FROM public.side_26_decision_poll_votes v WHERE v.poll_id=p.id),
    'has_voted',EXISTS(SELECT 1 FROM public.side_26_decision_poll_votes v WHERE v.poll_id=p.id AND v.user_id=v_actor),
    'is_eligible',EXISTS(SELECT 1 FROM public.side_26_decision_poll_eligible e WHERE e.poll_id=p.id AND e.user_id=v_actor),
    'can_close',(p.created_by=v_actor OR public.side_has_org_role(p.organization_id,ARRAY['owner','admin','manager']::text[])),
    'options',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',o.id,'label',o.label,'sort_order',o.sort_order) ORDER BY o.sort_order),'[]'::jsonb) FROM public.side_26_decision_poll_options o WHERE o.poll_id=p.id),
    'comments',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',c.id,'author_email',u.email,'comment_text',c.comment_text,'created_at',c.created_at) ORDER BY c.created_at),'[]'::jsonb)
      FROM public.side_26_decision_poll_comments c JOIN public.app_users u ON u.id=c.author_user_id WHERE c.poll_id=p.id),
    'result',CASE WHEN p.status='closed' THEN p.result ELSE NULL END
  ) ORDER BY p.created_at DESC),'[]'::jsonb)
  INTO v_result
  FROM public.side_26_decision_polls p
  WHERE p.organization_id=p_organization_id AND p.decision_id=p_decision_id;
  RETURN v_result;
END; $$;

CREATE OR REPLACE FUNCTION public.side_26_cast_decision_vote(p_poll_id uuid,p_option_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_poll public.side_26_decision_polls%ROWTYPE; v_actor uuid; v_votes integer; v_result jsonb;
BEGIN
  v_actor:=public.side_current_user_id();
  IF v_actor IS NULL OR NOT public.side_26_is_current_account_active() THEN RAISE EXCEPTION 'La cuenta no está habilitada.'; END IF;
  SELECT * INTO v_poll FROM public.side_26_decision_polls WHERE id=p_poll_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Votación no encontrada.'; END IF;
  IF v_poll.status<>'open' THEN RAISE EXCEPTION 'La votación ya está cerrada.'; END IF;
  IF NOT public.side_is_org_member(v_poll.organization_id) OR NOT EXISTS(SELECT 1 FROM public.side_26_decision_poll_eligible e WHERE e.poll_id=p_poll_id AND e.user_id=v_actor) THEN
    RAISE EXCEPTION 'No formas parte de la lista de participantes de esta votación.';
  END IF;
  IF v_poll.close_mode='deadline' AND v_poll.closes_at<=now() THEN
    v_result:=public.side_26_finalize_decision_poll(p_poll_id,false);
    RETURN jsonb_build_object('status','closed','result',v_result);
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.side_26_decision_poll_options o WHERE o.poll_id=p_poll_id AND o.id=p_option_id) THEN
    RAISE EXCEPTION 'La opción seleccionada no pertenece a esta votación.';
  END IF;
  BEGIN
    INSERT INTO public.side_26_decision_poll_votes(poll_id,organization_id,user_id,option_id)
    VALUES(p_poll_id,v_poll.organization_id,v_actor,p_option_id);
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'Ya emitiste tu voto en esta votación. Cada participante tiene un solo voto.';
  END;
  INSERT INTO public.side_26_decision_poll_events(poll_id,organization_id,actor_user_id,event_type,details)
  VALUES(p_poll_id,v_poll.organization_id,v_actor,'poll.vote_cast',jsonb_build_object('ballot_mode',v_poll.ballot_mode));

  SELECT count(*) INTO v_votes FROM public.side_26_decision_poll_votes WHERE poll_id=p_poll_id;
  IF v_poll.close_mode='all_voted' AND v_votes>=v_poll.total_eligible THEN
    v_result:=public.side_26_finalize_decision_poll(p_poll_id,false);
  ELSE
    v_result:=jsonb_build_object('status','open','votes_cast',v_votes,'eligible_count',v_poll.total_eligible);
  END IF;
  RETURN v_result;
END; $$;

CREATE OR REPLACE FUNCTION public.side_26_add_decision_poll_comment(p_poll_id uuid,p_comment text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_poll public.side_26_decision_polls%ROWTYPE; v_actor uuid; v_comment_id uuid;
BEGIN
  v_actor:=public.side_current_user_id();
  IF v_actor IS NULL OR NOT public.side_26_is_current_account_active() THEN RAISE EXCEPTION 'La cuenta no está habilitada.'; END IF;
  SELECT * INTO v_poll FROM public.side_26_decision_polls WHERE id=p_poll_id FOR UPDATE;
  IF NOT FOUND OR v_poll.status<>'open' THEN RAISE EXCEPTION 'Solo se puede comentar en una votación abierta.'; END IF;
  IF NOT public.side_is_org_member(v_poll.organization_id) OR NOT EXISTS(SELECT 1 FROM public.side_26_decision_poll_eligible e WHERE e.poll_id=p_poll_id AND e.user_id=v_actor) THEN
    RAISE EXCEPTION 'No formas parte de la lista de participantes de esta votación.';
  END IF;
  IF length(trim(coalesce(p_comment,''))) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'El comentario debe contener entre 3 y 1000 caracteres.'; END IF;
  INSERT INTO public.side_26_decision_poll_comments(poll_id,organization_id,author_user_id,comment_text)
  VALUES(p_poll_id,v_poll.organization_id,v_actor,trim(p_comment)) RETURNING id INTO v_comment_id;
  INSERT INTO public.side_26_decision_poll_events(poll_id,organization_id,actor_user_id,event_type,details)
  VALUES(p_poll_id,v_poll.organization_id,v_actor,'poll.comment_added',jsonb_build_object('comment_id',v_comment_id));
  RETURN v_comment_id;
END; $$;

CREATE OR REPLACE FUNCTION public.side_26_close_decision_poll(p_poll_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF NOT public.side_26_is_current_account_active() THEN RAISE EXCEPTION 'La cuenta no está habilitada.'; END IF;
  RETURN public.side_26_finalize_decision_poll(p_poll_id,true);
END; $$;

-- Las tablas solo se consultan y modifican mediante RPC con comprobaciones de pertenencia.
REVOKE ALL ON FUNCTION public.side_26_finalize_decision_poll(uuid,boolean) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.side_26_create_decision_poll(uuid,bigint,text,text,jsonb,text,text,text,timestamptz,numeric) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_26_list_decision_polls(uuid,bigint) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_26_cast_decision_vote(uuid,uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_26_add_decision_poll_comment(uuid,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_26_close_decision_poll(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.side_26_create_decision_poll(uuid,bigint,text,text,jsonb,text,text,text,timestamptz,numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_26_list_decision_polls(uuid,bigint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_26_cast_decision_vote(uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_26_add_decision_poll_comment(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_26_close_decision_poll(uuid) TO authenticated;

-- Permisos: las operaciones sensibles solo existen por RPC y se verifican en servidor.
REVOKE ALL ON FUNCTION public.side_26_is_current_account_active() FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_26_check_account_access() FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_26_super_admin_overview() FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_26_global_org_snapshot(uuid,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_26_global_module_rows(uuid,text,text,integer) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_26_set_account_status(uuid,boolean,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_26_update_license_plan(text,text,text,numeric,text,boolean) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_26_admin_list_policies() FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_26_save_policy_draft(text,text,text,boolean) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_26_update_policy_draft(uuid,text,text,boolean) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_26_publish_policy(uuid,timestamptz) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_26_list_published_policies() FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_26_accept_policy(uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_26_list_admin_events(integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.side_26_is_current_account_active() TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_26_check_account_access() TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_26_super_admin_overview() TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_26_global_org_snapshot(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_26_global_module_rows(uuid,text,text,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_26_set_account_status(uuid,boolean,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_26_update_license_plan(text,text,text,numeric,text,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_26_admin_list_policies() TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_26_save_policy_draft(text,text,text,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_26_update_policy_draft(uuid,text,text,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_26_publish_policy(uuid,timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_26_list_published_policies() TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_26_accept_policy(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_26_list_admin_events(integer) TO authenticated;

COMMIT;
