# Informe técnico — SIDE 3.0.0

## Base de trabajo
La versión 3.0.0 conserva el código fuente y las funciones anteriores de SIDE 2.9.2 y añade un módulo empresarial integrado en `src/main.tsx` y `ModuleNavigation.tsx`.

## Componentes
- `src/modules/EnterpriseSuite300.tsx`
- `src/modules/enterprise-suite-300.css`
- `src/modules/xlsx-reader.ts` (lector existente reutilizado)
- `supabase/migrations/202612060001_side_3_0_0_enterprise_suite.sql`

## Contenido funcional
- Seguridad: consulta de miembros/roles y registro de revisiones.
- Respaldos: exportación lógica parcial JSON (7 tablas SIDE 3.0) hasta 10,000 filas por tabla y 10 MB. La restauración inserta solo registros no existentes.
- Importación: CSV/XLSX; vista previa; staging para general/finanzas/operaciones; upsert de catálogo de inventario; upsert de contactos externos de clientes/proveedores.
- Portal externo: clientes/proveedores, invitaciones asociadas al correo, token SHA-256 de un solo uso, vigencia de siete días y contenido publicado/visible por contacto.
- Inventario: catálogo y movimientos RPC transaccionales.
- Objetivos: metas y actualización con historial.
- Configuración: parámetros de empresa limitados a propietario/administrador/gerente.
- Salud: estado de sesión, cuenta SIDE, membresía, las 13 tablas con RLS, funciones 3.0, pgcrypto, inventario y objetivos.

## Permisos
- `side_300_can_edit` y `side_300_can_manage` combinan membresía con las funciones de rol existentes.
- Las políticas RLS limitan lectura/escritura al tenant correspondiente.
- Operaciones administrativas y respaldos requieren `isManager`; operaciones de edición requieren `isEditor`.
- El portal externo solo consulta entradas publicadas y marcadas como visibles para el contacto vinculado.
- No se exponen credenciales de servicio en frontend.

## Límites explícitos
1. **Seguridad empresarial:** revisa miembros y conserva revisiones. No revoca sesiones Auth globales; eso requiere un servicio backend privilegiado.
2. **Respaldos:** respaldo lógico parcial de las tablas SIDE 3.0 indicadas, no respaldo integral de Supabase.
3. **Importaciones:** finanzas y operaciones quedan en staging, sin modificar saldos o procesos contables.
4. **Portal externo:** el token se entrega manualmente; no se envía correo automáticamente.
5. **Inventarios:** importación de inventario actualiza catálogo y mínimos, no cantidad en existencia; los saldos se cambian con movimientos.

## Validaciones realizadas
- Revisión de versión en `package.json`, `package-lock.json` y raíz del lockfile.
- Revisión de estructura requerida e integración de `EnterpriseSuite300` en `main.tsx`.
- Validación sintáctica de TypeScript/TSX mediante TypeScript `transpileModule` (no equivale a chequeo completo de tipos).
- Revisión de imports relativos, imports CSS, estructura de YAML y consistencia ZIP.

## Pendiente de ejecución externa
No se pudo completar `npm ci` en este entorno por pérdida de resolución de DNS / timeout al registro npm. Por tanto, **no se declara ejecutado el build completo**. GitHub Actions deberá ejecutar `npm ci`, `npm run build` y `npm run desktop:build`; después se deberá probar el EXE y aplicar PRECHECK/MIGRACIÓN/VERIFY manualmente en Supabase.
