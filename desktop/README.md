# SIDE para Windows

Electron abre la interfaz web compilada desde `dist/`. La identidad se gestiona con Supabase Auth y los datos centrales permanecen en Supabase PostgreSQL protegidos por RLS.

El protocolo `side://auth/callback` permite completar la confirmación de correo y la recuperación de contraseña desde la aplicación instalada.

Desde la raíz del proyecto, en Windows 10/11 x64:

```powershell
npm ci --no-audit --no-fund
npm run build
npm run desktop:build
```

El instalador se guarda en `release/SIDE-Setup-2.8.0.exe`.
