-- SIDE 2.8.3 | Prevalidación de dependencias y lectura de precios actuales
-- Solo lectura. Puede ejecutarse desde Supabase SQL Editor sin JWT.

WITH requirements AS (
  SELECT 'Tabla organizations' AS item, to_regclass('public.organizations') IS NOT NULL AS available
  UNION ALL SELECT 'Tabla app_users', to_regclass('public.app_users') IS NOT NULL
  UNION ALL SELECT 'Tabla organization_memberships', to_regclass('public.organization_memberships') IS NOT NULL
  UNION ALL SELECT 'Tabla side_license_plans', to_regclass('public.side_license_plans') IS NOT NULL
  UNION ALL SELECT 'Tabla side_organization_subscriptions', to_regclass('public.side_organization_subscriptions') IS NOT NULL
  UNION ALL SELECT 'Función side_current_user_id()', to_regprocedure('public.side_current_user_id()') IS NOT NULL
  UNION ALL SELECT 'Función side_is_org_member(uuid)', to_regprocedure('public.side_is_org_member(uuid)') IS NOT NULL
  UNION ALL SELECT 'Función side_has_org_role(uuid,text[])', to_regprocedure('public.side_has_org_role(uuid,text[])') IS NOT NULL
  UNION ALL SELECT 'Función side_24_is_owner_super_admin()', to_regprocedure('public.side_24_is_owner_super_admin()') IS NOT NULL
  UNION ALL SELECT 'Función side_26_update_license_plan(text,text,text,numeric,text,boolean)', to_regprocedure('public.side_26_update_license_plan(text,text,text,numeric,text,boolean)') IS NOT NULL
)
SELECT item, CASE WHEN available THEN 'OK' ELSE 'FALTA' END AS estado
FROM requirements
ORDER BY item;

-- Precios actuales registrados. Esta consulta no modifica precios ni planes.
SELECT plan_code, plan_name, duration_months, price_amount, currency, is_active
FROM public.side_license_plans
ORDER BY duration_months, plan_code;
