# SIDE 3.1.0 — Licencias por tamaño empresarial

## Novedades
- Se incorporan cuatro niveles comerciales: Pequeña, Mediana, Grande y Multinacional.
- Se separa el tamaño empresarial del periodo de contratación: mensual, bimestral, trimestral, semestral y anual.
- El Centro de Licencias presenta beneficios, capacidades indicativas, periodo y precio antes de crear la solicitud.
- Super Admin puede administrar la matriz de 20 precios (4 tamaños × 5 periodos).
- El importe de cada solicitud se conserva como snapshot y no cambia si el precio se modifica después.
- Las solicitudes y suscripciones nuevas guardan el nivel empresarial contratado. Los registros históricos permanecen identificados como licencias anteriores.
- El límite de colaboradores se consulta en la suscripción vigente y se valida en el servidor al crear y aceptar invitaciones.
- Se mantiene la compra por transferencia, comprobantes, revisión administrativa, tokens, vencimiento y sustituciones.

## Límites y alcance
- Los topes de colaboradores (5, 20, 75 y 250) sí quedan aplicados en las funciones de invitación y aceptación del espacio colaborativo.
- Los valores de departamentos, proyectos, sucursales y almacenamiento se muestran como capacidades comerciales propuestas; todavía no hay cuotas de servidor para todos esos recursos. No deben anunciarse como bloqueos técnicos hasta que se incorporen validaciones específicas.
- Las funciones multinacionales personalizadas requieren desarrollo y acuerdo comercial.
- Los módulos actuales siguen sujetos a los permisos de organización y departamento existentes; el catálogo de beneficios no sustituye RLS ni convierte por sí solo cada función en un permiso aislado.

## Compatibilidad
- Se conservan los códigos de duración existentes y la firma RPC antigua `side_23_create_license_request(uuid,text)`.
- La función antigua crea solicitudes del nivel Pequeña para mantener compatibilidad con clientes anteriores.
- Las solicitudes, importes, tokens y suscripciones anteriores no se reescriben.
