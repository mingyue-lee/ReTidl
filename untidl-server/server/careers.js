// Careers at ReTidl (public/careers.html + js/careers.js): open roles anyone can read at /careers (/tr/careers,
// /en/careers, /careers/<id>), applying with your ReTidl account, and for the founder: creating, editing and closing
// roles and reading the applications, all on the same page (REST, the account's own login token as Bearer).
//   D.careers = {
//     roles: { id: { id, title, team, type, place, hours, minAge, summary, about, doing: [..], need: [..], nice: [..],
//                    pay: [{ kind: 'money' | 'volunteer' | 'dalga' | 'badge' | 'tier' | 'other', amount?, currency?,
//                            period?, label? }], questions: [..], lang: 'tr' | 'en' | 'both', open, at, updatedAt, by } },
//     apps:  { id: { id, roleId, uid, at, answers: { why, experience, links: [..], hours, country, extra: [..] },
//                    status: 'new' | 'reviewing' | 'interview' | 'accepted' | 'declined' | 'withdrawn', note?, decidedAt? } } }
const crypto = require('crypto');

const TEAMS = ['engineering', 'design', 'moderation', 'support', 'community', 'content', 'marketing', 'translation', 'art', 'other'];
const TYPES = ['fulltime', 'parttime', 'internship', 'volunteer', 'project', 'ambassador'];
const PAY_KINDS = ['money', 'volunteer', 'dalga', 'badge', 'tier', 'other'];
const PERIODS = ['hour', 'week', 'month', 'project', 'once', 'user']; // (user: per active user they bring, for growth roles)
const CURRENCIES = ['TRY', 'USD', 'EUR', 'GBP'];
const STATUSES = ['new', 'reviewing', 'interview', 'accepted', 'declined'];

module.exports = function careers({ D, store, str, isFounder, userOfToken, pub, ageOf, notifyUser }) {
  D.careers ||= {};
  D.careers.roles ||= {};
  D.careers.apps ||= {};
  const C = D.careers;
  const id = () => Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
  const err = (m, status = 400) => Object.assign(new Error(m), { expose: true, status });
  const list = (v, n, len) => (Array.isArray(v) ? v : String(v || '').split('\n')).map((x) => str(x, len).trim()).filter(Boolean).slice(0, n);
  const num = (v, lo, hi) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : null; };

  const payOf = (p) => {
    const kind = PAY_KINDS.includes(p?.kind) ? p.kind : null;
    if (!kind) return null;
    const out = { kind };
    if (kind === 'money') { out.amount = num(p.amount, 0, 10000000); out.currency = CURRENCIES.includes(p.currency) ? p.currency : 'TRY'; out.period = PERIODS.includes(p.period) ? p.period : 'month'; }
    if (kind === 'dalga') { out.amount = num(p.amount, 1, 1000000); out.period = PERIODS.includes(p.period) ? p.period : 'month'; }
    if (kind === 'tier') { out.amount = num(p.amount, 1, 24); out.label = ['tide', 'tideplus', 'tidepro'].includes(p.label) ? p.label : 'tidepro'; }
    if (kind === 'badge' || kind === 'other' || kind === 'volunteer') out.label = str(p.label, 80);
    return out;
  };
  const roleView = (r, full) => ({
    id: r.id, title: r.title, team: r.team, type: r.type, place: r.place, hours: r.hours, minAge: r.minAge, summary: r.summary,
    pay: r.pay, lang: r.lang, open: !!r.open, at: r.at, updatedAt: r.updatedAt,
    ...(full ? { about: r.about, doing: r.doing, need: r.need, nice: r.nice, questions: r.questions } : {}),
  });
  const appView = (a, forStaff) => ({
    id: a.id, roleId: a.roleId, role: C.roles[a.roleId] ? { id: a.roleId, title: C.roles[a.roleId].title } : null, at: a.at, status: a.status,
    ...(forStaff ? { user: pub(a.uid), answers: a.answers, questions: a.answers?.questions || C.roles[a.roleId]?.questions || [], note: a.note || '', age: ageOf?.(D.users[a.uid]?.birthDate) ?? null, email: D.users[a.uid]?.email || null } : {}),
  });

  /** the signed-in account from "Authorization: Bearer <token>" (or null) */
  const who = (req) => {
    const m = /^Bearer\s+(.+)$/.exec(req.headers.authorization || '');
    const uid = m ? userOfToken(m[1].trim()) : null;
    const u = uid && D.users[uid];
    return u && !u.deleted && !u.underage ? uid : null;
  };
  const founder = (req) => { const uid = who(req); if (!uid || !isFounder(uid)) throw err('Only the founder can do this.', 403); return uid; };
  const wrap = (fn) => async (req, res) => {
    try { res.set('Cache-Control', 'no-store'); res.json((await fn(req, res)) || { ok: true }); }
    catch (e) { if (!e.expose) console.error('[careers]', e); res.status(e.status || 400).json({ error: e.expose ? e.message : 'Something went wrong.' }); }
  };

  function routes(app, express) {
    const json = express.json({ limit: '200kb' });
    // who's looking (for the page: the apply button, the founder's tools)
    app.get('/api/careers/me', wrap((req) => {
      const uid = who(req);
      if (!uid) return { user: null };
      return { user: pub(uid), founder: isFounder(uid), age: ageOf?.(D.users[uid].birthDate) ?? null,
        applied: Object.values(C.apps).filter((a) => a.uid === uid).map((a) => appView(a, false)) };
    }));
    app.get('/api/careers', wrap((req) => {
      const staff = (() => { const uid = who(req); return uid && isFounder(uid); })();
      const roles = Object.values(C.roles).filter((r) => r.open || staff).sort((a, b) => (b.open - a.open) || b.at - a.at);
      return { roles: roles.map((r) => ({ ...roleView(r, false), ...(staff ? { apps: Object.values(C.apps).filter((a) => a.roleId === r.id && a.status !== 'withdrawn').length } : {}) })), teams: TEAMS, types: TYPES };
    }));
    app.get('/api/careers/role/:id', wrap((req) => {
      const r = C.roles[req.params.id];
      const uid = who(req);
      if (!r || (!r.open && !(uid && isFounder(uid)))) throw err('This role is not open.', 404);
      return { role: roleView(r, true) };
    }));
    // applying (one application per role; at most 10 a day)
    app.post('/api/careers/role/:id/apply', json, wrap((req) => {
      const uid = who(req);
      if (!uid) throw err('Sign in to ReTidl to apply.', 401);
      const r = C.roles[req.params.id];
      if (!r || !r.open) throw err('This role is not open.', 404);
      const age = ageOf?.(D.users[uid].birthDate);
      if (r.minAge && (age == null || age < r.minAge)) throw err(age == null ? 'Add your date of birth in FriendTidl first: this role has an age limit.' : `This role is for ${r.minAge} and over.`);
      if (Object.values(C.apps).some((a) => a.roleId === r.id && a.uid === uid && a.status !== 'withdrawn')) throw err('You already applied for this role.');
      const today = Object.values(C.apps).filter((a) => a.uid === uid && a.at > Date.now() - 864e5).length;
      if (today >= 10) throw err('That is enough applications for today. Try again tomorrow.');
      const b = req.body || {};
      const answers = {
        why: str(b.why, 3000).trim(), experience: str(b.experience, 3000).trim(),
        links: list(b.links, 5, 300).filter((l) => /^https?:\/\//i.test(l)), hours: num(b.hours, 0, 80), country: str(b.country, 60).trim(),
        extra: (r.questions || []).map((_, i) => str(b.extra?.[i], 2000).trim()),
      };
      // a role's ways of paying are a choice: the applicant takes ONE of them, not all (kept as it was when they applied)
      const pays = r.pay || [];
      const pick = pays.length > 1 ? Number(b.pay) : 0;
      if (pays.length > 1 && !(Number.isInteger(pick) && pick >= 0 && pick < pays.length)) throw err('Choose how you want to be paid (one of the options).');
      if (pays[pick]) answers.pay = { ...pays[pick] };
      answers.questions = [...(r.questions || [])]; // (the questions as they were asked: the role can change later)
      if (answers.why.length < 30) throw err('Tell us a little more about why you want this role (at least 30 characters).');
      const a = { id: id(), roleId: r.id, uid, at: Date.now(), answers, status: 'new' };
      C.apps[a.id] = a;
      store.save();
      return { application: appView(a, false) };
    }));
    app.post('/api/careers/app/:id/withdraw', json, wrap((req) => {
      const uid = who(req);
      const a = C.apps[req.params.id];
      if (!uid || !a || a.uid !== uid) throw err('Application not found.', 404);
      if (['accepted', 'declined'].includes(a.status)) throw err('This application was already answered.');
      a.status = 'withdrawn';
      store.save();
      return { application: appView(a, false) };
    }));

    // ---- the founder: roles and applications
    app.post('/api/careers/role', json, wrap((req) => {
      const by = founder(req);
      const b = req.body || {};
      const old = b.id ? C.roles[b.id] : null;
      if (b.id && !old) throw err('Role not found.', 404);
      const title = str(b.title, 120).trim();
      if (title.length < 3) throw err('Give the role a title.');
      const pay = (Array.isArray(b.pay) ? b.pay : []).map(payOf).filter(Boolean).slice(0, 5);
      if (!pay.length) throw err('Choose how the role is paid (money, Dalga, a badge, volunteer…).');
      const r = {
        ...(old || { id: id(), at: Date.now(), by }),
        title, team: TEAMS.includes(b.team) ? b.team : 'other', type: TYPES.includes(b.type) ? b.type : 'parttime',
        place: str(b.place, 80).trim() || 'Remote', hours: num(b.hours, 0, 80), minAge: [13, 16, 18].includes(+b.minAge) ? +b.minAge : (pay.some((p) => p.kind === 'money') ? 18 : 13),
        summary: str(b.summary, 400).trim(), about: str(b.about, 6000).trim(),
        doing: list(b.doing, 15, 300), need: list(b.need, 15, 300), nice: list(b.nice, 10, 300), questions: list(b.questions, 5, 300),
        pay, lang: ['tr', 'en', 'both'].includes(b.lang) ? b.lang : 'both', open: b.open !== false, updatedAt: Date.now(),
      };
      C.roles[r.id] = r;
      store.save();
      return { role: roleView(r, true) };
    }));
    app.post('/api/careers/role/:id/open', json, wrap((req) => {
      founder(req);
      const r = C.roles[req.params.id];
      if (!r) throw err('Role not found.', 404);
      r.open = !!req.body?.open;
      r.updatedAt = Date.now();
      store.save();
      return { role: roleView(r, true) };
    }));
    app.post('/api/careers/role/:id/delete', json, wrap((req) => {
      founder(req);
      if (!C.roles[req.params.id]) throw err('Role not found.', 404);
      delete C.roles[req.params.id];
      for (const a of Object.values(C.apps)) if (a.roleId === req.params.id) delete C.apps[a.id];
      store.save();
    }));
    app.get('/api/careers/apps', wrap((req) => {
      founder(req);
      const role = String(req.query.role || '');
      const apps = Object.values(C.apps).filter((a) => (!role || a.roleId === role) && a.status !== 'withdrawn').sort((a, b) => b.at - a.at).slice(0, 500);
      return { apps: apps.map((a) => appView(a, true)) };
    }));
    app.post('/api/careers/app/:id/status', json, wrap((req) => {
      founder(req);
      const a = C.apps[req.params.id];
      if (!a) throw err('Application not found.', 404);
      const s = req.body?.status;
      if (!STATUSES.includes(s)) throw err('Unknown status.');
      const was = a.status;
      a.status = s;
      if ('note' in (req.body || {})) a.note = str(req.body.note, 1000);
      if (['accepted', 'declined'].includes(s)) a.decidedAt = Date.now();
      store.save();
      // (the applicant hears when it moves on: an ReTidl notice)
      if (was !== s && ['interview', 'accepted', 'declined'].includes(s)) {
        const t = C.roles[a.roleId]?.title || 'a role';
        try { notifyUser?.(a.uid, s === 'accepted' ? `Your application for "${t}" was accepted! We'll be in touch.` : s === 'interview' ? `We'd like to talk about your application for "${t}". Watch your messages.` : `Your application for "${t}" wasn't selected this time. Thank you for applying.`); } catch { /* extra */ }
      }
      return { application: appView(a, true) };
    }));
  }
  return { routes };
};
