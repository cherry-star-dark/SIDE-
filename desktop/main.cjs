const { app, BrowserWindow, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('node:url');

let mainWindow = null;
let pendingAuthUrl = null;
app.setAppUserModelId('com.side.enterprise.desktop');

function getSideAuthUrl(args) {
  return (args || []).find((value) => typeof value === 'string' && value.startsWith('side://auth/callback')) || null;
}

function deliverAuthUrl(url) {
  if (!url) return;
  if (!mainWindow || mainWindow.isDestroyed()) { pendingAuthUrl = url; return; }
  const dispatch = () => {
    const payload = JSON.stringify(String(url));
    mainWindow.webContents.executeJavaScript(
      `window.dispatchEvent(new CustomEvent('side-auth-callback', { detail: ${payload} }));`
    ).catch((error) => log(`No se pudo entregar el enlace de autenticación: ${error.message}`));
  };
  if (mainWindow.webContents.isLoading()) mainWindow.webContents.once('did-finish-load', dispatch);
  else dispatch();
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) app.quit();
else {
  app.on('second-instance', (_event, commandLine) => {
    const authUrl = getSideAuthUrl(commandLine);
    if (authUrl) deliverAuthUrl(authUrl);
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  app.on('open-url', (event, url) => {
    event.preventDefault();
    if (String(url).startsWith('side://auth/callback')) deliverAuthUrl(url);
  });
}


function log(message) {
  try {
    const folder = path.join(app.getPath('userData'), 'logs');
    fs.mkdirSync(folder, { recursive: true });
    fs.appendFileSync(path.join(folder, 'side-desktop.log'), `[${new Date().toISOString()}] ${message}\n`, 'utf8');
  } catch (_) { /* Logging must never prevent startup. */ }
}

function getRetryUrl() {
  if (app.isPackaged) {
    const indexFile = path.join(__dirname, '..', 'dist', 'index.html');
    return pathToFileURL(indexFile).href;
  }
  return 'http://127.0.0.1:5173';
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[character]));
}

function recoveryHtml(message, retryUrl) {
  const safeMessage = escapeHtml(message || 'No se pudo cargar SIDE.');
  const safeRetryUrl = escapeHtml(retryUrl || getRetryUrl());
  const logLocation = escapeHtml(path.join(app.getPath('userData'), 'logs', 'side-desktop.log'));
  return `<!doctype html>
  <html lang="es">
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <title>Recuperación de SIDE</title>
      <style>
        *{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#eef3f8;color:#16304b;font:15px Segoe UI,Arial,sans-serif}
        main{width:min(100%,680px);padding:38px;border:1px solid #d6e1eb;border-radius:20px;background:#fff;box-shadow:0 24px 70px #0b29401c}
        .brand{display:flex;align-items:center;gap:12px;font-size:18px;font-weight:900;letter-spacing:3px}.mark{display:grid;place-items:center;width:40px;height:40px;border-radius:12px;background:linear-gradient(135deg,#087f9d,#20c5d9);color:#fff;font-size:21px}
        .kicker{margin:28px 0 7px;color:#087f9d;font-size:10px;font-weight:900;letter-spacing:2px}h1{margin:0 0 12px;font-size:30px;line-height:1.12}p{color:#63798e;line-height:1.7}.details{margin:20px 0;padding:14px;border:1px solid #e0e8ef;border-radius:10px;background:#f7fafc;color:#526b82;overflow-wrap:anywhere;font-size:12px}.actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:22px}a,button{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:11px 17px;border:0;border-radius:10px;background:#087f9d;color:#fff;text-decoration:none;font-weight:750;cursor:pointer}button.secondary{border:1px solid #d5e1ec;background:#f7fafc;color:#28435c}
      </style>
    </head>
    <body>
      <main>
        <div class="brand"><span class="mark">S</span><span>SIDE</span></div>
        <p class="kicker">RECUPERACIÓN DE LA APLICACIÓN</p>
        <h1>No se pudo abrir SIDE</h1>
        <p>La ventana no pudo cargar la interfaz. La información sincronizada en Supabase no se elimina por este error.</p>
        <div class="details"><b>Detalle técnico:</b><br>${safeMessage}<br><br><b>Registro local:</b><br>${logLocation}</div>
        <div class="actions"><a href="${safeRetryUrl}">Reintentar SIDE</a><button class="secondary" onclick="window.close()">Cerrar ventana</button></div>
      </main>
    </body>
  </html>`;
}

async function createWindow() {
  const iconPath = path.join(__dirname, '..', 'assets', 'icon.ico');
  mainWindow = new BrowserWindow({
    width: 1540,
    height: 980,
    minWidth: 1024,
    minHeight: 720,
    show: false,
    backgroundColor: '#f2f6fb',
    title: 'SIDE | Sistema Inteligente de Decisiones Empresariales',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: !app.isPackaged,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    if (level >= 2) log(`RENDERER: ${message} (${sourceId}:${line})`);
  });
  mainWindow.webContents.on('did-fail-load', (_event, code, description, validatedURL, isMainFrame) => {
    if (!isMainFrame || code === -3 || !mainWindow || mainWindow.isDestroyed()) return;
    log(`Fallo al cargar interfaz: ${description}; código=${code}; URL=${validatedURL}`);
    mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(recoveryHtml(`${description} (${code})`, getRetryUrl()))}`);
  });
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    log(`Renderer finalizó: ${JSON.stringify(details)}`);
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(recoveryHtml('El proceso visual de SIDE se cerró inesperadamente. Reintenta abrir la interfaz.', getRetryUrl()))}`);
  });
  mainWindow.on('closed', () => { mainWindow = null; });

  try {
    if (!app.isPackaged) await mainWindow.loadURL('http://127.0.0.1:5173');
    else {
      const indexFile = path.join(__dirname, '..', 'dist', 'index.html');
      if (!fs.existsSync(indexFile)) throw new Error(`No existe la interfaz compilada: ${indexFile}`);
      await mainWindow.loadFile(indexFile);
    }
    mainWindow.show();
    log('Interfaz SIDE cargada. Autenticación Supabase y persistencia central por organización.');
    const launchAuthUrl = pendingAuthUrl || getSideAuthUrl(process.argv);
    pendingAuthUrl = null;
    if (launchAuthUrl) deliverAuthUrl(launchAuthUrl);
  } catch (error) {
    log(`Error al cargar interfaz: ${error.stack || error.message}`);
    await mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(recoveryHtml(error.message, getRetryUrl()))}`);
    mainWindow.show();
  }
}

app.whenReady().then(async () => {
  app.setAsDefaultProtocolClient('side');
  await createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
