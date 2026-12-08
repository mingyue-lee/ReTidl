// Following: one-way, next to friends (which stay as they are). You follow someone to see their clips in Clips →
// Following and higher up in For You; they don't have to follow back or accept anything.
//   D.follows[uid] = { otherId: at }   who uid follows (who follows uid is worked out once at start: `followers`)
// Blocking (either way) ends the follows between the two; a deleted account's follows go with it.
module.exports = function follows({ D, store, fail, pub, rels, notify, safety, privacyOf, canSee = () => true }) {
  D.follows ||= {};
  const followers = new Map(); // uid -> Set of who follows them
  const fans = (id) => followers.get(id) || followers.set(id, new Set()).get(id);
  for (const [a, m] of Object.entries(D.follows)) for (const b of Object.keys(m)) fans(b).add(a);

  const isFollowing = (a, b) => !!D.follows[a]?.[b];
  const followingOf = (uid) => Object.keys(D.follows[uid] || {});
  const blocked = (a, b) => rels(a)[b] === 'blocked' || rels(b)[a] === 'blocked';
  const alive = (id) => D.users[id] && !D.users[id].deleted;

  function set(a, b, on) {
    if (on) { (D.follows[a] ||= {})[b] = Date.now(); fans(b).add(a); }
    else { if (D.follows[a]) { delete D.follows[a][b]; if (!Object.keys(D.follows[a]).length) delete D.follows[a]; } followers.get(b)?.delete(a); }
    store.touch();
  }
  /** what a profile shows: how many follow them, how many they follow, and between you and them */
  // who may follow them (their privacy setting: everyone, friends only, or nobody)
  const mayFollow = (viewer, id) => {
    const mode = privacyOf?.(D.users[id]).follow || 'everyone';
    return mode === 'everyone' || (mode === 'friends' && rels(id)[viewer] === 'friend');
  };
  const info = (id, viewer) => ({
    followers: [...(followers.get(id) || [])].filter(alive).length, following: followingOf(id).filter(alive).length,
    iFollow: isFollowing(viewer, id), followsMe: isFollowing(id, viewer), canFollow: viewer !== id && mayFollow(viewer, id),
  });

  function attach(socket, on, uid) {
    on('follow:set', (d) => {
      const t = D.users[d.userId];
      if (!t || t.deleted || t.id === uid) fail('User not found.');
      if (d.on) {
        if (blocked(uid, t.id)) fail("You can't follow this person.");
        if (!mayFollow(uid, t.id) && !isFollowing(uid, t.id)) fail(privacyOf?.(t).follow === 'friends' ? 'Only their friends can follow them.' : "This person doesn't accept followers.");
        safety.checkNotMuted(uid);
        if (followingOf(uid).length >= 2000) fail('You follow a lot of people already.');
        if (!isFollowing(uid, t.id)) { set(uid, t.id, true); notify?.add(t.id, 'follow', uid); }
      } else if (isFollowing(uid, t.id)) { set(uid, t.id, false); notify?.remove(t.id, 'follow', uid); }
      return info(t.id, uid);
    });
    on('follow:info', (d) => (D.users[d.userId] ? info(d.userId, uid) : fail('User not found.')));
    // the people behind the numbers (people either side blocked are left out)
    on('follow:list', (d) => {
      if (!D.users[d.userId]) fail('User not found.');
      if (!canSee(uid, d.userId)) return { users: [], private: true }; // (a private profile: its lists too)
      const ids = d.which === 'following' ? followingOf(d.userId) : [...(followers.get(d.userId) || [])];
      return { users: ids.filter((id) => alive(id) && !blocked(uid, id)).slice(0, 500).map((id) => ({ ...pub(id), iFollow: isFollowing(uid, id) })) };
    });
  }

  return {
    attach, isFollowing, followingOf, info,
    /** a follow brought over from UnTidl (server/untidl-import.js): no notification, their privacy setting still counts */
    follow(a, b) { if (a !== b && alive(b) && !isFollowing(a, b) && mayFollow(a, b)) set(a, b, true); },
    /** blocking someone: no follows left between the two */
    endBetween(a, b) { if (isFollowing(a, b)) set(a, b, false); if (isFollowing(b, a)) set(b, a, false); },
    removeUser(id) { for (const b of followingOf(id)) followers.get(b)?.delete(id); delete D.follows[id]; for (const a of followers.get(id) || []) if (D.follows[a]) delete D.follows[a][id]; followers.delete(id); store.save(); },
  };
};
