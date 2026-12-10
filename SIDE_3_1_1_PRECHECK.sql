-- SIDE 3.1.1 | PRECHECK de modalidad de licencias (solo lectura)
-- Requiere que SIDE 3.1.0 ya esté aplicado. No modifica datos.

SELECT
  to_regclass('public.side_license_requests') AS requests_table,
  to_regclass('public.side_organization_subscriptions') AS subscriptions_table,
  to_regclass('public.side_license_tiers') AS tiers_table,
  to_regprocedure('public.side_31_get_license_entitlements(uuid)') AS entitlements_function,
  to_regprocedure('public.side_23_issue_activation_token(uuid)') AS issue_token_function;

SELECT table_name, column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema='public'
  AND table_name IN ('side_license_requests','side_organization_subscriptions')
  AND column_name IN ('tier_code','license_mode')
ORDER BY table_name,column_name;

SELECT
  r.id AS request_id,
  s.id AS subscription_id,
  r.folio,
  r.status AS request_status,
  s.status AS subscription_status,
  r.tier_code AS request_tier_code,
  s.tier_code AS subscription_tier_code,
  r.amount_snapshot,
  s.period_start,
  s.period_end
FROM public.side_license_requests r
LEFT JOIN public.side_organization_subscriptions s ON s.request_id=r.id
WHERE r.id IN (
  'ea19c009-26b8-401c-99e8-6b48ad123c64'::uuid,
  '536bea10-56bf-4479-b75a-a697cb9f11aa'::uuid
)
ORDER BY s.period_start NULLS FIRST;

-- En el PRECHECK las columnas license_mode pueden no existir todavía;
-- la consulta anterior solo utiliza columnas presentes desde SIDE 3.1.0.
