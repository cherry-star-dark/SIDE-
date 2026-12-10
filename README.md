# SIDE 3.1.2

SIDE es una plataforma empresarial para Windows. Esta entrega conserva las mejoras de licencias empresariales 3.1.0 y la separación de licencias de prueba y comerciales 3.1.1, y amplía las descripciones y beneficios visibles de cada plan.

## Novedades 3.1.2

- Descripciones comerciales ampliadas para Pequeña, Mediana, Grande y Multinacional.
- Beneficios explicados por tamaño y perfil de empresa recomendado.
- Sección de herramientas base incluidas en todos los planes.
- Comparación rápida de capacidades publicada por nivel.
- Detalle de beneficios consultable desde Super Admin.
- Migración SQL 3.1.2 para actualizar el catálogo existente sin alterar precios o licencias.

## Niveles y límites

Los cuatro tamaños siguen siendo Pequeña, Mediana, Grande y Multinacional. El límite de colaboradores es validado en Supabase. Los topes de departamentos, proyectos, sucursales y almacenamiento se presentan como capacidades comerciales; todavía requieren controles de servidor específicos para convertirse en restricciones técnicas.

Los módulos base de SIDE dependen del rol y permisos de cada usuario. No se presentan como funciones exclusivas de un tamaño cuando la aplicación no aplica ese bloqueo. Los servicios especiales de Multinacional, como integraciones o niveles de soporte, se acuerdan y cotizan por separado.

## Modalidad de licencia

Se conserva la separación entre `trial` (prueba) y `commercial` (comercial), independiente del tamaño empresarial y del estado de la suscripción. Las licencias de prueba identificadas anteriormente permanecen como pruebas generales, sin nivel empresarial asignado.

## Configuración Supabase

SIDE lee la configuración publicable desde `src/lib/supabase-config.json`: URL, clave publicable y URL de retorno de autenticación. Nunca colocar claves `service_role`, `sb_secret`, contraseñas ni secretos privados en el cliente.

## Migraciones

El proyecto conserva las migraciones 3.1.0, 3.1.1 y 3.1.2. Para la instancia que ya aplicó 3.1.0 y 3.1.1, ejecutar únicamente `SIDE_3_1_2_MIGRACION_SUPABASE.sql`, previa comprobación con PRECHECK y posterior revisión con VERIFY. Esta migración actualiza solo descripciones y beneficios del catálogo.

## Compilación

Requiere Node.js 22:

```bash
npm ci
npm run build
npm run desktop:build
```

El instalador se genera en `release/`. El workflow `.github/workflows/side-release.yml` compila Windows y publica el instalador e informe SHA-256 directamente en GitHub Releases; no utiliza `actions/upload-artifact`.
