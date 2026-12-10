-- SIDE 3.1.0 | Ejecutar antes de la migración
WITH checks AS (
  SELECT 'side_license_plans' AS requisito, to_regclass('public.side_license_plans') IS NOT NULL AS ok
  UNION ALL SELECT 'side_license_requests', to_regclass('public.side_license_requests') IS NOT NULL
  UNION ALL SELECT 'side_activation_tokens', to_regclass('public.side_activation_tokens') IS NOT NULL
  UNION ALL SELECT 'side_organization_subscriptions', to_regclass('public.side_organization_subscriptions') IS NOT NULL
  UNION ALL SELECT 'side_license_events', to_regclass('public.side_license_events') IS NOT NULL
  UNION ALL SELECT 'side_payment_settings', to_regclass('public.side_payment_settings') IS NOT NULL
  UNION ALL SELECT 'app_users', to_regclass('public.app_users') IS NOT NULL
  UNION ALL SELECT 'organizations', to_regclass('public.organizations') IS NOT NULL
  UNION ALL SELECT 'organization_memberships', to_regclass('public.organization_memberships') IS NOT NULL
  UNION ALL SELECT 'side_28_workspace_invites', to_regclass('public.side_28_workspace_invites') IS NOT NULL
  UNION ALL SELECT 'side_28_workspace_member_roles', to_regclass('public.side_28_workspace_member_roles') IS NOT NULL
  UNION ALL SELECT 'side_28_project_members', to_regclass('public.side_28_project_members') IS NOT NULL
  UNION ALL SELECT 'side_28_create_workspace_invite', to_regprocedure('public.side_28_create_workspace_invite(uuid,text,text)') IS NOT NULL
  UNION ALL SELECT 'side_28_redeem_workspace_invite', to_regprocedure('public.side_28_redeem_workspace_invite(text)') IS NOT NULL
  UNION ALL SELECT 'side_current_user_id', to_regprocedure('public.side_current_user_id()') IS NOT NULL
  UNION ALL SELECT 'side_has_org_role', to_regprocedure('public.side_has_org_role(uuid,text[])') IS NOT NULL
  UNION ALL SELECT 'side_is_org_member', to_regprocedure('public.side_is_org_member(uuid)') IS NOT NULL
  UNION ALL SELECT 'side_23_get_license_access', to_regprocedure('public.side_23_get_license_access(uuid)') IS NOT NULL
  UNION ALL SELECT 'side_23_current_platform_role', to_regprocedure('public.side_23_current_platform_role()') IS NOT NULL
  UNION ALL SELECT 'side_24_is_owner_super_admin', to_regprocedure('public.side_24_is_owner_super_admin()') IS NOT NULL
)
SELECT requisito, CASE WHEN ok THEN 'OK' ELSE 'FALTA' END AS estado,
       CASE WHEN bool_and(ok) OVER () THEN 'LISTO_PARA_MIGRACION_3_1_0' ELSE 'DETENERSE_Y_REVISAR_DEPENDENCIAS' END AS resultado_global
FROM checks ORDER BY requisito;
