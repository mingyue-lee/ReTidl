// Authenticator-app codes (TOTP, RFC 6238): the same 6-digit codes Google Authenticator, Microsoft
// Authenticator, Authy etc. show. No library needed: it's an HMAC-SHA1 of the current 30-second step.
const crypto = require('crypto');

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; // base32, what authenticator apps expect

function toBase32(buf) {
  let bits = 0, value = 0, out = '';
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += ABC[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += ABC[(value << (5 - bits)) & 31];
  return out;
}
function fromBase32(str) {
  const clean = String(str).toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, value = 0;
  const out = [];
  for (const ch of clean) {
    value = (value << 5) | ABC.indexOf(ch); bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

/** The code for one 30-second step. */
function codeAt(key, step, digits = 6) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', key).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const n = (h.readUInt32BE(o) & 0x7fffffff) % 10 ** digits;
  return String(n).padStart(digits, '0');
}

const newSecret = () => toBase32(crypto.randomBytes(20));
const step = (now = Date.now()) => Math.floor(now / 30000);

/**
 * Checks a 6-digit code (allowing one step of clock drift either way). Returns the matching step, or
 * null. Steps at or before `lastStep` are refused, so a code can't be used twice.
 */
function check(secret, code, lastStep = -1, now = Date.now()) {
  code = String(code || '').replace(/\D/g, '');
  if (code.length !== 6) return null;
  const key = fromBase32(secret);
  const s = step(now);
  for (const w of [0, -1, 1]) {
    const at = s + w;
    if (at <= lastStep) continue;
    if (crypto.timingSafeEqual(Buffer.from(codeAt(key, at)), Buffer.from(code))) return at;
  }
  return null;
}

/** otpauth:// link for the QR code the app scans. */
const uri = (secret, account) =>
  `otpauth://totp/${encodeURIComponent('ReTidl:' + account)}?secret=${secret}&issuer=ReTidl&algorithm=SHA1&digits=6&period=30`;

// Backup codes: 10 one-time codes like "k7m2-9qxp", kept only as hashes
const BACKUP_ABC = 'abcdefghjkmnpqrstuvwxyz23456789';
const hashBackup = (c) => crypto.createHash('sha256').update(String(c).toLowerCase().replace(/[^a-z0-9]/g, '')).digest('hex');
function newBackupCodes() {
  const codes = Array.from({ length: 10 }, () => {
    const raw = Array.from(crypto.randomBytes(8), (b) => BACKUP_ABC[b % BACKUP_ABC.length]).join('');
    return raw.slice(0, 4) + '-' + raw.slice(4);
  });
  return { codes, hashes: codes.map(hashBackup) };
}

module.exports = { newSecret, check, uri, codeAt, fromBase32, toBase32, newBackupCodes, hashBackup };
