// IRL (Sosyal → IRL): photo dumps of yourself and your real life: up to 10 photos (camera or gallery) with a caption,
// seen by everyone in your own age group (13-15, 16-17, 18+, server/friendtidl.js groupOf; never across groups).
// Likes and comments; reports (3 different people hide a post until staff look); your own can be deleted.
//   D.irl[id] = { id, uid, photos: [url], title, caption, music?, at, likes: { uid: at }, comments: [{ id, uid, text, at }], reports: { uid: at }, hidden, deleted }
//   music = { id, name, artist, icon, start, volume }: a song like a clip's (Deezer's preview through /musicpreview)
const PHOTOS_MAX = 10;
const CAPTION_MAX = 300;
const TITLE_MAX = 80;
const COMMENT_MAX = 300;
const POSTS_PER_DAY = 10;
const PAGE = 15;
const REPORTS_TO_HIDE = 3;
const UNCLAIMED = /^ut_[a-f0-9]{32}$/; // (people from UnTidl not connected yet: shown as "Unclaimed UnTidl profile", index.js unclaimedPub)

module.exports = function irl({ D, store, fail, str, pub, rels, groupOf, ageOf, clips, notify, safety, imageData }) {
  D.irl ||= {};
  const blocked = (a, b) => rels(a)?.[b] === 'blocked' || rels(b)?.[a] === 'blocked';
  const alive = (u) => u && !u.deleted && !u.deactivated && !u.underage && !(u.bannedUntil && u.bannedUntil > Date.now());
  /** may `uid` see this post */
  const canSee = (uid, p, g = groupOf(uid)) => !!p && !p.deleted && (!p.hidden || p.uid === uid || safety.can?.(uid, 'ban') || safety.can?.(uid, 'deleteMessages')) && alive(D.users[p.uid])
    && (p.uid === uid || (g && groupOf(p.uid) === g && !blocked(uid, p.uid)));
  const count = (o) => { let n = 0; for (const _ in o || {}) n++; return n; };
  const num = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d);
  /** a song, the same shape as a clip's (server/clips.js songOf) */
  const songOf = (m) => {
    const id = Math.round(Number(m?.id));
    if (!m || !Number.isSafeInteger(id) || id <= 0) return null;
    return {
      id, name: str(m.name, 80) || '?', artist: str(m.artist, 60), icon: typeof m.icon === 'string' && /^\/musicart\/[a-f0-9]{32}\.jpg$/.test(m.icon) ? m.icon : null,
      start: Math.round(num(m.start, 0, 29, 0) * 10) / 10, volume: Math.round(num(m.volume, 0, 1, 0.8) * 100) / 100,
    };
  };
  const view = (p, uid) => ({
    id: p.id, user: pub(p.uid), photos: p.photos, title: p.title || '', caption: p.caption, music: p.music || null, at: p.at,
    likes: count(p.likes), liked: !!p.likes?.[uid], comments: (p.comments || []).filter((c) => !blocked(uid, c.uid)).length,
    mine: p.uid === uid, ...(p.hidden ? { hidden: true } : {}),
  });
  const get = (id) => { const p = D.irl[String(id || '')]; if (!p || p.deleted) fail('This post is gone.'); return p; };

  function attach(socket, on, uid) {
    // the feed: your age group's newest first (and yours); before: an older page
    on('irl:feed', (d) => {
      const u = D.users[uid];
      const g = groupOf(uid);
      if (!g) return { needBirth: !u.birthDate, tooYoung: !!u.birthDate, posts: [] };
      const before = Number(d?.before) || Infinity;
      const list = Object.values(D.irl).filter((p) => p.at < before && canSee(uid, p, g)).sort((a, b) => b.at - a.at).slice(0, PAGE);
      return { posts: list.map((p) => view(p, uid)), more: list.length === PAGE, group: g };
    });
    // someone's IRL posts (their profile), when you're in the same age group
    on('irl:user', (d) => {
      const other = String(d?.userId || '');
      const g = groupOf(uid);
      const list = Object.values(D.irl).filter((p) => p.uid === other && canSee(uid, p, g)).sort((a, b) => b.at - a.at).slice(0, 60);
      return { posts: list.map((p) => view(p, uid)) };
    });
    on('irl:post', (d) => {
      const u = D.users[uid];
      safety.checkNotMuted?.(uid);
      if (!groupOf(uid)) fail(u.birthDate ? 'IRL is for 13 and over.' : 'Add your date of birth first.');
      const day = new Date().toISOString().slice(0, 10);
      const today = Object.values(D.irl).filter((p) => p.uid === uid && !p.deleted && new Date(p.at).toISOString().slice(0, 10) === day).length;
      if (today >= POSTS_PER_DAY) fail("That's all the IRL posts for today. Post again tomorrow!");
      const photos = [...new Set((Array.isArray(d.photos) ? d.photos : []).map(String))].filter((x) => clips.ownsPhoto(x, uid)).slice(0, PHOTOS_MAX);
      if (!photos.length) fail('Choose at least one photo.');
      const music = songOf(d.music);
      const p = { id: String(Date.now().toString(36) + Math.random().toString(36).slice(2, 8)), uid, photos, title: str(d.title, TITLE_MAX).replace(/\s+/g, ' ').trim(), caption: str(d.caption, CAPTION_MAX).replace(/\n{3,}/g, '\n\n'), ...(music ? { music } : {}), at: Date.now(), likes: {}, comments: [], reports: {} };
      for (const x of photos) clips.takePhoto(x);
      D.irl[p.id] = p;
      store.save();
      return { post: view(p, uid) };
    });
    on('irl:like', (d) => {
      const p = get(d.id);
      if (!canSee(uid, p)) fail('This post is gone.');
      p.likes ||= {};
      if (p.likes[uid]) delete p.likes[uid];
      else { p.likes[uid] = Date.now(); if (p.uid !== uid) try { notify?.add(p.uid, 'irl_like', uid, { irl: p.id }); } catch { /* extra */ } }
      store.save();
      return { likes: count(p.likes), liked: !!p.likes[uid] };
    });
    on('irl:comments', (d) => {
      const p = get(d.id);
      if (!canSee(uid, p)) fail('This post is gone.');
      return { comments: (p.comments || []).filter((c) => !blocked(uid, c.uid) && (UNCLAIMED.test(c.uid) || alive(D.users[c.uid]))).map((c) => ({ ...c, user: pub(c.uid), mine: c.uid === uid })) };
    });
    on('irl:comment', (d) => {
      const p = get(d.id);
      if (!canSee(uid, p)) fail('This post is gone.');
      safety.checkNotMuted?.(uid);
      const text = str(d.text, COMMENT_MAX);
      if (!text) fail('Write something.');
      const c = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), uid, text, at: Date.now() };
      (p.comments ||= []).push(c);
      if (p.comments.length > 500) p.comments.shift();
      if (p.uid !== uid) try { notify?.add(p.uid, 'irl_comment', uid, { irl: p.id }, { text: text.slice(0, 80) }); } catch { /* extra */ }
      store.save();
      return { comment: { ...c, user: pub(uid), mine: true } };
    });
    on('irl:uncomment', (d) => {
      const p = get(d.id);
      const i = (p.comments || []).findIndex((c) => c.id === d.commentId && (c.uid === uid || p.uid === uid || safety.can?.(uid, 'ban')));
      if (i < 0) fail('Comment not found.');
      p.comments.splice(i, 1);
      store.save();
      return { ok: true };
    });
    on('irl:delete', (d) => {
      const p = get(d.id);
      const staff = p.uid !== uid;
      if (staff && !safety.can?.(uid, 'ban') && !safety.can?.(uid, 'deleteMessages')) fail("You can't delete this.");
      p.deleted = Date.now();
      if (staff) safety.log?.(uid, 'irl_delete', 'user', p.uid, '', p.caption || p.id);
      store.save();
      return { ok: true };
    });
    // reported: 3 different people hide it until staff look (the report itself goes to staff as a ticket from the app)
    on('irl:report', (d) => {
      const p = get(d.id);
      if (p.uid === uid) fail("You can't report your own post.");
      (p.reports ||= {})[uid] = Date.now();
      if (count(p.reports) >= REPORTS_TO_HIDE && !p.hidden) { p.hidden = Date.now(); safety.log?.('system', 'irl_hidden', 'user', p.uid, 'IRL reports', p.id); }
      store.save();
      return { ok: true };
    });
  }
  return { attach };
};
