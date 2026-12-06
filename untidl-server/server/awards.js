// Awards: staff-run events with a rule people can join and track.
//   mode 'everyone' - everyone who meets the rule gets the prize (automatically, as soon as they qualify)
//   mode 'lottery'  - everyone who meets the rule is entered into a random draw for `winnersCount` prizes
//
// Rules are measured from daily activity counts (never message content), in Türkiye time:
//   D.activity[userId][YYYY-MM-DD] = { m: messages sent, f: messages sent to friends (DMs / groups) }
//
// D.awards[id] = { id, title, description, prize, mode, winnersCount, rule: { type, goal, streak },
//   startsAt, endsAt, drawAt, claimInfo, finePrint, published, createdBy, createdAt,
//   entrants: { uid: joinedAt }, winners: { uid: { at, note, claimedAt } }, drawnAt, drawInfo }
const crypto = require('crypto');

const RULES = ['friend_days', 'active_days', 'messages', 'friends'];
const DAY = 86400e3;
const dayKey = (ts = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(ts));

module.exports = function awards(ctx) {
  const { D, store, io, fail, str, rels, safety, imageData } = ctx;
  D.activity ||= {};
  D.awards ||= {};

  // keep ~4 months of activity
  setInterval(() => {
    const cutoff = dayKey(Date.now() - 120 * DAY);
    for (const days of Object.values(D.activity)) for (const k of Object.keys(days)) if (k < cutoff) delete days[k];
  }, 6 * 3600e3).unref();

  const phase = (a, now = Date.now()) => {
    if (!a.published) return 'draft';
    if (now < a.startsAt) return 'upcoming';
    if (now < a.endsAt) return 'active';
    if (a.mode === 'lottery' && !a.drawnAt) return 'drawing';
    return 'ended';
  };

  // --------------------------------------------------------------- progress
  function windowDays(a) {
    const out = [];
    const end = Math.min(Date.now(), a.endsAt);
    for (let t = a.startsAt; dayKey(t) <= dayKey(end); t += DAY) {
      const k = dayKey(t);
      if (out[out.length - 1] !== k) out.push(k);
      if (out.length > 400) break;
    }
    return out;
  }
  function progress(a, uid) {
    const r = a.rule;
    const acts = D.activity[uid] || {};
    if (r.type === 'friends') {
      const n = Object.values(rels(uid)).filter((x) => x === 'friend').length;
      return { value: Math.min(n, r.goal), goal: r.goal, done: n >= r.goal };
    }
    if (r.type === 'messages') {
      const n = windowDays(a).reduce((s, k) => s + (acts[k]?.m || 0), 0);
      return { value: Math.min(n, r.goal), goal: r.goal, done: n >= r.goal };
    }
    // day-based rules
    const field = r.type === 'friend_days' ? 'f' : 'm';
    const days = windowDays(a).map((k) => ({ d: k, ok: (acts[k]?.[field] || 0) > 0 }));
    let value;
    if (r.streak) {
      let run = 0;
      value = 0;
      for (const x of days) { run = x.ok ? run + 1 : 0; value = Math.max(value, run); }
    } else value = days.filter((x) => x.ok).length;
    return { value: Math.min(value, r.goal), goal: r.goal, done: value >= r.goal, days: days.slice(-14) };
  }

  // --------------------------------------------------------------- payloads
  function publicAward(a, uid) {
    const joined = !!a.entrants[uid];
    const win = a.winners[uid];
    const ph = phase(a);
    return {
      id: a.id, title: a.title, description: a.description, prize: a.prize, image: a.image || null, mode: a.mode, winnersCount: a.winnersCount,
      rule: a.rule, startsAt: a.startsAt, endsAt: a.endsAt, drawAt: a.drawAt, finePrint: a.finePrint, phase: ph, appOnly: !!a.appOnly,
      entrants: Object.keys(a.entrants).length, winnerCount: Object.keys(a.winners).length, drawInfo: a.drawInfo || null,
      joined, progress: joined || ph === 'upcoming' ? progress(a, uid) : null,
      won: win ? { at: win.at, note: win.note || '', claimedAt: win.claimedAt || null, claimInfo: a.claimInfo || '' } : null,
      staff: safety.can(uid, 'awards'), // (only staff who run awards are kept out; other staff join like anyone)
    };
  }
  const listFor = (uid) => Object.values(D.awards).filter((a) => a.published).sort((a, b) => b.startsAt - a.startsAt).map((a) => publicAward(a, uid));
  const announce = () => io.emit('awards');

  // --------------------------------------------------------------- winning
  function giveWin(a, uid, how) {
    if (a.winners[uid]) return;
    a.winners[uid] = { at: Date.now(), note: '', claimedAt: null, how };
    store.save();
    ctx.notify(uid, 'award_won', '', { awardId: a.id, title: a.title, prize: a.prize, mode: a.mode });
    io.to('user:' + uid).emit('awards');
  }
  /** "Everyone" awards: hand out the prize as soon as someone qualifies. */
  function checkEveryone(uid) {
    for (const a of Object.values(D.awards)) {
      if (a.mode !== 'everyone' || phase(a) !== 'active' || !a.entrants[uid] || a.winners[uid]) continue;
      if (progress(a, uid).done) giveWin(a, uid, 'rule');
    }
  }
  function qualified(a, exclude = []) {
    return Object.keys(a.entrants).filter((u) => D.users[u] && !D.users[u].deleted && !safety.can(u, 'awards') && !safety.bannedInfo(D.users[u]) && !exclude.includes(u) && progress(a, u).done);
  }
  function draw(a, by = null) {
    const pool = qualified(a, Object.keys(a.winners));
    const hash = crypto.createHash('sha256').update(pool.slice().sort().join(',')).digest('hex').slice(0, 16);
    const want = Math.max(0, (a.winnersCount || 1) - Object.keys(a.winners).length);
    const picked = [];
    while (picked.length < want && pool.length) picked.push(pool.splice(crypto.randomInt(pool.length), 1)[0]);
    a.drawnAt = Date.now();
    a.drawInfo = { qualified: pool.length + picked.length, hash, at: a.drawnAt };
    for (const u of picked) giveWin(a, u, 'draw');
    store.save();
    ctx.log(by || a.createdBy, 'award_draw', 'award', a.id, '', `${a.title}: ${picked.length} winner(s) of ${a.drawInfo.qualified}`);
    announce();
    return picked;
  }
  // automatic draws at the scheduled time
  setInterval(() => {
    for (const a of Object.values(D.awards)) if (a.published && a.mode === 'lottery' && !a.drawnAt && Date.now() >= (a.drawAt || a.endsAt)) draw(a);
  }, 30000).unref();

  /** Called for every message a user sends. */
  function track(uid, c) {
    const k = dayKey();
    const days = (D.activity[uid] ||= {});
    const d = (days[k] ||= { m: 0, f: 0 });
    d.m++;
    const others = (c.recipients || []).filter((r) => r !== uid);
    if ((c.type === 'dm' || c.type === 'group') && others.some((o) => rels(uid)[o] === 'friend')) d.f++;
    store.touch(); // (a counter: light, see store.js)
    checkEveryone(uid);
  }

  // --------------------------------------------------------------- validation
  function clean(d, old = {}, uid = null) {
    const n = (v, lo, hi, def) => Math.max(lo, Math.min(hi, Math.round(Number(v)) || def));
    const time = (v, def) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : def);
    const rule = d.rule || old.rule || {};
    const out = {
      title: str(d.title ?? old.title, 80),
      description: str(d.description ?? old.description, 1000),
      prize: str(d.prize ?? old.prize, 120),
      mode: (d.mode ?? old.mode) === 'lottery' ? 'lottery' : 'everyone',
      winnersCount: n(d.winnersCount ?? old.winnersCount, 1, 1000, 1),
      rule: { type: RULES.includes(rule.type) ? rule.type : 'friend_days', goal: n(rule.goal, 1, 365, 3), streak: !!rule.streak },
      startsAt: time(d.startsAt ?? old.startsAt, Date.now()),
      endsAt: time(d.endsAt ?? old.endsAt, Date.now() + 7 * DAY),
      drawAt: null,
      claimInfo: str(d.claimInfo ?? old.claimInfo, 2000),
      appOnly: 'appOnly' in d ? !!d.appOnly : !!old.appOnly, // only people using the desktop app can join
      // cover photo: a new upload (data: URL), the existing /media URL, or null to remove it
      image: 'image' in d ? imageData(d.image, 3 * 1024 * 1024, uid) : old.image || null,
      finePrint: str(d.finePrint ?? old.finePrint, 1000),
    };
    out.drawAt = out.mode === 'lottery' ? Math.max(out.endsAt, time(d.drawAt ?? old.drawAt, out.endsAt)) : null;
    if (!out.title) fail('Please give the award a title.');
    if (!out.prize) fail('Please describe the prize.');
    if (out.endsAt <= out.startsAt) fail('The end time must be after the start time.');
    return out;
  }

  // --------------------------------------------------------------- sockets
  function attach(socket, on, uid) {
    // the desktop app (Electron) identifies itself in its user agent
    const inApp = /Electron\//.test(socket.handshake.headers['user-agent'] || '');
    on('awards:list', () => ({ awards: listFor(uid) }));
    on('awards:join', (d) => {
      const a = D.awards[d.id];
      if (!a || !a.published) fail('Award not found.');
      const ph = phase(a);
      if (ph !== 'upcoming' && ph !== 'active') fail('This award is no longer open.');
      if (safety.can(uid, 'awards')) fail('ReTidl staff who run awards cannot join them.');
      if (!D.users[uid].email && !D.users[uid].ambassadorCode) fail('Add an email address in Settings to join awards.');
      if (safety.mutedInfo(D.users[uid])) fail('You are muted and cannot do that right now.');
      if (a.appOnly && !inApp) fail('This campaign is only available in the ReTidl app.');
      a.entrants[uid] = Date.now();
      store.save();
      checkEveryone(uid);
      return { award: publicAward(a, uid) };
    });
    on('awards:leave', (d) => {
      const a = D.awards[d.id];
      if (!a || a.winners[uid]) fail('You can no longer leave this award.');
      delete a.entrants[uid];
      store.save();
      return { award: publicAward(a, uid) };
    });
    on('awards:claim', (d) => {
      const a = D.awards[d.id];
      const w = a?.winners[uid];
      if (!w) fail('Award not found.');
      w.claimedAt ||= Date.now();
      store.save();
      return { award: publicAward(a, uid) };
    });

    // staff
    const staff = (ev, fn) => on(ev, (d) => {
      if (!safety.can(uid, 'awards')) fail("You don't have permission to do that.");
      return fn(d);
    });
    const userBrief = (id) => {
      const u = D.users[id];
      return u ? { id: u.id, username: u.username, displayName: u.displayName || null, avatar: u.avatar || null, avatarColor: u.avatarColor } : { id, username: '?' };
    };
    const adminAward = (a) => ({
      ...a, phase: phase(a),
      entrants: Object.entries(a.entrants).map(([id, at]) => ({ user: userBrief(id), joinedAt: at, progress: progress(a, id), winner: !!a.winners[id] })),
      winners: Object.entries(a.winners).map(([id, w]) => ({ user: userBrief(id), ...w })),
      qualified: qualified(a).length,
    });
    staff('awards:admin:list', () => ({
      awards: Object.values(D.awards).sort((a, b) => b.createdAt - a.createdAt).map((a) => ({
        id: a.id, title: a.title, prize: a.prize, image: a.image || null, mode: a.mode, phase: phase(a), startsAt: a.startsAt, endsAt: a.endsAt, drawAt: a.drawAt,
        entrants: Object.keys(a.entrants).length, winners: Object.keys(a.winners).length, winnersCount: a.winnersCount,
      })),
    }));
    staff('awards:admin:get', (d) => {
      const a = D.awards[d.id];
      if (!a) fail('Award not found.');
      return { award: adminAward(a) };
    });
    staff('awards:admin:save', (d) => {
      const old = d.id ? D.awards[d.id] : null;
      if (d.id && !old) fail('Award not found.');
      const fields = clean(d, old || {}, uid);
      const a = old ? Object.assign(old, fields) : { id: store.id(), ...fields, published: false, createdBy: uid, createdAt: Date.now(), entrants: {}, winners: {}, drawnAt: null, drawInfo: null };
      if (old && a.drawnAt && a.mode === 'lottery' && Date.now() < a.drawAt) { a.drawnAt = null; } // rescheduled draw
      D.awards[a.id] = a;
      store.save();
      ctx.log(uid, old ? 'award_edit' : 'award_create', 'award', a.id, '', a.title);
      if (a.published) announce();
      return { award: adminAward(a) };
    });
    staff('awards:admin:publish', (d) => {
      const a = D.awards[d.id];
      if (!a) fail('Award not found.');
      if (d.now) {
        const len = Math.max(DAY, a.endsAt - a.startsAt);
        a.startsAt = Date.now();
        if (a.endsAt <= a.startsAt) a.endsAt = a.startsAt + len;
        if (a.mode === 'lottery' && a.drawAt < a.endsAt) a.drawAt = a.endsAt;
      }
      a.published = d.published !== false;
      store.save();
      ctx.log(uid, a.published ? 'award_publish' : 'award_unpublish', 'award', a.id, '', a.title);
      announce();
      return { award: adminAward(a) };
    });
    staff('awards:admin:end', (d) => {
      const a = D.awards[d.id];
      if (!a) fail('Award not found.');
      a.endsAt = Math.min(a.endsAt, Date.now());
      if (a.mode === 'lottery') a.drawAt = Math.max(a.endsAt, Math.min(a.drawAt || a.endsAt, Date.now()));
      store.save();
      announce();
      return { award: adminAward(a) };
    });
    staff('awards:admin:draw', (d) => {
      const a = D.awards[d.id];
      if (!a || a.mode !== 'lottery') fail('Award not found.');
      if (!a.published) fail('Publish the award first.');
      const picked = draw(a, uid);
      return { picked: picked.length, award: adminAward(a) };
    });
    staff('awards:admin:redraw', (d) => {
      const a = D.awards[d.id];
      if (!a || a.mode !== 'lottery' || !a.winners[d.userId]) fail('Winner not found.');
      const pool = qualified(a, Object.keys(a.winners));
      if (!pool.length) fail('Nobody else qualifies, so no new winner could be drawn.');
      delete a.winners[d.userId];
      const u = pool[crypto.randomInt(pool.length)];
      giveWin(a, u, 'redraw');
      ctx.log(uid, 'award_redraw', 'award', a.id, str(d.reason, 300), a.title);
      announce();
      return { award: adminAward(a) };
    });
    staff('awards:admin:message', (d) => {
      const a = D.awards[d.id];
      if (!a) fail('Award not found.');
      const text = str(d.text, 2000);
      if (!text) fail('Message is empty.');
      const targets = d.userId ? [d.userId] : Object.keys(a.winners);
      if (!targets.length || targets.some((t) => !a.winners[t])) fail('Winner not found.');
      for (const t of targets) {
        a.winners[t].note = text;
        ctx.notify(t, 'award_message', text, { awardId: a.id, title: a.title });
        io.to('user:' + t).emit('awards');
      }
      store.save();
      ctx.log(uid, 'award_message', 'award', a.id, '', `${a.title} → ${targets.length} winner(s)`);
      return { award: adminAward(a) };
    });
    staff('awards:admin:delete', (d) => {
      const a = D.awards[d.id];
      if (!a) fail('Award not found.');
      delete D.awards[d.id];
      store.save();
      ctx.log(uid, 'award_delete', 'award', a.id, '', a.title);
      announce();
    });
  }

  return { attach, track };
};
