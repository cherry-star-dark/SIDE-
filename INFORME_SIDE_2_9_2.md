# Informe técnico — SIDE 2.9.2

## Problemas observados en la grabación

1. Al seleccionar el modo de menú oculto en Electron, el aside seguía visible por una regla anterior con `display:flex !important`. El contenedor quedaba a ancho cero, pero sus hijos desbordaban y dejaban una franja lateral encima del contenido.
2. El área principal no recuperaba de forma fiable el ancho completo cuando el menú se ocultaba.
3. La lista de navegación podía conservar un desplazamiento antiguo y dejar oculto el apartado activo.
4. El menú mostraba el nombre `Centro estratégico 2.9` y el encabezado del módulo mostraba `SIDE 2.9.0`, mezclando el número de versión de la aplicación con el nombre de la función.
5. La marca reducida del menú dibujaba una S con un destello encima, en vez de utilizar el logotipo gráfico de SIDE.
6. El pie de Contabilidad conservaba textos comerciales heredados que identificaban el producto como SIDE 2.7.

## Correcciones aplicadas

- Se agregó `src/side-2-9-2.css`, cargado al final de las capas visuales.
- Se corrigieron las reglas de especificidad para que el modo `hidden` retire el panel lateral del renderizado visual en Electron, sin dejar una columna o una franja superpuesta.
- Se estableció una cuadrícula coherente en los tres modos: expandido (columna completa), compacto (82 px con iconos) y oculto (contenido a todo el ancho).
- El botón para volver a mostrar el menú queda en una franja superior reservada y no cubre el contenido.
- La navegación ajusta solo su propio scroll para mantener visible el apartado activo.
- La marca reducida usa `assets/side-logo.png`, el mismo recurso de identidad de SIDE.
- Se eliminaron los números internos de versión de los nombres visibles del Centro estratégico y del texto de su encabezado.
- Se actualizaron los textos comerciales heredados de Contabilidad para referirse a SIDE sin un número de versión obsoleto.
- Se reforzó la consistencia visual de encabezados, tarjetas, tablas, controles y superficies con la paleta azul marino/cian.

## Elementos conservados

- No se modificó la lógica de licencias, pagos, precios, solicitudes, tokens ni canje.
- No se modificó la lógica de colaboración, calendario, notificaciones, documentos, tareas, dashboard ni autorizaciones.
- No se agregaron ni ejecutaron migraciones de Supabase.
- Se conserva la firma digital opcional y el proceso de generación de instaladores Windows.
- El workflow utiliza el mismo procedimiento de actualización por ZIP que funcionó en las compilaciones anteriores.

## Verificaciones realizadas

- `package.json` y `package-lock.json` indican 2.9.2.
- Análisis sintáctico TypeScript/TSX sin diagnósticos de parseo en los archivos TSX modificados.
- Imports relativos del código fuente: resueltos.
- Imports CSS relativos: resueltos.
- Reglas de los estados compact/hidden y la limpieza de rótulos visibles: comprobadas en el código.
- Workflow YAML: parseado correctamente.
- ZIP SOURCE PATCH: íntegro, 135 archivos.

## Pendiente de confirmar en GitHub y Windows

La instalación completa de dependencias en este entorno agotó el tiempo de conexión al registro npm. Por eso no se afirma que `npm run build` ya esté completado. GitHub Actions debe ejecutar `npm ci`, TypeScript, Vite y electron-builder. Después debe probarse en Windows que los tres modos del menú funcionen visualmente y que el contenido no quede tapado.
