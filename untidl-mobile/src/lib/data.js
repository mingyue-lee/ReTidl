// The native screens' connection to ReTidl: the same Socket.IO connection and events as the web app
// (public/js/net.js, app.js), and the state they keep up to date. Screens read it with useS() and are drawn again
// when something changed (at most once a frame).
import { useSyncExternalStore } from 'react';
import { Alert } from './alert';
import { io } from 'socket.io-client';
import { AppState, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { SERVER, LANG } from './config';
const LANG_TR = LANG === 'tr';

export const S = {
  stale: new Set(), // (chats whose messages are from before the last connection: refreshed when opened)
  token: null,       // the session (the same one the web app inside the app uses)
  booted: false,     // the saved token was looked for
  ready: false,      // the first 'ready' came
  online: false,
  me: null, users: {}, rels: {}, channels: {}, servers: {}, serverOrder: [],
  calls: {},         // calls going on in DMs and groups: channelId -> { ringing: [userIds], startedBy, startedAt }
  bubbles: {},       // what people in my voice channel just said (voice bubbles): userId -> { text, at }
  voice: {},         // who is in which voice channel: userId -> { channelId, muted, deafened, video, screen }
  form: null,        // a bot's questions waiting to be answered (components/BotForm.js)
  previews: {},      // DM -> its last message, short
  unread: {},        // DM -> how many unread
  lastRead: {},      // channel -> the last message read here
  messages: {},      // channel -> messages, oldest first (once opened)
  hasMore: {},
  typing: {},        // channel -> { userId: until }
  reads: {},         // DM -> { userId: the newest message they have seen } (the ticks under my messages)
  pins: [],          // chats pinned to the top of Sohbetler (this phone)
  hidden: {},        // chats swiped away: chat -> its last message then (it comes back with a new one)
  notifUnread: 0,
  call: null,        // the web app's call: { title, muted } (calls run in the web app)
  callShown: false,  // a call rings or goes on, and is on screen (components/CallScreen.js, or the web app for video)
  ring: null,        // a call ringing for me: { channelId, by }
  outgoing: null,    // the chat I just called, until the web app says the call is on
  viewing: null,     // the chat open right now
  page: null,        // a web app screen shown over the native ones: { to, arg } (lib/nav.js openPage)
  // how the app looks (Sen → App look; the web app's Settings too):
  //   'native'   these screens
  //   'web'      the whole app is the web page, made for phones (its tab bar, …)
  //   'browser'  the whole app is the web page as a phone's browser shows it
  uiMode: 'native',
};
export const UI_MODES = ['native', 'web', 'browser'];
/** Phone web: no new features, and it ends on this day (then the app is Native for everyone) */
export const PHONE_WEB_END = Date.UTC(2027, 0, 1) - 3 * 3600e3; // (midnight in Türkiye)
export const phoneWebOpen = () => Date.now() < PHONE_WEB_END;

// ---------------------------------------------------------------- redrawing
const listeners = new Set();
let version = 0, pending = null, lastDraw = 0;
// (at most about 10 redraws a second: every presence, typing or voice update from the server redrew every screen
// that reads S, the hidden tabs too, up to 60 times a second, which made busy accounts lag)
const GAP = 100;
export function changed() {
  if (pending) return;
  const wait = Math.max(0, GAP - (Date.now() - lastDraw));
  const draw = () => requestAnimationFrame(() => { pending = null; lastDraw = Date.now(); version++; listeners.forEach((l) => l()); });
  pending = wait ? setTimeout(draw, wait) : (draw(), true);
}
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
export function useS() {
  useSyncExternalStore(subscribe, () => version);
  return S;
}
/** only what `pick` returns (a string, number or true/false): the screen is drawn again only when that changes, not on
 * every update of anything (presence, typing… up to 10 a second), which made always-open screens like Clips lag */
export function useSel(pick) {
  return useSyncExternalStore(subscribe, () => pick(S));
}
// how long the app took to connect and to get its first data (sent once with the first clips: perf:report)
export const PERF = { start: Date.now(), connect: 0, ready: 0, sent: false };

// ---------------------------------------------------------------- the connection
let sock = null;
const handlers = new Map(); // extra listeners screens add (event -> Set)
export function onEvent(ev, fn) {
  if (!handlers.has(ev)) handlers.set(ev, new Set());
  handlers.get(ev).add(fn);
  return () => handlers.get(ev).delete(fn);
}
const fire = (ev, d) => handlers.get(ev)?.forEach((f) => f(d));
/** an event for the screens' listeners (onEvent) from inside the app (a read was posted…) */
export const fireEvent = (ev, d) => fire(ev, d);

// (something costs more Dalga than you have: the Dalga screen opens, to get more; at most once every few seconds)
let dalgaAt = 0;
function noDalga() {
  if (Date.now() - dalgaAt < 4000) return;
  dalgaAt = Date.now();
  import('expo-router').then(({ router }) => router.push('/dalga')).catch(() => {});
}
// A restart without a gap (the server's scripts/run.js): the server says 'server:moving', stops answering and then
// closes the connection; the app reconnects to the new server. Meanwhile what is sent waits (and what the old one got
// but never answered goes again), then goes to the new server: nothing fails, nothing shows.
let moving = 0;
let bgWatch = null; // (Android: back from the background, a fresh connection)
const inflight = new Set(), held = [];
function send(x) {
  inflight.add(x);
  sock.timeout(20000).emit(x.ev, x.data, (err, res) => {
    if (x.done) return;
    if (err && moving) return; // (the old server won't answer: sent again to the new one)
    x.done = true;
    inflight.delete(x);
    if (res?.error === 'You do not have enough Dalga.') noDalga();
    x.resolve(err ? { error: 'The request timed out.' } : res || {});
  });
}
function serverMoving() {
  moving = Date.now();
  for (const x of inflight) { inflight.delete(x); held.push(x); }
  setTimeout(() => { if (moving && Date.now() - moving >= 89e3) { moving = 0; for (const x of held.splice(0)) if (!x.done) { x.done = true; x.resolve({ error: 'Not connected to the server.' }); } } }, 90e3);
}
function serverBack() {
  if (!moving) return;
  moving = 0;
  for (const x of held.splice(0)) if (!x.done) send(x);
}
export function req(ev, data = {}) {
  return new Promise((resolve) => {
    const x = { ev, data, resolve };
    if (moving) return void held.push(x);
    if (!sock?.connected) return resolve({ error: 'Not connected to the server.' });
    send(x);
  });
}

// ---- what the app had when it was last open (lib: expo-file-system), drawn at once at the next start while the
// server's fresh data comes (S.warm). Not unread counts (those come fresh). Gone at logout.
let FS = null;
try { FS = require('expo-file-system'); } catch { /* (an older build without it: no quick start) */ }
const snapFile = () => { try { return FS?.File && FS.Paths ? new FS.File(FS.Paths.document, 'untidl-start.json') : null; } catch { return null; } };
let snapTimer = null;
function saveSnap() {
  clearTimeout(snapTimer);
  snapTimer = setTimeout(() => {
    try {
      const f = snapFile();
      if (!f || !S.token || !S.me) return;
      const msgs = {};
      for (const c of sortedDMs().slice(0, 10)) { const l = S.messages[c.id]; if (l?.length) msgs[c.id] = l.filter((m) => !m.pending && !m.failed).slice(-40); }
      f.writeSync(JSON.stringify({ v: 1, me: { ...S.me, notices: [] }, users: S.users, rels: S.rels, channels: S.channels, previews: S.previews, reads: S.reads, msgs, servers: (S.serverOrder || []).map((id) => S.servers[id]).filter(Boolean) }));
    } catch { /* next time */ }
  }, 3000);
}
function loadSnap() {
  try {
    const f = snapFile();
    if (!f?.exists) return false;
    const d = JSON.parse(f.textSync());
    if (d?.v !== 1 || !d.me) return false;
    Object.assign(S, { me: d.me, users: d.users || {}, rels: d.rels || {}, channels: d.channels || {}, previews: d.previews || {}, reads: d.reads || {} });
    S.servers = Object.fromEntries((d.servers || []).map((x) => [x.id, x]));
    S.serverOrder = (d.servers || []).map((x) => x.id);
    // (the last messages of the top chats, shown at once and refreshed when the connection is ready)
    if (d.msgs) { S.messages = d.msgs; for (const id of Object.keys(d.msgs)) S.stale.add(id); }
    return true;
  } catch { return false; }
}
const dropSnap = () => { try { const f = snapFile(); if (f?.exists) f.delete(); } catch { /* fine */ } };

export async function boot() {
  try { S.token = await SecureStore.getItemAsync('untidl.token'); } catch { S.token = null; }
  // Native, unless someone chose Phone web (Menu → App look): remembered until it ends on 1 January 2027 (PHONE_WEB_END),
  // then Native for everyone. (Full web isn't offered any more: Native or Phone web.)
  S.uiMode = 'native';
  try { const ui = await SecureStore.getItemAsync('untidl.ui'); if (ui === 'web' && phoneWebOpen()) S.uiMode = 'web'; else if (ui) SecureStore.deleteItemAsync('untidl.ui').catch(() => {}); } catch { /* native */ }
  try { S.serverBubbles = (await SecureStore.getItemAsync('untidl.bubbles')) === '1'; } catch { /* native */ }
  try { S.nonUnified = (await SecureStore.getItemAsync('untidl.nonunified')) === '1'; } catch { /* native */ }
  try { S.pins = JSON.parse((await SecureStore.getItemAsync('untidl.pins')) || '[]'); S.hidden = JSON.parse((await SecureStore.getItemAsync('untidl.hidden')) || '{}'); } catch { /* none yet */ }
  if (!S.token && typeof localStorage !== 'undefined') S.token = localStorage.getItem('untidl.token'); // (the web preview, for trying screens out)
  if (S.token && S.uiMode === 'native' && loadSnap()) S.warm = true;
  S.booted = true;
  if (S.token) connect();
  changed();
}

/** the web app logged in (or switched account): the native screens use the same session */
export async function setToken(token) {
  if (!token || token === S.token) return;
  S.token = token;
  try { await SecureStore.setItemAsync('untidl.token', token); } catch { /* kept for this run only */ }
  connect();
  changed();
}

/** how the app looks (UI_MODES; remembered) */
export function setUiMode(mode) {
  S.uiMode = UI_MODES.includes(mode) && !(mode !== 'native' && !phoneWebOpen()) ? mode : 'native'; // (after 1 January 2027: Native only)
  S.callShown = false;
  S.page = null;
  // (Phone web is remembered for the next start, until it ends; Native is the default and needs nothing kept)
  if (S.uiMode === 'web' && phoneWebOpen()) SecureStore.setItemAsync('untidl.ui', 'web').catch(() => {});
  else SecureStore.deleteItemAsync('untidl.ui').catch(() => {});
  changed();
}

export async function logout() {
  sock?.disconnect();
  sock = null;
  Object.assign(S, { token: null, ready: false, me: null, users: {}, rels: {}, channels: {}, servers: {}, previews: {}, unread: {}, messages: {}, hasMore: {}, call: null, callShown: false });
  S.stale.clear();
  try { await SecureStore.deleteItemAsync('untidl.token'); } catch { /* nothing saved */ }
  dropSnap();
  changed();
}

const previewOf = (m) => {
  const k = m.voice ? 'voice' : m.video ? 'video' : m.attachments?.length ? 'img' : m.gif ? 'gif' : m.sticker ? 'sticker' : m.poll ? 'poll' : m.gift ? 'gift' : m.type !== 'default' ? m.type : null;
  return { id: m.id, a: m.authorId, ts: m.ts, t: (m.content || '').slice(0, 120), ...(k ? { k } : {}) };
};
export const isDM = (c) => c && (c.type === 'dm' || c.type === 'group');

function connect() {
  sock?.disconnect();
  // (tries again quickly after a server restart: every half second at first, then at most every 3 seconds)
  const s = (sock = io(SERVER, { auth: { token: S.token }, transports: ['websocket'], reconnectionDelay: 500, reconnectionDelayMax: 3000 }));
  s.on('connect', () => { if (!PERF.connect) PERF.connect = Date.now(); S.online = true; changed(); serverBack(); fire('connect'); });
  // Android: a connection the phone dropped in the background without saying so (the app would still think it's
  // connected; messages then don't come and don't load until it times out). Back after 15 s or more: a fresh one,
  // and the server sends everything again (ready).
  // (OFF: every phone reconnecting when it came back flooded the server with full reloads; socket.io notices a dead
  // connection by itself)
  if (false && Platform.OS === 'android' && !bgWatch) { // eslint-disable-line no-constant-condition
    let away = 0;
    bgWatch = AppState.addEventListener('change', (st) => {
      if (st !== 'active') { away = away || Date.now(); return; }
      const long = away && Date.now() - away > 60e3; // (a minute: shorter made too many reconnections at once)
      away = 0;
      if (long && sock && !moving) { sock.disconnect(); sock.connect(); }
    });
  }
  // (moving to the new server: offline only for a moment, nothing to show)
  s.on('disconnect', () => { if (moving) return; S.online = false; changed(); });
  s.on('server:moving', serverMoving);
  s.on('server:stayed', serverBack);
  s.on('connect_error', (err) => { if (err.message === 'unauthorized' || err.message === 'banned') { fire('unauthorized'); logout(); } });
  s.on('session:revoked', () => { fire('unauthorized'); logout(); });

  s.on('ready', (d) => {
    if (!PERF.ready) PERF.ready = Date.now();
    S.christmas = !!d.christmas; // (Christmas mode: public/js/xmas.js)
    Object.assign(S, { ready: true, me: d.me, users: d.users, rels: d.relationships, channels: d.channels, previews: d.previews || {}, reads: d.reads || {}, officialStickers: d.officialStickers || [], voice: d.voice || {}, calls: Object.fromEntries((d.calls || []).map((c) => [c.channelId, c])) });
    S.servers = Object.fromEntries(d.servers.map((x) => [x.id, x]));
    S.serverOrder = d.servers.map((x) => x.id);
    for (const [cid, n] of Object.entries(d.unread || {})) if (!S.unread[cid]) S.unread[cid] = n;
    // server channels: what came before this start counts as read (the dot is for what comes while the app is open)
    for (const c of Object.values(S.channels)) if (!isDM(c) && !(c.id in S.lastRead)) S.lastRead[c.id] = c.lastMessageId;
    // (what was missed while away: chats keep what they had and get refreshed when opened, not emptied; the top
    // chats are fetched right away, so they open with everything)
    for (const id of Object.keys(S.messages)) S.stale.add(id);
    changed();
    fire('ready', d);
    // (one after another, a little apart: not six requests at once from every phone that connects)
    // (no fetching ahead: every connecting phone asking for several chats at once added to the server's load)
    setTimeout(saveSnap, 6000);
    saveSnap();
  });
  s.on('me', (u) => { const was = S.me?.adminTestPending; S.me = u; changed(); if (u?.adminTestPending && !was) fire('adminTest'); });
  s.on('season', (x) => { S.christmas = !!x?.christmas; changed(); });
  s.on('gift:gone', (d) => fire('gift:gone', d.code));
  s.on('notice', (n) => { if (S.me) { S.me = { ...S.me, notices: [...(S.me.notices || []).filter((x) => x.id !== n.id), n] }; changed(); } });
  s.on('user', (u) => { S.users[u.id] = u; changed(); });
  s.on('relationship', ({ userId, type, user }) => { if (user) S.users[userId] = user; if (type) S.rels[userId] = type; else delete S.rels[userId]; if (type === 'blocked') for (const [id, list] of Object.entries(S.messages)) if (S.channels[id]?.type !== 'dm') S.messages[id] = list.filter((m) => m.authorId !== userId); changed(); });
  s.on('channel', ({ channel, users }) => {
    users?.forEach((u) => u && (S.users[u.id] = u));
    S.channels[channel.id] = { ...S.channels[channel.id], ...channel };
    changed();
  });
  s.on('channel:delete', ({ id }) => { delete S.channels[id]; delete S.messages[id]; changed(); });
  s.on('server', ({ server, channels, users }) => {
    if (!S.servers[server.id]) S.serverOrder.push(server.id);
    S.servers[server.id] = server;
    channels?.forEach((c) => (S.channels[c.id] = c));
    users?.forEach((u) => u && (S.users[u.id] = u));
    changed();
  });
  s.on('server:delete', ({ id }) => { delete S.servers[id]; S.serverOrder = S.serverOrder.filter((x) => x !== id); changed(); });
  s.on('notif:unread', (d) => { S.notifUnread = d.unread || 0; changed(); });
  // FriendTidl: a match (components/FtMatch.js shows it), someone swiped right on you (their card comes up second)
  s.on('ft:match', (d) => fire('ft:match', d));
  s.on('ft:new', (d) => fire('ft:new', d));
  s.on('ft:liked', (d) => { if (S.ftMine) { S.ftMine = { ...S.ftMine, waiting: (S.ftMine.waiting || 0) + 1 }; changed(); } fire('ft:liked', d); });
  s.on('ft:me', (d) => { S.ftMine = d; changed(); });
  s.on('ft:reward', (d) => { if (S.ftMine?.reward) S.ftMine = { ...S.ftMine, reward: { ...S.ftMine.reward, got: true } }; changed(); fire('ft:reward', d); });
  s.on('reads:reply', (d) => fire('reads:reply', d)); // (UnReads: a new reply in the thread that is open)
  // lives (server/lives.js): for the live screen and the LIVE tab (app/live.js, app/lives.js)
  for (const ev of ['lives:count', 'lives:open', 'live:reward', 'live:viewers', 'live:chat', 'live:likes', 'live:gift', 'live:song', 'live:pubs', 'live:guests', 'live:requests', 'live:invited', 'live:declined', 'live:ended', 'live:signal', 'art:order']) s.on(ev, (d) => fire(ev, d));
  // a new notification (a like, a follow…): the count, and a banner from the top (components/NotifBanner.js)
  s.on('notif', (d) => { if (typeof d?.unread === 'number') { S.notifUnread = d.unread; changed(); } if (d?.item) fire('notif', d.item); });
  s.on('voice', ({ userId, channelId, state }) => {
    if (state) S.voice[userId] = state;
    else if (S.voice[userId]?.channelId === channelId) delete S.voice[userId];
    changed();
    fire('voice', { userId, channelId, state });
  });
  // calls made by the app itself (lib/call.js): their set-up messages, being moved to another device, sound panel sounds
  for (const ev of ['rtc:signal', 'voice:kicked', 'sound:play']) s.on(ev, (d) => fire(ev, d));
  s.on('call', (c) => { if (c.by?.id && !S.users[c.by.id]) S.users[c.by.id] = c.by; if (c.active) S.calls[c.channelId] = c; else delete S.calls[c.channelId]; changed(); });
  s.on('voice:bubble', (b) => { S.bubbles[b.userId] = { text: b.text, at: Date.now() }; changed(); setTimeout(changed, 6200); });
  // a bot asks some questions first (a ticket's reason…): answered in the app (components/BotForm.js), not on another device
  s.on('bot:form', (f) => { S.form = f; changed(); });

  s.on('message', (m) => {
    const c = S.channels[m.channelId];
    if (!c) return;
    // a bot opened a channel for me (a ticket): the app goes into it (WebHost listens)
    if (m.ephemeral && m.open) fire('openChannel', m.open);
    const list = S.messages[c.id];
    if (list) {
      const i = m.nonce ? list.findIndex((x) => x.pending && x.nonce === m.nonce) : -1;
      if (i >= 0) list[i] = m; else if (!list.some((x) => x.id === m.id)) list.push(m);
      S.messages[c.id] = [...list];
    }
    c.lastMessageId = m.id;
    if (isDM(c)) S.previews[c.id] = previewOf(m);
    if (S.typing[c.id]) delete S.typing[c.id][m.authorId];
    if (m.authorId !== S.me?.id && S.viewing !== c.id && isDM(c) && ['default', 'profile_like', 'story_mention', 'bio_mention'].includes(m.type)) S.unread[c.id] = (S.unread[c.id] || 0) + 1;
    changed();
    fire('message', m);
  });
  s.on('message:update', (m) => {
    const list = S.messages[m.channelId];
    if (list) S.messages[m.channelId] = list.map((x) => (x.id === m.id ? m : x));
    if (S.previews[m.channelId]?.id === m.id) S.previews[m.channelId] = previewOf(m);
    changed();
  });
  s.on('message:delete', (m) => {
    const list = S.messages[m.channelId];
    if (list) S.messages[m.channelId] = list.filter((x) => x.id !== m.id);
    if (S.previews[m.channelId]?.id === m.id) { const last = S.messages[m.channelId]?.at(-1); if (last) S.previews[m.channelId] = previewOf(last); else delete S.previews[m.channelId]; }
    changed();
  });
  s.on('read', ({ channelId, userId, messageId }) => { (S.reads[channelId] ||= {})[userId] = messageId; changed(); });
  s.on('typing', (d) => {
    if (!d?.channelId || d.userId === S.me?.id) return;
    const tp = (S.typing[d.channelId] ||= {});
    if (d.stop) delete tp[d.userId]; else tp[d.userId] = Date.now() + 8000;
    changed();
  });
}

// ---------------------------------------------------------------- what screens ask for
/** the web app comes to the front for a call (or goes back) */
export function showCall(on = true) { S.callShown = on; changed(); }

/**
 * Do Not Disturb on or off in one tap (the moon on Sohbetler, the switch in Menü): on remembers what the status was
 * (online, idle, invisible) and off goes back to it. No calls ring and no notifications come while it is on.
 */
let beforeDnd = 'online';
export async function setDnd(on) {
  if (!S.me) return;
  const was = S.me.status;
  if (on && was !== 'dnd') beforeDnd = was || 'online';
  const status = on ? 'dnd' : beforeDnd === 'dnd' ? 'online' : beforeDnd;
  S.me = { ...S.me, status };
  changed();
  const r = await req('user:update', { status });
  if (r?.error) { S.me = { ...S.me, status: was }; changed(); }
}

/** a call ringing for me right now (a DM or group I'm not in yet; never while Do Not Disturb) */
export function incomingCall() {
  if (!S.me || S.me.status === 'dnd') return null;
  return Object.values(S.calls).find((c) => c.ringing?.includes(S.me.id) && S.call?.channelId !== c.channelId && (S.channels[c.channelId] || c.by)) || null;
}

/** pulled down to refresh: everything is asked for again (a new connection sends 'ready' again), done once it came */
export function refreshAll() {
  return new Promise((resolve) => {
    if (!sock) return resolve();
    const off = onEvent('ready', () => { off(); clearTimeout(tm); resolve(); });
    const tm = setTimeout(() => { off(); resolve(); }, 8000);
    sock.disconnect();
    sock.connect();
  });
}
/** a relationship changed here before the server says so */
export function setRel(id, type) { if (type) S.rels[id] = type; else delete S.rels[id]; changed(); }
/** who is typing in a chat right now (names' ids) */
export function typingIn(cid) {
  const now = Date.now();
  return Object.entries(S.typing[cid] || {}).filter(([, until]) => until > now).map(([u]) => u);
}
export const user = (id) => S.users[id] || (S.me?.id === id ? S.me : null) || { id, username: '…' };
export const dmOther = (c) => user(c.recipients?.find((r) => r !== S.me?.id) || S.me?.id);

/** server channels drawn with bubbles, as groups (Menü's switch; remembered), or as Discord's rows */
export function setServerBubbles(on) {
  S.serverBubbles = !!on;
  SecureStore.setItemAsync('untidl.bubbles', on ? '1' : '0').catch(() => {});
  changed();
}

/** NonUnified UI (Menü's switch; remembered): each part of the app in the look of the app people know for it
 *  (chats like a phone's messages app…); off: ReTidl's own look everywhere */
/** turning NonUnified UI on asks first: it is not recommended (experimental, parts missing or working differently);
 *  turning it off doesn't ask */
export function askNonUnified(on) {
  if (!on) return setNonUnified(false);
  const tr = (en, trk) => (LANG_TR ? trk : en);
  Alert.alert(
    tr('NonUnified UI is not recommended', "NonUnified UI önerilmez"),
    tr('It is experimental. Each part of the app looks like a different app, so things are not where you know them, some features are missing or work differently, and it may have bugs. You can turn it off any time in Menu.',
      "Deneysel bir özellik. Uygulamanın her bölümü farklı bir uygulama gibi görünür; bu yüzden şeyler bildiğin yerde olmaz, bazı özellikler eksiktir ya da farklı çalışır ve hatalar olabilir. İstediğin zaman Menü'den kapatabilirsin."),
    [{ text: tr('Cancel', 'Vazgeç'), style: 'cancel', onPress: () => changed() }, { text: tr('Turn on anyway', 'Yine de aç'), style: 'destructive', onPress: () => setNonUnified(true) }],
  );
}

export function setNonUnified(on) {
  S.nonUnified = !!on;
  SecureStore.setItemAsync('untidl.nonunified', on ? '1' : '0').catch(() => {});
  changed();
}

export function sortedDMs() {
  const pin = (c) => (S.pins.includes(c.id) ? 1 : 0);
  return Object.values(S.channels)
    .filter((c) => isDM(c) && !(c.id in S.hidden && S.hidden[c.id] === (c.lastMessageId || null)) && !(c.type === 'dm' && !c.lastMessageId && c.openedBy !== S.me?.id)) // (an empty DM someone else opened: not until they write)
    .sort((a, b) => pin(b) - pin(a) || String(b.lastMessageId || b.id).localeCompare(String(a.lastMessageId || a.id)));
}

const keep = (k, v) => SecureStore.setItemAsync(k, JSON.stringify(v)).catch(() => {});
/** pin a chat to the top of Sohbetler, or unpin it */
export function togglePin(cid) {
  S.pins = S.pins.includes(cid) ? S.pins.filter((x) => x !== cid) : [cid, ...S.pins];
  keep('untidl.pins', S.pins);
  changed();
}
/** take a chat off the list until a new message comes in it */
export function hideChat(cid) {
  S.hidden = { ...S.hidden, [cid]: S.channels[cid]?.lastMessageId || null };
  S.pins = S.pins.filter((x) => x !== cid);
  keep('untidl.hidden', S.hidden);
  keep('untidl.pins', S.pins);
  delete S.unread[cid];
  changed();
}
/** my message's ticks: 'pending' (on its way), 'sent', or 'read' (everyone else in the chat has seen it) */
export function tick(c, m) {
  if (m.pending) return 'pending';
  const others = (c.recipients || []).filter((r) => r !== S.me?.id);
  const r = S.reads[c.id] || {};
  return others.length && others.every((u) => r[u] && r[u] >= m.id) ? 'read' : 'sent';
}

const fetching = new Set(); // (one load at a time: the list asks several times while it is scrolled, and the same page came twice)
export async function loadMessages(cid, older = false) {
  const list = S.messages[cid] || [];
  const before = older ? list.find((m) => !m.pending)?.id : undefined;
  if (older && (!before || S.hasMore[cid] === false)) return;
  const key = `${cid}:${older ? 'old' : 'new'}`;
  if (fetching.has(key)) return;
  fetching.add(key);
  const r = await req('messages:fetch', { channelId: cid, ...(before ? { before } : {}) }).finally(() => fetching.delete(key));
  if (r.error) return r;
  if (!older) S.stale.delete(cid);
  // (what is there now: messages may have come in during the wait)
  const now = S.messages[cid] || [];
  const have = new Set(now.map((m) => m.id));
  S.messages[cid] = older ? [...r.messages.filter((m) => !have.has(m.id)), ...now] : [...r.messages, ...now.filter((m) => m.pending)];
  S.hasMore[cid] = r.hasMore;
  changed();
  return r;
}

export function markRead(cid) {
  const c = S.channels[cid];
  if (!c) return;
  delete S.unread[cid];
  S.lastRead[cid] = c.lastMessageId;
  if (isDM(c) && c.lastMessageId) req('channel:read', { channelId: cid, messageId: c.lastMessageId });
  changed();
}

export async function sendMessage(cid, content, replyTo = null) {
  const nonce = Date.now().toString(36) + Math.random().toString(36).slice(2);
  const pendingMsg = { id: 'p' + nonce, nonce, pending: true, channelId: cid, authorId: S.me.id, content, ts: Date.now(), type: 'default', attachments: [], reactions: {}, replyTo };
  S.messages[cid] = [...(S.messages[cid] || []), pendingMsg];
  changed();
  const r = await req('message:send', { channelId: cid, content, nonce, ...(replyTo ? { replyTo } : {}) });
  if (r.error) {
    S.messages[cid] = (S.messages[cid] || []).map((m) => (m.nonce === nonce ? { ...m, failed: true } : m));
    changed();
  }
  return r;
}
