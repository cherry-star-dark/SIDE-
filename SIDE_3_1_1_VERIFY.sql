-- SIDE 3.1.1 | VERIFY de modalidades de licencia (solo lectura)

-- Deben aparecer exactamente las dos licencias confirmadas como prueba,
-- con modalidad trial, nivel NULL e importes/estados/vigencias conservados.
SELECT
  r.id AS request_id,
  s.id AS subscription_id,
  r.folio,
  r.plan_name_snapshot,
  r.status AS request_status,
  s.status AS subscription_status,
  r.license_mode AS request_license_mode,
  s.license_mode AS subscription_license_mode,
  r.tier_code AS request_tier_code,
  s.tier_code AS subscription_tier_code,
  r.amount_snapshot,
  s.period_start,
  s.period_end,
  r.created_at
FROM public.side_license_requests r
JOIN public.side_organization_subscriptions s ON s.request_id=r.id
WHERE r.id IN (
  'ea19c009-26b8-401c-99e8-6b48ad123c64'::uuid,
  '536bea10-56bf-4479-b75a-a697cb9f11aa'::uuid
)
ORDER BY s.period_start;

-- Distribución general separada: prueba vs comercial y estado.
SELECT license_mode, status, count(*) AS subscriptions
FROM public.side_organization_subscriptions
GROUP BY license_mode,status
ORDER BY license_mode,status;

SELECT license_mode, count(*) AS requests
FROM public.side_license_requests
GROUP BY license_mode
ORDER BY license_mode;

-- Debe devolver 1 fila con los siguientes resultados: request_count=2,
-- subscription_count=2, requests_trial=2, subscriptions_trial=2, tier_nulls=4.
SELECT
  count(DISTINCT r.id) FILTER (WHERE r.license_mode='trial') AS requests_trial,
  count(DISTINCT s.id) FILTER (WHERE s.license_mode='trial') AS subscriptions_trial,
  count(DISTINCT r.id) FILTER (WHERE r.tier_code IS NULL) AS requests_without_tier,
  count(DISTINCT s.id) FILTER (WHERE s.tier_code IS NULL) AS subscriptions_without_tier
FROM public.side_license_requests r
JOIN public.side_organization_subscriptions s ON s.request_id=r.id
WHERE r.id IN (
  'ea19c009-26b8-401c-99e8-6b48ad123c64'::uuid,
  '536bea10-56bf-4479-b75a-a697cb9f11aa'::uuid
);
