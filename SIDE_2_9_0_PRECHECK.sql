-- SIDE 2.9.0 | Precheck de dependencias
-- SOLO LECTURA. Ejecutar en Supabase SQL Editor antes de la migración 2.9.0.
WITH required(name, ok, detail) AS (
  SELECT 'Tabla public.organizations', to_regclass('public.organizations') IS NOT NULL, 'Núcleo de organizaciones' UNION ALL
  SELECT 'Tabla public.app_users', to_regclass('public.app_users') IS NOT NULL, 'Vinculación de usuarios SIDE' UNION ALL
  SELECT 'Tabla public.organization_memberships', to_regclass('public.organization_memberships') IS NOT NULL, 'Membresías empresariales' UNION ALL
  SELECT 'Tabla public.side_28_projects', to_regclass('public.side_28_projects') IS NOT NULL, 'Proyectos colaborativos 2.8.3' UNION ALL
  SELECT 'Tabla public.side_28_project_members', to_regclass('public.side_28_project_members') IS NOT NULL, 'Participantes por proyecto' UNION ALL
  SELECT 'Tabla public.side_28_tasks', to_regclass('public.side_28_tasks') IS NOT NULL, 'Tareas colaborativas 2.8.3' UNION ALL
  SELECT 'Tabla public.side_28_notifications', to_regclass('public.side_28_notifications') IS NOT NULL, 'Notificaciones 2.8.3' UNION ALL
  SELECT 'Tabla public.side_284_documents', to_regclass('public.side_284_documents') IS NOT NULL, 'Documentos 2.8.4' UNION ALL
  SELECT 'Tabla public.side_284_approval_requests', to_regclass('public.side_284_approval_requests') IS NOT NULL, 'Aprobaciones 2.8.4' UNION ALL
  SELECT 'Función side_current_user_id()', to_regprocedure('public.side_current_user_id()') IS NOT NULL, 'Identidad autenticada SIDE' UNION ALL
  SELECT 'Función side_is_org_member(uuid)', to_regprocedure('public.side_is_org_member(uuid)') IS NOT NULL, 'Aislamiento organizacional' UNION ALL
  SELECT 'Función side_28_is_workspace_editor(uuid)', to_regprocedure('public.side_28_is_workspace_editor(uuid)') IS NOT NULL, 'Permiso colaborativo de edición' UNION ALL
  SELECT 'Función side_28_is_workspace_manager(uuid)', to_regprocedure('public.side_28_is_workspace_manager(uuid)') IS NOT NULL, 'Permiso de administración colaborativa' UNION ALL
  SELECT 'Función side_23_review_license_request(uuid,text,text)', to_regprocedure('public.side_23_review_license_request(uuid,text,text)') IS NOT NULL, 'Aprobación/rechazo de licencias' UNION ALL
  SELECT 'Función side_284_review_approval(uuid,text,text)', to_regprocedure('public.side_284_review_approval(uuid,text,text)') IS NOT NULL, 'Aprobación/rechazo operativo'
)
SELECT
  CASE WHEN bool_and(ok) THEN 'LISTO_PARA_MIGRACION_2_9_0' ELSE 'NO_LISTO_FALTAN_DEPENDENCIAS' END AS resultado,
  count(*) FILTER (WHERE ok) AS verificaciones_correctas,
  count(*) FILTER (WHERE NOT ok) AS dependencias_faltantes,
  jsonb_agg(jsonb_build_object('elemento', name, 'correcto', ok, 'detalle', detail) ORDER BY name) AS detalle
FROM required;
