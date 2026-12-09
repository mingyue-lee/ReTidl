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
//      - bots they made in UnTidl's Developer Portal: their own bots here (bots.js importBot), with their commands and
//        Bot Builder setup, but no token (they make a new one here). Brought again: updated unless changed here since
//      People who move later are matched then: their list has your link id, so it works from either side.
//
// accord.config.json (on the server only, never in git):  "untidl": { "clientId": "…", "clientSecret": "uts_…" }
// The app is made in UnTidl's Developer Portal by its founder (only those apps may ask for "migrate"), with the return
// address https://retidl.tech/auth/untidl/callback.
//   users[id].untidl = { link, username, at, import?: { at, state: 'running' | 'done' | 'failed', clips, clipsDone,
//                        friends, bots, error? }, bots?: { UnTidl bot link id: { src, state, avatar, banner } } }
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const UNTIDL = 'https://untidl.com';
const MAX_VIDEO = 300 * 1024 * 1024;
const MAX_IMAGE = 8 * 1024 * 1024;

module.exports = function untidlImport({ app, D, store, fail, newToken, safety, networkBlock, imageData, rels, setRel, follows, clips, socials, addProfile, syncProfile, config, siteUrl, emitTo, bots }) {
  const cfg = () => config()?.untidl || {};
  const ready = () => !!(cfg().clientId && cfg().clientSecret);
  const back = () => `${siteUrl()}/auth/untidl/callback`;
  const states = new Map(); // state -> { until, link } (link: pressed while logged in, from the popup or Settings)
  const pending = new Map(); // key -> { token, me, until }
  const choosing = new Map(); // uid -> { token, x: what UnTidl gave, until } (linked: waiting for "Select what switches over")
  const ALL = { profile: 'wear', clips: true, friends: true, following: true, blocked: true, stickers: true, unreads: true, art: true, irl: true, bots: true };
  /** a person from UnTidl's lists (a link id) as ReTidl knows them: their account if they moved, else "Unclaimed UnTidl
   *  profile" ('ut_' + link id, index.js unclaimedPub) until they connect */
  const who = (link) => { if (!/^[a-f0-9]{32}$/.test(String(link || ''))) return null; const o = linkedTo(link); return o ? o.id : 'ut_' + link; };
  /** someone connected: what waited for them as "unclaimed" (likes, comments, UnReads likes and reposts) becomes theirs */
  function claim(uid, link) {
    if (!/^[a-f0-9]{32}$/.test(String(link || ''))) return;
    const from = 'ut_' + link;
    let n = clips.claimUntidl(from, uid) || 0;
    for (const p of Object.values(D.unreads?.posts || {})) for (const k of ['likes', 'reposts']) {
      if (p[k]?.[from] !== undefined) { if (p.uid !== uid && p[k][uid] === undefined) p[k][uid] = p[k][from]; delete p[k][from]; n++; }
    }
    for (const p of Object.values(D.irl || {})) {
      if (p.likes?.[from] !== undefined) { if (p.uid !== uid && p.likes[uid] === undefined) p.likes[uid] = p.likes[from]; delete p.likes[from]; n++; }
      for (const m of p.comments || []) if (m.uid === from) { m.uid = uid; n++; }
    }
    if (n) { store.save(); console.log(`[untidl] ${uid}: ${n} likes, comments and reposts from before they moved are theirs now`); }
  }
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
      // (each sign-in with UnTidl brings what was chosen again: what is new there since comes over, nothing here is undone.
      // Accounts from before the choice window had everything)
      const w = u.untidl.what || (u.untidl.import ? ALL : null);
      if (w && u.untidl.import?.state !== 'running') run(u.id, token, null, w);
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
    on('untidl:link', async (d) => {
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
      claim(uid, p.me.link_id);
      return { ok: true, username: p.me.username, choose: await prepare(uid, p.token) };
    });
    // what there is to bring (the window opened again later, from Settings, Profiles)
    on('untidl:choices', () => {
      sweep(choosing);
      const c = choosing.get(uid);
      if (!c) fail('Your UnTidl sign-in has expired. Press “Continue with UnTidl” again.');
      return { choose: summary(uid, c.x) };
    });
    // "Select what switches over": go
    on('untidl:import', (d) => {
      sweep(choosing);
      const c = choosing.get(uid);
      if (!c) fail('Your UnTidl sign-in has expired. Press “Continue with UnTidl” again.');
      const w = d?.what || {};
      const what = { profile: ['wear', 'save'].includes(w.profile) ? w.profile : false, clips: !!w.clips, friends: !!w.friends, following: !!w.following, blocked: !!w.blocked, stickers: !!w.stickers, unreads: !!w.unreads, art: !!w.art, irl: !!w.irl, bots: !!w.bots };
      if (!Object.values(what).some(Boolean)) fail('Choose at least one thing to bring over.');
      choosing.delete(uid);
      D.users[uid].untidl.what = what;
      store.save();
      run(uid, c.token, c.x, what);
      return { ok: true };
    });
    on('untidl:status', () => ({ ready: ready(), choosing: (sweep(choosing), choosing.has(uid)), untidl: D.users[uid].untidl ? { username: D.users[uid].untidl.username, import: D.users[uid].untidl.import || null } : null }));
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

  /** linked: what UnTidl has, kept while they choose (30 minutes) */
  async function prepare(uid, token) {
    let x;
    try { x = await (await untidl('/api/oauth/export', token)).json(); } catch (e) {
      console.error('[untidl] export', e.message);
      fail("We couldn't reach UnTidl. Try again in a moment.");
    }
    sweep(choosing);
    choosing.set(uid, { token, x, until: Date.now() + 30 * 60e3 });
    return summary(uid, x);
  }
  /** what the "Select what switches over" window shows (counts of what is new; things brought before get their news anyway) */
  function summary(uid, x) {
    const u = D.users[uid], p = x.profile || {}, ids = u.untidl?.ids || {};
    const here = new Set(Object.values(D.users).filter((o) => o.untidl?.link && !o.deleted && o.id !== uid).map((o) => o.untidl.link));
    const moved = (list) => (list || []).filter((l) => here.has(l)).length;
    const fresh = (list, kind, done) => (list || []).filter((y) => !ids[kind + ':' + y.id] && !done?.includes(y.id)).length;
    return {
      profile: { name: p.display_name || x.user?.username || null, avatar: /^https:\/\//.test(p.avatar_url || '') ? p.avatar_url : null, more: Math.max(0, (x.profiles || []).length - 1) },
      profileDone: !!u.untidl?.profileDone,
      clips: fresh(x.clips, 'clip', u.untidl?.clipsDone),
      friends: moved(x.friends), friendsAll: (x.friends || []).length,
      following: moved(x.following), blocked: moved(x.blocked),
      stickers: (x.stickers || []).filter((y) => !u.untidl?.stickersDone?.includes(y.url)).length,
      unreads: fresh(x.unreads?.posts, 'read', u.untidl?.unreadsDone),
      art: (x.art || []).filter((y) => !u.untidl?.artDone?.includes(y.photo)).length,
      irl: fresh(x.irl, 'irl', u.untidl?.irlDone),
      bots: (x.bots || []).filter((b) => botTodo(u, b)).length,
    };
  }
  // bots: what UnTidl gave for each one is remembered (src), and what it was set to here (state)
  const srcOf = (b) => crypto.createHash('sha256').update(JSON.stringify(b)).digest('hex');
  /** 'new', 'update' or null (nothing new on UnTidl, deleted here, or changed here since: then it's left as it is) */
  function botTodo(u, b) {
    if (!b || !/^[A-Za-z0-9_-]{1,64}$/.test(String(b.id || ''))) return null;
    const mine = u.untidl?.ids?.['bot:' + b.id], rec = u.untidl?.bots?.[b.id];
    if (!mine) return 'new';
    if (!rec || rec.src === srcOf(b)) return null;
    const now = bots()?.stateNow(mine);
    return now && now === rec.state ? 'update' : null;
  }

  /** a song from UnTidl (a clip's or an IRL post's), the shape ReTidl keeps (its cover comes from Deezer through /musicart) */
  function songIn(m) {
    const id = Math.round(Number(m?.id));
    if (!m || !Number.isSafeInteger(id) || id <= 0) return null;
    const md5 = /\/musicart\/([a-f0-9]{32})\.jpg/.exec(String(m.icon || ''))?.[1];
    const num = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d);
    return { id, name: String(m.name || '?').slice(0, 80), artist: String(m.artist || '').slice(0, 60), icon: md5 ? `/musicart/${md5}.jpg` : null,
      start: Math.round(num(m.start, 0, 29, 0) * 10) / 10, volume: Math.round(num(m.volume, 0, 1, 0.8) * 100) / 100 };
  }
  /** one UnTidl profile as a ReTidl saved profile (its pictures copied here) */
  async function profileOf(p, token) {
    const s = {};
    if (p.display_name) s.displayName = String(p.display_name).slice(0, 32);
    if (p.pronouns) s.pronouns = String(p.pronouns).slice(0, 40);
    if (p.about) s.about = String(p.about).slice(0, 190);
    if (p.custom_status) { s.customStatus = String(p.custom_status).slice(0, 128); s.statusEmoji = String(p.status_emoji || '').slice(0, 64); }
    if (/^#[0-9a-f]{6}$/i.test(p.avatar_color || '')) s.avatarColor = p.avatar_color;
    if (/^#[0-9a-f]{6}$/i.test(p.banner_color || '')) s.bannerColor = p.banner_color;
    for (const k of ['games', 'movies', 'music']) if (Array.isArray(p[k]) && p[k].length) s[k] = p[k].slice(0, 20);
    if (p.socials && typeof p.socials === 'object') { try { s.socials = socials.clean(p.socials, fail); } catch { /* a social ReTidl doesn't take */ } }
    if (Array.isArray(p.theme_colors) && p.theme_colors.length === 2 && p.theme_colors.every((c) => /^#[0-9a-f]{6}$/i.test(c))) s.themeColors = [...p.theme_colors];
    if (p.tag_text) { s.tagText = String(p.tag_text).slice(0, 6); s.tagEmoji = String(p.tag_emoji || '').slice(0, 64); }
    // (a look that needs a tier or was bought is only shown while it is allowed here: index.js checks that where it shows)
    for (const [from, to] of [['name_style', 'nameStyle'], ['profile_effect', 'profileEffect']]) if (p[from] && JSON.stringify(p[from]).length < 2000) s[to] = JSON.parse(JSON.stringify(p[from]));
    if (typeof p.pride === 'boolean') s.pride = p.pride;
    // a frame: one of the built-in ones by name, or a picture (their own, or a shared one from UnTidl) as their own frame here
    const fc = p.frame_custom ? await image(p.frame_custom, token) : null;
    if (fc) { s.frame = 'custom'; s.frameCustom = fc; if (p.frame_fit && JSON.stringify(p.frame_fit).length < 500) s.frameFit = JSON.parse(JSON.stringify(p.frame_fit)); }
    else if (typeof p.frame === 'string' && /^[a-z0-9]{2,30}$/.test(p.frame)) s.frame = p.frame;
    const av = await image(p.avatar_url, token); if (av) s.avatar = av;
    const b = await image(p.banner_url, token); if (b) s.banner = b;
    return s;
  }

  /** a clip's (or post's) likes, comments and reposts, as ReTidl keeps them. People who haven't moved show as
   *  unclaimed until they do. UnTidl's comment ids are remembered (u.untidl.ids), so bringing it again adds only new ones */
  async function social(c, uid) {
    const ids = (D.users[uid].untidl.ids ||= {});
    const when = (t) => Math.min(Number(t) || Date.now(), Date.now());
    const likes = {};
    for (const l of c.liked_by || []) { const id = who(l.user); if (id && id !== uid && !likes[id]) likes[id] = when(l.at); }
    const reposts = {};
    for (const r of c.reposted_by || []) { const id = who(r.user); if (id && id !== uid && !reposts[id]) reposts[id] = { at: when(r.at), text: String(r.text || '').slice(0, 150) }; }
    const comments = [];
    for (const m of c.comments || []) {
      const userId = who(m.user);
      if (!userId) continue;
      const known = ids['cm:' + m.id];
      const id = known || store.id();
      if (!known) ids['cm:' + m.id] = id;
      const pic = !known && m.image ? await image(m.image, null) : null;
      const gif = m.gif && /^https:\/\//.test(m.gif.url || '') ? { url: m.gif.url, w: Number(m.gif.w) || 0, h: Number(m.gif.h) || 0 } : null;
      const text = String(m.text || '').slice(0, 500);
      if (!text && !pic && !gif && !known) continue;
      comments.push({ id, userId, text, at: when(m.at),
        ...(m.reply_to && ids['cm:' + m.reply_to] ? { replyTo: ids['cm:' + m.reply_to] } : {}), ...(gif ? { gif } : {}), ...(pic ? { image: pic } : {}),
        ...(m.liked_by?.length ? { likes: Object.fromEntries(m.liked_by.map(who).filter(Boolean).map((y) => [y, Date.now()])) } : {}),
        ...(m.pinned ? { pinned: true } : {}) });
    }
    return { likes, comments, reposts };
  }

  async function run(uid, token, x = null, what = ALL) {
    if (running.has(uid)) return;
    running.add(uid);
    const u = D.users[uid];
    const st = (u.untidl.import = { at: Date.now(), state: 'running', clips: 0, clipsDone: 0, friends: 0 });
    const ids = (u.untidl.ids ||= {}); // UnTidl id -> ReTidl id: "clip:", "cm:" (comments), "read:", "irl:", "ic:" (IRL comments)
    store.save();
    try {
      x ||= await (await untidl('/api/oauth/export', token)).json();
      claim(uid, u.untidl.link);
      // profiles: every one UnTidl has (its saved slots and the one worn there). The first time, the one worn there is
      // put on if they chose that, and what was worn here is kept in another slot (index.js addProfile). After that,
      // each is updated from its UnTidl slot, unless it was changed here (index.js syncProfile): nothing is lost
      if (what.profile) {
        const first = !u.untidl.profileDone;
        const list = (x.profiles?.length ? x.profiles : [{ ...(x.profile || {}), worn: true, slot: 0 }]).slice().sort((p, q) => !!q.worn - !!p.worn);
        const hashes = (u.untidl.profileHashes ||= {});
        for (const p of list) {
          const tag = Number.isInteger(p.slot) ? p.slot : 0;
          hashes[tag] = syncProfile(uid, await profileOf(p, token), { tag, was: hashes[tag] || null, wear: first && what.profile === 'wear' && !!p.worn });
        }
        u.untidl.profileDone ||= Date.now();
      }
      store.save();
      emitTo(uid);

      // friends, follows and blocks: only people who moved too (and, for friends, who didn't block either side)
      const here = new Map(Object.values(D.users).filter((o) => o.untidl?.link && !o.deleted && o.id !== uid).map((o) => [o.untidl.link, o.id]));
      for (const l of what.blocked ? x.blocked || [] : []) {
        const o = here.get(l);
        if (!o || rels(uid)[o] === 'blocked') continue;
        setRel(uid, o, 'blocked');
        if (rels(o)[uid] !== 'blocked') setRel(o, uid, null); // (as blocking does: no friendship or request left)
        follows.endBetween(uid, o);
      }
      for (const l of what.friends ? x.friends || [] : []) {
        const o = here.get(l);
        if (!o || rels(uid)[o] === 'blocked' || rels(o)[uid] === 'blocked' || rels(uid)[o] === 'friend') continue;
        setRel(uid, o, 'friend');
        setRel(o, uid, 'friend');
        st.friends++;
      }
      for (const l of what.following ? x.following || [] : []) {
        const o = here.get(l);
        if (o && rels(uid)[o] !== 'blocked' && rels(o)[uid] !== 'blocked') follows.follow(uid, o);
      }
      store.save();
      emitTo(uid);

      // clips, oldest first, each through ReTidl's own pipeline. One brought before gets only what is new on it
      // (likes, comments, reposts); clipsDone is from before the ids were remembered
      const list = what.clips ? x.clips || [] : [];
      for (const c of list) {
        try {
          const mine = ids['clip:' + c.id];
          if (mine && D.clips[mine]) { clips.mergeImported(mine, await social(c, uid)); continue; }
          if (mine || u.untidl.clipsDone?.includes(c.id)) continue; // (deleted here since, or brought before ids were kept)
          st.clips++;
          const extra = { caption: c.caption, createdAt: c.created_at, music: songIn(c.music), videoVolume: c.video_volume, ...(await social(c, uid)) };
          let id = null;
          if (c.photos?.length) {
            const photos = [];
            for (const ph of c.photos.slice(0, 20)) { const m = await image(ph, token); if (m) photos.push(m); }
            if (photos.length) id = clips.importClip({ uid, photos, ...extra });
          } else if (c.video) {
            const buf = await download(c.video, token, MAX_VIDEO);
            const tmp = path.join(os.tmpdir(), `untidl-${crypto.randomBytes(8).toString('hex')}`);
            await fs.promises.writeFile(tmp, buf);
            id = clips.importClip({ uid, file: tmp, ...extra });
          }
          if (id) ids['clip:' + c.id] = id;
          st.clipsDone++;
          store.save();
        } catch (e) { console.error('[untidl] clip', c.id, e.message); }
      }
      // stickers, UnReads and art: each one once (what is done is remembered, so trying again brings only the rest)
      if (what.stickers) for (const s of x.stickers || []) {
        const done = (u.untidl.stickersDone ||= []);
        if (done.includes(s.url) || (u.stickers || []).length >= 30) continue;
        const url = await image(s.url, token);
        if (!url) continue;
        u.stickers ||= [];
        let name = String(s.name || 'sticker').toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 29);
        if (name.length < 2) name = 'sticker';
        const base = name;
        for (let i = 2; u.stickers.some((e) => e.name === name); i++) name = base + '_' + i;
        u.stickers.push({ id: store.id(), name, url, by: uid, at: Math.min(Number(s.at) || Date.now(), Date.now()) });
        done.push(s.url);
        store.save();
      }
      if (what.unreads && x.unreads) {
        const R = (D.unreads ||= {});
        for (const k of ['p', 'posts', 'follow', 'act', 'seen', 'views']) R[k] ||= {};
        if (!R.p[uid]) R.p[uid] = { bio: String(x.unreads.bio || '').slice(0, 160), link: String(x.unreads.link || '').slice(0, 200), at: Math.min(Number(x.unreads.joined_at) || Date.now(), Date.now()) };
        const done = (u.untidl.unreadsDone ||= []);
        const ppl = (list) => Object.fromEntries((list || []).map(who).filter((id) => id && id !== uid).map((id) => [id, Date.now()]));
        for (const p of x.unreads.posts || []) {
          // (brought before: only the new likes and reposts are added)
          const had = R.posts[ids['read:' + p.id]];
          if (had) { for (const k of ['likes', 'reposts']) for (const [id, at] of Object.entries(ppl(k === 'likes' ? p.liked_by : p.reposted_by))) if (!had[k]?.[id]) (had[k] ||= {})[id] = at; continue; }
          if (ids['read:' + p.id] || done.includes(p.id)) continue;
          const images = [];
          for (const im of (p.images || []).slice(0, 4)) { const m = await image(im, token); if (m) images.push(m); }
          const id = store.id();
          ids['read:' + p.id] = id;
          R.posts[id] = { id, uid, text: String(p.text || '').slice(0, 500), images, tag: p.tag ? String(p.tag).slice(0, 40) : null, parent: null, root: null, quote: null,
            at: Math.min(Number(p.at) || Date.now(), Date.now()), likes: ppl(p.liked_by), reposts: ppl(p.reposted_by), imported: 'untidl' };
          done.push(p.id);
          store.save();
        }
      }
      if (what.art) {
        const A = (D.art ||= {});
        A.pieces ||= {};
        const done = (u.untidl.artDone ||= []);
        for (const a of x.art || []) {
          if (done.includes(a.photo)) continue;
          const photo = await image(a.photo, token);
          if (!photo) continue;
          const id = store.id();
          A.pieces[id] = { id, uid, photo, caption: String(a.caption || '').slice(0, 300), at: Math.min(Number(a.at) || Date.now(), Date.now()) };
          done.push(a.photo);
          store.save();
        }
      }
      // IRL posts: new ones with their photos, song, likes and comments; ones brought before get the new likes and comments
      if (what.irl) {
        const I = (D.irl ||= {});
        const when = (t) => Math.min(Number(t) || Date.now(), Date.now());
        for (const p of x.irl || []) {
          const likes = {};
          for (const l of p.liked_by || []) { const id = who(l.user); if (id && id !== uid && !likes[id]) likes[id] = when(l.at); }
          const comments = [];
          for (const m of p.comments || []) {
            const by = who(m.user), text = String(m.text || '').slice(0, 300);
            if (!by || !text) continue;
            const known = ids['ic:' + m.id];
            const id = known || store.id();
            if (!known) ids['ic:' + m.id] = id;
            comments.push({ id, uid: by, text, at: when(m.at) });
          }
          const had = I[ids['irl:' + p.id]];
          if (had) {
            for (const [k, v] of Object.entries(likes)) if (had.likes?.[k] === undefined) (had.likes ||= {})[k] = v;
            const have = new Set((had.comments || []).map((m) => m.id));
            had.comments = [...(had.comments || []), ...comments.filter((m) => !have.has(m.id))].sort((a, b) => a.at - b.at);
            continue;
          }
          if (ids['irl:' + p.id] || u.untidl.irlDone?.includes(p.id)) continue; // (deleted here since)
          const photos = [];
          for (const ph of (p.photos || []).slice(0, 10)) { const m = await image(ph, token); if (m) photos.push(m); }
          if (!photos.length) continue;
          const id = store.id();
          const song = songIn(p.music);
          I[id] = { id, uid, photos, title: String(p.title || '').slice(0, 80), caption: String(p.caption || '').slice(0, 300), ...(song ? { music: song } : {}),
            at: when(p.at), likes, comments, reports: {}, imported: 'untidl' };
          ids['irl:' + p.id] = id;
          (u.untidl.irlDone ||= []).push(p.id); // (which UnTidl IRL posts came over; ids has where each one is here)
          store.save();
        }
      }
      // bots they made on UnTidl (no tokens come over; a Bot Builder bot waits, paused, while they don't have Tide Pro)
      if (what.bots && bots()) {
        const recs = (u.untidl.bots ||= {});
        for (const b of x.bots || []) {
          try {
            const todo = botTodo(u, b);
            if (!todo) continue;
            const rec = recs[b.id] || {};
            const pic = async (k) => (todo === 'update' && rec[k] === (b[k + '_url'] || null) ? undefined : await image(b[k + '_url'], token));
            const r = bots().importBot(uid, b, ids['bot:' + b.id] || null, { avatar: await pic('avatar'), banner: await pic('banner') });
            if (!r) continue;
            ids['bot:' + b.id] = r.id;
            recs[b.id] = { src: srcOf(b), state: r.state, avatar: b.avatar_url || null, banner: b.banner_url || null };
            st.bots = (st.bots || 0) + 1;
            store.save();
          } catch (e) { console.error('[untidl] bot', b?.id, e.message); }
        }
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
