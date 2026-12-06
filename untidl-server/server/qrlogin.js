// Logging in with a QR code: the login page (a computer, a browser) shows a QR; the ReTidl app on your phone, where
// you're already logged in, scans it, shows which device it is and asks you to confirm; then the login page is logged
// in. The QR is a link (untidl.com/ql/<id>) so the phone's own camera works too: it opens ReTidl, which asks the same.
//
// The new login's token is made by the login page's own request (its poll), so the session is that device's, with
// its browser and place, and it never passes through the phone. A QR lives for 2 minutes and works once.
const crypto = require('crypto');

const LIFE = 2 * 60e3;   // a QR, unscanned
const CONFIRM = 3 * 60e3; // scanned, waiting for "Yes, log in"

module.exports = function qrlogin({ app, D, route, fail, newToken, safety, networkBlock, pub, clientInfo, clientIp }) {
  const pending = new Map(); // id -> { secret, at, ip, device, uid, state: 'waiting' | 'scanned' | 'approved' | 'denied' }
  const perIp = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [id, x] of pending) if (now - x.at > LIFE + CONFIRM) pending.delete(id);
    perIp.clear();
  }, 60e3).unref?.();

  const device = (req) => {
    const i = clientInfo(req.headers, req.socket.remoteAddress);
    const ua = i.ua;
    const os = /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) && !/Mobile/.test(ua) ? 'macOS' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Linux/.test(ua) ? 'Linux' : '';
    const app = /ReTidl|Electron/.test(ua) ? 'ReTidl' : /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
    return { name: [app, os].filter(Boolean).join(' · ') || 'Browser', city: i.city || null, country: i.country || null };
  };

  // the login page: a new QR
  app.post('/api/qr/start', route(async (req) => {
    const ip = clientIp(req);
    const n = (perIp.get(ip) || 0) + 1;
    perIp.set(ip, n);
    if (n > 40) fail('Too many tries. Wait a minute.');
    const id = crypto.randomBytes(12).toString('base64url');
    const secret = crypto.randomBytes(24).toString('base64url');
    pending.set(id, { secret, at: Date.now(), ip, device: device(req), uid: null, state: 'waiting' });
    return { id, secret, life: LIFE };
  }));

  // the login page asks every 2 seconds: scanned yet? confirmed yet?
  app.post('/api/qr/poll', route(async (req) => {
    const x = pending.get(String(req.body.id || ''));
    const s = String(req.body.secret || '');
    if (!x || s.length !== x.secret.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(x.secret))) return { state: 'expired' };
    const age = Date.now() - x.at;
    if (x.state === 'waiting' && age > LIFE) { pending.delete(req.body.id); return { state: 'expired' }; }
    if (x.state === 'scanned' && age > LIFE + CONFIRM) { pending.delete(req.body.id); return { state: 'expired' }; }
    if (x.state === 'denied') { pending.delete(req.body.id); return { state: 'denied' }; }
    if (x.state === 'scanned') return { state: 'scanned', user: pub(x.uid) };
    if (x.state === 'approved') {
      pending.delete(req.body.id);
      const u = D.users[x.uid];
      if (!u || u.deleted) return { state: 'expired' };
      safety.loginBlock(u);
      networkBlock(req, u);
      const reactivated = safety.reactivate(u);
      return { state: 'done', token: newToken(u.id, req), reactivated };
    }
    return { state: 'waiting' };
  }));

  /** the phone (logged in): it scanned a QR */
  function attach(socket, on, uid) {
    const get = (d) => {
      const id = String(d?.id || '').replace(/^.*\/ql\//, '').slice(0, 40);
      const x = pending.get(id);
      if (!x || Date.now() - x.at > LIFE + CONFIRM) fail('This QR code has expired. Make a new one on the login page.');
      return [id, x];
    };
    on('qr:scan', (d) => {
      const [, x] = get(d);
      if (x.state !== 'waiting' && x.uid !== uid) fail('This QR code was already used.');
      if (x.state === 'waiting' && Date.now() - x.at > LIFE) fail('This QR code has expired. Make a new one on the login page.');
      x.uid = uid;
      x.state = 'scanned';
      return { device: x.device };
    });
    on('qr:approve', (d) => {
      const [, x] = get(d);
      if (x.uid !== uid || x.state !== 'scanned') fail('This QR code was already used.');
      x.state = 'approved';
      return { ok: true };
    });
    on('qr:deny', (d) => {
      const [, x] = get(d);
      if (x.uid === uid) x.state = 'denied';
      return { ok: true };
    });
  }
  return { attach };
};
