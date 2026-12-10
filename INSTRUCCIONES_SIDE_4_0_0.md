# Actualización SIDE 4.0.0

## 1. Respaldo

Antes de actualizar, genera un respaldo de Supabase y conserva una copia de tu repositorio actual.

## 2. Archivos

Descomprime el ZIP `SIDE_4_0_0_CODIGO_COMPLETO_RAIZ.zip` y sube todo su contenido directamente a la raíz del repositorio. Deben quedar `package.json`, `package-lock.json`, `src/`, `supabase/` y `.github/` en la raíz.

## 3. Supabase

Como ya aplicaste SIDE 3.1.0, 3.1.1 y 3.1.2, NO las repitas.

1. Ejecuta `SIDE_4_0_0_PRECHECK.sql`.
2. Si todas las comprobaciones previas muestran `true` y existen los cuatro niveles, ejecuta `supabase/migrations/202612100002_side_4_0_0_growth_suite.sql` una sola vez.
3. Ejecuta `SIDE_4_0_0_VERIFY.sql` y comprueba las cuatro matrices de capacidades.

## 4. GitHub Actions

El workflow está en `.github/workflows/side-release.yml`. Guarda el commit y entra en Actions para ejecutar `SIDE 4.0.0 | compilar Windows y publicar Release`.

El workflow usa `npm ci`, `npm run build`, `npm run desktop:build` y publica el instalador directamente en GitHub Releases. No utiliza `actions/upload-artifact`, por lo que no consume la cuota de almacenamiento de artefactos de Actions.

## 5. Alcance de la versión

- Los registros del nuevo centro se guardan por organización en Supabase.
- Los registros simulados necesitan un entorno de simulación de la misma organización y no se mezclan con los registros reales.
- Las cuotas se comprueban en el servidor y se muestran desde el nivel de licencia.
- Las reglas de automatización aún no ejecutan acciones desatendidas; el módulo registra reglas y sus parámetros.
- SIDE Intelligence ofrece resúmenes locales deterministas basados en datos de SIDE; no conecta un modelo de IA externo.

La compilación final del instalador debe confirmarse en GitHub Actions y la migración debe ejecutarse en el proyecto Supabase del usuario.
