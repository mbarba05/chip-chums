/**
 * Chip Chums desktop app: a window around the same web client.
 *
 * The client is served from a private `app://` scheme instead of `file://`,
 * so it gets a normal origin. That way Web Workers (the offline server) and
 * localStorage (saves) work just like on the web.
 *
 * Security: the page gets no Node access (sandboxed, context isolation, no
 * preload), a strict Content-Security-Policy, and can't navigate away or open
 * new windows. Outside links open in the real browser.
 *
 * Updates: the game updates in place from GitHub Pages (see gameUpdater.ts); the
 * app around it, rarely, from GitHub Releases (see updater.ts).
 */
import { app, BrowserWindow, net, protocol, shell } from 'electron';
import { existsSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { clientDir, contentSecurityPolicy, safeAssetPath } from './paths.js';
import { startAutoUpdates } from './updater.js';
import { gameFolder, startGameUpdates } from './gameUpdater.js';

const SCHEME = 'app';
const HOST = 'chip-chums';
const START_URL = `${SCHEME}://${HOST}/index.html`;

protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

const MIME: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
};

function serveClient(rootOf: () => string): void {
  protocol.handle(SCHEME, async (request) => {
    const root = rootOf();
    const url = new URL(request.url);
    const relative = safeAssetPath(url.pathname);
    if (url.host !== HOST || relative === null) return new Response('Not found', { status: 404 });
    const file = normalize(join(root, relative));
    if (!file.startsWith(root + sep) || !existsSync(file)) {
      return new Response('Not found', { status: 404 });
    }
    const res = await net.fetch(pathToFileURL(file).toString());
    const headers = new Headers(res.headers);
    headers.set('Content-Type', MIME[extname(file)] ?? 'application/octet-stream');
    headers.set('Content-Security-Policy', contentSecurityPolicy);
    return new Response(res.body, { status: res.status, headers });
  });
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    title: 'Chip Chums',
    backgroundColor: '#2a1838',
    autoHideMenuBar: true,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  // Stay on the game: no navigating away, no pop-ups; real links go to the browser.
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(`${SCHEME}://${HOST}/`)) event.preventDefault();
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
  void win.loadURL(START_URL);
}

// One copy at a time: a second launch focuses the existing window.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  void app.whenReady().then(() => {
    const bundled = clientDir(app.isPackaged, process.resourcesPath, import.meta.dirname);
    let root = app.isPackaged ? gameFolder(bundled) : bundled;
    serveClient(() => root);
    createWindow();
    const win = () => BrowserWindow.getAllWindows()[0];
    startGameUpdates(
      () => root,
      (folder) => (root = folder),
      win,
    );
    startAutoUpdates(win);
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
