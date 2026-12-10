-- SIDE 4.1.0 VERIFY | Solo lectura. Ejecutar después de la migración.
SELECT check_name, passed, detail
FROM (
  SELECT 'Tabla de auditoría' AS check_name, to_regclass('public.side_410_audit_log') IS NOT NULL AS passed,
         coalesce(to_regclass('public.side_410_audit_log')::text,'No existe') AS detail
  UNION ALL
  SELECT 'Catálogo de integraciones', to_regclass('public.side_410_integrations') IS NOT NULL,
         coalesce(to_regclass('public.side_410_integrations')::text,'No existe')
  UNION ALL
  SELECT 'Resultados de capacitación', to_regclass('public.side_410_training_results') IS NOT NULL,
         coalesce(to_regclass('public.side_410_training_results')::text,'No existe')
  UNION ALL
  SELECT 'Claves de evaluaciones protegidas', to_regclass('public.side_410_training_assessment_keys') IS NOT NULL,
         coalesce(to_regclass('public.side_410_training_assessment_keys')::text,'No existe')
  UNION ALL
  SELECT 'Registro de ejecuciones', to_regclass('public.side_410_automation_runs') IS NOT NULL,
         coalesce(to_regclass('public.side_410_automation_runs')::text,'No existe')
  UNION ALL
  SELECT 'RPC de privilegios', to_regprocedure('public.side_41_has_capability(uuid,text)') IS NOT NULL,
         coalesce(to_regprocedure('public.side_41_has_capability(uuid,text)')::text,'No existe')
  UNION ALL
  SELECT 'RPC de ejecución de reglas', to_regprocedure('public.side_41_execute_automation_rules(uuid)') IS NOT NULL,
         coalesce(to_regprocedure('public.side_41_execute_automation_rules(uuid)')::text,'No existe')
  UNION ALL
  SELECT 'RPC de evaluación', to_regprocedure('public.side_41_submit_training_assessment(uuid,text)') IS NOT NULL,
         coalesce(to_regprocedure('public.side_41_submit_training_assessment(uuid,text)')::text,'No existe')
  UNION ALL
  SELECT 'Trigger de auditoría', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='side_410_workspace_audit' AND NOT tgisinternal),
         CASE WHEN EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='side_410_workspace_audit' AND NOT tgisinternal) THEN 'Activo' ELSE 'No existe' END
  UNION ALL
  SELECT 'Trigger de privilegios', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='side_410_workspace_capabilities' AND NOT tgisinternal),
         CASE WHEN EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='side_410_workspace_capabilities' AND NOT tgisinternal) THEN 'Activo' ELSE 'No existe' END
) checks
ORDER BY check_name;

SELECT tier_code, tier_name,
       feature_matrix->'capabilities'->>'marketing_roi' AS marketing_roi,
       feature_matrix->'capabilities'->>'crm_quotes' AS crm_quotes,
       feature_matrix->'capabilities'->>'crm_pipeline' AS crm_pipeline,
       feature_matrix->'capabilities'->>'resource_optimization' AS resource_optimization,
       feature_matrix->'capabilities'->>'automation_execution' AS automation_execution,
       feature_matrix->'capabilities'->>'training_assessments' AS training_assessments,
       feature_matrix->'capabilities'->>'scenario_comparison' AS scenario_comparison,
       feature_matrix->'capabilities'->>'audit_export' AS audit_export,
       feature_matrix->'capabilities'->>'integration_catalog' AS integration_catalog
FROM public.side_license_tiers
WHERE tier_code IN ('small','medium','large','multinational')
ORDER BY display_order;

DO $$
DECLARE v_scheduled boolean := false;
BEGIN
  IF to_regclass('cron.job') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM cron.job WHERE jobname = $1)'
      INTO v_scheduled USING 'side-41-automation-every-30m';
    RAISE NOTICE 'pg_cron disponible. Automatización SIDE 4.1.0 programada: %', v_scheduled;
  ELSE
    RAISE NOTICE 'pg_cron no está habilitado. La ejecución manual desde SIDE sigue disponible.';
  END IF;
END $$;

SELECT to_regclass('cron.job') IS NOT NULL AS pg_cron_disponible;
