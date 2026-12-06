// Competitions: Home → Competitions. Art contests run by ReTidl staff (server/contests.js): see the prizes for
// 1st / 2nd / 3rd and the judges, send a photo of your work, and (when the contest is public) see everyone's.
// Judges and staff pick the places and announce the winners here; staff also create and edit contests here.
import { emo, plainEmoji } from './markdown.js';
import { S } from './state.js';
import { req } from './net.js';
import { esc, avatar, toast, pickFile, readImage } from './util.js';
import { icon } from './icons.js';
import { modal, confirmModal } from './ui.js';
import { t, LOCALE } from './i18n.js';

const when = (ts) => new Date(+ts).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' });
const PHASE = { draft: 'Draft', upcoming: 'Upcoming', active: 'Open', judging: 'Judging', ended: 'Ended' };
const MEDAL = ['🥇', '🥈', '🥉'];
const PLACE = ['1st place', '2nd place', '3rd place'];
const toLocal = (ts) => (ts ? new Date(ts - new Date(ts).getTimezoneOffset() * 60e3).toISOString().slice(0, 16) : '');
const fromLocal = (v) => (v ? new Date(v).getTime() : null);
const name = (u) => u?.displayName || u?.username || '?';

let current = null; // the page being shown (re-drawn when something changes)
let list = [];
let manager = false;

/** the server said something changed */
export function refreshContests() {
  if (current?.isConnected) load(current);
}

async function load(section) {
  const r = await req('contests:list');
  if (r.error) return toast(t(r.error), 'error');
  list = r.contests;
  manager = r.manager;
  if (section.isConnected) draw(section);
}

const phasePill = (p) => `<span class="aw-phase p-${p === 'active' ? 'active' : p === 'judging' ? 'drawing' : p}">${p === 'active' ? '<i></i>' : ''}${t(PHASE[p] || p)}</span>`;

// the name a downloaded entry gets: "artist - title.png"
const fileName = (e) => `${[name(e.user), e.title].filter(Boolean).join(' - ').replace(/[\\/:*?"<>|]+/g, '').slice(0, 80) || 'entry'}.${(/\.(png|jpe?g|gif|webp)(?:$|\?)/i.exec(e.image || '') || [, 'png'])[1]}`;

function entryHTML(c, e) {
  const judging = c.canJudge && !c.announcedAt;
  return `<figure class="ct-entry ${e.place ? 'placed p' + e.place : ''} ${e.mine ? 'mine' : ''}">
    <button type="button" class="ct-img" data-view="${esc(e.image)}"><img src="${esc(e.image)}" alt="" loading="lazy">${e.place ? `<span class="ct-medal">${MEDAL[e.place - 1]}</span>` : ''}</button>
    <a class="ct-dl" href="${esc(e.image)}" download="${esc(fileName(e))}" data-tip="${esc(t('Download'))}" aria-label="${esc(t('Download'))}">${icon('download', 16)}</a>
    <figcaption>
      ${e.title ? `<b data-nt>${esc(e.title)}</b>` : ''}
      <span class="ct-by" data-user="${esc(e.user?.id || '')}">${avatar(e.user, 20)}<span data-nt>${esc(name(e.user))}</span>${e.mine ? `<em>${t('You')}</em>` : ''}</span>
      ${judging ? `<span class="ct-places">${[1, 2, 3].map((p) => `<button type="button" class="${e.place === p ? 'on' : ''}" data-place="${p}" data-entry="${e.id}" data-c="${c.id}" data-tip="${esc(t(PLACE[p - 1]))}">${MEDAL[p - 1]}</button>`).join('')}</span>` : ''}
      ${(e.mine && c.phase === 'active') || c.manager ? `<button type="button" class="btn-link ct-rm" data-rm="${e.id}" data-c="${c.id}" data-own="${e.mine ? 1 : ''}">${t(e.mine ? 'Remove my entry' : 'Remove')}</button>` : ''}
    </figcaption>
  </figure>`;
}

function cardHTML(c) {
  const canEnter = c.phase === 'active' && !c.canJudge && c.mine < c.perUser;
  const winners = c.announcedAt ? c.entries.filter((e) => e.place).sort((a, b) => a.place - b.place) : [];
  const others = c.entries.filter((e) => !winners.includes(e));
  const hidden = !c.publicEntries && !c.canJudge;
  return `<article class="aw-card ct-card ${c.phase} ${c.image ? 'has-cover' : ''}" data-id="${c.id}">
    ${c.image ? `<img class="aw-cover" src="${esc(c.image)}" alt="" loading="lazy" data-view="${esc(c.image)}">` : ''}
    <div class="aw-head"><span class="aw-ic">${icon('star', 22)}</span><div class="aw-titles"><h3 data-nt>${esc(c.title)}</h3><div class="aw-prize">${t('{n} entries', { n: c.entryCount })}</div></div>${phasePill(c.phase)}</div>
    ${c.manager ? `<div class="adm-actions ct-admin">
      <button class="btn btn-grey btn-sm" data-edit="${c.id}">${icon('edit', 16)} ${t('Edit')}</button>
      ${c.phase === 'draft' ? `<button class="btn btn-brand btn-sm" data-publish="${c.id}">${t('Publish')}</button>` : `<button class="btn btn-grey btn-sm" data-unpublish="${c.id}">${t('Unpublish')}</button>`}
      ${c.phase === 'active' ? `<button class="btn btn-grey btn-sm" data-end="${c.id}">${t('End Now')}</button>` : ''}
      <button class="btn btn-red-outline btn-sm" data-delete="${c.id}">${icon('trash', 16)} ${t('Delete')}</button></div>` : ''}
    ${c.description ? `<p class="aw-desc" data-nt>${emo(esc(c.description))}</p>` : ''}
    <div class="ct-prizes">${c.prizes.map((p, i) => (p ? `<div class="ct-prize p${i + 1}"><span>${MEDAL[i]}</span><div><small>${t(PLACE[i])}</small><b data-nt>${esc(p)}</b></div></div>` : '')).join('')}</div>
    ${c.judges.length ? `<div class="ct-judges"><small>${t('Judges')}</small><div>${c.judges.map((j) => `<span class="ct-judge" data-user="${esc(j.id)}">${avatar(j, 24)}<span data-nt>${esc(name(j))}</span></span>`).join('')}</div></div>` : ''}
    <div class="aw-times">
      <span>${icon('clock', 14)} ${c.phase === 'upcoming' ? t('Starts {date}', { date: when(c.startsAt) }) : t('Started {date}', { date: when(c.startsAt) })}</span>
      <span>${t('Entries close {date}', { date: when(c.endsAt) })}</span>
      <span>${icon(c.publicEntries ? 'eye' : 'lock', 14)} ${t(c.publicEntries ? 'Everyone can see the entries' : 'Only the judges see the entries')}</span>
    </div>
    <div class="aw-status">
      ${canEnter ? `<button class="btn btn-brand" data-enter="${c.id}">${icon('upload', 18)} ${t('Submit Your Work')}</button>${c.perUser > 1 ? `<span class="aw-note-line">${t('{n} of {max} entries sent', { n: c.mine, max: c.perUser })}</span>` : ''}` : ''}
      ${c.phase === 'active' && c.canJudge ? `<div class="aw-note-line">${icon('shield', 16)} ${t(c.isJudge ? 'You are a judge of this competition.' : 'Staff who run competitions cannot enter them.')}</div>` : ''}
      ${c.phase === 'active' && !c.canJudge && c.mine >= c.perUser ? `<div class="aw-note-line good">${icon('check', 16)} ${t('Your entry is in! Good luck.')}</div>` : ''}
      ${c.phase === 'upcoming' ? `<div class="aw-note-line">${icon('clock', 16)} ${t('Entries open {date}.', { date: when(c.startsAt) })}</div>` : ''}
      ${c.phase === 'judging' ? `<div class="aw-note-line">${icon('star', 16)} ${t('Entries are closed. The judges are picking the winners.')}</div>` : ''}
      ${c.phase === 'judging' && c.canJudge ? `<button class="btn btn-green btn-sm" data-announce="${c.id}">${icon('megaphone', 16)} ${t('Announce Winners')}</button>` : ''}
      ${c.canJudge && !c.announcedAt && c.entries.length ? `<div class="field-hint">${t('Judges: pick 1st, 2nd and 3rd with the medals under the entries. Nobody else sees the picks until the winners are announced.')}</div>` : ''}
    </div>
    ${winners.length ? `<h4 class="ct-h">${t('Winners')}</h4><div class="ct-grid winners">${winners.map((e) => entryHTML(c, e)).join('')}</div>` : ''}
    ${others.length ? `<h4 class="ct-h">${hidden ? t('Your entries') : t('Entries')} — ${others.length}</h4><div class="ct-grid">${others.map((e) => entryHTML(c, e)).join('')}</div>`
      : hidden && c.entryCount && !c.mine ? `<div class="field-hint">${t('Only the judges can see the entries of this competition.')}</div>` : ''}
    ${c.rules ? `<div class="ct-rules"><h4>${icon('book', 16)} ${t('Rules')}</h4><div data-nt>${emo(esc(c.rules))}</div></div>` : ''}
  </article>`;
}

function draw(section) {
  const top = section.scrollTop;
  requestAnimationFrame(() => { if (section.isConnected && top) section.scrollTop = top; }); // (stay where you were)
  section._top = top;
  const live = list.filter((c) => ['draft', 'upcoming', 'active', 'judging'].includes(c.phase));
  const past = list.filter((c) => c.phase === 'ended');
  section.innerHTML = `<div class="aw-wrap">
    <div class="aw-hero">${icon('star', 28)}<div><h2>${t('Competitions')}</h2><p>${t('Art competitions on ReTidl: send your work, see the prizes and the judges, and win.')}</p></div>
      ${manager ? `<button class="btn btn-brand btn-sm ct-new" data-new>${icon('plus', 16)} ${t('New Competition')}</button>` : ''}</div>
    ${live.length ? live.map(cardHTML).join('') : `<div class="empty-note">${icon('star', 40)}<p>${t('No competitions are running right now. Check back soon!')}</p></div>`}
    ${past.length ? `<h3 class="aw-past-h">${t('Past competitions')}</h3>${past.map(cardHTML).join('')}` : ''}
  </div>`;
}

export async function renderContestsTab(section) {
  current = section;
  if (list.length) draw(section);
  else section.innerHTML = `<div class="aw-wrap"><div class="field-hint">${t('Loading…')}</div></div>`;
  load(section);
  section.onclick = async (e) => {
    const view = e.target.closest('[data-view]');
    if (view) return import('./profile.js').then((m) => m.showImage(view.dataset.view));
    const who = e.target.closest('[data-user]');
    if (who?.dataset.user) return import('./profile.js').then((m) => m.showProfile(who.dataset.user, who));
    const act = async (ev, data, ok) => {
      const r = await req(ev, data);
      if (r?.error) { toast(t(r.error), 'error'); return null; }
      if (ok) toast(t(ok));
      load(section);
      return r;
    };
    const b = (k) => e.target.closest(`[data-${k}]`)?.dataset[k];
    if (e.target.closest('[data-new]')) return editor(section, null);
    if (b('edit')) return editor(section, list.find((c) => c.id === b('edit')));
    if (b('publish')) return act('contests:publish', { id: b('publish') }, 'Competition published');
    if (b('unpublish')) return act('contests:publish', { id: b('unpublish'), published: false }, 'Competition hidden');
    if (b('end')) {
      if (!(await confirmModal({ title: t('End Now'), body: t('Close entries now? The judges can then pick the winners.'), submit: 'End Now' }))) return;
      return act('contests:end', { id: b('end') });
    }
    if (b('delete')) {
      if (!(await confirmModal({ title: t('Delete Competition'), body: t('Delete this competition and every entry in it? This cannot be undone.'), submit: 'Delete', danger: true }))) return;
      return act('contests:delete', { id: b('delete') }, 'Competition deleted');
    }
    if (b('enter')) return enterModal(section, list.find((c) => c.id === b('enter')));
    const place = e.target.closest('[data-place]');
    if (place) {
      const on = place.classList.contains('on');
      return act('contests:place', { id: place.dataset.c, entryId: place.dataset.entry, place: on ? 0 : +place.dataset.place });
    }
    if (b('announce')) {
      const c = list.find((x) => x.id === b('announce'));
      const picked = c.entries.filter((x) => x.place).sort((x, y) => x.place - y.place);
      if (!picked.length) return toast(t('Pick the 1st place first.'), 'error');
      if (!(await confirmModal({ title: t('Announce Winners'), body: `${t('Announce these winners to everyone? They will be told right away and this cannot be changed.')}<br><br>${picked.map((x) => `${MEDAL[x.place - 1]} <b>${esc(name(x.user))}</b>`).join('<br>')}`, submit: 'Announce' }))) return;
      return act('contests:announce', { id: c.id }, 'Winners announced');
    }
    const rm = e.target.closest('[data-rm]');
    if (rm) {
      const own = !!rm.dataset.own;
      if (!(await confirmModal({ title: t(own ? 'Remove my entry' : 'Remove'), body: t(own ? 'Remove your entry from this competition?' : 'Remove this entry from the competition? The photo is deleted.'), submit: 'Remove', danger: true }))) return;
      return act(own ? 'contests:withdraw' : 'contests:remove-entry', { id: rm.dataset.c, entryId: rm.dataset.rm }, 'Entry removed');
    }
  };
}

/** sending your work: a photo and an optional name */
function enterModal(section, c) {
  let image = null;
  modal({
    title: 'Submit Your Work', submit: 'Submit',
    body: `<div class="ct-upload" data-pick><span>${icon('image', 30)}<small>${t('Choose a photo of your work')}</small></span></div>
      <label class="field-label">${t('Name of your work (optional)')}</label><input class="input" name="title" maxlength="80">
      <p class="field-hint">${t('Only send work you made yourself. Entries that break the rules or the Terms of Service are removed.')}</p>`,
    onOpen: (f) => f.querySelector('[data-pick]').addEventListener('click', async () => {
      const [file] = await pickFile('image/*', false, {});
      if (!file) return;
      try { image = (await readImage(file, 2048, { keepGifUnder: 4e6, quality: 0.92 })).url; } catch { return toast(t('Could not read that image'), 'error'); }
      f.querySelector('[data-pick]').innerHTML = `<img src="${esc(image)}" alt="">`;
    }),
    onSubmit: async (f) => {
      if (!image) return { error: t('Choose a photo of your work.') };
      const r = await req('contests:enter', { id: c.id, image, title: f.title.value });
      if (r.error) return { error: t(r.error) };
      toast(t('Your entry is in! Good luck.'));
      load(section);
    },
  });
}

/** creating or editing a competition (staff) */
function editor(section, c) {
  const now = Date.now();
  const x = c || { prizes: ['', '', ''], judges: [], startsAt: now, endsAt: now + 7 * 86400e3, publicEntries: true, perUser: 1, rules: '' };
  let image; // undefined = unchanged, null = removed, data: URL = new
  modal({
    title: c ? 'Edit Competition' : 'New Competition', cls: 'ct-editor',
    submit: c ? 'Save Changes' : 'Save & Publish',
    body: `<label class="field-label">${t('Title')}</label><input class="input" name="title" maxlength="80" value="${esc(x.title || '')}" placeholder="${t('e.g. October Drawing Competition')}">
      <label class="field-label">${t('Description')}</label><textarea class="input" name="description" rows="3" maxlength="1500" data-custom-emoji placeholder="${t('The theme, what to send, how it is judged…')}">${esc(plainEmoji(x.description || ''))}</textarea>
      <label class="field-label">${t('Cover photo (optional)')}</label>
      <div class="ct-upload small" data-cover>${x.image ? `<img src="${esc(x.image)}" alt="">` : `<span>${icon('image', 24)}</span>`}</div>
      ${x.image ? `<button type="button" class="btn-link" data-cover-rm>${t('Remove')}</button>` : ''}
      <label class="field-label">${t('Prizes')}</label>
      ${[0, 1, 2].map((i) => `<div class="ct-prize-in"><span>${MEDAL[i]}</span><input class="input" name="prize${i}" maxlength="120" value="${esc(x.prizes[i] || '')}" placeholder="${esc(t(i ? 'Optional' : 'e.g. 1 month of Tide Pro'))}"></div>`).join('')}
      <label class="field-label">${t('Judges')}</label><input class="input" name="judges" value="${esc(x.judges.map((j) => j.username).join(', '))}" placeholder="${t('Usernames, separated by commas')}">
      <p class="field-hint">${t('Judges see every entry and pick the winners. They cannot enter.')}</p>
      <div class="aw-times-grid">
        <div><label class="field-label">${t('Starts')}</label><input class="input" type="datetime-local" name="startsAt" value="${toLocal(x.startsAt)}"></div>
        <div><label class="field-label">${t('Entries close')}</label><input class="input" type="datetime-local" name="endsAt" value="${toLocal(x.endsAt)}"></div>
        <div><label class="field-label">${t('Entries per person')}</label><input class="input" type="number" name="perUser" min="1" max="5" value="${x.perUser || 1}"></div>
      </div>
      <label class="check-row"><input type="checkbox" name="publicEntries" ${x.publicEntries ? 'checked' : ''}><span>${t('Everyone can see all the entries (otherwise only the judges; the winners are shown when announced)')}</span></label>
      <label class="field-label">${t('Rules (shown to everyone)')}</label><textarea class="input" name="rules" rows="10" maxlength="5000" data-custom-emoji placeholder="${t('One rule per line, e.g. Only your own work. No AI art. One entry per person.')}">${esc(plainEmoji(x.rules || ''))}</textarea>`,
    onOpen: (f) => f.addEventListener('click', async (e) => {
      if (e.target.closest('[data-cover-rm]')) { image = null; f.querySelector('[data-cover]').innerHTML = `<span>${icon('image', 24)}</span>`; e.target.remove(); return; }
      if (!e.target.closest('[data-cover]')) return;
      const [file] = await pickFile('image/*', false, {});
      if (!file) return;
      try { image = (await readImage(file, 1600, { keepGifUnder: 3e6 })).url; } catch { return toast(t('Could not read that image'), 'error'); }
      f.querySelector('[data-cover]').innerHTML = `<img src="${esc(image)}" alt="">`;
    }),
    onSubmit: async (f) => {
      const r = await req('contests:save', {
        id: c?.id, title: f.title.value, description: f.description.value, ...(image !== undefined ? { image } : {}),
        prizes: [f.prize0.value, f.prize1.value, f.prize2.value],
        judges: f.judges.value.split(/[,\s]+/).filter(Boolean),
        startsAt: fromLocal(f.startsAt.value), endsAt: fromLocal(f.endsAt.value), perUser: +f.perUser.value,
        publicEntries: f.publicEntries.checked, rules: f.rules.value,
        ...(c ? {} : { publish: true }),
      });
      if (r.error) return { error: t(r.error) };
      toast(t(c ? 'Saved' : 'Competition published'));
      load(section);
    },
  });
}
