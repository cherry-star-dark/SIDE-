# Dependencias del Centro Super Admin de SIDE 2.8.0

El código de SIDE 2.8.0 ya incluye e integra estos componentes:

- `SuperAdminDashboard.tsx`: indicadores globales, departamentos, licencias, solicitudes, emisión y entrega manual de tokens.
- `SuperAdminControlCenter26.tsx`: visión global, inspección de organizaciones y apartados, administración de cuentas, planes y políticas.
- `ModuleNavigation.tsx`: entrada Super Admin condicionada al rol confirmado en Supabase.

## Importante: primero verificar, no ejecutar a ciegas

Abre `SIDE_SUPERADMIN_PANEL_VERIFY.sql` en Supabase SQL Editor y ejecútalo. Es una consulta de solo lectura: no modifica datos ni permisos. Deben aparecer como `OK` las funciones requeridas y las tablas adicionales.

La carpeta contiene las migraciones históricas originales que sustentan esas funciones:

1. `SUPABASE_SIDE_2_3_LICENSE_MIGRATION.sql`
2. `SUPABASE_SIDE_2_4_MIGRATION.sql`
3. `SUPABASE_SIDE_2_6_MIGRATION.sql`

No las ejecutes si las funciones/tablas correspondientes ya existen. Si faltan, primero confirma que la base ya tiene los requisitos previos descritos al inicio de cada SQL. SIDE 2.3 requiere las migraciones CORE y SIDE 2.0/2.1/2.2; SIDE 2.4 requiere SIDE 2.3; SIDE 2.6 requiere CORE, workspace, SIDE 2.3 y 2.4. Aplica únicamente la migración que falte y en ese orden.

Estas migraciones se guardan en `supabase/manual/` deliberadamente: no se ejecutan automáticamente en cada build de GitHub ni se mezclan con las migraciones 2.7.x ya presentes. Esto evita reaplicar una migración histórica sobre una base de datos que ya está en producción.

## Acceso

La interfaz no concede privilegios. El menú Super Admin se muestra cuando `side_24_is_owner_super_admin()` valida al usuario autenticado. Las operaciones administrativas vuelven a comprobar el rol dentro de las funciones `SECURITY DEFINER` de Supabase.

La pestaña de bitácora es una función administrativa del producto heredada del Centro de Control 2.6; no se agrega ningún paso de auditoría al workflow de compilación de GitHub Actions.
