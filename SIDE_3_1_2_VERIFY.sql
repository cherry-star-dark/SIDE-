-- SIDE 3.1.2 VERIFY | Solo lectura
SELECT
  tier_code,
  tier_name,
  description,
  features,
  limits,
  updated_at
FROM public.side_license_tiers
WHERE tier_code IN ('small','medium','large','multinational')
ORDER BY display_order;

-- Verifica que existan las cuatro descripciones y listas de beneficios ampliadas.
SELECT
  count(*) AS niveles,
  bool_and(length(description) > 100) AS descripciones_ampliadas,
  bool_and(jsonb_array_length(features) >= 6) AS beneficios_ampliados
FROM public.side_license_tiers
WHERE tier_code IN ('small','medium','large','multinational');
