const { contextBridge, ipcRenderer } = require('electron');

const actionListeners = new Set();
ipcRenderer.on('native:action', (_e, a) => actionListeners.forEach((fn) => fn(a)));

contextBridge.exposeInMainWorld('accordNative', {
  isElectron: true,
  appVersion: (process.argv.find((a) => a.startsWith('--untidl-version=')) || '').split('=')[1] || '', // the desktop app's own version
  nativeControls: true, // window buttons are drawn by the OS (titleBarOverlay)
  platform: process.platform,
  minimize: () => ipcRenderer.send('win:min'),
  maximize: () => ipcRenderer.send('win:max'),
  close: () => ipcRenderer.send('win:close'),
  focus: () => ipcRenderer.send('app:focus'),
  flash: () => ipcRenderer.send('app:flash'),
  setBadge: (n) => ipcRenderer.send('app:badge', n),
  // another icon in the taskbar / dock and the tray while an app inside ReTidl is open (UnReads); null: ReTidl's again
  setAppIcon: (pngDataUrl) => ipcRenderer.send('app:icon', pngDataUrl || null),
  setOverlay: (data) => ipcRenderer.send('overlay:data', data),
  overlayBubble: (b) => ipcRenderer.send('overlay:bubble', b), // a voice chat bubble, shown on top of other apps when ReTidl is not in front
  setKeybinds: (binds) => ipcRenderer.send('app:keybinds', binds),
  setLang: (lang) => ipcRenderer.send('app:lang', lang),
  setThemeColors: (c) => ipcRenderer.send('app:theme', c),
  onKeybindsFailed: (fn) => { ipcRenderer.on('native:keybinds-failed', (_e, ids) => fn(ids)); },
  onAction: (fn) => { actionListeners.add(fn); },
  onOverlayAction: (fn) => { actionListeners.add(fn); },
  retry: () => ipcRenderer.send('app:retry'),
  screenAudio: true, // the picker can ask for the computer's sound too
  // "currently playing": names of running programs (stay on this computer; see public/js/activity.js)
  gameDetect: true,
  runningApps: () => ipcRenderer.invoke('apps:running'),
  windowApps: () => ipcRenderer.invoke('apps:windows'),
  onPickScreen: (fn) => {
    ipcRenderer.on('screen:pick', async (_e, req) => {
      const r = await fn(req.sources);
      const sourceId = r && typeof r === 'object' ? r.sourceId : r;
      ipcRenderer.send('screen:picked', { id: req.id, sourceId: sourceId || null, audio: !!(r && r.audio) });
    });
  },
});
