// End-to-end encryption for DMs and group DMs (the app's side: public/js/e2ee.js).
// The server only ever holds what it can't read:
//   users[id].e2ee = { pub, backup: { salt, iv, ct, iter }, at }
//     pub     the account's public key (ECDH P-256, raw, base64): anyone writing to them encrypts with it
//     backup  the private key, locked with the account's chat PIN on their device (PBKDF2 → AES-GCM); a new device
//             gets it back with the PIN. The PIN itself never leaves the device.
//   a message:  content '' and e2e = { v: 1, iv, ct, keys: { userId: { iv, k } } }
//     ct      the text, locked with a random key made for this one message (AES-GCM)
//     keys    that message key, locked for each person in the chat (ECDH between the sender's and their key)
// Bots, system notices and messages from before someone set this up are not encrypted (the app marks them).
const B64 = /^[A-Za-z0-9+/=_-]+$/;
const b64 = (v, max) => (typeof v === 'string' && v.length > 0 && v.length <= max && B64.test(v) ? v : null);

module.exports = function e2ee({ D, fail, MSG_MAX }) {
  /** the key and backup an account sends when it sets up (or resets) encryption */
  function cleanSetup(d) {
    const pub = b64(d?.pub, 200);
    const bk = d?.backup;
    const backup = bk && { salt: b64(bk.salt, 64), iv: b64(bk.iv, 32), ct: b64(bk.ct, 800), iter: Math.min(5e6, Math.max(1e5, Number(bk.iter) | 0)) };
    if (!pub || !backup?.salt || !backup.iv || !backup.ct) fail('That key is not valid.');
    return { pub, backup };
  }
  function setup(uid, d) {
    const u = D.users[uid];
    if (u.bot) fail('Bots cannot use end-to-end encryption.');
    if (u.e2ee && !d?.reset) fail('Encryption is already set up on this account.');
    const { pub, backup } = cleanSetup(d);
    u.e2ee = { pub, backup, at: Date.now() };
  }
  /** a new PIN for the same key (the app locks the same private key again) */
  function newPin(uid, d) {
    const u = D.users[uid];
    if (!u.e2ee) fail('Set up encryption first.');
    const { pub, backup } = cleanSetup({ pub: u.e2ee.pub, backup: d?.backup });
    u.e2ee = { ...u.e2ee, pub, backup };
  }
  /** an encrypted message, checked: the right shape and sizes, a locked key for each person in the chat */
  function cleanMessage(c, uid, e) {
    if (!e || typeof e !== 'object' || e.v !== 1) fail('That encrypted message is not valid.');
    const iv = b64(e.iv, 32), ct = b64(e.ct, Math.ceil(MSG_MAX * 4 * 4 / 3) + 64);
    if (!iv || !ct) fail('That encrypted message is not valid.');
    const keys = {};
    for (const id of c.recipients) {
      const k = e.keys?.[id];
      if (!k) continue;
      const kiv = b64(k.iv, 32), kk = b64(k.k, 200);
      if (kiv && kk) keys[id] = { iv: kiv, k: kk };
    }
    if (!keys[uid]) fail('That encrypted message is not valid.');
    const from = b64(e.from, 200); // (the sender's public key when it was sent: it still opens after they make a new one)
    return { v: 1, ...(from ? { from } : {}), iv, ct, keys };
  }
  /** a reported encrypted message: the reporter's app hands over that one message's key; it must open the text the
   *  server holds (AES-GCM checks it), so a report can't put words in someone's mouth. null: no key, or not this message */
  function openReported(m, keyB64) {
    try {
      const key = Buffer.from(String(keyB64 || ''), 'base64');
      if (key.length !== 32 || !m?.e2e) return null;
      const all = Buffer.from(m.e2e.ct, 'base64'), iv = Buffer.from(m.e2e.iv, 'base64');
      const d = require('crypto').createDecipheriv('aes-256-gcm', key, iv);
      d.setAuthTag(all.subarray(all.length - 16));
      return Buffer.concat([d.update(all.subarray(0, all.length - 16)), d.final()]).toString('utf8');
    } catch { return null; }
  }
  return { setup, newPin, cleanMessage, openReported, pubOf: (u) => u?.e2ee?.pub || null, backupOf: (u) => u?.e2ee?.backup || null };
};
