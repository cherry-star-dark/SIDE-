-- SIDE 2.8.3 | Centro colaborativo, invitaciones, calendario y notificaciones
-- Requiere SIDE 2.3 (licencias), SIDE 2.6 (Super Admin) y SIDE 2.7.2.
-- No altera precios, suscripciones ni datos históricos. Las capacidades por plan
-- quedan configurables desde el Centro Super Admin; NULL significa pendiente de configurar.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.organizations') IS NULL
     OR to_regclass('public.app_users') IS NULL
     OR to_regclass('public.organization_memberships') IS NULL
     OR to_regclass('public.side_license_plans') IS NULL
     OR to_regclass('public.side_organization_subscriptions') IS NULL
     OR to_regprocedure('public.side_current_user_id()') IS NULL
     OR to_regprocedure('public.side_is_org_member(uuid)') IS NULL
     OR to_regprocedure('public.side_has_org_role(uuid,text[])') IS NULL
     OR to_regprocedure('public.side_24_is_owner_super_admin()') IS NULL
     OR to_regprocedure('public.side_26_update_license_plan(text,text,text,numeric,text,boolean)') IS NULL THEN
    RAISE EXCEPTION 'SIDE 2.8.3 requiere las migraciones CORE, SIDE 2.3, SIDE 2.6 y SIDE 2.7.2. No se aplicó ningún cambio.';
  END IF;
END $$;

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

ALTER TABLE public.side_license_plans
  ADD COLUMN IF NOT EXISTS collaborator_seat_limit integer;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname='side_license_plans_collaborator_seat_limit_check'
      AND conrelid='public.side_license_plans'::regclass
  ) THEN
    ALTER TABLE public.side_license_plans
      ADD CONSTRAINT side_license_plans_collaborator_seat_limit_check
      CHECK (collaborator_seat_limit IS NULL OR collaborator_seat_limit BETWEEN 1 AND 5000);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.side_28_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('planning','active','on_hold','completed','cancelled')),
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high','critical')),
  start_date date,
  due_date date,
  created_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id,id),
  CHECK (length(trim(name)) BETWEEN 2 AND 180),
  CHECK (length(description) <= 5000),
  CHECK (due_date IS NULL OR start_date IS NULL OR due_date >= start_date)
);
CREATE INDEX IF NOT EXISTS side_28_projects_org_status_idx
  ON public.side_28_projects(organization_id,status,updated_at DESC);

CREATE TABLE IF NOT EXISTS public.side_28_project_members (
  organization_id uuid NOT NULL,
  project_id uuid NOT NULL,
  user_id uuid NOT NULL,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('owner','manager','member','viewer')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,project_id,user_id),
  FOREIGN KEY (organization_id,project_id)
    REFERENCES public.side_28_projects(organization_id,id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id,user_id)
    REFERENCES public.organization_memberships(organization_id,user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS side_28_project_members_user_idx
  ON public.side_28_project_members(organization_id,user_id,project_id);

-- El rol colaborativo es independiente del rol empresarial general (que históricamente
-- usa 'viewer' para cuentas invitadas). Esto permite que un invitado sea colaborador
-- o solo consulta sin ampliar sus permisos administrativos en otros módulos.
CREATE TABLE IF NOT EXISTS public.side_28_workspace_member_roles (
  organization_id uuid NOT NULL,
  user_id uuid NOT NULL,
  workspace_role text NOT NULL DEFAULT 'member' CHECK (workspace_role IN ('member','viewer')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,user_id),
  FOREIGN KEY (organization_id,user_id)
    REFERENCES public.organization_memberships(organization_id,user_id) ON DELETE CASCADE
);
INSERT INTO public.side_28_workspace_member_roles(organization_id,user_id,workspace_role)
SELECT organization_id,user_id,'member'
FROM public.organization_memberships WHERE status='active'
ON CONFLICT (organization_id,user_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.side_28_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  project_id uuid NOT NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','in_progress','blocked','completed','cancelled')),
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high','critical')),
  assigned_to uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  due_at timestamptz,
  created_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id,project_id)
    REFERENCES public.side_28_projects(organization_id,id) ON DELETE CASCADE,
  CHECK (length(trim(title)) BETWEEN 2 AND 180),
  CHECK (length(description) <= 5000)
);
CREATE INDEX IF NOT EXISTS side_28_tasks_project_status_idx
  ON public.side_28_tasks(organization_id,project_id,status,due_at);
CREATE INDEX IF NOT EXISTS side_28_tasks_assigned_idx
  ON public.side_28_tasks(organization_id,assigned_to,status,due_at);

CREATE TABLE IF NOT EXISTS public.side_28_workspace_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  invited_email text NOT NULL,
  invited_role text NOT NULL DEFAULT 'member' CHECK (invited_role IN ('member','viewer')),
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  token_hint text NOT NULL CHECK (length(token_hint)=6),
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created','redeemed','expired','revoked')),
  invited_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  expires_at timestamptz NOT NULL,
  redeemed_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  redeemed_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (invited_email=lower(trim(invited_email)) AND position('@' IN invited_email)>1),
  CHECK (expires_at>created_at)
);
CREATE INDEX IF NOT EXISTS side_28_workspace_invites_org_idx
  ON public.side_28_workspace_invites(organization_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS side_28_workspace_invites_email_idx
  ON public.side_28_workspace_invites(invited_email,status,expires_at);

CREATE TABLE IF NOT EXISTS public.side_28_calendar_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  project_id uuid REFERENCES public.side_28_projects(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  event_type text NOT NULL DEFAULT 'meeting' CHECK (event_type IN ('meeting','deadline','milestone','reminder')),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  all_day boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(trim(title)) BETWEEN 2 AND 180),
  CHECK (length(description)<=5000),
  CHECK (ends_at IS NULL OR ends_at>=starts_at)
);
CREATE INDEX IF NOT EXISTS side_28_calendar_org_start_idx
  ON public.side_28_calendar_events(organization_id,starts_at);

CREATE TABLE IF NOT EXISTS public.side_28_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  recipient_user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('task','project','calendar','invitation','system')),
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  action_section text NOT NULL DEFAULT 'notifications',
  entity_id uuid,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(trim(title)) BETWEEN 2 AND 180),
  CHECK (length(body)<=2000)
);
CREATE INDEX IF NOT EXISTS side_28_notifications_user_idx
  ON public.side_28_notifications(recipient_user_id,read_at,created_at DESC);

CREATE OR REPLACE FUNCTION public.side_28_touch_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN NEW.updated_at:=now(); RETURN NEW; END; $$;

DROP TRIGGER IF EXISTS side_28_projects_touch ON public.side_28_projects;
CREATE TRIGGER side_28_projects_touch BEFORE UPDATE ON public.side_28_projects FOR EACH ROW EXECUTE FUNCTION public.side_28_touch_updated_at();
DROP TRIGGER IF EXISTS side_28_tasks_touch ON public.side_28_tasks;
CREATE TRIGGER side_28_tasks_touch BEFORE UPDATE ON public.side_28_tasks FOR EACH ROW EXECUTE FUNCTION public.side_28_touch_updated_at();
DROP TRIGGER IF EXISTS side_28_invites_touch ON public.side_28_workspace_invites;
CREATE TRIGGER side_28_invites_touch BEFORE UPDATE ON public.side_28_workspace_invites FOR EACH ROW EXECUTE FUNCTION public.side_28_touch_updated_at();
DROP TRIGGER IF EXISTS side_28_calendar_touch ON public.side_28_calendar_events;
CREATE TRIGGER side_28_calendar_touch BEFORE UPDATE ON public.side_28_calendar_events FOR EACH ROW EXECUTE FUNCTION public.side_28_touch_updated_at();

CREATE OR REPLACE FUNCTION public.side_28_is_workspace_manager(p_organization_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=public,pg_temp AS $$
  SELECT coalesce(public.side_has_org_role(p_organization_id,ARRAY['owner','admin','manager']::text[]),false);
$$;

CREATE OR REPLACE FUNCTION public.side_28_is_workspace_editor(p_organization_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=public,pg_temp AS $$
  SELECT public.side_is_org_member(p_organization_id)
    AND (public.side_28_is_workspace_manager(p_organization_id)
      OR EXISTS (
        SELECT 1 FROM public.organization_memberships om
        LEFT JOIN public.side_28_workspace_member_roles wr
          ON wr.organization_id=om.organization_id AND wr.user_id=om.user_id
        WHERE om.organization_id=p_organization_id
          AND om.user_id=public.side_current_user_id() AND om.status='active'
          AND coalesce(wr.workspace_role,'member')='member'
      ));
$$;

CREATE OR REPLACE FUNCTION public.side_28_list_workspace_members(p_organization_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=public,pg_temp AS $$
BEGIN
  IF NOT public.side_is_org_member(p_organization_id) THEN RAISE EXCEPTION 'No perteneces a esta organización.'; END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('user_id',om.user_id,'email',u.email,'role',coalesce(wr.workspace_role,CASE WHEN om.role IN ('owner','admin') THEN om.role ELSE 'member' END)) ORDER BY lower(u.email))
    FROM public.organization_memberships om JOIN public.app_users u ON u.id=om.user_id
    LEFT JOIN public.side_28_workspace_member_roles wr ON wr.organization_id=om.organization_id AND wr.user_id=om.user_id
    WHERE om.organization_id=p_organization_id AND om.status='active'), '[]'::jsonb);
END; $$;

CREATE OR REPLACE FUNCTION public.side_28_can_access_project(p_organization_id uuid,p_project_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=public,pg_temp AS $$
  SELECT public.side_is_org_member(p_organization_id)
    AND EXISTS (
      SELECT 1 FROM public.side_28_projects p
      WHERE p.organization_id=p_organization_id AND p.id=p_project_id
        AND (public.side_28_is_workspace_manager(p_organization_id)
          OR EXISTS (SELECT 1 FROM public.side_28_project_members pm
            WHERE pm.organization_id=p_organization_id AND pm.project_id=p_project_id
              AND pm.user_id=public.side_current_user_id()))
    );
$$;

CREATE OR REPLACE FUNCTION public.side_28_seed_project_members()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,pg_temp AS $$
BEGIN
  INSERT INTO public.side_28_project_members(organization_id,project_id,user_id,role)
  SELECT NEW.organization_id,NEW.id,om.user_id,
    CASE WHEN om.user_id=NEW.created_by THEN 'owner'
      WHEN om.role='owner' THEN 'owner' WHEN om.role='admin' THEN 'manager'
      WHEN wr.workspace_role='viewer' THEN 'viewer' ELSE 'member' END
  FROM public.organization_memberships om
  LEFT JOIN public.side_28_workspace_member_roles wr ON wr.organization_id=om.organization_id AND wr.user_id=om.user_id
  WHERE om.organization_id=NEW.organization_id AND om.status='active'
  ON CONFLICT (organization_id,project_id,user_id) DO NOTHING;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS side_28_projects_seed_members ON public.side_28_projects;
CREATE TRIGGER side_28_projects_seed_members AFTER INSERT ON public.side_28_projects
FOR EACH ROW EXECUTE FUNCTION public.side_28_seed_project_members();

INSERT INTO public.side_28_project_members(organization_id,project_id,user_id,role)
SELECT p.organization_id,p.id,om.user_id,
  CASE WHEN om.user_id=p.created_by THEN 'owner'
    WHEN om.role='owner' THEN 'owner' WHEN om.role='admin' THEN 'manager'
    WHEN wr.workspace_role='viewer' THEN 'viewer' ELSE 'member' END
FROM public.side_28_projects p
JOIN public.organization_memberships om ON om.organization_id=p.organization_id AND om.status='active'
LEFT JOIN public.side_28_workspace_member_roles wr ON wr.organization_id=om.organization_id AND wr.user_id=om.user_id
ON CONFLICT (organization_id,project_id,user_id) DO NOTHING;

-- Cualquier integrante nuevo o reactivado en la organización se incorpora a los
-- proyectos existentes. Así también funcionan las invitaciones departamentales previas.
CREATE OR REPLACE FUNCTION public.side_28_sync_member_to_projects()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,pg_temp AS $$
BEGIN
  IF NEW.status='active' THEN
    INSERT INTO public.side_28_workspace_member_roles(organization_id,user_id,workspace_role)
    VALUES(NEW.organization_id,NEW.user_id,'member')
    ON CONFLICT (organization_id,user_id) DO NOTHING;
    INSERT INTO public.side_28_project_members(organization_id,project_id,user_id,role)
    SELECT p.organization_id,p.id,NEW.user_id,
      CASE WHEN NEW.role='owner' THEN 'owner' WHEN NEW.role='admin' THEN 'manager'
        WHEN wr.workspace_role='viewer' THEN 'viewer' ELSE 'member' END
    FROM public.side_28_projects p
    LEFT JOIN public.side_28_workspace_member_roles wr
      ON wr.organization_id=NEW.organization_id AND wr.user_id=NEW.user_id
    WHERE p.organization_id=NEW.organization_id
    ON CONFLICT (organization_id,project_id,user_id) DO NOTHING;
  END IF;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS side_28_membership_sync_insert ON public.organization_memberships;
CREATE TRIGGER side_28_membership_sync_insert AFTER INSERT ON public.organization_memberships
FOR EACH ROW EXECUTE FUNCTION public.side_28_sync_member_to_projects();
DROP TRIGGER IF EXISTS side_28_membership_sync_update ON public.organization_memberships;
CREATE TRIGGER side_28_membership_sync_update AFTER UPDATE OF status ON public.organization_memberships
FOR EACH ROW WHEN (NEW.status='active' AND OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION public.side_28_sync_member_to_projects();

CREATE OR REPLACE FUNCTION public.side_28_notify_task_changes()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,pg_temp AS $$
DECLARE v_actor uuid:=public.side_current_user_id();
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.assigned_to IS NOT NULL AND NEW.assigned_to<>NEW.created_by THEN
      INSERT INTO public.side_28_notifications(organization_id,recipient_user_id,category,title,body,action_section,entity_id)
      VALUES(NEW.organization_id,NEW.assigned_to,'task','Te asignaron una actividad',NEW.title,'collaboration',NEW.id);
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.assigned_to IS DISTINCT FROM NEW.assigned_to
     AND NEW.assigned_to IS NOT NULL AND NEW.assigned_to<>v_actor THEN
    INSERT INTO public.side_28_notifications(organization_id,recipient_user_id,category,title,body,action_section,entity_id)
    VALUES(NEW.organization_id,NEW.assigned_to,'task','Te asignaron una actividad',NEW.title,'collaboration',NEW.id);
  END IF;
  IF OLD.status IS DISTINCT FROM NEW.status AND NEW.created_by IS NOT NULL AND NEW.created_by<>v_actor THEN
    INSERT INTO public.side_28_notifications(organization_id,recipient_user_id,category,title,body,action_section,entity_id)
    VALUES(NEW.organization_id,NEW.created_by,'task','Actualización de actividad',NEW.title||' · Estado: '||NEW.status,'collaboration',NEW.id);
  END IF;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS side_28_tasks_notify ON public.side_28_tasks;
DROP TRIGGER IF EXISTS side_28_tasks_notify_insert ON public.side_28_tasks;
DROP TRIGGER IF EXISTS side_28_tasks_notify_update ON public.side_28_tasks;
CREATE TRIGGER side_28_tasks_notify_insert AFTER INSERT ON public.side_28_tasks
FOR EACH ROW EXECUTE FUNCTION public.side_28_notify_task_changes();
CREATE TRIGGER side_28_tasks_notify_update AFTER UPDATE OF assigned_to,status ON public.side_28_tasks
FOR EACH ROW EXECUTE FUNCTION public.side_28_notify_task_changes();

CREATE OR REPLACE FUNCTION public.side_28_notify_project_created()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,pg_temp AS $$
BEGIN
  INSERT INTO public.side_28_notifications(organization_id,recipient_user_id,category,title,body,action_section,entity_id)
  SELECT NEW.organization_id,om.user_id,'project','Nuevo proyecto compartido',NEW.name,'collaboration',NEW.id
  FROM public.organization_memberships om
  WHERE om.organization_id=NEW.organization_id AND om.status='active' AND om.user_id<>NEW.created_by;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS side_28_projects_notify ON public.side_28_projects;
CREATE TRIGGER side_28_projects_notify AFTER INSERT ON public.side_28_projects
FOR EACH ROW EXECUTE FUNCTION public.side_28_notify_project_created();

CREATE OR REPLACE FUNCTION public.side_28_notify_calendar_event()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,pg_temp AS $$
DECLARE v_title text; v_body text; v_org uuid; v_actor uuid;
BEGIN
  v_title:=NEW.title;
  v_body:=to_char(NEW.starts_at AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI')||' UTC';
  v_org:=NEW.organization_id;
  v_actor:=NEW.created_by;
  INSERT INTO public.side_28_notifications(organization_id,recipient_user_id,category,title,body,action_section,entity_id)
  SELECT v_org,om.user_id,'calendar',CASE WHEN TG_OP='INSERT' THEN 'Nuevo evento empresarial' ELSE 'Evento empresarial actualizado' END,v_title||' · '||v_body,'calendar',NEW.id
  FROM public.organization_memberships om
  WHERE om.organization_id=v_org AND om.status='active' AND om.user_id<>v_actor;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS side_28_calendar_notify_insert ON public.side_28_calendar_events;
DROP TRIGGER IF EXISTS side_28_calendar_notify_update ON public.side_28_calendar_events;
CREATE TRIGGER side_28_calendar_notify_insert AFTER INSERT ON public.side_28_calendar_events
FOR EACH ROW EXECUTE FUNCTION public.side_28_notify_calendar_event();
CREATE TRIGGER side_28_calendar_notify_update AFTER UPDATE OF title,description,event_type,starts_at,ends_at,all_day ON public.side_28_calendar_events
FOR EACH ROW EXECUTE FUNCTION public.side_28_notify_calendar_event();

-- Actualiza precio y capacidad en una única transacción desde el Super Admin propietario.
CREATE OR REPLACE FUNCTION public.side_28_update_license_plan(
  p_plan_code text,p_plan_name text,p_description text,p_price numeric,
  p_currency text,p_is_active boolean,p_seat_limit integer
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,pg_temp AS $$
BEGIN
  IF NOT public.side_24_is_owner_super_admin() THEN
    RAISE EXCEPTION 'Solo el Super Admin propietario puede administrar los planes.';
  END IF;
  IF p_seat_limit IS NOT NULL AND (p_seat_limit<1 OR p_seat_limit>5000) THEN
    RAISE EXCEPTION 'La capacidad debe estar entre 1 y 5000 colaboradores.';
  END IF;
  PERFORM public.side_26_update_license_plan(
    p_plan_code,p_plan_name,p_description,p_price,p_currency,p_is_active
  );
  UPDATE public.side_license_plans
  SET collaborator_seat_limit=p_seat_limit,updated_at=now()
  WHERE plan_code=p_plan_code;
  IF NOT FOUND THEN RAISE EXCEPTION 'No existe el plan indicado.'; END IF;
END; $$;

CREATE OR REPLACE FUNCTION public.side_28_create_workspace_invite(p_organization_id uuid,p_invited_email text,p_invited_role text DEFAULT 'member')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,extensions,pg_temp AS $$
DECLARE v_actor uuid:=public.side_current_user_id(); v_email text:=lower(trim(coalesce(p_invited_email,'')));
  v_plan public.side_license_plans%ROWTYPE; v_seats integer; v_limit integer; v_code text; v_invite public.side_28_workspace_invites%ROWTYPE;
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
  SELECT lp.* INTO v_plan
  FROM public.side_organization_subscriptions s JOIN public.side_license_plans lp ON lp.plan_code=s.plan_code
  WHERE s.organization_id=p_organization_id AND s.status='active' AND s.period_start<=now() AND s.period_end>now()
  ORDER BY s.period_end DESC LIMIT 1 FOR UPDATE OF s;
  IF NOT FOUND THEN RAISE EXCEPTION 'La organización necesita una licencia activa para invitar colaboradores.'; END IF;
  v_limit:=v_plan.collaborator_seat_limit;
  IF v_limit IS NULL THEN RAISE EXCEPTION 'El límite de colaboradores de este plan aún no está configurado en Super Admin.'; END IF;
  SELECT count(*) INTO v_seats FROM public.organization_memberships om
  WHERE om.organization_id=p_organization_id AND om.status='active';
  v_seats:=v_seats+(SELECT count(*) FROM public.side_28_workspace_invites i
    WHERE i.organization_id=p_organization_id AND i.status='created' AND i.expires_at>now());
  IF v_seats>=v_limit THEN RAISE EXCEPTION 'La licencia alcanzó su capacidad de % colaboradores. Actualiza el plan para invitar a más personas.',v_limit; END IF;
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
END; $$;

CREATE OR REPLACE FUNCTION public.side_28_list_workspace_invites(p_organization_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=public,pg_temp AS $$
BEGIN
  IF NOT public.side_has_org_role(p_organization_id,ARRAY['owner','admin']::text[]) THEN RAISE EXCEPTION 'No tienes permiso para consultar las invitaciones.'; END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'invited_email',i.invited_email,'invited_role',i.invited_role,
    'token_hint',i.token_hint,'status',CASE WHEN i.status='created' AND i.expires_at<=now() THEN 'expired' ELSE i.status END,
    'expires_at',i.expires_at,'created_at',i.created_at,'redeemed_at',i.redeemed_at)
    ORDER BY i.created_at DESC)
    FROM public.side_28_workspace_invites i WHERE i.organization_id=p_organization_id), '[]'::jsonb);
END; $$;

CREATE OR REPLACE FUNCTION public.side_28_revoke_workspace_invite(p_invite_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,pg_temp AS $$
DECLARE v_inv public.side_28_workspace_invites%ROWTYPE;
BEGIN
  SELECT * INTO v_inv FROM public.side_28_workspace_invites WHERE id=p_invite_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No existe la invitación.'; END IF;
  IF NOT public.side_has_org_role(v_inv.organization_id,ARRAY['owner','admin']::text[]) THEN RAISE EXCEPTION 'Solo el propietario o administrador puede revocar esta invitación.'; END IF;
  IF v_inv.status='redeemed' THEN RAISE EXCEPTION 'Una invitación aceptada no puede revocarse; administra la membresía desde la organización.'; END IF;
  UPDATE public.side_28_workspace_invites SET status='revoked',revoked_at=now(),updated_at=now() WHERE id=p_invite_id;
END; $$;

CREATE OR REPLACE FUNCTION public.side_28_redeem_workspace_invite(p_activation_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,extensions,pg_temp AS $$
DECLARE v_user uuid:=public.side_current_user_id(); v_email text:=lower(trim(coalesce(auth.jwt()->>'email','')));
  v_inv public.side_28_workspace_invites%ROWTYPE; v_limit integer; v_seats integer; v_status text;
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
  SELECT lp.collaborator_seat_limit INTO v_limit
  FROM public.side_organization_subscriptions s JOIN public.side_license_plans lp ON lp.plan_code=s.plan_code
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
  ON CONFLICT (organization_id,user_id) DO UPDATE
    SET workspace_role=EXCLUDED.workspace_role,updated_at=now();
  INSERT INTO public.side_28_project_members(organization_id,project_id,user_id,role)
  SELECT p.organization_id,p.id,v_user,CASE WHEN v_inv.invited_role='viewer' THEN 'viewer' ELSE 'member' END
  FROM public.side_28_projects p WHERE p.organization_id=v_inv.organization_id
  ON CONFLICT (organization_id,project_id,user_id) DO UPDATE
    SET role=EXCLUDED.role;
  UPDATE public.side_28_workspace_invites SET status='redeemed',redeemed_by=v_user,redeemed_at=now(),updated_at=now() WHERE id=v_inv.id;
  INSERT INTO public.side_28_notifications(organization_id,recipient_user_id,category,title,body,action_section,entity_id)
  VALUES(v_inv.organization_id,v_inv.invited_by,'invitation','Invitación aceptada',v_email||' se unió al espacio colaborativo.','collaboration',v_inv.id);
  RETURN jsonb_build_object('status','active','organization_id',v_inv.organization_id,'role',v_inv.invited_role);
END; $$;

-- Acceso a proyectos y tareas. La membresía empresarial no se amplía a otras empresas.
ALTER TABLE public.side_28_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_28_project_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_28_workspace_member_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_28_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_28_workspace_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_28_calendar_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_28_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS side_28_projects_select ON public.side_28_projects;
CREATE POLICY side_28_projects_select ON public.side_28_projects FOR SELECT TO authenticated
USING (public.side_28_can_access_project(organization_id,id));
DROP POLICY IF EXISTS side_28_projects_insert ON public.side_28_projects;
CREATE POLICY side_28_projects_insert ON public.side_28_projects FOR INSERT TO authenticated
WITH CHECK (created_by=public.side_current_user_id() AND public.side_28_is_workspace_manager(organization_id));
DROP POLICY IF EXISTS side_28_projects_update ON public.side_28_projects;
CREATE POLICY side_28_projects_update ON public.side_28_projects FOR UPDATE TO authenticated
USING (public.side_28_can_access_project(organization_id,id) AND public.side_28_is_workspace_manager(organization_id))
WITH CHECK (public.side_28_is_workspace_manager(organization_id));
DROP POLICY IF EXISTS side_28_projects_delete ON public.side_28_projects;
CREATE POLICY side_28_projects_delete ON public.side_28_projects FOR DELETE TO authenticated
USING (public.side_28_is_workspace_manager(organization_id));

DROP POLICY IF EXISTS side_28_project_members_select ON public.side_28_project_members;
CREATE POLICY side_28_project_members_select ON public.side_28_project_members FOR SELECT TO authenticated
USING (public.side_28_can_access_project(organization_id,project_id));

DROP POLICY IF EXISTS side_28_workspace_member_roles_select ON public.side_28_workspace_member_roles;
CREATE POLICY side_28_workspace_member_roles_select ON public.side_28_workspace_member_roles FOR SELECT TO authenticated
USING (user_id=public.side_current_user_id() AND public.side_is_org_member(organization_id));

DROP POLICY IF EXISTS side_28_tasks_select ON public.side_28_tasks;
CREATE POLICY side_28_tasks_select ON public.side_28_tasks FOR SELECT TO authenticated
USING (public.side_28_can_access_project(organization_id,project_id));
DROP POLICY IF EXISTS side_28_tasks_insert ON public.side_28_tasks;
CREATE POLICY side_28_tasks_insert ON public.side_28_tasks FOR INSERT TO authenticated
WITH CHECK (side_28_tasks.created_by=public.side_current_user_id()
  AND public.side_28_can_access_project(side_28_tasks.organization_id,side_28_tasks.project_id)
  AND public.side_28_is_workspace_editor(side_28_tasks.organization_id)
  AND (side_28_tasks.assigned_to IS NULL OR EXISTS(
    SELECT 1 FROM public.organization_memberships om
    WHERE om.organization_id=side_28_tasks.organization_id
      AND om.user_id=side_28_tasks.assigned_to AND om.status='active'
  )));
DROP POLICY IF EXISTS side_28_tasks_update ON public.side_28_tasks;
CREATE POLICY side_28_tasks_update ON public.side_28_tasks FOR UPDATE TO authenticated
USING (public.side_28_can_access_project(organization_id,project_id) AND public.side_28_is_workspace_editor(organization_id))
WITH CHECK (public.side_28_can_access_project(organization_id,project_id) AND public.side_28_is_workspace_editor(organization_id));
DROP POLICY IF EXISTS side_28_tasks_delete ON public.side_28_tasks;
CREATE POLICY side_28_tasks_delete ON public.side_28_tasks FOR DELETE TO authenticated
USING ((created_by=public.side_current_user_id() AND public.side_28_is_workspace_editor(organization_id)) OR public.side_28_is_workspace_manager(organization_id));

DROP POLICY IF EXISTS side_28_calendar_select ON public.side_28_calendar_events;
CREATE POLICY side_28_calendar_select ON public.side_28_calendar_events FOR SELECT TO authenticated
USING (public.side_is_org_member(organization_id));
DROP POLICY IF EXISTS side_28_calendar_insert ON public.side_28_calendar_events;
CREATE POLICY side_28_calendar_insert ON public.side_28_calendar_events FOR INSERT TO authenticated
WITH CHECK (created_by=public.side_current_user_id() AND public.side_28_is_workspace_editor(organization_id));
DROP POLICY IF EXISTS side_28_calendar_update ON public.side_28_calendar_events;
CREATE POLICY side_28_calendar_update ON public.side_28_calendar_events FOR UPDATE TO authenticated
USING ((created_by=public.side_current_user_id() AND public.side_28_is_workspace_editor(organization_id)) OR public.side_28_is_workspace_manager(organization_id))
WITH CHECK (public.side_is_org_member(organization_id) AND public.side_28_is_workspace_editor(organization_id));
DROP POLICY IF EXISTS side_28_calendar_delete ON public.side_28_calendar_events;
CREATE POLICY side_28_calendar_delete ON public.side_28_calendar_events FOR DELETE TO authenticated
USING ((created_by=public.side_current_user_id() AND public.side_28_is_workspace_editor(organization_id)) OR public.side_28_is_workspace_manager(organization_id));

DROP POLICY IF EXISTS side_28_notifications_select ON public.side_28_notifications;
CREATE POLICY side_28_notifications_select ON public.side_28_notifications FOR SELECT TO authenticated
USING (recipient_user_id=public.side_current_user_id() AND public.side_is_org_member(organization_id));
DROP POLICY IF EXISTS side_28_notifications_update ON public.side_28_notifications;
CREATE POLICY side_28_notifications_update ON public.side_28_notifications FOR UPDATE TO authenticated
USING (recipient_user_id=public.side_current_user_id() AND public.side_is_org_member(organization_id))
WITH CHECK (recipient_user_id=public.side_current_user_id() AND public.side_is_org_member(organization_id));

REVOKE ALL ON public.side_28_projects,public.side_28_project_members,public.side_28_workspace_member_roles,public.side_28_tasks,
  public.side_28_workspace_invites,public.side_28_calendar_events,public.side_28_notifications FROM anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.side_28_projects TO authenticated;
GRANT SELECT ON public.side_28_project_members,public.side_28_workspace_member_roles TO authenticated;
GRANT SELECT,INSERT,DELETE ON public.side_28_tasks TO authenticated;
GRANT UPDATE(status) ON public.side_28_tasks TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.side_28_calendar_events TO authenticated;
GRANT SELECT ON public.side_28_notifications TO authenticated;
GRANT UPDATE(read_at) ON public.side_28_notifications TO authenticated;

REVOKE ALL ON FUNCTION public.side_28_touch_updated_at() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_28_seed_project_members() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_28_sync_member_to_projects() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_28_notify_task_changes() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_28_notify_project_created() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_28_notify_calendar_event() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_28_is_workspace_manager(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_28_can_access_project(uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_28_is_workspace_editor(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_28_list_workspace_members(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_28_update_license_plan(text,text,text,numeric,text,boolean,integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_28_create_workspace_invite(uuid,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_28_list_workspace_invites(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_28_revoke_workspace_invite(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.side_28_redeem_workspace_invite(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.side_28_is_workspace_manager(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_28_can_access_project(uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_28_is_workspace_editor(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_28_list_workspace_members(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_28_update_license_plan(text,text,text,numeric,text,boolean,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_28_create_workspace_invite(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_28_list_workspace_invites(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_28_revoke_workspace_invite(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_28_redeem_workspace_invite(text) TO authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname='supabase_realtime') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='side_28_notifications') THEN
      EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.side_28_notifications';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='side_28_calendar_events') THEN
      EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.side_28_calendar_events';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='side_28_tasks') THEN
      EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.side_28_tasks';
    END IF;
  END IF;
END $$;

COMMIT;
