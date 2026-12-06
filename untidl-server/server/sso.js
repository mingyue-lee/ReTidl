// "Log in with UnTidl" (an OAuth-style login), for UnReads and for anyone's app made in the Developer Portal.
//   1. The app sends people to untidl.com/connect?client_id=<id>&redirect_uri=<its address>&state=<anything>
//      (UnReads: ?client=unreads&redirect=…, the first form)
//   2. That page shows the UnTidl accounts logged in on this browser (or asks to log in first), what the app gets, and
//      sends the chosen account's token here (POST /api/sso/grant): a one-time code (2 minutes), back to the app as
//      <redirect_uri>?code=<code>&state=<state> (UnReads: ?sso=<code>)
//   3. UnReads trades it for a login of its own (POST /api/sso/exchange). Another app's server trades it, with its
//      secret, for an access token (POST /api/oauth/token) that can only read who the person is (GET /api/oauth/me):
//      the untidl.com login itself never leaves untidl.com.
//   D.oauthApps   = { id: { id, ownerId, name, redirects: [url], secretHash, createdAt, verified? } }   (Developer Portal)
//   D.oauthTokens = { sha256(token): { uid, app, at } }   the access tokens given to apps
const { SITE_URL, SITE_HOST } = require('./site'); // (the configured domain: server/site.js)
const crypto = require('crypto');

const FIRST_PARTY = {
  unreads: { id: 'unreads', name: 'UnReads', hosts: [`unreads.${SITE_HOST}`, 'localhost', '127.0.0.1'], verified: true, session: true },
};
const TTL = 120e3;
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const LOGO = (size, color = 'currentColor') => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path fill="${color}" fill-rule="evenodd" d="M5 3.5h14a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-6.2L8 22v-3.5H5a3 3 0 0 1-3-3v-9a3 3 0 0 1 3-3zM7.3 11a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0-3.4 0zm6 0a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0-3.4 0zM8.5 14.2c1 .9 2.2 1.3 3.5 1.3s2.5-.4 3.5-1.3l-.9-1c-.7.6-1.6.9-2.6.9s-1.9-.3-2.6-.9z"/></svg>`;
const UR_LOGO = (size) => `<svg viewBox="0 0 48 48" width="${size}" height="${size}" aria-hidden="true"><path d="M24 4C12.4 4 4 12.2 4 23.4c0 6 2.5 11 6.6 14.4L9 44l7.4-3.4c2.4.8 4.9 1.2 7.6 1.2 11.6 0 20-8.2 20-19.4S35.6 4 24 4Z" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linejoin="round"/><path d="M15.5 17v8.2c0 3.6 2.4 5.8 5.6 5.8s5.6-2.2 5.6-5.8V17M31.5 31V22.5c0-3 1.7-4.9 4.6-4.9" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"/></svg>`;

module.exports = function sso({ app, D, store, route, fail, newToken, safety, networkBlock, pub }) {
  D.oauthApps ||= {};
  D.oauthTokens ||= {};
  const codes = new Map(); // code -> { uid, client, redirect, until }

  /** the app asking, and whether this address may get the code */
  function clientOf(id) {
    if (FIRST_PARTY[id]) return FIRST_PARTY[id];
    const a = D.oauthApps[id];
    return a && D.users[a.ownerId] && !D.users[a.ownerId].deleted ? { ...a, owner: D.users[a.ownerId] } : null;
  }
  function okRedirect(c, redirect) {
    let u;
    try { u = new URL(String(redirect || '')); } catch { return null; }
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    if (u.protocol !== 'https:' && !local) return null;
    if (c.hosts) return c.hosts.includes(u.hostname) ? u : null; // (first party: by address)
    // (anyone's app: exactly one of the addresses it gave, without what comes after ? or #)
    const bare = u.origin + u.pathname;
    return (c.redirects || []).some((r) => r === bare || r === u.href) ? u : null;
  }

  // ---------------------------------------------------------------- 2: the account chosen (its token proves the login)
  app.post('/api/sso/grant', route(async (req) => {
    const id = String(req.body.client || req.body.client_id || '');
    const c = clientOf(id);
    const back = c && okRedirect(c, req.body.redirect || req.body.redirect_uri);
    if (!back) fail('This site cannot ask to log in with UnTidl.');
    const uid = D.tokens[String(req.body.token || '')];
    const u = uid && D.users[uid];
    if (!u || u.deleted || u.bot) fail('Log in to UnTidl first.');
    safety.loginBlock(u);
    const code = crypto.randomBytes(24).toString('hex');
    codes.set(code, { uid, client: id, redirect: back.origin + back.pathname, until: Date.now() + TTL });
    for (const [k, x] of codes) if (x.until < Date.now()) codes.delete(k);
    if (c.session) back.searchParams.set('sso', code);
    else {
      back.searchParams.set('code', code);
      if (req.body.state) back.searchParams.set('state', String(req.body.state).slice(0, 300));
      (D.oauthApps[id].uses ||= 0);
      D.oauthApps[id].uses++;
    }
    return { redirect: back.href };
  }));
  const take = (code, client) => {
    const x = codes.get(String(code || ''));
    codes.delete(String(code || ''));
    if (!x || x.until < Date.now() || (client && x.client !== client)) fail('This link has expired. Try again.');
    const u = D.users[x.uid];
    if (!u || u.deleted) fail('This account is gone.');
    return { x, u };
  };

  // ---------------------------------------------------------------- 3a: UnReads, a login of its own
  app.post('/api/sso/exchange', route(async (req) => {
    const { x, u } = take(req.body.code);
    if (!FIRST_PARTY[x.client]?.session) fail('This link has expired. Try again.');
    safety.loginBlock(u);
    networkBlock(req, u);
    const reactivated = safety.reactivate(u);
    const token = newToken(u.id, req);
    store.save();
    return { token, reactivated };
  }));

  // ---------------------------------------------------------------- 3b: anyone's app: an access token that only reads who
  const userOut = (u) => {
    const p = pub(u.id) || {};
    return { id: u.id, username: u.username, display_name: u.displayName || u.username, avatar_url: p.avatar ? (p.avatar.startsWith('http') ? p.avatar : SITE_URL + p.avatar) : null, verified: !!(p.badges || []).includes('verified') };
  };
  app.post('/api/oauth/token', route(async (req) => {
    const id = String(req.body.client_id || '');
    const a = D.oauthApps[id];
    if (!a || !req.body.client_secret || sha(req.body.client_secret) !== a.secretHash) fail('The app id or its secret is wrong.');
    const { x, u } = take(req.body.code, id);
    if (req.body.redirect_uri && String(req.body.redirect_uri).split(/[?#]/)[0] !== x.redirect) fail('redirect_uri is not the one the code was given for.');
    const token = 'utk_' + crypto.randomBytes(30).toString('base64url');
    D.oauthTokens[sha(token)] = { uid: u.id, app: id, at: Date.now() };
    store.save();
    return { access_token: token, token_type: 'Bearer', scope: 'identify', user: userOut(u) };
  }));
  app.get('/api/oauth/me', (req, res) => {
    const t = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const g = t && D.oauthTokens[sha(t)];
    const u = g && D.users[g.uid];
    if (!g || !u || u.deleted || !D.oauthApps[g.app]) return res.status(401).json({ error: 'invalid_token' });
    res.json(userOut(u));
  });

  // ---------------------------------------------------------------- the Developer Portal: your apps
  const mine = (uid, id) => { const a = D.oauthApps[id]; if (!a || a.ownerId !== uid) fail('App not found.'); return a; };
  const cleanRedirects = (list) => {
    const out = [];
    for (const r of [].concat(list || []).map((x) => String(x).trim()).filter(Boolean).slice(0, 10)) {
      let u;
      try { u = new URL(r); } catch { fail(`"${r.slice(0, 60)}" is not an address.`); }
      if (u.protocol !== 'https:' && u.hostname !== 'localhost' && u.hostname !== '127.0.0.1') fail('Return addresses must start with https:// (http:// only for localhost).');
      out.push(u.origin + u.pathname);
    }
    return [...new Set(out)];
  };
  const view = (a) => ({ id: a.id, name: a.name, redirects: a.redirects, createdAt: a.createdAt, uses: a.uses || 0, users: new Set(Object.values(D.oauthTokens).filter((x) => x.app === a.id).map((x) => x.uid)).size });
  function attach(socket, on, uid) {
    on('oauth:list', () => ({ apps: Object.values(D.oauthApps).filter((a) => a.ownerId === uid).sort((a, b) => b.createdAt - a.createdAt).map(view) }));
    on('oauth:create', (d) => {
      if (Object.values(D.oauthApps).filter((a) => a.ownerId === uid).length >= 10) fail('You can make up to 10 apps.');
      const name = String(d.name || '').trim().slice(0, 40);
      if (name.length < 2) fail('Give your app a name.');
      if (/untidl|unreads/i.test(name) && !safety.isStaff(uid)) fail('That name belongs to UnTidl. Pick another.');
      const id = crypto.randomBytes(9).toString('hex');
      const secret = 'uts_' + crypto.randomBytes(30).toString('base64url');
      D.oauthApps[id] = { id, ownerId: uid, name, redirects: cleanRedirects(d.redirects), secretHash: sha(secret), createdAt: Date.now() };
      store.save();
      return { app: view(D.oauthApps[id]), secret };
    });
    on('oauth:update', (d) => {
      const a = mine(uid, d.id);
      if ('name' in d) { const n = String(d.name || '').trim().slice(0, 40); if (n.length >= 2) a.name = n; }
      if ('redirects' in d) a.redirects = cleanRedirects(d.redirects);
      store.save();
      return { app: view(a) };
    });
    on('oauth:secret', (d) => {
      const a = mine(uid, d.id);
      const secret = 'uts_' + crypto.randomBytes(30).toString('base64url');
      a.secretHash = sha(secret);
      store.save();
      return { secret };
    });
    on('oauth:delete', (d) => {
      mine(uid, d.id);
      delete D.oauthApps[d.id];
      for (const [k, x] of Object.entries(D.oauthTokens)) if (x.app === d.id) delete D.oauthTokens[k];
      store.save();
      return { ok: true };
    });
  }

  // ---------------------------------------------------------------- 1 and 2: the page that asks
  app.get('/connect', (req, res) => {
    const id = String(req.query.client || req.query.client_id || '');
    const c = clientOf(id);
    const redirect = req.query.redirect || req.query.redirect_uri;
    if (!c || !okRedirect(c, redirect)) return res.status(400).type('html').send(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>UnTidl</title><body style="font-family:system-ui;background:#0c0a14;color:#dbd6e3;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center"><div><h2>Bu uygulama UnTidl ile giriş isteyemez</h2><p style="color:#9ca191">This app can't ask to log in with UnTidl: it isn't registered, or its return address is not one it registered.</p></div></body>`);
    const name = esc(c.name);
    const first = !!FIRST_PARTY[id];
    const appIcon = first ? `<div class="ap ap-ur">${UR_LOGO(38)}</div>` : `<div class="ap ap-x" style="--h:${parseInt(sha(id).slice(0, 2), 16) * 1.4}">${esc(c.name.slice(0, 1).toUpperCase())}</div>`;
    const host = (() => { try { return new URL(String(redirect)).host; } catch { return ''; } })();
    // (the same look as UnTidl's own login page: its stylesheet, its card, its saved-account rows, in the person's theme)
    res.set('Cache-Control', 'no-store').set('Content-Security-Policy', "frame-ancestors 'none'").type('html').send(`<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${name} · UnTidl ile devam et</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/fonts/Inter-Variable.ttf" as="font" type="font/ttf" crossorigin>
<link rel="stylesheet" href="/css/app.css">
<script>try{var v=JSON.parse(localStorage.getItem('accord.themeCache')||'null');if(v)for(var k in v)document.documentElement.style.setProperty(k,v[k]);}catch(e){}</script>
<style>
html,body{height:100%;margin:0}
.cn-pair{display:flex;align-items:center;justify-content:center;gap:12px;margin:2px 0 14px}
.cn-ic{width:56px;height:56px;border-radius:16px;display:grid;place-items:center}
.cn-ut{object-fit:cover;background:none}.cn-ur{background:#000;color:#fff}
.cn-x{background:hsl(var(--h) 55% 45%);color:#fff;font-weight:800;font-size:24px}
.cn-dots{display:flex;gap:4px}.cn-dots i{width:5px;height:5px;border-radius:50%;background:var(--muted);opacity:.6}
.cn-tag{display:inline-block;font-size:12px;font-weight:700;padding:2px 8px;border-radius:4px;background:var(--bg-2);color:var(--muted)}
.cn-tag.ok{color:var(--green)}
.auth-acc{cursor:pointer}.auth-acc .av{width:32px;height:32px;border-radius:50%;object-fit:cover;flex:none;display:grid;place-items:center;color:#fff;font-weight:700;font-size:14px}
.auth-acc > span:not(.av){flex:1;display:flex;flex-direction:column;line-height:1.2;min-width:0}
.auth-acc > span b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cn-perms{margin:4px 0 2px;padding:10px 12px;border-radius:8px;background:var(--bg-2);font-size:14px;color:var(--text)}
.cn-perm{display:flex;gap:8px;padding:4px 0}.cn-perm b{width:16px;flex:none;text-align:center}.cn-yes b{color:var(--green)}.cn-no{color:var(--muted)}.cn-no b{color:var(--red)}
.cn-err{color:var(--red);font-size:14px;min-height:18px;margin-top:8px;text-align:center}
.cn-foot{margin-top:14px;font-size:12px;color:var(--faint);text-align:center;line-height:1.5}.cn-foot a{color:var(--link)}
.cn-links{display:flex;justify-content:space-between}
</style></head><body>
<div class="auth"><div class="auth-bg"></div>
  <div class="auth-card">
    <div class="auth-logo"><span style="color:var(--brand);display:flex">${LOGO(40)}</span><span>UnTidl</span></div>
    <div class="cn-pair"><img class="cn-ic cn-ut" src="/logo-512.png" alt="UnTidl"><div class="cn-dots"><i></i><i></i><i></i></div>${first ? `<div class="cn-ic cn-ur">${UR_LOGO(32)}</div>` : `<div class="cn-ic cn-x" style="--h:${parseInt(sha(id).slice(0, 2), 16) * 1.4}">${esc(c.name.slice(0, 1).toUpperCase())}</div>`}</div>
    <h1>${name} UnTidl hesabını kullanmak istiyor</h1>
    <p class="auth-sub">${first ? `<span class="cn-tag ok">✓ UnTidl'ın uygulaması</span>` : `<span class="cn-tag">Geliştirici: @${esc(c.owner.username)}</span>`}${host ? ` <span class="cn-tag">${esc(host)}</span>` : ''}</p>
    <div class="auth-accounts" id="accs-wrap"><div class="field-label">Hangi hesapla devam edilsin?</div><div id="accs"></div></div>
    <div class="field-label">${name} şunları alır</div>
    <div class="cn-perms">
      <div class="cn-perm cn-yes"><b>✓</b><span>Adın, kullanıcı adın ve profil resmin</span></div>
      ${first ? `<div class="cn-perm cn-yes"><b>✓</b><span>${name}'te senin adına giriş yapmak</span></div>` : ''}
      <div class="cn-perm cn-no"><b>✕</b><span>Şifren, e-postan, mesajların ve sunucuların görülemez</span></div>
    </div>
    <div class="cn-err" id="err"></div>
    <div class="auth-switch cn-links"><a href="#" id="other">Başka bir hesap kullan</a><a href="#" id="cancel">Vazgeç</a></div>
    <div class="cn-foot">Devam edince ${name} bu bilgileri UnTidl'ın <a href="/terms" target="_blank">Koşulları</a> ve <a href="/privacy" target="_blank">Gizlilik Politikası</a>'na göre alır.</div>
  </div>
</div>
<script>
(function () {
  var q = new URLSearchParams(location.search);
  var client = q.get('client') || q.get('client_id'), redirect = q.get('redirect') || q.get('redirect_uri'), state = q.get('state') || '';
  var get = function (k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var cur = get('accord.token', null), list = (get('accord.accounts', []) || []).filter(function (a) { return a && a.token; });
  if (cur && !list.some(function (a) { return a.token === cur; })) list.unshift({ token: cur, username: '', displayName: 'UnTidl' });
  list.sort(function (a, b) { return (b.token === cur) - (a.token === cur); });
  var back = function () { var u; try { u = new URL(redirect); u.searchParams.set('error', 'access_denied'); if (state) u.searchParams.set('state', state); return u.href; } catch (e) { return '/'; } };
  document.getElementById('cancel').onclick = function (e) { e.preventDefault(); location.href = back(); };
  var login = '/app?next=' + encodeURIComponent(location.pathname + location.search);
  document.getElementById('other').onclick = function (e) { e.preventDefault(); localStorage.setItem('accord.token', 'null'); location.href = login; };
  var err = document.getElementById('err'), box = document.getElementById('accs');
  if (!list.length) {
    document.getElementById('accs-wrap').innerHTML = '<p class="auth-sub">Bu tarayıcıda UnTidl’a giriş yapılmamış. Önce giriş yap, sonra buraya geri gelirsin.</p><a class="btn btn-brand btn-block auth-submit" href="' + login + '">UnTidl’a giriş yap</a>';
    document.getElementById('other').style.visibility = 'hidden';
    return;
  }
  box.innerHTML = list.slice(0, 5).map(function (a, i) {
    var src = a.avatar ? (a.avatar.indexOf('/') === 0 || a.avatar.indexOf('http') === 0 ? a.avatar : '/media/' + a.avatar) : '';
    var pic = src ? '<img class="av" src="' + esc(src) + '" alt="">' : '<span class="av" style="background:' + esc(a.avatarColor || '#5865f2') + '">' + esc((a.displayName || a.username || '?').slice(0, 1).toUpperCase()) + '</span>';
    return '<div class="auth-acc" data-i="' + i + '">' + pic + '<span><b>' + esc(a.displayName || a.username) + '</b><small>' + (a.username ? esc(a.username) : '') + (a.token === cur ? ' · şu an açık' : '') + '</small></span><button type="button" class="btn btn-brand btn-sm">Devam</button></div>';
  }).join('');
  box.onclick = function (e) {
    var row = e.target.closest('[data-i]'); if (!row) return;
    var a = list[+row.dataset.i], b = row.querySelector('button');
    b.disabled = true; b.textContent = '…'; err.textContent = '';
    fetch('/api/sso/grant', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: a.token, client: client, redirect: redirect, state: state }) })
      .then(function (r) { return r.json(); })
      .then(function (r) { if (r.redirect) location.href = r.redirect; else { b.disabled = false; b.textContent = 'Devam'; err.textContent = r.error || 'Olmadı, tekrar dene.'; } })
      .catch(function () { b.disabled = false; b.textContent = 'Devam'; err.textContent = 'UnTidl’a ulaşılamadı.'; });
  };
})();
</script></body></html>`);
  });

  return { attach };
};
