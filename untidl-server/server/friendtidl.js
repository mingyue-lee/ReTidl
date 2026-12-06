// FriendTidl: finding friends, Tinder-style but strictly friends only. Everyone makes a drawn avatar (no photos), a
// 200-character bio and a few lines about themselves (Currently Playing, Favourite Song, Favourite Movie, their own),
// then swipes: right to want them as a friend, left to skip. Someone who swiped right on you comes up second in your
// cards (first if nothing is showing yet); when you swipe right on each other: "Found Friend!" and you're friends.
// Safety, by design:
// - Age groups that never mix (13-15, 16-17, 18+), from the date of birth on the account. Someone without one adds
//   their real one, once (after that only staff change it: Admin Panel). Under 13: not at all.
// - No photos, no gender, no "looking for", no distance. What people write is checked for phone numbers, social media
//   handles and dating words. Reported by 3 different people: out of FriendTidl (staff can let them back).
// - Nobody is shown until they made a profile and turned it on; swipes are limited per day.
//   D.ft[uid] = { on, avatar, bio, fields: [{ k, v }], tut: at, at, swipes: { uid: 'r' | 'l' }, day: 'YYYY-MM-DD', n }
//   D.ftIn[uid] = [uids who swiped right on them, waiting]   D.ftReports[uid] = { reporterId: at }   users[uid].ftBanned
const LIMITS = { bg: 12, skin: 9, head: 3, hair: 18, hairC: 13, brows: 6, eyes: 9, eyeC: 11, mouth: 10, cheeks: 4, glasses: 6, glassC: 9, hat: 9, hatC: 9, shirt: 4, shirtC: 12 }; // (= mobile/src/lib/ftavatar.js PARTS)
const BIO_MAX = 200;
const FIELD_KEYS = ['gender', 'playing', 'song', 'movie', 'game', 'show', 'fandom', 'hobby', 'custom'];
const GENDERS = ['female', 'male', 'nonbinary', 'other']; // (the "gender" line: one of these, not free text)
const FIELDS_MAX = 8;
const FIELD_LABEL_MAX = 24;
const FIELD_VALUE_MAX = 60;
const SWIPES_PER_DAY = 1000; // (enough for a new account to go through everyone in its age group)
const REPORTS_TO_HIDE = 3;
const DECK = 15;

// what can't be written: ways to take it off ReTidl, and dating
const PHONE = /(?:\+?\d[\s().-]*){9,}/;
const HANDLE = /(?:snap(?:chat)?|insta(?:gram)?|\big\b|tiktok|whats\s*app|telegram|discord\s*:|kik|onlyfans|wa\.me|t\.me)\b|@[a-z0-9_.]{3,}/i;
// (careful: not words games and films use, like "single player", "Taken", "Candy Crush", "Hot Wheels")
const DATING = /(?<![\p{L}\d])(?:dating|date\s*me|gf|bf|girl\s*friend|boy\s*friend|relationship|hook\s*up|flirt\p{L}*|sexy|nudes?|sevgili\p{L}*|flört\p{L}*|flort\p{L}*|kız\s*arkadaş\p{L}*|erkek\s*arkadaş\p{L}*|bekar\p{L}*|evlen\p{L}*)(?![\p{L}\d])/iu; // (whole words, Turkish letters too)

const names = require('./ftnames');

const FREE_LIKES = 5; // (who swiped right on you: this many shown without Tide Pro)
const PRO = 3; // (Tide Pro's tier)
// the reward: a card and this many friends found on FriendTidl → REWARD Dalga, once per account
const REWARD = 3, REWARD_FRIENDS = 5;

module.exports = function friendtidl({ D, store, io, fail, str, pub, rels, setRel, notify, safety, broadcastUser, blockedEither, tierOf = () => 0, dalga = () => null, dmNote = () => null }) {
  D.ft ||= {};
  D.ftIn ||= {};
  D.ftReports ||= {};
  D.ftNamesOk ||= []; // (first names staff approved: known from then on, for everyone; folded, see ftnames.js)
  const learned = () => new Set(D.ftNamesOk);
  // (cards made before names were checked: checked now; anything unknown waits for staff)
  // (and ones waiting: checked again, the check lets more real names through by itself now)
  for (const p of Object.values(D.ft)) {
    if (!p.name || (p.nameOk !== undefined && p.nameOk !== 'review')) continue;
    const r = names.check(p.name, learned());
    p.nameOk = r === 'ok' ? true : 'review';
    if (p.nameOk === 'review') p.nameAt = Date.now();
  }

  /** the age group from a date of birth: 'a' 13-15, 'b' 16-17, 'c' 18+; null under 13 or without one */
  function ageOf(birth) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birth || '')) return null;
    const [y, m, d] = birth.split('-').map(Number);
    const now = new Date();
    let age = now.getUTCFullYear() - y;
    if (now.getUTCMonth() + 1 < m || (now.getUTCMonth() + 1 === m && now.getUTCDate() < d)) age--;
    return age;
  }
  const groupOf = (uid) => {
    const age = ageOf(D.users[uid]?.birthDate);
    if (age == null || age < 13) return null;
    return age < 16 ? 'a' : age < 18 ? 'b' : 'c';
  };
  const GROUP_NAME = { a: '13-15', b: '16-17', c: '18+' };

  /** a text that may be shown: nothing that takes people off ReTidl or turns it into dating */
  function checkText(t) {
    if (!t) return;
    if (PHONE.test(t)) fail("FriendTidl profiles can't have phone numbers.");
    if (HANDLE.test(t)) fail("FriendTidl profiles can't have other apps' usernames. Become friends here first.");
    if (DATING.test(t)) fail('FriendTidl is only for finding friends, not dating. Take out the dating words.');
  }
  function cleanAvatar(a) {
    const out = {};
    for (const [k, n] of Object.entries(LIMITS)) {
      const v = Number(a?.[k]);
      if (!Number.isInteger(v) || v < 0 || v >= n) fail('Something is wrong with that avatar. Try again.');
      out[k] = v;
    }
    return out;
  }
  const today = () => new Date().toISOString().slice(0, 10);
  const banned = (uid) => !!D.users[uid]?.ftBanned;

  /** a card: what others see of someone */
  const card = (uid, viewer) => {
    const p = D.ft[uid], u = pub(uid);
    return { id: uid, user: u, name: p.name || '', avatar: p.avatar, bio: p.bio || '', fields: p.fields || [], likedYou: !!viewer && (D.ftIn[viewer] || []).includes(uid) };
  };
  /** may `uid` see `other`'s card (and swipe on them) */
  function visibleTo(uid, other, g = groupOf(uid)) {
    if (other === uid) return false;
    const u = D.users[other], p = D.ft[other];
    if (!u || u.deleted || u.deactivated || u.underage || (u.bannedUntil && u.bannedUntil > Date.now()) || banned(other)) return false;
    if (!p?.on || !p.avatar || !p.tut || !p.name || p.nameOk !== true) return false; // (a card needs a real first name, checked)
    if (!g || groupOf(other) !== g) return false; // (the age groups never mix)
    const r = rels(uid)[other];
    if (r === 'friend' || r === 'blocked' || blockedEither(uid, other)) return false;
    return true;
  }

  function mine(uid) {
    const u = D.users[uid], p = D.ft[uid];
    const g = groupOf(uid);
    const age = ageOf(u.birthDate);
    return {
      needBirth: !u.birthDate, tooYoung: age != null && age < 13, group: g, groupName: g ? GROUP_NAME[g] : null,
      banned: banned(uid), tutorial: !!p?.tut,
      profile: p?.avatar ? { on: !!p.on, name: p.name || '', nameStatus: p.nameOk === true ? 'ok' : p.nameOk === 'rejected' ? 'rejected' : p.name ? 'review' : 'none', nameReason: p.nameReason || '', avatar: p.avatar, bio: p.bio || '', fields: p.fields || [] } : null,
      waiting: (D.ftIn[uid] || []).filter((id) => visibleTo(uid, id, g)).length,
      reward: rewardOf(uid),
    };
  }

  function match(a, b) {
    D.ftIn[a] = (D.ftIn[a] || []).filter((x) => x !== b);
    D.ftIn[b] = (D.ftIn[b] || []).filter((x) => x !== a);
    setRel(a, b, 'friend');
    setRel(b, a, 'friend');
    // (their DM, made if there's none yet, with a note: at the top of both Chats, to say hi easily)
    try { dmNote(b, a, { type: 'ft_match', content: '' }); } catch (e) { console.error('[friendtidl] match note', e.message); }
    store.save();
    for (const [x, y] of [[a, b], [b, a]]) {
      io.to('user:' + x).emit('ft:match', card(y, x));
      try { notify?.add(x, 'ft_match', y); } catch { /* (the notification is extra) */ }
    }
    for (const x of [a, b]) {
      const p = D.ft[x];
      if (!p) continue;
      p.found = (p.found || 0) + 1; // (friends found on FriendTidl)
      rewardIfDue(x);
    }
    store.save();
    broadcastUser(a);
    broadcastUser(b);
  }
  /** a card and REWARD_FRIENDS friends found here: REWARD Dalga (once) */
  function rewardIfDue(uid) {
    const p = D.ft[uid], u = D.users[uid];
    if (!p?.avatar || !u || u.ftReward || (p.found || 0) < REWARD_FRIENDS) return;
    u.ftReward = Date.now();
    try { dalga()?.give(uid, REWARD, 'friendtidl'); } catch (e) { console.error('[friendtidl] reward', e.message); }
    io.to('user:' + uid).emit('ft:reward', { n: REWARD });
    store.save();
  }
  /** a card shown for the first time: straight into the decks of everyone in its age group who has a card and hasn't
   *  swiped on it (their apps put it in at once, even on "No one new right now") */
  function announce(uid) {
    const p = D.ft[uid];
    if (!p || p.announced) return;
    const g = groupOf(uid);
    if (!g || !p.on || !p.avatar || !p.tut || p.nameOk !== true || banned(uid)) return;
    p.announced = Date.now();
    for (const [other, q] of Object.entries(D.ft)) {
      if (other === uid || !q.avatar || q.swipes?.[uid] || !visibleTo(other, uid)) continue;
      io.to('user:' + other).emit('ft:new', card(uid, other));
    }
  }
  const rewardOf = (uid) => ({ n: REWARD, goal: REWARD_FRIENDS, have: Math.min(REWARD_FRIENDS, D.ft[uid]?.found || 0), card: !!D.ft[uid]?.avatar, got: !!D.users[uid]?.ftReward });

  function attach(socket, on, uid) {
    on('ft:me', () => mine(uid));

    // the date of birth, for an account made before it was asked (once: after that only staff change it)
    on('ft:birth', (d) => {
      const u = D.users[uid];
      if (u.birthDate) fail('Your date of birth is already set. Staff can fix it if it is wrong: open a ticket.');
      const b = String(d.birth || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(b)) fail('Please enter your date of birth.');
      const [y, m, dd] = b.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, dd));
      if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== dd || dt > new Date()) fail('Please enter your date of birth.');
      const age = ageOf(b);
      if (age > 100) fail('Please enter your date of birth.');
      u.birthDate = b;
      store.save();
      safety.log?.(uid, 'birth_set', 'user', uid, '', b);
      return mine(uid);
    });

    on('ft:tutorial', () => {
      (D.ft[uid] ||= {}).tut = Date.now();
      store.save();
      return mine(uid);
    });

    on('ft:save', (d) => {
      if (banned(uid)) fail("You can't use FriendTidl right now.");
      if (!groupOf(uid)) fail('Add your date of birth first.');
      const avatar = cleanAvatar(d.avatar);
      // the first name, shown big on the card (required; letters only: no numbers, usernames or links)
      const name = names.tidy(str(d.name, 20));
      if (!name) fail('Write your first name.');
      if (!/^\p{L}[\p{L}' -]{0,19}$/u.test(name)) fail('Your first name can only have letters.');
      checkText(name);
      // a real first name: a known one is shown at once, an unknown one waits for staff, nonsense is refused
      const was = D.ft[uid] || {};
      const verdict = names.check(name, learned());
      if (verdict.bad) fail(verdict.bad);
      if (was.nameOk === 'rejected' && names.fold(was.name) === names.fold(name)) fail("That name wasn't accepted. Write your real first name.");
      const nameOk = verdict === 'ok' || (was.nameOk === true && names.fold(was.name) === names.fold(name)) ? true : 'review';
      const bio = str(d.bio, BIO_MAX).replace(/\n{3,}/g, '\n\n');
      checkText(bio);
      const fields = [];
      for (const f of Array.isArray(d.fields) ? d.fields.slice(0, FIELDS_MAX) : []) {
        const k = FIELD_KEYS.includes(f?.k) ? f.k : 'custom';
        const v = str(f?.v, FIELD_VALUE_MAX);
        if (!v) continue;
        if (k === 'gender') { if (GENDERS.includes(v) && !fields.some((x) => x.k === 'gender')) fields.push({ k, v }); continue; }
        const label = k === 'custom' ? str(f?.label, FIELD_LABEL_MAX) : undefined;
        if (k === 'custom' && !label) continue;
        checkText(v);
        if (label) checkText(label);
        fields.push(label ? { k, label, v } : { k, v });
      }
      const p = (D.ft[uid] ||= {});
      if (nameOk === 'review' && (p.nameOk !== 'review' || names.fold(p.name) !== names.fold(name))) p.nameAt = Date.now();
      delete p.nameReason;
      Object.assign(p, { name, nameOk, avatar, bio, fields, on: d.on !== false, at: p.at || Date.now(), tut: p.tut || Date.now() });
      store.save();
      announce(uid);
      return mine(uid);
    });

    // the cards to swipe: people of your age group you haven't swiped on, not friends; the ones who swiped right on
    // you are put in early (second, so the one showing now stays), the rest a little shuffled, newest profiles first
    on('ft:deck', (d) => {
      const g = groupOf(uid);
      const p = D.ft[uid];
      if (!g || banned(uid) || !p?.avatar) return { cards: [] };
      const skip = new Set(Array.isArray(d?.exclude) ? d.exclude.slice(0, 100).map(String) : []);
      const swiped = p.swipes || {};
      const ok = (id) => !swiped[id] && !skip.has(id) && visibleTo(uid, id, g);
      const liked = (D.ftIn[uid] || []).filter(ok);
      const rest = Object.keys(D.ft).filter((id) => ok(id) && !liked.includes(id))
        .map((id) => [(D.ft[id].at || 0) / 864e5 + Math.random() * 6, id]).sort((a, b) => b[0] - a[0]).map(([, id]) => id);
      const list = rest.slice(0, DECK);
      liked.slice(0, 5).forEach((id, i) => list.splice(Math.min(list.length, 1 + i * 2), 0, id));
      return { cards: list.slice(0, DECK).map((id) => card(id, uid)) };
    });

    on('ft:swipe', (d) => {
      const other = String(d.userId || '');
      const p = D.ft[uid];
      if (!p?.avatar || banned(uid)) fail("You can't use FriendTidl right now.");
      if (!visibleTo(uid, other)) return { ok: true }; // (gone meanwhile)
      if (p.day !== today()) { p.day = today(); p.n = 0; }
      if (p.n >= SWIPES_PER_DAY) fail("That's all the swipes for today. Come back tomorrow!");
      p.n++;
      const right = d.dir === 'r';
      (p.swipes ||= {})[other] = right ? 'r' : 'l';
      if (!right) { D.ftIn[uid] = (D.ftIn[uid] || []).filter((x) => x !== other); store.save(); return { ok: true }; }
      if (D.ft[other]?.swipes?.[uid] === 'r') { match(uid, other); return { ok: true, match: card(other, uid) }; }
      // they come up early in the other one's cards (second, after the one they are looking at)
      const q = (D.ftIn[other] ||= []);
      if (!q.includes(uid)) q.push(uid);
      if (q.length > 50) q.shift();
      store.save();
      io.to('user:' + other).emit('ft:liked', card(uid, other)); // (their deck puts it in second place right away)
      return { ok: true };
    });

    // reported: to staff as a normal report, and out of FriendTidl once 3 different people reported them
    on('ft:report', (d) => {
      const other = String(d.userId || '');
      if (!D.users[other] || other === uid) fail('User not found.');
      (D.ftReports[other] ||= {})[uid] = Date.now();
      const p = (D.ft[uid] ||= {});
      (p.swipes ||= {})[other] = 'l';
      if (Object.keys(D.ftReports[other]).length >= REPORTS_TO_HIDE && !D.users[other].ftBanned) {
        D.users[other].ftBanned = { at: Date.now(), by: 'reports' };
        safety.log?.('system', 'ft_hidden', 'user', other, 'FriendTidl reports');
      }
      store.save();
      return { ok: true };
    });

    // "Wants to be your friend": who swiped right on you and is waiting, newest first. Without Tide Pro the first
    // FREE_LIKES are shown and the rest only as a number (and their avatars, blurred in the apps)
    on('ft:likes', () => {
      const g = groupOf(uid);
      const ids = (D.ftIn[uid] || []).filter((id) => visibleTo(uid, id, g) && !D.ft[uid]?.swipes?.[id]).reverse();
      const pro = tierOf(uid) >= PRO;
      const shown = pro ? ids : ids.slice(0, FREE_LIKES);
      const locked = ids.slice(shown.length);
      return { pro, free: FREE_LIKES, total: ids.length, people: shown.map((id) => card(id, uid)), locked: locked.length, lockedAvatars: locked.slice(0, 6).map((id) => D.ft[id].avatar) };
    });

    // staff: first names that aren't known yet (Admin Panel → FriendTidl Names): yes (shown, and known from now on for
    // everyone) or no (they're asked for their real first name, with why)
    on('admin:ftnames', () => {
      if (!safety.can?.(uid, 'ban')) fail("You don't have permission to do that.");
      const rows = Object.entries(D.ft).filter(([, p]) => p.name && p.nameOk === 'review' && D.users[uid]).sort((a, b) => (a[1].nameAt || 0) - (b[1].nameAt || 0)).slice(0, 200);
      return { names: rows.filter(([id]) => D.users[id] && !D.users[id].deleted).map(([id, p]) => ({ userId: id, user: pub(id), name: p.name, at: p.nameAt || p.at || 0, avatar: p.avatar, bio: p.bio || '', age: ageOf(D.users[id].birthDate) })) };
    });
    on('admin:ftname', (d) => {
      if (!safety.can?.(uid, 'ban')) fail("You don't have permission to do that.");
      const p = D.ft[String(d.userId || '')];
      if (!p?.name) fail('User not found.');
      if (d.ok) {
        p.nameOk = true;
        setTimeout(() => announce(String(d.userId)), 0); // (approved: now everyone gets to swipe them)
        for (const w of names.fold(p.name).split(/[\s-]+/).filter(Boolean)) if (!D.ftNamesOk.includes(w)) D.ftNamesOk.push(w.replace(/'/g, ''));
      } else {
        p.nameOk = 'rejected';
        p.nameReason = str(d.reason, 200);
      }
      store.save();
      safety.log?.(uid, d.ok ? 'ft_name_ok' : 'ft_name_no', 'user', String(d.userId), p.nameReason || '', p.name);
      io.to('user:' + d.userId).emit('ft:me', mine(String(d.userId)));
      return { ok: true };
    });

    // staff: someone's date of birth (wrong one) and their FriendTidl ban
    on('admin:ft', (d) => {
      if (!safety.can?.(uid, 'ban')) fail("You don't have permission to do that.");
      const u = D.users[String(d.userId || '')];
      if (!u) fail('User not found.');
      if ('birth' in d) {
        const b = String(d.birth || '');
        if (b && !/^\d{4}-\d{2}-\d{2}$/.test(b)) fail('Please enter a date of birth.');
        const was = u.birthDate || '';
        if (b) u.birthDate = b; else delete u.birthDate;
        if (b) u.ageCheck = { status: 'ok', at: Date.now(), how: 'staff' }; // (staff checked it: no age check for it)
        safety.log?.(uid, 'birth_change', 'user', u.id, '', `${was || '–'} → ${b || '–'}`);
      }
      if ('banned' in d) {
        if (d.banned) u.ftBanned = { at: Date.now(), by: uid }; else { delete u.ftBanned; delete D.ftReports[u.id]; }
        safety.log?.(uid, d.banned ? 'ft_ban' : 'ft_unban', 'user', u.id);
      }
      store.save();
      return { birthDate: u.birthDate || null, estimated: !!u.birthEstimated, age: ageOf(u.birthDate), group: groupOf(u.id) ? GROUP_NAME[groupOf(u.id)] : null, ftBanned: !!u.ftBanned, ftReports: Object.keys(D.ftReports[u.id] || {}).length };
    });
  }

  /** for the admin panel's user page */
  const adminInfo = (id) => {
    const u = D.users[id];
    if (!u) return null;
    const g = groupOf(id);
    return { birthDate: u.birthDate || null, estimated: !!u.birthEstimated, age: ageOf(u.birthDate), group: g ? GROUP_NAME[g] : null, ftBanned: !!u.ftBanned, ftReports: Object.keys(D.ftReports[id] || {}).length, ftProfile: !!D.ft[id]?.avatar };
  };

  const pendingNames = () => Object.values(D.ft).filter((p) => p.name && p.nameOk === 'review').length;
  return { attach, adminInfo, groupOf, ageOf, pendingNames };
};
