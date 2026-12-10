-- SIDE 4.0.0 | verificación posterior de solo lectura
SELECT
  to_regclass('public.side_400_workspace_records') AS growth_records_table,
  to_regprocedure('public.side_40_has_feature(uuid,text)') AS feature_guard,
  to_regprocedure('public.side_40_feature_limit(uuid,text)') AS quota_guard,
  to_regprocedure('public.side_31_get_license_entitlements(uuid)') AS entitlements_function;

SELECT tier_code, tier_name,
       feature_matrix->'features' AS enabled_features,
       feature_matrix->'limits' AS feature_limits
FROM public.side_license_tiers
WHERE tier_code IN ('small','medium','large','multinational')
ORDER BY display_order;

SELECT record_type, is_simulation, count(*) AS records
FROM public.side_400_workspace_records
GROUP BY record_type, is_simulation
ORDER BY record_type, is_simulation;
