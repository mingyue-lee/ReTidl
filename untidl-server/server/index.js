const { SITE_URL, SITE_HOST } = require('./site'); // (the configured domain: server/site.js)
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');
const store = require('./store');
const mail = require('./mail');
const turnstile = require('./turnstile');
const totp = require('./totp');
// a forgotten error in some async code is logged instead of taking the whole server down
process.on('unhandledRejection', (e) => console.error('[unhandled]', e));
// One broken request must not take the whole server (and everyone's calls) down: write it down and carry on.
process.on('uncaughtException', (e) => console.error('[uncaught]', e));
const R = require('./roles');
const LOCK = require('./lockdown'); // the founder's pause switches (server/lockdown.js)

const D = store.data;
for (const sv of Object.values(D.servers)) R.ensure(sv); // servers from before roles existed
const PORT = Number(process.env.PORT) || 3000;
const PUBLIC = process.env.UNTIDL_WEB || path.join(__dirname, '..', '..', 'untidl-web', 'public'); // (untidl-web/public)
const MEDIA = path.join(process.env.ACCORD_DATA || path.join(__dirname, '..', 'data'), 'media');
fs.mkdirSync(MEDIA, { recursive: true });

const COLORS = ['#5865f2', '#757e8a', '#3ba55c', '#faa61a', '#ed4245', '#eb459e'];
const MSG_MAX = 4000;
const PAGE = 50;

// ---------------------------------------------------------------- http

const clean = require('./clean'); // (the code browsers get, without comments)
const app = express();
// Shut out: a blocked network, or a device of an account banned for good, gets a bare 403 for everything, before any
// page, file or API call (guard.js hardBlocked). Never cached, so nobody else is ever served it.
const FORBIDDEN = '403 Forbidden';
const shutOut = (req) => { try { return guard.hardBlocked(String(req.headers['cf-connecting-ip'] || req.socket?.remoteAddress || ''), ipKey(req.headers, req.socket?.remoteAddress), req.headers); } catch { return false; } };
// Refused (the founder's own ban, guard.js refusedReq): before anything else the connection is dropped, as if nothing
// were listening, and the address is handed to Cloudflare to block from then on (server/cfblock.js): they get
// Cloudflare's own error page, never ReTidl.
let cfBlock = null;
const refused = (req) => {
  try {
    const ip = String(req.headers['cf-connecting-ip'] || req.socket?.remoteAddress || '');
    const who = guard.refusedReq(ip, ipKey(req.headers, req.socket?.remoteAddress), req.headers);
    if (who) cfBlock?.block(ip, who);
    return !!who;
  } catch { return false; }
};
app.use((req, res, next) => { if (!refused(req)) return next(); req.socket.destroy(); });
// ---------------------------------------------------------------- maintenance (server/lockdown.js maintenance)
// Every page, the app and the phone app's connection: "Bakım Modu". Only Stripe's, Resend's, Didit's and Google Play's
// webhooks get through (cancellations, refunds, age checks keep working). The founder: the bypass link from the log.
const MAINT_OPEN = ['/api/stripe/webhook', '/api/mail/resend', '/didit/webhook', '/api/play/'];
const bypassKey = () => (D.settings ||= {}, D.settings.bypassKey ||= crypto.randomBytes(18).toString('hex'));
const hasBypass = (cookie) => String(cookie || '').split(/;\s*/).includes('untidl_bypass=' + bypassKey());
const MAINT_HTML = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ReTidl · Bakım Modu</title>
<style>html,body{margin:0;height:100%;background:#12101c;color:#dbd6e3;font-family:system-ui,-apple-system,'Segoe UI',sans-serif}
.m{min-height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;gap:14px}
.m svg{width:88px;height:88px}.m h1{margin:6px 0 0;font-size:32px;color:#f1eef5}.m p{margin:0;max-width:440px;line-height:1.5;color:#9ca191}
.m b{color:#a78bfa}</style></head><body><div class="m">
<svg viewBox="0 0 48 48"><rect width="48" height="48" rx="14" fill="#181525"/><g transform="translate(9 9) scale(1.25)" fill="#8b5cf6"><path fill-rule="evenodd" d="M5 3.5h14a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-6.2L8 22v-3.5H5a3 3 0 0 1-3-3v-9a3 3 0 0 1 3-3zM7.3 11a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0-3.4 0zm6 0a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0-3.4 0zM8.5 14.2c1 .9 2.2 1.3 3.5 1.3s2.5-.4 3.5-1.3l-.9-1c-.7.6-1.6.9-2.6.9s-1.9-.3-2.6-.9z"/></g></svg>
<h1>Bakım Modu</h1><p><b>ReTidl şu an bakımda.</b> Kısa süre içinde geri döneceğiz. Anlayışın için teşekkürler.</p>
<p style="font-size:14px">ReTidl is under maintenance. We'll be back soon.</p></div></body></html>`;
app.use((req, res, next) => {
  if (!LOCK.maintenance || MAINT_OPEN.some((p) => req.path.startsWith(p))) return next();
  // (the restart scripts' own check, from this machine itself and not through Cloudflare or a proxy: scripts/run.js and
  // restart.js ask /download/info whether the server is up; without this every restart looked failed)
  const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) && !req.headers['cf-connecting-ip'] && !req.headers['x-forwarded-for'] && !req.headers['cf-ray'];
  if (local && req.path === '/download/info') return next();
  if (req.path === '/bakim-gec' && req.query.k === bypassKey()) {
    res.set('Set-Cookie', `untidl_bypass=${bypassKey()}; Max-Age=${30 * 86400}; Path=/; HttpOnly; Secure; SameSite=Lax`);
    return res.redirect(302, '/app');
  }
  if (hasBypass(req.headers.cookie)) return next();
  res.status(503).set({ 'Retry-After': '3600', 'Cache-Control': 'no-store' }).type('html').send(MAINT_HTML);
});
if (LOCK.maintenance) setTimeout(() => console.log(`[bakım] maintenance is ON. Founder bypass: ${SITE_URL}/bakim-gec?k=${bypassKey()}`), 5000).unref();
// (what was happening lately, for the "[mem] jump" line: when memory jumps, the log says what ran just before)
const recentWork = [];
const noteWork = (what) => { recentWork.push([Date.now(), what]); if (recentWork.length > 400) recentWork.splice(0, 100); };
app.use((req, res, next) => {
  const t0 = Date.now();
  res.on('finish', () => { const len = Number(res.getHeader('content-length')) || 0; if (len > 2e6 || Date.now() - t0 > 1000) noteWork(`http ${req.method} ${req.path.slice(0, 60)} ${Math.round(len / 1048576)}MB ${Date.now() - t0}ms`); });
  next();
});
// A page (not a bare 403) says why and how to reach support; the policies stay readable. Files and API calls still get
// the plain 403 (server/blockedpage.js)
const blockedPage = require('./blockedpage');
const OPEN_WHEN_BLOCKED = new Set(['/terms', '/privacy', '/legal', '/child-safety', '/paid-terms', '/delete-account', '/legal.css', '/legal.js', '/favicon.svg']);
app.use((req, res, next) => {
  const why = shutOut(req);
  if (!why) return next();
  if (req.method === 'GET' && OPEN_WHEN_BLOCKED.has(req.path)) return next();
  res.status(403).set({ 'Cache-Control': 'no-store, private', 'CDN-Cache-Control': 'no-store' });
  if (req.method === 'GET' && /text\/html/.test(req.headers.accept || '')) return res.type('html').send(blockedPage(why, guard.PERMANENT));
  res.type('text/plain').send(FORBIDDEN);
});
// Stripe's messages about payments (server/stripe.js) are checked against the exact bytes Stripe sent, so this
// one address reads the body raw, before anything turns it into an object.
let stripeWebhook = null;
app.post('/api/stripe/webhook', express.raw({ type: '*/*', limit: '1mb' }), (req, res) => (stripeWebhook ? stripeWebhook(req, res) : res.status(503).end()));
// (Resend's webhook for emails received is checked against the exact bytes too: read raw, before express.json)
let resendWebhook = null;
app.post('/api/mail/resend', express.raw({ type: '*/*', limit: '2mb' }), (req, res) => (resendWebhook ? resendWebhook(req, res) : res.status(503).end()));
// (Didit's face-scan results, server/agelock.js: signed over the body too)
let diditWebhook = null;
app.post('/didit/webhook', express.raw({ type: '*/*', limit: '2mb' }), (req, res) => (diditWebhook ? diditWebhook(req, res) : res.status(503).end()));
// (where Didit's page sends people back when the scan is done)
app.get('/didit/done', (req, res) => {
  res.set('Cache-Control', 'no-store').type('html').send('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ReTidl</title>'
    + '<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0c0a14;color:#f2f3f5;font:17px system-ui,sans-serif;text-align:center;padding:24px">'
    + '<div><div style="font-size:44px">✓</div><h1 style="font-size:22px">Done / Tamamlandı</h1><p>Go back to ReTidl. Your result shows there in a moment.<br>ReTidl\'a geri dön. Sonucun birazdan orada görünür.</p>'
    + `<p><a href="untidl://" style="color:#8b5cf6">Open the app / Uygulamayı aç</a> · <a href="/app" style="color:#8b5cf6">${SITE_HOST}</a></p></div></body>`);
});
// (handing over to the new server: what would change something waits for it; pages and files still load)
let handingOver = false;
app.use((req, res, next) => {
  if (!handingOver || req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  res.set('Retry-After', '3').status(503).json({ error: 'ReTidl is updating. Try again in a moment.' });
});
app.use(express.json({ limit: '1mb' }));
// Cache busting: proxies like Cloudflare override Cache-Control (e.g. 4h browser TTL), so the page
// loads its code from /v/<version>/..., where the version changes whenever a js/css file changes.
// Relative module imports inherit the prefix. The HTML itself is never cached.
// The ReTidl version (package.json): shown in Settings, bumped with every update (see CHANGELOG.md).
const APP_VERSION = require('../package.json').version;
function assetVersion() {
  let max = 0;
  for (const dir of ['js', 'css']) {
    for (const f of fs.readdirSync(path.join(PUBLIC, dir))) max = Math.max(max, fs.statSync(path.join(PUBLIC, dir, f)).mtimeMs);
  }
  return Math.floor(max).toString(36);
}
// Visitor country (for picking the default language). Cloudflare adds CF-IPCountry to every
// request through the tunnel, so no IP lookup service is needed. Direct local/LAN visitors
// (e.g. the desktop app on the host PC) get the server's own country.
const isPrivateIp = (ip = '') => /^(::1|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|fe80:|f[cd][0-9a-f]{2}:)/i.test(ip.replace(/^::ffff:/, ''));
let hostCountry = { at: 0, value: null };
async function serverCountry() {
  if (Date.now() - hostCountry.at < 12 * 3600e3) return hostCountry.value;
  hostCountry.at = Date.now();
  try {
    const txt = await (await fetch('https://www.cloudflare.com/cdn-cgi/trace', { signal: AbortSignal.timeout(3000) })).text();
    hostCountry.value = txt.match(/^loc=([A-Z]{2})$/m)?.[1] || null;
  } catch { hostCountry.value = null; }
  return hostCountry.value;
}
async function visitorCountry(req) {
  const cf = req.headers['cf-ipcountry'];
  if (cf && /^[A-Z]{2}$/.test(cf) && cf !== 'XX' && cf !== 'T1') return cf;
  if (isPrivateIp(req.socket.remoteAddress)) return serverCountry();
  return null;
}

// unreads.untidl.com: the same app, opened as UnReads alone (its own name, icon and login: public/js/unreads.js)
const UR_ICON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 48 48'%3E%3Crect width='48' height='48' rx='11' fill='%23000'/%3E%3Cg transform='translate(7 7) scale(.71)' fill='none' stroke='%23fff' stroke-width='3.6' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M24 4C12.4 4 4 12.2 4 23.4c0 6 2.5 11 6.6 14.4L9 44l7.4-3.4c2.4.8 4.9 1.2 7.6 1.2 11.6 0 20-8.2 20-19.4S35.6 4 24 4Z'/%3E%3Cpath d='M15.5 17v8.2c0 3.6 2.4 5.8 5.6 5.8s5.6-2.2 5.6-5.8V17M31.5 31V22.5c0-3 1.7-4.9 4.6-4.9'/%3E%3C/g%3E%3C/svg%3E";
const isUnreadsHost = (req) => /^unreads\./i.test(String(req.hostname || ''));
async function sendIndex(req, res) {
  deviceCookie(req, res);
  const v = assetVersion();
  const country = await visitorCountry(req);
  const ur = isUnreadsHost(req);
  let html = clean.file(path.join(PUBLIC, 'index.html'));
  if (ur) {
    html = html.replace(/<title>[^<]*<\/title>/, '<title>UnReads</title>')
      .replace('<link rel="icon" href="/favicon.svg" type="image/svg+xml">', `<link rel="icon" href="${UR_ICON}" type="image/svg+xml">`)
      .replace('<head>', '<head>\n  <meta name="accord-standalone" content="unreads">')
      .replace(/(<meta (?:name="description"|property="og:description"|name="twitter:description") content=")[^"]*"/g, '$1UnReads: say it in a few words. Log in with your ReTidl ID."')
      .replace(/(<meta (?:property="og:title"|name="twitter:title") content=")[^"]*"/g, '$1UnReads"');
  }
  html = html
    .replace(/(href|src)="\/(css|js)\//g, `$1="/v/${v}/$2/`)
    .replace('<head>', `<head>
  <meta name="accord-country" content="${country || ''}">
  <meta name="accord-xmas" content="${D.settings.christmas ? 1 : 0}">
  <meta name="turnstile-sitekey" content="${turnstile.enabled() ? turnstile.siteKey : ''}">`)
    .replace(/(<meta (?:name="description"|property="og:description"|name="twitter:description") content=")[^"]*"/g, (m, start) => (country === 'TR' ? start + DESC_TR + '"' : m));
  res.set('Cache-Control', 'no-store, max-age=0');
  res.type('html').send(html);
}
// "/" is the public landing page (Turkish or English); the app itself lives at /app.
const landing = require('./landing');
// (a page made here goes out without comments too; the same page is cleaned once)
const cleanPages = new Map();
const cleanPage = (htmlText) => { let out = cleanPages.get(htmlText); if (out === undefined) { out = clean.html(htmlText, 'landing'); if (cleanPages.size > 60) cleanPages.clear(); cleanPages.set(htmlText, out); } return out; };
// how many people have an account (not deleted, not bots), counted at most once a minute: the home page shows it
let userCount = { n: 0, at: 0 };
function siteStats() {
  if (Date.now() - userCount.at > 60e3) {
    let n = 0;
    for (const u of Object.values(D.users)) if (!u.deleted && !u.bot) n++;
    userCount = { n, at: Date.now() };
  }
  return { users: userCount.n };
}
async function sendLanding(req, res, page, lang) {
  try {
    if (LOCK.englishOnly) lang = 'en';
    if (!lang) {
      const country = await visitorCountry(req);
      lang = require('./sitelang').guess(country, req.headers['accept-language']);
    }
    res.set('Cache-Control', 'no-cache');
    res.set('Vary', 'Accept-Language');
    res.type('html').send(cleanPage(landing.render(lang, { page, installer: latestInstaller(), apk: latestApk(), turnstile: turnstile.enabled() ? turnstile.siteKey : '', stats: page === '' ? siteStats() : null })));
  } catch (e) {
    console.error('[website]', req.path, e);
    if (!res.headersSent) res.status(500).type('text').send('Something went wrong. Please try again.');
  }
}
// unreads.untidl.com: its home (and /app, /login) is UnReads; a read's page (/reads/<id>), the app's files and the
// API work as on untidl.com; any other page of the website is untidl.com's
app.use((req, res, next) => {
  if (!isUnreadsHost(req) || (req.method !== 'GET' && req.method !== 'HEAD')) return next();
  if (['/', '/app', '/login', '/index.html'].includes(req.path)) return sendIndex(req, res);
  const LGS = require('./sitelang').CODES;
  const site = new Set(landing.PAGES.filter(Boolean).flatMap((p) => ['/' + p, ...LGS.map((c) => `/${c}/${p}`)]).concat(LGS.map((c) => '/' + c), ['/terms', '/privacy', '/download']));
  if (site.has(req.path)) return res.redirect(302, SITE_URL + req.originalUrl);
  next();
});
// website pages: /features, /tr/features, /en/features ... ("/download" is the download page; the file is /download/windows)
for (const page of landing.PAGES) {
  const p = page ? '/' + page : '';
  app.get(p || '/', (req, res) => sendLanding(req, res, page));
  app.get('/en' + p, (req, res) => sendLanding(req, res, page, 'en'));
  // every other language of the website (server/sitelang.js): /tr/…, /zh/…, /ja/…, /ko/…, /es/…, /ru/…
  for (const lg of require('./sitelang').CODES.filter((c) => c !== 'en')) {
    app.get('/' + lg + p, (req, res) => (LOCK.englishOnly ? res.redirect(302, '/en' + p + (req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '')) : sendLanding(req, res, page, lg)));
  }
}
app.get(['/app', '/index.html'], sendIndex);
// Careers at ReTidl: one page (public/careers.html + js/careers.js) for the list, a role (/careers/<id>) and applying;
// its language from the address (/tr/..., /en/...) or, without one, as the rest of the website guesses it
app.get(['/careers', '/careers/:id', '/en/careers', '/en/careers/:id', '/tr/careers', '/tr/careers/:id'], async (req, res) => {
  if (LOCK.englishOnly && req.path.startsWith('/tr/')) return res.redirect(302, req.path.replace(/^\/tr\//, '/en/'));
  let lang = req.path.startsWith('/tr/') ? 'tr' : req.path.startsWith('/en/') ? 'en' : null;
  if (!lang) { const country = await visitorCountry(req).catch(() => ''); lang = country === 'TR' || /^tr\b/i.test(req.headers['accept-language'] || '') ? 'tr' : 'en'; }
  let html;
  try { html = fs.readFileSync(path.join(PUBLIC, 'careers.html'), 'utf8'); } catch { return res.status(500).end(); }
  res.set('Cache-Control', 'no-cache').type('html').send(html.replace('<html lang="en">', `<html lang="${lang}">`).replace('/careers.css', `/careers.css?v=${APP_VERSION}`).replace('/js/careers.js', `/js/careers.js?v=${APP_VERSION}`));
});
// the Developer Portal's website (public/developers.html + js/devsite.js): every page under it is the same page
app.get(['/developers', '/developers/*'], async (req, res) => {
  const country = await visitorCountry(req);
  const html = clean.file(path.join(PUBLIC, 'developers.html')).replace(/(href|src)="\/(css|js)\//g, `$1="/v/${assetVersion()}/$2/`)
    .replace('<head>', `<head>\n  <meta name="accord-country" content="${country || ''}">`);
  res.set('Cache-Control', 'no-store, max-age=0');
  res.type('html').send(html);
});
// The app's code goes out without its comments (server/clean.js): JS, CSS and HTML of public/, with or without the
// /v/<version>/ in front. Everything else (pictures, sounds, fonts) is served as it is, just below.
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const m = /^\/v\/[^/]+(\/.*)$/.exec(req.path);
  let rel;
  try { rel = decodeURIComponent(m ? m[1] : req.path); } catch { return next(); }
  if (!/\.(m?js|css|html)$/i.test(rel)) return next();
  const abs = path.join(PUBLIC, rel);
  if (!abs.startsWith(PUBLIC + path.sep)) return next();
  const text = clean.file(abs);
  if (text === null) return next();
  res.set('Cache-Control', m ? 'public, max-age=31536000, immutable' : 'public, max-age=0');
  res.type(path.extname(rel)).send(text);
});
app.use('/v/:ver', express.static(PUBLIC, { maxAge: '365d', immutable: true, index: false }));
app.use(express.static(PUBLIC, { index: false }));
const thumbs = require('./thumbs')({ app, MEDIA, dataDir: path.dirname(MEDIA) }); // (small copies of pictures: /media/s/<size>/<file>)
app.use('/media', express.static(MEDIA, { maxAge: '365d', immutable: true }));
// Custom sound overrides: any public/sounds/<name>.(mp3|ogg|wav) replaces the built-in sound.
app.get('/api/sounds', (_req, res) => {
  let list = [];
  try { list = fs.readdirSync(path.join(PUBLIC, 'sounds')).filter((f) => /\.(mp3|ogg|wav|m4a)$/i.test(f)); } catch {}
  res.json(list);
});
app.get('/invite/:code', sendIndex);
// a ticket's transcript (Tiketçi, botkit.js): the link has a secret key in it
app.get('/transcript/:sid/:id/:key', (req, res) => {
  const html = bots?.kit.transcriptPage(req.params.sid, req.params.id, req.params.key);
  if (!html) return res.status(404).send('Not found');
  res.set('Cache-Control', 'private, no-store').type('html').send(html);
});
app.get('/clip/:id', sendIndex);
// support articles (server/supportpage.js): /support/phone-web …, opened in the browser from the app
app.get(['/support/:name', '/tr/support/:name', '/en/support/:name'], (req, res, next) => {
  const lang = req.path.startsWith('/tr/') ? 'tr' : req.path.startsWith('/en/') ? 'en' : /^tr/i.test(req.headers['accept-language'] || '') ? 'tr' : 'en';
  const html = require('./supportpage')(String(req.params.name || ''), lang);
  if (!html) return next();
  res.set('Cache-Control', 'public, max-age=300').type('html').send(html);
});
// a shared ReTidl Wrapped (server/wrappedpage.js): only numbers and the year's title
// a commission's link (sent in chats): the app
app.get('/commission/:id', (req, res) => res.redirect('/app'));
app.get('/art/:id', (req, res) => res.redirect('/app'));
app.get('/wrapped/:code', async (req, res) => {
  let x = null;
  try { x = await wrapped.shared(String(req.params.code || '').slice(0, 20)); } catch { /* not found */ }
  const lang = /^tr/i.test(req.headers['accept-language'] || '') ? 'tr' : 'en';
  res.status(x ? 200 : 404).type('html').send(require('./wrappedpage')(x, lang));
});
app.get('/live/:id', sendIndex); // a shared live: the app opens it (server/lives.js)
app.get('/ql/:id', sendIndex); // a login QR's link, opened in a browser or the app (server/qrlogin.js)
// a read of UnReads: its own page for anyone (server/readpage.js), with the comments only in the app
const readPage = require('./readpage')({ D, baseUrl: process.env.ACCORD_PUBLIC_URL || SITE_URL });
app.get('/reads/:id', (req, res) => readPage.page(req, res));
app.get('/tutorial/:id', sendIndex); // a shared tutorial: the app opens Tutorials and plays it
// an invite link: the app opens on sign-up with the code filled in (server/refs.js). Codes are usernames now
// (letters, numbers, _ and .), older ones random letters, custom ones may have -
app.get('/r/:code', (req, res) => res.redirect('/app?ref=' + encodeURIComponent(String(req.params.code).replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 32))));
// a ban's link to send around: its card and the fire (public/banned.html). D.banCards[id] keeps the name and picture
// they had, as a banned account shows as deleted; a picture named here is never removed from the media folder
app.get('/banned/:id', (_req, res) => res.sendFile(path.join(PUBLIC, 'banned.html')));
app.get('/api/bancard/:id', (req, res) => {
  const b = D.banCards[req.params.id];
  if (!b) return res.status(404).json({ error: 'Not found' });
  res.json({ displayName: b.name, avatar: b.avatar, avatarColor: b.avatarColor });
});
app.get('/appcode', sendIndex); // logging in to the phone app from its browser: shows a code to paste there
app.get('/gift/:code', sendIndex); // a gift code's link: the app opens and offers to use it
app.get('/story/:id', sendIndex);
// ---------------------------------------------------------------- search engines
// Google indexes the landing page (/, /en, /tr). The app at /app is noindex; /api, uploads and invite
// links are private.
const DESC_TR = "ReTidl, arkadaşlarınla sohbet etmek, sesli ve görüntülü görüşmek için ücretsiz bir uygulama. Sunucular kur, GIF paylaş ve web'de ya da Windows uygulamasıyla birlikte oyna.";
app.get('/robots.txt', (_req, res) => {
  res.type('text/plain').send(['User-agent: *', 'Allow: /', 'Disallow: /api/', 'Disallow: /media/', 'Disallow: /gif', 'Disallow: /invite/', 'Disallow: /download/windows', 'Disallow: /download/android', 'Disallow: /download/info', '', `Sitemap: ${SITE_URL}/sitemap.xml`, ''].join('\n'));
});
app.get('/sitemap.xml', (_req, res) => {
  const day = (f) => { try { return new Date(fs.statSync(f.endsWith('.js') ? path.join(__dirname, f) : path.join(PUBLIC, f)).mtimeMs).toISOString().slice(0, 10); } catch { return new Date().toISOString().slice(0, 10); } };
  const url = (loc, file, prio) => `  <url><loc>${SITE_URL}${loc}</loc><lastmod>${day(file)}</lastmod><priority>${prio}</priority></url>`;
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${url('/', 'landing.js', '1.0')}
${landing.PAGES.filter((pg) => pg !== 'klasik').flatMap((pg) => ['tr', 'en'].map((lg) => url(`/${lg}${pg ? '/' + pg : ''}`, 'landing.js', pg ? '0.8' : '0.9'))).join('\n')}
${url('/terms', 'terms.html', '0.3')}
${url('/privacy', 'privacy.html', '0.3')}
${url('/legal', 'legal.html', '0.3')}
${url('/child-safety', 'child-safety.html', '0.3')}
${url('/ios', 'ios.html', '0.6')}
</urlset>
`);
});

// Desktop app download: the newest dist/ReTidl-Setup-<version>.exe (built with `npm run dist`).
const DIST = path.join(__dirname, '..', 'dist');
function latestInstaller() {
  let files = [];
  try { files = fs.readdirSync(DIST).filter((f) => /^ReTidl-Setup-.*\.exe$/.test(f)); } catch {}
  if (!files.length) return null;
  const withStat = files.map((f) => ({ file: f, st: fs.statSync(path.join(DIST, f)) })).sort((a, b) => b.st.mtimeMs - a.st.mtimeMs);
  const { file, st } = withStat[0];
  return { file, size: st.size, updatedAt: st.mtimeMs, version: file.match(/^ReTidl-Setup-(.*)\.exe$/)[1] };
}
// Android app: the newest dist/ReTidl-<version>.apk (built on Expo's servers from mobile/, then copied here).
function latestApk() {
  let files = [];
  try { files = fs.readdirSync(DIST).filter((f) => /^ReTidl-.*\.apk$/.test(f)); } catch {}
  if (!files.length) return null;
  const { file, st } = files.map((f) => ({ file: f, st: fs.statSync(path.join(DIST, f)) })).sort((a, b) => b.st.mtimeMs - a.st.mtimeMs)[0];
  return { file, size: st.size, updatedAt: st.mtimeMs, version: file.match(/^ReTidl-(.*)\.apk$/)[1] };
}
app.get('/download/info', (req, res) => {
  const x = latestInstaller();
  // (older Android apps, without ?app=2, only knew "Update on Google Play": they don't get the android part)
  const a = req.query.app === '2' ? latestApk() : null;
  const newApp = req.query.app === '2';
  res.set('Cache-Control', 'no-cache').json({
    ...(x ? { available: true, version: x.version, size: x.size, updatedAt: x.updatedAt } : { available: false }),
    // (min: phone apps older than this must update even when there's no newer APK here, e.g. a version only on Google
    // Play; set in data: D.settings.minAndroid = '1.5.0')
    // (minBuild: Android builds with a lower build number must update, set in Admin Panel → Force app update; play: ReTidl
    // is on Google Play, so Play builds update there)
    android: newApp && (a || D.settings.minAndroid || D.settings.minAndroidBuild || D.settings.minDirectBuild) ? { available: true, version: a ? a.version : D.settings.minAndroid || '0', ...(D.settings.minAndroid ? { min: D.settings.minAndroid } : {}), minBuild: D.settings.minAndroidBuild || 0, minDirectBuild: D.settings.minDirectBuild || 0, play: !!D.settings.playLive, ...(a ? { size: a.size, updatedAt: a.updatedAt } : {}) } : { available: false },
  });
});
app.get('/download/android', (_req, res) => {
  const a = latestApk();
  if (!a) return res.status(404).type('text').send('The Android app is not available yet.');
  res.set('Cache-Control', 'no-cache').type('application/vnd.android.package-archive');
  res.download(path.join(DIST, a.file), a.file);
});
app.get('/download/windows', (_req, res) => {
  const x = latestInstaller();
  if (!x) return res.status(404).type('text').send('The desktop app is not available yet.');
  res.set('Cache-Control', 'no-cache');
  res.download(path.join(DIST, x.file), x.file);
});

// The @ Orbit: a little animation, opened from the glowing @ in Settings → Credits
// ${SITE_HOST}/form: the Android beta tester sign-up (a Google Form). A 302, so it can point somewhere else later
app.get('/form', (_req, res) => { res.set('Cache-Control', 'no-cache'); res.redirect(302, 'https://docs.google.com/forms/d/e/1FAIpQLSeWx7rL2AYhtVLZa58vvlkhGg46R8pPnTRKqrdNEdNEnV6ACA/viewform'); });
app.get('/at', (_req, res) => { res.set('Cache-Control', 'no-cache'); res.type('html').send(clean.file(path.join(PUBLIC, 'at.html'))); });

// Terms of Service & Privacy Policy (static pages, English + Turkish)
app.get('/paid-terms', (_req, res) => res.redirect(301, '/terms')); // (ReTidl: everything is free, there are no paid terms)
for (const pg of ['terms', 'privacy', 'delete-account', 'legal', 'child-safety', 'ios']) {
  app.get('/' + pg, (_req, res) => { res.set('Cache-Control', 'no-cache'); res.type('html').send(clean.file(path.join(PUBLIC, pg + '.html'))); });
}

function hashPassword(pw, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(pw, salt, 64).toString('hex') };
}
function checkPassword(u, pw) {
  const a = Buffer.from(hashPassword(pw, u.salt).hash, 'hex');
  const b = Buffer.from(u.hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
// ---------------------------------------------------------------- sessions
// Every login is a session (token). We remember which app/browser and roughly where it is so the
// user can review and log out devices in Settings → Devices. Location comes from Cloudflare's
// headers: CF-IPCountry always; city/region only if "Add visitor location headers" is enabled
// (Cloudflare dashboard → Rules → Managed Transforms). IP addresses themselves are not stored.
D.sessions ||= {};
const sessionId = (token) => crypto.createHash('sha256').update(token).digest('hex').slice(0, 16);
function clientInfo(headers, remote) {
  const h = (k) => {
    const v = headers[k];
    return typeof v === 'string' && v && v !== 'XX' && v !== 'T1' ? decodeURIComponent(v).slice(0, 80) : null;
  };
  const priv = isPrivateIp(remote);
  return {
    ua: String(headers['user-agent'] || '').slice(0, 300),
    country: h('cf-ipcountry') || (priv ? hostCountry.value : null),
    region: h('cf-region'),
    city: h('cf-ipcity'),
    local: priv && !headers['cf-ipcountry'],
  };
}
function newToken(uid, req) {
  const t = crypto.randomBytes(32).toString('hex');
  D.tokens[t] = uid;
  D.sessions[t] = { createdAt: Date.now(), lastSeen: Date.now(), ...(req ? clientInfo(req.headers, req.socket.remoteAddress) : {}) };
  const ipk = req ? ipKey(req.headers, req.socket.remoteAddress) : null;
  if (ipk) { D.sessions[t].ipk = ipk; if (!D.users[uid].altOf) D.users[uid].ipk = ipk; }
  store.save();
  return t;
}
function endSession(token) {
  delete D.tokens[token];
  delete D.sessions[token];
  store.save();
  for (const s of io.sockets.sockets.values()) {
    if (s.data.token !== token) continue;
    s.emit('session:revoked');
    // (a moment later: cutting the line at once can lose the message above, mostly on phones; the app then
    // tries to reconnect, is refused and logs out anyway)
    setTimeout(() => s.disconnect(true), 600);
  }
}
// Changing your username: once every 14 days. The name you gave up stays yours for the same 14 days (nobody else
// can take it and pretend to be you); after that it is free again.
//   users[id].usernameChangedAt · D.nameHolds = { oldname: { userId, until } }
const NAME_EVERY = 14 * 86400e3;
const nameHeldFor = (name, uid) => {
  const h = (D.nameHolds ||= {})[String(name || '').trim().toLowerCase()];
  if (!h) return false;
  if (h.until < Date.now() || !D.users[h.userId] || D.users[h.userId].deleted) { delete D.nameHolds[String(name).trim().toLowerCase()]; return false; }
  return h.userId !== uid;
};
const findByName = (name) => {
  const n = String(name || '').trim().toLowerCase();
  return Object.values(D.users).find((u) => u.username.toLowerCase() === n);
};
const normEmail = (v) => String(v || '').trim().toLowerCase();
const validEmail = (e) => e.length <= 254 && /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(e);
// throwaway inboxes (yopmail and the like) can't prove anything: see server/disposable.js
let throwawayCheck = null;
const throwaway = (e) => (throwawayCheck ||= require('./disposable')(fileConfig.disposableEmails))(e);
const findByEmail = (email) => {
  const e = normEmail(email);
  return e ? Object.values(D.users).find((u) => u.email === e) : undefined;
};
const findByLogin = (v) => (String(v || '').includes('@') ? findByEmail(v) : findByName(v));
const maskEmail = (e) => e.replace(/^(.)(.*)(@.*)$/, (_, a, b, c) => a + '*'.repeat(Math.min(Math.max(b.length, 2), 6)) + c);
const lang = (req) => (!LOCK.englishOnly && req.body?.lang === 'tr' ? 'tr' : 'en');
const clientIp = (req) => String(req.headers['cf-connecting-ip'] || req.socket.remoteAddress || '');

// ---------------------------------------------------------------- IP bans
// We never keep anyone's IP address. What we keep is a fingerprint of the network they connect from: the address
// run through a keyed hash (the key is random and stays on this server), so two connections from the same network
// give the same fingerprint but the address cannot be read back from it. It is saved on each login ("session") and
// as the account's last network (user.ipk), and exists only so a ban can also block the network.
//   D.ipBans[fingerprint] = { userId, by, at, until, reason }
// A blocked network cannot create accounts, log in or connect. ReTidl staff are never blocked this way.
// Every ReTidl ban blocks the networks, devices and email of the account too (guard.js). Network blocks end after
// "network.ipBanMaxDays" (default 365): addresses get handed to other people in the end; device and email blocks
// last as long as the ban.
D.ipBans ||= {};
D.banCards ||= {};
// who first made each sticker, whoever has a copy now: D.stickerMakers[url] = { by, at, serverId } (the picture's file
// name comes from its content, so the same picture uploaded again is the same sticker). serverId: a server's sticker,
// which can't go on a profile. Stickers from before this are filled in here, the oldest counting.
D.stickerMakers ||= {};
[...Object.values(D.servers || {}).flatMap((s) => (s.stickers || []).map((x) => ({ x, serverId: s.id, by: x.by }))),
  ...Object.values(D.users || {}).flatMap((u) => (u.stickers || []).map((x) => ({ x, serverId: null, by: x.by || u.id })))]
  .sort((a, b) => (a.x.at || 0) - (b.x.at || 0))
  .forEach(({ x, serverId, by }) => { D.stickerMakers[x.url] ||= { by, at: x.at || 0, serverId }; });
function fileConfigEarly() { try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'accord.config.json'), 'utf8')); } catch { return {}; } }
function ipKey(headers, remote) {
  let ip = String(headers?.['cf-connecting-ip'] || remote || '').replace(/^::ffff:/, '').trim();
  if (!ip || isPrivateIp(ip)) return null; // (this PC or the home network: never banned)
  if (ip.includes(':')) ip = ip.toLowerCase().split(':').slice(0, 4).join(':'); // IPv6: the /64 the device sits in
  if (!D.settings.ipSecret) { D.settings.ipSecret = crypto.randomBytes(32).toString('hex'); store.save(); }
  return crypto.createHmac('sha256', D.settings.ipSecret).update(ip).digest('hex').slice(0, 32);
}
function ipBan(key) {
  const b = key && D.ipBans[key];
  if (!b) return null;
  if (b.until <= Date.now()) { delete D.ipBans[key]; store.save(); return null; }
  return b;
}
/**
 * stops a request from a blocked network or device, a VPN, or a blocked email (staff accounts are never stopped).
 * The app sends its device id and fingerprint as x-device / x-fp; the "utd" cookie is the server's own device id.
 */
function networkBlock(req, u, action = 'login', email = null) {
  guard.check({ ip: clientIp(req), ipk: ipKey(req.headers, req.socket.remoteAddress), headers: req.headers, device: req.headers['x-device'], fp: req.headers['x-fp'], tz: req.headers['x-tz'], uid: u?.id, email, action });
}
/** the server's own device id for this browser (a cookie that only this server reads) */
function deviceCookie(req, res) {
  if (guard?.cookieOf(req.headers)) return;
  res.cookie('utd', crypto.randomBytes(16).toString('hex'), { httpOnly: true, sameSite: 'lax', secure: req.secure || req.headers['x-forwarded-proto'] === 'https' || !!req.headers['cf-connecting-ip'], maxAge: 5 * 365 * 86400e3, path: '/' });
}
const ipBans = {
  /** block everything this account is known by (networks, devices, email…). `except`: the moderator's own network */
  add(userId, by, until, reason, except) {
    const extra = Object.keys(D.tokens).filter((t) => D.tokens[t] === userId).map((t) => D.sessions[t]?.ipk);
    return guard.banAll(userId, by, until, reason, except, extra);
  },
  remove(userId) { return guard.liftAll(userId); },
  /** when the latest network block made for this account ends (0 = none) */
  until: (userId) => Math.max(0, ...Object.entries(D.ipBans).filter(([k, b]) => b.userId === userId && ipBan(k)).map(([, b]) => b.until)),
};

// ---------------------------------------------------------------- email codes
// One-time 6-digit codes for sign-up, code login, 2FA and adding an email. Codes are hashed, expire
// after 10 minutes and allow 5 guesses. Each pending code is identified by a random "ticket".
const tickets = new Map(); // ticket -> { kind, email, uid, data, codeHash, expires, attempts, lang, sentAt }
const sendLog = new Map(); // email -> [send timestamps]
const hashCode = (c) => crypto.createHash('sha256').update(String(c)).digest('hex');
setInterval(() => {
  const now = Date.now();
  for (const [t, x] of tickets) if (x.expires < now) tickets.delete(t);
  for (const [e, l] of sendLog) if (!l.some((ts) => now - ts < 3600e3)) sendLog.delete(e);
}, 60000).unref();

async function sendCode(entry) {
  const now = Date.now();
  const log = (sendLog.get(entry.email) || []).filter((ts) => now - ts < 3600e3);
  const last = log[log.length - 1];
  if (last && now - last < 30000) fail(`Please wait ${Math.ceil((30000 - (now - last)) / 1000)} seconds before requesting another code.`);
  if (log.length >= 8) fail('Too many codes requested. Try again in an hour.');
  const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
  await mail.send({ to: entry.email, ...mail.codeEmail(entry.kind, code, entry.lang, entry.vars) });
  log.push(now);
  sendLog.set(entry.email, log);
  // parents may not read their email right away: their code lasts an hour
  Object.assign(entry, { codeHash: hashCode(code), expires: now + (entry.kind === 'parent' ? 60 : 10) * 60e3, attempts: 0, sentAt: now });
}
async function issueCode(entry) {
  const ticket = crypto.randomBytes(24).toString('hex');
  await sendCode(entry);
  tickets.set(ticket, entry);
  return ticket;
}
function useTicket(ticket, code, kinds) {
  const x = tickets.get(String(ticket || ''));
  if (!x || !kinds.includes(x.kind) || x.expires < Date.now()) fail('This code has expired. Request a new one.');
  if (x.codeHash !== hashCode(String(code || '').replace(/\D/g, ''))) {
    if (++x.attempts >= 5) { tickets.delete(ticket); fail('Too many wrong codes. Request a new one.'); }
    fail('That code is incorrect.');
  }
  return x;
}

// Failed-login throttle: 10 wrong passwords per account, 60 per network (schools share one IP), per 15 minutes.
const loginFails = new Map(); // key -> [timestamps]
function checkLoginThrottle(keys) {
  const now = Date.now();
  for (const k of keys) {
    const l = (loginFails.get(k) || []).filter((t) => now - t < 15 * 60e3);
    loginFails.set(k, l);
    if (l.length >= (k.startsWith('ip:') ? 60 : 10)) fail('Too many login attempts. Try again in a few minutes.');
  }
}
const noteLoginFail = (keys) => { for (const k of keys) loginFails.get(k)?.push(Date.now()); };
// Sign-ups: at most 5 new accounts per IP per hour.
const signups = new Map();
function checkSignupThrottle(ip) {
  const now = Date.now();
  const l = (signups.get(ip) || []).filter((t) => now - t < 3600e3);
  signups.set(ip, l);
  if (l.length >= 5) fail('Too many accounts created from this network. Try again later.');
}

// Wrap an async route so fail() becomes a JSON error.
const route = (fn) => async (req, res) => {
  try {
    res.json((await fn(req, res)) || { ok: true });
  } catch (e) {
    if (!e.expose) console.error('[auth]', e);
    res.status(400).json({ error: e.expose ? e.message : 'Something went wrong.', field: e.field, ...(e.data || {}) });
  }
};
const failField = (msg, field) => { const e = new Error(msg); e.expose = true; e.field = field; throw e; };
// Sign-up, step by step (in the log every 10 minutes when anything happened): how many sent the form, how many the
// human check stopped, how many got a code, how many typed it and have an account, and the most common errors
// Sign-up forgives what people type (the log showed most sign-ups lost to these): Turkish letters and spaces in a
// username become plain ones ("Çağrı Yılmaz" -> "Cagri_Yilmaz"), and the usual email slips are put right
// ("ali@gmail" -> "ali@gmail.com", "gmial.com" -> "gmail.com"). The code screen shows the email it went to.
const TR_PLAIN = { ç: 'c', ğ: 'g', ı: 'i', İ: 'I', ö: 'o', ş: 's', ü: 'u', Ç: 'C', Ğ: 'G', Ö: 'O', Ş: 'S', Ü: 'U' };
const cleanUsername = (v) => String(v || '').trim().replace(/[çğıİöşüÇĞÖŞÜ]/g, (ch) => TR_PLAIN[ch]).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[\s-]+/g, '_').replace(/[^a-zA-Z0-9_.]/g, '').replace(/_+/g, '_').replace(/^[_.]+|[_.]+$/g, '').slice(0, 32);
const MAIL_FIX = {
  gmail: 'gmail.com', gmial: 'gmail.com', gmai: 'gmail.com', gamil: 'gmail.com', gmal: 'gmail.com', gnail: 'gmail.com',
  'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmail.om': 'gmail.com', 'gmail.comm': 'gmail.com', 'gmail.com.tr': 'gmail.com',
  'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gmaill.com': 'gmail.com',
  hotmail: 'hotmail.com', hotmial: 'hotmail.com', 'hotmail.co': 'hotmail.com', 'hotmail.con': 'hotmail.com', 'hotmial.com': 'hotmail.com', 'hotmal.com': 'hotmail.com',
  outlook: 'outlook.com', 'outlook.con': 'outlook.com', 'outlok.com': 'outlook.com', icloud: 'icloud.com', 'icloud.con': 'icloud.com', 'iclod.com': 'icloud.com',
  yahoo: 'yahoo.com', 'yahoo.con': 'yahoo.com', 'yaho.com': 'yahoo.com', yandex: 'yandex.com', 'yandex.con': 'yandex.com',
};
const fixEmail = (e) => { const m = /^([^@]+)@([^@]+)$/.exec(String(e || '').replace(/\s+/g, '')); return m ? `${m[1]}@${MAIL_FIX[m[2]] || m[2]}` : e; };
const funnel = { form: 0, human: 0, coded: 0, made: 0, codeWrong: 0, errors: {}, taken: {} };
const funnelErr = (e) => { const k = (e.field ? e.field + ': ' : '') + String(e.message || '').slice(0, 60); funnel.errors[k] = (funnel.errors[k] || 0) + 1; };
setInterval(() => {
  if (!funnel.form && !funnel.made && !funnel.codeWrong) return;
  const top = Object.entries(funnel.errors).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, n]) => `${k} ×${n}`).join(' | ');
  const taken = Object.entries(funnel.taken).map(([k, n]) => `${k} ×${n}`).join(', ');
  console.log(`[signup] form=${funnel.form} human-check-failed=${funnel.human} code-sent=${funnel.coded} account-made=${funnel.made} wrong-code=${funnel.codeWrong}${top ? ' · errors: ' + top : ''}${taken ? ' · the taken emails belong to: ' + taken : ''}`);
  Object.assign(funnel, { form: 0, human: 0, coded: 0, made: 0, codeWrong: 0, errors: {}, taken: {} });
}, 10 * 60e3).unref();
// Turnstile: the form sends the widget's token as "captcha"; each token works once
// Where the check can't run (some phones, inside the app): the app opens /human in the phone's real browser with a random
// `state`, the check is passed there, and the app, which keeps asking /api/human/check, then sends "pass:<state>" instead.
const humanPasses = new Map(); // state -> { action, until }
const HUMAN_ACTIONS = ['signup', 'login', 'login_code'];
const humanState = (v) => (/^[a-f0-9]{32}$/.test(String(v || '')) ? String(v) : null);
async function requireHuman(req, action, msg = "Please confirm you're human and try again.") {
  const passed = /^pass:/.test(req.body.captcha || '') && humanPasses.get(humanState(String(req.body.captcha).slice(5)));
  if (passed && passed.action === action && passed.until > Date.now()) return; // (good for 10 minutes: a wrong password or a taken name can be tried again)
  const r = await turnstile.verify(req.body.captcha, action, clientIp(req));
  if (r.ok) return;
  if (r.reason !== 'missing') console.warn(`[turnstile] ${action} rejected: ${r.reason}`);
  const e = new Error(msg); e.expose = true; e.field = 'captcha'; e.data = { captcha: true };
  throw e;
}

// ---------------------------------------------------------------- sign-up / login
const TERMS_VERSION = '2026-11-06'; // bump when /terms or /privacy change materially

app.get('/human', (req, res) => {
  const action = HUMAN_ACTIONS.includes(req.query.a) ? req.query.a : null, state = humanState(req.query.s), tr = req.query.l !== 'en';
  if (!action || !state) return res.status(400).type('text').send('This link is not valid.');
  res.set('Cache-Control', 'no-store').type('html').send(`<!doctype html><html lang="${tr ? 'tr' : 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ReTidl</title>
<style>body{margin:0;min-height:100vh;display:grid;place-content:center;gap:16px;padding:24px;text-align:center;font:16px system-ui,sans-serif;background:#0c0a14;color:#f2f3f5}</style>
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js?onload=go&render=explicit" async defer></script></head>
<body><h2 id="t">${tr ? 'Güvenlik kontrolü' : 'Security check'}</h2><div id="w"></div>
<script>function go(){turnstile.render('#w',{sitekey:${JSON.stringify(turnstile.siteKey)},action:${JSON.stringify(action)},callback:function(tok){fetch('/api/human',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({state:${JSON.stringify(state)},action:${JSON.stringify(action)},captcha:tok})}).then(function(r){return r.json()}).then(function(x){document.getElementById('w').remove();document.getElementById('t').textContent=x.error?x.error:${JSON.stringify(tr ? 'Tamam! ReTidl uygulamasına dönebilirsin.' : 'Done! You can go back to the ReTidl app.')};})}})}</script></body></html>`);
});
app.post('/api/human', route(async (req) => {
  const state = humanState(req.body?.state), action = HUMAN_ACTIONS.includes(req.body?.action) ? req.body.action : null;
  if (!state || !action) fail('This link is not valid.');
  await requireHuman(req, action);
  for (const [k, v] of humanPasses) if (v.until < Date.now()) humanPasses.delete(k);
  if (humanPasses.size < 20000) humanPasses.set(state, { action, until: Date.now() + 10 * 60e3 });
  return { ok: true };
}));
app.post('/api/human/check', route(async (req) => ({ passed: humanPasses.has(humanState(req.body?.state)) })));

// ---------------------------------------------------------------- website support form (no account)
const supportSends = new Map(); // ip -> [timestamps]
// Emails to support@ / destek@untidl.com, received by Resend (Domains → untidl.com → Receiving): Resend calls this
// webhook (event "email.received", signed: Svix headers, secret in accord.config.json email.webhookSecret or
// RESEND_WEBHOOK_SECRET), then the email itself is fetched from Resend's API (mail.received). It becomes a support
// ticket (safety.emailTicket); the sender gets "we got it" with the ticket's number; answers to our emails go on their
// ticket again.
const WEBHOOK_SECRET = process.env.RESEND_WEBHOOK_SECRET || (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'accord.config.json'), 'utf8')).email?.webhookSecret || ''; } catch { return ''; } })();
const INBOXES = [`support@${SITE_HOST}`, `destek@${SITE_HOST}`];
const inboundSends = new Map(); // sender -> [times] (at most 10 an hour each)
const inboundSeen = new Set();  // email ids already made into tickets (Resend may call again)
/** Svix's signature: HMAC-SHA256 of "id.timestamp.body" with the secret (after "whsec_", base64), any "v1,…" may match */
function svixOk(req) {
  const id = String(req.headers['svix-id'] || ''), ts = String(req.headers['svix-timestamp'] || ''), sigs = String(req.headers['svix-signature'] || '');
  if (!WEBHOOK_SECRET || !id || !ts || !sigs || Math.abs(Date.now() / 1000 - Number(ts)) > 600) return false;
  const key = Buffer.from(WEBHOOK_SECRET.replace(/^whsec_/, ''), 'base64');
  const want = crypto.createHmac('sha256', key).update(`${id}.${ts}.${req.body.toString('utf8')}`).digest();
  return sigs.split(' ').some((s) => { const [v, b64] = s.split(','); if (v !== 'v1' || !b64) return false; const got = Buffer.from(b64, 'base64'); return got.length === want.length && crypto.timingSafeEqual(got, want); });
}
resendWebhook = async (req, res) => {
  try {
    if (!Buffer.isBuffer(req.body)) { console.error('[mail-in] webhook body was not raw'); return res.status(400).end(); }
    if (!svixOk(req)) { console.error('[mail-in] webhook signature did not match (is email.webhookSecret the one Resend shows, and was the server restarted?)'); return res.status(401).end(); }
    const ev = JSON.parse(req.body.toString('utf8'));
    if (ev.type !== 'email.received') return res.json({ ok: true });
    const d = ev.data || {};
    const to = [...(d.to || []), ...(d.received_for || [])].map((x) => String(x).toLowerCase().replace(/^.*</, '').replace(/>.*$/, '').trim());
    const box = INBOXES.find((x) => to.includes(x));
    if (!box || !d.email_id) return res.json({ ok: true, skipped: 'not ours' });
    if (inboundSeen.has(d.email_id)) return res.json({ ok: true, skipped: 'already a ticket' });
    // (the email itself from Resend's API; if that fails, still a ticket from what the webhook says, so nothing is lost)
    let m, why = '';
    try { m = await mail.received(d.email_id); } catch (e) {
      why = e.message;
      console.error('[mail-in] could not load the email from Resend:', why, '(the API key needs "Full access" to read received emails)');
      m = { from: d.from, subject: d.subject, text: '', headers: {}, attachments: d.attachments };
    }
    const email = normEmail(m.from || d.from || '');
    if (!validEmail(email)) return res.json({ ok: true, skipped: 'sender' });
    // (never answer machines: our own mail, bounces, auto-replies, mailing lists; that is how mail loops start)
    const H = Object.fromEntries(Object.entries(m.headers || {}).map(([k, v]) => [k.toLowerCase(), String(v).toLowerCase()]));
    if (/@untidl\.com$/.test(email) || /^(mailer-daemon|postmaster|no-?reply)@/.test(email) || (H['auto-submitted'] && H['auto-submitted'] !== 'no') || /bulk|junk|list|auto_reply/.test(H.precedence || '') || H['list-id'] || /^(auto|otomatik)/i.test(m.subject || '')) return res.json({ ok: true, skipped: 'auto' });
    const now = Date.now(), times = (inboundSends.get(email) || []).filter((x) => now - x < 3600e3);
    if (times.length >= 10) return res.json({ ok: true, skipped: 'rate' });
    times.push(now); inboundSends.set(email, times);
    // (the new part only: the quoted older emails under "On … wrote:" / "… şunu yazdı:" and "> " lines are left out)
    let text = m.text || String(m.html || '').replace(/<(br|\/p|\/div)[^>]*>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    const cut = text.search(/^(On .+ wrote:|.+ tarihinde,? .+ (şunu )?yazdı:|-{2,} ?Original Message|-{2,} ?Orijinal ileti|From: .+@)/m);
    if (cut > 0) text = text.slice(0, cut);
    text = text.split('\n').filter((l) => !/^>/.test(l)).join('\n').replace(/\n{3,}/g, '\n\n').trim();
    const name = /^\s*"?([^"<]+?)"?\s*</.exec(m.headers?.from || m.headers?.From || '')?.[1] || '';
    const inbox = box.startsWith('destek@') ? 'destek' : 'support';
    if (why) text = `[The text of this email could not be loaded from Resend (${why}). Read it in Resend → Emails → Receiving.]`;
    const { ticket, isNew } = safety.emailTicket({ email, name, inbox, subject: str(m.subject || d.subject || '', 100), text, files: (m.attachments || d.attachments || []).length });
    inboundSeen.add(d.email_id); // (only once it is a ticket: a failed try is tried again by Resend)
    if (inboundSeen.size > 2000) inboundSeen.delete(inboundSeen.values().next().value);
    if (isNew) mail.send({ to: email, ...mail.ticketReceivedEmail(ticket.number, ticket.subject, ticket.guest.lang), replyTo: box }).catch((e) => console.error('[mail-in] ack failed', e.message));
    res.json({ ok: true, ticket: ticket.number });
  } catch (e) {
    console.error('[mail-in]', e.message);
    res.status(500).json({ ok: false }); // (Resend tries again later)
  }
};

app.post('/api/support', route(async (req) => {
  const b = req.body || {};
  const M = (en, tr) => (b.lang === 'tr' ? tr : en); // the website has no translation layer: answer in its language
  if (b.website) return { ok: true }; // hidden field only bots fill in
  const ip = clientIp(req);
  const now = Date.now();
  const recent = (supportSends.get(ip) || []).filter((t) => now - t < 3600e3);
  if (recent.length >= 3) fail(M('You have sent a lot of requests. Please try again in an hour.', 'Çok fazla talep gönderdin. Lütfen bir saat sonra tekrar dene.'));
  const email = normEmail(b.email);
  if (!validEmail(email)) failField(M('Please enter a valid email address.', 'Geçerli bir e-posta adresi gir.'), 'email');
  const category = String(b.category || 'other');
  const subject = str(b.subject, 100);
  const text = str(b.text, 2000);
  const username = str(b.username, 32).replace(/^@/, '').toLowerCase();
  const school = str(b.school, 100);
  const className = str(b.className, 40);
  if (category === 'ambassador') {
    if (!username || !findByName(username)) failField(M('Enter the username of your ReTidl account. Create an account first if you do not have one.', 'ReTidl hesabının kullanıcı adını gir. Hesabın yoksa önce bir tane oluştur.'), 'username');
    if (!school) failField(M('Please write the name of your school.', 'Okulunun adını yaz.'), 'school');
    if (!className) failField(M('Please write your class.', 'Sınıfını yaz.'), 'className');
  }
  if (!subject) failField(M('Please add a subject.', 'Bir konu ekle.'), 'subject');
  if (!text) failField(M('Please describe your problem.', 'Mesajını yaz.'), 'text');
  await requireHuman(req, 'support', M("Please confirm you're human and try again.", 'Lütfen insan olduğunu doğrula ve tekrar dene.'));
  recent.push(now);
  supportSends.set(ip, recent);
  const t = safety.createGuestTicket({ category, email, subject, text, username, school, className, lang: b.lang });
  return { ok: true, number: t.number };
}));

app.post('/api/register', route(async (req, res) => {
  funnel.form++;
  try { return await register(req, res); } catch (e) { funnelErr(e); throw e; }
}));
async function register(req, res) {
  deviceCookie(req, res);
  networkBlock(req, null, 'signup', String(req.body.email || '').includes('@') ? normEmail(req.body.email) : null);
  const username = cleanUsername(req.body.username);
  const email = fixEmail(normEmail(req.body.email));
  const password = String(req.body.password || '');
  const displayName = String(req.body.displayName || '').trim().slice(0, 32) || String(req.body.username || '').trim().slice(0, 32); // (the name as typed, with its Turkish letters, is kept as the display name)
  // dev mode (Ctrl+6 on the sign-up screen): test accounts don't get the Early Supporter badge or use up a spot
  const dev = req.body.dev === true;
  // age: 13 or older, or 10-12 with a parent's consent (then the email is the parent's and the code goes to them)
  const ageGroup = req.body.ageGroup;
  if (ageGroup === '10-12') failField('You must be 13 or older to make an account.', 'age'); // (no new 10-12 accounts; the old ones stay)
  if (ageGroup !== '13+') failField('Please choose your age.', 'age');
  // the date of birth asked at sign-up (YYYY-MM-DD): checked here too, and kept with the account (users[id].birthDate)
  let birthDate = null;
  if (typeof req.body.birth === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.birth)) {
    const [by, bm, bd] = req.body.birth.split('-').map(Number);
    const d = new Date(Date.UTC(by, bm - 1, bd));
    if (d.getUTCFullYear() !== by || d.getUTCMonth() !== bm - 1 || d.getUTCDate() !== bd) failField('Please enter your date of birth.', 'age');
    const now = new Date();
    const years = now.getUTCFullYear() - by - (now.getUTCMonth() + 1 < bm || (now.getUTCMonth() + 1 === bm && now.getUTCDate() < bd) ? 1 : 0);
    if (years < 13) failField('You must be 13 or older to make an account.', 'age');
    if (years > 120) failField('Please enter your date of birth.', 'age');
    birthDate = req.body.birth;
  }
  const child = ageGroup === '10-12';
  if (child && !validEmail(email)) failField("Enter your parent's email address.", 'email');
  // an ambassador code can be added (optional), next to the email: never instead of it (every account has a checked email)
  const kidCode = String(req.body.ambassadorCode || '').trim().toUpperCase();
  let kidAmb = kidCode && !D.ambassadorCodes?.[kidCode]?.disabled ? D.ambassadorCodes?.[kidCode] : null;
  if (kidAmb && kidAmb.maxUses && kidAmb.uses >= kidAmb.maxUses) kidAmb = null; // (used up: as if none was typed)
  // (not an ambassador code: never a reason to stop someone signing up. A friend's invite code typed there is used as
  // one; anything else is left out)
  let refCode = String(req.body.ref || '').trim();
  if (kidCode && !kidAmb && !refCode) { try { if (refs.check(kidCode)) refCode = kidCode; } catch { /* not an invite code either */ } }
  // (an ambassador code in the email box used to make an account with no email at all: not any more)
  if (email && !email.includes('@') && D.ambassadorCodes?.[email.toUpperCase()]) failField('Enter your email address. Put the ambassador code in its own box below.', 'email');
  const amb = null;
  if (!validEmail(email)) failField('Please enter a valid email address.', 'email');
  if (throwaway(email)) failField('This email provider is not allowed. Use a real email address (like Gmail or Outlook).', 'email');
  if (!/^[a-zA-Z0-9_.]{2,32}$/.test(username)) failField('Username must be 2-32 characters: letters, numbers, _ and . only.', 'username');
  if (reservedName(username)) failField(STAFF_NAME, 'username');
  if (reservedName(displayName)) failField(STAFF_NAME, 'displayName');
  if (password.length < 6) failField('Password must be at least 6 characters.', 'password');
  const taken = findByEmail(email);
  if (taken) {
    const kind = taken.underage ? (taken.ageFailed ? 'age-closed (2 failed scans)' : 'locked as under 13') : safety.bannedInfo(taken) ? 'banned' : taken.deactivated ? 'deactivated' : (ageLock.gateMode?.(taken.id) ? 'waiting for the age check' : 'normal');
    funnel.taken[kind] = (funnel.taken[kind] || 0) + 1;
    failField('This email is already registered.', 'email');
  }
  if (findByName(username) || nameHeldFor(username)) failField('Username is unavailable. Try adding numbers or punctuation.', 'username');
  if (req.body.agree !== true) failField('You need to agree to the Terms of Service and Privacy Policy.', 'agree');
  let refBy = null; // a friend's invite code (optional; a wrong one is left out, it never stops the sign-up)
  // the ad link they came from on the website (?ref=<tag>): anything else is left out
  const adRef = /^[a-z0-9-]{1,40}$/.test(String(req.body.adRef || '')) ? req.body.adRef : null;
  try { refBy = refs.check(refCode); } catch { refBy = null; }
  try { await requireHuman(req, 'signup'); } catch (e) { funnel.human++; throw e; }
  if (amb) {
    // ambassador code: account right away, no email needed (the code's use limit replaces the IP limit)
    amb.uses++;
    const id = createUser({ username, displayName, ...hashPassword(password), email: null, ambassadorCode: amb.code, invitedBy: amb.owner || amb.createdBy, dev, birthDate, ref: adRef });
    refs.joined(id, refBy);
    return { token: newToken(id, req) };
  }
  checkSignupThrottle(clientIp(req));
  const ticket = await issueCode({ kind: child ? 'parent' : 'signup', email, lang: lang(req), vars: { username }, data: { username, displayName, child, dev, ambassadorCode: kidAmb?.code, refBy, adRef, news: req.body.news === true, birthDate, ...hashPassword(password) } });
  funnel.coded++;
  return { ticket, email: maskEmail(email), parent: child };
}

app.post('/api/register/verify', route(async (req) => {
  networkBlock(req, null, 'signup');
  let x;
  try { x = useTicket(req.body.ticket, req.body.code, ['signup', 'parent']); } catch (e) { funnel.codeWrong++; throw e; }
  networkBlock(req, null, 'signup', x.email);
  const { username, displayName, salt, hash, child, ambassadorCode, dev } = x.data;
  if (findByEmail(x.email)) failField('This email is already registered.', 'email');
  if (findByName(username) || nameHeldFor(username)) failField('Username is unavailable. Try adding numbers or punctuation.', 'username');
  tickets.delete(req.body.ticket);
  signups.get(clientIp(req))?.push(Date.now());
  // 10-12: the parent entered the code we emailed them = their consent. Kept as a record.
  const parentConsent = child ? { email: x.email, at: Date.now(), ip: clientIp(req) } : undefined;
  // the code is only used up once the account really exists (it may have been deleted or filled up meanwhile)
  const amb = ambassadorCode ? D.ambassadorCodes?.[ambassadorCode] : null;
  const ambOk = amb && !(amb.maxUses && amb.uses >= amb.maxUses);
  if (ambOk) amb.uses++;
  const id = createUser({ username, displayName, salt, hash, email: x.email, parentConsent, dev, news: x.data.news, birthDate: x.data.birthDate, ref: x.data.adRef, ...(ambOk ? { ambassadorCode: amb.code, invitedBy: amb.owner || amb.createdBy } : {}) });
  // the new account remembers its device and network, and is listed in Ban Evasion if it looks like a banned one
  guard.check({ ip: clientIp(req), ipk: ipKey(req.headers, req.socket.remoteAddress), headers: req.headers, device: req.headers['x-device'], fp: req.headers['x-fp'], uid: id, action: 'signup' }, { soft: true });
  refs.joined(id, x.data.refBy);
  funnel.made++;
  return { token: newToken(id, req) };
}));
function createUser({ username, displayName, salt, hash, email, ambassadorCode, invitedBy, parentConsent, dev, news, birthDate, ref }) {
  const id = store.id();
  D.users[id] = {
    id,
    username: username.toLowerCase(),
    displayName: displayName || null,
    email: email || null,
    ambassadorCode: ambassadorCode || undefined,
    invitedBy: invitedBy || undefined, // the ambassador whose code they used
    ageGroup: parentConsent ? '10-12' : undefined, // 10-12 year olds: account email is the parent's
    parentConsent, // { email, at, ip }
    dev: dev || undefined, // test account made in dev mode: no Early Supporter badge
    newsEmails: news ? Date.now() : undefined, // ticked "It's okay to send me emails with ReTidl updates…" at sign-up
    ref: ref || undefined, // the ad link (?ref=<tag>) they came from on the website: Admin Panel → Ad Links
    birthDate: birthDate || undefined, // 'YYYY-MM-DD', from sign-up (only the account itself and the staff see it)
    salt, hash,
    avatar: null,
    avatarColor: COLORS[Math.floor(Math.random() * COLORS.length)],
    bannerColor: null,
    about: '',
    status: 'online',
    customStatus: '',
    createdAt: Date.now(),
    acceptedTermsAt: Date.now(),
    termsVersion: TERMS_VERSION,
  };
  joinOrder.set(id, joinOrder.size);
  if (!dev && joinOrder.get(id) !== 0) earlyOrder.set(id, earlyOrder.size); // (the founder is not an early supporter)
  autoJoin(id, { announce: true });
  store.save();
  return id;
}

// Username/email + password. With 2FA on, a code is emailed and the login finishes at /verify.
app.post('/api/login', route(async (req) => {
  const u = findByLogin(req.body.login ?? req.body.username);
  const keys = ['ip:' + clientIp(req), u ? 'u:' + u.id : 'n:' + String(req.body.login || '').toLowerCase()];
  checkLoginThrottle(keys);
  const fails = Math.max(...keys.map((k) => (loginFails.get(k) || []).filter((t) => Date.now() - t < 15 * 60e3).length));
  if (fails >= 3) await requireHuman(req, 'login');
  if (!u || u.deleted || !checkPassword(u, String(req.body.password || ''))) {
    noteLoginFail(keys);
    fail('Login or password is invalid.');
  }
  safety.loginBlock(u);
  networkBlock(req, u);
  if (u.totp) {
    const ticket = crypto.randomBytes(24).toString('hex');
    tickets.set(ticket, { kind: 'totp', uid: u.id, expires: Date.now() + 10 * 60e3, attempts: 0 });
    return { ticket, needTotp: true, canEmail: !!u.email };
  }
  if (u.twoFactor && u.email) {
    const ticket = await issueCode({ kind: '2fa', email: u.email, uid: u.id, lang: lang(req) });
    return { ticket, email: maskEmail(u.email), needCode: true };
  }
  const reactivated = safety.reactivate(u);
  return { token: newToken(u.id, req), reactivated };
}));

// Logging in to the app with a code: logged in on the phone's browser (every check done there), /appcode shows 15 digits
// (login:appcode), and pasting them in the app logs it in. Each works once, for 10 minutes.
const appCodes = new Map(); // code -> { uid, until }
app.post('/api/login/appcode', route(async (req) => {
  const keys = ['ip:' + clientIp(req)];
  checkLoginThrottle(keys);
  const code = String(req.body.code || '').replace(/\D/g, '');
  const x = appCodes.get(code);
  const u = x && x.until > Date.now() ? D.users[x.uid] : null;
  if (!u || u.deleted) {
    noteLoginFail(keys);
    fail('That code is not valid or has expired.');
  }
  safety.loginBlock(u);
  networkBlock(req, u);
  appCodes.delete(code);
  const reactivated = safety.reactivate(u);
  return { token: newToken(u.id, req), reactivated };
}));

// Username/email only: email a login code. Accounts with 2FA also need their password.
app.post('/api/login/code', route(async (req) => {
  await requireHuman(req, 'login_code');
  const u = findByLogin(req.body.login);
  if (!u || u.deleted) failField('No account with that username or email.', 'login');
  safety.loginBlock(u);
  networkBlock(req, u);
  if (!u.email) failField('This account has no email address yet. Log in with your password and add one in Settings.', 'login');
  const ticket = await issueCode({ kind: 'login', email: u.email, uid: u.id, lang: lang(req) });
  return { ticket, email: maskEmail(u.email), needPassword: !!u.twoFactor && !u.totp, needTotp: !!u.totp };
}));

app.post('/api/login/verify', route(async (req) => {
  const x = useTicket(req.body.ticket, req.body.code, ['login', '2fa']);
  const u = D.users[x.uid];
  if (!u) fail('This code has expired. Request a new one.');
  if (x.kind === 'login' && u.totp) {
    // email-code login on an account with an authenticator app: the app code is needed too
    const keys = ['ip:' + clientIp(req), 'u:' + u.id];
    checkLoginThrottle(keys);
    if (!secondFactor(u, req.body.totp)) { noteLoginFail(keys); failField('That authenticator code is incorrect.', 'totp'); }
  } else if (x.kind === 'login' && u.twoFactor) {
    const keys = ['ip:' + clientIp(req), 'u:' + u.id];
    checkLoginThrottle(keys);
    if (!checkPassword(u, String(req.body.password || ''))) { noteLoginFail(keys); failField('Password is incorrect.', 'password'); }
  }
  tickets.delete(req.body.ticket);
  safety.loginBlock(u);
  networkBlock(req, u);
  const reactivated = safety.reactivate(u);
  const token = newToken(u.id, req);
  // a code-only login may set a new password without the old one for 15 minutes (forgot password)
  if (x.kind === 'login' && (!u.twoFactor || u.totp)) D.sessions[token].viaCode = true;
  return { token, reactivated };
}));

// Authenticator app: a 6-digit code from the app, or one of the one-time backup codes
function secondFactor(u, code) {
  if (!u.totp || !code) return false;
  const at = totp.check(u.totp.secret, code, u.totp.lastStep ?? -1);
  if (at !== null) { u.totp.lastStep = at; store.save(); return true; }
  if (String(code).replace(/[^a-z0-9]/gi, '').length !== 8) return false;
  const i = u.totp.backup.indexOf(totp.hashBackup(code));
  if (i < 0) return false;
  u.totp.backup.splice(i, 1); // each backup code works once
  store.save();
  return true;
}
// No phone? After the right password, the second step can be an email code instead of the app code.
app.post('/api/login/totp/email', route(async (req) => {
  const x = tickets.get(String(req.body.ticket || ''));
  if (!x || x.kind !== 'totp' || x.expires < Date.now()) fail('This login has expired. Log in again.');
  const u = D.users[x.uid];
  if (!u?.email) fail('This account has no email address.');
  const ticket = await issueCode({ kind: '2fa', email: u.email, uid: u.id, lang: lang(req) });
  tickets.delete(req.body.ticket);
  return { ticket, email: maskEmail(u.email) };
}));
app.post('/api/login/totp', route(async (req) => {
  const x = tickets.get(String(req.body.ticket || ''));
  if (!x || x.kind !== 'totp' || x.expires < Date.now()) fail('This login has expired. Log in again.');
  const u = D.users[x.uid];
  if (!u?.totp) fail('This login has expired. Log in again.');
  const keys = ['ip:' + clientIp(req), 'u:' + u.id];
  checkLoginThrottle(keys);
  if (!secondFactor(u, req.body.code)) {
    noteLoginFail(keys);
    if (++x.attempts >= 5) tickets.delete(req.body.ticket);
    failField('That code is incorrect.', 'code');
  }
  tickets.delete(req.body.ticket);
  safety.loginBlock(u);
  networkBlock(req, u);
  const reactivated = safety.reactivate(u);
  return { token: newToken(u.id, req), reactivated };
}));

app.post('/api/code/resend', route(async (req) => {
  const x = tickets.get(String(req.body.ticket || ''));
  if (!x) fail('This code has expired. Request a new one.');
  await sendCode(x);
  return { ok: true };
}));

// ---------------------------------------------------------------- ICE / TURN
// Calls are peer-to-peer; phones on mobile data (and many routers) need a TURN relay.
// Configure in accord.config.json (project root) or environment variables:
//   { "turn": { "cloudflareKeyId": "...", "cloudflareApiToken": "..." } }       -> Cloudflare Realtime TURN
//   { "turn": { "urls": ["turn:host:3478"], "username": "...", "credential": "..." } } -> any TURN server
// accord.config.json (the keys: GIFs, payments, the call relay, lives…). A mistake in it used to make the server
// quietly ignore ALL of it. The usual mistakes are forgiven now (server/config.js; scripts/fixconfig.js writes the
// repaired file back), and anything else is said loudly in the log, with the line.
let fileConfig = {};
{
  const r = require('./config').readConfig(path.join(__dirname, '..', 'accord.config.json'));
  fileConfig = r.config;
  if (r.problem === 'fixed') console.warn(`[config] accord.config.json has mistakes (${r.first}); it was read anyway. Repair it for good with: node scripts/fixconfig.js`);
  else if (r.problem) console.error(`[config] accord.config.json could NOT be read, so none of its keys work (GIFs, payments, the call relay, lives…): ${r.problem}`);
}
// Cloudflare Realtime SFU for lives (server/lives.js): Cloudflare dashboard → Realtime → SFU → Create application
// (the keys can be under any of the names people use for them: realtime / sfu / calls / cloudflare / turn sections,
// "appId" / "appID" / "id" / "sfuAppId" and "appToken" / "appSecret" / "token" / "apiToken" / "secret" / "sfuAppToken")
const sfuKeys = (() => {
  const sections = [fileConfig.realtime, fileConfig.turn?.realtime, fileConfig.sfu, fileConfig.calls, fileConfig.cloudflare?.realtime, fileConfig.cloudflare?.sfu, fileConfig.cloudflare, fileConfig.turn, fileConfig.lives].filter((x) => x && typeof x === 'object');
  const pick = (names) => { for (const sec of sections) for (const n of names) if (typeof sec[n] === 'string' && sec[n].trim()) return [sec[n].trim(), n]; return ['', null]; };
  const [appId, idName] = pick(['appId', 'appID', 'app_id', 'sfuAppId', 'sfuAppID', 'realtimeAppId', 'callsAppId', 'id']);
  const [appToken, tokName] = pick(['appToken', 'appSecret', 'app_token', 'app_secret', 'sfuAppToken', 'sfuAppSecret', 'realtimeAppToken', 'callsAppSecret', 'token', 'apiToken', 'secret']);
  return { appId: process.env.CF_SFU_APP_ID || appId, appToken: process.env.CF_SFU_APP_TOKEN || appToken, idName, tokName };
})();
const SFU = { appId: sfuKeys.appId && sfuKeys.appToken ? sfuKeys.appId : '', appToken: sfuKeys.appId && sfuKeys.appToken ? sfuKeys.appToken : '' };
// what was found (names only, never the keys): in the server log at start
console.log(`[lives] Cloudflare SFU: ${SFU.appId ? `on (id from "${sfuKeys.idName || 'env'}", token from "${sfuKeys.tokName || 'env'}")` : `off: ${sfuKeys.appId ? 'the app id is there but not its token' : sfuKeys.appToken ? 'the token is there but not the app id' : 'no keys'} in accord.config.json (sections there: ${Object.keys(fileConfig).join(', ') || 'none'}). Lives go straight to viewers (25 at most) until then.`}`);
const TURN = {
  cfKeyId: process.env.CF_TURN_KEY_ID || fileConfig.turn?.cloudflareKeyId,
  cfToken: process.env.CF_TURN_API_TOKEN || fileConfig.turn?.cloudflareApiToken,
  urls: process.env.TURN_URLS ? process.env.TURN_URLS.split(',') : fileConfig.turn?.urls,
  username: process.env.TURN_USERNAME || fileConfig.turn?.username,
  credential: process.env.TURN_CREDENTIAL || fileConfig.turn?.credential,
};
let cfIceCache = { at: 0, servers: null };

// Cloudflare relay logins: fetched once when the server starts and refreshed in the background every 6 hours
// (they last 24), with one request to Cloudflare at a time. Before, the first people to join a call after a restart
// each waited for their own request; the app gave up after 3 seconds and joined without the relay, and since calls
// only use the relay (IP hiding) it could then never connect ("RTC Bağlanıyor" for good).
let cfFetching = null;
function fetchCfIce() {
  cfFetching ||= (async () => {
    try {
      const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${TURN.cfKeyId}/credentials/generate-ice-servers`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${TURN.cfToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ttl: 86400 }),
        signal: AbortSignal.timeout(8000),
      });
      const j = await r.json();
      const servers = [].concat(j.iceServers || []);
      if (servers.length) cfIceCache = { at: Date.now(), servers };
      else console.warn('[turn] Cloudflare returned no ICE servers:', r.status, j);
    } catch (e) {
      console.warn('[turn] Cloudflare TURN request failed:', e.message);
    } finally { cfFetching = null; }
  })();
  return cfFetching;
}
if (TURN.cfKeyId && TURN.cfToken) {
  setTimeout(fetchCfIce, 500);
  setInterval(() => { if (!cfIceCache.servers || Date.now() - cfIceCache.at > 6 * 3600e3) fetchCfIce(); }, 10 * 60e3).unref();
}
async function iceServers() {
  const list = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];
  if (TURN.urls?.length) list.push({ urls: TURN.urls, username: TURN.username, credential: TURN.credential });
  if (TURN.cfKeyId && TURN.cfToken) {
    if (!cfIceCache.servers) await fetchCfIce(); // (only before the first login arrived)
    else if (Date.now() - cfIceCache.at > 6 * 3600e3) fetchCfIce(); // (the old one still works meanwhile)
    if (cfIceCache.servers) list.push(...cfIceCache.servers);
  }
  const relay = list.length > 1;
  return { iceServers: list, relay, forceRelay: relay && FORCE_RELAY };
}

// Privacy: when a TURN relay exists, route all call media through it so participants never
// learn each other's IP. On by default; disable with { "privacy": { "forceRelay": false } }.
const FORCE_RELAY = process.env.FORCE_RELAY ? process.env.FORCE_RELAY !== '0' : fileConfig.privacy?.forceRelay !== false;
const relayConfigured = () => !!(TURN.urls?.length || (TURN.cfKeyId && TURN.cfToken && cfIceCache.servers));
// Remove every non-relay ICE candidate (host / srflx / prflx = real IPs) from signaling data.
const scrubRaddr = (line) => line.replace(/ raddr \S+ rport \d+/, ' raddr 0.0.0.0 rport 0');
function stripIps(data) {
  if (!FORCE_RELAY || !relayConfigured() || !data) return data;
  if (data.candidate) {
    const c = typeof data.candidate === 'string' ? data.candidate : data.candidate.candidate || '';
    if (c && !/ typ relay /.test(c)) return null;
    // relay candidates can still carry the real public IP as their related address
    if (typeof data.candidate === 'string') data.candidate = scrubRaddr(data.candidate);
    else if (data.candidate.candidate) data.candidate.candidate = scrubRaddr(data.candidate.candidate);
  }
  if (data.sdp?.sdp) {
    data.sdp.sdp = data.sdp.sdp.split(/\r?\n/).filter((l) => !l.startsWith('a=candidate:') || / typ relay /.test(l)).map(scrubRaddr).join('\r\n');
  }
  return data;
}

// ---------------------------------------------------------------- GIFs (KLIPY)
// Search/trending go through this server so the API key stays secret, and GIF files are
// streamed through /gif so KLIPY never sees visitors' IPs. Configure "klipy.apiKey".
const KLIPY_KEY = process.env.KLIPY_API_KEY || fileConfig.klipy?.apiKey || '';
const KLIPY_MEDIA = 'https://static.klipy.com/';
const { cleanCrop, cropAnim } = require('./animcrop');
const gifCache = new Map(); // "kind|q|page" -> { at, value }

function gifItem(it) {
  const f = it.file || {};
  const pick = (size, fmt) => f[size]?.[fmt]?.url ? f[size][fmt] : null;
  const full = pick('md', 'gif') || pick('hd', 'gif') || pick('sm', 'gif');
  const thumb = pick('sm', 'webp') || pick('sm', 'gif') || full;
  if (!full) return null;
  return { id: String(it.id), title: String(it.title || '').slice(0, 120), url: full.url, w: full.width, h: full.height, thumb: thumb.url, tw: thumb.width, th: thumb.height };
}

// KLIPY allows 100 requests a minute for the whole app, so: the same search is one request (case and spaces don't
// matter, searches are kept 6 hours and the trending list 30 minutes), the same request asked by many people at once
// is sent once, at most KLIPY_PER_MIN go out a minute, and after a "too many" answer we wait 30 seconds. Meanwhile
// an older copy is shown if there is one.
const KLIPY_PER_MIN = 90;
const klipySent = [];
let klipyPausedUntil = 0;
const klipyInFlight = new Map(); // key -> Promise
async function klipy(kind, uid, q, page) {
  if (!KLIPY_KEY) fail('GIFs are not set up on this server.');
  q = String(q || '').toLocaleLowerCase('tr').replace(/\s+/g, ' ').trim();
  const key = `${kind}|${q}|${page}`;
  const hit = gifCache.get(key);
  const fresh = kind === 'search' ? 6 * 3600e3 : 30 * 60e3;
  if (hit && Date.now() - hit.at < fresh) return hit.value;
  const now = Date.now();
  while (klipySent.length && now - klipySent[0] > 60e3) klipySent.shift();
  if (now < klipyPausedUntil || klipySent.length >= KLIPY_PER_MIN) {
    if (hit) return hit.value; // (an older copy is better than nothing)
    fail('GIF search is busy right now. Try again in a few seconds.');
  }
  if (klipyInFlight.has(key)) return klipyInFlight.get(key);
  const job = (async () => {
    klipySent.push(Date.now());
    const params = new URLSearchParams({
      // KLIPY wants a stable per-user id; send a hash so no real user id leaves the server
      customer_id: crypto.createHash('sha256').update('accord:' + uid).digest('hex').slice(0, 32),
      per_page: '24', page: String(page),
    });
    if (kind === 'search') params.set('q', q);
    let j;
    try {
      const r = await fetch(`https://api.klipy.com/api/v1/${KLIPY_KEY}/gifs/${kind}?${params}`, { signal: AbortSignal.timeout(8000) });
      if (r.status === 429) {
        klipyPausedUntil = Date.now() + 30e3;
        console.warn('[klipy] too many requests: pausing 30 s');
        if (hit) return hit.value;
        fail('GIF search is busy right now. Try again in a few seconds.');
      }
      j = await r.json();
      if (!r.ok || j.result === false) throw new Error(`status ${r.status}`);
    } catch (e) {
      if (e.expose) throw e;
      console.warn('[klipy]', kind, e.message);
      if (hit) return hit.value;
      fail('Could not load GIFs right now.');
    }
    const d = j.data || {};
    const value = { gifs: (d.data || []).filter((it) => it.type === 'gif').map(gifItem).filter(Boolean), hasNext: !!d.has_next, page };
    gifCache.set(key, { at: Date.now(), value });
    if (gifCache.size > 3000) gifCache.delete(gifCache.keys().next().value);
    return value;
  })().finally(() => klipyInFlight.delete(key));
  klipyInFlight.set(key, job);
  return job;
}

// /gif?u=<static.klipy.com url> — privacy proxy for GIF files (only KLIPY's CDN is allowed)
app.get('/gif', async (req, res) => {
  const u = String(req.query.u || '');
  if (!u.startsWith(KLIPY_MEDIA) || u.length > 400 || /[\s<>"]/.test(u)) return res.status(400).end();
  try {
    const r = await fetch(u, { signal: AbortSignal.timeout(60000) }); // (the limit covers the whole download: big GIFs on a slow line need more than a few seconds)
    if (!r.ok || !r.body) return res.status(502).end();
    const type = r.headers.get('content-type') || '';
    if (!/^image\/|^video\//.test(type)) return res.status(415).end();
    res.set({ 'Content-Type': type, 'Cache-Control': 'public, max-age=31536000, immutable' });
    if (r.headers.get('content-length')) res.set('Content-Length', r.headers.get('content-length'));
    // (the download can still break or run into the time limit half-way: that ends this one answer, nothing else)
    const body = require('stream').Readable.fromWeb(r.body);
    body.on('error', () => res.destroy());
    res.on('close', () => body.destroy());
    body.pipe(res);
  } catch {
    if (!res.headersSent) res.status(502).end(); else res.destroy();
  }
});

// ---------------------------------------------------------------- Emoji (Twemoji + shortcodes)
// Twemoji SVGs (jdecked/twemoji — Twitter's emoji, maintained on GitHub) are fetched once from the
// pinned release, cached on disk and served from here, so clients never contact a CDN.
const TWEMOJI_VERSION = 'v17.0.3';
const TWEMOJI_DIR = path.join(path.dirname(MEDIA), 'twemoji');
fs.mkdirSync(TWEMOJI_DIR, { recursive: true });
const twemojiPending = new Map();
const twemojiMissing = new Map(); // code -> when it was found missing (asked again after a day)
app.get('/twemoji/:code.svg', async (req, res) => {
  const code = req.params.code;
  if (!/^[0-9a-f]{2,6}(-[0-9a-f]{2,6}){0,10}$/.test(code)) return res.status(400).end();
  const gone = () => res.set('Cache-Control', 'public, max-age=86400').status(404).end();
  if (Date.now() - (twemojiMissing.get(code) || 0) < 86400e3) return gone();
  const file = path.join(TWEMOJI_DIR, code + '.svg');
  const send = () => res.set('Cache-Control', 'public, max-age=31536000, immutable').type('image/svg+xml').sendFile(file);
  if (fs.existsSync(file)) return send();
  try {
    if (!twemojiPending.has(code)) {
      twemojiPending.set(code, (async () => {
        const r = await fetch(`https://cdn.jsdelivr.net/gh/jdecked/twemoji@${TWEMOJI_VERSION}/assets/svg/${code}.svg`, { signal: AbortSignal.timeout(10000) });
        if (!r.ok) throw new Error(String(r.status));
        const svg = await r.text();
        if (!svg.startsWith('<svg')) throw new Error('not svg');
        fs.writeFileSync(file, svg);
      })().finally(() => setTimeout(() => twemojiPending.delete(code), 1000)));
    }
    await twemojiPending.get(code);
    send();
  } catch (e) {
    if (/^\d{3}$/.test(e.message)) { twemojiMissing.set(code, Date.now()); if (twemojiMissing.size > 5000) twemojiMissing.clear(); return gone(); }
    res.status(404).end(); // (a timeout: not remembered, it may work next time)
  }
});

// Emoji list for the picker + :shortcode: autocomplete (built once from emojibase-data).
// Shortcodes: iamcal (Slack/Discord style, e.g. :joy: :thumbsup:) + emojibase aliases + friendly extras.
let emojiJson = null;
const EXTRA_SHORTCODES = {
  '1F60A': ['happy'], '1F622': ['sad'], '1F602': ['lol'], '2764': ['love'], '1F620': ['angry'], '1F60E': ['cool'],
  '1F62D': ['cry'], '1F606': ['haha'], '1F914': ['hmm'], '1F44B': ['hi', 'hello'], '1F525': ['lit'], '1F389': ['party'],
  '1F480': ['dead'], '1F97A': ['please'], '1F634': ['sleep'], '1F92E': ['sick'], '1F644': ['eyeroll'], '1F921': ['clown'],
};
function buildEmojiJson() {
  const compact = require('emojibase-data/en/compact.json');
  const iamcal = require('emojibase-data/en/shortcodes/iamcal.json');
  const base = require('emojibase-data/en/shortcodes/emojibase.json');
  const list = [];
  for (const e of compact) {
    if (e.group === undefined || e.group === 2) continue; // skip bare components (skin tone swatches etc.)
    const codes = [...new Set([...[].concat(iamcal[e.hexcode] || []), ...[].concat(base[e.hexcode] || []), ...(EXTRA_SHORTCODES[e.hexcode] || [])])];
    if (!codes.length) codes.push(e.label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''));
    const item = { u: e.unicode, n: e.label, s: codes, g: e.group, o: e.order ?? 99999, k: (e.tags || []).join(' ') };
    if (e.skins?.length) item.t = e.skins.slice(0, 5).map((x) => x.unicode); // light → dark skin tones
    list.push(item);
  }
  list.sort((a, b) => a.o - b.o);
  return JSON.stringify(list.map(({ o, ...x }) => x));
}
app.get('/vendor/qrcode.js', (_req, res) => res.set('Cache-Control', 'public, max-age=604800').sendFile(path.join(__dirname, '..', 'node_modules', 'qrcode-generator', 'qrcode.js')));
app.get('/vendor/jsQR.js', (_req, res) => res.set('Cache-Control', 'public, max-age=604800').sendFile(path.join(__dirname, '..', 'node_modules', 'jsqr', 'dist', 'jsQR.js')));
app.use('/vendor/twemoji', express.static(path.join(__dirname, '..', 'node_modules', '@twemoji', 'api', 'dist'), { maxAge: '7d' }));
app.get('/api/emoji.json', (_req, res) => {
  emojiJson ||= buildEmojiJson();
  res.set('Cache-Control', 'public, max-age=86400').type('application/json').send(emojiJson);
});

// What happens to call set-up messages (offers / answers / candidates): counts only, logged once a minute as
// "[rtc-signals] offer:sent=12 offer:drop:receiver-not-in-voice=3 …", to find calls that never connect.
const rtcCounts = new Map();
const heldSignals = new Map(); // userId -> [{ at, from, data }]   (see rtc:signal)
setInterval(() => { for (const [k, q] of heldSignals) { const keep = q.filter((x) => Date.now() - x.at < 20e3); if (keep.length) heldSignals.set(k, keep); else heldSignals.delete(k); } }, 30e3).unref();
const rtcCount = (kind, what) => { const k = `${kind}:${what}`; rtcCounts.set(k, (rtcCounts.get(k) || 0) + 1); };
setInterval(() => {
  if (!rtcCounts.size) return;
  console.log('[rtc-signals] ' + [...rtcCounts].sort().map(([k, n]) => `${k}=${n}`).join(' '));
  rtcCounts.clear();
}, 60e3).unref();

// Call quality (numbers only, from the apps once a minute, see rtc.js), one log line a minute:
//   [rtc-quality] reports=8 people≈4 rtt p50/p90=60/140ms buffer=80/200ms loss p90=1% concealed p90=2% via relay-udp=20
//   app frozen ms/min p50/p90: browser=0/300 phone-app=200/1200
const rtcQuality = { rtt: [], buffer: [], loss: [], concealed: [], via: {}, frozen: {}, people: [] };
setInterval(() => {
  const q = rtcQuality;
  if (!q.people.length) return;
  const pct = (a, p) => { if (!a.length) return '-'; const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.min(s.length - 1, Math.floor(s.length * p))]); };
  const pp = (a) => `${pct(a, 0.5)}/${pct(a, 0.9)}`;
  console.log(`[rtc-quality] reports=${q.people.length} people≈${pct(q.people, 0.5)} rtt p50/p90=${pp(q.rtt)}ms buffer=${pp(q.buffer)}ms loss p90=${pct(q.loss, 0.9)}% concealed p90=${pct(q.concealed, 0.9)}% via ${Object.entries(q.via).map(([k, v]) => `${k}=${v}`).join(' ')} | app frozen ms/min p50/p90: ${Object.entries(q.frozen).map(([k, v]) => `${k}=${pp(v)}`).join(' ')}`);
  Object.assign(q, { rtt: [], buffer: [], loss: [], concealed: [], via: {}, frozen: {}, people: [] });
}, 60e3).unref();

// An update that only changes the app (public/js, public/css) is live without a restart, but apps that are already
// open keep running the old code: every 20 seconds the files are checked, and when they changed, everyone online is
// told (the app shows "ReTidl was updated · Refresh").
let liveVersion = APP_VERSION, liveAssets = assetVersion();
setInterval(() => {
  let v;
  try { v = assetVersion(); } catch { return; }
  if (v === liveAssets) return;
  liveAssets = v;
  try { liveVersion = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).version || liveVersion; } catch { /* keeps the last one */ }
  io.emit('app:updated', { version: liveVersion });
}, 20e3).unref();

// a ban that ran out by itself: the account stops looking deleted for everyone at once (not only after they reload)
{
  let checked = Date.now();
  setInterval(() => {
    const now = Date.now();
    for (const u of Object.values(D.users)) if (u.bannedUntil && u.bannedUntil > checked && u.bannedUntil <= now) broadcastUser(u.id);
    checked = now;
  }, 60e3).unref();
}

// Privacy self-test (off unless ACCORD_DEBUG_SIGNALS=1): records which network addresses were
// sent vs. actually forwarded between call participants. Never enable in normal use.
const DEBUG_SIGNALS = process.env.ACCORD_DEBUG_SIGNALS === '1';
const debugLog = [];
function debugSignal(from, to, sent, forwarded) {
  const addrs = (data) => {
    if (!data) return [];
    const text = data.candidate ? (typeof data.candidate === 'string' ? data.candidate : data.candidate.candidate || '') : data.sdp?.sdp || '';
    return [...text.matchAll(/candidate:\S+ \d+ \S+ \d+ (\S+) (\d+) typ (\S+)(?: raddr (\S+))?/g)].map((m) => ({ ip: m[1], type: m[3], raddr: m[4] || null }));
  };
  debugLog.push({ at: Date.now(), from: D.users[from]?.username, to: D.users[to]?.username, sent: addrs(sent), forwarded: addrs(forwarded) });
  if (debugLog.length > 300) debugLog.shift();
}
if (DEBUG_SIGNALS) app.get('/api/debug/signals', (_req, res) => res.json(debugLog));

let server;
if (process.env.SSL_KEY && process.env.SSL_CERT) {
  server = https.createServer({ key: fs.readFileSync(process.env.SSL_KEY), cert: fs.readFileSync(process.env.SSL_CERT) }, app);
} else {
  server = http.createServer(app);
}
const io = new Server(server, { maxHttpBufferSize: 12e6, cors: { origin: true, credentials: true }, allowRequest: (req, cb) => { if (refused(req)) { req.socket.destroy(); return cb('refused', false); } cb(shutOut(req) ? FORBIDDEN : null, !shutOut(req)); } });

// ---------------------------------------------------------------- state helpers

const online = new Map(); // uid -> Set<socketId>

// Requests that took the server long, and moments it was frozen (counts only), logged once a minute as
// "[slow] server:join=2×1840ms … frozen=3×(max 2100ms)": what makes the app feel slow for everyone.
const slow = new Map();
let frozen = { n: 0, max: 0 };
function slowLog(ev, ms) { const x = slow.get(ev) || { n: 0, max: 0 }; x.n++; x.max = Math.max(x.max, ms); slow.set(ev, x); }
{
  let last = performance.now();
  setInterval(() => {
    const lag = performance.now() - last - 500;
    last = performance.now();
    if (lag > 250) { frozen.n++; frozen.max = Math.max(frozen.max, lag); }
  }, 500).unref();
  setInterval(() => {
    const w = store.writeStats();
    if (w.max > 150) slowLog('saving data', w.max);
    if (!slow.size && !frozen.n && w.n < 10) return;
    console.log('[slow] ' + [...slow].map(([ev, x]) => `${ev}=${x.n}×${Math.round(x.max)}ms`).join(' ') + (frozen.n ? ` frozen=${frozen.n}×(max ${Math.round(frozen.max)}ms)` : '') + ` (saves this minute: ${w.n}, ${Math.round(w.ms)}ms in all; asked by ${w.callers.map(([k, n]) => `${k}×${n}`).join(', ')})`);
    slow.clear();
    frozen = { n: 0, max: 0 };
  }, 60e3).unref();
  // "[mem]": how much memory the server uses (PM2 restarts it above its limit, which drops everyone): every minute,
  // and every 10 s in the first minute after a start (when everyone reconnects at once)
  const mb = (n) => Math.round(n / 1048576);
  const memLog = (tag) => { const m = process.memoryUsage(); console.log(`[mem]${tag} rss=${mb(m.rss)}MB heap=${mb(m.heapUsed)}/${mb(m.heapTotal)}MB external=${mb(m.external)}MB buffers=${mb(m.arrayBuffers)}MB online=${online.size}`); };
  setInterval(() => memLog(''), 60e3).unref();
  // a sudden jump (more than 800 MB in 2 seconds): what ran in the last 5 seconds, counted, biggest first
  let lastRss = process.memoryUsage().rss;
  setInterval(() => {
    const rss = process.memoryUsage().rss;
    if (rss - lastRss > 800 * 1048576) {
      const since = Date.now() - 5000, counts = new Map();
      for (const [at, what] of recentWork) if (at >= since) counts.set(what.replace(/ \d+ms$/, ''), (counts.get(what.replace(/ \d+ms$/, '')) || 0) + 1);
      memLog(` jump +${mb(rss - lastRss)}MB`);
      console.log('[mem] just before: ' + [...counts].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([w, n]) => `${w}×${n}`).join(', '));
    }
    lastRss = rss;
  }, 2000).unref();
  for (let s = 10; s <= 50; s += 10) setTimeout(() => memLog(` +${s}s`), s * 1000).unref();
}
const voice = new Map();  // uid -> { channelId, socketId, muted, deafened, video, screen }
const calls = new Map();  // channelId -> { channelId, ringing:Set, startedBy, timer }

const rels = (uid) => (D.relationships[uid] ||= {});
const isDMish = (c) => c && (c.type === 'dm' || c.type === 'group');

function presence(uid) {
  if (D.users[uid]?.bot?.builtin || (D.users[uid]?.bot?.hosted?.on && bots?.hostedLive(uid))) return 'online'; // (ReTidl runs these)
  const s = online.get(uid);
  if (!s || !s.size) return 'offline';
  const st = D.users[uid]?.status || 'online';
  return st === 'invisible' ? 'offline' : st;
}
// Registration order, used for the Early Supporter / Founder badges. (Bots are not counted: on ReTidl the first real account is the founder.)
const joinOrder = new Map(Object.values(D.users).filter((u) => !u.bot).sort((a, b) => a.createdAt - b.createdAt).map((u, i) => [u.id, i]));
// Early Supporter badge: the first 50 accounts. The owner's own accounts (@ege, @ege1) keep the badge
// but don't use up any of the 50 spots. Their ids are remembered so this never changes later.
D.settings ||= {};
D.settings.earlyExcluded ||= Object.values(D.users).filter((u) => ['ege', 'ege1'].includes(u.username)).map((u) => u.id);
const earlyExcluded = new Set(D.settings.earlyExcluded);
const EARLY_SPOTS = 50;
// Accounts that are deleted or waiting for deletion lose the badge for good (u.noEarly) and give their
// spot to the next person in line. Coming back within the 14 days doesn't bring it back, so nobody gets bumped.
for (const u of Object.values(D.users)) if ((u.deleted || u.deleteAt) && !u.noEarly && !earlyExcluded.has(u.id)) u.noEarly = true;
let earlyOrder;
// Bots and the founder (the first real account, joinOrder 0) are not early supporters: they get no badge and use
// up none of the 50 spots, so spot #1 is the first person who joins after the founder.
const notEarly = (u) => !!u.bot || joinOrder.get(u.id) === 0;
function rebuildEarly() {
  earlyOrder = new Map(Object.values(D.users).filter((u) => !earlyExcluded.has(u.id) && !u.dev && !u.noEarly && !notEarly(u)).sort((a, b) => a.createdAt - b.createdAt).map((u, i) => [u.id, i]));
}
rebuildEarly();
/** Someone gave up their spot: rebuild the line and tell the person who moved into spot #50. */
function earlyChanged() {
  rebuildEarly();
  const next = [...earlyOrder].find(([, i]) => i === EARLY_SPOTS - 1)?.[0];
  if (next) broadcastUser(next);
}

function badges(u) {
  const out = [];
  const n = joinOrder.get(u.id) ?? Infinity;
  if (u.verified) out.push('verified');
  if (subs.realTier(u.id)) out.push('sup' + subs.realTier(u.id)); // supporter: bronze, silver or gold
  if (u.ambassador) out.push('ambassador');
  if (u.guide) out.push('guide'); // "Rehber": someone who helps new people (given by staff)
  if (u.pride) out.push('pride'); // "Onurlu" (Prideful), a rainbow: given by staff from the person's profile
  if (u.nominated) out.push('nominated'); // "ReTidl's Pick": someone ReTidl loves, given by staff (the verified badge's permission)
  if (u.donated > 0) out.push('donor'); // donated to ReTidl: its colour follows how much, the amount shows on hover (pub: donated)
  if (u.ambassadorCode) out.push('invited');
  if (n === 0) out.push('founder');
  if (safety.can(u.id, 'badge')) out.push('mod'); // (staff with "Moderator badge" ticked; the founder always)
  if (modmonth?.current() === u.id) out.push('modmonth'); // Best Mod of the Month (server/modmonth.js)
  if (earlyExcluded.has(u.id) || (earlyOrder.get(u.id) ?? Infinity) < EARLY_SPOTS) out.push('early');
  if (Object.values(D.servers).some((s) => s.ownerId === u.id)) out.push('owner');
  if (Object.values(rels(u.id)).filter((t) => t === 'friend').length >= 5) out.push('social');
  if (u.games?.length >= 3) out.push('gamer');
  return out;
}

// who's code someone signed up with (older accounts: whoever made the code)
function inviterName(u) {
  const c = D.ambassadorCodes?.[u.ambassadorCode];
  const x = D.users[u.invitedBy || c?.owner || c?.createdBy];
  return x && !x.deleted ? x.displayName || x.username : null;
}

// profile picture frames: built in, anyone may wear them (public/css/app.css draws them)
const FRAMES = ['gold', 'rainbow', 'neon', 'fire', 'ice', 'galaxy', 'hearts', 'stars', 'sakura', 'cat', 'crown', 'halo', 'horns', 'headphones', 'emerald', 'rosegold', 'pixel', 'ocean', 'flowers', 'leaves', 'snow', 'butterflies', 'music', 'lightning', 'bubbles', 'moon', 'bunny', 'bow', 'partyhat', 'witchhat', 'santa', 'sprout', 'pride', 'trans', 'bi', 'lesbian', 'pan', 'nonbinary', 'ace', 'genderfluid', 'aro', 'aroace', 'agender', 'omni', 'gay', 'demiboy', 'demigirl', 'diamond', 'lava', 'aurora', 'sunset', 'void', 'roses', 'clovers', 'ghosts', 'wings', 'fox', 'thorns', 'polka', 'gothic', 'angel', 'greenstars', 'pixelcat', 'cherry', 'whiteflowers', 'pastel',
  // the Legendary frames (0.307: 50 moving rings, app.css .av-frame.lg; the phone's pictures in public/frames/app)
  'eclipse', 'nebula', 'phoenix', 'prism', 'frostfire', 'sapphire', 'amethyst', 'ruby', 'topaz', 'jade', 'obsidian', 'celestial', 'solstice', 'tidal', 'thunder', 'venom', 'bloodmoon', 'starlight', 'quasar', 'supernova', 'borealis', 'sakuranight', 'goldleaf', 'platinum', 'opal', 'abyss', 'inferno', 'glacier', 'cyber', 'synthwave', 'vaporwave', 'holo', 'plasma', 'ember', 'twilight', 'midnight', 'spectrum', 'mythic', 'divine', 'dragon', 'koi', 'lotus', 'orchid', 'candy', 'bubblegum', 'mint', 'lagoon', 'sandstorm', 'meteor', 'cosmos'];
// these come with Tide Plus and Tide Pro (shown only while the tier lasts; the rest are free for everyone)
const PREMIUM_FRAMES = ['rainbow', 'neon', 'fire', 'galaxy', 'ocean', 'crown', 'halo', 'lightning', 'diamond', 'lava', 'aurora', 'void', 'wings'];
// (Legendary: above the premium ones (Tide Plus, 5 Dalga): they come with Tide Pro, or 10 Dalga each; the founder can
// change any of them in the Store's admin like every frame: frames:rule)
const LEGENDARY_FRAMES = ['eclipse', 'nebula', 'phoenix', 'prism', 'frostfire', 'sapphire', 'amethyst', 'ruby', 'topaz', 'jade', 'obsidian', 'celestial', 'solstice', 'tidal', 'thunder', 'venom', 'bloodmoon', 'starlight', 'quasar', 'supernova', 'borealis', 'sakuranight', 'goldleaf', 'platinum', 'opal', 'abyss', 'inferno', 'glacier', 'cyber', 'synthwave', 'vaporwave', 'holo', 'plasma', 'ember', 'twilight', 'midnight', 'spectrum', 'mythic', 'divine', 'dragon', 'koi', 'lotus', 'orchid', 'candy', 'bubblegum', 'mint', 'lagoon', 'sandstorm', 'meteor', 'cosmos'];
// a custom frame (Tide Pro): their own picture, its size and where it sits (fractions of the profile picture)
const fitOf = (f) => {
  const n = (v, lo, hi, def) => Math.round(Math.min(hi, Math.max(lo, Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : def)) * 1000) / 1000;
  // (the picture may be scaled and moved to fit, but it is only ever drawn inside a fixed box 1.4x the profile
  // picture (app.css .f-custom), so however big it is, it can't cover names or messages)
  return { s: n(f?.s, 0.8, 3, 1.4), x: n(f?.x, -0.5, 0.5, 0), y: n(f?.y, -0.5, 0.5, 0) };
};
// Shared frames: staff with the "frames" permission publish the custom frame they are wearing for everyone, with a
// name, a category of the frame picker and the tier it needs (0 everyone, 1 Tide, 2 Tide Plus, 3 Tide Pro).
//   D.sharedFrames[id] = { id, name, group, tier, image, fit, createdBy, createdAt }   worn as frame 'x:<id>'
const canCustom = (uid) => !!subs.perks(uid).customFrame || safety.can(uid, 'frames'); // (staff make frames to share)
const sharedOf = (f) => (typeof f === 'string' && f.startsWith('x:') ? D.sharedFrames?.[f.slice(2)] : null);
/** how a frame is got: the tier it comes with, and its price in Dalga (0 = none); the founder sets them (frames:rule) */
const frameKnown = (k) => !!sharedOf(k) || FRAMES.includes(k);
function frameRule(k) {
  const sh = sharedOf(k);
  if (sh) return { tier: sh.tier || 0, price: sh.price || 0 };
  return D.settings.frameRules?.[k] || (LEGENDARY_FRAMES.includes(k) ? { tier: 3, price: 10 } : PREMIUM_FRAMES.includes(k) ? { tier: 2, price: 5 } : { tier: 0, price: 0 });
}
const frameOk = (uid, f) => {
  if (f === 'custom') return !!(canCustom(uid) && D.users[uid]?.frameCustom);
  const sh = sharedOf(f);
  if (!sh && !FRAMES.includes(f)) return false;
  // bought with Dalga, claimed for free in the Store, or from a code: yours for good, users[id].frames. Otherwise it
  // comes with a tier, for as long as you have that tier. A free frame is claimed in the Store first ("Get for free"),
  // so the frame picker shows only what is yours. A frame with only a price is free for people who can't use Dalga yet
  if (D.users[uid]?.frames?.includes(f)) return true;
  if (LOCK.freeForever && D.users[uid]) return true; // (ReTidl: every frame is everyone's, free)
  const r = frameRule(f);
  return r.tier ? subs.tierOf(uid) >= r.tier : !!(r.price && !dalga?.allowed(uid));
};
/** why a frame can't be worn, in words */
const frameWhy = (f) => {
  const r = frameRule(f);
  return ['Get this frame in the Store first.', 'This frame comes with Tide Basic, Tide Plus and Tide Pro.', 'This frame comes with Tide Plus and Tide Pro.', 'This frame comes with Tide Pro.'][r.tier || 0];
};
const frameOf = (u) => {
  if (!frameOk(u.id, u.frame)) return {};
  if (u.frame === 'custom') return { frame: 'custom', frameImg: u.frameCustom, frameFit: fitOf(u.frameFit) };
  const sh = sharedOf(u.frame);
  return sh ? { frame: u.frame, frameImg: sh.image, frameFit: sh.fit } : { frame: u.frame };
};
// Privacy settings (Settings → Privacy), all checked here on the server:
//   users[id].privacy = { follow: 'everyone' | 'friends' | 'nobody',
//                         profile: 'everyone' | 'followers' (friends and followers) | 'friends',   (profile details and clips)
//                         dm: 'everyone' | 'servers' (friends and people in a server with you) | 'friends' }   (messages and calls)
// Missing = 'everyone' (as it always was). Staff can always see and write (moderation, support).
const PRIVACY = { follow: ['everyone', 'friends', 'nobody'], profile: ['everyone', 'followers', 'friends'], dm: ['everyone', 'servers', 'friends'] };
const privacyOf = (u) => ({ follow: u?.privacy?.follow || 'everyone', profile: u?.privacy?.profile || 'everyone', dm: u?.privacy?.dm || 'everyone' });
/** may `viewer` see `owner`'s profile details and clips */
function canSeeProfile(viewer, owner) {
  const o = D.users[owner];
  if (!o || viewer === owner) return true;
  const mode = privacyOf(o).profile;
  if (mode === 'everyone' || safety.isStaff(viewer)) return true;
  if (rels(owner)[viewer] === 'friend') return true;
  return mode === 'followers' && follows.isFollowing(viewer, owner);
}
/** may `from` write to / call `to` in a DM */
// someone who wrote to you first can always be answered, whatever their privacy settings say (a block still stops it)
const dmOf = (a, b) => Object.values(D.channels).find((c) => c.type === 'dm' && c.recipients.includes(a) && c.recipients.includes(b));
function wroteTo(writer, reader) {
  const c = dmOf(writer, reader);
  if (!c) return false;
  if (c.spoke?.[writer]) return true;
  if ((D.messages[c.id] || []).some((m) => m.authorId === writer)) { (c.spoke ||= {})[writer] = 1; return true; }
  return false;
}
function canDM(from, to) {
  const t = D.users[to];
  if (!t) return false;
  const mode = privacyOf(t).dm;
  if (mode === 'everyone' || rels(to)[from] === 'friend' || safety.isStaff(from)) return true;
  if (wroteTo(to, from)) return true;
  return mode === 'servers' && Object.values(D.servers).some((s) => s.members.includes(from) && s.members.includes(to));
}
const DM_REFUSED = { servers: 'This person only accepts messages from friends and people in their servers.', friends: 'This person only accepts messages from friends.' };
// the profile details a private profile keeps to the people allowed to see them (they ask: profile:get)
const detailsOf = (u) => ({
  about: u.about || '', banner: u.banner || null, pronouns: u.pronouns || '', games: u.games || [], movies: u.movies || [], music: u.music || [],
  ...(u.socials ? { socials: u.socials } : {}),
  ...(u.aboutMentions?.length ? { aboutUsers: u.aboutMentions.map((id) => D.users[id]).filter((x) => x && !x.deleted).map((x) => ({ id: x.id, username: x.username, displayName: x.displayName || null })) } : {}),
});

// An account banned by ReTidl looks deleted to everyone else (its name, picture and profile are not shown), and can't
// be tagged, added or written to. Staff still see it as it is (Admin Panel). When the ban ends it comes back.
const isBanned = (u) => !!(u && u.bannedUntil && u.bannedUntil > Date.now());
// names that claim to be the ReTidl team are only for staff (impersonation.js)
const { reserved: reservedName } = require('./impersonation');
const STAFF_NAME = 'Names that look like the ReTidl team (MOD, Admin, Kurucu, Yetkili…) are only for ReTidl staff.';
const checkName = (uid, ...names) => { if ((!uid || !safety.isStaff(uid)) && names.some((n) => n && reservedName(n))) fail(STAFF_NAME); };

// ---- cameras and screen sharing in calls
// Only accounts that are older than a few days (D.settings.videoMinDays, 7) and have an email can turn on their
// camera or share their screen; and anyone whose video was reported by people in the call loses it for a while.
// It is the server's word that counts: everyone else's app only shows a video the server says is on.
function videoLock(uid) {
  const u = D.users[uid];
  if (!u || safety.isFounder(uid) || u.bot) return null;
  // (a lock counts for staff too; only the waiting time for new accounts doesn't)
  if (u.videoBan > Date.now()) return u.videoBanBy ? { reason: 'staff', until: u.videoBan } : { reason: 'reported', until: u.videoBan };
  if (safety.isStaff(uid) || u.videoOk) return null;
  const days = D.settings.videoMinDays ?? 7;
  if (u.createdAt + days * 86400e3 > Date.now()) return { reason: 'new', until: u.createdAt + days * 86400e3 };
  if (!u.email) return { reason: 'email' };
  return null;
}
/** turn someone's camera / screen share off right now (their app stops it too: rtc.stopLockedVideo) */
function stopLive(userId) {
  const v = voice.get(userId);
  if (v && (v.video || v.screen)) { v.video = false; v.screen = false; v.screenAudio = false; broadcastVoice(userId, v.channelId, stateOf(v)); }
}
/** a reported live: off, and the account's video locked (1 day, then 7, then 30; or `days` picked by a moderator) */
function lockLive(r, by, days = null) {
  const t = D.users[r.userId];
  if (!t) return;
  const n = (t.videoStrikes = (t.videoStrikes || 0) + 1);
  days ||= [1, 7, 30][Math.min(n, 3) - 1];
  t.videoBan = Date.now() + days * 86400e3;
  delete t.videoBanBy;
  Object.assign(r, { status: 'locked', by, handledAt: Date.now(), days });
  store.save();
  stopLive(r.userId);
  // (the lock reaches the app with "me"; until then a non-staff "me" stays as it was)
  io.to('user:' + r.userId).emit('me', me(r.userId));
  safety.log(by, 'video_lock', 'user', r.userId, '', `${by ? 'by a moderator' : `after ${r.reporters.length} report(s)`}, locked ${days} day(s)`);
}
/** staff who handle reports: the count waiting, and a heads-up about a new one */
const liveOpen = () => (D.liveReports || []).filter((x) => x.status === 'open').length;
function tellLiveStaff(r = null) {
  const ids = [...online.keys()].filter((id) => safety.can(id, 'mute'));
  if (!ids.length) return;
  const u = r && D.users[r.userId];
  toUsers(ids, 'staff:live', { open: liveOpen(), ...(r && r.reporters.length === 1 ? { report: { id: r.id, username: u?.username, kind: r.kind } } : {}) });
}
/** a sticker this person may send: their own, ReTidl's pack, or one of a server they are in */
const stickerOf = (uid, url) => (D.users[uid].stickers || []).find((x) => x.url === url)
  || (D.officialStickers || []).find((x) => x.url === url)
  || Object.values(D.servers).filter((x) => x.members.includes(uid)).flatMap((x) => x.stickers || []).find((x) => x.url === url);
/** a profile as staff see it (banned accounts too) */
const rawProfile = (id) => { const x = D.users[id]; return x ? { ...pub(id), id: x.id, username: x.username, displayName: x.displayName || null, avatar: x.avatar || null, avatarColor: x.avatarColor } : null; };
const VIDEO_LOCKED = { om: 'OmTidl is voice only.', staff: 'The ReTidl team turned off your camera and screen sharing.', reported: 'Your camera and screen sharing are turned off for a while because people in a call reported your video.', new: 'New accounts can turn on their camera or share their screen after {days} days.', email: 'Add an email address to your account to turn on your camera or share your screen.' };
/**
 * A profile as `viewer` may see it: someone who blocked you is a plain "ReTidl User" to you, with the default look.
 * (not for ReTidl staff, who need to see who is who)
 */
const blockedMe = (viewer, id) => D.relationships[id]?.[viewer] === 'blocked' && !safety.isStaff(viewer);
// A server's system messages (Server Settings → Overview): "… joined the server" and "… boosted the server", each on
// or off and in a channel of its own choosing (none chosen, or gone: the first text channel).
//   servers[id].sysMsgs = { join: false?, joinChannel: id?, boost: false?, boostChannel: id? }
function sysChannel(s, kind) {
  const o = s.sysMsgs || {};
  if (o[kind] === false) return null;
  const pick = D.channels[o[kind + 'Channel']];
  if (pick && pick.serverId === s.id && pick.type === 'text') return pick;
  return s.channels.map((id) => D.channels[id]).find((c) => c?.type === 'text') || null;
}
/** someone you blocked: only the name and picture (so your blocked list still says who), nothing of their profile */
const iBlocked = (viewer, id) => D.relationships[viewer]?.[id] === 'blocked' && !safety.isStaff(viewer);
function pubFor(viewer, id) {
  if (iBlocked(viewer, id) && !blockedMe(viewer, id)) {
    const p = pub(id);
    return p && { ...p, about: '', banner: null, bannerColor: null, customStatus: '', statusEmoji: '', pronouns: '', tagText: '', tagEmoji: '', games: [], movies: [], music: [], badges: [], status: 'offline', activity: null };
  }
  if (!blockedMe(viewer, id)) return pub(id);
  return {
    id, username: 'untidl_user', displayName: 'ReTidl User', avatar: null, avatarColor: '#747f8d', bannerColor: null, banner: null, about: '', customStatus: '', statusEmoji: '', pronouns: '',
    tag: null, games: [], movies: [], music: [], badges: [], status: 'offline', createdAt: D.users[id].createdAt,
  };
}
// Someone from UnTidl who liked or commented on a clip brought over (server/untidl-import.js) but hasn't connected
// their UnTidl account here yet: "ut_" + their link id, with no account behind it. Shown as "Unclaimed UnTidl profile"
// until they connect; then their likes and comments become theirs (clips.claimUntidl).
const UNCLAIMED_RE = /^ut_[a-f0-9]{32}$/;
const unclaimedPub = (id) => ({
  id, username: 'unclaimed_untidl', displayName: 'Unclaimed UnTidl profile', unclaimed: true, avatar: null, avatarColor: '#87a330', bannerColor: null, banner: null,
  about: '', customStatus: '', statusEmoji: '', pronouns: '', tag: null, games: [], movies: [], music: [], badges: [], status: 'offline', createdAt: 0,
});
let kdProfile = () => null; // (server/kingdom.js, once it is made: Kingdom of ReTidl status on the profile)
function pub(u) {
  if (typeof u === 'string' && UNCLAIMED_RE.test(u) && !D.users[u]) return unclaimedPub(u);
  if (typeof u === 'string') u = D.users[u];
  if (!u) return null;
  if (u.deleted || u.deactivated || isBanned(u)) {
    const gone = u.deleted || isBanned(u);
    return {
      id: u.id, username: gone ? 'deleted_user' : 'deactivated_user', displayName: gone ? 'Deleted User' : 'Deactivated User',
      avatar: null, avatarColor: '#747f8d', bannerColor: null, banner: null, about: '', customStatus: '', statusEmoji: '', pronouns: '',
      tag: null, games: [], movies: [], music: [], badges: [], status: 'offline', createdAt: gone ? 0 : u.createdAt, [gone ? 'deleted' : 'deactivated']: true,
    };
  }
  return {
    id: u.id, username: u.username, displayName: u.displayName || null, avatar: u.avatar || null,
    avatarColor: u.avatarColor, bannerColor: u.bannerColor || null, banner: u.banner || null, about: u.about || '', themeColors: u.themeColors || null,
    ...(subs.nameStyle(u) ? { nameStyle: subs.nameStyle(u) } : {}), ...(subs.effect(u) ? { profileEffect: subs.effect(u) } : {}), ...(subs.realTier(u.id) ? { supSince: u.sub.since } : {}),
    ...(u.aboutMentions?.length ? { aboutUsers: u.aboutMentions.map((id) => D.users[id]).filter((x) => x && !x.deleted).map((x) => ({ id: x.id, username: x.username, displayName: x.displayName || null })) } : {}),
    customStatus: u.customStatus || '', statusEmoji: u.statusEmoji || '', pronouns: u.pronouns || '',
    tag: u.tagText ? { text: u.tagText, emoji: u.tagEmoji || '' } : null,
    ...(D.unreads?.p?.[u.id] ? { unreads: true } : {}), // (joined UnReads: a link to it on their profile)
    ...(D.ft?.[u.id]?.avatar && D.ft[u.id].nameOk === true ? { ft: D.ft[u.id].avatar } : {}), // (has a FriendTidl card: its avatar, on their profile)
    games: u.games || [], movies: u.movies || [], music: u.music || [], ...(u.socials ? { socials: u.socials } : {}), ...frameOf(u), badges: badges(u), ...(u.donated > 0 ? { donated: u.donated } : {}), ...((earlyOrder.get(u.id) ?? Infinity) < EARLY_SPOTS ? { earlyNo: earlyOrder.get(u.id) + 1 } : {}), ...(u.ambassadorCode ? { invitedBy: inviterName(u) } : {}),
    status: presence(u.id), createdAt: u.createdAt, activity: presence(u.id) === 'offline' ? null : games.activityOf(u.id),
    ...(u.bot ? { bot: true, ...(u.bot.builtin ? { botVerified: true } : {}) } : {}),
    ...(kdProfile(u.id) ? { kingdom: kdProfile(u.id) } : {}), // (the Kingdom of ReTidl: citizen or visa holder, and their city)
    ...(u.e2ee?.pub && !u.bot ? { e2ee: u.e2ee.pub } : {}), // (end-to-end encryption: their public key, server/e2ee.js)
    // a private profile: its details are not sent to everyone (the people allowed ask for them: profile:get)
    ...(privacyOf(u).profile !== 'everyone' ? { about: '', banner: null, pronouns: '', games: [], movies: [], music: [], socials: undefined, aboutUsers: undefined, privateProfile: privacyOf(u).profile } : {}),
  };
}
// Profile slots ("Fast-Change"): 5 saved profiles to switch between at once.
//   users[id].profileSlots = [snapshot | null, ...5]   users[id].profileSlot = 0..4 (the one being worn)
// The profile you are wearing IS the current slot: switching first saves it there, then puts on the other one
// (an empty slot starts as a copy of the current profile). Pictures in slots are kept on disk (releaseMedia
// only deletes a file nothing in the data mentions).
const PROFILE_KEYS = ['displayName', 'pronouns', 'about', 'aboutMentions', 'avatar', 'banner', 'bannerColor', 'avatarColor', 'themeColors', 'tagText', 'tagEmoji',
  'games', 'movies', 'music', 'socials', 'frame', 'customStatus', 'statusEmoji', 'nameStyle', 'profileEffect', 'pride', 'frameCustom', 'frameFit',
  'untidlSlot']; // (untidlSlot: which UnTidl profile slot it came from, so bringing it again updates it: syncProfile)
const SLOTS = 10, FREE_SLOTS = 5; // (slots 6-10 come with any Tide tier)
const slotsAllowed = (uid) => (subs.perks(uid).key !== 'free' ? SLOTS : FREE_SLOTS);
const snapProfile = (u) => JSON.parse(JSON.stringify(Object.fromEntries(PROFILE_KEYS.filter((k) => u[k] !== undefined).map((k) => [k, u[k]]))));
function slotsOf(u) {
  const list = Array.from({ length: SLOTS }, (_, i) => u.profileSlots?.[i] || null);
  const cur = Math.min(SLOTS - 1, Math.max(0, u.profileSlot | 0));
  const allowed = slotsAllowed(u.id);
  // (what the app shows on each slot button: the picture and name it has; slots 6-10 are locked without a tier,
  // but a saved profile in them is kept for when the tier comes back)
  return list.map((x, i) => {
    const p = i === cur ? u : x;
    const locked = i >= allowed && i !== cur ? { locked: true } : {};
    return p ? { name: p.displayName || null, avatar: p.avatar || null, avatarColor: p.avatarColor || u.avatarColor, frame: p.frame || null, filled: true, ...locked } : { filled: false, ...locked };
  });
}
// A profile from somewhere else (UnTidl: server/untidl-import.js) kept as one more profile. Nothing is thrown away for
// it: it goes in an empty Fast-Change slot (the unlocked ones first), and once all 10 are full, in "More saved profiles"
// (users[id].profileArchive, Settings, Profiles). wear: put it on now; the profile worn until then is kept the same way.
const applyProfile = (u, p) => { for (const k of PROFILE_KEYS) { if (p[k] === undefined) delete u[k]; else u[k] = JSON.parse(JSON.stringify(p[k])); } };
const blankProfile = (p) => !['displayName', 'avatar', 'banner', 'about', 'pronouns', 'customStatus', 'frame', 'tagText'].some((k) => p[k]) && !['games', 'movies', 'music'].some((k) => p[k]?.length);
function keepProfile(u, p) {
  const cur = Math.min(SLOTS - 1, Math.max(0, u.profileSlot | 0)), allowed = slotsAllowed(u.id);
  const order = [...Array(SLOTS).keys()].filter((i) => i !== cur).sort((a, b) => (a >= allowed) - (b >= allowed) || a - b);
  const i = order.find((x) => !u.profileSlots[x]);
  if (i !== undefined) u.profileSlots[i] = p; else (u.profileArchive ||= []).push(p);
}
function addProfile(uid, snap, { wear = false } = {}) {
  const u = D.users[uid];
  if (!u) return;
  const cur = Math.min(SLOTS - 1, Math.max(0, u.profileSlot | 0));
  u.profileSlots = Array.from({ length: SLOTS }, (_, i) => u.profileSlots?.[i] || null);
  const p = JSON.parse(JSON.stringify(snap));
  if (wear) {
    const now = snapProfile(u);
    if (!blankProfile(now)) keepProfile(u, now); // (an account with nothing set yet has nothing to keep)
    applyProfile(u, p);
    u.profileSlots[cur] = snapProfile(u);
  } else keepProfile(u, p);
  store.save();
  broadcastUser(uid);
  serverProfilesChanged(u);
}
// UnTidl profiles brought over again (server/untidl-import.js): the one that came from the same UnTidl slot is updated,
// unless it was changed here since (then it is left as it is: what you made here is never overwritten). One not here
// yet is added like addProfile. Returns what it now looks like (its hash), for next time.
const profileHash = (p) => require('crypto').createHash('sha1').update(JSON.stringify(PROFILE_KEYS.filter((k) => k !== 'untidlSlot' && p[k] !== undefined).map((k) => [k, p[k]]))).digest('hex');
function syncProfile(uid, snap, { tag, was = null, wear = false } = {}) {
  const u = D.users[uid];
  if (!u) return null;
  const cur = Math.min(SLOTS - 1, Math.max(0, u.profileSlot | 0));
  u.profileSlots = Array.from({ length: SLOTS }, (_, i) => u.profileSlots?.[i] || null);
  const p = { ...JSON.parse(JSON.stringify(snap)), untidlSlot: tag };
  const places = [['worn', u.untidlSlot === tag ? u : null], ...u.profileSlots.map((x, i) => ['slot', i !== cur && x?.untidlSlot === tag ? x : null, i]), ...(u.profileArchive || []).map((x, i) => ['arch', x?.untidlSlot === tag ? x : null, i])];
  const hit = places.find(([, x]) => x);
  if (!hit) { addProfile(uid, p, { wear }); return profileHash(p); }
  const [where, now, i] = hit;
  if (was && profileHash(now) !== was) return was; // (changed here: kept)
  if (profileHash(now) === profileHash(p)) return profileHash(p);
  if (where === 'worn') { applyProfile(u, p); u.profileSlots[cur] = snapProfile(u); } else if (where === 'slot') u.profileSlots[i] = p; else u.profileArchive[i] = p;
  store.save();
  broadcastUser(uid);
  serverProfilesChanged(u);
  return profileHash(p);
}
const archiveOf = (u) => (u.profileArchive || []).map((p) => ({ name: p.displayName || null, avatar: p.avatar || null, avatarColor: p.avatarColor || u.avatarColor, frame: p.frame || null }));
/** is this person's `kind` ('messages' / 'calls') of this chat muted right now */
const chatMuted = (uid, cid, kind) => { const v = D.users[uid]?.chatMute?.[cid]?.[kind]; return v === -1 || v > Date.now(); };
/** what they muted that still lasts, for their apps */
function chatMutes(uid) {
  const out = {};
  for (const [cid, m] of Object.entries(D.users[uid]?.chatMute || {})) for (const k of ['messages', 'calls']) if (chatMuted(uid, cid, k)) (out[cid] ||= {})[k] = m[k];
  return out;
}
function me(uid) {
  const u = D.users[uid];
  const staff = safety.isStaff(uid);
  return {
    ...pub(u), ...detailsOf(u), privacy: privacyOf(u), frameCustom: u.frameCustom || null, customFit: fitOf(u.frameFit), // (your own custom frame; frameFit is the frame you wear)
    dalga: u.dalga || 0, stickerRoom: dalga?.extra(uid, 'stickers') || 0, notifUnread: notifs.unread(uid), profileSlot: Math.min(SLOTS - 1, Math.max(0, u.profileSlot | 0)), profileSlots: slotsOf(u), profileArchive: archiveOf(u), status: u.status || 'online', email: u.email || null, usernameChangedAt: u.usernameChangedAt || 0, stickers: u.stickers || [], sub: subs.mine(uid), twoFactor: !!u.twoFactor, hideLikes: !!u.hideLikes, hasPassword: !!u.hash, salesPaused: !!LOCK.noSales, noWave: !!LOCK.noWave, englishOnly: !!LOCK.englishOnly, hideFrames: !!(u.hideFrames && subs.perks(u.id).hideFrames), // (Hide Frames: Tide Pro; off again when the tier ends) noClipDownloads: !!u.noClipDownloads,
    themeSync: u.themeSync || null, chatMute: chatMutes(uid), e2eeBackup: u.e2ee?.backup || null, translate: translator.on,
    totp: !!u.totp, backupCodesLeft: u.totp ? u.totp.backup.length : 0, videoLock: videoLock(uid) || undefined, videoMinDays: D.settings.videoMinDays ?? 7,
    staff, staffPerms: staff ? safety.staffPerms(uid) : undefined, adminTestPending: adminTest.pending(uid) ? true : undefined, adminTestApproved: staff && !safety.isFounder(uid) && adminTest.approved(uid) ? true : undefined, founder: safety.isFounder(uid), ambassador: !!u.ambassador, needsEmail: !!u.needsEmail, underage: u.underage ? true : undefined, ageGate: ageLock.gateMode(uid) || undefined, birthDate: u.birthDate || null, child: u.ageGroup === '10-12', annSeen: u.annSeen || 0, canClearLogs: safety.canClearLogs(uid), mute: safety.mutedInfo(u),
    notices: (u.notices || []).filter((n) => !n.ack), ticketsUnread: safety.unreadTickets(uid),
    friendNames: u.friendNames || {}, donatedAt: u.donatedAt || 0, serverSlots: u.serverSlots || {}, // (names you gave people, seen only by you; your last donation; the profile slot worn in each server)
    ...(staff ? { staffUnread: safety.staffUnread(), ...(safety.can(uid, 'mute') ? { liveOpen: liveOpen() } : {}) } : {}),
  };
}

const userServers = (uid) => Object.values(D.servers).filter((s) => s.members.includes(uid));
const userDMs = (uid) => Object.values(D.channels).filter((c) => isDMish(c) && c.recipients.includes(uid));

function canAccess(uid, c) {
  if (!c) return false;
  if (isDMish(c) || c.type === 'om') return c.recipients.includes(uid); // (om: an OmTidl call, omtidl.js)
  const s = D.servers[c.serverId];
  return !!s && s.members.includes(uid) && R.hasIn(s, uid, c, 'viewChannel');
}
function audience(c) {
  if (!c) return [];
  if (isDMish(c) || c.type === 'om') return c.recipients;
  const s = D.servers[c.serverId];
  return s ? s.members.filter((m) => R.hasIn(s, m, c, 'viewChannel')) : [];
}
function related(uid) {
  const set = new Set(Object.keys(rels(uid)));
  for (const c of userDMs(uid)) c.recipients.forEach((r) => set.add(r));
  for (const s of userServers(uid)) s.members.forEach((m) => set.add(m));
  set.delete(uid);
  return set;
}

// (one send to all of them: the message is packed once, not once per person; in the official server that was
// 650 times for every message, status change and voice update)
function toUsers(ids, ev, payload) {
  const rooms = [...new Set(ids)].map((id) => 'user:' + id);
  if (rooms.length) io.to(rooms).emit(ev, payload);
}

// Each member only gets the channels they're allowed to see (channel permissions).
// Server profiles (Tide Plus and up): one of your Fast-Change profile slots worn in one server, the whole profile
// (name, picture, banner, colours, frame, bio, name style…): users[id].serverSlots = { serverId: slot }. Kept when
// the tier runs out, but only shown while it lasts. What goes out is the part of the slot people may see.
const SERVER_PROFILE_TIER = 2;
const SHOWN_KEYS = ['displayName', 'pronouns', 'about', 'aboutMentions', 'avatar', 'banner', 'bannerColor', 'avatarColor', 'themeColors', 'tagText', 'tagEmoji', 'frame', 'customStatus', 'statusEmoji', 'frameCustom', 'frameFit'];
function serverProfileOf(u, sid) {
  const i = u.serverSlots?.[sid];
  if (i === undefined || (subs.tierOf(u.id) < SERVER_PROFILE_TIER && !boosts.perks(D.servers[sid]).profilesForAll) || i >= slotsAllowed(u.id)) return null;
  const cur = Math.min(SLOTS - 1, Math.max(0, u.profileSlot | 0));
  const snap = i === cur ? u : u.profileSlots?.[i]; // (the slot being worn right now is the live profile)
  if (!snap) return null;
  const priv = privacyOf(u).profile !== 'everyone';
  const out = {};
  for (const k of SHOWN_KEYS) if (snap[k] !== undefined && snap[k] !== null && !(priv && ['about', 'aboutMentions', 'banner', 'pronouns'].includes(k))) out[k] = snap[k];
  if (snap.displayName && reservedName(snap.displayName) && !safety.isStaff(u.id)) delete out.displayName;
  const style = subs.nameStyle({ ...u, nameStyle: snap.nameStyle });
  if (style) out.nameStyle = style;
  const effect = subs.effect({ ...u, profileEffect: snap.profileEffect });
  if (effect) out.profileEffect = effect;
  return out;
}
const profilesOf = (s) => {
  const out = {};
  for (const id of s.members) { const u = D.users[id]; if (u?.serverSlots?.[s.id] !== undefined) { const p = serverProfileOf(u, s.id); if (p) out[id] = p; } }
  return out;
};
/** someone's profile changed: the servers where they wear a profile slot get the new version */
function serverProfilesChanged(u) {
  for (const sid of Object.keys(u.serverSlots || {})) if (D.servers[sid]?.members.includes(u.id)) emitServer(D.servers[sid]);
}
function serverPayload(s, uid, users = null) {
  const visible = s.channels.filter((id) => D.channels[id] && (!uid || R.hasIn(s, uid, D.channels[id], 'viewChannel')));
  // (a category with none of your channels in it isn't sent at all, not even its name; those who manage channels get all)
  const cats = !uid || R.has(s, uid, 'manageChannels') ? s.categories : s.categories.filter((k) => visible.some((id) => D.channels[id].categoryId === k.id));
  return {
    server: {
      id: s.id, name: s.name, ...(s.sysMsgs ? { sysMsgs: s.sysMsgs } : {}), icon: s.icon || null, ownerId: s.ownerId, members: uid ? s.members.filter((id) => !apart(uid, id)) : s.members, categories: cats, channels: visible, createdAt: s.createdAt,
      roles: s.roles, everyonePerms: s.everyonePerms, memberRoles: s.memberRoles, vanity: vanityOf(s.id), emojiMax: boosts.perks(s).emojis + subs.perks(s.ownerId).emojiBonus, stickerMax: boosts.perks(s).stickers, boost: boosts.payload(s), emojis: (s.emojis || []).map((e) => ({ id: e.id, name: e.name, url: e.url })), stickers: (s.stickers || []).map((e) => ({ id: e.id, name: e.name, url: e.url })), banner: s.banner || null, official: !!s.official, byUntidl: !!s.byUntidl, public: !!s.public, noPublic: !!s.noPublic, description: s.description || '',
      mutes: Object.fromEntries(Object.entries(s.mutes || {}).filter(([, m]) => m.until > Date.now()).map(([id, m]) => [id, m.until])),
      voiceMutes: Object.keys(s.voiceMutes || {}),
      profiles: Object.fromEntries(Object.entries(profilesOf(s)).filter(([id]) => !blockedMe(uid, id) && !(apart(uid, id) && !safety.isStaff(uid)))),
      inbox: serverInbox(s, uid),
      ...onboard.payload(s, uid),
    },
    channels: visible.map((id) => D.channels[id]),
    users: (users || s.members.map(pub).filter(Boolean)).map((u) => (uid && (blockedMe(uid, u.id) || iBlocked(uid, u.id)) ? pubFor(uid, u.id) : u)),
  };
}
// what is waiting for the people who run the server: ban appeals (for those who can ban) and
// messages from people the whitelist turned away (for those who manage the server)
function serverInbox(s, uid) {
  if (!uid) return undefined;
  const appeals = R.has(s, uid, 'banMembers') ? Object.values(s.bans || {}).filter((b) => b.appeal?.status === 'pending' && (!b.until || b.until > Date.now())).length : 0;
  const requests = R.has(s, uid, 'manageServer') ? (s.joinRequests || []).length : 0;
  return appeals || requests ? { appeals, requests } : undefined;
}
/**
 * Tell the members of a server that it changed. `fresh`: who was just added to it.
 * This used to send every member the profiles of all members, each time: in the official server (650 people) one
 * person joining meant 650 × 650 profiles to build and send, which froze the whole server for seconds (joining took
 * ages, and every menu waiting for an answer from the server with it). Now, in a big server, the people already in
 * it get only the newcomers' profiles (they have everyone else's since they connected: readyPayload), the
 * newcomers get everyone's, and members who aren't online get nothing (they get it all when they connect).
 */
function emitServer(s, fresh = []) {
  // roles or channel rules changed: whoever may no longer be in their voice channel gets disconnected
  for (const [u, v] of voice) {
    const c = D.channels[v.channelId];
    if (c?.serverId === s.id && s.members.includes(u) && !R.hasIn(s, u, c, 'connectVoice')) {
      io.to(v.socketId).emit('voice:kicked', { channelId: c.id, why: 'perm' });
      leaveVoice(u);
    }
  }
  let all = null;
  const newcomers = fresh.map(pub).filter(Boolean);
  const small = s.members.length <= 60;
  for (const m of s.members) {
    if (!online.has(m)) continue;
    const users = small || fresh.includes(m) ? (all ||= s.members.map(pub).filter(Boolean)) : newcomers;
    toUsers([m], 'server', serverPayload(s, m, users));
  }
}
/** A small notice in the DM between two people ("X mentioned you in their story"); the DM is made if there is none yet. */
// (messages sent, by their nonce: a message sent again is not posted twice, message:send)
const sentNonces = new Map();
function dmNote(from, to, msg) {
  if (!D.users[to] || D.users[to].deleted || rels(to)[from] === 'blocked') return null;
  let c = Object.values(D.channels).find((x) => x.type === 'dm' && x.recipients.includes(from) && x.recipients.includes(to));
  if (!c) {
    c = { id: store.id(), type: 'dm', recipients: [from, to], createdAt: Date.now(), lastMessageId: null };
    D.channels[c.id] = c;
    store.save();
    emitChannel(c);
  }
  const m = addMessage(c.id, { authorId: from, ...msg });
  if (!msg.type) { awards.track(from, c); streaks.onMessage(c, from); } // a real message (a reply to a story): counts like one typed in the chat
  return m;
}
function emitChannel(c) {
  if (isDMish(c)) for (const r of c.recipients) toUsers([r], 'channel', { channel: c, users: c.recipients.map((id) => pubFor(r, id)) });
  else emitServer(D.servers[c.serverId]);
}
function broadcastUser(uid) {
  const p = pub(uid), all = [...related(uid)];
  const masked = all.filter((id) => blockedMe(id, uid) || iBlocked(id, uid));
  toUsers(masked.length ? all.filter((id) => !masked.includes(id)) : all, 'user', p);
  for (const id of masked) toUsers([id], 'user', pubFor(id, uid));
  io.to('user:' + uid).emit('me', me(uid));
}

function readyPayload(uid) {
  const users = {};
  for (const id of related(uid)) users[id] = pubFor(uid, id);
  const channels = {};
  for (const c of userDMs(uid)) channels[c.id] = c;
  const servers = userServers(uid).map((s) => {
    const p = serverPayload(s, uid);
    p.channels.forEach((c) => (channels[c.id] = c));
    return p.server;
  });
  const voiceStates = {};
  for (const [u, v] of voice) if (canAccess(uid, D.channels[v.channelId]) && !apart(uid, u)) voiceStates[u] = stateOf(v);
  const callList = [...calls.values()].filter((c) => canAccess(uid, D.channels[c.channelId])).map(callPayload);
  const reads = {};
  const previews = {}; // DM -> its last message, short (the phone app's chat list shows it under the name)
  for (const c of userDMs(uid)) { const last = D.messages[c.id]?.at(-1); if (last && !isBanned(D.users[last.authorId]) && (c.type === 'dm' || !apart(uid, last.authorId))) previews[c.id] = previewOf(last); }
  const unread = {}; // DM -> how many messages came in after the last one this person read (so the number is still there after a reload)
  for (const c of userDMs(uid)) {
    if (!D.reads?.[c.id]) continue;
    reads[c.id] = D.reads[c.id];
    const list = D.messages[c.id] || [];
    const at = D.reads[c.id][uid] ? list.findIndex((m) => m.id === D.reads[c.id][uid]) : -1;
    if (at < 0) continue; // (never opened, or the read message is gone: no guess)
    let n = 0;
    for (let i = at + 1; i < list.length && n < 99; i++) if (list[i].authorId !== uid && ['default', 'profile_like', 'story_mention', 'bio_mention', 'ft_match'].includes(list[i].type)) n++;
    if (n) unread[c.id] = n;
  }
  return { version: liveVersion, christmas: !!D.settings.christmas, officialStickers: D.officialStickers || [], reads, unread, previews, me: me(uid), users, relationships: { ...rels(uid) }, channels, servers, voice: voiceStates, calls: callList, study: study.visible((cid) => canAccess(uid, D.channels[cid])), latestAnnouncement: announcements.latest() };
}

// ---------------------------------------------------------------- messages

/** a message, short: what a chat list shows under the name (the same shape as previewOf in public/js/state.js) */
function previewOf(m) {
  const k = m.e2e && !m.content ? 'e2e' : m.voice ? 'voice' : m.video ? 'video' : m.attachments?.length ? 'img' : m.gif ? 'gif' : m.sticker ? 'sticker' : m.poll ? 'poll' : m.gift ? 'gift' : m.type !== 'default' ? m.type : null;
  return { id: m.id, a: m.authorId, ts: m.ts, t: (m.content || '').slice(0, 120), ...(k ? { k } : {}) };
}

// someone tagged a friend in a clip: a message from them in their DM (the clip shows as its card; tag: 'clip' puts
// "tagged you in a clip" over it). Not when either blocked the other.
function tagDM(from, to, clipId) {
  if (!D.users[from] || !D.users[to] || from === to) return;
  if (rels(to)[from] === 'blocked' || rels(from)[to] === 'blocked') return;
  let c = Object.values(D.channels).find((x) => x.type === 'dm' && x.recipients.includes(from) && x.recipients.includes(to));
  if (!c) {
    c = { id: store.id(), type: 'dm', recipients: [from, to], createdAt: Date.now(), lastMessageId: null, openedBy: from };
    D.channels[c.id] = c;
    store.save();
    for (const id of c.recipients) toUsers([id], 'channel', { channel: c, users: c.recipients.map((r) => pubFor(id, r)) });
  }
  addMessage(c.id, { authorId: from, content: `${process.env.ACCORD_PUBLIC_URL || SITE_URL}/clip/${clipId}`, tag: 'clip' });
}

function addMessage(channelId, msg) {
  const c = D.channels[channelId];
  const list = (D.messages[channelId] ||= []);
  const m = { id: store.id(), channelId, ts: Date.now(), type: 'default', content: '', attachments: [], reactions: {}, ...msg };
  list.push(m);
  c.lastMessageId = m.id;
  if (c.type === 'dm' && m.authorId && !c.spoke?.[m.authorId]) (c.spoke ||= {})[m.authorId] = 1; // (who has written here: canDM)
  store.touch(); // (the channel's "last message" is put right from the message file after a crash: store.js)
  store.save(channelId);
  // (in servers and groups, people who blocked the author don't get it; in a DM nobody can write after a block)
  toUsers(audience(c).filter((id) => c.type === 'dm' || !apart(id, m.authorId)), 'message', m);
  push.message(c, m);
  return m;
}
// Slow mode (a channel setting): when each member last wrote in a slowed channel. Kept in memory only.
const SLOW_MAX = 6 * 3600;
const slowLast = new Map(); // channelId:userId -> time
setInterval(() => { const now = Date.now(); for (const [k, at] of slowLast) if (now - at > SLOW_MAX * 1000) slowLast.delete(k); }, 10 * 60e3).unref();
// Anti-spam: each user can send at most 10 messages per 15 seconds.
const SEND_LIMIT = { count: 10, windowMs: 15000 };
const sendTimes = new Map(); // uid -> timestamps of recent sends
function checkSendRate(uid) {
  const now = Date.now();
  const recent = (sendTimes.get(uid) || []).filter((t) => now - t < SEND_LIMIT.windowMs);
  if (recent.length >= SEND_LIMIT.count) {
    sendTimes.set(uid, recent);
    fail(`You are sending messages too quickly. Try again in ${Math.ceil((SEND_LIMIT.windowMs - (now - recent[0])) / 1000)}s.`);
  }
  recent.push(now);
  sendTimes.set(uid, recent);
}
setInterval(() => {
  const now = Date.now();
  for (const [u, list] of sendTimes) if (!list.some((t) => now - t < SEND_LIMIT.windowMs)) sendTimes.delete(u);
}, 60000).unref();
function findMessage(channelId, id) {
  return (D.messages[channelId] || []).find((m) => m.id === id);
}

// ---------------------------------------------------------------- voice & calls

// sa: the client can receive screen-share audio (a third transceiver); screenAudio: sharing sound with their screen
const stateOf = (v) => ({ channelId: v.channelId, muted: v.muted, deafened: v.deafened, video: v.video, screen: v.screen, screenAudio: v.screenAudio, sa: v.sa, since: v.since, ...(v.silenced ? { silenced: true } : {}), ...(v.serverMuted ? { serverMuted: true } : {}), ...(v.audience ? { audience: true } : {}) });
/**
 * Someone muted by ReTidl staff may join voice and listen, but not be heard or seen: their mic stays off and
 * camera and screen share are off. "silenced" also tells everyone else's app to play nothing from them.
 */
function silenceIfMuted(uid, v) {
  // muted by ReTidl staff (everywhere), or muted in voice by the admins of the server this voice channel is in
  const srv = D.servers[D.channels[v.channelId]?.serverId];
  // (a stage channel: only its moderators and the people invited to speak can talk; everyone else listens)
  const ch = D.channels[v.channelId];
  const audience = !!(ch?.stage && srv && boosts.perks(srv).stage && !R.has(srv, uid, 'muteMembers') && !(ch.speakers || []).includes(uid));
  v.silenced = !!safety.mutedInfo(D.users[uid]) || !!srv?.voiceMutes?.[uid] || audience;
  v.serverMuted = !!srv?.voiceMutes?.[uid] || audience || undefined;
  if (audience) v.audience = true; else delete v.audience;
  if (v.silenced) { v.muted = true; v.video = false; v.screen = false; v.screenAudio = false; }
  return v;
}
// a talk-only voice channel (not a stage: there the audience listens)
// (moderators: anyone who can time out members, can still mute themselves and stay quiet)
const isTalkOnly = (c, uid) => !!(c?.talk && c.type === 'voice' && !c.stage && !(uid && D.servers[c.serverId] && R.has(D.servers[c.serverId], uid, 'muteMembers')));
const TALK_SILENT_MS = 60e3;
// every 5 s: whoever's mic in a talk-only channel picked up no sound for a minute is taken out (people muted by staff
// or the server's admins can't talk, so they are left alone; a dropped connection is waited for)
setInterval(() => {
  const now = Date.now();
  for (const [u, v] of [...voice]) {
    if (!isTalkOnly(D.channels[v.channelId], u) || v.gone) continue;
    if (v.silenced) { v.heard = now; continue; }
    if (now - (v.heard || v.since || now) < TALK_SILENT_MS + 4000) continue; // (+4 s: the app's last report may be late)
    io.to(v.socketId).emit('voice:kicked', { channelId: v.channelId, why: 'silent' });
    leaveVoice(u);
  }
}, 5000);
const roomMembers = (cid) => [...voice.entries()].filter(([, v]) => v.channelId === cid).map(([u]) => u);

function broadcastVoice(uid, channelId, state) {
  toUsers(audience(D.channels[channelId]).filter((id) => !apart(id, uid)), 'voice', { userId: uid, channelId, state });
}
function callPayload(call) {
  return { channelId: call.channelId, ringing: [...call.ringing], startedBy: call.startedBy, startedAt: call.startedAt, active: true, by: pub(call.startedBy) || undefined };
}
function declineCall(uid, channelId) {
  const call = calls.get(channelId);
  if (!call || !call.ringing.has(uid)) return;
  call.ringing.delete(uid);
  (call.declined ||= new Set()).add(uid); // (declined is not "missed": push.js)
  emitCall(channelId);
}
// the phone app's "Decline" button on its incoming-call screen works without opening the app
app.post('/api/call/decline', (req, res) => {
  const uid = D.tokens[req.body?.token];
  if (uid && typeof req.body.channelId === 'string') declineCall(uid, req.body.channelId);
  res.json({ ok: true });
});
const pushRinging = new Map(); // channelId -> who the phones were last told is ringing
function emitCall(channelId) {
  const c = D.channels[channelId];
  const call = calls.get(channelId);
  toUsers(audience(c), 'call', call ? callPayload(call) : { channelId, ringing: [], active: false });
  push.call(c, call, pushRinging.get(channelId) || new Set());
  if (call) pushRinging.set(channelId, new Set(call.ringing));
  else pushRinging.delete(channelId);
}
function ringTimer(call) {
  clearTimeout(call.timer);
  call.timer = setTimeout(() => {
    if (calls.get(call.channelId) !== call) return;
    call.ringing.clear();
    emitCall(call.channelId);
  }, 30000);
}
function leaveVoice(uid) {
  const v = voice.get(uid);
  if (!v) return;
  voice.delete(uid);
  broadcastVoice(uid, v.channelId, null);
  if (D.channels[v.channelId]?.serverId) bots?.onVoice(D.servers[D.channels[v.channelId].serverId], uid, D.channels[v.channelId], false);
  if (D.channels[v.channelId]?.type === 'om') om?.onLeaveVoice(uid, v.channelId); // (an OmTidl call is over when one hangs up)
  if (roomMembers(v.channelId).length === 0) study.end(v.channelId);
  const call = calls.get(v.channelId);
  // a DM or group call with one person left in it and nobody being rung any more is over (a server's voice channel
  // stays open): the last one is let go, which ends the call as below
  const left = roomMembers(v.channelId);
  if (call && left.length === 1 && !call.ringing.size && isDMish(D.channels[v.channelId])) {
    const last = voice.get(left[0]);
    if (last) io.to(last.socketId).emit('voice:kicked', { channelId: v.channelId, why: 'ended' });
    leaveVoice(left[0]);
    return;
  }
  if (call && roomMembers(v.channelId).length === 0) {
    clearTimeout(call.timer);
    calls.delete(v.channelId);
    emitCall(v.channelId);
    const m = findMessage(v.channelId, call.messageId);
    if (m) {
      m.endedAt = Date.now();
      m.participants = [...call.participants];
      store.save(v.channelId);
      toUsers(audience(D.channels[v.channelId]), 'message:update', m);
    }
  }
}

// ---------------------------------------------------------------- relationships

const blockedEither = (a, b) => rels(a)[b] === 'blocked' || rels(b)[a] === 'blocked';
/** a block either way: the two don't exist for each other (messages, typing, voice and calls, member lists, profiles) */
const apart = (a, b) => !!a && !!b && a !== b && blockedEither(a, b);
function setRel(a, b, type) {
  if (type) rels(a)[b] = type;
  else delete rels(a)[b];
  store.save();
  io.to('user:' + a).emit('relationship', { userId: b, type: type || null, user: pubFor(a, b) });
}

// ---------------------------------------------------------------- validation

function fail(msg) {
  const e = new Error(msg);
  e.expose = true;
  throw e;
}
// (a text cut off at its limit never ends in half a custom emoji: "<:name:3fa…" is dropped whole)
const str = (v, max) => {
  if (typeof v !== 'string') return '';
  const t = v.trim();
  return t.length <= max ? t : t.slice(0, max).replace(/<:[a-z0-9_]{0,32}(?::[a-f0-9]{0,40}(?:\.[a-z]{0,4})?)?$/i, '');
};
// Short texts that may hold custom emoji (a bio, a comment, a caption): a custom emoji is written as a long
// <:name:file> but counts as two characters towards the limit, so a few emoji do not use the whole limit up.
const strTok = (v, max) => {
  const t = str(v, max * 3 + 200);
  return t.replace(/<:[a-z0-9_]{2,32}:[a-f0-9]{40}\.[a-z]{3,4}>/gi, '::').length <= max ? t : str(t, max);
};
// ---------------------------------------------------------------- media storage
// Uploaded images live in data/media, named by content hash (identical uploads share one file).
// Limits keep the disk from filling up; files nothing points to any more (replaced avatars,
// deleted messages/servers) are removed automatically. Uploads stop only when the DISK itself is nearly full (less
// than minFreeMB left), not at a fixed folder size: a fixed 5000 MB cap once stopped every upload while the disk had
// plenty of room. An optional hard cap is still possible. Tune in accord.config.json:
//   { "media": { "minFreeMB": 2000, "maxTotalMB": 0, "perUserDailyMB": 100 } }   (maxTotalMB 0 = no cap)
const MEDIA_LIMITS = {
  total: (Number(process.env.MEDIA_MAX_MB) || fileConfig.media?.maxTotalMB || 0) * 1024 * 1024,
  minFree: (fileConfig.media?.minFreeMB || 2000) * 1024 * 1024,
  perUserDaily: (fileConfig.media?.perUserDailyMB || 100) * 1024 * 1024,
};
// the disk's free space, checked at most every 30 s (null when this Node can't tell: then only the cap counts)
let diskFree = { at: 0, bytes: null };
function freeDisk() {
  if (Date.now() - diskFree.at < 30e3) return diskFree.bytes;
  let bytes = null;
  try { const s = fs.statfsSync(MEDIA); bytes = Number(s.bavail) * Number(s.bsize); } catch { /* older Node */ }
  diskFree = { at: Date.now(), bytes };
  return bytes;
}
const MEDIA_RE = /^[a-f0-9]{40}\.(png|jpg|gif|webp)$/;
let mediaBytes = 0;
for (const f of fs.readdirSync(MEDIA)) if (MEDIA_RE.test(f)) mediaBytes += fs.statSync(path.join(MEDIA, f)).size;
const uploadsToday = new Map(); // uid -> { day, bytes }

// Trust the file's bytes, not the type the client claims.
function sniffImage(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf.toString('latin1', 1, 4) === 'PNG') return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.toString('latin1', 0, 4) === 'GIF8') return 'gif';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

// Accepts a data: URL (saved to /media, content-addressed) or an existing /media URL.
function imageData(v, maxBytes, uid) {
  if (v === null || v === '') return null;
  if (typeof v === 'string' && /^\/media\/[a-f0-9]{40}\.(png|jpg|gif|webp)$/.test(v) && fs.existsSync(path.join(MEDIA, path.basename(v)))) return v;
  const m = typeof v === 'string' && v.match(/^data:image\/(png|jpe?g|gif|webp);base64,(.+)$/);
  if (!m) fail('Invalid image.');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > maxBytes) fail('Image is too large.');
  const ext = sniffImage(buf);
  if (!ext) fail('Invalid image.');
  const name = crypto.createHash('sha1').update(buf).digest('hex') + '.' + ext;
  const file = path.join(MEDIA, name);
  if (fs.existsSync(file)) return '/media/' + name; // already stored: costs nothing
  const free = freeDisk();
  if ((MEDIA_LIMITS.total && mediaBytes + buf.length > MEDIA_LIMITS.total) || (free !== null && free - buf.length < MEDIA_LIMITS.minFree)) {
    console.warn(`[media] upload refused: media ${(mediaBytes / 1048576).toFixed(0)} MB, disk free ${free === null ? '?' : (free / 1048576).toFixed(0)} MB`);
    fail('Image storage is full. Ask the server admin to free up space.');
  }
  if (uid) {
    const day = new Date().toDateString();
    let q = uploadsToday.get(uid);
    if (!q || q.day !== day) uploadsToday.set(uid, (q = { day, bytes: 0 }));
    if (q.bytes + buf.length > MEDIA_LIMITS.perUserDaily) fail('You have reached your daily upload limit. Try again tomorrow.');
    q.bytes += buf.length;
  }
  fs.writeFileSync(file, buf);
  mediaBytes += buf.length;
  return '/media/' + name;
}

// Delete media files nothing references. Recently written files are kept for a while, so an
// upload is never removed before the message/profile that uses it is saved.
async function cleanMedia() {
  const used = new Set();
  await store.scan((text) => { for (const [, f] of text.matchAll(/\/media\/([a-f0-9]{40}\.(?:png|jpg|gif|webp))/g)) used.add(f); });
  let removed = 0, freed = 0;
  for (const f of fs.readdirSync(MEDIA)) {
    if (!MEDIA_RE.test(f) || used.has(f)) continue;
    const file = path.join(MEDIA, f);
    const st = fs.statSync(file);
    if (Date.now() - st.mtimeMs < 15 * 60 * 1000) continue;
    fs.rmSync(file, { force: true });
    mediaBytes -= st.size;
    removed++;
    freed += st.size;
  }
  if (removed) console.log(`[media] removed ${removed} unused file(s), freed ${(freed / 1048576).toFixed(1)} MB`);
}
setTimeout(cleanMedia, 5000);
setInterval(cleanMedia, 30 * 60 * 1000).unref();
/**
 * A picture was just replaced or removed (profile picture, banner, server or group icon): delete its file
 * straight away instead of waiting for the next sweep. Files are named by their content, so two people with
 * the same picture share one file: it only goes when nothing in the data mentions it any more. A picture
 * that was reported stays as long as the report keeps a copy of the profile.
 */
function releaseMedia(...urls) {
  const names = urls.filter((v) => typeof v === 'string' && /^\/media\/[a-f0-9]{40}\.(png|jpg|gif|webp)$/.test(v)).map((v) => path.basename(v));
  if (!names.length) return;
  names.forEach((f) => released.add(f));
  // (a minute's worth together, after the change itself is in the data: looking through all of it takes a moment)
  releaseTimer ||= setTimeout(releaseNow, 60e3);
}
const released = new Set();
let releaseTimer = null;
async function releaseNow() {
  const names = new Set(released);
  released.clear();
  await store.scan((text) => { for (const f of names) if (text.includes(f)) names.delete(f); });
  releaseTimer = null;
  for (const f of names) {
    const file = path.join(MEDIA, f);
    try {
      const size = fs.statSync(file).size;
      fs.rmSync(file, { force: true });
      mediaBytes -= size;
    } catch { /* already gone */ }
  }
}
// one emoji: an ordinary one, or a server's custom emoji written as <:name:file>
const CUSTOM_EMOJI = /^<:[a-z0-9_]{2,32}:[a-f0-9]{40}\.(?:png|jpg|gif|webp)>$/i;
const emojiStr = (v) => (typeof v !== 'string' ? '' : CUSTOM_EMOJI.test(v.trim()) ? v.trim() : [...v.trim()].slice(0, 8).join(''));
function channelName(name, type) {
  let n = str(name, 100);
  // text channels: lowercase-with-dashes, letters, numbers and emoji (incl. skin tones, flags, ZWJ sequences)
  if (type === 'text' || type === 'forum') n = n.toLowerCase().replace(/\s+/g, '-').replace(/[^\p{L}\p{N}\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200d\ufe0f\u20e3_-]/gu, '');
  if (!n) fail('Channel name is required.');
  return n;
}
function serverPerm(uid, serverId, perm) {
  const s = D.servers[serverId];
  if (!s || !s.members.includes(uid)) fail('Server not found.');
  if (!R.has(s, uid, perm)) fail("You don't have permission to do that.");
  return s;
}
function removeMember(s, memberId, how = 'leave') {
  if (s.channels.includes(voice.get(memberId)?.channelId)) leaveVoice(memberId);
  s.members = s.members.filter((m) => m !== memberId);
  delete R.ensure(s).memberRoles[memberId];
  store.save();
  io.to('user:' + memberId).emit('server:delete', { id: s.id });
  boosts.touched(s.id); // (their boosts there stop counting)
  emitServer(s);
  bots?.onLeave(s, memberId, how);
}
function deleteServerData(s) {
  for (const cid of s.channels) {
    for (const [u, v] of voice) if (v.channelId === cid) leaveVoice(u);
    delete D.channels[cid];
    delete D.messages[cid];
  }
  for (const k of Object.keys(D.invites)) if (D.invites[k].serverId === s.id) delete D.invites[k];
  delete D.servers[s.id];
  store.save();
  toUsers(s.members, 'server:delete', { id: s.id });
}
// while someone is banned their messages are hidden, not deleted: taken off everyone's screen now, left out of what is
// fetched, and back once the ban ends
const historyFrom = (uid, c) => { const s = c?.serverId && D.servers[c.serverId]; return s && !R.hasIn(s, uid, c, 'readHistory') ? s.joinedAt?.[uid] || 0 : 0; }; // (readHistory)
// (0.314: "sendStickers" came apart from "attachFiles"; a channel rule about images is about stickers too)
if (!D.settings.permsV314) {
  for (const c of Object.values(D.channels)) for (const o of Object.values(c.overrides || {})) for (const k of ['allow', 'deny']) if (o[k]?.includes('attachFiles') && !o[k].includes('sendStickers')) o[k].push('sendStickers');
  D.settings.permsV314 = true;
  store.save();
}
const shownMessages = (list, uid, c) => { const from = historyFrom(uid, c); return list.filter((m) => (!from || m.ts >= from) && !isBanned(D.users[m.authorId]) && (c.type === 'dm' || !apart(uid, m.authorId))); };
function hideBanned(uid) {
  for (const [cid, list] of Object.entries(D.messages)) {
    const c = D.channels[cid];
    if (!c) continue;
    for (const m of list || []) if (m.authorId === uid) toUsers(audience(c), 'message:delete', { id: m.id, channelId: c.id });
  }
}
function deleteMessages(c, ids, quiet = false) {
  if (!c) return;
  const set = new Set(ids);
  const before = (D.messages[c.id] || []).length;
  const gone = (D.messages[c.id] || []).filter((m) => set.has(m.id));
  D.messages[c.id] = (D.messages[c.id] || []).filter((m) => !set.has(m.id));
  if (D.messages[c.id].length !== before) {
    for (const id of set) toUsers(audience(c), 'message:delete', { id, channelId: c.id });
    store.save(c.id);
    if (!quiet) bots?.onDelete(c, gone);
  }
}
function ownedServer(uid, serverId) {
  const s = D.servers[serverId];
  if (!s || !s.members.includes(uid)) fail('Server not found.');
  if (s.ownerId !== uid) fail('Only the server owner can do that.');
  return s;
}
// Invite codes are case-sensitive random strings; special links set by moderators are lowercase.
const findInvite = (code) => D.invites[code] || D.invites[String(code || '').toLowerCase()];
const vanityOf = (serverId) => Object.keys(D.invites).find((k) => D.invites[k].vanity && D.invites[k].serverId === serverId) || null;
function inviteCode(serverId, uid) {
  const vanity = vanityOf(serverId);
  if (vanity) return vanity;
  let code = Object.keys(D.invites).find((k) => D.invites[k].serverId === serverId && !D.invites[k].vanity);
  if (!code) {
    const abc = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    do code = Array.from(crypto.randomBytes(8), (b) => abc[b % abc.length]).join('');
    while (D.invites[code]);
    D.invites[code] = { serverId, createdBy: uid };
    store.save();
  }
  return code;
}

// ---------------------------------------------------------------- sockets

const hooks = {}; // set further down by modules that need to know (hooks.userDeleted)
const ticketFiles = require('./ticketfiles')({ D, dataDir: path.dirname(MEDIA), banned: (u) => safety.bannedInfo(u) }); // (screenshots and videos sent to support)
const safety = require('./safety')({
  ticketFiles, hooks, ipBans, guard: { linksOf: (id) => guard.linksOf(id) }, releaseMedia, voiceMuteChanged: (id) => { const v = voice.get(id); if (v) broadcastVoice(id, v.channelId, stateOf(silenceIfMuted(id, v))); },
  D, store, io, fail, str, pub, broadcastUser, toUsers, endSession, checkPassword, leaveVoice, removeMember, ftInfo: (id) => friendtidl.adminInfo(id), ftPending: () => friendtidl.pendingNames(), kdPending: () => kingdom.pending(),
  deleteServerData, deleteMessages, hideBanned, findMessage, canAccess, isDMish, joinOrder, setRel, rels, R, voice, online, earlyChanged, mail,
  e2eOpen: (m, key) => e2e.openReported(m, key),
});
R.setMonitor((uid) => safety.can(uid, 'badge')); // (badge staff see every channel, roles.js)
R.setFounder((uid) => safety.isFounder(uid)); // (the founder is an administrator in every server they're in)
// server onboarding: rules to accept and questions that give roles (server/onboarding.js)
const onboard = require('./onboarding')({ D, R, str, fail });
// end-to-end encrypted DMs and group DMs: keys and encrypted messages, checked (server/e2ee.js)
const e2e = require('./e2ee')({ D, fail, MSG_MAX });
// live translate: messages in another language shown in yours, through DeepL (server/translate.js)
const translator = require('./translate')({ D, fail, fileConfig, canAccess, findMessage, store });
R.setOnboarding(onboard.pending);
// Careers at ReTidl (server/careers.js, public/careers.html): open roles, applying, and the founder's tools
const careers = require('./careers')({
  D, store, str, pub, isFounder: (uid) => safety.isFounder(uid), userOfToken: (t) => (typeof t === 'string' && D.tokens[t]) || null,
  ageOf: (b) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(b || ''); if (!m) return null; const n = new Date(); let a = n.getUTCFullYear() - +m[1]; if (n.getUTCMonth() + 1 < +m[2] || (n.getUTCMonth() + 1 === +m[2] && n.getUTCDate() < +m[3])) a--; return a; },
  notifyUser: (uid, text) => safety.notify(uid, 'careers', text),
});
careers.routes(app, express);

const study = require('./study')({ D, fail, toUsers, audience, voice });
// the PC app (Electron) connections of each user: phone notifications can wait while one is open (server/push.js)
const desktopSockets = new Map(); // uid -> number of open PC app connections
const push = require('./push')({ D, store, rels, isDMish, R, desktopOpen: (uid) => (desktopSockets.get(uid) || 0) > 0, apns: require('./apns')(fileConfig.apns || {}) });
const discord = require('./discord')({ D, store, fail, str, R, imageData, channelName, emitServer, inviteCode, broadcastUser, toUsers, safety });
discord.routes(app);
const games = require('./games')({ D, store, fail, str, toUsers, related });
games.routes(app);
const movies = require('./movies')({ str });
const music = require('./music')({ str });
// A gift in a chat (server/subs.js): a message with a card; the first person to press its button gets the month.
const giftChat = {
  /** may this person write in that channel? (throws when not) */
  check(uid, channelId) {
    const c = D.channels[channelId];
    if (!canAccess(uid, c) || c.type === 'voice') fail('Channel not found.');
    const srv = !isDMish(c) && D.servers[c.serverId];
    if (srv && !R.hasIn(srv, uid, c, 'sendMessages')) fail("You don't have permission to send messages in this channel.");
    safety.checkNotMuted(uid);
  },
  sees: (uid, channelId) => canAccess(uid, D.channels[channelId]),
  /** put a gift link in a chat as a message from its buyer (it shows as a gift card) */
  link(from, channelId, url) {
    const c = D.channels[channelId];
    if (c && D.users[from] && canAccess(from, c)) addMessage(c.id, { authorId: from, content: url });
  },
  post(from, channelId, tier) {
    const c = D.channels[channelId];
    if (!c || !D.users[from]) return null;
    const id = store.id();
    const m = addMessage(c.id, { authorId: from, gift: { id, tier } });
    (D.gifts ||= {})[id] = { id, from, tier, channelId: c.id, messageId: m.id, at: Date.now() };
    store.save();
    return id;
  },
  claimed(g) {
    const c = D.channels[g.channelId], m = findMessage(g.channelId, g.messageId);
    if (!c || !m?.gift) return;
    m.gift.claimedBy = g.claimedBy;
    store.save();
    store.save(g.channelId);
    toUsers(audience(c), 'message:update', m);
  },
};
// supporter tiers (closed beta, no payment): higher limits and extras for the accounts staff give a tier to
const refs = require('./refs')({ D, store, fail, str, pub, safety, findByName, giveDalga: (...a) => dalga.give(...a), changed: (id) => broadcastUser(id) });
const subs = require('./subs')({ io, D, store, fail, str, safety, findByName, dmNote, changed: (id) => { broadcastUser(id); try { boosts.touched(); } catch { /* (still starting) */ } }, config: fileConfig.subs, stripeConfig: fileConfig.stripe, checkPassword: (u, pw) => checkPassword(u, pw), chat: giftChat });
// Server boosts (server/boosts.js): levels and what they unlock, used all over below
const boosts = require('./boosts')({ D, store, fail, subs, R, emitServer, broadcastUser, pub, announceBoost: (s, uid, level, was) => { const ch = sysChannel(s, 'boost'); if (ch) addMessage(ch.id, { authorId: uid, type: 'boost', ...(level > was ? { level } : {}) }); } });
stripeWebhook = subs.webhook;
const streaks = require('./streaks')({ D, store, toUsers, fail, str, safety, addMessage, useFreeze: subs.useFreeze, perks: subs.perks });
movies.routes(app);
music.routes(app);
const forum = require('./forum')({ D, store, fail, str, imageData, canAccess, audience, toUsers, R, safety, checkSendRate });
const announcements = require('./announce')({ D, store, io, fail, str, imageData, safety });
const awards = require('./awards')({ D, store, io, fail, str, rels, safety, imageData, notify: safety.notify, log: safety.log });
// (the notifications list: Home → Notifications; made before the parts that add to it)
const notifs = require('./notifs')({ D, store, io, pub, rels, clipBrief: (id) => clips.brief(id), push });
// Best Mod of the Month (Admin Panel, founder only)
var modmonth = require('./modmonth')({ D, store, fail, str, pub, safety, notify: notifs, onChange: (id) => broadcastUser(id) });
const follows = require('./follows')({ D, store, fail, pub, rels, notify: notifs, safety, privacyOf, canSee: (a, b) => canSeeProfile(a, b) }); // (following, next to friends)
// (free frames became things you claim in the Store: whoever already wore one keeps it, as theirs)
{
  let kept = 0;
  for (const u of Object.values(D.users)) {
    const f = u.frame;
    if (!f || f === 'custom' || u.deleted || u.frames?.includes(f) || !frameKnown(f)) continue;
    const r = frameRule(f);
    if (!r.tier && !r.price) { (u.frames ||= []).push(f); kept++; }
  }
  if (kept) store.save();
}
/** whoever wears a frame they may not any more (its tier or price changed, or their tier ran out) takes it off */
function dropFrames() {
  let dropped = false;
  for (const u of Object.values(D.users)) {
    if (!u.frame || u.deleted || frameOk(u.id, u.frame)) continue;
    delete u.frame;
    dropped = true;
    broadcastUser(u.id);
  }
  if (dropped) store.save();
}
setInterval(dropFrames, 10 * 60e3).unref();
setTimeout(dropFrames, 60e3).unref();
hooks.userBanned = (id) => subs.revoke(id);
// (var: profiles can be drawn before this line while the server starts)
var dalga = require('./dalga')({ D, store, fail, str, safety, subs, rels, dmNote, changed: (id) => broadcastUser(id), frameLook: (k) => { const sh = sharedOf(k); return !frameKnown(k) ? null : sh ? { frame: k, frameName: sh.name, frameImg: sh.image, frameFit: sh.fit } : { frame: k, frameName: k.charAt(0).toUpperCase() + k.slice(1) }; } });
// Lives (TikTok style) in Clips: server/lives.js
const lives = require('./lives')({
  D, io, store, fail, str, pub, safety, rels, follows, notifs, dalga, sfu: SFU, videoLocked: (u) => !!videoLock(u),
  liveReport: ({ userId, by, kind, reason }) => {
    D.liveReports ||= [];
    const r = { id: store.id(), at: Date.now(), userId, channelId: null, serverId: null, kind, reason, reporters: [by], status: 'open' };
    D.liveReports.push(r);
    if (D.liveReports.length > 500) D.liveReports.splice(0, D.liveReports.length - 500);
    safety.log(by, 'live_report', 'user', userId, reason);
    tellLiveStaff(r);
  },
});
var shop = require('./shop')({ D, store, fail, str, safety, imageData, releaseMedia, dalga, subs, FRAMES, EFFECTS: subs.EFFECTS, sharedOf, frameRule, frameOk, changed: (id) => broadcastUser(id), io });
const adminTest = require('./admintest')({ D, store, safety, fail, str, pub, emitServer: (s) => emitServer(s), broadcastUser: (id) => broadcastUser(id) });
safety.setTestGate(adminTest.pending);
// under 13: locked (only the screen to prove their age), nothing they made is removed (server/agelock.js)
const ageLock = require('./agelock')({ D, store, safety, fail, str, pub, broadcastUser: (id) => broadcastUser(id), dataDir: process.env.ACCORD_DATA || path.join(__dirname, '..', 'data'), sniffImage, didit: fileConfig.didit || {} });
diditWebhook = ageLock.webhook;
// (after scripts/refund-all.js --go: what the refunded money bought is taken back, once: server/refundapply.js)
setTimeout(() => { try { require('./refundapply')({ D, store, dataDir: process.env.ACCORD_DATA || path.join(__dirname, '..', 'data'), changed: (id) => broadcastUser(id) }); } catch (e) { console.error('[refund]', e.message); } }, 8000).unref();
// (at start: how many accounts the age system holds, against all of them, so a lockout shows in the log)
setTimeout(() => {
  let all = 0, under = 0, closed = 0, gated = 0, recent = 0;
  const weekAgo = Date.now() - 7 * 86400e3;
  for (const u of Object.values(D.users)) {
    if (u.deleted || u.bot) continue;
    all++;
    if (u.createdAt > weekAgo) recent++;
    if (u.underage) { under++; if (u.ageFailed) closed++; } else if (ageLock.gateMode?.(u.id)) gated++;
  }
  console.log(`[ages] accounts=${all} locked-as-under-13=${under} (of them closed after 2 failed scans: ${closed}) waiting-for-age-check=${gated} new-this-week=${recent}`);
}, 20e3).unref();
const clips = require('./clips')({ tagDM: (from, to, clipId) => tagDM(from, to, clipId), D, store, io, fail, str, strTok, perks: subs.perks, pub, pubFor, dalga: () => dalga, stickerOf, rels, safety, checkSendRate, notify: notifs, follows, canSeeProfile, boostPerks: (s) => boosts.perks(s), config: fileConfig.clips, imageData, releaseMedia, isGifUrl: (u) => u.startsWith(KLIPY_MEDIA), dataDir: process.env.ACCORD_DATA || path.join(__dirname, '..', 'data') });
clips.routes(app, express);
// (Creator Rewards were taken out in 0.297.0: its counting data goes too)
delete D.creators;
// IRL (server/irl.js): photo dumps of yourself, seen by your own age group
const irl = require('./irl')({ D, store, fail, str, pub, rels, groupOf: (id) => friendtidl.groupOf(id), ageOf: (b) => friendtidl.ageOf(b), clips, notify: notifs, safety, imageData });
// ReSpace (server/respace.js): pictures to discover and save into boards
const respace = require('./respace')({ D, store, fail, str, pub, rels, clips, notify: notifs, safety, follows });
// The Queen MingYue's Official Kingdom of ReTidl (server/kingdom.js): a make-believe country's website inside ReSpace
// the college servers of the kingdom: made by the kingdom (owned by the Queen's account); joining a college puts you in its server
const schoolServers = {
  exists: (sid) => !!D.servers[sid],
  make({ name, icon, description, ownerId, welcome }) {
    const sv = { id: store.id(), name, icon, description, ownerId, members: [ownerId], joinedAt: { [ownerId]: Date.now() },
      categories: [{ id: store.id(), name: 'Campus' }, { id: store.id(), name: 'Voice Channels' }], channels: [], createdAt: Date.now(), mentionPerm: true, kingdomSchool: true };
    R.ensure(sv);
    const add = (type, chName, cat, topic = '') => {
      const c = type === 'text' ? { id: store.id(), type, serverId: sv.id, name: chName, topic, categoryId: sv.categories[cat].id, createdAt: Date.now(), lastMessageId: null }
        : { id: store.id(), type, serverId: sv.id, name: chName, categoryId: sv.categories[cat].id, createdAt: Date.now() };
      D.channels[c.id] = c;
      sv.channels.push(c.id);
      return c;
    };
    const hello = add('text', 'welcome', 0, 'Welcome, new students!');
    add('text', 'general', 0, 'Talk with your classmates.');
    add('text', 'homework', 0, 'Help each other with homework.');
    add('voice', 'Study Hall', 1);
    D.servers[sv.id] = sv;
    store.save();
    if (welcome) addMessage(hello.id, { authorId: ownerId, content: welcome });
    emitServer(sv);
    return sv.id;
  },
  join(sid, uid) {
    const sv = D.servers[sid];
    if (!sv || sv.members.includes(uid) || D.users[uid]?.bot) return;
    const ban = sv.bans?.[uid];
    if (ban && !(ban.until && ban.until <= Date.now())) return; // (banned from the college server: they still study, but stay out)
    sv.members.push(uid);
    (sv.joinedAt ||= {})[uid] = Date.now();
    store.save();
    emitServer(sv, [uid]);
    const sys = sysChannel(sv, 'join');
    if (sys) addMessage(sys.id, { authorId: uid, type: 'join' });
    bots?.onJoin(sv, uid);
  },
  leave(sid, uid) {
    const sv = D.servers[sid];
    if (sv && sv.members.includes(uid) && sv.ownerId !== uid) removeMember(sv, uid);
  },
};
const kingdom = require('./kingdom')({ D, store, fail, str, clips, safety, pub, toUser: (id, ev, p) => io.to('user:' + id).emit(ev, p), changed: (id) => broadcastUser(id), notify: notifs, schoolServers });
kdProfile = kingdom.profile;
// Art (server/art.js): art on profiles and commissions paid in Dalga (held until delivered; ReTidl keeps 30%)
const art = require('./art')({ D, store, fail, str, pub, rels, clips, dalga, notify: notifs, safety, toUser: (id, ev, p) => toUsers([id], ev, p), dmNote: (a, b, m) => dmNote(a, b, m), origin: process.env.ACCORD_PUBLIC_URL || '${SITE_URL}' });
// ReTidl Wrapped (server/wrapped.js): your year on ReTidl
const wrapped = require('./wrapped')({ D, store, fail, pub, rels, follows, isDMish, safety });
// FriendTidl (server/friendtidl.js): swipe to find friends, only in your own age group
const friendtidl = require('./friendtidl')({ D, store, io, fail, str, pub, rels, setRel, notify: notifs, safety, broadcastUser: (id) => broadcastUser(id), blockedEither, tierOf: (id) => subs.tierOf(id), dalga: () => dalga, dmNote: (from, to, msg) => dmNote(from, to, msg) });
const unreads = require('./unreads')({ D, store, io, fail, str, pub, rels, imageData, releaseMedia, safety, follows, checkSendRate, changed: (id) => broadcastUser(id), checkPassword, findByLogin, notify: notifs });
const linkPreview = require('./linkpreview')({ fail, str, baseUrl: process.env.ACCORD_PUBLIC_URL || '${SITE_URL}' });
linkPreview.routes(app);
// "Continue with ReTidl" for UnReads (unreads.${SITE_HOST}): server/sso.js
const sso = require('./sso')({ app, D, store, route, fail, newToken, safety, networkBlock, pub });
// "Continue with UnTidl": moving an UnTidl account here (profile, clips, friends): server/untidl-import.js
const untidlIn = require('./untidl-import')({ app, D, store, fail, newToken, safety, networkBlock, imageData, rels, setRel, follows, clips, socials: require('./socials'), addProfile, syncProfile,
  bots: () => bots, config: () => fileConfig, siteUrl: () => SITE_URL, emitTo: (id, x) => { broadcastUser(id); if (x?.untidlImport) io.to('user:' + id).emit('untidl:import', x.untidlImport); } });
const qrlogin = require('./qrlogin')({ app, D, route, fail, newToken, safety, networkBlock, pub, clientInfo, clientIp }); // (logging in with a QR from the phone app)
const googlePlay = require('./googleplay')({ D, store, fail, str, safety, dalga, subs, changed: (id) => broadcastUser(id) });
const sounds = require('./sounds')({ D, store, io, fail, str, dataDir: path.dirname(MEDIA), config: fileConfig.clips, perks: (id) => ({ ...subs.perks(id), sounds: subs.perks(id).sounds + dalga.extra(id, 'sounds') }), boostPerks: (s) => boosts.perks(s), banned: (u) => safety.bannedInfo(u), serverPerm, servers: (id) => userServers(id), voice, rels, R, safety }); // (the sound panel)
sounds.routes(app, express);
ticketFiles.routes(app, express);
const stories = require('./stories')({ D, store, fail, str, pub, rels, toUsers, imageData, safety, releaseMedia, dmNote, clips, notify: notifs, checkSendRate, perks: subs.perks, clipBrief: clips.brief, isGifUrl: (u) => u.startsWith(KLIPY_MEDIA) });
stories.routes(app);
// videos in chats: uploaded like a story's video, converted in the clips' queue (server/chatvideo.js)
const chatVideo = require('./chatvideo')({ D, store, clips, safety, findMessage: (cid, id) => findMessage(cid, id), updateMessage: (c, m) => { store.save(c.id); toUsers(audience(c), 'message:update', m); } });
chatVideo.routes(app);
// voice messages in chats: a weekly number by tier, gone after 7 days, optionally listen-once (server/voicenotes.js)
const voiceNotes = require('./voicenotes')({ D, store, safety, perks: (uid) => subs.perks(uid), canAccess: (uid, c) => canAccess(uid, c), findMessage: (cid, id) => findMessage(cid, id), updateMessage: (c, m) => { store.save(c.id); toUsers(audience(c), 'message:update', m); }, dataDir: process.env.ACCORD_DATA || path.join(__dirname, '..', 'data'), ffmpeg: process.env.FFMPEG || fileConfig.clips?.ffmpeg || (() => { try { return require('ffmpeg-static'); } catch { return 'ffmpeg'; } })() });
voiceNotes.routes(app);
hooks.serverChanged = (s) => emitServer(s);
// Bots (bots.js, botkit.js): ReTidl's own (AutoMod, PBot, Turtle-bot, Dinasour) and the ones people make
let bots = null;
setImmediate(() => {
  bots = require('./bots')({
    D, store, fail, str, pub, R, toUsers, addMessage, findMessage, canAccess, isDMish, imageData, findByName, TERMS_VERSION, sysChannel, emitServer, emitChannel, dmNote, presence, voice, makePoll, checkSendRate, broadcastUser, channelName, checkName,
    id: () => store.id(),
    removeMember: (s, uid, how) => removeMember(s, uid, how),
    removeMessages: (c, ids) => deleteMessages(c, ids, true),
    updateMessage: (c, m) => { store.save(c.id); toUsers(audience(c), 'message:update', m); },
    createChannel: (s, { name, categoryId, overrides }) => {
      const c = { id: store.id(), type: 'text', serverId: s.id, name: channelName(name, 'text'), topic: '', categoryId: categoryId || null, createdAt: Date.now(), lastMessageId: null, ...(overrides ? { overrides } : {}) };
      D.channels[c.id] = c;
      s.channels.push(c.id);
      store.save();
      emitServer(s);
      return c;
    },
    deleteChannel: (c) => {
      const s = D.servers[c.serverId];
      if (!s) return;
      s.channels = s.channels.filter((id) => id !== c.id);
      delete D.channels[c.id];
      delete D.messages[c.id];
      store.save();
      emitServer(s);
    },
    inviteUrl: (sid, uid) => `https://untidl.com/invite/${inviteCode(sid, uid)}`,
    baseUrl: process.env.ACCORD_PUBLIC_URL || SITE_URL,
    ownHost: (h) => /(^|\.)untidl\.com$/.test(h),
    isOnline: (id) => !!online.get(id)?.size,
    isFounder: (id) => safety.isFounder(id),
    boostLevel: (s) => boosts.levelOf(s),
    kickSockets: (id) => io.in('user:' + id).disconnectSockets(true),
    safetyLog: (...a) => safety.log(...a),
    tierOf: (id) => subs.tierOf(id),
    leaveVoice: (id) => leaveVoice(id),
    isStaff: (id) => safety.isStaff(id),
  });
});
// names that claim to be the ReTidl team, from before the rule (or back from a saved profile slot): cleared
function clearStaffNames() {
  for (const u of Object.values(D.users)) {
    if (u.deleted || safety.isStaff(u.id) || u.bot?.builtin) continue;
    let changed = false;
    if (u.displayName && reservedName(u.displayName)) { u.displayName = null; changed = true; }
    if (u.tagText && reservedName(u.tagText)) { u.tagText = ''; u.tagEmoji = ''; changed = true; }
    for (const slot of [...(u.profileSlots || []), ...(u.profileArchive || [])]) if (slot?.displayName && reservedName(slot.displayName)) slot.displayName = null;
    if (reservedName(u.username)) {
      let name;
      do name = `kullanici${crypto.randomInt(100000, 999999)}`; while (findByName(name));
      console.log(`[names] @${u.username} renamed to @${name} (looked like ReTidl staff)`);
      u.username = name;
      changed = true;
    }
    if (changed) { store.save(); if (online.has(u.id)) broadcastUser(u.id); }
  }
}
setTimeout(clearStaffNames, 5000).unref?.();
setInterval(clearStaffNames, 10 * 60e3).unref?.();

// OmTidl: voice calls with random strangers (omtidl.js)
let om = null;
setImmediate(() => {
  om = require('./omtidl')({
    roomOk: (u, sid) => { const s = D.servers[sid]; return !!s && s.members.includes(u) && boosts.perks(s).omRooms; },
    D, store, io, fail, str, pub, safety, toUsers, voice, leaveVoice, blockedEither,
    befriend: (a, b) => { if (blockedEither(a, b)) return; setRel(a, b, 'friend'); setRel(b, a, 'friend'); notifs.add(b, 'friend_accept', a); notifs.add(a, 'friend_accept', b); },
    liveReport: ({ userId, by, kind, reason }) => {
      D.liveReports ||= [];
      const r = { id: store.id(), at: Date.now(), userId, channelId: null, serverId: null, kind, reason, reporters: [by], status: 'open' };
      D.liveReports.push(r);
      if (D.liveReports.length > 500) D.liveReports.splice(0, D.liveReports.length - 500);
      safety.log(by, 'om_report', 'user', userId, reason);
      tellLiveStaff(r);
    },
  });
});

// keeping banned people out: networks, devices, emails, VPNs (guard.js)
const guard = require('./guard')({
  D, store, fail, pub, isPrivateIp, dataDir: path.dirname(MEDIA), config: fileConfig.network || {},
  hash: (s) => { if (!D.settings.ipSecret) { D.settings.ipSecret = crypto.randomBytes(32).toString('hex'); store.save(); } return crypto.createHmac('sha256', D.settings.ipSecret).update(s).digest('hex').slice(0, 32); },
  isStaff: (id) => safety.isStaff(id),
  log: (...a) => safety.log(...a),
  // an account found on a banned device: banned like the account it came from
  ban: (id, until, reason, from) => { safety.banUser(id, null, until, reason); guard.banAll(id, null, until, reason); safety.log(null, 'ban', 'user', id, reason, `ban evasion (@${D.users[from]?.username || '?'})`); },
});
cfBlock = require('./cfblock')({ D, store, cfg: fileConfig.firewall || {} });
const contests = require('./contests')({ D, store, io, fail, str, safety, imageData, releaseMedia, findByName });
hooks.userDeleted = (id) => { lives.endFor(id); clips.removeUser(id); stories.removeUser(id); contests.forget(id); notifs.removeUser(id); follows.removeUser(id); unreads.removeUser(id); };

io.use((socket, next) => {
  if (LOCK.maintenance && !hasBypass(socket.handshake.headers.cookie)) return next(new Error('maintenance')); // (Bakım Modu)
  const botId = bots?.authToken(socket.handshake.auth?.token);
  if (botId) { socket.data.uid = botId; socket.data.bot = true; socket.data.token = null; return next(); }
  const uid = D.tokens[socket.handshake.auth?.token];
  if (!uid || !D.users[uid] || D.users[uid].deleted || D.users[uid].deactivated) return next(new Error('unauthorized'));
  if (safety.bannedInfo(D.users[uid])) return next(new Error('banned'));
  const asBot = D.sessions[socket.handshake.auth.token]?.asBot;
  if (asBot) {
    if (!safety.isFounder(asBot) || !D.users[uid].bot) return next(new Error('unauthorized'));
    socket.data.uid = uid;
    socket.data.token = socket.handshake.auth.token;
    socket.data.asBot = asBot;
    D.sessions[socket.data.token].lastSeen = Date.now();
    return next();
  }
  socket.data.uid = uid;
  const token = (socket.data.token = socket.handshake.auth.token);
  const hs = socket.handshake;
  // unknown fields (e.g. no city header on this connection) keep what we knew before
  const info = Object.fromEntries(Object.entries(clientInfo(hs.headers, hs.address)).filter(([, v]) => v != null && v !== ''));
  const ipk = ipKey(hs.headers, hs.address);
  const stop = guard.check({ ip: String(hs.headers['cf-connecting-ip'] || hs.address || ''), ipk, headers: hs.headers, device: hs.auth?.device, fp: hs.auth?.fp, tz: hs.auth?.tz, uid, action: 'connect' }, { soft: true });
  if (stop) return next(new Error(stop.kind === 'vpn' || stop.kind === 'tor' ? 'vpn' : 'banned'));
  if (ipk) { info.ipk = ipk; if (!D.users[uid].altOf) D.users[uid].ipk = ipk; }
  D.sessions[token] = { createdAt: Date.now(), ...D.sessions[token], ...info, lastSeen: Date.now() };
  store.touch(); // (light, see store.js)
  next();
});

serverCountry(); // warm the cache used for sessions on the host PC / LAN
// Polls in chat: a question, 2-10 answers, single or multiple choice, open for 1 hour to 1 week.
//   message.poll = { question, options: [{ id, text }], multi, endsAt, votes: { optionId: [userId] } }
const POLL_HOURS = [1, 4, 8, 24, 72, 168];
function makePoll(p) {
  const question = str(p?.question, 300);
  if (!question) fail('Add a question for your poll.');
  const texts = (Array.isArray(p.options) ? p.options : []).map((o) => str(o, 55)).filter(Boolean);
  if (texts.length < 2) fail('A poll needs at least 2 answers.');
  if (texts.length > 10) fail('A poll can have at most 10 answers.');
  if (new Set(texts.map((x) => x.toLowerCase())).size !== texts.length) fail('Each answer must be different.');
  const hours = POLL_HOURS.includes(Number(p.hours)) ? Number(p.hours) : 24;
  const options = texts.map((text, i) => ({ id: 'o' + i, text }));
  return { question, options, multi: !!p.multi, endsAt: Date.now() + hours * 3600e3, votes: Object.fromEntries(options.map((o) => [o.id, []])) };
}

// What an account locked until it adds an email can still do (see the ambassador role in safety.js)
const NEEDS_EMAIL_OK = new Set(['email:start', 'email:verify', 'code:resend', 'account:export', 'account:delete', 'user:logout']);

// "Download all my chats": DMs and groups in full, plus everything you wrote in servers, as plain text.
function exportChats(uid, lang) {
  const tr = lang === 'tr';
  const u = D.users[uid];
  const name = (id) => { const x = D.users[id]; return !x ? '?' : x.deleted ? (tr ? 'Silinmiş Kullanıcı' : 'Deleted User') : '@' + x.username; };
  const time = (ts) => new Date(ts).toISOString().replace('T', ' ').slice(0, 16);
  const line = (m) => `[${time(m.ts)}] ${name(m.authorId)}: ${m.content || ''}${m.poll ? `[${tr ? 'Anket' : 'Poll'}] ${m.poll.question} (${m.poll.options.map((o) => `${o.text}: ${(m.poll.votes[o.id] || []).length}`).join(', ')})` : ''}${(m.attachments || []).map((a) => ' ' + a.url).join('')}${m.gif ? ' ' + m.gif.url : ''}`.trimEnd();
  const out = [`ReTidl — ${tr ? 'sohbet dışa aktarımı' : 'chat export'}`, `${tr ? 'Hesap' : 'Account'}: @${u.username}`, `${tr ? 'Tarih' : 'Date'}: ${time(Date.now())} UTC`, ''];
  for (const c of userDMs(uid)) {
    const list = (D.messages[c.id] || []).filter((m) => m.type === 'default' || m.content);
    if (!list.length) continue;
    const title = c.type === 'dm' ? (tr ? 'Özel mesaj: ' : 'Direct messages with ') + c.recipients.filter((r) => r !== uid).map(name).join(', ') : (tr ? 'Grup: ' : 'Group: ') + (c.name || c.recipients.map(name).join(', '));
    out.push(`=== ${title} ===`, ...list.map(line), '');
  }
  for (const s of userServers(uid)) {
    for (const cid of s.channels) {
      const mine = (D.messages[cid] || []).filter((m) => m.authorId === uid);
      if (!mine.length) continue;
      out.push(`=== ${s.name} › #${D.channels[cid]?.name || '?'} (${tr ? 'senin mesajların' : 'your messages'}) ===`, ...mine.map(line), '');
    }
  }
  return out.join('\n');
}

io.on('connection', (socket) => {
  const uid = socket.data.uid;
  const on = (ev, fn) => (socket.data.bot && !bots.BOT_EVENTS.has(ev) && !/^(commands:list|command:run|component:click|interaction:reply|commands:set)$/.test(ev)) ? null :
    socket.on(ev, async (data, cb) => {
      if (handingOver) return; // (handing over to the new server: not answered here, the app sends it again there)
      if (typeof cb !== 'function') cb = () => {};
      try {
        if (D.users[uid]?.needsEmail && !NEEDS_EMAIL_OK.has(ev)) fail('Add an email address to keep using ReTidl.');
        if (D.users[uid]?.underage && !ageLock.OK.has(ev)) fail('Your account is locked: ReTidl is for people aged 13 and over.');
        // (the age check: only on apps that show its screen, i.e. asked agecheck:mine; an older app keeps working until it updates)
        if (ev === 'agecheck:mine') socket.data.ageAware = true;
        else if (socket.data.ageAware && !ageLock.OK.has(ev) && ageLock.gated(uid)) fail('Confirm your age first.');
        const t0 = performance.now();
        const r = await fn(data && typeof data === 'object' ? data : {});
        const ms = performance.now() - t0;
        if (ms > 300) slowLog(ev, ms);
        noteWork(`${ev}${ms > 100 ? ` ${Math.round(ms)}ms` : ''}`);
        cb(r === undefined ? { ok: true } : r);
      } catch (e) {
        if (!e.expose) console.error(`[${ev}]`, e);
        cb({ error: e.expose ? e.message : 'Something went wrong.' });
      }
    });

  socket.join('user:' + uid);
  if (/Electron\//.test(socket.handshake.headers['user-agent'] || '')) {
    desktopSockets.set(uid, (desktopSockets.get(uid) || 0) + 1);
    socket.on('disconnect', () => { const n = (desktopSockets.get(uid) || 1) - 1; if (n > 0) desktopSockets.set(uid, n); else desktopSockets.delete(uid); });
  }
  shop.attach(socket, on, uid);
  unreads.attach(socket, on, uid);
  friendtidl.attach(socket, on, uid);
  wrapped.attach(socket, on, uid);
  irl.attach(socket, on, uid);
  respace.attach(socket, on, uid);
  kingdom.attach(socket, on, uid);
  art.attach(socket, on, uid);
  require('./notifprefs').attach(D, store, socket, on, uid);
  adminTest.attach(on, uid);
  ageLock.attach(on, uid);
  linkPreview.attach(socket, on, uid);
  sso.attach(socket, on, uid);
  untidlIn.attach(socket, on, uid);
  qrlogin.attach(socket, on, uid);
  // the theme, saved to the account: the other devices take it at once (public/js/theme.js)
  on('theme:sync', (d) => {
    const theme = {};
    for (const [k, v] of Object.entries(d?.theme || {}).slice(0, 40)) if (/^[a-z0-9-]{1,24}$/.test(k) && /^#[0-9a-f]{6}$/i.test(v)) theme[k] = v.toLowerCase();
    D.users[uid].themeSync = { theme, auto: !!d?.auto, at: Date.now() };
    store.save();
    socket.to('user:' + uid).emit('theme:sync', D.users[uid].themeSync);
    return { at: D.users[uid].themeSync.at };
  });
  googlePlay.attach(socket, on, uid);
  safety.attach(socket, on, uid);
  awards.attach(socket, on, uid);
  contests.attach(socket, on, uid);
  clips.attach(socket, on, uid);
  study.attach(socket, on, uid);
  push.attach(socket, on, uid);
  // Admin Panel → Banned networks: every blocked network (only its short code: the address itself is never kept),
  // whose account it came from, who blocked it, until when and why; each can be lifted on its own
  const ipAdmin = (fn) => (d) => { if (!safety.can(uid, 'ipBan')) fail("You don't have permission to do that."); return fn(d); };
  on('admin:ipbans', ipAdmin(() => ({
    list: Object.entries(D.ipBans).filter(([k]) => ipBan(k)).sort((a, b) => b[1].at - a[1].at)
      .map(([k, b]) => ({ key: k, code: k.slice(0, 8), user: b.userId ? pub(b.userId) : null, by: b.by ? pub(b.by) : null, at: b.at, until: b.until, reason: b.reason || '' })),
  })));
  on('admin:ipbans:remove', ipAdmin((d) => {
    const keys = d.userId ? Object.keys(D.ipBans).filter((k) => D.ipBans[k].userId === d.userId) : [String(d.key || '')].filter((k) => D.ipBans[k]);
    if (!keys.length) fail('That network is not blocked any more.');
    const b = D.ipBans[keys[0]];
    if (b.userId) safety.mayLift(uid, b.userId);
    for (const k of keys) delete D.ipBans[k];
    store.save();
    safety.log(uid, 'ip_unban', 'user', b.userId || '', '', `${keys.length} network(s)`);
    return { removed: keys.length };
  }));
  // Alt accounts (Admin Panel → Alt accounts, the founder only): a ready account with a random password and an email
  // that can never receive mail (….invalid), logged in at once on the founder's device. user.altOf = the founder.
  const founderOnly = (fn) => (d) => { if (!safety.isFounder(uid)) fail("You don't have permission to do that."); return fn(d || {}); };
  const altName = (want, self) => {
    const name = str(want, 32).replace(/^@/, '').toLowerCase();
    if (!/^[a-z0-9_.]{2,32}$/.test(name)) fail('Username must be 2-32 characters: letters, numbers, _ and . only.');
    const other = findByName(name);
    if ((other && other.id !== self) || nameHeldFor(name, self)) fail('Username is unavailable. Try adding numbers or punctuation.');
    return name;
  };
  const altRow = (a) => ({ ...pub(a.id), email: a.email, createdAt: a.createdAt, banned: !!(a.bannedUntil > Date.now()), refused: !!D.refused?.[a.id] });
  on('admin:alts', founderOnly(() => ({ alts: Object.values(D.users).filter((a) => a.altOf === uid && !a.deleted).sort((a, b) => b.createdAt - a.createdAt).map(altRow) })));
  on('admin:alt:create', founderOnly((d) => {
    let name;
    if (d.username) name = altName(d.username);
    else do { name = 'alt_' + crypto.randomBytes(3).toString('hex'); } while (findByName(name));
    const password = crypto.randomBytes(12).toString('base64url');
    const email = `alt-${crypto.randomBytes(5).toString('hex')}@alt.untidl.invalid`;
    const id = createUser({ username: name, ...hashPassword(password), email, dev: true, birthDate: '2000-01-01' });
    D.users[id].altOf = uid;
    store.save();
    safety.log(uid, 'alt_create', 'user', id, '', '@' + name);
    return { user: altRow(D.users[id]), password, token: newToken(id) };
  }));
  on('admin:alt:login', founderOnly((d) => {
    const a = D.users[String(d.userId || '')];
    if (!a || a.altOf !== uid || a.deleted) fail('That is not one of your alt accounts.');
    return { token: newToken(a.id) };
  }));
  // Log in as a bot (the founder only): a session for a bot's account, used in the normal app (DMs, messages,
  // reactions…). Marked as opened by the founder (D.sessions[t].asBot): the founder's network and device are never
  // written onto the bot, and it only works while that account is the founder. Bots still can't join or make servers.
  on('admin:bot:login', founderOnly((d) => {
    const q = String(d.botId || '').trim();
    const b = D.users[q] || findByName(q.replace(/^@/, ''));
    if (!b || !b.bot || b.deleted) fail('There is no bot with that ID.');
    const t = newToken(b.id);
    D.sessions[t].asBot = uid;
    store.save();
    safety.log(uid, 'bot_login', 'user', b.id, '', '@' + b.username);
    return { token: t, bot: pub(b.id) };
  }));
  on('admin:alt:rename', founderOnly((d) => {
    const a = D.users[String(d.userId || '')];
    if (!a || a.altOf !== uid || a.deleted) fail('That is not one of your alt accounts.');
    const name = altName(d.username, a.id);
    a.username = name;
    store.save();
    broadcastUser(a.id);
    return { user: altRow(a) };
  }));
  // Refuse connection: the founder's own ban (guard.js refusedReq). Only the founder, never on staff.
  on('admin:refuse', async (d) => {
    if (!safety.isFounder(uid)) fail("You don't have permission to do that.");
    const u = D.users[String(d.userId || '')];
    if (!u || u.deleted) fail('That account does not exist.');
    if (safety.isFounder(u.id) || u.id === uid) fail("The founder can't be refused."); // (staff can be: the founder decides)
    if (!d.on) {
      if (!D.refused?.[u.id]) fail('That account is not refused.');
      const quiet = D.refused[u.id].quiet;
      await cfBlock?.lift(u.id);
      guard.refuseRemove(u.id);
      if (!quiet) safety.log(uid, 'unrefuse', 'user', u.id);
      return { ok: true };
    }
    const extra = Object.keys(D.tokens).filter((t) => D.tokens[t] === u.id).map((t) => D.sessions[t]?.ipk);
    const x = guard.refuseAdd(u.id, uid, extra);
    io.in('user:' + u.id).disconnectSockets(true);
    // d.vanish ("Refuse + delete, silently"): nothing in the audit log, and the account is deleted exactly the way
    // someone deletes their own (Settings → Delete account: disabled now, gone after 14 days, "asked to delete" in
    // Accounts). Only the founder sees that it was refused (D.refused[id].quiet, the user row's "refused").
    if (d.vanish) {
      D.refused[u.id].quiet = true;
      safety.deactivate(u.id, Date.now() + 14 * 86400e3);
      return { ok: true, ...x, vanished: true };
    }
    safety.log(uid, 'refuse', 'user', u.id, '', `${x.nets} network(s), ${x.devs} device(s)`);
    return { ok: true, ...x };
  });
  notifs.attach(socket, on, uid);
  bots.attach(socket, on, uid);
  guard.attach(socket, on, uid, safety.can, safety.mayLift, safety.isFounder);
  on('login:appcode', () => {
    for (const [k, v] of appCodes) if (v.until < Date.now() || v.uid === uid) appCodes.delete(k);
    let code = '';
    while (code.length < 15) code += crypto.randomInt(0, 10);
    appCodes.set(code, { uid, until: Date.now() + 10 * 60e3 });
    return { code };
  });
  sounds.attach(socket, on, uid);
  dalga.attach(socket, on, uid);
  lives.attach(socket, on, uid);
  om.attach(socket, on, uid);
  follows.attach(socket, on, uid);
  modmonth.attach(socket, on, uid);
  discord.attach(socket, on, uid);
  games.attach(socket, on, uid);
  movies.attach(socket, on, uid);
  music.attach(socket, on, uid);
  streaks.attach(socket, on, uid);
  stories.attach(socket, on, uid);
  voiceNotes.attach(socket, on, uid);
  subs.attach(socket, on, uid);
  boosts.attach(socket, on, uid);
  refs.attach(socket, on, uid);
  forum.attach(socket, on, uid);
  announcements.attach(socket, on, uid);
  if (!online.has(uid)) online.set(uid, new Set());
  const first = online.get(uid).size === 0;
  online.get(uid).add(socket.id);
  const tReady = performance.now();
  if (!D.users[uid]?.bot) subs.claimDonations(uid); // (a donation paid with their email before: theirs now)
  socket.emit('ready', readyPayload(uid));
  if (performance.now() - tReady > 300) slowLog('ready (log in)', performance.now() - tReady);
  if (first) broadcastUser(uid);

  socket.on('disconnect', () => {
    if (D.sessions[socket.data.token]) { D.sessions[socket.data.token].lastSeen = Date.now(); store.touch(); }
    const set = online.get(uid);
    set?.delete(socket.id);
    // (a call goes on directly between people, so a dropped connection to us gets 10 seconds to come back before it
    // counts as leaving: an update or a network blip no longer drops anyone from the call)
    const v = voice.get(uid);
    if (v?.socketId === socket.id) {
      clearTimeout(v.gone);
      v.gone = setTimeout(() => { if (voice.get(uid) === v && v.socketId === socket.id) leaveVoice(uid); }, 10000);
    }
    if (set && set.size === 0) {
      online.delete(uid);
      broadcastUser(uid);
    }
  });

  // ------------------------------------------------ account
  // a private profile's details, for someone allowed to see them
  on('profile:get', (d) => {
    const t = D.users[d.userId];
    if (!t || t.deleted) fail('User not found.');
    if (blockedMe(uid, t.id) || (apart(uid, t.id) && !safety.isStaff(uid))) return { blocked: true, details: { about: '', banner: null, pronouns: '', games: [], movies: [], music: [] } };
    if (!canSeeProfile(uid, t.id)) return { private: privacyOf(t).profile };
    if (isBanned(t) && !safety.isStaff(uid)) fail('User not found.');
    return { details: detailsOf(t) };
  });

  on('user:update', (d) => {
    const u = D.users[uid];
    if (d.privacy && typeof d.privacy === 'object') {
      const p = { ...privacyOf(u) };
      for (const k of Object.keys(PRIVACY)) if (PRIVACY[k].includes(d.privacy[k])) p[k] = d.privacy[k];
      if (p.follow === 'everyone' && p.profile === 'everyone' && p.dm === 'everyone') delete u.privacy; else u.privacy = p;
    }
    if ('displayName' in d) checkName(uid, str(d.displayName, 32));
    if ('tagText' in d) checkName(uid, str(d.tagText, 6));
    if ('displayName' in d) u.displayName = str(d.displayName, 32) || null;
    if ('about' in d) {
      u.about = strTok(d.about, subs.perks(uid).bio); // (190, more with a supporter tier)
      // people tagged in the bio (@username): remembered by id, so their names show for everyone who opens the
      // profile. A friend who is newly tagged gets a notice in the DM with them.
      const before = new Set(u.aboutMentions || []);
      const ids = [...new Set([...u.about.matchAll(/@([a-zA-Z0-9_.]{2,32})/g)].map((m) => findByName(m[1].replace(/\.+$/, ''))).filter((x) => x && !x.deleted && !isBanned(x) && x.id !== uid).map((x) => x.id))].slice(0, 10);
      if (ids.length) u.aboutMentions = ids; else delete u.aboutMentions;
      for (const id of ids) if (!before.has(id) && rels(uid)[id] === 'friend') { dmNote(uid, id, { type: 'bio_mention' }); notifs.add(id, 'bio_mention', uid); }
    }
    if ('customStatus' in d) u.customStatus = strTok(d.customStatus, 128);
    if ('bannerColor' in d) u.bannerColor = /^#[0-9a-f]{6}$/i.test(d.bannerColor) ? d.bannerColor : null;
    // profile colours: two colours the whole profile card is tinted with, top to bottom (null = the normal look)
    if ('themeColors' in d) {
      const ok = Array.isArray(d.themeColors) && d.themeColors.length === 2 && d.themeColors.every((c) => /^#[0-9a-f]{6}$/i.test(c));
      if (ok) u.themeColors = d.themeColors.map((c) => c.toLowerCase()); else delete u.themeColors;
    }
    if ('avatarColor' in d && /^#[0-9a-f]{6}$/i.test(d.avatarColor)) u.avatarColor = d.avatarColor;
    const oldPics = [u.avatar, u.banner];
    if ('avatar' in d) u.avatar = imageData(d.avatar, 2.5 * 1024 * 1024, uid);
    if ('banner' in d) u.banner = imageData(d.banner, 3 * 1024 * 1024, uid);
    releaseMedia(...oldPics.filter((v) => v && v !== u.avatar && v !== u.banner)); // the old files go now
    if ('pronouns' in d) u.pronouns = str(d.pronouns, 40);
    if ('hideLikes' in d) u.hideLikes = !!d.hideLikes || undefined; // likes are public unless you hide them
    // Hide Frames (Tide Pro): nobody's profile frame is drawn for this person (only on their own screens; the shop and
    // the frame picker still show frames)
    if ('hideFrames' in d) { if (d.hideFrames && !subs.perks(uid).hideFrames) fail('Hide Frames comes with Tide Pro.'); u.hideFrames = !!d.hideFrames || undefined; }
    if ('clipDownloads' in d) u.noClipDownloads = !d.clipDownloads || undefined; // off: nobody can download any of your clips
    if ('pride' in d) { if (d.pride) u.pride = true; else delete u.pride; } // the "Onurlu" rainbow badge: anyone may wear it (staff can also give it)
    if ('statusEmoji' in d) u.statusEmoji = emojiStr(d.statusEmoji);
    if ('tagText' in d) u.tagText = str(d.tagText, 6).replace(/[^\p{L}\p{N}_!?.-]/gu, '');
    if ('tagEmoji' in d) u.tagEmoji = emojiStr(d.tagEmoji);
    if ('movies' in d) u.movies = movies.clean(d.movies);
    if ('music' in d) u.music = music.clean(d.music); // songs I love (Deezer)
    // profile picture frame: one of the built-in ones (anyone may wear them)
    if ('frame' in d) {
      if (d.frame === 'custom' && !frameOk(uid, 'custom')) fail('Custom frames come with Tide Pro.');
      if (FRAMES.includes(d.frame) && !frameOk(uid, d.frame)) fail(frameWhy(d.frame));
      const sh = sharedOf(d.frame);
      if (typeof d.frame === 'string' && d.frame.startsWith('x:') && !sh) fail('That frame is not available any more.');
      if (sh && !frameOk(uid, d.frame)) fail(frameWhy(d.frame));
      if (FRAMES.includes(d.frame) || d.frame === 'custom' || sh) u.frame = d.frame; else delete u.frame;
    }
    if ('socials' in d) { // links to YouTube, TikTok, Instagram, GitHub, X (only the username part is kept: server/socials.js)
      const s = require('./socials').clean(d.socials, fail);
      if (Object.keys(s).length) u.socials = s; else delete u.socials;
    }
    if ('games' in d) {
      if (!Array.isArray(d.games)) fail('Invalid games list.');
      u.games = d.games.slice(0, 20).map((g) => ({ name: str(g?.name, 40), icon: g?.icon ? (games.isIcon(g.icon) ? g.icon : imageData(g.icon, 300 * 1024, uid)) : null })).filter((g) => g.name);
      games.upgradeCovers([u]).then((n) => { if (n) broadcastUser(uid); }).catch(() => {});
    }
    if ('status' in d && ['online', 'idle', 'dnd', 'invisible'].includes(d.status)) u.status = d.status;
    store.save();
    broadcastUser(uid);
    serverProfilesChanged(u); // (a server where they wear the profile they just changed sees it too)
  });

  // someone's public profile, for opening the profile of a person this app has not met yet (tagged in a bio)
  on('user:peek', (d) => {
    const x = D.users[d.id];
    if (!x || x.deleted) fail('User not found.');
    return { user: pubFor(uid, x.id) };
  });

  // A GIF from the GIF picker (KLIPY) as profile picture. The server fetches it once and keeps its own copy, so
  // nobody who sees the picture ever talks to KLIPY. `thumb` is the smaller version, used when the big one is too big.
  // Fast-Change: put on another of the 5 saved profiles (the one being worn is saved into its slot first)
  on('profile:slot', (d) => {
    const u = D.users[uid];
    const to = Math.round(Number(d.slot));
    if (!(to >= 0 && to < SLOTS)) fail('Choose a profile slot.');
    if (to >= slotsAllowed(uid)) fail('Profile slots 6-10 come with Tide.');
    const cur = Math.min(SLOTS - 1, Math.max(0, u.profileSlot | 0));
    if (to === cur) return { slot: cur };
    u.profileSlots = Array.from({ length: SLOTS }, (_, i) => u.profileSlots?.[i] || null);
    u.profileSlots[cur] = snapProfile(u);
    const next = u.profileSlots[to] || snapProfile(u); // (an empty slot starts as a copy of this profile)
    for (const k of PROFILE_KEYS) { if (next[k] === undefined) delete u[k]; else u[k] = JSON.parse(JSON.stringify(next[k])); }
    // a supporter look only while the tier allows it is handled where it is shown; a premium frame too
    u.profileSlots[to] = snapProfile(u);
    u.profileSlot = to;
    store.save();
    broadcastUser(uid);
    serverProfilesChanged(u);
    return { slot: to };
  });

  // "More saved profiles" (profiles past the 10 slots, see addProfile): put one on; the one worn now takes its place there
  on('profile:unarchive', (d) => {
    const u = D.users[uid];
    const i = Math.round(Number(d?.i));
    const p = u.profileArchive?.[i];
    if (!p) fail('That saved profile is gone.');
    const cur = Math.min(SLOTS - 1, Math.max(0, u.profileSlot | 0));
    u.profileSlots = Array.from({ length: SLOTS }, (_, x) => u.profileSlots?.[x] || null);
    u.profileArchive[i] = snapProfile(u);
    applyProfile(u, p);
    u.profileSlots[cur] = snapProfile(u);
    store.save();
    broadcastUser(uid);
    serverProfilesChanged(u);
    return { ok: true };
  });

  // A moving profile picture or banner: a GIF from the GIF picker (d.url / d.thumb) or one uploaded from the
  // device (d.data). With d.crop (the part chosen in the crop window) it is cut out and kept moving (server/animcrop.js).
  const cropping = new Set();
  // ---- shared frames (the frame picker shows them in their category; staff with "frames" manage them)
  const sharedOut = (f) => ({ id: f.id, name: f.name, group: f.group, tier: f.tier, price: f.price || 0, image: f.image, fit: f.fit });
  on('frames:list', () => ({
    frames: Object.values(D.sharedFrames || {}).sort((a, b) => a.createdAt - b.createdAt).map(sharedOut),
    canPublish: safety.can(uid, 'frames'),
    owned: D.users[uid].frames || [],
    // (what you may wear right now: the frame picker shows only these)
    usable: [...FRAMES, ...Object.keys(D.sharedFrames || {}).map((id) => 'x:' + id)].filter((k) => frameOk(uid, k)),
    rules: Object.fromEntries(FRAMES.map((k) => [k, frameRule(k)])),
    dalga: dalga.allowed(uid),
  }));
  on('frame:buy', (d) => {
    const key = str(d.key, 60), u = D.users[uid], price = frameRule(key).price;
    if (!dalga.allowed(uid)) fail('Dalga is not open yet.');
    if (!frameKnown(key) || !price) fail('This frame is not for sale.');
    if (u.frames?.includes(key)) fail('You already have this frame.');
    dalga.spend(uid, price * dalga.UNIT, 'frame');
    (u.frames ||= []).push(key);
    store.save();
    broadcastUser(uid);
    return { owned: u.frames };
  });
  // the founder: which tier a frame comes with (rented with the sub) and what it costs to keep (Dalga). 0 is none.
  // how many frames each tier gives (Tide → plans: "Unlock 24 frames with this tier"): the ones that come with it
  // or a lower tier (a frame's rule: frames:rule), ReTidl's own and the shared ones
  on('frames:tierCounts', () => {
    const keys = [...FRAMES, ...Object.keys(D.sharedFrames || {}).map((id) => 'x:' + id)];
    const counts = [0, 0, 0, 0];
    for (const k of keys) { const r = frameRule(k); for (let t = 1; t <= 3; t++) if (r.tier && r.tier <= t) counts[t]++; }
    return { counts };
  });
  on('frames:rule', (d) => {
    if (!safety.isFounder(uid)) fail("You don't have permission to do that.");
    const key = str(d.key, 60);
    if (!frameKnown(key)) fail('Choose a frame.');
    const tier = Math.max(0, Math.min(3, Math.round(Number(d.tier)) || 0)), price = Math.max(0, Math.min(10000, Math.round(Number(d.price)) || 0));
    const sh = sharedOf(key);
    if (sh) Object.assign(sh, { tier, price }); else (D.settings.frameRules ||= {})[key] = { tier, price };
    store.save();
    safety.log(uid, 'frame_rule', 'frame', key, '', `tier ${tier}, ${price} Dalga`);
    dropFrames();
    return { rule: frameRule(key) };
  });
  const frameFields = (d) => {
    const name = str(d.name, 32), group = str(d.group, 32);
    const tier = Math.round(Number(d.tier));
    if (!name) fail('Give the frame a name.');
    if (!group) fail('Choose a category.');
    if (!(tier >= 0 && tier <= 3)) fail('Choose who can use it.');
    return { name, group, tier, price: Math.max(0, Math.min(1000, Math.round(Number(d.price)) || 0)) };
  };
  const framesChanged = () => io.emit('frames');
  on('frames:publish', (d) => {
    if (!safety.can(uid, 'frames')) fail("You don't have permission to do that.");
    const u = D.users[uid];
    if (!u.frameCustom) fail('Make a custom frame first (Change Frame → Custom Frame), then share it.');
    D.sharedFrames ||= {};
    const f = { id: store.id(), ...frameFields(d), image: u.frameCustom, fit: fitOf(u.frameFit), createdBy: uid, createdAt: Date.now() };
    D.sharedFrames[f.id] = f;
    store.save();
    safety.log(uid, 'frame_publish', 'frame', f.id, '', `${f.name} (${f.group})`);
    framesChanged();
    return { frame: sharedOut(f) };
  });
  on('frames:edit', (d) => {
    if (!safety.can(uid, 'frames')) fail("You don't have permission to do that.");
    const f = D.sharedFrames?.[d.id];
    if (!f) fail('That frame is not available any more.');
    Object.assign(f, frameFields(d));
    store.save();
    safety.log(uid, 'frame_edit', 'frame', f.id, '', `${f.name} (${f.group})`);
    framesChanged();
    // (people wearing it who no longer have the tier stop showing it: frameOk)
    dropFrames();
    return { frame: sharedOut(f) };
  });
  on('frames:delete', (d) => {
    if (!safety.can(uid, 'frames')) fail("You don't have permission to do that.");
    const f = D.sharedFrames?.[d.id];
    if (!f) fail('That frame is not available any more.');
    delete D.sharedFrames[f.id];
    const wearing = Object.values(D.users).filter((x) => x.frame === 'x:' + f.id);
    for (const x of wearing) delete x.frame;
    store.save();
    releaseMedia(f.image);
    safety.log(uid, 'frame_delete', 'frame', f.id, '', f.name);
    framesChanged();
    for (const x of wearing) broadcastUser(x.id);
  });

  on('user:avatargif', async (d) => {
    const u = D.users[uid];
    safety.checkNotMuted(uid);
    const MAX = 4 * 1024 * 1024, IN_MAX = 8 * 1024 * 1024;
    const field = d.field === 'banner' ? 'banner' : 'avatar';
    const crop = cleanCrop(d.crop);
    let buf = null, source = null;
    if (typeof d.data === 'string') { // uploaded from the device: only with a crop (a plain upload goes through Save)
      const m = d.data.match(/^data:image\/(gif|webp|png|jpeg);base64,(.+)$/);
      if (!m || !crop) fail('Invalid image.');
      buf = Buffer.from(m[2], 'base64');
      if (buf.length > IN_MAX) fail('Image is too large.');
      if (!sniffImage(buf)) fail('Invalid image.');
    } else {
      for (const url of [d.url, d.thumb]) {
        if (typeof url !== 'string' || !url.startsWith(KLIPY_MEDIA) || url.length > 400 || /[\s<>"]/.test(url)) continue;
        try {
          const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
          const type = (r.headers.get('content-type') || '').split(';')[0];
          const lim = crop ? IN_MAX : MAX;
          if (!r.ok || !/^image\/(gif|webp|png|jpeg)$/.test(type) || Number(r.headers.get('content-length')) > lim) continue;
          const got = Buffer.from(await r.arrayBuffer());
          if (got.length > lim || !sniffImage(got)) continue;
          buf = got;
          break;
        } catch { /* could not fetch this one: try the smaller version */ }
      }
      if (!buf) fail('That GIF could not be used. Try another one.');
    }
    if (crop) {
      if (cropping.has(uid)) fail('Your last picture is still being prepared. Try again in a moment.');
      cropping.add(uid);
      try {
        const [w, h] = field === 'banner' ? [960, 320] : [320, 320];
        source = buf;
        buf = await cropAnim(buf, crop, w, h, MAX);
      } catch (e) {
        console.warn('[animcrop]', e.message);
        fail('That GIF could not be cropped. Try another one.');
      } finally { cropping.delete(uid); }
    }
    const stored = imageData(`data:image/${sniffImage(buf) === 'jpg' ? 'jpeg' : sniffImage(buf)};base64,${buf.toString('base64')}`, MAX, uid);
    // (the cropped picture is an animated WebP, which ffmpeg can't read later: its small copies are made now, from the GIF)
    if (source) thumbs.fromSource(source, crop, path.basename(stored), field);
    const old = u[field];
    u[field] = stored;
    if (old && old !== stored) releaseMedia(old);
    store.save();
    broadcastUser(uid);
    return { [field]: stored };
  });

  // Custom frame (Tide Pro): your own picture around your profile picture, sized and moved in the app.
  //   { image?: data URL (png / gif / webp), fit: { s: size (× the picture), x, y: offset (× the picture) } }
  on('frame:custom', (d) => {
    const u = D.users[uid];
    safety.checkNotMuted(uid);
    if (!canCustom(uid)) fail('Custom frames come with Tide Pro.');
    const old = u.frameCustom;
    if (d.image !== undefined && d.image !== old) {
      const img = imageData(d.image, 3 * 1024 * 1024, uid);
      if (!img || /\.jpg$/.test(img)) fail('Use a PNG, GIF or WebP picture (with a see-through middle) for your frame.');
      u.frameCustom = img;
    }
    if (!u.frameCustom) fail('Choose a picture for your frame.');
    u.frameFit = fitOf(d.fit);
    u.frame = 'custom';
    store.save();
    if (old && old !== u.frameCustom) releaseMedia(old);
    broadcastUser(uid);
    return { frameCustom: u.frameCustom, frameFit: u.frameFit };
  });

  on('user:username', (d) => {
    const u = D.users[uid];
    if (!checkPassword(u, String(d.password || ''))) fail('Password is incorrect.');
    const left = NAME_EVERY - (Date.now() - (u.usernameChangedAt || 0));
    if (left > 0) fail(`You can change your username again in ${Math.ceil(left / 86400e3)} days.`);
    const name = str(d.username, 32).replace(/^@/, '').toLowerCase();
    if (!/^[a-z0-9_.]{2,32}$/.test(name)) fail('Username must be 2-32 characters: letters, numbers, _ and . only.');
    checkName(uid, name);
    if (name === u.username.toLowerCase()) fail('That is already your username.');
    const other = findByName(name);
    if ((other && other.id !== uid) || nameHeldFor(name, uid)) fail('Username is unavailable. Try adding numbers or punctuation.');
    (D.nameHolds ||= {})[u.username.toLowerCase()] = { userId: uid, until: Date.now() + NAME_EVERY };
    delete D.nameHolds[name]; // (taking back a name you held yourself)
    u.username = name;
    u.usernameChangedAt = Date.now();
    store.save();
    broadcastUser(uid);
    return { username: name, usernameChangedAt: u.usernameChangedAt };
  });

  on('user:password', (d) => {
    const u = D.users[uid];
    const sess = D.sessions[socket.data.token];
    const recentCodeLogin = sess?.viaCode && Date.now() - sess.createdAt < 15 * 60e3;
    if (!recentCodeLogin && !checkPassword(u, String(d.current || ''))) fail('Current password is incorrect.');
    if (String(d.next || '').length < 6) fail('New password must be at least 6 characters.');
    Object.assign(u, hashPassword(String(d.next)));
    store.save();
  });

  // Forgot your password (Settings → My Account): a code sent to your email, or one from your authenticator app, and
  // a new password. Every other device is logged out (whoever knew the old one).
  on('password:reset:start', async (d) => {
    const u = D.users[uid];
    if (d.how === 'app') {
      if (!u.totp) fail('You have no authenticator app set up.');
      return { how: 'app' };
    }
    if (!u.email) fail('Add an email address first, or use your authenticator app.');
    const ticket = await issueCode({ kind: 'pwreset', email: u.email, uid, lang: d.lang === 'tr' ? 'tr' : 'en' });
    return { how: 'email', ticket, email: maskEmail(u.email) };
  });
  on('password:reset:finish', (d) => {
    const u = D.users[uid];
    const keys = ['u:' + uid];
    checkLoginThrottle(keys);
    if (d.ticket) {
      const x = useTicket(d.ticket, d.code, ['pwreset']);
      if (x.uid !== uid) fail('This code has expired. Request a new one.');
    } else if (!secondFactor(u, String(d.code || '').trim())) { noteLoginFail(keys); fail('That authenticator code is incorrect.'); }
    if (String(d.next || '').length < 6) fail('New password must be at least 6 characters.');
    Object.assign(u, hashPassword(String(d.next)));
    if (d.logoutOthers !== false) for (const t of myTokens()) if (t !== socket.data.token) endSession(t);
    store.save();
    return { ok: true };
  });

  on('user:logout', (d) => {
    delete D.tokens[socket.data.token];
    delete D.sessions[socket.data.token];
    store.save();
  });

  // ------------------------------------------------ email & two-factor
  on('email:start', async (d) => {
    const email = normEmail(d.email);
    if (!validEmail(email)) fail('Please enter a valid email address.');
    if (throwaway(email)) fail('This email provider is not allowed. Use a real email address (like Gmail or Outlook).');
    const other = findByEmail(email);
    if (other && other.id !== uid) fail('This email is already registered.');
    if (other?.id === uid) fail('This is already your email.');
    const ticket = await issueCode({ kind: 'email', email, uid, lang: d.lang === 'tr' ? 'tr' : 'en' });
    return { ticket };
  });
  on('email:verify', (d) => {
    const x = useTicket(d.ticket, d.code, ['email']);
    if (x.uid !== uid || x.convert) fail('This code has expired. Request a new one.');
    if (findByEmail(x.email) && findByEmail(x.email).id !== uid) fail('This email is already registered.');
    tickets.delete(d.ticket);
    D.users[uid].email = x.email;
    delete D.users[uid].needsEmail; // locked accounts (their ambassador was removed) are unlocked
    store.save();
    broadcastUser(uid);
    return { email: x.email };
  });
  // 10-12 accounts becoming 13+ accounts (Settings → My Account), keeping the parent's email or with a new one.
  // The parent always gets an email about it; a new email gets one too.
  on('convert:start', async (d) => {
    if (D.users[uid].ageGroup !== '10-12') fail('This account is already a 13+ account.');
    const email = normEmail(d.email);
    if (!validEmail(email)) fail('Please enter a valid email address.');
    if (throwaway(email)) fail('This email provider is not allowed. Use a real email address (like Gmail or Outlook).');
    const other = findByEmail(email);
    if (other) fail(other.id === uid ? 'This is already your email.' : 'This email is already registered.');
    const ticket = await issueCode({ kind: 'email', email, uid, convert: true, lang: d.lang === 'tr' ? 'tr' : 'en' });
    return { ticket };
  });
  on('convert:finish', async (d) => {
    const u = D.users[uid];
    if (u.ageGroup !== '10-12') fail('This account is already a 13+ account.');
    if (d.confirm13 !== true) fail('Please confirm that you are 13 or older.');
    let newEmail = null;
    if (d.ticket) {
      const x = useTicket(d.ticket, d.code, ['email']);
      if (x.uid !== uid || !x.convert) fail('This code has expired. Request a new one.');
      if (findByEmail(x.email) && findByEmail(x.email).id !== uid) fail('This email is already registered.');
      tickets.delete(d.ticket);
      newEmail = x.email;
    }
    const parentEmail = u.parentConsent?.email || u.email;
    const lang = d.lang === 'tr' ? 'tr' : 'en';
    delete u.ageGroup;
    u.convertedAt = Date.now(); // parentConsent stays as the record of the original consent
    if (newEmail) u.email = newEmail;
    store.save();
    broadcastUser(uid);
    const notify = (to, who) => mail.send({ to, ...mail.convertedEmail(who, u.username, newEmail && maskEmail(newEmail), lang) })
      .catch((e) => console.error('[convert] email failed', e.message));
    if (parentEmail) notify(parentEmail, 'parent');
    if (newEmail) notify(newEmail, 'new');
    return { ok: true, email: u.email };
  });
  on('account:export', (d) => ({ filename: `untidl-${D.users[uid].username}-chats.txt`, text: exportChats(uid, d.lang) }));
  on('code:resend', async (d) => {
    const x = tickets.get(String(d.ticket || ''));
    if (!x || x.uid !== uid) fail('This code has expired. Request a new one.');
    await sendCode(x);
  });
  on('totp:setup', (d) => {
    const u = D.users[uid];
    if (!checkPassword(u, String(d.password || ''))) fail('Password is incorrect.');
    if (u.totp) fail('The authenticator app is already on.');
    u.totpPending = { secret: totp.newSecret(), at: Date.now() };
    store.save();
    return { secret: u.totpPending.secret, uri: totp.uri(u.totpPending.secret, u.username) };
  });
  on('totp:enable', (d) => {
    const u = D.users[uid];
    const p = u.totpPending;
    if (!p || Date.now() - p.at > 15 * 60e3) fail('Setup expired. Start again.');
    const at = totp.check(p.secret, d.code);
    if (at === null) fail('That code is incorrect. Check that your phone shows the right time.');
    const { codes, hashes } = totp.newBackupCodes();
    u.totp = { secret: p.secret, lastStep: at, backup: hashes, enabledAt: Date.now() };
    delete u.totpPending;
    store.save();
    broadcastUser(uid);
    return { backupCodes: codes };
  });
  on('totp:disable', (d) => {
    const u = D.users[uid];
    if (!u.totp) return;
    if (!checkPassword(u, String(d.password || ''))) fail('Password is incorrect.');
    if (!secondFactor(u, d.code)) fail('That code is incorrect.');
    delete u.totp;
    store.save();
    broadcastUser(uid);
  });
  on('totp:backup', (d) => {
    const u = D.users[uid];
    if (!u.totp) fail('The authenticator app is off.');
    if (!secondFactor(u, d.code)) fail('That code is incorrect.');
    const { codes, hashes } = totp.newBackupCodes();
    u.totp.backup = hashes;
    store.save();
    broadcastUser(uid);
    return { backupCodes: codes };
  });
  on('2fa:set', (d) => {
    const u = D.users[uid];
    if (!checkPassword(u, String(d.password || ''))) fail('Password is incorrect.');
    if (d.enabled && !u.email) fail('Add an email address first.');
    u.twoFactor = !!d.enabled;
    store.save();
    broadcastUser(uid);
  });

  // ------------------------------------------------ devices (sessions)
  const myTokens = () => Object.keys(D.tokens).filter((t) => D.tokens[t] === uid);
  on('sessions:list', () => {
    const online = new Set([...io.sockets.sockets.values()].map((s) => s.data.token));
    const sessions = myTokens().map((t) => {
      const x = D.sessions[t] || {};
      return {
        id: sessionId(t), current: t === socket.data.token, online: online.has(t),
        ua: x.ua || '', country: x.country || null, region: x.region || null, city: x.city || null, local: !!x.local,
        createdAt: x.createdAt || null, lastSeen: x.lastSeen || null,
      };
    });
    sessions.sort((a, b) => b.current - a.current || (b.lastSeen || 0) - (a.lastSeen || 0));
    return { sessions };
  });
  on('sessions:revoke', (d) => {
    const t = myTokens().find((x) => sessionId(x) === d.id);
    if (!t) fail('That device is already logged out.');
    if (t === socket.data.token) fail('Use Log Out to sign out of this device.');
    endSession(t);
  });
  on('sessions:revokeOthers', () => {
    for (const t of myTokens()) if (t !== socket.data.token) endSession(t);
  });

  // ------------------------------------------------ friends
  on('friend:request', (d) => {
    safety.checkNotMuted(uid);
    const t = findByName(d.username);
    const generic = "Hm, didn't work. Double check that the username is correct.";
    if (!t || t.deleted || t.deactivated || isBanned(t)) fail(generic);
    if (t.id === uid) fail("You can't add yourself as a friend.");
    if (t.bot) fail("Bots can't be added as friends.");
    const r = rels(uid)[t.id];
    if (r === 'friend') fail("You're already friends with that user!");
    if (r === 'outgoing') fail('You already sent a friend request to that user.');
    if (rels(t.id)[uid] === 'blocked') fail(generic);
    if (r === 'incoming') {
      setRel(uid, t.id, 'friend');
      setRel(t.id, uid, 'friend');
      notifs.add(t.id, 'friend_accept', uid);
    } else {
      setRel(uid, t.id, 'outgoing');
      setRel(t.id, uid, 'incoming');
      notifs.add(t.id, 'friend_request', uid);
    }
    return { ok: true, username: t.username };
  });

  on('friend:accept', (d) => {
    if (rels(uid)[d.userId] !== 'incoming') fail('No pending request.');
    setRel(uid, d.userId, 'friend');
    setRel(d.userId, uid, 'friend');
    notifs.add(d.userId, 'friend_accept', uid);
    broadcastUser(uid);
    broadcastUser(d.userId);
  });

  on('friend:remove', (d) => {
    const r = rels(uid)[d.userId];
    if (!r || r === 'blocked') return;
    if (r === 'outgoing') notifs.remove(d.userId, 'friend_request', uid); // (a request taken back)
    setRel(uid, d.userId, null);
    if (rels(d.userId)[uid] !== 'blocked') setRel(d.userId, uid, null);
  });

  // you just blocked or unblocked them: what they see of you changes at once
  const blockShown = (other) => {
    toUsers([other], 'user', pubFor(other, uid));
    toUsers([uid], 'user', pubFor(uid, other));
    for (const s of userServers(uid)) if (s.members.includes(other)) { toUsers([other], 'server', serverPayload(s, other)); toUsers([uid], 'server', serverPayload(s, uid)); }
    // in the same voice channel: each one leaves (blocked) or comes back (unblocked) for the other, which also ends
    // or lets back their connection (no sound or video either way while blocked)
    const a = voice.get(uid), b = voice.get(other);
    if (a && b && a.channelId === b.channelId) {
      const off = apart(uid, other);
      toUsers([other], 'voice', { userId: uid, channelId: a.channelId, state: off ? null : stateOf(a) });
      toUsers([uid], 'voice', { userId: other, channelId: b.channelId, state: off ? null : stateOf(b) });
    }
  };
  on('friend:block', (d) => {
    if (!D.users[d.userId] || d.userId === uid) fail('User not found.');
    setRel(uid, d.userId, 'blocked');
    if (rels(d.userId)[uid] && rels(d.userId)[uid] !== 'blocked') setRel(d.userId, uid, null);
    follows.endBetween(uid, d.userId); // (no following either way after a block)
    clips.dropComments(uid, d.userId); // (what they wrote on your clips goes)
    blockShown(d.userId);
    // a DM call between the two ends now (and a ring from them stops)
    const dm = Object.values(D.channels).find((x) => x.type === 'dm' && x.recipients.includes(uid) && x.recipients.includes(d.userId));
    if (dm) {
      for (const who of [uid, d.userId]) if (voice.get(who)?.channelId === dm.id) { io.to(voice.get(who).socketId).emit('voice:kicked', { channelId: dm.id, why: 'blocked' }); leaveVoice(who); }
      const call = calls.get(dm.id);
      if (call?.ringing.size) { call.ringing.clear(); emitCall(dm.id); }
    }
  });

  on('friend:unblock', (d) => {
    if (rels(uid)[d.userId] === 'blocked') { setRel(uid, d.userId, null); blockShown(d.userId); }
  });

  // ------------------------------------------------ DMs & groups
  on('dm:open', (d) => {
    const other = D.users[d.userId];
    if (!other || other.id === uid) fail('User not found.');
    let c = Object.values(D.channels).find((c) => c.type === 'dm' && c.recipients.includes(uid) && c.recipients.includes(other.id));
    // someone who doesn't take your messages: no new (empty) DM, it would only sit in both lists. A conversation you
    // already had still opens, to read it back.
    if (!canDM(uid, other.id) && !c?.lastMessageId) fail(DM_REFUSED[privacyOf(other).dm] || DM_REFUSED.friends);
    if (!c) {
      c = { id: store.id(), type: 'dm', recipients: [uid, other.id], createdAt: Date.now(), lastMessageId: null, openedBy: uid };
      D.channels[c.id] = c;
      store.save();
      emitChannel(c);
    }
    return { channelId: c.id };
  });

  on('group:create', (d) => {
    safety.checkNotMuted(uid);
    const ids = [...new Set((Array.isArray(d.userIds) ? d.userIds : []).filter((id) => rels(uid)[id] === 'friend'))];
    if (ids.length === 0) fail('Select at least one friend.');
    if (ids.length > 14) fail('Group DMs can have at most 15 members.');
    if (ids.length === 1) {
      // Discord behaviour: one friend selected -> plain DM
      let c = Object.values(D.channels).find((c) => c.type === 'dm' && c.recipients.includes(uid) && c.recipients.includes(ids[0]));
      if (!c) {
        c = { id: store.id(), type: 'dm', recipients: [uid, ids[0]], createdAt: Date.now(), lastMessageId: null };
        D.channels[c.id] = c;
        store.save();
        emitChannel(c);
      }
      return { channelId: c.id };
    }
    const c = { id: store.id(), type: 'group', recipients: [uid, ...ids], ownerId: uid, name: null, icon: null, createdAt: Date.now(), lastMessageId: null };
    D.channels[c.id] = c;
    store.save();
    emitChannel(c);
    return { channelId: c.id };
  });

  on('group:add', (d) => {
    const c = D.channels[d.channelId];
    if (!c || c.type !== 'group' || !c.recipients.includes(uid)) fail('Group not found.');
    const ids = (Array.isArray(d.userIds) ? d.userIds : []).filter((id) => rels(uid)[id] === 'friend' && !c.recipients.includes(id));
    if (c.recipients.length + ids.length > 15) fail('Group DMs can have at most 15 members.');
    c.recipients.push(...ids);
    store.save();
    emitChannel(c);
    for (const id of ids) addMessage(c.id, { authorId: uid, type: 'group_add', content: id });
  });

  // muting one chat, each thing on its own: its messages (no notification, no sound) and its calls (no ringing).
  // minutes: how long (-1: until turned back on, 0: not muted). user.chatMute = { channelId: { messages, calls } }
  on('chat:mute', (d) => {
    const c = D.channels[d.channelId];
    if (!c || !(isDMish(c) ? c.recipients.includes(uid) : canAccess(uid, c))) fail('Channel not found.');
    const kind = ['messages', 'calls'].includes(d.kind) ? d.kind : null;
    if (!kind) fail('Choose what to mute.');
    const min = Math.round(Number(d.minutes) || 0);
    const u = D.users[uid];
    const m = ((u.chatMute ||= {})[c.id] ||= {});
    if (min === 0) delete m[kind]; else m[kind] = min < 0 ? -1 : Date.now() + Math.min(min, 525600) * 60e3;
    if (!Object.keys(m).length) delete u.chatMute[c.id];
    store.save();
    io.to('user:' + uid).emit('me', me(uid));
    return { chatMute: chatMutes(uid) };
  });
  on('group:update', (d) => {
    const c = D.channels[d.channelId];
    if (!c || c.type !== 'group' || !c.recipients.includes(uid)) fail('Group not found.');
    if ('name' in d) c.name = str(d.name, 100) || null;
    const oldIcon = c.icon;
    if ('icon' in d) c.icon = imageData(d.icon, 3 * 1024 * 1024, uid); // (a phone's photo, cropped square: up to 3 MB)
    if (oldIcon !== c.icon) releaseMedia(oldIcon);
    store.save();
    emitChannel(c);
  });

  // a DM's or group's background: one picture on the channel, so everyone in it sees the same one, and anyone in it can
  // change or remove it (image null)
  on('dm:bg', (d) => {
    const c = D.channels[d.channelId];
    if (!isDMish(c) || !c.recipients.includes(uid)) fail('Channel not found.');
    if (c.type === 'dm' && c.recipients.some((r) => r !== uid && blockedEither(uid, r))) fail("You can't change this chat.");
    safety.checkNotMuted(uid);
    const old = c.bg;
    const bg = imageData(d.image || null, 8 * 1024 * 1024, uid);
    c.bg = bg; // (null, not left out: the apps add what comes to what they have)
    if (old !== bg) releaseMedia(old);
    store.save();
    emitChannel(c);
    if ((old || null) !== bg) addMessage(c.id, { authorId: uid, type: 'bg_change', content: bg ? '' : 'removed' }); // (a line in the chat says who did it)
  });

  // the group's owner takes someone out (they can be added back, like on Discord)
  on('group:remove', (d) => {
    const c = D.channels[d.channelId];
    if (!c || c.type !== 'group' || !c.recipients.includes(uid)) fail('Group not found.');
    if (c.ownerId !== uid) fail('Only the group owner can remove people.');
    const id = String(d.userId || '');
    if (id === uid) fail('To leave the group yourself, use Leave Group.');
    if (!c.recipients.includes(id)) fail('That person is not in this group.');
    if (voice.get(id)?.channelId === c.id) leaveVoice(id);
    c.recipients = c.recipients.filter((r) => r !== id);
    io.to('user:' + id).emit('channel:delete', { id: c.id });
    emitChannel(c);
    addMessage(c.id, { authorId: uid, type: 'group_remove', content: id });
    store.save();
    return { ok: true };
  });

  on('group:leave', (d) => {
    const c = D.channels[d.channelId];
    if (!c || c.type !== 'group' || !c.recipients.includes(uid)) fail('Group not found.');
    if (voice.get(uid)?.channelId === c.id) leaveVoice(uid);
    c.recipients = c.recipients.filter((r) => r !== uid);
    io.to('user:' + uid).emit('channel:delete', { id: c.id });
    if (c.recipients.length === 0) {
      delete D.channels[c.id];
      delete D.messages[c.id];
    } else {
      if (c.ownerId === uid) c.ownerId = c.recipients[0];
      emitChannel(c);
      addMessage(c.id, { authorId: uid, type: 'group_leave' });
    }
    store.save();
  });

  // ------------------------------------------------ servers
  on('server:create', (d) => {
    if (D.users[uid]?.bot) fail("Bots can't make servers.");
    safety.checkNotMuted(uid);
    const name = str(d.name, 100);
    if (!name) fail('Server name is required.');
    const s = {
      id: store.id(), name, icon: d.icon ? imageData(d.icon, 400 * 1024, uid) : null, ownerId: uid, members: [uid],
      categories: [{ id: store.id(), name: 'Text Channels' }, { id: store.id(), name: 'Voice Channels' }],
      channels: [], createdAt: Date.now(), mentionPerm: true, // (new servers: @everyone can't ping everyone until a role allows it)
    };
    R.ensure(s);
    const text = { id: store.id(), type: 'text', serverId: s.id, name: 'general', topic: '', categoryId: s.categories[0].id, createdAt: Date.now(), lastMessageId: null };
    const vc = { id: store.id(), type: 'voice', serverId: s.id, name: 'General', categoryId: s.categories[1].id, createdAt: Date.now() };
    D.channels[text.id] = text;
    D.channels[vc.id] = vc;
    s.channels.push(text.id, vc.id);
    D.servers[s.id] = s;
    store.save();
    emitServer(s);
    broadcastUser(uid); // may earn the Server Owner badge
    return { serverId: s.id, channelId: text.id };
  });

  // Custom emoji: small pictures a server adds, written in a message as :name:. The app turns that into
  // <:name:file> when the message is sent (file = the picture in data/media), so it shows wherever the message does.
  //   s.emojis = [{ id, name, url, by, at }]   up to EMOJI_MAX per server (no limit for official servers); names are a-z 0-9 _ and unique in the server
  const EMOJI_MAX = 50;
  const emojiName = (v) => str(v, 32).toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
  on('emoji:add', (d) => {
    const s = serverPerm(uid, d.serverId, 'manageServer');
    safety.checkNotMuted(uid);
    s.emojis ||= [];
    const most = boosts.perks(s).emojis + subs.perks(s.ownerId).emojiBonus; // (more with boosts, and when the server's owner has a supporter tier)
    if (!s.official && s.emojis.length >= most) fail(`A server can have up to ${most} emoji.`); // (official servers, the ones with the blue tick, have no limit)
    let name = emojiName(d.name);
    if (name.length < 2) name = 'emoji';
    const base = name.slice(0, 29);
    for (let i = 2; s.emojis.some((e) => e.name === name); i++) name = base + '_' + i; // taken: name_2, name_3…
    if (typeof d.image !== 'string' || !d.image.startsWith('data:image/')) fail('Invalid image.');
    const e = { id: store.id(), name, url: imageData(d.image, 512 * 1024, uid), by: uid, at: Date.now() };
    s.emojis.push(e);
    store.save();
    emitServer(s);
    return { emoji: e };
  });
  on('emoji:rename', (d) => {
    const s = serverPerm(uid, d.serverId, 'manageServer');
    const e = (s.emojis || []).find((x) => x.id === d.id);
    if (!e) fail('That emoji is gone.');
    const name = emojiName(d.name);
    if (name.length < 2) fail('Emoji names need at least 2 letters or numbers.');
    if (s.emojis.some((x) => x !== e && x.name === name)) fail('Another emoji already has that name.');
    e.name = name;
    store.save();
    emitServer(s);
    return { emoji: e };
  });
  on('emoji:delete', (d) => {
    const s = serverPerm(uid, d.serverId, 'manageServer');
    const e = (s.emojis || []).find((x) => x.id === d.id);
    if (!e) fail('That emoji is gone.');
    s.emojis = s.emojis.filter((x) => x !== e);
    store.save();
    releaseMedia(e.url); // (the picture stays for as long as an old message still shows it)
    emitServer(s);
  });

  // Stickers: like emoji but big, and sent as a message of their own (message.sticker = { url, name }).
  //   users[id].stickers / s.stickers = [{ id, name, url, by, at }]
  // A person's own stickers (up to STICKER_MAX) and the stickers of the servers they are in can be sent in any chat.
  const STICKER_MAX = 30;
  on('sticker:add', (d) => {
    safety.checkNotMuted(uid);
    const s = d.serverId ? serverPerm(uid, d.serverId, 'manageServer') : null;
    const owner = s || D.users[uid];
    owner.stickers ||= [];
    const most = s ? boosts.perks(s).stickers : subs.perks(uid).stickers + dalga.extra(uid, 'stickers'); // (a server: 30, more with boosts; your own: 30, more with a supporter tier)
    if (!(s && s.official) && owner.stickers.length >= most) fail(s ? `A server can have up to ${most} stickers.` : `You can have up to ${most} stickers.`);
    let name = emojiName(d.name);
    if (name.length < 2) name = 'sticker';
    const base = name.slice(0, 29);
    for (let i = 2; owner.stickers.some((e) => e.name === name); i++) name = base + '_' + i;
    if (typeof d.image !== 'string' || !d.image.startsWith('data:image/')) fail('Invalid image.');
    const url = imageData(d.image, (d.image.startsWith('data:image/gif') ? 4 : 1) * 1024 * 1024, uid); // (a moving one may be bigger)
    const made = D.stickerMakers[url];
    if (!s && made?.serverId && D.servers[made.serverId]) fail("Server stickers can't be saved to your profile.");
    const st = { id: store.id(), name, url, by: made?.by || uid, at: Date.now() };
    D.stickerMakers[url] ||= { by: uid, at: st.at, serverId: s?.id || null };
    owner.stickers.push(st);
    store.save();
    if (s) emitServer(s);
    return { sticker: st, stickers: s ? undefined : owner.stickers };
  });
  // the phone app's timings (lib/data.js PERF): how long connecting, the first data and the first clips took
  on('perf:report', (d) => {
    const n = (v) => Math.max(0, Math.min(36e5, Math.round(+v || 0)));
    if (socket.data.perfAt && Date.now() - socket.data.perfAt < 60e3) return;
    socket.data.perfAt = Date.now();
    console.log(`[perf] ${D.users[uid]?.username || uid} ${str(d.platform, 10)} ${str(String(d.version || ''), 10)}: connect ${n(d.connect)}ms, ready ${n(d.ready)}ms, clips opened at ${n(d.opened)}ms, feed ${n(d.feed)}ms, total ${n(d.total)}ms (${n(d.clips)} clips)`);
  });
  // someone's profile → Stickers: the stickers they made themselves (not server ones), newest first
  on('stickers:of', (d) => {
    const other = String(d?.userId || uid);
    const o = D.users[other];
    if (!o || o.deleted || rels(other)[uid] === 'blocked' || rels(uid)[other] === 'blocked') return { stickers: [] };
    const names = new Map((o.stickers || []).map((x) => [x.url, x.name]));
    const list = Object.entries(D.stickerMakers || {}).filter(([, m]) => m.by === other && !m.serverId).sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).slice(0, 90)
      .map(([u, m]) => ({ url: u, name: names.get(u) || 'sticker', at: m.at || 0 }));
    return { stickers: list };
  });
  // a sticker tapped in a chat: who made it, where it comes from, and what can be done with it
  on('sticker:info', (d) => {
    const url = str(d.url, 200);
    const official = (D.officialStickers || []).find((x) => x.url === url);
    const made = D.stickerMakers[url];
    const srv = made?.serverId ? D.servers[made.serverId] : null;
    const inServer = srv?.stickers?.find((x) => x.url === url);
    const mine = (D.users[uid].stickers || []).find((x) => x.url === url);
    return {
      name: official?.name || inServer?.name || mine?.name || str(d.name, 32), official: !!official, by: made ? pubFor(uid, made.by) : null, mine: !!mine,
      server: inServer ? { id: srv.id, name: srv.name, public: listed(srv), member: srv.members.includes(uid) } : null, serverGone: !!made?.serverId && !inServer,
      clip: made?.clip && D.clips[made.clip]?.status === 'approved' ? made.clip : null,
      canSave: !!made && !made.serverId && !official && !mine, canDelete: safety.can(uid, 'deleteMessages'),
    };
  });
  // onto your own stickers: only one from a profile; it stays theirs, as who made it never changes
  on('sticker:save', (d) => {
    safety.checkNotMuted(uid);
    const url = str(d.url, 200);
    const made = D.stickerMakers[url];
    if (!made) fail('That sticker is gone.');
    if (made.serverId) fail("Server stickers can't be saved to your profile.");
    const me = D.users[uid];
    me.stickers ||= [];
    if (me.stickers.some((x) => x.url === url)) fail('You already have this sticker.');
    const most = subs.perks(uid).stickers + dalga.extra(uid, 'stickers');
    if (me.stickers.length >= most) fail(`You can have up to ${most} stickers.`);
    let name = emojiName(d.name);
    if (name.length < 2) name = 'sticker';
    const base = name.slice(0, 29);
    for (let i = 2; me.stickers.some((e) => e.name === name); i++) name = base + '_' + i;
    me.stickers.push({ id: store.id(), name, url, by: made.by, at: Date.now() });
    store.save();
    return { stickers: me.stickers };
  });
  // ReTidl staff: a sticker gone from everyone who has it, every server, and the chats it was sent in
  on('sticker:purge', (d) => {
    if (!safety.can(uid, 'deleteMessages')) fail("You don't have permission to do that.");
    const url = str(d.url, 200);
    const made = D.stickerMakers[url];
    if ((D.officialStickers || []).some((x) => x.url === url)) fail("ReTidl's own stickers can't be deleted here.");
    for (const u of Object.values(D.users)) if (u.stickers?.some((x) => x.url === url)) u.stickers = u.stickers.filter((x) => x.url !== url);
    for (const s of Object.values(D.servers)) if (s.stickers?.some((x) => x.url === url)) { s.stickers = s.stickers.filter((x) => x.url !== url); emitServer(s); }
    for (const [cid, list] of Object.entries(D.messages)) {
      const hits = (list || []).filter((m) => m.sticker?.url === url);
      if (!hits.length) continue;
      deleteMessages(D.channels[cid], hits.filter((m) => !m.content).map((m) => m.id));
      for (const m of hits) if (m.content) delete m.sticker;
    }
    delete D.stickerMakers[url];
    store.save();
    releaseMedia(url);
    safety.log(uid, 'delete_sticker', 'user', made?.by || uid, '', url);
  });
  on('sticker:rename', (d) => {
    const s = d.serverId ? serverPerm(uid, d.serverId, 'manageServer') : null;
    const owner = s || D.users[uid];
    const st = (owner.stickers || []).find((x) => x.id === d.id);
    if (!st) fail('That sticker is gone.');
    const name = emojiName(d.name);
    if (name.length < 2) fail('Sticker names need at least 2 letters or numbers.');
    if (owner.stickers.some((x) => x !== st && x.name === name)) fail('Another sticker already has that name.');
    st.name = name;
    store.save();
    if (s) emitServer(s);
    return { sticker: st, stickers: s ? undefined : owner.stickers };
  });
  on('sticker:delete', (d) => {
    const s = d.serverId ? serverPerm(uid, d.serverId, 'manageServer') : null;
    const owner = s || D.users[uid];
    const st = (owner.stickers || []).find((x) => x.id === d.id);
    if (!st) fail('That sticker is gone.');
    owner.stickers = owner.stickers.filter((x) => x !== st);
    store.save();
    releaseMedia(st.url); // (the picture stays for as long as an old message still shows it)
    if (s) emitServer(s);
    return { stickers: s ? undefined : owner.stickers };
  });

  // Copy a server: a new server (owned by whoever copies it) with the same categories, channels, roles and
  // channel rules, the same picture, banner and description. People, messages, bans, the whitelist, invites and
  // the marks ReTidl gave the original do not come along, and the copy starts private.
  const lastCopy = new Map(); // uid -> time (one copy a minute)
  on('server:copy', (d) => {
    const src = serverPerm(uid, d.serverId, 'manageServer');
    safety.checkNotMuted(uid);
    if (Date.now() - (lastCopy.get(uid) || 0) < 60e3) fail('Wait a moment and try again.');
    const name = str(d.name, 100) || str(`${src.name} (copy)`, 100);
    R.ensure(src);
    const roleIds = new Map(src.roles.map((r) => [r.id, store.id()]));
    const catIds = new Map(src.categories.map((c) => [c.id, store.id()]));
    const s = {
      id: store.id(), name, icon: src.icon || null, ownerId: uid, members: [uid], createdAt: Date.now(),
      ...(src.banner ? { banner: src.banner } : {}), ...(src.description ? { description: src.description } : {}),
      ...(src.emojis?.length ? { emojis: src.emojis.map((e) => ({ ...e, id: store.id(), by: uid, at: Date.now() })) } : {}),
      ...(src.stickers?.length ? { stickers: src.stickers.map((e) => ({ ...e, id: store.id(), by: uid, at: Date.now() })) } : {}),
      categories: src.categories.map((c) => ({ ...c, id: catIds.get(c.id) })),
      channels: [],
      roles: src.roles.map((r) => ({ ...r, id: roleIds.get(r.id), perms: [...(r.perms || [])] })),
      everyonePerms: [...src.everyonePerms], memberRoles: {}, mentionPerm: true, // (a copy keeps the original's choice)
    };
    R.ensure(s);
    for (const id of src.channels) {
      const c = D.channels[id];
      if (!c) continue;
      const overrides = {};
      for (const [k, v] of Object.entries(c.overrides || {})) {
        const key = k === 'everyone' ? k : roleIds.get(k);
        if (key) overrides[key] = { allow: [...(v.allow || [])], deny: [...(v.deny || [])] };
      }
      const copy = {
        id: store.id(), type: c.type, serverId: s.id, name: c.name, categoryId: catIds.get(c.categoryId) || null, createdAt: Date.now(),
        ...(c.type !== 'voice' ? { topic: c.topic || '', lastMessageId: null } : {}),
        ...(c.slowmode ? { slowmode: c.slowmode } : {}), ...(c.study ? { study: true } : {}), ...(c.talk ? { talk: true } : {}),
        ...(Object.keys(overrides).length ? { overrides } : {}),
      };
      D.channels[copy.id] = copy;
      s.channels.push(copy.id);
    }
    D.servers[s.id] = s;
    lastCopy.set(uid, Date.now());
    store.save();
    emitServer(s);
    broadcastUser(uid);
    const first = s.channels.map((id) => D.channels[id]).find((c) => c?.type === 'text');
    return { serverId: s.id, channelId: first?.id || null };
  });

  // which of your profile slots you wear in a server (Tide Plus); slot null = your normal profile there
  on('server:slot', (d) => {
    const u = D.users[uid];
    const s = D.servers[d.serverId];
    if (!s || !s.members.includes(uid)) fail('Server not found.');
    if (d.slot === null || d.slot === undefined || d.slot === '') { if (u.serverSlots) delete u.serverSlots[s.id]; }
    else {
      if (subs.tierOf(uid) < SERVER_PROFILE_TIER && !boosts.perks(s).profilesForAll) fail('Server profiles are for Tide Plus and Tide Pro supporters (or everyone in a boost level 3 server).');
      const i = Math.round(Number(d.slot));
      if (!(i >= 0 && i < slotsAllowed(uid))) fail('Choose a profile slot.');
      const cur = Math.min(SLOTS - 1, Math.max(0, u.profileSlot | 0));
      if (i !== cur && !u.profileSlots?.[i]) fail('That profile slot is empty. Fill it in Settings → Profiles first.');
      (u.serverSlots ||= {})[s.id] = i;
    }
    store.save();
    emitServer(s);
    broadcastUser(uid);
    return { serverSlots: u.serverSlots || {} };
  });
  // a name you give someone (a friend), seen only by you; empty takes it away
  on('friendname:set', (d) => {
    const u = D.users[uid], other = D.users[d.userId];
    if (!other || other.deleted || d.userId === uid) fail('User not found.');
    const name = str(d.name, 32);
    u.friendNames ||= {};
    if (name) { if (Object.keys(u.friendNames).length >= 300 && !u.friendNames[d.userId]) fail('You can give names to up to 300 people.'); u.friendNames[d.userId] = name; } else delete u.friendNames[d.userId];
    store.save();
    io.to('user:' + uid).emit('me', me(uid));
    return { ok: true };
  });
  on('server:update', (d) => {
    const s = serverPerm(uid, d.serverId, 'manageServer');
    if ('name' in d) s.name = str(d.name, 100) || s.name;
    // a public server is listed in Discover (the compass) and anyone can join it from there without an invite
    // (ReTidl staff can take a server out of Discover for good: s.noPublic; then it cannot be made public again)
    if ('public' in d) {
      if (d.public && s.noPublic) fail('ReTidl has turned off public listing for this server.');
      if (d.public) s.public = true; else delete s.public;
    }
    if ('description' in d) { s.description = strTok(d.description, 200).replace(/\s+/g, ' '); if (!s.description) delete s.description; }
    // system messages: joining and boosting, on or off, and where
    if (d.sysMsgs && typeof d.sysMsgs === 'object') {
      const o = { ...(s.sysMsgs || {}) };
      for (const k of ['join', 'boost']) {
        if (k in d.sysMsgs) { if (d.sysMsgs[k] === false) o[k] = false; else delete o[k]; }
        const ck = k + 'Channel';
        if (ck in d.sysMsgs) {
          const ch = D.channels[d.sysMsgs[ck]];
          if (ch && ch.serverId === s.id && ch.type === 'text') o[ck] = ch.id; else delete o[ck];
        }
      }
      if (Object.keys(o).length) s.sysMsgs = o; else delete s.sysMsgs;
    }
    const oldIcon = s.icon, oldBanner = s.banner;
    if ('icon' in d) s.icon = d.icon ? imageData(d.icon, 400 * 1024, uid) : null;
    // the banner: a wide picture behind the server's name above the channel list, and on its card in Discover
    if ('banner' in d) { if (d.banner) s.banner = imageData(d.banner, 3 * 1024 * 1024, uid); else delete s.banner; }
    if (oldIcon !== s.icon) releaseMedia(oldIcon);
    if (oldBanner !== s.banner) releaseMedia(oldBanner);
    store.save();
    emitServer(s);
  });

  on('server:delete', (d) => {
    deleteServerData(ownedServer(uid, d.serverId));
  });

  on('server:leave', (d) => {
    const s = D.servers[d.serverId];
    if (!s || !s.members.includes(uid)) fail('Server not found.');
    if (s.ownerId === uid) fail('You own this server. Delete it instead.');
    removeMember(s, uid);
  });

  on('server:kick', (d) => {
    const s = serverPerm(uid, d.serverId, 'kickMembers');
    if (d.userId === uid || !s.members.includes(d.userId)) fail('Cannot kick that user.');
    if (!R.outranks(s, uid, d.userId)) fail('You can only kick members below your highest role.');
    removeMember(s, d.userId, 'kick');
    bots.onKick(s, d.userId, uid);
  });

  on('server:ban', (d) => {
    const s = serverPerm(uid, d.serverId, 'banMembers');
    if (d.userId === uid || !D.users[d.userId]) fail('Cannot ban that user.');
    if (s.members.includes(d.userId) && !R.outranks(s, uid, d.userId)) fail('You can only ban members below your highest role.');
    const hours = [1, 24, 168, 720].includes(Number(d.hours)) ? Number(d.hours) : 0; // 0 = permanent
    s.bans[d.userId] = { reason: safety.realReason(d.reason, 300), by: uid, at: Date.now(), until: hours ? Date.now() + hours * 3600e3 : null };
    if (s.members.includes(d.userId)) removeMember(s, d.userId, 'ban');
    else store.save();
    bots.onBan(s, d.userId, uid, s.bans[d.userId].reason);
  });
  on('server:unban', (d) => {
    const s = serverPerm(uid, d.serverId, 'banMembers');
    const appealed = s.bans[d.userId]?.appeal?.status === 'pending';
    const wasBanned = !!s.bans[d.userId];
    delete s.bans[d.userId];
    store.save();
    if (wasBanned) bots.onUnban(s, d.userId, uid);
    if (appealed) emitServer(s); // one appeal fewer waiting
  });
  on('server:bans', (d) => {
    const s = serverPerm(uid, d.serverId, 'banMembers');
    return {
      appeals: !s.appealsOff,
      bans: Object.entries(s.bans).filter(([, b]) => !b.until || b.until > Date.now()).map(([id, b]) => ({ user: pub(id), reason: b.reason, at: b.at, until: b.until || null, by: pub(b.by), appeal: b.appeal ? { text: b.appeal.text, at: b.appeal.at, status: b.appeal.status } : null })).filter((b) => b.user)
        .sort((a, b) => (b.appeal?.status === 'pending') - (a.appeal?.status === 'pending')),
    };
  });

  // whitelist: when on, an invite link only lets in the listed users (people already in the server stay)
  const whitelistOf = (s) => (s.whitelist ||= { on: false, users: [] });
  const whitelistView = (s) => {
    const w = whitelistOf(s);
    w.users = w.users.filter((id) => D.users[id]); // deleted accounts drop off
    const before = (s.joinRequests ||= []).length;
    s.joinRequests = s.joinRequests.filter((r) => D.users[r.userId] && !w.users.includes(r.userId) && !s.members.includes(r.userId)); // answered by other means
    if (s.joinRequests.length !== before) setTimeout(() => emitServer(s)); // the waiting count changed
    return { on: w.on, messages: !s.requestsOff, users: w.users.map(pub).filter(Boolean), requests: s.joinRequests.map((r) => ({ id: r.id, user: pub(r.userId), text: r.text, at: r.at })) };
  };
  on('server:whitelist', (d) => whitelistView(serverPerm(uid, d.serverId, 'manageServer')));
  on('server:whitelist:set', (d) => {
    const s = serverPerm(uid, d.serverId, 'manageServer');
    if ('on' in d) whitelistOf(s).on = !!d.on;
    if ('messages' in d) s.requestsOff = !d.messages; // messages from people the whitelist turned away: on unless switched off
    store.save();
    return whitelistView(s);
  });
  on('server:whitelist:add', (d) => {
    const s = serverPerm(uid, d.serverId, 'manageServer');
    const w = whitelistOf(s);
    const names = String(d.usernames || '').split(/[\s,;]+/).map((n) => n.replace(/^@/, '')).filter(Boolean).slice(0, 50);
    if (!names.length) fail('Write a username.');
    const missing = [];
    for (const n of names) {
      const u = findByName(n);
      if (!u) missing.push(n.slice(0, 32));
      else if (!w.users.includes(u.id)) w.users.push(u.id);
    }
    if (w.users.length > 1000) fail('A whitelist can hold up to 1000 people.');
    store.save();
    return { ...whitelistView(s), missing };
  });
  on('server:whitelist:remove', (d) => {
    const s = serverPerm(uid, d.serverId, 'manageServer');
    const w = whitelistOf(s);
    w.users = w.users.filter((id) => id !== d.userId);
    store.save();
    return whitelistView(s);
  });

  // mute in voice: the member's microphone is off in this server's voice channels until unmuted (they can still
  // listen and write). Kept on the server, so leaving and joining again doesn't undo it.
  on('server:voicemute', (d) => {
    const s = serverPerm(uid, d.serverId, 'voiceMute');
    if (d.userId === uid || !s.members.includes(d.userId)) fail('Cannot mute that user.');
    if (!R.outranks(s, uid, d.userId)) fail('You can only mute members below your highest role.');
    s.voiceMutes ||= {};
    if (d.on) s.voiceMutes[d.userId] = { by: uid, at: Date.now() }; else delete s.voiceMutes[d.userId];
    store.save();
    const v = voice.get(d.userId);
    if (v && D.channels[v.channelId]?.serverId === s.id) { silenceIfMuted(d.userId, v); broadcastVoice(d.userId, v.channelId, stateOf(v)); }
    emitServer(s);
    return { muted: !!s.voiceMutes[d.userId] };
  });

  // timeouts: any length from 1 minute to 28 days; the member stays but can't write, react or join voice
  const TIMEOUT_MAX_MIN = 28 * 1440;
  on('server:timeout', (d) => {
    const s = serverPerm(uid, d.serverId, 'muteMembers');
    if (d.userId === uid || !s.members.includes(d.userId)) fail('Cannot time out that user.');
    if (!R.outranks(s, uid, d.userId)) fail('You can only time out members below your highest role.');
    if (R.has(s, d.userId, 'administrator')) fail("Administrators can't be timed out.");
    if (!d.minutes) delete s.mutes[d.userId]; // remove the timeout
    else {
      const minutes = Math.round(Number(d.minutes));
      if (!(minutes >= 1)) fail('Choose how long the timeout lasts.');
      if (minutes > TIMEOUT_MAX_MIN) fail('A timeout can last up to 28 days.');
      d.minutes = minutes;
      s.mutes[d.userId] = { reason: str(d.reason, 300), by: uid, at: Date.now(), until: Date.now() + minutes * 60e3 };
    }
    store.save();
    emitServer(s); // also disconnects them from voice
    bots.onTimeout(s, d.userId, uid, d.minutes || 0);
    // tell everyone again when it runs out, so the message box unlocks without a reload
    // (a timer can't run longer than about 24 days: longer timeouts unlock at the member's next visit instead)
    if (d.minutes && d.minutes * 60e3 < 2e9) setTimeout(() => D.servers[s.id] && emitServer(s), d.minutes * 60e3 + 1000).unref?.();
  });

  // roles
  const roleColor = (v) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v.toLowerCase() : null);
  const manageableRole = (s, roleId) => {
    const r = s.roles.find((x) => x.id === roleId);
    if (!r) fail('Role not found.');
    if (R.roleRank(s, roleId) >= R.rank(s, uid)) fail('You can only manage roles below your highest role.');
    return r;
  };
  // you can't hand out permissions you don't have yourself
  const allowedPerms = (s, list) => R.cleanPerms(list).filter((p) => R.has(s, uid, p));
  on('role:create', (d) => {
    const s = serverPerm(uid, d.serverId, 'manageRoles');
    if (s.roles.length >= 50) fail('A server can have at most 50 roles.');
    const role = { id: store.id(), name: str(d.name, 50) || 'new role', color: roleColor(d.color), perms: allowedPerms(s, d.perms) };
    // new roles go just below your own highest role
    const myTop = s.ownerId === uid ? 0 : s.roles.length - R.rank(s, uid) + 1;
    s.roles.splice(Math.max(0, myTop), 0, role);
    store.save();
    emitServer(s);
    return { roleId: role.id };
  });
  on('role:update', (d) => {
    const s = serverPerm(uid, d.serverId, 'manageRoles');
    if (d.roleId === 'everyone') {
      s.everyonePerms = allowedPerms(s, d.perms).filter((p) => p !== 'administrator');
    } else {
      const r = manageableRole(s, d.roleId);
      if ('name' in d) r.name = str(d.name, 50) || r.name;
      if ('color' in d) r.color = roleColor(d.color);
      if ('mentionable' in d) r.mentionable = !!d.mentionable || undefined; // anyone may @tag it
      if ('hoist' in d) r.hoist = !!d.hoist; // its members are listed apart in the member list (perms.js hoisted)
      // a small picture next to its members' names (boost level 2)
      if ('icon' in d) {
        if (d.icon && !boosts.perks(s).roleIcons) fail('Role icons come with boost level 2.');
        const old = r.icon;
        r.icon = d.icon ? imageData(d.icon, 256 * 1024, uid) : undefined;
        if (old && old !== r.icon) releaseMedia(old);
      }
      if ('perms' in d) {
        // keep permissions the editor doesn't have (they can't add or remove those)
        const keep = r.perms.filter((p) => !R.has(s, uid, p));
        r.perms = [...new Set([...keep, ...allowedPerms(s, d.perms)])];
      }
    }
    store.save();
    emitServer(s);
  });
  on('role:delete', (d) => {
    const s = serverPerm(uid, d.serverId, 'manageRoles');
    if (manageableRole(s, d.roleId).managed) fail("This role belongs to a bot. Remove the bot to remove its role.");
    s.roles = s.roles.filter((r) => r.id !== d.roleId);
    for (const m of Object.keys(s.memberRoles)) s.memberRoles[m] = s.memberRoles[m].filter((id) => id !== d.roleId);
    store.save();
    emitServer(s);
  });
  on('role:move', (d) => {
    const s = serverPerm(uid, d.serverId, 'manageRoles');
    const r = manageableRole(s, d.roleId);
    const i = s.roles.indexOf(r);
    const j = i + (d.dir === 'up' ? -1 : 1);
    if (j < 0 || j >= s.roles.length) return;
    if (R.roleRank(s, s.roles[j].id) >= R.rank(s, uid)) fail('You can only manage roles below your highest role.');
    [s.roles[i], s.roles[j]] = [s.roles[j], s.roles[i]];
    store.save();
    emitServer(s);
  });
  on('member:roles', (d) => {
    const s = serverPerm(uid, d.serverId, 'manageRoles');
    if (!s.members.includes(d.userId)) fail('Member not found.');
    if (d.userId !== uid && !R.outranks(s, uid, d.userId)) fail('You can only change roles of members below you.');
    const want = new Set((Array.isArray(d.roleIds) ? d.roleIds : []).filter((id) => s.roles.some((r) => r.id === id)));
    const current = s.memberRoles[d.userId] || [];
    // roles at or above your own can't be added or removed by you
    const locked = (id) => R.roleRank(s, id) >= R.rank(s, uid) || !!s.roles.find((r) => r.id === id)?.managed; // (a bot's role stays where it is)
    const next = [...current.filter(locked), ...[...want].filter((id) => !locked(id))];
    s.memberRoles[d.userId] = [...new Set(next)];
    if (!s.memberRoles[d.userId].length) delete s.memberRoles[d.userId];
    store.save();
    emitServer(s);
    bots.onRoles(s, d.userId, current, s.memberRoles[d.userId] || [], uid);
  });

  // ---------------- end-to-end encryption: the account's key and its PIN-locked backup (server/e2ee.js)
  on('e2ee:setup', (d) => {
    e2e.setup(uid, d);
    store.save();
    broadcastUser(uid); // (everyone who writes to them gets the new public key)
    return { ok: true };
  });
  on('e2ee:pin', (d) => {
    e2e.newPin(uid, d);
    store.save();
    io.to('user:' + uid).emit('me', me(uid));
    return { ok: true };
  });

  // ---------------- onboarding: set up (Server Settings → Onboarding) and gone through (by members)
  on('onboarding:set', (d) => {
    const s = serverPerm(uid, d.serverId, 'manageServer');
    s.onboarding = onboard.clean(s, d.onboarding, uid);
    store.save();
    emitServer(s);
    return { onboarding: s.onboarding };
  });
  on('onboarding:done', (d) => {
    const s = D.servers[d.serverId];
    if (!s?.members.includes(uid)) fail('Server not found.');
    const { before, after } = onboard.complete(s, uid, d);
    store.save();
    emitServer(s);
    bots.onRoles(s, uid, before, after, uid);
    return { ok: true };
  });

  // special invite links (${SITE_HOST}/invite/turnuva) - ReTidl moderators only
  on('server:vanity', (d) => {
    const s = D.servers[d.serverId];
    if (!s) fail('Server not found.');
    const boosted = s.members.includes(uid) && R.has(s, uid, 'manageServer') && boosts.perks(s).vanity;
    if (!safety.can(uid, 'vanity') && !boosted) fail(s.members.includes(uid) && R.has(s, uid, 'manageServer') ? 'A custom invite link comes with boost level 2.' : "You don't have permission to do that.");
    const old = vanityOf(s.id);
    let code = null;
    if (d.code) {
      code = String(d.code).trim().toLowerCase().replace(/^.*invite\//, '');
      if (!/^[a-z0-9](?:[a-z0-9-]{1,30})[a-z0-9]$/.test(code)) fail('Special links can use 3-32 lowercase letters, numbers and dashes.');
      const taken = findInvite(code);
      if (taken && taken.serverId !== s.id) fail('That link is already used by another server.');
    }
    if (old) delete D.invites[old];
    if (code) D.invites[code] = { serverId: s.id, createdBy: uid, vanity: true };
    store.save();
    emitServer(s);
    safety.log(uid, code ? 'vanity_set' : 'vanity_remove', 'server', s.id, '', code ? `${s.name} → /invite/${code}` : s.name);
    return { code };
  });

  on('server:invite', (d) => {
    const s = serverPerm(uid, d.serverId, 'createInvite');
    return { code: inviteCode(s.id, uid) };
  });

  on('invite:resolve', (d) => {
    const inv = findInvite(str(d.code, 32));
    const s = inv && D.servers[inv.serverId];
    if (!s) return { error: 'Invalid invite' };
    return {
      server: { id: s.id, name: s.name, icon: s.icon || null, memberCount: s.members.length, onlineCount: s.members.filter((m) => presence(m) !== 'offline').length },
      member: s.members.includes(uid),
    };
  });

  const serverByInvite = (raw) => {
    let code = str(raw, 200);
    const m = code.match(/invite\/([A-Za-z0-9-]+)/);
    if (m) code = m[1];
    const inv = findInvite(code);
    const s = inv && D.servers[inv.serverId];
    if (!s) fail('The invite is invalid or has expired.');
    return R.ensure(s);
  };
  /** the user's ban in this server, if it still counts (an expired one is cleared) */
  const activeBan = (s, id) => {
    const ban = s.bans[id];
    if (ban && ban.until && ban.until <= Date.now()) { delete s.bans[id]; store.save(); return null; }
    return ban || null;
  };
  /** people who can act on the server's inbox get the new count, and a note if they are online */
  const inboxChanged = (s, kind) => {
    store.save();
    emitServer(s);
    if (kind) toUsers(s.members.filter((m) => R.has(s, m, kind === 'appeal' ? 'banMembers' : 'manageServer')), 'server:inbox', { serverId: s.id, kind });
  };

  // ban appeals: on unless the server turns them off. One appeal per ban; moderators unban or reject it.
  on('server:appeal', (d) => {
    const s = serverByInvite(d.code);
    const ban = activeBan(s, uid);
    if (!ban) fail('You are not banned from this server.');
    if (s.appealsOff) fail('This server does not accept ban appeals.');
    if (ban.appeal) fail(ban.appeal.status === 'pending' ? 'You have already sent an appeal. Wait for the moderators.' : 'Your appeal was rejected.');
    const text = str(d.text, 1000);
    if (text.length < 10) fail('Write a few sentences so the moderators can understand.');
    ban.appeal = { text, at: Date.now(), status: 'pending' };
    inboxChanged(s, 'appeal');
  });
  on('server:appeal:reject', (d) => {
    const s = serverPerm(uid, d.serverId, 'banMembers');
    const ban = s.bans[d.userId];
    if (ban?.appeal?.status !== 'pending') fail('There is no appeal to reject.');
    ban.appeal.status = 'rejected';
    ban.appeal.by = uid;
    inboxChanged(s);
  });
  on('server:appeals:set', (d) => {
    const s = serverPerm(uid, d.serverId, 'banMembers');
    s.appealsOff = !d.on;
    store.save();
  });

  // whitelisted servers: someone who was turned away can leave one message for the people who run the
  // server. One way: it shows up in Server Settings, nobody's username is given to the sender, no DM opens.
  const REQUEST_EVERY = 24 * 3600e3;
  const requestWait = (s, id) => (s.requestAt?.[id] || 0) + REQUEST_EVERY > Date.now();
  on('server:request', (d) => {
    safety.checkNotMuted(uid);
    const s = serverByInvite(d.code);
    if (s.members.includes(uid)) fail('You are already in this server.');
    if (activeBan(s, uid)) fail('You are banned from this server.');
    if (!s.whitelist?.on) fail('This server is not invite-only. Use the invite link to join.');
    if (s.whitelist.users.includes(uid)) fail('You are already on the whitelist. Use the invite link to join.');
    if (s.requestsOff) fail('This server does not accept messages.');
    s.joinRequests ||= [];
    if (s.joinRequests.some((r) => r.userId === uid)) fail('You have already sent a message to this server.');
    if (requestWait(s, uid)) fail('You can send this server one message a day.');
    if (s.joinRequests.length >= 100) fail('This server has too many waiting messages. Try again later.');
    const text = str(d.text, 500);
    if (!text) fail('Write a message.');
    s.joinRequests.push({ id: store.id(), userId: uid, text, at: Date.now() });
    (s.requestAt ||= {})[uid] = Date.now();
    for (const [id, at] of Object.entries(s.requestAt)) if (at + REQUEST_EVERY < Date.now()) delete s.requestAt[id];
    inboxChanged(s, 'request');
  });
  on('server:request:answer', (d) => {
    const s = serverPerm(uid, d.serverId, 'manageServer');
    const r = (s.joinRequests || []).find((x) => x.id === d.id);
    if (!r) fail('That message is gone.');
    s.joinRequests = s.joinRequests.filter((x) => x !== r);
    const w = whitelistOf(s);
    if (d.accept && D.users[r.userId] && !w.users.includes(r.userId)) w.users.push(r.userId);
    inboxChanged(s);
    return whitelistView(s);
  });

  /** put this person into a server (from an invite, or from Discover), unless a ban or the whitelist says no */
  const joinServer = (s) => {
    if (D.users[uid]?.bot) return { error: "Bots can't join servers by themselves. A server's admin adds them (Server Settings → Bots)." };
    const ban = activeBan(s, uid);
    if (ban) {
      // "appeal" tells the app whether to offer the appeal box: open (can write one), pending, rejected, or nothing (appeals are off)
      const error = ban.until ? 'You are banned from this server for now. Try again later.' : 'You are banned from this server.';
      if (ban.appeal?.status === 'pending') return { error: 'You are banned from this server. Your appeal is waiting for the moderators.', appeal: 'pending' };
      if (ban.appeal) return { error: 'You are banned from this server. Your appeal was rejected.', appeal: 'rejected' };
      return s.appealsOff ? { error } : { error, appeal: 'open' };
    }
    if (!s.members.includes(uid) && s.whitelist?.on && !s.whitelist.users.includes(uid)) {
      if ((s.joinRequests || []).some((r) => r.userId === uid)) return { error: 'This server is invite-only. Your message was sent; you can join once you are added to the whitelist.', request: 'pending' };
      const error = 'This server is invite-only. Ask its owner to add your username to the whitelist.';
      return s.requestsOff ? { error } : { error, request: requestWait(s, uid) ? 'wait' : 'open' };
    }
    if (!s.members.includes(uid)) {
      s.members.push(uid);
      (s.joinedAt ||= {})[uid] = Date.now();
      store.save();
      emitServer(s, [uid]);
      const sys = sysChannel(s, 'join');
      if (sys) addMessage(sys.id, { authorId: uid, type: 'join' });
      bots.onJoin(s, uid);
    }
    const first = s.channels.map((id) => D.channels[id]).find((c) => c?.type === 'text');
    return { serverId: s.id, channelId: first?.id || null };
  };
  on('server:join', (d) => joinServer(serverByInvite(d.code)));

  // Discover: the public servers, biggest first. A server with its whitelist on is not listed (it could not be joined anyway).
  const listed = (s) => s.public && !s.noPublic && !s.whitelist?.on;
  on('discover:list', (d) => {
    const q = str(d.q, 60).toLocaleLowerCase('tr-TR');
    const servers = Object.values(D.servers).filter((s) => listed(s) && (!q || `${s.name} ${s.description || ''}`.toLocaleLowerCase('tr-TR').includes(q)))
      .map((s) => ({ id: s.id, name: s.name, icon: s.icon || null, banner: s.banner || null, official: !!s.official, byUntidl: !!s.byUntidl, featured: boosts.perks(s).featured && !s.official && !s.byUntidl, boostLevel: boosts.levelOf(s), boosts: boosts.countOf(s).count, description: s.description || '', members: s.members.length, online: s.members.filter((id) => presence(id) !== 'offline').length, joined: s.members.includes(uid) }))
      // ReTidl's own and official ones first, then boosted ones ("Highlighted"): the higher the boost level and the more
      // boosts, the higher up; then the rest by size
      .sort((a, b) => (b.byUntidl - a.byUntidl) || (b.official - a.official) || (b.boostLevel - a.boostLevel) || (b.boosts - a.boosts) || b.members - a.members).slice(0, 60)
      .map((s) => ({ ...s, highlighted: s.boosts > 0 && !s.official && !s.byUntidl }));
    return { servers };
  });
  on('discover:join', (d) => {
    const s = D.servers[d.serverId];
    if (!s || !listed(s)) fail('That server is not public any more.');
    return joinServer(s);
  });

  on('category:create', (d) => {
    const s = serverPerm(uid, d.serverId, 'manageChannels');
    const name = str(d.name, 100);
    if (!name) fail('Category name is required.');
    s.categories.push({ id: store.id(), name });
    store.save();
    emitServer(s);
  });

  on('category:update', (d) => {
    const s = serverPerm(uid, d.serverId, 'manageChannels');
    const cat = s.categories.find((k) => k.id === d.categoryId);
    if (!cat) fail('Category not found.');
    const name = str(d.name, 100);
    if (!name) fail('Category name is required.');
    cat.name = name;
    store.save();
    emitServer(s);
  });

  // ordering: put a category before another one (beforeId null = last)
  on('category:move', (d) => {
    const s = serverPerm(uid, d.serverId, 'manageChannels');
    const cat = s.categories.find((k) => k.id === d.categoryId);
    if (!cat) fail('Category not found.');
    s.categories = s.categories.filter((k) => k !== cat);
    const i = d.beforeId ? s.categories.findIndex((k) => k.id === d.beforeId) : -1;
    s.categories.splice(i < 0 ? s.categories.length : i, 0, cat);
    store.save();
    emitServer(s);
  });

  // ordering: put a channel into a category (null = no category), before another channel (beforeId null = last there)
  on('channel:move', (d) => {
    const c = D.channels[d.channelId];
    if (!c || isDMish(c) || c.serverId !== d.serverId) fail('Channel not found.');
    const s = serverPerm(uid, c.serverId, 'manageChannels');
    const catOf = (ch) => (ch?.categoryId && s.categories.some((k) => k.id === ch.categoryId) ? ch.categoryId : null);
    const cat = d.categoryId && s.categories.some((k) => k.id === d.categoryId) ? d.categoryId : null;
    c.categoryId = cat;
    s.channels = s.channels.filter((id) => id !== c.id);
    let i = d.beforeId ? s.channels.indexOf(d.beforeId) : -1;
    if (i >= 0 && catOf(D.channels[s.channels[i]]) !== cat) i = -1;
    if (i < 0) {
      // last channel of that category
      let last = -1;
      s.channels.forEach((id, k) => { if (catOf(D.channels[id]) === cat) last = k; });
      i = last < 0 ? s.channels.length : last + 1;
    }
    s.channels.splice(i, 0, c.id);
    store.save();
    emitServer(s);
  });

  on('category:delete', (d) => {
    const s = serverPerm(uid, d.serverId, 'manageChannels');
    s.categories = s.categories.filter((c) => c.id !== d.categoryId);
    for (const id of s.channels) if (D.channels[id]?.categoryId === d.categoryId) D.channels[id].categoryId = null;
    store.save();
    emitServer(s);
  });

  on('channel:create', (d) => {
    const s = serverPerm(uid, d.serverId, 'manageChannels');
    const type = ['voice', 'forum'].includes(d.type) ? d.type : 'text';
    const categoryId = s.categories.some((c) => c.id === d.categoryId) ? d.categoryId : null;
    const c = { id: store.id(), type, serverId: s.id, name: channelName(d.name, type), topic: '', categoryId, createdAt: Date.now(), lastMessageId: null };
    if (type === 'voice' && d.study) c.study = true;
    if (type === 'voice' && d.talk) c.talk = true;
    D.channels[c.id] = c;
    s.channels.push(c.id);
    store.save();
    emitServer(s);
    bots.onChannel(s, c, 'create');
    return { channelId: c.id };
  });

  on('stage:speaker', (d) => {
    const c = D.channels[d.channelId];
    if (!c || !c.stage) fail('Channel not found.');
    serverPerm(uid, c.serverId, 'muteMembers');
    const who = String(d.userId || '');
    c.speakers = (c.speakers || []).filter((x) => x !== who);
    if (d.on) c.speakers.push(who);
    store.save();
    const v = voice.get(who);
    if (v?.channelId === c.id) { silenceIfMuted(who, v); broadcastVoice(who, c.id, stateOf(v)); }
    emitChannel(c);
    return { ok: true };
  });
  on('channel:update', (d) => {
    const c = D.channels[d.channelId];
    if (!c || isDMish(c)) fail('Channel not found.');
    serverPerm(uid, c.serverId, 'manageChannels');
    if ('name' in d) c.name = channelName(d.name, c.type);
    if ('topic' in d) c.topic = strTok(d.topic, 1024);
    // slow mode: seconds each member has to wait between two messages here (0 = off, up to 6 hours)
    if ('slowmode' in d && c.type === 'text') { c.slowmode = Math.max(0, Math.min(SLOW_MAX, Math.round(Number(d.slowmode)) || 0)); if (!c.slowmode) delete c.slowmode; }
    if ('study' in d && c.type === 'voice') { c.study = !!d.study; if (!c.study) study.end(c.id); }
    // talk-only: nobody can mute or deafen themselves, and a mic that stays silent for a minute is taken out
    if ('talk' in d && c.type === 'voice') {
      const was = !!c.talk;
      if (d.talk) c.talk = true; else delete c.talk;
      if (!was && c.talk) for (const [u, v] of voice) if (v.channelId === c.id) { v.heard = Date.now(); if (!v.silenced && isTalkOnly(c, u)) { v.muted = false; v.deafened = false; broadcastVoice(u, c.id, stateOf(v)); } }
    }
    // boost level 2: a stage (only the ones invited to speak can talk) and a limit on how many may join
    if ('stage' in d && c.type === 'voice') {
      if (d.stage && !boosts.perks(D.servers[c.serverId]).stage) fail('Stage channels come with boost level 2.');
      if (d.stage) c.stage = true; else { delete c.stage; delete c.speakers; }
      for (const [u, v] of voice) if (v.channelId === c.id) { silenceIfMuted(u, v); broadcastVoice(u, c.id, stateOf(v)); }
    }
    if ('userLimit' in d && c.type === 'voice') {
      const n = Math.max(0, Math.min(99, Math.round(Number(d.userLimit)) || 0));
      if (n && !boosts.perks(D.servers[c.serverId]).voiceLimit) fail('Voice channel limits come with boost level 2.');
      if (n) c.userLimit = n; else delete c.userLimit;
    }
    store.save();
    emitChannel(c);
  });

  // channel permissions ("only Mods can write here", private channels...)
  on('channel:perms', (d) => {
    const c = D.channels[d.channelId];
    if (!c || isDMish(c)) fail('Channel not found.');
    const s = serverPerm(uid, c.serverId, 'manageChannels');
    c.overrides = R.cleanOverrides(s, d.overrides);
    if (!Object.keys(c.overrides).length) delete c.overrides;
    store.save();
    emitServer(s);
  });

  on('channel:delete', (d) => {
    const c = D.channels[d.channelId];
    if (!c || isDMish(c)) fail('Channel not found.');
    const s = serverPerm(uid, c.serverId, 'manageChannels');
    for (const [u, v] of voice) if (v.channelId === c.id) leaveVoice(u);
    s.channels = s.channels.filter((id) => id !== c.id);
    delete D.channels[c.id];
    delete D.messages[c.id];
    store.save();
    emitServer(s);
    bots.onChannel(s, c, 'delete');
  });

  // ------------------------------------------------ messages
  on('messages:fetch', (d) => {
    const c = D.channels[d.channelId];
    if (!canAccess(uid, c)) fail('Channel not found.');
    const list = shownMessages(D.messages[c.id] || [], uid, c);
    let end = list.length;
    if (d.before) {
      const i = list.findIndex((m) => m.id === d.before);
      if (i >= 0) end = i;
    }
    // (jumping to an older message, e.g. from search: everything from a little before it up to now, at most 3000)
    if (d.from) {
      const i = list.findIndex((m) => m.id === d.from);
      if (i >= 0) { const start = Math.max(0, Math.min(i - 10, list.length - 3000)); return { messages: list.slice(start), hasMore: start > 0 }; }
    }
    return { messages: list.slice(Math.max(0, end - PAGE), end), hasMore: end > PAGE };
  });

  // Searching messages, like Discord: words, and filters written in the box:
  //   from:username  in:channel  mentions:username  has:link|file|image|gif|sticker|poll|embed
  //   before:YYYY-MM-DD  after:YYYY-MM-DD  during:YYYY-MM-DD
  // In a server: every text channel you can read there; in a DM or group: that chat. 25 a page, newest first
  // (or oldest first), with how many there are in all.
  on('search:messages', (d) => {
    const fold = (x) => String(x || '').toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i');
    const here = D.channels[d.channelId];
    if (!canAccess(uid, here)) fail('Channel not found.');
    const srv = !isDMish(here) && D.servers[here.serverId];
    let chans = srv ? srv.channels.map((id) => D.channels[id]).filter((c) => c && (c.type === 'text' || c.type === 'forum') && canAccess(uid, c)) : [here];
    const q = str(d.q, 300);
    const words = [], f = { has: [] };
    for (const tok of q.match(/(\w+):("[^"]*"|\S+)|"[^"]*"|\S+/g) || []) {
      const m = /^(from|in|mentions|has|before|after|during):(.+)$/i.exec(tok);
      if (!m) { words.push(fold(tok.replace(/^"|"$/g, ''))); continue; }
      const [, k, raw] = m, v = raw.replace(/^"|"$/g, '').replace(/^[@#]/, '');
      if (k === 'has') f.has.push(v.toLowerCase());
      else f[k.toLowerCase()] = v;
    }
    const userOf = (name) => { const n = fold(name); return Object.values(D.users).find((u) => !u.deleted && (u.username === n || fold(u.displayName) === n)); };
    let fromId = null, mentionName = null;
    if (f.from) { const u = userOf(f.from); if (!u) return { total: 0, results: [] }; fromId = u.id; }
    if (f.mentions) { const u = userOf(f.mentions); if (!u) return { total: 0, results: [] }; mentionName = '@' + u.username; }
    if (f.in) { const n = fold(f.in); chans = chans.filter((c) => fold(c.name) === n || c.id === f.in); }
    const day = (x) => { const t = Date.parse(x + 'T00:00:00+03:00'); return Number.isFinite(t) ? t : null; };
    const before = f.before && day(f.before), after = f.after && day(f.after), during = f.during && day(f.during);
    const isLink = (m) => /https?:\/\//i.test(m.content || '');
    const has = { link: isLink, embed: isLink, file: (m) => !!m.attachments?.length || !!m.video, video: (m) => !!m.video, image: (m) => !!m.attachments?.length, gif: (m) => !!m.gif, sticker: (m) => !!m.sticker, poll: (m) => !!m.poll };
    const hits = [];
    for (const c of chans) {
      const from = historyFrom(uid, c);
      for (const m of D.messages[c.id] || []) {
        if (from && m.ts < from) continue;
        if (m.type !== 'default' && m.type !== undefined) continue;
        if (c.type !== 'dm' && apart(uid, m.authorId)) continue;
        if (fromId && m.authorId !== fromId) continue;
        if (before && m.ts >= before) continue;
        if (after && m.ts < after + 86400e3) continue;
        if (during && (m.ts < during || m.ts >= during + 86400e3)) continue;
        if (f.has.some((h) => !(has[h] || (() => false))(m))) continue;
        if (isBanned(D.users[m.authorId])) continue;
        const text = fold(m.content);
        if (mentionName && !text.includes(fold(mentionName))) continue;
        if (words.length && !words.every((w) => text.includes(w))) continue;
        if (!words.length && !fromId && !mentionName && !f.has.length && !before && !after && !during && !f.in) continue;
        hits.push(m);
      }
    }
    hits.sort((a, b) => (d.sort === 'old' ? a.ts - b.ts : b.ts - a.ts));
    const page = Math.max(0, Math.min(400, Number(d.page) || 0));
    const results = hits.slice(page * 25, page * 25 + 25);
    return {
      total: hits.length, page, words,
      results: results.map((m) => ({ ...m, channelName: D.channels[m.channelId]?.name || '' })),
      users: [...new Set(results.map((m) => m.authorId))].map((id) => pubFor(uid, id)).filter(Boolean),
    };
  });

  // The messages some replies point to, when the app has not loaded that far back: just enough to show the
  // little "replying to" line. An id that is not in the answer really is deleted.
  on('messages:peek', (d) => {
    const c = D.channels[d.channelId];
    if (!canAccess(uid, c)) fail('Channel not found.');
    const want = new Set((Array.isArray(d.ids) ? d.ids : []).slice(0, 50).map(String));
    const found = shownMessages(D.messages[c.id] || [], uid, c).filter((m) => want.has(m.id));
    return {
      messages: found.map((m) => ({ id: m.id, authorId: m.authorId, content: (m.content || '').slice(0, 300), gif: m.gif ? true : undefined, poll: m.poll ? { question: m.poll.question } : undefined, attachments: (m.attachments || []).length ? [true] : [] })),
      users: [...new Set(found.map((m) => m.authorId))].map((id) => pubFor(uid, id)).filter(Boolean),
    };
  });

  on('message:send', (d) => {
    // the same message sent twice (a phone whose connection dropped sends it again when it's back): the first one
    // is the answer, nothing new is posted. By the nonce the app gives each message (kept 3 minutes).
    const nonceKey = typeof d.nonce === 'string' && d.nonce ? `${uid}:${d.channelId}:${d.nonce.slice(0, 64)}` : null;
    if (nonceKey) { const was = sentNonces.get(nonceKey); if (was && Date.now() - was.at < 180e3) { const m = findMessage(was.channelId, was.id); if (m) return { message: m }; } }
    safety.checkNotMuted(uid);
    const c = D.channels[d.channelId];
    if (!canAccess(uid, c) || c.type === 'voice') fail('Channel not found.');
    const srv = !isDMish(c) && D.servers[c.serverId];
    // without "Send Messages" but with "Attach Files": pictures, GIFs and stickers only, no text or polls
    if (srv && !R.hasIn(srv, uid, c, 'sendMessages')) {
      const media = d.gif || d.sticker || d.video || d.voice || (Array.isArray(d.attachments) && d.attachments.length);
      const text = (typeof d.content === 'string' && d.content.trim()) || d.poll;
      const needs = d.sticker ? 'sendStickers' : 'attachFiles';
      if (!media || text || !R.hasIn(srv, uid, c, needs)) fail(media && R.hasIn(srv, uid, c, needs) ? 'You can only send photos, GIFs and stickers in this channel.' : "You don't have permission to send messages in this channel.");
    }
    if (srv && (d.gif || d.video || d.voice || (Array.isArray(d.attachments) && d.attachments.length)) && !R.hasIn(srv, uid, c, 'attachFiles')) fail("You don't have permission to send images or GIFs in this channel.");
    checkSendRate(uid);
    // slow mode: one message per member every c.slowmode seconds (people who manage messages or channels are not slowed)
    const slowed = srv && c.slowmode && !R.has(srv, uid, 'manageMessages') && !R.has(srv, uid, 'manageChannels');
    if (slowed) {
      const wait = c.slowmode * 1000 - (Date.now() - (slowLast.get(c.id + ':' + uid) || 0));
      if (wait > 0) fail(`Slow mode is on. You can write again in ${Math.ceil(wait / 1000)}s.`);
    }
    if (c.type === 'dm') {
      const other = c.recipients.find((r) => r !== uid);
      if (!canDM(uid, other)) fail(DM_REFUSED[privacyOf(D.users[other]).dm] || DM_REFUSED.friends);
      if (D.users[other]?.deleted || D.users[other]?.deactivated || isBanned(D.users[other])) fail("This account is deactivated or deleted, so it can't receive messages.");
      if (rels(other)[uid] === 'blocked' || rels(uid)[other] === 'blocked') fail('Your message could not be delivered. This is usually because you don\'t share a server with the recipient or the recipient is only accepting direct messages from friends.');
    }
    // (end-to-end encrypted, in DMs and group DMs: the text is in enc and can't be read here: server/e2ee.js)
    const enc = isDMish(c) && d.e2e ? e2e.cleanMessage(c, uid, d.e2e) : null;
    const content = enc ? '' : typeof d.content === 'string' ? d.content.slice(0, MSG_MAX).trim() : '';
    // mass mentions (the way raids ping everyone): a few people per message, unless you moderate this server
    if (content.includes('@') && !(srv && R.has(srv, uid, 'manageMessages')) && !safety.isStaff(uid)) {
      const tagged = new Set([...content.matchAll(/@([a-zA-Z0-9_.]{2,32})/g)].map((x) => x[1].toLowerCase()));
      const max = Date.now() - D.users[uid].createdAt < 86400e3 ? 2 : 5;
      if (tagged.size > max) fail(`You can mention at most ${max} people in one message.`);
    }
    const attachments = (Array.isArray(d.attachments) ? d.attachments : []).slice(0, 4).map((a) => ({
      url: imageData(a.url, (srv ? boosts.perks(srv).uploadMB : 4) * 1024 * 1024, uid), name: str(a.name, 120) || 'image.png', w: Number(a.w) || 0, h: Number(a.h) || 0,
    }));
    let gif = null;
    if (d.gif && typeof d.gif === 'object') {
      const url = str(d.gif.url, 400);
      if (!url.startsWith(KLIPY_MEDIA)) fail('Invalid GIF.');
      gif = { url, w: Math.min(4000, Number(d.gif.w) || 0), h: Math.min(4000, Number(d.gif.h) || 0), title: str(d.gif.title, 120) };
    }
    const poll = d.poll ? makePoll(d.poll) : undefined;
    // a sticker: one of this person's own, or one of a server they are in
    let sticker;
    if (d.sticker && typeof d.sticker.url === 'string') {
      const found = stickerOf(uid, d.sticker.url);
      if (!found) fail('That sticker is gone.');
      if (srv && !R.hasIn(srv, uid, c, 'sendStickers')) fail("You don't have permission to send stickers in this channel.");
      sticker = { url: found.url, name: found.name };
    }
    const extras = bots.botExtras(uid, d);
    if (!content && !enc && !attachments.length && !gif && !poll && !sticker && !extras.embed && !d.video && !d.voice) fail('Message is empty.');
    // a video (uploaded first, POST /api/chat/video): the message goes in now, the video shows when it's converted
    const vjob = d.video ? chatVideo.take(uid, d.video) : null;
    const vnote = d.voice && !vjob ? voiceNotes.take(uid, d.voice) : null; // (a voice message: recorded and listened to first)
    const replyTo = d.replyTo && findMessage(c.id, d.replyTo) ? d.replyTo : null;
    // @everyone / @here only notify people when the sender may use them here (otherwise they stay plain text)
    const everyone = /@(everyone|here)(?![a-zA-Z0-9_.])/i.test(content) && (!srv || R.hasIn(srv, uid, c, 'mentionEveryone'));
    // roles tagged as <@&roleId>: they notify the role's members if the role lets anyone tag it, or the sender may use @everyone
    const roleMentions = srv ? [...new Set([...content.matchAll(/<@&(\d{6,24})>/g)].map((x) => x[1]))]
      .filter((id) => srv.roles.some((r) => r.id === id && (r.mentionable || R.hasIn(srv, uid, c, 'mentionEveryone')))).slice(0, 10) : [];
    const message = addMessage(c.id, { authorId: uid, content, ...(enc ? { e2e: enc } : {}), attachments, gif, poll, sticker, replyTo, ...(vjob ? { video: { key: vjob.key, processing: true } } : {}), ...(vnote ? { voice: vnote } : {}), nonce: str(d.nonce, 64) || undefined, ...(everyone ? { everyone: true } : {}), ...(roleMentions.length ? { roleMentions } : {}), ...(extras.embed ? { embed: extras.embed } : {}), ...(extras.components?.length ? { components: extras.components } : {}) });
    if (vjob && message) chatVideo.convert(c, message.id, vjob);
    if (vnote && message) voiceNotes.sent(c, message);
    if (nonceKey && message) { sentNonces.set(nonceKey, { id: message.id, channelId: c.id, at: Date.now() }); if (sentNonces.size > 20000) for (const [k, v] of sentNonces) { if (Date.now() - v.at > 180e3) sentNonces.delete(k); } }
    if (slowed) slowLast.set(c.id + ':' + uid, Date.now());
    bots.onMessage(c, message);
    if (srv) boosts.onMessage(srv);
    awards.track(uid, c);
    streaks.onMessage(c, uid);
    return { message };
  });

  // ------------------------------------------------ profile likes
  // Only friends can like or dislike a profile (one vote each). The score is likes minus dislikes, never below 0,
  // and only counts people who are still friends. Public unless the owner hides it ("Likes Hidden").
  //   users[id].profileVotes = { voterId: 1 | -1 }
  const likeState = (target) => {
    const t = D.users[target];
    const votes = t.profileVotes || {};
    const friends = rels(target);
    const score = Math.max(0, Object.entries(votes).reduce((n, [v, x]) => n + (friends[v] === 'friend' ? x : 0), 0));
    const self = target === uid;
    return {
      hidden: !!t.hideLikes,
      likes: !t.hideLikes || self ? score : null, // you always see your own
      myVote: votes[uid] || 0,
      canVote: !self && rels(uid)[target] === 'friend',
      // every like on their live clips, added up (shown on the profile next to the profile likes)
      clipLikes: Object.values(D.clips || {}).reduce((n, c) => n + (c.userId === target && c.status === 'approved' && !c.tutorial ? Object.keys(c.likes || {}).length : 0), 0),
    };
  };
  // friends we have in common: my friends who are also friends with that person (nothing about their other friends)
  // the link of a ban just made: by who may ban there, and only for someone who is banned there
  on('ban:card', (d) => {
    const u = D.users[d.userId];
    if (!u) fail('User not found.');
    if (d.serverId) { if (!serverPerm(uid, d.serverId, 'banMembers').bans[u.id]) fail('Cannot ban that user.'); } else if (!safety.can(uid, 'ban') || !isBanned(u)) fail("You don't have permission to do that.");
    const id = crypto.randomBytes(8).toString('hex');
    const was = u.banSnap || { name: u.displayName || u.username, avatar: u.avatar || null, avatarColor: u.avatarColor };
    D.banCards[id] = { ...was, by: uid, at: Date.now() };
    store.save();
    return { id };
  });
  on('profile:mutual', (d) => {
    const theirs = D.users[d.userId] && !D.users[d.userId].deleted ? rels(d.userId) : {};
    return { ids: Object.entries(rels(uid)).filter(([id, t]) => t === 'friend' && id !== d.userId && theirs[id] === 'friend').map(([id]) => id) };
  });
  on('profile:likes', (d) => {
    const t = D.users[d.userId];
    if (!t || t.deleted) fail('User not found.');
    return likeState(t.id);
  });
  on('profile:vote', (d) => {
    const t = D.users[d.userId];
    if (!t || t.deleted || t.id === uid) fail('User not found.');
    if (rels(uid)[t.id] !== 'friend') fail('Only friends can like or dislike a profile.');
    const v = Number(d.vote);
    t.profileVotes ||= {};
    const before = t.profileVotes[uid] || 0;
    if (v === 1 || v === -1) t.profileVotes[uid] = v;
    else delete t.profileVotes[uid];
    store.save();
    if (v === 1 && before !== 1) notifs.add(t.id, 'profile_like', uid);
    else if (v !== 1 && before === 1) notifs.remove(t.id, 'profile_like', uid);
    // a new like posts a small notice in your DM with them (at most once a day per person; dislikes stay silent)
    if (v === 1 && before !== 1 && Date.now() - (t.likeNotified?.[uid] || 0) > 24 * 3600e3) {
      (t.likeNotified ||= {})[uid] = Date.now();
      let c = Object.values(D.channels).find((x) => x.type === 'dm' && x.recipients.includes(uid) && x.recipients.includes(t.id));
      if (!c) {
        c = { id: store.id(), type: 'dm', recipients: [uid, t.id], createdAt: Date.now(), lastMessageId: null };
        D.channels[c.id] = c;
        store.save();
        emitChannel(c);
      }
      addMessage(c.id, { authorId: uid, type: 'profile_like' });
    }
    io.to('user:' + t.id).emit('profile:likes', { userId: t.id });
    return likeState(t.id);
  });

  // ------------------------------------------------ polls
  const pollMessage = (d) => {
    const c = D.channels[d.channelId];
    if (!canAccess(uid, c)) fail('Channel not found.');
    const m = findMessage(c.id, d.messageId);
    if (!m?.poll) fail('Poll not found.');
    return { c, m };
  };
  on('poll:vote', (d) => {
    safety.checkNotMuted(uid);
    const { c, m } = pollMessage(d);
    const p = m.poll;
    if (Date.now() >= p.endsAt) fail('This poll has ended.');
    const valid = new Set(p.options.map((o) => o.id));
    let pick = [...new Set((Array.isArray(d.options) ? d.options : []).filter((id) => valid.has(id)))];
    if (!p.multi) pick = pick.slice(0, 1);
    for (const o of p.options) p.votes[o.id] = (p.votes[o.id] || []).filter((x) => x !== uid); // an empty pick removes the vote
    for (const id of pick) p.votes[id].push(uid);
    store.save(c.id);
    toUsers(audience(c), 'message:update', m);
  });
  // Editing a poll (its maker, while it is open): the question, the answers, one or more answers, and how long is left.
  // An answer kept keeps its votes (also when its words change); a removed answer's votes go; turning "more than one
  // answer" off keeps each person's first answer only.
  on('poll:edit', (d) => {
    safety.checkNotMuted(uid);
    const { c, m } = pollMessage(d);
    const p = m.poll;
    if (m.authorId !== uid) fail("You can't edit this poll.");
    if (Date.now() >= p.endsAt) fail('This poll has ended.');
    const question = str(d.question, 300);
    if (!question) fail('Add a question for your poll.');
    const list = (Array.isArray(d.options) ? d.options : []).map((o) => ({ id: typeof o?.id === 'string' ? o.id : null, text: str(o?.text, 55) })).filter((o) => o.text);
    if (list.length < 2) fail('A poll needs at least 2 answers.');
    if (list.length > 10) fail('A poll can have at most 10 answers.');
    if (new Set(list.map((o) => o.text.toLowerCase())).size !== list.length) fail('Each answer must be different.');
    const old = new Set(p.options.map((o) => o.id));
    let n = p.options.reduce((x, o) => Math.max(x, +String(o.id).slice(1) || 0), 0);
    const seen = new Set();
    const options = list.map((o) => {
      const keep = o.id && old.has(o.id) && !seen.has(o.id);
      const id = keep ? o.id : 'o' + ++n;
      seen.add(id);
      return { id, text: o.text };
    });
    const votes = Object.fromEntries(options.map((o) => [o.id, (p.votes[o.id] || []).slice()]));
    const multi = !!d.multi;
    if (!multi) {
      // (one answer each from now on: the first one they picked stays)
      const had = new Set();
      for (const o of options) votes[o.id] = votes[o.id].filter((u) => (had.has(u) ? false : had.add(u)));
    }
    Object.assign(p, { question, options, votes, multi, edited: Date.now() });
    if (POLL_HOURS.includes(Number(d.hours))) p.endsAt = Date.now() + Number(d.hours) * 3600e3;
    store.save(c.id);
    toUsers(audience(c), 'message:update', m);
    return { ok: true };
  });
  on('poll:end', (d) => {
    const { c, m } = pollMessage(d);
    const mod = !isDMish(c) && R.has(D.servers[c.serverId], uid, 'manageMessages');
    if (m.authorId !== uid && !mod) fail("You can't end this poll.");
    if (Date.now() < m.poll.endsAt) m.poll.endsAt = Date.now();
    store.save(c.id);
    toUsers(audience(c), 'message:update', m);
  });

  // live translate (server/translate.js): up to 25 messages of a channel, in the asker's language
  on('message:translate', async (d) => ({ out: await translator.messages(uid, d) }));
  on('message:edit', (d) => {
    safety.checkNotMuted(uid);
    const c = D.channels[d.channelId];
    if (!canAccess(uid, c)) fail('Channel not found.');
    const m = findMessage(c.id, d.id);
    if (!m || m.authorId !== uid || m.type !== 'default' || m.gif || m.poll) fail('Cannot edit that message.');
    const enc = isDMish(c) && d.e2e ? e2e.cleanMessage(c, uid, d.e2e) : null; // (end-to-end encrypted: server/e2ee.js)
    const content = enc ? '' : typeof d.content === 'string' ? d.content.slice(0, MSG_MAX).trim() : '';
    if (!content && !enc && !m.attachments.length && !m.gif && !m.embed && !m.video && !m.voice) fail('Message is empty.');
    const before = m.content;
    m.content = content;
    if (enc) m.e2e = enc; else delete m.e2e;
    if (bots.isBot(uid) && 'embed' in d) m.embed = bots.botExtras(uid, d).embed;
    if (bots.isBot(uid) && 'components' in d) m.components = bots.botExtras(uid, d).components;
    m.edited = Date.now();
    store.save(c.id);
    toUsers(audience(c), 'message:update', m);
    bots.onEdit(c, m, before);
  });

  on('message:delete', (d) => {
    const c = D.channels[d.channelId];
    if (!canAccess(uid, c)) fail('Channel not found.');
    const m = findMessage(c.id, d.id);
    const mod = !isDMish(c) && R.has(D.servers[c.serverId], uid, 'manageMessages');
    if (!m || (m.authorId !== uid && !mod)) fail('Cannot delete that message.');
    deleteMessages(c, [m.id]);
  });

  on('reaction:toggle', (d) => {
    safety.checkNotMuted(uid);
    const c = D.channels[d.channelId];
    if (!canAccess(uid, c)) fail('Channel not found.');
    const m = findMessage(c.id, d.id);
    const emoji = typeof d.emoji === 'string' && CUSTOM_EMOJI.test(d.emoji.trim()) ? d.emoji.trim() : str(d.emoji, 32);
    if (!m || !emoji) fail('Cannot react to that message.');
    m.reactions ||= {};
    const list = (m.reactions[emoji] ||= []);
    const i = list.indexOf(uid);
    if (i >= 0) list.splice(i, 1);
    else {
      if (list.length === 0 && !isDMish(c) && !R.hasIn(D.servers[c.serverId], uid, c, 'addReactions')) fail("You don't have permission to add reactions in this channel.");
      if (Object.keys(m.reactions).length >= 20 && list.length === 0) fail('Too many reactions.');
      list.push(uid);
    }
    if (!list.length) delete m.reactions[emoji];
    store.save(c.id);
    toUsers(audience(c), 'message:update', m);
    bots.onReaction(c, m, emoji, uid, i < 0);
  });

  on('typing', (d) => {
    const c = D.channels[d.channelId];
    if (!canAccess(uid, c)) return;
    toUsers(audience(c).filter((u) => u !== uid && !apart(u, uid)), 'typing', { channelId: c.id, userId: uid, stop: !!d.stop });
  });

  // Read receipts in DMs and group DMs: the newest message each person has seen.
  //   D.reads[channelId] = { userId: messageId }
  on('channel:read', (d) => {
    const c = D.channels[d.channelId];
    if (!canAccess(uid, c) || !isDMish(c)) return;
    const m = findMessage(c.id, d.messageId);
    if (!m) return;
    const r = ((D.reads ||= {})[c.id] ||= {});
    if (r[uid] && r[uid] >= m.id) return;
    r[uid] = m.id;
    store.touch(); // (a read mark: light)
    toUsers(c.recipients, 'read', { channelId: c.id, userId: uid, messageId: m.id });
  });

  // ------------------------------------------------ voice / video
  on('voice:join', (d) => {
    const c = D.channels[d.channelId];
    if (!canAccess(uid, c) || !(c.type === 'voice' || c.type === 'om' || isDMish(c))) fail('Channel not found.');
    if (!isDMish(c) && c.type !== 'om' && !R.hasIn(D.servers[c.serverId], uid, c, 'connectVoice')) fail("You don't have permission to join this voice channel.");
    // a DM call with someone who blocked you (or whom you blocked) can't start or be joined
    if (c.type === 'dm' && c.recipients.some((r) => r !== uid && (rels(r)[uid] === 'blocked' || rels(uid)[r] === 'blocked'))) fail("You can't call this person.");
    // (and only if they take calls from you: the same setting as their messages; joining a call they started is fine)
    if (c.type === 'dm' && !calls.get(c.id) && c.recipients.some((r) => r !== uid && !canDM(uid, r))) fail("This person doesn't take calls from you.");
    const prev = voice.get(uid);
    // still in this call after the connection to us came back (d.resume): the call itself never stopped, so the
    // person just carries on (with their camera / live state), and nobody is told they left and came back
    if (d.resume && prev && prev.channelId === c.id) {
      clearTimeout(prev.gone);
      delete prev.gone;
      prev.socketId = socket.id;
      for (const k of ['muted', 'deafened', 'video', 'screen', 'screenAudio']) if (k in d) prev[k] = !!d[k];
      if (isTalkOnly(c, uid)) { prev.muted = false; prev.deafened = false; }
      prev.heard = Date.now(); // (no sound could reach us while the connection was down)
      silenceIfMuted(uid, prev);
      broadcastVoice(uid, c.id, stateOf(prev));
      // call set-up messages sent to us while our connection was down
      const held = (heldSignals.get(uid) || []).filter((x) => Date.now() - x.at < 20e3);
      heldSignals.delete(uid);
      if (held.length) setTimeout(() => { for (const x of held) if (x.data) socket.emit('rtc:signal', { from: x.from, data: x.data }); rtcCount('held', `delivered=${held.length}`); }, 300);
      return { peers: roomMembers(c.id).filter((x) => x !== uid && !apart(uid, x)) };
    }
    if (prev) {
      clearTimeout(prev.gone);
      if (prev.socketId !== socket.id) io.to(prev.socketId).emit('voice:kicked', { channelId: prev.channelId, why: 'device' });
      leaveVoice(uid);
    }
    const peers = roomMembers(c.id);
    // a full voice channel (boost level 2 limit): its moderators still get in
    const vs = c.serverId && D.servers[c.serverId];
    if (vs && c.userLimit && boosts.perks(vs).voiceLimit && peers.length >= c.userLimit && !R.has(vs, uid, 'muteMembers')) fail('This voice channel is full.');
    const keep = d.resume && !videoLock(uid) ? { video: !!d.video, screen: !!d.screen, screenAudio: !!d.screenAudio } : { video: false, screen: false, screenAudio: false }; // (after a server restart)
    const talk = isTalkOnly(c, uid);
    voice.set(uid, silenceIfMuted(uid, { channelId: c.id, socketId: socket.id, muted: !talk && !!d.muted, deafened: !talk && !!d.deafened, ...keep, sa: !!d.sa, since: Date.now(), heard: Date.now() }));
    broadcastVoice(uid, c.id, stateOf(voice.get(uid)));
    if (c.serverId && !d.resume) bots?.onVoice(D.servers[c.serverId], uid, c, true);

    if (isDMish(c)) {
      let call = calls.get(c.id);
      if (!call && d.resume) { // (the server restarted during the call: it goes on, without ringing anyone again)
        call = { channelId: c.id, startedBy: uid, startedAt: Date.now(), participants: new Set([uid, ...peers]), ringing: new Set() };
        calls.set(c.id, call);
      } else if (!call) {
        call = { channelId: c.id, startedBy: uid, startedAt: Date.now(), participants: new Set([uid, ...peers]), ringing: new Set(c.recipients.filter((r) => r !== uid && !peers.includes(r) && !blockedEither(uid, r) && !chatMuted(r, c.id, 'calls'))) };
        calls.set(c.id, call);
        ringTimer(call);
        call.messageId = addMessage(c.id, { authorId: uid, type: 'call' }).id;
      } else {
        call.ringing.delete(uid);
        call.participants.add(uid);
      }
      emitCall(c.id);
    }
    return { peers: peers.filter((x) => !apart(uid, x)) }; // (someone blocked either way: no connection, so no sound or video either way)
  });

  // a short chat bubble in a voice channel: shown over the person for a few seconds by everyone in the channel,
  // and kept nowhere (no history)
  on('voice:bubble', (d) => {
    const v = voice.get(uid);
    if (!v || v.socketId !== socket.id) fail('Join the voice channel first.');
    safety.checkNotMuted(uid);
    if (v.silenced) fail('You are muted and cannot do that right now.');
    const now = Date.now();
    const sent = (socket.data.bubbles ||= []).filter((x) => now - x < 10000);
    if (sent.length >= 5 || (sent.length && now - sent[sent.length - 1] < 800)) fail('Slow down a little.');
    const text = strTok(d.text, 120).replace(/\s+/g, ' ');
    if (!text) return;
    socket.data.bubbles = [...sent, now];
    for (const m of roomMembers(v.channelId)) { if (apart(uid, m)) continue; const sid = voice.get(m)?.socketId; if (sid) io.to(sid).emit('voice:bubble', { userId: uid, text, channelId: v.channelId }); }
  });

  on('voice:sound', () => {
    const v = voice.get(uid);
    if (v && v.socketId === socket.id) v.heard = Date.now();
  });

  on('voice:leave', () => {
    if (voice.get(uid)?.socketId === socket.id) leaveVoice(uid);
  });

  on('voice:state', (d) => {
    const v = voice.get(uid);
    if (!v || v.socketId !== socket.id) return;
    const lock = (d.video || d.screen) && (D.channels[v.channelId]?.type === 'om' ? { reason: 'om' } : videoLock(uid)); // (OmTidl is voice only)
    for (const k of ['muted', 'deafened', 'video', 'screen', 'screenAudio']) if (k in d) v[k] = !!d[k];
    if (lock) { v.video = false; v.screen = false; v.screenAudio = false; }
    const talk = isTalkOnly(D.channels[v.channelId], uid) && (v.muted || v.deafened);
    if (talk) { v.muted = false; v.deafened = false; }
    silenceIfMuted(uid, v);
    broadcastVoice(uid, v.channelId, stateOf(v));
    if (talk) return { error: "This is a talk-only channel: you have to stay unmuted.", talk: true };
    if (lock) return { error: VIDEO_LOCKED[lock.reason].replace('{days}', D.settings.videoMinDays ?? 7), lock };
  });
  // "Report video" on someone's camera or screen in a call. Every report is kept for the moderators (Admin Panel →
  // Live Reports, and a heads-up to staff who are online). What happens by itself depends on D.settings.liveMode:
  //   auto  (default): two people (or one ReTidl moderator) turn it off at once and lock their video (1 day, 7, 30)
  //   mods: nothing by itself, the moderators decide        both: like auto, and the moderators are still asked
  //   D.liveReports = [{ id, at, userId, channelId, serverId, kind, reporters: [id], status, by, handledAt, days }]
  on('video:report', (d) => {
    const mine = voice.get(uid), theirs = voice.get(d.userId);
    if (!mine || !theirs || mine.channelId !== theirs.channelId || d.userId === uid) fail('They are not in your call.');
    if (safety.isStaff(d.userId)) return { ok: true };
    D.liveReports ||= [];
    let r = D.liveReports.find((x) => x.userId === d.userId && x.status === 'open' && Date.now() - x.at < 15 * 60e3);
    if (!r) {
      r = { id: store.id(), at: Date.now(), userId: d.userId, channelId: theirs.channelId, serverId: D.channels[theirs.channelId]?.serverId || null, kind: theirs.screen ? 'screen' : 'camera', reporters: [], status: 'open' };
      D.liveReports.push(r);
      if (D.liveReports.length > 500) D.liveReports.splice(0, D.liveReports.length - 500);
    }
    if (!r.reporters.includes(uid)) r.reporters.push(uid);
    store.save();
    safety.log(uid, 'video_report', 'user', d.userId, str(d.reason, 100), `${r.reporters.length} report(s)`);
    const mode = D.settings.liveMode || 'auto';
    if (mode !== 'mods' && (r.reporters.length >= 2 || safety.isStaff(uid))) {
      lockLive(r, null);
      tellLiveStaff();
      return { locked: true };
    }
    tellLiveStaff(r);
    return { ok: true, review: mode === 'mods' };
  });
  // Admin Panel → Force app update: Android builds older than this build number get the "Update ReTidl" screen (founder)
  on('admin:forceUpdate', (d) => {
    if (!safety.isFounder(uid)) fail("You don't have permission to do that.");
    if ('build' in d) {
      const b = Math.max(0, Math.min(1e7, parseInt(d.build, 10) || 0));
      if (b) D.settings.minAndroidBuild = b; else delete D.settings.minAndroidBuild;
      store.save();
      safety.log(uid, 'force_update', 'settings', '', '', b ? `build ${b}` : 'off');
    }
    // (only the APK from ${SITE_HOST}: Google Play's builds are left alone, e.g. before Play has the new build)
    if ('webBuild' in d) {
      const b = Math.max(0, Math.min(1e7, parseInt(d.webBuild, 10) || 0));
      if (b) D.settings.minDirectBuild = b; else delete D.settings.minDirectBuild;
      store.save();
      safety.log(uid, 'force_update', 'settings', '', '', b ? `website APK build ${b}` : 'website APK off');
    }
    return { build: D.settings.minAndroidBuild || 0, webBuild: D.settings.minDirectBuild || 0 };
  });
  // Admin Panel → Raid
  const raidMod = () => { if (!safety.can(uid, 'ban')) fail("You don't have permission to do that."); };
  // Christmas mode (public/js/xmas.js): for everyone, only the founder turns it on or off
  on('season:christmas', (d) => {
    if (!safety.isFounder(uid)) fail("You don't have permission to do that.");
    D.settings.christmas = !!d.on;
    store.save();
    io.emit('season', { christmas: D.settings.christmas });
    io.emit('app:updated', { version: liveVersion, season: true }); // (apps that know "season" ignore this; older ones show "Refresh")
    safety.log(uid, 'christmas', 'settings', '', '', D.settings.christmas ? 'on' : 'off');
    return { christmas: D.settings.christmas };
  });
  on('admin:raid:find', (d) => {
    raidMod();
    if (d.sameName) { const x = findByName(String(d.sameName)); if (!x) fail('User not found.'); d.sameAs = x.id; }
    return { users: raidFind(d).map(raidRow) };
  });
  on('admin:raid:ban', (d) => {
    raidMod();
    const ids = (Array.isArray(d.ids) ? d.ids : []).slice(0, 1000).map(String);
    if (!ids.length) fail('Pick the accounts to ban.');
    return raidBan(ids, uid, safety.realReason(d.reason, 300), Number(d.days) || 0);
  });
  // Admin Panel → Ad Links: how many people signed up from each ?ref=<tag> link of the website (staff only)
  on('admin:adrefs', () => {
    if (!safety.isStaff(uid)) fail("You don't have permission to do that.");
    const now = Date.now(), tags = {};
    for (const u of Object.values(D.users)) {
      if (!u.ref || u.dev || !/^[a-z0-9-]{1,40}$/.test(u.ref)) continue;
      const x = (tags[u.ref] ||= { tag: u.ref, d7: 0, d30: 0, all: 0, last: 0 });
      const ago = now - (u.createdAt || 0);
      x.all++; if (ago < 7 * 864e5) x.d7++; if (ago < 30 * 864e5) x.d30++;
      x.last = Math.max(x.last, u.createdAt || 0);
    }
    return { tags: Object.values(tags).sort((a, b) => b.d30 - a.d30 || b.all - a.all || a.tag.localeCompare(b.tag)) };
  });
  // Admin Panel → Live Reports
  const liveMod = () => { if (!safety.can(uid, 'mute')) fail("You don't have permission to do that."); };
  const liveRow = (r) => ({ ...r, user: rawProfile(r.userId), reporters: r.reporters.map(rawProfile).filter(Boolean), by: r.by ? rawProfile(r.by) : null, channel: D.channels[r.channelId] ? { id: r.channelId, name: D.channels[r.channelId].name, dm: isDMish(D.channels[r.channelId]) } : null, server: r.serverId && D.servers[r.serverId] ? { id: r.serverId, name: D.servers[r.serverId].name } : null, live: !!(voice.get(r.userId)?.channelId === r.channelId && (voice.get(r.userId).video || voice.get(r.userId).screen)) });
  on('admin:live', () => {
    liveMod();
    return {
      mode: D.settings.liveMode || 'auto',
      reports: (D.liveReports || []).slice(-150).reverse().map(liveRow),
      locked: Object.values(D.users).filter((u) => u.videoBan > Date.now() && !u.deleted).map((u) => ({ user: rawProfile(u.id), until: u.videoBan, strikes: u.videoStrikes || 0 })).sort((a, b) => a.until - b.until),
    };
  });
  on('admin:live:mode', (d) => {
    liveMod();
    if (!['auto', 'mods', 'both'].includes(d.mode)) fail('Choose a mode.');
    D.settings.liveMode = d.mode;
    store.save();
    safety.log(uid, 'live_mode', 'settings', '', '', d.mode);
  });
  on('admin:live:act', (d) => {
    liveMod();
    const r = (D.liveReports || []).find((x) => x.id === d.id);
    if (!r) fail('Report not found.');
    if (d.action === 'dismiss') safety.mayLift(uid, r.userId);
    if (d.action === 'dismiss') { r.status = 'dismissed'; r.by = uid; r.handledAt = Date.now(); store.save(); safety.log(uid, 'live_dismiss', 'user', r.userId); }
    else if (d.action === 'stop') { stopLive(r.userId); r.status = 'stopped'; r.by = uid; r.handledAt = Date.now(); store.save(); safety.log(uid, 'live_stop', 'user', r.userId); }
    else if (d.action === 'lock') { r.reason = safety.realReason(d.reason, 300); lockLive(r, uid, Math.max(1, Math.min(3650, Number(d.days) || 0)) || null); }
    else fail('Choose what to do.');
    tellLiveStaff();
    return { report: liveRow(r) };
  });
  on('admin:live:unlock', (d) => {
    liveMod();
    const t = D.users[d.userId];
    if (!t) fail('User not found.');
    safety.mayLift(uid, t.id);
    delete t.videoBan;
    delete t.videoBanBy;
    if (d.forgive) delete t.videoStrikes;
    store.save();
    io.to('user:' + t.id).emit('me', me(t.id));
    safety.log(uid, 'live_unlock', 'user', t.id, '', d.forgive ? 'strikes cleared' : '');
  });
  // Admin Panel: let an account use video before its time, or lock / unlock it
  on('admin:video', (d) => {
    if (!safety.can(uid, 'mute')) fail("You don't have permission to do that.");
    const t = D.users[d.userId];
    if (!t) fail('User not found.');
    safety.mayLift(uid, t.id);
    const reason = d.mode === 'lock' ? safety.realReason(d.reason) : str(d.reason, 500);
    if (d.mode === 'lock') {
      t.videoBan = Date.now() + Math.max(1, Math.min(36500, Number(d.days) || 7)) * 86400e3;
      t.videoBanBy = uid;
      safety.notify(t.id, 'video_lock', reason, { until: t.videoBan });
    } else {
      delete t.videoBan;
      delete t.videoBanBy;
      if (d.mode === 'allow') t.videoOk = true;
      else if (d.mode !== 'unlock') delete t.videoOk;
    }
    store.save();
    const v = voice.get(t.id);
    if (v && videoLock(t.id) && (v.video || v.screen)) { v.video = false; v.screen = false; v.screenAudio = false; broadcastVoice(t.id, v.channelId, stateOf(v)); }
    io.to('user:' + t.id).emit('me', me(t.id));
    safety.log(uid, 'video_' + (d.mode || 'default'), 'user', t.id, reason, d.mode === 'lock' ? `${Math.round((t.videoBan - Date.now()) / 86400e3)} day(s)` : '');
    return { lock: videoLock(t.id) };
  });

  on('ice:get', () => iceServers());

  // The phone app's errors (mobile/src/lib/errors.js), into the server log (pm2 logs), so a crash on someone's phone
  // can be found and fixed. At most 20 per connection.
  let errorsSent = 0;
  on('client:error', (d) => {
    if (++errorsSent > 20) return;
    console.warn('[client-error]', uid, D.users[uid]?.username, str(d.app, 40), str(d.where, 80), str(d.message, 500), '\n' + str(d.stack, 3000));
  });

  on('gifs:trending', (d) => klipy('trending', uid, '', Math.max(1, Math.min(50, Number(d.page) || 1))));
  on('gifs:search', (d) => {
    const q = str(d.q, 100);
    if (!q) return klipy('trending', uid, '', Math.max(1, Math.min(50, Number(d.page) || 1)));
    return klipy('search', uid, q, Math.max(1, Math.min(50, Number(d.page) || 1)));
  });

  on('rtc:signal', (d) => {
    const mine = voice.get(uid);
    const theirs = voice.get(d.to);
    const kind = d.data?.sdp?.type || (d.data?.candidate ? 'cand' : 'other');
    if (!mine) return rtcCount(kind, 'drop:sender-not-in-voice');
    if (apart(uid, d.to)) return rtcCount(kind, 'drop:blocked');
    if (!theirs) return rtcCount(kind, 'drop:receiver-not-in-voice');
    if (mine.channelId !== theirs.channelId) return rtcCount(kind, 'drop:different-channels');
    // their connection to us dropped a moment ago (an update, a network blip; their call itself goes on): keep what
    // was sent to them for 20 s and hand it over when they are back (voice:join resume), instead of losing it.
    // Lost offers were the main reason calls stayed on "RTC Bağlanıyor".
    if (!io.sockets.sockets.has(theirs.socketId)) {
      const q = (heldSignals.get(d.to) || []).filter((x) => Date.now() - x.at < 20e3);
      if (q.length < 200) q.push({ at: Date.now(), from: uid, data: stripIps(d.data) });
      heldSignals.set(d.to, q);
      return rtcCount(kind, 'held-until-back');
    }
    rtcCount(kind, 'sent');
    const data = stripIps(d.data);
    if (DEBUG_SIGNALS) debugSignal(uid, d.to, d.data, data);
    if (data) io.to(theirs.socketId).emit('rtc:signal', { from: uid, data });
  });

  // a stuck call connection, reported by the app (states and counts only; people as short anonymous ids)
  const rtcReports = (socket.data.rtcReports ||= { n: 0, at: Date.now() });
  on('rtc:quality', (d) => {
    const n = (x, max) => (typeof x === 'number' && isFinite(x) && x >= 0 ? Math.min(x, max) : null);
    const q = rtcQuality;
    const app = ['pc-app', 'phone-app', 'browser'].includes(d.app) ? d.app : '?';
    for (const p of Array.isArray(d.peers) ? d.peers.slice(0, 25) : []) {
      if (n(p.rtt, 10000) != null) q.rtt.push(p.rtt);
      if (n(p.buffer, 10000) != null) q.buffer.push(p.buffer);
      if (n(p.loss, 100) != null) q.loss.push(p.loss);
      if (n(p.concealed, 100) != null) q.concealed.push(p.concealed);
      const via = String(p.via || '?').replace(/[^\w-]/g, '').slice(0, 12);
      q.via[via] = (q.via[via] || 0) + 1;
    }
    const f = d.frozen || {};
    if (n(f.ms, 60000) != null) { (q.frozen[app] ||= []).push(f.ms); }
    q.people.push(n(d.people, 100) || 0);
  });

  on('rtc:report', (d) => {
    if (Date.now() - rtcReports.at > 60e3) { rtcReports.n = 0; rtcReports.at = Date.now(); }
    if (++rtcReports.n > 20) return; // (one person can't fill the log)
    const anon = (id) => crypto.createHash('sha256').update('rtc:' + id).digest('hex').slice(0, 6);
    const v = (x) => String(x ?? '-').replace(/[^\w-]/g, '').slice(0, 20);
    console.log(`[rtc] ${v(d.why)} ${anon(uid)}->${anon(d.to)} try=${v(d.tries)} init=${v(d.initiator)} conn=${v(d.conn)} ice=${v(d.ice)} gather=${v(d.gather)} sig=${v(d.signaling)} myRelay=${v(d.localRelay)} myOther=${v(d.localOther)} fromThem=${v(d.remote)} pending=${v(d.pending)} relayServers=${v(d.relayServers)} forceRelay=${v(d.forceRelay)} pair=${v(d.pair)} video=${v(d.video)} ${v(d.app)} voice=${voice.get(uid)?.channelId === voice.get(d.to)?.channelId ? 'same' : 'DIFFERENT'}`);
  });

  on('call:decline', (d) => declineCall(uid, d.channelId));

  on('call:ring', (d) => {
    const c = D.channels[d.channelId];
    const call = calls.get(d.channelId);
    if (!call || !canAccess(uid, c)) fail('No active call.');
    const room = roomMembers(c.id);
    const targets = d.userId ? [d.userId] : c.recipients;
    for (const r of targets) if (c.recipients.includes(r) && !room.includes(r) && !blockedEither(uid, r) && !chatMuted(r, c.id, 'calls')) call.ringing.add(r); // (never someone who blocked you)
    ringTimer(call);
    emitCall(c.id);
  });
});

// Anything no route above handled: a friendly 404 page (JSON for API calls). Must stay last.
app.use((req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'Not found.' });
  res.status(404).set('Cache-Control', 'no-store').type('html').send(clean.file(path.join(PUBLIC, '404.html')));
});

// ---------------------------------------------------------------- the official server
// On for ReTidl: everyone is put in the official server (retidl.tech/invite/retidl).
// Another invite can be named in accord.config.json → "autoJoinInvite" ("" turns it off): new accounts are
// put in that server when they are created (an ordinary membership: they can leave and are not put back; bans there
// are respected), and the accounts that already existed once, the first time the server starts with it.
const AUTO_JOIN = fileConfig.autoJoinInvite ?? 'retidl';
function autoJoin(uid, { announce = false } = {}) {
  const inv = AUTO_JOIN ? findInvite(AUTO_JOIN) : null;
  const s = inv && D.servers[inv.serverId];
  const u = D.users[uid];
  if (!s || !u || u.deleted || u.bot || s.members.includes(uid)) return false; // (bots are added by hand)
  const ban = R.ensure(s).bans[uid];
  if (ban && (!ban.until || ban.until > Date.now())) return false;
  s.members.push(uid);
  (s.joinedAt ||= {})[uid] = Date.now();
  if (announce) {
    emitServer(s, [uid]);
    const sys = sysChannel(s, 'join');
    if (sys) addMessage(sys.id, { authorId: uid, type: 'join' });
  }
  return true;
}
{
  const inv = AUTO_JOIN ? findInvite(AUTO_JOIN) : null;
  const s = inv && D.servers[inv.serverId];
  const done = (D.settings.autoJoined ||= {});
  if (s && !done[s.id]) {
    const added = Object.keys(D.users).filter((id) => autoJoin(id)).length; // (no join messages: that would be one per account)
    done[s.id] = Date.now();
    store.save();
    console.log(`[auto-join] added ${added} existing account(s) to "${s.name}"`);
  }
}

// ---------------------------------------------------------------- backups
const backups = require('./backup')({ store, dataDir: store.DIR, config: fileConfig.backup, projectDir: path.join(__dirname, '..') });
hooks.backupInfo = backups.info;

// ---------------------------------------------------------------- raids
// Many accounts made by one person or script (often days earlier, waiting) that all strike at once. They are found
// by what they share: a name, an email provider, when they were made, a network or device of one of them; and are
// banned together (with their networks, devices and email, and their messages deleted).
//   Admin Panel → Raid (staff who can ban), or on the server itself: a file data/.ops.json (scripts/raid.js)
const fold = (x) => String(x || '').toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');
function raidFind(f = {}) {
  const name = fold(f.name || ''), domain = String(f.domain || '').toLowerCase().replace(/^@/, '').trim();
  const from = Number(f.from) || 0, to = Number(f.to) || 0, hours = Number(f.hours) || 0;
  const like = f.sameAs && D.users[f.sameAs]?.seen;
  const shares = (u) => like && u.seen && ['nets', 'devs'].some((m) => Object.keys(like[m] || {}).some((k) => u.seen[m]?.[k]));
  if (!name && !domain && !from && !hours && !like) return [];
  return Object.values(D.users).filter((u) => {
    if (u.deleted || u.bot || safety.isStaff(u.id)) return false;
    if (name && !fold(`${u.displayName || ''} ${u.username}`).includes(name)) return false;
    if (domain && (u.email || '').split('@')[1] !== domain) return false;
    if (from && u.createdAt < from) return false;
    if (to && u.createdAt > to) return false;
    if (hours && Date.now() - u.createdAt > hours * 3600e3) return false;
    if (like && u.id !== f.sameAs && !shares(u)) return false;
    return true;
  }).slice(0, 1000);
}
function raidBan(ids, by, reason, days = 0) {
  const until = days ? Date.now() + days * 86400e3 : 8.64e15;
  let n = 0, msgs = 0;
  for (const id of ids) {
    const u = D.users[id];
    if (!u || u.deleted || safety.isStaff(id) || (u.bannedUntil > Date.now())) continue;
    ipBans.add(id, by, until, reason);
    msgs += safety.banUser(id, by, until, reason) || 0;
    n++;
  }
  safety.log(by, 'raid_ban', 'users', '', reason, `${n} account(s), ${msgs} message(s) deleted`);
  return { banned: n, messages: msgs };
}
const raidRow = (u) => ({ ...rawProfile(u.id), createdAt: u.createdAt, emailDomain: (u.email || '').split('@')[1] || null, banned: u.bannedUntil > Date.now(), messages: Object.values(D.messages).reduce((n, l) => n + (l || []).filter((m) => m.authorId === u.id).length, 0) });
// on the server itself (root): data/.ops.json = { "raidBan": { name, domain, from, to, hours, sameAs }, "reason": "…" } → data/.ops-result.json
{
  const OPS = path.join(store.DIR, '.ops.json');
  setInterval(() => {
    if (!fs.existsSync(OPS)) return;
    let job;
    try { job = JSON.parse(fs.readFileSync(OPS, 'utf8')); } catch (e) { job = null; }
    fs.rmSync(OPS, { force: true });
    if (!job) return;
    // { "builder": { "botId", "hosted" } }: set up a Bot Builder bot (done for its owner)
    if (job.builder) {
      let out;
      try { out = { at: Date.now(), ok: true, ...bots.builderSet(String(job.builder.botId), job.builder.hosted) }; } catch (e) { out = { at: Date.now(), error: e.message }; }
      console.log('[ops] builder', job.builder.botId, JSON.stringify(out));
      fs.writeFileSync(path.join(store.DIR, '.ops-result.json'), JSON.stringify(out, null, 1));
      return;
    }
    const found = raidFind(job.raidBan || job.find || {});
    const out = { at: Date.now(), found: found.length, users: found.map((u) => `@${u.username} (${u.displayName || ''})`) };
    if (job.raidBan) Object.assign(out, raidBan(found.map((u) => u.id), null, job.reason || 'Raid', job.days || 0));
    console.log('[ops]', job.raidBan ? 'raid ban' : 'find', JSON.stringify({ found: out.found, banned: out.banned, messages: out.messages }));
    fs.writeFileSync(path.join(store.DIR, '.ops-result.json'), JSON.stringify(out, null, 1));
  }, 1000).unref();
}

// ---------------------------------------------------------------- safe restart
// `npm run restart` leaves a note in the data folder. We tell everyone who is online (their app shows a small
// "updating" bar instead of the connection screen), save everything, and exit with a code that `npm start`
// (scripts/run.js) answers by starting us again. People stay logged in and reconnect by themselves in a second or two.
{
  const FLAG = path.join(store.DIR, '.restart');
  const RESTART = 75;
  fs.rmSync(FLAG, { force: true }); // (a request from before we started is already done)
  let going = false;
  setInterval(() => {
    if (going || !fs.existsSync(FLAG)) return;
    if (!process.env.UNTIDL_SUPERVISED) return; // started without `npm start`: nobody would start us again (restart.js explains)
    if (process.env.UNTIDL_HANDOFF) return; // (scripts/run.js restarts without a gap: it watches the request itself)
    going = true;
    fs.rmSync(FLAG, { force: true });
    console.log('[restart] asked to restart: telling clients, saving…');
    io.emit('server:restarting', {});
    clips.shutdown();
    saveVoice();
    setTimeout(() => { try { store.flush(); } finally { process.exit(RESTART); } }, 400); // (time for the notice to leave)
  }, 1000).unref();
}

// ---------------------------------------------------------------- restart without a gap (scripts/run.js)
// run.js starts the new server next to this one and moves everyone over:
//   'freeze'   everything is written down and this server stops writing and stops answering (the app holds what it
//              sends and sends it again to the new server); pages, pictures and files still load from here
//   'thaw'     the new server failed to start: this one goes on as before
//   'handoff'  the new server answers now: everyone is disconnected (their app reconnects, to the new one, without
//              reloading) and this server leaves a few seconds later, writing nothing more
if (process.env.UNTIDL_HANDOFF && process.send) {
  process.on('message', (m) => {
    if (m?.type === 'freeze' && !handingOver) {
      handingOver = true;
      console.log('[handoff] freezing: saving everything, then the new server starts');
      io.emit('server:moving', {});
      try { clips.shutdown(); } catch (e) { console.error('[handoff] clips', e.message); }
      saveVoice();
      store.freeze();
      process.send({ type: 'frozen' });
    } else if (m?.type === 'thaw' && handingOver) {
      console.log('[handoff] the new server did not start: going on here');
      store.thaw();
      handingOver = false;
      io.emit('server:stayed', {});
    } else if (m?.type === 'handoff') {
      console.log('[handoff] the new server has taken over: moving everyone, then leaving');
      // (the connections are cut, not ended with a goodbye: after a goodbye ('io server disconnect') Socket.IO never
      // reconnects by itself, and apps that were open stopped getting messages until they were reloaded. A cut line
      // reconnects at once, to the new server, in every app, old ones too)
      try { io.engine.close(); } catch (e) { console.error('[handoff] closing connections', e.message); io.disconnectSockets(true); }
      server.close();
      setTimeout(() => process.exit(0), 8000).unref();
    }
  });
}

// Who is in voice (and the calls going on) is kept over an update: the server writes it down just before it restarts
// and reads it back when it starts. Without this the new server began with nobody in voice, so for a moment
// everyone's app showed the channel empty (it emptied and filled again as people came back), and anyone slower than
// 15 seconds to come back had their sound connection closed by the others. People who don't come back within
// 90 seconds count as having left. Written down on a planned restart, on any stop (PM2, a memory restart: store.onExit)
// and every 10 seconds while someone is in voice (a crash or a kill), so a call goes on after any of them.
function saveVoice() {
  try {
    const list = [...voice].map(([uid, v]) => ({ uid, ...stateOf(v) }));
    const callList = [...calls.values()].map((c) => ({ channelId: c.channelId, startedBy: c.startedBy, startedAt: c.startedAt, participants: [...c.participants || []], messageId: c.messageId }));
    fs.writeFileSync(path.join(store.DIR, '.voice.json'), JSON.stringify({ at: Date.now(), voice: list, calls: callList }));
  } catch (e) { console.warn('[voice] could not save who is in voice:', e.message); }
}
(function restoreVoice() {
  const file = path.join(store.DIR, '.voice.json');
  let saved = null;
  try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return; }
  fs.rmSync(file, { force: true });
  if (!saved || Date.now() - saved.at > 120e3 || !saved.voice?.length) return; // (an old one: those calls are long over)
  for (const c of saved.calls || []) {
    if (!D.channels[c.channelId]) continue;
    calls.set(c.channelId, { channelId: c.channelId, startedBy: c.startedBy, startedAt: c.startedAt, participants: new Set(c.participants), ringing: new Set(), messageId: c.messageId });
  }
  for (const x of saved.voice || []) {
    if (!D.users[x.uid] || !D.channels[x.channelId]) continue;
    const v = { channelId: x.channelId, socketId: null, muted: !!x.muted, deafened: !!x.deafened, video: !!x.video, screen: !!x.screen, screenAudio: !!x.screenAudio, sa: !!x.sa, since: x.since || Date.now() };
    silenceIfMuted(x.uid, v);
    v.gone = setTimeout(() => { if (voice.get(x.uid) === v && !v.socketId) leaveVoice(x.uid); }, 90000);
    voice.set(x.uid, v);
  }
  // (a call whose people all failed to come back ends with them)
  for (const cid of calls.keys()) if (!roomMembers(cid).length) calls.delete(cid);
  if (voice.size) console.log(`[voice] ${voice.size} people still in voice after the restart`);
})();

store.onExit(saveVoice);
// (who is in voice, every 10 seconds while anyone is: a crash or a kill gives no time to write it down)
setInterval(() => { if (voice.size) saveVoice(); }, 10e3).unref();

server.listen(PORT, () => {
  const proto = process.env.SSL_KEY ? 'https' : 'http';
  console.log(`ReTidl server running at ${proto}://localhost:${PORT}`);
});
