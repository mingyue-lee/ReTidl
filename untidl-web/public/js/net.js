import { customTokens } from './markdown.js';
import { deviceReady, fingerprintReady, deviceId, fingerprint } from './device.js';
export let socket = null;

// (the device id and fingerprint go with every connection: a device banned from ReTidl stays out, see device.js)
const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } })();
const deviceInfo = () => Promise.all([deviceReady, fingerprintReady]).then(() => ({ device: deviceId(), fp: fingerprint(), tz }), () => ({ tz }));
export function connect(token) {
  // (tries again quickly after a server restart: every half second at first, then at most every 3 seconds)
  socket = window.io({ auth: (cb) => deviceInfo().then((d) => cb({ token, ...d })), transports: ['websocket', 'polling'], reconnectionDelay: 500, reconnectionDelayMax: 3000 });
  return socket;
}

// Texts in which :name: of a custom emoji becomes the emoji as it is sent (markdown.js customTokens).
const EMOJI_FIELDS = {
  'message:send': ['content'], 'message:edit': ['content'], 'user:update': ['about', 'customStatus'], 'story:reply': ['text'],
  'voice:bubble': ['text'], 'channel:update': ['topic'], 'server:update': ['description'], 'announcements:save': ['body'],
  'contests:save': ['description', 'rules'],
  'clips:comment': ['text'], 'clips:repost': ['text'], 'clips:photos:post': ['caption'], 'forum:post': ['content'], 'forum:reply': ['content'],
};

// A restart without a gap (scripts/run.js): the server says 'server:moving', stops answering, and a moment later
// closes the connection; the app reconnects to the new server. Meanwhile what is sent waits (and what the old server
// got but never answered is sent again), then goes to the new server: nothing fails and nothing reloads.
let moving = 0;
const pending = new Set(), held = [];
function send(x) {
  pending.add(x);
  socket.timeout(20000).emit(x.ev, x.data, (err, res) => {
    if (x.done) return;
    if (err && moving) return; // (the old server won't answer it: it is sent again to the new one)
    x.done = true;
    pending.delete(x);
    if (res?.error === 'You do not have enough Dalga.') setTimeout(() => window.dispatchEvent(new CustomEvent('accord:noDalga')), 0);
    x.resolve(err ? { error: 'The request timed out.' } : res || {});
  });
}
/** the server is handing over: hold everything until the new one is there */
export function serverMoving() {
  moving = Date.now();
  for (const x of pending) { pending.delete(x); held.push(x); }
  // (it never came back: what waited fails, as before)
  setTimeout(() => { if (moving && Date.now() - moving >= 89e3) { moving = 0; for (const x of held.splice(0)) if (!x.done) { x.done = true; x.resolve({ error: 'Not connected to the server.' }); } } }, 90e3);
}
/** connected again (to the new server): what waited goes now */
export function serverBack() {
  if (!moving) return;
  moving = 0;
  for (const x of held.splice(0)) if (!x.done) send(x);
}
export const isMoving = () => !!moving;

// End-to-end encryption (e2ee.js): DM messages are locked on the way out and opened on the way in, here, so the
// rest of the app only ever sees the text. (Set by e2ee.js once it has loaded.)
let hooks = {};
export function setCryptoHooks(h) { hooks = h; }
/** what came in with messages in it: opened first (live messages too: app.js) */
export const openIncoming = (x) => (hooks.in && x && typeof x === 'object' ? hooks.in(x).catch(() => {}) : Promise.resolve());

export function req(ev, data = {}) {
  for (const f of EMOJI_FIELDS[ev] || []) if (typeof data?.[f] === 'string' && data[f].includes(':')) data = { ...data, [f]: customTokens(data[f]) };
  if (hooks.out && (ev === 'message:send' || ev === 'message:edit')) return hooks.out(ev, data).then((d) => reqRaw(ev, d), () => reqRaw(ev, data));
  return reqRaw(ev, data);
}
function reqRaw(ev, data) {
  return new Promise((done) => {
    const resolve = (r) => (r && (r.message || r.messages || r.results) ? openIncoming(r).then(() => done(r)) : done(r));
    const x = { ev, data, resolve };
    if (moving) return void held.push(x);
    if (!socket || !socket.connected) return resolve({ error: 'Not connected to the server.' });
    send(x);
  });
}

export async function api(path, body) {
  try {
    const d = await deviceInfo();
    const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', ...(d.device ? { 'x-device': d.device } : {}), ...(d.fp ? { 'x-fp': d.fp } : {}), ...(d.tz ? { 'x-tz': d.tz } : {}) }, body: JSON.stringify(body) });
    return await r.json();
  } catch {
    return { error: 'Could not reach the server.' };
  }
}
