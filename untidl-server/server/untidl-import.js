// "Continue with UnTidl": moving from UnTidl (it shut down) to ReTidl. UnTidl's side is its "Log in with UnTidl" with
// the "migrate" scope: GET /api/oauth/export gives the profile, the clips (their files at /api/oauth/clip/...) and the
// friends, follows and blocks as "link ids" (one per person, the same each time; UnTidl's own ids are never given).
//
//   1. /auth/untidl            sends the person to untidl.com/connect, which asks them (in Turkish or English)
//   2. /auth/untidl/callback   the code comes back; trade it for an access token (with ReTidl's secret), ask who it is
//      - a ReTidl account already linked to that UnTidl account: logged in to it
//      - none yet: the person makes a ReTidl account (or logs in to theirs) the usual way, with every check sign-up has
//        (email, date of birth, captcha, terms). Nothing is made without them. The page keeps a one-time key
//        (localStorage 'retidl.untidl', 30 minutes) and, once they're logged in, the app sends it (untidl:link)
//   3. linked: the import runs in the background, one thing after another:
//      - profile: display name, about, pronouns, status, socials, games/movies/music, profile picture and banner,
//        only where the ReTidl account has none yet (nothing already there is replaced)
//      - clips: each video goes through ReTidl's own upload path (converted, then review unless trusted); photo clips too
//      - friends who moved too become friends here; follows and blocks of people who moved are kept
//      People who move later are matched then: their list has your link id, so it works from either side.
//
// accord.config.json (on the server only, never in git):  "untidl": { "clientId": "…", "clientSecret": "uts_…" }
// The app is made in UnTidl's Developer Portal by its founder (only those apps may ask for "migrate"), with the return
// address https://retidl.tech/auth/untidl/callback.
//   users[id].untidl = { link, username, at, import?: { at, state: 'running' | 'done' | 'failed', clips, clipsDone,
//                        friends, error? } }
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const UNTIDL = 'https://untidl.com';
const MAX_VIDEO = 300 * 1024 * 1024;
const MAX_IMAGE = 8 * 1024 * 1024;

module.exports = function untidlImport({ app, D, store, fail, newToken, safety, networkBlock, imageData, rels, setRel, follows, clips, socials, config, siteUrl, emitTo }) {
  const cfg = () => config()?.untidl || {};
  const ready = () => !!(cfg().clientId && cfg().clientSecret);
  const back = () => `${siteUrl()}/auth/untidl/callback`;
  const states = new Map(); // state -> { until, link } (link: pressed while logged in, from the popup or Settings)
  const pending = new Map(); // key -> { token, me, until }
  const sweep = (m) => { for (const [k, v] of m) if ((v.until ?? v) < Date.now()) m.delete(k); };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const linkedTo = (link) => Object.values(D.users).find((u) => u.untidl?.link === link && !u.deleted);

  async function untidl(pathname, token, opts = {}) {
    const r = await fetch(UNTIDL + pathname, { ...opts, headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(opts.headers || {}) }, signal: AbortSignal.timeout(opts.timeout || 30e3) });
    if (!r.ok) throw new Error(`UnTidl answered ${r.status} for ${pathname.split('?')[0]}`);
    return r;
  }

  /** a page that leaves something in the browser and goes on (the login token, or the key for later) */
  const hand = (res, js, title = 'ReTidl') => res.set('Cache-Control', 'no-store').type('html').send(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><body style="background:#12101c;color:#e9e6f5;font-family:system-ui;display:grid;place-items:center;min-height:100vh;margin:0"><p>…</p><script>${js}</script></body>`);
  const oops = (res, msg) => res.status(400).set('Cache-Control', 'no-store').type('html').send(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ReTidl</title><body style="background:#12101c;color:#e9e6f5;font-family:system-ui;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center;padding:16px"><div><h2>Continue with UnTidl</h2><p style="color:#a9a3c2">${esc(msg)}</p><p><a style="color:#b9a2fb" href="/app">ReTidl</a></p></div></body>`);

  // ---------------------------------------------------------------- 1
  app.get('/auth/untidl', (req, res) => {
    if (!ready()) return oops(res, 'Moving from UnTidl is not set up on this server yet.');
    sweep(states);
    const state = crypto.randomBytes(18).toString('hex');
    states.set(state, { until: Date.now() + 15 * 60e3, link: req.query.link === '1' });
    const q = new URLSearchParams({ client_id: cfg().clientId, redirect_uri: back(), scope: 'identify migrate', state });
    if (req.query.lang === 'tr' || req.query.lang === 'en') q.set('lang', req.query.lang);
    res.redirect(`${UNTIDL}/connect?${q}`);
  });

  // ---------------------------------------------------------------- 2
  app.get('/auth/untidl/callback', async (req, res) => {
    const state = String(req.query.state || '');
    const ok = states.get(state);
    states.delete(state);
    if (req.query.error) return res.redirect('/app');
    if (!ok || ok.until < Date.now() || !req.query.code) return oops(res, 'This link has expired. Try again.');
    let token, me;
    try {
      const r = await (await untidl('/api/oauth/token', null, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_id: cfg().clientId, client_secret: cfg().clientSecret, code: String(req.query.code), redirect_uri: back() }) })).json();
      token = r.access_token;
      me = r.user;
      if (!token || !me?.link_id) throw new Error('no token');
      if (!/\bmigrate\b/.test(r.scope || '')) throw new Error('UnTidl did not give the "migrate" scope (is the app made by its founder?)');
    } catch (e) {
      console.error('[untidl] callback', e.message);
      return oops(res, "We couldn't reach UnTidl. Try again in a moment.");
    }
    const u = linkedTo(me.link_id);
    if (u && !ok.link) {
      try { safety.loginBlock(u); networkBlock(req, u); } catch (e) { return oops(res, e.message); }
      safety.reactivate?.(u);
      const t = newToken(u.id, req);
      if (u.untidl.import?.state !== 'done' && u.untidl.import?.state !== 'running') run(u.id, token); // (an import that never finished: again)
      return hand(res, `try{localStorage.setItem('accord.token',${JSON.stringify(JSON.stringify(t)).replace(/</g, '\\u003c')})}catch(e){}location.replace('/app');`);
    }
    sweep(pending);
    const key = crypto.randomBytes(24).toString('hex');
    const until = Date.now() + 30 * 60e3;
    pending.set(key, { token, me, until });
    const info = { key, until, username: me.username, displayName: me.display_name, avatar: me.avatar_url };
    hand(res, `try{localStorage.setItem('retidl.untidl',${JSON.stringify(JSON.stringify(info)).replace(/</g, '\\u003c')})}catch(e){}location.replace('/app?untidl=1');`);
  });

  // ---------------------------------------------------------------- 3: the logged-in app sends the key
  function attach(socket, on, uid) {
    on('untidl:link', (d) => {
      sweep(pending);
      const p = pending.get(String(d?.key || ''));
      if (!p) fail('This UnTidl sign-in has expired. Press “Continue with UnTidl” again.');
      const u = D.users[uid];
      const other = linkedTo(p.me.link_id);
      if (other && other.id !== uid) fail('That UnTidl account is already linked to another ReTidl account.');
      if (u.untidl?.link && u.untidl.link !== p.me.link_id) fail('This ReTidl account is already linked to another UnTidl account.');
      pending.delete(String(d.key));
      u.untidl = { ...(u.untidl || {}), link: p.me.link_id, username: p.me.username, at: Date.now() }; // (clips already brought over are kept, not brought twice)
      store.save();
      run(uid, p.token);
      return { ok: true, username: p.me.username };
    });
    on('untidl:status', () => ({ ready: ready(), untidl: D.users[uid].untidl ? { username: D.users[uid].untidl.username, import: D.users[uid].untidl.import || null } : null }));
  }

  // ---------------------------------------------------------------- the import
  const running = new Set();
  async function download(url, token, max) {
    const r = await untidl(url.replace(UNTIDL, ''), token, { timeout: 10 * 60e3 });
    const len = Number(r.headers.get('content-length') || 0);
    if (len > max) throw new Error('too big');
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > max) throw new Error('too big');
    return buf;
  }
  /** an image from UnTidl, saved to ReTidl's /media like an upload (null when it can't be) */
  async function image(url, token) {
    if (!url) return null;
    try {
      const r = url.startsWith(UNTIDL + '/api/') ? await download(url, token, MAX_IMAGE) : Buffer.from(await (await fetch(url, { signal: AbortSignal.timeout(60e3) })).arrayBuffer());
      if (r.length > MAX_IMAGE) return null;
      const kind = r[0] === 0x89 ? 'png' : r[0] === 0xff ? 'jpeg' : r.toString('latin1', 0, 3) === 'GIF' ? 'gif' : 'webp';
      return imageData(`data:image/${kind};base64,${r.toString('base64')}`, MAX_IMAGE, null);
    } catch { return null; }
  }

  async function run(uid, token) {
    if (running.has(uid)) return;
    running.add(uid);
    const u = D.users[uid];
    const st = (u.untidl.import = { at: Date.now(), state: 'running', clips: 0, clipsDone: 0, friends: 0 });
    store.save();
    try {
      const x = await (await untidl('/api/oauth/export', token)).json();
      const p = x.profile || {};
      // profile: only what is empty here
      if (!u.displayName && p.display_name) u.displayName = String(p.display_name).slice(0, 32);
      if (!u.about && p.about) u.about = String(p.about).slice(0, 190);
      if (!u.pronouns && p.pronouns) u.pronouns = String(p.pronouns).slice(0, 40);
      if (!u.customStatus && p.custom_status) { u.customStatus = String(p.custom_status).slice(0, 128); u.statusEmoji = String(p.status_emoji || '').slice(0, 64); }
      for (const k of ['games', 'movies', 'music']) if (!(u[k] || []).length && Array.isArray(p[k]) && p[k].length) u[k] = p[k].slice(0, 20);
      if (p.socials && typeof p.socials === 'object') {
        try { const s = socials.clean(p.socials, fail); u.socials = { ...s, ...(u.socials || {}) }; } catch { /* a social ReTidl doesn't take */ }
      }
      if (!u.avatar) { const a = await image(p.avatar_url, token); if (a) u.avatar = a; }
      if (!u.banner) { const b = await image(p.banner_url, token); if (b) u.banner = b; }
      store.save();
      emitTo(uid);

      // friends, follows and blocks: only people who moved too (and, for friends, who didn't block either side)
      const here = new Map(Object.values(D.users).filter((o) => o.untidl?.link && !o.deleted && o.id !== uid).map((o) => [o.untidl.link, o.id]));
      for (const l of x.blocked || []) {
        const o = here.get(l);
        if (!o || rels(uid)[o] === 'blocked') continue;
        setRel(uid, o, 'blocked');
        if (rels(o)[uid] !== 'blocked') setRel(o, uid, null); // (as blocking does: no friendship or request left)
        follows.endBetween(uid, o);
      }
      for (const l of x.friends || []) {
        const o = here.get(l);
        if (!o || rels(uid)[o] === 'blocked' || rels(o)[uid] === 'blocked' || rels(uid)[o] === 'friend') continue;
        setRel(uid, o, 'friend');
        setRel(o, uid, 'friend');
        st.friends++;
      }
      for (const l of x.following || []) {
        const o = here.get(l);
        if (o && rels(uid)[o] !== 'blocked' && rels(o)[uid] !== 'blocked') follows.follow(uid, o);
      }
      store.save();
      emitTo(uid);

      // clips, oldest first, each through ReTidl's own pipeline
      const list = (x.clips || []).filter((c) => !u.untidl.clipsDone?.includes(c.id));
      st.clips = list.length;
      for (const c of list) {
        try {
          if (c.photos?.length) {
            const photos = [];
            for (const ph of c.photos.slice(0, 20)) { const m = await image(ph, token); if (m) photos.push(m); }
            if (photos.length) clips.importClip({ uid, photos, caption: c.caption, createdAt: c.created_at });
          } else if (c.video) {
            const buf = await download(c.video, token, MAX_VIDEO);
            const tmp = path.join(os.tmpdir(), `untidl-${crypto.randomBytes(8).toString('hex')}`);
            await fs.promises.writeFile(tmp, buf);
            clips.importClip({ uid, file: tmp, caption: c.caption, createdAt: c.created_at });
          }
          (u.untidl.clipsDone ||= []).push(c.id);
          st.clipsDone++;
          store.save();
        } catch (e) { console.error('[untidl] clip', c.id, e.message); }
      }
      st.state = 'done';
      st.doneAt = Date.now();
    } catch (e) {
      console.error('[untidl] import', uid, e.message);
      st.state = 'failed';
      st.error = "We couldn't bring everything over from UnTidl. Press “Continue with UnTidl” again to try the rest.";
    } finally {
      running.delete(uid);
      store.save();
      emitTo(uid, { untidlImport: st });
    }
  }

  return { attach, ready };
};
