# SIDE 2.8.1 — Actualización desde GitHub

Esta entrega añade el panel de administración avanzada de Super Admin como parte del dashboard y hace más visible la sección activa cuando se despliega el menú.

## Archivos principales

La entrega incluye todo el proyecto unificado, con los archivos de la aplicación directamente en la raíz del ZIP:

- `package.json` y `package-lock.json` sincronizados en 2.8.1.
- `.github/workflows/side-windows.yml` basado en el workflow que ya generó el instalador sin certificado obligatorio.
- `src/modules/SuperAdminDashboard.tsx` y `src/modules/SuperAdminControlCenter26.tsx` conectados en el flujo principal.
- `src/modules/ModuleNavigation.tsx` y su CSS con el indicador `ESTÁS EN` y `ESTÁS AQUÍ` dentro del menú.
- `supabase/manual/superadmin-panel/` con el verificador SQL y los SQL históricos necesarios para restaurar dependencias si faltaran.

## Subir a GitHub sin usar terminal

1. Descarga y extrae el ZIP.
2. Abre el repositorio SIDE en GitHub.
3. Sube los archivos y carpetas del interior del ZIP a la raíz del repositorio, conservando la estructura de carpetas. Acepta reemplazar archivos existentes.
4. Confirma el cambio en la rama `main`.
5. Abre **Actions** y ejecuta **SIDE | generar instalador Windows x64 (firma opcional)** con **Run workflow**.
6. Cuando termine, descarga el artefacto `SIDE-Windows-2.8.1-SIN-FIRMA` (si no hay certificado) o `SIDE-Windows-2.8.1-FIRMADO` (si se configuró un certificado válido).

El workflow genera el EXE y el informe SHA-256, y los publica como artefacto. No intenta crear un Release de GitHub ni necesita `GH_TOKEN`.

## Supabase

No se ejecuta ninguna migración al compilar. En Supabase SQL Editor, ejecuta primero la consulta de solo lectura `supabase/manual/superadmin-panel/SIDE_SUPERADMIN_PANEL_VERIFY.sql`. Si todo está `OK`, no ejecutes SQL adicional. Si falta alguna función, lee `supabase/manual/superadmin-panel/README.md` y confirma los prerequisitos antes de aplicar la migración histórica correspondiente.

No subas `.env` con secretos. Conserva la configuración pública actual de Supabase que ya tiene el proyecto.
