# SIDE 3.1.2 — Actualización de beneficios de licencias

## Qué cambia

Esta versión mejora la información comercial que se muestra al contratar una licencia: descripciones más completas, beneficios por tamaño, herramientas comunes, comparación de capacidades y una sección de recomendación. No cambia los precios ni las duraciones configuradas.

## Supabase

Como SIDE 3.1.0 y SIDE 3.1.1 ya fueron aplicadas en tu proyecto, no las ejecutes de nuevo.

1. Haz un respaldo normal de Supabase.
2. Ejecuta `SIDE_3_1_2_PRECHECK.sql` y confirma que aparezcan los cuatro niveles (`small`, `medium`, `large`, `multinational`).
3. Ejecuta una sola vez `SIDE_3_1_2_MIGRACION_SUPABASE.sql` en Supabase SQL Editor.
4. Ejecuta `SIDE_3_1_2_VERIFY.sql` y confirma que cada nivel tenga su descripción ampliada y al menos seis beneficios.

La migración 3.1.2 solo actualiza la descripción, la lista de beneficios y la fecha de actualización del catálogo. No toca precios, límites, solicitudes, licencias activas o programadas, pagos, tokens ni folios.

## GitHub

1. Sustituye el código del repositorio por el contenido de este ZIP.
2. Conserva `src/lib/supabase-config.json` con la URL y la clave publicable del proyecto correcto. No incluyas secretos privados.
3. Confirma que `.github/workflows/side-release.yml` esté en esa ruta.
4. Sube los cambios a GitHub.
5. En Actions ejecuta `SIDE 3.1.2 | compilar Windows y publicar Release`.
6. Descarga `SIDE-Setup-3.1.2.exe` desde Releases cuando el flujo termine correctamente.

## Límites que deben comunicarse correctamente

- El número de colaboradores es validado en Supabase.
- Departamentos, proyectos, sucursales y almacenamiento son capacidades comerciales mostradas; esta versión no añade bloqueos de servidor para esos cuatro conceptos.
- Los módulos base están sujetos a roles y permisos de cada usuario, no a una exclusividad de módulo que el software aún no aplique por tamaño.
- En Multinacional, acompañamiento, integraciones y niveles de soporte están sujetos a alcance y contrato.
