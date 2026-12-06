// Settings → Reports & Tickets: follow your reports and talk to the ReTidl team in tickets, with screenshots and videos.
// Those go up first (POST /api/tickets/upload, server/ticketfiles.js), and the ticket or reply carries their ids.
import { S, uname } from './state.js';
import { req } from './net.js';
import { esc, avatar, toast, lsGet, pickFile } from './util.js';
import { icon } from './icons.js';
import { modal } from './ui.js';
import { t, LOCALE } from './i18n.js';
import { reasonLabel } from './report.js';

export const SUPPORT_CATEGORIES = [
  ['account', 'Account help'],
  ['bug', 'Report a bug'],
  ['appeal', 'Appeal a moderation decision'],
  ['feedback', 'Feedback or idea'],
  ['ambassador', 'Ask to be an Ambassador'],
  ['other', 'Something else'],
];
const STATUS = { open: 'Open', resolved: 'Resolved', closed: 'Closed' };
const FIELD_LABEL = { profile: 'Profile', name: 'Display Name', avatar: 'Profile Picture', banner: 'Banner', bio: 'About Me' };
export const when = (ts) => new Date(+ts).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' });
export const statusPill = (s) => `<span class="tk-status s-${s}">${t(STATUS[s] || s)}</span>`;
// (a blue tick request is opened from ReTidl Studio, not picked here)
export const categoryLabel = (tk) => (tk.kind === 'report' ? reasonLabel(tk.category) : tk.category === 'verification' ? t('Blue tick request') : t(SUPPORT_CATEGORIES.find(([k]) => k === tk.category)?.[1] || 'Something else'));

export function targetText(x) {
  if (!x) return '';
  if (x.type === 'messages') return t(x.count === 1 ? '1 message by {names}' : '{n} messages by {names}', { n: x.count, names: x.users.join(', ') });
  if (x.type === 'user') return `@${x.username} · ${t(FIELD_LABEL[x.field] || 'Profile')}`;
  if (x.type === 'server') return `${t('Server')}: ${x.name}`;
  return '';
}

export function ticketTitle(tk) {
  if (tk.kind === 'support') return esc(tk.subject);
  if (tk.kind === 'clip') return `${t('Your clip was removed')}${tk.subject ? ` — <span data-nt>${esc(tk.subject)}</span>` : ''}`;
  const what = tk.targetType === 'messages' ? t('Messages') : tk.targetType === 'user' ? t('Profile') : tk.targetType === 'server' ? t('Server') : '';
  return `${t('Report: {what}', { what })} — ${esc(categoryLabel(tk))}`;
}

/** Snapshot of what was reported, as it was when the report was sent. */
export function targetHTML(x, live) {
  if (!x) return '';
  if (x.type === 'messages') {
    return `<div class="tk-target"><div class="tk-target-h">${icon('chat', 16)} ${x.serverName ? `<span data-nt>${esc(x.serverName)}</span> › #<span data-nt>${esc(x.channelName || '')}</span>` : t('Direct message')}</div>
      ${x.messages.map((m, i) => `<div class="tk-msg ${live && !live[i] ? 'gone' : ''}">${avatar(m.author, 28)}<div><div class="tk-msg-h"><b data-nt>${esc(m.author?.displayName || m.author?.username || '')}</b><small>${when(m.ts)}</small>${live && !live[i] ? `<span class="tk-gone">${t('deleted')}</span>` : ''}</div>
        ${m.content ? `<div class="tk-msg-text" data-nt>${esc(m.content)}</div>` : ''}
        ${(m.attachments || []).map((a) => `<img class="tk-img" src="${esc(a.url)}" alt="">`).join('')}${m.gif ? `<img class="tk-img" src="/gif?u=${encodeURIComponent(m.gif.url)}" alt="GIF">` : ''}</div></div>`).join('')}</div>`;
  }
  if (x.type === 'user') {
    const u = x.user;
    return `<div class="tk-target"><div class="tk-target-h">${icon('person', 16)} ${t(FIELD_LABEL[x.field] || 'Profile')}</div>
      <div class="tk-user">${avatar(u, 56)}<div><b data-nt>${esc(u.displayName || u.username)}</b><small data-nt>${esc(u.username)}</small>${u.about ? `<p data-nt>${esc(u.about)}</p>` : ''}</div></div>
      ${u.banner ? `<img class="tk-banner" src="${esc(u.banner)}" alt="">` : ''}</div>`;
  }
  if (x.type === 'clip') {
    return `<div class="tk-target"><div class="tk-target-h">${icon('clips', 16)} ${t('The clip')}</div>
      ${x.video ? `<video class="tk-clip" src="${esc(x.video)}" poster="${esc(x.thumb || '')}" controls playsinline muted></video>` : x.thumb ? `<img class="tk-clip" src="${esc(x.thumb)}" alt="">` : ''}
      ${x.caption ? `<p data-nt>${esc(x.caption)}</p>` : ''}</div>`;
  }
  if (x.type === 'server') {
    return `<div class="tk-target"><div class="tk-target-h">${icon('compass', 16)} ${t('Server')}</div>
      <div class="tk-user"><span class="report-srv big">${x.icon ? `<img src="${esc(x.icon)}">` : esc(x.name.slice(0, 2))}</span><div><b data-nt>${esc(x.name)}</b><small>${t('{n} Members', { n: x.memberCount })} · ${t('Owner')}: <span data-nt>${esc(x.owner?.username || '')}</span></small></div></div></div>`;
  }
  return '';
}

// (the sizes the server takes: server/ticketfiles.js)
const FILES_MAX = 4, IMAGE_MB = 15, VIDEO_MB = 95;
const filesHTML = (files = []) => (files.length ? `<div class="tk-files">${files.map((f) => (f.kind === 'video'
  ? `<video class="tk-file" src="${esc(f.url)}" controls playsinline preload="metadata"></video>`
  : `<a href="${esc(f.url)}" target="_blank" rel="noopener"><img class="tk-file" src="${esc(f.url)}" alt="" loading="lazy"></a>`)).join('')}</div>` : '');
const isVideo = (f) => f.type.startsWith('video/') || /\.(mp4|m4v|mov|webm)$/i.test(f.name);

function upload(file, onProgress) {
  return new Promise((resolve) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/api/tickets/upload');
    x.setRequestHeader('Authorization', 'Bearer ' + lsGet('accord.token', ''));
    x.setRequestHeader('Content-Type', 'application/octet-stream');
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    x.onload = () => { try { resolve(JSON.parse(x.responseText)); } catch { resolve({ error: 'Could not reach the server.' }); } };
    x.onerror = () => resolve({ error: 'Could not reach the server.' });
    x.send(file);
  });
}

const attachHTML = () => `<div class="tk-attach"><div class="tk-pending"></div><button type="button" class="btn btn-grey btn-sm" data-addfile>${icon('image', 16)} ${t('Add a screenshot or video')}</button><small class="tk-up" hidden></small></div>`;

/** Makes attachHTML work. send() puts the files up and gives their ids, or { error }; one that went up isn't sent twice. */
function bindAttach(box) {
  const items = [];
  const list = box.querySelector('.tk-pending'), add = box.querySelector('[data-addfile]'), note = box.querySelector('.tk-up');
  const draw = () => {
    list.innerHTML = items.map((x, i) => `<span class="tk-pick">${isVideo(x.file) ? `<video src="${x.url}" muted playsinline preload="metadata"></video>` : `<img src="${x.url}" alt="">`}<button type="button" data-rmfile="${i}" aria-label="${t('Remove')}">×</button></span>`).join('');
    add.hidden = items.length >= FILES_MAX;
  };
  box.addEventListener('click', async (e) => {
    const rm = e.target.closest('[data-rmfile]');
    if (rm) { URL.revokeObjectURL(items[+rm.dataset.rmfile].url); items.splice(+rm.dataset.rmfile, 1); return draw(); }
    if (!e.target.closest('[data-addfile]')) return;
    for (const file of await pickFile('image/*,video/*', true)) {
      if (items.length >= FILES_MAX) { toast(t('You can add up to {n} files.', { n: FILES_MAX }), 'error'); break; }
      if (isVideo(file) ? file.size > VIDEO_MB * 1048576 : file.size > IMAGE_MB * 1048576) { toast(t(isVideo(file) ? 'Videos can be up to 95 MB.' : 'Pictures can be up to 15 MB.'), 'error'); continue; }
      items.push({ file, url: URL.createObjectURL(file) });
    }
    draw();
  });
  return {
    count: () => items.length,
    async send() {
      for (const [i, x] of items.entries()) {
        if (x.id) continue;
        note.hidden = false;
        note.textContent = t('Uploading {a} / {b}', { a: i + 1, b: items.length });
        const r = await upload(x.file, (p) => { note.textContent = `${t('Uploading {a} / {b}', { a: i + 1, b: items.length })} · ${Math.round(p * 100)}%`; });
        if (r.error) { note.hidden = true; return { error: t(r.error) }; }
        x.id = r.id;
      }
      note.hidden = true;
      return items.map((x) => x.id);
    },
  };
}

/** Conversation between the reporter and staff. */
export function threadHTML(tk, { staffView = false } = {}) {
  return `<div class="tk-thread">${tk.messages.map((m) => {
    if (m.system) {
      const text = { open: 'Ticket reopened', resolved: 'Ticket marked as resolved', closed: 'Ticket closed', clip_restored: 'Your clip was looked at again and it is public again.' }[m.text] || m.text;
      return `<div class="tk-sys">${icon('history', 14)} ${t(text)} · ${when(m.at)}</div>`;
    }
    const guest = !m.staff && !m.authorId; // sent from the website support page
    const who = m.staff ? (staffView && m.author ? `${esc(uname(m.author))} · ${t('Staff')}` : t('ReTidl Staff')) : guest ? t(m.via === 'email' ? 'By email' : 'Website visitor') : m.authorId === S.me.id ? t('You') : esc(uname(m.author || {}));
    return `<div class="tk-post ${m.staff ? 'staff' : ''}">
      <div class="tk-post-h">${m.staff ? `<span class="tk-staff-ic">${icon('shield', 14)}</span>` : guest ? `<span class="tk-staff-ic">${icon('mail', 14)}</span>` : avatar(m.author || S.me, 20)}<b data-nt>${who}</b><small>${when(m.at)}</small></div>
      ${m.text ? `<div class="tk-post-text" data-nt>${esc(m.text)}</div>` : ''}${filesHTML(m.files)}</div>`;
  }).join('') || `<div class="field-hint">${t('No messages yet.')}</div>`}</div>`;
}

export function openNewTicket(onDone, preset = {}) {
  let attach;
  modal({
    title: 'Open a Ticket',
    desc: t('Tell the ReTidl team what you need help with. We usually reply within a few days.'),
    submit: 'Send',
    body: `<label class="field-label">${t('Category')}</label>
      <select class="input" name="category">${SUPPORT_CATEGORIES.map(([k, l]) => `<option value="${k}">${t(l)}</option>`).join('')}</select>
      <label class="field-label">${t('Subject')}</label>
      <input class="input" name="subject" maxlength="100" required>
      <label class="field-label">${t('Description')}</label>
      <textarea class="input" name="text" rows="6" maxlength="2000" required></textarea>
      ${attachHTML()}`,
    onOpen: (f) => {
      attach = bindAttach(f.querySelector('.tk-attach'));
      // (opened from somewhere with the ticket half written, e.g. Settings → Date of birth)
      if (preset.category) f.category.value = preset.category;
      if (preset.subject) f.subject.value = preset.subject;
      if (preset.text) { f.text.value = preset.text; f.text.focus(); f.text.setSelectionRange(f.text.value.length, f.text.value.length); }
    },
    onSubmit: async (f) => {
      const files = await attach.send();
      if (files.error) return files;
      const r = await req('ticket:create', { category: f.category.value, subject: f.subject.value, text: f.text.value, files });
      if (r.error) return r;
      toast(t('Ticket #{n} was created.', { n: r.number }));
      onDone?.(r.ticketId);
    },
  });
}

/** The settings page. */
export function ticketsPage(page) {
  let filter = 'all';
  let openId = null;
  let attach = null;

  const list = async () => {
    openId = null;
    const r = await req('tickets:mine');
    if (r.error) return toast(r.error, 'error');
    const rows = r.tickets.filter((x) => filter === 'all' || x.kind === filter);
    page.innerHTML = `<div class="tk-head"><h2>${t('Reports & Tickets')}</h2><button class="btn btn-brand btn-sm" data-act="new">${icon('plus', 16)} ${t('New Ticket')}</button></div>
      <p class="field-hint" style="margin:-8px 0 16px">${t('Follow up on reports you sent and get help from the ReTidl team.')}</p>
      <div class="tk-tabs">${[['all', 'All'], ['report', 'Reports'], ['support', 'Support']].map(([k, l]) => `<button class="tk-tab ${filter === k ? 'active' : ''}" data-filter="${k}">${t(l)}</button>`).join('')}</div>
      <div class="tk-list">${rows.map((x) => `<button class="tk-row ${x.unread ? 'unread' : ''}" data-open="${x.id}">
        <span class="tk-ic">${icon(x.kind === 'report' ? 'flag' : 'ticket', 18)}</span>
        <span class="tk-main"><b>${ticketTitle(x)}</b><small>#${x.number} · ${when(x.updatedAt)}${x.targetInfo ? ` · <span data-nt>${esc(targetText(x.targetInfo))}</span>` : ''}</small></span>
        ${x.unread ? `<span class="tk-dot" data-tip="${t('New reply')}"></span>` : ''}${statusPill(x.status)}</button>`).join('') || `<div class="empty-note">${icon('ticket', 40)}<p>${t("You don't have any reports or tickets yet.")}</p></div>`}</div>`;
  };

  const detail = async (id) => {
    openId = id;
    const r = await req('ticket:get', { id });
    if (r.error) { toast(r.error, 'error'); return list(); }
    const tk = r.ticket;
    page.innerHTML = `<button class="btn-link tk-back" data-act="back">${icon('arrowOut', 16)} ${t('All tickets')}</button>
      <div class="tk-head"><h2>${ticketTitle(tk)}</h2>${statusPill(tk.status)}</div>
      <div class="tk-meta">#${tk.number} · ${t('Opened {date}', { date: when(tk.createdAt) })} · ${esc(categoryLabel(tk))}</div>
      ${tk.kind === 'report' ? `<h3>${t('What you reported')}</h3>${targetHTML(tk.target)}` : ''}
      ${tk.kind === 'clip' ? `${targetHTML(tk.target)}${!tk.target?.appealed && !tk.target?.restored && tk.status !== 'closed' ? `<div class="tk-appeal"><div><b>${t('Think this was a mistake?')}</b><span>${t('Ask the moderators to look at your clip again. You can appeal a clip once.')}</span></div><button class="btn btn-brand" data-act="clip-appeal">${icon('flag', 18)} ${t('Appeal')}</button></div>` : tk.target?.appealed && !tk.target?.restored ? `<p class="field-hint">${t('You appealed. The moderators will look at it again.')}</p>` : ''}` : ''}
      <h3>${t('Conversation')}</h3>
      ${threadHTML(tk)}
      ${tk.status === 'closed' ? `<div class="field-hint">${t('This ticket is closed. Open a new ticket if you need more help.')}</div>` : `
        <textarea class="input tk-reply" rows="3" maxlength="2000" placeholder="${t('Write a reply…')}"></textarea>
        ${attachHTML()}
        <div class="tk-actions"><button class="btn btn-grey btn-sm" data-act="close">${t('Close Ticket')}</button><button class="btn btn-brand btn-sm" data-act="reply">${t('Send')}</button></div>`}`;
    const box = page.querySelector('.tk-attach');
    attach = box ? bindAttach(box) : null;
  };

  // (opened from a pop-up: straight to that ticket)
  const asked = S.openTicket;
  S.openTicket = null;
  if (asked) setTimeout(() => detail(asked), 0);

  page.onclick = async (e) => {
    const f = e.target.closest('[data-filter]');
    if (f) { filter = f.dataset.filter; return list(); }
    const o = e.target.closest('[data-open]');
    if (o) return detail(o.dataset.open);
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'new') return openNewTicket((id) => detail(id));
    if (act === 'back') return list();
    if (act === 'clip-appeal') {
      // İtiraz: a page of its own: the clip, why it was removed, and a box for why it should stay up
      const tk = (await req('ticket:get', { id: openId })).ticket;
      if (!tk) return;
      const why = (tk.messages || []).find((m) => m.staff)?.text || '';
      const id = openId;
      return void modal({
        title: t('Appeal'), cls: 'tk-appeal-modal', submit: t('Send appeal'),
        body: `${targetHTML(tk.target)}
          ${why && why !== 'clip_restored' ? `<label class="field-label">${t('Why it was removed')}</label><div class="tk-appeal-why">${esc(why)}</div>` : ''}
          <label class="field-label" for="tk-appeal-text">${t('Why should it be published?')}</label>
          <textarea class="input" id="tk-appeal-text" name="text" rows="5" maxlength="500" placeholder="${esc(t('For example: the video shows… / it does not break the rules because…'))}"></textarea>
          <p class="field-hint">${t('A moderator looks at the clip again. You can appeal a clip only once, so write everything here. If the moderator agrees, your clip comes back up.')}</p>`,
        onSubmit: async (f) => {
          const text = f.text.value.trim();
          if (!text) return { error: t('Tell the moderators why it should be published.') };
          const r = await req('clips:appeal', { id: tk.target?.clipId, text });
          if (r.error) return { error: t(r.error) };
          toast(t('Appeal sent. Your clip is waiting for review again.'));
          detail(id);
        },
      });
    }
    if (act === 'reply') {
      const ta = page.querySelector('.tk-reply');
      if (!ta.value.trim() && !attach.count()) return;
      const btn = e.target.closest('[data-act]');
      btn.disabled = true;
      const files = await attach.send();
      btn.disabled = false;
      if (files.error) return toast(files.error, 'error');
      const r = await req('ticket:reply', { id: openId, text: ta.value, files });
      if (r.error) return toast(r.error, 'error');
      return detail(openId);
    }
    if (act === 'close') {
      const r = await req('ticket:close', { id: openId });
      if (r.error) return toast(r.error, 'error');
      return detail(openId);
    }
  };
  // refresh when staff replies while the page is open
  page._ticketUpdate = (id) => (openId ? openId === id && detail(id) : list());
  list();
}
