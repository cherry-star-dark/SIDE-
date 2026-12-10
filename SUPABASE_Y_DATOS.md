# Supabase y datos existentes

## Proyecto conectado

SIDE conserva la configuración pública del proyecto Supabase existente en `src/lib/supabase-config.json`. No se ha cambiado la URL, la clave publicable, las tablas, los usuarios ni las políticas del proyecto remoto.

## Migraciones que acompañan al código

El directorio `supabase/migrations/` conserva el orden cronológico de los cambios funcionales:

1. `202612010001_side_2_7_integral.sql`
2. `202612020001_side_2_7_1_patch.sql`
3. `202612020002_side_2_7_2_license_token_patch.sql`
4. `202612020003_side_2_7_2_terms_and_conditions.sql`

Estas migraciones se incluyen como referencia y para instalaciones que realmente las necesiten. **No las ejecutes todas de nuevo sobre tu proyecto existente sin revisar primero cuáles ya están aplicadas.** No se ha ejecutado SQL durante esta reconstrucción.

## Reglas para conservar la base actual

- No borrar ni recrear el proyecto Supabase.
- No ejecutar scripts de reinicio de cuenta o eliminación de organizaciones.
- No volver a cargar una migración ya aplicada solo por aparecer en el ZIP.
- No cambiar `organization_id`, membresías, usuarios ni el registro Super Admin para resolver errores visuales.
- Usar una cuenta de prueba y, cuando sea posible, una copia de pruebas antes de cambiar políticas o funciones.

## Qué revisar antes de activar el nuevo ejecutable

1. Que Supabase Auth permita iniciar sesión con una cuenta existente.
2. Que esa cuenta pueda consultar sus organizaciones bajo RLS.
3. Que las funciones RPC de departamentos y permisos respondan correctamente.
4. Que Super Admin se identifique únicamente mediante la función de autorización existente.
5. Que un token creado no se pueda canjear antes de confirmar su entrega y que solo lo pueda canjear la cuenta destinataria.

## Invitaciones por correo

La función Edge `side-27-send-department-invitation` permanece incluida. Para enviar correo necesita los secretos de Supabase y del proveedor configurados en el entorno de funciones (`RESEND_API_KEY`, `SIDE_FROM_EMAIL` y, si se usa un enlace web, `SIDE_PUBLIC_URL`). Si el servicio de correo no está configurado, el flujo conserva la alternativa de copiar y entregar el código manualmente.

## SIDE 2.8.4 — Organización y control operativo

La migración `202612040001_side_2_8_4_operational_control.sql` añade un repositorio documental privado, subtareas y comentarios para las tareas ya existentes, solicitudes de autorización y una función de resumen operativo. La migración requiere SIDE 2.8.3 y debe aplicarse manualmente.

Antes de aplicarla, ejecuta `supabase/manual/side-2-8-4/SIDE_2_8_4_PRECHECK.sql`; continúa solo si informa `LISTO_PARA_MIGRACION_2_8_4`. Después aplica la migración y ejecuta `SIDE_2_8_4_VERIFY.sql`.

El bucket `side-company-documents` es privado y limita los archivos a 20 MB. La aprobación o rechazo de solicitudes registra la decisión y notifica a quien solicitó; no ejecuta automáticamente pagos, compras ni gastos. Las políticas RLS limitan las operaciones según la membresía y el rol colaborativo.

## SIDE 3.0.0 — Suite empresarial integral

La migración `202612060001_side_3_0_0_enterprise_suite.sql` incorpora tablas y RPC para revisiones de acceso, respaldos lógicos parciales, staging de importaciones, portal externo, inventario, objetivos y configuración empresarial.

1. Ejecuta `SIDE_3_0_0_PRECHECK.sql` desde SQL Editor. Debe devolver `LISTO_PARA_MIGRACION_3_0_0` y todas las dependencias en `OK`.
2. Si falta cualquier dependencia, detente; no apliques la migración hasta resolverla.
3. Ejecuta manualmente `202612060001_side_3_0_0_enterprise_suite.sql`.
4. Ejecuta `SIDE_3_0_0_VERIFY.sql`. Debe devolver `SIDE_3_0_0_VERIFICADA` en todas las comprobaciones.

La migración no toca precios, licencias, tokens de licencia, Auth ni registros históricos. El acceso a las nuevas tablas está protegido por RLS y las funciones combinan membresía con los roles existentes de SIDE.

**Límites importantes:** los respaldos incluidos son snapshots lógicos parciales de siete tablas SIDE 3.0; no incluyen Auth, sesiones, licencias, invitaciones activas, Storage binario, staging ni datos de versiones anteriores; cada tabla se limita a 10,000 filas y el archivo a 10 MB. No reemplazan los backups administrados de Supabase. La restauración inserta solo filas que falten y no sobrescribe ni elimina registros.

Las importaciones de clientes/proveedores actualizan contactos externos y la importación de inventario actualiza el catálogo, no las existencias. Los datasets general/finanzas/operaciones se guardan en staging sin cambiar saldos contables. Las invitaciones de portal externo se entregan manualmente; el token se vincula al correo y expira a los siete días.
