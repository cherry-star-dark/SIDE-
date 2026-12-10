-- SIDE 4.1.0 PRECHECK | Solo lectura. No modifica datos.
DO $$
DECLARE missing text[] := ARRAY[]::text[];
BEGIN
  IF to_regclass('public.side_400_workspace_records') IS NULL THEN missing := array_append(missing,'public.side_400_workspace_records (migración 4.0.0)'); END IF;
  IF to_regclass('public.side_license_tiers') IS NULL THEN missing := array_append(missing,'public.side_license_tiers (migración 3.1.0)'); END IF;
  IF to_regclass('public.side_organization_subscriptions') IS NULL THEN missing := array_append(missing,'public.side_organization_subscriptions'); END IF;
  IF to_regclass('public.side_28_notifications') IS NULL THEN missing := array_append(missing,'public.side_28_notifications (migración 2.8.3)'); END IF;
  IF to_regclass('public.organization_memberships') IS NULL THEN missing := array_append(missing,'public.organization_memberships'); END IF;
  IF to_regclass('public.app_users') IS NULL THEN missing := array_append(missing,'public.app_users'); END IF;
  IF to_regprocedure('public.side_is_org_member(uuid)') IS NULL THEN missing := array_append(missing,'public.side_is_org_member(uuid)'); END IF;
  IF to_regprocedure('public.side_300_can_edit(uuid)') IS NULL THEN missing := array_append(missing,'public.side_300_can_edit(uuid)'); END IF;
  IF to_regprocedure('public.side_current_user_id()') IS NULL THEN missing := array_append(missing,'public.side_current_user_id()'); END IF;
  IF to_regprocedure('public.side_23_current_platform_role()') IS NULL THEN missing := array_append(missing,'public.side_23_current_platform_role()'); END IF;
  IF to_regprocedure('public.side_23_get_license_access(uuid)') IS NULL THEN missing := array_append(missing,'public.side_23_get_license_access(uuid)'); END IF;
  IF to_regprocedure('public.side_40_has_feature(uuid,text)') IS NULL THEN missing := array_append(missing,'public.side_40_has_feature(uuid,text) (migración 4.0.0)'); END IF;
  IF to_regprocedure('public.side_31_get_license_entitlements(uuid)') IS NULL THEN missing := array_append(missing,'public.side_31_get_license_entitlements(uuid)'); END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='side_license_tiers' AND column_name='feature_matrix') THEN
    missing := array_append(missing,'columna side_license_tiers.feature_matrix (migración 3.1.0)');
  END IF;
  IF cardinality(missing)>0 THEN
    RAISE EXCEPTION 'SIDE 4.1.0 no puede aplicarse todavía. Faltan dependencias: %. Aplica y verifica primero SIDE 4.0.0 y las migraciones previas.', array_to_string(missing, '; ');
  END IF;
  IF (SELECT count(*) FROM public.side_license_tiers WHERE tier_code IN ('small','medium','large','multinational')) <> 4 THEN
    RAISE EXCEPTION 'Se requieren los cuatro niveles de licencia (small, medium, large, multinational). Revisa la migración 3.1.0.';
  END IF;
END $$;

SELECT 'side_400_workspace_records' AS dependencia, to_regclass('public.side_400_workspace_records') IS NOT NULL AS disponible
UNION ALL SELECT 'side_28_notifications', to_regclass('public.side_28_notifications') IS NOT NULL
UNION ALL SELECT 'side_40_has_feature(uuid,text)', to_regprocedure('public.side_40_has_feature(uuid,text)') IS NOT NULL
UNION ALL SELECT 'side_31_get_license_entitlements(uuid)', to_regprocedure('public.side_31_get_license_entitlements(uuid)') IS NOT NULL
UNION ALL SELECT 'cuatro niveles empresariales', (SELECT count(*)=4 FROM public.side_license_tiers WHERE tier_code IN ('small','medium','large','multinational'));

SELECT tier_code, tier_name, limits->>'collaborators' AS colaboradores, feature_matrix->'capabilities' AS capacidades_actuales
FROM public.side_license_tiers
WHERE tier_code IN ('small','medium','large','multinational')
ORDER BY display_order;
