# SIDE 2.8.1 — Informe de integración Super Admin y navegación

## Cambios incorporados

- Se conserva el panel de Super Admin que ya estaba en la reconstrucción: resumen global, organizaciones, departamentos, solicitudes, licencias, tokens, entrega manual, administración de cuentas, planes, inspección global por organización/apartado y políticas.
- Se añadió un acceso rápido desde la cabecera Super Admin a la sección de administración avanzada.
- Al abrir el menú lateral se muestra una banda visible `ESTÁS EN` con el nombre del apartado activo. La opción correspondiente también muestra `ESTÁS AQUÍ` dentro de la lista.
- Se preservó el control de acceso por Supabase: el menú Super Admin solo se muestra cuando la RPC `side_24_is_owner_super_admin()` confirma el rol del usuario. La interfaz no concede privilegios.
- Se añadieron las migraciones históricas 2.3, 2.4 y 2.6 como material de restauración manual para las funciones RPC que usa el panel. No se copiaron a `supabase/migrations` para evitar que GitHub/Supabase las ejecute automáticamente sobre una base ya migrada.
- Se añadió `SIDE_SUPERADMIN_PANEL_VERIFY.sql`, consulta de solo lectura para comprobar funciones y tablas requeridas.
- Se actualizó el identificador de paquete/instalador a 2.8.1 y se conserva el workflow exitoso de firma opcional con artefacto descargable desde GitHub Actions.

## Dependencias de Supabase

El panel usa funciones históricas SIDE 2.3, SIDE 2.4, SIDE 2.6 y SIDE 2.7.1. Ejecuta primero la consulta de verificación en Supabase SQL Editor. Si todo está `OK`, no ejecutes otra migración. Si faltan funciones, revisa el README de `supabase/manual/superadmin-panel/` y comprueba los prerrequisitos antes de aplicar únicamente el SQL faltante.

## Pruebas realizadas aquí

- Comprobación de referencias/imports de los módulos del panel y navegación mediante revisión del código fuente.
- La estructura del proyecto sigue teniendo `src/` en la raíz.
- El workflow de Windows se actualizó a 2.8.1 y continúa usando `--publish never`, firma opcional y subida del instalador más informe de SHA-256 como artefacto.
- Se intentó ejecutar `tsc -b`; el entorno local no tiene instaladas las dependencias de React, lucide-react y jsPDF, por lo que el chequeo completo no puede declararse aprobado aquí. GitHub Actions deberá realizar la compilación completa.
- No se ejecutaron cambios en el proyecto remoto Supabase ni se aplicaron migraciones.

## Archivos principales modificados

- `src/modules/ModuleNavigation.tsx`
- `src/modules/module-navigation.css`
- `src/modules/SuperAdminDashboard.tsx`
- `src/modules/SuperAdminControlCenter26.tsx`
- `package.json` y `package-lock.json`
- `.github/workflows/side-windows.yml`
- `supabase/manual/superadmin-panel/`
