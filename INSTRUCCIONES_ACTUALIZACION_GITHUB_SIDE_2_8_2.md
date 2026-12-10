# SIDE 2.8.2 — Actualización desde GitHub

Esta versión corrige la disposición de la aplicación de escritorio: el menú permanece en una columna a la izquierda y el módulo seleccionado se muestra en el área de trabajo de la derecha. En teléfonos se mantiene el menú desplegable.

## Subir a GitHub sin terminal

1. Descarga y extrae el ZIP completo.
2. Abre el repositorio SIDE en GitHub.
3. Sube el contenido del ZIP a la raíz del repositorio y acepta reemplazar archivos existentes, conservando las carpetas.
4. Confirma los cambios en `main`.
5. Abre **Actions** y ejecuta **SIDE | generar instalador Windows x64 (firma opcional)**.
6. Al finalizar, descarga `SIDE-Windows-2.8.2-SIN-FIRMA` o `SIDE-Windows-2.8.2-FIRMADO` en la sección **Artifacts**.

El workflow compila en Windows, ejecuta `electron-builder --publish never` y publica el `.exe` junto con `SIDE-VERIFICACION-INSTALADOR.txt`. No crea un GitHub Release y no requiere `GH_TOKEN`.

## Archivos modificados

- `src/main.tsx`: agrupación del área autenticada en el layout de dos columnas y contenido de trabajo a la derecha.
- `src/modules/ModuleNavigation.tsx`: navegación permanente en escritorio y drawer en móvil.
- `src/side-2-5.css`: estilos responsive del layout lateral y del área de contenido.
- `package.json` y `package-lock.json`: versión 2.8.2.
- `.github/workflows/side-windows.yml`: nombres del instalador y del artefacto 2.8.2.

## Base de datos

Esta actualización no ejecuta SQL ni cambia Supabase. Conserva las funciones, roles y permisos actuales. El panel Super Admin seguirá mostrando los mensajes que devuelva la base de datos si alguna RPC histórica no está desplegada.
