// Server boosts: Tide members give boosts to servers, a server's level rises with them and unlocks perks.
//   users[id].boosts      = [serverId, …]   one entry per boost given (the same server may get several)
//   users[id].boostPacks  = [{ until }]     extra boosts bought on their own (Stripe, 30 days each: subs.js)
// How many boosts someone has: 1 / 2 / 3 with Tide Basic / Tide Plus / Tide Pro, plus the packs still running
// (subs.boostSlots). Boosts beyond that (a tier ran out) stay listed but don't count until there is room again.
// A server's level: 2 boosts → 1, 7 → 2, 14 → 3. ReTidl's own and official servers are level 3.
//   servers[id].streak = { day, count, best, n }   the server streak (level 1): days in a row with 10+ messages
//   servers[id].pet    = { kind }                  its pet (grows with the streak, like a DM's)
const LEVELS = [0, 2, 7, 14];
// what each level gives (servers below level 1 have what every server always had)
const PERKS = [
  { sounds: 1, emojis: 50, stickers: 30, uploadMB: 4, voiceKbps: 0, screen: 'std', animatedIcon: false, animatedBanner: false, vanity: false, roleIcons: false, serverClips: false, streak: false, omRooms: false, stage: false, voiceLimit: false, profilesForAll: false, hostedBot: false, featured: false },
  { sounds: 3, emojis: 100, stickers: 45, uploadMB: 8, voiceKbps: 64, screen: 'hd', animatedIcon: true, animatedBanner: false, vanity: false, roleIcons: false, serverClips: true, streak: true, omRooms: false, stage: false, voiceLimit: false, profilesForAll: false, hostedBot: false, featured: false },
  { sounds: 10, emojis: 150, stickers: 60, uploadMB: 15, voiceKbps: 96, screen: 'hd', animatedIcon: true, animatedBanner: false, vanity: true, roleIcons: true, serverClips: true, streak: true, omRooms: true, stage: true, voiceLimit: true, profilesForAll: false, hostedBot: false, featured: false },
  { sounds: 15, emojis: 250, stickers: 90, uploadMB: 25, voiceKbps: 128, screen: 'hd60', animatedIcon: true, animatedBanner: true, vanity: true, roleIcons: true, serverClips: true, streak: true, omRooms: true, stage: true, voiceLimit: true, profilesForAll: true, hostedBot: true, featured: true },
];
const PET_KINDS = ['cat', 'dog', 'fox', 'bunny', 'panda', 'frog', 'penguin', 'dragon', 'unicorn', 'hamster', 'bear', 'tiger'];
const dayKey = (ts = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(ts));

module.exports = function boosts({ D, store, fail, subs, R, emitServer, broadcastUser, pub, announceBoost }) {
  const slotsOf = (uid) => subs.boostSlots(uid);
  const counting = (u) => (u.boosts || []).slice(0, slotsOf(u.id)); // (the boosts that count right now)
  // counted again at most once a minute per server (big servers have thousands of members), or when a boost changes
  const cache = new Map(); // serverId -> { at, count, boosters }
  function countOf(s) {
    const c = cache.get(s.id);
    if (c && Date.now() - c.at < 60e3) return c;
    let count = 0;
    const boosters = [];
    for (const id of s.members) {
      const u = D.users[id];
      if (!u?.boosts?.length) continue;
      const k = counting(u).filter((x) => x === s.id).length;
      if (k) { count += k; boosters.push(id); }
    }
    const out = { at: Date.now(), count, boosters };
    cache.set(s.id, out);
    return out;
  }
  const forget = (sid) => cache.delete(sid);
  const levelOf = (s) => {
    if (!s) return 0;
    if (s.official || s.byUntidl) return 3;
    const n = countOf(s).count;
    return n >= LEVELS[3] ? 3 : n >= LEVELS[2] ? 2 : n >= LEVELS[1] ? 1 : 0;
  };
  const perks = (s) => PERKS[levelOf(s)];
  /** what the app gets with the server */
  const payload = (s) => { const c = countOf(s); return { count: c.count, level: levelOf(s), boosters: c.boosters, perks: perks(s), next: LEVELS[levelOf(s) + 1] || null, streak: streakOut(s), pet: s.pet || null }; };

  // ---- the server streak (level 1): a day counts with 10 messages or more
  const streakOut = (s) => {
    const st = s.streak;
    if (!st || !perks(s).streak) return null;
    const alive = st.day === dayKey() || st.day === dayKey(Date.now() - 86400e3);
    return { day: st.day, count: alive ? st.count : 0, best: st.best || 0, today: st.today === dayKey() ? st.n || 0 : 0 };
  };
  function onMessage(s) {
    if (!s || !perks(s).streak) return;
    const st = (s.streak ||= { day: null, count: 0, best: 0, n: 0, today: null });
    const today = dayKey();
    if (st.today !== today) { st.today = today; st.n = 0; }
    st.n++;
    if (st.n === 10 && st.day !== today) {
      st.count = st.day === dayKey(Date.now() - 86400e3) ? st.count + 1 : 1;
      st.day = today;
      st.best = Math.max(st.best || 0, st.count);
      store.save();
      emitServer(s); // (the flame goes up for everyone)
    } else if (st.n % 25 === 0) store.touch?.();
  }

  function attach(socket, on, uid) {
    const member = (sid) => { const s = D.servers[sid]; if (!s || !s.members.includes(uid)) fail('Server not found.'); return s; };
    on('boost:info', (d) => {
      const s = member(d.serverId);
      const c = countOf(s);
      const u = D.users[uid];
      return { ...payload(s), boosters: c.boosters.map((id) => ({ ...pub(id), boosts: counting(D.users[id]).filter((x) => x === s.id).length })), levels: LEVELS, all: PERKS,
        mine: { slots: slotsOf(uid), given: counting(u).length, here: counting(u).filter((x) => x === s.id).length, list: (u.boosts || []).map((sid) => ({ serverId: sid, name: D.servers[sid]?.name || '?' })) } };
    });
    on('boost:give', (d) => {
      const s = member(d.serverId);
      const u = D.users[uid];
      if (!slotsOf(uid)) fail('Boosts come with Tide Basic, Tide Plus and Tide Pro, or can be bought on their own.');
      if (counting(u).length >= slotsOf(uid)) fail('All your boosts are in use. Take one back from a server, or get more.');
      const was = levelOf(s);
      (u.boosts ||= []).push(s.id);
      // (only the ones that count are kept in front: a boost given now counts at once)
      u.boosts = [...counting(u), ...u.boosts.slice(counting(u).length)];
      forget(s.id);
      // "… boosted the server!" in its system channel (Server Settings → Overview), and the new level when it rose
      announceBoost?.(s, uid, levelOf(s), was);
      store.save();
      emitServer(s);
      broadcastUser(uid);
      return { ok: true };
    });
    on('boost:remove', (d) => {
      const u = D.users[uid];
      const i = (u.boosts || []).lastIndexOf(String(d.serverId));
      if (i < 0) fail('You are not boosting that server.');
      u.boosts.splice(i, 1);
      forget(d.serverId);
      store.save();
      if (D.servers[d.serverId]) emitServer(D.servers[d.serverId]);
      broadcastUser(uid);
      return { ok: true };
    });
    // the server's pet (level 1): its owner or an admin picks the animal
    on('boost:pet', (d) => {
      const s = member(d.serverId);
      if (!R.has(s, uid, 'manageServer')) fail("You don't have permission to do that.");
      if (!perks(s).streak) fail('The server pet comes with boost level 1.');
      s.pet = { kind: PET_KINDS.includes(d.kind) ? d.kind : 'cat' };
      store.save();
      emitServer(s);
      return { ok: true };
    });
  }

  /** someone left a server or their tier changed: count again */
  const touched = (sid) => { if (sid) forget(sid); else cache.clear(); };
  return { LEVELS, PERKS, countOf, levelOf, perks, payload, onMessage, attach, touched, slotsOf };
};
