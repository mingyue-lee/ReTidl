// UnTidl desktop app: wraps the web client, adds a frameless window, tray,
// global hotkeys, a screen-share picker and a transparent always-on-top overlay.
const { app, BrowserWindow, ipcMain, globalShortcut, screen, Tray, Menu, nativeImage, session, desktopCapturer, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');

// keep the data folder from before the rename (saved server, login, settings)
app.setPath('userData', path.join(app.getPath('appData'), 'Accord'));
const CONFIG_FILE = path.join(app.getPath('userData'), 'config.json');
let config = {};
try { config = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')); } catch {}
const saveConfig = () => fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));

// The app always talks to untidl.com (ACCORD_SERVER overrides it for local development only).
const serverUrl = process.env.ACCORD_SERVER || 'https://untidl.com';
// getUserMedia needs a secure context; allow a plain-http UnTidl server (e.g. on your LAN).
if (serverUrl) {
  try { app.commandLine.appendSwitch('unsafely-treat-insecure-origin-as-secure', new URL(serverUrl).origin); } catch {}
}
app.commandLine.appendSwitch('disable-renderer-backgrounding');
// DevTools (Ctrl+Shift+I, F12) are off in the app; start it with UNTIDL_DEVTOOLS=1 to debug
const DEVTOOLS = process.env.UNTIDL_DEVTOOLS === '1';
// Windows shows notifications under the name/icon of the Start Menu shortcut that carries this id
// (registered in registerWindowsShortcut below); without it, toasts show the raw id.
const APP_ID = 'com.untidl.app';
app.setAppUserModelId(APP_ID);

if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
let overlay = null;
let tray = null;
let quitting = false;
let overlayData = null;
// Global shortcuts (configurable in Settings → Keybinds; the renderer sends accelerators).
let keybinds = Object.assign({ accept: 'F5', decline: 'F6', mute: 'Control+Shift+M', deafen: 'Control+Shift+D', bubble: 'Control+Shift+B' }, config.keybinds || {});
let registered = { accept: null, decline: null, mute: null, deafen: null, bubble: null };
function bindKey(id, accel, action) {
  if (registered[id]) { try { globalShortcut.unregister(registered[id]); } catch {} registered[id] = null; }
  if (!accel) return true;
  try {
    if (globalShortcut.register(accel, () => (typeof action === 'function' ? action() : sendAction(action)))) {
      registered[id] = accel;
      return true;
    }
    console.warn('[keybinds] could not register', accel, '(used by another app?)');
  } catch (e) {
    console.warn('[keybinds] invalid accelerator', accel, e.message);
  }
  return false;
}
// Can this accelerator be grabbed globally right now? (register + release)
function canRegister(accel) {
  if (!accel) return true;
  try {
    if (globalShortcut.isRegistered(accel)) return true;
    const ok = globalShortcut.register(accel, () => {});
    if (ok) globalShortcut.unregister(accel);
    return ok;
  } catch { return false; }
}
function applyPersistentKeys() {
  const failed = [];
  if (!bindKey('mute', keybinds.mute, 'toggle-mute')) failed.push('mute');
  if (!bindKey('deafen', keybinds.deafen, 'toggle-deafen')) failed.push('deafen');
  if (!bindKey('bubble', keybinds.bubble, openBubbleKey)) failed.push('bubble');
  return failed;
}
let ringing = false;

// ---------------------------------------------------------------- tiny PNG encoder for icons

const CRC = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf) {
  let c = -1;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function png(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel((x + 0.5) / size, (y + 0.5) / size);
      raw.set([r, g, b, a], y * (size * 4 + 1) + 1 + x * 4);
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
// UnTidl logo (same shape as public/favicon.svg): violet speech bubble with a face on a deep violet
// rounded tile. 4x4 supersampled so the edges are smooth.
function logoShape(x, y) {
  const tile = [18, 16, 28]; // #12101c deep violet
  const accent = [139, 92, 246]; // #8b5cf6 violet
  // rounded square, radius 14/48
  const r = 14 / 48;
  const qx = Math.max(Math.abs(x - 0.5) - (0.5 - r), 0), qy = Math.max(Math.abs(y - 0.5) - (0.5 - r), 0);
  if (Math.hypot(qx, qy) > r) return null;
  // the favicon's 24-unit glyph is placed at translate(9) scale(1.25) inside 48 units
  const u = (x * 48 - 9) / 1.25, v = (y * 48 - 9) / 1.25;
  const rr = (cx, cy, hw, hh, rad) => {
    const ax = Math.max(Math.abs(u - cx) - (hw - rad), 0), ay = Math.max(Math.abs(v - cy) - (hh - rad), 0);
    return Math.hypot(ax, ay) <= rad;
  };
  const body = rr(12, 11, 10, 7.5, 3); // x 2..22, y 3.5..18.5
  const tail = v >= 18 && v <= 22 && u >= 8 && u <= 12.8 - (v - 18) * 1.2;
  const eye = Math.hypot(u - 9, v - 11) < 1.7 || Math.hypot(u - 15, v - 11) < 1.7;
  const sd = Math.hypot(u - 12, v - 10.6);
  const smile = v > 13 && sd > 3.9 && sd < 5.2 && Math.abs(u - 12) < 3.6;
  return (body || tail) && !eye && !smile ? accent : tile;
}
function logoPixel(x, y, size = 256) {
  const n = 4, step = 1 / size / n;
  let r = 0, g = 0, b = 0, a = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const c = logoShape(x - 0.5 / size + (i + 0.5) * step, y - 0.5 / size + (j + 0.5) * step);
    if (c) { r += c[0]; g += c[1]; b += c[2]; a++; }
  }
  return a ? [Math.round(r / a), Math.round(g / a), Math.round(b / a), Math.round((a / (n * n)) * 255)] : [0, 0, 0, 0];
}
const appIcon = nativeImage.createFromBuffer(png(256, (x, y) => logoPixel(x, y, 256)));
const trayIcon = nativeImage.createFromBuffer(png(32, (x, y) => logoPixel(x, y, 32)));
const badgeIcon = nativeImage.createFromBuffer(png(16, (x, y) => (Math.hypot(x - 0.5, y - 0.5) < 0.48 ? [242, 63, 67, 255] : [0, 0, 0, 0])));

// ---------------------------------------------------------------- main window

function createWindow() {
  win = new BrowserWindow({
    width: config.bounds?.width || 1280,
    height: config.bounds?.height || 800,
    x: config.bounds?.x,
    y: config.bounds?.y,
    minWidth: 940,
    minHeight: 500,
    // Native Windows caption buttons (min / max / close, snap layouts) drawn over our own title bar.
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: config.themeBg || '#0c0a14', symbolColor: config.themeSymbols || '#b4b9a9', height: 32 },
    backgroundColor: config.themeBg || '#0c0a14',
    icon: appIcon,
    show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, devTools: DEVTOOLS, additionalArguments: [`--untidl-version=${app.getVersion()}`] },
  });
  if (config.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  loadApp();

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (serverUrl && !url.startsWith(new URL(serverUrl).origin) && !url.startsWith('file:')) {
      e.preventDefault();
      shell.openExternal(url);
    }
  });
  // Recovery: the server may be restarting or the tunnel briefly down. Retry quietly (every 3s,
  // up to 10 times) before showing the Connect page, instead of leaving a blank window.
  let fails = 0;
  let retryTimer = null;
  const retry = () => { clearTimeout(retryTimer); retryTimer = setTimeout(loadApp, 3000); };
  const isServer = (url) => { try { return !!serverUrl && url.startsWith(new URL(serverUrl).origin); } catch { return false; } };
  win.webContents.on('did-fail-load', (_e, code, desc, url, isMain) => {
    if (!isMain || code === -3) return;
    if (++fails <= 10) return retry();
    fails = 0;
    win.loadFile(path.join(__dirname, 'offline.html'), { query: { error: desc, lang: config.lang || '' } }); // keeps retrying by itself
  });
  // Cloudflare answers 502/521/530 while the server is down: that's an error page, not a load failure
  win.webContents.on('did-navigate', (_e, url, httpCode) => {
    if (isServer(url) && httpCode >= 500) retry();
  });
  win.webContents.on('did-finish-load', () => {
    if (!isServer(win.webContents.getURL())) return;
    fails = 0;
    // watchdog: if the app still hasn't drawn anything after 20s, reload
    setTimeout(async () => {
      if (win.isDestroyed() || !isServer(win.webContents.getURL())) return;
      const drawn = await win.webContents.executeJavaScript(
        "!!(document.getElementById('root')?.childElementCount || document.getElementById('connecting'))", true).catch(() => true);
      if (!drawn) win.webContents.reload();
    }, 20000);
  });
  win.webContents.on('render-process-gone', (_e, d) => { if (d.reason !== 'clean-exit') retry(); });
  win.webContents.on('unresponsive', () => win.webContents.reload());
  win.on('close', (e) => {
    config.bounds = win.getNormalBounds();
    config.maximized = win.isMaximized();
    saveConfig();
    if (!quitting) {
      e.preventDefault();
      win.hide();
    }
  });
  win.on('focus', () => win.flashFrame(false));
}

function loadApp() {
  win.loadURL(new URL('/app', serverUrl).href); // "/" is the website's landing page
}

// ---------------------------------------------------------------- overlay

function ensureOverlay() {
  if (overlay && !overlay.isDestroyed()) return overlay;
  const b = screen.getPrimaryDisplay().bounds;
  overlay = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    transparent: true, frame: false, resizable: false, movable: false, focusable: false,
    skipTaskbar: true, alwaysOnTop: true, hasShadow: false, show: false, fullscreenable: false,
    webPreferences: { preload: path.join(__dirname, 'overlay-preload.js'), contextIsolation: true, devTools: DEVTOOLS },
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  // click-through, but still forward mouse moves so the call card can become clickable on hover
  overlay.setIgnoreMouseEvents(true, { forward: true });
  overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlay.loadFile(path.join(__dirname, 'overlay.html'));
  overlay.webContents.on('did-finish-load', () => pushOverlay());
  return overlay;
}

function pushOverlay() {
  const d = overlayData;
  const hasContent = (d && (d.call || (d.voice && d.enabled))) || Date.now() < bubbleUntil || composing;
  if (!hasContent) {
    if (overlay && !overlay.isDestroyed()) overlay.hide();
  } else {
    const o = ensureOverlay();
    if (d) o.webContents.send('overlay:data', d);
    if (!o.isVisible()) o.showInactive();
    o.setAlwaysOnTop(true, 'screen-saver');
  }
  // F5 / F6 are only grabbed globally while a call is ringing
  const want = !!d?.call && !d.preview;
  if (want && !ringing) {
    bindKey('accept', keybinds.accept, 'accept');
    bindKey('decline', keybinds.decline, 'decline');
    ringing = true;
  } else if (!want && ringing) {
    bindKey('accept', '', 'accept');
    bindKey('decline', '', 'decline');
    ringing = false;
  }
}

function sendAction(a) {
  win?.webContents.send('native:action', a);
}

// ---------------------------------------------------------------- IPC

ipcMain.on('win:min', () => win?.minimize());
ipcMain.on('win:max', () => (win?.isMaximized() ? win.unmaximize() : win?.maximize()));
ipcMain.on('win:close', () => win?.close());
ipcMain.on('app:focus', () => { win?.show(); win?.focus(); });
ipcMain.on('app:flash', () => { if (win && !win.isFocused()) win.flashFrame(true); });
ipcMain.on('app:badge', (_e, n) => {
  win?.setOverlayIcon(n > 0 ? badgeIcon : null, n > 0 ? `${n} unread` : '');
  if (process.platform !== 'win32') app.setBadgeCount(n);
  tray?.setToolTip(n > 0 ? `UnTidl — ${n} unread` : 'UnTidl');
});
// (UnReads open: its icon in the taskbar / dock and the tray; null: UnTidl's own again)
ipcMain.on('app:icon', (_e, url) => {
  let img = null;
  if (typeof url === 'string' && url.startsWith('data:image/png;base64,') && url.length < 600e3) {
    img = nativeImage.createFromDataURL(url);
    if (img.isEmpty()) img = null;
  }
  win?.setIcon(img || appIcon);
  if (process.platform === 'darwin') app.dock?.setIcon(img || appIcon);
  tray?.setImage(img ? img.resize({ width: 32, height: 32 }) : trayIcon);
  tray?.setToolTip(img ? 'UnReads' : 'UnTidl');
});
ipcMain.on('app:keybinds', (_e, binds) => {
  keybinds = { accept: binds.accept || '', decline: binds.decline || '', mute: binds.mute || '', deafen: binds.deafen || '', bubble: binds.bubble || '' };
  if (Object.keys(binds).length) { config.keybinds = keybinds; saveConfig(); }
  const failed = applyPersistentKeys();
  for (const id of ['accept', 'decline']) {
    const ok = ringing ? bindKey(id, keybinds[id], id) : canRegister(keybinds[id]);
    if (!ok) failed.push(id);
  }
  win?.webContents.send('native:keybinds-failed', failed); // tell Settings which shortcuts another app holds
});
// Overlay call card: become clickable while hovered, forward button clicks to the app.
ipcMain.on('overlay:interactive', (_e, on) => {
  if (overlay && !overlay.isDestroyed()) overlay.setIgnoreMouseEvents(!on, { forward: true });
});
ipcMain.on('overlay:click', (_e, a) => {
  if (a === 'accept' || a === 'decline') sendAction(a);
  if (a === 'accept') { win?.show(); }
});
// Title bar buttons + window background follow the app theme (Settings → Developer).
ipcMain.on('app:theme', (_e, c) => {
  const hex = (v) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : null);
  const bg = hex(c?.background), fg = hex(c?.symbols);
  if (!bg || !fg || (bg === config.themeBg && fg === config.themeSymbols)) return;
  config.themeBg = bg;
  config.themeSymbols = fg;
  saveConfig();
  try { win?.setTitleBarOverlay({ color: bg, symbolColor: fg, height: 32 }); } catch {}
  win?.setBackgroundColor(bg);
});
ipcMain.on('app:lang', (_e, lang) => {
  config.lang = lang === 'tr' ? 'tr' : 'en';
  saveConfig();
  buildTrayMenu();
});
// The "say something in voice" keybind: in UnTidl itself it opens the app's own little box; anywhere else (a game,
// another program) a box to type in appears in the overlay, on top of everything. Enter sends, Esc or a click
// elsewhere closes it, and the keyboard goes back to what you were doing.
let composing = false;
function openBubbleKey() {
  if (win && win.isVisible() && !win.isMinimized() && win.isFocused()) return sendAction('open-bubble');
  if (!overlayData?.voice) return; // (not in a voice channel)
  const o = ensureOverlay();
  composing = true;
  const open = () => { if (!o.isDestroyed()) o.webContents.send('overlay:compose', { open: true, placeholder: overlayData?.text?.bubble || 'Say something… (disappears in a few seconds)' }); };
  if (o.webContents.isLoading()) o.webContents.once('did-finish-load', open);
  else open();
  o.setFocusable(true);
  o.setIgnoreMouseEvents(false);
  o.show();
  o.setAlwaysOnTop(true, 'screen-saver');
  o.focus();
}
function closeCompose() {
  if (!composing) return;
  composing = false;
  if (overlay && !overlay.isDestroyed()) {
    overlay.webContents.send('overlay:compose', { open: false });
    overlay.setIgnoreMouseEvents(true, { forward: true });
    overlay.blur();
    overlay.setFocusable(false);
  }
  pushOverlay();
}
ipcMain.on('overlay:compose-done', (_e, text) => {
  if (typeof text === 'string' && text.trim()) sendAction({ type: 'bubble', text: text.slice(0, 400) });
  closeCompose();
});

// Voice chat bubbles: when UnTidl is not the window in front (you are in a game, another program, or it is minimized),
// they show in a corner of the screen on top of everything, then fade away on their own.
let bubbleUntil = 0, bubbleTimer = null;
ipcMain.on('overlay:bubble', (_e, b) => {
  if (!b || typeof b.text !== 'string') return;
  if (win && win.isVisible() && !win.isMinimized() && win.isFocused()) return; // (in front: the app shows it itself)
  bubbleUntil = Date.now() + 7000;
  const o = ensureOverlay();
  const send = () => { if (!o.isDestroyed()) o.webContents.send('overlay:bubble', b); };
  if (o.webContents.isLoading()) o.webContents.once('did-finish-load', send);
  else send();
  if (!o.isVisible()) o.showInactive();
  o.setAlwaysOnTop(true, 'screen-saver');
  clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(pushOverlay, 7200); // (hidden again afterwards if nothing else is on it)
});
ipcMain.on('overlay:data', (_e, d) => {
  overlayData = d;
  pushOverlay();
});
ipcMain.on('app:retry', () => loadApp());

// ---------------------------------------------------------------- "currently playing"
// The app looks at the names of running programs to notice a game. The list never leaves this computer:
// the page matches it against known games and only tells the server the game's name (public/js/activity.js).
const { execFile } = require('child_process');
ipcMain.handle('apps:running', () => new Promise((resolve) => {
  if (process.platform !== 'win32') return resolve([]);
  execFile('tasklist', ['/FO', 'CSV', '/NH'], { windowsHide: true, maxBuffer: 4 * 1024 * 1024, timeout: 8000 }, (err, out) => {
    if (err) return resolve([]);
    const names = new Set();
    for (const line of String(out).split(/\r?\n/)) {
      const m = /^"([^"]+\.exe)"/i.exec(line);
      if (m) names.add(m[1].toLowerCase());
    }
    resolve([...names]);
  });
}));
// for "Add the game I'm running": programs that have a window, with the window's title
ipcMain.handle('apps:windows', () => new Promise((resolve) => {
  if (process.platform !== 'win32') return resolve([]);
  const ps = "Get-Process | Where-Object { $_.MainWindowTitle } | ForEach-Object { $_.ProcessName + '|' + $_.MainWindowTitle }";
  execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8; ' + ps], { windowsHide: true, maxBuffer: 1024 * 1024, timeout: 15000, encoding: 'utf8' }, (err, out) => {
    if (err) return resolve([]);
    const seen = new Set();
    const list = [];
    for (const line of String(out).split(/\r?\n/)) {
      const i = line.indexOf('|');
      if (i < 1) continue;
      const exe = line.slice(0, i).trim().toLowerCase() + '.exe';
      if (seen.has(exe)) continue;
      seen.add(exe);
      list.push({ exe, title: line.slice(i + 1).trim().slice(0, 80) });
    }
    resolve(list);
  });
}));

let pickId = 0;
const pickers = new Map();
ipcMain.on('screen:picked', (_e, { id, sourceId, audio }) => {
  const p = pickers.get(id);
  pickers.delete(id);
  p?.({ sourceId, audio: !!audio });
});

function buildTrayMenu() {
  if (!tray) return;
  const tr = config.lang === 'tr';
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: tr ? "UnTidl'ı Aç" : 'Open UnTidl', click: () => { win.show(); win.focus(); } },
    { type: 'separator' },
    { label: tr ? 'Sustur' : 'Mute', click: () => sendAction('toggle-mute') },
    { label: tr ? 'Sağırlaştır' : 'Deafen', click: () => sendAction('toggle-deafen') },
    { type: 'separator' },
    { label: tr ? "UnTidl'dan Çık" : 'Quit UnTidl', click: () => { quitting = true; app.quit(); } },
  ]));
}

// ---------------------------------------------------------------- lifecycle

// A Start Menu shortcut with our app id makes Windows show "UnTidl" and the logo on notifications.
function icoFile() {
  // .ico with PNG images inside (supported since Windows Vista)
  const imgs = [16, 32, 48, 256].map((n) => [n, png(n, (x, y) => logoPixel(x, y, n))]);
  const head = Buffer.alloc(6 + 16 * imgs.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(imgs.length, 4);
  let offset = head.length;
  imgs.forEach(([n, buf], i) => {
    const e = 6 + 16 * i;
    head[e] = n % 256; head[e + 1] = n % 256;
    head.writeUInt16LE(1, e + 4);
    head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(buf.length, e + 8);
    head.writeUInt32LE(offset, e + 12);
    offset += buf.length;
  });
  const file = path.join(app.getPath('userData'), 'untidl.ico');
  fs.writeFileSync(file, Buffer.concat([head, ...imgs.map(([, b]) => b)]));
  return file;
}
function registerWindowsShortcut() {
  // the installed app gets its shortcut (with this id) from the installer
  if (process.platform !== 'win32' || app.isPackaged) return;
  try {
    const lnk = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'UnTidl.lnk');
    shell.writeShortcutLink(lnk, fs.existsSync(lnk) ? 'replace' : 'create', {
      target: process.execPath,
      args: app.isPackaged ? '' : `"${app.getAppPath()}"`,
      cwd: app.isPackaged ? path.dirname(process.execPath) : app.getAppPath(),
      description: 'UnTidl',
      icon: icoFile(),
      iconIndex: 0,
      appUserModelId: APP_ID,
    });
  } catch (e) { console.error('[shortcut]', e); }
}

app.whenReady().then(() => {
  registerWindowsShortcut();
  const allowed = new Set(['media', 'notifications', 'clipboard-sanitized-write', 'clipboard-read', 'display-capture', 'fullscreen', 'mediaKeySystem']);
  session.defaultSession.setPermissionRequestHandler((_wc, perm, cb) => cb(allowed.has(perm)));
  session.defaultSession.setPermissionCheckHandler((_wc, perm) => allowed.has(perm));

  // Screen share: let the renderer show a Discord-style picker.
  session.defaultSession.setDisplayMediaRequestHandler(async (_req, callback) => {
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 180 }, fetchWindowIcons: true });
      const id = ++pickId;
      const chosen = await new Promise((resolve) => {
        pickers.set(id, resolve);
        win.webContents.send('screen:pick', {
          id,
          sources: sources.map((s) => ({ id: s.id, name: s.name, thumb: s.thumbnail.toDataURL(), icon: s.appIcon?.toDataURL() || null, screen: s.id.startsWith('screen') })),
        });
      });
      const src = sources.find((s) => s.id === chosen.sourceId);
      // audio: the computer's sound (Windows loopback). The page removes the call itself with echo cancellation.
      if (src) callback(chosen.audio && process.platform === 'win32' ? { video: src, audio: 'loopback' } : { video: src });
      else callback({});
    } catch (e) {
      console.error(e);
      callback({});
    }
  });

  createWindow();

  tray = new Tray(trayIcon);
  tray.setToolTip('UnTidl');
  buildTrayMenu();
  tray.on('click', () => { win.show(); win.focus(); });

  applyPersistentKeys();

  screen.on('display-metrics-changed', () => {
    if (overlay && !overlay.isDestroyed()) overlay.setBounds(screen.getPrimaryDisplay().bounds);
  });
});

app.on('second-instance', () => {
  if (win) { win.show(); win.focus(); }
});
app.on('before-quit', () => { quitting = true; });
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
