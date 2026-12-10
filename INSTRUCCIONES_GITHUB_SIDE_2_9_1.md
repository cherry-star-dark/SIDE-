# Instrucciones — SIDE 2.9.1

1. En la raíz del repositorio GitHub, reemplaza el archivo `SIDE_2_9_1_SOURCE_PATCH.zip` por el nuevo archivo con ese mismo nombre.
2. Reemplaza `.github/workflows/side-windows.yml` con el archivo `SIDE_2_9_1_GITHUB_ACTIONS.yml` de este paquete.
3. Ejecuta GitHub Actions mediante `Run workflow`.
4. Si Actions termina correctamente, descarga el artefacto `SIDE-Windows-2.9.1-SIN-FIRMA` o `SIDE-Windows-2.9.1-FIRMADO`.

El workflow conserva el método conocido: extrae el SOURCE PATCH, valida estructura/versiones, guarda cambios en GitHub, ejecuta `npm ci`, `npm run build`, genera el instalador con firma opcional y publica el EXE como artefacto.

No se requiere migración SQL para esta actualización. No cambies las claves de Supabase.
