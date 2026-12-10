-- SIDE 4.0.0 | verificación previa de solo lectura
SELECT
  to_regclass('public.organizations') IS NOT NULL AS organizations_ok,
  to_regclass('public.side_license_tiers') IS NOT NULL AS tiers_ok,
  to_regclass('public.side_organization_subscriptions') IS NOT NULL AS subscriptions_ok,
  to_regprocedure('public.side_is_org_member(uuid)') IS NOT NULL AS membership_function_ok,
  to_regprocedure('public.side_300_can_edit(uuid)') IS NOT NULL AS editor_function_ok,
  to_regprocedure('public.side_current_user_id()') IS NOT NULL AS current_user_function_ok,
  to_regprocedure('public.side_23_current_platform_role()') IS NOT NULL AS platform_role_function_ok,
  to_regprocedure('public.side_23_get_license_access(uuid)') IS NOT NULL AS license_access_function_ok,
  to_regprocedure('public.side_31_get_license_entitlements(uuid)') IS NOT NULL AS entitlements_function_ok;

SELECT tier_code, tier_name, is_active
FROM public.side_license_tiers
WHERE tier_code IN ('small','medium','large','multinational')
ORDER BY display_order;
