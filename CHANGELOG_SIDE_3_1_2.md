# CHANGELOG SIDE 3.1.2 — Descripciones y beneficios de planes

## Centro de Licencias

- Se amplió la descripción comercial de Pequeña, Mediana, Grande y Multinacional.
- Se añadieron beneficios específicos y un perfil de empresa recomendado para cada nivel.
- Se añadió una sección de herramientas base incluidas en todos los tamaños.
- Se añadió una comparación rápida de colaboradores, departamentos, proyectos, sucursales y almacenamiento.
- Se añadió la indicación visible de que el límite de colaboradores es el único de esos topes que actualmente se valida en el servidor.
- Super Admin puede consultar la lista de beneficios de cada nivel junto a sus capacidades y precios.

## Transparencia de funciones

- Los módulos base de SIDE se mantienen disponibles según los roles y permisos de usuario; no se presentan como módulos bloqueados por nivel cuando la aplicación no implementa ese bloqueo.
- Departamentos, proyectos, sucursales y almacenamiento se muestran como capacidades comerciales publicadas; sus restricciones automáticas requieren validaciones de servidor adicionales.
- La oferta Multinacional distingue los servicios que dependen de un alcance y contrato por separado, sin afirmar que las integraciones internacionales ya estén desarrolladas.

## Base de datos y compatibilidad

- Se incorpora `202612100001_side_3_1_2_license_plan_benefits.sql`, que actualiza solamente `description`, `features` y `updated_at` del catálogo existente.
- No se modifican precios, límites, solicitudes, pagos, tokens, suscripciones ni estados.
- No requiere cambios de estructura, columnas nuevas ni cambios de datos históricos.

## Aplicación y versión

- Versión del proyecto actualizada a 3.1.2 en `package.json` y `package-lock.json`.
- Workflow de Windows actualizado para validar la versión 3.1.2 y publicar `SIDE-Setup-3.1.2.exe` en GitHub Releases.
