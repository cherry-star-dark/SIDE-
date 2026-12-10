# INFORME TÉCNICO — SIDE 2.9.1

## Alcance
Actualización visual y de navegación basada en SIDE 2.9.0. No se modifican operaciones de Supabase, solicitudes de licencias, precios ni flujos de tokens.

## Menú lateral
- `expanded`: barra lateral completa con nombres, apartado actual y controles de plegado/ocultamiento.
- `compact`: barra estrecha de iconos; cada botón conserva `aria-label` y `title` para mostrar el nombre con el puntero.
- `hidden`: la barra deja de ocupar una columna y el contenido utiliza todo el ancho; queda un botón flotante para reabrirla.
- La preferencia se guarda en `localStorage` con la clave `side.desktop-menu-mode`.
- En móvil se mantiene el drawer táctil existente.
- En Electron se aplican reglas específicas para ignorar el breakpoint reducido por el escalado de Windows.

## Identidad visual
- Se agrega `src/side-2-9-1.css` con tokens y reglas comunes para fondo, superficies, bordes, tipografía, formularios, tarjetas y navegación.
- Se incorpora breadcrumb dinámico con `SECTION_LABELS`.
- El distintivo de navegación integra un icono Sparkles de Lucide como marca de IA propia de SIDE. No es el logo oficial de OpenAI ni expresa una afiliación comercial.

## Archivos principales
- `src/modules/ModuleNavigation.tsx`
- `src/side-2-5.css` (se conserva como base de layout)
- `src/side-2-9-1.css` (nueva capa transversal)
- `src/main.tsx` (breadcrumb e import de la capa)
- `package.json` y `package-lock.json` (versión 2.9.1, dependencias sin cambios)
- `.github/workflows/side-windows.yml` (método de patch + build Windows conservado)

## Validaciones realizadas localmente
- Parseo JSON de package y lockfile.
- Coincidencia de versión 2.9.1 en package y lock.
- Verificación de imports relativos para los archivos modificados.
- Transpilación sintáctica TSX de `main.tsx` y `ModuleNavigation.tsx`.
- Parseo YAML del workflow.
- Integridad del ZIP.

## Pendiente
- `npm ci`, `npm run build` y `npm run desktop:build` en GitHub Actions.
- Prueba visual real del menú en el `.exe` de Windows y en teléfono.
