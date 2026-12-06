// What this device is known by, so a ban from ReTidl also keeps the device out (server/guard.js):
// - a random device id, kept in localStorage and IndexedDB (clearing one brings it back from the other)
// - a fingerprint: a hash of how this browser draws and what it reports (screen, language, time zone, graphics).
//   It is not unique (phones of the same model look alike), so the server only uses it as a hint.
// Both leave the device only as part of signing in and connecting, and the server keeps them as keyed hashes.
const KEY = 'accord.did';
const ok = (v) => typeof v === 'string' && /^[a-f0-9]{32}$/.test(v);
const fresh = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

let id = null;
try { id = localStorage.getItem(KEY); } catch {}
if (!ok(id)) id = null;

function idb(mode, value) {
  return new Promise((resolve) => {
    try {
      const open = indexedDB.open('untidl', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('kv');
      open.onerror = () => resolve(null);
      open.onsuccess = () => {
        try {
          const tx = open.result.transaction('kv', mode);
          const st = tx.objectStore('kv');
          const r = mode === 'readonly' ? st.get('did') : st.put(value, 'did');
          r.onsuccess = () => resolve(mode === 'readonly' ? r.result : value);
          r.onerror = () => resolve(null);
        } catch { resolve(null); }
      };
    } catch { resolve(null); }
  });
}
/** ready before the first request: the id from IndexedDB if localStorage lost it */
export const deviceReady = (async () => {
  const saved = await idb('readonly');
  if (!id && ok(saved)) id = saved;
  if (!id) id = fresh();
  try { localStorage.setItem(KEY, id); } catch {}
  if (saved !== id) idb('readwrite', id);
  return id;
})();
export const deviceId = () => id;

// ---- fingerprint
async function sha(text) {
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 40);
  } catch { return null; }
}
function canvasPart() {
  try {
    const c = document.createElement('canvas');
    c.width = 240; c.height = 60;
    const g = c.getContext('2d');
    g.textBaseline = 'top';
    g.font = '16px Arial';
    g.fillStyle = '#f60'; g.fillRect(100, 1, 62, 20);
    g.fillStyle = '#069'; g.fillText('ReTidl çğüşıö 😀', 2, 15);
    g.fillStyle = 'rgba(102, 204, 0, 0.7)'; g.fillText('ReTidl çğüşıö 😀', 4, 17);
    return c.toDataURL();
  } catch { return ''; }
}
function glPart() {
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? `${gl.getParameter(ext.UNMASKED_VENDOR_WEBGL)}|${gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)}` : '';
  } catch { return ''; }
}
let fp = null;
export const fingerprintReady = (async () => {
  const n = navigator;
  const parts = [n.userAgent, n.language, (n.languages || []).join(','), n.platform, n.hardwareConcurrency, n.deviceMemory, n.maxTouchPoints,
    screen.width, screen.height, screen.colorDepth, window.devicePixelRatio, Intl.DateTimeFormat().resolvedOptions().timeZone, glPart(), canvasPart()];
  fp = await sha(parts.join('~'));
  return fp;
})();
export const fingerprint = () => fp;
