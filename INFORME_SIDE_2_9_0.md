# SIDE 2.9.0 — Informe de integración y correcciones

## Objetivo
Integrar en una sola etapa la planeación estratégica, el copiloto local de IA, reportes e integraciones; corregir la presentación del Dashboard cuando no hay membresía activa; corregir las acciones de aceptar/rechazar solicitudes para que se resuelvan dentro de SIDE; y aplicar una capa visual común.

## Cambios incluidos

### 1. Dashboard empresarial
- El Dashboard consulta `side_290_dashboard_summary`.
- Primero valida la sesión, el vínculo entre Supabase Auth y `app_users`, y la membresía activa de la organización.
- Cuando falta sesión, vínculo, membresía o migración, muestra un estado explícito de acceso/configuración y oculta las tarjetas KPI.
- Ya no presenta una franja roja heredada junto a métricas ficticias en cero cuando el usuario no pertenece a la organización.
- No desactiva RLS ni agrega membresías automáticamente.

### 2. Revisión de solicitudes dentro de SIDE
- Licencias: aprobar/rechazar desde formulario integrado; el rechazo exige un motivo mínimo de cinco caracteres. La RPC `side_23_review_license_request` mantiene la validación de Super Admin o administrador delegado autorizado.
- Solicitudes departamentales: aceptar, rechazar o marcar en proceso desde un formulario integrado; el rechazo exige motivo. La actualización conserva RLS y el trigger de integridad de la solicitud.
- Autorizaciones de gastos, compras y actividades: aprobación/rechazo mediante `side_284_review_approval`; el rechazo exige motivo y la función impide la autoaprobación.
- Super Admin: suspensión/reactivación de cuentas utiliza formulario en pantalla, no `window.prompt`.
- Se conservan confirmaciones nativas en algunas acciones destructivas no relacionadas con revisión de solicitudes.

### 3. Centro estratégico 2.9.0
- Proyectos en blanco y desde plantillas.
- Plantillas para lanzamiento de producto, mejora de procesos y apertura de sucursal.
- Copiloto local mediante Ollama (`http://127.0.0.1:11434/api/chat`), con modelo predeterminado `qwen3.5:0.8b`.
- El copiloto recibe contexto limitado a la información empresarial ya cargada para la organización activa. Solo propone análisis y recomendaciones: no escribe datos, no aprueba solicitudes ni ejecuta operaciones.
- Reportes PDF mediante jsPDF.
- Exportación `.xls` basada en HTML compatible con Excel; no es un archivo `.xlsx` nativo.
- Registro de integraciones HTTPS y cola outbox de eventos.
- La entrega real de webhooks no queda habilitada solamente por registrar un endpoint; requiere un worker o Supabase Edge Function en servidor y secretos del lado servidor.

### 4. Homogeneización visual
- Capa visual común `src/side-2-9.css` aplicada al shell de SIDE.
- Unificación de superficies, tarjetas, encabezados, botones, formularios, campos, etiquetas de estado, paneles de licencias, aprobaciones, Super Admin y módulos operativos.
- Corrección de contraste en el encabezado y tarjetas del Dashboard.
- Se conserva la identidad azul marino y cian de SIDE.

## Base de datos
Se añade `supabase/migrations/202612050001_side_2_9_0_strategic_intelligence.sql`, además de los archivos independientes PRECHECK y VERIFY.

La migración:
- Verifica que existan tablas y funciones base de SIDE 2.8.3/2.8.4 y de revisión de solicitudes.
- Crea plantillas de proyecto, conectores y la outbox de eventos.
- Crea funciones SQL para crear proyectos desde plantillas, crear proyectos en blanco y devolver resumen del Dashboard con validación de membresía.
- Aplica RLS y permisos mínimos a las tablas nuevas.
- Conserva precios, planes, tokens, solicitudes, organizaciones y datos históricos.

**No ejecutar la migración automáticamente desde GitHub Actions.** Ejecutar primero `SIDE_2_9_0_PRECHECK.sql`; continuar solo con `LISTO_PARA_MIGRACION_2_9_0`; aplicar manualmente la migración; finalizar con `SIDE_2_9_0_VERIFY.sql`.

## Validaciones realizadas en este entorno
- Parser TypeScript: 44 archivos `.ts`/`.tsx`, sin errores de sintaxis.
- Resolución estática de imports relativos: cero referencias faltantes.
- `package.json`, `package-lock.json` y `packages[""]` declaran 2.9.0.
- `npm ls --package-lock-only --all --depth=0` finalizó correctamente.
- `npm ci --dry-run --ignore-scripts --no-audit --no-fund --offline` finalizó correctamente y validó el árbol de dependencias del lockfile.
- Workflow YAML parseado y validado; el job `build-windows` está presente.
- Delimitadores y funciones principales de la migración revisados estáticamente.

## Pruebas pendientes
- La instalación completa de dependencias y `npm run build` deben ejecutarse en GitHub Actions. No se declara un build terminado en este entorno.
- Falta probar el instalador `.exe` en Windows.
- Falta aplicar y verificar la migración en el proyecto Supabase real.
- Falta probar la aprobación/rechazo con roles reales (Super Admin, administrador delegado, aprobador departamental y gerente de organización).
- Falta probar Ollama local en el equipo de escritorio.
- Falta desplegar y probar el worker/Edge Function para webhooks salientes si se requiere entrega externa real.

## Material visual revisado
La grabación `174657` muestra el Dashboard con el mensaje de acceso denegado y seis tarjetas en cero; esta condición se cambió para ocultar indicadores hasta que la membresía esté validada. La grabación `174313` no pudo abrirse correctamente en el entorno de inspección, por lo que no se afirma haber revisado su contenido visual.
