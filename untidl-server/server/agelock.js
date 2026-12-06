// Under 13: staff can mark an account as under 13 (ReTidl is for 13 and over). It is locked like a permanent ban,
// but nothing it made is deleted or hidden, and it can still log in: it sees only a screen that says why, with a
// form to prove it is 13 or older (a birth date and a photo of an ID card or passport). Staff with "ban" look at the
// form in Admin Panel → Age Checks and let the account back in, or say why not (then a new form can be sent).
//   users[id].underage = { at, by, reason? }
//   D.ageChecks = [{ id, userId, at, birth: 'YYYY-MM-DD', age, note, file?, status: 'pending' | 'approved' | 'denied',
//                    by?, decidedAt?, reason? }]
// The ID photo is not in data/media (that is served to anyone with its link): it is kept in data/agechecks, shown
// only to staff through the socket, and deleted as soon as the form is answered.
//
// Face scan (Didit, accord.config.json → "didit": { apiKey, webhookSecret, workflowId, monthly? }): instead of the
// form, the locked person can scan their face on Didit's page. Didit's workflow estimates the age; a face that looks
// under 15 or over 18 is asked for an ID there too. Didit tells us at /didit/webhook (signed); the server then asks
// Didit for the result itself and opens the account when the ID's birth date says 13+ or the face looks 15+ (a margin:
// face estimates are off by a few years). Didit's answer can hold the face / ID images (the privacy policy says ReTidl
// may receive them); the server keeps only the result, never the images. Free credit is $10 a month, so at most
// `monthly` scans (default 80) are started each month and 3 a week per person; after that, the form.
//   D.ageScans = [{ id: Didit session id, userId, at, status: 'open' | 'approved' | 'declined' | 'review', age?, how?, reason? }]
//   D.ageScanMonth = { key: 'YYYY-MM', n }
//
// Age check for everyone else (the "gate"): an account whose date of birth says under 13 (or a 10–12 account) or over
// 20 has to do the same face scan before using ReTidl (the server refuses everything else, like the lock). The result:
//   - an approved ID: its birth date becomes theirs (under 13 on an account that said 20+: locked as under 13);
//   - said under 13 but the face shows 13+: they pick their real date of birth (13–20, the face's range);
//   - said over 20 and the ID agrees: nothing changes;
//   - said over 20 but the face shows a teen (no ID needed by Didit): they pick their real date of birth (13–20).
// While it's in review, or when no scan can start (monthly limit, 3 a week, not set up), they're let through for now.
// After that the date only changes through a ticket (staff: admin:ft, which also counts as checked).
//   users[id].ageCheck = { status: 'fix' | 'ok', at, how, min?, max? }
const { SITE_URL, SITE_HOST } = require('./site'); // (the configured domain: server/site.js)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

module.exports = function agelock({ D, store, safety, fail, str, pub, broadcastUser, dataDir, sniffImage, didit = {}, origin = SITE_URL }) {
  D.ageChecks ||= [];
  D.ageScans ||= [];
  const DIR = path.join(dataDir, 'agechecks');
  try { fs.mkdirSync(DIR, { recursive: true }); } catch { /* made when the first form comes */ }

  /** what a locked account may still do: this screen, download its chats, delete itself, log out */
  const OK = new Set(['agecheck:mine', 'agecheck:submit', 'agecheck:scan', 'agecheck:scanned', 'agecheck:birth', 'account:export', 'account:delete', 'user:logout',
    'ticket:create', 'ticket:reply', 'ticket:get', 'tickets:mine']); // (a closed account asks the team to check it with a ticket)
  const locked = (uid) => !!D.users[uid]?.underage;
  const lastOf = (uid) => { for (let i = D.ageChecks.length - 1; i >= 0; i--) if (D.ageChecks[i].userId === uid) return D.ageChecks[i]; return null; };
  const mine = (uid) => {
    const c = lastOf(uid);
    const s = lastScan(uid);
    const g = gateMode(uid), ac = D.users[uid]?.ageCheck;
    return { underage: locked(uid), gate: g ? { mode: g, said: stated(D.users[uid]), min: ac?.min ?? 13, max: ac?.max ?? 120 } : null, check: c ? { status: c.status, at: c.at, reason: c.reason || '' } : null,
      scan: s ? { status: s.status, at: s.at, reason: s.reason || '' } : null, canScan: scanReady() && !scanBlock(uid), scanWhy: scanBlock(uid),
      triesLeft: Math.max(0, TRIES - failsOf(uid)), closed: !!D.users[uid]?.ageFailed, ticket: closedTicket(uid) };
  };
  /** a closed account's newest ticket: its number, status and the team's last answer */
  const closedTicket = (uid) => {
    if (!D.users[uid]?.ageFailed) return null;
    const t = Object.values(D.tickets || {}).filter((x) => x.reporterId === uid && x.createdAt >= D.users[uid].ageFailed.at).sort((a, b) => b.createdAt - a.createdAt)[0];
    if (!t) return null;
    const reply = [...(t.messages || [])].reverse().find((m) => m.staff && !m.system && m.text);
    return { id: t.id, number: t.number, status: t.status, reply: reply?.text || '', replyAt: reply?.at || null };
  };
  const dropFile = (c) => { if (c.file) { try { fs.unlinkSync(path.join(DIR, c.file)); } catch { /* gone already */ } delete c.file; } };
  const age = (y, m, d) => {
    const now = new Date();
    let a = now.getFullYear() - y;
    if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) a--;
    return a;
  };

  // ---------------------------------------------------------------- face scan (Didit)
  const API = 'https://verification.didit.me/v3';
  const KEY = String(didit.apiKey || '').trim(), SECRET = String(didit.webhookSecret || '').trim(), FLOW = String(didit.workflowId || '').trim();
  // (no monthly limit unless one is set in the config (didit.monthly): Didit's own credit decides. When Didit says
  // there is no credit left, scans pause for an hour, so the age check lets people through instead of blocking them)
  const MONTHLY = Math.round(+didit.monthly) > 0 ? Math.round(+didit.monthly) : Infinity;
  let noCreditUntil = 0;
  const scanReady = () => !!(KEY && SECRET && FLOW);
  const lastScan = (uid) => { for (let i = D.ageScans.length - 1; i >= 0; i--) if (D.ageScans[i].userId === uid) return D.ageScans[i]; return null; };
  const monthKey = () => new Date().toISOString().slice(0, 7);
  const usedThisMonth = () => (D.ageScanMonth?.key === monthKey() ? D.ageScanMonth.n : 0);
  /** why this person can't start a scan now ('' = they can) */
  // Two tries: a scan that ends without passing (declined, not finished, an ID under 13) is one. After the second the
  // account is closed (locked; only a ticket to the team, who can open it again in Admin: "Not under 13").
  //   users[id].ageFailed = { at }, users[id].ageTriesFrom (staff opened it again: tries counted from then)
  const TRIES = 2;
  const failsOf = (uid) => { const from = D.users[uid]?.ageTriesFrom || 0; return D.ageScans.filter((s) => s.userId === uid && s.status === 'declined' && s.at > from).length; };
  function closeIfTwice(uid) {
    const u = D.users[uid];
    if (!u || u.ageFailed || failsOf(uid) < TRIES) return;
    u.ageFailed = { at: Date.now() };
    if (!u.underage) u.underage = { at: Date.now(), by: null, reason: 'Failed the age check twice' };
    safety.log(uid, 'underage_on', 'user', uid, 'Failed the age check twice');
  }
  const scanBlock = (uid) => {
    if (D.users[uid]?.ageFailed) return 'Your account is closed because the age check failed twice. Open a ticket so our team can check it.';
    if (!scanReady()) return 'The face scan is not available right now. Try again later.';
    if (usedThisMonth() >= MONTHLY) return 'The face scan is not available again until next month.';
    if (Date.now() < noCreditUntil) return 'The face scan is not available right now. Try again later.';
    // (scans started but never finished: at most 4 in a week, they cost money too)
    const week = D.ageScans.filter((s) => s.userId === uid && s.at > Date.now() - 7 * 864e5).length;
    if (week >= 4) return 'Too many face scans were started this week. Try again in a few days.';
    return '';
  };
  const diditFetch = async (p, opt = {}) => {
    const r = await fetch(API + p, { ...opt, headers: { 'x-api-key': KEY, 'Content-Type': 'application/json', ...(opt.headers || {}) }, signal: AbortSignal.timeout(15000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`didit ${r.status}: ${String(j.detail || j.error || JSON.stringify(j)).slice(0, 200)}`);
    return j;
  };
  /** every value under these keys anywhere in Didit's answer (its shape has more than one version) */
  const findAll = (o, names, out = [], depth = 0) => {
    if (!o || typeof o !== 'object' || depth > 8) return out;
    for (const [k, v] of Object.entries(o)) {
      if (names.includes(k) && (typeof v === 'number' || typeof v === 'string')) out.push(v);
      else findAll(v, names, out, depth + 1);
    }
    return out;
  };
  const yearsFrom = (dob) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dob)); return m ? age(+m[1], +m[2], +m[3]) : null; };
  // ---------------------------------------------------------------- the age check for everyone (gate)
  /** what their date of birth says: 'young' (under 13, or a 10–12 account), 'adult' (over 20) or null */
  const stated = (u) => {
    if (!u) return null;
    if (u.ageGroup === '10-12') return 'young';
    const a = yearsFrom(u.birthDate);
    return a == null ? null : a < 13 ? 'young' : a > 20 ? 'adult' : null;
  };
  const needsCheck = (u) => !!u && !u.deleted && !u.bot && !u.underage && u.ageCheck?.status !== 'ok' && (u.ageCheck?.status === 'fix' || !!stated(u));
  /** null, or 'fix' (pick the real date of birth), 'scan' (do the scan), 'review' / 'later' (let through for now) */
  // A date of birth under 13 on an account without a parent's consent (not a 10–12 account) is locked as under 13 at
  // once, whichever way the date got there (FriendTidl's prompt never refused it). The lock screen's face scan is the way
  // back; after it they set their real date of birth. Checked here (every 'me' and action), at start and every 10 minutes.
  // A scan that passed on the face alone (no ID date): the date of birth still said under 13 until they typed their
  // real one. Now it's put right at once from the face's estimate (today, that many years ago; users[id].birthEstimated)
  // and they're still asked for the exact date. Scans that passed before this are put right the same way (sweep).
  function provisional(u, age) {
    const a = Math.floor(Number(age));
    if (!u || !(a >= 13 && a < 120)) return;
    const said = yearsFrom(u.birthDate);
    if (said != null && said >= 13) return;
    const d = new Date();
    const was = u.birthDate || '';
    u.birthDate = `${d.getUTCFullYear() - a}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
    u.birthEstimated = true;
    safety.log(u.id, 'birth_change', 'user', u.id, 'age check (face estimate)', `${was || '–'} → ${u.birthDate}`);
  }
  function repairPassed(u) {
    if (!u || u.deleted || u.ageGroup === '10-12') return false;
    const said = yearsFrom(u.birthDate);
    if (said != null && said >= 13) return false;
    let s = null;
    for (let i = D.ageScans.length - 1; i >= 0; i--) if (D.ageScans[i].userId === u.id && D.ageScans[i].status === 'approved') { s = D.ageScans[i]; break; }
    if (!s || !(s.age >= 13)) return false;
    if (u.underage && /^Date of birth /.test(u.underage.reason || '')) delete u.underage; // (locked again by mistake after passing)
    provisional(u, s.age);
    if (u.ageCheck?.status !== 'ok') u.ageCheck = { status: 'fix', at: Date.now(), how: s.how || 'face', min: 13, max: s.age > 20 ? 120 : 20 };
    return true;
  }
  // Locked only because the date of birth said under 13: opened by itself on their 13th birthday (checked with the
  // sweep, every 10 minutes). A lock staff gave, or a closed account (two failed checks), stays.
  function birthdayOpen(u) {
    if (!u?.underage || u.deleted || u.ageFailed || !/^Date of birth /.test(u.underage.reason || '')) return false;
    const a = yearsFrom(u.birthDate);
    if (a == null || a < 13) return false;
    delete u.underage;
    u.ageCheck = { status: 'ok', at: Date.now(), how: 'birthday' };
    safety.log(u.id, 'underage_off', 'user', u.id, '13th birthday');
    return true;
  }
  function autoLock(u) {
    if (!u || u.deleted || u.bot || u.underage || u.ageCheck || u.ageGroup === '10-12' || safety.isFounder?.(u.id)) return false;
    const a = yearsFrom(u.birthDate);
    if (a == null || a >= 13) return false;
    u.underage = { at: Date.now(), by: null, reason: `Date of birth ${u.birthDate} (under 13)` };
    safety.log(u.id, 'underage_on', 'user', u.id, 'date of birth under 13');
    return true;
  }
  const sweep = () => {
    let n = 0;
    for (const u of Object.values(D.users)) if (birthdayOpen(u) || repairPassed(u) || autoLock(u)) { n++; try { broadcastUser(u.id); } catch { /* not online */ } }
    if (n) { store.save(); console.log(`[agelock] ${n} account(s) with a date of birth under 13 locked, opened or put right`); }
  };
  setTimeout(sweep, 5000);
  setInterval(sweep, 10 * 60e3).unref?.();

  function gateMode(uid) {
    const u = D.users[uid];
    if (autoLock(u)) { store.save(); setImmediate(() => broadcastUser(uid)); return null; }
    if (!needsCheck(u)) return null;
    if (u.ageCheck?.status === 'fix') return 'fix';
    const s = lastScan(uid);
    if (s?.status === 'review') return 'review';
    return scanBlock(uid) && !(s?.status === 'open' && s.at > Date.now() - 3600e3) ? 'later' : 'scan';
  }
  /** refuse everything but the check screen (only while it can actually be done) */
  const gated = (uid) => { const m = gateMode(uid); return m === 'fix' || m === 'scan'; };
  const iso = (dob) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dob || '')); return m ? `${m[1]}-${m[2]}-${m[3]}` : null; };
  function settleGate(s, { status, idYears, idDob, est }) {
    const u = D.users[s.userId];
    if (!u) return;
    const said = stated(u) || 'adult';
    const done = (how, extra = {}) => { u.ageCheck = { status: 'ok', at: Date.now(), how, ...extra }; };
    const fix = (min, max) => { u.ageCheck = { status: 'fix', at: Date.now(), how: 'face', min, max }; provisional(u, s.age); };
    if (status !== 'approved') {
      s.status = 'declined';
      s.reason = status === 'abandoned' || status === 'expired' ? 'The face scan was not finished.' : 'The face scan could not confirm your age. Try the face scan again.';
      return;
    }
    s.status = 'approved';
    if (idYears != null) {
      s.age = idYears; s.how = 'id';
      if (idYears < 13 && said !== 'young') {
        u.underage = { at: Date.now(), by: null, reason: 'Age check (Didit): the ID shows under 13' };
        safety.log(s.userId, 'underage_on', 'user', s.userId, 'Didit ID');
      } else if (said === 'adult' && idYears > 20) done('id');
      else {
        const was = u.birthDate || '';
        if (iso(idDob)) u.birthDate = iso(idDob);
        done('id');
        safety.log(s.userId, 'birth_change', 'user', s.userId, 'Didit ID', `${was || '–'} → ${u.birthDate || '–'}`);
      }
    } else if (est != null) {
      s.age = Math.round(est * 10) / 10; s.how = 'face';
      if (est > 20 && said === 'adult') done('face');
      else if (est >= 15) fix(13, est > 20 ? 120 : 20);
      else if (said === 'young') done('face');
      else { s.status = 'declined'; s.reason = 'The face scan could not confirm your age. Try the face scan again.'; return; }
    } else if (said === 'adult') done('review');
    else fix(13, 20);
    safety.log(s.userId, 'agecheck_gate', 'user', s.userId, `${s.how || ''} ${s.age ?? ''} ${u.ageCheck?.status || ''}`);
  }

  const open = (uid, how, years, dob) => {
    const u = D.users[uid];
    if (!u?.underage) return;
    delete u.underage;
    // (their date of birth still says under 13, or nothing: the ID's date becomes theirs, or they pick it, 13–20)
    const said = yearsFrom(u.birthDate);
    if (how === 'id' && iso(dob)) { u.birthDate = iso(dob); delete u.birthEstimated; u.ageCheck = { status: 'ok', at: Date.now(), how: 'id' }; }
    else if (said == null || said < 13) { u.ageCheck = { status: 'fix', at: Date.now(), how, min: 13, max: years > 20 ? 120 : 20 }; provisional(u, years); }
    else u.ageCheck = { status: 'ok', at: Date.now(), how };
    D.ageChecks.push({ id: crypto.randomBytes(8).toString('hex'), userId: uid, at: Date.now(), birth: '', age: years, note: `Didit ${how}`, status: 'approved', by: null, decidedAt: Date.now() });
    if (D.ageChecks.length > 2000) D.ageChecks.splice(0, D.ageChecks.length - 2000);
    broadcastUser(uid);
    safety.log(uid, 'agecheck_scan_ok', 'user', uid, `${how} ${years}`);
  };
  /** ask Didit for this session's result and act on it (never on what the webhook itself says) */
  async function settle(sessionId) {
    const s = D.ageScans.find((x) => x.id === sessionId);
    if (!s || s.status === 'approved' || s.status === 'declined') return;
    const d = await diditFetch(`/session/${encodeURIComponent(sessionId)}/decision/`);
    if (String(d.vendor_data || '') !== s.userId) return; // (not the session we started for them)
    const status = String(d.status || '').toLowerCase();
    if (!['approved', 'declined', 'in review', 'abandoned', 'expired'].includes(status)) return; // still going
    const ids0 = (d.id_verifications || d.decision?.id_verifications || []).filter((v) => String(v?.status || '').toLowerCase() === 'approved');
    const lives0 = d.liveness_checks || d.decision?.liveness_checks || [];
    const est0 = findAll(lives0.length ? lives0 : d, ['age_estimation', 'estimated_age']).map(Number).find((n) => Number.isFinite(n) && n > 0 && n < 120);
    // "In Review": someone looks at it in Didit's console; that answer comes as another webhook (24–48 hours)
    if (status === 'in review') { s.status = 'review'; delete s.reason; store.save(); broadcastUser(s.userId); return; }
    // the age check for everyone (not a locked account): its own rules
    if (s.kind === 'gate') {
      const idv = ids0.find((v) => yearsFrom(v.date_of_birth) != null);
      settleGate(s, { status, idYears: idv ? yearsFrom(idv.date_of_birth) : null, idDob: idv?.date_of_birth, est: est0 });
      if (s.status === 'declined') closeIfTwice(s.userId);
      store.save();
      broadcastUser(s.userId);
      return;
    }
    // (a reviewer's answer: theirs counts, whatever the estimate said)
    if (s.status === 'review' && status === 'approved') { s.status = 'approved'; s.how = 'review'; open(s.userId, 'review', s.age || 0); store.save(); return; }
    if (s.status === 'review' && status === 'declined') { s.status = 'declined'; s.reason = 'The face scan could not show that you are 13 or older. Try the face scan again.'; closeIfTwice(s.userId); store.save(); broadcastUser(s.userId); return; }
    // the ID's birth date wins (only from an ID check Didit approved); then the face's estimate (15+ with the margin)
    const ids = (d.id_verifications || d.decision?.id_verifications || []).filter((v) => String(v?.status || '').toLowerCase() === 'approved');
    const idYears = ids.map((v) => yearsFrom(v.date_of_birth)).find((y) => y != null);
    const lives = d.liveness_checks || d.decision?.liveness_checks || [];
    const faceOk = lives.length ? lives.some((l) => String(l?.status || '').toLowerCase() === 'approved') : status === 'approved';
    const est = findAll(lives.length ? lives : d, ['age_estimation', 'estimated_age']).map(Number).find((n) => Number.isFinite(n) && n > 0 && n < 120);
    if (idYears != null) {
      s.age = idYears; s.how = 'id';
      if (idYears >= 13) { s.status = 'approved'; open(s.userId, 'id', idYears, ids.find((v) => yearsFrom(v.date_of_birth) != null)?.date_of_birth); }
      else { s.status = 'declined'; s.reason = 'Your ID shows you are under 13.'; }
    } else if (est != null && faceOk && status !== 'declined') {
      s.age = Math.round(est * 10) / 10; s.how = 'face';
      if (est >= 15 && status === 'approved') { s.status = 'approved'; open(s.userId, 'face', s.age); }
      else { s.status = 'declined'; s.reason = 'The face scan could not show that you are 13 or older. Try the face scan again.'; }
    } else { s.status = 'declined'; s.reason = status === 'abandoned' || status === 'expired' ? 'The face scan was not finished.' : 'The face scan could not show that you are 13 or older. Try the face scan again.'; }
    if (s.status === 'declined') closeIfTwice(s.userId);
    store.save();
    broadcastUser(s.userId);
  }
  // ---------------------------------------------------------------- Didit's own user status, always followed
  // A person blocked in Didit's console (Users → Change status → Blocked) is banned on ReTidl too, and unbanned when
  // they're made Active again (only a ban this made: never one staff gave). Kept in step three ways: the signed
  // user.status.updated webhook, after every scan, and a full pass over Didit's users every 30 minutes. The status is
  // always read from Didit itself (GET /v3/users/{id}/), never taken from the webhook.
  //   users[id].didit = { status: 'ACTIVE' | 'FLAGGED' | 'BLOCKED', at }, users[id].diditBlock = { at } (the ban is ours)
  const FAR = 50 * 365 * 864e5; // (a long ban, not a permanent one: a permanent ban deletes what they made)
  function applyStatus(uid, status, diditId) {
    const u = D.users[uid];
    if (!u || u.deleted) return;
    if (diditId && u.didit?.id !== String(diditId)) { u.didit = { ...(u.didit || {}), id: String(diditId) }; store.save(); }
    if (safety.isFounder?.(uid)) return;
    status = String(status || '').toUpperCase();
    if (!['ACTIVE', 'FLAGGED', 'BLOCKED'].includes(status)) return;
    if (u.didit?.status === status && (status !== 'BLOCKED' || u.diditBlock)) return;
    u.didit = { ...(u.didit || {}), status, at: Date.now() };
    if (status === 'BLOCKED' && !u.diditBlock) {
      const already = u.bannedUntil && u.bannedUntil > Date.now();
      u.diditBlock = { at: Date.now(), ours: !already };
      if (!already) safety.banUser(uid, null, Date.now() + FAR, 'Blocked by the age check (Didit)');
      safety.log(uid, 'ban', 'user', uid, 'Blocked in Didit', already ? 'already banned' : 'until unblocked in Didit');
    } else if (status !== 'BLOCKED' && u.diditBlock) {
      if (u.diditBlock.ours && u.banReason === 'Blocked by the age check (Didit)') { u.bannedUntil = null; u.banReason = ''; delete u.banSnap; }
      delete u.diditBlock;
      safety.log(uid, 'unban', 'user', uid, 'Made active in Didit');
    }
    store.save();
    broadcastUser(uid);
  }
  async function checkUser(uid) {
    if (!scanReady() || !D.users[uid]) return;
    try { const r = await diditFetch(`/users/${encodeURIComponent(uid)}/`); applyStatus(uid, r.status, r.didit_internal_id || r.vendor_user_id || r.id); }
    catch (e) { if (!/ 404/.test(e.message)) console.warn('[didit] user', e.message); }
  }
  async function syncUsers() {
    if (!scanReady()) return;
    try {
      for (let off = 0, pages = 0; pages < 100; pages++, off += 100) {
        const r = await diditFetch(`/users/?limit=100&offset=${off}`);
        for (const x of r.results || []) if (D.users[x.vendor_data]) applyStatus(x.vendor_data, x.status, x.didit_internal_id || x.vendor_user_id || x.id);
        if (!r.next || !(r.results || []).length) break;
      }
    } catch (e) { console.warn('[didit] users', e.message); }
  }
  setTimeout(syncUsers, 20e3);
  setInterval(syncUsers, 30 * 60e3).unref?.();

  /** POST /didit/webhook (raw body): signed by Didit; answered at once, the result is fetched after */
  function webhook(req, res) {
    if (!scanReady()) return res.status(503).end();
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from(String(req.body || ''));
    const ts = Number(req.headers['x-timestamp']);
    if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300) return res.status(401).end();
    let body;
    try { body = JSON.parse(raw.toString('utf8')); } catch { return res.status(400).end(); }
    const hmac = (s) => crypto.createHmac('sha256', SECRET).update(s).digest('hex');
    const same = (a, b) => { a = String(a || ''); return a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b)); };
    const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
    const h = req.headers;
    const v2 = hmac(JSON.stringify(sorted(body))), v1 = hmac(raw);
    const ok = [h['x-signature-v2'], h['x-signature-v2-previous']].some((x) => same(x, v2)) || [h['x-signature'], h['x-signature-previous']].some((x) => same(x, v1));
    if (!ok) return res.status(401).end();
    res.status(200).json({ ok: true });
    if (h['x-didit-test-webhook'] === 'true') return;
    if (body.webhook_type === 'user.status.updated' && body.vendor_data) { checkUser(String(body.vendor_data)); return; }
    if (!body.session_id) return;
    settle(String(body.session_id)).then(() => { const s = D.ageScans.find((x) => x.id === String(body.session_id)); if (s) checkUser(s.userId); }).catch((e) => console.warn('[didit]', e.message));
  }

  function attach(on, uid) {
    on('agecheck:mine', () => mine(uid));
    on('agecheck:scan', async () => {
      const kind = locked(uid) ? 'lock' : gateMode(uid) === 'scan' ? 'gate' : null;
      if (!kind) fail('Your account is not locked.');
      if (D.users[uid]?.ageFailed) fail('Your account is closed because the age check failed twice. Open a ticket so our team can check it.');
      if (lastScan(uid)?.status === 'review') fail('Your face scan is being reviewed. Wait 24–48 hours.');
      if (kind === 'lock' && lastOf(uid)?.status === 'pending') fail('Your form is already being looked at.');
      // (an open one from the last hour: the same page again; Didit also hands back an unfinished one)
      const prev = lastScan(uid);
      if (prev?.status === 'open' && prev.url && prev.at > Date.now() - 3600e3) return { url: prev.url };
      const why = scanBlock(uid);
      if (why) fail(why);
      let r;
      try {
        r = await diditFetch('/session/', { method: 'POST', body: JSON.stringify({ workflow_id: FLOW, vendor_data: uid, callback: `${origin}/didit/done`, callback_method: 'both', session_expiration_time: 3600 }) });
      } catch (e) {
        console.warn('[didit]', e.message);
        if (/credit|balance|insufficient|payment/i.test(e.message)) { noCreditUntil = Date.now() + 3600e3; console.warn('[didit] out of credit: scans paused for an hour'); }
        fail('The face scan could not be started. Try again in a moment.');
      }
      if (!r?.session_id || !/^https:\/\//.test(String(r.url || ''))) fail('The face scan could not be started. Try again in a moment.');
      if (!D.ageScans.some((s) => s.id === r.session_id)) {
        D.ageScans.push({ id: r.session_id, userId: uid, at: Date.now(), status: 'open', url: r.url, kind });
        if (D.ageScans.length > 3000) D.ageScans.splice(0, D.ageScans.length - 3000);
        D.ageScanMonth = { key: monthKey(), n: usedThisMonth() + 1 };
      }
      store.save();
      safety.log(uid, 'agecheck_scan', 'user', uid);
      return { url: r.url };
    });
    // (the app comes back from the scan page: in case the webhook was missed, ask Didit once)
    on('agecheck:scanned', async () => {
      const s = lastScan(uid);
      if ((s?.status === 'open' || s?.status === 'review') && scanReady()) { try { await settle(s.id); } catch (e) { console.warn('[didit]', e.message); } }
      return mine(uid);
    });
    on('agecheck:birth', (d) => {
      const u = D.users[uid];
      if (u.ageCheck?.status !== 'fix') fail('Your date of birth is already set. Open a ticket to change it.');
      const b = String(d.birth || '');
      const y = yearsFrom(b);
      const [yy, mm, dd] = b.split('-').map(Number);
      const dt = new Date(Date.UTC(yy, mm - 1, dd));
      if (y == null || dt.getUTCMonth() !== mm - 1 || dt.getUTCDate() !== dd || dt > new Date()) fail('Please enter your date of birth.');
      const min = u.ageCheck.min ?? 13, max = u.ageCheck.max ?? 120;
      if (y < min || y > max) fail(max >= 120 ? 'Your age check showed you are 13 or older.' : 'Your age check showed you are between 13 and 20.');
      const was = u.birthDate || '';
      u.birthDate = b;
      delete u.birthEstimated;
      u.ageCheck = { status: 'ok', at: Date.now(), how: 'face+birth' };
      store.save();
      broadcastUser(uid);
      safety.log(uid, 'birth_change', 'user', uid, 'after the age check', `${was || '–'} → ${b}`);
      return mine(uid);
    });
    // (the ID form is gone: Didit only. Forms sent before stay in Admin → Age Checks until they are answered)
    on('agecheck:submit', (d) => {
      fail('Use the face scan to get your account back.');
      if (!locked(uid)) fail('Your account is not locked.');
      if (lastOf(uid)?.status === 'pending') fail('Your form is already being looked at.');
      if (lastScan(uid)?.status === 'review') fail('Your face scan is being reviewed. Wait 24–48 hours.');
      const y = Math.round(+d.year), m = Math.round(+d.month), day = Math.round(+d.day);
      const when = new Date(y, m - 1, day);
      if (!(y > 1900 && m >= 1 && m <= 12 && day >= 1 && day <= 31) || when.getMonth() !== m - 1 || when > new Date()) fail('Enter your real date of birth.');
      const years = age(y, m, day);
      if (years < 13) fail('ReTidl is for people aged 13 and over.');
      const mm = /^data:image\/(png|jpe?g|webp|heic);base64,([A-Za-z0-9+/=]+)$/.exec(String(d.photo || ''));
      if (!mm) fail('Add a photo of your ID card or passport.');
      const buf = Buffer.from(mm[2], 'base64');
      if (buf.length < 2000 || buf.length > 8 * 1024 * 1024) fail('That photo is too large or too small.');
      const ext = sniffImage?.(buf) || (mm[1] === 'png' ? 'png' : 'jpg');
      const id = crypto.randomBytes(8).toString('hex');
      const file = `${id}.${ext}`;
      fs.writeFileSync(path.join(DIR, file), buf);
      D.ageChecks.push({ id, userId: uid, at: Date.now(), birth: `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`, age: years, note: str(d.note, 300), file, status: 'pending' });
      if (D.ageChecks.length > 2000) D.ageChecks.splice(0, D.ageChecks.length - 2000);
      store.save();
      safety.log(uid, 'agecheck_sent', 'user', uid);
      return mine(uid);
    });

    // --- staff with "ban"
    const staff = (ev, fn) => on(ev, (d) => { if (!safety.can(uid, 'ban')) fail("You don't have permission to do that."); return fn(d || {}); });
    staff('admin:underage', (d) => {
      const u = D.users[d.userId];
      if (!u || u.deleted || safety.isFounder(u.id) || u.id === uid) fail('User not found.');
      if (safety.isStaff(u.id) && !safety.isFounder(uid)) fail('Only the founder can do this to staff.');
      // (a 10–12 account made with a parent's consent is allowed on ReTidl: not this)
      if (d.on && u.ageGroup === '10-12') fail('This is a 10–12 account made with a parent’s consent.');
      if (d.on) u.underage = { at: Date.now(), by: uid, ...(d.reason ? { reason: str(d.reason, 200) } : {}) };
      else { delete u.underage; if (u.ageFailed) { delete u.ageFailed; u.ageTriesFrom = Date.now(); } u.ageCheck = { status: (yearsFrom(u.birthDate) ?? 99) < 13 ? 'fix' : 'ok', at: Date.now(), how: 'staff', min: 13, max: 120 }; }
      store.save();
      broadcastUser(u.id);
      safety.log(uid, d.on ? 'underage_on' : 'underage_off', 'user', u.id, d.reason ? str(d.reason, 200) : '');
      return { ok: true };
    });
    staff('agecheck:list', () => {
      const rows = D.ageChecks.slice().reverse().slice(0, 150).map((c) => {
        let photo = null;
        if (c.status === 'pending' && c.file) {
          try { const b = fs.readFileSync(path.join(DIR, c.file)); photo = `data:image/${c.file.endsWith('png') ? 'png' : c.file.endsWith('webp') ? 'webp' : 'jpeg'};base64,${b.toString('base64')}`; } catch { /* gone */ }
        }
        return { id: c.id, at: c.at, birth: c.birth, age: c.age, note: c.note, status: c.status, reason: c.reason || '', decidedAt: c.decidedAt || null, by: c.by ? pub(c.by) : null, user: pub(c.userId), photo };
      });
      const lockedNow = Object.values(D.users).filter((u) => u.underage && !u.deleted).map((u) => ({ ...pub(u.id), at: u.underage.at }));
      return { checks: rows, locked: lockedNow };
    });
    staff('agecheck:decide', (d) => {
      const c = D.ageChecks.find((x) => x.id === d.id);
      if (!c || c.status !== 'pending') fail('That form was already answered.');
      c.status = d.ok ? 'approved' : 'denied';
      c.by = uid;
      c.decidedAt = Date.now();
      if (!d.ok) c.reason = str(d.reason, 200) || 'The photo did not show that you are 13 or older.';
      dropFile(c); // (the ID photo is never kept after the answer)
      const u = D.users[c.userId];
      if (d.ok && u) delete u.underage;
      store.save();
      if (u) broadcastUser(u.id);
      safety.log(uid, d.ok ? 'agecheck_ok' : 'agecheck_no', 'user', c.userId, c.reason || '');
      return { ok: true };
    });
  }

  return { attach, locked, OK, webhook, gateMode, gated, pending: () => D.ageChecks.filter((c) => c.status === 'pending').length };
};
