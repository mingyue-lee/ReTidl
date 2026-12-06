// The admin test: every ReTidl admin (staff, not the founder) answers the founder's questions before they get their
// admin tools. Each question shows a made-up message or profile and asks what to do (ban, mute, delete the message,
// warn, nothing…); each answer has its own "why", shown once it is picked. 85% right on the first pick of every
// question passes. Below that, their admin permissions are taken away, and the founder sees what they got wrong
// (Admin Panel → Admin Test) and can give admin back.
//   D.adminTest = { on, pass: 85, questions: [{ id, prompt, show: 'message' | 'profile',
//                   subject: { name, username, avatar, text, bio }, options: [{ id, label, why }], correct }] }
//   users[id].adminTest = { passed: true, at, by? }   (by: the founder gave admin back)  | { failedAt }
//   users[id].adminTestHeld = [roleId…]   their roles in the ReTidl TR server (invite /untidltr), set aside until they pass
//   D.adminTestResults = [{ id, userId, at, score, total, pct, passed, answers: [...], revoked?: { perms, roles }, restoredAt? }]
// Every try draws its own questions (perTry of them, the ones not in their last try first). An admin whose admin was
// taken away by the test can try again 24 hours later; passing gives their admin and roles back.
// Until they pass: staffPerms() is empty (safety.js asks pending() here), so no admin tool works and the panel says
// to take the test; it opens by itself at every login and can be skipped.
module.exports = function adminTest({ D, store, safety, fail, str, pub, emitServer, broadcastUser }) {
  D.adminTest ||= { on: false, pass: 85, questions: [] };
  D.adminTestResults ||= [];
  const T = D.adminTest;
  const id = () => Math.random().toString(36).slice(2, 10);
  // the try that was started: users[id].adminTestRun = { at, answers: { qid: optionId } } (kept: closing it and
  // starting again goes on from there, the first pick of each question stays)
  const runs = { get: (uid) => D.users[uid]?.adminTestRun || null, set: (uid, r) => { D.users[uid].adminTestRun = r; store.save(); }, delete: (uid) => { delete D.users[uid]?.adminTestRun; } };

  /** must this person take the test before they get admin tools? */
  const pending = (uid) => {
    const u = D.users[uid];
    if (!T.on || !T.questions.length || !u || u.deleted || safety.isFounder(uid)) return false;
    if (u.staff) return !u.adminTest?.passed;
    const at = retryAt(uid);
    return !!at && Date.now() >= at;
  };
  // ---- trying again: 24 hours after the test took their admin away (not when the founder removed them by hand)
  const RETRY = 24 * 3600e3;
  const lastResult = (uid) => { for (let i = D.adminTestResults.length - 1; i >= 0; i--) if (D.adminTestResults[i].userId === uid) return D.adminTestResults[i]; return null; };
  function retryAt(uid) {
    const u = D.users[uid];
    if (!u || u.deleted || u.staff || !u.adminTest?.failedAt || u.adminTest.noRetry) return 0;
    const r = lastResult(uid);
    if (!r || r.passed || !r.revoked || r.restoredAt) return 0;
    return u.adminTest.failedAt + RETRY;
  }

  // ---- their roles in the ReTidl TR server: set aside while they haven't passed, back when they do
  const trServer = () => D.servers[D.invites?.untidltr?.serverId] || null;
  function holdRoles(uid) {
    const s = trServer(), u = D.users[uid];
    const mine = s?.memberRoles?.[uid];
    if (!s || !u || !mine?.length || s.ownerId === uid) return;
    u.adminTestHeld = [...new Set([...(u.adminTestHeld || []), ...mine])];
    delete s.memberRoles[uid];
    store.save();
    emitServer(s);
  }
  function giveRoles(uid, roles) {
    const s = trServer();
    if (!s || !roles?.length || !s.members.includes(uid)) return;
    const ok = roles.filter((r) => s.roles.some((x) => x.id === r));
    if (!ok.length) return;
    s.memberRoles[uid] = [...new Set([...(s.memberRoles[uid] || []), ...ok])];
    store.save();
    emitServer(s);
  }
  const holdAll = () => { for (const u of Object.values(D.users)) if (pending(u.id)) holdRoles(u.id); };

  // ---- the questions as the person taking the test sees them (no answers, no whys)
  // Every question has the same five answers (a question with one answer changed or missing would give the right one
  // away), shown in a new random order each time; the founder ticks the right one and writes why each is right or wrong.
  const ACTIONS = [['ban', 'Ban'], ['mute', 'Mute'], ['delete', 'Delete the message'], ['warn', 'Warn'], ['none', 'Do nothing'], ['reset', 'Reset the profile']];
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const forTaker = (q) => ({ id: q.id, prompt: q.prompt, show: q.show, subject: q.subject, options: shuffle(q.options.map((o) => ({ id: o.id, label: o.label }))) });
  const cleanQuestion = (q) => {
    const given = Array.isArray(q?.options) ? q.options : [];
    const options = ACTIONS.map(([key, label]) => ({ id: key, label, why: str(given.find((o) => o?.id === key)?.why, 400) }));
    const correct = ACTIONS.some(([key]) => key === q.correct) ? q.correct : null;
    if (!correct) fail('Mark the right answer of each question.');
    const s = q.subject || {};
    return {
      id: str(q.id, 20) || id(), prompt: str(q.prompt, 300) || 'What do you do?', show: q.show === 'profile' ? 'profile' : 'message',
      subject: { name: str(s.name, 40) || 'Someone', username: str(s.username, 33).replace(/^@/, ''), avatar: /^(https:\/\/|\/media\/)/.test(String(s.avatar || '')) ? str(s.avatar, 300) : '', text: str(s.text, 1000), bio: str(s.bio, 500) },
      options, correct,
    };
  };

  // questions saved before the answers were fixed had their own (o0, o1…, with labels like "Yasakla"): the same six now
  const norm = (x) => String(x || '').toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  const BY_LABEL = { yasakla: 'ban', ban: 'ban', sustur: 'mute', mute: 'mute', 'mesaji sil': 'delete', sil: 'delete', 'delete the message': 'delete', uyar: 'warn', warn: 'warn', 'hicbir sey yapma': 'none', 'do nothing': 'none', 'profili sifirla': 'reset', 'reset the profile': 'reset' };
  (function migrate() {
    const keys = ACTIONS.map(([k]) => k);
    let changed = false;
    const oldIds = T.questions.map((q) => q.id);
    for (const q of T.questions) {
      const opts = Array.isArray(q.options) ? q.options : [];
      if (opts.length === keys.length && opts.every((o, i) => o.id === keys[i] && o.label === ACTIONS[i][1])) continue;
      const map = {}, whys = {};
      for (const o of opts) { const k = keys.includes(o.id) ? o.id : BY_LABEL[norm(o.label)]; if (k) { map[o.id] = k; if (o.why && !whys[k]) whys[k] = o.why; } }
      const correct = map[q.correct];
      if (!correct) continue; // (can't tell: left as it was)
      q.options = ACTIONS.map(([k, label]) => ({ id: k, label, why: whys[k] || '' }));
      q.correct = correct;
      for (const u of Object.values(D.users)) { const a = u.adminTestRun?.answers; if (a?.[q.id] && map[a[q.id]]) a[q.id] = map[a[q.id]]; }
      changed = true;
    }
    // a try started before tries had their own questions: the questions there were then
    for (const u of Object.values(D.users)) if (u.adminTestRun && !u.adminTestRun.qids) { u.adminTestRun.qids = oldIds; changed = true; }
    // more questions in the founder's style (server/admintest-pool.js), once; after that they are like any other
    if (!T.poolAdded) {
      const have = new Set(T.questions.map((q) => q.id));
      for (const q of require('./admintest-pool')) if (!have.has(q.id)) T.questions.push({ ...q, options: ACTIONS.map(([k, label]) => ({ id: k, label, why: q.options.find((o) => o.id === k)?.why || '' })) });
      T.poolAdded = 1;
      changed = true;
    }
    if (changed) store.save();
  })();

  // ---- each try: its own questions, the ones not in their last try first
  const perTry = () => Math.max(1, Math.min(T.questions.length, T.perTry || 20));
  function draw(uid) {
    const last = new Set(lastResult(uid)?.qids || []);
    return [...shuffle(T.questions.filter((q) => !last.has(q.id))), ...shuffle(T.questions.filter((q) => last.has(q.id)))].slice(0, perTry()).map((q) => q.id);
  }
  const runQs = (run) => (run.qids || T.questions.map((q) => q.id)).map((x) => T.questions.find((q) => q.id === x)).filter(Boolean);

  function finish(uid) {
    const u = D.users[uid];
    const run = runs.get(uid);
    if (!run) fail('Start the test again.');
    const qs = runQs(run);
    if (!qs.length) { runs.delete(uid); store.save(); fail('Start the test again.'); }
    if (qs.some((q) => !run.answers[q.id])) fail('Answer every question first.');
    runs.delete(uid);
    const retaker = !u.staff; // (trying again, 24 hours after the test took their admin away)
    const before = retaker ? lastResult(uid) : null;
    const answers = qs.map((q) => {
      const chosen = q.options.find((o) => o.id === run.answers[q.id]);
      const right = q.options.find((o) => o.id === q.correct);
      return { prompt: q.prompt, show: q.show, subject: q.subject, chosen: chosen?.label || '?', chosenWhy: chosen?.why || '', right: right?.label || '?', rightWhy: right?.why || '', ok: run.answers[q.id] === q.correct };
    });
    const score = answers.filter((a) => a.ok).length, total = answers.length;
    const pct = Math.round((score / total) * 100);
    const passed = pct >= (T.pass || 85);
    const r = { id: id(), userId: uid, at: Date.now(), score, total, pct, passed, answers, qids: qs.map((q) => q.id) };
    if (passed && retaker) {
      // admin back, as it was before the test took it
      u.staff = true;
      if (Array.isArray(before?.revoked?.perms)) u.staffPerms = before.revoked.perms; else delete u.staffPerms;
      giveRoles(uid, before?.revoked?.roles);
      if (before) before.restoredAt = Date.now();
    }
    if (!passed && retaker) {
      r.revoked = before?.revoked || { perms: null, roles: [] }; // (what to give back: still what they had)
      u.adminTest = { failedAt: Date.now() };
      safety.log(uid, 'admintest_fail', 'user', uid, '', `${pct}%`);
    } else if (passed) {
      u.adminTest = { passed: true, at: Date.now() };
      const held = u.adminTestHeld;
      delete u.adminTestHeld;
      giveRoles(uid, held);
      safety.log(uid, 'admintest_pass', 'user', uid, '', `${pct}%`);
    } else {
      // admin taken away: what they had is kept with the result, for the founder to give back
      r.revoked = { perms: Array.isArray(u.staffPerms) ? [...u.staffPerms] : null, roles: [...(u.adminTestHeld || [])] };
      u.staff = false;
      delete u.staffPerms;
      delete u.adminTestHeld;
      u.adminTest = { failedAt: Date.now() };
      safety.log(uid, 'admintest_fail', 'user', uid, '', `${pct}%`);
    }
    D.adminTestResults.push(r);
    if (D.adminTestResults.length > 500) D.adminTestResults.splice(0, D.adminTestResults.length - 500);
    store.save();
    broadcastUser(uid);
    return { score, total, pct, passed, pass: T.pass || 85, retryAt: passed ? undefined : Date.now() + RETRY };
  }

  function attach(on, uid) {
    if (pending(uid)) holdRoles(uid);

    // --- taking it
    on('admintest:get', () => {
      if (!pending(uid)) return { pending: false };
      let run = runs.get(uid);
      // (this try's questions are drawn now and kept: closing it doesn't give new ones)
      if (!run || !runQs(run).length) { run = { at: Date.now(), qids: draw(uid), answers: {} }; runs.set(uid, run); }
      const qs = runQs(run);
      // (answers to questions that are gone since don't count)
      const answered = Object.keys(run.answers).filter((x) => qs.some((q) => q.id === x));
      return { pending: true, pass: T.pass || 85, retryHours: 24, started: answered.length > 0, answered, questions: qs.map(forTaker) };
    });
    on('admintest:answer', (d) => {
      if (!pending(uid)) fail('There is no test for you right now.');
      const run = runs.get(uid);
      const q = run && runQs(run).find((x) => x.id === d?.questionId);
      if (!q) fail('Start the test again.');
      const o = q.options.find((x) => x.id === d.optionId);
      if (!o) fail('Pick one of the answers.');
      if (!run.answers[q.id]) { run.answers[q.id] = o.id; store.save(); } // (the first pick counts)
      return { ok: run.answers[q.id] === q.correct, correct: q.correct, whys: Object.fromEntries(q.options.map((x) => [x.id, x.why])) };
    });
    on('admintest:finish', () => {
      if (!pending(uid)) fail('There is no test for you right now.');
      return finish(uid);
    });

    // --- the founder: the questions, the results, giving admin back
    const founder = (ev, fn) => on(ev, (d) => { if (!safety.isFounder(uid)) fail("You don't have permission to do that."); return fn(d || {}); });
    const results = () => ({
      // (on someone's latest failed try: when they can try again, or never)
      results: D.adminTestResults.slice().reverse().map((r) => ({ ...r, user: pub(r.userId), staffNow: !!D.users[r.userId]?.staff,
        retry: r === lastResult(r.userId) && !r.passed && !r.restoredAt && !D.users[r.userId]?.staff ? { never: !!D.users[r.userId]?.adminTest?.noRetry, at: retryAt(r.userId) || null } : undefined })),
      waiting: Object.values(D.users).filter((u) => pending(u.id)).map((u) => pub(u.id)),
    });
    founder('admintest:admin', () => ({ on: !!T.on, pass: T.pass || 85, perTry: T.perTry || 20, questions: T.questions, ...results(), canEdit: true }));
    // admins who passed: the results only, to look at (no questions to change, no giving admin back)
    on('admintest:results', () => {
      if (!approved(uid)) fail("You don't have permission to do that.");
      return { ...results(), canEdit: false };
    });
    founder('admintest:save', (d) => {
      const qs = (Array.isArray(d.questions) ? d.questions : []).slice(0, 300).map(cleanQuestion);
      if (d.perTry !== undefined) T.perTry = Math.max(1, Math.min(300, Math.round(Number(d.perTry)) || 20));
      if (d.on && !qs.length) fail('Add at least one question first.');
      T.questions = qs;
      T.on = !!d.on;
      store.save();
      holdAll();
      for (const u of Object.values(D.users)) if (u.staff) broadcastUser(u.id);
      safety.log(uid, 'admintest_edit', 'settings', 'admintest', '', `${qs.length} questions, ${T.on ? 'on' : 'off'}`);
      return { ok: true, questions: T.questions };
    });
    // everyone takes it again (after the questions changed a lot)
    founder('admintest:retake', () => {
      for (const u of Object.values(D.users)) if (u.staff && u.adminTest?.passed) { delete u.adminTest; delete u.adminTestRun; broadcastUser(u.id); }
      store.save();
      holdAll();
      safety.log(uid, 'admintest_retake', 'settings', 'admintest');
      return { ok: true };
    });
    // the founder: someone who failed may try again right now, or never again (or again after all)
    founder('admintest:retry', (d) => {
      const u = D.users[d.userId];
      const r = u && lastResult(u.id);
      if (!u || u.deleted || u.staff || !r || r.passed || r.restoredAt) fail('User not found.');
      u.adminTest ||= { failedAt: r.at };
      if (d.never) u.adminTest.noRetry = true;
      else { delete u.adminTest.noRetry; if (d.now) u.adminTest.failedAt = Date.now() - RETRY; }
      if (!r.revoked) r.revoked = { perms: null, roles: [] };
      store.save();
      broadcastUser(u.id);
      safety.log(uid, d.never ? 'admintest_noretry' : 'admintest_retrynow', 'user', u.id);
      return { ok: true };
    });
    founder('admintest:restore', (d) => {
      const r = D.adminTestResults.find((x) => x.id === d.resultId);
      const u = r && D.users[r.userId];
      if (!u || u.deleted) fail('User not found.');
      u.staff = true;
      if (Array.isArray(r.revoked?.perms)) u.staffPerms = r.revoked.perms; else delete u.staffPerms;
      u.adminTest = { passed: true, at: Date.now(), by: uid };
      delete u.adminTestRun;
      giveRoles(u.id, r.revoked?.roles);
      r.restoredAt = Date.now();
      store.save();
      broadcastUser(u.id);
      safety.log(uid, 'admintest_restore', 'user', u.id);
      return { ok: true };
    });
  }

  /** may see everyone's results: the founder, and admins who passed the test */
  const approved = (uid) => {
    const u = D.users[uid];
    return safety.isFounder(uid) || !!(u && u.staff && !u.deleted && u.adminTest?.passed);
  };

  return { attach, pending, approved };
};
