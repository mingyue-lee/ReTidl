// Home → Announcements (news from the ReTidl team) and the Admin Panel pages for announcements
// and ambassador codes.
import { waitForTour } from './tourgate.js';
import { S, staffCan } from './state.js';
import { req } from './net.js';
import { esc, toast, lsGet, lsSet, pickFile, readImage, copy, avatar } from './util.js';
import { icon } from './icons.js';
import { modal, confirmModal } from './ui.js';
import { md, plainEmoji } from './markdown.js';
import { t, LOCALE } from './i18n.js';

const when = (ts) => new Date(+ts).toLocaleDateString(LOCALE, { dateStyle: 'long' });
const seenKey = () => 'accord.annSeen.' + S.me?.id;
/** 1 when there is an announcement newer than the last one you opened. */
export const unreadAnnouncements = () => (S.latestAnnouncement && S.latestAnnouncement > Math.max(lsGet(seenKey(), 0) || 0, S.me?.annSeen || 0) ? 1 : 0);

function markSeen(at) {
  if (!at) return;
  lsSet(seenKey(), Math.max(at, lsGet(seenKey(), 0) || 0));
  req('announcements:seen', { at });
}

const cardHTML = (a) => `${a.image ? `<img class="ann-img" src="${esc(a.image)}" alt="" loading="lazy">` : ''}
  <div class="ann-body">
    <div class="ann-meta">${a.pinned ? `<span class="ann-pin">${icon('star', 12)} ${t('Pinned')}</span>` : ''}<span>${icon('shield', 12)} ${t('ReTidl Team')}</span><span>${when(a.at)}</span></div>
    <h3 data-nt>${esc(a.title)}</h3>
    ${a.body ? `<div class="ann-text" data-nt>${md(a.body)}</div>` : ''}
  </div>`;

/** After logging in: shows announcements you haven't seen as pop-ups, one at a time, oldest first. */
export async function announcementsPopup(tries = 0) {
  if (!S.me || waitForTour('announcements', () => announcementsPopup())) return; // (after the welcome tour)
  // wait until other pop-ups (notices) are closed
  if (document.querySelector('.modal-layer')) return tries < 40 && setTimeout(() => announcementsPopup(tries + 1), 1500);
  const r = await req('announcements:unseen', { since: lsGet(seenKey(), 0) || 0 });
  const list = r.announcements || [];
  if (!list.length || document.querySelector('.modal-layer')) return;
  const show = (i) => {
    const a = list[i];
    markSeen(a.at);
    import('./app.js').then((m) => m.renderSidebar?.());
    const last = i === list.length - 1;
    const m = modal({
      cls: 'ann-pop',
      title: '',
      body: `<div class="ann-pop-head">${icon('megaphone', 18)} ${t('Announcement')}${list.length > 1 ? ` <span class="ann-pop-count">${i + 1} / ${list.length}</span>` : ''}</div>
        <article class="ann-card">${cardHTML(a)}</article>`,
      submit: last ? 'Got it' : 'Next',
      cancel: last ? '' : 'Skip all',
      onSubmit: () => { if (!last) setTimeout(() => show(i + 1), 150); },
      onClose: () => {},
    });
    // closing with X / clicking outside / "Skip all": everything counts as seen
    const skip = () => markSeen(list[list.length - 1].at);
    m.el.querySelector('.modal-x').addEventListener('click', skip);
    m.el.querySelector('.backdrop').addEventListener('click', skip);
    m.el.querySelector('.cancel')?.addEventListener('click', skip);
  };
  show(0);
}

export async function renderAnnouncementsPage(section) {
  section.innerHTML = `<div class="ann-wrap"><div class="field-hint">${t('Loading…')}</div></div>`;
  const r = await req('announcements:list');
  if (!section.isConnected) return;
  const list = r.announcements || [];
  markSeen(Math.max(S.latestAnnouncement || 0, ...list.map((a) => a.at)));
  import('./app.js').then((m) => m.renderSidebar?.());
  section.innerHTML = `<div class="ann-wrap">
    <div class="aw-hero ann-hero">${icon('megaphone', 26)}<div><h2>${t('Announcements')}</h2><p>${t('News and updates from the ReTidl team.')}</p></div></div>
    ${list.map((a) => `<article class="ann-card ${a.pinned ? 'pinned' : ''}">${cardHTML(a)}</article>`).join('') || `<div class="empty-note">${icon('megaphone', 40)}<p>${t('No announcements yet.')}</p></div>`}
  </div>`;
}

// ---------------------------------------------------------------- Admin Panel → Announcements
export async function adminAnnouncementsPage(page) {
  const r = await req('announcements:list');
  page.innerHTML = `<div class="tk-head"><h2>${t('Announcements')}</h2><button class="btn btn-brand btn-sm" data-new>${icon('plus', 16)} ${t('New Announcement')}</button></div>
    <p class="field-hint" style="margin:-8px 0 16px">${t('Everyone sees these on the Announcements page, with a badge until they open it.')}</p>
    ${(r.announcements || []).map((a) => `<div class="tk-row" data-id="${a.id}"><span class="tk-ic">${a.image ? `<img src="${esc(a.image)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%">` : icon('megaphone', 18)}</span>
      <span class="tk-main"><b data-nt>${esc(a.title)}</b><small>${when(a.at)}${a.pinned ? ' · ' + t('Pinned') : ''}</small></span>
      <button class="btn btn-grey btn-sm" data-edit="${a.id}">${t('Edit')}</button><button class="btn btn-red-outline btn-sm" data-del="${a.id}">${t('Delete')}</button></div>`).join('') || `<div class="empty-note">${icon('megaphone', 40)}<p>${t('No announcements yet.')}</p></div>`}`;
  const edit = (a) => {
    let image;
    modal({
      title: a ? 'Edit Announcement' : 'New Announcement',
      submit: a ? 'Save' : 'Publish',
      body: `<label class="field-label">${t('Title')}</label><input class="input" name="title" maxlength="150" required value="${esc(a?.title || '')}">
        <label class="field-label">${t('Message')}</label><textarea class="input" name="body" rows="7" maxlength="5000" data-custom-emoji>${esc(plainEmoji(a?.body || ''))}</textarea>
        <div class="field-hint">${t('You can use **bold**, *italic* and links.')}</div>
        <label class="field-label">${t('Photo')}</label><div class="aw-photo" data-photo>${a?.image ? `<img src="${esc(a.image)}" alt="">` : `<span>${icon('image', 28)}<small>${t('Optional')}</small></span>`}</div>
        <label class="check-row"><input type="checkbox" name="pinned" ${a?.pinned ? 'checked' : ''}><span>${t('Pin to the top')}</span></label>`,
      onOpen: (f) => {
        f.querySelector('[data-photo]').onclick = async () => {
          const [file] = await pickFile('image/*', false, {});
          if (!file) return;
          try { image = (await readImage(file, 1280, { keepGifUnder: 2.5e6 })).url; f.querySelector('[data-photo]').innerHTML = `<img src="${image}" alt="">`; } catch {}
        };
      },
      onSubmit: async (f) => {
        const x = await req('announcements:save', { id: a?.id, title: f.title.value, body: f.body.value, pinned: f.pinned.checked, ...(image !== undefined ? { image } : {}) });
        if (x.error) return x;
        toast(t(a ? 'Saved' : 'Announcement published'));
        adminAnnouncementsPage(page);
      },
    });
  };
  page.onclick = async (e) => {
    if (e.target.closest('[data-new]')) return edit(null);
    const ed = e.target.closest('[data-edit]');
    if (ed) return edit(r.announcements.find((a) => a.id === ed.dataset.edit));
    const del = e.target.closest('[data-del]');
    if (del && (await confirmModal({ title: t('Delete Announcement'), body: t('Delete this announcement for everyone?'), submit: 'Delete', danger: true }))) {
      const x = await req('announcements:delete', { id: del.dataset.del });
      if (x.error) return toast(x.error, 'error');
      adminAnnouncementsPage(page);
    }
  };
}

// ---------------------------------------------------------------- Ambassador Codes (Admin Panel: all codes, Settings → Ambassador Panel: your own)
export async function adminCodesPage(page, mine = false) {
  const r = await req('codes:list', { mine });
  if (r.error) return (page.innerHTML = esc(r.error));
  const staffView = staffCan('ambassadors') && !mine;
  const row = (c) => `<div class="tk-row ${staffView ? 'code-row' : ''}" ${staffView ? `data-open-code="${esc(c.code)}"` : ''}><span class="tk-ic">${icon('id', 18)}</span>
      <span class="tk-main"><b class="code-chip" data-nt>${esc(c.code)}</b><small>${c.disabled ? `<span class="code-off">${t('Disabled')}</span> · ` : ''}<span data-nt>${esc(c.note || '')}</span>${c.note ? ' · ' : ''}${c.maxUses ? t('{used} of {max} used', { used: c.uses, max: c.maxUses }) : t('{used} used · unlimited', { used: c.uses })} · ${t('{n} accounts', { n: c.users })}</small></span>
      <button class="btn btn-grey btn-sm" data-copy="${esc(c.code)}">${icon('copy', 14)} ${t('Copy')}</button>
      <button class="btn btn-grey btn-sm" data-qr="${esc(c.code)}">${icon('qr', 14)} QR</button>
      <button class="btn btn-red-outline btn-sm" data-del="${esc(c.code)}">${t('Delete')}</button></div>`;
  // staff: every code, grouped under the elçi it belongs to (most accounts first), with totals and a search
  const groups = {};
  for (const c of r.codes) (groups[c.ownerId || '-'] ||= { name: c.ownerName || t('Nobody'), codes: [] }).codes.push(c);
  const ordered = Object.values(groups).map((g) => ({ ...g, users: g.codes.reduce((s, c) => s + c.users, 0) })).sort((a, b) => b.users - a.users);
  const totals = staffView ? `<div class="code-totals"><div><b>${r.codes.length}</b><small>${t('Codes')}</small></div><div><b>${ordered.length}</b><small>${t('Elçiler')}</small></div><div><b>${r.codes.reduce((s, c) => s + c.users, 0)}</b><small>${t('Accounts that joined with a code')}</small></div></div>
    <input class="input code-search" placeholder="${t('Search a code, note or elçi…')}">` : '';
  const list = staffView
    ? ordered.map((g) => `<div class="code-group"><h4>${esc(g.name)} <small>${t('{n} codes', { n: g.codes.length })} · ${t('{n} accounts', { n: g.users })}</small></h4>${g.codes.map(row).join('')}</div>`).join('')
    : r.codes.map(row).join('');
  page.innerHTML = `<div class="tk-head"><h2>${t(mine ? 'Ambassador Panel' : 'Ambassador Codes')}</h2><button class="btn btn-brand btn-sm" data-new>${icon('plus', 16)} ${t('New Code')}</button></div>
    <p class="field-hint" style="margin:-8px 0 16px">${mine
      ? t("Make a code and share it (or its QR) with your class. People can sign up with it instead of an email, and their badge will say they joined via your code.")
      : t('People can sign up with one of these codes instead of an email. They get the Ambassador badge. Use one code for everyone (unlimited) or separate codes per class to see where people come from.')}</p>
    ${totals}${list || `<div class="empty-note">${icon('id', 40)}<p>${t('No codes yet.')}</p></div>`}`;
  const search = page.querySelector('.code-search');
  if (search) search.oninput = () => {
    const q = search.value.trim().toLocaleLowerCase('tr');
    for (const g of page.querySelectorAll('.code-group')) {
      const name = g.querySelector('h4').textContent.toLocaleLowerCase('tr');
      let any = false;
      for (const x of g.querySelectorAll('.tk-row')) { const hit = !q || name.includes(q) || x.textContent.toLocaleLowerCase('tr').includes(q); x.hidden = !hit; any ||= hit; }
      g.hidden = !any;
    }
  };
  page.onclick = async (e) => {
    // staff: who signed up with this code
    const open = !e.target.closest('button') && e.target.closest('[data-open-code]');
    if (open) {
      const c = r.codes.find((x) => x.code === open.dataset.openCode);
      return modal({
        title: t('Code {code}', { code: c.code }), cancel: null, submit: 'Close',
        body: `<p class="field-hint">${t('Elçi')}: <b data-nt>${esc(c.ownerName || t('Nobody'))}</b>${c.note ? ` · <span data-nt>${esc(c.note)}</span>` : ''} · ${t('{n} accounts', { n: c.users })}</p>
          <div class="code-members">${(c.members || []).map((u) => `<div class="adm-row" data-user="${esc(u.id)}">${avatar(u, 28)}<span class="adm-main"><b data-nt>${esc(u.displayName || u.username)}</b><small><span data-nt>@${esc(u.username)}</span>${u.createdAt ? ' · ' + new Date(u.createdAt).toLocaleDateString(LOCALE) : ''}</small></span></div>`).join('') || `<div class="field-hint">${t('Nobody has signed up with this code yet.')}</div>`}</div>`,
        onOpen: (f) => f.addEventListener('click', (ev) => { const u = ev.target.closest('[data-user]'); if (u) import('./profile.js').then((m) => m.showProfile(u.dataset.user, u)); }),
      });
    }
    const cp = e.target.closest('[data-copy]');
    if (cp) return copy(cp.dataset.copy);
    const qr = e.target.closest('[data-qr]');
    if (qr) return import('./qr.js').then((m) => m.showInviteQR(`${location.origin}/?code=${qr.dataset.qr}`, t('Sign up with code {code}', { code: qr.dataset.qr })));
    const del = e.target.closest('[data-del]');
    if (del) {
      if (!(await confirmModal({ title: t('Delete Code'), body: t('Nobody will be able to sign up with {code} anymore. Existing accounts keep their badge.', { code: `<b>${esc(del.dataset.del)}</b>` }), submit: 'Delete', danger: true }))) return;
      const x = await req('codes:delete', { code: del.dataset.del });
      if (x.error) return toast(x.error, 'error');
      return adminCodesPage(page, mine);
    }
    if (e.target.closest('[data-new]')) {
      modal({
        title: 'New Ambassador Code',
        submit: 'Create',
        body: `<label class="field-label">${t('Code (leave empty for a random one)')}</label><input class="input" name="code" maxlength="24" placeholder="e.g. 10B-ELIF" style="text-transform:uppercase">
          <label class="field-label">${t('Note (who is it for?)')}</label><input class="input" name="note" maxlength="100" placeholder="${t('e.g. 10-B class, given to Elif')}">
          <label class="field-label">${t('Use limit (optional)')}</label><input class="input" type="number" name="maxUses" min="1" max="1000000" placeholder="${t('Unlimited')}">
          <div class="field-hint">${t('Leave empty so anyone with the code can sign up, as many people as you like.')}</div>
          ${staffView ? `<label class="field-label">${t('Ambassador (optional)')}</label><input class="input" name="owner" maxlength="40" placeholder="${t('Username')}">
          <div class="field-hint">${t('Give the code to an ambassador: people who sign up with it will show they joined via their code. Leave empty to keep it yourself.')}</div>` : ''}`,
        onSubmit: async (f) => {
          const x = await req('codes:create', { code: f.code.value, note: f.note.value, maxUses: f.maxUses.value ? +f.maxUses.value : 0, owner: f.owner?.value || '' });
          if (x.error) return x;
          toast(t('Code {code} created', { code: x.code.code }));
          adminCodesPage(page, mine);
        },
      });
    }
  };
}
