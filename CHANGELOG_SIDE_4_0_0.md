# SIDE 4.0.0 — Centro de Crecimiento e Inteligencia Empresarial

## Nuevas capacidades

- Centro de crecimiento empresarial integrado al menú principal.
- Entornos simulados separados de los datos reales de cada organización.
- Simulación financiera simple con ingresos y gastos base, variaciones porcentuales y resultado estimado.
- Registro de campañas de marketing y presupuestos.
- CRM básico para prospectos, clientes, etapas, valor estimado y seguimiento.
- Planeación de recursos humanos, financieros, materiales, tecnológicos y de tiempo.
- Catálogo de reglas de automatización con disparador, acción y frecuencia. La ejecución desatendida requiere un servicio de eventos/tareas y no se presenta como activa en esta versión.
- Diagnóstico empresarial por autoevaluación de finanzas, operaciones, marketing y personal.
- Centro de capacitación para registrar contenidos, públicos, formatos y avance.
- SIDE Intelligence con indicadores y recomendaciones deterministas basadas en registros reales de la organización; no requiere un modelo externo y no inventa datos ausentes.
- Exportación CSV de registros del nuevo centro.

## Licencias y límites

Los cuatro niveles mantienen los módulos y ajustan profundidad y cuotas desde `feature_matrix`:

| Nivel | Entornos | Campañas | Contactos CRM | Recursos | Reglas | Diagnósticos | Capacitación | Insights |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Pequeña | 1 | 2 | 100 | 5 | 3 | 1 | 5 | 5 |
| Mediana | 3 | 10 | 1,000 | 25 | 10 | 5 | 20 | 25 |
| Grande | 10 | 50 | 10,000 | 100 | 50 | 20 | 75 | 100 |
| Multinacional | 25 | 250 | 100,000 | 500 | 200 | 120 | 250 | 500 |

Las cuotas se aplican en Supabase mediante RLS y un trigger de servidor, además de las comprobaciones de interfaz. Las licencias históricas con `tier_code` nulo reciben temporalmente el nivel Pequeña para esta matriz, sin cambiar la fila de suscripción.

## Alcance y límites conocidos

- Los entornos simulan cálculos y registros hipotéticos. No actualizan los datos reales de contabilidad, inventario ni otros módulos existentes.
- Marketing y CRM guardan registros internos; no publican anuncios ni envían mensajes a plataformas externas.
- Las reglas de automatización se documentan y administran, pero no ejecutan trabajos externos automáticamente.
- Diagnósticos son autoevaluaciones y no certificaciones ni auditorías externas.
- Capacitación registra contenidos y avance; no es todavía un LMS con streaming, exámenes o emisión de certificados.
- SIDE Intelligence utiliza reglas locales y datos guardados en el nuevo centro; no es una IA generativa ni sustituye asesoría profesional.
- Las capacidades multinacionales avanzadas de consolidación por país/entidad e integraciones a medida requieren desarrollos posteriores.

## Diferenciación de beneficios por licencia

- **Pequeña:** módulos esenciales con cuotas reducidas y un entorno simulado.
- **Mediana:** análisis ampliado, seguimiento comercial y hasta tres entornos para comparar escenarios.
- **Grande:** capacidades ejecutivas, multicanal y multiescenario con cuotas superiores.
- **Multinacional:** mayores cuotas y niveles corporativos/multientidad sujetos a configuración y contrato; no equivale todavía a consolidación contable internacional automática.

Los ocho módulos están disponibles en todos los niveles; los privilegios se diferencian mediante profundidad funcional y cuotas, que el servidor valida al crear o reactivar registros.

## Compatibilidad

- Conserva módulos anteriores, licencias, periodos, pagos, tokens y datos existentes.
- Añade una migración Supabase nueva: `202612100002_side_4_0_0_growth_suite.sql`.
- No requiere volver a ejecutar las migraciones 3.1.0, 3.1.1 o 3.1.2.
