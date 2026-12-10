-- SIDE 2.7.0 — Migración integral multiempresa y departamental
-- Basada en el esquema desplegado compartido por el usuario (diagnóstico 2026-12-01).
-- Idempotente en creación de objetos. Cambia políticas existentes para retirar
-- lecturas generales por membresía y exigir permisos departamentales.
-- No elimina filas ni modifica contenidos históricos.

BEGIN;

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- -----------------------------------------------------------------------------
-- 1. Catálogo de departamentos por organización
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.side_departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  department_code text NOT NULL,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  is_system boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT side_departments_code_format CHECK (department_code ~ '^[a-z][a-z0-9_]{1,49}$'),
  CONSTRAINT side_departments_name_length CHECK (length(trim(name)) BETWEEN 2 AND 100),
  CONSTRAINT side_departments_org_code_unique UNIQUE (organization_id, department_code),
  CONSTRAINT side_departments_org_id_unique UNIQUE (organization_id, id)
);

CREATE INDEX IF NOT EXISTS side_departments_org_active_idx
  ON public.side_departments(organization_id, is_active, name);

-- -----------------------------------------------------------------------------
-- 2. Membresías departamentales. No heredan acceso automático por ser owner.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.side_department_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  department_id uuid NOT NULL,
  user_id uuid NOT NULL,
  department_role text NOT NULL DEFAULT 'member',
  permissions jsonb NOT NULL DEFAULT '{"view":true,"create":false,"edit":false,"delete":false,"approve":false,"manage_members":false,"publish_kpi":false,"export":false}'::jsonb,
  status text NOT NULL DEFAULT 'active',
  invited_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT side_department_memberships_department_fk
    FOREIGN KEY (organization_id, department_id)
    REFERENCES public.side_departments(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT side_department_memberships_org_member_fk
    FOREIGN KEY (organization_id, user_id)
    REFERENCES public.organization_memberships(organization_id, user_id) ON DELETE CASCADE,
  CONSTRAINT side_department_memberships_unique UNIQUE (organization_id, department_id, user_id),
  CONSTRAINT side_department_memberships_role_check
    CHECK (department_role IN ('director','manager','supervisor','member','viewer','security_officer')),
  CONSTRAINT side_department_memberships_status_check
    CHECK (status IN ('active','suspended')),
  CONSTRAINT side_department_memberships_permissions_check
    CHECK (jsonb_typeof(permissions) = 'object')
);

CREATE INDEX IF NOT EXISTS side_department_memberships_user_idx
  ON public.side_department_memberships(user_id, status, organization_id);
CREATE INDEX IF NOT EXISTS side_department_memberships_department_idx
  ON public.side_department_memberships(organization_id, department_id, status);

-- -----------------------------------------------------------------------------
-- 3. Invitaciones individuales. Separadas de side_activation_tokens (licencias).
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.side_department_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  department_id uuid NOT NULL,
  invited_email text NOT NULL,
  department_role text NOT NULL DEFAULT 'member',
  permissions jsonb NOT NULL,
  token_hash text NOT NULL UNIQUE,
  token_hint text NOT NULL,
  status text NOT NULL DEFAULT 'created',
  invited_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  expires_at timestamptz NOT NULL,
  sent_at timestamptz,
  email_provider text,
  provider_message_id text,
  send_error text,
  redeemed_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  redeemed_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT side_department_invites_department_fk
    FOREIGN KEY (organization_id, department_id)
    REFERENCES public.side_departments(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT side_department_invites_email_check
    CHECK (invited_email = lower(trim(invited_email)) AND position('@' IN invited_email) > 1),
  CONSTRAINT side_department_invites_role_check
    CHECK (department_role IN ('director','manager','supervisor','member','viewer','security_officer')),
  CONSTRAINT side_department_invites_status_check
    CHECK (status IN ('created','sent','redeemed','expired','revoked')),
  CONSTRAINT side_department_invites_hash_check CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  CONSTRAINT side_department_invites_hint_check CHECK (length(token_hint) = 6),
  CONSTRAINT side_department_invites_permissions_check CHECK (jsonb_typeof(permissions) = 'object'),
  CONSTRAINT side_department_invites_expiry_check CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS side_department_invites_org_idx
  ON public.side_department_invites(organization_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS side_department_invites_email_idx
  ON public.side_department_invites(invited_email, status, expires_at);

-- -----------------------------------------------------------------------------
-- 4. Registros internos por departamento. No se comparte el JSONB entre áreas.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.side_department_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  department_id uuid NOT NULL,
  record_type text NOT NULL DEFAULT 'activity',
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'open',
  data_classification text NOT NULL DEFAULT 'internal',
  content jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  updated_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT side_department_records_department_fk
    FOREIGN KEY (organization_id, department_id)
    REFERENCES public.side_departments(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT side_department_records_title_check CHECK (length(trim(title)) BETWEEN 2 AND 180),
  CONSTRAINT side_department_records_description_check CHECK (length(description) <= 5000),
  CONSTRAINT side_department_records_type_check
    CHECK (record_type IN ('activity','task','incident','request','project','document_reference','other','hr_employee','hr_recruitment','hr_attendance','hr_training','production_order','production_batch','material_request','security_incident','access_review','security_control','purchase_request','purchase_order','supplier_record','sales_lead','sales_order','customer_followup','inventory_item','inventory_movement','stock_alert','shipment','delivery','route_incident','quality_inspection','nonconformity','corrective_action','asset','maintenance_order','preventive_task','administrative_task','administrative_policy')),
  CONSTRAINT side_department_records_status_check
    CHECK (status IN ('open','in_progress','blocked','completed','cancelled')),
  CONSTRAINT side_department_records_classification_check
    CHECK (data_classification IN ('public','internal','confidential','restricted')),
  CONSTRAINT side_department_records_content_check CHECK (jsonb_typeof(content) = 'object')
);

CREATE INDEX IF NOT EXISTS side_department_records_lookup_idx
  ON public.side_department_records(organization_id, department_id, status, updated_at DESC);

-- -----------------------------------------------------------------------------
-- 5. Colaboración entre áreas mediante solicitudes explícitas, no lectura cruzada.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.side_department_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  source_department_id uuid NOT NULL,
  target_department_id uuid NOT NULL,
  request_type text NOT NULL DEFAULT 'collaboration',
  title text NOT NULL,
  message text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  response_message text,
  requested_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  responded_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  due_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT side_department_requests_source_fk
    FOREIGN KEY (organization_id, source_department_id)
    REFERENCES public.side_departments(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT side_department_requests_target_fk
    FOREIGN KEY (organization_id, target_department_id)
    REFERENCES public.side_departments(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT side_department_requests_distinct CHECK (source_department_id <> target_department_id),
  CONSTRAINT side_department_requests_title_check CHECK (length(trim(title)) BETWEEN 3 AND 180),
  CONSTRAINT side_department_requests_message_check CHECK (length(trim(message)) BETWEEN 5 AND 5000),
  CONSTRAINT side_department_requests_status_check
    CHECK (status IN ('pending','in_progress','approved','rejected','completed','cancelled'))
);

CREATE INDEX IF NOT EXISTS side_department_requests_inbox_idx
  ON public.side_department_requests(organization_id, target_department_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS side_department_requests_outbox_idx
  ON public.side_department_requests(organization_id, source_department_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 6. KPIs publicados para la vista ejecutiva. No incluye expedientes ni registros.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.side_department_kpis (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  department_id uuid NOT NULL,
  metric_code text NOT NULL,
  label text NOT NULL,
  metric_value numeric(20,4) NOT NULL,
  unit text NOT NULL DEFAULT '',
  period_start date NOT NULL,
  display_to_owner boolean NOT NULL DEFAULT true,
  published_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT side_department_kpis_department_fk
    FOREIGN KEY (organization_id, department_id)
    REFERENCES public.side_departments(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT side_department_kpis_code_check CHECK (metric_code ~ '^[a-z][a-z0-9_]{1,59}$'),
  CONSTRAINT side_department_kpis_label_check CHECK (length(trim(label)) BETWEEN 2 AND 120),
  CONSTRAINT side_department_kpis_unit_check CHECK (length(unit) <= 30),
  CONSTRAINT side_department_kpis_unique UNIQUE (organization_id, department_id, metric_code, period_start)
);

CREATE INDEX IF NOT EXISTS side_department_kpis_owner_idx
  ON public.side_department_kpis(organization_id, display_to_owner, period_start DESC);

-- -----------------------------------------------------------------------------
-- 7. Auditoría departamental: metadatos, nunca contenido privado de los registros.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.side_department_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  department_id uuid,
  actor_user_id uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT side_department_audit_department_org_fk FOREIGN KEY (organization_id, department_id)
    REFERENCES public.side_departments(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT side_department_audit_action_check CHECK (length(trim(action)) BETWEEN 2 AND 100),
  CONSTRAINT side_department_audit_entity_check CHECK (length(trim(entity_type)) BETWEEN 2 AND 80)
);
CREATE INDEX IF NOT EXISTS side_department_audit_org_idx
  ON public.side_department_audit(organization_id, occurred_at DESC);

CREATE OR REPLACE FUNCTION public.side_27_guard_department_deactivation()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE v_other_active integer;
BEGIN
  IF OLD.is_active=true AND NEW.is_active=false THEN
    SELECT count(*) INTO v_other_active
    FROM public.side_departments d
    WHERE d.organization_id=OLD.organization_id AND d.id<>OLD.id AND d.is_active=true;
    IF v_other_active=0 THEN
      RAISE EXCEPTION 'Cada empresa debe conservar al menos un departamento activo.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.side_27_audit_department_status()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
BEGIN
  IF OLD.is_active IS DISTINCT FROM NEW.is_active THEN
    INSERT INTO public.side_department_audit(organization_id,department_id,actor_user_id,action,entity_type,entity_id)
    VALUES(NEW.organization_id,NEW.id,public.side_current_user_id(),
      CASE WHEN NEW.is_active THEN 'department.activated' ELSE 'department.deactivated' END,
      'department',NEW.id::text);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS side_27_department_deactivation_guard ON public.side_departments;
CREATE TRIGGER side_27_department_deactivation_guard
BEFORE UPDATE OF is_active ON public.side_departments
FOR EACH ROW EXECUTE FUNCTION public.side_27_guard_department_deactivation();

DROP TRIGGER IF EXISTS side_27_department_status_audit ON public.side_departments;
CREATE TRIGGER side_27_department_status_audit
AFTER UPDATE OF is_active ON public.side_departments
FOR EACH ROW EXECUTE FUNCTION public.side_27_audit_department_status();

-- -----------------------------------------------------------------------------
-- 8. Permisos y funciones de autorización. Ser miembro de la empresa NO concede
--    acceso a los datos de los departamentos. Tampoco owner ni admin lo heredan.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.side_27_can_manage_departments(p_organization_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
  SELECT public.side_has_org_role(p_organization_id, ARRAY['owner','admin']::text[]);
$$;

CREATE OR REPLACE FUNCTION public.side_27_has_department_permission(
  p_organization_id uuid,
  p_department_id uuid,
  p_action text
)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.side_department_memberships dm
    JOIN public.organization_memberships om
      ON om.organization_id = dm.organization_id AND om.user_id = dm.user_id
    JOIN public.side_departments d
      ON d.organization_id = dm.organization_id AND d.id = dm.department_id
    WHERE dm.organization_id = p_organization_id
      AND dm.department_id = p_department_id
      AND dm.user_id = public.side_current_user_id()
      AND dm.status = 'active'
      AND om.status = 'active'
      AND d.is_active = true
      AND p_action = ANY (ARRAY['view','create','edit','delete','approve','manage_members','publish_kpi','export']::text[])
      AND dm.permissions -> p_action = 'true'::jsonb
  );
$$;

CREATE OR REPLACE FUNCTION public.side_27_has_department_code_permission(
  p_organization_id uuid,
  p_department_code text,
  p_action text
)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.side_departments d
    WHERE d.organization_id = p_organization_id
      AND d.department_code = p_department_code
      AND public.side_27_has_department_permission(p_organization_id, d.id, p_action)
  );
$$;

CREATE OR REPLACE FUNCTION public.side_27_can_manage_department(
  p_organization_id uuid,
  p_department_id uuid
)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
  SELECT public.side_27_can_manage_departments(p_organization_id)
      OR public.side_27_has_department_permission(p_organization_id, p_department_id, 'manage_members');
$$;

CREATE OR REPLACE FUNCTION public.side_27_my_department_codes(p_organization_id uuid)
RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
  SELECT COALESCE(array_agg(d.department_code ORDER BY d.name), ARRAY[]::text[])
  FROM public.side_department_memberships dm
  JOIN public.organization_memberships om
    ON om.organization_id = dm.organization_id AND om.user_id = dm.user_id
  JOIN public.side_departments d
    ON d.organization_id = dm.organization_id AND d.id = dm.department_id
  WHERE dm.organization_id = p_organization_id
    AND dm.user_id = public.side_current_user_id()
    AND dm.status = 'active' AND om.status = 'active' AND d.is_active = true
    AND dm.permissions -> 'view' = 'true'::jsonb;
$$;

CREATE OR REPLACE FUNCTION public.side_27_my_department_access(p_organization_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'department_id',d.id,'department_code',d.department_code,'name',d.name,
    'department_role',dm.department_role,'permissions',dm.permissions
  ) ORDER BY d.name),'[]'::jsonb)
  FROM public.side_department_memberships dm
  JOIN public.organization_memberships om ON om.organization_id=dm.organization_id AND om.user_id=dm.user_id
  JOIN public.side_departments d ON d.organization_id=dm.organization_id AND d.id=dm.department_id
  WHERE dm.organization_id=p_organization_id AND dm.user_id=public.side_current_user_id()
    AND dm.status='active' AND om.status='active' AND d.is_active=true
    AND dm.permissions->'view'='true'::jsonb;
$$;

CREATE OR REPLACE FUNCTION public.side_27_organization_role(p_organization_id uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
  SELECT m.role FROM public.organization_memberships m
  WHERE m.organization_id = p_organization_id
    AND m.user_id = public.side_current_user_id()
    AND m.status = 'active'
  LIMIT 1;
$$;

-- -----------------------------------------------------------------------------
-- 9. Semilla de departamentos y trigger adicional (no reemplaza el trigger CORE).
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.side_27_seed_default_departments(p_organization_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
BEGIN
  INSERT INTO public.side_departments(organization_id, department_code, name, description)
  VALUES
    (p_organization_id,'human_resources','Recursos Humanos','Personal, asistencia, contratación, capacitación y desarrollo.'),
    (p_organization_id,'production','Producción','Órdenes, capacidad, materiales, rendimiento y procesos productivos.'),
    (p_organization_id,'accounting','Contabilidad','Catálogo de cuentas, pólizas y registros contables.'),
    (p_organization_id,'finance','Finanzas','Presupuestos, flujo de efectivo, ingresos, gastos y compromisos.'),
    (p_organization_id,'cybersecurity','Ciberseguridad','Accesos, sesiones, incidentes, auditoría y controles de seguridad.'),
    (p_organization_id,'purchasing','Compras','Proveedores, requisiciones, órdenes y abastecimiento.'),
    (p_organization_id,'sales','Ventas','Clientes, oportunidades, pedidos y seguimiento comercial.'),
    (p_organization_id,'inventory','Inventario','Existencias, movimientos, mínimos y valuación operativa.'),
    (p_organization_id,'logistics','Logística','Almacenes, envíos, entregas y coordinación de transporte.'),
    (p_organization_id,'quality','Calidad','Inspecciones, no conformidades y acciones correctivas.'),
    (p_organization_id,'maintenance','Mantenimiento','Activos, órdenes de mantenimiento y disponibilidad.'),
    (p_organization_id,'administration','Administración','Objetivos, planes administrativos, indicadores generales y gestión documental.')
  ON CONFLICT (organization_id, department_code) DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION public.side_27_after_organization_created()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
BEGIN
  PERFORM public.side_27_seed_default_departments(NEW.id);
  INSERT INTO public.budget_categories(organization_id,name,category_type,description,is_active)
  SELECT NEW.id, item.name, 'expense', 'Categoría inicial del control financiero SIDE 2.7', true
  FROM (VALUES
    ('Materia prima'),('Nómina'),('Transporte'),('Servicios'),('Comercialización'),
    ('Tecnología'),('Mantenimiento'),('Administración'),('Otros')
  ) AS item(name)
  ON CONFLICT (organization_id,name,category_type) DO UPDATE SET is_active=true, updated_at=now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS side_27_seed_departments_after_org_insert ON public.organizations;
CREATE TRIGGER side_27_seed_departments_after_org_insert
AFTER INSERT ON public.organizations
FOR EACH ROW EXECUTE FUNCTION public.side_27_after_organization_created();

SELECT public.side_27_seed_default_departments(id) FROM public.organizations;
INSERT INTO public.budget_categories(organization_id,name,category_type,description,is_active)
SELECT o.id, item.name, 'expense', 'Categoría inicial del control financiero SIDE 2.7', true
FROM public.organizations o
CROSS JOIN (VALUES
  ('Materia prima'),('Nómina'),('Transporte'),('Servicios'),('Comercialización'),
  ('Tecnología'),('Mantenimiento'),('Administración'),('Otros')
) AS item(name)
ON CONFLICT (organization_id,name,category_type) DO NOTHING;


-- -----------------------------------------------------------------------------
-- 10. Invitaciones departamentales: el código en claro se devuelve una sola vez.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.side_27_create_department_invite(
  p_organization_id uuid,
  p_department_id uuid,
  p_email text,
  p_department_role text DEFAULT 'member',
  p_permissions jsonb DEFAULT '{"view":true,"create":true,"edit":false,"delete":false,"approve":false,"manage_members":false,"publish_kpi":false,"export":false}'::jsonb,
  p_valid_days integer DEFAULT 7
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','extensions','pg_temp'
AS $$
DECLARE
  v_user uuid := public.side_current_user_id();
  v_email text := lower(trim(coalesce(p_email,'')));
  v_code text;
  v_id uuid;
  v_department_name text;
  v_org_name text;
  v_expires timestamptz;
  v_actor_permissions jsonb;
  v_is_org_manager boolean;
BEGIN
  IF auth.uid() IS NULL OR v_user IS NULL THEN RAISE EXCEPTION 'Inicia sesión en SIDE.'; END IF;
  v_is_org_manager := public.side_27_can_manage_departments(p_organization_id);
  IF NOT v_is_org_manager AND NOT public.side_27_can_manage_department(p_organization_id,p_department_id) THEN
    RAISE EXCEPTION 'No tienes permiso para invitar usuarios a este departamento.';
  END IF;
  IF NOT v_is_org_manager THEN
    SELECT dm.permissions INTO v_actor_permissions
    FROM public.side_department_memberships dm
    WHERE dm.organization_id=p_organization_id AND dm.department_id=p_department_id
      AND dm.user_id=v_user AND dm.status='active';
    IF p_department_role NOT IN ('member','viewer') THEN
      RAISE EXCEPTION 'Los administradores departamentales solo pueden invitar colaboradores o lectores.';
    END IF;
    IF COALESCE(p_permissions->'manage_members','false'::jsonb)='true'::jsonb
       OR COALESCE(p_permissions->'approve','false'::jsonb)='true'::jsonb
       OR COALESCE(p_permissions->'publish_kpi','false'::jsonb)='true'::jsonb THEN
      RAISE EXCEPTION 'Solo el propietario o administrador de la empresa puede delegar administración, aprobación o publicación de indicadores.';
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_each(COALESCE(p_permissions,'{}'::jsonb)) e
      WHERE e.value='true'::jsonb AND COALESCE(v_actor_permissions->e.key,'false'::jsonb)<>'true'::jsonb
    ) THEN RAISE EXCEPTION 'No puedes conceder permisos que tu propia cuenta no tiene.'; END IF;
  END IF;
  IF v_email !~ '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$' THEN RAISE EXCEPTION 'El correo no tiene un formato válido.'; END IF;
  IF p_department_role NOT IN ('director','manager','supervisor','member','viewer','security_officer') THEN RAISE EXCEPTION 'Rol departamental no válido.'; END IF;
  IF p_valid_days NOT BETWEEN 1 AND 14 THEN RAISE EXCEPTION 'La invitación debe vencer entre 1 y 14 días.'; END IF;
  IF jsonb_typeof(p_permissions) IS DISTINCT FROM 'object' OR p_permissions -> 'view' IS DISTINCT FROM 'true'::jsonb THEN
    RAISE EXCEPTION 'Los permisos deben ser un objeto y deben incluir view=true.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_each(p_permissions) e
    WHERE e.key <> ALL(ARRAY['view','create','edit','delete','approve','manage_members','publish_kpi','export']::text[])
       OR jsonb_typeof(e.value) <> 'boolean'
  ) THEN RAISE EXCEPTION 'La matriz contiene permisos no reconocidos.'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.organizations o
    JOIN public.side_departments d ON d.organization_id=o.id
    WHERE o.id=p_organization_id AND o.status='active'
      AND d.id=p_department_id AND d.is_active=true
  ) THEN
    RAISE EXCEPTION 'La empresa o el departamento no está activo. No se pueden emitir invitaciones.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.side_department_memberships dm
    JOIN public.app_users u ON u.id=dm.user_id
    WHERE dm.organization_id=p_organization_id AND dm.department_id=p_department_id
      AND lower(trim(u.email))=v_email AND dm.status='active'
  ) THEN RAISE EXCEPTION 'Ese correo ya tiene acceso activo al departamento.'; END IF;

  SELECT d.name, o.name INTO v_department_name, v_org_name
  FROM public.side_departments d JOIN public.organizations o ON o.id=d.organization_id
  WHERE d.organization_id=p_organization_id AND d.id=p_department_id;

  v_code := upper(encode(gen_random_bytes(24),'hex'));
  v_expires := now() + make_interval(days => p_valid_days);
  INSERT INTO public.side_department_invites(
    organization_id,department_id,invited_email,department_role,permissions,
    token_hash,token_hint,status,invited_by,expires_at
  ) VALUES (
    p_organization_id,p_department_id,v_email,p_department_role,p_permissions,
    encode(digest(v_code,'sha256'),'hex'),right(v_code,6),'created',v_user,v_expires
  ) RETURNING id INTO v_id;

  INSERT INTO public.side_department_audit(organization_id,department_id,actor_user_id,action,entity_type,entity_id)
  VALUES(p_organization_id,p_department_id,v_user,'department.invitation.created','department_invite',v_id::text);

  RETURN jsonb_build_object(
    'invite_id',v_id,'activation_code',v_code,'email',v_email,
    'organization_name',v_org_name,'department_name',v_department_name,
    'department_role',p_department_role,'expires_at',v_expires,'status','created'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.side_27_validate_department_invite_for_send(p_invite_id uuid,p_activation_code text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public','extensions','pg_temp'
AS $$
DECLARE v_inv public.side_department_invites%ROWTYPE; v_org text; v_dept text;
BEGIN
  SELECT * INTO v_inv FROM public.side_department_invites WHERE id=p_invite_id;
  IF NOT FOUND OR v_inv.status NOT IN ('created','sent') OR v_inv.expires_at<=now() THEN
    RAISE EXCEPTION 'La invitación no existe, venció o ya fue utilizada.';
  END IF;
  IF NOT public.side_27_can_manage_department(v_inv.organization_id,v_inv.department_id) THEN
    RAISE EXCEPTION 'Tu permiso para administrar este departamento ya no está activo. No puedes enviar esta invitación.';
  END IF;
  IF v_inv.token_hash <> encode(digest(upper(trim(coalesce(p_activation_code,''))),'sha256'),'hex') THEN
    RAISE EXCEPTION 'El código no coincide con la invitación.';
  END IF;
  SELECT o.name,d.name INTO v_org,v_dept
  FROM public.organizations o JOIN public.side_departments d ON d.organization_id=o.id
  WHERE o.id=v_inv.organization_id AND d.id=v_inv.department_id;
  RETURN jsonb_build_object('invite_id',v_inv.id,'email',v_inv.invited_email,'organization_name',v_org,
    'department_name',v_dept,'department_role',v_inv.department_role,'activation_code',upper(trim(p_activation_code)),
    'expires_at',v_inv.expires_at);
END;
$$;

CREATE OR REPLACE FUNCTION public.side_27_mark_department_invite_sent(
  p_invite_id uuid,p_provider text,p_provider_message_id text DEFAULT NULL
)
RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE v_row public.side_department_invites%ROWTYPE;
BEGIN
  SELECT * INTO v_row FROM public.side_department_invites WHERE id=p_invite_id FOR UPDATE;
  IF NOT FOUND OR v_row.status NOT IN ('created','sent') OR v_row.expires_at<=now() THEN
    RAISE EXCEPTION 'No se puede registrar el envío de esta invitación.';
  END IF;
  IF NOT public.side_27_can_manage_department(v_row.organization_id,v_row.department_id) THEN
    RAISE EXCEPTION 'Tu permiso para administrar este departamento ya no está activo.';
  END IF;
  UPDATE public.side_department_invites SET status='sent',sent_at=now(),email_provider=left(p_provider,40),
    provider_message_id=left(coalesce(p_provider_message_id,''),180),send_error=NULL,updated_at=now()
  WHERE id=p_invite_id;
  RETURN now();
END;
$$;

CREATE OR REPLACE FUNCTION public.side_27_mark_department_invite_failed(p_invite_id uuid,p_error text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE v_row public.side_department_invites%ROWTYPE;
BEGIN
  SELECT * INTO v_row FROM public.side_department_invites WHERE id=p_invite_id FOR UPDATE;
  IF NOT FOUND OR v_row.status NOT IN ('created','sent') OR v_row.expires_at<=now() THEN
    RAISE EXCEPTION 'No se puede registrar el error de esta invitación.';
  END IF;
  IF NOT public.side_27_can_manage_department(v_row.organization_id,v_row.department_id) THEN
    RAISE EXCEPTION 'Tu permiso para administrar este departamento ya no está activo.';
  END IF;
  UPDATE public.side_department_invites SET send_error=left(coalesce(p_error,'Error de correo'),500),updated_at=now()
  WHERE id=p_invite_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.side_27_revoke_department_invite(p_invite_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE v_row public.side_department_invites%ROWTYPE;
BEGIN
  SELECT * INTO v_row FROM public.side_department_invites WHERE id=p_invite_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'La invitación no existe.'; END IF;
  IF NOT public.side_27_can_manage_department(v_row.organization_id,v_row.department_id) THEN
    RAISE EXCEPTION 'No tienes permiso para revocar esta invitación.';
  END IF;
  IF v_row.status='redeemed' THEN RAISE EXCEPTION 'Una invitación utilizada no puede revocarse.'; END IF;
  UPDATE public.side_department_invites SET status='revoked',revoked_at=now(),updated_at=now() WHERE id=p_invite_id;
  INSERT INTO public.side_department_audit(organization_id,department_id,actor_user_id,action,entity_type,entity_id)
  VALUES(v_row.organization_id,v_row.department_id,public.side_current_user_id(),'department.invitation.revoked','department_invite',p_invite_id::text);
END;
$$;

CREATE OR REPLACE FUNCTION public.side_27_redeem_department_invite(p_activation_code text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','extensions','pg_temp'
AS $$
DECLARE
  v_user uuid := public.side_current_user_id();
  v_email text := lower(trim(coalesce(auth.jwt()->>'email','')));
  v_inv public.side_department_invites%ROWTYPE;
  v_org_role text;
BEGIN
  IF auth.uid() IS NULL OR v_user IS NULL THEN RAISE EXCEPTION 'Inicia sesión en SIDE antes de aceptar una invitación.'; END IF;
  SELECT * INTO v_inv FROM public.side_department_invites
  WHERE token_hash=encode(digest(upper(trim(coalesce(p_activation_code,''))),'sha256'),'hex')
  FOR UPDATE;
  IF NOT FOUND OR v_inv.status NOT IN ('created','sent') THEN RAISE EXCEPTION 'El código no existe, ya fue utilizado o fue revocado.'; END IF;
  IF v_inv.expires_at<=now() THEN
    UPDATE public.side_department_invites SET status='expired',updated_at=now() WHERE id=v_inv.id;
    RAISE EXCEPTION 'La invitación venció. Solicita una nueva.';
  END IF;
  IF v_email='' OR v_email<>v_inv.invited_email THEN RAISE EXCEPTION 'Inicia sesión con el correo al que fue enviada la invitación.'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.organizations o
    JOIN public.side_departments d ON d.organization_id=o.id
    WHERE o.id=v_inv.organization_id AND o.status='active'
      AND d.id=v_inv.department_id AND d.is_active=true
  ) THEN
    RAISE EXCEPTION 'La empresa o el departamento fue suspendido. Solicita una nueva invitación cuando se reactive.';
  END IF;

  INSERT INTO public.organization_memberships(organization_id,user_id,role,status,invited_by,joined_at)
  VALUES(v_inv.organization_id,v_user,'viewer','active',v_inv.invited_by,now())
  ON CONFLICT (organization_id,user_id) DO NOTHING;

  SELECT role INTO v_org_role FROM public.organization_memberships
  WHERE organization_id=v_inv.organization_id AND user_id=v_user AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tu membresía empresarial está suspendida. Contacta al propietario.'; END IF;

  INSERT INTO public.side_department_memberships(
    organization_id,department_id,user_id,department_role,permissions,status,invited_by
  ) VALUES (
    v_inv.organization_id,v_inv.department_id,v_user,v_inv.department_role,v_inv.permissions,'active',v_inv.invited_by
  ) ON CONFLICT (organization_id,department_id,user_id) DO UPDATE
    SET department_role=EXCLUDED.department_role,permissions=EXCLUDED.permissions,status='active',updated_at=now(),invited_by=EXCLUDED.invited_by;

  UPDATE public.side_department_invites SET status='redeemed',redeemed_by=v_user,redeemed_at=now(),updated_at=now() WHERE id=v_inv.id;
  INSERT INTO public.side_department_audit(organization_id,department_id,actor_user_id,action,entity_type,entity_id)
  VALUES(v_inv.organization_id,v_inv.department_id,v_user,'department.invitation.redeemed','department_membership',v_user::text);

  RETURN jsonb_build_object('organization_id',v_inv.organization_id,'department_id',v_inv.department_id,
    'department_role',v_inv.department_role,'permissions',v_inv.permissions,'status','active');
END;
$$;

CREATE OR REPLACE FUNCTION public.side_27_list_department_invites(p_organization_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
BEGIN
  IF NOT public.side_27_can_manage_departments(p_organization_id)
     AND NOT EXISTS (
       SELECT 1 FROM public.side_department_memberships dm
       WHERE dm.organization_id=p_organization_id AND dm.user_id=public.side_current_user_id()
         AND dm.status='active' AND dm.permissions->'manage_members'='true'::jsonb
     ) THEN
    RAISE EXCEPTION 'No tienes permiso para consultar invitaciones departamentales.';
  END IF;
  RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object(
    'id',i.id,'department_id',i.department_id,'department_name',d.name,'email',i.invited_email,
    'role',i.department_role,'status',CASE WHEN i.expires_at<=now() AND i.status IN ('created','sent') THEN 'expired' ELSE i.status END,
    'token_hint',i.token_hint,'expires_at',i.expires_at,'sent_at',i.sent_at,'created_at',i.created_at
  ) ORDER BY i.created_at DESC)
  FROM public.side_department_invites i JOIN public.side_departments d
    ON d.organization_id=i.organization_id AND d.id=i.department_id
  WHERE i.organization_id=p_organization_id
    AND (public.side_27_can_manage_departments(p_organization_id)
      OR public.side_27_can_manage_department(i.organization_id,i.department_id))), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.side_27_list_department_members(p_organization_id uuid,p_department_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
BEGIN
  IF NOT public.side_27_can_manage_departments(p_organization_id)
     AND NOT public.side_27_has_department_permission(p_organization_id,p_department_id,'manage_members') THEN
    RAISE EXCEPTION 'Solo el propietario, administrador de empresa o responsable autorizado del departamento puede consultar la lista de usuarios.';
  END IF;
  RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object(
    'user_id',dm.user_id,'email',u.email,'full_name',u.full_name,'role',dm.department_role,
    'permissions',dm.permissions,'status',dm.status,'created_at',dm.created_at
  ) ORDER BY u.email)
  FROM public.side_department_memberships dm JOIN public.app_users u ON u.id=dm.user_id
  WHERE dm.organization_id=p_organization_id AND dm.department_id=p_department_id), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.side_27_set_department_member_status(
  p_organization_id uuid,p_department_id uuid,p_target_user_id uuid,p_status text
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE v_actor uuid:=public.side_current_user_id(); v_target_permissions jsonb; v_actor_permissions jsonb; v_target_role text;
BEGIN
  IF v_actor IS NULL OR auth.uid() IS NULL THEN RAISE EXCEPTION 'Inicia sesión en SIDE.'; END IF;
  IF p_status NOT IN ('active','suspended') THEN RAISE EXCEPTION 'Estado departamental no válido.'; END IF;
  IF p_status='suspended' AND p_target_user_id=v_actor THEN RAISE EXCEPTION 'No puedes suspender tu propio acceso.'; END IF;
  IF NOT public.side_27_can_manage_department(p_organization_id,p_department_id) THEN
    RAISE EXCEPTION 'No tienes permiso para administrar este departamento.';
  END IF;
  IF NOT public.side_27_can_manage_departments(p_organization_id) THEN
    SELECT permissions INTO v_actor_permissions FROM public.side_department_memberships
    WHERE organization_id=p_organization_id AND department_id=p_department_id AND user_id=v_actor AND status='active';
    SELECT permissions,department_role INTO v_target_permissions,v_target_role FROM public.side_department_memberships
    WHERE organization_id=p_organization_id AND department_id=p_department_id AND user_id=p_target_user_id AND status='active';
    IF v_actor_permissions IS NULL OR v_target_permissions IS NULL THEN RAISE EXCEPTION 'No se encontró la membresía departamental.'; END IF;
    IF v_target_role NOT IN ('member','viewer') THEN RAISE EXCEPTION 'Un administrador departamental solo puede gestionar colaboradores y lectores.'; END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_each(COALESCE(v_target_permissions,'{}'::jsonb)) e
      WHERE e.value='true'::jsonb AND COALESCE(v_actor_permissions->e.key,'false'::jsonb)<>'true'::jsonb
    ) THEN RAISE EXCEPTION 'No puedes administrar una cuenta con permisos superiores a los tuyos.'; END IF;
  END IF;
  UPDATE public.side_department_memberships
  SET status=p_status,updated_at=now()
  WHERE organization_id=p_organization_id AND department_id=p_department_id AND user_id=p_target_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'No se encontró la membresía departamental.'; END IF;
  INSERT INTO public.side_department_audit(organization_id,department_id,actor_user_id,action,entity_type,entity_id)
  VALUES(p_organization_id,p_department_id,v_actor,CASE WHEN p_status='active' THEN 'department.member.reactivated' ELSE 'department.member.suspended' END,'department_membership',p_target_user_id::text);
END;
$$;

-- -----------------------------------------------------------------------------
-- 11. Panel del propietario: conteos e indicadores publicados solamente.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.side_27_owner_dashboard(p_organization_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE v_result jsonb;
BEGIN
  IF NOT public.side_has_org_role(p_organization_id, ARRAY['owner']::text[]) THEN
    RAISE EXCEPTION 'El resumen ejecutivo está disponible únicamente para el propietario de la empresa.';
  END IF;
  SELECT jsonb_build_object(
    'organization_id',o.id,'organization_name',o.name,'organization_status',o.status,
    'departments',COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'department_id',d.id,'code',d.department_code,'name',d.name,'is_active',d.is_active,
        'member_count',(SELECT count(*) FROM public.side_department_memberships dm JOIN public.organization_memberships om ON om.organization_id=dm.organization_id AND om.user_id=dm.user_id AND om.status='active' WHERE dm.organization_id=d.organization_id AND dm.department_id=d.id AND dm.status='active'),
        'open_records',(SELECT count(*) FROM public.side_department_records r WHERE r.organization_id=d.organization_id AND r.department_id=d.id AND r.status IN ('open','in_progress','blocked')),
        'open_requests',(SELECT count(*) FROM public.side_department_requests q WHERE q.organization_id=d.organization_id AND q.target_department_id=d.id AND q.status IN ('pending','in_progress')),
        'latest_activity',(SELECT max(r.updated_at) FROM public.side_department_records r WHERE r.organization_id=d.organization_id AND r.department_id=d.id),
        'kpis',COALESCE((SELECT jsonb_agg(jsonb_build_object('code',k.metric_code,'label',k.label,'value',k.metric_value,'unit',k.unit,'period_start',k.period_start) ORDER BY k.period_start DESC)
          FROM public.side_department_kpis k WHERE k.organization_id=d.organization_id AND k.department_id=d.id AND k.display_to_owner=true
            AND k.period_start=(SELECT max(k2.period_start) FROM public.side_department_kpis k2 WHERE k2.organization_id=d.organization_id AND k2.department_id=d.id AND k2.display_to_owner=true)), '[]'::jsonb)
      ) ORDER BY d.name)
      FROM public.side_departments d WHERE d.organization_id=o.id
    ),'[]'::jsonb)
  ) INTO v_result
  FROM public.organizations o WHERE o.id=p_organization_id;
  IF v_result IS NULL THEN RAISE EXCEPTION 'La empresa no existe.'; END IF;
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.side_27_publish_department_kpi(
  p_organization_id uuid,p_department_id uuid,p_metric_code text,p_label text,
  p_value numeric,p_unit text,p_period_start date,p_display_to_owner boolean DEFAULT true
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE v_id uuid; v_user uuid := public.side_current_user_id();
BEGIN
  IF NOT public.side_27_has_department_permission(p_organization_id,p_department_id,'publish_kpi') THEN
    RAISE EXCEPTION 'No tienes permiso para publicar indicadores de este departamento.';
  END IF;
  INSERT INTO public.side_department_kpis(organization_id,department_id,metric_code,label,metric_value,unit,period_start,display_to_owner,published_by)
  VALUES(p_organization_id,p_department_id,lower(trim(p_metric_code)),trim(p_label),p_value,left(coalesce(p_unit,''),30),p_period_start,p_display_to_owner,v_user)
  ON CONFLICT(organization_id,department_id,metric_code,period_start) DO UPDATE
    SET label=EXCLUDED.label,metric_value=EXCLUDED.metric_value,unit=EXCLUDED.unit,
        display_to_owner=EXCLUDED.display_to_owner,published_by=EXCLUDED.published_by,updated_at=now()
  RETURNING id INTO v_id;
  INSERT INTO public.side_department_audit(organization_id,department_id,actor_user_id,action,entity_type,entity_id)
  VALUES(p_organization_id,p_department_id,v_user,'department.kpi.published','department_kpi',v_id::text);
  RETURN v_id;
END;
$$;

-- Remove policies introduced by a previous 2.7 attempt, so this migration can be rerun.
DROP POLICY IF EXISTS side_departments_select_org_member ON public.side_departments;
DROP POLICY IF EXISTS side_departments_manage_admin ON public.side_departments;
DROP POLICY IF EXISTS side_department_memberships_select_self_or_manager ON public.side_department_memberships;
DROP POLICY IF EXISTS side_department_memberships_manage ON public.side_department_memberships;
DROP POLICY IF EXISTS side_department_invites_select_manager ON public.side_department_invites;
DROP POLICY IF EXISTS side_department_records_select_department ON public.side_department_records;
DROP POLICY IF EXISTS side_department_records_insert_department ON public.side_department_records;
DROP POLICY IF EXISTS side_department_records_update_department ON public.side_department_records;
DROP POLICY IF EXISTS side_department_records_delete_department ON public.side_department_records;
DROP POLICY IF EXISTS side_department_requests_select_participants ON public.side_department_requests;
DROP POLICY IF EXISTS side_department_requests_insert_source ON public.side_department_requests;
DROP POLICY IF EXISTS side_department_requests_update_target ON public.side_department_requests;
DROP POLICY IF EXISTS side_department_kpis_select_published ON public.side_department_kpis;
DROP POLICY IF EXISTS side_department_audit_select_scoped ON public.side_department_audit;
DROP POLICY IF EXISTS accounting_accounts_select_department ON public.accounting_accounts;
DROP POLICY IF EXISTS accounting_accounts_insert_department ON public.accounting_accounts;
DROP POLICY IF EXISTS accounting_entries_select_department ON public.accounting_journal_entries;
DROP POLICY IF EXISTS accounting_lines_select_department ON public.accounting_journal_lines;
DROP POLICY IF EXISTS budget_categories_select_department ON public.budget_categories;
DROP POLICY IF EXISTS budget_categories_insert_department ON public.budget_categories;
DROP POLICY IF EXISTS budget_categories_update_department ON public.budget_categories;
DROP POLICY IF EXISTS budget_categories_delete_department ON public.budget_categories;
DROP POLICY IF EXISTS budget_lines_select_department ON public.budget_lines;
DROP POLICY IF EXISTS budget_lines_insert_department ON public.budget_lines;
DROP POLICY IF EXISTS budget_lines_update_department ON public.budget_lines;
DROP POLICY IF EXISTS budget_lines_delete_department ON public.budget_lines;
DROP POLICY IF EXISTS budgets_select_department ON public.budgets;
DROP POLICY IF EXISTS budgets_insert_department ON public.budgets;
DROP POLICY IF EXISTS budgets_update_department ON public.budgets;
DROP POLICY IF EXISTS budgets_delete_department ON public.budgets;
DROP POLICY IF EXISTS expenses_select_department ON public.expenses;
DROP POLICY IF EXISTS expenses_insert_department ON public.expenses;
DROP POLICY IF EXISTS expenses_update_department ON public.expenses;
DROP POLICY IF EXISTS expenses_delete_department ON public.expenses;
DROP POLICY IF EXISTS financial_records_select_department ON public.financial_records;
DROP POLICY IF EXISTS financial_records_insert_department ON public.financial_records;
DROP POLICY IF EXISTS financial_records_update_department ON public.financial_records;
DROP POLICY IF EXISTS financial_records_delete_department ON public.financial_records;
DROP POLICY IF EXISTS business_plans_select_department ON public.business_plans;
DROP POLICY IF EXISTS business_plans_update_department ON public.business_plans;
DROP POLICY IF EXISTS business_plan_actions_select_department ON public.business_plan_actions;
DROP POLICY IF EXISTS business_plan_actions_update_department ON public.business_plan_actions;
DROP POLICY IF EXISTS side_workspace_state_select_department ON public.side_workspace_state;
DROP POLICY IF EXISTS side_workspace_state_insert_department ON public.side_workspace_state;
DROP POLICY IF EXISTS side_workspace_state_update_department ON public.side_workspace_state;
DROP POLICY IF EXISTS side_workspace_state_delete_department ON public.side_workspace_state;
DROP POLICY IF EXISTS side_master_imports_select_department ON public.side_master_imports;
DROP POLICY IF EXISTS side_master_imports_insert_department ON public.side_master_imports;
DROP POLICY IF EXISTS side_master_imports_update_department ON public.side_master_imports;
DROP POLICY IF EXISTS side_master_imports_delete_department ON public.side_master_imports;

-- -----------------------------------------------------------------------------
-- 12. RLS nueva: acceso de departamentos por pertenencia y acción explícitas.
-- -----------------------------------------------------------------------------
ALTER TABLE public.side_departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_department_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_department_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_department_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_department_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_department_kpis ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_department_audit ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS side_departments_select_org_member ON public.side_departments;
CREATE POLICY side_departments_select_org_member ON public.side_departments
FOR SELECT TO authenticated USING (public.side_is_org_member(organization_id));
DROP POLICY IF EXISTS side_departments_manage_admin ON public.side_departments;
DROP POLICY IF EXISTS side_departments_insert_admin ON public.side_departments;
CREATE POLICY side_departments_insert_admin ON public.side_departments
FOR INSERT TO authenticated WITH CHECK (public.side_27_can_manage_departments(organization_id));
DROP POLICY IF EXISTS side_departments_update_admin ON public.side_departments;
CREATE POLICY side_departments_update_admin ON public.side_departments
FOR UPDATE TO authenticated USING (public.side_27_can_manage_departments(organization_id))
WITH CHECK (public.side_27_can_manage_departments(organization_id));

DROP POLICY IF EXISTS side_department_memberships_select_self_or_manager ON public.side_department_memberships;
CREATE POLICY side_department_memberships_select_self_or_manager ON public.side_department_memberships
FOR SELECT TO authenticated USING (
  user_id=public.side_current_user_id()
  OR public.side_27_has_department_permission(organization_id,department_id,'manage_members')
);
-- No se permiten escrituras directas sobre membresías: las altas solo ocurren
-- al canjear una invitación y los cambios pasan por RPC con auditoría.
DROP POLICY IF EXISTS side_department_memberships_manage ON public.side_department_memberships;

DROP POLICY IF EXISTS side_department_invites_select_manager ON public.side_department_invites;
CREATE POLICY side_department_invites_select_manager ON public.side_department_invites
FOR SELECT TO authenticated USING (
  invited_by=public.side_current_user_id()
  OR public.side_27_can_manage_department(organization_id,department_id)
);

DROP POLICY IF EXISTS side_department_records_select_department ON public.side_department_records;
CREATE POLICY side_department_records_select_department ON public.side_department_records
FOR SELECT TO authenticated USING (public.side_27_has_department_permission(organization_id,department_id,'view'));
DROP POLICY IF EXISTS side_department_records_insert_department ON public.side_department_records;
CREATE POLICY side_department_records_insert_department ON public.side_department_records
FOR INSERT TO authenticated WITH CHECK (
  created_by=public.side_current_user_id()
  AND public.side_27_has_department_permission(organization_id,department_id,'create')
);
DROP POLICY IF EXISTS side_department_records_update_department ON public.side_department_records;
CREATE POLICY side_department_records_update_department ON public.side_department_records
FOR UPDATE TO authenticated USING (public.side_27_has_department_permission(organization_id,department_id,'edit'))
WITH CHECK (updated_by=public.side_current_user_id() AND public.side_27_has_department_permission(organization_id,department_id,'edit'));
DROP POLICY IF EXISTS side_department_records_delete_department ON public.side_department_records;
CREATE POLICY side_department_records_delete_department ON public.side_department_records
FOR DELETE TO authenticated USING (public.side_27_has_department_permission(organization_id,department_id,'delete'));

DROP POLICY IF EXISTS side_department_requests_select_participants ON public.side_department_requests;
CREATE POLICY side_department_requests_select_participants ON public.side_department_requests
FOR SELECT TO authenticated USING (
  public.side_27_has_department_permission(organization_id,source_department_id,'view')
  OR public.side_27_has_department_permission(organization_id,target_department_id,'view')
);
DROP POLICY IF EXISTS side_department_requests_insert_source ON public.side_department_requests;
CREATE POLICY side_department_requests_insert_source ON public.side_department_requests
FOR INSERT TO authenticated WITH CHECK (
  requested_by=public.side_current_user_id()
  AND public.side_27_has_department_permission(organization_id,source_department_id,'create')
  AND source_department_id<>target_department_id
);
DROP POLICY IF EXISTS side_department_requests_update_target ON public.side_department_requests;
CREATE POLICY side_department_requests_update_target ON public.side_department_requests
FOR UPDATE TO authenticated USING (
  public.side_27_has_department_permission(organization_id,target_department_id,'approve')
) WITH CHECK (
  responded_by=public.side_current_user_id()
  AND public.side_27_has_department_permission(organization_id,target_department_id,'approve')
);

DROP POLICY IF EXISTS side_department_kpis_select_published ON public.side_department_kpis;
CREATE POLICY side_department_kpis_select_published ON public.side_department_kpis
FOR SELECT TO authenticated USING (
  public.side_27_has_department_permission(organization_id,department_id,'view')
  OR (display_to_owner=true AND public.side_has_org_role(organization_id,ARRAY['owner']::text[]))
);
DROP POLICY IF EXISTS side_department_audit_select_scoped ON public.side_department_audit;
CREATE POLICY side_department_audit_select_scoped ON public.side_department_audit
FOR SELECT TO authenticated USING (
  (department_id IS NOT NULL AND public.side_27_has_department_permission(organization_id,department_id,'view'))
  OR public.side_27_has_department_code_permission(organization_id,'cybersecurity','view')
);

-- -----------------------------------------------------------------------------
-- 13. Sustitución de políticas de lectura global por políticas departamentales.
--     Los datos antiguos se conservan; para consultarlos se debe asignar al usuario
--     al departamento responsable. La vista del propietario usa RPC agregadas.
-- -----------------------------------------------------------------------------

-- Área contable.
DROP POLICY IF EXISTS accounting_accounts_select_member ON public.accounting_accounts;
CREATE POLICY accounting_accounts_select_department ON public.accounting_accounts
FOR SELECT TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'accounting','view'));
DROP POLICY IF EXISTS accounting_accounts_insert_finance ON public.accounting_accounts;
CREATE POLICY accounting_accounts_insert_department ON public.accounting_accounts
FOR INSERT TO authenticated WITH CHECK (
  is_system=false AND created_by=public.side_current_user_id()
  AND public.side_27_has_department_code_permission(organization_id,'accounting','create')
);
DROP POLICY IF EXISTS accounting_entries_select_member ON public.accounting_journal_entries;
CREATE POLICY accounting_entries_select_department ON public.accounting_journal_entries
FOR SELECT TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'accounting','view'));
DROP POLICY IF EXISTS accounting_lines_select_member ON public.accounting_journal_lines;
CREATE POLICY accounting_lines_select_department ON public.accounting_journal_lines
FOR SELECT TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'accounting','view'));

-- Finanzas y presupuestos.
DROP POLICY IF EXISTS budget_categories_select_member ON public.budget_categories;
CREATE POLICY budget_categories_select_department ON public.budget_categories
FOR SELECT TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'finance','view'));
DROP POLICY IF EXISTS budget_categories_write_finance ON public.budget_categories;
CREATE POLICY budget_categories_insert_department ON public.budget_categories
FOR INSERT TO authenticated WITH CHECK (public.side_27_has_department_code_permission(organization_id,'finance','create'));
CREATE POLICY budget_categories_update_department ON public.budget_categories
FOR UPDATE TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'finance','edit'))
WITH CHECK (public.side_27_has_department_code_permission(organization_id,'finance','edit'));
CREATE POLICY budget_categories_delete_department ON public.budget_categories
FOR DELETE TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'finance','delete'));

DROP POLICY IF EXISTS budget_lines_select_member ON public.budget_lines;
CREATE POLICY budget_lines_select_department ON public.budget_lines
FOR SELECT TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'finance','view'));
DROP POLICY IF EXISTS budget_lines_write_finance ON public.budget_lines;
CREATE POLICY budget_lines_insert_department ON public.budget_lines
FOR INSERT TO authenticated WITH CHECK (public.side_27_has_department_code_permission(organization_id,'finance','create'));
CREATE POLICY budget_lines_update_department ON public.budget_lines
FOR UPDATE TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'finance','edit'))
WITH CHECK (public.side_27_has_department_code_permission(organization_id,'finance','edit'));
CREATE POLICY budget_lines_delete_department ON public.budget_lines
FOR DELETE TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'finance','delete'));

DROP POLICY IF EXISTS budgets_select_member ON public.budgets;
CREATE POLICY budgets_select_department ON public.budgets
FOR SELECT TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'finance','view'));
DROP POLICY IF EXISTS budgets_write_finance ON public.budgets;
CREATE POLICY budgets_insert_department ON public.budgets
FOR INSERT TO authenticated WITH CHECK (created_by=public.side_current_user_id() AND public.side_27_has_department_code_permission(organization_id,'finance','create'));
CREATE POLICY budgets_update_department ON public.budgets
FOR UPDATE TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'finance','edit'))
WITH CHECK (public.side_27_has_department_code_permission(organization_id,'finance','edit'));
CREATE POLICY budgets_delete_department ON public.budgets
FOR DELETE TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'finance','delete'));

DROP POLICY IF EXISTS expenses_select_member ON public.expenses;
CREATE POLICY expenses_select_department ON public.expenses
FOR SELECT TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'finance','view'));
DROP POLICY IF EXISTS expenses_insert_finance ON public.expenses;
CREATE POLICY expenses_insert_department ON public.expenses
FOR INSERT TO authenticated WITH CHECK (created_by=public.side_current_user_id() AND public.side_27_has_department_code_permission(organization_id,'finance','create'));
DROP POLICY IF EXISTS expenses_update_finance ON public.expenses;
CREATE POLICY expenses_update_department ON public.expenses
FOR UPDATE TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'finance','edit'))
WITH CHECK (public.side_27_has_department_code_permission(organization_id,'finance','edit'));
DROP POLICY IF EXISTS expenses_delete_admin ON public.expenses;
CREATE POLICY expenses_delete_department ON public.expenses
FOR DELETE TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'finance','delete'));

DROP POLICY IF EXISTS financial_records_select_member ON public.financial_records;
CREATE POLICY financial_records_select_department ON public.financial_records
FOR SELECT TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'finance','view'));
DROP POLICY IF EXISTS financial_records_write_finance ON public.financial_records;
CREATE POLICY financial_records_insert_department ON public.financial_records
FOR INSERT TO authenticated WITH CHECK (created_by=public.side_current_user_id() AND public.side_27_has_department_code_permission(organization_id,'finance','create'));
CREATE POLICY financial_records_update_department ON public.financial_records
FOR UPDATE TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'finance','edit'))
WITH CHECK (public.side_27_has_department_code_permission(organization_id,'finance','edit'));
CREATE POLICY financial_records_delete_department ON public.financial_records
FOR DELETE TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'finance','delete'));

-- Planificación y workspace heredado: área de administración.
DROP POLICY IF EXISTS business_plans_select_member ON public.business_plans;
CREATE POLICY business_plans_select_department ON public.business_plans
FOR SELECT TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'administration','view'));
DROP POLICY IF EXISTS business_plans_update_manager ON public.business_plans;
CREATE POLICY business_plans_update_department ON public.business_plans
FOR UPDATE TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'administration','edit'))
WITH CHECK (public.side_27_has_department_code_permission(organization_id,'administration','edit'));
DROP POLICY IF EXISTS business_plan_actions_select_member ON public.business_plan_actions;
CREATE POLICY business_plan_actions_select_department ON public.business_plan_actions
FOR SELECT TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'administration','view'));
DROP POLICY IF EXISTS business_plan_actions_update_manager ON public.business_plan_actions;
CREATE POLICY business_plan_actions_update_department ON public.business_plan_actions
FOR UPDATE TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'administration','edit'))
WITH CHECK (public.side_27_has_department_code_permission(organization_id,'administration','edit'));

DROP POLICY IF EXISTS side_workspace_state_select_member ON public.side_workspace_state;
CREATE POLICY side_workspace_state_select_department ON public.side_workspace_state
FOR SELECT TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'administration','view'));
DROP POLICY IF EXISTS side_workspace_state_insert_roles ON public.side_workspace_state;
CREATE POLICY side_workspace_state_insert_department ON public.side_workspace_state
FOR INSERT TO authenticated WITH CHECK (updated_by=public.side_current_user_id() AND public.side_27_has_department_code_permission(organization_id,'administration','create'));
DROP POLICY IF EXISTS side_workspace_state_update_roles ON public.side_workspace_state;
CREATE POLICY side_workspace_state_update_department ON public.side_workspace_state
FOR UPDATE TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'administration','edit'))
WITH CHECK (updated_by=public.side_current_user_id() AND public.side_27_has_department_code_permission(organization_id,'administration','edit'));
DROP POLICY IF EXISTS side_workspace_state_delete_admin ON public.side_workspace_state;
CREATE POLICY side_workspace_state_delete_department ON public.side_workspace_state
FOR DELETE TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'administration','delete'));

-- Presupuesto maestro: Finanzas.
DROP POLICY IF EXISTS side_master_imports_select_member ON public.side_master_imports;
CREATE POLICY side_master_imports_select_department ON public.side_master_imports
FOR SELECT TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'finance','view'));
DROP POLICY IF EXISTS side_master_imports_insert_roles ON public.side_master_imports;
CREATE POLICY side_master_imports_insert_department ON public.side_master_imports
FOR INSERT TO authenticated WITH CHECK (created_by=public.side_current_user_id() AND public.side_27_has_department_code_permission(organization_id,'finance','create'));
DROP POLICY IF EXISTS side_master_imports_update_admin ON public.side_master_imports;
CREATE POLICY side_master_imports_update_department ON public.side_master_imports
FOR UPDATE TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'finance','edit'))
WITH CHECK (public.side_27_has_department_code_permission(organization_id,'finance','edit'));
DROP POLICY IF EXISTS side_master_imports_delete_admin ON public.side_master_imports;
CREATE POLICY side_master_imports_delete_department ON public.side_master_imports
FOR DELETE TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'finance','delete'));


-- 13.B. Compatibilidad integral de módulos contables y planificación.
-- Asegura las tablas auxiliares de 2.2 incluso si ese SQL histórico no se aplicó.
CREATE TABLE IF NOT EXISTS public.accounting_import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  batch_name text NOT NULL CHECK (length(trim(batch_name)) BETWEEN 3 AND 180),
  source_file_name text NOT NULL CHECK (length(trim(source_file_name)) BETWEEN 1 AND 240),
  source_file_sha256 text NOT NULL CHECK (source_file_sha256 ~ '^[a-f0-9]{64}$'),
  import_mode text NOT NULL CHECK (import_mode IN ('monthly','custom')),
  period_start date NOT NULL,
  period_end date NOT NULL,
  entry_count integer NOT NULL DEFAULT 0 CHECK (entry_count >= 0),
  line_count integer NOT NULL DEFAULT 0 CHECK (line_count >= 0),
  total_debit numeric(18,2) NOT NULL DEFAULT 0 CHECK (total_debit >= 0),
  total_credit numeric(18,2) NOT NULL DEFAULT 0 CHECK (total_credit >= 0),
  status text NOT NULL DEFAULT 'posted' CHECK (status = 'posted'),
  created_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT accounting_import_batches_org_hash_unique UNIQUE (organization_id, source_file_sha256),
  CONSTRAINT accounting_import_batches_period_check CHECK (period_end >= period_start)
);
CREATE INDEX IF NOT EXISTS idx_accounting_import_batches_org_created
  ON public.accounting_import_batches(organization_id, created_at DESC);
ALTER TABLE public.accounting_import_batches ENABLE ROW LEVEL SECURITY;
REVOKE INSERT, UPDATE, DELETE ON public.accounting_import_batches FROM authenticated;
GRANT SELECT ON public.accounting_import_batches TO authenticated;
DROP POLICY IF EXISTS accounting_import_batches_select_member ON public.accounting_import_batches;
DROP POLICY IF EXISTS accounting_import_batches_select_department ON public.accounting_import_batches;
CREATE POLICY accounting_import_batches_select_department ON public.accounting_import_batches
FOR SELECT TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'accounting','view'));

CREATE TABLE IF NOT EXISTS public.accounting_service_catalog (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  service_name text NOT NULL CHECK (length(trim(service_name)) BETWEEN 3 AND 140),
  category text NOT NULL DEFAULT 'Contaduría' CHECK (length(trim(category)) BETWEEN 2 AND 80),
  description text,
  fee_amount numeric(18,2) NOT NULL DEFAULT 0 CHECK (fee_amount >= 0),
  currency text NOT NULL DEFAULT 'MXN' CHECK (currency ~ '^[A-Z]{3}$'),
  billing_frequency text NOT NULL DEFAULT 'monthly' CHECK (billing_frequency IN ('one_time','monthly','bimonthly','quarterly','semiannual','annual')),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_accounting_service_catalog_org_active
  ON public.accounting_service_catalog(organization_id, is_active, service_name);
ALTER TABLE public.accounting_service_catalog ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS accounting_service_catalog_select_member ON public.accounting_service_catalog;
DROP POLICY IF EXISTS accounting_service_catalog_select_department ON public.accounting_service_catalog;
CREATE POLICY accounting_service_catalog_select_department ON public.accounting_service_catalog
FOR SELECT TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'accounting','view'));
DROP POLICY IF EXISTS accounting_service_catalog_insert_finance ON public.accounting_service_catalog;
DROP POLICY IF EXISTS accounting_service_catalog_insert_department ON public.accounting_service_catalog;
CREATE POLICY accounting_service_catalog_insert_department ON public.accounting_service_catalog
FOR INSERT TO authenticated WITH CHECK (
  created_by=public.side_current_user_id()
  AND public.side_27_has_department_code_permission(organization_id,'accounting','create')
);
DROP POLICY IF EXISTS accounting_service_catalog_update_finance ON public.accounting_service_catalog;
DROP POLICY IF EXISTS accounting_service_catalog_update_department ON public.accounting_service_catalog;
CREATE POLICY accounting_service_catalog_update_department ON public.accounting_service_catalog
FOR UPDATE TO authenticated USING (public.side_27_has_department_code_permission(organization_id,'accounting','edit'))
WITH CHECK (public.side_27_has_department_code_permission(organization_id,'accounting','edit'));
REVOKE UPDATE, DELETE ON public.accounting_service_catalog FROM authenticated;
GRANT SELECT, INSERT ON public.accounting_service_catalog TO authenticated;
GRANT UPDATE (is_active) ON public.accounting_service_catalog TO authenticated;

CREATE OR REPLACE FUNCTION public.side_accounting_seed_chart(p_organization_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid;
  v_inserted integer := 0;
BEGIN
  v_actor := public.side_current_user_id();
  IF v_actor IS NULL OR NOT public.side_27_has_department_code_permission(p_organization_id,'accounting','create') THEN
    RAISE EXCEPTION 'No tienes permiso para preparar el catálogo contable de esta empresa.';
  END IF;

  INSERT INTO public.accounting_accounts (
    organization_id, account_code, account_name, account_type, normal_balance,
    description, is_postable, is_system, is_active, created_by
  )
  VALUES
    (p_organization_id,'1010','Caja','asset','debit','Efectivo disponible',true,true,true,v_actor),
    (p_organization_id,'1020','Bancos','asset','debit','Saldos en cuentas bancarias',true,true,true,v_actor),
    (p_organization_id,'1050','Clientes / Cuentas por cobrar','asset','debit','Derechos de cobro a clientes',true,true,true,v_actor),
    (p_organization_id,'1150','Inventarios','asset','debit','Existencias de mercancías o materiales',true,true,true,v_actor),
    (p_organization_id,'2010','Proveedores / Cuentas por pagar','liability','credit','Obligaciones con proveedores',true,true,true,v_actor),
    (p_organization_id,'2020','Impuestos por pagar','liability','credit','Obligaciones fiscales pendientes',true,true,true,v_actor),
    (p_organization_id,'3010','Capital aportado','equity','credit','Aportaciones de propietarios o socios',true,true,true,v_actor),
    (p_organization_id,'3020','Resultados acumulados','equity','credit','Resultados de ejercicios anteriores',true,true,true,v_actor),
    (p_organization_id,'4010','Ventas','income','credit','Ingresos ordinarios por ventas',true,true,true,v_actor),
    (p_organization_id,'4020','Otros ingresos','income','credit','Ingresos distintos de ventas',true,true,true,v_actor),
    (p_organization_id,'5010','Costo de ventas','expense','debit','Costo directo de bienes o servicios vendidos',true,true,true,v_actor),
    (p_organization_id,'6010','Gastos de operación','expense','debit','Gastos generales de operación',true,true,true,v_actor),
    (p_organization_id,'6020','Nómina','expense','debit','Sueldos y prestaciones',true,true,true,v_actor),
    (p_organization_id,'6030','Servicios','expense','debit','Servicios contratados y suministros',true,true,true,v_actor),
    (p_organization_id,'6040','Transporte','expense','debit','Gastos de transporte y logística',true,true,true,v_actor),
    (p_organization_id,'6050','Comercialización','expense','debit','Publicidad y comercialización',true,true,true,v_actor),
    (p_organization_id,'6060','Mantenimiento','expense','debit','Mantenimiento de instalaciones y equipos',true,true,true,v_actor),
    (p_organization_id,'6070','Administración','expense','debit','Gastos administrativos',true,true,true,v_actor)
  ON CONFLICT (organization_id, account_code) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$$;

CREATE OR REPLACE FUNCTION public.side_accounting_post_journal_entry(
  p_organization_id uuid,
  p_entry_date date,
  p_description text,
  p_reference text DEFAULT NULL,
  p_lines jsonb DEFAULT '[]'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid;
  v_entry_id uuid;
  v_entry_number bigint;
  v_item jsonb;
  v_account_id uuid;
  v_debit numeric(18,2);
  v_credit numeric(18,2);
  v_total_debit numeric(18,2) := 0;
  v_total_credit numeric(18,2) := 0;
  v_line_number integer := 0;
  v_account_ok boolean;
BEGIN
  v_actor := public.side_current_user_id();
  IF v_actor IS NULL OR NOT public.side_27_has_department_code_permission(p_organization_id,'accounting','create') THEN
    RAISE EXCEPTION 'No tienes permiso para registrar asientos contables en esta empresa.';
  END IF;
  IF p_entry_date IS NULL OR p_entry_date > CURRENT_DATE + 1 THEN
    RAISE EXCEPTION 'La fecha del asiento no es válida.';
  END IF;
  IF length(trim(coalesce(p_description,''))) NOT BETWEEN 3 AND 500 THEN
    RAISE EXCEPTION 'El concepto debe tener entre 3 y 500 caracteres.';
  END IF;
  IF p_reference IS NOT NULL AND length(p_reference) > 120 THEN
    RAISE EXCEPTION 'La referencia no puede superar 120 caracteres.';
  END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' THEN
    RAISE EXCEPTION 'Los movimientos del asiento deben enviarse como una lista.';
  END IF;
  IF jsonb_array_length(p_lines) NOT BETWEEN 2 AND 80 THEN
    RAISE EXCEPTION 'Un asiento requiere entre 2 y 80 movimientos.';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_lines)
  LOOP
    v_line_number := v_line_number + 1;
    v_account_id := (v_item->>'account_id')::uuid;
    v_debit := COALESCE(NULLIF(v_item->>'debit','')::numeric,0);
    v_credit := COALESCE(NULLIF(v_item->>'credit','')::numeric,0);
    IF v_debit < 0 OR v_credit < 0 OR (v_debit > 0 AND v_credit > 0) OR (v_debit = 0 AND v_credit = 0) THEN
      RAISE EXCEPTION 'Cada movimiento debe tener un importe positivo en debe o haber, nunca en ambos.';
    END IF;
    SELECT EXISTS (
      SELECT 1 FROM public.accounting_accounts a
      WHERE a.id = v_account_id AND a.organization_id = p_organization_id
        AND a.is_active = true AND a.is_postable = true
    ) INTO v_account_ok;
    IF NOT v_account_ok THEN
      RAISE EXCEPTION 'Una cuenta contable no existe, está inactiva o no pertenece a esta empresa.';
    END IF;
    v_total_debit := v_total_debit + v_debit;
    v_total_credit := v_total_credit + v_credit;
  END LOOP;

  IF v_total_debit <= 0 OR round(v_total_debit,2) <> round(v_total_credit,2) THEN
    RAISE EXCEPTION 'El asiento no está cuadrado. Debe y haber deben coincidir exactamente.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(p_organization_id::text)::bigint);
  SELECT COALESCE(MAX(entry_number),0) + 1 INTO v_entry_number
  FROM public.accounting_journal_entries WHERE organization_id = p_organization_id;

  INSERT INTO public.accounting_journal_entries (
    organization_id, entry_number, entry_date, description, reference, status, source, created_by
  ) VALUES (
    p_organization_id, v_entry_number, p_entry_date, trim(p_description), NULLIF(trim(coalesce(p_reference,'')),''), 'posted', 'manual', v_actor
  ) RETURNING id INTO v_entry_id;

  v_line_number := 0;
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_lines)
  LOOP
    v_line_number := v_line_number + 1;
    INSERT INTO public.accounting_journal_lines (
      organization_id, journal_entry_id, account_id, line_number, description, debit, credit
    ) VALUES (
      p_organization_id, v_entry_id, (v_item->>'account_id')::uuid, v_line_number,
      NULLIF(trim(coalesce(v_item->>'description','')),''),
      COALESCE(NULLIF(v_item->>'debit','')::numeric,0),
      COALESCE(NULLIF(v_item->>'credit','')::numeric,0)
    );
  END LOOP;

  INSERT INTO public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, new_values)
  VALUES (p_organization_id, v_actor, 'accounting.journal.post', 'accounting_journal_entry', v_entry_id,
    jsonb_build_object('entry_number',v_entry_number,'entry_date',p_entry_date,'description',trim(p_description),'total',v_total_debit));

  RETURN v_entry_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.side_accounting_reverse_journal_entry(
  p_organization_id uuid,
  p_entry_id uuid,
  p_reverse_date date DEFAULT CURRENT_DATE
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid;
  v_original public.accounting_journal_entries%ROWTYPE;
  v_reversal_id uuid;
  v_entry_number bigint;
BEGIN
  v_actor := public.side_current_user_id();
  IF v_actor IS NULL OR NOT public.side_27_has_department_code_permission(p_organization_id,'accounting','approve') THEN
    RAISE EXCEPTION 'No tienes permiso para revertir asientos contables en esta empresa.';
  END IF;
  IF p_reverse_date IS NULL OR p_reverse_date > CURRENT_DATE + 1 THEN
    RAISE EXCEPTION 'La fecha de reversión no es válida.';
  END IF;
  SELECT * INTO v_original FROM public.accounting_journal_entries
  WHERE id = p_entry_id AND organization_id = p_organization_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'No se encontró el asiento original.'; END IF;
  IF v_original.reverses_entry_id IS NOT NULL THEN RAISE EXCEPTION 'No se puede revertir una reversión.'; END IF;
  IF EXISTS (SELECT 1 FROM public.accounting_journal_entries WHERE organization_id=p_organization_id AND reverses_entry_id=p_entry_id) THEN
    RAISE EXCEPTION 'Este asiento ya tiene una reversión registrada.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(p_organization_id::text)::bigint);
  SELECT COALESCE(MAX(entry_number),0) + 1 INTO v_entry_number
  FROM public.accounting_journal_entries WHERE organization_id = p_organization_id;

  INSERT INTO public.accounting_journal_entries (
    organization_id, entry_number, entry_date, description, reference, status, source,
    reverses_entry_id, created_by
  ) VALUES (
    p_organization_id, v_entry_number, p_reverse_date,
    'Reversión del asiento #' || v_original.entry_number || ': ' || v_original.description,
    'REV-' || v_original.entry_number, 'posted', 'reversal', p_entry_id, v_actor
  ) RETURNING id INTO v_reversal_id;

  INSERT INTO public.accounting_journal_lines (
    organization_id, journal_entry_id, account_id, line_number, description, debit, credit
  )
  SELECT organization_id, v_reversal_id, account_id, line_number,
         'Reversión: ' || COALESCE(description,''), credit, debit
  FROM public.accounting_journal_lines
  WHERE organization_id = p_organization_id AND journal_entry_id = p_entry_id
  ORDER BY line_number;

  INSERT INTO public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, new_values)
  VALUES (p_organization_id, v_actor, 'accounting.journal.reverse', 'accounting_journal_entry', v_reversal_id,
    jsonb_build_object('reverses_entry_id',p_entry_id,'original_entry_number',v_original.entry_number));

  RETURN v_reversal_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.side_accounting_import_journal_batch(
  p_organization_id uuid,
  p_batch_name text,
  p_source_file_name text,
  p_source_file_sha256 text,
  p_import_mode text,
  p_period_start date,
  p_period_end date,
  p_entries jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid;
  v_batch_id uuid;
  v_entry jsonb;
  v_line jsonb;
  v_entry_id uuid;
  v_entry_number bigint;
  v_entry_count integer := 0;
  v_line_count integer := 0;
  v_line_number integer;
  v_entry_debit numeric(18,2);
  v_entry_credit numeric(18,2);
  v_total_debit numeric(18,2) := 0;
  v_total_credit numeric(18,2) := 0;
  v_account_id uuid;
  v_date date;
  v_description text;
  v_reference text;
  v_account_ok boolean;
  v_debit numeric(18,2);
  v_credit numeric(18,2);
BEGIN
  v_actor := public.side_current_user_id();
  IF v_actor IS NULL OR NOT public.side_27_has_department_code_permission(p_organization_id,'accounting','create') THEN
    RAISE EXCEPTION 'No tienes permiso para importar movimientos contables en esta empresa.';
  END IF;
  IF p_batch_name IS NULL OR length(trim(p_batch_name)) NOT BETWEEN 3 AND 180 THEN
    RAISE EXCEPTION 'El nombre de la importación no es válido.';
  END IF;
  IF p_source_file_name IS NULL OR length(trim(p_source_file_name)) NOT BETWEEN 1 AND 240 THEN
    RAISE EXCEPTION 'El nombre del archivo no es válido.';
  END IF;
  IF p_source_file_sha256 IS NULL OR p_source_file_sha256 !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'La huella SHA-256 del archivo no es válida.';
  END IF;
  IF p_import_mode IS NULL OR p_import_mode NOT IN ('monthly','custom') OR p_period_start IS NULL OR p_period_end IS NULL OR p_period_end < p_period_start THEN
    RAISE EXCEPTION 'El tipo o periodo de importación no es válido.';
  END IF;
  IF p_entries IS NULL OR jsonb_typeof(p_entries) IS DISTINCT FROM 'array' OR jsonb_array_length(p_entries) NOT BETWEEN 1 AND 1000 THEN
    RAISE EXCEPTION 'El libro debe contener entre 1 y 1,000 asientos.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.accounting_import_batches b WHERE b.organization_id = p_organization_id AND b.source_file_sha256 = p_source_file_sha256) THEN
    RAISE EXCEPTION 'Este archivo ya fue importado en esta empresa. No se duplicaron los movimientos.';
  END IF;

  -- Bloqueo por empresa para mantener consecutivos de asiento y evitar carreras concurrentes.
  PERFORM pg_advisory_xact_lock(hashtext(p_organization_id::text)::bigint);
  SELECT COALESCE(MAX(entry_number),0) + 1 INTO v_entry_number
  FROM public.accounting_journal_entries WHERE organization_id = p_organization_id;

  -- Primera pasada: validación integral, no escribe datos.
  FOR v_entry IN SELECT value FROM jsonb_array_elements(p_entries)
  LOOP
    v_entry_count := v_entry_count + 1;
    v_date := (v_entry->>'entry_date')::date;
    v_description := trim(coalesce(v_entry->>'description',''));
    v_reference := nullif(trim(coalesce(v_entry->>'reference','')),'');
    IF v_date IS NULL OR v_date < p_period_start OR v_date > p_period_end OR v_date > CURRENT_DATE + 1 THEN
      RAISE EXCEPTION 'La fecha de un asiento está fuera del periodo declarado o no es válida.';
    END IF;
    IF length(v_description) NOT BETWEEN 3 AND 500 THEN
      RAISE EXCEPTION 'Cada asiento debe tener un concepto de 3 a 500 caracteres.';
    END IF;
    IF v_reference IS NOT NULL AND length(v_reference) > 120 THEN
      RAISE EXCEPTION 'Una referencia supera 120 caracteres.';
    END IF;
    IF jsonb_typeof(v_entry->'lines') IS DISTINCT FROM 'array' OR jsonb_array_length(v_entry->'lines') NOT BETWEEN 2 AND 80 THEN
      RAISE EXCEPTION 'Cada asiento requiere entre 2 y 80 movimientos.';
    END IF;
    v_entry_debit := 0;
    v_entry_credit := 0;
    FOR v_line IN SELECT value FROM jsonb_array_elements(v_entry->'lines')
    LOOP
      v_account_id := (v_line->>'account_id')::uuid;
      v_debit := COALESCE(NULLIF(v_line->>'debit','')::numeric,0);
      v_credit := COALESCE(NULLIF(v_line->>'credit','')::numeric,0);
      IF v_debit < 0 OR v_credit < 0 OR (v_debit > 0 AND v_credit > 0) OR (v_debit = 0 AND v_credit = 0) THEN
        RAISE EXCEPTION 'Cada movimiento debe tener un importe positivo en debe o haber, nunca en ambos.';
      END IF;
      SELECT EXISTS (
        SELECT 1 FROM public.accounting_accounts a
        WHERE a.id = v_account_id AND a.organization_id = p_organization_id
          AND a.is_active = true AND a.is_postable = true
      ) INTO v_account_ok;
      IF NOT v_account_ok THEN
        RAISE EXCEPTION 'Un código de cuenta no existe, está inactivo o no pertenece a esta empresa.';
      END IF;
      v_entry_debit := v_entry_debit + v_debit;
      v_entry_credit := v_entry_credit + v_credit;
      v_line_count := v_line_count + 1;
    END LOOP;
    IF v_entry_debit <= 0 OR round(v_entry_debit,2) <> round(v_entry_credit,2) THEN
      RAISE EXCEPTION 'Un asiento no está cuadrado. Debe y haber deben coincidir.';
    END IF;
    v_total_debit := v_total_debit + v_entry_debit;
    v_total_credit := v_total_credit + v_entry_credit;
  END LOOP;
  IF v_line_count > 2500 THEN RAISE EXCEPTION 'El libro supera el máximo de 2,500 movimientos.'; END IF;
  IF round(v_total_debit,2) <> round(v_total_credit,2) THEN RAISE EXCEPTION 'Los totales del libro no cuadran.'; END IF;

  INSERT INTO public.accounting_import_batches (
    organization_id, batch_name, source_file_name, source_file_sha256, import_mode,
    period_start, period_end, entry_count, line_count, total_debit, total_credit, status, created_by
  ) VALUES (
    p_organization_id, trim(p_batch_name), trim(p_source_file_name), p_source_file_sha256, p_import_mode,
    p_period_start, p_period_end, v_entry_count, v_line_count, v_total_debit, v_total_credit, 'posted', v_actor
  ) RETURNING id INTO v_batch_id;

  -- Segunda pasada: todos los asientos se insertan dentro de esta misma transacción.
  FOR v_entry IN SELECT value FROM jsonb_array_elements(p_entries)
  LOOP
    v_date := (v_entry->>'entry_date')::date;
    v_description := trim(v_entry->>'description');
    v_reference := nullif(trim(coalesce(v_entry->>'reference','')),'');
    INSERT INTO public.accounting_journal_entries (
      organization_id, entry_number, entry_date, description, reference, status, source, created_by
    ) VALUES (
      p_organization_id, v_entry_number, v_date, v_description, v_reference, 'posted', 'import', v_actor
    ) RETURNING id INTO v_entry_id;
    v_line_number := 0;
    FOR v_line IN SELECT value FROM jsonb_array_elements(v_entry->'lines')
    LOOP
      v_line_number := v_line_number + 1;
      INSERT INTO public.accounting_journal_lines (
        organization_id, journal_entry_id, account_id, line_number, description, debit, credit
      ) VALUES (
        p_organization_id, v_entry_id, (v_line->>'account_id')::uuid, v_line_number,
        nullif(trim(coalesce(v_line->>'description','')),''),
        COALESCE(NULLIF(v_line->>'debit','')::numeric,0),
        COALESCE(NULLIF(v_line->>'credit','')::numeric,0)
      );
    END LOOP;
    INSERT INTO public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, new_values)
    VALUES (p_organization_id, v_actor, 'accounting.journal.import', 'accounting_journal_entry', v_entry_id,
      jsonb_build_object('batch_id',v_batch_id,'entry_number',v_entry_number,'entry_date',v_date,'description',v_description));
    v_entry_number := v_entry_number + 1;
  END LOOP;

  INSERT INTO public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, new_values)
  VALUES (p_organization_id, v_actor, 'accounting.import.batch', 'accounting_import_batch', v_batch_id,
    jsonb_build_object('file',p_source_file_name,'mode',p_import_mode,'entries',v_entry_count,'lines',v_line_count,'debit',v_total_debit,'credit',v_total_credit));
  RETURN v_batch_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.side_business_plan_create(
  p_organization_id uuid,
  p_plan_type text,
  p_title text,
  p_context text,
  p_objective text,
  p_target text,
  p_period_start date,
  p_period_end date,
  p_estimated_budget numeric,
  p_currency text,
  p_resource_snapshot jsonb,
  p_actions jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid;
  v_plan_id uuid;
  v_action jsonb;
  v_sort integer := 0;
BEGIN
  v_actor := public.side_current_user_id();
  IF v_actor IS NULL OR NOT public.side_27_has_department_code_permission(p_organization_id,'administration','create') THEN
    RAISE EXCEPTION 'No tienes permiso para crear planes en esta empresa.';
  END IF;
  IF p_plan_type NOT IN ('business','administrative') THEN RAISE EXCEPTION 'Tipo de plan no válido.'; END IF;
  IF length(trim(coalesce(p_title,''))) NOT BETWEEN 4 AND 180 THEN RAISE EXCEPTION 'El título del plan debe tener entre 4 y 180 caracteres.'; END IF;
  IF length(trim(coalesce(p_objective,''))) NOT BETWEEN 5 AND 3000 THEN RAISE EXCEPTION 'El objetivo del plan debe tener entre 5 y 3,000 caracteres.'; END IF;
  IF p_period_start IS NULL OR p_period_end IS NULL OR p_period_end < p_period_start THEN RAISE EXCEPTION 'El periodo del plan no es válido.'; END IF;
  IF p_estimated_budget IS NULL OR p_estimated_budget < 0 THEN RAISE EXCEPTION 'El presupuesto no puede ser negativo.'; END IF;
  IF p_currency IS NULL OR p_currency !~ '^[A-Z]{3}$' THEN RAISE EXCEPTION 'La moneda no es válida.'; END IF;
  IF p_actions IS NULL OR jsonb_typeof(p_actions) <> 'array' OR jsonb_array_length(p_actions) NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'El plan debe incluir entre 1 y 20 acciones.';
  END IF;
  INSERT INTO public.business_plans (
    organization_id, plan_type, title, context, objective, target, period_start, period_end,
    estimated_budget, currency, resource_snapshot, status, created_by
  ) VALUES (
    p_organization_id, p_plan_type, trim(p_title), nullif(trim(coalesce(p_context,'')),''), trim(p_objective),
    nullif(trim(coalesce(p_target,'')),''), p_period_start, p_period_end, p_estimated_budget, p_currency,
    COALESCE(p_resource_snapshot,'{}'::jsonb), 'draft', v_actor
  ) RETURNING id INTO v_plan_id;

  FOR v_action IN SELECT value FROM jsonb_array_elements(p_actions)
  LOOP
    v_sort := v_sort + 1;
    IF length(trim(coalesce(v_action->>'action_title',''))) NOT BETWEEN 3 AND 220 THEN
      RAISE EXCEPTION 'Una acción del plan tiene un título no válido.';
    END IF;
    INSERT INTO public.business_plan_actions (
      organization_id, plan_id, action_title, resource_area, estimated_budget, expected_result, status, sort_order, created_by
    ) VALUES (
      p_organization_id, v_plan_id, trim(v_action->>'action_title'),
      CASE WHEN v_action->>'resource_area' IN ('human','material','financial','technology','commercial','process') THEN v_action->>'resource_area' ELSE 'process' END,
      COALESCE(NULLIF(v_action->>'estimated_budget','')::numeric,0),
      nullif(trim(coalesce(v_action->>'expected_result','')),''), 'todo', v_sort, v_actor
    );
  END LOOP;
  INSERT INTO public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, new_values)
  VALUES (p_organization_id, v_actor, 'business.plan.create', 'business_plan', v_plan_id,
    jsonb_build_object('plan_type',p_plan_type,'title',trim(p_title),'period_start',p_period_start,'period_end',p_period_end,'actions',v_sort));
  RETURN v_plan_id;
END;
$$;

REVOKE ALL ON FUNCTION public.side_accounting_seed_chart(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_accounting_post_journal_entry(uuid,date,text,text,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_accounting_reverse_journal_entry(uuid,uuid,date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_accounting_import_journal_batch(uuid,text,text,text,text,date,date,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_business_plan_create(uuid,text,text,text,text,text,date,date,numeric,text,jsonb,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.side_accounting_seed_chart(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_accounting_post_journal_entry(uuid,date,text,text,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_accounting_reverse_journal_entry(uuid,uuid,date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_accounting_import_journal_batch(uuid,text,text,text,text,date,date,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_business_plan_create(uuid,text,text,text,text,text,date,date,numeric,text,jsonb,jsonb) TO authenticated;


-- -----------------------------------------------------------------------------
-- 14. Acceso a funciones; las funciones SECURITY DEFINER validan permisos internamente.
-- -----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.side_27_can_manage_departments(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_27_has_department_permission(uuid,uuid,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_27_has_department_code_permission(uuid,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_27_can_manage_department(uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_27_my_department_codes(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_27_organization_role(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_27_my_department_access(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_27_seed_default_departments(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_27_after_organization_created() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_27_create_department_invite(uuid,uuid,text,text,jsonb,integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_27_validate_department_invite_for_send(uuid,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_27_mark_department_invite_sent(uuid,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_27_mark_department_invite_failed(uuid,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_27_revoke_department_invite(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_27_redeem_department_invite(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_27_list_department_invites(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_27_list_department_members(uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_27_set_department_member_status(uuid,uuid,uuid,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_27_owner_dashboard(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_27_publish_department_kpi(uuid,uuid,text,text,numeric,text,date,boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_27_guard_department_deactivation() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_27_audit_department_status() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.side_27_can_manage_departments(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_27_has_department_permission(uuid,uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_27_has_department_code_permission(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_27_can_manage_department(uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_27_my_department_codes(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_27_organization_role(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_27_my_department_access(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_27_create_department_invite(uuid,uuid,text,text,jsonb,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_27_validate_department_invite_for_send(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_27_mark_department_invite_sent(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_27_mark_department_invite_failed(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_27_revoke_department_invite(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_27_redeem_department_invite(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_27_list_department_invites(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_27_list_department_members(uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_27_set_department_member_status(uuid,uuid,uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_27_owner_dashboard(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_27_publish_department_kpi(uuid,uuid,text,text,numeric,text,date,boolean) TO authenticated;

GRANT SELECT,UPDATE ON public.side_departments TO authenticated;
GRANT SELECT ON public.side_department_memberships TO authenticated;
GRANT SELECT ON public.side_department_invites TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.side_department_records TO authenticated;
GRANT SELECT,INSERT,UPDATE ON public.side_department_requests TO authenticated;
GRANT SELECT ON public.side_department_kpis TO authenticated;
GRANT SELECT ON public.side_department_audit TO authenticated;


-- -----------------------------------------------------------------------------
-- 15. Protección de colaboración: una respuesta no puede alterar el origen,
--     destino ni el contenido original de una solicitud interdepartamental.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.side_27_guard_department_request_update()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
BEGIN
  IF ROW(NEW.organization_id,NEW.source_department_id,NEW.target_department_id,NEW.request_type,
         NEW.title,NEW.message,NEW.requested_by,NEW.due_at,NEW.created_at)
     IS DISTINCT FROM
     ROW(OLD.organization_id,OLD.source_department_id,OLD.target_department_id,OLD.request_type,
         OLD.title,OLD.message,OLD.requested_by,OLD.due_at,OLD.created_at) THEN
    RAISE EXCEPTION 'La solicitud original es inmutable. Solo el departamento destinatario puede responder y cambiar su estado.';
  END IF;
  IF OLD.status IN ('rejected','completed','cancelled') AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'Una solicitud finalizada no puede reabrirse. Crea una nueva solicitud.';
  END IF;
  IF NEW.responded_by IS DISTINCT FROM public.side_current_user_id() THEN
    RAISE EXCEPTION 'La respuesta debe quedar asociada al usuario autenticado.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS side_27_department_request_guard ON public.side_department_requests;
CREATE TRIGGER side_27_department_request_guard
BEFORE UPDATE ON public.side_department_requests
FOR EACH ROW EXECUTE FUNCTION public.side_27_guard_department_request_update();

-- ----------------------------------------------------------------------------
-- 16. Auditoría de operaciones departamentales. Registra metadatos sin copiar
--     expedientes, mensajes privados ni contenido de los registros.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.side_27_audit_department_data()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE v_row record; v_department_id uuid; v_organization_id uuid; v_entity_id text; v_action text;
BEGIN
  IF TG_OP='DELETE' THEN v_row:=OLD; ELSE v_row:=NEW; END IF;
  v_organization_id:=v_row.organization_id;
  v_department_id:=CASE WHEN TG_TABLE_NAME='side_department_requests' THEN v_row.source_department_id ELSE v_row.department_id END;
  v_entity_id:=v_row.id::text;
  v_action:=lower(TG_TABLE_NAME)||'.'||lower(TG_OP);
  INSERT INTO public.side_department_audit(organization_id,department_id,actor_user_id,action,entity_type,entity_id)
  VALUES(v_organization_id,v_department_id,public.side_current_user_id(),v_action,
    CASE WHEN TG_TABLE_NAME='side_department_requests' THEN 'department_request' ELSE 'department_record' END,v_entity_id);
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS side_27_department_records_audit ON public.side_department_records;
CREATE TRIGGER side_27_department_records_audit
AFTER INSERT OR UPDATE OR DELETE ON public.side_department_records
FOR EACH ROW EXECUTE FUNCTION public.side_27_audit_department_data();
DROP TRIGGER IF EXISTS side_27_department_requests_audit ON public.side_department_requests;
CREATE TRIGGER side_27_department_requests_audit
AFTER INSERT OR UPDATE OR DELETE ON public.side_department_requests
FOR EACH ROW EXECUTE FUNCTION public.side_27_audit_department_data();

REVOKE ALL ON FUNCTION public.side_27_guard_department_request_update() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_27_audit_department_data() FROM PUBLIC;

COMMIT;

-- NOTA DE MIGRACIÓN OPERATIVA:
-- 1) Los departamentos se crean para organizaciones existentes y nuevas.
-- 2) No se asignan usuarios automáticamente a todos los departamentos. Esto es
--    intencional: cada propietario debe invitar o asignar a sus responsables.
-- 3) El contenido histórico de side_workspace_state, finanzas y contabilidad no
--    se elimina. Sus lecturas se limitan al departamento responsable.
-- 4) El propietario conserva el resumen ejecutivo, licencias y la gestión de
--    invitaciones, pero no obtiene acceso automático a expedientes departamentales.
-- 5) El envío de correo requiere desplegar la Edge Function y configurar RESEND_API_KEY,
--    SIDE_FROM_EMAIL y SIDE_PUBLIC_URL como secretos del servidor.
