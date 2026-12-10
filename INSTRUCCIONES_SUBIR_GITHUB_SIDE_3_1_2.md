# SIDE 3.1.2 — subir el proyecto al repositorio de GitHub

## Importante: contenido en la raíz

Este ZIP está preparado **sin carpeta contenedora**. Al abrirlo, debes ver directamente `package.json`, `package-lock.json`, `src/`, `supabase/` y `.github/`.

No subas una carpeta `SIDE_3_1_2` dentro del repositorio. GitHub Actions busca `package.json` en la raíz del repositorio; si queda una carpeta anidada, encontrará el `package.json` antiguo (por ejemplo, el de la versión 3.1.1).

## Pasos

1. Descarga y descomprime `SIDE_3_1_2_CODIGO_COMPLETO_RAIZ.zip` en tu computadora.
2. Abre la carpeta descomprimida. Confirma que `package.json` está directamente en esa carpeta y declara `"version": "3.1.2"`.
3. En tu repositorio de GitHub, reemplaza los archivos del proyecto por **todo el contenido** de la carpeta descomprimida. Mantén la estructura de carpetas, incluida `.github/workflows/side-release.yml`.
4. Comprueba en GitHub que `package.json` y `package-lock.json` estén en la raíz del repositorio y ambos indiquen `3.1.2`.
5. En Actions, ejecuta `SIDE 3.1.2 | compilar Windows y publicar Release` desde la rama que contiene ese commit.

## Comprobaciones del paquete

El paquete contiene en la raíz:
- `package.json` y `package-lock.json` con versión 3.1.2.
- `src/lib/supabase-config.json`.
- `src/modules/LicenseCenter.tsx` y `src/modules/SuperAdminDashboard.tsx`.
- Las migraciones 3.1.0, 3.1.1 y 3.1.2 en `supabase/migrations/`.
- El workflow `.github/workflows/side-release.yml`.

## Supabase

Si ya aplicaste las migraciones 3.1.0, 3.1.1 y 3.1.2 correctamente, **no las vuelvas a ejecutar**. Esta corrección es de ubicación y publicación del código fuente.
