# Actualización SIDE 3.1.0 — Licencias empresariales

## 1. Qué incluye
- Cuatro tamaños empresariales y cinco periodos de contratación.
- Precios y beneficios visibles en el Centro de Licencias.
- Panel del Super Admin para editar los 20 precios de la matriz.
- El límite de colaboradores se valida en el servidor según el nivel comprado.
- Se conservan las solicitudes, comprobantes, tokens, renovaciones y suscripciones existentes.

## 2. Aplicar la base de datos en Supabase
1. Haz primero un respaldo administrado de la base de datos.
2. En Supabase → SQL Editor, ejecuta `SIDE_3_1_0_PRECHECK.sql`.
3. Continúa solo si todos los requisitos muestran `OK` y el resultado global es `LISTO_PARA_MIGRACION_3_1_0`.
4. Ejecuta una sola vez `supabase/migrations/202612090001_side_3_1_0_business_tiers.sql`.
5. Ejecuta `SIDE_3_1_0_VERIFY.sql`. Comprueba que todas las pruebas indiquen `OK` y aparezca `SIDE_3_1_0_VERIFICADA`.
6. Revisa la tabla de 20 precios y confirma la cuenta bancaria desde SIDE → Licencias antes de habilitar las solicitudes comerciales.

No ejecutes la migración si el PRECHECK tiene faltantes. No borres tablas ni vuelvas a ejecutar migraciones anteriores para corregir un error.

## 3. Compilar desde GitHub
1. En el repositorio SIDE, reemplaza `.github/workflows/side-windows.yml` por el archivo `SIDE_3_1_0_GITHUB_ACTIONS.yml` incluido en el paquete (guárdalo con el nombre `side-windows.yml`).
2. Sube `SIDE_3_1_0_SOURCE_PATCH.zip` a la raíz del repositorio.
3. Confirma ambos cambios en la misma rama desde la que ejecutarás Actions.
4. En GitHub → Actions, ejecuta `SIDE | aplicar actualización 3.1.0 y generar instalador Windows` mediante `Run workflow`.
5. El flujo aplica el código fuente, instala dependencias con Node 22, compila y genera el instalador.
6. Descarga el artefacto `SIDE-Windows-3.1.0-SIN-FIRMA` o `SIDE-Windows-3.1.0-FIRMADO` y prueba el instalador en una copia antes de actualizar equipos de uso diario.

También puedes compilar manualmente con Node 22 ejecutando `npm ci`, `npm run build` y `npm run desktop:build`.

## 4. Configuración comercial
- Los precios iniciales son propuestas en MXN y se pueden editar desde el Centro de Licencias con la cuenta Super Admin propietaria. Esta primera versión habilita MXN para mantener coherencia con el flujo de transferencia bancaria.
- La anualidad se cotiza a diez mensualidades como precio de lanzamiento incluido en esta matriz; revisa impuestos y condiciones antes de publicarla.
- Cambiar un precio solo afecta solicitudes nuevas. Los folios ya creados conservan el importe aprobado al momento de la solicitud.
- Las cuentas históricas muestran “Licencia anterior” porque no se puede inferir retrospectivamente el tamaño de empresa contratado.

## 5. Límites técnicos conocidos
- Colaboradores: límite real aplicado en la creación y aceptación de invitaciones (5 / 20 / 75 / 250). El propietario se cuenta dentro del límite.
- Departamentos, proyectos activos, sucursales y almacenamiento: por ahora son capacidades indicativas que se muestran al cliente; aún no están forzadas mediante cuotas servidoras.
- Multinacional se ofrece desde $9,999 MXN/mes; configuración especial, disponibilidad y soporte requieren contrato.
- Los módulos continúan protegidos por los permisos de organización/departamento que SIDE ya tenía. No se elimina ni reemplaza RLS.

## 6. Reversión
La migración es aditiva: no elimina ni reescribe solicitudes, tokens o suscripciones. Para revertir la interfaz, vuelve al commit anterior. No elimines `side_license_tiers`, `side_license_tier_prices` ni las columnas `tier_code` mientras existan solicitudes o suscripciones 3.1.0.
