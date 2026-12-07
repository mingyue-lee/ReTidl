// UnReads ("reads", as in "I read it"): short text posts, a little app of its own inside ReTidl, with its own look.
// It opens over everything: a sign-in screen ("Log in with ReTidl ID", the accounts saved on this device), a profile to
// set up (bio, link, "Import from ReTidl"), the people you follow on ReTidl to follow here, how UnReads works, then the
// feeds. Server: server/unreads.js. Styles: .ur in app.css (light or dark with the device, not themeable on purpose).
import { S, tickHTML } from './state.js';
import { req, socket } from './net.js';
import { esc, avatar, toast, copy, haptic, readImage, pickFile, lsSet } from './util.js';
import { registerLayer } from './ui.js';
import { savedAccounts } from './profile.js';
import { t } from './i18n.js';
import { previewSlots, fillPreviews } from './linkpreview.js';

const MAX = 500;
// unreads.untidl.com: UnReads is the whole app there (no way back into ReTidl, it can't be closed)
const ALONE = document.documentElement.classList.contains('standalone-unreads');
const I = {
  logo: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 4C12.4 4 4 12.2 4 23.4c0 6 2.5 11 6.6 14.4L9 44l7.4-3.4c2.4.8 4.9 1.2 7.6 1.2 11.6 0 20-8.2 20-19.4S35.6 4 24 4Z" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linejoin="round"/><path d="M15.5 17v8.2c0 3.6 2.4 5.8 5.6 5.8s5.6-2.2 5.6-5.8V17M31.5 31V22.5c0-3 1.7-4.9 4.6-4.9" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/></svg>',
  home: '<svg viewBox="0 0 24 24"><path d="M3.5 10.5 12 3.8l8.5 6.7V20a1 1 0 0 1-1 1h-5v-6.2h-5V21h-5a1 1 0 0 1-1-1z"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="10.8" cy="10.8" r="7"/><path d="m16 16 4.8 4.8"/></svg>',
  write: '<svg viewBox="0 0 24 24"><path d="M20 12.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h6.5"/><path d="m17.3 3.7 3 3L12 15l-3.6.6.6-3.6z"/></svg>',
  heart: '<svg viewBox="0 0 24 24"><path d="M12 20.3s-8.3-4.9-8.3-11A4.6 4.6 0 0 1 12 6.7a4.6 4.6 0 0 1 8.3 2.6c0 6.1-8.3 11-8.3 11Z"/></svg>',
  user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4.2"/><path d="M4 20.5c1.3-3.8 4.3-5.6 8-5.6s6.7 1.8 8 5.6"/></svg>',
  reply: '<svg viewBox="0 0 24 24"><path d="M20.6 11.6a8.6 8.6 0 0 1-12.4 7.7L3.4 20.6l1.4-4.6a8.6 8.6 0 1 1 15.8-4.4Z"/></svg>',
  repost: '<svg viewBox="0 0 24 24"><path d="M17 3.5 20 6.5l-3 3"/><path d="M4 11.5V10a3.5 3.5 0 0 1 3.5-3.5H20"/><path d="M7 20.5 4 17.5l3-3"/><path d="M20 12.5V14a3.5 3.5 0 0 1-3.5 3.5H4"/></svg>',
  send: '<svg viewBox="0 0 24 24"><path d="M21 3 10.2 13.8"/><path d="M21 3 14.4 21l-4.2-7.2L3 9.6z"/></svg>',
  more: '<svg viewBox="0 0 24 24" class="fill"><circle cx="5.5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18.5" cy="12" r="1.6"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="m14.5 5-7 7 7 7"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="m9.5 5 7 7-7 7"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  image: '<svg viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.7"/><path d="m4 17.5 5-4.5 4 3.5 3-2.5 4 3.5"/></svg>',
  hash: '<svg viewBox="0 0 24 24"><path d="M9.5 3.5 7.5 20.5M16.5 3.5l-2 17M4 9h16.5M3.5 15H20"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg>',
  link: '<svg viewBox="0 0 24 24"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/></svg>',
  import: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M4.5 15.5v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3"/></svg>',
  people: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8.5" r="3.6"/><path d="M2.8 19.5c1-3.2 3.4-4.8 6.2-4.8s5.2 1.6 6.2 4.8"/><path d="M15.5 5.2a3.6 3.6 0 0 1 0 6.6M17.6 14.9c1.8.6 3 2.1 3.6 4.6"/></svg>',
  shield: '<svg viewBox="0 0 24 24"><path d="M12 3 4.5 6v5.5c0 4.6 3.1 8.2 7.5 9.5 4.4-1.3 7.5-4.9 7.5-9.5V6z"/></svg>',
  globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.4 3.5 5.3 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.3-3.5-8.5s1.1-6.1 3.5-8.5Z"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
};

// ------------------------------------------------------------------ small helpers
const ago = (ts) => {
  const s = Math.max(1, (Date.now() - ts) / 1000);
  if (s < 60) return t('{n}s', { n: Math.floor(s) });
  if (s < 3600) return t('{n}m', { n: Math.floor(s / 60) });
  if (s < 86400) return t('{n}h', { n: Math.floor(s / 3600) });
  if (s < 7 * 86400) return t('{n}d', { n: Math.floor(s / 86400) });
  return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(new Date(ts).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
};
const num = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'K' : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K' : String(n || 0));
const pic = (u, size) => avatar(u, size, { still: true }); // (with their frame, as everywhere in ReTidl)
const handle = (u) => esc(u?.username || '');
/** a read's text: links, @people, #hashtags and line breaks */
function richText(s) {
  const parts = [];
  const re = /(https?:\/\/[^\s<]+)|@([a-z0-9_.]{2,32})|(?<![\p{L}\p{N}_&#])#([\p{L}\p{N}_]{1,40})/giu;
  let last = 0, m;
  while ((m = re.exec(s))) {
    parts.push(esc(s.slice(last, m.index)));
    if (m[1]) { const url = m[1].replace(/[).,!?:;'"]+$/, ''); parts.push(`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url.replace(/^https?:\/\/(www\.)?/, ''))}</a>`); re.lastIndex = m.index + url.length; }
    else if (m[3]) parts.push(`<button type="button" class="ur-at ur-hash" data-tagq="#${esc(m[3])}">#${esc(m[3])}</button>`);
    else parts.push(`<button type="button" class="ur-at" data-goto="${esc(m[2].toLowerCase())}">@${esc(m[2])}</button>`);
    last = re.lastIndex;
  }
  parts.push(esc(s.slice(last)));
  return parts.join('').replace(/\n/g, '<br>');
}

/** "This read could be more popular with a topic": the popular topics to pick one; '' = Skip, null = closed */
async function askTopic() {
  const r = await Promise.race([req('reads:topics'), new Promise((ok) => setTimeout(() => ok({ topics: [] }), 4000))]);
  const list = r.topics || [];
  if (!list.length || !root) return '';
  return new Promise((done) => {
    let pick = null;
    const wrap = document.createElement('div');
    wrap.className = 'ur-tp-wrap';
    wrap.innerHTML = `<div class="ur-tp" role="dialog" aria-modal="true">
      <div class="ur-tp-ic">#</div>
      <h2>${esc(t('Add a topic?'))}</h2>
      <p>${esc(t('This read could be more popular if it was attached to a topic.'))}</p>
      <div class="ur-tp-list">${list.map((x, i) => `<button type="button" class="ur-tp-item" data-i="${i}"><b>${esc(x.tag)}</b><small>${esc(t(x.users === 1 ? '1 person posts here' : '{n} people post here', { n: num(x.users) }))}</small><span class="ur-tp-check">${I.check || '✓'}</span></button>`).join('')}</div>
      <button type="button" class="ur-btn ur-btn-dark ur-tp-go" disabled>${esc(t('Continue'))}</button>
      <button type="button" class="ur-tp-skip">${esc(t('Skip'))}</button>
    </div>`;
    const end = (v) => { wrap.remove(); done(v); };
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap) return end(null);
      const it = e.target.closest('.ur-tp-item');
      if (it) {
        pick = list[+it.dataset.i].tag;
        wrap.querySelectorAll('.ur-tp-item').forEach((b) => b.classList.toggle('on', b === it));
        wrap.querySelector('.ur-tp-go').disabled = false;
        return;
      }
      if (e.target.closest('.ur-tp-go') && pick) return end(pick);
      if (e.target.closest('.ur-tp-skip')) return end('');
    });
    root.append(wrap);
  });
}

// ------------------------------------------------------------------ state
let root = null;      // the .ur layer
let unlayer = null;
let me = null;        // { joined, profile, unread }
let screens = [];     // [{ kind, ...args, scroll }] (back goes one down)
let tab = 'home';
let feedTab = 'foryou';
let setup = null;     // joining: { bio, link, follow: Set }
const posts = new Map(); // id -> read view (one object per read, so a like shows everywhere)

/** open UnReads (to = { post } | { user } | nothing) */
export async function openUnreads(to = {}) {
  if (root) { root.remove(); unlayer?.(); }
  root = document.createElement('div');
  root.className = 'ur layer';
  if (ALONE) document.documentElement.classList.add('ur-open'); // (ReTidl itself isn't shown under it)
  root.innerHTML = `<div class="ur-splash">${I.logo}</div>`;
  (document.getElementById('layers') || document.body).append(root);
  unlayer = registerLayer({ close: () => back() });
  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  root.addEventListener('submit', onSubmit);
  // (link cards: whenever reads are drawn)
  let lpTimer = null;
  new MutationObserver(() => { clearTimeout(lpTimer); lpTimer = setTimeout(() => root && fillPreviews(root), 60); }).observe(root, { childList: true, subtree: true });
  brand(true);
  socket?.off?.('reads:reply', onReply);
  socket?.on('reads:reply', onReply);
  socket?.off?.('reads:activity', onActivity);
  socket?.on('reads:activity', onActivity);
  // (a server that hasn't been restarted since UnReads came doesn't answer: give up after 8 seconds)
  const ask = Promise.race([req('reads:me'), new Promise((ok) => setTimeout(() => ok({ error: 'UnReads is almost here. Try again in a few minutes.' }), 8000))]);
  const [r] = await Promise.all([ask, new Promise((ok) => setTimeout(ok, 450))]);
  if (!root) return;
  if (r.error) { toast(t(r.error), 'error'); return close(); }
  me = r;
  screens = [];
  if (me.unread) appIcon(true);
  if (!me.joined) return show({ kind: 'welcome' });
  tab = 'home';
  show({ kind: 'home' });
  if (to.tab === 'activity') goTab('activity');
  else if (to.post) show({ kind: 'thread', id: to.post });
  else if (to.user) show({ kind: 'user', id: to.user });
  else if (to.compose) compose();
}

// the PC app's title bar and the window's title: UnReads while it is open
let was = null;
function brand(on) {
  const tb = document.querySelector('#titlebar .tb-title');
  if (on) {
    if (!was) was = { title: document.title, tb: tb?.innerHTML };
    document.title = 'UnReads';
    if (tb) { tb.innerHTML = `<span class="tb-ur">${I.logo}</span> UnReads`; tb.classList.add('ur-title'); }
    appIcon(true);
  } else if (was) {
    document.title = was.title;
    if (tb && was.tb != null) { tb.innerHTML = was.tb; tb.classList.remove('ur-title'); }
    was = null;
    appIcon(false);
  }
}
/**
 * The app's icon while UnReads is open: the taskbar / dock and tray of the PC app (electron/main.js app:icon), and the
 * browser tab's. Drawn here from the logo: white on black, rounded, with a red dot when there's new activity.
 */
let iconWas = null;
const iconCache = new Map();
function drawIcon(size, dot) {
  const k = size + ':' + dot;
  if (iconCache.has(k)) return Promise.resolve(iconCache.get(k));
  return new Promise((ok) => {
    const svg = I.logo.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" ').replaceAll('currentColor', '#ffffff');
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement('canvas');
      cv.width = cv.height = size;
      const g = cv.getContext('2d');
      const r = size * 0.22;
      g.fillStyle = '#000';
      g.beginPath(); g.roundRect(0, 0, size, size, r); g.fill();
      g.drawImage(img, size * 0.16, size * 0.16, size * 0.68, size * 0.68);
      if (dot) { g.fillStyle = '#ff3040'; g.beginPath(); g.arc(size * 0.8, size * 0.2, size * 0.17, 0, Math.PI * 2); g.fill(); }
      const url = cv.toDataURL('image/png');
      iconCache.set(k, url);
      ok(url);
    };
    img.onerror = () => ok(null);
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}
async function appIcon(on) {
  const link = document.querySelector('link[rel="icon"]');
  if (on) {
    const dot = !!me?.unread;
    if (link && !iconWas) iconWas = { href: link.href, type: link.type };
    const [big, small] = await Promise.all([drawIcon(256, dot), drawIcon(64, dot)]);
    if (!root) return; // (closed meanwhile)
    if (big) window.accordNative?.setAppIcon?.(big);
    if (small && link) { link.type = 'image/png'; link.href = small; }
  } else {
    window.accordNative?.setAppIcon?.(null);
    if (link && iconWas) { link.href = iconWas.href; link.type = iconWas.type; }
    iconWas = null;
  }
}

// someone answered the thread that is open: it is drawn again, where it was
async function onReply(d) {
  const s = screens.at(-1);
  if (!root || s?.kind !== 'thread' || s.id !== d.parent || d.by === S.me.id) return;
  const main = root.querySelector('.ur-main');
  const y = main?.scrollTop;
  await load(s);
  if (main && y != null) main.scrollTop = y;
}
async function onSubmit(e) {
  e.preventDefault();
  const f = e.target;
  if (f.dataset.form !== 'login') return;
  const err = f.querySelector('.ur-login-err');
  const btn = f.querySelector('[type=submit]');
  if (!f.login.value.trim() || !f.password.value) { err.hidden = false; err.textContent = t('Write your username and password.'); return; }
  btn.disabled = true;
  const r = await req('reads:login', { login: f.login.value, password: f.password.value });
  btn.disabled = false;
  if (r.error) { err.hidden = false; err.textContent = t(r.error); f.password.value = ''; f.password.focus(); haptic('error'); return; }
  haptic('success');
  if (r.me) { setup = { bio: me.profile?.bio || '', link: me.profile?.link || '', follow: new Set() }; return show({ kind: 'profile-setup' }); }
  // another account: the one saved on this device, or ReTidl's own login for it (and UnReads opens again after)
  const a = savedAccounts().find((x) => x.id === r.id);
  lsSet('accord.openUnreads', 1);
  if (a) { lsSet('accord.token', a.token); return location.reload(); }
  lsSet('accord.loginPrefill', r.username);
  lsSet('accord.token', null);
  location.reload();
}

function close() {
  if (ALONE) return; // (on unreads.untidl.com there is nothing behind it)
  brand(false);
  if (screens.at(-1)?.kind === 'thread') req('reads:unwatch');
  socket?.off?.('reads:reply', onReply);
  socket?.off?.('reads:activity', onActivity);
  unlayer?.();
  unlayer = null;
  const el = root;
  root = null;
  if (!el) return;
  el.classList.add('out');
  setTimeout(() => el.remove(), 180);
}
function back() {
  if (!root) return;
  const pop = root.querySelector('.ur-menu, .ur-sheet-wrap');
  if (pop) return pop.remove();
  if (screens.length > 1) { screens.pop(); return draw(); }
  close();
}
function onActivity(d) {
  if (!me || !root) return;
  me.unread = d.unread;
  root.querySelector('[data-tab=activity]')?.classList.toggle('dot', d.unread > 0);
  appIcon(true);
}

/** a new screen on top (in the main app: a tab's root replaces the pile) */
function show(s) {
  const cur = screens.at(-1);
  // (what was on screen is kept as it is, with where it was scrolled to and how far its list had loaded: going back
  // shows it again exactly so, instead of loading it again from the top)
  const col = root.querySelector('.ur-col');
  if (cur && col) cur.saved = { html: col.innerHTML, scroll: root.querySelector('.ur-main')?.scrollTop || 0, paging: paging && paging.el?.isConnected ? { ...paging, el: null, list: paging.el.dataset.list, busy: false } : null };
  screens.push(s);
  draw(true);
}
function goTab(name) {
  tab = name;
  screens = [{ kind: name }];
  draw(true);
}

// ------------------------------------------------------------------ drawing
function draw(fresh = false) {
  if (!root) return;
  const s = screens.at(-1);
  const app = ['home', 'search', 'activity', 'me', 'thread', 'user'].includes(s.kind);
  root.classList.toggle('ur-in', app);
  root.innerHTML = app ? `
    <nav class="ur-nav">
      <button class="ur-nav-logo" data-act="top" aria-label="UnReads">${I.logo}</button>
      <div class="ur-nav-tabs">
        ${[['home', I.home, t('Home')], ['search', I.search, t('Search')], ['write', I.write, t('New read')], ['activity', I.heart, t('Activity')], ['me', I.user, t('Profile')]]
          .map(([k, ic, label]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''} ${k === 'activity' && me.unread ? 'dot' : ''}" aria-label="${esc(label)}">${ic}</button>`).join('')}
      </div>
      <button class="ur-nav-out" data-act="exit" ${ALONE ? 'hidden' : ''} aria-label="${esc(t('Back to ReTidl'))}" title="${esc(t('Back to ReTidl'))}">${I.close}</button>
    </nav>
    <main class="ur-main"><div class="ur-col">${screenHTML(s)}</div></main>` : `<main class="ur-main ur-onb"><div class="ur-col">${screenHTML(s)}</div></main>`;
  const main = root.querySelector('.ur-main');
  main.addEventListener('scroll', () => { if (main.scrollTop + main.clientHeight > main.scrollHeight - 600) more(); }, { passive: true });
  const saved = !fresh && s.saved;
  s.saved = null;
  if (saved) {
    root.querySelector('.ur-col').innerHTML = saved.html;
    paging = saved.paging ? { ...saved.paging, el: root.querySelector(`[data-list="${saved.paging.list}"]`) } : null;
    // (likes, replies… changed on the screen that was open: the reads here catch up)
    for (const id of new Set([...root.querySelectorAll('.ur-read[data-post]')].map((x) => x.dataset.post))) if (posts.has(id)) refreshRead(id);
    root.querySelectorAll('.ur-sheet-wrap, .ur-menu').forEach((x) => x.remove());
    main.scrollTop = saved.scroll;
    return;
  }
  load(s);
}

function header(title, { backBtn = true, right = '' } = {}) {
  return `<header class="ur-head">${backBtn ? `<button class="ur-back" data-act="back">${I.back}<span>${esc(t('Back'))}</span></button>` : '<span></span>'}<b>${esc(title)}</b><span class="ur-head-r">${right}</span></header>`;
}

function screenHTML(s) {
  const p = me?.profile;
  switch (s.kind) {
    // ---------------------------------------------------------- signing in and joining
    case 'welcome': {
      const others = savedAccounts().filter((a) => a.id !== S.me.id);
      return `<div class="ur-welcome">
        <div class="ur-big-logo">${I.logo}</div>
        <h1>UnReads</h1>
        <p class="ur-muted">${esc(t('Say it in a few words. Read what your people are saying.'))}</p>
        <form class="ur-login" data-form="login" autocomplete="on">
          <div class="ur-login-title">${I.logo}<span>${esc(t('Log in with ReTidl ID'))}</span></div>
          <input class="ur-field-in" name="login" autocomplete="username" spellcheck="false" placeholder="${esc(t('Username or email'))}" value="${esc(S.me.username)}">
          <input class="ur-field-in" name="password" type="password" autocomplete="current-password" placeholder="${esc(t('Password'))}">
          <div class="ur-login-err" hidden></div>
          <button class="ur-btn ur-btn-big ur-btn-dark" type="submit" data-act="login-go">${esc(t('Log in'))}</button>
          <div class="ur-or"><span>${esc(t('or'))}</span></div>
          <div class="ur-login-title ur-small">${esc(t('Already logged in on this device'))}</div>
          <button type="button" class="ur-acc" data-act="login">${pic(S.me, 44)}<span><b>${esc(S.me.displayName || S.me.username)}</b><small>@${handle(S.me)} · ${esc(t('logged in'))}</small></span><i class="ur-chev">${I.next}</i></button>
          ${others.length ? `<button type="button" class="ur-link-btn" data-act="accounts">${esc(t('Switch accounts'))}</button>` : ''}
          <button type="button" class="ur-link-btn ur-muted" data-act="another">${esc(t("Don't have an ReTidl ID? Sign up"))}</button>
        </form>
        <button class="ur-link-btn ur-muted" data-act="exit">${esc(t('Not now'))}</button>
      </div>`;
    }
    case 'accounts':
      return `${header(t('Choose an account'))}
        <div class="ur-card ur-accs">
          ${[{ ...S.me, current: true }, ...savedAccounts().filter((a) => a.id !== S.me.id)].map((a) => `<button class="ur-acc" data-act="${a.current ? 'login' : 'use-acc'}" data-id="${esc(a.id)}">${pic(a, 44)}<span><b>${esc(a.displayName || a.username)}</b><small>@${handle(a)}${a.current ? ` · ${esc(t('logged in'))}` : ''}</small></span><i class="ur-chev">${I.next}</i></button>`).join('')}
          <button class="ur-acc ur-acc-add" data-act="another"><span class="ur-plus">${I.plus}</span><span><b>${esc(t('Use another ReTidl account'))}</b><small>${esc(t('Log in or create one'))}</small></span></button>
        </div>`;
    case 'profile-setup':
      return `<header class="ur-head"><button class="ur-back" data-act="back">${I.back}<span>${esc(t('Back'))}</span></button><span></span><button class="ur-skip" data-act="setup-next">${esc(t('Skip'))}${I.next}</button></header>
        <div class="ur-onb-title"><h2>${esc(t('Profile'))}</h2><p class="ur-muted">${esc(t('Customize your UnReads profile.'))}</p></div>
        ${profileForm(setup)}
        <button class="ur-btn ur-btn-big" data-act="import">${I.import}<span>${esc(t('Import from ReTidl'))}</span></button>
        <button class="ur-btn ur-btn-big ur-btn-ghost" data-act="setup-next">${esc(t('Next'))}</button>`;
    case 'follow-setup':
      return `<header class="ur-head"><button class="ur-back" data-act="back">${I.back}<span>${esc(t('Back'))}</span></button><span></span><button class="ur-skip" data-act="setup-next">${esc(t('Next'))}${I.next}</button></header>
        <div class="ur-onb-title"><h2>${esc(t('Follow the same people you follow on ReTidl?'))}</h2><button class="ur-link-btn ur-muted" data-act="how-follow">${esc(t('How it works'))}</button></div>
        <label class="ur-search">${I.search}<input data-in="follow-q" placeholder="${esc(t('Search'))}" value="${esc(s.q || '')}"></label>
        <div class="ur-list" data-list="suggest"><div class="ur-loading"></div></div>
        <div class="ur-bottom"><button class="ur-btn ur-btn-big ur-btn-dark" data-act="follow-all">${esc(t('Follow all'))}</button></div>`;
    case 'how':
      return `<header class="ur-head"><button class="ur-back" data-act="back">${I.back}<span>${esc(t('Back'))}</span></button><span></span><span></span></header>
        <div class="ur-how">
          <h2>${esc(t('How UnReads works'))}</h2>
          <div class="ur-how-row">${I.logo}<div><b>${esc(t('Powered by ReTidl'))}</b><p>${esc(t('UnReads is part of ReTidl and uses your ReTidl account: your name, username and picture come from it. Change them on ReTidl and they change here too.'))}</p></div></div>
          <div class="ur-how-row">${I.people}<div><b>${esc(t('Your own followers'))}</b><p>${esc(t('Who you follow on UnReads is separate from ReTidl. People you block on ReTidl can\'t see or answer your reads.'))}</p></div></div>
          <div class="ur-how-row">${I.shield}<div><b>${esc(t('Your data'))}</b><p>${t('By joining UnReads you agree to the {terms} and acknowledge the {privacy}. Reads are public to everyone on ReTidl.', { terms: `<a href="/terms" target="_blank">${esc(t('ReTidl Terms'))}</a>`, privacy: `<a href="/privacy" target="_blank">${esc(t('Privacy Policy'))}</a>` })}</p></div></div>
        </div>
        <div class="ur-bottom"><button class="ur-btn ur-btn-big ur-btn-dark" data-act="join">${esc(t('Join UnReads'))}</button></div>`;

    // ---------------------------------------------------------- the app
    case 'home':
      return `<div class="ur-top-logo"><button class="ur-icon-btn ur-top-out" data-act="exit" aria-label="${esc(t('Back to ReTidl'))}">${I.back}</button><span data-act="top">${I.logo}</span><span class="ur-top-sp"></span></div>
        <div class="ur-feedtabs"><button data-feed="foryou" class="${feedTab === 'foryou' ? 'on' : ''}">${esc(t('For you'))}</button><button data-feed="following" class="${feedTab === 'following' ? 'on' : ''}">${esc(t('Following'))}</button></div>
        <button class="ur-start" data-act="write">${pic(S.me, 36)}<span class="ur-muted">${esc(t("What's new?"))}</span><span class="ur-btn ur-btn-sm">${esc(t('Post'))}</span></button>
        <div class="ur-list" data-list="feed"><div class="ur-loading"></div></div>`;
    case 'search':
      return `${header(t('Search'), { backBtn: screens.length > 1 })}
        <label class="ur-search">${I.search}<input data-in="search-q" placeholder="${esc(t('Search people, topics and reads'))}" value="${esc(s.q || '')}" autocomplete="off"></label>
        <div class="ur-list" data-list="search"><div class="ur-loading"></div></div>`;
    case 'activity':
      return `${header(t('Activity'), { backBtn: false })}<div class="ur-list" data-list="activity"><div class="ur-loading"></div></div>`;
    case 'me':
    case 'user':
      return `${s.kind === 'user' ? header('', { right: '' }) : `<header class="ur-head"><span></span><b></b><span class="ur-head-r"><button class="ur-icon-btn" data-act="exit" title="${esc(t('Back to ReTidl'))}">${I.close}</button></span></header>`}
        <div data-slot="profile"><div class="ur-loading"></div></div>`;
    case 'thread':
      return `${header(t('Thread'))}<div data-slot="thread"><div class="ur-loading"></div></div>`;
    default:
      return '';
  }
}

function profileForm(v) {
  return `<div class="ur-card ur-form">
    <div class="ur-field"><div><label>${esc(t('Name'))}</label><div class="ur-locked">${I.lock}<span>${esc(S.me.displayName || S.me.username)} (@${handle(S.me)})</span></div></div>${pic(S.me, 48)}</div>
    <div class="ur-field"><div><label for="ur-bio">${esc(t('Bio'))}</label><textarea id="ur-bio" data-in="bio" rows="1" maxlength="150" placeholder="+ ${esc(t('Write bio'))}">${esc(v.bio || '')}</textarea></div></div>
    <div class="ur-field"><div><label for="ur-link">${esc(t('Link'))}</label><input id="ur-link" data-in="link" maxlength="120" placeholder="+ ${esc(t('Add link'))}" value="${esc(v.link || '')}" autocomplete="off" spellcheck="false"></div></div>
  </div>`;
}

// ------------------------------------------------------------------ a read
function readHTML(p, { thread = false, line = false, big = false, repostBy = null } = {}) {
  if (!p) return '';
  if (p.gone) return `<div class="ur-read ur-gone">${esc(t('This read is unavailable.'))}</div>`;
  posts.set(p.id, Object.assign(posts.get(p.id) || {}, p));
  p = posts.get(p.id);
  const imgs = p.images || [];
  return `<article class="ur-read ${big ? 'big' : ''} ${line ? 'has-line' : ''}" data-post="${esc(p.id)}">
    ${repostBy ? `<div class="ur-repost-by">${I.repost}<span>${esc(repostBy.id === S.me.id ? t('You reposted') : t('{name} reposted', { name: repostBy.username }))}</span></div>` : ''}
    <div class="ur-read-side"><button class="ur-av" data-user="${esc(p.user.id)}">${pic(p.user, 36)}</button>${line ? '<span class="ur-line"></span>' : ''}</div>
    <div class="ur-read-body">
      <div class="ur-read-head"><button class="ur-name" data-user="${esc(p.user.id)}">${handle(p.user)}</button>${tickHTML(p.user)}${p.tag ? `<span class="ur-sep">›</span><button class="ur-tag" data-tagq="${esc(p.tag)}">${esc(p.tag)}</button>` : ''}<span class="ur-time" title="${esc(new Date(p.at).toLocaleString())}">${ago(p.at)}${p.edited ? ` · ${esc(t('edited'))}` : ''}</span><button class="ur-more" data-act="more" aria-label="${esc(t('More'))}">${I.more}</button></div>
      ${p.parentUser && !thread ? `<div class="ur-replying ur-muted">${esc(t('Replying to'))} <button class="ur-at" data-user="${esc(p.parentUser.id)}">@${handle(p.parentUser)}</button></div>` : ''}
      ${p.text ? `<div class="ur-text">${richText(p.text)}</div>` : ''}
      ${!imgs.length && !p.quote && p.text ? `<div class="ur-lp">${previewSlots(p.text, 1)}</div>` : ''}
      ${imgs.length ? `<div class="ur-pics n${Math.min(imgs.length, 3)}">${imgs.map((src, i) => `<button class="ur-pic" data-pic="${i}"><img src="${esc(src)}" alt="" loading="lazy" draggable="false"></button>`).join('')}</div>` : ''}
      ${p.quote ? quoteHTML(p.quote) : ''}
      <div class="ur-acts">
        <button data-act="like" class="${p.liked ? 'on' : ''}" aria-label="${esc(t('Like'))}">${I.heart}${p.likes ? `<span>${num(p.likes)}</span>` : ''}</button>
        <button data-act="reply" aria-label="${esc(t('Reply'))}">${I.reply}${p.replies ? `<span>${num(p.replies)}</span>` : ''}</button>
        <button data-act="repost" class="${p.reposted ? 'on' : ''}" aria-label="${esc(t('Repost'))}">${I.repost}${p.reposts ? `<span>${num(p.reposts)}</span>` : ''}</button>
        <button data-act="share" aria-label="${esc(t('Share'))}">${I.send}</button>
      </div>
      ${!big && (p.replies || p.likes) ? `<button class="ur-sum ur-muted" data-act="open">${(p.replyBy || []).length ? `<span class="ur-faces">${p.replyBy.map((u) => pic(u, 18)).join('')}</span>` : ''}${[p.replies ? t(p.replies === 1 ? '1 reply' : '{n} replies', { n: num(p.replies) }) : '', p.likes ? t(p.likes === 1 ? '1 like' : '{n} likes', { n: num(p.likes) }) : ''].filter(Boolean).join(' · ')}</button>` : ''}
    </div>
  </article>`;
}
function quoteHTML(q) {
  if (q.gone || q.more) return `<div class="ur-quote ur-muted" ${q.more ? `data-open="${esc(q.id)}"` : ''}>${esc(q.more ? t('Quoted read') : t('This read is unavailable.'))}</div>`;
  return `<div class="ur-quote" data-open="${esc(q.id)}"><div class="ur-read-head">${pic(q.user, 20)}<b>${handle(q.user)}</b>${tickHTML(q.user)}<span class="ur-time">${ago(q.at)}</span></div>${q.text ? `<div class="ur-text">${richText(q.text)}</div>` : ''}${q.images?.length ? `<img class="ur-quote-pic" src="${esc(q.images[0])}" alt="" loading="lazy">` : ''}</div>`;
}
function personRow(u, { follow = true, sub = '', on = u.iFollow } = {}) {
  return `<div class="ur-person" data-user="${esc(u.id)}">${pic(u, 40)}<span class="ur-person-txt"><b>${handle(u)}${tickHTML(u)}</b><small>${esc(sub || u.displayName || '')}</small></span>${follow && u.id !== S.me.id ? `<button class="ur-btn ur-btn-sm ${on ? 'ur-btn-ghost' : ''}" data-follow="${esc(u.id)}">${esc(on ? t('Following') : t('Follow'))}</button>` : ''}</div>`;
}
const empty = (text) => `<div class="ur-empty ur-muted">${esc(text)}</div>`;

// ------------------------------------------------------------------ loading what a screen shows
let paging = null; // { list, ev, data, next, render }
async function load(s) {
  paging = null;
  const list = (name) => root.querySelector(`[data-list="${name}"]`);
  if (s.kind === 'follow-setup') {
    s.users ||= (await req('reads:suggest')).users || [];
    return drawSuggest(s);
  }
  if (s.kind === 'home') watchFresh(s);
  if (s.kind === 'home') return startPaging(list('feed'), 'reads:feed', { tab: feedTab }, feedTab === 'following' ? t('Follow people to see their reads here.') : t('Nothing here yet. Be the first to post a read!'));
  if (s.kind === 'search') return search(s);
  if (s.kind === 'activity') {
    const r = await req('reads:activity');
    me.unread = 0;
    root.querySelector('[data-tab=activity]')?.classList.remove('dot');
    appIcon(true);
    const el = list('activity');
    if (!el) return;
    const what = { like: t('liked your read'), reply: t('replied to you'), repost: t('reposted your read'), quote: t('quoted your read'), follow: t('followed you'), mention: t('mentioned you') };
    el.innerHTML = (r.items || []).length ? r.items.map((a) => `<div class="ur-act ${a.isNew ? 'new' : ''}" ${a.post ? `data-open="${esc(a.post.id)}"` : `data-user="${esc(a.from.id)}"`}>
        <span class="ur-act-av">${pic(a.from, 40)}<i class="ur-act-ic k-${a.kind}">${{ like: I.heart, reply: I.reply, repost: I.repost, quote: I.repost, follow: I.user, mention: I.reply }[a.kind] || ''}</i></span>
        <span class="ur-act-txt"><b>${handle(a.from)}</b> <span class="ur-time">${ago(a.at)}</span><small>${esc(what[a.kind] || '')}</small>${a.post?.text ? `<span class="ur-act-post">${esc(a.post.text)}</span>` : ''}</span>
        ${a.kind === 'follow' && !a.iFollow ? `<button class="ur-btn ur-btn-sm" data-follow="${esc(a.from.id)}">${esc(t('Follow back'))}</button>` : a.post?.image ? `<img class="ur-act-pic" src="${esc(a.post.image)}" alt="">` : ''}
      </div>`).join('') : empty(t('When people like, reply to or follow you, you\'ll see it here.'));
    return;
  }
  if (s.kind === 'me' || s.kind === 'user') return drawProfile(s);
  if (s.kind === 'thread') {
    const r = await req('reads:thread', { id: s.id });
    const el = root.querySelector('[data-slot="thread"]');
    if (!el) return;
    if (r.error) { el.innerHTML = empty(t('This read is unavailable.')); return; }
    el.innerHTML = r.up.map((p) => readHTML(p, { line: true })).join('') + readHTML(r.post, { big: true, thread: true })
      + `<div class="ur-replies-title">${esc(t('Replies'))}</div>`
      + (r.replies.length ? r.replies.map((p, i) => `<div class="ur-nest" style="--d:${Math.min(p.depth || 0, 4)}">${readHTML(p, { thread: true, line: (r.replies[i + 1]?.depth || 0) > (p.depth || 0) })}</div>`).join('') : empty(t('No replies yet.')))
      + `<button class="ur-start ur-reply-start" data-act="reply-to" data-id="${esc(r.post.id)}">${pic(S.me, 30)}<span class="ur-muted">${esc(t('Reply to {name}…', { name: r.post.user.username }))}</span></button>`;
    if (s.focus) { const f = el.querySelector(`.ur-read[data-post="${CSS.escape(s.focus)}"]`); f?.classList.add('ur-flash'); f?.scrollIntoView({ block: 'center' }); s.focus = null; }
    else if (s.comments) { s.comments = false; el.querySelector('.ur-replies-title')?.scrollIntoView({ block: 'start' }); root.querySelector('.ur-main').scrollTop -= 60; }
    else if (r.up.length) el.querySelector('.ur-read.big')?.scrollIntoView({ block: 'start' });
  }
}

// ---- the feed: what was on screen is told to the server (For You puts it lower next time), and new reads since it was
// loaded show as a pill on top
const seenNow = new Set();
let seenTimer = null;
const seenWatch = typeof IntersectionObserver === 'function' ? new IntersectionObserver((list) => {
  for (const e of list) {
    if (!e.isIntersecting || e.intersectionRatio < 0.6) continue;
    const id = e.target.dataset.post;
    if (id) { seenNow.add(id); seenWatch.unobserve(e.target); }
  }
  if (seenNow.size && !seenTimer) seenTimer = setTimeout(() => { seenTimer = null; const ids = [...seenNow]; seenNow.clear(); if (ids.length) req('reads:seen', { ids }); }, 3000);
}, { threshold: [0.6] }) : null;
function watchSeen(el) { if (seenWatch) for (const r of el.querySelectorAll('.ur-read[data-post]:not([data-w])')) { r.dataset.w = '1'; seenWatch.observe(r); } }
let freshTimer = null;
function watchFresh(s) {
  clearInterval(freshTimer);
  freshTimer = setInterval(async () => {
    const cur = screens.at(-1);
    if (!root || cur !== s || !paging?.since || document.hidden) { if (!root || !screens.includes(s)) clearInterval(freshTimer); return; }
    const r = await req('reads:fresh', { since: paging.since, tab: feedTab });
    if (!(r.n > 0) || cur !== screens.at(-1)) return;
    let pill = root.querySelector('.ur-fresh');
    if (!pill) { root.querySelector('.ur-feedtabs')?.insertAdjacentHTML('afterend', '<button class="ur-fresh" data-act="fresh"></button>'); pill = root.querySelector('.ur-fresh'); }
    if (pill) pill.textContent = '↑ ' + t(r.n === 1 ? '1 new read' : '{n} new reads', { n: r.n });
  }, 40000);
}

async function startPaging(el, ev, data, none) {
  if (!el) return;
  const pg = (paging = { el, ev, data, next: 0, busy: false, none });
  await more();
  if (pg === paging && !el.querySelector('.ur-read')) el.innerHTML = empty(none);
}
async function more() {
  const pg = paging;
  if (!pg || pg.busy || pg.next === null) return;
  pg.busy = true;
  const r = await req(pg.ev, { ...pg.data, from: pg.next });
  pg.busy = false;
  if (pg !== paging || !pg.el.isConnected) return;
  pg.el.querySelector('.ur-loading')?.remove();
  if (r.error) return toast(t(r.error), 'error');
  pg.next = r.next;
  if (pg.ev === 'reads:feed' && !pg.data.from && r.now && !pg.since) pg.since = r.now;
  pg.el.insertAdjacentHTML('beforeend', r.items.map((p) => readHTML(p, { repostBy: p.repostBy })).join('') + (r.next !== null ? '<div class="ur-loading"></div>' : ''));
  if (pg.ev === 'reads:feed') watchSeen(pg.el);
}

function drawSuggest(s) {
  const el = root.querySelector('[data-list="suggest"]');
  if (!el) return;
  const q = (s.q || '').toLowerCase();
  const list = s.users.filter((u) => !q || u.username.includes(q) || (u.displayName || '').toLowerCase().includes(q));
  el.innerHTML = list.length ? list.map((u) => personRow(u, { on: setup.follow.has(u.id), sub: u.joined ? u.displayName || '' : t('Not on UnReads yet') })).join('')
    : empty(s.users.length ? t('No one found.') : t("You don't follow anyone on ReTidl yet. You can find people on UnReads later."));
}

let searchTimer = null;
async function search(s) {
  const el = root.querySelector('[data-list="search"]');
  if (!el) return;
  const r = await req('reads:search', { q: s.q || '' });
  if (!el.isConnected) return;
  if (!s.q) {
    // (the hashtags people use most this week, above the people to follow)
    const trends = r.trends?.length ? `<div class="ur-sub-title">${esc(t('Trending'))}</div><div class="ur-trends">${r.trends.map((x) => `<button type="button" class="ur-trend" data-tagq="#${esc(x.tag)}"><b>#${esc(x.tag)}</b><small>${esc(t(x.count === 1 ? '1 read' : '{n} reads', { n: num(x.count) }))}</small></button>`).join('')}</div>` : '';
    el.innerHTML = trends + (r.users?.length ? `<div class="ur-sub-title">${esc(t('Follow suggestions'))}</div>` + r.users.map((p) => personRow({ ...p.user, iFollow: p.iFollow }, { sub: `${p.user.displayName || ''}${p.followers ? ` · ${t(p.followers === 1 ? '1 follower' : '{n} followers', { n: num(p.followers) })}` : ''}` })).join('') : empty(t('Search people, topics and reads')));
    return;
  }
  if (r.tag) {
    // a hashtag's page: its name, how many reads have it, the reads
    el.innerHTML = `<div class="ur-taghead"><span class="ur-taghash">#</span><div><b>#${esc(r.tag.name)}</b><small class="ur-muted">${esc(t(r.tag.count === 1 ? '1 read' : '{n} reads', { n: num(r.tag.count) }))}</small></div></div>`
      + (r.posts.length ? r.posts.map((p) => readHTML(p)).join('') : empty(t('No reads with #{tag} yet. Be the first!', { tag: r.tag.name })));
    return;
  }
  el.innerHTML = (r.users.length ? r.users.map((p) => personRow({ ...p.user, iFollow: p.iFollow }, { sub: p.user.displayName || '' })).join('') : '')
    + (r.posts.length ? `<div class="ur-sub-title">${esc(t('Reads'))}</div>` + r.posts.map((p) => readHTML(p)).join('') : '')
    || empty(t('No results for "{q}"', { q: s.q }));
}

async function drawProfile(s) {
  const id = s.kind === 'me' ? S.me.id : s.id;
  const r = await req('reads:user', s.username ? { username: s.username } : { id });
  const el = root.querySelector('[data-slot="profile"]');
  if (!el) return;
  if (r.error) { el.innerHTML = empty(t(r.error)); return; }
  s.id = r.user.id;
  if (r.me) me.profile = r;
  const u = r.user;
  s.ptab ||= 'reads';
  el.innerHTML = `<div class="ur-prof">
      <div class="ur-prof-top"><div><h1>${esc(u.displayName || u.username)}</h1><div class="ur-prof-handle">${handle(u)}${tickHTML(u)}<span class="ur-chip">unreads</span></div></div>${pic(u, 76)}</div>
      ${r.bio ? `<div class="ur-prof-bio">${richText(r.bio)}</div>` : ''}
      <div class="ur-prof-meta ur-muted"><button data-people="followers">${esc(t(r.followers === 1 ? '1 follower' : '{n} followers', { n: num(r.followers) }))}</button>${r.link ? ` · <a href="${esc(r.link)}" target="_blank" rel="noopener noreferrer">${esc(r.link.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))}</a>` : ''}${r.followsMe && !r.me ? ` · <span>${esc(t('Follows you'))}</span>` : ''}</div>
      ${!r.joined ? `<div class="ur-note">${esc(t("{name} isn't on UnReads yet. If you follow them, you'll see their reads once they join.", { name: u.username }))}</div>` : ''}
      <div class="ur-prof-btns">${r.me
        ? `<button class="ur-btn ur-btn-ghost" data-act="edit-profile">${esc(t('Edit profile'))}</button><button class="ur-btn ur-btn-ghost" data-act="share-profile">${esc(t('Share profile'))}</button>`
        : `<button class="ur-btn ${r.iFollow ? 'ur-btn-ghost' : 'ur-btn-dark'}" data-follow="${esc(u.id)}">${esc(r.iFollow ? t('Following') : r.followsMe ? t('Follow back') : t('Follow'))}</button><button class="ur-btn ur-btn-ghost" data-act="untidl-profile">${esc(t('ReTidl profile'))}</button>`}</div>
      <div class="ur-ptabs">${[['reads', t('Reads')], ['replies', t('Replies')], ['reposts', t('Reposts')]].map(([k, l]) => `<button data-ptab="${k}" class="${s.ptab === k ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>
      ${r.me && s.ptab === 'reads' ? `<button class="ur-start" data-act="write">${pic(S.me, 36)}<span class="ur-muted">${esc(t("What's new?"))}</span><span class="ur-btn ur-btn-sm">${esc(t('Post'))}</span></button>` : ''}
      <div class="ur-list" data-list="user"><div class="ur-loading"></div></div>
    </div>`;
  startPaging(el.querySelector('[data-list="user"]'), 'reads:userposts', { id: s.id, tab: s.ptab }, s.ptab === 'replies' ? t('No replies yet.') : s.ptab === 'reposts' ? t('No reposts yet.') : r.me ? t('Your reads will show up here.') : t('No reads yet.'));
}

// ------------------------------------------------------------------ writing a read
function sheet(html, cls = '') {
  root.querySelector('.ur-sheet-wrap')?.remove();
  const w = document.createElement('div');
  w.className = 'ur-sheet-wrap';
  w.innerHTML = `<div class="ur-sheet-back" data-act="sheet-x"></div><div class="ur-sheet ${cls}">${html}</div>`;
  root.append(w);
  return w.querySelector('.ur-sheet');
}

function compose({ parent = null, quote = null, edit = null } = {}) {
  const st = { images: [], tag: '' };
  const el = sheet(`
    <header class="ur-sheet-head"><button class="ur-link-btn" data-act="sheet-x">${esc(t('Cancel'))}</button><b>${esc(edit ? t('Edit read') : parent ? t('Reply') : t('New read'))}</b><span></span></header>
    <div class="ur-sheet-body">
      ${parent ? `<div class="ur-compose-parent">${readHTML(parent, { line: true, thread: true })}</div>` : ''}
      <div class="ur-compose">
        <div class="ur-read-side">${pic(S.me, 36)}<span class="ur-line short"></span></div>
        <div class="ur-read-body">
          <div class="ur-read-head"><b>${handle(S.me)}</b>${!parent && !edit ? `<span class="ur-sep">›</span><input class="ur-tag-in" data-in="tag" maxlength="50" placeholder="${esc(t('Add a topic'))}">` : ''}</div>
          <textarea class="ur-compose-text" data-in="text" rows="2" placeholder="${esc(parent ? t('Reply to {name}…', { name: parent.user.username }) : t("What's new?"))}">${esc(edit?.text || '')}</textarea>
          <div class="ur-compose-pics"></div>
          ${quote ? quoteHTML(quote) : ''}
          ${edit ? '' : `<div class="ur-compose-tools"><button class="ur-icon-btn" data-act="add-pic" aria-label="${esc(t('Add pictures'))}">${I.image}</button></div>`}
        </div>
      </div>
    </div>
    <footer class="ur-sheet-foot"><span class="ur-muted">${esc(edit ? t('Reads can be edited for 15 minutes.') : parent ? '' : t('Anyone on ReTidl can see and reply'))}</span><span class="ur-count"></span><button class="ur-btn ur-btn-dark" data-act="send" disabled>${esc(edit ? t('Save') : t('Post'))}</button></footer>`, 'ur-composer');
  const ta = el.querySelector('textarea');
  const count = el.querySelector('.ur-count');
  const sendBtn = el.querySelector('[data-act=send]');
  const sync = () => {
    ta.style.height = 'auto';
    ta.style.height = ta.scrollHeight + 'px';
    const n = [...ta.value].length;
    count.textContent = n > MAX - 60 ? String(MAX - n) : '';
    count.classList.toggle('over', n > MAX);
    sendBtn.disabled = n > MAX || (!ta.value.trim() && !st.images.length);
  };
  const drawPics = () => {
    el.querySelector('.ur-compose-pics').innerHTML = st.images.map((src, i) => `<span class="ur-cpic"><img src="${src}" alt=""><button data-rm="${i}" aria-label="${esc(t('Remove'))}">${I.close}</button></span>`).join('');
    sync();
  };
  el.addEventListener('input', sync);
  el.addEventListener('click', async (e) => {
    const rm = e.target.closest('[data-rm]');
    if (rm) { st.images.splice(+rm.dataset.rm, 1); return drawPics(); }
    if (e.target.closest('[data-act=add-pic]')) {
      const files = (await pickFile('image/*', true)).slice(0, 4 - st.images.length);
      for (const f of files) { try { st.images.push((await readImage(f, 1600, { keepGifUnder: 3.5e6 })).url); } catch { toast(t('Could not read that picture.'), 'error'); } }
      return drawPics();
    }
    if (e.target.closest('[data-act=send]')) {
      sendBtn.disabled = true;
      let tag = el.querySelector('[data-in=tag]')?.value || '';
      // a new read without a topic: the popular ones are offered first (Continue with one, or Skip)
      if (!edit && !parent && !tag.trim()) {
        const pick = await askTopic();
        if (pick === null) { sendBtn.disabled = false; return; }
        tag = pick;
      }
      const r = edit ? await req('reads:edit', { id: edit.id, text: ta.value }) : await req('reads:post', { text: ta.value, images: st.images, tag, parent: parent?.id, quote: quote?.id });
      if (r.error) { sendBtn.disabled = false; return toast(t(r.error), 'error'); }
      haptic('success');
      root.querySelector('.ur-sheet-wrap')?.remove();
      posts.set(r.post.id, Object.assign(posts.get(r.post.id) || {}, r.post));
      if (edit) return refreshRead(r.post.id);
      if (parent) {
        const pp = posts.get(parent.id);
        if (pp) { pp.replies = (pp.replies || 0) + 1; refreshRead(pp.id); }
        const s = screens.at(-1);
        // (in its thread: drawn again with the reply, which is scrolled to; anywhere else: the thread opens on it)
        if (s.kind === 'thread' && (s.id === parent.id || root.querySelector(`[data-slot=thread] .ur-read[data-post="${CSS.escape(parent.id)}"]`))) { s.focus = r.post.id; await load(s); return root.querySelector(`.ur-read[data-post="${CSS.escape(r.post.id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
        return show({ kind: 'thread', id: parent.id, focus: r.post.id });
      }
      toast(t('Posted'));
      const s = screens.at(-1);
      if (s.kind === 'home' || s.kind === 'me') {
        const list = root.querySelector('[data-list="feed"], [data-list="user"]');
        list?.querySelector('.ur-empty')?.remove();
        list?.insertAdjacentHTML('afterbegin', readHTML(r.post));
      }
    }
  });
  sync();
  setTimeout(() => ta.focus(), 50);
}

function refreshRead(id) {
  const p = posts.get(id);
  if (!p || !root) return;
  for (const el of root.querySelectorAll(`.ur-read[data-post="${CSS.escape(id)}"]`)) {
    const n = document.createElement('div');
    n.innerHTML = readHTML(p, { big: el.classList.contains('big'), line: el.classList.contains('has-line'), thread: el.classList.contains('big') || !!el.closest('[data-slot=thread]'), repostBy: null });
    const repostLine = el.querySelector('.ur-repost-by');
    const fresh = n.firstElementChild;
    if (repostLine) fresh.prepend(repostLine);
    el.replaceWith(fresh);
  }
}

// ------------------------------------------------------------------ taps
async function onClick(e) {
  const el = e.target.closest('button, [data-open], [data-user], [data-post], a');
  if (!el || el.tagName === 'A') return;
  const act = el.dataset.act;
  const readEl = el.closest('[data-post]');
  const p = readEl && posts.get(readEl.dataset.post);

  if (el.dataset.tab) {
    if (el.dataset.tab === 'write') return compose();
    if (tab === el.dataset.tab && screens.length === 1) {
      if (tab === 'home') return draw(true); // (Home again: a fresh feed)
      root.querySelector('.ur-main').scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    return goTab(el.dataset.tab);
  }
  if (el.dataset.feed) { feedTab = el.dataset.feed; return draw(true); }
  if (el.dataset.ptab) { screens.at(-1).ptab = el.dataset.ptab; return drawProfile(screens.at(-1)); }
  if (el.dataset.follow) return follow(el);
  if (el.dataset.people) return people(screens.at(-1).id || S.me.id, el.dataset.people);
  if (el.dataset.tagq) return show({ kind: 'search', q: el.dataset.tagq });
  if (el.dataset.goto) return show({ kind: 'user', username: el.dataset.goto });
  if (el.dataset.pic && p) return import('./chat.js').then((m) => m.showImage(p.images[+el.dataset.pic]));
  if (el.dataset.user && !act) return el.dataset.user === S.me.id && tab === 'me' && screens.length === 1 ? null : show({ kind: 'user', id: el.dataset.user });
  if (el.dataset.open && !act) return show({ kind: 'thread', id: el.dataset.open });

  switch (act) {
    case 'exit': return close();
    case 'back': return back();
    case 'sheet-x': return root.querySelector('.ur-sheet-wrap')?.remove();
    case 'top': return screens.at(-1)?.kind === 'home' && screens.length === 1 ? draw(true) : root.querySelector('.ur-main')?.scrollTo({ top: 0, behavior: 'smooth' });
    case 'fresh': return draw(true);
    case 'login':
      setup = { bio: me.profile?.bio || '', link: me.profile?.link || '', follow: new Set() };
      return show({ kind: 'profile-setup' });
    case 'accounts': return show({ kind: 'accounts' });
    case 'use-acc': {
      // another account saved on this device: ReTidl switches to it and UnReads opens again
      const a = savedAccounts().find((x) => x.id === el.dataset.id);
      if (!a) return;
      lsSet('accord.openUnreads', 1);
      lsSet('accord.token', a.token);
      return location.reload();
    }
    case 'another':
      lsSet('accord.openUnreads', 1);
      lsSet('accord.token', null);
      return location.reload();
    case 'import': {
      setup.bio = (S.me.about || '').replace(/<[@#&]?[^>]*>/g, '').trim().slice(0, 150);
      const site = Object.values(S.me.socials || {}).find((v) => typeof v === 'string' && /^https?:\/\//.test(v));
      if (site && !setup.link) setup.link = site;
      haptic('success');
      toast(t('Imported from ReTidl'));
      return draw();
    }
    case 'setup-next': {
      const s = screens.at(-1);
      if (s.kind === 'profile-setup') return show({ kind: 'follow-setup' });
      return show({ kind: 'how' });
    }
    case 'how-follow': return toast(t("Everyone you follow on ReTidl and your friends. Following them here doesn't change anything on ReTidl."));
    case 'follow-all': {
      const s = screens.at(-1);
      for (const u of s.users) setup.follow.add(u.id);
      drawSuggest(s);
      return show({ kind: 'how' });
    }
    case 'join': {
      el.disabled = true;
      const r = await req('reads:join', { bio: setup.bio, link: setup.link, follow: [...setup.follow] });
      if (r.error) { el.disabled = false; return toast(t(r.error), 'error'); }
      me.joined = true;
      me.profile = r.profile;
      haptic('success');
      tab = 'home';
      feedTab = setup.follow.size ? 'following' : 'foryou';
      screens = [{ kind: 'home' }];
      root.classList.add('ur-joined');
      return draw(true);
    }
    case 'write': return compose();
    case 'reply-to': return posts.get(el.dataset.id) && compose({ parent: posts.get(el.dataset.id) });
    case 'edit-profile': return editProfile();
    case 'share-profile': copy(`${location.origin}/#unreads/@${S.me.username}`); return toast(t('Link copied'));
    case 'untidl-profile': { const id = screens.at(-1)?.id; close(); return import('./profile.js').then((m) => m.openFullProfile(id)); }
    case 'open': return p && show({ kind: 'thread', id: p.id });
  }
  if (!p) return;
  if (act === 'like') {
    const on = !p.liked;
    Object.assign(p, { liked: on, likes: p.likes + (on ? 1 : -1) });
    haptic('light');
    refreshRead(p.id);
    if (on) root.querySelector(`.ur-read[data-post="${CSS.escape(p.id)}"] [data-act=like]`)?.classList.add('pop');
    const r = await req('reads:like', { id: p.id, on });
    if (r.error) toast(t(r.error), 'error');
    Object.assign(p, r.error ? { liked: !on, likes: p.likes + (on ? -1 : 1) } : r);
    return refreshRead(p.id);
  }
  // the comment button: a read in a list opens its comments (the thread); inside the thread it answers that one
  if (act === 'reply') return readEl.closest('[data-slot=thread]') ? compose({ parent: p }) : show({ kind: 'thread', id: p.id, comments: true });
  if (act === 'repost') {
    if (p.mine) return compose({ quote: p });
    return menuFor(el, [
      { label: p.reposted ? t('Remove') : t('Repost'), icon: I.repost, danger: p.reposted, go: async () => {
        const r = await req('reads:repost', { id: p.id, on: !p.reposted });
        if (r.error) return toast(t(r.error), 'error');
        Object.assign(p, r);
        refreshRead(p.id);
        if (r.reposted) toast(t('Reposted'));
      } },
      { label: t('Quote'), icon: I.write, go: () => compose({ quote: p }) },
    ]);
  }
  if (act === 'share') { copy(`${location.origin}/reads/${p.id}`); haptic('light'); return toast(t('Link copied')); }
  if (act === 'more') {
    return menuFor(el, [
      { label: t('Copy link'), icon: I.link, go: () => { copy(`${location.origin}/reads/${p.id}`); toast(t('Link copied')); } },
      p.canEdit && { label: t('Edit'), icon: I.write, go: () => compose({ edit: p }) },
      !p.mine && { label: t('Report'), danger: true, go: () => report(p) },
      p.canDelete && { label: t('Delete'), danger: true, go: async () => {
        if (!confirm(t('Delete this read?'))) return;
        const r = await req('reads:delete', { id: p.id });
        if (r.error) return toast(t(r.error), 'error');
        root.querySelectorAll(`.ur-read[data-post="${CSS.escape(p.id)}"]`).forEach((x) => x.remove());
        if (screens.at(-1).kind === 'thread' && screens.at(-1).id === p.id) back();
      } },
    ]);
  }
  if (!act && readEl && !e.target.closest('button') && screens.at(-1).id !== p.id) show({ kind: 'thread', id: p.id });
}

function onInput(e) {
  const k = e.target.dataset.in;
  if (k === 'bio' || k === 'link') {
    if (setup) setup[k] = e.target.value;
    if (k === 'bio') { e.target.style.height = 'auto'; e.target.style.height = e.target.scrollHeight + 'px'; }
  }
  if (k === 'follow-q') { const s = screens.at(-1); s.q = e.target.value; drawSuggest(s); }
  if (k === 'search-q') {
    const s = screens.at(-1);
    s.q = e.target.value.trim();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => search(s), 250);
  }
}

function menuFor(anchor, items) {
  root.querySelector('.ur-menu')?.remove();
  const m = document.createElement('div');
  m.className = 'ur-menu';
  m.innerHTML = items.filter(Boolean).map((it, i) => `<button data-i="${i}" class="${it.danger ? 'danger' : ''}"><span>${esc(it.label)}</span>${it.icon || ''}</button>`).join('');
  root.append(m);
  const r = anchor.getBoundingClientRect();
  const w = m.offsetWidth, hgt = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px';
  m.style.top = (r.bottom + hgt + 8 > innerHeight ? Math.max(8, r.top - hgt - 6) : r.bottom + 6) + 'px';
  const list = items.filter(Boolean);
  const off = (ev) => { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener('pointerdown', off, true); } };
  setTimeout(() => document.addEventListener('pointerdown', off, true));
  m.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-i]');
    if (!b) return;
    ev.stopPropagation();
    m.remove();
    document.removeEventListener('pointerdown', off, true);
    list[+b.dataset.i].go();
  });
}

async function follow(btn) {
  const id = btn.dataset.follow;
  const s = screens.at(-1);
  if (s.kind === 'follow-setup') {
    // (joining: nothing is sent until "Join UnReads")
    if (setup.follow.has(id)) setup.follow.delete(id); else setup.follow.add(id);
    return drawSuggest(s);
  }
  const on = !/ur-btn-ghost/.test(btn.className);
  btn.disabled = true;
  const r = await req('reads:follow', { id, on });
  btn.disabled = false;
  if (r.error) return toast(t(r.error), 'error');
  haptic('light');
  btn.classList.toggle('ur-btn-ghost', r.iFollow);
  btn.classList.toggle('ur-btn-dark', !r.iFollow && btn.closest('.ur-prof-btns'));
  btn.textContent = r.iFollow ? t('Following') : t('Follow');
  if (btn.closest('.ur-prof')) drawProfile(s);
}

async function people(id, which) {
  const el = sheet(`<header class="ur-sheet-head"><button class="ur-link-btn" data-act="sheet-x">${esc(t('Close'))}</button><b>${esc(which === 'following' ? t('Following') : t('Followers'))}</b><button class="ur-link-btn" data-swap>${esc(which === 'following' ? t('Followers') : t('Following'))}</button></header><div class="ur-sheet-body"><div class="ur-list"><div class="ur-loading"></div></div></div>`);
  el.querySelector('[data-swap]').onclick = () => people(id, which === 'following' ? 'followers' : 'following');
  const r = await req('reads:people', { id, which });
  const list = el.querySelector('.ur-list');
  list.innerHTML = r.users?.length ? r.users.map((u) => personRow(u)).join('') : empty(which === 'following' ? t('Not following anyone yet.') : t('No followers yet.'));
  list.addEventListener('click', (e) => {
    const f = e.target.closest('[data-follow]');
    if (f) { e.stopPropagation(); return follow(f); }
    const u = e.target.closest('[data-user]');
    if (u) { root.querySelector('.ur-sheet-wrap')?.remove(); show({ kind: 'user', id: u.dataset.user }); }
  });
}

function editProfile() {
  const v = { bio: me.profile.bio, link: me.profile.link };
  const el = sheet(`<header class="ur-sheet-head"><button class="ur-link-btn" data-act="sheet-x">${esc(t('Cancel'))}</button><b>${esc(t('Edit profile'))}</b><button class="ur-link-btn ur-strong" data-save>${esc(t('Done'))}</button></header>
    <div class="ur-sheet-body">${profileForm(v)}<p class="ur-muted ur-small">${esc(t('Your name and picture come from ReTidl. Change them in ReTidl\'s profile settings.'))}</p>
      <button class="ur-danger-row" data-leave>${esc(t('Delete UnReads profile'))}</button></div>`);
  // (only UnReads: the reads, follows, likes and activity there; the ReTidl account is not touched)
  el.querySelector('[data-leave]').onclick = async () => {
    const { confirmModal } = await import('./ui.js');
    if (!(await confirmModal({ title: t('Delete UnReads profile?'), body: esc(t('Your reads, replies, follows, likes and UnReads activity are deleted. This cannot be undone. Your ReTidl account, messages, clips and friends are not touched.')), submit: t('Delete'), danger: true }))) return;
    const r = await req('reads:leave');
    if (r.error) return toast(t(r.error), 'error');
    root.querySelector('.ur-sheet-wrap')?.remove();
    me = { ...me, joined: false, profile: null };
    toast(t('Your UnReads profile was deleted.'));
    screens = [];
    show({ kind: 'welcome' });
  };
  el.addEventListener('input', (e) => { const k = e.target.dataset.in; if (k) { v[k] = e.target.value; e.stopPropagation(); } });
  el.querySelector('[data-save]').onclick = async () => {
    const r = await req('reads:profile:save', v);
    if (r.error) return toast(t(r.error), 'error');
    me.profile = r.profile;
    root.querySelector('.ur-sheet-wrap')?.remove();
    drawProfile(screens.at(-1));
  };
}

function report(p) {
  const el = sheet(`<header class="ur-sheet-head"><button class="ur-link-btn" data-act="sheet-x">${esc(t('Cancel'))}</button><b>${esc(t('Report'))}</b><span></span></header>
    <div class="ur-sheet-body"><p class="ur-muted">${esc(t('Why are you reporting this read? The ReTidl team will look at it.'))}</p>
    ${[t('Spam'), t('Bullying or harassment'), t('Hate speech'), t('Nudity or sexual content'), t('Violence or dangerous things'), t('False information'), t('Something else')].map((x) => `<button class="ur-report-row" data-why="${esc(x)}">${esc(x)}${I.next}</button>`).join('')}</div>`);
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-why]');
    if (!b) return;
    const r = await req('reads:report', { id: p.id, reason: b.dataset.why });
    if (r.error) return toast(t(r.error), 'error');
    root.querySelector('.ur-sheet-wrap')?.remove();
    toast(t('Thanks. The ReTidl team will look at it.'));
  });
}

/** after switching accounts to join UnReads, or a #unreads link: open it once the app is up */
export function maybeOpenFromStart() {
  const hash = location.hash.match(/^#unreads(?:\/(@?)([\w.-]+))?/);
  if (localStorage.getItem('accord.openUnreads')) {
    localStorage.removeItem('accord.openUnreads');
    return openUnreads();
  }
  if (hash) {
    history.replaceState(null, '', location.pathname + location.search);
    if (hash[1]) return openUnreads().then(() => me?.joined && show({ kind: 'user', username: hash[2] }));
    return openUnreads(hash[2] ? { post: hash[2] } : {});
  }
}

/** "UnReads is here": once for everyone, a few seconds after the app opens (once the server has UnReads) */
export async function unreadsIntro() {
  const { lsGet } = await import('./util.js');
  const key = `accord.unreadsIntro.${S.me?.id}`;
  if (!S.me || lsGet(key, false) || window.accordMobile?.shell === 'page') return;
  const ready = await Promise.race([req('reads:me'), new Promise((ok) => setTimeout(() => ok({ error: 'late' }), 8000))]);
  if (ready.error || lsGet(key, false)) return;
  // (not over another pop-up: wait for it)
  for (let i = 0; i < 40 && document.querySelector('.modal-layer, #tour, .fr-layer, .ob-layer'); i++) await new Promise((ok) => setTimeout(ok, 3000));
  if (document.querySelector('.modal-layer, #tour, .fr-layer, .ob-layer') || root) return;
  lsSet(key, true);
  const { modal } = await import('./ui.js');
  const fake = [['ipek', '#eb459e', t('just joined UnReads 👀 who else is here?')], ['miraç', '#3ba55c', t('hot take: pineapple belongs on pizza 🍍')], ['ege', '#5865f2', t('welcome to UnReads! say it in a few words ✨')]];
  const m = modal({
    cls: 'ur-intro', footer: false,
    body: `<div class="ur-intro-art">
        <div class="ur-intro-logo">${I.logo}</div>
        ${fake.map(([n, c, txt], i) => `<div class="ur-intro-card" style="--i:${i}"><span class="ur-intro-av" style="background:${c}">${esc(n[0].toUpperCase())}</span><span><b>${esc(n)}</b><small>${esc(txt)}</small><i>${I.heart}${I.reply}${I.repost}</i></span></div>`).join('')}
        <span class="ur-intro-new">${esc(t('New'))}</span>
      </div>
      <h2>${esc(t('UnReads is here'))}</h2>
      <p class="ur-intro-sub">${esc(t('A new app inside ReTidl for short posts: say what you think in 500 characters, and read what your people are saying.'))}</p>
      <div class="ur-intro-steps">
        <div style="--i:0">${I.write}<span>${esc(t('Post reads with pictures and a topic.'))}</span></div>
        <div style="--i:1">${I.heart}<span>${esc(t('Like, reply, repost and quote.'))}</span></div>
        <div style="--i:2">${I.people}<span>${esc(t('Log in with your ReTidl ID and follow the people you already follow.'))}</span></div>
      </div>
      <p class="ur-intro-where">${esc(t('Find it under Clips on the left, in the sidebar, in Sosyal on the phone, or write #unreads in a message.'))}</p>
      <div class="ur-intro-btns"><button type="button" class="btn btn-grey" data-later>${esc(t('Later'))}</button><button type="button" class="btn btn-brand" data-go>${esc(t('Open UnReads'))}</button></div>`,
    onOpen: (f) => f.addEventListener('click', (e) => {
      if (e.target.closest('[data-later]')) {
        m.close?.();
        for (const x of document.querySelectorAll('.rail-unreads, .sb-unreads')) { x.classList.add('ur-pulse'); setTimeout(() => x.classList.remove('ur-pulse'), 12000); }
      }
      if (e.target.closest('[data-go]')) { m.close?.(); openUnreads(); }
    }),
  });
}
