# CHANGELOG — SIDE 2.9.0

## Añadido
- Centro estratégico para proyectos, copiloto local, reportes e integraciones.
- Plantillas reutilizables y creación de proyectos en blanco.
- Copiloto de IA local mediante Ollama, sin API de IA en la nube.
- Exportación PDF y hoja `.xls` compatible con Excel.
- Registro de integraciones HTTPS y cola outbox de eventos.
- Funciones SQL para proyectos y Dashboard con validación de membresía.

## Corregido
- Dashboard: elimina el banner rojo heredado y las tarjetas en cero cuando no existe membresía válida o la migración está pendiente.
- Revisión de licencias: formularios integrados para aprobar y rechazar; motivo obligatorio al rechazar.
- Solicitudes departamentales: formularios integrados para aceptar, rechazar o dejar en proceso; motivo obligatorio al rechazar.
- Aprobaciones operativas: formulario integrado y prevención de autoaprobación en SQL.
- Super Admin: suspensión/reactivación con formulario en pantalla en vez de `window.prompt`.
- Capa visual común para paneles, formularios, tarjetas y estados.

## Conservado
- Precios, planes, licencias, tokens y solicitudes históricas.
- Autenticación, aislamiento por organización y RLS.
- Colaboración, calendario y notificaciones de 2.8.3.
- Gestión documental, tareas, Dashboard y flujos de aprobación de 2.8.4.

## Requisitos/pendientes
- Aplicar manualmente la migración 2.9.0 después del PRECHECK.
- Probar build e instalador Windows mediante GitHub Actions.
- Ollama debe estar iniciado localmente para usar el copiloto.
- La entrega de webhooks requiere worker/Edge Function en servidor.
