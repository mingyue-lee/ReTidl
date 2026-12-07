// End-to-end encryption for DMs and group DMs (the server's side: server/e2ee.js).
// Each account has one key pair (ECDH P-256). The public key is on its profile; the private key stays on its devices
// (IndexedDB, as a key the page can use but never read out) and, locked with the account's chat PIN, on the server so
// a new device can get it back (PBKDF2-SHA-256, 600 000 rounds → AES-GCM). The PIN never leaves the device.
// A message: its text locked with a fresh random key (AES-GCM), and that key locked for each person in the chat
// with a key only the two of them can work out (ECDH → HKDF → AES-GCM). The server stores and passes on only that.
// It all happens in net.js: what goes out to message:send / message:edit in a DM is encrypted when everyone in it has
// a key, and what comes in (answers and live messages) is decrypted before the rest of the app sees it.
import { S } from './state.js';
import { req, setCryptoHooks } from './net.js';
import { esc, toast } from './util.js';
import { icon } from './icons.js';
import { t } from './i18n.js';
import { modal, confirmModal } from './ui.js';

const enc = new TextEncoder(), dec = new TextDecoder();
const subtle = crypto.subtle;
const ITER = 600000;
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
const EC = { name: 'ECDH', namedCurve: 'P-256' };

// ---------------------------------------------------------------- the key on this device (IndexedDB)
const DB = 'accord-e2ee';
function db() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('keys');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idb(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const tx = d.transaction('keys', mode);
    const r = fn(tx.objectStore('keys'));
    tx.oncomplete = () => res(r?.result);
    tx.onerror = () => rej(tx.error);
  });
}
const loadLocal = (uid) => idb('readonly', (s) => s.get(uid)).catch(() => null);
const saveLocal = (uid, v) => idb('readwrite', (s) => s.put(v, uid));
const dropLocal = (uid) => idb('readwrite', (s) => s.delete(uid)).catch(() => {});

// ---------------------------------------------------------------- state
// S.e2ee = { state: 'none' | 'locked' | 'ready', pub }   (none: never set up; locked: set up, not on this device yet)
let priv = null; // this account's private key (not extractable)
const peerKeys = new Map(); // public key (b64) -> its shared AES key with ours
const pubKeys = new Map(); // public key (b64) -> CryptoKey

export async function initE2ee() {
  setCryptoHooks({ out: outgoing, in: incoming });
  await refreshState();
  reopenAll(); // (what came in while the key was being loaded)
}
/** where this account is (called again when the account changes: app.js 'me') */
export async function refreshState() {
  const me = S.me;
  if (!me) return;
  const pub = me.e2ee || null;
  if (!pub) { priv = null; S.e2ee = { state: 'none' }; return; }
  if (priv && S.e2ee?.pub === pub) { S.e2ee = { state: 'ready', pub }; return; }
  const local = await loadLocal(me.id);
  if (local?.pub === pub && local.key) { priv = local.key; peerKeys.clear(); S.e2ee = { state: 'ready', pub }; return; }
  priv = null;
  S.e2ee = { state: 'locked', pub };
}
export const ready = () => S.e2ee?.state === 'ready' && !!priv;

async function pubKey(b) {
  if (!pubKeys.has(b)) pubKeys.set(b, await subtle.importKey('raw', unb64(b), EC, false, []));
  return pubKeys.get(b);
}
/** the AES key only we and the owner of `theirPub` can make */
async function sharedWith(theirPub) {
  if (peerKeys.has(theirPub)) return peerKeys.get(theirPub);
  const bits = await subtle.deriveBits({ name: 'ECDH', public: await pubKey(theirPub) }, priv, 256);
  const hk = await subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  const key = await subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: enc.encode('retidl-e2ee-v1') }, hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  peerKeys.set(theirPub, key);
  return key;
}

// ---------------------------------------------------------------- messages
/** who is in a chat, and whether every one of them can get encrypted messages */
export function chatKeys(c) {
  if (!c || !(c.type === 'dm' || c.type === 'group')) return null;
  const ids = c.recipients || [];
  const others = ids.filter((id) => id !== S.me.id).map((id) => S.users[id]).filter(Boolean);
  const missing = others.filter((u) => !u.e2ee);
  return { ids, others, missing, all: ready() && !missing.length };
}
async function encryptFor(c, text) {
  const ck = rand(32), iv = rand(12);
  const key = await subtle.importKey('raw', ck, 'AES-GCM', false, ['encrypt']);
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text));
  const keys = {};
  for (const id of c.recipients) {
    const pub = id === S.me.id ? S.e2ee.pub : S.users[id]?.e2ee;
    if (!pub) continue;
    const kiv = rand(12);
    keys[id] = { iv: b64(kiv), k: b64(await subtle.encrypt({ name: 'AES-GCM', iv: kiv }, await sharedWith(pub), ck)) };
  }
  return { v: 1, from: S.e2ee.pub, iv: b64(iv), ct: b64(ct), keys };
}
/** a message as it came: its text unlocked (m.content), or why it can't be (m.e2eLocked) */
async function decryptMessage(m) {
  const e = m?.e2e;
  if (!e || m.e2eOk) return;
  m.content = '';
  if (!ready()) { m.e2eLocked = S.e2ee?.state === 'locked' ? 'pin' : 'nokey'; return; }
  try {
    const mine = e.keys?.[S.me.id];
    const from = e.from || S.users[m.authorId]?.e2ee;
    if (!mine || !from) throw new Error('no key');
    const sk = await sharedWith(from);
    const ck = await subtle.decrypt({ name: 'AES-GCM', iv: unb64(mine.iv) }, sk, unb64(mine.k));
    const key = await subtle.importKey('raw', ck, 'AES-GCM', false, ['decrypt']);
    m.content = dec.decode(await subtle.decrypt({ name: 'AES-GCM', iv: unb64(e.iv) }, key, unb64(e.ct)));
    m.e2eOk = true;
    reportKeys.set(m.id, b64(ck)); // (only this message's key: handed over if it is reported, report.js)
    delete m.e2eLocked;
  } catch { m.e2eLocked = 'old'; } // (sent to a key this account had before, or broken)
}
const reportKeys = new Map(); // message id -> its own key
/** reporting encrypted messages: their keys, so ReTidl's team can read exactly those (server/e2ee.js openReported) */
export const keysForReport = (ids) => Object.fromEntries(ids.filter((id) => reportKeys.has(id)).map((id) => [id, reportKeys.get(id)]));

// net.js: everything with messages in it is unlocked on the way in, in order
async function incoming(x) {
  if (!x || typeof x !== 'object') return;
  const list = [x.message, ...(Array.isArray(x.messages) ? x.messages : []), ...(Array.isArray(x.results) ? x.results : []), ...(x.e2e ? [x] : [])];
  for (const m of list) if (m?.e2e) await decryptMessage(m);
}
// net.js: a DM's text is locked on the way out, when everyone in it has a key. The first DM written without a key on
// this device asks for one (once per visit: the PIN to make, or to type)
let asked = false;
async function outgoing(ev, data) {
  if ((ev !== 'message:send' && ev !== 'message:edit') || !data?.content || typeof data.content !== 'string') return data;
  const c = S.channels[data.channelId];
  if (!chatKeys(c)) return data;
  if (!ready() && !asked && ev === 'message:send') {
    asked = true;
    if (S.e2ee?.state === 'none') await setupPin(); else if (S.e2ee?.state === 'locked') await unlock();
  }
  const k = chatKeys(c);
  if (!k?.all) return data;
  const e2e = await encryptFor(c, data.content);
  return { ...data, content: '', e2e };
}
/** messages that couldn't be opened before (the PIN was just typed): opened now */
async function reopenAll() {
  for (const list of Object.values(S.messages || {})) for (const m of list || []) if (m.e2e && !m.e2eOk) await decryptMessage(m);
  import('./app.js').then((a) => a.refresh?.());
}

// ---------------------------------------------------------------- the chat PIN
const pinField = (name, label) => `<label class="field-label">${esc(t(label))}</label><input class="input e2-pin" name="${name}" type="password" inputmode="numeric" autocomplete="off" minlength="6" maxlength="32" required>`;
async function wrapKey(pin, salt) {
  const base = await subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function lockWithPin(pkcs8, pin) {
  const salt = rand(16), iv = rand(12);
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv }, await wrapKey(pin, salt), pkcs8);
  return { salt: b64(salt), iv: b64(iv), ct: b64(ct), iter: ITER };
}
/** the private key from the PIN-locked backup: { jwk } (or throws on a wrong PIN) */
async function openBackup(pin) {
  const bk = S.me.e2eeBackup;
  if (!bk) throw new Error('none');
  const base = await subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey']);
  const wk = await subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(bk.salt), iterations: bk.iter || ITER }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  return subtle.decrypt({ name: 'AES-GCM', iv: unb64(bk.iv) }, wk, unb64(bk.ct)); // pkcs8
}
async function keep(pkcs8, pub) {
  const key = await subtle.importKey('pkcs8', pkcs8, EC, false, ['deriveBits']);
  await saveLocal(S.me.id, { pub, key });
  priv = key;
  peerKeys.clear();
  S.e2ee = { state: 'ready', pub };
}
const nope = (api, msg) => { api.error(msg); return false; }; // (an answer that keeps the window open)
const checkPin = (f) => {
  const a = f.pin.value;
  if (a.length < 6) return t('Your PIN needs at least 6 characters.');
  if (f.pin2 && a !== f.pin2.value) return t("The PINs don't match.");
  return null;
};

/** make the account's key and chat PIN (also used to start over after a forgotten PIN: reset) */
export function setupPin({ reset = false } = {}) {
  return new Promise((done) => {
    let ok = false;
    modal({
      title: t(reset ? 'Make a new chat PIN' : 'Create your chat PIN'),
      body: `<div class="e2-intro">${icon('lock', 28)}<p>${esc(t(reset
        ? 'This makes a new key for your account. Encrypted messages sent before can no longer be opened.'
        : 'Your DMs and group DMs will be end-to-end encrypted: only the people in the chat can read them, not even ReTidl. The PIN opens them on your other devices.'))}</p></div>
        ${pinField('pin', 'Chat PIN (at least 6 digits or letters)')}${pinField('pin2', 'Type it again')}
        <p class="field-hint">${esc(t("ReTidl can't see or recover your PIN. If you forget it you can make a new one, but older encrypted messages will be lost."))}</p>`,
      submit: t(reset ? 'Make new key' : 'Turn on encryption'),
      danger: reset,
      onSubmit: async (f, api) => {
        const err = checkPin(f);
        if (err) return nope(api, err);
        api.error(t('Making your key…'));
        try {
          const pair = await subtle.generateKey(EC, true, ['deriveBits']);
          const pub = b64(await subtle.exportKey('raw', pair.publicKey));
          const pkcs8 = await subtle.exportKey('pkcs8', pair.privateKey);
          const backup = await lockWithPin(pkcs8, f.pin.value);
          const r = await req('e2ee:setup', { pub, backup, reset });
          if (r.error) return nope(api, t(r.error));
          S.me.e2ee = pub; S.me.e2eeBackup = backup;
          await keep(pkcs8, pub);
          ok = true;
          api.close();
          toast(t('End-to-end encryption is on.'));
          reopenAll();
        } catch { return nope(api, t('Something went wrong. Try again.')); }
      },
      onClose: () => done(ok),
    });
  });
}

let wrong = 0, waitUntil = 0;
/** a new device: the key back from the server with the PIN */
export function unlock() {
  return new Promise((done) => {
    let ok = false;
    modal({
      title: t('Enter your chat PIN'),
      body: `<div class="e2-intro">${icon('lock', 28)}<p>${esc(t('Your messages are end-to-end encrypted. Type your chat PIN to open them on this device.'))}</p></div>
        ${pinField('pin', 'Chat PIN')}
        <button type="button" class="btn-link e2-forgot">${esc(t('Forgot your PIN?'))}</button>`,
      submit: t('Unlock'),
      onOpen: (form, api) => form.querySelector('.e2-forgot').addEventListener('click', async () => {
        api.close();
        if (await confirmModal({ title: t('Forgot your PIN?'), body: esc(t('You can make a new key and PIN. Encrypted messages sent before can no longer be opened, on any device.')), submit: t('Make a new key'), danger: true })) done(await setupPin({ reset: true }));
      }),
      onSubmit: async (f, api) => {
        if (Date.now() < waitUntil) return nope(api, t('Too many tries. Wait {s} seconds.', { s: Math.ceil((waitUntil - Date.now()) / 1000) }));
        api.error(t('Checking…'));
        try {
          const pkcs8 = await openBackup(f.pin.value);
          await keep(pkcs8, S.me.e2ee);
          wrong = 0;
          ok = true;
          api.close();
          toast(t('Unlocked. Your messages are open on this device.'));
          reopenAll();
        } catch {
          wrong++;
          if (wrong >= 5) { waitUntil = Date.now() + 30e3 * (wrong - 4); }
          return nope(api, t('That PIN is not right.'));
        }
      },
      onClose: () => done(ok),
    });
  });
}

/** a new PIN for the same key (the old PIN first) */
export function changePin() {
  modal({
    title: t('Change chat PIN'),
    body: `${pinField('old', 'Current PIN')}${pinField('pin', 'New PIN')}${pinField('pin2', 'Type the new PIN again')}`,
    submit: t('Change PIN'),
    onSubmit: async (f, api) => {
      const err = checkPin(f);
      if (err) return nope(api, err);
      api.error(t('Checking…'));
      let pkcs8;
      try { pkcs8 = await openBackup(f.old.value); } catch { return nope(api, t('That PIN is not right.')); }
      const backup = await lockWithPin(pkcs8, f.pin.value);
      const r = await req('e2ee:pin', { backup });
      if (r.error) return nope(api, t(r.error));
      S.me.e2eeBackup = backup;
      api.close();
      toast(t('Your chat PIN was changed.'));
    },
  });
}

/** forget the key on this device (it stays on the account; the PIN opens it again) */
export async function lockThisDevice() {
  await dropLocal(S.me.id);
  priv = null;
  peerKeys.clear();
  S.e2ee = { state: S.me.e2ee ? 'locked' : 'none', pub: S.me.e2ee };
}

/** a short code both people can compare to be sure no one is in between (Settings, a DM's lock) */
export async function safetyCode(pubA, pubB) {
  const [a, b] = [pubA, pubB].sort();
  const h = new Uint8Array(await subtle.digest('SHA-256', enc.encode(a + '|' + b)));
  return [...h.slice(0, 12)].map((x) => String(x % 100).padStart(2, '0')).join('').match(/.{4}/g).join(' ');
}

/** a DM's padlock: who is in it, whether it is encrypted, and each person's safety code */
export async function showChatSecurity(c) {
  const k = chatKeys(c);
  if (!k) return;
  const rows = await Promise.all(k.others.map(async (u) => `<div class="e2-row"><b data-nt>${esc(u.displayName || u.username)}</b>${u.e2ee && S.e2ee?.pub
    ? `<code>${await safetyCode(S.e2ee.pub, u.e2ee)}</code>` : `<span class="e2-off">${esc(t("Hasn't turned on encryption yet"))}</span>`}</div>`));
  modal({
    title: t(k.all ? 'End-to-end encrypted' : 'Not encrypted yet'),
    body: `<div class="e2-intro ${k.all ? 'on' : ''}">${icon('lock', 28)}<p>${esc(t(k.all
      ? 'Messages you write here are locked on your device and can only be opened by the people in this chat. Not even ReTidl can read them.'
      : S.e2ee?.state === 'none' ? 'Turn on encryption with a chat PIN to lock your messages.'
        : S.e2ee?.state === 'locked' ? 'Enter your chat PIN to use encryption on this device.'
          : 'Messages are encrypted once everyone in the chat has turned it on.'))}</p></div>
      ${S.e2ee?.state === 'ready' ? `<h4 class="e2-h">${esc(t('Safety codes'))}</h4><p class="field-hint">${esc(t('Compare a code with the other person (in person or on a call). If it is the same on both phones, nobody is in between.'))}</p>${rows.join('')}` : ''}
      <p class="field-hint">${esc(t('Text is encrypted. Photos, videos, voice messages and stickers are not end-to-end encrypted yet.'))}</p>`,
    submit: S.e2ee?.state === 'none' ? t('Turn on encryption') : S.e2ee?.state === 'locked' ? t('Unlock') : t('Okay'),
    cancel: S.e2ee?.state === 'ready' ? '' : t('Cancel'),
    onSubmit: (f, api) => { api.close(); if (S.e2ee?.state === 'none') setupPin(); else if (S.e2ee?.state === 'locked') unlock(); },
  });
}
