// ReTidl Wrapped 2026: your year on ReTidl, as story slides (public/js/wrapped.js, mobile/src/app/wrapped.js).
// Everything is counted in one pass over the year's messages for everyone at once (kept an hour), so each person's
// Wrapped is quick: messages you sent, when you write most, your top friends (messages between you in DMs), top servers,
// your best streak, your top emoji, your clips and reads, friends found on FriendTidl, followers, and a title for your
// year. A share link (/wrapped/<code>) shows only numbers and the title (no friends' names: it's public).
const YEAR = 2026;
const TZ = 3 * 3600e3; // (Türkiye: the year, hours and days are counted in Türkiye's time)
const START = Date.UTC(YEAR, 0, 1) - TZ, END = Date.UTC(YEAR + 1, 0, 1) - TZ;
const EMOJI = /\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic})*/gu;
const HOUR = 3600e3;

module.exports = function wrapped({ D, store, fail, pub, rels, follows, isDMish, safety }) {
  let cache = null; // { at, people: Map(uid -> stats), counts: sorted message counts }

  // The count runs in pieces (a few thousand messages, then the server answers everyone else, then on), so a big year
  // of messages never stops ReTidl; it was one long count that froze the server for everyone while it ran.
  let building = null;
  const blank = () => ({ n: 0, chars: 0, hours: new Array(24).fill(0), days: new Array(7).fill(0), perDay: new Map(), dm: new Map(), servers: new Map(), emoji: new Map() });
  function build() {
    if (building) return building;
    building = (async () => {
      const people = new Map();
      const me = (id) => people.get(id) || people.set(id, blank()).get(id);
      const between = new Map(); // DM channel id -> messages in it this year (both people)
      let done = 0;
      for (const [cid, list] of Object.entries(D.messages || {})) {
        const c = D.channels[cid];
        if (!c || !Array.isArray(list)) continue;
        const dm = isDMish(c);
        for (const m of list) {
          if (++done % 5000 === 0) await new Promise((ok) => setImmediate(ok)); // (let everyone else in)
          if (m.ts < START || m.ts >= END || !m.authorId || (m.type && m.type !== 'default' && m.type !== 'reply')) continue;
          const p = me(m.authorId);
          p.n++;
          const text = typeof m.content === 'string' ? m.content : '';
          p.chars += text.length;
          const local = m.ts + TZ, day = Math.floor(local / 864e5);
          p.hours[Math.floor(local / 3600e3) % 24]++;
          p.days[(day + 3) % 7]++; // (1 January 1970 was a Thursday; Monday first)
          p.perDay.set(day, (p.perDay.get(day) || 0) + 1);
          if (dm) { p.dm.set(cid, (p.dm.get(cid) || 0) + 1); between.set(cid, (between.get(cid) || 0) + 1); } else if (c.serverId) p.servers.set(c.serverId, (p.servers.get(c.serverId) || 0) + 1);
          if (text.length > 1 && /\p{Extended_Pictographic}/u.test(text)) for (const e of text.match(EMOJI) || []) p.emoji.set(e, (p.emoji.get(e) || 0) + 1);
        }
      }
      const counts = [...people.values()].map((p) => p.n).sort((a, b) => a - b);
      cache = { at: Date.now(), people, between, counts };
      building = null;
      return cache;
    })().catch((e) => { building = null; console.error('[wrapped]', e.message); throw e; });
    return building;
  }
  /** the counts: the ones there are (a fresh count starts behind them when they're over an hour old), or wait for the first */
  async function fresh() {
    if (cache) { if (Date.now() - cache.at > HOUR) build().catch(() => {}); return cache; }
    return build();
  }

  /** more than what share of the people who wrote this year */
  const percentile = (n, counts) => {
    if (!counts.length || !n) return 0;
    let lo = 0, hi = counts.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (counts[mid] < n) lo = mid + 1; else hi = mid; }
    return Math.min(99, Math.round((lo / counts.length) * 100));
  };

  /** a title for your year, from what stands out */
  function titleOf(x) {
    const night = x.hours.slice(0, 5).reduce((a, b) => a + b, 0), all = x.messages || 1;
    if (x.clips?.count >= 10) return 'creator';
    if (x.streak?.best >= 60) return 'streak';
    if (x.messages >= 2000 && night / all > 0.3) return 'night';
    if (x.messages >= 10000) return 'chatter';
    if (x.servers.length >= 8) return 'explorer';
    if (x.friends[0] && x.friends[0].n / all > 0.5) return 'loyal';
    if (x.reads >= 20) return 'thinker';
    if (x.ftFound >= 3) return 'connector';
    if (night / all > 0.3) return 'night';
    return 'butterfly';
  }

  async function of(uid) {
    const u = D.users[uid];
    if (!u) fail('User not found.');
    const { people, between, counts } = await fresh();
    const p = people.get(uid) || blank();
    const blocked = (id) => rels(uid)[id] === 'blocked' || rels(id)?.[uid] === 'blocked';
    // top friends: the DMs with the most messages between you this year
    const friends = [...p.dm.keys()].map((cid) => D.channels[cid]).filter((c) => c?.type === 'dm').map((c) => {
      const other = c.recipients.find((r) => r !== uid);
      return { id: other, n: between.get(c.id) || 0 };
    }).filter((f) => f.id && D.users[f.id] && !D.users[f.id].deleted && !blocked(f.id)).sort((a, b) => b.n - a.n).slice(0, 5).map((f) => ({ user: pub(f.id), n: f.n }));
    const servers = [...p.servers.entries()].map(([sid, n]) => ({ s: D.servers[sid], n })).filter((x) => x.s && x.s.members.includes(uid)).sort((a, b) => b.n - a.n).slice(0, 3)
      .map(({ s, n }) => ({ id: s.id, name: s.name, icon: s.icon || null, n }));
    // the best streak this year (DMs keep their best)
    let streak = null;
    for (const c of Object.values(D.channels)) {
      if (c.type !== 'dm' || !c.recipients.includes(uid) || !c.streak) continue;
      const best = c.streak.best || c.streak.count || 0;
      if (best && (!streak || best > streak.best)) { const other = c.recipients.find((r) => r !== uid); if (D.users[other] && !blocked(other)) streak = { best, user: pub(other) }; }
    }
    const busiestDay = [...p.perDay.entries()].sort((a, b) => b[1] - a[1])[0] || null;
    const emoji = [...p.emoji.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([e, n]) => ({ e, n }));
    const myClips = Object.values(D.clips || {}).filter((c) => c.userId === uid && c.status === 'approved' && (c.approvedAt || c.createdAt) >= START && (c.approvedAt || c.createdAt) < END);
    const count = (o) => { let n = 0; for (const _ in o || {}) n++; return n; };
    const clips = myClips.length ? {
      count: myClips.length, views: myClips.reduce((a, c) => a + (c.stats?.views || 0), 0), likes: myClips.reduce((a, c) => a + count(c.likes), 0),
      top: (() => { const t = [...myClips].sort((a, b) => (b.stats?.views || 0) - (a.stats?.views || 0))[0]; return { id: t.id, thumb: t.thumb || null, views: t.stats?.views || 0 }; })(),
    } : null;
    const reads = Object.values(D.unreads?.posts || {}).filter((r) => r.uid === uid && !r.deleted && !r.parent && r.at >= START && r.at < END).length;
    const out = {
      year: YEAR, name: u.displayName || u.username, username: u.username,
      joined: u.createdAt, newThisYear: u.createdAt >= START,
      messages: p.n, chars: p.chars, percentile: percentile(p.n, counts),
      hours: p.hours, days: p.days,
      topHour: p.n ? p.hours.indexOf(Math.max(...p.hours)) : null, topDay: p.n ? p.days.indexOf(Math.max(...p.days)) : null,
      busiestDay: busiestDay ? { day: new Date(busiestDay[0] * 864e5).toISOString().slice(0, 10), n: busiestDay[1] } : null,
      friends, servers, streak, emoji, clips, reads,
      friendsCount: Object.values(rels(uid) || {}).filter((v) => v === 'friend').length,
      followers: follows?.info ? follows.info(uid, uid).followers : 0,
      ftFound: D.ft?.[uid]?.found || 0,
      code: (u.wrapCode ||= Math.random().toString(36).slice(2, 10)),
    };
    out.title = titleOf(out);
    if (!u.wrapSeen) { u.wrapSeen = Date.now(); store.save(); }
    return out;
  }

  /** the public share page's numbers (no names of anyone else) */
  async function shared(code) {
    const u = Object.values(D.users).find((x) => x.wrapCode === code && !x.deleted);
    if (!u) return null;
    const x = await of(u.id);
    return { year: x.year, name: x.name, username: x.username, messages: x.messages, percentile: x.percentile, title: x.title, topEmoji: x.emoji[0]?.e || null, streak: x.streak?.best || 0, servers: x.servers.length, clips: x.clips?.count || 0, topHour: x.topHour };
  }

  function attach(socket, on, uid) {
    on('wrapped:get', () => of(uid));
  }
  return { attach, shared, YEAR };
};
