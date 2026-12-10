# SIDE 3.1.1 — Modalidad de licencias

## Cambios
- Separa modalidad (`trial` / `commercial`), tamaño empresarial (`small`, `medium`, `large`, `multinational`) y estado de la suscripción.
- Las dos solicitudes `SIDE-GRANT` identificadas por el administrador pasan a `trial`, con `tier_code = NULL`.
- Se conservan fechas de vigencia, folios, importes, estados, `created_at` y tokens existentes.
- El Super Admin puede emitir una prueba general, una prueba que simule cualquiera de los cuatro tamaños o una licencia comercial de cortesía.
- Las emisiones de prueba no generan cobros ni se cuentan como ventas.
- El panel separa las suscripciones activas de prueba y comerciales.
- Las suscripciones nuevas heredan la modalidad y el tamaño de su solicitud en Supabase.
- El endpoint heredado de otorgamiento gratuito se conserva como prueba general para no etiquetar emisiones antiguas como comerciales.

## Compatibilidad
- Requiere SIDE 3.1.0 y sus migraciones aplicadas.
- Las solicitudes históricas existentes reciben `commercial` por defecto por compatibilidad; solo se reclasifican automáticamente las dos pruebas confirmadas.
- No se ejecuta ningún cargo, factura o cobro durante esta actualización.

## Verificación
La migración SQL es transaccional y realiza una comprobación previa de las dos solicitudes y suscripciones esperadas. Consulta `SIDE_3_1_1_VERIFY.sql` después de aplicarla.

## Compilación
El workflow de GitHub Actions se actualiza para compilar el instalador Windows. No se incluye un EXE precompilado en este paquete.
