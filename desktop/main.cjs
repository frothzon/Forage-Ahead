const { app, BrowserWindow, net, protocol } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.join(__dirname, 'game');
const origin = 'forage://islands';
app.setName('Forage Ahead');
if (process.platform === 'linux') {
  app.setDesktopName('forage-ahead.desktop');
  app.commandLine.appendSwitch('class', 'forage-ahead');
}
protocol.registerSchemesAsPrivileged([{
  scheme: 'forage',
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true },
}]);

async function serveAsset(request) {
  const url = new URL(request.url);
  if (url.hostname !== 'islands') return new Response(null, {status: 404});
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); }
  catch { return new Response(null, {status: 400}); }
  const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
  if (!file.startsWith(root + path.sep)) return new Response(null, {status: 404});
  return net.fetch(pathToFileURL(file).href, { headers: request.headers });
}

app.whenReady().then(async () => {
  protocol.handle('forage', serveAsset);
  const win = new BrowserWindow({
    width: 1280, height: 760, minWidth: 720, minHeight: 480,
    title: 'Forage Ahead', icon: path.join(root, 'favicon.png'), backgroundColor: '#142d2d',
    autoHideMenuBar: true, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  win.removeMenu();
  win.webContents.setWindowOpenHandler(() => ({action: 'deny'}));
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(origin + '/')) event.preventDefault();
  });
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11' && !input.isAutoRepeat) {
      event.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    }
  });
  await win.loadURL(origin + '/');
});
app.on('window-all-closed', () => app.quit());

