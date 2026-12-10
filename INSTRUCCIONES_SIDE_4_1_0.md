# Actualización SIDE 4.1.0

## Archivos
- Código fuente completo: `SIDE_4_1_0_CODIGO_COMPLETO_RAIZ.zip`
- Workflow inicial: `SIDE_4_1_0_GITHUB_ACTIONS_EXTRAER_Y_COMPILAR.yml`
- PRECHECK: `SIDE_4_1_0_PRECHECK.sql`
- Migración: `SIDE_4_1_0_MIGRACION_SUPABASE.sql`
- VERIFY: `SIDE_4_1_0_VERIFY.sql`

## 1. GitHub
1. Descarga el ZIP completo y súbelo directamente a la raíz del repositorio con su nombre `SIDE_4_1_0_CODIGO_COMPLETO_RAIZ.zip`.
2. Sube el YAML inicial manualmente a `.github/workflows/side-4-1-0-extract-build.yml` y guarda ese cambio desde GitHub.
3. Ejecuta `Actions → SIDE 4.1.0 | extraer ZIP, compilar y publicar Windows → Run workflow` en la rama que contiene el ZIP.
4. El workflow valida las versiones del ZIP, extrae el contenido en la raíz, conserva `.github` para evitar el permiso `workflows`, elimina el ZIP temporal del commit, guarda el código con `contents: write`, ejecuta `npm ci`, `npm run build`, `npm run desktop:build` y publica el instalador en Releases.
5. No se utiliza `actions/upload-artifact`; el instalador se publica en GitHub Releases.

El workflow no sobrescribe `.github/workflows`. El YAML debe añadirse manualmente, una sola vez. Si el repositorio tiene reglas de protección que impiden que `GITHUB_TOKEN` haga push, habrá que permitir ese push o usar un token con permiso `Contents: Read and write`; no se requiere permiso `Workflows` porque el job no cambia los archivos de workflows.

## 2. Supabase
La migración 4.1.0 depende de 4.0.0 y de las migraciones anteriores.

- Si SIDE 4.0.0 **ya está aplicada correctamente**, ejecuta en SQL Editor:
  1. `SIDE_4_1_0_PRECHECK.sql`
  2. `SIDE_4_1_0_MIGRACION_SUPABASE.sql`
  3. `SIDE_4_1_0_VERIFY.sql`
- Si SIDE 4.0.0 **todavía no está aplicada**, primero ejecuta y verifica `SIDE_4_0_0_PRECHECK.sql`, `SIDE_4_0_0_MIGRACION_SUPABASE.sql` y `SIDE_4_0_0_VERIFY.sql`; después realiza los tres pasos 4.1.0.
- No vuelvas a ejecutar migraciones 3.x que ya se aplicaron.
- Ejecuta la migración 4.1.0 una sola vez. Si el editor informa error, detente y revisa el mensaje antes de intentar repetirla.

## 3. Comprobación de la app
Después de completar la migración, comprueba:
- ingreso a la organización y carga de la licencia;
- Centro de Crecimiento, pestañas y registro de datos;
- separación entre registros reales y simulados;
- CRM y recordatorios en calendario;
- hitos de campañas en calendario;
- límites y candados de cada licencia;
- evaluación y emisión de constancia de capacitación;
- ejecución manual de reglas y notificaciones;
- auditoría e informes.

## 4. Alcance y servicios externos
El catálogo de integraciones registra solicitudes; no conecta Google, Microsoft, Meta, Google Ads, servicios contables o SMTP hasta configurar OAuth/API y un backend seguro. SIDE Intelligence es análisis local basado en reglas y tendencia simple, no un modelo generativo externo. La programación de reglas cada 30 minutos depende de `pg_cron`; si no está disponible, utiliza la ejecución manual desde SIDE.

La compilación del instalador no se considera terminada hasta que GitHub Actions finalice correctamente y cree una Release con `SIDE-Setup-4.1.0.exe` y su SHA-256.
