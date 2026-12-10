-- SIDE 3.0.0 | VERIFY posterior a la migración
-- Solo lectura. Comprueba tablas, RLS y permisos para el rol authenticated.
WITH required_tables(table_name) AS (
  VALUES
    ('side_300_access_reviews'),
    ('side_300_backup_archives'),
    ('side_300_import_batches'),
    ('side_300_import_rows'),
    ('side_300_external_contacts'),
    ('side_300_external_invites'),
    ('side_300_external_members'),
    ('side_300_portal_entries'),
    ('side_300_inventory_items'),
    ('side_300_inventory_movements'),
    ('side_300_business_objectives'),
    ('side_300_objective_updates'),
    ('side_300_org_settings')
), table_checks AS (
  SELECT
    r.table_name,
    to_regclass(format('public.%I', r.table_name)) IS NOT NULL AS is_present,
    COALESCE(c.relrowsecurity, false) AS rls_enabled
  FROM required_tables r
  LEFT JOIN pg_class c ON c.oid = to_regclass(format('public.%I', r.table_name))
), required_functions(signature) AS (
  VALUES
    ('public.side_300_can_edit(uuid)'),
    ('public.side_300_can_manage(uuid)'),
    ('public.side_300_is_external_contact(uuid,uuid)'),
    ('public.side_300_redeem_external_invite(text)'),
    ('public.side_300_record_inventory_movement(uuid,uuid,text,numeric,text)'),
    ('public.side_300_update_objective_progress(uuid,numeric,text)'),
    ('public.side_300_restore_archive(uuid,uuid)'),
    ('public.side_300_health_summary(uuid)'),
    ('public.side_300_commit_import(uuid,text,text,text,jsonb)')
), function_checks AS (
  SELECT
    signature,
    to_regprocedure(signature) IS NOT NULL AS is_present,
    CASE WHEN to_regprocedure(signature) IS NULL THEN false
         ELSE has_function_privilege('authenticated', to_regprocedure(signature), 'EXECUTE') END AS authenticated_can_execute
  FROM required_functions
), summary AS (
  SELECT
    (SELECT count(*) FROM table_checks WHERE NOT is_present OR NOT rls_enabled) AS bad_tables,
    (SELECT count(*) FROM function_checks WHERE NOT is_present OR NOT authenticated_can_execute) AS bad_functions,
    to_regprocedure('extensions.digest(bytea,text)') IS NOT NULL AS pgcrypto_ready
)
SELECT
  CASE WHEN summary.bad_tables=0 AND summary.bad_functions=0 AND summary.pgcrypto_ready
       THEN 'SIDE_3_0_0_VERIFICADA' ELSE 'REVISAR_INSTALACION_3_0_0' END AS estado,
  'TABLA' AS tipo,
  table_checks.table_name AS objeto,
  CASE WHEN table_checks.is_present AND table_checks.rls_enabled THEN 'OK_RLS_ACTIVO'
       WHEN NOT table_checks.is_present THEN 'FALTA_TABLA' ELSE 'RLS_NO_ACTIVO' END AS resultado
FROM table_checks CROSS JOIN summary
UNION ALL
SELECT
  CASE WHEN summary.bad_tables=0 AND summary.bad_functions=0 AND summary.pgcrypto_ready
       THEN 'SIDE_3_0_0_VERIFICADA' ELSE 'REVISAR_INSTALACION_3_0_0' END,
  'FUNCION',
  function_checks.signature,
  CASE WHEN NOT function_checks.is_present THEN 'FALTA_FUNCION'
       WHEN NOT function_checks.authenticated_can_execute THEN 'FALTA_GRANT_AUTHENTICATED'
       ELSE 'OK' END
FROM function_checks CROSS JOIN summary
UNION ALL
SELECT
  CASE WHEN summary.bad_tables=0 AND summary.bad_functions=0 AND summary.pgcrypto_ready
       THEN 'SIDE_3_0_0_VERIFICADA' ELSE 'REVISAR_INSTALACION_3_0_0' END,
  'EXTENSION', 'extensions.digest(bytea,text) [pgcrypto]',
  CASE WHEN summary.pgcrypto_ready THEN 'OK' ELSE 'FALTA_PGCRYPTO' END
FROM summary
ORDER BY tipo, objeto;
