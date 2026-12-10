# SIDE 2.8.3 — Instrucciones de GitHub y Supabase

## 1. Subir el proyecto
1. Descarga `SIDE_2_8_3_COMPLETO.zip` y extráelo.
2. Sube el CONTENIDO extraído a la raíz del repositorio `Dark-bl/SIDE`, reemplazando los archivos de la versión anterior.
3. La ruta debe quedar como `.github/workflows/side-windows.yml`, `src/main.tsx`, `package.json`, `desktop/main.cjs` y `supabase/...` directamente en la raíz. No debe quedar una carpeta SIDE adicional envolviendo todo.
4. No subas `node_modules`, `release`, archivos `.env` reales ni contraseñas. Conserva `.env.example`.

## 2. Compilar el instalador
1. Abre GitHub → Actions.
2. Selecciona `SIDE | generar instalador Windows x64 (firma opcional)`.
3. Usa `Run workflow` en la rama `main`.
4. Espera a que los pasos `Compilar SIDE`, `Generar instalador Windows` y `Publicar instalador y verificación como artefacto` terminen en verde.
5. Descarga el artefacto `SIDE-Windows-2.8.3-SIN-FIRMA` o `SIDE-Windows-2.8.3-FIRMADO` desde Artifacts. Contiene `SIDE-Setup-2.8.3.exe` y `SIDE-VERIFICACION-INSTALADOR.txt`.

El workflow no publica un GitHub Release, no requiere `GH_TOKEN` y no desactiva SmartScreen/Defender.

## 3. Preparar Supabase
1. En SQL Editor ejecuta `supabase/manual/side-2-8-3/SIDE_2_8_3_PRECHECK.sql`.
2. Si falta algún requisito, NO ejecutes la migración; primero deben completarse las migraciones base indicadas en el informe.
3. Si todos los requisitos aparecen `OK`, ejecuta manualmente `supabase/migrations/202612030001_side_2_8_3_collaborative_workspace.sql`.
4. Ejecuta `SIDE_2_8_3_VERIFY.sql`.
5. Inicia sesión en SIDE con el Super Admin propietario y configura el límite de colaboradores de cada plan desde el Centro Super Admin. El campo vacío significa que el plan todavía no permite generar invitaciones.

No uses SQL Editor para probar `auth.uid()` o asumir que la sesión tiene el rol de propietario: SQL Editor normalmente usa `postgres` sin JWT. El acceso real se valida iniciando sesión en SIDE.

## 4. Pruebas funcionales recomendadas
1. Abrir el `.exe` y confirmar el menú fijo a la izquierda y el área del módulo a la derecha.
2. Abrir Inicio, Empresas, Licencias y Centro Super Admin.
3. Revisar una solicitud de licencia y comprobar Aprobar/Rechazar.
4. Generar un token de licencia, copiarlo, confirmar entrega manual y probar canje con la cuenta destinataria.
5. Crear un proyecto y una tarea; comprobar que la asignación y cambios generen notificaciones.
6. Crear un evento en el calendario y verificar su actualización en otra sesión.
7. Invitar un correo con rol Colaborador, aceptar con ese mismo correo y confirmar que solo accede a la organización invitante.
8. Repetir con rol Solo consulta y verificar que no pueda crear ni modificar tareas/eventos.

## 5. Alcance de 2.8.3
Incluye colaboración básica, invitaciones, notificaciones y calendario. No incluye todavía gestión documental avanzada, flujos de aprobación generales, copiloto IA, reportes avanzados ni análisis predictivo; esos quedan para las versiones de la hoja de ruta posteriores.
