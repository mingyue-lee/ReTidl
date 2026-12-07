// Server onboarding (Server Settings → Onboarding): what a member goes through when they come into a server.
//   1. a welcome and the server's rules, with "I have read and accept the rules" (forced, if the server wants)
//   2. questions, one at a time ("What games do you play?"): each answer can give roles. A question can be required.
// Until a member has done the forced parts (accepted the rules, answered the required questions) they can read but
// not write, react or join voice there (like a timeout: server/roles.js). The owner, administrators and bots skip it.
// Done again later (the server menu → Onboarding) it changes the roles to the new answers.
// When the rules or the required questions change, everyone goes through the forced parts again.
//   s.onboarding = { on, welcome, rules: [text], rulesRequired, steps: [{ id, title, desc, required, multi,
//                    options: [{ id, emoji, label, desc, roles: [roleId] }] }], v }
//   s.onboarded  = { userId: { at, v, answers: { stepId: [optionId] } } }
const crypto = require('crypto');

const MAX_RULES = 20, MAX_STEPS = 8, MAX_OPTIONS = 12;

module.exports = function onboarding({ D, R, str, fail }) {
  const isBot = (uid) => !!D.users[uid]?.bot;
  /** what everyone must go through again when it changes: the rules and the required questions */
  const versionOf = (o) => crypto.createHash('sha1').update(JSON.stringify([o.rulesRequired ? o.rules : [], o.steps.filter((x) => x.required).map((x) => [x.id, x.options.map((p) => p.id)])])).digest('hex').slice(0, 10);
  const forced = (o) => !!o?.on && ((o.rulesRequired && o.rules.length > 0) || o.steps.some((x) => x.required));

  /** has to finish onboarding before writing here */
  function pending(s, uid) {
    const o = s?.onboarding;
    if (!forced(o) || isBot(uid) || s.ownerId === uid) return false;
    return s.onboarded?.[uid]?.v !== o.v;
  }

  /** a server's onboarding as its managers send it (by `uid`, who can only hand out roles below their own) */
  function clean(s, raw, uid) {
    const old = s.onboarding || { steps: [] };
    const roleOk = (id) => {
      const r = s.roles.find((x) => x.id === id);
      return r && !r.managed && (R.roleRank(s, id) < R.rank(s, uid) || old.steps.some((st) => st.options.some((p) => p.roles.includes(id))));
    };
    const id = (v) => (/^[a-z0-9]{4,16}$/.test(String(v || '')) ? String(v) : crypto.randomBytes(5).toString('hex'));
    const o = {
      on: !!raw?.on,
      welcome: str(raw?.welcome, 500),
      rules: (Array.isArray(raw?.rules) ? raw.rules : []).map((x) => str(x, 300)).filter(Boolean).slice(0, MAX_RULES),
      rulesRequired: !!raw?.rulesRequired,
      steps: (Array.isArray(raw?.steps) ? raw.steps : []).slice(0, MAX_STEPS).map((st) => ({
        id: id(st?.id),
        title: str(st?.title, 100),
        desc: str(st?.desc, 200),
        required: !!st?.required,
        multi: !!st?.multi,
        options: (Array.isArray(st?.options) ? st.options : []).slice(0, MAX_OPTIONS).map((p) => ({
          id: id(p?.id),
          emoji: str(p?.emoji, 16),
          label: str(p?.label, 60),
          desc: str(p?.desc, 120),
          roles: [...new Set((Array.isArray(p?.roles) ? p.roles : []).filter(roleOk))].slice(0, 5),
        })).filter((p) => p.label),
      })).filter((st) => st.title && st.options.length),
    };
    if (o.on && !o.rules.length && !o.steps.length) fail('Add the rules or a question first.');
    o.v = versionOf(o);
    return o;
  }

  /** a member finished onboarding: check the forced parts and give the roles of their answers */
  function complete(s, uid, d) {
    const o = s.onboarding;
    if (!o?.on) fail('This server has no onboarding.');
    if (o.rulesRequired && o.rules.length && !d?.accept) fail('Accept the rules to continue.');
    const answers = {};
    for (const st of o.steps) {
      let pick = (Array.isArray(d?.answers?.[st.id]) ? d.answers[st.id] : []).filter((x) => st.options.some((p) => p.id === x));
      pick = [...new Set(pick)];
      if (!st.multi) pick = pick.slice(0, 1);
      if (st.required && !pick.length) fail('Answer every required question.');
      answers[st.id] = pick;
    }
    // the roles: those of the picked answers on, those of the other answers off (roles from elsewhere stay)
    const all = new Set(), want = new Set();
    for (const st of o.steps) for (const p of st.options) for (const r of p.roles) { all.add(r); if (answers[st.id].includes(p.id)) want.add(r); }
    const exists = (r) => s.roles.some((x) => x.id === r && !x.managed);
    const before = s.memberRoles[uid] || [];
    const next = [...new Set([...before.filter((r) => !all.has(r) || want.has(r)), ...[...want].filter(exists)])];
    if (next.length) s.memberRoles[uid] = next; else delete s.memberRoles[uid];
    (s.onboarded ||= {})[uid] = { at: Date.now(), v: o.v, answers };
    return { before, after: next };
  }

  /** for the app: the server's onboarding (members see it once it is on) and where this member is with it */
  function payload(s, uid) {
    const o = s.onboarding;
    if (!o) return {};
    const manager = uid && R.has(s, uid, 'manageServer');
    if (!o.on && !manager) return {};
    const mine = s.onboarded?.[uid];
    return { onboarding: o, onboardPending: pending(s, uid), onboardAnswers: mine?.answers || null };
  }

  return { pending, clean, complete, payload, forced };
};
