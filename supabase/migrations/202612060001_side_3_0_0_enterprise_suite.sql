-- SIDE 3.0.0 | Suite empresarial integral
-- Seguridad, respaldos, importación, portal externo, inventarios, objetivos y configuración.
-- Depende de SIDE Core + migraciones 2.8.3, 2.8.4 y 2.9.0.
-- No altera planes, precios, tokens de licencia ni registros históricos.
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.organizations') IS NULL
     OR to_regclass('public.app_users') IS NULL
     OR to_regclass('public.organization_memberships') IS NULL
     OR to_regprocedure('public.side_current_user_id()') IS NULL
     OR to_regprocedure('public.side_is_org_member(uuid)') IS NULL
     OR to_regprocedure('public.side_28_is_workspace_editor(uuid)') IS NULL
     OR to_regprocedure('public.side_28_is_workspace_manager(uuid)') IS NULL
     OR to_regprocedure('public.side_28_list_workspace_members(uuid)') IS NULL
     OR to_regprocedure('extensions.digest(bytea,text)') IS NULL THEN
    RAISE EXCEPTION 'SIDE 3.0.0 requiere SIDE Core, migraciones 2.8.x y pgcrypto (extensions.digest). No se aplicó ningún cambio.';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.side_300_can_edit(p_organization_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=public,pg_temp AS $$
  SELECT public.side_is_org_member(p_organization_id)
    AND public.side_28_is_workspace_editor(p_organization_id);
$$;
CREATE OR REPLACE FUNCTION public.side_300_can_manage(p_organization_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=public,pg_temp AS $$
  SELECT public.side_is_org_member(p_organization_id)
    AND public.side_28_is_workspace_manager(p_organization_id);
$$;

-- 1. Seguridad: revisiones explícitas de acceso y permisos por organización.
CREATE TABLE IF NOT EXISTS public.side_300_access_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  reviewed_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  member_count integer NOT NULL CHECK (member_count>=0),
  review_note text NOT NULL DEFAULT '',
  roster_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(review_note)<=2000),
  CHECK (jsonb_typeof(roster_snapshot)='array')
);
CREATE INDEX IF NOT EXISTS side_300_access_reviews_org_idx
  ON public.side_300_access_reviews(organization_id,created_at DESC);

-- 2. Respaldos de datos: snapshot lógico por organización, versionado y con huella.
CREATE TABLE IF NOT EXISTS public.side_300_backup_archives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  archive_name text NOT NULL,
  schema_version text NOT NULL DEFAULT '3.0.0',
  snapshot jsonb NOT NULL,
  snapshot_sha256 text NOT NULL CHECK (snapshot_sha256 ~ '^[a-f0-9]{64}$'),
  record_count integer NOT NULL CHECK (record_count>=0),
  byte_size bigint NOT NULL CHECK (byte_size BETWEEN 1 AND 10485760),
  created_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(trim(archive_name)) BETWEEN 2 AND 160),
  CHECK (jsonb_typeof(snapshot)='object')
);
CREATE INDEX IF NOT EXISTS side_300_backup_archives_org_idx
  ON public.side_300_backup_archives(organization_id,created_at DESC);

-- 3. Importación general Excel/CSV: lotes y filas normalizadas en staging.
CREATE TABLE IF NOT EXISTS public.side_300_import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  dataset_key text NOT NULL CHECK (dataset_key IN ('general','inventory','customers','suppliers','finance','operations')),
  source_file_name text NOT NULL,
  source_sha256 text NOT NULL CHECK (source_sha256 ~ '^[a-f0-9]{64}$'),
  row_count integer NOT NULL CHECK (row_count BETWEEN 1 AND 10000),
  valid_count integer NOT NULL CHECK (valid_count BETWEEN 0 AND row_count),
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed','review_required','rejected')),
  validation_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(source_file_name) BETWEEN 1 AND 240),
  CHECK (jsonb_typeof(validation_summary)='object')
);
CREATE INDEX IF NOT EXISTS side_300_import_batches_org_idx
  ON public.side_300_import_batches(organization_id,created_at DESC);
CREATE TABLE IF NOT EXISTS public.side_300_import_rows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  batch_id uuid NOT NULL REFERENCES public.side_300_import_batches(id) ON DELETE CASCADE,
  row_number integer NOT NULL CHECK (row_number>=1),
  row_data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(batch_id,row_number),
  CHECK (jsonb_typeof(row_data)='object')
);
CREATE INDEX IF NOT EXISTS side_300_import_rows_batch_idx
  ON public.side_300_import_rows(organization_id,batch_id,row_number);

-- 4. Portal externo: contactos, invitaciones y contenido explícitamente compartido.
CREATE TABLE IF NOT EXISTS public.side_300_external_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  contact_type text NOT NULL CHECK (contact_type IN ('customer','supplier')),
  display_name text NOT NULL,
  email text NOT NULL,
  company_name text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(trim(display_name)) BETWEEN 2 AND 160),
  CHECK (email=lower(trim(email)) AND position('@' IN email)>1),
  UNIQUE(organization_id,id)
);
CREATE INDEX IF NOT EXISTS side_300_external_contacts_org_idx
  ON public.side_300_external_contacts(organization_id,contact_type,status,display_name);
CREATE UNIQUE INDEX IF NOT EXISTS side_300_external_contacts_email_uidx
  ON public.side_300_external_contacts(organization_id,contact_type,email);
CREATE TABLE IF NOT EXISTS public.side_300_external_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  contact_id uuid NOT NULL,
  invited_email text NOT NULL,
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  token_hint text NOT NULL CHECK (length(token_hint)=6),
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created','redeemed','expired','revoked')),
  invited_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  expires_at timestamptz NOT NULL,
  redeemed_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  redeemed_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id,contact_id) REFERENCES public.side_300_external_contacts(organization_id,id) ON DELETE CASCADE,
  CHECK (invited_email=lower(trim(invited_email)) AND position('@' IN invited_email)>1),
  CHECK (expires_at>created_at)
);
CREATE INDEX IF NOT EXISTS side_300_external_invites_org_idx
  ON public.side_300_external_invites(organization_id,status,created_at DESC);
CREATE TABLE IF NOT EXISTS public.side_300_external_members (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(organization_id,contact_id,user_id),
  FOREIGN KEY (organization_id,contact_id) REFERENCES public.side_300_external_contacts(organization_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS side_300_external_members_user_idx
  ON public.side_300_external_members(user_id,status,organization_id);
CREATE TABLE IF NOT EXISTS public.side_300_portal_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  contact_id uuid NOT NULL,
  entry_type text NOT NULL CHECK (entry_type IN ('order_status','service_update','document_reference','message')),
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  reference_code text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'published' CHECK (status IN ('draft','published','archived')),
  visible_to_external boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id,contact_id) REFERENCES public.side_300_external_contacts(organization_id,id) ON DELETE CASCADE,
  CHECK (length(trim(title)) BETWEEN 2 AND 180),
  CHECK (length(body)<=5000),
  CHECK (length(reference_code)<=100)
);
CREATE INDEX IF NOT EXISTS side_300_portal_entries_contact_idx
  ON public.side_300_portal_entries(organization_id,contact_id,status,created_at DESC);

CREATE OR REPLACE FUNCTION public.side_300_is_external_contact(p_organization_id uuid,p_contact_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM public.side_300_external_members m
  WHERE m.organization_id=p_organization_id AND m.contact_id=p_contact_id
    AND m.user_id=public.side_current_user_id() AND m.status='active');
$$;

CREATE OR REPLACE FUNCTION public.side_300_redeem_external_invite(p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,extensions,pg_temp AS $$
DECLARE
  v_actor uuid:=public.side_current_user_id();
  v_email text:=lower(trim(coalesce(auth.jwt()->>'email','')));
  v_hash text;
  v_invite public.side_300_external_invites%ROWTYPE;
  v_contact public.side_300_external_contacts%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR v_actor IS NULL THEN RAISE EXCEPTION 'Inicia sesión en SIDE antes de aceptar la invitación.'; END IF;
  IF v_email='' THEN RAISE EXCEPTION 'No se pudo verificar el correo de tu cuenta.'; END IF;
  IF length(trim(coalesce(p_token,'')))<12 OR length(trim(p_token))>120 THEN RAISE EXCEPTION 'El código de invitación no es válido.'; END IF;
  v_hash:=encode(extensions.digest(convert_to(upper(trim(p_token)),'UTF8'),'sha256'),'hex');
  SELECT * INTO v_invite FROM public.side_300_external_invites WHERE token_hash=v_hash FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'La invitación no existe o el código es incorrecto.'; END IF;
  IF v_invite.invited_email<>v_email THEN RAISE EXCEPTION 'Inicia sesión con el correo al que se envió la invitación.'; END IF;
  SELECT * INTO v_contact FROM public.side_300_external_contacts WHERE id=v_invite.contact_id AND organization_id=v_invite.organization_id AND status='active';
  IF NOT FOUND THEN RAISE EXCEPTION 'El contacto externo ya no está activo.'; END IF;
  IF v_invite.status='redeemed' THEN
    IF EXISTS(SELECT 1 FROM public.side_300_external_members m WHERE m.organization_id=v_invite.organization_id AND m.contact_id=v_invite.contact_id AND m.user_id=v_actor AND m.status='active') THEN
      RETURN jsonb_build_object('organization_id',v_invite.organization_id,'contact_id',v_invite.contact_id,'contact_name',v_contact.display_name,'already_redeemed',true);
    END IF;
    RAISE EXCEPTION 'Esta invitación ya fue utilizada.';
  END IF;
  IF v_invite.status<>'created' OR v_invite.expires_at<=now() THEN
    UPDATE public.side_300_external_invites SET status=CASE WHEN expires_at<=now() THEN 'expired' ELSE status END WHERE id=v_invite.id;
    RAISE EXCEPTION 'La invitación venció o fue revocada.';
  END IF;
  INSERT INTO public.side_300_external_members(organization_id,contact_id,user_id)
    VALUES(v_invite.organization_id,v_invite.contact_id,v_actor)
    ON CONFLICT(organization_id,contact_id,user_id) DO UPDATE SET status='active';
  UPDATE public.side_300_external_invites SET status='redeemed',redeemed_by=v_actor,redeemed_at=now() WHERE id=v_invite.id;
  RETURN jsonb_build_object('organization_id',v_invite.organization_id,'contact_id',v_invite.contact_id,'contact_name',v_contact.display_name,'already_redeemed',false);
END; $$;

-- 5. Inventarios y movimientos con saldo transaccional y prohibición de existencias negativas.
CREATE TABLE IF NOT EXISTS public.side_300_inventory_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  sku text NOT NULL,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'general',
  unit text NOT NULL DEFAULT 'pieza',
  min_stock numeric(16,3) NOT NULL DEFAULT 0 CHECK (min_stock>=0),
  stock_on_hand numeric(16,3) NOT NULL DEFAULT 0 CHECK (stock_on_hand>=0),
  unit_cost numeric(16,2) NOT NULL DEFAULT 0 CHECK (unit_cost>=0),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  updated_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(organization_id,id),
  UNIQUE(organization_id,sku),
  CHECK (length(trim(sku)) BETWEEN 1 AND 80),
  CHECK (length(trim(name)) BETWEEN 2 AND 180),
  CHECK (length(description)<=3000)
);
CREATE INDEX IF NOT EXISTS side_300_inventory_items_org_idx
  ON public.side_300_inventory_items(organization_id,is_active,name);
CREATE TABLE IF NOT EXISTS public.side_300_inventory_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  item_id uuid NOT NULL,
  movement_type text NOT NULL CHECK (movement_type IN ('inbound','outbound','adjustment')),
  quantity numeric(16,3) NOT NULL CHECK (quantity>0),
  balance_after numeric(16,3) NOT NULL CHECK (balance_after>=0),
  note text NOT NULL DEFAULT '',
  created_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id,item_id) REFERENCES public.side_300_inventory_items(organization_id,id) ON DELETE CASCADE,
  CHECK (length(note)<=2000)
);
CREATE INDEX IF NOT EXISTS side_300_inventory_movements_item_idx
  ON public.side_300_inventory_movements(organization_id,item_id,created_at DESC);

CREATE OR REPLACE FUNCTION public.side_300_record_inventory_movement(
  p_organization_id uuid,p_item_id uuid,p_movement_type text,p_quantity numeric,p_note text DEFAULT ''
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_actor uuid:=public.side_current_user_id(); v_item public.side_300_inventory_items%ROWTYPE; v_new numeric(16,3); v_delta numeric(16,3);
BEGIN
  IF v_actor IS NULL OR NOT public.side_300_can_edit(p_organization_id) THEN RAISE EXCEPTION 'No tienes permisos para modificar inventarios en esta organización.'; END IF;
  IF p_movement_type NOT IN ('inbound','outbound','adjustment') OR p_quantity IS NULL OR p_quantity<=0 THEN RAISE EXCEPTION 'Tipo o cantidad de movimiento no válida.'; END IF;
  SELECT * INTO v_item FROM public.side_300_inventory_items WHERE id=p_item_id AND organization_id=p_organization_id AND is_active=true FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'El artículo no existe o está inactivo.'; END IF;
  IF p_movement_type='inbound' THEN v_delta:=p_quantity;
  ELSIF p_movement_type='outbound' THEN v_delta:=-p_quantity;
  ELSE
    v_delta:=p_quantity-v_item.stock_on_hand;
    IF v_delta=0 THEN RAISE EXCEPTION 'El ajuste coincide con la existencia actual; no hay movimiento que registrar.'; END IF;
  END IF;
  v_new:=v_item.stock_on_hand+v_delta;
  IF v_new<0 THEN RAISE EXCEPTION 'El movimiento dejaría existencias negativas. Disponible: %',v_item.stock_on_hand; END IF;
  UPDATE public.side_300_inventory_items SET stock_on_hand=v_new,updated_by=v_actor,updated_at=now() WHERE id=p_item_id;
  INSERT INTO public.side_300_inventory_movements(organization_id,item_id,movement_type,quantity,balance_after,note,created_by)
    VALUES(p_organization_id,p_item_id,p_movement_type,CASE WHEN p_movement_type='adjustment' THEN abs(v_delta) ELSE p_quantity END,v_new,left(coalesce(p_note,''),2000),v_actor);
  RETURN jsonb_build_object('item_id',p_item_id,'balance_after',v_new,'delta',v_delta);
END; $$;

-- 6. Objetivos empresariales con progreso e historial.
CREATE TABLE IF NOT EXISTS public.side_300_business_objectives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  owner_name text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'general',
  target_value numeric(16,3),
  current_value numeric(16,3) NOT NULL DEFAULT 0,
  unit text NOT NULL DEFAULT '%',
  due_date date,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','at_risk','completed','cancelled')),
  created_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  updated_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(trim(title)) BETWEEN 2 AND 180),
  CHECK (length(description)<=3000),
  CHECK (length(owner_name)<=160),
  CHECK (target_value IS NULL OR target_value>=0)
);
CREATE INDEX IF NOT EXISTS side_300_objectives_org_idx
  ON public.side_300_business_objectives(organization_id,status,due_date);
CREATE TABLE IF NOT EXISTS public.side_300_objective_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  objective_id uuid NOT NULL REFERENCES public.side_300_business_objectives(id) ON DELETE CASCADE,
  previous_value numeric(16,3) NOT NULL,
  new_value numeric(16,3) NOT NULL,
  note text NOT NULL DEFAULT '',
  created_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(note)<=2000)
);
CREATE INDEX IF NOT EXISTS side_300_objective_updates_idx
  ON public.side_300_objective_updates(organization_id,objective_id,created_at DESC);
CREATE OR REPLACE FUNCTION public.side_300_update_objective_progress(p_objective_id uuid,p_new_value numeric,p_note text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_actor uuid:=public.side_current_user_id(); v_row public.side_300_business_objectives%ROWTYPE;
BEGIN
  SELECT * INTO v_row FROM public.side_300_business_objectives WHERE id=p_objective_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'El objetivo no existe.'; END IF;
  IF v_actor IS NULL OR NOT public.side_300_can_edit(v_row.organization_id) THEN RAISE EXCEPTION 'No tienes permisos para actualizar este objetivo.'; END IF;
  IF p_new_value IS NULL OR p_new_value<0 THEN RAISE EXCEPTION 'El progreso debe ser un número igual o mayor que cero.'; END IF;
  UPDATE public.side_300_business_objectives SET current_value=p_new_value,updated_by=v_actor,updated_at=now(),status=CASE WHEN target_value IS NOT NULL AND p_new_value>=target_value THEN 'completed' ELSE status END WHERE id=p_objective_id;
  INSERT INTO public.side_300_objective_updates(organization_id,objective_id,previous_value,new_value,note,created_by)
    VALUES(v_row.organization_id,p_objective_id,v_row.current_value,p_new_value,left(coalesce(p_note,''),2000),v_actor);
  RETURN jsonb_build_object('objective_id',p_objective_id,'previous_value',v_row.current_value,'current_value',p_new_value);
END; $$;

-- 7. Configuración por empresa. No se modifican credenciales ni planes comerciales.
CREATE TABLE IF NOT EXISTS public.side_300_org_settings (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  legal_name text NOT NULL DEFAULT '',
  tax_id text NOT NULL DEFAULT '',
  timezone text NOT NULL DEFAULT 'America/Merida',
  working_hours jsonb NOT NULL DEFAULT '{"start":"09:00","end":"18:00","days":[1,2,3,4,5]}'::jsonb,
  preferences jsonb NOT NULL DEFAULT '{"notifications":true,"weekly_summary":true,"date_format":"dd/MM/yyyy"}'::jsonb,
  updated_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(legal_name)<=180),
  CHECK (length(tax_id)<=40),
  CHECK (length(timezone)<=80),
  CHECK (jsonb_typeof(working_hours)='object' AND jsonb_typeof(preferences)='object')
);

-- RLS: every record is scoped to its organization. External contacts only see explicitly published entries.
ALTER TABLE public.side_300_access_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_300_backup_archives ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_300_import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_300_import_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_300_external_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_300_external_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_300_external_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_300_portal_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_300_inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_300_inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_300_business_objectives ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_300_objective_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_300_org_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS side_300_access_reviews_select ON public.side_300_access_reviews;
CREATE POLICY side_300_access_reviews_select ON public.side_300_access_reviews FOR SELECT TO authenticated USING (public.side_300_can_manage(organization_id));
DROP POLICY IF EXISTS side_300_access_reviews_insert ON public.side_300_access_reviews;
CREATE POLICY side_300_access_reviews_insert ON public.side_300_access_reviews FOR INSERT TO authenticated WITH CHECK (reviewed_by=public.side_current_user_id() AND public.side_300_can_manage(organization_id));

DROP POLICY IF EXISTS side_300_backups_select ON public.side_300_backup_archives;
CREATE POLICY side_300_backups_select ON public.side_300_backup_archives FOR SELECT TO authenticated USING (public.side_300_can_manage(organization_id));
DROP POLICY IF EXISTS side_300_backups_insert ON public.side_300_backup_archives;
CREATE POLICY side_300_backups_insert ON public.side_300_backup_archives FOR INSERT TO authenticated WITH CHECK (created_by=public.side_current_user_id() AND public.side_300_can_manage(organization_id));

DROP POLICY IF EXISTS side_300_import_batches_select ON public.side_300_import_batches;
CREATE POLICY side_300_import_batches_select ON public.side_300_import_batches FOR SELECT TO authenticated USING (public.side_is_org_member(organization_id));
DROP POLICY IF EXISTS side_300_import_batches_insert ON public.side_300_import_batches;
CREATE POLICY side_300_import_batches_insert ON public.side_300_import_batches FOR INSERT TO authenticated WITH CHECK (created_by=public.side_current_user_id() AND public.side_300_can_edit(organization_id));
DROP POLICY IF EXISTS side_300_import_rows_select ON public.side_300_import_rows;
CREATE POLICY side_300_import_rows_select ON public.side_300_import_rows FOR SELECT TO authenticated USING (public.side_is_org_member(organization_id));
DROP POLICY IF EXISTS side_300_import_rows_insert ON public.side_300_import_rows;
CREATE POLICY side_300_import_rows_insert ON public.side_300_import_rows FOR INSERT TO authenticated WITH CHECK (public.side_300_can_edit(organization_id) AND EXISTS(SELECT 1 FROM public.side_300_import_batches b WHERE b.id=batch_id AND b.organization_id=side_300_import_rows.organization_id));

DROP POLICY IF EXISTS side_300_contacts_select ON public.side_300_external_contacts;
CREATE POLICY side_300_contacts_select ON public.side_300_external_contacts FOR SELECT TO authenticated USING (public.side_is_org_member(organization_id) OR public.side_300_is_external_contact(organization_id,id));
DROP POLICY IF EXISTS side_300_contacts_insert ON public.side_300_external_contacts;
CREATE POLICY side_300_contacts_insert ON public.side_300_external_contacts FOR INSERT TO authenticated WITH CHECK (created_by=public.side_current_user_id() AND public.side_300_can_edit(organization_id));
DROP POLICY IF EXISTS side_300_contacts_update ON public.side_300_external_contacts;
CREATE POLICY side_300_contacts_update ON public.side_300_external_contacts FOR UPDATE TO authenticated USING (public.side_300_can_edit(organization_id)) WITH CHECK (public.side_300_can_edit(organization_id));
DROP POLICY IF EXISTS side_300_invites_select ON public.side_300_external_invites;
CREATE POLICY side_300_invites_select ON public.side_300_external_invites FOR SELECT TO authenticated USING (public.side_300_can_edit(organization_id));
DROP POLICY IF EXISTS side_300_invites_insert ON public.side_300_external_invites;
CREATE POLICY side_300_invites_insert ON public.side_300_external_invites FOR INSERT TO authenticated WITH CHECK (invited_by=public.side_current_user_id() AND public.side_300_can_edit(organization_id));
DROP POLICY IF EXISTS side_300_external_members_select ON public.side_300_external_members;
CREATE POLICY side_300_external_members_select ON public.side_300_external_members FOR SELECT TO authenticated USING (user_id=public.side_current_user_id() OR public.side_300_can_manage(organization_id));
DROP POLICY IF EXISTS side_300_portal_entries_select ON public.side_300_portal_entries;
CREATE POLICY side_300_portal_entries_select ON public.side_300_portal_entries FOR SELECT TO authenticated USING (
  (public.side_is_org_member(organization_id) AND public.side_300_can_edit(organization_id))
  OR (visible_to_external=true AND status='published' AND public.side_300_is_external_contact(organization_id,contact_id))
);
DROP POLICY IF EXISTS side_300_portal_entries_insert ON public.side_300_portal_entries;
CREATE POLICY side_300_portal_entries_insert ON public.side_300_portal_entries FOR INSERT TO authenticated WITH CHECK (created_by=public.side_current_user_id() AND public.side_300_can_edit(organization_id));
DROP POLICY IF EXISTS side_300_portal_entries_update ON public.side_300_portal_entries;
CREATE POLICY side_300_portal_entries_update ON public.side_300_portal_entries FOR UPDATE TO authenticated USING (public.side_300_can_edit(organization_id)) WITH CHECK (public.side_300_can_edit(organization_id));

DROP POLICY IF EXISTS side_300_inventory_items_select ON public.side_300_inventory_items;
CREATE POLICY side_300_inventory_items_select ON public.side_300_inventory_items FOR SELECT TO authenticated USING (public.side_is_org_member(organization_id));
DROP POLICY IF EXISTS side_300_inventory_items_insert ON public.side_300_inventory_items;
CREATE POLICY side_300_inventory_items_insert ON public.side_300_inventory_items FOR INSERT TO authenticated WITH CHECK (created_by=public.side_current_user_id() AND public.side_300_can_edit(organization_id));
DROP POLICY IF EXISTS side_300_inventory_items_update ON public.side_300_inventory_items;
CREATE POLICY side_300_inventory_items_update ON public.side_300_inventory_items FOR UPDATE TO authenticated USING (public.side_300_can_edit(organization_id)) WITH CHECK (public.side_300_can_edit(organization_id));
DROP POLICY IF EXISTS side_300_inventory_movements_select ON public.side_300_inventory_movements;
CREATE POLICY side_300_inventory_movements_select ON public.side_300_inventory_movements FOR SELECT TO authenticated USING (public.side_is_org_member(organization_id));

DROP POLICY IF EXISTS side_300_objectives_select ON public.side_300_business_objectives;
CREATE POLICY side_300_objectives_select ON public.side_300_business_objectives FOR SELECT TO authenticated USING (public.side_is_org_member(organization_id));
DROP POLICY IF EXISTS side_300_objectives_insert ON public.side_300_business_objectives;
CREATE POLICY side_300_objectives_insert ON public.side_300_business_objectives FOR INSERT TO authenticated WITH CHECK (created_by=public.side_current_user_id() AND public.side_300_can_edit(organization_id));
DROP POLICY IF EXISTS side_300_objectives_update ON public.side_300_business_objectives;
CREATE POLICY side_300_objectives_update ON public.side_300_business_objectives FOR UPDATE TO authenticated USING (public.side_300_can_edit(organization_id)) WITH CHECK (public.side_300_can_edit(organization_id));
DROP POLICY IF EXISTS side_300_objective_updates_select ON public.side_300_objective_updates;
CREATE POLICY side_300_objective_updates_select ON public.side_300_objective_updates FOR SELECT TO authenticated USING (public.side_is_org_member(organization_id));

DROP POLICY IF EXISTS side_300_settings_select ON public.side_300_org_settings;
CREATE POLICY side_300_settings_select ON public.side_300_org_settings FOR SELECT TO authenticated USING (public.side_is_org_member(organization_id));
DROP POLICY IF EXISTS side_300_settings_write ON public.side_300_org_settings;
CREATE POLICY side_300_settings_write ON public.side_300_org_settings FOR ALL TO authenticated USING (public.side_300_can_manage(organization_id)) WITH CHECK (public.side_300_can_manage(organization_id));

-- Diagnóstico de disponibilidad sin exponer secretos ni datos de otras organizaciones.
CREATE OR REPLACE FUNCTION public.side_300_health_summary(p_organization_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
  v_user uuid:=public.side_current_user_id();
  v_tables_ok boolean;
  v_functions_ok boolean;
  v_pgcrypto_ok boolean;
BEGIN
  IF auth.uid() IS NULL OR v_user IS NULL THEN RAISE EXCEPTION 'Se requiere una sesión SIDE autenticada.'; END IF;
  IF NOT public.side_is_org_member(p_organization_id) THEN RAISE EXCEPTION 'No perteneces a esta organización.'; END IF;
  SELECT COALESCE(bool_and(c.oid IS NOT NULL AND c.relrowsecurity),false) INTO v_tables_ok
  FROM unnest(ARRAY[
    'side_300_access_reviews','side_300_backup_archives','side_300_import_batches','side_300_import_rows',
    'side_300_external_contacts','side_300_external_invites','side_300_external_members','side_300_portal_entries',
    'side_300_inventory_items','side_300_inventory_movements','side_300_business_objectives','side_300_objective_updates','side_300_org_settings'
  ]) AS names(table_name)
  LEFT JOIN pg_class c ON c.oid=to_regclass('public.'||names.table_name);
  SELECT bool_and(to_regprocedure(signature) IS NOT NULL) INTO v_functions_ok
  FROM unnest(ARRAY[
    'public.side_300_can_edit(uuid)','public.side_300_can_manage(uuid)','public.side_300_is_external_contact(uuid,uuid)',
    'public.side_300_redeem_external_invite(text)','public.side_300_record_inventory_movement(uuid,uuid,text,numeric,text)',
    'public.side_300_update_objective_progress(uuid,numeric,text)','public.side_300_restore_archive(uuid,uuid)',
    'public.side_300_health_summary(uuid)','public.side_300_commit_import(uuid,text,text,text,jsonb)'
  ]) AS required(signature);
  v_pgcrypto_ok:=to_regprocedure('extensions.digest(bytea,text)') IS NOT NULL;
  RETURN jsonb_build_object(
    'authenticated',true,
    'organization_access',true,
    'is_manager',public.side_28_is_workspace_manager(p_organization_id),
    'schema_300',COALESCE(v_tables_ok,false),
    'functions_300',COALESCE(v_functions_ok,false),
    'pgcrypto_available',v_pgcrypto_ok,
    'checked_at',now()
  );
END; $$;

-- Importación atómica: lote + filas; el dataset inventory actualiza el catálogo,
-- pero jamás modifica existencias (las entradas/salidas siempre usan movimientos).
CREATE OR REPLACE FUNCTION public.side_300_commit_import(
  p_organization_id uuid,p_dataset_key text,p_source_file_name text,p_source_sha256 text,p_rows jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_actor uuid:=public.side_current_user_id(); v_batch uuid; v_row jsonb; v_index integer:=0; v_sku text; v_name text; v_min numeric; v_cost numeric; v_email text; v_company text; v_valid integer:=0;
BEGIN
  IF v_actor IS NULL OR NOT public.side_300_can_edit(p_organization_id) THEN RAISE EXCEPTION 'No tienes permisos para importar datos en esta organización.'; END IF;
  IF p_dataset_key NOT IN ('general','inventory','customers','suppliers','finance','operations') THEN RAISE EXCEPTION 'Tipo de conjunto no válido.'; END IF;
  IF length(trim(coalesce(p_source_file_name,''))) NOT BETWEEN 1 AND 240 THEN RAISE EXCEPTION 'Nombre de archivo no válido.'; END IF;
  IF coalesce(p_source_sha256,'') !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'La huella del archivo no es válida.'; END IF;
  IF p_rows IS NULL OR jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'El lote debe ser una lista de filas JSON.'; END IF;
  IF jsonb_array_length(p_rows)<1 OR jsonb_array_length(p_rows)>10000 THEN RAISE EXCEPTION 'El lote debe contener entre 1 y 10,000 filas.'; END IF;
  INSERT INTO public.side_300_import_batches(organization_id,dataset_key,source_file_name,source_sha256,row_count,valid_count,status,validation_summary,created_by)
    VALUES(p_organization_id,p_dataset_key,left(p_source_file_name,240),p_source_sha256,jsonb_array_length(p_rows),jsonb_array_length(p_rows),CASE WHEN p_dataset_key IN ('general','finance','operations') THEN 'review_required' ELSE 'confirmed' END,jsonb_build_object('mode',CASE WHEN p_dataset_key='inventory' THEN 'catalog_upsert_no_stock_change' WHEN p_dataset_key IN ('customers','suppliers') THEN 'external_contact_upsert' ELSE 'staging_only' END),v_actor)
    RETURNING id INTO v_batch;
  FOR v_row IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
    v_index:=v_index+1;
    IF jsonb_typeof(v_row)<>'object' THEN RAISE EXCEPTION 'La fila % no tiene un formato de objeto.',v_index; END IF;
    INSERT INTO public.side_300_import_rows(organization_id,batch_id,row_number,row_data)
      VALUES(p_organization_id,v_batch,v_index,v_row);
    IF p_dataset_key='inventory' THEN
      v_sku:=left(trim(coalesce(v_row->>'sku','')),80);
      v_name:=left(trim(coalesce(v_row->>'name','')),180);
      IF v_sku='' OR v_name='' THEN RAISE EXCEPTION 'La fila % requiere SKU y nombre.',v_index; END IF;
      BEGIN v_min:=greatest(0,coalesce(nullif(v_row->>'min_stock','')::numeric,0)); EXCEPTION WHEN others THEN RAISE EXCEPTION 'Existencia mínima no numérica en la fila %.',v_index; END;
      BEGIN v_cost:=greatest(0,coalesce(nullif(v_row->>'unit_cost','')::numeric,0)); EXCEPTION WHEN others THEN RAISE EXCEPTION 'Costo unitario no numérico en la fila %.',v_index; END;
      INSERT INTO public.side_300_inventory_items(organization_id,sku,name,category,unit,min_stock,unit_cost,created_by)
        VALUES(p_organization_id,v_sku,v_name,left(coalesce(v_row->>'category','general'),100),left(coalesce(v_row->>'unit','pieza'),40),v_min,v_cost,v_actor)
        ON CONFLICT(organization_id,sku) DO UPDATE SET name=EXCLUDED.name,category=EXCLUDED.category,unit=EXCLUDED.unit,min_stock=EXCLUDED.min_stock,unit_cost=EXCLUDED.unit_cost,updated_by=v_actor,updated_at=now();
    ELSIF p_dataset_key IN ('customers','suppliers') THEN
      v_name:=left(trim(coalesce(v_row->>'display_name',v_row->>'name',v_row->>'nombre',v_row->>'nombre_de_contacto',v_row->>'razon_social','')),160);
      v_email:=lower(trim(coalesce(v_row->>'email',v_row->>'correo',v_row->>'correo_electronico','')));
      v_company:=left(trim(coalesce(v_row->>'company_name',v_row->>'company',v_row->>'empresa',v_row->>'nombre_de_empresa','')),180);
      IF length(v_name)<2 OR position('@' IN v_email)<=1 THEN RAISE EXCEPTION 'La fila % requiere nombre (2 caracteres) y correo electrónico válido.',v_index; END IF;
      INSERT INTO public.side_300_external_contacts(organization_id,contact_type,display_name,email,company_name,created_by)
        VALUES(p_organization_id,CASE WHEN p_dataset_key='customers' THEN 'customer' ELSE 'supplier' END,v_name,v_email,v_company,v_actor)
        ON CONFLICT(organization_id,contact_type,email) DO UPDATE SET display_name=EXCLUDED.display_name,company_name=EXCLUDED.company_name,status='active',updated_at=now();
    END IF;
    v_valid:=v_valid+1;
  END LOOP;
  RETURN jsonb_build_object('batch_id',v_batch,'row_count',v_index,'valid_count',v_valid,'dataset_key',p_dataset_key,'status',CASE WHEN p_dataset_key IN ('general','finance','operations') THEN 'review_required' ELSE 'confirmed' END);
END; $$;

-- Permite restaurar movimientos de inventario y evolución histórica de objetivos.
CREATE OR REPLACE FUNCTION public.side_300_restore_archive(p_organization_id uuid,p_archive_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_archive public.side_300_backup_archives%ROWTYPE; v_tables jsonb; v_count integer:=0; v_rows integer;
BEGIN
  IF NOT public.side_300_can_manage(p_organization_id) THEN RAISE EXCEPTION 'Solo el propietario o administrador puede restaurar respaldos.'; END IF;
  SELECT * INTO v_archive FROM public.side_300_backup_archives WHERE id=p_archive_id AND organization_id=p_organization_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'El respaldo no existe en esta organización.'; END IF;
  IF v_archive.schema_version NOT IN ('3.0.0','3.0.1') THEN RAISE EXCEPTION 'La versión del respaldo no es compatible con esta instalación.'; END IF;
  v_tables:=v_archive.snapshot->'tables';
  IF jsonb_typeof(v_tables)<>'object' THEN RAISE EXCEPTION 'El respaldo no contiene una estructura de tablas válida.'; END IF;
  IF v_archive.snapshot->>'organization_id' IS DISTINCT FROM p_organization_id::text THEN RAISE EXCEPTION 'El respaldo no corresponde a la organización solicitada.'; END IF;
  IF octet_length(v_archive.snapshot::text)>10485760 THEN RAISE EXCEPTION 'El respaldo supera el límite de 10 MB.'; END IF;
  IF jsonb_typeof(coalesce(v_tables->'side_300_inventory_items','[]'::jsonb)) IS DISTINCT FROM 'array'
     OR jsonb_typeof(coalesce(v_tables->'side_300_inventory_movements','[]'::jsonb)) IS DISTINCT FROM 'array'
     OR jsonb_typeof(coalesce(v_tables->'side_300_business_objectives','[]'::jsonb)) IS DISTINCT FROM 'array'
     OR jsonb_typeof(coalesce(v_tables->'side_300_objective_updates','[]'::jsonb)) IS DISTINCT FROM 'array'
     OR jsonb_typeof(coalesce(v_tables->'side_300_external_contacts','[]'::jsonb)) IS DISTINCT FROM 'array'
     OR jsonb_typeof(coalesce(v_tables->'side_300_portal_entries','[]'::jsonb)) IS DISTINCT FROM 'array'
     OR jsonb_typeof(coalesce(v_tables->'side_300_org_settings','[]'::jsonb)) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Una o más secciones del respaldo no tienen un formato válido.';
  END IF;

  INSERT INTO public.side_300_inventory_items(id,organization_id,sku,name,description,category,unit,min_stock,stock_on_hand,unit_cost,is_active,created_by,updated_by,created_at,updated_at)
  SELECT r.id,r.organization_id,r.sku,r.name,r.description,r.category,r.unit,r.min_stock,r.stock_on_hand,r.unit_cost,r.is_active,r.created_by,r.updated_by,r.created_at,r.updated_at
  FROM jsonb_populate_recordset(NULL::public.side_300_inventory_items,coalesce(v_tables->'side_300_inventory_items','[]'::jsonb)) r
  WHERE r.organization_id=p_organization_id
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_rows=ROW_COUNT; v_count:=v_count+v_rows;

  INSERT INTO public.side_300_inventory_movements(id,organization_id,item_id,movement_type,quantity,balance_after,note,created_by,created_at)
  SELECT r.id,r.organization_id,r.item_id,r.movement_type,r.quantity,r.balance_after,r.note,r.created_by,r.created_at
  FROM jsonb_populate_recordset(NULL::public.side_300_inventory_movements,coalesce(v_tables->'side_300_inventory_movements','[]'::jsonb)) r
  WHERE r.organization_id=p_organization_id AND EXISTS(SELECT 1 FROM public.side_300_inventory_items i WHERE i.id=r.item_id AND i.organization_id=p_organization_id)
  ON CONFLICT(id) DO NOTHING;
  GET DIAGNOSTICS v_rows=ROW_COUNT; v_count:=v_count+v_rows;

  INSERT INTO public.side_300_business_objectives(id,organization_id,title,description,owner_name,category,target_value,current_value,unit,due_date,status,created_by,updated_by,created_at,updated_at)
  SELECT r.id,r.organization_id,r.title,r.description,r.owner_name,r.category,r.target_value,r.current_value,r.unit,r.due_date,r.status,r.created_by,r.updated_by,r.created_at,r.updated_at
  FROM jsonb_populate_recordset(NULL::public.side_300_business_objectives,coalesce(v_tables->'side_300_business_objectives','[]'::jsonb)) r
  WHERE r.organization_id=p_organization_id
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_rows=ROW_COUNT; v_count:=v_count+v_rows;

  INSERT INTO public.side_300_objective_updates(id,organization_id,objective_id,previous_value,new_value,note,created_by,created_at)
  SELECT r.id,r.organization_id,r.objective_id,r.previous_value,r.new_value,r.note,r.created_by,r.created_at
  FROM jsonb_populate_recordset(NULL::public.side_300_objective_updates,coalesce(v_tables->'side_300_objective_updates','[]'::jsonb)) r
  WHERE r.organization_id=p_organization_id AND EXISTS(SELECT 1 FROM public.side_300_business_objectives o WHERE o.id=r.objective_id AND o.organization_id=p_organization_id)
  ON CONFLICT(id) DO NOTHING;
  GET DIAGNOSTICS v_rows=ROW_COUNT; v_count:=v_count+v_rows;

  INSERT INTO public.side_300_external_contacts(id,organization_id,contact_type,display_name,email,company_name,status,created_by,created_at,updated_at)
  SELECT r.id,r.organization_id,r.contact_type,r.display_name,r.email,r.company_name,r.status,r.created_by,r.created_at,r.updated_at
  FROM jsonb_populate_recordset(NULL::public.side_300_external_contacts,coalesce(v_tables->'side_300_external_contacts','[]'::jsonb)) r
  WHERE r.organization_id=p_organization_id
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_rows=ROW_COUNT; v_count:=v_count+v_rows;

  INSERT INTO public.side_300_portal_entries(id,organization_id,contact_id,entry_type,title,body,reference_code,status,visible_to_external,created_by,created_at,updated_at)
  SELECT r.id,r.organization_id,r.contact_id,r.entry_type,r.title,r.body,r.reference_code,r.status,r.visible_to_external,r.created_by,r.created_at,r.updated_at
  FROM jsonb_populate_recordset(NULL::public.side_300_portal_entries,coalesce(v_tables->'side_300_portal_entries','[]'::jsonb)) r
  WHERE r.organization_id=p_organization_id AND EXISTS(SELECT 1 FROM public.side_300_external_contacts c WHERE c.id=r.contact_id AND c.organization_id=p_organization_id)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_rows=ROW_COUNT; v_count:=v_count+v_rows;

  INSERT INTO public.side_300_org_settings(organization_id,legal_name,tax_id,timezone,working_hours,preferences,updated_by,updated_at)
  SELECT r.organization_id,r.legal_name,r.tax_id,r.timezone,r.working_hours,r.preferences,r.updated_by,now()
  FROM jsonb_populate_recordset(NULL::public.side_300_org_settings,coalesce(v_tables->'side_300_org_settings','[]'::jsonb)) r
  WHERE r.organization_id=p_organization_id
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_rows=ROW_COUNT; v_count:=v_count+v_rows;

  RETURN jsonb_build_object('restored_rows',v_count,'organization_id',p_organization_id,'archive_id',p_archive_id,'mode','safe_insert_missing_3_0_data');
END; $$;

-- Privilegios SQL explícitos: RLS sigue siendo el control efectivo por organización y rol.
GRANT SELECT,INSERT ON public.side_300_access_reviews TO authenticated;
GRANT SELECT,INSERT ON public.side_300_backup_archives TO authenticated;
GRANT SELECT,INSERT ON public.side_300_import_batches TO authenticated;
GRANT SELECT,INSERT ON public.side_300_import_rows TO authenticated;
GRANT SELECT,INSERT,UPDATE ON public.side_300_external_contacts TO authenticated;
GRANT SELECT,INSERT ON public.side_300_external_invites TO authenticated;
GRANT SELECT ON public.side_300_external_members TO authenticated;
GRANT SELECT,INSERT,UPDATE ON public.side_300_portal_entries TO authenticated;
GRANT SELECT,INSERT,UPDATE ON public.side_300_inventory_items TO authenticated;
GRANT SELECT ON public.side_300_inventory_movements TO authenticated;
GRANT SELECT,INSERT,UPDATE ON public.side_300_business_objectives TO authenticated;
GRANT SELECT ON public.side_300_objective_updates TO authenticated;
GRANT SELECT,INSERT,UPDATE ON public.side_300_org_settings TO authenticated;

REVOKE ALL ON FUNCTION public.side_300_can_edit(uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_300_can_manage(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.side_300_can_edit(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_300_can_manage(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.side_300_is_external_contact(uuid,uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_300_redeem_external_invite(text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_300_record_inventory_movement(uuid,uuid,text,numeric,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_300_update_objective_progress(uuid,numeric,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_300_restore_archive(uuid,uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_300_health_summary(uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.side_300_commit_import(uuid,text,text,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.side_300_is_external_contact(uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_300_redeem_external_invite(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_300_record_inventory_movement(uuid,uuid,text,numeric,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_300_update_objective_progress(uuid,numeric,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_300_restore_archive(uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_300_health_summary(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.side_300_commit_import(uuid,text,text,text,jsonb) TO authenticated;

COMMIT;
