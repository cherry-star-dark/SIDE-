# SIDE 2.8.4 — Paquete de código completo

Este archivo explica la aplicación del paquete completo 2.8.4 a la raíz del repositorio. El ZIP SOURCE PATCH incluye todos los archivos fuente, dependencias bloqueadas, recursos, migraciones y documentos de 2.8.3 más las mejoras operativas 2.8.4.

El workflow `SIDE_2_8_4_GITHUB_ACTIONS.yml` debe guardarse en `.github/workflows/side-windows.yml`. Sube `SIDE_2_8_4_SOURCE_PATCH.zip` a la raíz del repositorio y ejecuta el workflow desde una rama.

No se incluye `.env` ni credenciales privadas. La URL y la clave publicable de Supabase existentes permanecen en `src/lib/supabase-config.json`; nunca se requiere una clave `service_role` en el cliente.

La migración 2.8.4 no se ejecuta desde GitHub Actions ni desde el instalador. Ejecuta primero PRECHECK y aplica la migración manualmente en Supabase SQL Editor.
