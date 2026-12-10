import { $, esc, avatar, lsGet, lsSet, copy, toast } from './util.js';
import { savedAccounts, forgetAccount } from './profile.js';
import { icon } from './icons.js';
import { api } from './net.js';
import { t, LANG, LOCALE } from './i18n.js';
import { mountCaptcha } from './captcha.js';
import { untidlAuthHTML, pendingUntidl } from './untidl.js';

// unreads.untidl.com: the same login, as UnReads' own (its logo and words, its plain look: .standalone-unreads in app.css)
const ALONE = document.documentElement.classList.contains('standalone-unreads') || !!document.querySelector('meta[name="accord-standalone"][content="unreads"]');
const UR_LOGO = '<svg viewBox="0 0 48 48" width="56" height="56" aria-hidden="true"><path d="M24 4C12.4 4 4 12.2 4 23.4c0 6 2.5 11 6.6 14.4L9 44l7.4-3.4c2.4.8 4.9 1.2 7.6 1.2 11.6 0 20-8.2 20-19.4S35.6 4 24 4Z" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linejoin="round"/><path d="M15.5 17v8.2c0 3.6 2.4 5.8 5.6 5.8s5.6-2.2 5.6-5.8V17M31.5 31V22.5c0-3 1.7-4.9 4.6-4.9" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/></svg>';

// "Continue with ReTidl": untidl.com asks which of its logged-in accounts, and sends back a one-time code (server/sso.js)
const ssoUrl = () => {
  const home = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? location.origin : location.origin;
  return `${home}/connect?client=unreads&redirect=${encodeURIComponent(location.origin + '/')}`;
};

// Login screen. Modes:
//   login    - username/email + password (2FA accounts then get an email code)
//   code     - username/email only; a login code is emailed
//   register - email, display name, username, password; confirmed with an emailed code
// QR codes for ambassador codes open untidl.com/?code=XXXX: go straight to sign-up with it filled in
const urlCode = (new URLSearchParams(location.search).get('code') || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24);
// a friend's invite link (untidl.com/r/CODE → /app?ref=CODE): kept, so it is still there if they sign up later
const urlRef = (new URLSearchParams(location.search).get('ref') || '').replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 32);
if (urlRef) lsSet('accord.ref', urlRef);
// the ad link they came from on the website (?ref=<tag>, landing.js ADREF_JS), if it is less than 30 days old
function adRef() {
  try {
    const x = JSON.parse(localStorage.getItem('retidl.adref') || 'null');
    return x && /^[a-z0-9-]{1,40}$/.test(x.tag) && Date.now() - x.at < 30 * 864e5 ? x.tag : undefined;
  } catch { return undefined; }
}
export function renderAuth(onToken, mode = (urlCode || urlRef) && !renderAuth.used ? 'register' : 'login') {
  renderAuth.used = true;
  const root = $('#root');
  const login = mode === 'login';
  const reg = mode === 'register';
  const saved = mode !== 'register' && savedAccounts().length;
  const banNotice = lsGet('accord.banNotice', null);
  // (on a computer: the QR to scan with the phone app next to the form, as Discord's)
  const qr = login && !ALONE && !window.accordMobile;
  const legal = (cls) => `<div class="${cls}"><a href="/terms" target="_blank" rel="noopener">${t('Terms of Service')}</a> · <a href="/privacy" target="_blank" rel="noopener">${t('Privacy Policy')}</a></div>`;
  const year = new Date().getFullYear();
  const months = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleString(LOCALE, { month: 'long' }));
  root.innerHTML = `
    <div class="auth">
      <div class="auth-bg"></div>
      <form class="auth-card ${qr ? 'auth-wide' : ''}" autocomplete="on" novalidate>
       <div class="auth-main">
        ${ALONE ? `<div class="auth-logo ur-auth-logo">${UR_LOGO}<span>UnReads</span></div>
        <h1>${t(reg ? 'Create your ReTidl ID' : 'Log in with ReTidl ID')}</h1>
        <p class="auth-sub">${t(reg ? 'One account for ReTidl and UnReads.' : 'Say it in a few words. Read what your people are saying.')}</p>
        ${reg ? '' : `<a class="btn btn-block ur-sso" href="${esc(ssoUrl())}">${icon('logo', 20)}<span>${t('Continue with ReTidl')}</span></a>
        <div class="ur-or"><span>${t('or log in with your username and password')}</span></div>`}` : `
        <h1>${t(reg ? 'Create an account' : 'Welcome back!')}</h1>
        ${reg ? '' : `<p class="auth-sub">${t("We're so excited to see you again!")}</p>`}
        ${login || reg ? untidlAuthHTML() : ''}`}
        ${banNotice ? `<div class="auth-ban">${banHTML(banNotice)}</div>` : ''}
        ${saved ? `<div class="auth-accounts"><div class="field-label">${t('Saved accounts')}</div>${savedAccounts().map((a) => `<div class="auth-acc" data-acc="${esc(a.id)}">${avatar(a, 32)}<div data-nt><b>${esc(a.displayName || a.username)}</b><small>${esc(a.username)}</small></div><button type="button" class="btn btn-brand btn-sm" data-login="${esc(a.id)}">${t('Log In')}</button><button type="button" class="auth-acc-x" data-forget="${esc(a.id)}" title="${t('Remove')}">✕</button></div>`).join('')}<div class="auth-or"><span>${t('or log in with another account')}</span></div></div>` : ''}
        ${reg ? `
        <label class="field-label" data-f="email"><span class="email-label">${t('Email')}</span> <span class="req">*</span><span class="field-err"></span></label>
        <input class="input big" name="email" type="email" inputmode="email" autocomplete="email" required spellcheck="false">
        <label class="field-label" data-f="ambassadorCode">${t('Ambassador Code')} <small>(${t('optional')})</small><span class="field-err"></span></label>
        <input class="input big" name="ambassadorCode" spellcheck="false" maxlength="24" value="${esc(urlCode)}">
        <label class="field-label">${t('Display Name')}</label>
        <input class="input big" name="displayName" autocomplete="nickname" maxlength="32">
        <label class="field-label" data-f="username">${t('Username')} <span class="req">*</span><span class="field-err"></span></label>
        <input class="input big" name="username" autocomplete="username" required spellcheck="false" maxlength="32">
        <label class="field-label" data-f="password">${t('Password')} <span class="req">*</span><span class="field-err"></span></label>
        <input class="input big" name="password" type="password" autocomplete="new-password" required>
        <label class="field-label" data-f="age">${t('Date of Birth')} <span class="req">*</span><span class="field-err"></span></label>
        <div class="auth-dob">
          <select class="input big" name="dobM" autocomplete="bday-month"><option value="">${t('Month')}</option>${months.map((m, i) => `<option value="${i + 1}">${esc(m)}</option>`).join('')}</select>
          <select class="input big" name="dobD" autocomplete="bday-day"><option value="">${t('Day')}</option>${Array.from({ length: 31 }, (_, i) => `<option>${i + 1}</option>`).join('')}</select>
          <select class="input big" name="dobY" autocomplete="bday-year"><option value="">${t('Year')}</option>${Array.from({ length: 100 }, (_, i) => `<option>${year - 3 - i}</option>`).join('')}</select>
        </div>
        <label class="field-label" data-f="ref">${t('Invite Code')} <small class="opt">${t('(optional)')}</small><span class="field-err"></span></label>
        <input class="input big" name="ref" maxlength="32" spellcheck="false" autocomplete="off" value="${esc(lsGet('accord.ref', '') || '')}" placeholder="${esc(t('A friend invited you? Their code goes here.'))}">
        <label class="check-row auth-news"><input type="checkbox" name="news"><span>${t('(Optional) It’s okay to send me emails with ReTidl updates, tips, and special offers. You can opt out at any time.')}</span></label>` : `
        <label class="field-label" data-f="login">${t('Email or Username')} <span class="req">*</span><span class="field-err"></span></label>
        <input class="input big" name="login" autocomplete="username" required autofocus spellcheck="false">
        ${mode === 'code' ? '' : `<label class="field-label" data-f="password">${t('Password')} <span class="req">*</span><span class="field-err"></span></label>
        <input class="input big" name="password" type="password" autocomplete="current-password" required>`}`}
        ${login ? `<div class="auth-links"><a data-mode="code">${t('Forgot your password?')}</a></div>` : ''}
        <div class="auth-captcha" data-f="captcha"><div data-captcha></div><span class="field-err"></span></div>
        ${reg ? `<p class="auth-fine" data-f="agree">${t('By clicking “Create Account,” you agree to ReTidl’s {terms} and have read the {privacy}.', { terms: `<a href="/terms" target="_blank" rel="noopener">${t('Terms of Service')}</a>`, privacy: `<a href="/privacy" target="_blank" rel="noopener">${t('Privacy Policy')}</a>` })}<span class="field-err"></span></p>` : ''}
        <button class="btn btn-brand btn-block auth-submit" type="submit">${t(reg ? 'Create Account' : mode === 'code' ? 'Send Login Code' : 'Log In')}</button>
        ${reg || qr ? '' : `<div class="auth-or"><span>${t('or')}</span></div>
        ${window.accordMobile ? `<button type="button" class="btn btn-grey btn-block auth-appcode" data-appcode>${t('Log In via Code')}</button>` : ''}
        <button type="button" class="btn btn-grey btn-block" data-mode="${login ? 'code' : 'login'}">${t(login ? 'Log In with Email Code' : 'Log In with Password')}</button>`}
        <div class="auth-switch">${reg ? `<a data-mode="login">${t('Already have an account? Log in')}</a>` : `${t('Need an account?')} <a data-mode="register">${t('Register')}</a>`}</div>
        ${reg ? '' : legal('auth-legal')}
       </div>
       ${qr ? `<div class="auth-side">
          <div data-qr></div>
          <h2>${t('Log in with QR Code')}</h2>
          <p class="aqr-hint">${t('Scan this with the {app} to log in instantly.', { app: `<b>${t('ReTidl mobile app')}</b>` })}</p>
          <p class="aqr-hint-scanned">${t('Tap “Yes, log in” on your phone.')}</p>
          <a data-mode="code">${t('Or log in with an email code')}</a>
        </div>` : ''}
      </form>
    </div>`;
  const form = $('.auth-card', root);
  // coming from UnTidl: its name to start with, and ✕ to not link after all (js/untidl.js)
  const fromUntidl = reg && !ALONE && pendingUntidl();
  if (fromUntidl) { if (!form.username.value) form.username.value = String(fromUntidl.username || '').slice(0, 32); if (!form.displayName.value && fromUntidl.displayName) form.displayName.value = String(fromUntidl.displayName).slice(0, 32); }
  $('[data-untidl-x]', form)?.addEventListener('click', () => { lsSet('retidl.untidl', null); renderAuth(onToken, mode); });
  const capEl = $('[data-captcha]', form);
  let cap = reg ? mountCaptcha(capEl, 'signup') : mode === 'code' ? mountCaptcha(capEl, 'login_code') : null;
  const qrBox = $('[data-qr]', form);
  if (qrBox) import('./qrlogin.js').then((m) => m.mountLoginQR(qrBox, (r) => done(onToken, r)));
  // dev mode: Ctrl+6 (Ctrl+Shift+6 in browsers, where Ctrl+6 switches tabs) makes a test account
  // that doesn't get the Early Supporter badge
  const showDev = () => {
    $('.auth-dev', form)?.remove();
    if (reg && renderAuth.dev) form.querySelector('h1').insertAdjacentHTML('afterend', `<div class="auth-dev">${icon('settings', 16)} ${t("Dev mode: this account won't get the Early Supporter badge.")}</div>`);
  };
  showDev();
  document.onkeydown = (e) => {
    if (!reg || !e.ctrlKey || e.altKey || e.code !== 'Digit6' || !form.isConnected) return;
    e.preventDefault();
    renderAuth.dev = !renderAuth.dev;
    showDev();
  };
  // 10-12: the email box becomes the parent's email (they get the code)
  form.addEventListener('change', (e) => {
    if (e.target.name !== 'ageGroup') return;
    const kid = e.target.value === '10-12';
    $('.email-label', form).textContent = kid ? t("Parent's Email") : t('Email or Ambassador Code');
    $('.email-hint', form).textContent = kid ? t("We'll email your parent a code. Ask them for it to finish creating your account.") : t('No email? Ask your class ambassador for a code.');
    form.email.type = kid ? 'email' : 'text';
    // an ambassador code typed into the email box (e.g. from a ?code= link) moves to its own box
    const code = form.email.value.trim();
    if (kid && code && !code.includes('@')) { form.ambassadorCode.value = code; form.email.value = ''; }
    if (!kid && !form.email.value && form.ambassadorCode.value) { form.email.value = form.ambassadorCode.value; form.ambassadorCode.value = ''; }
    $('.kid-code', form).hidden = !kid;
    form.email.focus();
  });
  // keep what was typed when switching between password and code login
  const typed = renderAuth.typed || '';
  if (form.login && typed) form.login.value = typed;
  else if (form.login && lsGet('accord.loginPrefill', null)) { form.login.value = lsGet('accord.loginPrefill', ''); lsSet('accord.loginPrefill', null); setTimeout(() => form.password?.focus(), 50); }
  form.addEventListener('click', (e) => {
    if (e.target.closest('[data-appcode]')) return renderAppCode(onToken);
    const m = e.target.closest('[data-mode]')?.dataset.mode;
    if (!m) return;
    renderAuth.typed = form.login?.value || '';
    renderAuth(onToken, m);
  });
  root.querySelector('.auth-accounts')?.addEventListener('click', (e) => {
    const f = e.target.closest('[data-forget]')?.dataset.forget;
    if (f) { forgetAccount(f); return renderAuth(onToken, mode); }
    const id = e.target.closest('[data-login]')?.dataset.login;
    const acc = id && savedAccounts().find((a) => a.id === id);
    if (acc) onToken(acc.token);
  });
  form.onsubmit = async (e) => {
    e.preventDefault();
    clearErrors(form);
    const btn = $('.auth-submit', form);
    btn.disabled = true;
    const captcha = cap ? await cap.token() : '';
    let r;
    if (reg) {
      const [y, mo, dd] = [+form.dobY.value, +form.dobM.value, +form.dobD.value];
      if (!y || !mo || !dd) { btn.disabled = false; cap?.reset(); return showError(form, { error: 'Please enter your date of birth.', field: 'age' }, ['age']); }
      const now = new Date();
      const age = now.getFullYear() - y - (now.getMonth() + 1 < mo || (now.getMonth() + 1 === mo && now.getDate() < dd) ? 1 : 0);
      const birth = `${y}-${String(mo).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
      r = await api('/api/register', { ref: form.ref.value.trim(), ageGroup: age >= 13 ? '13+' : '10-12', birth, captcha, email: form.email.value, ambassadorCode: form.ambassadorCode.value, dev: !!renderAuth.dev, displayName: form.displayName.value, username: form.username.value, password: form.password.value, agree: true, news: form.news.checked, lang: LANG, adRef: adRef() });
      btn.disabled = false;
      if (r.token) return done(onToken, r); // ambassador code: account is ready, no email step
      if (r.ticket) return renderVerify(onToken, { ...r, endpoint: '/api/register/verify', back: 'register' });
    } else if (mode === 'code') {
      r = await api('/api/login/code', { login: form.login.value, captcha, lang: LANG });
      btn.disabled = false;
      if (r.ban) { lsSet('accord.banNotice', r.ban); return renderAuth(onToken, mode); }
      if (r.ticket) return renderVerify(onToken, { ...r, endpoint: '/api/login/verify', back: 'code' });
    } else {
      r = await api('/api/login', { login: form.login.value, password: form.password.value, captcha, lang: LANG });
      btn.disabled = false;
      if (r.token) return done(onToken, r);
      if (r.needTotp) return renderVerify(onToken, { ticket: r.ticket, endpoint: '/api/login/totp', back: 'login', app: true, canEmail: r.canEmail });
      if (r.ticket) return renderVerify(onToken, { ...r, endpoint: '/api/login/verify', back: 'login', twoFactor: true });
    }
    if (r.ban) {
      lsSet('accord.banNotice', r.ban);
      return renderAuth(onToken, mode);
    }
    cap?.reset(); // tokens work once: get a fresh one for the next try
    showError(form, r, reg ? ['username'] : mode === 'code' ? ['login'] : ['login', 'password']);
    // too many wrong passwords: the check from now on, and this try again by itself once it has passed
    if (r.captcha && !cap) {
      cap = mountCaptcha(capEl, 'login');
      if (await cap.token()) form.requestSubmit();
    }
  };
}

/** in the phone app: the 15 digits from the phone's browser, which "Get a code" opens */
function renderAppCode(onToken) {
  const root = $('#root');
  root.innerHTML = `<div class="auth"><div class="auth-bg"></div>
    <form class="auth-card" autocomplete="off" novalidate>
      <h1>${t('Log In via Code')}</h1>
      <label class="field-label" data-f="code">${t('15-digit code')} <span class="field-err"></span></label>
      <input class="input big" name="code" inputmode="numeric" maxlength="19" placeholder="00000-00000-00000" spellcheck="false" autocomplete="one-time-code">
      <button class="btn btn-brand btn-block auth-submit" type="submit">${t('Log In')}</button>
      <div class="auth-switch"><a data-get>${t('Get a code')}</a> · <a data-back>${t('Back')}</a></div>
      <p class="field-hint">${t('Get a code opens your browser. Log in there, then paste the code here.')}</p>
    </form></div>`;
  const form = $('.auth-card', root);
  form.addEventListener('click', (e) => {
    if (e.target.closest('[data-get]')) location.href = '/appcode'; // (the app sends this one to the phone's browser)
    if (e.target.closest('[data-back]')) renderAuth(onToken, 'login');
  });
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('.auth-submit', form);
    btn.disabled = true;
    const r = await api('/api/login/appcode', { code: form.code.value });
    btn.disabled = false;
    if (r.token) return done(onToken, r);
    if (r.ban) { lsSet('accord.banNotice', r.ban); return renderAuth(onToken, 'login'); }
    $('.field-err', form).textContent = t(r.error || 'Something went wrong.');
  };
}

/** on the phone's browser, once logged in: the code to paste in the app */
export async function showAppCode() {
  const { req } = await import('./net.js');
  const { modal } = await import('./ui.js');
  const r = await req('login:appcode');
  if (r.error) return toast(t(r.error), 'error');
  const shown = r.code.replace(/(\d{5})(?=\d)/g, '$1-');
  modal({
    title: t('Your login code'), submit: 'Copy', cancel: 'Close',
    desc: t('Paste this in the ReTidl app. It works once, for 10 minutes. Never give it to anyone.'),
    body: `<div class="gift-code">${esc(shown)}</div>`,
    onSubmit: async () => { await copy(r.code); toast(t('Copied')); return false; }, // (stays open, to copy it again)
  });
}

function done(onToken, r) {
  lsSet('accord.banNotice', null);
  if (location.search.includes('code=')) history.replaceState(null, '', location.pathname); // tidy the address bar
  if (r.reactivated) lsSet('accord.welcomeBack', true);
  onToken(r.token);
}
function banHTML(b) {
  const until = b.until ? t('until {date}', { date: new Date(b.until).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' }) }) : t('permanently');
  return `<b>${t('This account has been banned {until}.', { until })}</b>${b.reason ? `<span>${t('Reason')}: <span data-nt>${esc(b.reason)}</span></span>` : ''}<small>${t('If you think this is a mistake, email {mail}.', { mail: `<a href="mailto:support@${location.host}">support@${location.host}</a>` })}</small>`;
}

// "Check your email" step: 6-digit code (+ password for code logins on 2FA accounts).
function renderVerify(onToken, { ticket, email, endpoint, back, needPassword, needTotp, twoFactor, parent, app, canEmail }) {
  const root = $('#root');
  root.innerHTML = `
    <div class="auth">
      <div class="auth-bg"></div>
      <form class="auth-card auth-verify" autocomplete="on" novalidate>
        <div class="auth-mail">${icon(app ? 'smartphone' : 'mail', 34)}</div>
        <h1>${twoFactor || app ? 'Two-Factor Authentication' : 'Check your email'}</h1>
        <p class="auth-sub" data-sub>${esc(app ? t('Open your authenticator app and enter the 6-digit code for ReTidl.') : parent ? t("We sent a 6-digit code to your parent's email {email}. Ask them for the code.", { email }) : t('We sent a 6-digit code to {email}.', { email }))}</p>
        <label class="field-label" data-f="code">Code <span class="req">*</span><span class="field-err"></span></label>
        <input class="input big auth-code" name="code" inputmode="${app ? 'text' : 'numeric'}" autocomplete="one-time-code" maxlength="${app ? 9 : 6}" placeholder="000000" required autofocus>
        ${app ? '' : `<div class="field-hint auth-spam">📬 ${t('No email? Check your Spam or Junk folder. It can take a minute.')}</div>`}
        ${needTotp ? `
        <label class="field-label" data-f="totp">${t('Authenticator code')} <span class="req">*</span><span class="field-err"></span></label>
        <input class="input big" name="totp" autocomplete="one-time-code" maxlength="9" placeholder="000000" required>
        <div class="field-hint">${t('This account uses an authenticator app, so its code (or a backup code) is needed too.')}</div>` : ''}
        ${needPassword ? `
        <label class="field-label" data-f="password">Password <span class="req">*</span><span class="field-err"></span></label>
        <input class="input big" name="password" type="password" autocomplete="current-password" required>
        <div class="field-hint">Two-factor authentication is on for this account, so your password is needed too.</div>` : ''}
        <button class="btn btn-brand btn-block auth-submit" type="submit">${back === 'register' ? 'Create Account' : 'Log In'}</button>
        <div class="auth-switch auth-verify-links"><a data-back>Go back</a><a data-resend>Resend code</a></div>
        ${app ? `<div class="auth-alt"><a data-backup>${t('Use a backup code')}</a>${canEmail ? `<span>·</span><a data-email>${t('Send a code by email')}</a>` : ''}</div>` : ''}
      </form>
    </div>`;
  const form = $('.auth-card', root);
  const codeInput = form.code;
  let backupMode = false;
  codeInput.oninput = () => {
    // app codes are 6 digits; backup codes look like "k7m2-9qxp"
    if (backupMode || (app && /[a-z-]/i.test(codeInput.value))) return;
    codeInput.value = codeInput.value.replace(/\D/g, '').slice(0, 6);
    if (codeInput.value.length === 6 && !needPassword && !needTotp) form.requestSubmit();
  };
  $('[data-back]', form).onclick = () => renderAuth(onToken, back);
  const resend = $('[data-resend]', form);
  if (app) {
    resend.remove(); // nothing to resend: the code is in the app
    const backupLink = $('[data-backup]', form);
    backupLink.onclick = () => {
      backupMode = !backupMode;
      $('[data-sub]', form).textContent = backupMode ? t('Enter one of the backup codes you saved when you set up the authenticator app. Each one works once.') : t('Open your authenticator app and enter the 6-digit code for ReTidl.');
      $('[data-f="code"]', form).firstChild.textContent = backupMode ? t('Backup code') + ' ' : t('Code') + ' ';
      codeInput.placeholder = backupMode ? 'xxxx-xxxx' : '000000';
      codeInput.inputMode = backupMode ? 'text' : 'numeric';
      codeInput.value = '';
      backupLink.textContent = backupMode ? t('Use the authenticator app') : t('Use a backup code');
      clearErrors(form);
      codeInput.focus();
    };
    const emailLink = $('[data-email]', form);
    if (emailLink) emailLink.onclick = async () => {
      const r = await api('/api/login/totp/email', { ticket, lang: LANG });
      if (r.error) return showError(form, r, ['code']);
      renderVerify(onToken, { ticket: r.ticket, email: r.email, endpoint: '/api/login/verify', back, twoFactor: true });
    };
  }
  let wait = 0;
  const tick = () => {
    resend.classList.toggle('disabled', wait > 0);
    resend.textContent = wait > 0 ? t('Resend code in {s}s', { s: wait }) : t('Resend code');
    if (wait-- > 0) setTimeout(tick, 1000);
  };
  wait = 30;
  tick();
  if (!app) resend.onclick = async () => {
    if (wait > 0) return;
    const r = await api('/api/code/resend', { ticket });
    if (r.error) return showError(form, r, ['code']);
    wait = 30;
    tick();
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    clearErrors(form);
    const btn = $('.auth-submit', form);
    btn.disabled = true;
    const r = await api(endpoint, { ticket, code: codeInput.value, password: form.password?.value, totp: form.totp?.value });
    btn.disabled = false;
    if (r.token) return done(onToken, r);
    if (r.ban) { lsSet('accord.banNotice', r.ban); return renderAuth(onToken, 'login'); }
    showError(form, r, ['code']);
    if (r.field !== 'password') codeInput.select();
  };
}

function clearErrors(form) {
  form.querySelectorAll('.field-err').forEach((el) => (el.textContent = ''));
  form.querySelectorAll('[data-f]').forEach((el) => el.classList.remove('error'));
}
function showError(form, r, fallback) {
  const fields = r.field && form.querySelector(`[data-f="${r.field}"]`) ? [r.field] : fallback;
  for (const f of fields) {
    const lab = form.querySelector(`[data-f="${f}"]`);
    if (!lab) continue;
    lab.classList.add('error');
    lab.querySelector('.field-err').textContent = `- ${t(r.error || 'Something went wrong')}`;
  }
}

// the username box: Turkish letters and spaces turn into what usernames can have while typing (ç → c, space → _)
const TR_PLAIN = { ç: 'c', ğ: 'g', ı: 'i', İ: 'I', ö: 'o', ş: 's', ü: 'u', Ç: 'C', Ğ: 'G', Ö: 'O', Ş: 'S', Ü: 'U' };
document.addEventListener('input', (e) => {
  const el = e.target;
  if (!el?.matches?.('.auth-card input[name="username"]')) return;
  const v = el.value;
  const c = v.replace(/[çğıİöşüÇĞÖŞÜ]/g, (ch) => TR_PLAIN[ch]).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\s-]/g, '_').replace(/[^a-zA-Z0-9_.]/g, '');
  if (c !== v) { const at = el.selectionStart; el.value = c; try { el.setSelectionRange(at, at); } catch { /* (not a text box) */ } }
});
