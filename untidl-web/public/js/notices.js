// Messages from the ReTidl team (warnings, mutes, profile resets, removed servers). Each one is
// shown once, in order, until the user confirms they have read it.
import { waitForTour } from './tourgate.js';
import { S } from './state.js';
import { req } from './net.js';
import { esc } from './util.js';
import { icon } from './icons.js';
import { modal } from './ui.js';
import { t, LOCALE } from './i18n.js';

let showing = false;
const seen = new Set(); // (ids already shown: a fresh copy of the account from the server can't bring one back)
// (the phone app's page runs hidden behind its native screens: there a notice only opens when the app asks, as a screen)
const native = window.accordMobile?.shell === 'native';
const FIELDS = { avatar: 'Profile Picture', name: 'Display Name, pronouns & tag', banner: 'Banner', bio: 'About Me', status: 'Custom Status' };

export function showNotices() {
  if (native ? !document.body.classList.contains('native-page') : showing || waitForTour('notices', showNotices)) return false; // (after the welcome tour)
  const n = (S.me?.notices || []).find((x) => !x.ack && !seen.has(x.id));
  if (!n) return false;
  showing = true;
  seen.add(n.id);
  if (n.kind === 'clip_removed') return clipRemoved(n), true;
  if (n.kind === 'ticket_answer') return ticketAnswer(n), true;
  const date = (ts) => new Date(ts).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' });
  const reason = n.reason ? `<div class="notice-reason" data-nt>${esc(n.reason)}</div>` : '';
  const award = n.kind === 'award_won' || n.kind === 'award_message';
  const contest = n.kind === 'contest_won';
  const content = {
    warning: [t('You received a warning'), `${t('The ReTidl team sent you a warning:')}${reason}<p>${t('Please follow the Terms of Service. Repeated violations can lead to your account being muted or banned.')}</p>`],
    mute: [t('You have been muted'), `${t("You can't send messages, react, add friends or create servers until {date}.", { date: date(n.until) })}${reason}`],
    video_lock: [t('Your live access was taken away'), `${n.until - Date.now() > 3650 * 86400e3 ? t("You can't turn on your camera or share your screen any more.") : t("You can't turn on your camera or share your screen until {date}.", { date: date(n.until) })}${reason}`],
    reset: [t('Your profile was changed'), `${t('The ReTidl team removed parts of your profile that broke the rules:')} <b>${(n.fields || []).map((f) => t(FIELDS[f] || f)).join(', ')}</b>${reason}`],
    award_won: [n.mode === 'lottery' ? t('You won the draw!') : t('You earned an award!'), `${t('Congratulations! You won {prize} in {title}.', { prize: `<b data-nt>${esc(n.prize || '')}</b>`, title: `<b data-nt>${esc(n.title || '')}</b>` })}<p>${t('Open Friends → Awards to see how to claim it.')}</p>`],
    award_message: [t('Message about your prize'), `${t('The ReTidl team sent you a message about {title}:', { title: `<b data-nt>${esc(n.title || '')}</b>` })}${reason}`],
    contest_won: [t('You won a competition!'), `${t('Congratulations! Your work got {place} in {title}.', { place: `<b>${['🥇', '🥈', '🥉'][n.place - 1] || ''} ${t(['1st place', '2nd place', '3rd place'][n.place - 1] || '')}</b>`, title: `<b data-nt>${esc(n.title || '')}</b>` })}${n.prize ? `<p>${t('Prize')}: <b data-nt>${esc(n.prize)}</b></p>` : ''}<p>${t('The ReTidl team will contact you about the prize.')}</p>`],
    careers: [t('About your application'), reason],
    server_removed: [t('Your server was removed'), `${t('The ReTidl team deleted your server {name}.', { name: `<b data-nt>${esc(n.serverName || '')}</b>` })}${reason}`],
  }[n.kind] || [t('Message from ReTidl'), reason];
  modal({
    cls: 'notice-modal',
    title: '',
    body: `<div class="notice-icon ${n.kind}">${icon(contest ? 'star' : award ? 'gift' : n.kind === 'mute' ? 'micOff' : n.kind === 'video_lock' ? 'video' : n.kind === 'server_removed' ? 'trash' : n.kind === 'reset' ? 'person' : 'warning', 30)}</div>
      <h2>${content[0]}</h2><div class="notice-body">${content[1]}</div>
      ${award || contest || n.kind === 'careers' ? '' : `<p class="field-hint">${t('If you think this was a mistake, you can appeal in Settings → Reports & Tickets.')}</p>`}`,
    submit: award ? 'View Awards' : contest ? 'View Competitions' : 'I Understand',
    cancel: null,
    onSubmit: async () => {
      n.ack = true;
      await req('notice:ack', { id: n.id });
      if (award) import('./app.js').then((m) => m.openAwardsTab());
      if (contest) import('./app.js').then((m) => m.openHomeTab('contests'));
    },
    onClose: () => {
      // (closed some other way, like Esc: it still counts as read, so it doesn't come back next time)
      if (!n.ack) req('notice:ack', { id: n.id });
      n.ack = true;
      showing = false;
      if (!native) setTimeout(showNotices, 300);
    },
  });
  return true;
}

/** Socket 'notice': a new message arrived while the app is open. */
export function onNotice(n) {
  S.me.notices = [...(S.me.notices || []).filter((x) => x.id !== n.id), n];
  showNotices();
}

const done = (n) => {
  if (!n.ack) req('notice:ack', { id: n.id });
  n.ack = true;
  showing = false;
  if (!native) setTimeout(showNotices, 300);
};
/** Settings → Reports & Tickets, on one ticket */
export function openTicket(id) {
  S.openTicket = id;
  import('./settings.js').then((m) => m.openSettings('tickets'));
}

/** a clip taken down by ReTidl: why, the clip itself, and a way to explain or appeal right here */
function clipRemoved(n) {
  const c = n.clip || {};
  const media = c.video ? `<video class="nc-video" src="${esc(c.video)}" poster="${esc(c.thumb || '')}" controls playsinline muted loop></video>` : c.thumb ? `<img class="nc-video" src="${esc(c.thumb)}" alt="">` : '';
  const m = modal({
    cls: 'notice-modal nc-modal', title: '', cancel: null, submit: '',
    body: `<div class="notice-icon clip_removed">${icon('clips', 30)}</div>
      <h2>${t('Your clip was removed')}</h2>
      <div class="notice-body">${t('The ReTidl team removed your clip because:')}<div class="notice-reason" data-nt>${esc(t(n.reason || ''))}</div></div>
      <div class="nc-clip">${media}${c.caption ? `<p class="field-hint" data-nt>${esc(c.caption)}</p>` : ''}</div>
      <label class="field-label">${t('Write to the ReTidl team (optional)')}</label>
      <textarea class="input" data-nc-text rows="3" maxlength="500" placeholder="${esc(t('Explain what the clip is, or why it should be published…'))}"></textarea>
      <div class="nc-btns">
        <button type="button" class="btn btn-grey" data-nc="ok">${t('I Understand')}</button>
        <button type="button" class="btn btn-grey" data-nc="send">${icon('chat', 16)} ${t('Send message')}</button>
        <button type="button" class="btn btn-brand" data-nc="appeal">${icon('flag', 16)} ${t('Appeal')}</button>
      </div>
      <button type="button" class="btn-link nc-open" data-nc="open">${t('Open in Reports & Tickets (#{n})', { n: n.number || '' })}</button>`,
    onClose: () => done(n),
    onOpen: (f) => f.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-nc]');
      if (!b) return;
      const text = f.querySelector('[data-nc-text]').value.trim();
      if (b.dataset.nc === 'ok') return m.close?.();
      if (b.dataset.nc === 'open') { m.close?.(); return openTicket(n.ticketId); }
      if (b.dataset.nc === 'send') {
        if (!text) return m.error?.(t('Write a message first.'));
        const r = await req('ticket:reply', { id: n.ticketId, text, files: [] });
        if (r.error) return m.error?.(t(r.error));
        const { toast } = await import('./util.js');
        toast(t('Message sent. You can follow it in Reports & Tickets.'));
        return m.close?.();
      }
      if (b.dataset.nc === 'appeal') {
        if (!text) return m.error?.(t('Tell the moderators why it should be published.'));
        const r = await req('clips:appeal', { id: c.clipId, text });
        if (r.error) return m.error?.(t(r.error));
        const { toast } = await import('./util.js');
        toast(t('Appeal sent. Your clip is waiting for review again.'));
        return m.close?.();
      }
    }),
  });
}

/** ReTidl Staff answered a report or a ticket: what they said, and the way to it */
function ticketAnswer(n) {
  const restored = n.reason === 'clip_restored';
  const title = n.ticketKind === 'report' ? t('Your report #{n} was answered', { n: n.number }) : n.ticketKind === 'clip' ? t('About your removed clip (#{n})', { n: n.number }) : t('Your ticket #{n} was answered', { n: n.number });
  modal({
    cls: 'notice-modal', title: '', cancel: t('Later'), submit: t('Open'),
    body: `<div class="notice-icon ticket_answer">${icon('ticket', 30)}</div>
      <h2>${esc(title)}</h2>
      ${n.subject && n.ticketKind === 'support' ? `<p class="field-hint" data-nt>${esc(n.subject)}</p>` : ''}
      <div class="notice-body">${restored ? `<div class="notice-reason">${t('Good news: your clip was looked at again and it is public again.')}</div>` : `${t('ReTidl Staff wrote:')}<div class="notice-reason" data-nt>${esc(n.reason)}</div>`}</div>`,
    onSubmit: () => { openTicket(n.ticketId); },
    onClose: () => done(n),
  });
}
