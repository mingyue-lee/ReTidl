// Developer Portal → "Log in with ReTidl": your apps that let people log in with their ReTidl account (server/sso.js).
// Each app: a name, the addresses people may come back to, its id and a secret (shown once). With the guide to use it.
import { req } from './net.js';
import { esc, copy, toast } from './util.js';
import { icon } from './icons.js';
import { modal, confirmModal } from './ui.js';
import { t } from './i18n.js';

const ORIGIN = location.origin.includes('localhost') ? location.origin : location.origin;
export const exampleCode = (id) => `// 1) A "Log in with ReTidl" button on your site sends people here:
const url = '${ORIGIN}/connect?client_id=${id || 'YOUR_APP_ID'}'
  + '&redirect_uri=' + encodeURIComponent('https://your-site.com/untidl/callback')
  + '&state=' + someRandomValue; // (check it comes back the same)

// 2) They come back to https://your-site.com/untidl/callback?code=...&state=...
//    On YOUR server (never in the browser: the secret must stay secret):
const r = await fetch('${ORIGIN}/api/oauth/token', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ client_id: '${id || 'YOUR_APP_ID'}', client_secret: process.env.UNTIDL_SECRET, code, redirect_uri: 'https://your-site.com/untidl/callback' }),
}).then((x) => x.json());
// r.user = { id, username, display_name, avatar_url, verified }   r.access_token = 'utk_...'

// 3) Later, who is it? (only their name, username and picture)
const me = await fetch('${ORIGIN}/api/oauth/me', { headers: { authorization: 'Bearer ' + r.access_token } }).then((x) => x.json());`;

/** draws the section into `el` (the Developer Portal page) */
export async function mountOAuth(el) {
  if (!el) return;
  let apps = [];
  const secrets = {}; // (a secret is shown only right after it's made)
  let open = null;
  const draw = () => {
    el.innerHTML = `<div class="oa">
      <div class="oa-head">
        <div class="oa-badge">${icon('logo', 26)}</div>
        <div><h3>${esc(t('Log in with ReTidl'))}</h3><p class="field-hint">${esc(t('Let people log in to your website or app with their ReTidl account, in two taps. You get their name, username and picture; never their password, email or messages.'))}</p></div>
      </div>
      <div class="row-gap"><button class="btn btn-brand btn-sm" data-oa-new>${icon('plus', 14)} ${esc(t('New app'))}</button></div>
      <div class="oa-list">${apps.length ? apps.map(appHTML).join('') : `<div class="dp-empty">${icon('key', 36)}<p>${esc(t("You haven't made an app yet."))}</p></div>`}</div>
      <details class="oa-guide" ${apps.length ? '' : 'open'}><summary>${icon('book', 16)} ${esc(t('How to add it to your site'))}</summary>
        <ol class="dp-steps">
          <li>${esc(t('Make an app here and add your return address (where people come back after logging in).'))}</li>
          <li>${esc(t('Put a "Log in with ReTidl" button on your site that opens /connect with your app id.'))}</li>
          <li>${esc(t('On your server, trade the code you get back (with your secret) for the person\'s ReTidl profile.'))}</li>
        </ol>
        <div class="dp-code"><button class="btn btn-grey btn-sm" data-oa-copy-code>${icon('copy', 14)} ${esc(t('Copy'))}</button><pre><code>${esc(exampleCode(apps[0]?.id))}</code></pre></div>
        <div class="oa-btn-demo"><span class="field-hint">${esc(t('A button for your site:'))}</span><a class="oa-demo" href="#" onclick="return false">${icon('logo', 18)}<span>${esc(t('Log in with ReTidl'))}</span></a></div>
      </details>
    </div>`;
  };
  const appHTML = (a) => `<div class="oa-app ${open === a.id ? 'open' : ''}" data-oa="${esc(a.id)}">
    <div class="oa-app-top" data-oa-toggle="${esc(a.id)}">
      <span class="oa-ic" style="--h:${(parseInt(a.id.slice(0, 2), 16) * 1.4) | 0}">${esc(a.name.slice(0, 1).toUpperCase())}</span>
      <div class="oa-app-id"><b>${esc(a.name)}</b><small>${esc(t('{n} people logged in', { n: a.users }))} · ${esc(t('{n} return addresses', { n: a.redirects.length }))}</small></div>
      ${icon('chevronDown', 18)}
    </div>
    ${secrets[a.id] ? `<div class="dp-token"><b>${esc(t('Secret'))}</b><code>${esc(secrets[a.id])}</code><button class="btn btn-brand btn-sm" data-copy-v="${esc(secrets[a.id])}">${icon('copy', 14)} ${esc(t('Copy'))}</button><p class="field-hint">${esc(t("Copy it now: for safety it won't be shown again. Keep it on your server only."))}</p></div>` : ''}
    ${open === a.id ? `<div class="oa-body">
      <label class="field-label">${esc(t('App id'))}</label>
      <div class="oa-copy"><code>${esc(a.id)}</code><button class="btn btn-grey btn-sm" data-copy-v="${esc(a.id)}">${icon('copy', 14)} ${esc(t('Copy'))}</button></div>
      <label class="field-label">${esc(t('Name'))}</label><input class="input" data-oa-name value="${esc(a.name)}" maxlength="40">
      <label class="field-label">${esc(t('Return addresses (one per line)'))}</label>
      <textarea class="input" rows="3" data-oa-redirects placeholder="https://your-site.com/untidl/callback" spellcheck="false">${esc(a.redirects.join('\n'))}</textarea>
      <p class="field-hint">${esc(t('People can only be sent back to these exact addresses. They must start with https:// (http://localhost works for testing).'))}</p>
      <div class="dp-acts"><button class="btn btn-brand btn-sm" data-oa-save="${esc(a.id)}">${esc(t('Save Changes'))}</button><button class="btn btn-grey btn-sm" data-oa-test="${esc(a.id)}">${icon('eye', 14)} ${esc(t('Try the login page'))}</button><button class="btn btn-grey btn-sm" data-oa-secret="${esc(a.id)}">${esc(t('New secret'))}</button><button class="btn btn-grey btn-sm danger-text" data-oa-del="${esc(a.id)}">${esc(t('Delete'))}</button></div>
    </div>` : ''}
  </div>`;
  const load = async () => { const r = await Promise.race([req('oauth:list'), new Promise((ok) => setTimeout(() => ok({ error: 'late' }), 8000))]); apps = r.apps || []; draw(); };
  el.onclick = async (e) => {
    const x = (s) => e.target.closest(s);
    if (x('[data-oa-new]')) {
      return modal({
        title: t('New app'), submit: t('Create'),
        body: `<label class="field-label">${esc(t('Name'))}</label><input class="input" name="n" maxlength="40" placeholder="${esc(t('My website'))}" required>
          <label class="field-label">${esc(t('Return address'))}</label><input class="input" name="r" placeholder="https://your-site.com/untidl/callback" spellcheck="false">`,
        onSubmit: async (f) => {
          const r = await req('oauth:create', { name: f.n.value, redirects: f.r.value ? [f.r.value] : [] });
          if (r.error) return { error: t(r.error) };
          secrets[r.app.id] = r.secret;
          open = r.app.id;
          apps.unshift(r.app);
          draw();
        },
      });
    }
    const tg = x('[data-oa-toggle]');
    if (tg) { open = open === tg.dataset.oaToggle ? null : tg.dataset.oaToggle; return draw(); }
    const cv = x('[data-copy-v]');
    if (cv) { copy(cv.dataset.copyV); return toast(t('Copied!')); }
    if (x('[data-oa-copy-code]')) { copy(exampleCode(apps[0]?.id)); return toast(t('Copied!')); }
    const sv = x('[data-oa-save]');
    if (sv) {
      const box = sv.closest('[data-oa]');
      const r = await req('oauth:update', { id: sv.dataset.oaSave, name: box.querySelector('[data-oa-name]').value, redirects: box.querySelector('[data-oa-redirects]').value.split('\n') });
      if (r.error) return toast(t(r.error), 'error');
      apps = apps.map((a) => (a.id === r.app.id ? r.app : a));
      draw();
      return toast(t('Saved'));
    }
    const ts = x('[data-oa-test]');
    if (ts) {
      const a = apps.find((y) => y.id === ts.dataset.oaTest);
      if (!a?.redirects.length) return toast(t('Add a return address first.'), 'error');
      return window.open(`/connect?client_id=${encodeURIComponent(a.id)}&redirect_uri=${encodeURIComponent(a.redirects[0])}&state=test`, '_blank');
    }
    const sc = x('[data-oa-secret]');
    if (sc) {
      if (!(await confirmModal({ title: t('New secret'), body: t('The old secret stops working at once. Your site needs the new one.'), submit: t('Make a new one'), danger: true }))) return;
      const r = await req('oauth:secret', { id: sc.dataset.oaSecret });
      if (r.error) return toast(t(r.error), 'error');
      secrets[sc.dataset.oaSecret] = r.secret;
      return draw();
    }
    const dl = x('[data-oa-del]');
    if (dl) {
      if (!(await confirmModal({ title: t('Delete app'), body: t('People can no longer log in with it, and its access tokens stop working.'), submit: t('Delete'), danger: true }))) return;
      const r = await req('oauth:delete', { id: dl.dataset.oaDel });
      if (r.error) return toast(t(r.error), 'error');
      apps = apps.filter((a) => a.id !== dl.dataset.oaDel);
      return draw();
    }
  };
  draw();
  load();
}
