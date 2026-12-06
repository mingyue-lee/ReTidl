// Lock screen for accounts that must add an email to keep using ReTidl: they signed up with an
// ambassador's code (no email) and that person is no longer an ambassador. It can't be closed;
// until the email is verified the server refuses everything except what this screen offers.
import { S } from './state.js';
import { req } from './net.js';
import { esc, toast } from './util.js';
import { icon } from './icons.js';
import { t, LANG } from './i18n.js';

let el = null;

/** Show or remove the lock screen to match S.me.needsEmail (called on login and on every 'me' update). */
export function syncEmailLock() {
  if (!S.me?.needsEmail) { el?.remove(); el = null; return; }
  if (el) return;
  el = document.createElement('div');
  el.className = 'email-lock';
  el.setAttribute('role', 'alertdialog');
  el.setAttribute('aria-modal', 'true');
  document.body.append(el);
  home();
}

function home() {
  el.innerHTML = `<div class="el-card">
    <div class="el-ic">${icon('mail', 34)}</div>
    <h2>${t('Add an email to keep using ReTidl')}</h2>
    <p>${t('You signed up with an ambassador code, and that person is no longer an ReTidl Ambassador. To keep your account, add your email address and verify it.')}</p>
    <p class="el-warn">${icon('lock', 16)} ${t("Until then you can't send messages, see your chat history or make calls.")}</p>
    <div class="el-actions">
      <button class="btn btn-brand" data-el="email">${icon('mail', 18)} ${t('Add e-mail and verify')}</button>
      <button class="btn btn-grey" data-el="export">${icon('download', 18)} ${t('Download all my chats')}</button>
      <button class="btn btn-red-outline" data-el="delete">${icon('trash', 18)} ${t('Delete my account')}</button>
    </div>
  </div>`;
  el.onclick = (e) => {
    const act = e.target.closest('[data-el]')?.dataset.el;
    if (act === 'email') emailStep();
    if (act === 'export') exportChats(e.target.closest('button'));
    if (act === 'delete') deleteStep();
  };
}

function form(title, body, submitLabel, danger = false) {
  el.innerHTML = `<form class="el-card" novalidate>
    <h2>${title}</h2>${body}
    <div class="el-err" hidden></div>
    <div class="el-row"><button type="button" class="btn-link" data-back>${t('Back')}</button><span class="grow"></span>
      <button type="submit" class="btn ${danger ? 'btn-red' : 'btn-brand'}">${submitLabel}</button></div>
  </form>`;
  const f = el.querySelector('form');
  f.querySelector('[data-back]').onclick = home;
  f.querySelector('input')?.focus();
  const err = (m) => { const box = f.querySelector('.el-err'); box.hidden = !m; box.textContent = m || ''; };
  return { f, err };
}

function emailStep() {
  const { f, err } = form(t('Add your email'), `<p>${t("We'll send a 6-digit code to this address.")}</p>
    <label class="field-label">${t('Email')}</label><input class="input" name="email" type="email" autocomplete="email" required>`, t('Send Code'));
  f.onsubmit = async (e) => {
    e.preventDefault();
    const btn = f.querySelector('[type=submit]');
    btn.disabled = true;
    const r = await req('email:start', { email: f.email.value, lang: LANG });
    btn.disabled = false;
    if (r.error) return err(r.error);
    codeStep(r.ticket, f.email.value.trim());
  };
}

function codeStep(ticket, email) {
  const { f, err } = form(t('Check your email'), `<p>${esc(t('We sent a 6-digit code to {email}.', { email }))}</p>
    <label class="field-label">${t('Code')}</label><input class="input el-code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000" required>
    <button type="button" class="btn-link" data-resend>${t('Resend code')}</button>`, t('Verify'));
  f.code.oninput = () => { f.code.value = f.code.value.replace(/\D/g, '').slice(0, 6); };
  f.querySelector('[data-resend]').onclick = async () => {
    const r = await req('code:resend', { ticket });
    if (r.error) err(r.error);
    else toast(t('A new code was sent.'));
  };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const r = await req('email:verify', { ticket, code: f.code.value });
    if (r.error) return err(r.error);
    // the server unlocks the account and sends the new 'me'; reload so chats load normally again
    toast(t('Email verified. Welcome back!'));
    setTimeout(() => location.reload(), 800);
  };
}

function deleteStep() {
  const { f, err } = form(t('Delete my account'), `<p>${t('Your account will be disabled right away and deleted for good after 14 days. Enter your password to confirm.')}</p>
    <label class="field-label">${t('Password')}</label><input class="input" name="pw" type="password" autocomplete="current-password" required>`, t('Delete my account'), true);
  f.onsubmit = async (e) => {
    e.preventDefault();
    const r = await req('account:delete', { password: f.pw.value });
    if (r.error) return err(r.error);
    // the server logs every device out; this one goes back to the login screen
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
