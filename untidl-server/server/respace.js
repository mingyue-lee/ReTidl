// ReSpace: pictures to discover and save into boards (a pin board app inside ReTidl, its own little world like UnReads).
// A pin is one picture with a title, a description, an optional link and tags; anyone can like it, comment on it (and
// reply to and like comments) and save it into one of their boards. Boards can be secret (only you see them).
// The home feed ranks pins by what's popular and new, and leans towards the tags of what you saved before; a board's
// chip on top shows ideas like what's in that board. Reports: 3 different people hide a pin until staff look.
//   D.respace = { pins: { id: Pin }, boards: { id: Board } }
//   Pin   = { id, uid, image, w, h, title, desc, link, tags: [], at, likes: { uid: at }, saved: { uid: at },
//             comments: [{ id, uid, text, at, likes: { uid: at }, replyTo? }], reports: { uid: at }, hidden?, deleted? }
//   Board = { id, uid, name, desc, secret, pins: [{ id, at }], at }
const TITLE_MAX = 100;
const DESC_MAX = 500;
const COMMENT_MAX = 500;
const TAGS_MAX = 10;
const PINS_PER_DAY = 60;
const BOARDS_MAX = 200;
const BOARD_PINS_MAX = 2000;
const PAGE = 30;
const REPORTS_TO_HIDE = 3;

module.exports = function respace({ D, store, fail, str, pub, rels, clips, notify, safety, follows }) {
  D.respace ||= {};
  D.respace.pins ||= {};
  D.respace.boards ||= {};
  const P = D.respace.pins, B = D.respace.boards;
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const blocked = (a, b) => rels(a)?.[b] === 'blocked' || rels(b)?.[a] === 'blocked';
  const alive = (u) => u && !u.deleted && !u.deactivated && !u.underage && !(u.bannedUntil && u.bannedUntil > Date.now());
  const staff = (uid) => !!(safety.can?.(uid, 'ban') || safety.can?.(uid, 'deleteMessages'));
  const count = (o) => { let n = 0; for (const _ in o || {}) n++; return n; };
  const canSee = (uid, p) => !!p && !p.deleted && alive(D.users[p.uid]) && (p.uid === uid || (!p.hidden && !blocked(uid, p.uid)) || staff(uid));
  const canSeeBoard = (uid, b) => !!b && (b.uid === uid || (!b.secret && alive(D.users[b.uid]) && !blocked(uid, b.uid)));
  const getPin = (uid, id) => { const p = P[String(id || '')]; if (!canSee(uid, p)) fail('This pin is gone.'); return p; };
  const myBoard = (uid, id) => { const b = B[String(id || '')]; if (!b || b.uid !== uid) fail('Board not found.'); return b; };
  const boardsOf = (uid) => Object.values(B).filter((b) => b.uid === uid).sort((a, b) => (b.pins.at(-1)?.at || b.at) - (a.pins.at(-1)?.at || a.at));

  /** words for tags: #tags in the text, plus the tags typed in */
  const tagsOf = (list, ...texts) => {
    const out = new Set();
    for (const x of Array.isArray(list) ? list : String(list || '').split(/[,\s]+/)) {
      const w = String(x || '').toLowerCase().replace(/^#/, '').replace(/[^\p{L}\p{N}_-]/gu, '').slice(0, 30);
      if (w.length >= 2) out.add(w);
    }
    for (const t of texts) for (const m of String(t || '').matchAll(/#([\p{L}\p{N}_]{2,30})/gu)) out.add(m[1].toLowerCase());
    return [...out].slice(0, TAGS_MAX);
  };
  /** the words of a pin, to match a search or a board */
  const wordsOf = (p) => new Set([...(p.tags || []), ...`${p.title} ${p.desc}`.toLowerCase().split(/[^\p{L}\p{N}_]+/u).filter((w) => w.length >= 3)]);
  const linkOf = (v) => { const s = str(v, 400).trim(); return /^https?:\/\/[^\s<>"]+\.[^\s<>"]+$/i.test(s) ? s : ''; };

  const view = (p, uid) => ({
    id: p.id, user: pub(p.uid), image: p.image, w: p.w, h: p.h, title: p.title || '', desc: p.desc || '', link: p.link || '', tags: p.tags || [], at: p.at,
    likes: count(p.likes), liked: !!p.likes?.[uid], saves: count(p.saved), saved: !!p.saved?.[uid],
    comments: (p.comments || []).filter((c) => !blocked(uid, c.uid)).length, mine: p.uid === uid, ...(p.hidden ? { hidden: true } : {}),
  });
  const boardView = (b, uid) => {
    const pins = b.pins.map((x) => P[x.id]).filter((p) => canSee(uid, p));
    return { id: b.id, name: b.name, desc: b.desc || '', secret: !!b.secret, mine: b.uid === uid, user: pub(b.uid), count: pins.length, at: b.at,
      covers: pins.slice(-3).reverse().map((p) => p.image) };
  };
  const commentView = (c, uid) => ({ id: c.id, text: c.text, at: c.at, user: pub(c.uid), mine: c.uid === uid, likes: count(c.likes), liked: !!c.likes?.[uid], ...(c.replyTo ? { replyTo: c.replyTo } : {}) });

  /** how good a pin is right now: likes, saves and comments, fading with age */
  const score = (p, now = Date.now()) => {
    const hours = (now - p.at) / 3.6e6;
    return (1 + count(p.likes) + 3 * count(p.saved) + 0.5 * (p.comments?.length || 0)) / Math.pow(hours + 6, 0.9);
  };
  /** the tags someone cares about: from what they saved and posted (newest count most) */
  const interests = (uid) => {
    const w = new Map();
    let i = 0;
    for (const b of boardsOf(uid)) for (const x of b.pins.slice(-60)) { const p = P[x.id]; if (p) for (const t of p.tags || []) w.set(t, (w.get(t) || 0) + 1 / (1 + i * 0.01)); i++; }
    return w;
  };
  const overlap = (p, w) => { let s = 0; for (const t of p.tags || []) s += w.get(t) || 0; return s; };

  function attach(socket, on, uid) {
    // the home feed (or a search, or ideas for one of your boards): a page of pins from `offset`
    on('rs:feed', (d) => {
      const offset = Math.max(0, Math.min(5000, Math.round(Number(d?.offset) || 0)));
      const q = str(d?.q, 80).toLowerCase().trim();
      let list = Object.values(P).filter((p) => canSee(uid, p) && !p.hidden);
      let rank;
      if (q) {
        const words = q.replace(/^#/, '').split(/\s+/).filter(Boolean);
        list = list.filter((p) => { const hay = `${p.title} ${p.desc} ${(p.tags || []).join(' ')} ${pub(p.uid)?.username || ''}`.toLowerCase(); return words.every((x) => hay.includes(x)); });
        rank = (p) => score(p) + ((p.tags || []).some((t) => words.includes(t)) ? 1 : 0);
      } else if (d?.board) {
        const b = B[String(d.board)];
        if (!canSeeBoard(uid, b)) fail('Board not found.');
        const w = new Map();
        const own = new Set(b.pins.map((x) => x.id));
        for (const x of b.pins) for (const t of P[x.id]?.tags || []) w.set(t, (w.get(t) || 0) + 1);
        for (const t of b.name.toLowerCase().split(/\s+/)) if (t.length >= 2) w.set(t, (w.get(t) || 0) + 3);
        list = list.filter((p) => !own.has(p.id) && (overlap(p, w) > 0 || [...wordsOf(p)].some((x) => w.has(x))));
        rank = (p) => overlap(p, w) * 2 + score(p);
      } else {
        const w = interests(uid);
        rank = (p) => score(p) * (1 + Math.min(3, overlap(p, w) * 0.3)) + (p.uid === uid && Date.now() - p.at < 3e5 ? 100 : 0);
      }
      const ranked = list.map((p) => [rank(p), p]).sort((a, b) => b[0] - a[0]).slice(offset, offset + PAGE).map((x) => x[1]);
      return { pins: ranked.map((p) => view(p, uid)), more: ranked.length === PAGE };
    });
    // Search: the most used tags, each with a picture
    on('rs:tags', () => {
      const n = new Map();
      for (const p of Object.values(P)) if (canSee(uid, p) && !p.hidden) for (const t of p.tags || []) { const x = n.get(t) || { tag: t, count: 0, best: null, s: -1 }; x.count++; const sc = score(p); if (sc > x.s) { x.s = sc; x.best = p.image; } n.set(t, x); }
      return { tags: [...n.values()].sort((a, b) => b.count - a.count).slice(0, 24).map((x) => ({ tag: x.tag, count: x.count, image: x.best })) };
    });
    // the chips on top: your boards
    on('rs:me', () => ({ boards: boardsOf(uid).map((b) => boardView(b, uid)), last: D.users[uid].rsBoard && B[D.users[uid].rsBoard]?.uid === uid ? D.users[uid].rsBoard : boardsOf(uid)[0]?.id || null }));
    // one pin, with "more like this" under it
    on('rs:pin', (d) => {
      const p = getPin(uid, d?.id);
      const w = new Map((p.tags || []).map((t) => [t, 2]));
      for (const x of wordsOf(p)) if (!w.has(x)) w.set(x, 1);
      const like = Object.values(P).filter((x) => x.id !== p.id && canSee(uid, x) && !x.hidden)
        .map((x) => { let s = 0; for (const t of wordsOf(x)) s += w.get(t) || 0; if (x.uid === p.uid) s += 0.5; return [s * 2 + score(x), x]; })
        .sort((a, b) => b[0] - a[0]).slice(0, 40).map((x) => x[1]);
      return { pin: view(p, uid), more: like.map((x) => view(x, uid)), follow: follows?.info(p.uid, uid) || null };
    });
    on('rs:post', (d) => {
      safety.checkNotMuted?.(uid);
      const day = Date.now() - 864e5;
      if (Object.values(P).filter((p) => p.uid === uid && p.at > day).length >= PINS_PER_DAY) fail("That's all the pins for today. Post again tomorrow!");
      const image = String(d?.image || '');
      if (!clips.ownsPhoto(image, uid)) fail('Choose a picture first.');
      const w = Math.round(Number(d.w)), h = Math.round(Number(d.h));
      const title = str(d.title, TITLE_MAX).replace(/\s+/g, ' ').trim(), desc = str(d.desc, DESC_MAX).replace(/\n{3,}/g, '\n\n').trim();
      const p = {
        id: newId(), uid, image, w: w > 0 && w < 20000 ? w : 1000, h: h > 0 && h < 20000 ? h : 1000, title, desc, link: linkOf(d.link),
        tags: tagsOf(d.tags, title, desc), at: Date.now(), likes: {}, saved: {}, comments: [],
      };
      clips.takePhoto(image);
      P[p.id] = p;
      if (d.board) { const b = B[String(d.board)]; if (b && b.uid === uid) { b.pins.push({ id: p.id, at: Date.now() }); p.saved[uid] = Date.now(); } }
      store.save();
      return { pin: view(p, uid) };
    });
    on('rs:edit', (d) => {
      const p = getPin(uid, d?.id);
      if (p.uid !== uid) fail("You can't edit this.");
      p.title = str(d.title, TITLE_MAX).replace(/\s+/g, ' ').trim();
      p.desc = str(d.desc, DESC_MAX).replace(/\n{3,}/g, '\n\n').trim();
      p.link = linkOf(d.link);
      p.tags = tagsOf(d.tags, p.title, p.desc);
      store.save();
      return { pin: view(p, uid) };
    });
    on('rs:like', (d) => {
      const p = getPin(uid, d?.id);
      p.likes ||= {};
      if (p.likes[uid]) delete p.likes[uid];
      else { p.likes[uid] = Date.now(); try { notify?.add(p.uid, 'rs_like', uid, { pin: p.id }); } catch { /* extra */ } }
      store.save();
      return { likes: count(p.likes), liked: !!p.likes[uid] };
    });
    // save into a board (again: take it out of that board)
    on('rs:save', (d) => {
      const p = getPin(uid, d?.id);
      const b = myBoard(uid, d?.board);
      const i = b.pins.findIndex((x) => x.id === p.id);
      if (i >= 0) b.pins.splice(i, 1);
      else {
        if (b.pins.length >= BOARD_PINS_MAX) fail('This board is full. Make a new one!');
        b.pins.push({ id: p.id, at: Date.now() });
        try { notify?.add(p.uid, 'rs_save', uid, { pin: p.id }, { text: b.secret ? '' : b.name }); } catch { /* extra */ }
      }
      p.saved ||= {};
      if (boardsOf(uid).some((x) => x.pins.some((y) => y.id === p.id))) p.saved[uid] ||= Date.now();
      else delete p.saved[uid];
      D.users[uid].rsBoard = b.id;
      store.save();
      return { saved: !!p.saved[uid], saves: count(p.saved), inBoard: i < 0, board: boardView(b, uid) };
    });
    // which of my boards have this pin
    on('rs:savedIn', (d) => {
      const id = String(d?.id || '');
      return { boards: boardsOf(uid).filter((b) => b.pins.some((x) => x.id === id)).map((b) => b.id) };
    });
    on('rs:comments', (d) => {
      const p = getPin(uid, d?.id);
      return { comments: (p.comments || []).filter((c) => !blocked(uid, c.uid) && alive(D.users[c.uid])).map((c) => commentView(c, uid)) };
    });
    on('rs:comment', (d) => {
      const p = getPin(uid, d?.id);
      safety.checkNotMuted?.(uid);
      const text = str(d.text, COMMENT_MAX).trim();
      if (!text) fail('Write something.');
      const to = d.replyTo && (p.comments || []).find((c) => c.id === d.replyTo);
      const c = { id: newId(), uid, text, at: Date.now(), likes: {}, ...(to ? { replyTo: to.replyTo || to.id } : {}) };
      (p.comments ||= []).push(c);
      if (p.comments.length > 1000) p.comments.shift();
      try {
        notify?.add(p.uid, 'rs_comment', uid, { pin: p.id }, { text: text.slice(0, 80) });
        if (to && to.uid !== p.uid) notify?.add(to.uid, 'rs_comment', uid, { pin: p.id }, { text: text.slice(0, 80) });
      } catch { /* extra */ }
      store.save();
      return { comment: commentView(c, uid) };
    });
    on('rs:likeComment', (d) => {
      const p = getPin(uid, d?.id);
      const c = (p.comments || []).find((x) => x.id === d.commentId);
      if (!c) fail('Comment not found.');
      c.likes ||= {};
      if (c.likes[uid]) delete c.likes[uid]; else c.likes[uid] = Date.now();
      store.save();
      return { likes: count(c.likes), liked: !!c.likes[uid] };
    });
    on('rs:uncomment', (d) => {
      const p = getPin(uid, d?.id);
      const i = (p.comments || []).findIndex((c) => c.id === d.commentId && (c.uid === uid || p.uid === uid || staff(uid)));
      if (i < 0) fail('Comment not found.');
      const gone = p.comments[i].id;
      p.comments = p.comments.filter((c) => c.id !== gone && c.replyTo !== gone);
      store.save();
      return { ok: true };
    });
    on('rs:delete', (d) => {
      const p = getPin(uid, d?.id);
      if (p.uid !== uid && !staff(uid)) fail("You can't delete this.");
      p.deleted = Date.now();
      if (p.uid !== uid) safety.log?.(uid, 'respace_delete', 'user', p.uid, '', p.title || p.id);
      store.save();
      return { ok: true };
    });
    on('rs:report', (d) => {
      const p = getPin(uid, d?.id);
      if (p.uid === uid) fail("You can't report your own pin.");
      (p.reports ||= {})[uid] = Date.now();
      if (count(p.reports) >= REPORTS_TO_HIDE && !p.hidden) { p.hidden = Date.now(); safety.log?.('system', 'respace_hidden', 'user', p.uid, 'ReSpace reports', p.id); }
      store.save();
      return { ok: true };
    });

    // ---------------------------------------------------------------- boards
    on('rs:boardNew', (d) => {
      const name = str(d?.name, 50).replace(/\s+/g, ' ').trim();
      if (!name) fail('Give your board a name.');
      if (boardsOf(uid).length >= BOARDS_MAX) fail('You have too many boards.');
      if (boardsOf(uid).some((b) => b.name.toLowerCase() === name.toLowerCase())) fail('You already have a board with this name.');
      const b = { id: newId(), uid, name, desc: str(d.desc, 300).trim(), secret: !!d.secret, pins: [], at: Date.now() };
      B[b.id] = b;
      D.users[uid].rsBoard = b.id;
      store.save();
      return { board: boardView(b, uid) };
    });
    on('rs:boardEdit', (d) => {
      const b = myBoard(uid, d?.id);
      const name = str(d.name, 50).replace(/\s+/g, ' ').trim();
      if (!name) fail('Give your board a name.');
      if (boardsOf(uid).some((x) => x.id !== b.id && x.name.toLowerCase() === name.toLowerCase())) fail('You already have a board with this name.');
      Object.assign(b, { name, desc: str(d.desc, 300).trim(), secret: !!d.secret });
      store.save();
      return { board: boardView(b, uid) };
    });
    on('rs:boardDelete', (d) => {
      const b = myBoard(uid, d?.id);
      delete B[b.id];
      for (const x of b.pins) { const p = P[x.id]; if (p && !boardsOf(uid).some((o) => o.pins.some((y) => y.id === p.id))) delete p.saved?.[uid]; }
      store.save();
      return { ok: true };
    });
    on('rs:board', (d) => {
      const b = B[String(d?.id || '')];
      if (!canSeeBoard(uid, b)) fail('Board not found.');
      const pins = b.pins.slice().reverse().map((x) => P[x.id]).filter((p) => canSee(uid, p));
      return { board: boardView(b, uid), pins: pins.map((p) => view(p, uid)) };
    });
    // someone's ReSpace: the pins they made and their boards
    on('rs:user', (d) => {
      const id = String(d?.userId || uid);
      const u = D.users[id];
      if (!alive(u) || (id !== uid && blocked(uid, id))) fail('User not found.');
      const created = Object.values(P).filter((p) => p.uid === id && canSee(uid, p)).sort((a, b) => b.at - a.at).slice(0, 300);
      const boards = boardsOf(id).filter((b) => canSeeBoard(uid, b));
      const saves = boards.reduce((n, b) => n + b.pins.length, 0);
      return { user: pub(id), created: created.map((p) => view(p, uid)), boards: boards.map((b) => boardView(b, uid)), saves, me: id === uid,
        follow: follows?.info(id, uid) || null };
    });
  }
  return { attach };
};
