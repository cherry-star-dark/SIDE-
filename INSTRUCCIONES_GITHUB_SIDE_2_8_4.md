# SIDE 2.8.4 — Publicación y compilación en GitHub

## Archivos que debes subir

1. Sube `SIDE_2_8_4_SOURCE_PATCH.zip` a la raíz del repositorio. Este ZIP contiene el proyecto completo de SIDE 2.8.4 (no es un parche de unos pocos módulos); excluye `.github` para no reemplazar workflows por accidente.
2. Reemplaza `.github/workflows/side-windows.yml` con el contenido de `SIDE_2_8_4_GITHUB_ACTIONS.yml`.
3. Confirma ambos cambios en una rama y ejecuta **Actions → SIDE | aplicar actualización 2.8.4 y generar instalador Windows → Run workflow**.

El workflow valida el contenido del ZIP y la versión, extrae todo el proyecto, guarda los cambios en la rama si los permisos lo permiten, ejecuta `npm ci`, `npm run build`, crea el instalador Windows x64, calcula SHA-256 y publica un artefacto. La firma Authenticode es opcional y `--publish never` evita requerir `GH_TOKEN` para crear el artefacto.

## Artefactos

- Sin certificado: `SIDE-Windows-2.8.4-SIN-FIRMA`.
- Con certificado válido configurado: `SIDE-Windows-2.8.4-FIRMADO`.

## Supabase — paso manual obligatorio

No ejecutes la migración desde Actions ni desde el instalador.

1. Abre Supabase → SQL Editor.
2. Ejecuta `supabase/manual/side-2-8-4/SIDE_2_8_4_PRECHECK.sql`.
3. Continúa solo si el resultado de la última consulta es `LISTO_PARA_MIGRACION_2_8_4`.
4. Ejecuta una sola vez `supabase/migrations/202612040001_side_2_8_4_operational_control.sql`.
5. Ejecuta `supabase/manual/side-2-8-4/SIDE_2_8_4_VERIFY.sql`.

La migración no modifica precios, licencias ni tokens existentes. Si PRECHECK indica dependencias faltantes, detente y comparte el resultado; no intentes aplicar la migración a la fuerza.

## Limitaciones conocidas

- La compilación completa y el instalador no se probaron en este entorno. GitHub Actions hará esa comprobación.
- La migración no se ha aplicado a la base real del usuario.
- Los documentos se comparten con miembros de la misma organización; los permisos diferenciados por departamento no forman parte de esta entrega.
- Las aprobaciones registran decisiones, pero no ejecutan pagos o compras.
