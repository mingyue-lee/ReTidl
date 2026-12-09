// What each person wants to be told about (Settings → Notifications): per kind of thing, in ReTidl (the bell's list
// and the pop-up) and on their phone (push). Everything is on until switched off.
//   users[id].notifPrefs = { [cat]: { app: false?, push: false? } }   (only what was switched off is kept)
const CATS = {
  likes: { kinds: ['rs_like', 'rs_save', 'clip_like', 'comment_like', 'story_like', 'profile_like'], app: true },
  comments: { kinds: ['rs_comment', 'clip_comment', 'comment_reply'], app: true },
  reposts: { kinds: ['clip_repost'], app: true },
  mentions: { kinds: ['story_mention', 'clip_mention', 'bio_mention'], app: true },
  follows: { kinds: ['follow'], app: true },
  friends: { kinds: ['friend_request', 'friend_accept', 'live', 'lives_open'], app: true },
  clips: { kinds: ['clip_approved', 'clip_rejected', 'clip_censored'], app: true },
  rewards: { kinds: ['creator_prize', 'creator_milestone', 'mod_of_month'], app: true },
  unreads: { kinds: ['unreads_activity'], app: true },
  // (messages: only pushes; in the app they are the chats themselves)
  dms: { kinds: [], app: false },
  mentionsServer: { kinds: [], app: false },
  everyone: { kinds: [], app: false },
};
const BY_KIND = {};
for (const [cat, c] of Object.entries(CATS)) for (const k of c.kinds) BY_KIND[k] = cat;

/** may `u` be told about a `kind` (or a category) here: 'app' or 'push' */
function allowed(u, kindOrCat, where) {
  const cat = CATS[kindOrCat] ? kindOrCat : BY_KIND[kindOrCat];
  if (!cat || !u) return true;
  return u.notifPrefs?.[cat]?.[where] !== false;
}

function attach(D, store, socket, on, uid) {
  on('notif:prefs', () => {
    const p = D.users[uid].notifPrefs || {};
    return { cats: Object.entries(CATS).map(([k, c]) => ({ key: k, app: c.app ? p[k]?.app !== false : null, push: p[k]?.push !== false })), quietWhenPC: !!D.users[uid].quietWhenPC };
  });
  on('notif:quietpc', (d) => {
    const u = D.users[uid];
    if (d?.on) u.quietWhenPC = true; else delete u.quietWhenPC;
    store.save();
    return { ok: true };
  });
  on('notif:prefs:set', (d) => {
    const cat = String(d.cat || '');
    const where = d.where === 'app' ? 'app' : 'push';
    if (!CATS[cat] || (where === 'app' && !CATS[cat].app)) return { error: 'Unknown setting.' };
    const u = D.users[uid];
    const p = (u.notifPrefs ||= {});
    const x = (p[cat] ||= {});
    if (d.on) delete x[where]; else x[where] = false;
    if (!Object.keys(x).length) delete p[cat];
    if (!Object.keys(p).length) delete u.notifPrefs;
    store.save();
    return { ok: true };
  });
}

module.exports = { CATS, allowed, attach };
