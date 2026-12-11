# SIDE 4.1.0 — Operación integrada e inteligencia empresarial

## Resumen
SIDE 4.1.0 completa y conecta el Centro de Crecimiento de SIDE 4.0.0. Mantiene el modelo de organización, los registros compartidos y los cuatro niveles empresariales.

## Funcionalidades incluidas
- **Panel de rendimiento por departamento:** consolida los recursos registrados, utilización, costos, campañas y contactos CRM asociados a cada área.
- **Marketing:** registro de campañas, inversión real, prospectos, conversiones, ingresos atribuidos, cálculo de ROI/CPL y alta de hitos de campaña en el calendario de SIDE.
- **CRM:** pipeline por etapas, valor y probabilidad de oportunidad, cotizaciones para los planes habilitados, historial del registro y recordatorios de seguimiento en el calendario.
- **Simulaciones:** calcula escenarios de ingresos/gastos y compara entornos cuando la licencia permite comparación avanzada. Los datos simulados se mantienen separados de los registros reales.
- **Recursos:** clasificación y asignación de recursos, costo mensual, responsable, departamento y porcentaje de utilización.
- **Automatización:** reglas para seguimientos vencidos, campañas próximas a terminar o en umbral de presupuesto y recursos subutilizados. La ejecución manual está disponible desde SIDE para licencias compatibles; la programación cada 30 minutos se habilita si `pg_cron` existe y permite crear el trabajo.
- **Diagnóstico:** autoevaluación por áreas y plan de mejora con prioridad, responsable y fecha objetivo.
- **Capacitación:** contenidos, evaluaciones de opción múltiple de una pregunta, resultados y constancias PDF internas para quienes aprueban.
- **SIDE Intelligence:** indicadores y recomendaciones locales basados en los datos introducidos; incluye tendencia lineal sencilla cuando existe historial suficiente.
- **Auditoría:** bitácora de altas, cambios y archivados de los registros del Centro de Crecimiento.
- **Integraciones:** catálogo de solicitudes de conexión para Google Workspace, Microsoft 365, Meta Ads, Google Ads, API contable y SMTP. No almacena secretos ni realiza por sí mismo la conexión externa.
- **Informes:** exportación CSV compatible con Excel, informe ejecutivo PDF y descarga CSV de auditoría según privilegios.
- **Privilegios dinámicos:** la interfaz vuelve a consultar la licencia y actualiza las funciones tras cambios de suscripción; las capacidades avanzadas también se comprueban en Supabase.

## Capacidades por licencia
| Capacidad | Pequeña | Mediana | Grande | Multinacional |
|---|---:|---:|---:|---:|
| Entornos simulados | 1 | 3 | 10 | 25 |
| Campañas | 2 | 10 | 50 | 250 |
| Contactos CRM | 100 | 1,000 | 10,000 | 100,000 |
| Planes de recursos | 5 | 25 | 100 | 500 |
| Reglas de automatización | 3 | 10 | 50 | 200 |
| Diagnósticos | 1 | 5 | 20 | 120 |
| Contenidos de capacitación | 5 | 20 | 75 | 250 |
| Registros de inteligencia | 5 | 25 | 100 | 500 |

Capacidades reservadas: ROI, cotizaciones, pipeline CRM, ejecución de automatización, evaluaciones y comparación avanzada desde Mediana; optimización avanzada de recursos desde Grande. La exportación de auditoría está disponible desde Mediana. El catálogo de integraciones está disponible en todos los planes.

## Límites conocidos
- La integración externa requiere configuración de OAuth/API y servicios backend; el catálogo solo registra solicitudes.
- SIDE Intelligence usa reglas locales y tendencia lineal; no incorpora un modelo de IA generativa externo.
- La capacitación incluye una evaluación sencilla de una pregunta, no un LMS con cursos interactivos completos.
- El rendimiento por departamento se calcula con los recursos, campañas y contactos registrados; no sustituye un sistema de control de asistencia o medición individual de productividad.
- La programación automática depende de que `pg_cron` esté habilitado. Sin él, se puede ejecutar la evaluación manualmente.
- Los límites de contenido del centro se aplican en Supabase a través de la lógica heredada 4.0.0; los límites que no estén presentes en esa tabla no se deben presentar como restricciones técnicas adicionales.

## Base de datos
Requiere SIDE 4.0.0 y las migraciones 3.0.0–3.1.2. La migración 4.1.0 agrega auditoría, catálogo de integraciones, resultados/llaves de evaluaciones y ejecuciones de reglas; amplía la matriz de capacidades y actualiza `side_31_get_license_entitlements` para enviar `feature_matrix` al cliente.

No cambia precios, periodos, folios, tokens ni estados históricos de suscripción.

### Corrección de compilación 4.1.0 (FeatureKey)
- Se añadió un type guard `isFeatureTab` para diferenciar los ocho módulos con cuotas de las vistas generales, rendimiento, auditoría e integraciones.
- `saveRecord` ahora se detiene para pestañas que no representan módulos registrables, evitando pasar claves de vista (`audit`, `performance`, `integrations`, `overview`) a las funciones que requieren `FeatureKey`.
- No modifica datos, licencias, precios ni la migración de Supabase.
