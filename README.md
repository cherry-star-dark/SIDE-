# SIDE 4.1.0

Plataforma empresarial para administración, análisis y crecimiento.

## Plataforma integrada (4.0.0–4.1.0)

- Centro de crecimiento e inteligencia integrado al menú de SIDE.
- Entornos de simulación aislados de los registros reales.
- Registro de campañas de marketing y presupuestos.
- CRM para prospectos, clientes y seguimiento.
- Planeación de recursos humanos, financieros, materiales, tecnológicos y de tiempo.
- Catálogo de reglas de automatización.
- Diagnóstico empresarial por autoevaluación.
- Centro de capacitación para organizar contenidos y avance.
- SIDE Intelligence con resúmenes y recomendaciones deterministas a partir de datos registrados.
- Cuotas por nivel de licencia y validación en Supabase.

## Licencias

Los cuatro niveles (Pequeña, Mediana, Grande y Multinacional) tienen los ocho apartados; varían la profundidad y las cuotas asignadas. La matriz detallada está en `supabase/migrations/202612100002_side_4_0_0_growth_suite.sql`.

## Actualización desde 4.0.0

1. Realiza un respaldo de Supabase y del repositorio.
2. Ejecuta `SIDE_4_0_0_PRECHECK.sql`.
3. Si el precheck confirma las dependencias y los cuatro niveles, ejecuta una sola vez `SIDE_4_0_0_MIGRACION_SUPABASE.sql` o su copia en `supabase/migrations/202612100002_side_4_0_0_growth_suite.sql`.
4. Ejecuta `SIDE_4_0_0_VERIFY.sql`.
5. Actualiza el repositorio desde la raíz y ejecuta el workflow de SIDE 4.1.0 descrito en `INSTRUCCIONES_SIDE_4_1_0.md`.

No vuelvas a ejecutar las migraciones 3.1.0, 3.1.1 o 3.1.2 si ya están aplicadas.

## Alcance de los módulos

- Simulaciones: escenarios hipotéticos y cálculos simples; no modifican contabilidad ni inventarios reales.
- Marketing y CRM: registro y seguimiento dentro de SIDE; no publican anuncios ni envían correos o mensajes a plataformas externas.
- Automatización: permite ejecutar reglas manualmente; la ejecución programada depende de `pg_cron`.
- Diagnóstico: autoevaluación interna, no certificación profesional.
- Capacitación: contenidos y evaluaciones sencillas de opción múltiple de una pregunta; no es un LMS completo.
- SIDE Intelligence: análisis basado en reglas y tendencias sencillas, sin IA generativa externa.
- Las capacidades internacionales de consolidación multidivisa e integraciones corporativas personalizadas requieren desarrollo adicional.

La compilación del instalador Windows y la ejecución de la migración deben confirmarse en los entornos GitHub y Supabase del propietario.


## Novedades SIDE 4.1.0

Esta versión completa los módulos del Centro de Crecimiento: simulaciones comparativas, campañas y ROI, seguimiento CRM y cotizaciones, planeación de recursos, motor de reglas y notificaciones, diagnósticos con planes de mejora, evaluaciones de capacitación, auditoría, rendimiento por departamento, catálogo de integraciones e informes ejecutivos.

Consulta `CHANGELOG_SIDE_4_1_0.md` e `INSTRUCCIONES_SIDE_4_1_0.md`. Requiere aplicar la migración SQL 4.1.0 después de SIDE 4.0.0.
