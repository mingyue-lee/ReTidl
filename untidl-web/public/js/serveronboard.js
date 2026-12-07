// Server onboarding (server/onboarding.js):
//   openOnboarding(serverId): what a member goes through: the welcome and rules ("I accept"), then one question per
//     page, each answer giving roles. Required parts can't be skipped; until they are done the member can read but not
//     write there (perms.js). Taken again from the server menu → Onboarding, it changes their roles.
//   maybeOnboard(serverId): opened by itself when someone comes into a server that has it.
//   onboardingPage(page, serverId): Server Settings → Onboarding, where it is set up.
import { S } from './state.js';
import { req } from './net.js';
import { $, $$, h, esc, toast, lsGet, lsSet } from './util.js';
import { icon } from './icons.js';
import { t } from './i18n.js';
import { registerLayer } from './ui.js';
import { md } from './markdown.js';
import { can, roleRank, rank } from './perms.js';

const seenKey = (sid) => `accord.ob.${S.me?.id}.${sid}`;
const shownNow = new Set(); // (this visit: forced onboarding opens once by itself; the message box offers it after)

/** coming into a server: its onboarding, if it still has to be done (or was never seen on this device) */
export function maybeOnboard(sid) {
  const s = S.servers[sid];
  if (!s?.onboarding?.on || document.querySelector('.ob-layer')) return;
  if (s.onboardPending) {
    if (shownNow.has(sid)) return;
    shownNow.add(sid);
    return openOnboarding(sid);
  }
  if (!s.onboardAnswers && !lsGet(seenKey(sid), false) && s.ownerId !== S.me.id) openOnboarding(sid);
}

/** the member's side. `preview`: a settings draft, shown as members will see it (nothing is saved) */
export function openOnboarding(sid, { preview = null } = {}) {
  const s = S.servers[sid];
  const o = preview || s?.onboarding;
  if (!s || !o) return;
  lsSet(seenKey(sid), true);
  const forcedRules = o.rulesRequired && o.rules.length > 0;
  const pages = [];
  if (o.welcome || o.rules.length) pages.push({ kind: 'rules' });
  for (const st of o.steps) pages.push({ kind: 'step', st });
  if (!pages.length) return;
  const answers = {};
  for (const st of o.steps) answers[st.id] = new Set((s.onboardAnswers?.[st.id] || []).filter((id) => st.options.some((p) => p.id === id)));
  let accepted = !forcedRules || (!s.onboardPending && !!s.onboardAnswers);
  let at = 0;
  const forced = !preview && s.onboardPending;

  const el = h(`<div class="layer ob-layer" role="dialog" aria-modal="true"><div class="ob-backdrop"></div><div class="ob-card">
    <div class="ob-top"><div class="ob-progress"></div><button type="button" class="ob-x" aria-label="${esc(t('Close'))}">${icon('close', 18)}</button></div>
    <div class="ob-page"></div>
    <div class="ob-foot"><button type="button" class="btn-link" data-ob="back"></button><span class="grow"></span><span class="ob-hint"></span><button type="button" class="btn btn-brand" data-ob="next"></button></div>
  </div></div>`);
  document.getElementById('layers').append(el);
  let unreg = () => {};
  const close = () => { unreg(); el.classList.add('closing'); setTimeout(() => el.remove(), 150); };
  unreg = registerLayer({ close });

  const ready = (p) => (p.kind === 'rules' ? accepted : !p.st.required || answers[p.st.id].size > 0);
  function draw(dir = 0) {
    const p = pages[at];
    $('.ob-progress', el).innerHTML = pages.map((_, i) => `<span class="${i < at ? 'done' : i === at ? 'on' : ''}"></span>`).join('');
    const page = $('.ob-page', el);
    if (p.kind === 'rules') {
      page.innerHTML = `<div class="ob-head">
          <div class="ob-icon">${s.icon ? `<img src="${esc(s.icon)}" alt="">` : esc(s.name.slice(0, 2))}</div>
          <div><small>${esc(t('Welcome to'))}</small><h2 data-nt>${esc(s.name)}</h2></div>
        </div>
        ${o.welcome ? `<div class="ob-welcome">${md(o.welcome)}</div>` : ''}
        ${o.rules.length ? `<h3>${icon('shield', 18)} ${esc(t('Server rules'))}</h3>
        <ol class="ob-rules">${o.rules.map((r) => `<li><span>${md(r)}</span></li>`).join('')}</ol>
        <label class="ob-accept ${accepted ? 'on' : ''}"><input type="checkbox" ${accepted ? 'checked' : ''}><span class="ob-tick">${icon('check', 16)}</span>
          <span>${esc(t('I have read and accept the rules'))}${forcedRules ? ` <em>${esc(t('Required'))}</em>` : ''}</span></label>` : ''}`;
      const box = $('.ob-accept input', page);
      if (box) box.onchange = () => { accepted = box.checked; box.parentElement.classList.toggle('on', accepted); foot(); };
    } else {
      const st = p.st;
      page.innerHTML = `<div class="ob-q"><small>${esc(t('Question {n} of {all}', { n: o.steps.indexOf(st) + 1, all: o.steps.length }))}${st.required ? ` · <em>${esc(t('Required'))}</em>` : ''}</small>
          <h2 data-nt>${esc(st.title)}</h2>${st.desc ? `<p data-nt>${esc(st.desc)}</p>` : ''}
          <p class="ob-how">${esc(t(st.multi ? 'Pick as many as you like.' : 'Pick one.'))}</p></div>
        <div class="ob-options">${st.options.map((op) => `<button type="button" class="ob-option ${answers[st.id].has(op.id) ? 'on' : ''}" data-opt="${esc(op.id)}">
          ${op.emoji ? `<span class="ob-emoji">${esc(op.emoji)}</span>` : ''}<span class="ob-ol"><b data-nt>${esc(op.label)}</b>${op.desc ? `<small data-nt>${esc(op.desc)}</small>` : ''}</span>
          <span class="ob-check">${icon('check', 14)}</span></button>`).join('')}</div>`;
      page.onclick = (e) => {
        const b = e.target.closest('[data-opt]');
        if (!b) return;
        const set = answers[st.id];
        if (set.has(b.dataset.opt)) set.delete(b.dataset.opt);
        else { if (!st.multi) set.clear(); set.add(b.dataset.opt); }
        $$('.ob-option', page).forEach((x) => x.classList.toggle('on', set.has(x.dataset.opt)));
        foot();
      };
    }
    page.classList.remove('ob-in-l', 'ob-in-r');
    void page.offsetWidth;
    if (dir) page.classList.add(dir > 0 ? 'ob-in-r' : 'ob-in-l');
    page.scrollTop = 0;
    foot();
  }
  function foot() {
    const p = pages[at], last = at === pages.length - 1;
    const back = $('[data-ob=back]', el), next = $('[data-ob=next]', el);
    back.textContent = t('Back');
    back.hidden = at === 0;
    next.textContent = t(last ? (preview ? 'Close preview' : 'Finish') : p.kind === 'step' && !p.st.required && !answers[p.st.id].size ? 'Skip' : 'Next');
    next.disabled = !ready(p);
    $('.ob-hint', el).textContent = ready(p) ? '' : t(p.kind === 'rules' ? 'Accept the rules to continue.' : 'Pick an answer to continue.');
  }
  el.onclick = async (e) => {
    if (e.target.closest('.ob-x') || (e.target.classList.contains('ob-backdrop') && !forced)) return close();
    const act = e.target.closest('[data-ob]')?.dataset.ob;
    if (act === 'back' && at > 0) { at--; draw(-1); }
    if (act !== 'next' || !ready(pages[at])) return;
    if (at < pages.length - 1) { at++; return draw(1); }
    if (preview) return close();
    const btn = e.target.closest('button');
    btn.disabled = true;
    const r = await req('onboarding:done', { serverId: sid, accept: accepted, answers: Object.fromEntries(Object.entries(answers).map(([k, v]) => [k, [...v]])) });
    btn.disabled = false;
    if (r.error) return toast(t(r.error), 'error');
    close();
    toast(t('You are all set. Welcome to {name}!', { name: s.name }));
  };
  draw();
  if (forced) $('.ob-x', el).title = t('You can read the server, but you need to finish this to talk.');
}

// ---------------------------------------------------------------- Server Settings → Onboarding
const EXAMPLE = () => ({
  on: true, rulesRequired: true,
  welcome: 'Glad to have you here! Take a minute to read the rules and tell us a bit about yourself.',
  rules: ['Be kind and respectful to everyone.', 'No spam, ads or self-promotion without asking.', 'No NSFW, hateful or violent content.', 'Keep things in the right channels.', 'Follow the ReTidl Terms of Service.'],
  steps: [
    { title: 'What brings you here?', desc: '', required: true, multi: false, options: [
      { emoji: '💬', label: 'To chat and hang out', desc: '', roles: [] },
      { emoji: '🎮', label: 'To play games together', desc: '', roles: [] },
      { emoji: '🛠️', label: 'To get help', desc: '', roles: [] },
    ] },
    { title: 'Which pings do you want?', desc: 'You can change this later from the server menu.', required: false, multi: true, options: [
      { emoji: '📢', label: 'Announcements', desc: 'News and updates', roles: [] },
      { emoji: '🎉', label: 'Events', desc: 'Game nights and contests', roles: [] },
    ] },
  ],
});
const blank = () => ({ on: false, welcome: '', rules: [], rulesRequired: true, steps: [] });

export function onboardingPage(page, sid) {
  const s = () => S.servers[sid];
  let cfg = structuredClone(s().onboarding || blank());
  let dirty = false;
  // roles this member may hand out: below their own highest role, and not a bot's
  const roles = () => s().roles.filter((r) => !r.managed && (s().ownerId === S.me.id || roleRank(s(), r.id) < rank(s(), S.me.id)));
  const roleName = (id) => s().roles.find((r) => r.id === id);

  function draw() {
    const R = roles();
    page.innerHTML = `<h2>${esc(t('Onboarding'))}</h2>
      <p class="field-hint">${esc(t('What new members go through when they join: your welcome, the rules to accept, and questions that give them roles. Required parts must be done before they can write, react or join voice here.'))}</p>
      <label class="toggle-row"><div><div class="tr-label">${esc(t('Turn on onboarding'))}</div><div class="tr-desc">${esc(t('Members see it when they come into the server. Admins and bots skip it.'))}</div></div><input type="checkbox" data-k="on" ${cfg.on ? 'checked' : ''}><span class="switch"></span></label>
      <div class="ob-tools"><button type="button" class="btn btn-grey btn-sm" data-a="example">${icon('sparkle', 14)} ${esc(t('Start from an example'))}</button><button type="button" class="btn btn-grey btn-sm" data-a="preview">${icon('eye', 14)} ${esc(t('Preview'))}</button></div>

      <div class="settings-divider"></div>
      <h3>${esc(t('Welcome'))}</h3>
      <textarea class="input" rows="3" maxlength="500" data-k="welcome" placeholder="${esc(t('A short hello at the top of the first page.'))}">${esc(cfg.welcome)}</textarea>

      <div class="settings-divider"></div>
      <h3>${esc(t('Rules'))}</h3>
      <div class="ob-rule-list">${cfg.rules.map((r, i) => `<div class="ob-rule-row"><span class="ob-n">${i + 1}</span><input class="input" maxlength="300" data-rule="${i}" value="${esc(r)}"><button type="button" class="icon-btn" data-a="rm-rule" data-i="${i}" aria-label="${esc(t('Remove'))}">${icon('close', 16)}</button></div>`).join('')}</div>
      ${cfg.rules.length < 20 ? `<button type="button" class="btn-link" data-a="add-rule">${icon('add', 14)} ${esc(t('Add a rule'))}</button>` : ''}
      <label class="toggle-row"><div><div class="tr-label">${esc(t('Members must accept the rules'))}</div><div class="tr-desc">${esc(t('Required: they can\'t talk until they tick "I have read and accept the rules". When the rules change, everyone accepts them again.'))}</div></div><input type="checkbox" data-k="rulesRequired" ${cfg.rulesRequired ? 'checked' : ''}><span class="switch"></span></label>

      <div class="settings-divider"></div>
      <h3>${esc(t('Questions'))}</h3>
      <p class="field-hint">${esc(t('Shown one at a time. Each answer can give roles, so members pick their own roles step by step.'))}</p>
      ${cfg.steps.map((st, i) => `<div class="ob-step" data-step="${i}">
        <div class="ob-step-head"><span class="ob-n">${i + 1}</span><input class="input" maxlength="100" data-f="title" value="${esc(st.title)}" placeholder="${esc(t('Question, e.g. What games do you play?'))}">
          <button type="button" class="icon-btn" data-a="up" ${i ? '' : 'disabled'} aria-label="${esc(t('Move Up'))}">${icon('chevronUp', 16)}</button>
          <button type="button" class="icon-btn" data-a="down" ${i < cfg.steps.length - 1 ? '' : 'disabled'} aria-label="${esc(t('Move Down'))}">${icon('chevronDown', 16)}</button>
          <button type="button" class="icon-btn" data-a="rm-step" aria-label="${esc(t('Remove'))}">${icon('trash', 16)}</button></div>
        <input class="input ob-desc" maxlength="200" data-f="desc" value="${esc(st.desc)}" placeholder="${esc(t('Description (optional)'))}">
        <div class="ob-flags"><label class="check-row"><input type="checkbox" data-f="required" ${st.required ? 'checked' : ''}><span>${esc(t('Required'))}</span></label>
          <label class="check-row"><input type="checkbox" data-f="multi" ${st.multi ? 'checked' : ''}><span>${esc(t('Allow several answers'))}</span></label></div>
        ${st.options.map((op, j) => `<div class="ob-opt-row" data-opt="${j}">
          <input class="input ob-em" maxlength="16" data-o="emoji" value="${esc(op.emoji)}" placeholder="🙂">
          <div class="grow"><input class="input" maxlength="60" data-o="label" value="${esc(op.label)}" placeholder="${esc(t('Answer'))}">
            <input class="input ob-desc" maxlength="120" data-o="desc" value="${esc(op.desc)}" placeholder="${esc(t('Description (optional)'))}">
            <div class="ob-roles">${op.roles.map((id) => roleName(id)).filter(Boolean).map((r) => `<span class="ob-role" style="--rc:${esc(r.color || '#99aab5')}"><i></i>${esc(r.name)}<button type="button" data-a="rm-role" data-role="${esc(r.id)}" aria-label="${esc(t('Remove'))}">${icon('close', 12)}</button></span>`).join('')}
              <select class="input ob-addrole" data-a="add-role"><option value="">${esc(t('+ Give a role'))}</option>${R.filter((r) => !op.roles.includes(r.id)).map((r) => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('')}</select></div></div>
          <button type="button" class="icon-btn" data-a="rm-opt" aria-label="${esc(t('Remove'))}">${icon('close', 16)}</button></div>`).join('')}
        ${st.options.length < 12 ? `<button type="button" class="btn-link" data-a="add-opt">${icon('add', 14)} ${esc(t('Add an answer'))}</button>` : ''}
      </div>`).join('')}
      ${cfg.steps.length < 8 ? `<button type="button" class="btn btn-grey btn-sm" data-a="add-step">${icon('add', 14)} ${esc(t('Add a question'))}</button>` : ''}
      ${R.length ? '' : `<p class="field-hint">${esc(t('Tip: make roles first (Roles tab) so answers can give them.'))}</p>`}
      <div class="ob-savebar ${dirty ? 'show' : ''}"><span>${esc(t('Careful — you have unsaved changes!'))}</span><span class="grow"></span><button type="button" class="btn-link" data-a="reset">${esc(t('Reset'))}</button><button type="button" class="btn btn-brand btn-sm" data-a="save">${esc(t('Save Changes'))}</button></div>`;
  }
  const changed = () => { dirty = true; $('.ob-savebar', page)?.classList.add('show'); };
  const stepOf = (e) => cfg.steps[e.target.closest('[data-step]')?.dataset.step];
  const optOf = (e) => stepOf(e)?.options[e.target.closest('[data-opt]')?.dataset.opt];
  page.oninput = (e) => {
    const k = e.target.dataset.k, f = e.target.dataset.f, o = e.target.dataset.o, r = e.target.dataset.rule;
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    if (k) cfg[k] = v;
    else if (r !== undefined) cfg.rules[r] = v;
    else if (o) optOf(e)[o] = v;
    else if (f) stepOf(e)[f] = v;
    else return;
    changed();
  };
  page.onchange = (e) => {
    if (e.target.dataset.a !== 'add-role' || !e.target.value) return;
    optOf(e).roles.push(e.target.value);
    changed();
    draw();
  };
  page.onclick = async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (!a || a === 'add-role') return;
    const st = stepOf(e), i = cfg.steps.indexOf(st);
    if (a === 'example') { const ex = EXAMPLE(); cfg = { ...ex, rules: cfg.rules.length ? cfg.rules : ex.rules, steps: cfg.steps.length ? cfg.steps : ex.steps.map((x) => ({ ...x, options: x.options.map((p) => ({ ...p })) })) }; }
    else if (a === 'preview') return openOnboarding(sid, { preview: { ...cfg, rules: cfg.rules.filter((x) => x.trim()), steps: cfg.steps.filter((x) => x.title.trim() && x.options.some((p) => p.label.trim())).map((x) => ({ ...x, id: x.id || Math.random().toString(36).slice(2, 10), options: x.options.filter((p) => p.label.trim()).map((p) => ({ ...p, id: p.id || Math.random().toString(36).slice(2, 10) })) })) } });
    else if (a === 'add-rule') cfg.rules.push('');
    else if (a === 'rm-rule') cfg.rules.splice(+e.target.closest('[data-i]').dataset.i, 1);
    else if (a === 'add-step') cfg.steps.push({ title: '', desc: '', required: false, multi: false, options: [{ emoji: '', label: '', desc: '', roles: [] }] });
    else if (a === 'rm-step') cfg.steps.splice(i, 1);
    else if (a === 'up' || a === 'down') { const j = a === 'up' ? i - 1 : i + 1; [cfg.steps[i], cfg.steps[j]] = [cfg.steps[j], cfg.steps[i]]; }
    else if (a === 'add-opt') st.options.push({ emoji: '', label: '', desc: '', roles: [] });
    else if (a === 'rm-opt') st.options.splice(+e.target.closest('[data-opt]').dataset.opt, 1);
    else if (a === 'rm-role') { const op = optOf(e); op.roles = op.roles.filter((x) => x !== e.target.closest('[data-role]').dataset.role); }
    else if (a === 'reset') { cfg = structuredClone(s().onboarding || blank()); dirty = false; return draw(); }
    else if (a === 'save') {
      const r = await req('onboarding:set', { serverId: sid, onboarding: cfg });
      if (r.error) return toast(t(r.error), 'error');
      cfg = structuredClone(r.onboarding);
      dirty = false;
      draw();
      return toast(t('Saved'));
    } else return;
    if (a !== 'preview') { changed(); draw(); }
  };
  draw();
}
