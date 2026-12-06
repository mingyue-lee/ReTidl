// The Developer Portal as its own website (untidl.com/developers): your applications (bots, and apps that let people
// "Log in with ReTidl"), each with its own pages (General Information, Bot, Install, Bot Builder / OAuth2), and the
// docs. Same site as the app, so you're already logged in (the same token); it talks to the server as the app does
// (dev:* for bots: server/bots.js, oauth:* for login apps: server/sso.js). The app's Settings → Developer Portal
// now only sends people here.
import { S } from './state.js';
import { connect, req } from './net.js';
import { esc, avatar, toast, copy, pickFile, readImage, lsGet, lsSet } from './util.js';
import { icon } from './icons.js';
import { modal, confirmModal, menuAt } from './ui.js';
import { t, LANG } from './i18n.js';
import { can } from './perms.js';
import './theme.js';

const BASE = '/developers';
const root = document.getElementById('dv');
let bots = [];
let apps = [];
const tokens = {};  // bot id -> token, only right after it's made
const secrets = {}; // app id -> secret, only right after it's made
let loaded = false;

// ---------------------------------------------------------------- the way in
const token = lsGet('accord.token', null);
if (!token) {
  // not logged in on this browser: ReTidl's login, then back here (app.js 'accord.next')
  root.innerHTML = `<div class="dv-gate"><div class="dv-gate-card">
    <img src="/logo-512.png" alt="" width="72" height="72"><h1>ReTidl Developer Portal</h1>
    <p>${esc(t('Make bots, build them without code, and let people log in to your site with their ReTidl account.'))}</p>
    <a class="btn btn-brand btn-block" href="/app?next=${encodeURIComponent(location.pathname)}">${esc(t('Log in with ReTidl'))}</a></div></div>`;
} else {
  const sock = connect(token);
  sock.on('connect_error', (e) => { if (e.message === 'unauthorized') { lsSet('accord.token', null); location.reload(); } });
  sock.on('ready', async (d) => {
    S.me = d.me;
    S.users = d.users || {};
    S.rels = d.relationships || {};
    S.channels = d.channels || {};
    S.servers = Object.fromEntries((d.servers || []).map((s) => [s.id, s]));
    S.view ||= {};
    if (!loaded) { await loadAll(); loaded = true; }
    render();
  });
}
async function loadAll() {
  const [a, b] = await Promise.all([req('dev:list'), Promise.race([req('oauth:list'), new Promise((ok) => setTimeout(() => ok({ apps: [] }), 8000))])]);
  bots = a.bots || [];
  apps = b.apps || [];
}

// ---------------------------------------------------------------- where we are
const go = (path) => { history.pushState(null, '', BASE + path); render(); window.scrollTo(0, 0); };
window.addEventListener('popstate', () => render());
function route() {
  const p = location.pathname.replace(/^\/developers\/?/, '').split('/').filter(Boolean);
  if (p[0] === 'applications' && p[1] && p[2]) return { page: 'app', kind: p[1], id: p[2], tab: p[3] || 'general' };
  if (p[0] === 'applications') return { page: 'apps' };
  if (p[0] === 'docs') return { page: 'docs' };
  if (p[0] === 'builder') return { page: 'builder' };
  return { page: 'home' };
}
const appOf = (kind, id) => (kind === 'bot' ? bots.find((b) => b.id === id) : apps.find((a) => a.id === id));
const allApps = () => [...bots.map((b) => ({ kind: 'bot', id: b.id, name: b.displayName, sub: t('Bot'), pic: avatar(b, 56, { frame: false }), at: b.createdAt || 0 })),
  ...apps.map((a) => ({ kind: 'login', id: a.id, name: a.name, sub: t('Log in with ReTidl'), pic: `<span class="dv-letter" style="--h:${(parseInt(a.id.slice(0, 2), 16) * 1.4) | 0}">${esc(a.name.slice(0, 1).toUpperCase())}</span>`, at: a.createdAt || 0 }))].sort((a, b) => b.at - a.at);

// ---------------------------------------------------------------- drawing
function render() {
  const r = route();
  const a = r.page === 'app' ? appOf(r.kind, r.id) : null;
  if (r.page === 'app' && !a) { history.replaceState(null, '', BASE + '/applications'); return render(); }
  document.title = (a ? `${a.displayName || a.name} · ` : '') + 'ReTidl Developer Portal';
  root.innerHTML = `<div class="dv">
    <header class="dv-top">
      <a class="dv-brand" href="${BASE}" data-go="">${icon('logo', 28)}<span>ReTidl</span><b>DEVELOPER PORTAL</b></a>
      <div class="dv-top-r">
        <button class="dv-tbtn" data-create>${icon('plus', 16)} ${esc(t('Create'))}</button>
        <a class="dv-tbtn" href="${BASE}/docs" data-go="/docs">${icon('book', 16)} ${esc(t('Docs'))}</a>
        <button class="dv-tbtn dv-lang" data-lang="${LANG === 'tr' ? 'en' : 'tr'}" title="${LANG === 'tr' ? 'English' : 'Türkçe'}">${LANG === 'tr' ? 'EN' : 'TR'}</button>
        <a class="dv-me" href="/app" title="${esc(t('Back to ReTidl'))}">${avatar(S.me, 34, { frame: false })}</a>
      </div>
    </header>
    <aside class="dv-side">${r.page === 'app' ? appSide(r, a) : `
      ${navItem('', 'dashboard', t('Home'), r.page === 'home')}
      ${navItem('/builder', 'sparkle', t('Bot Builder'), r.page === 'builder')}
      ${navItem('/applications', 'layers', t('Applications'), r.page === 'apps')}
      ${navItem('/docs', 'book', t('Documentation'), r.page === 'docs')}`}
      <a class="dv-side-back" href="/app">${icon('chevronRight', 16, 'dv-flip')} ${esc(t('Back to ReTidl'))}</a>
    </aside>
    <main class="dv-main" id="dv-main">${r.page === 'home' ? homeHTML() : r.page === 'apps' ? appsHTML() : r.page === 'docs' ? docsHTML() : r.page === 'builder' ? builderHTML() : appHTML(r, a)}</main>
  </div>`;
  if (r.page === 'app' && r.kind === 'bot' && r.tab === 'builder') import('./botbuilder.js').then((m) => m.botBuilder(document.getElementById('dv-main'), a.id, () => go(`/applications/bot/${a.id}/bot`)));
}
const navItem = (path, ic, label, on) => `<a class="dv-nav ${on ? 'on' : ''}" href="${BASE}${path}" data-go="${path}">${icon(ic, 18)}<span>${esc(label)}</span></a>`;

function homeHTML() {
  const list = allApps().slice(0, 4);
  return `<h1 class="dv-h1">${esc(t('Welcome, {name}', { name: S.me.displayName || S.me.username }))}</h1>
    <div class="dv-hero">
      <div class="dv-hero-art"><i>/</i><i>${icon('chat', 22)}</i><i>${icon('sparkle', 22)}</i></div>
      <div><span class="dv-kicker">${esc(t('No code needed'))}</span><h2>${esc(t('Build a bot with the Bot Builder'))}</h2>
        <p>${esc(t('Put blocks together: a command, what it says, buttons, forms, roles. ReTidl runs your bot for you, all day, nothing to install.'))}</p>
        <a class="btn btn-brand" href="${BASE}/builder" data-go="/builder">${icon('sparkle', 16)} ${esc(t('Open the Bot Builder'))}</a></div>
    </div>
    <div class="dv-sec-head"><h2>${esc(t('Recent activity'))}</h2><a class="dv-chip" href="${BASE}/applications" data-go="/applications">${esc(t('Applications'))} ${icon('chevronRight', 14)}</a></div>
    ${list.length ? `<div class="dv-recent">${list.map((x) => `<div class="dv-card dv-rec">${x.pic}<div class="dv-txt"><b>${esc(x.name)}</b><small>${esc(x.sub)}</small></div><a class="btn btn-brand btn-sm" href="${BASE}/applications/${x.kind}/${x.id}" data-go="/applications/${x.kind}/${x.id}">${esc(t('Open'))}</a></div>`).join('')}</div>`
      : `<div class="dv-card dv-empty">${icon('layers', 36)}<p>${esc(t("You haven't made an application yet."))}</p><button class="btn btn-brand btn-sm" data-create>${icon('plus', 14)} ${esc(t('Create'))}</button></div>`}
    <h2 class="dv-h2">${esc(t('New ways to build on ReTidl'))}</h2>
    <div class="dv-ideas">
      ${idea('bot', 'Make a bot', 'A bot is an account your program runs: it answers slash commands and buttons, writes messages and moderates.', 'Get started', 'bot')}
      ${idea('builder', 'Bot Builder, no code', 'Build a bot from blocks and ReTidl runs it for you: commands, events, buttons, forms, variables and ready-made modules.', 'Get started', 'bot')}
      ${idea('login', 'Log in with ReTidl', 'Let people log in to your site or game with their ReTidl account in two taps. You get their name, username and picture.', 'Get started', 'login')}
      ${idea('docs', 'Documentation', 'Events your bot receives, everything it can do, and how "Log in with ReTidl" works, with examples to copy.', 'Read the docs', 'docs')}
    </div>`;
}
const ART = {
  bot: `<div class="dv-art a-bot"><span class="dv-art-cmd">/hello</span><span class="dv-art-msg">${icon('logo', 16)} Hello! 👋</span></div>`,
  builder: `<div class="dv-art a-blocks"><i></i><i></i><i></i></div>`,
  login: `<div class="dv-art a-login"><span>${icon('logo', 16)} ${esc(t('Log in with ReTidl'))}</span></div>`,
  docs: `<div class="dv-art a-docs"><code>{ "event": "message" }</code></div>`,
};
const idea = (art, title, text, cta, what) => `<div class="dv-card dv-idea">${ART[art]}<div><h3>${esc(t(title))}</h3><p>${esc(t(text))}</p><button class="dv-chip" ${what === 'docs' ? 'data-go="/docs"' : `data-create-kind="${what}"`}>${esc(t(cta))}</button></div></div>`;

function builderHTML() {
  return `<h1 class="dv-h1">${esc(t('Bot Builder'))}</h1>
    <p class="dv-lead">${esc(t('Build a bot from blocks: commands, events, buttons, forms, variables and ready-made modules. ReTidl runs it for you. Pick a bot, or make a new one.'))}</p>
    <div class="dv-builder-list">
      <button class="dv-card dv-bnew" data-builder-new>${icon('plus', 26)}<b>${esc(t('New bot'))}</b><small>${esc(t('Start from an empty bot'))}</small></button>
      ${bots.map((b) => `<a class="dv-card dv-bitem" href="${BASE}/applications/bot/${b.id}/builder" data-go="/applications/bot/${b.id}/builder">${avatar(b, 48, { frame: false })}<div class="dv-txt"><b>${esc(b.displayName)}</b><small>${esc(b.builder ? t('{c} commands, {e} events', { c: b.builder.commands, e: b.builder.events }) : t('Not built yet'))}</small></div>${b.builder?.live ? `<span class="dv-status on">${esc(t('Running'))}</span>` : ''}</a>`).join('')}
    </div>`;
}
function appsHTML() {
  const list = allApps();
  return `<div class="dv-sec-head"><h1 class="dv-h1">${esc(t('Applications'))}</h1><button class="btn btn-brand" data-create>${icon('plus', 16)} ${esc(t('New Application'))}</button></div>
    <p class="dv-lead">${esc(t('Your bots, and your apps that let people log in with ReTidl.'))}</p>
    ${list.length ? `<div class="dv-grid">${list.map((x) => `<a class="dv-card dv-app" href="${BASE}/applications/${x.kind}/${x.id}" data-go="/applications/${x.kind}/${x.id}">${x.pic}<b>${esc(x.name)}</b><small>${esc(x.sub)}</small></a>`).join('')}</div>`
      : `<div class="dv-card dv-empty">${icon('layers', 36)}<p>${esc(t("You haven't made an application yet."))}</p></div>`}`;
}

// ---- one application
function appSide(r, a) {
  const tabs = r.kind === 'bot' ? [['general', 'settings', 'General Information'], ['bot', 'bot', 'Bot'], ['install', 'plus', 'Install'], ['builder', 'layers', 'Bot Builder']] : [['general', 'settings', 'General Information'], ['oauth2', 'key', 'OAuth2']];
  return `<a class="dv-nav" href="${BASE}/applications" data-go="/applications">${icon('chevronRight', 18, 'dv-flip')}<span>${esc(t('Applications'))}</span></a>
    <select class="input dv-switch" data-switch>${allApps().map((x) => `<option value="${x.kind}/${x.id}" ${x.kind === r.kind && x.id === r.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
    <div class="dv-side-title">${esc(t('Settings'))}</div>
    ${tabs.map(([k, ic, l]) => navItem(`/applications/${r.kind}/${r.id}/${k}`, ic, t(l), r.tab === k)).join('')}`;
}
function appHTML(r, a) {
  if (r.kind === 'bot') {
    if (r.tab === 'bot') return botTab(a);
    if (r.tab === 'install') return installTab(a);
    if (r.tab === 'builder') return `<div class="field-hint">${esc(t('Loading…'))}</div>`;
    return `<h1 class="dv-h1">${esc(t('General Information'))}</h1>
      <p class="dv-lead">${esc(t('What should your bot be called? What does it do? Which picture should stand for it on ReTidl? Tell us here.'))}</p>
      <div class="dv-form">
        <div class="dv-pic"><label class="field-label">${esc(t('App icon'))}</label><button class="dv-icon" data-avatar>${avatar(a, 128, { frame: false })}<span>${icon('image', 18)} ${esc(t('Change'))}</span></button><small>${esc(t('PNG, JPG, GIF or WEBP, square'))}</small></div>
        <div class="dv-fields">
          <label class="field-label">${esc(t('Name'))}</label><input class="input" data-f="name" value="${esc(a.displayName)}" maxlength="32">
          <label class="field-label">${esc(t('Description (up to 400 characters)'))}</label><p class="field-hint">${esc(t("Your description shows in the About section of your bot's profile."))}</p>
          <textarea class="input" rows="5" data-f="description" maxlength="400">${esc(a.description || '')}</textarea>
          <label class="toggle-row"><div><div class="tr-label">${esc(t('Public bot'))}</div><div class="tr-desc">${esc(t('Anyone who manages a server can find and add it. Off: only you can add it.'))}</div></div><input type="checkbox" data-f="public" ${a.public ? 'checked' : ''}><span class="switch"></span></label>
          ${idBox(t('Application ID'), a.id)}
          <label class="field-label">${esc(t('Install count'))}</label><p class="dv-stat">${icon('computer', 16)} ${esc(t('{n} servers', { n: a.servers }))} · ${icon('chat', 16)} ${esc(t('{n} commands', { n: a.commandList.length }))}</p>
          <div class="dv-save"><button class="btn btn-brand" data-save-bot>${esc(t('Save Changes'))}</button></div>
          <div class="dv-danger"><b>${esc(t('Delete application'))}</b><p>${esc(t('The bot leaves every server and its token stops working. This cannot be undone.'))}</p><button class="btn btn-grey danger-text" data-del-bot>${esc(t('Delete'))}</button></div>
        </div>
      </div>`;
  }
  if (r.tab === 'oauth2') return oauthTab(a);
  return `<h1 class="dv-h1">${esc(t('General Information'))}</h1>
    <p class="dv-lead">${esc(t('This app lets people log in to your site with their ReTidl account.'))}</p>
    <div class="dv-fields wide">
      <label class="field-label">${esc(t('Name'))}</label><input class="input" data-f="name" value="${esc(a.name)}" maxlength="40">
      ${idBox(t('Application ID (client_id)'), a.id)}
      <label class="field-label">${esc(t('Use'))}</label><p class="dv-stat">${icon('friends', 16)} ${esc(t('{n} people logged in', { n: a.users }))} · ${esc(t('{n} logins', { n: a.uses }))}</p>
      <div class="dv-save"><button class="btn btn-brand" data-save-app>${esc(t('Save Changes'))}</button></div>
      <div class="dv-danger"><b>${esc(t('Delete application'))}</b><p>${esc(t('People can no longer log in with it, and its access tokens stop working.'))}</p><button class="btn btn-grey danger-text" data-del-app>${esc(t('Delete'))}</button></div>
    </div>`;
}
const idBox = (label, v) => `<label class="field-label" lang="en">${esc(label)}</label><div class="dv-id"><code>${esc(v)}</code><button class="btn btn-brand btn-sm" data-copy="${esc(v)}">${esc(t('Copy'))}</button></div>`;
function botTab(a) {
  return `<h1 class="dv-h1">${esc(t('Bot'))}</h1>
    <p class="dv-lead">${esc(t('Your program logs in as the bot with its token. Keep it secret: anyone with it can control your bot.'))}</p>
    <div class="dv-fields wide">
      <div class="dv-botcard">${avatar(a, 64, { frame: false })}<div class="dv-txt"><b>${esc(a.displayName)}</b><small>@${esc(a.username)}</small></div><span class="dv-status ${a.online ? 'on' : ''}">${esc(t(a.online ? 'Online' : 'Offline'))}</span></div>
      <label class="field-label">${esc(t('Token'))}</label>
      ${tokens[a.id] ? `<div class="dv-id"><code>${esc(tokens[a.id])}</code><button class="btn btn-brand btn-sm" data-copy="${esc(tokens[a.id])}">${esc(t('Copy'))}</button></div><p class="field-hint">${esc(t("Copy it now: for safety it won't be shown again."))}</p>`
        : `<p class="field-hint">${esc(t('For safety the token is only shown once, when it is made. Make a new one if you lost it.'))}</p>`}
      <button class="btn btn-grey" data-reset>${esc(t('Reset Token'))}</button>
      <label class="field-label">${esc(t('Commands'))}</label>
      ${a.commandList.length ? `<div class="dp-cmds">${a.commandList.map((c) => `<span>/${esc(c.name)}</span>`).join('')}</div>` : `<p class="field-hint">${esc(t('Your bot sets its commands when it runs (commands:set), or make them in the Bot Builder.'))}</p>`}
      <button class="dp-builder" data-go="/applications/bot/${a.id}/builder">${icon('layers', 22)}<span><b>${esc(t('Bot Builder'))} <span class="dp-efsane">${icon('gem', 12)} Tide Pro</span></b><small>${esc(a.builder ? (a.builder.live ? t('Running: {c} commands, {e} events', { c: a.builder.commands, e: a.builder.events }) : a.builder.on ? t('Paused: needs Tide Pro') : t('Off: {c} commands, {e} events', { c: a.builder.commands, e: a.builder.events })) : t('Make it with blocks, no code: ReTidl runs it for you'))}</small></span>${icon('chevronRight', 18)}</button>
    </div>`;
}
function installTab(a) {
  const mine = Object.values(S.servers).filter((s) => can(s, 'manageServer'));
  return `<h1 class="dv-h1">${esc(t('Install'))}</h1>
    <p class="dv-lead">${esc(t('Add your bot to a server you manage.'))}</p>
    <div class="dv-fields wide">${mine.length ? `<div class="dv-servers">${mine.map((s) => `<div class="dv-card dv-srv">${s.icon ? `<img src="${esc(s.icon)}" alt="">` : `<span class="dv-letter" style="--h:200">${esc(s.name.slice(0, 1))}</span>`}<b>${esc(s.name)}</b>${s.members?.includes(a.id) ? `<span class="dv-chip">${icon('check', 14)} ${esc(t('Added'))}</span>` : `<button class="btn btn-brand btn-sm" data-add="${esc(s.id)}">${esc(t('Add'))}</button>`}</div>`).join('')}</div>`
      : `<div class="dv-card dv-empty"><p>${esc(t('You need a server you can manage.'))}</p></div>`}</div>`;
}
function oauthTab(a) {
  return `<h1 class="dv-h1">OAuth2</h1>
    <p class="dv-lead">${esc(t('Send people to ReTidl to log in, and they come back to one of these addresses with a code your server trades for their profile.'))}</p>
    <div class="dv-fields wide">
      ${idBox('client_id', a.id)}
      <label class="field-label">${esc(t('Client secret'))}</label>
      ${secrets[a.id] ? `<div class="dv-id"><code>${esc(secrets[a.id])}</code><button class="btn btn-brand btn-sm" data-copy="${esc(secrets[a.id])}">${esc(t('Copy'))}</button></div><p class="field-hint">${esc(t("Copy it now: for safety it won't be shown again. Keep it on your server only."))}</p>` : `<p class="field-hint">${esc(t('Shown only once, when it is made.'))}</p>`}
      <button class="btn btn-grey" data-secret>${esc(t('New secret'))}</button>
      <label class="field-label">${esc(t('Redirects'))}</label>
      <p class="field-hint">${esc(t('People can only be sent back to these exact addresses. They must start with https:// (http://localhost works for testing).'))}</p>
      <div class="dv-redirects">${(a.redirects.length ? a.redirects : ['']).map((u, i) => `<div class="dv-redir"><input class="input" data-redir value="${esc(u)}" placeholder="https://your-site.com/untidl/callback" spellcheck="false"><button class="btn btn-grey btn-sm" data-redir-rm="${i}">${icon('close', 14)}</button></div>`).join('')}</div>
      <button class="btn btn-grey btn-sm" data-redir-add>${icon('plus', 14)} ${esc(t('Add another'))}</button>
      <div class="dv-save"><button class="btn btn-brand" data-save-redirects>${esc(t('Save Changes'))}</button><button class="btn btn-grey" data-try>${icon('eye', 14)} ${esc(t('Try the login page'))}</button></div>
      <label class="field-label">${esc(t('URL generator'))}</label>
      <div class="dv-id"><code data-gen>${esc(location.origin)}/connect?client_id=${esc(a.id)}&amp;redirect_uri=${esc(encodeURIComponent(a.redirects[0] || 'https://your-site.com/untidl/callback'))}&amp;state=…</code><button class="btn btn-brand btn-sm" data-copy="${esc(`${location.origin}/connect?client_id=${a.id}&redirect_uri=${encodeURIComponent(a.redirects[0] || 'https://your-site.com/untidl/callback')}&state=`)}">${esc(t('Copy'))}</button></div>
      <p class="field-hint">${esc(t('See the Documentation for the whole flow, with code to copy.'))} <a href="${BASE}/docs" data-go="/docs">${esc(t('Docs'))}</a></p>
    </div>`;
}

// ---- documentation
let DOCS = null;
function docsHTML() {
  if (!DOCS) { Promise.all([import('./bots.js'), import('./oauthapps.js')]).then(([b, o]) => { DOCS = { ex: b.EXAMPLE, events: b.EVENTS, calls: b.CALLS, oauth: o.exampleCode }; render(); }); return `<div class="field-hint">${esc(t('Loading…'))}</div>`; }
  const sec = (id, title, body) => `<section class="dv-doc" id="${id}"><h2>${esc(title)}</h2>${body}</section>`;
  const code = (c) => `<div class="dp-code"><button class="btn btn-grey btn-sm" data-copy="${esc(c)}">${icon('copy', 14)} ${esc(t('Copy'))}</button><pre><code>${esc(c)}</code></pre></div>`;
  return `<h1 class="dv-h1">${esc(t('Documentation'))}</h1>
    <div class="dv-toc"><a href="#start">${esc(t('Getting started'))}</a><a href="#events">${esc(t('Events'))}</a><a href="#calls">${esc(t('What your bot can do'))}</a><a href="#oauth">${esc(t('Log in with ReTidl'))}</a></div>
    ${sec('start', t('Getting started'), `<ol class="dp-steps"><li>${esc(t('Make a bot and copy its token. Keep the token secret: anyone with it can control your bot.'))}</li><li>${esc(t('Add the bot to a server you manage ("Add to Server").'))}</li><li>${esc(t('Run the example below with Node.js. Your bot comes online and answers /hello.'))}</li></ol>${code(DOCS.ex())}`)}
    ${sec('events', t('Events your bot receives'), `<div class="dp-ref">${DOCS.events.map(([k, v]) => `<div><code>${esc(k)}</code><span>${esc(t(v))}</span></div>`).join('')}</div>`)}
    ${sec('calls', t('What your bot can do'), `<div class="dp-ref">${DOCS.calls.map(([k, v]) => `<div><code>${esc(k)}</code><span>${esc(t(v))}</span></div>`).join('')}</div>`)}
    ${sec('oauth', t('Log in with ReTidl'), `<p>${esc(t('Let people log in to your website or app with their ReTidl account, in two taps. You get their name, username and picture; never their password, email or messages.'))}</p>
      <div class="dp-ref"><div><code>GET /connect</code><span>client_id, redirect_uri, state → ${esc(t('back with ?code=…&state=…'))}</span></div><div><code>POST /api/oauth/token</code><span>client_id, client_secret, code, redirect_uri → access_token, user</span></div><div><code>GET /api/oauth/me</code><span>Authorization: Bearer access_token → { id, username, display_name, avatar_url, verified }</span></div></div>
      ${code(DOCS.oauth(apps[0]?.id))}`)}`;
}

// ---------------------------------------------------------------- taps
root.addEventListener('click', async (e) => {
  const x = (s) => e.target.closest(s);
  const g = x('[data-go]');
  if (g && !e.ctrlKey && !e.metaKey) { e.preventDefault(); return go(g.dataset.go); }
  const r = route();
  const a = r.page === 'app' ? appOf(r.kind, r.id) : null;
  const cp = x('[data-copy]');
  if (cp) { copy(cp.dataset.copy); return toast(t('Copied!')); }
  if (x('[data-builder-new]')) return create('bot', true);
  const lg = x('[data-lang]');
  if (lg) {
    try { const p = JSON.parse(localStorage.getItem('accord.prefs') || '{}'); p.lang = lg.dataset.lang; localStorage.setItem('accord.prefs', JSON.stringify(p)); } catch {}
    return location.reload();
  }
  const ck = x('[data-create-kind]');
  if (ck) return create(ck.dataset.createKind);
  const cr = x('[data-create]');
  if (cr) return menuAt(cr, [{ label: t('Bot'), icon: 'bot', action: () => create('bot') }, { label: t('Log in with ReTidl app'), icon: 'key', action: () => create('login') }]);
  if (x('[data-avatar]') && a) {
    const [file] = await pickFile('image/*', false, { aspect: 1, title: 'Crop Bot Picture' });
    if (!file) return;
    let data;
    try { data = (await readImage(file, 512, { square: true, keepGifUnder: 2e6, gifSquare: true })).url; } catch { return toast(t("That picture can't be used. Try a PNG or JPG."), 'error'); }
    const y = await req('dev:update', { id: a.id, avatar: data });
    if (y.error) return toast(t(y.error), 'error');
    Object.assign(a, y.bot); return render();
  }
  if (x('[data-save-bot]') && a) {
    const y = await req('dev:update', { id: a.id, name: root.querySelector('[data-f=name]').value, description: root.querySelector('[data-f=description]').value, public: root.querySelector('[data-f=public]').checked });
    if (y.error) return toast(t(y.error), 'error');
    Object.assign(a, y.bot); toast(t('Saved.')); return render();
  }
  if (x('[data-del-bot]') && a) {
    if (!(await confirmModal({ title: t('Delete bot'), body: t('The bot leaves every server and its token stops working. This cannot be undone.'), submit: t('Delete'), danger: true }))) return;
    const y = await req('dev:delete', { id: a.id });
    if (y.error) return toast(t(y.error), 'error');
    bots = bots.filter((b) => b.id !== a.id); return go('/applications');
  }
  if (x('[data-reset]') && a) {
    if (!(await confirmModal({ title: t('Reset Token'), body: t('The old token stops working at once and your bot is disconnected. Continue?'), submit: t('Reset'), danger: true }))) return;
    const y = await req('dev:token', { id: a.id });
    if (y.error) return toast(t(y.error), 'error');
    tokens[a.id] = y.token; return render();
  }
  const add = x('[data-add]');
  if (add && a) { const { addBot } = await import('./bots.js'); return addBot(add.dataset.add, a.id, async () => { await loadAll(); render(); }); }
  if (x('[data-save-app]') && a) {
    const y = await req('oauth:update', { id: a.id, name: root.querySelector('[data-f=name]').value });
    if (y.error) return toast(t(y.error), 'error');
    Object.assign(a, y.app); toast(t('Saved.')); return render();
  }
  if (x('[data-del-app]') && a) {
    if (!(await confirmModal({ title: t('Delete app'), body: t('People can no longer log in with it, and its access tokens stop working.'), submit: t('Delete'), danger: true }))) return;
    const y = await req('oauth:delete', { id: a.id });
    if (y.error) return toast(t(y.error), 'error');
    apps = apps.filter((b) => b.id !== a.id); return go('/applications');
  }
  if (x('[data-secret]') && a) {
    if (!(await confirmModal({ title: t('New secret'), body: t('The old secret stops working at once. Your site needs the new one.'), submit: t('Make a new one'), danger: true }))) return;
    const y = await req('oauth:secret', { id: a.id });
    if (y.error) return toast(t(y.error), 'error');
    secrets[a.id] = y.secret; return render();
  }
  if (x('[data-redir-add]')) { root.querySelector('.dv-redirects').insertAdjacentHTML('beforeend', `<div class="dv-redir"><input class="input" data-redir placeholder="https://your-site.com/untidl/callback" spellcheck="false"><button class="btn btn-grey btn-sm" data-redir-rm>${icon('close', 14)}</button></div>`); return; }
  const rm = x('[data-redir-rm]');
  if (rm) { rm.closest('.dv-redir').remove(); return; }
  if (x('[data-save-redirects]') && a) {
    const y = await req('oauth:update', { id: a.id, redirects: [...root.querySelectorAll('[data-redir]')].map((i) => i.value.trim()).filter(Boolean) });
    if (y.error) return toast(t(y.error), 'error');
    Object.assign(a, y.app); toast(t('Saved.')); return render();
  }
  if (x('[data-try]') && a) {
    if (!a.redirects.length) return toast(t('Add a return address first.'), 'error');
    return window.open(`/connect?client_id=${encodeURIComponent(a.id)}&redirect_uri=${encodeURIComponent(a.redirects[0])}&state=test`, '_blank');
  }
});
root.addEventListener('change', (e) => {
  if (e.target.matches('[data-switch]')) go('/applications/' + e.target.value);
});

/** a new bot or login app: its name, then its page */
function create(kind, builder = false) {
  modal({
    title: kind === 'bot' ? t('New Bot') : t('New app'), submit: t('Create'),
    body: `<label class="field-label">${esc(t('Name'))}</label><input class="input" name="n" maxlength="${kind === 'bot' ? 32 : 40}" required>
      ${kind === 'login' ? `<label class="field-label">${esc(t('Return address'))}</label><input class="input" name="r" placeholder="https://your-site.com/untidl/callback" spellcheck="false">` : ''}
      <p class="field-hint">${esc(t('By making an application you agree to the ReTidl Terms of Service.'))}</p>`,
    onSubmit: async (f) => {
      if (kind === 'bot') {
        const y = await req('dev:create', { name: f.n.value });
        if (y.error) return { error: t(y.error) };
        tokens[y.bot.id] = y.token;
        bots.unshift(y.bot);
        setTimeout(() => go(`/applications/bot/${y.bot.id}/${builder ? 'builder' : 'bot'}`), 0);
      } else {
        const y = await req('oauth:create', { name: f.n.value, redirects: f.r.value ? [f.r.value] : [] });
        if (y.error) return { error: t(y.error) };
        secrets[y.app.id] = y.secret;
        apps.unshift(y.app);
        setTimeout(() => go(`/applications/login/${y.app.id}/oauth2`), 0);
      }
    },
  });
}
