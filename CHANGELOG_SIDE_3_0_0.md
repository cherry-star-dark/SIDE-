# SIDE 3.0.0 — Registro de cambios

## Alcance
Lanzamiento consolidado de la suite empresarial integral, construido sobre la línea SIDE 2.9.x.

## Módulos nuevos
1. **Seguridad empresarial:** lista de integrantes y roles, revisiones de acceso con historial y controles de escritura por rol. La revocación administrativa global de sesiones no se simula desde el cliente; requiere un servicio backend privilegiado.
2. **Respaldos y recuperación:** respaldo lógico parcial de los datos propios del paquete 3.0.0, con JSON descargable y SHA-256 calculado; restauración segura que inserta registros faltantes sin sobrescribir ni borrar datos existentes.
3. **Importación:** lectura de CSV y XLSX con vista previa y staging. Los catálogos de inventario y contactos de clientes/proveedores tienen importación específica. Finanzas y operaciones permanecen en staging: no alteran saldos ni registros contables.
4. **Portal de clientes y proveedores:** contactos, invitaciones de un solo uso, vinculadas a correo y con vencimiento de siete días; publicación de información explícitamente visible para cada contacto.
5. **Inventarios:** catálogo, existencias mínimas, costos y movimientos transaccionales; se impiden movimientos que dejen saldo negativo.
6. **Objetivos empresariales:** metas, responsables, fechas y registro histórico de avances.
7. **Configuración empresarial:** información legal, horario, zona horaria y preferencias.
8. **Centro de Salud:** comprobaciones de sesión, vinculación de usuario, membresía, tablas con RLS, funciones RPC, pgcrypto, inventario y objetivos.

## Seguridad y límites
- Las tablas nuevas tienen RLS y permisos explícitos para `authenticated`; la política sigue restringiendo por organización y rol.
- No se modifican precios, licencias, tokens de licencia ni datos históricos.
- El respaldo 3.0.0 es parcial: no incluye Auth, sesiones, licencias, invitaciones activas, staging de importaciones, archivos binarios de Storage ni registros anteriores a 3.0.
- Cada respaldo está limitado a 10,000 filas por tabla y 10 MB. No sustituye los respaldos administrados de Supabase Database y Storage.
- La restauración solo inserta registros faltantes; no es recuperación punto-en-tiempo ni sobrescribe datos.
- La importación de clientes/proveedores requiere nombre y correo. Inventario actualiza catálogo y mínimos; las existencias iniciales se registran mediante movimientos.
- Las invitaciones externas se entregan manualmente. El token completo se muestra una sola vez y solo se guarda su hash.

## Empaquetado
- `package.json` y `package-lock.json`: 3.0.0.
- Compilación Windows x64 por GitHub Actions.
- Authenticode opcional; `--publish never` evita dependencia de `GH_TOKEN`.
