-- SIDE 3.0.0 | PRECHECK de dependencias
-- Solo lectura. Ejecutar antes de la migración principal.
-- No modifica tablas, datos, roles ni permisos.
WITH required_objects AS (
  SELECT * FROM (VALUES
    ('Tabla', 'public.organizations', to_regclass('public.organizations') IS NOT NULL),
    ('Tabla', 'public.app_users', to_regclass('public.app_users') IS NOT NULL),
    ('Tabla', 'public.organization_memberships', to_regclass('public.organization_memberships') IS NOT NULL),
    ('Función', 'public.side_current_user_id()', to_regprocedure('public.side_current_user_id()') IS NOT NULL),
    ('Función', 'public.side_is_org_member(uuid)', to_regprocedure('public.side_is_org_member(uuid)') IS NOT NULL),
    ('Función', 'public.side_28_is_workspace_editor(uuid)', to_regprocedure('public.side_28_is_workspace_editor(uuid)') IS NOT NULL),
    ('Función', 'public.side_28_is_workspace_manager(uuid)', to_regprocedure('public.side_28_is_workspace_manager(uuid)') IS NOT NULL),
    ('Función', 'public.side_28_list_workspace_members(uuid)', to_regprocedure('public.side_28_list_workspace_members(uuid)') IS NOT NULL),
    ('Extensión', 'extensions.digest(bytea,text) [pgcrypto]', to_regprocedure('extensions.digest(bytea,text)') IS NOT NULL)
  ) AS x(kind, object_name, object_exists)
), result AS (
  SELECT count(*) FILTER (WHERE NOT object_exists) AS missing_count,
         count(*) AS total_count
  FROM required_objects
)
SELECT
  CASE WHEN result.missing_count = 0 THEN 'LISTO_PARA_MIGRACION_3_0_0' ELSE 'FALTAN_DEPENDENCIAS' END AS estado,
  required_objects.kind AS tipo,
  required_objects.object_name AS objeto,
  CASE WHEN required_objects.object_exists THEN 'OK' ELSE 'FALTA' END AS resultado,
  result.missing_count AS total_faltantes,
  result.total_count AS total_revisados
FROM required_objects CROSS JOIN result
ORDER BY CASE WHEN required_objects.object_exists THEN 1 ELSE 0 END, required_objects.kind, required_objects.object_name;
