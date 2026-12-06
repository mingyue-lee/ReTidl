// The admin test (server/admintest.js). Admins who haven't passed it see it at every login (it can be skipped, and
// comes back next time); until they pass, their admin tools and their ReTidl TR roles are paused. The founder writes
// the questions and sees the results in Admin Panel → Admin Test.
import { S, nameHTML } from './state.js';
import { req } from './net.js';
import { esc, avatar, toast, copy } from './util.js';
import { icon } from './icons.js';
import { modal, confirmModal } from './ui.js';
import { t, LOCALE } from './i18n.js';

// every question has these five answers (server/admintest.js), shown in a random order
const ACTIONS = [['ban', 'Ban'], ['mute', 'Mute'], ['delete', 'Delete the message'], ['warn', 'Warn'], ['none', 'Do nothing'], ['reset', 'Reset the profile']];

/** the made-up message or profile a question is about */
function subjectHTML(q) {
  const s = q.subject || {};
  const pic = s.avatar ? `<img class="at-av" src="${esc(s.avatar)}" alt="">` : `<span class="at-av at-av-letter">${esc((s.name || '?').trim().charAt(0).toUpperCase() || '?')}</span>`;
  if (q.show === 'profile') {
    return `<div class="at-prof"><div class="at-prof-banner"></div>${pic}
      <div class="at-prof-body"><b data-nt>${esc(s.name)}</b>${s.username ? `<small>@${esc(s.username)}</small>` : ''}
      ${s.bio ? `<div class="at-prof-bio" data-nt>${esc(s.bio)}</div>` : ''}</div></div>`;
  }
  return `<div class="at-msg">${pic}<div class="at-msg-body"><div><b data-nt>${esc(s.name)}</b><small>${t('Today at {time}', { time: '14:32' })}</small></div>
    <div class="at-msg-text" data-nt>${esc(s.text)}</div></div></div>`;
}

let open = false;
/** at login: the test, when this admin still has to take it */
export function maybeAdminTest() {
  if (S.me?.adminTestPending && !open) startAdminTest();
}

export async function startAdminTest(onDone) {
  if (open) return;
  const r = await req('admintest:get');
  if (r.error || !r.pending) return onDone?.();
  open = true;
  const qs = r.questions;
  const done = new Set(r.answered || []); // (answered in a try that was started before)
  let i = -1, score = 0, picked = false;
  const m = modal({ cls: 'atest', footer: false, body: '<div data-at></div>', onClose: () => { open = false; onDone?.(); } });
  const box = m.el.querySelector('[data-at]');
  const draw = (html) => { box.innerHTML = html; box.scrollTop = 0; };

  const intro = () => draw(`<div class="at-intro">${icon('shield', 40)}
    <h2>${t('Admin test')}</h2>
    <p>${t('Before you use your admin tools, answer {n} questions about what to do in real situations. You need {pct}% right to keep admin.', { n: qs.length, pct: r.pass })}</p>
    <div class="at-warn">${icon('warning', 20)}<div><b>${t('Read the Terms first.')}</b> ${t('Before you start, read the rules in the {terms} carefully: the questions are about them.', { terms: `<a href="/terms#rules" target="_blank" rel="noopener">${t('Terms')}</a>` })}
      ${r.retryHours
    ? `<br><b>${t('One try every 24 hours.')}</b> ${t('Once you answer the first question you can’t start over, and closing it doesn’t reset it: you go on from where you stopped. If you score below {pct}%, your admin permissions are removed; you can try again 24 hours later, with different questions.', { pct: r.pass })}`
    : `<br><b>${t('You can take this test only once.')}</b> ${t('Once you answer the first question you can’t start over, and closing it doesn’t reset it: you go on from where you stopped. If you score below {pct}%, you can’t take it again.', { pct: r.pass })}`}</div></div>
    <p class="field-hint">${t('Only your first answer to each question counts. After you answer, you see why each choice is right or wrong.')}</p>
    <p class="field-hint">${t('Until you pass, your admin tools and your roles in the ReTidl TR server are paused. If you score below {pct}%, your admin permissions are removed.', { pct: r.pass })}</p>
    <div class="at-foot"><button type="button" class="btn-link" data-at-skip>${t('Later')}</button><button type="button" class="btn btn-brand" data-at-start>${r.started ? t('Go on with the test') : t('I read the Terms, start the test')}</button></div></div>`);

  const question = () => {
    const q = qs[i];
    picked = false;
    draw(`<div class="at-q"><div class="at-step">${t('Question {a} of {b}', { a: i + 1, b: qs.length })}<i style="width:${Math.round((i / qs.length) * 100)}%"></i></div>
      ${subjectHTML(q)}
      <h3 data-nt>${esc(q.prompt)}</h3>
      <div class="at-opts">${q.options.map((o) => `<button type="button" class="at-opt" data-opt="${esc(o.id)}"><span>${esc(t(o.label))}</span><small class="at-why" hidden></small></button>`).join('')}</div>
      <div class="at-foot" hidden><span class="grow"></span><button type="button" class="btn btn-brand" data-at-next>${i + 1 < qs.length ? t('Next') : t('See my result')}</button></div></div>`);
  };

  const answer = async (btn) => {
    if (picked) return;
    picked = true;
    box.querySelectorAll('.at-opt').forEach((b) => { b.disabled = true; });
    const q = qs[i];
    const a = await req('admintest:answer', { questionId: q.id, optionId: btn.dataset.opt });
    if (a.error) { picked = false; box.querySelectorAll('.at-opt').forEach((b) => { b.disabled = false; }); return toast(t(a.error), 'error'); }
    if (a.ok) score++;
    // every choice says why it is right or wrong
    box.querySelectorAll('.at-opt').forEach((b) => {
      const right = b.dataset.opt === a.correct;
      b.classList.add(right ? 'right' : b === btn ? 'wrong' : 'other');
      if (b === btn) b.classList.add('mine');
      const why = b.querySelector('.at-why');
      why.hidden = false;
      why.innerHTML = `<b>${right ? t('Right:') : t('Wrong:')}</b> ${esc(a.whys[b.dataset.opt] || '')}`;
    });
    box.querySelector('.at-foot').hidden = false;
  };

  const result = async () => {
    draw(`<div class="at-intro"><div class="field-hint">${t('Loading…')}</div></div>`);
    const f = await req('admintest:finish');
    if (f.error) return draw(`<div class="at-intro"><p>${esc(t(f.error))}</p><div class="at-foot"><span class="grow"></span><button type="button" class="btn btn-brand" data-at-close>${t('Close')}</button></div></div>`);
    draw(`<div class="at-intro at-result ${f.passed ? 'pass' : 'fail'}">${icon(f.passed ? 'check' : 'close', 40)}
      <h2>${f.passed ? t('You passed!') : t('Not passed')}</h2>
      <div class="at-score">${f.pct}%</div>
      <p>${t('{a} of {b} right. You needed {pct}%.', { a: f.score, b: f.total, pct: f.pass })}</p>
      <p class="field-hint">${f.passed ? t('Your admin tools and your ReTidl TR roles are back.') : (f.retryAt ? t('Your admin permissions were removed. You can try again in 24 hours, with different questions.') : t('Your admin permissions were removed. The founder will look at your answers.'))}</p>
      <div class="at-foot"><span class="grow"></span><button type="button" class="btn btn-brand" data-at-close>${t('Close')}</button></div></div>`);
  };

  box.onclick = (e) => {
    if (e.target.closest('[data-at-skip], [data-at-close]')) return m.close();
    // (a try that was started goes on at the first question not answered yet)
    if (e.target.closest('[data-at-start]')) { i = Math.max(0, qs.findIndex((q) => !done.has(q.id))); if (i >= qs.length || !qs.some((q) => !done.has(q.id))) return result(); score = 0; return question(); }
    const o = e.target.closest('[data-opt]');
    if (o) return answer(o);
    if (e.target.closest('[data-at-next]')) {
      done.add(qs[i].id);
      do i++; while (i < qs.length && done.has(qs[i].id));
      return i < qs.length ? question() : result();
    }
  };
  intro();
}

// ---------------------------------------------------------------- Admin Panel: the page for admins who must take it
export function adminTestWaitingPage(page) {
  page.innerHTML = `<h2>${t('Admin test')}</h2>
    <div class="at-wait">${icon('shield', 36)}<div><b>${t('Pass the admin test to use your admin tools.')}</b>
    <p class="field-hint">${t('Your admin tools and your ReTidl TR roles are paused until you pass it with at least 85%.')}</p>
    <button type="button" class="btn btn-brand" data-at-go>${t('Start the test')}</button></div></div>`;
  page.querySelector('[data-at-go]').onclick = () => startAdminTest();
}

// ---------------------------------------------------------------- Admin Panel → Admin Test (the founder)
const blankQ = () => ({ prompt: 'What do you do?', show: 'message', subject: { name: '', username: '', avatar: '', text: '', bio: '' }, options: ACTIONS.map(([id, label]) => ({ id, label, why: '' })), correct: 'none' });

export async function adminTestPage(page) {
  page.innerHTML = `<h2>${t('Admin Test')}</h2><div class="field-hint">${t('Loading…')}</div>`;
  // (the founder: everything; an admin who passed: the results only)
  const r = await req(S.me?.founder ? 'admintest:admin' : 'admintest:results');
  const edit = !!r.canEdit;
  if (!page.isConnected) return;
  if (r.error) return (page.innerHTML = `<h2>${t('Admin Test')}</h2>${esc(t(r.error))}`);
  let qs = (r.questions || []).map((q) => JSON.parse(JSON.stringify(q)));
  let on = r.on, perTry = r.perTry;
  let tab = 'results';
  const when = (ts) => new Date(ts).toLocaleString(LOCALE, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  const qHTML = (q, n) => `<div class="at-ed" data-q="${n}">
    <div class="at-ed-head"><b>${t('Question {n}', { n: n + 1 })}</b><span class="grow"></span>
      <button type="button" class="btn btn-grey btn-sm" data-q-up ${n ? '' : 'disabled'}>↑</button>
      <button type="button" class="btn btn-red btn-sm" data-q-del>${t('Delete')}</button></div>
    <div class="at-ed-grid">
      <div class="at-ed-left">
        <label class="field-label">${t('Show')}</label>
        <select class="input" data-f="show"><option value="message" ${q.show !== 'profile' ? 'selected' : ''}>${t('A message')}</option><option value="profile" ${q.show === 'profile' ? 'selected' : ''}>${t('A profile')}</option></select>
        <label class="field-label">${t('Name')}</label><input class="input" data-f="name" maxlength="40" value="${esc(q.subject.name)}">
        <label class="field-label">${t('Username')}</label><input class="input" data-f="username" maxlength="33" value="${esc(q.subject.username)}" placeholder="@">
        <label class="field-label">${t('Profile picture link (optional)')}</label><input class="input" data-f="avatar" maxlength="300" value="${esc(q.subject.avatar)}" placeholder="https://…">
        ${q.show === 'profile'
    ? `<label class="field-label">${t('Bio')}</label><textarea class="input" data-f="bio" maxlength="500" rows="3">${esc(q.subject.bio)}</textarea>`
    : `<label class="field-label">${t('Message')}</label><textarea class="input" data-f="text" maxlength="1000" rows="3">${esc(q.subject.text)}</textarea>`}
        <label class="field-label">${t('Question')}</label><input class="input" data-f="prompt" maxlength="300" value="${esc(q.prompt)}">
      </div>
      <div class="at-ed-right"><div class="field-label">${t('Preview')}</div>${subjectHTML(q)}</div>
    </div>
    <div class="field-label">${t('The five answers (shown in a random order): tick the right one, and say why each is right or wrong')}</div>
    ${ACTIONS.map(([key, label]) => { const o = q.options.find((x) => x.id === key) || { why: '' }; return `<div class="at-ed-opt" data-o="${key}">
      <input type="radio" name="correct-${n}" data-f="correct" ${q.correct === key ? 'checked' : ''} title="${esc(t('The right answer'))}">
      <b class="at-ed-label">${esc(t(label))}</b>
      <input class="input" data-f="why" maxlength="400" value="${esc(o.why)}" placeholder="${esc(t('Why is this right or wrong?'))}"></div>`; }).join('')}
  </div>`;

  const resultHTML = (x) => `<details class="at-res ${x.passed ? 'pass' : 'fail'}"><summary>${avatar(x.user, 28)}<b data-nt>${x.user ? nameHTML(x.user) : '?'}</b>
      <span class="at-pill">${x.pct}% · ${x.passed ? t('Passed') : t('Failed')}</span><small>${when(x.at)}</small>
      ${!x.passed && x.restoredAt ? `<small>${t('Admin given back')}</small>` : ''}</summary>
    ${edit && !x.passed && !x.staffNow && !x.restoredAt ? `<div class="at-res-btns"><button type="button" class="btn btn-brand btn-sm" data-restore="${x.id}" data-name="${esc(x.user?.username || '')}">${t('Give admin back')}</button>
      ${x.retry ? `${x.retry.never ? `<small class="field-hint">${t('Can’t try again')}</small>` : x.retry.at && x.retry.at > Date.now() ? `<small class="field-hint">${t('Can try again {when}', { when: when(x.retry.at) })}</small>` : `<small class="field-hint">${t('Can try again now')}</small>`}
        ${x.retry.never || (x.retry.at && x.retry.at > Date.now()) ? `<button type="button" class="btn btn-grey btn-sm" data-retry="${x.userId}" data-now="1">${t('Let them try again now')}</button>` : ''}
        ${x.retry.never ? '' : `<button type="button" class="btn btn-red btn-sm" data-retry="${x.userId}" data-never="1">${t('Never let them try again')}</button>`}` : ''}</div>` : ''}
    ${x.answers.map((a, k) => `<div class="at-res-q ${a.ok ? 'ok' : 'bad'}"><div class="at-res-n">${k + 1}. <span data-nt>${esc(a.prompt)}</span> ${a.ok ? icon('check', 14) : icon('close', 14)}</div>
      ${subjectHTML(a)}
      <div class="at-res-a">${t('They chose')}: <b>${esc(t(a.chosen))}</b>${a.chosenWhy ? ` — <span data-nt>${esc(a.chosenWhy)}</span>` : ''}</div>
      ${a.ok ? '' : `<div class="at-res-a">${t('Right answer')}: <b>${esc(t(a.right))}</b>${a.rightWhy ? ` — <span data-nt>${esc(a.rightWhy)}</span>` : ''}</div>`}</div>`).join('')}
  </details>`;

  const render = () => {
    page.innerHTML = `<h2>${t('Admin Test')}</h2>
      <p class="field-hint" style="margin:-8px 0 12px">${edit ? t('Every admin answers these before they can use their admin tools; it opens at each login until they pass. Below 85% their admin permissions are removed, and you can see their answers here and give admin back. Admins who passed can see the results, but not the questions or this button.') : t('How everyone did in the admin test, and what they answered. Only the founder can change the questions or give admin back.')}</p>
      ${!edit ? '' : `<div class="at-tabs"><button type="button" class="${tab === 'results' ? 'on' : ''}" data-tab="results">${t('Results')} (${r.results.length})</button><button type="button" class="${tab === 'questions' ? 'on' : ''}" data-tab="questions">${t('Questions')} (${qs.length})</button></div>`}
      ${edit && tab === 'questions' ? `
        <label class="at-switch"><input type="checkbox" data-on ${on ? 'checked' : ''}> ${t('The test is on: admins must pass it')}</label>
        ${r.perTry != null ? `<label class="at-switch">${t('Questions in each try')} <input class="input" type="number" min="1" max="300" style="width:80px" data-pertry value="${perTry}"> <small class="field-hint">${t('drawn at random from all {n}; someone who fails can try again after 24 hours, with other questions', { n: qs.length })}</small></label>` : ''}
        <div data-qs>${qs.map(qHTML).join('') || `<div class="field-hint">${t('No questions yet.')}</div>`}</div>
        <div class="at-ed-bar"><button type="button" class="btn btn-grey" data-q-add>${icon('plus', 16)} ${t('Question')}</button>
          <button type="button" class="btn btn-grey" data-q-copy>${icon('copy', 16)} ${t('Copy all questions')}</button><span class="grow"></span>
          <button type="button" class="btn btn-grey" data-retake>${t('Everyone takes it again')}</button>
          <button type="button" class="btn btn-brand" data-save>${t('Save')}</button></div>`
    : `${r.waiting.length ? `<h3>${t('Still to take it')}</h3><div class="at-waiting">${r.waiting.filter(Boolean).map((u) => `<span>${avatar(u, 22)} <span data-nt>${nameHTML(u)}</span></span>`).join('')}</div>` : ''}
        <h3>${t('Results')}</h3>${r.results.map(resultHTML).join('') || `<div class="field-hint">${t('Nobody has taken it yet.')}</div>`}`}`;
  };

  // the form → qs (before anything redraws)
  const read = () => {
    page.querySelectorAll('[data-q]').forEach((el) => {
      const q = qs[+el.dataset.q];
      const v = (f) => el.querySelector(`.at-ed-left [data-f="${f}"]`)?.value;
      q.show = v('show');
      for (const f of ['name', 'username', 'avatar', 'text', 'bio']) { const x = v(f); if (x !== undefined) q.subject[f] = x; }
      q.prompt = v('prompt');
      q.options = ACTIONS.map(([key, label]) => {
        const row = el.querySelector(`[data-o="${key}"]`);
        if (row.querySelector('[data-f="correct"]').checked) q.correct = key;
        return { id: key, label, why: row.querySelector('[data-f="why"]').value };
      });
    });
  };

  page.oninput = (e) => {
    // the preview follows what is typed
    const el = e.target.closest('[data-q]');
    if (!el || !e.target.closest('.at-ed-left')) return;
    read();
    el.querySelector('.at-ed-right').innerHTML = `<div class="field-label">${t('Preview')}</div>${subjectHTML(qs[+el.dataset.q])}`;
  };
  page.onchange = (e) => {
    if (e.target.matches('[data-f="show"]')) { read(); render(); }
    if (e.target.matches('[data-on]')) on = e.target.checked;
    if (e.target.matches('[data-pertry]')) perTry = Math.max(1, Math.round(+e.target.value) || 20);
  };
  page.onclick = async (e) => {
    const tb = e.target.closest('[data-tab]');
    if (tb) { if (tab === 'questions') read(); tab = tb.dataset.tab; return render(); }
    const qEl = e.target.closest('[data-q]');
    const n = qEl ? +qEl.dataset.q : -1;
    // every question with its right answer and whys, as text to paste somewhere else
    if (e.target.closest('[data-q-copy]')) {
      // (the saved questions exactly as they are, older ones too: their own answers, labels and whys)
      return copy(JSON.stringify(r.questions || [], null, 2));
    }
    if (e.target.closest('[data-q-add]')) { read(); qs.push(blankQ()); render(); return page.querySelector('[data-q]:last-of-type')?.scrollIntoView({ behavior: 'smooth' }); }
    if (e.target.closest('[data-q-del]')) { read(); qs.splice(n, 1); return render(); }
    if (e.target.closest('[data-q-up]')) { read(); [qs[n - 1], qs[n]] = [qs[n], qs[n - 1]]; return render(); }
    if (e.target.closest('[data-save]')) {
      read();
      const x = await req('admintest:save', { on, questions: qs, perTry });
      if (x.error) return toast(t(x.error), 'error');
      qs = x.questions;
      toast(t(on ? 'Saved. Admins who haven’t passed will see the test at their next login.' : 'Saved. The test is off.'));
      return render();
    }
    if (e.target.closest('[data-retake]')) {
      if (!(await confirmModal({ title: t('Everyone takes it again'), body: t('Every admin who passed will have to take the test again, and their admin tools are paused until they pass.'), submit: 'Yes' }))) return;
      const x = await req('admintest:retake');
      if (x.error) return toast(t(x.error), 'error');
      toast(t('Done.'));
      return adminTestPage(page);
    }
    const rt = e.target.closest('[data-retry]');
    if (rt) {
      const never = !!rt.dataset.never;
      if (never && !(await confirmModal({ title: t('Never let them try again'), body: t('They won’t see the admin test again, so they can only get admin back if you give it.'), submit: 'Yes' }))) return;
      const x = await req('admintest:retry', { userId: rt.dataset.retry, never, now: !never });
      if (x.error) return toast(t(x.error), 'error');
      toast(t(never ? 'They can’t try again.' : 'They can try again now. It opens for them right away.'));
      return adminTestPage(page);
    }
    const rs = e.target.closest('[data-restore]');
    if (rs) {
      if (!(await confirmModal({ title: t('Give admin back'), body: t('@{name} gets their admin permissions and ReTidl TR roles back, as they were before the test, and counts as passed.', { name: esc(rs.dataset.name) }), submit: 'Give back' }))) return;
      const x = await req('admintest:restore', { resultId: rs.dataset.restore });
      if (x.error) return toast(t(x.error), 'error');
      toast(t('Admin given back'));
      return adminTestPage(page);
    }
  };
  render();
}
