// Under 13 (server/agelock.js): staff marked this account as under 13. It can't be closed; until a staff member
// accepts the form the server refuses everything except this screen, downloading the chats, deleting the account
// and logging out. Nothing the account made was deleted. The form: date of birth and a photo of an ID card or
// passport (only staff see it, and it is deleted once they answer). Now: a face scan on Didit's page only (it opens in
// a new tab; Didit asks for an ID itself when needed; the account opens by itself through the 'me' update). The form
// is gone; one already sent still shows "We are checking your form" until staff answer it.
// The same screen is the age check for everyone (S.me.ageGate, server/agelock.js): a date of birth under 13 or over
// 20 does the face scan first; 'fix' = pick the real date of birth in the range the scan showed.
import { S } from './state.js';
import { req } from './net.js';
import { esc, toast } from './util.js';
import { icon } from './icons.js';
import { t, LANG } from './i18n.js';

let el = null;
let shown = '';

const gateOn = () => !S.me?.underage && (S.me?.ageGate === 'scan' || S.me?.ageGate === 'fix');

/** Show or remove the lock screen to match S.me.underage / S.me.ageGate (on login and on every 'me' update). */
export async function syncAgeLock() {
  if (!S.me?.underage && !gateOn()) { el?.remove(); el = null; shown = ''; return; }
  if (!el) {
    el = document.createElement('div');
    el.className = 'email-lock age-lock';
    el.setAttribute('role', 'alertdialog');
    el.setAttribute('aria-modal', 'true');
    document.body.append(el);
  }
  const r = await req('agecheck:mine');
  if (!el) return;
  const st = `${r.closed ? `closed:${r.ticket?.id || ''}:${r.ticket?.status || ''}:${r.ticket?.replyAt || ''}` : ''}:${r.gate?.mode || ''}:${r.check?.status === 'pending' ? 'pending' : r.check?.status === 'denied' ? 'denied' : 'none'}:${r.scan?.status || ''}:${r.canScan ? 1 : 0}`;
  if (shown === st && el.innerHTML) return;
  shown = st;
  if (r.closed) closedHome(r);
  else if (!r.underage && r.gate?.mode === 'fix') birthStep(r.gate);
  else if (!r.underage && r.gate) gateHome(r);
  else home(r);
}

// (back from the scan tab: ask once whether the result is in)
let scanning = false;
window.addEventListener('focus', async () => {
  if (!scanning || !el) return;
  scanning = false;
  await req('agecheck:scanned');
  shown = '';
  syncAgeLock();
});
async function startScan(btn) {
  // (the tab is opened now, while it still counts as the click; the address comes after)
  const w = window.open('', '_blank');
  btn.disabled = true;
  const r = await req('agecheck:scan');
  btn.disabled = false;
  if (r.error) { w?.close(); return toast(t(r.error), 'error'); }
  if (w) w.location.href = r.url; else location.href = r.url;
  scanning = true;
  toast(t('Scan your face in the new tab, then come back here.'));
}

// "Secured by Didit" (Didit's brand rules: the logo as it is, never recoloured or with effects; at least 50 px wide;
// clear space of one mark-height on every side, which is the white box's padding: the logo is drawn for light
// backgrounds, so it sits on white rather than being recoloured for our dark screen)
function diditNote() {
  return `<div class="ag-didit">
      <div class="ag-didit-row">
        <span class="didit-secured"><span>${t('Secured by')}</span><a class="didit-badge" href="https://didit.me" target="_blank" rel="noopener"><img src="/img/partners/didit.svg" alt="Didit" width="50" height="17"></a></span>
        <span class="didit-links"><a href="https://didit.me/terms/verification-privacy-notice" target="_blank" rel="noopener">${t('Didit privacy notice')}</a><a href="/privacy" target="_blank" rel="noopener">${t('ReTidl privacy policy')}</a></span>
      </div>
      <p>${t('By scanning, you agree that Didit checks your face and ReTidl may receive the scan (biometric data) and, if asked, your ID photo to check your age.')}</p>
    </div>`;
}

/** closed after two failed age checks: a ticket to the team (and their answer) is all that's left */
function closedHome(r) {
  const tk = r.ticket, open = tk && tk.status !== 'closed';
  el.innerHTML = `<div class="el-card ag-card">
    <div class="el-ic ag-ic ag-ic-red">${icon('lock', 30)}</div>
    <h2>${t('Your account is closed')}</h2>
    <p class="ag-lead">${t('The age check failed twice, so your account is closed. If you think this is a mistake, open a ticket and our team will check your account.')}</p>
    ${open ? `<div class="ag-ticket"><b>${t('Ticket #{n}', { n: tk.number })}</b> · ${tk.status === 'resolved' ? t('Answered') : t('Our team is checking your account.')}
      ${tk.reply ? `<p class="ag-reply">${esc(tk.reply)}</p>` : ''}</div>
      <form class="ag-tkform" data-reply><textarea class="input" name="text" rows="3" maxlength="2000" placeholder="${t('Add a message to your ticket')}"></textarea><button class="btn btn-grey" type="submit">${t('Send')}</button></form>`
    : `<form class="ag-tkform" data-new><label class="field-label">${t('Why should we open your account again?')}</label><textarea class="input" name="text" rows="4" maxlength="2000" required></textarea>
      <button class="btn btn-brand" type="submit">${icon('send', 18)} ${t('Open a ticket')}</button></form>`}
    <div class="el-err" hidden></div>
    <div class="ag-foot">
      <button class="btn-link" data-ag="export">${icon('download', 16)} ${t('Download all my chats')}</button>
      <button class="btn-link ag-del" data-ag="delete">${icon('trash', 16)} ${t('Delete my account')}</button>
    </div>
  </div>`;
  const err = (m) => { const b = el.querySelector('.el-err'); b.hidden = !m; b.textContent = m || ''; };
  el.querySelector('.ag-tkform').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target, text = f.text.value.trim();
    if (!text) return err(t('Please describe your problem.'));
    const btn = f.querySelector('[type=submit]');
    btn.disabled = true;
    const x = 'new' in f.dataset
      ? await req('ticket:create', { category: 'appeal', subject: t('Age check: please check my account'), text })
      : await req('ticket:reply', { id: tk.id, text });
    btn.disabled = false;
    if (x.error) return err(t(x.error));
    toast(t('Sent. The ReTidl team will look at it soon.'));
    shown = '';
    syncAgeLock();
  };
  el.onclick = (e) => {
    const b = e.target.closest('[data-ag]');
    if (b?.dataset.ag === 'export') exportChats(b);
    if (b?.dataset.ag === 'delete') deleteStep();
  };
}

/** the age check (not locked): why, the scan, Didit */
function gateHome(r) {
  const scan = r.scan;
  const scanNo = scan?.status === 'declined' && scan.reason;
  el.innerHTML = `<div class="el-card ag-card">
    <div class="el-ic ag-ic">${icon('shield', 30)}</div>
    <h2>${t('Confirm your age')}</h2>
    <p class="ag-lead">${r.gate.said === 'young' ? t('Your date of birth says you are under 13. If that is wrong, a quick face scan lets you fix it.') : t('To keep ReTidl safe for teens, accounts with a date of birth over 20 need a quick age check.')}</p>
    ${scanNo ? `<p class="el-warn">${icon('warning', 16)} <span>${esc(t(scan.reason))}</span></p>` : ''}
    <div class="ag-opts">
      <button class="ag-opt ag-opt-main" data-ag="scan">
        <span class="ag-opt-ic">${icon('video', 22)}</span>
        <span class="ag-opt-tx"><b>${t('Scan my face')}</b><small>${t('About a minute. Didit may also ask for a photo of your ID.')} ${r.triesLeft === 1 ? `<b>${t('Last try.')}</b>` : ''}</small></span>
        ${icon('chevronRight', 18)}
      </button>
    </div>
    ${diditNote()}
    <div class="ag-foot">
      <button class="btn-link" data-ag="export">${icon('download', 16)} ${t('Download all my chats')}</button>
      <button class="btn-link ag-del" data-ag="delete">${icon('trash', 16)} ${t('Delete my account')}</button>
    </div>
  </div>`;
  el.onclick = (e) => {
    const b = e.target.closest('[data-ag]');
    if (b?.dataset.ag === 'scan') startScan(b);
    if (b?.dataset.ag === 'export') exportChats(b);
    if (b?.dataset.ag === 'delete') deleteStep();
  };
}

/** after the check: pick the real date of birth (in the range the scan showed) */
function birthStep(g) {
  const today = new Date();
  const ymd = (d) => d.toISOString().slice(0, 10);
  const maxDate = ymd(new Date(Date.UTC(today.getUTCFullYear() - (g.min ?? 13), today.getUTCMonth(), today.getUTCDate())));
  const minDate = (g.max ?? 120) >= 120 ? '1900-01-01' : ymd(new Date(Date.UTC(today.getUTCFullYear() - (g.max + 1), today.getUTCMonth(), today.getUTCDate() + 1)));
  el.innerHTML = `<form class="el-card ag-card" novalidate>
    <div class="el-ic ag-ic">${icon('check', 30)}</div>
    <h2>${t('Set your real date of birth')}</h2>
    <p class="ag-lead">${(g.max ?? 120) >= 120 ? t('Your age check showed you are 13 or older. Enter your real date of birth.') : t('Your age check showed you are between 13 and 20. Enter your real date of birth.')}</p>
    <label class="field-label">${t('Date of birth')}</label>
    <input class="input" name="birth" type="date" min="${minDate}" max="${maxDate}" required>
    <p class="field-hint">${t('You can only set it once. After that, it can only be changed with a ticket.')}</p>
    <div class="el-err" hidden></div>
    <div class="el-row"><span class="grow"></span><button type="submit" class="btn btn-brand">${t('Save')}</button></div>
  </form>`;
  const f = el.querySelector('form');
  f.onsubmit = async (e) => {
    e.preventDefault();
    const box = f.querySelector('.el-err');
    if (!f.birth.value) { box.hidden = false; box.textContent = t('Please enter your date of birth.'); return; }
    const btn = f.querySelector('[type=submit]');
    btn.disabled = true;
    const r = await req('agecheck:birth', { birth: f.birth.value });
    btn.disabled = false;
    if (r.error) { box.hidden = false; box.textContent = t(r.error); return; }
    toast(t('Saved. Thanks!'));
  };
}

function home(r) {
  const check = r?.check, scan = r?.scan;
  const review = scan?.status === 'review';
  const pending = check?.status === 'pending' || review;
  const scanNo = !pending && scan?.status === 'declined' && scan.reason;
  const canScan = !pending && r?.canScan;
  const warn = (txt) => `<p class="el-warn">${icon('warning', 16)} <span>${txt}</span></p>`;
  el.innerHTML = `<div class="el-card ag-card">
    <div class="el-ic ag-ic">${icon(pending ? 'clock' : 'lock', 30)}</div>
    <h2>${review ? t('Your face scan is being reviewed') : pending ? t('We are checking your form') : t('Your account is locked')}</h2>
    ${review ? `<p class="ag-lead">${t('Your scan needs a closer look. This takes 24–48 hours. Your account opens again by itself as soon as it is accepted.')}</p>`
    : pending ? `<p class="ag-lead">${t('The ReTidl team will look at your date of birth and your photo soon. Your account opens again as soon as it is accepted.')}</p>`
    : `<p class="ag-lead">${t('ReTidl is for people aged 13 and over. Our team thinks you might be younger, so your account is locked for now. Nothing you made has been deleted.')}</p>`}
    ${scanNo ? warn(esc(t(scan.reason))) : ''}
    ${!pending && !canScan && r?.scanWhy ? warn(esc(t(r.scanWhy))) : ''}
    ${!canScan ? '' : `
    <div class="ag-q">${t('Are you 13 or older? Get your account back:')}</div>
    <div class="ag-opts">
      <button class="ag-opt ag-opt-main" data-ag="scan">
        <span class="ag-opt-ic">${icon('video', 22)}</span>
        <span class="ag-opt-tx"><b>${t('Scan my face')}</b><small>${t('About a minute. Your account opens by itself. Didit may also ask for a photo of your ID.')} ${r?.triesLeft === 1 ? `<b>${t('Last try.')}</b>` : ''}</small></span>
        ${icon('chevronRight', 18)}
      </button>
    </div>
    ${diditNote()}`}
    <div class="ag-foot">
      <button class="btn-link" data-ag="export">${icon('download', 16)} ${t('Download all my chats')}</button>
      <button class="btn-link ag-del" data-ag="delete">${icon('trash', 16)} ${t('Delete my account')}</button>
    </div>
  </div>`;
  el.onclick = async (e) => {
    const b = e.target.closest('[data-ag]');
    const act = b?.dataset.ag;
    if (act === 'scan') startScan(b);
    if (act === 'export') exportChats(b);
    if (act === 'delete') deleteStep();
  };
}

function deleteStep() {
  el.innerHTML = `<form class="el-card" novalidate>
    <h2>${t('Delete my account')}</h2>
    <p>${t('Your account will be disabled right away and deleted for good after 14 days. Enter your password to confirm.')}</p>
    <label class="field-label">${t('Password')}</label><input class="input" name="pw" type="password" autocomplete="current-password" required>
    <div class="el-err" hidden></div>
    <div class="el-row"><button type="button" class="btn-link" data-back>${t('Back')}</button><span class="grow"></span>
      <button type="submit" class="btn btn-red">${t('Delete my account')}</button></div>
  </form>`;
  const f = el.querySelector('form');
  f.querySelector('[data-back]').onclick = () => { shown = ''; syncAgeLock(); };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const r = await req('account:delete', { password: f.pw.value });
    if (r.error) { const box = f.querySelector('.el-err'); box.hidden = false; box.textContent = t(r.error); }
  };
}

async function exportChats(btn) {
  btn.disabled = true;
  const r = await req('account:export', { lang: LANG });
  btn.disabled = false;
  if (r.error) return toast(r.error, 'error');
  const url = URL.createObjectURL(new Blob([r.text], { type: 'text/plain;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: r.filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
