# SIDE 2.8.4 — Organización y control operativo

## Alcance incluido

1. **Gestión documental:** repositorio privado por organización, categorías, metadatos, subida y descarga mediante URL firmada temporal de 60 segundos. Límite de archivo: 20 MB.
2. **Gestión avanzada de tareas:** amplía el catálogo existente `side_28_tasks` con fechas, horas estimadas y reales, categoría, notas y orden; incluye subtareas y comentarios.
3. **Dashboard empresarial:** consulta indicadores reales de proyectos, tareas abiertas/completadas/atrasadas, aprobaciones y documentos mediante `side_284_dashboard_summary`.
4. **Flujos de aprobación:** solicitudes de gasto, compra y actividad; estados pendientes, aprobados y rechazados; registro del responsable y motivo de revisión.
5. **Autorizaciones:** importe y moneda opcionales; la aprobación registra autorización, pero no ejecuta pagos ni órdenes de compra.
6. **Seguimiento:** tareas agrupadas por responsable, estado y fechas. No califica automáticamente el rendimiento individual.

## Archivos principales

- `src/modules/DocumentManagement284.tsx`
- `src/modules/AdvancedTasks284.tsx`
- `src/modules/BusinessDashboard284.tsx`
- `src/modules/ApprovalsCenter284.tsx`
- `src/modules/WorkTracking284.tsx`
- `src/modules/operational-284.css`
- `supabase/migrations/202612040001_side_2_8_4_operational_control.sql`
- `supabase/manual/side-2-8-4/SIDE_2_8_4_PRECHECK.sql`
- `supabase/manual/side-2-8-4/SIDE_2_8_4_VERIFY.sql`

## Seguridad y alcance de datos

- Las nuevas tablas se relacionan con `organizations` y tienen RLS.
- El bucket `side-company-documents` es privado y limita archivos a 20 MB.
- Las descargas usan enlaces firmados de 60 segundos.
- La escritura documental y de tareas requiere el permiso de editor del espacio de trabajo.
- La revisión de autorizaciones requiere rol de responsable/manager; la función bloquea la autoaprobación y exige motivo para rechazar.
- Los documentos son visibles para integrantes de la misma organización; en esta versión no hay ACL documental independiente por departamento o categoría.
- La aprobación no ejecuta pagos, compras ni movimientos contables automáticamente.
- No se modifican los precios, planes ni tokens existentes.

## Validaciones realizadas en este entorno

- `package.json`, `package-lock.json` y `packages[""].version` declaran `2.8.4`.
- `npm ls --all --package-lock-only --depth=100` terminó con código 0 después de corregir la entrada de `tar` en el lockfile.
- 42 archivos `.ts` y `.tsx` se transpilaron para comprobación sintáctica: cero diagnósticos de sintaxis.
- Todos los imports relativos analizados resuelven a archivos presentes.
- El workflow YAML se pudo parsear.
- Los ZIP generados pasaron `ZipFile.testzip()` y contienen todos los archivos exigidos por el workflow.

## Validaciones pendientes

- No se completó `npm ci` ni `npm run build` en este entorno porque el acceso al registro de npm agotó el tiempo; GitHub Actions debe ejecutar la instalación y compilación completas.
- No se ejecutó la migración en el proyecto Supabase del usuario. Debe hacerse manualmente después de que PRECHECK confirme todas las dependencias.
- No se probó el instalador `.exe` en Windows ni las operaciones contra datos reales.

## Orden recomendado

1. Subir `SIDE_2_8_4_SOURCE_PATCH.zip` a la raíz del repositorio.
2. Reemplazar `.github/workflows/side-windows.yml` con el archivo entregado `SIDE_2_8_4_GITHUB_ACTIONS.yml`.
3. Ejecutar GitHub Actions desde una rama.
4. Descargar el artefacto `SIDE-Windows-2.8.4-SIN-FIRMA` o `SIDE-Windows-2.8.4-FIRMADO`.
5. En Supabase, ejecutar PRECHECK; solo si responde `LISTO_PARA_MIGRACION_2_8_4`, aplicar la migración y luego VERIFY.
