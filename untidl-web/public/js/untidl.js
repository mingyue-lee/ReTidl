// "Continue with UnTidl": coming over from UnTidl (server/untidl-import.js). The login and sign-up screens have the
// button; after UnTidl says who it is, a new person makes their ReTidl account (or logs in) as usual and the key the
// server left in localStorage ('retidl.untidl') links the two once they're in. Then the profile, clips and friends
// come over in the background, and 'untidl:import' says when it's done.
import { req } from './net.js';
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
  if (!p?.key) return;
  lsSet('retidl.untidl', null);
  if (!(p.until > Date.now())) return toast(t('Your UnTidl sign-in expired. Press “Continue with UnTidl” again.'), 'error');
  const r = await req('untidl:link', { key: p.key });
  if (r.error) return toast(r.error, 'error');
  toast(t('Linked to @{name} on UnTidl. Your profile, clips and friends are coming over.', { name: r.username }));
}

/** the import finished (or stopped) */
export function untidlDone(st) {
  if (st?.state === 'done') toast(t('Moved from UnTidl: {clips} clips and {friends} friends. Clips show up once they are ready.', { clips: st.clipsDone || 0, friends: st.friends || 0 }));
  else if (st?.state === 'failed') toast(st.error || t('Something went wrong.'), 'error');
}
