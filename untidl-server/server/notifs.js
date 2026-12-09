// Notifications: what other people did with your things, in one list (Home → Notifications).
//   D.notifs[uid] = [{ id, kind, from, at, clip?, comment?, story?, text? }]   oldest first, the last 150, 30 days at most
//   D.users[uid].notifSeen = when the list was last opened (newer ones are "unread")
// Kinds: clip_like, clip_repost, clip_comment, comment_reply, comment_like, clip_approved, clip_rejected,
//        friend_request, friend_accept, profile_like, story_like, story_mention, bio_mention
// Taking something back (unliking, un-reposting) takes its notification back too.
const MAX = 150;
const KEEP_MS = 30 * 86400e3;
// the same person doing the same thing to the same thing again (like, unlike, like): one entry, moved to the top
const ONCE = new Set(['rs_like', 'rs_save', 'unreads_activity', 'follow', 'clip_like', 'clip_repost', 'comment_like', 'friend_request', 'friend_accept', 'profile_like', 'story_like', 'bio_mention', 'clip_approved', 'clip_rejected']);

const prefs = require('./notifprefs'); // (Settings → Notifications: what each person wants, here and on their phone)

module.exports = function notifs({ D, store, io, pub, rels, clipBrief, push }) {
  D.notifs ||= {};
  const same = (n, kind, from, ref) => n.kind === kind && (n.from || null) === (from || null) && (n.clip || null) === (ref.clip || null) && (n.comment || null) === (ref.comment || null) && (n.story || null) === (ref.story || null) && (n.pin || null) === (ref.pin || null);
  const seenAt = (uid) => D.users[uid]?.notifSeen || 0;
  const unread = (uid) => (D.notifs[uid] || []).filter((n) => n.at > seenAt(uid)).length;
  const view = (uid, n) => {
    const u = n.from ? pub(n.from) : null;
    const clip = n.clip ? clipBrief(n.clip) : null;
    return {
      id: n.id, kind: n.kind, at: n.at, unread: n.at > seenAt(uid),
      ...(u ? { user: u } : {}), ...(n.clip ? { clip: clip ? { id: clip.id, thumb: clip.thumb, caption: clip.caption } : { id: n.clip, gone: true } } : {}),
      ...(n.comment ? { comment: n.comment } : {}), ...(n.story ? { story: n.story } : {}), ...(n.live ? { live: n.live } : {}), ...(n.text ? { text: n.text } : {}), ...(n.pin ? { pin: n.pin } : {}),
    };
  };

  /** tell `to` that `from` did `kind` (ref: { clip, comment, story }, extra: { text }) */
  function add(to, kind, from, ref = {}, extra = {}) {
    try {
      if (!to || (from && to === from) || !D.users[to] || D.users[to].deleted) return;
      if (from && (!D.users[from] || rels(to)[from] === 'blocked' || rels(from)[to] === 'blocked')) return;
      if (!prefs.allowed(D.users[to], kind, 'app')) return; // (switched off: not told at all)
      const list = (D.notifs[to] ||= []);
      if (ONCE.has(kind)) { const i = list.findIndex((n) => same(n, kind, from, ref)); if (i >= 0) list.splice(i, 1); }
      const n = { id: store.id(), kind, ...(from ? { from } : {}), at: Date.now(), ...ref, ...(extra.text ? { text: String(extra.text).slice(0, 160) } : {}) };
      list.push(n);
      const old = Date.now() - KEEP_MS;
      while (list.length > MAX || (list.length && list[0].at < old)) list.shift();
      store.touch();
      io.to('user:' + to).emit('notif', { item: view(to, n), unread: unread(to) });
      if (prefs.allowed(D.users[to], kind, 'push')) push?.notif(to, n); // (their phones, when the app isn't open: server/push.js)
    } catch (e) { console.warn('[notifs]', e.message); }
  }
  /** take it back (an unlike, an un-repost, a request withdrawn) */
  function remove(to, kind, from, ref = {}) {
    const list = D.notifs[to];
    if (!list) return;
    const i = list.findIndex((n) => same(n, kind, from, ref));
    if (i < 0) return;
    const [n] = list.splice(i, 1);
    store.touch();
    io.to('user:' + to).emit('notif:remove', { id: n.id, unread: unread(to) });
  }

  function attach(socket, on, uid) {
    on('notifs:list', () => {
      const list = (D.notifs[uid] || []).filter((n) => !n.from || (D.users[n.from] && rels(uid)[n.from] !== 'blocked'));
      return { items: list.slice(-100).reverse().map((n) => view(uid, n)) };
    });
    // the list was looked at: nothing unread any more (on every device)
    on('notifs:seen', () => {
      if (!D.users[uid]) return;
      D.users[uid].notifSeen = Date.now();
      store.touch();
      io.to('user:' + uid).emit('notif:unread', { unread: 0 });
    });
  }

  return { add, remove, unread, attach, removeUser: (uid) => { delete D.notifs[uid]; } };
};
