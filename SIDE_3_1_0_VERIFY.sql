-- SIDE 3.1.0 | Verificación posterior a la migración
WITH checks AS (
  SELECT 'Catálogo de cuatro niveles' AS prueba, (SELECT count(*)=4 FROM public.side_license_tiers WHERE is_active) AS ok
  UNION ALL SELECT 'Matriz completa de precios', (SELECT count(*)=20 FROM public.side_license_tier_prices)
  UNION ALL SELECT 'RPC de solicitud por nivel', to_regprocedure('public.side_31_create_license_request(uuid,text,text)') IS NOT NULL
  UNION ALL SELECT 'RPC de precio por nivel', to_regprocedure('public.side_31_update_tier_price(text,text,numeric,text,boolean)') IS NOT NULL
  UNION ALL SELECT 'RPC de privilegios', to_regprocedure('public.side_31_get_license_entitlements(uuid)') IS NOT NULL
  UNION ALL SELECT 'Columna tier_code en solicitudes', EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='side_license_requests' AND column_name='tier_code')
  UNION ALL SELECT 'Columna tier_code en suscripciones', EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='side_organization_subscriptions' AND column_name='tier_code')
  UNION ALL SELECT 'Compatibilidad RPC antigua', to_regprocedure('public.side_23_create_license_request(uuid,text)') IS NOT NULL
  UNION ALL SELECT 'Trigger de nivel en suscripción', EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='side_31_subscription_tier_sync' AND NOT tgisinternal)
  UNION ALL SELECT 'Invitaciones con límite por nivel', to_regprocedure('public.side_28_create_workspace_invite(uuid,text,text)') IS NOT NULL
  UNION ALL SELECT 'Aceptación con límite por nivel', to_regprocedure('public.side_28_redeem_workspace_invite(text)') IS NOT NULL
)
SELECT prueba, CASE WHEN ok THEN 'OK' ELSE 'REVISAR' END AS estado,
       CASE WHEN bool_and(ok) OVER () THEN 'SIDE_3_1_0_VERIFICADA' ELSE 'SIDE_3_1_0_PENDIENTE' END AS resultado_global
FROM checks ORDER BY prueba;

-- Revisión de precios publicados por nivel y periodo.
SELECT t.tier_name, p.plan_name, tp.price_amount, tp.currency, tp.is_active
FROM public.side_license_tier_prices tp
JOIN public.side_license_tiers t ON t.tier_code=tp.tier_code
JOIN public.side_license_plans p ON p.plan_code=tp.plan_code
ORDER BY t.display_order,p.duration_months;

-- Revisión de suscripciones anteriores y nuevas. NULL significa licencia anterior.
SELECT tier_code, count(*) AS suscripciones
FROM public.side_organization_subscriptions
GROUP BY tier_code ORDER BY tier_code NULLS FIRST;
