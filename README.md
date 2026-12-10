# SIDE 3.1.1

SIDE es una plataforma empresarial integral para Windows. Esta entrega conserva el código y los módulos de la fuente SIDE 3.0.0 compartida, e integra las mejoras de licencias empresariales 3.1.0 y la separación entre licencias de prueba y comerciales 3.1.1.

## Novedades 3.1.0 y 3.1.1

- Cuatro niveles empresariales: Pequeña, Mediana, Grande y Multinacional.
- Matriz de precios por tamaño empresarial y duración de contratación.
- Beneficios y límites informativos visibles en el Centro de Licencias.
- Modalidad separada: `trial` o `commercial`.
- Tamaño empresarial separado: `small`, `medium`, `large` o `multinational`.
- Estado de suscripción independiente: activa, programada, vencida, suspendida o cancelada.
- Emisión de licencias de prueba desde Super Admin, con posibilidad de probar un nivel o emitir una prueba general.
- Las dos solicitudes SIDE-GRANT identificadas para esta instancia se clasifican como pruebas generales sin cambiar sus importes, folios, estados, fechas ni tokens.

## Importante sobre límites

El límite de colaboradores por nivel se valida en Supabase. Los topes comerciales de departamentos, proyectos, sucursales y almacenamiento se muestran como capacidades propuestas; no todos tienen todavía una restricción de servidor. No se deben comunicar como bloqueos técnicos ya implementados.

## Configuración de Supabase

SIDE lee la configuración publicable desde `src/lib/supabase-config.json`:

- `url`: URL del proyecto Supabase.
- `publishableKey`: clave publicable (`sb_publishable_...`).
- `authRedirectUrl`: normalmente `side://auth/callback` para la aplicación Windows.

No colocar claves `service_role`, `sb_secret`, contraseñas ni secretos de Edge Functions en el cliente. Los secretos privados se configuran en Supabase, nunca en el código frontend.

## Base de datos

Las migraciones de 3.1.0 y 3.1.1 están en `supabase/migrations/` y se incluyen también los scripts de comprobación `SIDE_3_1_0_PRECHECK.sql`, `SIDE_3_1_0_VERIFY.sql`, `SIDE_3_1_1_PRECHECK.sql` y `SIDE_3_1_1_VERIFY.sql`.

**Para la instancia Supabase que ya actualizaste, no vuelvas a ejecutar las migraciones 3.1.0 ni 3.1.1.** Los scripts se conservan en el repositorio como historial y referencia. El workflow de GitHub no ejecuta SQL.

## Desarrollo y compilación local

Requiere Node.js 22:

```bash
npm ci
npm run dev
npm run build
npm run desktop:build
```

El instalador Windows se genera en `release/`.

## GitHub Actions y Releases

El flujo `.github/workflows/side-release.yml` se ejecuta manualmente desde Actions (`workflow_dispatch`). Compila SIDE en `windows-latest`, verifica el `.exe`, calcula SHA-256 y publica el instalador y un informe en una GitHub Release marcada como pre-lanzamiento.

Este flujo **no utiliza `actions/upload-artifact`**, por lo que no consume la cuota de artefactos de Actions. Las Releases sí están sujetas a las políticas y límites de almacenamiento de GitHub. Para publicar, el workflow requiere permiso `contents: write`.

La firma Authenticode es opcional. Sin un certificado configurado, se genera un instalador sin firma. Para firma, se pueden configurar los secretos `WIN_CSC_LINK` y `WIN_CSC_KEY_PASSWORD` o `CSC_LINK` y `CSC_KEY_PASSWORD`.

## Módulos base SIDE 3.0.0

La plataforma conserva los módulos incorporados en SIDE 3.0.0: seguridad empresarial, respaldos lógicos parciales, importación CSV/XLSX con vista previa y staging, portal externo, inventarios y movimientos, objetivos empresariales, configuración por organización y Centro de Salud de SIDE.
