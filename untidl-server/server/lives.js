// Lives (TikTok style): someone goes live with their camera and mic, anyone 13+ watches, chats, taps hearts, sends
// wave gifts (Dalga) with animations, asks to join (the host lets up to 3 guests in with their own camera), and plays
// songs for everyone (paid with Dalga). A Lives section in Clips, lives popping up in the feed, share links
// (untidl.com/live/<id>) and a notification to your friends when you go live.
//
// The video goes through Cloudflare Realtime (an SFU: the host sends once, Cloudflare sends it on to every viewer).
// Its keys stay here: the app asks this server for every step (sfu ops below), and only a live's own host and guests
// can send, and anyone pulls only the tracks of the live they are watching.
//   accord.config.json → realtime: { appId, appToken }   (Cloudflare dashboard → Realtime → SFU → Create application)
//
// Rules (decided 2026-10-31): going live needs 50 followers (200 until 2026-11-21) and a 13+ account; gifts reach the host only when they
// said they are 13 or over when going live (and take tips: dalga.mayReceive), and ReTidl keeps 20% (dalga.js CUT).
// Songs cost SONG_PRICE Dalga; with gifts on, the host gets their share of that too. Lives live in memory only: a
// server restart ends them.
const GIFTS = [ // (Dalga; c: the colour of its wave and card)
  { k: 'drop', n: 1, e: '💧', name: 'Drop', c: '#2aa7e8' },
  { k: 'rose', n: 1, e: '🌹', name: 'Rose', c: '#ff4d6d' },
  { k: 'heart', n: 1, e: '❤️', name: 'Heart', c: '#ff2d55' },
  { k: 'gg', n: 1, e: '👏', name: 'GG', c: '#ffb020' },
  { k: 'icecream', n: 2, e: '🍦', name: 'Ice cream', c: '#ff9ec7' },
  { k: 'shell', n: 3, e: '🐚', name: 'Shell', c: '#58d0ff' },
  { k: 'donut', n: 5, e: '🍩', name: 'Donut', c: '#ff8fab' },
  { k: 'wave', n: 5, e: '🌊', name: 'Wave', c: '#1d8fe0' },
  { k: 'fire', n: 8, e: '🔥', name: 'Fire', c: '#ff6a00' },
  { k: 'surf', n: 10, e: '🏄', name: 'Surfer', c: '#2fd08a' },
  { k: 'balloons', n: 10, e: '🎈', name: 'Balloons', c: '#ff4d6d' },
  { k: 'giftbox', n: 15, e: '🎁', name: 'Gift box', c: '#e2366b' },
  { k: 'teddy', n: 20, e: '🧸', name: 'Teddy bear', c: '#c98b4a' },
  { k: 'dolphin', n: 25, e: '🐬', name: 'Dolphin', c: '#7b61ff' },
  { k: 'rainbow', n: 30, e: '🌈', name: 'Rainbow', c: '#ff7ad9' },
  { k: 'crown', n: 40, e: '👑', name: 'Crown', c: '#ffcc00' },
  { k: 'whale', n: 50, e: '🐋', name: 'Whale', c: '#ffb020' },
  { k: 'diamond', n: 60, e: '💎', name: 'Diamond', c: '#4fd1ff' },
  { k: 'rocket', n: 80, e: '🚀', name: 'Rocket', c: '#9b6bff' },
  { k: 'tsunami', n: 100, e: '🌀', name: 'Tsunami', c: '#ff4d6d' },
  { k: 'lion', n: 150, e: '🦁', name: 'Lion', c: '#f5a623' },
  { k: 'castle', n: 200, e: '🏰', name: 'Castle', c: '#8a7dff' },
  { k: 'dragon', n: 300, e: '🐉', name: 'Dragon', c: '#2fd08a' },
  { k: 'planet', n: 500, e: '🪐', name: 'Planet', c: '#ff9f43' },
  { k: 'universe', n: 1000, e: '🌌', name: 'Universe', c: '#6c5ce7' },
];
const SONG_PRICE = 2;       // Dalga, for one song on a live
const MIN_FOLLOWERS = 10; // (was 200, then 50)
const MAX_GUESTS = 3;
const HOST_GRACE_MS = 30e3; // the host's connection dropped: the live waits this long for them
// Without Cloudflare's SFU keys, lives still work for a small audience: the host (and guests) send their video
// straight to each viewer through our TURN relay (IP hiding as in calls), the set-up messages passed on by live:signal.
// Every viewer costs the host upload, so such a live takes at most P2P_MAX viewers.
const P2P_MAX = 25;
// "Coming This Christmas": until lives open (D.settings.livesOpen, the founder's switch in the Admin Panel, or by
// itself at LAUNCH) only the founder and staff can go live or watch, to test; everyone else sees the teaser, can tap
// "Remind me" (D.liveRemind) and is told when they open.
const LAUNCH = Date.parse('2026-12-24T21:00:00Z'); // Christmas Day, 00:00 in Türkiye
// What lives give, to get people going live (amounts in Dalga; D.settings.liveRewards overrides any of them)
const REWARDS = { remind: 3, first: 0, viewers100: 50, // (first: the 20 Dalga for a first live, taken out to keep Dalga worth something)
  freeCutUntil: Date.parse('2027-01-07T21:00:00Z') };

module.exports = function lives({ D, io, store, fail, str, pub, safety, rels, follows, notifs, dalga, sfu, liveReport, videoLocked = () => false }) {
  D.liveRemind ||= {};
  const R = () => ({ ...REWARDS, ...(D.settings.liveRewards || {}) });
  const isOpen = () => D.settings.livesOpen === true || (D.settings.livesOpen === undefined && Date.now() >= LAUNCH);
  const tester = (uid) => safety.isFounder(uid) || safety.isStaff(uid);
  const mayUse = (uid) => isOpen() || tester(uid);
  const freeCut = () => Date.now() < R().freeCutUntil; // (launch: hosts keep all of their gifts)
  /** what the teaser and the ads show */
  const promo = (uid) => {
    const r = R();
    return {
      open: isOpen(), tester: tester(uid), launch: LAUNCH, reminded: !!D.liveRemind[uid], reminders: Object.keys(D.liveRemind).length,
      rewards: [
        { k: 'remind', n: r.remind, done: !!D.liveRemind[uid] },
        ...(r.first ? [{ k: 'first', n: r.first, done: !!D.users[uid]?.liveFirst }] : []),
        { k: 'viewers100', n: r.viewers100, done: !!D.users[uid]?.live100 },
        ...(freeCut() ? [{ k: 'nocut', until: r.freeCutUntil }] : []),
      ],
    };
  };
  /** lives open for everyone: the people who asked are told, and get their reward */
  let paying = false; // (reminder rewards going out right now: a second open waits for nothing and pays nobody twice)
  function openUp(by = null) {
    D.settings.livesOpen = true;
    D.settings.livesOpenedAt ||= Date.now();
    const r = R();
    // (the people who asked: 100 at a time, so the server keeps answering everyone else meanwhile)
    const todo = Object.entries(D.liveRemind).filter(([u, at]) => at !== 'paid' && D.users[u] && !D.users[u].deleted).map(([u]) => u);
    if (paying) return;
    paying = true;
    const step = (i) => {
      for (const u of todo.slice(i, i + 100)) {
        if (D.liveRemind[u] === 'paid') continue; // (once each, whatever happens)
        D.liveRemind[u] = 'paid';
        try { if (r.remind) dalga.give(u, r.remind, 'live_remind'); } catch { /* fine */ }
        try { notifs.add(u, 'lives_open', null, {}, { text: String(r.remind || '') }); } catch { /* fine */ }
      }
      if (i + 100 < todo.length) setTimeout(() => step(i + 100), 50); else { paying = false; store?.flush?.(); }
    };
    store?.flush?.(); // (on disk right away: a crash just after can't turn lives back off)
    step(0);
    io.emit('lives:open', { open: true });
    safety.log(by, 'lives_open', 'settings', '', '', by ? 'founder' : 'launch');
  }
  setInterval(() => { if (D.settings.livesOpen === undefined && Date.now() >= LAUNCH) openUp(); }, 60e3).unref?.();
  const lives = new Map();    // id -> live
  const roleOf = new Map();   // uid -> liveId (host or guest: one live at a time)
  const sessions = new Map(); // Cloudflare session id -> { uid, liveId }
  let seq = 0;
  const newId = () => Date.now().toString(36) + (++seq).toString(36);
  const room = (id) => 'live:' + id;
  const small = (id) => { const p = pub(id); return p ? { id: p.id, username: p.username, displayName: p.displayName, avatar: p.avatar, avatarColor: p.avatarColor, badges: p.badges, frame: p.frame } : null; };
  const blocked = (a, b) => rels(a)[b] === 'blocked' || rels(b)[a] === 'blocked';
  const getLive = (id) => { const l = lives.get(String(id || '')); if (!l) fail('This live has ended.'); return l; };
  const isMod = (uid) => safety.can(uid, 'mute');
  const followerCount = (uid) => follows.info(uid, uid).followers;
  const viewerCount = (l) => l.viewers.size;
  const giftsOn = (l) => l.adult && dalga.mayReceive(l.host);

  function view(l, uid) {
    return {
      id: l.id, mode: l.mode, title: l.title, at: l.at, host: small(l.host), guests: [...l.guests].map(small).filter(Boolean),
      pubs: Object.keys(l.pubs), viewers: viewerCount(l), likes: l.likes, chat: l.chat.slice(-40), song: null,
      gifts: giftsOn(l), giftList: GIFTS, songPrice: SONG_PRICE, isHost: l.host === uid, isGuest: l.guests.has(uid),
      requested: l.requests.has(uid), requests: l.host === uid ? [...l.requests].map(small).filter(Boolean) : undefined,
      earned: l.host === uid ? Math.round(l.earned) / 10 : undefined,
    };
  }
  const card = (l) => ({ id: l.id, title: l.title, at: l.at, host: small(l.host), viewers: viewerCount(l), guests: l.guests.size, likes: l.likes });

  // ---------------------------------------------------------------- Cloudflare SFU (server-side keys)
  async function cf(method, path, body) {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/apps/${sfu.appId}${path}`, {
      method, headers: { Authorization: `Bearer ${sfu.appToken}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.errorCode) { console.warn('[lives] sfu', method, path.replace(/sessions\/[^/]+/, 'sessions/…'), r.status, j.errorCode || '', j.errorDescription || ''); fail('The live video could not connect. Try again in a moment.'); }
    return j;
  }

  // ---------------------------------------------------------------- end / leave
  function end(l, why = 'ended') {
    if (!lives.has(l.id)) return;
    lives.delete(l.id);
    // the first live (5 minutes or more): once per person, a reward
    const r = R(), u = D.users[l.host];
    if (u && !u.liveFirst && r.first && Date.now() - l.at >= 5 * 60e3 && why !== 'staff') { u.liveFirst = Date.now(); try { dalga.give(l.host, r.first, 'live_first'); } catch { /* fine */ } io.to('user:' + l.host).emit('live:reward', { k: 'first', n: r.first }); }
    clearTimeout(l.graceTimer);
    for (const u of [l.host, ...l.guests]) if (roleOf.get(u) === l.id) roleOf.delete(u);
    for (const [s, x] of sessions) if (x.liveId === l.id) sessions.delete(s);
    io.to(room(l.id)).emit('live:ended', { id: l.id, why });
    io.in(room(l.id)).socketsLeave(room(l.id));
    io.emit('lives:count', { n: lives.size });
    safety.log(l.host, 'live_end', 'user', l.host, '', `${why}, ${Math.round((Date.now() - l.at) / 60e3)} min, peak ${l.peak} viewers`);
  }
  function dropGuest(l, uid, why) {
    if (!l.guests.delete(uid)) return;
    if (roleOf.get(uid) === l.id) roleOf.delete(uid);
    delete l.pubs[uid];
    io.to(room(l.id)).emit('live:guests', { id: l.id, guests: [...l.guests].map(small), pubs: Object.keys(l.pubs), gone: uid, why });
  }
  function leaveSocket(l, socket, uid) {
    socket.leave(room(l.id));
    const set = l.viewers.get(uid);
    if (set) { set.delete(socket.id); if (!set.size) l.viewers.delete(uid); }
    if (l.viewers.has(uid)) return; // (still watching in another tab)
    if (l.host === uid) {
      // the host's connection dropped: wait a little before ending, they may come straight back
      clearTimeout(l.graceTimer);
      l.graceTimer = setTimeout(() => { if (lives.get(l.id) === l && !l.viewers.has(l.host)) end(l, 'host_gone'); }, HOST_GRACE_MS);
    } else if (l.guests.has(uid)) dropGuest(l, uid, 'left');
    io.to(room(l.id)).emit('live:viewers', { id: l.id, n: viewerCount(l) });
  }
  /** a line in the chat about someone: 'join' / 'like' (once per person per live, so reconnects and taps don't flood it) */
  function shout(l, uid, kind) {
    if (uid === l.host) return;
    const seen = (l.shouted ||= { join: new Set(), like: new Set() })[kind];
    if (seen.has(uid)) return;
    seen.add(uid);
    const m = { id: newId(), kind, user: small(uid), text: kind === 'join' ? 'joined the LIVE' : 'liked the LIVE', at: Date.now() };
    l.chat.push(m);
    if (l.chat.length > 80) l.chat.splice(0, l.chat.length - 80);
    io.to(room(l.id)).emit('live:chat', { id: l.id, m });
  }
  function join(l, socket, uid) {
    socket.join(room(l.id));
    const set = l.viewers.get(uid) || new Set();
    set.add(socket.id);
    l.viewers.set(uid, set);
    if (uid === l.host) clearTimeout(l.graceTimer);
    l.peak = Math.max(l.peak, viewerCount(l));
    // 100 people watching at once: once per person, a reward
    const r = R();
    if (l.peak >= 100 && r.viewers100 && D.users[l.host] && !D.users[l.host].live100) { D.users[l.host].live100 = Date.now(); try { dalga.give(l.host, r.viewers100, 'live_100'); } catch { /* fine */ } io.to('user:' + l.host).emit('live:reward', { k: 'viewers100', n: r.viewers100 }); }
    io.to(room(l.id)).emit('live:viewers', { id: l.id, n: viewerCount(l) });
  }

  function attach(socket, on, uid) {
    const watching = new Set(); // live ids this socket is in
    socket.on('disconnect', () => { for (const id of watching) { const l = lives.get(id); if (l) leaveSocket(l, socket, uid); } watching.clear(); });

    // may I go live, and why not
    on('live:can', () => {
      const u = D.users[uid];
      const staff = safety.isStaff(uid);
      const n = followerCount(uid);
      const reason = !mayUse(uid) ? 'soon' : u.ageGroup === '10-12' ? 'age' : videoLocked(uid) ? 'locked' : (!staff && n < (D.settings.liveMinFollowers ?? MIN_FOLLOWERS)) ? 'followers' : null;
      return { ...promo(uid), mode: sfu.appId ? 'sfu' : 'p2p', ok: !reason, reason, followers: n, need: D.settings.liveMinFollowers ?? MIN_FOLLOWERS, giftsAllowed: dalga.allowed(uid) && dalga.mayReceive(uid), live: roleOf.get(uid) || null };
    });
    on('lives:list', () => {
      if (!mayUse(uid)) return { lives: [], n: 0, ...promo(uid) };
      const mine = new Set([...Object.entries(rels(uid)).filter(([, v]) => v === 'friend').map(([k]) => k), ...follows.followingOf(uid)]);
      const list = [...lives.values()].filter((l) => !blocked(uid, l.host)).map(card);
      list.sort((a, b) => (mine.has(b.host?.id) - mine.has(a.host?.id)) || b.viewers - a.viewers || b.at - a.at);
      return { lives: list.slice(0, 100), n: lives.size, ...promo(uid) };
    });
    on('live:start', (d) => {
      const can = { u: D.users[uid] };
      safety.checkNotMuted(uid);
      if (!mayUse(uid)) fail('Lives are coming with the Christmas Update.');
      if (can.u.ageGroup === '10-12') fail('You must be 13 or older to go live.');
      if (videoLocked(uid)) fail("You can't share video right now.");
      if (!safety.isStaff(uid) && followerCount(uid) < (D.settings.liveMinFollowers ?? MIN_FOLLOWERS)) fail('You need {n} followers to go live.');
      if (roleOf.has(uid)) { const old = lives.get(roleOf.get(uid)); if (old && old.host === uid) end(old, 'restarted'); else if (old) dropGuest(old, uid, 'left'); }
      // gifts: they say they are 13 or over (a date of birth given at sign-up must agree)
      let adult = !!d.adult && dalga.allowed(uid) && dalga.mayReceive(uid);
      if (adult && can.u.birthDate) { const b = new Date(can.u.birthDate); const age = (Date.now() - b.getTime()) / (365.25 * 86400e3); if (age < 13) fail('Gifts on lives are for people 13 or over.'); }
      const l = {
        id: newId(), mode: sfu.appId ? 'sfu' : 'p2p', host: uid, title: str(d.title, 80).replace(/\s+/g, ' ').trim(), at: Date.now(), adult,
        pubs: {}, guests: new Set(), requests: new Set(), viewers: new Map(), chat: [], likes: 0, song: null, earned: 0, peak: 0, graceTimer: null,
      };
      lives.set(l.id, l);
      roleOf.set(uid, l.id);
      join(l, socket, uid);
      watching.add(l.id);
      io.emit('lives:count', { n: lives.size });
      // friends hear about it (the bell, and their phones)
      for (const [f, rel] of Object.entries(rels(uid))) if (rel === 'friend') notifs.add(f, 'live', uid, { live: l.id }, { text: l.title || '' });
      safety.log(uid, 'live_start', 'user', uid, l.title, adult ? 'gifts on' : '');
      return { live: view(l, uid) };
    });
    on('lives:remind', (d) => {
      if (isOpen()) return promo(uid);
      if (d.on === false) { if (D.liveRemind[uid] !== 'paid') delete D.liveRemind[uid]; } else D.liveRemind[uid] ||= Date.now();
      store?.touch();
      return promo(uid);
    });
    on('lives:promo', () => promo(uid));
    on('lives:open', (d) => {
      if (!safety.isFounder(uid)) fail("You don't have permission to do that.");
      if (d.on) openUp(uid);
      else { D.settings.livesOpen = false; store?.flush?.(); io.emit('lives:open', { open: false }); safety.log(uid, 'lives_open', 'settings', '', '', 'closed'); for (const l of [...lives.values()]) if (!tester(l.host)) end(l, 'staff'); }
      return promo(uid);
    });
    on('live:join', (d) => {
      if (!mayUse(uid)) fail('Lives are coming with the Christmas Update.');
      const l = getLive(d.id);
      if (blocked(uid, l.host)) fail('This live has ended.');
      if (l.mode === 'p2p' && !l.viewers.has(uid) && l.host !== uid && !l.guests.has(uid) && !tester(uid) && l.viewers.size >= P2P_MAX + 1) fail('This live is full right now. Try again in a moment.');
      join(l, socket, uid);
      watching.add(l.id);
      shout(l, uid, 'join');
      return { live: view(l, uid) };
    });
    on('live:leave', (d) => {
      const l = lives.get(String(d.id || ''));
      watching.delete(String(d.id || ''));
      if (l) leaveSocket(l, socket, uid);
    });
    on('live:end', (d) => {
      const l = getLive(d.id);
      if (l.host !== uid && !isMod(uid)) fail("You don't have permission to do that.");
      const sum = { minutes: Math.round((Date.now() - l.at) / 60e3), peak: l.peak, likes: l.likes, earned: Math.round(l.earned) / 10 };
      if (l.host !== uid) safety.log(uid, 'live_stop', 'user', l.host, str(d.reason, 200), l.title);
      end(l, l.host === uid ? 'ended' : 'staff');
      return sum;
    });

    // ---- the video: every Cloudflare step goes through here (sessions belong to whoever made them)
    on('live:sfu', async (d) => {
      const l = getLive(d.liveId);
      if (!l.viewers.has(uid)) fail('Join the live first.');
      const mine = (sid) => { const s = sessions.get(String(sid || '')); if (!s || s.uid !== uid || s.liveId !== l.id) fail('The live video could not connect. Try again in a moment.'); return String(sid); };
      // (no SFU: "my camera is ready", so the viewers ask me for it; then live:signal)
      if (d.op === 'p2p') {
        if (l.host !== uid && !l.guests.has(uid)) fail("You can't send video on this live.");
        l.pubs[uid] = { p2p: true };
        io.to(room(l.id)).emit('live:pubs', { id: l.id, pubs: Object.keys(l.pubs) });
        return { ok: true };
      }
      if (l.mode !== 'sfu') fail('The live video could not connect. Try again in a moment.');
      if (d.op === 'new') {
        if ([...sessions.values()].filter((s) => s.uid === uid).length > 6) fail('Too many connections. Close the live and open it again.');
        const r = await cf('POST', '/sessions/new');
        sessions.set(r.sessionId, { uid, liveId: l.id });
        return { sessionId: r.sessionId };
      }
      if (d.op === 'push') {
        if (l.host !== uid && !l.guests.has(uid)) fail("You can't send video on this live.");
        const sid = mine(d.sessionId);
        const tracks = (Array.isArray(d.tracks) ? d.tracks : []).slice(0, 2).filter((t) => ['a', 'v'].includes(t.trackName) && typeof t.mid === 'string');
        if (!tracks.length || typeof d.sdp !== 'string') fail('The live video could not connect. Try again in a moment.');
        const r = await cf('POST', `/sessions/${sid}/tracks/new`, { sessionDescription: { type: 'offer', sdp: d.sdp }, tracks: tracks.map((t) => ({ location: 'local', mid: t.mid, trackName: t.trackName })) });
        l.pubs[uid] = { sessionId: sid, tracks: tracks.map((t) => t.trackName) };
        io.to(room(l.id)).emit('live:pubs', { id: l.id, pubs: Object.keys(l.pubs) });
        return { sdp: r.sessionDescription?.sdp };
      }
      if (d.op === 'pull') {
        const sid = mine(d.sessionId);
        const p = l.pubs[String(d.from || '')];
        if (!p) return { tracks: [] };
        const r = await cf('POST', `/sessions/${sid}/tracks/new`, { tracks: p.tracks.map((trackName) => ({ location: 'remote', sessionId: p.sessionId, trackName })) });
        return { sdp: r.requiresImmediateRenegotiation ? r.sessionDescription?.sdp : null, tracks: (r.tracks || []).filter((t) => !t.error).map((t) => ({ mid: t.mid, trackName: t.trackName })) };
      }
      if (d.op === 'answer') {
        const sid = mine(d.sessionId);
        if (typeof d.sdp !== 'string') fail('The live video could not connect. Try again in a moment.');
        await cf('PUT', `/sessions/${sid}/renegotiate`, { sessionDescription: { type: 'answer', sdp: d.sdp } });
        return { ok: true };
      }
      if (d.op === 'close') {
        const sid = mine(d.sessionId);
        const mids = (Array.isArray(d.mids) ? d.mids : []).filter((m) => typeof m === 'string').slice(0, 10);
        if (mids.length) await cf('PUT', `/sessions/${sid}/tracks/close`, { tracks: mids.map((mid) => ({ mid })), force: true }).catch(() => {});
        return { ok: true };
      }
      fail('The live video could not connect. Try again in a moment.');
    });

    // ---- no SFU: the set-up messages between one sender (host / guest) and one viewer, passed on as they are
    on('live:signal', (d) => {
      const l = getLive(d.liveId);
      const to = String(d.to || '');
      if (l.mode !== 'p2p' || !l.viewers.has(uid) || !l.viewers.has(to) || to === uid) return;
      if (!l.pubs[uid] && !l.pubs[to]) return; // (one of the two has to be sending)
      const data = d.data;
      if (!data || typeof data !== 'object' || JSON.stringify(data).length > 40000) return;
      io.to('user:' + to).emit('live:signal', { id: l.id, from: uid, data });
    });

    // ---- chat and hearts
    on('live:chat', (d) => {
      const l = getLive(d.id);
      if (!l.viewers.has(uid)) fail('Join the live first.');
      safety.checkNotMuted(uid);
      const now = Date.now();
      if (now - (socket.data.liveChatAt || 0) < 800) fail('Slow down a little.');
      const text = str(d.text, 200).replace(/\s+/g, ' ').trim();
      if (!text) return;
      socket.data.liveChatAt = now;
      const m = { id: newId(), user: small(uid), text, at: now };
      l.chat.push(m);
      if (l.chat.length > 80) l.chat.splice(0, l.chat.length - 80);
      io.to(room(l.id)).emit('live:chat', { id: l.id, m });
    });
    on('live:like', (d) => {
      const l = getLive(d.id);
      const n = Math.max(1, Math.min(15, Math.round(Number(d.n)) || 1)); // (taps gathered for a moment by the app)
      const now = Date.now();
      if (now - (socket.data.liveLikeAt || 0) < 500) return;
      socket.data.liveLikeAt = now;
      l.likes += n;
      io.to(room(l.id)).emit('live:likes', { id: l.id, likes: l.likes, from: uid, n });
      shout(l, uid, 'like');
    });

    // ---- gifts and songs (Dalga)
    on('live:gift', (d) => {
      const l = getLive(d.id);
      const g = GIFTS.find((x) => x.k === d.kind);
      if (!g) fail('Choose a gift.');
      if (!giftsOn(l)) fail('This live does not take gifts.');
      if (l.host === uid) fail("You can't send gifts to yourself.");
      if (!dalga.allowed(uid)) fail('Dalga is not open yet.');
      const cut = freeCut() ? 0 : dalga.CUT;
      const units = dalga.pay(uid, l.host, g.n, 'live_gift', `live ${l.id}`, cut);
      l.earned += units * (1 - cut);
      const m = { id: newId(), user: small(uid), gift: g.k, at: Date.now() };
      l.chat.push(m);
      if (l.chat.length > 80) l.chat.splice(0, l.chat.length - 80);
      io.to(room(l.id)).emit('live:gift', { id: l.id, from: small(uid), gift: g, m, earned: Math.round(l.earned) / 10 });
      return { balance: dalga.balance(uid) / dalga.UNIT };
    });
    // (songs on lives were taken out (2026-11-17): anyone could put one on for everyone; asking for one is refused)
    on('live:song', (d) => {
      const l = getLive(d.id);
      if (!d.stop) fail('Songs on lives are gone.');
      if (d.stop) {
        if (l.host !== uid) fail("You don't have permission to do that.");
        l.song = null;
        io.to(room(l.id)).emit('live:song', { id: l.id, song: null });
        return;
      }
      const s = d.song || {};
      const song = { id: String(s.id || '').replace(/\D/g, '').slice(0, 20), name: str(s.name, 120), artist: str(s.artist, 120), icon: /^https:\/\/[^\s"']+$/.test(s.icon || '') ? String(s.icon).slice(0, 400) : null, start: Math.max(0, Math.min(25, Number(s.start) || 0)) };
      if (!song.id || !song.name) fail('Choose a song.');
      if (!l.viewers.has(uid)) fail('Join the live first.');
      if (l.song && Date.now() - l.song.at < 30e3 && l.song.by?.id !== uid && l.host !== uid) fail('A song is playing. Wait for it to finish.');
      if (l.host !== uid) {
        if (!dalga.allowed(uid)) fail('Dalga is not open yet.');
        const units = dalga.pay(uid, giftsOn(l) ? l.host : null, SONG_PRICE, 'live_song', `live ${l.id}`);
        if (giftsOn(l)) l.earned += units * (1 - dalga.CUT);
      }
      l.song = { ...song, by: small(uid), at: Date.now() };
      io.to(room(l.id)).emit('live:song', { id: l.id, song: l.song, earned: Math.round(l.earned) / 10 });
      return { balance: dalga.balance(uid) / dalga.UNIT };
    });

    // ---- joining the live with your camera: asked, then let in by the host
    on('live:request', (d) => {
      const l = getLive(d.id);
      if (!l.viewers.has(uid) || l.host === uid) fail('Join the live first.');
      safety.checkNotMuted(uid);
      if (D.users[uid]?.ageGroup === '10-12' || videoLocked(uid)) fail("You can't share video right now.");
      if (d.cancel) { l.requests.delete(uid); io.to('user:' + l.host).emit('live:requests', { id: l.id, requests: [...l.requests].map(small) }); return; }
      if (l.guests.has(uid)) return;
      if (l.requests.size >= 30) fail('The host has a lot of requests already. Try again later.');
      l.requests.add(uid);
      io.to('user:' + l.host).emit('live:requests', { id: l.id, requests: [...l.requests].map(small), from: small(uid) });
    });
    on('live:answer', (d) => {
      const l = getLive(d.id);
      if (l.host !== uid) fail("You don't have permission to do that.");
      const who = String(d.userId || '');
      if (!l.requests.delete(who)) fail('They are no longer asking.');
      if (d.ok) {
        if (l.guests.size >= MAX_GUESTS) { l.requests.add(who); fail('A live can have 3 guests at most.'); }
        if (roleOf.has(who)) fail('They are already on another live.');
        l.guests.add(who);
        roleOf.set(who, l.id);
        io.to('user:' + who).emit('live:invited', { id: l.id });
        io.to(room(l.id)).emit('live:guests', { id: l.id, guests: [...l.guests].map(small), pubs: Object.keys(l.pubs) });
      } else io.to('user:' + who).emit('live:declined', { id: l.id });
      io.to('user:' + l.host).emit('live:requests', { id: l.id, requests: [...l.requests].map(small) });
    });
    on('live:guest:leave', (d) => {
      const l = getLive(d.id);
      const who = d.userId ? String(d.userId) : uid;
      if (who !== uid && l.host !== uid && !isMod(uid)) fail("You don't have permission to do that.");
      dropGuest(l, who, who === uid ? 'left' : 'removed');
    });
    on('live:report', (d) => {
      const l = getLive(d.id);
      if (l.host === uid) return;
      liveReport({ userId: l.host, by: uid, kind: 'live', reason: str(d.reason, 200) || 'live' });
      return { ok: true };
    });
  }

  return {
    attach, GIFTS,
    count: () => lives.size,
    /** a deleted or banned account: its live ends */
    endFor(uid) { const id = roleOf.get(uid); const l = id && lives.get(id); if (!l) return; if (l.host === uid) end(l, 'staff'); else dropGuest(l, uid, 'removed'); },
  };
};
