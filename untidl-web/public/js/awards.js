// Awards: the Friends → Awards tab (join, track progress, claim), the "things are happening" pop-up,
// and the Admin Panel → Awards page.
import { waitForTour } from './tourgate.js';
import { S } from './state.js';
import { req } from './net.js';
import { $, esc, avatar, toast, lsGet, lsSet, pickFile, readImage } from './util.js';
import { icon } from './icons.js';
import { modal, confirmModal } from './ui.js';
import { t, LOCALE } from './i18n.js';

S.awards = [];
const when = (ts) => new Date(+ts).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' });
const PHASE = { draft: 'Draft', upcoming: 'Upcoming', active: 'Live', drawing: 'Drawing soon', ended: 'Ended' };
export const DEFAULT_FINE_PRINT = 'No purchase necessary. Free to join. ReTidl staff who run the awards cannot take part. Not affiliated with or endorsed by Riot Games.';

export function ruleText(r) {
  const n = r.goal;
  if (r.type === 'friend_days') return r.streak ? t('Message a friend {n} days in a row', { n }) : t('Message a friend on {n} different days', { n });
  if (r.type === 'active_days') return r.streak ? t('Send a message {n} days in a row', { n }) : t('Send messages on {n} different days', { n });
  if (r.type === 'messages') return t('Send {n} messages', { n });
  if (r.type === 'friends') return t('Have {n} friends', { n });
  return '';
}
export const modeText = (a) => (a.mode === 'lottery'
  ? (a.winnersCount === 1 ? t('Everyone who does this enters a random draw for the prize') : t('Everyone who does this enters a random draw for {n} prizes', { n: a.winnersCount }))
  : t('Everyone who does this gets the prize'));
const phasePill = (p) => `<span class="aw-phase p-${p}">${p === 'active' ? '<i></i>' : ''}${t(PHASE[p] || p)}</span>`;

export async function loadAwards() {
  const r = await req('awards:list');
  if (!r.error) S.awards = r.awards;
  return S.awards;
}
/** Open awards you haven't joined yet (for the Friends tab badge). */
export const openAwardCount = () => S.awards.filter((a) => (a.phase === 'active' || a.phase === 'upcoming') && !a.joined && !a.staff && !(a.appOnly && !window.accordNative)).length;

// ---------------------------------------------------------------- Friends → Awards

function progressHTML(a) {
  const p = a.progress;
  if (!p) return '';
  const pct = Math.round((p.value / p.goal) * 100);
  return `<div class="aw-progress">
    <div class="aw-progress-top"><span>${t('Your progress')}</span><b>${p.value} / ${p.goal}</b></div>
    <div class="aw-bar"><i style="width:${pct}%"></i></div>
    ${p.days?.length ? `<div class="aw-days">${p.days.map((d) => `<span class="${d.ok ? 'ok' : ''}" data-tip="${esc(new Date(d.d + 'T12:00').toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'short' }))}">${d.ok ? icon('check', 12) : ''}</span>`).join('')}</div>` : ''}
  </div>`;
}

function statusHTML(a) {
  if (a.won) {
    return `<div class="aw-won">${icon('gift', 22)}<div><b>${t('You won {prize}!', { prize: esc(a.prize) })}</b>
      ${a.won.claimedAt ? `<div class="aw-claim">${a.won.claimInfo ? `<p data-nt>${esc(a.won.claimInfo)}</p>` : ''}${a.won.note ? `<div class="aw-note"><small>${t('Message from ReTidl Staff')}</small><p data-nt>${esc(a.won.note)}</p></div>` : ''}</div>`
        : `<button class="btn btn-brand btn-sm" data-claim="${a.id}">${t('Claim Prize')}</button>`}</div></div>`;
  }
  if (a.staff) return `<div class="aw-note-line">${icon('shield', 16)} ${t('ReTidl staff who run awards cannot join them.')}</div>`;
  const open = a.phase === 'active' || a.phase === 'upcoming';
  if (!a.joined) {
    if (!open) return `<div class="aw-note-line">${t('This award has ended.')}</div>`;
    if (a.appOnly && !window.accordNative) {
      return `<button class="btn btn-brand" disabled>${icon('gift', 18)} ${t('Join')}</button>
        <div class="aw-note-line">${icon('computer', 16)} ${t('This campaign is only available in the ReTidl App.')} <a data-goto-download>${t('Get the app')}</a></div>`;
    }
    return `<button class="btn btn-brand" data-join="${a.id}">${icon('gift', 18)} ${t('Join')}</button>`;
  }
  const p = a.progress;
  let line = '';
  if (a.phase === 'upcoming') line = t('You joined! Progress starts counting on {date}.', { date: when(a.startsAt) });
  else if (a.mode === 'lottery' && a.drawInfo) line = p?.done ? t('Not selected this time. Thanks for joining!') : t('The winners have already been drawn.');
  else if (p?.done) line = a.mode === 'lottery' ? t("You qualify! You're in the draw on {date}.", { date: when(a.drawAt) }) : t('You qualify!');
  else if (a.phase === 'active') line = t('Keep going — you have until {date}.', { date: when(a.endsAt) });
  else if (a.phase === 'drawing') line = p?.done ? t("You're in the draw — winners are picked soon.") : t("You didn't meet the goal in time.");
  else line = a.mode === 'lottery' && p?.done ? t('Not selected this time. Thanks for joining!') : t("You didn't meet the goal in time.");
  return `${progressHTML(a)}<div class="aw-note-line ${p?.done ? 'good' : ''}">${p?.done ? icon('check', 16) : icon('clock', 16)} ${line}</div>
    ${open ? `<button class="btn-link aw-leave" data-leave="${a.id}">${t('Leave')}</button>` : ''}`;
}

function cardHTML(a) {
  return `<article class="aw-card ${a.won ? 'won' : ''} ${a.phase} ${a.image ? 'has-cover' : ''}">
    ${a.image ? `<img class="aw-cover" src="${esc(a.image)}" alt="" loading="lazy" data-cover="${esc(a.image)}">` : ''}
    <div class="aw-head"><span class="aw-ic">${icon('gift', 22)}</span><div class="aw-titles"><h3 data-nt>${esc(a.title)}</h3><div class="aw-prize" data-nt>${esc(a.prize)}</div></div>${phasePill(a.phase)}</div>
    <div class="aw-rule"><span class="aw-tags"><span class="aw-mode ${a.mode}">${a.mode === 'lottery' ? icon('star', 14) : icon('check', 14)} ${a.mode === 'lottery' ? t('Random draw') : t('Everyone who qualifies')}</span>${a.appOnly ? `<span class="aw-mode app">${icon('computer', 14)} ${t('PC app only')}</span>` : ''}</span>
      <b>${esc(ruleText(a.rule))}</b><span>${esc(modeText(a))}</span></div>
    ${a.description ? `<p class="aw-desc" data-nt>${esc(a.description)}</p>` : ''}
    <div class="aw-times">
      <span>${icon('clock', 14)} ${a.phase === 'upcoming' ? t('Starts {date}', { date: when(a.startsAt) }) : t('Started {date}', { date: when(a.startsAt) })}</span>
      <span>${t('Ends {date}', { date: when(a.endsAt) })}</span>
      ${a.mode === 'lottery' ? `<span>${a.drawInfo ? t('Drawn {date}', { date: when(a.drawInfo.at) }) : t('Draw {date}', { date: when(a.drawAt) })}</span>` : ''}
      <span>${icon('friends', 14)} ${t('{n} joined', { n: a.entrants })}</span>
    </div>
    <div class="aw-status">${statusHTML(a)}</div>
    ${a.drawInfo ? `<div class="aw-fine">${t('Drawn at random from {n} qualified people. Check code: {hash}', { n: a.drawInfo.qualified, hash: a.drawInfo.hash })}</div>` : ''}
    ${a.finePrint ? `<div class="aw-fine" data-nt>${esc(a.finePrint)}</div>` : ''}
  </article>`;
}

export async function renderAwardsTab(section) {
  const draw = () => {
    const list = S.awards;
    const live = list.filter((a) => ['active', 'upcoming', 'drawing'].includes(a.phase) || (a.won && !a.won.claimedAt));
    const past = list.filter((a) => !live.includes(a));
    section.innerHTML = `<div class="aw-wrap">
      <div class="aw-hero">${icon('gift', 28)}<div><h2>${t('Awards')}</h2><p>${t('Take part in ReTidl events, track your progress and win prizes.')}</p></div></div>
      ${live.length ? live.map(cardHTML).join('') : `<div class="empty-note">${icon('gift', 40)}<p>${t('No awards are running right now. Check back soon!')}</p></div>`}
      ${past.length ? `<h3 class="aw-past-h">${t('Past awards')}</h3>${past.map(cardHTML).join('')}` : ''}
    </div>`;
  };
  if (!S.awards.length) section.innerHTML = `<div class="aw-wrap"><div class="field-hint">${t('Loading…')}</div></div>`;
  else draw();
  await loadAwards();
  if (section.isConnected) draw();
  section.onclick = async (e) => {
    if (e.target.closest('[data-goto-download]')) {
      S.view.friendsTab = 'download';
      return import('./app.js').then((m) => m.navigate('@me', null));
    }
    const cover = e.target.closest('[data-cover]');
    if (cover) return import('./chat.js').then((m) => m.showImage?.(cover.dataset.cover));
    const j = e.target.closest('[data-join]');
    const l = e.target.closest('[data-leave]');
    const c = e.target.closest('[data-claim]');
    const id = j?.dataset.join || l?.dataset.leave || c?.dataset.claim;
    if (!id) return;
    const r = await req(j ? 'awards:join' : l ? 'awards:leave' : 'awards:claim', { id });
    if (r.error) return toast(r.error, 'error');
    if (j) toast(t("You joined! We'll track your progress automatically."));
    S.awards = S.awards.map((a) => (a.id === id ? r.award : a));
    draw();
    import('./app.js').then((m) => m.refresh());
  };
}

// ---------------------------------------------------------------- first-visit pop-up

export function awardsPopup(openTab, tries = 0) {
  if (waitForTour('awards', () => awardsPopup(openTab))) return; // (after the welcome tour)
  const key = 'accord.seenAwards.' + S.me.id;
  const seen = new Set(lsGet(key, []));
  const fresh = S.awards.filter((a) => (a.phase === 'active' || a.phase === 'upcoming') && !seen.has(a.id) && !a.joined && !a.staff);
  if (!fresh.length) return;
  if (document.querySelector('.modal-layer')) return tries < 40 && setTimeout(() => awardsPopup(openTab, tries + 1), 2000);
  lsSet(key, [...seen, ...fresh.map((a) => a.id)].slice(-100));
  modal({
    cls: 'aw-pop',
    title: '',
    body: `<div class="aw-pop-hero">${icon('gift', 34)}</div>
      <h2>${t("There's something happening on ReTidl!")}</h2>
      <p class="aw-pop-sub">${t('Join an award, keep chatting with your friends and win prizes.')}</p>
      ${fresh.slice(0, 3).map((a) => `<div class="aw-pop-item">${a.image ? `<img class="aw-pop-img" src="${esc(a.image)}" alt="">` : ''}<b data-nt>${esc(a.title)}</b><span data-nt>${esc(a.prize)}</span><small>${esc(ruleText(a.rule))} · ${a.mode === 'lottery' ? t('Random draw') : t('Everyone who qualifies')}${a.appOnly ? ' · ' + t('PC app only') : ''}</small></div>`).join('')}`,
    submit: 'View Awards',
    cancel: 'Later',
    onSubmit: () => openTab(),
  });
}

// ---------------------------------------------------------------- Admin Panel → Awards

const RULE_TYPES = [['friend_days', 'Message a friend on N days'], ['active_days', 'Send a message on N days'], ['messages', 'Send N messages'], ['friends', 'Have N friends']];
const toLocal = (ts) => (ts ? new Date(ts - new Date(ts).getTimezoneOffset() * 60e3).toISOString().slice(0, 16) : '');
const fromLocal = (v) => (v ? new Date(v).getTime() : null);

export function adminAwardsPage(page, L, state) {
  if (state.open === 'new') return editor(page, L, state, null);
  if (state.open) return detail(page, L, state, state.open);
  list(page, L, state);
}

async function list(page, L, state) {
  const r = await req('awards:admin:list');
  if (r.error) return (page.innerHTML = esc(r.error));
  page.innerHTML = `<div class="tk-head"><h2>${t('Awards')}</h2><button class="btn btn-brand btn-sm" data-new>${icon('plus', 16)} ${t('New Award')}</button></div>
    <p class="field-hint" style="margin:-8px 0 16px">${t('Create events people can join from Friends → Awards. Everyone who meets the rule gets the prize, or is entered into a random draw.')}</p>
    ${r.awards.map((a) => `<button class="tk-row" data-open="${a.id}"><span class="tk-ic ${a.image ? 'aw-thumb' : ''}">${a.image ? `<img src="${esc(a.image)}" alt="">` : icon('gift', 18)}</span>
      <span class="tk-main"><b data-nt>${esc(a.title)}</b><small><span data-nt>${esc(a.prize)}</span> · ${a.mode === 'lottery' ? t('Random draw') : t('Everyone who qualifies')} · ${t('{n} joined', { n: a.entrants })} · ${t('{n} winners', { n: a.winners })}</small></span>${phasePill(a.phase)}</button>`).join('') || `<div class="empty-note">${icon('gift', 40)}<p>${t('No awards yet.')}</p></div>`}`;
  page.onclick = (e) => {
    if (e.target.closest('[data-new]')) { state.open = 'new'; return L.render(); }
    const o = e.target.closest('[data-open]');
    if (o) { state.open = o.dataset.open; L.render(); }
  };
}

function editor(page, L, state, a) {
  const now = Date.now();
  const x = a || { mode: 'lottery', winnersCount: 1, rule: { type: 'friend_days', goal: 3, streak: false }, startsAt: now, endsAt: now + 7 * 86400e3, drawAt: now + 7 * 86400e3, finePrint: t(DEFAULT_FINE_PRINT) };
  page.innerHTML = `<button class="btn-link tk-back" data-back>${icon('arrowOut', 16)} ${a ? t('Back to award') : t('All awards')}</button>
    <h2>${a ? t('Edit Award') : t('New Award')}</h2>
    <form class="aw-form">
      <label class="field-label">${t('Title')}</label><input class="input" name="title" maxlength="80" value="${esc(x.title || '')}" placeholder="${t('e.g. October Friends Event')}">
      <label class="field-label">${t('Prize')}</label><input class="input" name="prize" maxlength="120" value="${esc(x.prize || '')}" placeholder="${t('e.g. 1000 VP (Türkiye region)')}">
      <label class="field-label">${t('Description')}</label><textarea class="input" name="description" rows="3" maxlength="1000">${esc(x.description || '')}</textarea>
      <label class="field-label">${t('Photo')}</label>
      <div class="aw-photo" data-photo>${x.image ? `<img src="${esc(x.image)}" alt="">` : `<span>${icon('image', 28)}<small>${t('Add a photo of the prize (optional)')}</small></span>`}</div>
      <div class="aw-photo-actions"><button type="button" class="btn btn-grey btn-sm" data-photo-pick>${icon('image', 16)} ${x.image ? t('Change Photo') : t('Upload Photo')}</button>${x.image ? `<button type="button" class="btn-link" data-photo-remove>${t('Remove')}</button>` : ''}</div>
      <label class="field-label">${t('Who gets the prize?')}</label>
      <label class="radio-card slim"><input type="radio" name="mode" value="everyone" ${x.mode === 'everyone' ? 'checked' : ''}><div><b>${t('Everyone who qualifies')}</b><small>${t('Everyone who meets the rule gets the prize, as soon as they meet it.')}</small></div><span class="radio"></span></label>
      <label class="radio-card slim"><input type="radio" name="mode" value="lottery" ${x.mode === 'lottery' ? 'checked' : ''}><div><b>${t('Random draw')}</b><small>${t('Everyone who meets the rule gets a chance. Winners are picked at random at the draw time.')}</small></div><span class="radio"></span></label>
      <div class="aw-lottery-only"><label class="field-label">${t('Number of winners')}</label><input class="input" type="number" name="winnersCount" min="1" max="1000" value="${x.winnersCount || 1}"></div>
      <label class="field-label">${t('Rule')}</label>
      <div class="aw-rule-row"><select class="input" name="ruleType">${RULE_TYPES.map(([k, l]) => `<option value="${k}" ${x.rule.type === k ? 'selected' : ''}>${t(l)}</option>`).join('')}</select>
        <span>N =</span><input class="input" type="number" name="goal" min="1" max="365" value="${x.rule.goal}"></div>
      <label class="check-row aw-streak"><input type="checkbox" name="streak" ${x.rule.streak ? 'checked' : ''}><span>${t('Days must be in a row (a streak)')}</span></label>
      <label class="check-row"><input type="checkbox" name="appOnly" ${x.appOnly ? 'checked' : ''}><span>${t('Only for people using the ReTidl PC app')}</span></label>
      <div class="aw-preview"></div>
      <div class="aw-times-grid">
        <div><label class="field-label">${t('Starts')}</label><input class="input" type="datetime-local" name="startsAt" value="${toLocal(x.startsAt)}"></div>
        <div><label class="field-label">${t('Ends')}</label><input class="input" type="datetime-local" name="endsAt" value="${toLocal(x.endsAt)}"></div>
        <div class="aw-lottery-only"><label class="field-label">${t('Draw time')}</label><input class="input" type="datetime-local" name="drawAt" value="${toLocal(x.drawAt || x.endsAt)}"></div>
      </div>
      <label class="field-label">${t('How to claim (shown only to winners)')}</label>
      <textarea class="input" name="claimInfo" rows="3" maxlength="2000" placeholder="${t('e.g. Send your Riot ID in a ticket (Settings → Reports & Tickets) and we will send the code within 48 hours.')}">${esc(x.claimInfo || '')}</textarea>
      <label class="field-label">${t('Fine print (shown to everyone)')}</label>
      <textarea class="input" name="finePrint" rows="2" maxlength="1000">${esc(x.finePrint || '')}</textarea>
      <div class="ss-save">${a?.published ? `<button type="button" class="btn btn-brand btn-sm" data-save>${t('Save Changes')}</button>` : `<button type="button" class="btn btn-grey btn-sm" data-save>${t('Save as Draft')}</button><button type="button" class="btn btn-brand btn-sm" data-save-publish>${t('Save & Publish')}</button>`}</div>
    </form>`;
  const f = page.querySelector('form');
  const sync = () => {
    const lottery = f.mode.value === 'lottery';
    page.querySelectorAll('.aw-lottery-only').forEach((el) => (el.hidden = !lottery));
    page.querySelector('.aw-streak').hidden = !['friend_days', 'active_days'].includes(f.ruleType.value);
    const rule = { type: f.ruleType.value, goal: +f.goal.value || 1, streak: f.streak.checked };
    page.querySelector('.aw-preview').innerHTML = `${icon('star', 14)} <b>${esc(ruleText(rule))}</b> — ${esc(modeText({ mode: f.mode.value, winnersCount: +f.winnersCount.value || 1 }))}`;
  };
  sync();
  page.oninput = page.onchange = sync;
  let image; // undefined = unchanged, null = removed, data: URL = new upload
  const setPhoto = (src) => {
    page.querySelector('[data-photo]').innerHTML = src ? `<img src="${esc(src)}" alt="">` : `<span>${icon('image', 28)}<small>${t('Add a photo of the prize (optional)')}</small></span>`;
    page.querySelector('[data-photo-remove]')?.remove();
    if (src) page.querySelector('.aw-photo-actions').insertAdjacentHTML('beforeend', `<button type="button" class="btn-link" data-photo-remove>${t('Remove')}</button>`);
  };
  const values = () => ({
    ...(image !== undefined ? { image } : {}),
    id: a?.id, title: f.title.value, prize: f.prize.value, description: f.description.value, mode: f.mode.value, winnersCount: +f.winnersCount.value,
    rule: { type: f.ruleType.value, goal: +f.goal.value, streak: f.streak.checked },
    appOnly: f.appOnly.checked,
    startsAt: fromLocal(f.startsAt.value), endsAt: fromLocal(f.endsAt.value), drawAt: fromLocal(f.drawAt.value), claimInfo: f.claimInfo.value, finePrint: f.finePrint.value,
  });
  page.onclick = async (e) => {
    if (e.target.closest('[data-back]')) { state.open = a ? a.id : null; return L.render(); }
    if (e.target.closest('[data-photo-pick], [data-photo]')) {
      const [file] = await pickFile('image/*', false, {});
      if (!file) return;
      try { image = (await readImage(file, 1280, { keepGifUnder: 2.5e6 })).url; setPhoto(image); } catch { toast(t('Could not read that image'), 'error'); }
      return;
    }
    if (e.target.closest('[data-photo-remove]')) { image = null; return setPhoto(null); }
    const pub = e.target.closest('[data-save-publish]');
    if (!pub && !e.target.closest('[data-save]')) return;
    const r = await req('awards:admin:save', values());
    if (r.error) return toast(r.error, 'error');
    if (pub) {
      const p = await req('awards:admin:publish', { id: r.award.id });
      if (p.error) return toast(p.error, 'error');
      toast(t('Award published'));
    } else toast(t('Saved'));
    state.open = r.award.id;
    L.render();
  };
}

async function detail(page, L, state, id) {
  const r = await req('awards:admin:get', { id });
  if (r.error) { state.open = null; toast(r.error, 'error'); return L.render(); }
  const a = r.award;
  const refresh = () => detail(page, L, state, id);
  const act = async (ev, data, ok) => {
    const x = await req(ev, { id, ...data });
    if (x.error) { toast(x.error, 'error'); return null; }
    if (ok) toast(t(ok));
    refresh();
    return x;
  };
  const sendMessage = (userId, name) => modal({
    title: userId ? t('Message {name}', { name }) : t('Message all winners'),
    desc: t('The winner sees this in a pop-up and on the award card. Use it to send the code or the next steps.'),
    submit: 'Send',
    body: `<textarea class="input" name="text" rows="4" maxlength="2000" required></textarea>`,
    onSubmit: async (f) => { const x = await req('awards:admin:message', { id, userId, text: f.text.value }); if (x.error) return x; toast(t('Message sent')); refresh(); },
  });
  page.innerHTML = `<button class="btn-link tk-back" data-back>${icon('arrowOut', 16)} ${t('All awards')}</button>
    ${a.image ? `<img class="aw-cover admin" src="${esc(a.image)}" alt="">` : ''}
    <div class="tk-head"><h2 data-nt>${esc(a.title)}</h2>${phasePill(a.phase)}</div>
    <div class="tk-meta"><span data-nt>${esc(a.prize)}</span> · ${esc(ruleText(a.rule))} · ${esc(modeText(a))}${a.appOnly ? ' · ' + t('PC app only') : ''}</div>
    <div class="adm-actions">
      <button class="btn btn-grey btn-sm" data-edit>${icon('edit', 16)} ${t('Edit')}</button>
      ${!a.published ? `<button class="btn btn-brand btn-sm" data-publish>${t('Publish')}</button><button class="btn btn-brand btn-sm" data-start>${t('Start Now')}</button>` : `<button class="btn btn-grey btn-sm" data-unpublish>${t('Unpublish')}</button>`}
      ${a.published && a.phase === 'upcoming' ? `<button class="btn btn-brand btn-sm" data-start>${t('Start Now')}</button>` : ''}
      ${a.published && a.phase === 'active' ? `<button class="btn btn-grey btn-sm" data-end>${t('End Now')}</button>` : ''}
      ${a.mode === 'lottery' && a.published ? `<button class="btn btn-green btn-sm" data-draw>${icon('star', 16)} ${a.drawnAt ? t('Draw Again') : t('Draw Winners Now')}</button>` : ''}
      <button class="btn btn-red-outline btn-sm" data-delete>${icon('trash', 16)} ${t('Delete')}</button>
    </div>
    <div class="adm-grid">
      <div><small>${t('Starts')}</small><span>${when(a.startsAt)}</span></div>
      <div><small>${t('Ends')}</small><span>${when(a.endsAt)}</span></div>
      ${a.mode === 'lottery' ? `<div><small>${t('Draw time')}</small><span>${a.drawInfo ? t('Drawn {date}', { date: when(a.drawInfo.at) }) : when(a.drawAt)}</span></div>` : ''}
      <div><small>${t('Participants')}</small><span>${a.entrants.length}</span></div>
      <div><small>${t('Qualified')}</small><span>${a.qualified}</span></div>
      <div><small>${t('Winners')}</small><span>${a.winners.length}${a.mode === 'lottery' ? ' / ' + a.winnersCount : ''}</span></div>
      <div class="wide"><small>${t('How to claim (shown only to winners)')}</small><span data-nt>${esc(a.claimInfo || '—')}</span></div>
    </div>
    <div class="tk-head"><h3>${t('Winners')}</h3>${a.winners.length ? `<button class="btn btn-grey btn-sm" data-msgall>${icon('mail', 16)} ${t('Message all winners')}</button>` : ''}</div>
    ${a.winners.map((w) => `<div class="adm-author"><div class="adm-row">${avatar(w.user, 32)}<span class="adm-main"><b data-nt>${esc(w.user.displayName || w.user.username)}</b><small><span data-nt>${esc(w.user.username)}</span> · ${t({ rule: 'Met the rule', draw: 'Random draw', redraw: 'Re-drawn' }[w.how] || w.how)} · ${when(w.at)} · ${w.claimedAt ? t('Claimed') : t('Not claimed yet')}</small>${w.note ? `<small class="aw-sent" data-nt>${icon('mail', 12)} ${esc(w.note)}</small>` : ''}</span></div>
      <div class="adm-actions"><button class="btn btn-grey btn-sm" data-msg="${w.user.id}" data-name="${esc(w.user.displayName || w.user.username)}">${icon('mail', 16)} ${t('Message')}</button>${a.mode === 'lottery' ? `<button class="btn btn-grey btn-sm" data-redraw="${w.user.id}">${icon('swap', 16)} ${t('Re-draw')}</button>` : ''}</div></div>`).join('') || `<div class="field-hint">${t('No winners yet.')}</div>`}
    <h3>${t('People who joined')} — ${a.entrants.length}</h3>
    ${a.entrants.sort((x, y) => y.progress.value / y.progress.goal - x.progress.value / x.progress.goal).map((en) => `<div class="adm-row aw-entrant">${avatar(en.user, 28)}<span class="adm-main"><b data-nt>${esc(en.user.displayName || en.user.username)}</b><small>${t('Joined {date}', { date: when(en.joinedAt) })}</small></span>
      <span class="aw-mini"><span class="aw-bar"><i style="width:${Math.round((en.progress.value / en.progress.goal) * 100)}%"></i></span>${en.progress.value}/${en.progress.goal}${en.progress.done ? icon('check', 14) : ''}${en.winner ? icon('gift', 14) : ''}</span></div>`).join('') || `<div class="field-hint">${t('Nobody has joined yet.')}</div>`}`;
  page.onclick = async (e) => {
    if (e.target.closest('[data-back]')) { state.open = null; return L.render(); }
    if (e.target.closest('[data-edit]')) return editor(page, L, state, a);
    if (e.target.closest('[data-publish]')) return act('awards:admin:publish', {}, 'Award published');
    if (e.target.closest('[data-start]')) return act('awards:admin:publish', { now: true }, 'Award started');
    if (e.target.closest('[data-unpublish]')) return act('awards:admin:publish', { published: false }, 'Award hidden');
    if (e.target.closest('[data-end]')) return act('awards:admin:end', {}, 'Award ended');
    if (e.target.closest('[data-draw]')) {
      if (!(await confirmModal({ title: t('Draw Winners Now'), body: t('Pick winners at random now from everyone who qualifies? They will be told right away.'), submit: 'Draw' }))) return;
      const x = await act('awards:admin:draw', {});
      if (x) toast(t('{n} winner(s) drawn', { n: x.picked }));
      return;
    }
    if (e.target.closest('[data-delete]')) {
      if (!(await confirmModal({ title: t('Delete Award'), body: t('Delete this award for everyone? This cannot be undone.'), submit: 'Delete', danger: true }))) return;
      const x = await req('awards:admin:delete', { id });
      if (x.error) return toast(x.error, 'error');
      state.open = null;
      return L.render();
    }
    if (e.target.closest('[data-msgall]')) return sendMessage(null);
    const m = e.target.closest('[data-msg]');
    if (m) return sendMessage(m.dataset.msg, m.dataset.name);
    const rd = e.target.closest('[data-redraw]');
    if (rd) {
      if (!(await confirmModal({ title: t('Re-draw'), body: t('Remove this winner and pick someone else at random? Use this if a winner does not claim their prize.'), submit: 'Re-draw', danger: true }))) return;
      act('awards:admin:redraw', { userId: rd.dataset.redraw }, 'New winner drawn');
    }
  };
}
