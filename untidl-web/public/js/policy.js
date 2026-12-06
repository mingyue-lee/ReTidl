// The pop-up that shows an updated Privacy Policy and asks to accept it. It comes up for everyone whose account
// agreed to an older version (users[id].termsVersion on the server), on top of everything, and cannot be closed:
// the choices are "I accept" and "Log out".
import { S } from './state.js';
import { req } from './net.js';
import { $, h } from './util.js';
import { icon } from './icons.js';
import { t, LANG } from './i18n.js';

export function askPolicy() {
  if ($('.policy-layer')) return;
  const el = h(`<div class="layer policy-layer"><div class="policy-box" role="dialog" aria-modal="true">
    <div class="policy-head">${icon('shield', 26)}<div><h2>${t('Our Privacy Policy was updated')}</h2>
      <p>${t('Please read it. To keep using ReTidl you need to accept it.')}</p></div></div>
    <div class="policy-new"><b>${t('What changed')}</b>
      <span>${t('Voice channels in the ReTidl official server may be listened to live by ReTidl staff, to check that the rules are kept. Nothing is recorded. Calls in direct messages, groups and every other server are not listened to.')}</span></div>
    <iframe src="/privacy?lang=${LANG === 'tr' ? 'tr' : 'en'}" title="${t('Privacy Policy')}"></iframe>
    <div class="policy-foot"><button type="button" class="btn-link" data-out>${t('Log Out')}</button><span class="grow"></span><button type="button" class="btn btn-brand" data-ok>${t('I accept')}</button></div>
  </div></div>`);
  document.body.append(el);
  $('[data-ok]', el).onclick = async (e) => {
    e.target.disabled = true;
    const r = await req('terms:accept', {});
    if (r.error) { e.target.disabled = false; return; }
    S.me.termsOutdated = false;
    el.remove();
  };
  $('[data-out]', el).onclick = async () => (await import('./app.js')).logout();
}
