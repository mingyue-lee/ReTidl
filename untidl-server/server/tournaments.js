// Tournaments (Valorant 5v5): sign up alone or as a party, auto-balanced teams, a single-elimination
// bracket, staff-entered results and prizes for the winning team.
//
// D.tournaments[id] = {
//   id, title, description, rules, prize, prizePerPlayer, image, claimInfo,
//   teamMode: 'mix' | 'auto' | 'premade',   mix = parties kept together, rest filled & balanced
//   teamSize, matchFormat: 'swiftplay' | 'standard', bestOf, finalBestOf,
//   startsAt, signupEndsAt, checkin (bool, opens 60 min before start), serverId (voice channels)
//   published, createdBy, createdAt,
//   entrants: { uid: { joinedAt, riotId, rank, party, checkedIn, code } },
//   parties:  { CODE: { leader, members: [uid] } },
//   teams: [{ id, name, members: [uid], score, voiceId }],  reserves: [uid],
//   rounds: [[{ id, a, b, winner, score }]],  winnerTeam, finishedAt,
//   claims: { uid: { claimedAt, note } } }
const crypto = require('crypto');

const RANKS = ['unranked', 'iron', 'bronze', 'silver', 'gold', 'platinum', 'diamond', 'ascendant', 'immortal', 'radiant'];
const RANK_SCORE = { unranked: 3, iron: 1, bronze: 2, silver: 3, gold: 4, platinum: 5, diamond: 6, ascendant: 7, immortal: 8, radiant: 9 };
const CHECKIN_MS = 60 * 60e3;

module.exports = function tournaments(ctx) {
  const { D, store, io, fail, str, imageData, safety, emitServer } = ctx;
  D.tournaments ||= {};

  const phase = (t, now = Date.now()) => {
    if (!t.published) return 'draft';
    if (t.winnerTeam) return 'done';
    if (t.rounds?.length) return 'live';
    if (t.teams?.length) return 'teams';
    if (now < t.signupEndsAt) return now >= t.startsAt - CHECKIN_MS && t.checkin ? 'checkin' : 'signup';
    return t.checkin && now < t.startsAt ? 'checkin' : 'closed';
  };
  const signupOpen = (t) => t.published && !t.teams?.length && Date.now() < t.signupEndsAt;
  const checkinOpen = (t) => t.checkin && t.published && !t.teams?.length && Date.now() >= t.startsAt - CHECKIN_MS;
  const brief = (id) => {
    const u = D.users[id];
    return u ? { id: u.id, username: u.username, displayName: u.displayName || null, avatar: u.avatar || null, avatarColor: u.avatarColor } : { id, username: '?' };
  };
  const announce = (t) => io.emit('tournaments', { id: t.id });

  // ------------------------------------------------------------- payloads
  function view(t, uid, staff = false) {
    const me = t.entrants[uid];
    const myTeam = t.teams?.find((x) => x.members.includes(uid));
    const party = me?.party ? t.parties[me.party] : null;
    const winners = t.winnerTeam ? t.teams.find((x) => x.id === t.winnerTeam) : null;
    return {
      id: t.id, title: t.title, description: t.description, rules: t.rules, prize: t.prize, prizePerPlayer: t.prizePerPlayer, image: t.image || null,
      teamMode: t.teamMode, teamSize: t.teamSize, matchFormat: t.matchFormat, bestOf: t.bestOf, finalBestOf: t.finalBestOf,
      startsAt: t.startsAt, signupEndsAt: t.signupEndsAt, checkin: !!t.checkin, phase: phase(t), published: !!t.published,
      players: Object.keys(t.entrants).length, checkedIn: Object.values(t.entrants).filter((e) => e.checkedIn).length,
      teams: (t.teams || []).map((x) => ({ id: x.id, name: x.name, score: x.score, members: x.members.map(brief), voiceId: x.voiceId || null })),
      reserves: (t.reserves || []).map(brief),
      rounds: t.rounds || [], winnerTeam: t.winnerTeam || null,
      me: me ? { riotId: me.riotId, rank: me.rank, checkedIn: !!me.checkedIn, party: me.party, partyMembers: party ? party.members.map(brief) : [], leader: party?.leader === uid, teamId: myTeam?.id || null } : null,
      won: winners?.members.includes(uid) ? { claimedAt: t.claims?.[uid]?.claimedAt || null, note: t.claims?.[uid]?.note || '', claimInfo: t.claims?.[uid]?.claimedAt ? t.claimInfo || '' : '' } : null,
      staff: safety.can(uid, 'tournaments'), // (only staff who run tournaments are kept out)
      ...(staff ? {
        entrants: Object.entries(t.entrants).map(([id, e]) => ({ user: brief(id), ...e })),
        claimInfo: t.claimInfo, serverId: t.serverId || null,
        claims: Object.entries(t.claims || {}).map(([id, c]) => ({ user: brief(id), ...c })),
      } : {}),
    };
  }

  // ------------------------------------------------------------- teams
  function makeTeams(t) {
    const pool = Object.entries(t.entrants).filter(([, e]) => !t.checkin || e.checkedIn);
    const score = (id) => RANK_SCORE[t.entrants[id].rank] ?? 3;
    // units: parties stay together (mix/premade); in 'auto' everyone is on their own
    const units = [];
    const seen = new Set();
    for (const [id, e] of pool) {
      if (seen.has(id)) continue;
      if (t.teamMode !== 'auto' && e.party && t.parties[e.party]) {
        const members = t.parties[e.party].members.filter((m) => pool.some(([p]) => p === m));
        members.forEach((m) => seen.add(m));
        units.push(members);
      } else { seen.add(id); units.push([id]); }
    }
    const size = t.teamSize;
    const players = units.reduce((n, u) => n + u.length, 0);
    let count = t.teamMode === 'premade' ? units.filter((u) => u.length > 1).length : Math.floor(players / size);
    if (count < 2) fail('Not enough players to make at least 2 teams.');
    const teams = Array.from({ length: count }, (_, i) => ({ id: store.id() + i, name: `Team ${i + 1}`, members: [], score: 0 }));
    const reserves = [];
    // biggest groups first, strongest first; each goes to the weakest team that still has room
    units.sort((a, b) => b.length - a.length || b.reduce((s, m) => s + score(m), 0) - a.reduce((s, m) => s + score(m), 0));
    for (const unit of units) {
      if (t.teamMode === 'premade' && unit.length === 1) {
        // solo players only fill gaps in premade teams
        const team = teams.filter((x) => x.members.length < size).sort((a, b) => a.score - b.score)[0];
        if (team) { team.members.push(unit[0]); team.score += score(unit[0]); } else reserves.push(unit[0]);
        continue;
      }
      const team = teams.filter((x) => x.members.length + unit.length <= size).sort((a, b) => a.score / Math.max(1, a.members.length) - b.score / Math.max(1, b.members.length) || a.members.length - b.members.length)[0];
      if (!team) { reserves.push(...unit); continue; }
      team.members.push(...unit);
      team.score += unit.reduce((s, m) => s + score(m), 0);
    }
    return { teams: teams.filter((x) => x.members.length), reserves };
  }

  function teamVoiceChannels(t) {
    const s = t.serverId && D.servers[t.serverId];
    if (!s) return;
    const cat = { id: store.id(), name: `🏆 ${t.title}`.slice(0, 100) };
    s.categories.push(cat);
    for (const team of t.teams) {
      const c = { id: store.id(), type: 'voice', serverId: s.id, name: team.name, categoryId: cat.id, createdAt: Date.now() };
      D.channels[c.id] = c;
      s.channels.push(c.id);
      team.voiceId = c.id;
    }
    emitServer(s);
  }

  // ------------------------------------------------------------- bracket
  function seedOrder(n) {
    let order = [1];
    while (order.length < n) {
      const size = order.length * 2;
      order = order.flatMap((s) => [s, size + 1 - s]);
    }
    return order;
  }
  function makeBracket(t) {
    const seeded = t.teams.slice().sort((a, b) => b.score / b.members.length - a.score / a.members.length);
    let n = 2;
    while (n < seeded.length) n *= 2;
    const order = seedOrder(n);
    const rounds = [];
    const first = [];
    for (let i = 0; i < n; i += 2) {
      first.push({ id: store.id() + i, a: seeded[order[i] - 1]?.id || null, b: seeded[order[i + 1] - 1]?.id || null, winner: null, score: '' });
    }
    rounds.push(first);
    for (let size = n / 4; size >= 1; size /= 2) rounds.push(Array.from({ length: size }, (_, i) => ({ id: store.id() + 100 + rounds.length * 10 + i, a: null, b: null, winner: null, score: '' })));
    t.rounds = rounds;
    // a team without an opponent goes straight through
    first.forEach((m, i) => { if (!m.a || !m.b) setWinner(t, 0, i, m.a || m.b); });
  }
  function setWinner(t, r, i, teamId) {
    const m = t.rounds[r][i];
    m.winner = teamId;
    const next = t.rounds[r + 1];
    if (!next) { t.winnerTeam = teamId; t.finishedAt = Date.now(); return; }
    next[Math.floor(i / 2)][i % 2 ? 'b' : 'a'] = teamId;
  }
  function clearWinner(t, r, i) {
    const next = t.rounds[r + 1];
    if (next && next[Math.floor(i / 2)].winner) fail('Undo the next match first.');
    t.rounds[r][i].winner = null;
    t.rounds[r][i].score = '';
    if (next) next[Math.floor(i / 2)][i % 2 ? 'b' : 'a'] = null;
    else { t.winnerTeam = null; t.finishedAt = null; }
  }

  // ------------------------------------------------------------- validation
  function clean(d, old = {}, uid) {
    const n = (v, lo, hi, def) => Math.max(lo, Math.min(hi, Math.round(Number(v)) || def));
    const time = (v, def) => (Number(v) > 0 ? Number(v) : def);
    const out = {
      title: str(d.title ?? old.title, 80), description: str(d.description ?? old.description, 2000), rules: str(d.rules ?? old.rules, 4000),
      prize: str(d.prize ?? old.prize, 120), prizePerPlayer: str(d.prizePerPlayer ?? old.prizePerPlayer, 120), claimInfo: str(d.claimInfo ?? old.claimInfo, 2000),
      teamMode: ['mix', 'auto', 'premade'].includes(d.teamMode ?? old.teamMode) ? d.teamMode ?? old.teamMode : 'mix',
      teamSize: n(d.teamSize ?? old.teamSize, 1, 10, 5),
      matchFormat: (d.matchFormat ?? old.matchFormat) === 'standard' ? 'standard' : 'swiftplay',
      bestOf: [1, 3, 5].includes(Number(d.bestOf ?? old.bestOf)) ? Number(d.bestOf ?? old.bestOf) : 1,
      finalBestOf: [1, 3, 5].includes(Number(d.finalBestOf ?? old.finalBestOf)) ? Number(d.finalBestOf ?? old.finalBestOf) : 3,
      startsAt: time(d.startsAt ?? old.startsAt, Date.now() + 7 * 86400e3),
      signupEndsAt: time(d.signupEndsAt ?? old.signupEndsAt, Date.now() + 6 * 86400e3),
      checkin: 'checkin' in d ? !!d.checkin : old.checkin ?? true,
      serverId: d.serverId === null ? null : D.servers[d.serverId ?? old.serverId] ? d.serverId ?? old.serverId : null,
      image: 'image' in d ? imageData(d.image, 3 * 1024 * 1024, uid) : old.image || null,
    };
    if (!out.title) fail('Please give the tournament a title.');
    if (!out.prize) fail('Please describe the prize.');
    if (out.signupEndsAt > out.startsAt) fail('Sign-ups must close before the tournament starts.');
    return out;
  }
  const partyCode = (t) => {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let c;
    do c = Array.from(crypto.randomBytes(5), (b) => abc[b % abc.length]).join('');
    while (t.parties[c]);
    return c;
  };

  // ------------------------------------------------------------- sockets
  function attach(socket, on, uid) {
    const get = (id) => {
      const t = D.tournaments[id];
      if (!t || (!t.published && !safety.can(uid, 'tournaments'))) fail('Tournament not found.');
      return t;
    };
    on('tournaments:list', () => ({
      tournaments: Object.values(D.tournaments).filter((t) => t.published).sort((a, b) => b.startsAt - a.startsAt).map((t) => view(t, uid)),
    }));
    on('tournaments:get', (d) => ({ tournament: view(get(d.id), uid) }));
    on('tournaments:join', (d) => {
      const t = get(d.id);
      if (!signupOpen(t)) fail('Sign-ups for this tournament are closed.');
      if (safety.can(uid, 'tournaments')) fail('ReTidl staff who run tournaments cannot join them.');
      safety.checkNotMuted(uid);
      const riotId = str(d.riotId, 40);
      if (!/^.{3,16}#.{2,5}$/.test(riotId)) fail('Enter your Riot ID like Name#TAG.');
      const rank = RANKS.includes(d.rank) ? d.rank : 'unranked';
      const prev = t.entrants[uid];
      let party = prev?.party || null;
      if (d.party === 'new' && !party) {
        party = partyCode(t);
        t.parties[party] = { leader: uid, members: [uid] };
      } else if (d.party === 'join') {
        const code = str(d.partyCode, 10).toUpperCase();
        const p = t.parties[code];
        if (!p) fail('That party code was not found.');
        if (p.members.length >= t.teamSize && !p.members.includes(uid)) fail('That party is already full.');
        if (party && party !== code) leaveParty(t, uid);
        if (!p.members.includes(uid)) p.members.push(uid);
        party = code;
      } else if (d.party === 'solo' && party) {
        leaveParty(t, uid);
        party = null;
      }
      if (t.teamMode === 'premade' && !party) fail('This tournament is for teams: create a party or join one with a party code.');
      t.entrants[uid] = { joinedAt: prev?.joinedAt || Date.now(), riotId, rank, party, checkedIn: !!prev?.checkedIn, code: D.users[uid].ambassadorCode || null };
      store.save();
      announce(t);
      return { tournament: view(t, uid) };
    });
    function leaveParty(t, id) {
      const code = t.entrants[id]?.party;
      const p = code && t.parties[code];
      if (!p) return;
      p.members = p.members.filter((m) => m !== id);
      if (!p.members.length) delete t.parties[code];
      else if (p.leader === id) p.leader = p.members[0];
    }
    on('tournaments:leave', (d) => {
      const t = get(d.id);
      if (!signupOpen(t) && !checkinOpen(t)) fail('You can no longer leave this tournament.');
      if (t.teams?.length) fail('Teams are already made.');
      leaveParty(t, uid);
      delete t.entrants[uid];
      store.save();
      announce(t);
      return { tournament: view(t, uid) };
    });
    on('tournaments:checkin', (d) => {
      const t = get(d.id);
      if (!t.entrants[uid]) fail('Sign up first.');
      if (!checkinOpen(t)) fail('Check-in opens one hour before the start.');
      t.entrants[uid].checkedIn = true;
      store.save();
      announce(t);
      return { tournament: view(t, uid) };
    });
    on('tournaments:claim', (d) => {
      const t = get(d.id);
      const team = t.teams?.find((x) => x.id === t.winnerTeam);
      if (!team?.members.includes(uid)) fail('Tournament not found.');
      t.claims ||= {};
      (t.claims[uid] ||= {}).claimedAt ||= Date.now();
      store.save();
      return { tournament: view(t, uid) };
    });

    // staff
    const staff = (ev, fn) => on(ev, (d) => {
      if (!safety.can(uid, 'tournaments')) fail("You don't have permission to do that.");
      return fn(d);
    });
    const admin = (t) => ({ tournament: view(t, uid, true) });
    staff('tournaments:admin:list', () => ({
      tournaments: Object.values(D.tournaments).sort((a, b) => b.createdAt - a.createdAt).map((t) => ({ id: t.id, title: t.title, prize: t.prize, phase: phase(t), players: Object.keys(t.entrants).length, startsAt: t.startsAt, image: t.image || null })),
    }));
    staff('tournaments:admin:get', (d) => admin(get(d.id)));
    staff('tournaments:admin:save', (d) => {
      const old = d.id ? D.tournaments[d.id] : null;
      if (d.id && !old) fail('Tournament not found.');
      const fields = clean(d, old || {}, uid);
      const t = old ? Object.assign(old, fields) : { id: store.id(), ...fields, published: false, createdBy: uid, createdAt: Date.now(), entrants: {}, parties: {}, teams: [], reserves: [], rounds: [], winnerTeam: null, claims: {} };
      D.tournaments[t.id] = t;
      store.save();
      safety.log(uid, old ? 'tournament_edit' : 'tournament_create', 'tournament', t.id, '', t.title);
      if (t.published) announce(t);
      return admin(t);
    });
    staff('tournaments:admin:publish', (d) => {
      const t = get(d.id);
      t.published = d.published !== false;
      store.save();
      safety.log(uid, t.published ? 'tournament_publish' : 'tournament_unpublish', 'tournament', t.id, '', t.title);
      announce(t);
      return admin(t);
    });
    staff('tournaments:admin:close', (d) => {
      const t = get(d.id);
      t.signupEndsAt = Math.min(t.signupEndsAt, Date.now());
      store.save();
      announce(t);
      return admin(t);
    });
    staff('tournaments:admin:teams', (d) => {
      const t = get(d.id);
      if (t.rounds?.length) fail('The bracket has already started.');
      if (d.clear) { t.teams = []; t.reserves = []; }
      else {
        const { teams, reserves } = makeTeams(t);
        t.teams = teams;
        t.reserves = reserves;
        teamVoiceChannels(t);
        for (const team of teams) for (const m of team.members) io.to('user:' + m).emit('tournaments', { id: t.id, team: team.name });
      }
      store.save();
      safety.log(uid, d.clear ? 'tournament_teams_clear' : 'tournament_teams', 'tournament', t.id, '', `${t.title}: ${t.teams.length} teams`);
      announce(t);
      return admin(t);
    });
    staff('tournaments:admin:renameTeam', (d) => {
      const t = get(d.id);
      const team = t.teams?.find((x) => x.id === d.teamId);
      if (!team) fail('Team not found.');
      team.name = str(d.name, 40) || team.name;
      const vc = team.voiceId && D.channels[team.voiceId];
      if (vc) { vc.name = team.name; emitServer(D.servers[vc.serverId]); }
      store.save();
      announce(t);
      return admin(t);
    });
    staff('tournaments:admin:move', (d) => {
      // move a player between teams / reserves before the bracket starts
      const t = get(d.id);
      if (t.rounds?.length) fail('The bracket has already started.');
      for (const x of t.teams) x.members = x.members.filter((m) => m !== d.userId);
      t.reserves = (t.reserves || []).filter((m) => m !== d.userId);
      const to = t.teams.find((x) => x.id === d.teamId);
      if (to) to.members.push(d.userId);
      else t.reserves.push(d.userId);
      for (const x of t.teams) x.score = x.members.reduce((s, m) => s + (RANK_SCORE[t.entrants[m]?.rank] ?? 3), 0);
      store.save();
      announce(t);
      return admin(t);
    });
    staff('tournaments:admin:bracket', (d) => {
      const t = get(d.id);
      if (d.clear) { t.rounds = []; t.winnerTeam = null; }
      else {
        if ((t.teams || []).length < 2) fail('Make the teams first.');
        makeBracket(t);
      }
      store.save();
      safety.log(uid, d.clear ? 'tournament_bracket_clear' : 'tournament_bracket', 'tournament', t.id, '', t.title);
      announce(t);
      return admin(t);
    });
    staff('tournaments:admin:result', (d) => {
      const t = get(d.id);
      const r = Number(d.round), i = Number(d.match);
      const m = t.rounds?.[r]?.[i];
      if (!m) fail('Match not found.');
      if (!d.winner) clearWinner(t, r, i);
      else {
        if (![m.a, m.b].includes(d.winner) || !m.a || !m.b) fail('Both teams must be known first.');
        if (m.winner) clearWinner(t, r, i);
        m.score = str(d.score, 20);
        setWinner(t, r, i, d.winner);
        if (t.winnerTeam) {
          const team = t.teams.find((x) => x.id === t.winnerTeam);
          for (const u of team.members) safety.notify(u, 'tournament_won', '', { tournamentId: t.id, title: t.title, prize: t.prizePerPlayer || t.prize });
        }
      }
      store.save();
      safety.log(uid, 'tournament_result', 'tournament', t.id, '', `${t.title}: round ${r + 1} match ${i + 1}`);
      announce(t);
      return admin(t);
    });
    staff('tournaments:admin:message', (d) => {
      const t = get(d.id);
      const team = t.teams?.find((x) => x.id === t.winnerTeam);
      if (!team) fail('There is no winner yet.');
      const text = str(d.text, 2000);
      if (!text) fail('Message is empty.');
      const targets = d.userId ? [d.userId] : team.members;
      t.claims ||= {};
      for (const u of targets) {
        if (!team.members.includes(u)) continue;
        (t.claims[u] ||= {}).note = text;
        safety.notify(u, 'tournament_message', text, { tournamentId: t.id, title: t.title });
      }
      store.save();
      return admin(t);
    });
    staff('tournaments:admin:remove', (d) => {
      const t = get(d.id);
      if (t.teams?.length) fail('Teams are already made. Move the player to reserves instead.');
      leaveParty(t, d.userId);
      delete t.entrants[d.userId];
      store.save();
      announce(t);
      return admin(t);
    });
    staff('tournaments:admin:delete', (d) => {
      const t = get(d.id);
      delete D.tournaments[t.id];
      store.save();
      safety.log(uid, 'tournament_delete', 'tournament', t.id, '', t.title);
      io.emit('tournaments', { id: t.id });
    });
  }
  return { attach, RANKS };
};
