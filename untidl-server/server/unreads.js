// UnReads: short text posts ("reads"), a little app of its own inside ReTidl, signed in to with your ReTidl account.
// You join once (a bio and a link, and who to follow: the people you follow on ReTidl), then post reads of up to
// 500 characters with up to 4 pictures and one topic, reply, like, repost and quote. Two feeds: For You (what people
// are liking and answering, newest first among the good ones) and Following. Its own follows and its own activity list.
//   D.unreads = {
//     p:      { uid: { bio, link, at } }                    who joined
//     posts:  { id: { id, uid, text, images: [], tag, parent, root, quote, at, edited, likes: { uid: at },
//                     reposts: { uid: at }, deleted } }
//     follow: { uid: { otherId: at } }                      who follows whom (in UnReads)
//     act:    { uid: [{ id, kind, from, post, at }] }       likes, replies, reposts, quotes, follows, mentions
//     seen:   { uid: at }                                   when the activity list was last opened
//     views:  { uid: { postId: n } }                        how often each read was on their screen (For You puts
//                                                           what they've seen lower, so it's never the same old thing)
//   }
// Its pictures are ordinary /media files (kept by the media sweep while a read mentions them).
const MAX_TEXT = 500;
const MAX_IMAGES = 4;
const EDIT_MS = 15 * 60e3;
const PAGE = 20;
const DAY = 864e5;

const HT = require('./hashtags');
module.exports = function unreads({ D, store, io, fail, str, pub, rels, imageData, releaseMedia, safety, follows, checkSendRate, changed, checkPassword, findByLogin, notify }) {
  const tries = new Map(); // uid -> [failed password times] (5 in 15 minutes, then a wait)
  const U = () => {
    const x = (D.unreads ||= {});
    for (const k of ['p', 'posts', 'follow', 'act', 'seen', 'views']) x[k] ||= {};
    return x;
  };
  const joined = (id) => !!U().p[id];
  const alive = (id) => { const u = D.users[id]; return !!u && !u.deleted && !u.deactivated && !(u.bannedUntil > Date.now()); };
  const blocked = (a, b) => rels(a)?.[b] === 'blocked' || rels(b)?.[a] === 'blocked';
  const iFollow = (a, b) => !!U().follow[a]?.[b];
  const followersOf = (id) => Object.keys(U().follow).filter((a) => U().follow[a][id] && alive(a));
  const staffMay = (uid) => safety.can(uid, 'deleteMessages') || safety.can(uid, 'messages');
  const need = (uid) => { if (!joined(uid)) fail('Join UnReads first.'); };
  const post = (id) => { const p = U().posts[id]; if (!p || p.deleted) fail('This read was deleted.'); return p; };
  const shown = (p, viewer) => !!p && !p.deleted && alive(p.uid) && !blocked(viewer, p.uid);

  // (every read, newest first: made again only when one is added)
  let sorted = null;
  const all = () => (sorted ||= Object.values(U().posts).filter((p) => !p.deleted).sort((a, b) => b.at - a.at));
  // (each read's replies, oldest first, kept ready: a thread doesn't go through every read to find them)
  const kids = new Map();
  const repliesOf = (id) => kids.get(id) || [];
  const replyCount = new Map();
  const countReplies = () => {
    replyCount.clear();
    kids.clear();
    for (const p of all()) if (p.parent) { replyCount.set(p.parent, (replyCount.get(p.parent) || 0) + 1); (kids.get(p.parent) || kids.set(p.parent, []).get(p.parent)).push(p); }
    for (const list of kids.values()) list.reverse(); // (all() is newest first)
  };
  const dirty = () => { sorted = null; countReplies(); forYouCache.clear(); };
  const forYouCache = new Map(); // uid -> { ids, at }   (one order while paging through it)

  function profileView(id, viewer) {
    const u = pub(id);
    const p = U().p[id];
    return {
      user: u, joined: !!p, bio: p?.bio || '', link: p?.link || '', at: p?.at || 0,
      followers: followersOf(id).length, following: Object.keys(U().follow[id] || {}).filter(alive).length,
      iFollow: iFollow(viewer, id), followsMe: iFollow(id, viewer), me: id === viewer,
    };
  }
  /** a read as the app draws it (with the read it quotes, one level) */
  function view(p, viewer, depth = 0) {
    if (!p) return null;
    if (!shown(p, viewer)) return { id: p.id, gone: true };
    const quote = p.quote && depth === 0 ? view(U().posts[p.quote], viewer, 1) : p.quote ? { id: p.quote, more: true } : null;
    return {
      id: p.id, user: pub(p.uid), text: p.text, images: p.images || [], tag: p.tag || '', at: p.at, edited: p.edited || 0,
      parent: p.parent || null, root: p.root || null, ...(quote ? { quote } : {}),
      likes: Object.keys(p.likes || {}).length, liked: !!p.likes?.[viewer],
      reposts: Object.keys(p.reposts || {}).length, reposted: !!p.reposts?.[viewer],
      replies: replyCount.get(p.id) || 0,
      replyBy: repliesOf(p.id).filter((r) => shown(r, viewer)).slice(-3).map((r) => pub(r.uid)).filter((v, i, a) => a.findIndex((x) => x.id === v.id) === i).slice(0, 3),
      mine: p.uid === viewer, canEdit: p.uid === viewer && Date.now() - p.at < EDIT_MS, canDelete: p.uid === viewer || staffMay(viewer),
      parentUser: p.parent ? pub(U().posts[p.parent]?.uid) : null,
    };
  }

  // ------------------------------------------------------------------ activity
  function activity(to, kind, from, postId = null) {
    if (!to || to === from || !joined(to) || blocked(to, from)) return;
    const list = (U().act[to] ||= []);
    if (['like', 'repost', 'follow'].includes(kind)) { const i = list.findIndex((a) => a.kind === kind && a.from === from && a.post === postId); if (i >= 0) list.splice(i, 1); }
    list.push({ id: store.id(), kind, from, post: postId, at: Date.now() });
    while (list.length > 200) list.shift();
    const n = unread(to);
    io.to('user:' + to).emit('reads:activity', { unread: n });
    // every 5 not yet seen (5, 10, 15…): ReTidl's own notifications say so too (one entry, the newest count)
    if (n > 0 && n % 5 === 0) notify?.add(to, 'unreads_activity', null, {}, { text: String(n) });
  }
  const unactivity = (to, kind, from, postId = null) => {
    const list = U().act[to];
    const i = list ? list.findIndex((a) => a.kind === kind && a.from === from && a.post === postId) : -1;
    if (i >= 0) list.splice(i, 1);
  };
  const unread = (uid) => (U().act[uid] || []).filter((a) => a.at > (U().seen[uid] || 0)).length;

  // ------------------------------------------------------------------ feeds
  // For You: reads from the last two weeks, by how people take to them (replies and reposts count most), what is
  // newer first among equals, a lift for people you follow, and nothing of your own.
  // What you've already seen goes down (once: a third, twice or more: a tenth), so opening it again brings what's new,
  // and a little shuffle so the same scores don't come in the same order every time. The order is kept while paging
  // through it (and made again on a refresh: from 0).
  function forYou(viewer, from = 0) {
    const now = Date.now();
    const keep = forYouCache.get(viewer);
    if (from > 0 && keep && now - keep.at < 30 * 60e3) return keep.ids.map((id) => U().posts[id]).filter((p) => p && shown(p, viewer)).map((p) => ({ p }));
    const mine = U().follow[viewer] || {};
    const views = U().views[viewer] || {};
    const list = all().filter((p) => !p.parent && now - p.at < 21 * DAY && p.uid !== viewer && shown(p, viewer))
      .map((p) => {
        const hours = (now - p.at) / 36e5;
        const take = Object.keys(p.likes || {}).length * 2 + (replyCount.get(p.id) || 0) * 3 + Object.keys(p.reposts || {}).length * 4;
        const seen = views[p.id] || 0;
        // (liked, reposted or answered it: you've had it, it goes far down; seen: lower each time)
        const done = p.likes?.[viewer] || p.reposts?.[viewer] || repliesOf(p.id).some((r) => r.uid === viewer);
        const fresh = done ? 0.04 : seen === 0 ? 1 : seen === 1 ? 0.33 : 0.1;
        return [p, ((take + 3 + (mine[p.uid] ? 6 : 0)) / Math.pow(hours + 2, 1.3)) * fresh * (0.8 + Math.random() * 0.4)];
      }).sort((a, b) => b[1] - a[1]).map(([p]) => p);
    forYouCache.set(viewer, { ids: list.map((p) => p.id), at: now });
    if (forYouCache.size > 2000) forYouCache.delete(forYouCache.keys().next().value);
    return list.map((p) => ({ p }));
  }
  // Following: reads and reposts of the people you follow (and yours), newest first
  function following(viewer) {
    const mine = U().follow[viewer] || {};
    const items = [];
    for (const p of all()) {
      if (!shown(p, viewer)) continue;
      if (!p.parent && (mine[p.uid] || p.uid === viewer)) items.push({ p, at: p.at });
      for (const [who, at] of Object.entries(p.reposts || {})) if ((mine[who] || who === viewer) && who !== p.uid && alive(who)) items.push({ p, at, by: who });
    }
    // (a read that is there more than once, posted and reposted: only where it came last)
    const seen = new Set();
    return items.sort((a, b) => b.at - a.at).filter((x) => !seen.has(x.p.id) && seen.add(x.p.id));
  }
  const page = (items, viewer, from) => {
    const start = Math.max(0, +from || 0);
    return {
      items: items.slice(start, start + PAGE).map((x) => ({ ...view(x.p, viewer), ...(x.by ? { repostBy: pub(x.by) } : {}) })),
      next: start + PAGE < items.length ? start + PAGE : null,
    };
  };

  const cleanLink = (v) => {
    let s = str(v, 120).trim();
    if (!s) return '';
    if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
    try { const u = new URL(s); if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) throw 0; return u.href; } catch { fail('That link doesn\'t look right.'); }
  };
  const cleanTag = (v) => str(v, 50).replace(/^#/, '').replace(/[\n\r]/g, ' ').trim().slice(0, 50);

  function attach(socket, on, uid) {
    // "Log in with ReTidl ID": the username (or email) and password of an account, checked. Your own: in you go; another
    // one: its id, for the app to switch to it (saved on this device) or to log in to it
    on('reads:login', (d) => {
      const now = Date.now();
      const list = (tries.get(uid) || []).filter((x) => now - x < 15 * 60e3);
      if (list.length >= 5) fail('Too many tries. Wait a few minutes and try again.');
      const u = findByLogin(str(d.login, 200).trim());
      if (!u || u.deleted || u.bot || !checkPassword(u, String(d.password || ''))) { list.push(now); tries.set(uid, list); fail('Login or password is invalid.'); }
      tries.delete(uid);
      return { ok: true, me: u.id === uid, id: u.id, username: u.username };
    });
    // (an open thread hears about new replies: reads:reply)
    let watching = null;
    const watch = (id) => { if (watching) socket.leave?.('reads:' + watching); watching = id; if (id) socket.join?.('reads:' + id); };
    on('reads:unwatch', () => watch(null));

    // a read's card in a chat (a link to it was sent): the read, without its thread
    on('reads:card', (d) => {
      const p = U().posts[String(d.id || '')];
      if (!p || !shown(p, uid)) return { gone: true };
      // (a reply: the read it answers too, drawn above it on the card)
      const par = p.parent && U().posts[p.parent];
      return { post: view(p, uid), ...(par && shown(par, uid) ? { parent: view(par, uid, 1) } : p.parent ? { parent: { gone: true } } : {}) };
    });

    on('reads:me', () => ({
      joined: joined(uid), profile: profileView(uid, uid), unread: unread(uid),
    }));

    // the people to follow when joining: the ones you follow on ReTidl and your friends
    on('reads:suggest', () => {
      const ids = new Set([...follows.followingOf(uid), ...Object.entries(rels(uid) || {}).filter(([, r]) => r === 'friend').map(([id]) => id)]);
      return { users: [...ids].filter((id) => id !== uid && alive(id) && !blocked(uid, id) && !D.users[id].bot).slice(0, 300)
        .map((id) => ({ ...pub(id), joined: joined(id), iFollow: iFollow(uid, id) }))
        .sort((a, b) => b.joined - a.joined) };
    });

    on('reads:join', (d) => {
      const x = U();
      const me = D.users[uid];
      if (me.ageGroup === '10-12') fail('UnReads is for people 13 and older.');
      const was = !!x.p[uid];
      x.p[uid] = { ...(x.p[uid] || {}), bio: str(d.bio, 150), link: cleanLink(d.link), at: x.p[uid]?.at || Date.now() };
      for (const id of [].concat(d.follow || []).slice(0, 300)) if (typeof id === 'string' && id !== uid && alive(id) && !blocked(uid, id)) {
        (x.follow[uid] ||= {})[id] = Date.now();
        activity(id, 'follow', uid);
      }
      store.save();
      if (!was) changed(uid); // (the UnReads link on their ReTidl profile: see pub)
      return { profile: profileView(uid, uid) };
    });

    // Delete my UnReads profile: my reads, follows, likes and activity go; my ReTidl account stays as it is
    on('reads:leave', () => {
      const x = U();
      if (!x.p[uid]) return { ok: true };
      const pics = [];
      for (const p of Object.values(x.posts)) {
        if (p.uid === uid && !p.deleted) { p.deleted = true; p.text = ''; pics.push(...(p.images || [])); p.images = []; }
        if (p.likes) delete p.likes[uid];
        if (p.reposts) delete p.reposts[uid];
      }
      delete x.p[uid];
      delete x.follow[uid];
      for (const f of Object.values(x.follow)) delete f[uid];
      delete x.act[uid];
      for (const [k, list] of Object.entries(x.act)) x.act[k] = list.filter((a) => a.from !== uid);
      delete x.seen[uid];
      delete x.views[uid];
      dirty();
      store.save();
      if (pics.length) releaseMedia(...pics);
      changed(uid);
      return { ok: true };
    });

    // the topics people use most (the last 60 days), with how many people posted in each: offered when a read has none
    on('reads:topics', () => {
      const since = Date.now() - 60 * 86400e3;
      const by = new Map(); // folded -> { users: Set, names: Map }
      for (const p of all()) {
        if (p.at < since) break;
        if (!p.tag || p.parent || !shown(p, uid)) continue;
        const k = HT.fold(p.tag);
        const e = by.get(k) || by.set(k, { users: new Set(), names: new Map() }).get(k);
        e.users.add(p.uid);
        e.names.set(p.tag, (e.names.get(p.tag) || 0) + 1);
      }
      return { topics: [...by.values()].sort((a, b) => b.users.size - a.users.size).slice(0, 10)
        .map((e) => ({ tag: [...e.names].sort((a, b) => b[1] - a[1])[0][0], users: e.users.size })) };
    });

    on('reads:profile:save', (d) => {
      need(uid);
      Object.assign(U().p[uid], { bio: str(d.bio, 150), link: cleanLink(d.link) });
      store.save();
      return { profile: profileView(uid, uid) };
    });

    on('reads:feed', (d) => {
      need(uid);
      const out = { ...page(d.tab === 'following' ? following(uid) : forYou(uid, +d.from || 0), uid, d.from), now: Date.now() };
      // (what was sent counts as seen once, even if the app didn't say so: the next refresh brings others)
      if (d.tab !== 'following') { const v = (U().views[uid] ||= {}); for (const x of out.items) if (x.id && !v[x.id]) v[x.id] = 1; store.touch(); }
      return out;
    });

    // reads that were on your screen (the app tells, a few at a time): For You puts them lower next time
    on('reads:seen', (d) => {
      const v = (U().views[uid] ||= {});
      for (const id of [].concat(d.ids || []).slice(0, 60)) if (typeof id === 'string' && U().posts[id]) v[id] = Math.min(9, (v[id] || 0) + 1);
      const keys = Object.keys(v);
      if (keys.length > 3000) for (const k of keys.slice(0, keys.length - 3000)) delete v[k];
      store.touch();
      return { ok: true };
    });
    // how many new reads since the feed was loaded (the "new reads" pill)
    on('reads:fresh', (d) => {
      const since = +d.since || Date.now();
      const mine = U().follow[uid] || {};
      let n = 0;
      for (const p of all()) {
        if (p.at <= since) break;
        if (!p.parent && p.uid !== uid && shown(p, uid) && (d.tab !== 'following' || mine[p.uid])) n++;
      }
      return { n };
    });

    on('reads:post', (d) => {
      need(uid);
      checkSendRate(uid);
      safety.checkNotMuted(uid);
      const text = str(d.text, 2000).trim();
      if ([...text].length > MAX_TEXT) fail(`A read can be at most ${MAX_TEXT} characters.`);
      const raw = [].concat(d.images || []).slice(0, MAX_IMAGES);
      if (!text && !raw.length) fail('Write something first.');
      const parent = d.parent ? post(d.parent) : null;
      if (parent && blocked(uid, parent.uid)) fail("You can't reply to this.");
      const quote = d.quote ? post(d.quote) : null;
      const images = raw.map((v) => imageData(v, 4 * 1024 * 1024, uid)).filter(Boolean);
      const p = {
        id: store.id(), uid, text, images, tag: parent ? '' : cleanTag(d.tag), at: Date.now(),
        ...(parent ? { parent: parent.id, root: parent.root || parent.id } : {}), ...(quote ? { quote: quote.id } : {}),
        likes: {}, reposts: {},
      };
      U().posts[p.id] = p;
      dirty();
      if (parent) {
        activity(parent.uid, 'reply', uid, p.id);
        for (let q = parent, n = 0; q && n < 10; q = U().posts[q.parent], n++) io.to('reads:' + q.id).emit('reads:reply', { parent: q.id, id: p.id, by: uid });
      }
      if (quote) activity(quote.uid, 'quote', uid, p.id);
      for (const [, name] of text.matchAll(/@([a-z0-9_.]{2,32})/gi)) {
        const u = Object.values(D.users).find((x) => x.username === name.toLowerCase());
        if (u && u.id !== parent?.uid) activity(u.id, 'mention', uid, p.id);
      }
      store.save();
      return { post: view(p, uid) };
    });

    on('reads:edit', (d) => {
      const p = post(d.id);
      if (p.uid !== uid) fail('You can only edit your own reads.');
      if (Date.now() - p.at > EDIT_MS) fail('Reads can only be edited for 15 minutes.');
      const text = str(d.text, 2000).trim();
      if ([...text].length > MAX_TEXT) fail(`A read can be at most ${MAX_TEXT} characters.`);
      if (!text && !p.images?.length) fail('Write something first.');
      p.text = text;
      p.edited = Date.now();
      store.save();
      return { post: view(p, uid) };
    });

    on('reads:delete', (d) => {
      const p = post(d.id);
      if (p.uid !== uid && !staffMay(uid)) fail("You can't delete this.");
      p.deleted = true;
      p.text = '';
      const pics = p.images || [];
      p.images = [];
      if (p.uid !== uid) safety.log(uid, 'unreads:delete', 'user', p.uid, '', p.id);
      dirty();
      store.save();
      releaseMedia(...pics);
      return { ok: true };
    });

    on('reads:like', (d) => {
      need(uid);
      const p = post(d.id);
      if (blocked(uid, p.uid)) fail("You can't do that.");
      if (d.on) { p.likes[uid] = Date.now(); activity(p.uid, 'like', uid, p.id); } else { delete p.likes[uid]; unactivity(p.uid, 'like', uid, p.id); }
      store.touch();
      return { likes: Object.keys(p.likes).length, liked: !!p.likes[uid] };
    });

    on('reads:repost', (d) => {
      need(uid);
      const p = post(d.id);
      if (p.uid === uid) fail("You can't repost your own read.");
      if (blocked(uid, p.uid)) fail("You can't do that.");
      if (d.on) { (p.reposts ||= {})[uid] = Date.now(); activity(p.uid, 'repost', uid, p.id); } else { delete p.reposts?.[uid]; unactivity(p.uid, 'repost', uid, p.id); }
      store.touch();
      return { reposts: Object.keys(p.reposts || {}).length, reposted: !!p.reposts?.[uid] };
    });

    // a read with the ones it answers (above) and its replies (below)
    on('reads:thread', (d) => {
      const p = U().posts[d.id];
      if (!p || !shown(p, uid)) fail('This read was deleted.');
      watch(p.id);
      const up = [];
      for (let q = U().posts[p.parent]; q && up.length < 20; q = U().posts[q.parent]) up.unshift(view(q, uid));
      const replies = [];
      const walk = (id, depth) => {
        for (const r of repliesOf(id).filter((x) => shown(x, uid)).sort((a, b) => a.at - b.at)) {
          if (replies.length >= 300) return;
          replies.push({ ...view(r, uid), depth });
          if (depth < 8) walk(r.id, depth + 1);
        }
      };
      walk(p.id, 0);
      return { post: view(p, uid), up, replies };
    });

    on('reads:user', (d) => {
      const id = d.id || Object.values(D.users).find((u) => u.username === String(d.username || '').toLowerCase())?.id;
      if (!id || !alive(id) || blocked(uid, id)) fail('This account isn\'t on UnReads.');
      return profileView(id, uid);
    });

    on('reads:userposts', (d) => {
      const id = String(d.id || '');
      if (!alive(id) || blocked(uid, id)) return { items: [], next: null };
      let items;
      if (d.tab === 'replies') items = all().filter((p) => p.uid === id && p.parent && shown(p, uid)).map((p) => ({ p }));
      else if (d.tab === 'reposts') items = all().filter((p) => p.reposts?.[id] && shown(p, uid)).sort((a, b) => b.reposts[id] - a.reposts[id]).map((p) => ({ p, by: id }));
      else items = all().filter((p) => p.uid === id && !p.parent && shown(p, uid)).map((p) => ({ p }));
      return page(items, uid, d.from);
    });

    on('reads:follow', (d) => {
      need(uid);
      const id = String(d.id || '');
      if (id === uid || !alive(id)) fail("You can't follow this account.");
      if (blocked(uid, id)) fail("You can't follow this account.");
      const x = U();
      if (d.on) { (x.follow[uid] ||= {})[id] = Date.now(); activity(id, 'follow', uid); } else { delete x.follow[uid]?.[id]; unactivity(id, 'follow', uid); }
      store.touch();
      return profileView(id, uid);
    });

    on('reads:people', (d) => {
      const id = String(d.id || '');
      const ids = d.which === 'following' ? Object.keys(U().follow[id] || {}) : followersOf(id);
      return { users: ids.filter((x) => alive(x) && !blocked(uid, x)).slice(0, 500).map((x) => ({ ...pub(x), iFollow: iFollow(uid, x), joined: joined(x) })) };
    });

    on('reads:search', (d) => {
      // "#tag": the reads with that hashtag (or that topic), newest first (server/hashtags.js)
      const tag = HT.asTag(str(d.q, 60));
      if (tag) {
        const posts = all().filter((p) => shown(p, uid) && (HT.tagsOf(p.text).includes(tag) || HT.fold(p.tag) === tag));
        return { users: [], posts: posts.slice(0, 60).map((p) => view(p, uid)), tag: { name: str(d.q, 60).trim().slice(1), count: posts.length } };
      }
      const q = str(d.q, 60).trim().toLowerCase().replace(/^[@#]/, '');
      if (!q) {
        // nothing typed: people to follow (who joined and whom you don't follow yet, the most followed first)
        const counts = {};
        for (const f of Object.values(U().follow)) for (const id of Object.keys(f)) counts[id] = (counts[id] || 0) + 1;
        const users = Object.keys(U().p).filter((id) => id !== uid && alive(id) && !iFollow(uid, id) && !blocked(uid, id))
          .sort((a, b) => (counts[b] || 0) - (counts[a] || 0)).slice(0, 30).map((id) => ({ ...profileView(id, uid) }));
        // (and the hashtags used most in the last 7 days)
        const since = Date.now() - 7 * 86400e3;
        const recent = [];
        for (const p of all()) { if (p.at < since) break; if (shown(p, uid)) recent.push(p.text); }
        return { users, posts: [], trends: HT.trending(recent, 12) };
      }
      const users = Object.keys(U().p).filter((id) => alive(id) && !blocked(uid, id)).map((id) => D.users[id])
        .filter((u) => u.username.includes(q) || (u.displayName || '').toLowerCase().includes(q)).slice(0, 20).map((u) => profileView(u.id, uid));
      const posts = all().filter((p) => shown(p, uid) && ((p.tag || '').toLowerCase().includes(q) || p.text.toLowerCase().includes(q))).slice(0, 40).map((p) => view(p, uid));
      return { users, posts };
    });

    on('reads:activity', () => {
      const x = U();
      const list = (x.act[uid] || []).filter((a) => alive(a.from) && !blocked(uid, a.from)).slice(-100).reverse();
      const seen = x.seen[uid] || 0;
      x.seen[uid] = Date.now();
      store.touch();
      return {
        items: list.map((a) => {
          const p = a.post && U().posts[a.post];
          return { id: a.id, kind: a.kind, at: a.at, from: pub(a.from), post: p && !p.deleted ? { id: p.id, text: p.text.slice(0, 140), image: p.images?.[0] || null } : null, isNew: a.at > seen, iFollow: iFollow(uid, a.from) };
        }),
      };
    });

    on('reads:report', (d) => {
      const p = post(d.id);
      if (p.uid === uid) fail("You can't report your own read.");
      const author = D.users[p.uid];
      safety.createTicket({
        kind: 'report', category: 'unreads', reporterId: uid, subject: 'UnReads read',
        target: { type: 'messages', channelId: null, messages: [{ id: p.id, author: { id: author.id, username: author.username, displayName: author.displayName || null, avatar: author.avatar || null }, content: p.text, attachments: (p.images || []).map((url) => ({ url, name: 'picture', type: 'image/webp' })), createdAt: p.at }] },
      }, str(d.reason, 1000) || 'Reported a read on UnReads.');
      return { ok: true };
    });
  }

  countReplies();
  return {
    attach,
    joined,
    /** an account is deleted: its reads go with it */
    removeUser(id) {
      const x = U();
      for (const p of Object.values(x.posts)) if (p.uid === id) { p.deleted = true; p.text = ''; p.images = []; }
      delete x.p[id]; delete x.follow[id]; delete x.act[id]; delete x.seen[id];
      for (const f of Object.values(x.follow)) delete f[id];
      dirty();
    },
  };
};
