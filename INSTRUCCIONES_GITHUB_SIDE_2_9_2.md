# Actualización SIDE 2.9.2 en GitHub

1. Sube `SIDE_2_9_2_SOURCE_PATCH.zip` a la raíz del repositorio.
2. Reemplaza `.github/workflows/side-windows.yml` con el archivo `SIDE_2_9_2_GITHUB_ACTIONS.yml`.
3. Ejecuta GitHub Actions desde una rama.
4. El workflow extrae primero el código del ZIP, valida las versiones `package.json`/`package-lock.json`, guarda los cambios en GitHub, instala dependencias y compila.
5. Al finalizar, descarga el artefacto `SIDE-Windows-2.9.2-SIN-FIRMA` o `SIDE-Windows-2.9.2-FIRMADO`.

Esta versión no requiere SQL ni migraciones nuevas de Supabase. No reemplaces el ZIP por el instalador `.exe`: el workflow necesita el SOURCE PATCH.
