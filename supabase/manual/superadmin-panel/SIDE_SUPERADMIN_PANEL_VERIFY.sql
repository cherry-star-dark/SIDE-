-- SIDE | Verificación de dependencias del Centro Super Admin
-- Ejecutar primero en Supabase SQL Editor. Es una consulta de solo lectura.
-- No modifica tablas, funciones, permisos ni datos.

WITH required_functions(label, signature, migration_source) AS (
  VALUES
    ('Verificación de Super Admin propietario', 'public.side_24_is_owner_super_admin()', 'SIDE 2.4'),
    ('Resumen de licencias y solicitudes', 'public.side_24_super_admin_dashboard()', 'SIDE 2.4'),
    ('Listado de organizaciones', 'public.side_24_list_organizations()', 'SIDE 2.4'),
    ('Historial de tokens', 'public.side_24_list_activation_tokens()', 'SIDE 2.4'),
    ('Solicitudes de licencia', 'public.side_23_list_license_requests()', 'SIDE 2.3'),
    ('Generación de token desde solicitud', 'public.side_23_issue_activation_token(uuid)', 'SIDE 2.3'),
    ('Creación directa de token', 'public.side_24_create_activation_token(uuid,text,text,text)', 'SIDE 2.4'),
    ('Confirmación de entrega manual', 'public.side_23_mark_activation_token_sent(uuid)', 'SIDE 2.3'),
    ('Resumen global de departamentos', 'public.side_27_superadmin_department_overview()', 'SIDE 2.7.1'),
    ('Resumen global del Super Admin', 'public.side_26_super_admin_overview()', 'SIDE 2.6'),
    ('Inspección global de organización', 'public.side_26_global_org_snapshot(uuid,text)', 'SIDE 2.6'),
    ('Consulta de registros por apartado', 'public.side_26_global_module_rows(uuid,text,text,integer)', 'SIDE 2.6'),
    ('Suspender o reactivar cuentas', 'public.side_26_set_account_status(uuid,boolean,text)', 'SIDE 2.6'),
    ('Actualizar planes comerciales', 'public.side_26_update_license_plan(text,text,text,numeric,text,boolean)', 'SIDE 2.6'),
    ('Listar políticas', 'public.side_26_admin_list_policies()', 'SIDE 2.6'),
    ('Guardar borrador de política', 'public.side_26_save_policy_draft(text,text,text,boolean)', 'SIDE 2.6'),
    ('Actualizar borrador de política', 'public.side_26_update_policy_draft(uuid,text,text,boolean)', 'SIDE 2.6'),
    ('Publicar política', 'public.side_26_publish_policy(uuid,timestamptz)', 'SIDE 2.6'),
    ('Consultar eventos administrativos', 'public.side_26_list_admin_events(integer)', 'SIDE 2.6')
)
SELECT
  label AS componente,
  migration_source AS migracion_requerida,
  CASE WHEN to_regprocedure(signature) IS NULL THEN 'FALTA' ELSE 'OK' END AS estado,
  signature AS funcion
FROM required_functions
ORDER BY migration_source, label;

-- Tablas adicionales usadas por el Centro de Control 2.6.
WITH required_tables(label, table_name) AS (
  VALUES
    ('Usuarios SIDE', 'app_users'),
    ('Organizaciones', 'organizations'),
    ('Membresías de organizaciones', 'organization_memberships'),
    ('Administradores de plataforma', 'side_platform_admins'),
    ('Planes de licencia', 'side_license_plans'),
    ('Solicitudes de licencia', 'side_license_requests'),
    ('Tokens de activación', 'side_activation_tokens'),
    ('Suscripciones de organizaciones', 'side_organization_subscriptions'),
    ('Bitácora administrativa del producto', 'side_26_admin_events'),
    ('Documentos de políticas', 'side_26_policy_documents'),
    ('Aceptaciones de políticas', 'side_26_policy_acceptances')
)
SELECT
  label AS componente,
  table_name AS tabla,
  CASE WHEN to_regclass('public.' || table_name) IS NULL THEN 'FALTA' ELSE 'OK' END AS estado
FROM required_tables
ORDER BY table_name;

-- Verifica que exista el Super Admin actual sin exponer correos ni credenciales.
SELECT
  CASE
    WHEN to_regprocedure('public.side_24_is_owner_super_admin()') IS NULL THEN 'NO SE PUEDE VERIFICAR: falta la función SIDE 2.4'
    WHEN public.side_24_is_owner_super_admin() THEN 'SUPER ADMIN PROPIETARIO ACTIVO'
    ELSE 'LA SESIÓN ACTUAL NO TIENE EL ROL SUPER ADMIN PROPIETARIO'
  END AS estado_de_la_sesion;
