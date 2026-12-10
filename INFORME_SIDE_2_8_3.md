# SIDE 2.8.3 — Informe de integración

## Objetivo
Consolidar la navegación de escritorio y añadir la primera etapa del espacio colaborativo empresarial sobre la base SIDE 2.8.2. Se conservan los módulos financieros, administrativos, Super Admin, licencias y tokens existentes.

## Cambios incluidos

### Área de trabajo de escritorio
- Electron identifica su ejecución antes de montar React mediante `index.html` y vuelve a confirmarlo desde `App`.
- `side-electron-layout` fuerza dos columnas en Electron aunque la escala de Windows active el breakpoint móvil.
- El menú queda a la izquierda y el módulo seleccionado ocupa el área derecha; el drawer móvil se conserva para navegador móvil.

### Trabajo colaborativo
- Proyectos por organización.
- Actividades/tareas, prioridad, responsable, vencimiento y actualización de estado.
- Participantes de la organización vinculados a proyectos.
- Invitaciones de un solo uso, ligadas a correo y organización, con vencimiento de siete días y revocación previa al canje.
- Los roles `member` y `viewer` se separan del rol empresarial general. El rol `viewer` puede consultar pero no crear ni modificar tareas ni eventos.
- Los integrantes incorporados por invitaciones empresariales o departamentales existentes se sincronizan con los proyectos activos.

### Calendario y notificaciones
- Calendario empresarial por organización con reuniones, fechas límite, hitos y recordatorios.
- Notificaciones para creación de proyectos, asignación/cambio de estado de tareas y creación/actualización de eventos del calendario.
- Actualización en tiempo real mediante Supabase Realtime cuando la publicación `supabase_realtime` esté disponible.

### Super Admin y planes
- Se conserva la bandeja existente de solicitudes de licencia con acciones Aprobar/Rechazar.
- Se conserva el flujo existente de token de licencia: generar, entregar manualmente, confirmar entrega y canjear.
- La capacidad de colaboradores por plan se configura desde el Super Admin propietario.
- El guardado del precio/plan y la capacidad se realiza en una única función transaccional.
- No se cambian ni se insertan precios de licencia. Los cinco importes actuales permanecen en `side_license_plans`.
- La capacidad de los planes se deja `NULL` hasta que el propietario la configure; mientras tanto, la generación de invitaciones colaborativas queda bloqueada de forma segura.

## Precios de licencia
La migración no modifica `price_amount`, `currency`, `duration_months`, `plan_name` ni `is_active`. La pantalla Super Admin carga los valores actuales desde Supabase. La grabación de referencia que compartió el usuario mostraba mensual $200, bimestral $500, trimestral $800, semestral $1,500 y anual $2,500 MXN; no se aplican esos importes como semillas ni se sobrescriben datos existentes.

## Migración manual de Supabase
Archivo: `supabase/migrations/202612030001_side_2_8_3_collaborative_workspace.sql`.

1. Ejecutar primero `supabase/manual/side-2-8-3/SIDE_2_8_3_PRECHECK.sql`.
2. Confirmar que todas las tablas y funciones base necesarias aparecen como `OK`.
3. Aplicar manualmente la migración 2.8.3 desde Supabase SQL Editor. La migración tiene prevalidación y transacción; no se ejecuta desde GitHub Actions.
4. Ejecutar `SIDE_2_8_3_VERIFY.sql` para comprobar objetos y ver los precios/capacidades actuales.
5. En SIDE, el Super Admin propietario configura los límites de colaboradores de cada plan. No se establecen valores por defecto.

La consulta de SQL Editor no valida el rol de la sesión de SIDE, ya que normalmente se ejecuta con rol `postgres` y sin JWT. La comprobación de propietario debe hacerse desde una sesión autenticada de la aplicación.

## GitHub Actions y EXE
- Versión de paquete: `2.8.3`.
- El workflow regenera `package-lock.json` en el runner, instala dependencias, ejecuta `npm run build` y `npm run desktop:build -- --publish never`.
- Firma Authenticode opcional; si no hay certificado, se publica como artefacto `SIDE-Windows-2.8.3-SIN-FIRMA`.
- El instalador esperado es `SIDE-Setup-2.8.3.exe` y se acompaña de un informe SHA-256/estado de firma.
- GitHub Actions no aplica SQL ni necesita `GH_TOKEN` para guardar el artefacto.

## Validaciones realizadas en este entorno
- 37 archivos TS/TSX procesados mediante el transpilador TypeScript global: cero errores de sintaxis.
- `package.json` y `package-lock.json` coinciden en versión `2.8.3`.
- YAML del workflow parseado correctamente.
- SQL: pares de bloques `$$` balanceados, paréntesis balanceados y transacción `BEGIN/COMMIT` presente.

## Validaciones pendientes
- Compilación real `tsc -b && vite build` en GitHub Actions.
- Empaquetado NSIS en Windows.
- Aplicación de la migración en la base Supabase real.
- Prueba con cuenta Super Admin propietaria y cuenta colaboradora independiente.
- Prueba funcional del layout en el `.exe` con la escala de Windows que utiliza el usuario.

No se afirma que esas pruebas pendientes estén completadas.
