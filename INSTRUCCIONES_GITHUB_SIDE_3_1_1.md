# SIDE 3.1.1 — Código completo y workflow de publicación

Este paquete se basa en el último archivo `S.I.D.E-main.zip` compartido y conserva los recursos históricos que incluía. Sobre esa base se integraron las modificaciones del código SIDE 3.1.0/3.1.1, sin eliminar los archivos históricos que solo estaban presentes en el último ZIP.

## Archivos entregados

- `SIDE_3_1_1_CODIGO_COMPLETO.zip`: proyecto fuente completo.
- `SIDE_3_1_1_GITHUB_RELEASE.yml`: workflow independiente para compilar y publicar el instalador en GitHub Releases.

El proyecto incluye además una copia del workflow en `.github/workflows/side-release.yml`.

## Crear el repositorio nuevo

1. Descarga y descomprime `SIDE_3_1_1_CODIGO_COMPLETO.zip` en tu computadora.
2. Abre la carpeta `SIDE_3_1_1_COMPLETO`.
3. Sube **el contenido de esa carpeta** a la raíz del repositorio nuevo (no subas una carpeta contenedora adicional).
4. Verifica que el archivo exista en `.github/workflows/side-release.yml`.
5. Confirma y sube los cambios a la rama principal.

## Ejecutar la compilación

1. Abre la pestaña **Actions** del repositorio.
2. Selecciona `SIDE 3.1.1 | compilar Windows y publicar Release`.
3. Pulsa **Run workflow** y selecciona la rama principal.
4. Espera a que termine el trabajo `build-windows`.
5. Abre **Releases** para descargar `SIDE-Setup-3.1.1.exe` y `SIDE-VERIFICACION-INSTALADOR.txt`.

El workflow no sube Actions Artifacts. Publica directamente la salida en una GitHub Release para evitar la cuota de almacenamiento de artefactos que causó el error anterior. Las Releases tienen sus propias políticas de almacenamiento; este cambio no equivale a almacenamiento ilimitado.

## Supabase

Como ya aplicaste las migraciones 3.1.0 y 3.1.1 en tu proyecto, **no las ejecutes otra vez**. El nuevo workflow compila el programa y no modifica la base de datos. Los SQL se mantienen en el código como historial, y los archivos `*_VERIFY.sql` son consultas de comprobación.

## Configuración y seguridad

- El código contiene `src/lib/supabase-config.json` con la URL y clave publicable del proyecto asociado al ZIP fuente. Verifica que sea el proyecto Supabase que deseas usar.
- No subas claves privadas `service_role`, `sb_secret`, contraseñas ni secretos de funciones.
- El instalador se firmará si configuras los secretos Authenticode que aparecen en el README. Sin certificado, se publicará sin firma.
- El workflow requiere permiso de repositorio `contents: write` para crear Releases. En Settings → Actions → General revisa que los workflows puedan tener permisos de escritura, si GitHub lo bloquea.

## Alcance y verificaciones

Se conservaron los archivos históricos del último ZIP y se incorporaron los cambios de fuente de licencias 3.1.0/3.1.1. La versión de `package.json` y `package-lock.json` es 3.1.1. La compilación completa del ejecutable debe confirmarse en GitHub Actions, usando el runner Windows.
