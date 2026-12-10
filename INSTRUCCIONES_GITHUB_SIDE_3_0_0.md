# Instrucciones — SIDE 3.0.0

## Archivos que debes subir
1. Sube `SIDE_3_0_0_SOURCE_PATCH.zip` a la raíz del repositorio GitHub.
2. Reemplaza `.github/workflows/side-windows.yml` con `SIDE_3_0_0_GITHUB_ACTIONS.yml`.
3. Guarda los cambios en una rama (por ejemplo `main`).
4. En GitHub abre **Actions** y ejecuta `SIDE | aplicar actualización 3.0.0 y generar instalador Windows` mediante **Run workflow**.

No extraigas el SOURCE PATCH manualmente. El workflow lo valida, extrae y revisa antes de compilar. Usa Node 22, `npm ci`, `npm run build` y electron-builder para Windows x64. La firma Authenticode es opcional y se usa `--publish never`; no se necesita `GH_TOKEN` para subir el artefacto.

## Descarga
Al terminar correctamente, abre la ejecución de Actions y descarga el artefacto:
- `SIDE-Windows-3.0.0-SIN-FIRMA`, o
- `SIDE-Windows-3.0.0-FIRMADO`.

Contiene `SIDE-Setup-3.0.0.exe` y `SIDE-VERIFICACION-INSTALADOR.txt` con SHA-256/estado de firma.

## Supabase (manual; no lo ejecuta GitHub)
1. Ejecuta `SIDE_3_0_0_PRECHECK.sql` en SQL Editor.
2. Continúa únicamente si todas las dependencias están marcadas `OK` y el estado es `LISTO_PARA_MIGRACION_3_0_0`.
3. Ejecuta `supabase/migrations/202612060001_side_3_0_0_enterprise_suite.sql` manualmente.
4. Ejecuta `SIDE_3_0_0_VERIFY.sql` y comprueba `SIDE_3_0_0_VERIFICADA` en todas las filas.

Si PRECHECK informa faltantes, no ejecutes la migración. Si VERIFY informa algo distinto de `OK`, detén las pruebas de esos módulos y comparte el resultado.

## Advertencias de alcance
- No se modifican precios ni tokens de licencia.
- El respaldo 3.0 es parcial y limitado (10,000 filas/tabla, 10 MB). No reemplaza backups administrados de Supabase.
- Finanzas y operaciones importadas se conservan en staging; no alteran saldos.
- El correo de invitación del portal externo se entrega manualmente; el código es de un solo uso y vence en siete días.
- El Centro de Seguridad no revoca sesiones globales: eso requiere un servicio backend privilegiado.
