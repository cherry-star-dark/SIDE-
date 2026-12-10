# Informe de reconstrucción — SIDE 2.8.0

## Material revisado

- `SIDE_2_7_2_FINAL_REPARADO(1).zip`: contiene la aplicación fuente 2.7.2, los módulos nuevos, la conexión Supabase, las migraciones, documentación y workflows.
- `SIDE-2.7.0-Windows-x64.zip`: contiene un solo instalador ejecutable. Aunque el nombre del ZIP dice 2.7.0, el archivo interno se llama `SIDE-Setup-2.6.1.exe`; no contiene el código fuente.
- Dentro del ZIP 2.7.2 se encontró `docs/archived-workflows/side-2-6-1-build.yml`. Ese flujo incluye un paquete fuente 2.6.1 codificado en Base64, útil para confirmar la arquitectura estable anterior al grupo de cambios 2.7.x.

## Decisión de reconstrucción

Se tomó la arquitectura de aplicación estable 2.6.1 como referencia y se integró el código fuente y los módulos funcionales posteriores de 2.7.2. No se reemplazó el producto por un prototipo nuevo ni se descartaron los módulos empresariales existentes.

## Cambios realizados

- Se aplanó el proyecto: `package.json`, `package-lock.json`, `index.html`, `src/`, `desktop/`, `assets/`, `public/` y `supabase/` quedan en una sola raíz.
- Se conservó la conexión al proyecto Supabase existente y la clave publicable configurada.
- Se conservaron los cuatro archivos de migración en su orden cronológico, sin ejecutarlos.
- Se conservaron los componentes de licencias, tokens, canje, Centro de Super Admin, departamentos, finanzas, presupuestos, planes, decisiones, importación Excel y políticas.
- Se añadió la acción para copiar el mensaje de entrega manual de token desde el panel Super Admin, además de copiar el código.
- Se centralizaron los nombres de los apartados en `SECTION_LABELS`, para que el menú y el encabezado de cada pantalla usen la misma etiqueta.
- Se cambió el menú a un drawer montado en `document.body`. Esto evita que el panel quede recortado por el contenedor principal y permite que el fondo y los elementos del menú reciban los toques en pantallas táctiles.
- Se añadió una pantalla de recuperación de errores de React para que un fallo de renderizado no deje la interfaz vacía.
- Se corrigió el enlace **Reintentar SIDE** de Electron. Antes recargaba la propia página de error; ahora apunta al archivo local `dist/index.html` o a la dirección de desarrollo.
- Se retiraron los verificadores estáticos históricos, el paso `npm audit`, las copias SQL redundantes, los flujos de trabajo archivados y archivos auxiliares de versiones anteriores.
- Se dejó un solo workflow de Windows, directo y sin escritura al repositorio: instalar dependencias, compilar, empaquetar y publicar el EXE como artefacto.
- Se unificaron las etiquetas visuales para no mezclar referencias de versiones anteriores en los encabezados principales.

## Qué no se eliminó

Se conservan los mecanismos funcionales necesarios: autenticación, RLS, roles, permisos, restricciones de RPC y registros de actividad usados por el producto. La retirada de auditoría se refiere al proceso técnico de auditoría/verificación de la compilación, no a desactivar la protección de datos ni a borrar historial funcional de plataforma.

## Validaciones realizadas en esta reconstrucción

- Se inspeccionó la estructura de ambos ZIP y se extrajo el paquete 2.6.1 incluido en el workflow archivado.
- Se compararon los archivos fuente 2.6.1 y 2.7.2.
- Se verificaron los nombres y el orden de las cuatro migraciones incluidas.
- Se comprobó que las referencias de los componentes conservados apunten al proyecto integrado.
- Se revisó la configuración pública de Supabase y que el cliente no use una clave `service_role`.
- Se preparó un workflow simple para Windows x64.
- Se comprobó sintácticamente el archivo principal de Electron y se revisó el código nuevo del menú y del límite de errores.

## Pruebas pendientes

- No se pudo completar `npm ci` en este entorno: el registro de npm respondió con `EAI_AGAIN` al resolver `registry.npmjs.org`. Por esa razón no se declara terminado `tsc -b`, `vite build` ni el empaquetado Electron.
- No se ejecutó el nuevo instalador en Windows.
- No se iniciaron sesiones reales ni se probaron permisos en el proyecto Supabase del usuario.
- No se generó, confirmó y canjeó un token real entre dos cuentas de prueba.
- No se aplicó ninguna migración ni se modificó información remota.

## Resultado

Se entrega una base fuente unificada con el flujo de compilación simplificado y las funciones de 2.7.2 preservadas. Es una reconstrucción del proyecto, no una certificación de que el instalador ya fue compilado y probado en Windows. El siguiente paso correcto es ejecutar el workflow o compilar en el equipo Windows y hacer una prueba controlada con el Supabase actual, sin reiniciar la base de datos.
