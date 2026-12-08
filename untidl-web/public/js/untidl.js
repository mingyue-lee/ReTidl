// "Continue with UnTidl": coming over from UnTidl (server/untidl-import.js). The login and sign-up screens have the
// button; after UnTidl says who it is, a new person makes their ReTidl account (or logs in) as usual and the key the
// server left in localStorage ('retidl.untidl') links the two once they're in. Then the profile, clips and friends
// come over in the background, and 'untidl:import' says when it's done.
import { req } from './net.js';
import { S } from './state.js';
import { waitForTour } from './tourgate.js';
import { esc, lsGet, lsSet, toast } from './util.js';
import { t, LANG } from './i18n.js';

const LOGO = (size) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M5 3.5h14a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-6.2L8 22v-3.5H5a3 3 0 0 1-3-3v-9a3 3 0 0 1 3-3zM7.3 11a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0-3.4 0zm6 0a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0-3.4 0zM8.5 14.2c1 .9 2.2 1.3 3.5 1.3s2.5-.4 3.5-1.3l-.9-1c-.7.6-1.6.9-2.6.9s-1.9-.3-2.6-.9z"/></svg>`;

/** the UnTidl sign-in waiting to be linked, or null */
export function pendingUntidl() {
  const p = lsGet('retidl.untidl', null);
  if (p && p.key && p.until > Date.now()) return p;
  if (p) lsSet('retidl.untidl', null);
  return null;
}

/** on the login / sign-up screen: the button, or who is coming over from UnTidl */
export function untidlAuthHTML() {
  const p = pendingUntidl();
  if (p) {
    const pic = p.avatar && /^https:\/\//.test(p.avatar) ? `<img src="${esc(p.avatar)}" alt="" width="36" height="36">` : `<span class="aut-ic">${LOGO(22)}</span>`;
    return `<div class="auth-untidl">${pic}<div><b>${esc(t('Signed in with UnTidl as {name}', { name: '@' + p.username }))}</b>
      <small>${esc(t('Log in or create your ReTidl account to bring your profile, clips and friends.'))}</small></div>
      <button type="button" class="auth-acc-x" data-untidl-x title="${esc(t('Cancel'))}">✕</button></div>`;
  }
  return `<a class="btn btn-block auth-untidl-btn" href="/auth/untidl?lang=${LANG === 'tr' ? 'tr' : 'en'}"><span class="aut-ic">${LOGO(20)}</span><span>${esc(t('Continue with UnTidl'))}</span></a>
    <div class="auth-or"><span>${esc(t('or'))}</span></div>`;
}

/** logged in: link the account waiting from UnTidl, if there is one */
export async function linkUntidl() {
  const p = lsGet('retidl.untidl', null);
  if (!p?.key) return void setTimeout(askUntidl, 4000);
  lsSet('retidl.untidl', null);
  if (!(p.until > Date.now())) return toast(t('Your UnTidl sign-in expired. Press “Continue with UnTidl” again.'), 'error');
  const r = await req('untidl:link', { key: p.key });
  if (r.error) return toast(t(r.error), 'error');
  refreshCard();
  toast(t('Linked to @{name} on UnTidl. Your profile, clips and friends are coming over.', { name: r.username }));
}

/** the import finished (or stopped) */
export function untidlDone(st) {
  refreshCard();
  if (st?.state === 'done') toast(t('Moved from UnTidl: {clips} clips and {friends} friends. Clips show up once they are ready.', { clips: st.clipsDone || 0, friends: st.friends || 0 }));
  else if (st?.state === 'failed') toast(st.error || t('Something went wrong.'), 'error');
}

// ---------------------------------------------------------------- already logged in: connect from the popup or Settings
// (the same UnTidl sign-in; ?link=1 makes the server link it to the account that is open here: server/untidl-import.js)
const connectUrl = () => `/auth/untidl?link=1&lang=${LANG === 'tr' ? 'tr' : 'en'}`;
const status = () => req('untidl:status');

/** once per account on this device: a popup asking if they want their old UnTidl things here */
async function askUntidl(tries = 0) {
  const id = S.me?.id;
  const k = 'retidl.untidl.asked.' + id;
  if (!id || lsGet(k, false) || waitForTour('untidl', () => askUntidl())) return; // (after the welcome setup and tour: tourgate.js)
  // (something else is open, like settings or another popup: ask once it is closed)
  if (document.querySelector('.layer, #tour')) { if (tries < 120) setTimeout(() => askUntidl(tries + 1), 5000); return; }
  const r = await status();
  if (r.error || !r.ready || r.untidl) return;
  lsSet(k, true);
  const { modal } = await import('./ui.js');
  modal({
    title: t('Coming from UnTidl?'),
    cls: 'untidl-ask',
    body: `<div class="untidl-ask-top"><span class="aut-ic">${LOGO(34)}</span></div>
      <p>${esc(t('Connect your UnTidl account to get your old things back: your profile, your clips and your friends who moved here too.'))}</p>
      <p class="field-hint">${esc(t('You can also do this later in Settings, Profiles.'))}</p>`,
    submit: t('Connect UnTidl'),
    cancel: t('Not now'),
    onSubmit: () => { location.assign(connectUrl()); return false; },
  });
}

function cardHTML(r) {
  const u = r.untidl, im = u?.import;
  const head = (text) => `<div class="e2-card-ic untidl-ic">${LOGO(26)}</div><div class="grow"><h3>${esc(t('UnTidl account'))}</h3><p class="field-hint">${text}</p>`;
  if (!u) return `${head(esc(t('Connect your UnTidl account to get your old things back: your profile, your clips and your friends who moved here too.')))}
    <div class="row-gap"><a class="btn btn-sm auth-untidl-btn untidl-card-btn" href="${connectUrl()}">${esc(t('Connect UnTidl'))}</a></div></div>`;
  const line = !im ? ''
    : im.state === 'running' ? t('Bringing your things over… {done} of {all} clips so far.', { done: im.clipsDone || 0, all: im.clips || 0 })
    : im.state === 'done' ? t('Done: {clips} clips and {friends} friends brought over. Clips show up once they are ready.', { clips: im.clipsDone || 0, friends: im.friends || 0 })
    : t("We couldn't bring everything over from UnTidl.");
  return `${head(esc(t('Connected to @{name} on UnTidl.', { name: u.username })))}
    ${line ? `<div class="e2-state">${esc(line)}</div>` : ''}
    ${im?.state === 'failed' || (im?.state !== 'running' && r.ready) ? `<div class="row-gap"><a class="btn btn-grey btn-sm" href="${connectUrl()}">${esc(t(im?.state === 'failed' ? 'Try again' : 'Bring over again'))}</a></div>` : ''}</div>`;
}

/** Settings, Profiles: the UnTidl card (hidden when this server can't move UnTidl accounts and none is linked) */
export async function mountUntidlCard(el) {
  if (!el) return;
  const r = await status();
  if (!el.isConnected) return;
  if (r.error || (!r.ready && !r.untidl)) { el.hidden = true; return; }
  el.hidden = false;
  el.classList.toggle('on', !!r.untidl);
  el.innerHTML = cardHTML(r);
}
const refreshCard = () => mountUntidlCard(document.querySelector('[data-untidl-card]'));
