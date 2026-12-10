# SIDE 2.9.0 — Instrucciones para GitHub

## 1. Archivos que debes subir
1. Sube `SIDE_2_9_0_SOURCE_PATCH.zip` a la raíz del repositorio, junto a `package.json`.
2. Reemplaza `.github/workflows/side-windows.yml` por el archivo `SIDE_2_9_0_GITHUB_ACTIONS.yml`.
3. No extraigas el ZIP manualmente: el workflow lo valida y lo extrae automáticamente.
4. Conserva los demás archivos y no subas `node_modules`, `dist`, `release` ni archivos `.env` reales.

## 2. Ejecutar la compilación
1. Abre GitHub → Actions.
2. Selecciona **SIDE | aplicar actualización 2.9.0 y generar instalador Windows**.
3. Selecciona **Run workflow** sobre la rama que contiene ambos archivos.
4. El flujo valida el ZIP, extrae el código, verifica las versiones, guarda los cambios si la rama permite push, instala con Node 22 mediante `npm ci`, ejecuta `npm run build`, genera el instalador con firma opcional y lo publica como artefacto.

## 3. Artefacto esperado
- Sin certificado: `SIDE-Windows-2.9.0-SIN-FIRMA`.
- Con certificado Authenticode válido: `SIDE-Windows-2.9.0-FIRMADO`.
- Dentro: `SIDE-Setup-2.9.0.exe` y `SIDE-VERIFICACION-INSTALADOR.txt`.

La ausencia de certificado no bloquea el instalador; Windows puede seguir mostrando SmartScreen. No se desactivan Defender ni SmartScreen.

## 4. Supabase — ejecutar por separado
1. Ejecuta `SIDE_2_9_0_PRECHECK.sql` en Supabase SQL Editor.
2. Continúa solo si devuelve `LISTO_PARA_MIGRACION_2_9_0`.
3. Ejecuta `SIDE_2_9_0_MIGRACION_SUPABASE.sql`.
4. Ejecuta `SIDE_2_9_0_VERIFY.sql` y confirma `SIDE_2_9_0_VERIFICADA`.

GitHub Actions no ejecuta SQL contra tu base de datos.

## 5. Pruebas funcionales
- Dashboard: la falta de membresía debe mostrar estado de acceso, no KPIs en cero.
- Solicitudes de licencia: aprobar y rechazar con usuario autorizado; el rechazo exige motivo.
- Solicitudes departamentales: aceptar, rechazar o dejar en proceso con permisos del departamento.
- Autorizaciones: probar gasto, compra y actividad; no se permite autoaprobación.
- Centro estratégico: crear proyecto en blanco y desde plantilla.
- Copiloto: requiere Ollama activo localmente y origen permitido en la configuración CORS de Ollama.
- Reportes: PDF y `.xls` compatible con Excel (no `.xlsx` nativo).
- Integraciones: el registro y outbox funcionan tras migración; el envío externo exige un worker/Edge Function y secretos de servidor.
