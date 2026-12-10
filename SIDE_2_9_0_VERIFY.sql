-- SIDE 2.9.0 | Verificación posterior a la migración
-- SOLO LECTURA. No crea, modifica ni elimina objetos.
WITH checks(name, ok, detail) AS (
  SELECT 'Tabla side_290_project_templates', to_regclass('public.side_290_project_templates') IS NOT NULL, 'Plantillas reutilizables' UNION ALL
  SELECT 'Tabla side_290_integrations', to_regclass('public.side_290_integrations') IS NOT NULL, 'Conectores empresariales' UNION ALL
  SELECT 'Tabla side_290_integration_events', to_regclass('public.side_290_integration_events') IS NOT NULL, 'Cola de eventos (outbox)' UNION ALL
  SELECT 'Función side_290_create_project_from_template', to_regprocedure('public.side_290_create_project_from_template(uuid,uuid,text,date)') IS NOT NULL, 'Creación de proyectos desde plantillas' UNION ALL
  SELECT 'Función side_290_create_blank_project', to_regprocedure('public.side_290_create_blank_project(uuid,text,text,date,date)') IS NOT NULL, 'Creación de proyectos en blanco' UNION ALL
  SELECT 'Función side_290_dashboard_summary', to_regprocedure('public.side_290_dashboard_summary(uuid)') IS NOT NULL, 'Resumen de dashboard con verificación de membresía' UNION ALL
  SELECT 'RLS side_290_project_templates', coalesce((SELECT relrowsecurity FROM pg_class WHERE oid=to_regclass('public.side_290_project_templates')),false), 'Políticas de plantillas' UNION ALL
  SELECT 'RLS side_290_integrations', coalesce((SELECT relrowsecurity FROM pg_class WHERE oid=to_regclass('public.side_290_integrations')),false), 'Políticas de integraciones' UNION ALL
  SELECT 'RLS side_290_integration_events', coalesce((SELECT relrowsecurity FROM pg_class WHERE oid=to_regclass('public.side_290_integration_events')),false), 'Políticas de lectura de eventos' UNION ALL
  SELECT 'Trigger side_290_project_event', EXISTS(SELECT 1 FROM information_schema.triggers WHERE event_object_schema='public' AND event_object_table='side_28_projects' AND trigger_name='side_290_project_event'), 'Eventos de proyecto' UNION ALL
  SELECT 'Trigger side_290_task_event', EXISTS(SELECT 1 FROM information_schema.triggers WHERE event_object_schema='public' AND event_object_table='side_28_tasks' AND trigger_name='side_290_task_event'), 'Eventos de tareas' UNION ALL
  SELECT 'Trigger side_290_approval_event', EXISTS(SELECT 1 FROM information_schema.triggers WHERE event_object_schema='public' AND event_object_table='side_284_approval_requests' AND trigger_name='side_290_approval_event'), 'Eventos de aprobaciones' UNION ALL
  SELECT 'EXECUTE dashboard para authenticated', coalesce(has_function_privilege('authenticated', 'public.side_290_dashboard_summary(uuid)', 'EXECUTE'),false), 'Permiso de ejecución controlado' UNION ALL
  SELECT 'EXECUTE crear proyecto para authenticated', coalesce(has_function_privilege('authenticated', 'public.side_290_create_blank_project(uuid,text,text,date,date)', 'EXECUTE'),false), 'Permiso de creación con validación de rol'
)
SELECT
  CASE WHEN bool_and(ok) THEN 'SIDE_2_9_0_VERIFICADA' ELSE 'SIDE_2_9_0_INCOMPLETA' END AS resultado,
  count(*) FILTER (WHERE ok) AS verificaciones_correctas,
  count(*) FILTER (WHERE NOT ok) AS elementos_pendientes,
  jsonb_agg(jsonb_build_object('elemento',name,'correcto',ok,'detalle',detail) ORDER BY name) AS detalle
FROM checks;
