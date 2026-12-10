-- SIDE 3.1.2 PRECHECK | Solo lectura
DO $check$
DECLARE v_count integer;
BEGIN
  IF to_regclass('public.side_license_tiers') IS NULL THEN
    RAISE EXCEPTION 'No existe side_license_tiers. Aplica primero SIDE 3.1.0.';
  END IF;
  SELECT count(*) INTO v_count FROM public.side_license_tiers
  WHERE tier_code IN ('small','medium','large','multinational');
  IF v_count <> 4 THEN
    RAISE EXCEPTION 'Se requieren cuatro niveles empresariales; encontrados: %.',v_count;
  END IF;
END;
$check$;
SELECT tier_code,tier_name,is_active,updated_at
FROM public.side_license_tiers
WHERE tier_code IN ('small','medium','large','multinational')
ORDER BY display_order;
