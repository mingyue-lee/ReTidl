// Reporting messages (one or many, picked in the chat), profiles (name, picture, banner, bio)
// and servers. Every report becomes a ticket the reporter can follow in Settings → Reports & Tickets.
import { S, user, uname, tickHTML } from './state.js';
import { req } from './net.js';
import { $, esc, avatar, toast } from './util.js';
import { icon } from './icons.js';
import { modal } from './ui.js';
import { t } from './i18n.js';

export const REPORT_REASONS = [
  ['child', 'Child safety', 'Anything sexual involving a minor, or an adult targeting a child'],
  ['spam', 'Spam or scam', 'Unwanted ads, fake giveaways, phishing links'],
  ['harassment', 'Harassment or bullying', 'Insults, threats or targeting someone'],
  ['hate', 'Hate speech', 'Attacks on people for who they are'],
  ['sexual', 'Sexual or explicit content', 'Nudity or sexual content'],
  ['violence', 'Violence or threats', 'Threats of harm or graphic violence'],
  ['selfharm', 'Self-harm or suicide', 'Someone may be at risk'],
  ['impersonation', 'Impersonation', 'Pretending to be someone else'],
  ['illegal', 'Illegal content or activity', 'Selling illegal goods, piracy, doxxing'],
  ['inappropriate', 'Inappropriate name or picture', "Offensive names, pictures or bios"],
  ['other', 'Something else', ''],
];
export const reasonLabel = (id) => t(REPORT_REASONS.find(([k]) => k === id)?.[1] || 'Something else');
const FIELD_LABEL = { profile: 'Profile', name: 'Display Name', avatar: 'Profile Picture', banner: 'Banner', bio: 'About Me' };

function reportModal({ title, preview, reasons, send, dmWith = null }) {
  modal({
    title,
    cls: 'report-modal',
    desc: t('Reports are reviewed by the ReTidl team. The person you report will not know who reported them.'),
    submit: 'Send Report',
    danger: true,
    body: `${preview ? `<div class="report-preview">${preview}</div>` : ''}
      <label class="field-label">${t('What is the problem?')}</label>
      <div class="report-reasons">${REPORT_REASONS.filter(([k]) => !reasons || reasons.includes(k)).map(([k, label, desc], i) => `
        <label class="radio-card slim"><input type="radio" name="category" value="${k}" ${i === 0 ? 'checked' : ''}><div><b>${t(label)}</b>${desc ? `<small>${t(desc)}</small>` : ''}</div><span class="radio"></span></label>`).join('')}</div>
      <label class="field-label">${t('Anything else we should know? (optional)')}</label>
      <textarea class="input" name="details" rows="3" maxlength="1000"></textarea>`,
    onSubmit: async (f) => {
      const r = await send({ category: f.category.value, details: f.details.value });
      if (r.error) return r;
      toast(t('Thanks for your report! Ticket #{n} was created.', { n: r.number }));
      $('.report-bar')?.remove();
      // (every report about someone you have a DM with; an older server doesn't say, so it is looked up here)
      if (r.shareable ?? (dmWith && Object.values(S.channels).some((c) => c.type === 'dm' && c.recipients.includes(dmWith)))) { S.pageHold = Date.now() + 900; setTimeout(() => askShareDM(r.ticketId), 250); } // (pageHold: the phone app keeps this screen open between the two)
    },
  });
}

/** after reporting a profile: share your DMs with them or not, two equal buttons, nothing picked for you */
function askShareDM(ticketId) {
  const m = modal({
    title: t('Share your DMs?'), footer: false,
    desc: t('You can share your personal messages (DM) with this person with the Admins. It helps us see what happened.'),
    body: `<div class="report-ask"><button type="button" class="btn btn-grey" data-share="1">${t('Share')}</button><button type="button" class="btn btn-grey" data-share="0">${t("Don't share")}</button></div>`,
    onOpen: (f) => {
      f.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-share]');
        if (!b) return;
        if (b.dataset.share === '1') { const r = await req('report:shareDM', { ticketId }); toast(r.error ? t(r.error) : t('Shared. Thanks!'), r.error ? 'error' : 'info'); }
        m.close();
      });
    },
  });
}

// ---------------------------------------------------------------- profiles & servers

export function reportUser(uid, field = 'profile') {
  const u = user(uid);
  const preview = `${avatar(u, 40)}<div><b data-nt>${esc(uname(u))}${tickHTML(u)}</b><small data-nt>${esc(u.username)}</small></div><span class="report-field">${t(FIELD_LABEL[field])}</span>`;
  const reasons = field === 'profile' ? null : ['inappropriate', 'child', 'hate', 'sexual', 'impersonation', 'spam', 'other'];
  reportModal({
    title: t('Report {what}', { what: t(FIELD_LABEL[field]) }),
    preview,
    reasons: field === 'profile' ? REPORT_REASONS.map(([k]) => k).filter((k) => k !== 'inappropriate') : reasons,
    send: (x) => req('report:create', { type: 'user', userId: uid, field, ...x }),
    dmWith: uid,
  });
}

/** Report on someone's menu: first what about them */
export function reportWhat(uid) {
  const u = user(uid);
  const parts = [['profile', 'Report Profile'], ['name', 'Report Display Name'], ['avatar', 'Report Profile Picture'], u.banner && ['banner', 'Report Banner'], u.about && ['bio', 'Report About Me']].filter(Boolean);
  const m = modal({
    title: t('What do you want to report?'), footer: false,
    body: `<div class="report-what">${parts.map(([k, label]) => `<button type="button" class="btn btn-grey" data-part="${k}">${t(label)}</button>`).join('')}</div>`,
    onOpen: (f) => f.addEventListener('click', (e) => {
      const b = e.target.closest('[data-part]');
      if (!b) return;
      S.pageHold = Date.now() + 900;
      m.close();
      setTimeout(() => reportUser(uid, b.dataset.part), 150);
    }),
  });
}

export function reportServer(sid) {
  const s = S.servers[sid];
  if (!s) return;
  const preview = `<span class="report-srv">${s.icon ? `<img src="${esc(s.icon)}">` : esc(s.name.slice(0, 2))}</span><div><b data-nt>${esc(s.name)}</b><small>${t('{n} Members', { n: s.members.length })}</small></div>`;
  reportModal({ title: t('Report Server'), preview, send: (x) => req('report:create', { type: 'server', serverId: sid, ...x }) });
}

// ---------------------------------------------------------------- messages (multi-select)

/** Enter selection mode in the open channel with `firstId` pre-selected. */
const escKey = (e) => {
  if (e.key !== 'Escape' || !S.reportSel || document.querySelector('.modal-layer')) return;
  e.stopPropagation();
  cancelMessageReport();
};
export function startMessageReport(channelId, firstId) {
  S.reportSel = { channelId, ids: new Set(firstId ? [firstId] : []) };
  document.addEventListener('keydown', escKey, true);
  showReportBar();
  import('./chat.js').then((m) => m.renderMessages());
}
export function cancelMessageReport() {
  S.reportSel = null;
  document.removeEventListener('keydown', escKey, true);
  $('.report-bar')?.remove();
  import('./chat.js').then((m) => m.renderMessages());
}
/** Called by the chat when a message is clicked while selecting. Returns true if handled. */
export function toggleReportSelection(m) {
  const sel = S.reportSel;
  if (!sel || m.type !== 'default' || m.authorId === S.me.id || m.pending) return !!sel;
  if (sel.ids.has(m.id)) sel.ids.delete(m.id);
  else if (sel.ids.size < 25) sel.ids.add(m.id);
  else toast(t('You can report up to 25 messages at once.'));
  showReportBar();
  import('./chat.js').then((x) => x.renderMessages());
  return true;
}
export const isSelectable = (m) => S.reportSel && m.type === 'default' && m.authorId !== S.me.id && !m.pending;

export function showReportBar() {
  const col = $('#chat-col');
  if (!col || !S.reportSel) return;
  let bar = $('.report-bar', col);
  if (!bar) {
    bar = document.createElement('div');
    bar.className = 'report-bar';
    col.append(bar);
    bar.onclick = (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'cancel') cancelMessageReport();
      if (act === 'next') openMessageReport();
    };
  }
  const n = S.reportSel.ids.size;
  bar.innerHTML = `${icon('flag', 18)}<span><b>${t('Select messages to report')}</b><small>${n === 1 ? t('1 message selected') : t('{n} messages selected', { n })}</small></span>
    <button class="btn btn-grey btn-sm" data-act="cancel">${t('Cancel')}</button><button class="btn btn-red btn-sm" data-act="next" ${n ? '' : 'disabled'}>${t('Next')}</button>`;
}

function openMessageReport() {
  const sel = S.reportSel;
  const list = (S.messages[sel.channelId] || []).filter((m) => sel.ids.has(m.id));
  const preview = `<div class="report-msgs">${list.slice(0, 5).map((m) => `<div class="report-msg">${avatar(user(m.authorId), 24)}<div><b data-nt>${esc(uname(user(m.authorId)))}${tickHTML(user(m.authorId))}</b><span>${m.content ? esc(m.content.slice(0, 160)) : `<i>${t(m.gif ? 'GIF' : 'Image')}</i>`}</span></div></div>`).join('')}${list.length > 5 ? `<div class="report-more">${t('+{n} more', { n: list.length - 5 })}</div>` : ''}</div>`;
  reportModal({
    title: list.length === 1 ? t('Report Message') : t('Report {n} Messages', { n: list.length }),
    preview,
    reasons: REPORT_REASONS.map(([k]) => k).filter((k) => k !== 'inappropriate'),
    send: async (x) => {
      const e2eKeys = (await import('./e2ee.js')).keysForReport([...sel.ids]); // (encrypted messages: only these can then be read by the team)
      const r = await req('report:create', { type: 'messages', channelId: sel.channelId, messageIds: [...sel.ids], e2eKeys, ...x });
      if (!r.error) cancelMessageReport();
      return r;
    },
  });
}

/** Report specific messages (e.g. a forum post or reply) without the chat selection mode. */
export function reportMessages(channelId, ids, previewHTML) {
  reportModal({
    title: ids.length === 1 ? t('Report Message') : t('Report {n} Messages', { n: ids.length }),
    preview: previewHTML,
    reasons: REPORT_REASONS.map(([k]) => k).filter((k) => k !== 'inappropriate'),
    send: async (x) => req('report:create', { type: 'messages', channelId, messageIds: ids, e2eKeys: (await import('./e2ee.js')).keysForReport(ids), ...x }),
  });
}
