# CHANGELOG SIDE 3.1.1 — Paquete completo

## Integración desde SIDE 3.0.0

- Se tomó como base el último ZIP `S.I.D.E-main.zip` proporcionado.
- Se preservaron los archivos históricos y recursos adicionales presentes únicamente en ese ZIP.
- Se integraron los archivos de código fuente actualizados de las versiones SIDE 3.1.0 y 3.1.1.

## Licencias empresariales 3.1.0

- Niveles Pequeña, Mediana, Grande y Multinacional.
- Precios por nivel y duración.
- Beneficios y capacidades mostradas en el Centro de Licencias.
- Límite de colaboradores controlado por Supabase.

## Modalidad de licencia 3.1.1

- Separación entre `trial` y `commercial`.
- El tamaño empresarial permanece independiente del modo de licencia.
- Super Admin puede emitir pruebas generales, pruebas por nivel y cortesías comerciales.
- Las dos solicitudes SIDE-GRANT indicadas en la migración se clasifican como pruebas generales, preservando fechas, estados, folios, importes y tokens.

## Publicación Windows

- Se reemplazó el workflow anterior que compilaba SIDE 3.0.0 y subía Actions Artifacts.
- Se añadió un workflow manual que compila SIDE 3.1.1 en Windows y publica el instalador directamente en GitHub Releases.
- El workflow calcula y publica SHA-256 e informe de firma.
- No se ejecutan migraciones SQL desde Actions.
