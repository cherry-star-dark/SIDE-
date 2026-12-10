# Instrucciones de actualización — SIDE 3.1.1

## Alcance
Esta actualización separa tres datos independientes: **modalidad** (`trial` prueba / `commercial` comercial), **tamaño empresarial** (Pequeña, Mediana, Grande o Multinacional) y **estado** (activa, programada, vencida, suspendida, etc.).

Las dos licencias que proporcionaste como pruebas quedan clasificadas como `trial` y conservan `tier_code = NULL`, porque son pruebas generales. La actualización no cambia folios, importes, estados, fechas de vigencia, fecha de creación ni tokens.

## Requisito previo
Debes haber aplicado SIDE 3.1.0, incluida `supabase/migrations/202612090001_side_3_1_0_business_tiers.sql`. Haz primero un respaldo de Supabase.

## Paso 1 — Precheck
Abre Supabase → SQL Editor y ejecuta el contenido de `SIDE_3_1_1_PRECHECK.sql`. Confirma que existan las tablas, columnas de tamaño y función de emisión de tokens, y que aparezcan las dos solicitudes esperadas. El precheck no modifica datos.

## Paso 2 — Migración
Ejecuta una sola vez el contenido de `supabase/migrations/202612090002_side_3_1_1_trial_commercial_licenses.sql` (también disponible como `SIDE_3_1_1_MIGRACION_SUPABASE.sql`). La migración es transaccional. Si no encuentra exactamente las dos solicitudes SIDE-GRANT y sus dos suscripciones asociadas, se detiene sin aplicar los cambios.

## Paso 3 — Verificación
Ejecuta `SIDE_3_1_1_VERIFY.sql`. Para las dos licencias de prueba, espera: `request_license_mode = trial`, `subscription_license_mode = trial`, ambos `tier_code = NULL`, importes $0.00 y las fechas/estados que ya tenían.

## Paso 4 — Código y compilación desde GitHub
El workflow debe estar guardado en GitHub antes de que aparezca en la pestaña Actions. Si tu repositorio todavía tiene el workflow de SIDE 3.1.0, realiza primero este cambio: descarga `SIDE_3_1_1_GITHUB_ACTIONS.yml`, reemplaza con su contenido el archivo `.github/workflows/side-windows.yml` en GitHub y guarda ese commit.

Después: coloca `SIDE_3_1_1_SOURCE_PATCH.zip` en la raíz del repositorio y guarda ese archivo en otro commit. Ahora abre Actions → `SIDE | aplicar actualización 3.1.1 y generar instalador Windows` → Run workflow en la rama correcta.

El workflow valida los archivos, aplica el código, intenta guardar los cambios en la rama y ejecuta `npm ci`, `npm run build` y Electron Builder. Descarga el artefacto `SIDE-Windows-3.1.1-SIN-FIRMA` o `SIDE-Windows-3.1.1-FIRMADO` que publique Actions. El instalador no se incluye en este ZIP.

## Uso desde Super Admin
En “Generar token directamente” selecciona: **Prueba** para pruebas generales (sin tamaño) o para simular Pequeña, Mediana, Grande o Multinacional. Selecciona **Comercial** únicamente para un otorgamiento comercial de cortesía; también requiere elegir tamaño. Las emisiones directas registran importe $0.00 y no cuentan como venta. Las compras normales del Centro de Licencias se registran como comerciales y conservan el precio y proceso de pago.

## Notas de integridad
- No borres ni recrees las suscripciones históricas.
- No cambies manualmente fechas de inicio/fin ni folios.
- No ejecutes la migración 3.1.1 antes de la 3.1.0.
- La migración solo reclasifica las dos solicitudes que confirmaste como pruebas. Otros registros antiguos conservan el default comercial hasta que se revisen individualmente.
- Los topes de colaboradores siguen siendo los únicos límites por tamaño ya aplicados en servidor por SIDE 3.1.0; los límites de departamentos, proyectos, sucursales y almacenamiento siguen siendo informativos si no se han implementado validaciones de servidor.
