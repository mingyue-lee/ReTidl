// ReSpace: a pin board app of its own inside ReTidl (server/respace.js). It opens over everything, like UnReads:
// a thin rail on the left (on phones: a bar at the bottom), a search bar on top, and a masonry grid of pins. A pin opens
// big (the picture on the left, likes / comments / share / ⋯ / the board to save into and Save on the right, then who
// made it, the title, the description and the comments) with "More to explore" under it. Create: a pin (a picture with
// a title, description, link, tags and a board) or a board. Profiles: the pins someone made, and their boards.
// Styles: .rs in app.css (light or dark with the device).
import { S, uname, staffCan } from './state.js';
import { req } from './net.js';
import { esc, avatar, toast, copy, readImage } from './util.js';
import { registerLayer, modal, confirmModal } from './ui.js';
import { t, LANG } from './i18n.js';

const I = {
  logo: '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22" fill="currentColor"/><path d="M24 11c-6.4 0-11 4.6-11 10.4 0 4 2.3 6.8 5.4 7.6l-1.8 7.6c-.2.8.7 1.4 1.4.9l5.1-4.2c.3 0 .6.1.9.1 6.4 0 11-4.7 11-11.9C35 15.6 30.4 11 24 11Zm0 16.2a5.4 5.4 0 1 1 0-10.8 5.4 5.4 0 0 1 0 10.8Z" fill="#fff"/></svg>',
  home: '<svg viewBox="0 0 24 24"><path d="M3.5 10.5 12 3.8l8.5 6.7V20a1 1 0 0 1-1 1h-5v-6.2h-5V21h-5a1 1 0 0 1-1-1z"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="10.8" cy="10.8" r="7"/><path d="m16 16 4.8 4.8"/></svg>',
  boards: '<svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M11 3.5v17M11 12h9.5"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8M8 12h8"/></svg>',
  add: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M20 12H4.5M11 5.5 4.5 12l6.5 6.5"/></svg>',
  chevron: '<svg viewBox="0 0 24 24"><path d="m6 9.5 6 6 6-6"/></svg>',
  heart: '<svg viewBox="0 0 24 24"><path d="M12 20.3s-8.3-4.9-8.3-11A4.6 4.6 0 0 1 12 6.7a4.6 4.6 0 0 1 8.3 2.6c0 6.1-8.3 11-8.3 11Z"/></svg>',
  comment: '<svg viewBox="0 0 24 24"><path d="M12 3.5c4.9 0 8.5 3.5 8.5 8.2s-3.6 8.3-8.5 8.3c-1.4 0-2.7-.3-3.9-.8L3.5 20.5l1.3-4.1A8 8 0 0 1 3.5 11.7c0-4.7 3.6-8.2 8.5-8.2Z"/></svg>',
  share: '<svg viewBox="0 0 24 24"><path d="M12 15V3.8M7.5 8 12 3.5 16.5 8"/><path d="M5 12.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-6.5"/></svg>',
  more: '<svg viewBox="0 0 24 24" class="fill"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg>',
  upload: '<svg viewBox="0 0 24 24"><path d="M12 16V4.5M7 9.5l5-5 5 5"/><path d="M4.5 15.5v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3"/></svg>',
  send: '<svg viewBox="0 0 24 24"><path d="M21 3 10.2 13.8"/><path d="M21 3 14.4 21l-4.2-7.2L3 9.6z"/></svg>',
  link: '<svg viewBox="0 0 24 24"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M12 3.5c-3.6 0-6 2.5-6 5.7 0 2.2 1.3 3.7 3 4.2l-1 4.6 4-3.2c3.6 0 6-2.6 6-6.6 0-2.4-2.4-4.7-6-4.7Z"/></svg>',
  crown: '<svg viewBox="0 0 24 24"><path d="M4 17.5h16l1.2-10-5.2 4-4-6.5-4 6.5-5.2-4z"/><path d="M4.5 20.5h15"/></svg>',
  exit: '<svg viewBox="0 0 24 24"><path d="M14 4.5h4.5a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5H14"/><path d="M10 8 6 12l4 4M6 12h10"/></svg>',
};

// ------------------------------------------------------------------ helpers
const ago = (ts) => {
  const s = Math.max(1, (Date.now() - ts) / 1000);
  if (s < 3600) return t('{n}m', { n: Math.max(1, Math.floor(s / 60)) });
  if (s < 86400) return t('{n}h', { n: Math.floor(s / 3600) });
  if (s < 7 * 86400) return t('{n}d', { n: Math.floor(s / 86400) });
  if (s < 30 * 86400) return t('{n}w', { n: Math.floor(s / (7 * 86400)) });
  if (s < 365 * 86400) return t('{n}mo', { n: Math.floor(s / (30 * 86400)) });
  return t('{n}y', { n: Math.floor(s / (365 * 86400)) });
};
// (the Save button once saved: 'Saved' is already used elsewhere for a list of saved things)
const SAVED = { tr: 'Kaydedildi', de: 'Gemerkt', es: 'Guardado', ja: '保存済み', ko: '저장됨', ru: 'Сохранено', zh: '已保存' };
const savedWord = () => SAVED[LANG] || t('Saved');
const saveLabel = (on) => (on ? savedWord() : t('Save'));
const num = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'K' : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K' : String(n || 0));
const pic = (u, size) => avatar(u, size, { frame: false, still: true });
const phone = () => matchMedia('(max-width: 700px)').matches;
const linkOf = (id) => `${location.origin}/#respace/pin/${id}`;
const domain = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
/** a description: links and #tags */
const rich = (s) => esc(s).replace(/(https?:\/\/[^\s<]+)/g, (m) => `<a href="${m}" target="_blank" rel="noopener noreferrer">${m.replace(/^https?:\/\/(www\.)?/, '')}</a>`)
  .replace(/(^|\s)#([\p{L}\p{N}_]{2,30})/gu, (_, a, tag) => `${a}<button type="button" class="rs-tagl" data-a="tag" data-tag="${tag}">#${tag}</button>`).replace(/\n/g, '<br>');

// ------------------------------------------------------------------ state
let root = null;
let unlayer = null;
let me = { boards: [], last: null };
let screens = [];          // [{ kind, el, ...}] (the top one is on screen; going back shows the one under it as it was)
const pins = new Map();    // id -> pin view (one object per pin, so a like or a save shows everywhere)
const keep = (p) => { const old = pins.get(p.id); if (old) { Object.assign(old, p); return old; } pins.set(p.id, p); return p; };
const lastBoard = () => me.boards.find((b) => b.id === me.last) || me.boards[0] || null;

/** open ReSpace (to = { pin } | { user } | { board } | nothing) */
export async function openRespace(to = {}) {
  if (!root) {
    root = document.createElement('div');
    root.className = 'rs layer';
    root.innerHTML = `
      <nav class="rs-rail">
        <button type="button" class="rs-logo" data-a="home" aria-label="ReSpace">${I.logo}</button>
        <button type="button" class="rs-nav on" data-nav="home" data-a="home" data-tip="${esc(t('Home'))}">${I.home}</button>
        <button type="button" class="rs-nav" data-nav="search" data-a="search" data-tip="${esc(t('Search'))}">${I.search}</button>
        <button type="button" class="rs-nav" data-nav="create" data-a="create" data-tip="${esc(t('Create'))}">${I.plus}</button>
        <button type="button" class="rs-nav" data-nav="me" data-a="me" data-tip="${esc(t('Profile'))}"><span class="rs-me">${pic(S.me, 26)}</span></button>
        <button type="button" class="rs-nav rs-kdnav" data-nav="kingdom" data-a="kingdom" data-tip="${esc(t('Kingdom of ReTidl'))}">${I.crown}</button>
        <span class="rs-gap"></span>
        <button type="button" class="rs-nav rs-exit" data-a="exit" data-tip="${esc(t('Back to ReTidl'))}">${I.exit}</button>
      </nav>
      <div class="rs-main">
        <header class="rs-top">
          <form class="rs-search" data-search><span>${I.search}</span><input name="q" type="search" maxlength="80" placeholder="${esc(t('Search'))}" autocomplete="off"><button type="button" class="rs-sx" data-a="clear" aria-label="${esc(t('Clear'))}">${I.close}</button></form>
          <button type="button" class="rs-topme" data-a="me">${pic(S.me, 32)}</button>
        </header>
        <div class="rs-stack"></div>
      </div>`;
    (document.getElementById('layers') || document.body).append(root);
    unlayer = registerLayer({ close: () => back() });
    root.addEventListener('click', onClick);
    root.addEventListener('submit', onSubmit);
    screens = [];
    const r = await req('rs:me');
    if (!root) return;
    if (r.error) { toast(t(r.error), 'error'); return close(); }
    me = r;
    show({ kind: 'home' });
  }
  if (to.pin) openPin(to.pin);
  else if (to.user) show({ kind: 'user', id: to.user });
  else if (to.board) show({ kind: 'board', id: to.board });
  else if (to.kingdom) show({ kind: 'kingdom', page: to.kingdom }, { rootTab: true });
}

function close() {
  unlayer?.();
  unlayer = null;
  const el = root;
  root = null;
  screens = [];
  if (/^#respace/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  if (!el) return;
  el.classList.add('out');
  setTimeout(() => el.remove(), 180);
}
function back() {
  if (!root) return;
  const pop = root.querySelector('.rs-pop, .rs-drawer, .rs-sheet-wrap');
  if (pop) return popClose();
  if (screens.length > 1) {
    screens.pop().el.remove();
    screens.at(-1).el.classList.remove('hide');
    syncNav();
    return;
  }
  close();
}
/** a new screen on top (`root`: the tabs replace everything) */
function show(s, { rootTab = false } = {}) {
  popClose();
  const stack = root.querySelector('.rs-stack');
  if (rootTab) { for (const x of screens) x.el.remove(); screens = []; }
  for (const x of screens) x.el.classList.add('hide');
  s.el = document.createElement('div');
  s.el.className = `rs-screen rs-s-${s.kind}`;
  stack.append(s.el);
  screens.push(s);
  syncNav();
  ({ home: drawHome, search: drawSearch, pin: drawPin, user: drawUser, board: drawBoard, create: drawCreate, kingdom: (x) => import('./kingdom.js').then((m) => m.drawKingdom(x, { openPin, page: x.page })) })[s.kind](s);
}
function syncNav() {
  const s = screens.at(-1);
  const tab = !s ? 'home' : s.kind === 'user' && s.id === S.me.id ? 'me' : s.kind === 'create' ? 'create' : s.kind === 'kingdom' ? 'kingdom' : s.kind === 'search' || (s.kind === 'home' && s.q) ? 'search' : s.kind === 'home' ? 'home' : '';
  root?.querySelectorAll('[data-nav]').forEach((b) => b.classList.toggle('on', b.dataset.nav === tab));
  root?.classList.toggle('rs-onpin', s?.kind === 'pin');
  root?.classList.toggle('rs-onkd', s?.kind === 'kingdom');
  if (s?.kind === 'pin') history.replaceState(null, '', '#respace/pin/' + s.id);
  else if (s?.kind === 'kingdom') history.replaceState(null, '', '#respace/kingdom' + (s.page && s.page !== 'home' ? '/' + s.page : ''));
  else if (/^#respace/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
}

// ------------------------------------------------------------------ the grid (masonry)
function cardHTML(p) {
  const ratio = Math.max(0.6, Math.min(2.2, p.h / p.w || 1));
  const b = lastBoard();
  return `<div class="rs-card" data-pin="${esc(p.id)}">
    <div class="rs-cimg" style="aspect-ratio:1/${ratio.toFixed(3)}">
      <img src="${esc(p.image)}" alt="${esc(p.title)}" loading="lazy" draggable="false">
      <div class="rs-hover">
        <div class="rs-htop">${b ? `<button type="button" class="rs-cboard" data-a="board"><span data-nt>${esc(b.name)}</span>${I.chevron}</button>` : '<span></span>'}
          <button type="button" class="rs-save ${p.saved ? 'done' : ''}" data-a="save">${esc(saveLabel(p.saved))}</button></div>
        <div class="rs-hbot">${p.link ? `<a class="rs-clink" href="${esc(p.link)}" target="_blank" rel="noopener noreferrer">${I.link}<span>${esc(domain(p.link))}</span></a>` : '<span></span>'}
          <span><button type="button" class="rs-round" data-a="share" aria-label="${esc(t('Share'))}">${I.share}</button><button type="button" class="rs-round" data-a="more" aria-label="${esc(t('More'))}">${I.more}</button></span></div>
      </div>
    </div>
    ${p.title ? `<div class="rs-cmeta"><span class="rs-ctitle" data-nt>${esc(p.title)}</span><button type="button" class="rs-cdots" data-a="more" aria-label="${esc(t('More'))}">${I.more}</button></div>` : `<div class="rs-cmeta rs-cmeta-0"><span></span><button type="button" class="rs-cdots" data-a="more" aria-label="${esc(t('More'))}">${I.more}</button></div>`}
  </div>`;
}

/**
 * A masonry grid in `host`: each pin goes into the shortest column. `more(count)` gives the next page.
 * Returns { add(list, front), remove(id), count }.
 */
function masonry(host, { list = [], more, empty = '' } = {}) {
  host.innerHTML = '<div class="rs-cols"></div><div class="rs-sentinel"></div>';
  const box = host.querySelector('.rs-cols'), sentinel = host.querySelector('.rs-sentinel');
  let all = [], cols = [], heights = [], n = 0, loading = false, done = !more;
  const count = () => { const w = host.clientWidth || root?.clientWidth || 800; return w < 520 ? 2 : Math.max(2, Math.min(8, Math.floor((w + 16) / (236 + 16)))); };
  const place = (items, front = false) => {
    if (front) return layout();
    for (const p of items) {
      let i = 0;
      for (let k = 1; k < n; k++) if (heights[k] < heights[i] - 0.01) i = k;
      cols[i].insertAdjacentHTML('beforeend', cardHTML(p));
      heights[i] += Math.max(0.6, Math.min(2.2, p.h / p.w || 1)) + (p.title ? 0.2 : 0.12);
    }
  };
  const emptyState = () => { host.querySelector('.rs-empty')?.remove(); if (!all.length && done && empty) box.insertAdjacentHTML('afterend', `<div class="rs-empty">${empty}</div>`); };
  function layout() {
    n = count();
    box.innerHTML = '';
    cols = []; heights = [];
    for (let i = 0; i < n; i++) { const c = document.createElement('div'); c.className = 'rs-col'; box.append(c); cols.push(c); heights.push(0); }
    place(all);
    emptyState();
  }
  const add = (items, front = false) => {
    const fresh = items.map(keep).filter((p) => !all.includes(p));
    if (front) all.unshift(...fresh); else all.push(...fresh);
    place(fresh, front);
    emptyState();
  };
  const load = async () => {
    if (loading || done || !host.isConnected) return;
    loading = true;
    host.classList.add('loading');
    const next = await more(all.length).catch(() => []);
    loading = false;
    host.classList.remove('loading');
    if (!next?.length) done = true;
    add(next || []);
    if (!done && sentinel.getBoundingClientRect().top < innerHeight + 600) load();
  };
  layout();
  add(list);
  const ro = new ResizeObserver(() => { if (!host.isConnected) return ro.disconnect(); if (count() !== n) layout(); });
  ro.observe(host);
  if (more) {
    const io = new IntersectionObserver((es) => { if (!host.isConnected) return io.disconnect(); if (es.some((e) => e.isIntersecting)) load(); }, { rootMargin: '900px' });
    io.observe(sentinel);
    load();
  }
  return {
    add,
    remove(id) { all = all.filter((p) => p.id !== id); layout(); },
    get count() { return all.length; },
  };
}
const feed = (args) => async (offset) => { const r = await req('rs:feed', { ...args, offset }); return r.error ? [] : r.pins; };

// ------------------------------------------------------------------ screens
function chipsHTML(s) {
  return `<div class="rs-chips"><button type="button" class="rs-chip ${s.board ? '' : 'on'}" data-a="chip" data-board="">${esc(t('All'))}</button>${me.boards.map((b) => `<button type="button" class="rs-chip ${s.board === b.id ? 'on' : ''}" data-a="chip" data-board="${esc(b.id)}" data-nt>${esc(b.name)}</button>`).join('')}</div>`;
}
function drawHome(s) {
  if (s.q) {
    s.el.innerHTML = `<div class="rs-qhead"><h2 data-nt>${esc(s.q)}</h2></div><div class="rs-grid"></div>`;
    root.querySelector('.rs-search input').value = s.q;
  } else s.el.innerHTML = `${chipsHTML(s)}<div class="rs-grid"></div>`;
  const nothing = s.q ? `<b>${esc(t('No pins found'))}</b><span>${esc(t('Try other words, or be the first to post one.'))}</span>`
    : s.board ? `<b>${esc(t('No ideas for this board yet'))}</b><span>${esc(t('Save a few more pins into it, and ideas like them show up here.'))}</span>`
      : `<b>${esc(t('ReSpace is brand new'))}</b><span>${esc(t('Be the first: post a picture you love.'))}</span><button type="button" class="rs-btn rs-red" data-a="newpin">${esc(t('Create Pin'))}</button>`;
  s.grid = masonry(s.el.querySelector('.rs-grid'), { more: feed(s.q ? { q: s.q } : s.board ? { board: s.board } : {}), empty: nothing });
}
async function drawSearch(s) {
  s.el.innerHTML = `<form class="rs-search rs-search-big" data-search><span>${I.search}</span><input name="q" type="search" maxlength="80" placeholder="${esc(t('Search for ideas'))}" autocomplete="off"></form>
    <h3 class="rs-h3">${esc(t('Ideas for you'))}</h3><div class="rs-tags"><div class="rs-loading"></div></div>`;
  if (!phone()) s.el.querySelector('input').focus();
  const r = await req('rs:tags');
  const box = s.el.querySelector('.rs-tags');
  box.innerHTML = (r.tags || []).map((x) => `<button type="button" class="rs-tagtile" data-a="tag" data-tag="${esc(x.tag)}"><img src="${esc(x.image)}" alt="" loading="lazy"><span data-nt>${esc(x.tag)}</span></button>`).join('')
    || `<div class="rs-empty"><span>${esc(t('Nothing to explore yet.'))}</span></div>`;
}

async function openPin(id) {
  show({ kind: 'pin', id });
}
async function drawPin(s) {
  s.el.innerHTML = '<div class="rs-loading"></div>';
  const r = await req('rs:pin', { id: s.id });
  if (!root || !s.el.isConnected) return;
  if (r.error) { s.el.innerHTML = `<div class="rs-empty"><b>${esc(t(r.error))}</b></div>`; return; }
  const p = keep(r.pin);
  s.follow = r.follow;
  const b = lastBoard();
  s.el.innerHTML = `
    <div class="rs-pinpage">
      <button type="button" class="rs-pback" data-a="back" aria-label="${esc(t('Back'))}">${I.back}</button>
      <article class="rs-pin" data-pin="${esc(p.id)}">
        <div class="rs-pimg" style="--r:${Math.max(0.5, Math.min(2.4, p.h / p.w || 1))}"><img src="${esc(p.image)}" alt="${esc(p.title)}">
          <button type="button" class="rs-pmback" data-a="back" aria-label="${esc(t('Back'))}">${I.back.replace('M20 12H4.5M11 5.5 4.5 12l6.5 6.5', 'm14.5 5-7 7 7 7')}</button></div>
        <div class="rs-pside">
          <div class="rs-pbar">
            <button type="button" class="rs-pact rs-plike ${p.liked ? 'on' : ''}" data-a="like">${I.heart}<b data-likes>${p.likes ? num(p.likes) : ''}</b></button>
            <button type="button" class="rs-pact" data-a="comments">${I.comment}</button>
            <button type="button" class="rs-pact" data-a="share">${I.share}</button>
            <button type="button" class="rs-pact" data-a="more">${I.more}</button>
            <span class="rs-gap"></span>
            ${b ? `<button type="button" class="rs-pboard" data-a="board"><span data-nt>${esc(b.name)}</span>${I.chevron}</button>` : ''}
            <button type="button" class="rs-btn rs-red rs-save ${p.saved ? 'done' : ''}" data-a="save">${esc(saveLabel(p.saved))}</button>
          </div>
          <div class="rs-pbody">
            ${p.link ? `<a class="rs-plink" href="${esc(p.link)}" target="_blank" rel="noopener noreferrer">${I.link}<span>${esc(domain(p.link))}</span></a>` : ''}
            ${p.title ? `<h1 class="rs-ptitle" data-nt>${esc(p.title)}</h1>` : ''}
            <div class="rs-pwho">
              <button type="button" class="rs-pwho-u" data-a="user" data-user="${esc(p.user.id)}">${pic(p.user, 40)}<span><b data-nt>${esc(uname(p.user))}</b><small>${esc(t(s.follow?.followers === 1 ? '1 follower' : '{n} followers', { n: num(s.follow?.followers || 0) }))}</small></span></button>
              ${!p.mine && s.follow?.canFollow !== false ? `<button type="button" class="rs-btn ${s.follow?.iFollow ? 'rs-dark' : 'rs-grey'}" data-a="follow">${esc(t(s.follow?.iFollow ? 'Following' : 'Follow'))}</button>` : ''}
            </div>
            ${p.desc ? `<p class="rs-pdesc" data-nt>${rich(p.desc)}</p>` : ''}
            ${p.tags.length ? `<div class="rs-ptags">${p.tags.map((x) => `<button type="button" class="rs-ptag" data-a="tag" data-tag="${esc(x)}">#${esc(x)}</button>`).join('')}</div>` : ''}
            <button type="button" class="rs-chead" data-a="togglec"><b data-ccount>${esc(t(p.comments === 1 ? '1 Comment' : '{n} Comments', { n: p.comments }))}</b>${I.chevron}</button>
            <div class="rs-clist"></div>
          </div>
          <form class="rs-cform" data-comment>
            <div class="rs-replying" hidden></div>
            <div class="rs-cbox"><input name="text" maxlength="500" placeholder="${esc(t('Add a comment'))}" autocomplete="off"><button type="submit" class="rs-csend" aria-label="${esc(t('Send'))}">${I.send}</button></div>
          </form>
        </div>
      </article>
      <h3 class="rs-h3 rs-moreh">${esc(t('More to explore'))}</h3>
      <div class="rs-grid"></div>
    </div>`;
  s.grid = masonry(s.el.querySelector('.rs-grid'), { list: r.more || [] });
  if (!phone()) loadComments(s, p, s.el.querySelector('.rs-clist'));
}

async function loadComments(s, p, box) {
  box.innerHTML = '<div class="rs-loading small"></div>';
  const r = await req('rs:comments', { id: p.id });
  s.comments = r.error ? [] : r.comments;
  drawComments(s, p, box);
  box.closest('.rs-pbody, .rs-sheet')?.classList.add('copen');
}
function drawComments(s, p, box) {
  const list = s.comments || [];
  const top = list.filter((c) => !c.replyTo);
  const one = (c, reply) => `<div class="rs-c ${reply ? 'rs-c-reply' : ''}" data-c="${esc(c.id)}">
      <button type="button" class="rs-cpic" data-a="user" data-user="${esc(c.user.id)}">${pic(c.user, reply ? 24 : 32)}</button>
      <div class="rs-cbody"><p><b data-a="user" data-user="${esc(c.user.id)}" data-nt>${esc(uname(c.user))}</b> <span data-nt>${esc(c.text)}</span></p>
        <div class="rs-cact"><small>${ago(c.at)}</small><button type="button" data-a="reply">${esc(t('Reply'))}</button>
          <button type="button" class="rs-clike ${c.liked ? 'on' : ''}" data-a="clike">${I.heart}<span>${c.likes || ''}</span></button>
          ${c.mine || p.mine ? `<button type="button" data-a="cdel">${esc(t('Delete'))}</button>` : ''}</div></div></div>`;
  box.innerHTML = top.length ? top.map((c) => one(c) + list.filter((x) => x.replyTo === c.id).map((x) => one(x, true)).join('')).join('')
    : `<div class="rs-cnone">${esc(t('No comments yet! Add one to start the conversation.'))}</div>`;
  const head = s.el.querySelector('[data-ccount]');
  if (head) head.textContent = t(list.length === 1 ? '1 Comment' : '{n} Comments', { n: list.length });
}
/** phones: the comments come up from the bottom */
function commentSheet(s, p) {
  popClose();
  const wrap = document.createElement('div');
  wrap.className = 'rs-sheet-wrap';
  wrap.innerHTML = `<div class="rs-sheet" data-pin="${esc(p.id)}"><div class="rs-grab"></div>
    <div class="rs-sheet-h"><button type="button" class="rs-sx2" data-a="popclose">${I.close}</button><b>${esc(t('What do you think?'))}</b></div>
    <div class="rs-clist"></div>
    <form class="rs-cform" data-comment><div class="rs-replying" hidden></div><div class="rs-cbox"><input name="text" maxlength="500" placeholder="${esc(t('Add a comment'))}" autocomplete="off"><button type="submit" class="rs-csend" aria-label="${esc(t('Send'))}">${I.send}</button></div></form></div>`;
  wrap.addEventListener('click', (e) => { if (e.target === wrap) popClose(); });
  root.append(wrap);
  s.sheet = wrap;
  loadComments(s, p, wrap.querySelector('.rs-clist')).then(() => { if (!s.comments.length) wrap.querySelector('.rs-clist').innerHTML = `<div class="rs-cnone">${esc(t('Write a comment, give feedback or high five to start the conversation'))}</div>`; });
}

async function drawUser(s) {
  s.el.innerHTML = '<div class="rs-loading"></div>';
  const r = await req('rs:user', { userId: s.id });
  if (!root || !s.el.isConnected) return;
  if (r.error) { s.el.innerHTML = `<div class="rs-empty"><b>${esc(t(r.error))}</b></div>`; return; }
  s.tab ||= r.me ? 'saved' : 'created';
  const f = r.follow || {};
  s.el.innerHTML = `<div class="rs-prof">
      <button type="button" class="rs-pback" data-a="back" aria-label="${esc(t('Back'))}">${I.back}</button>
      <div class="rs-ppic">${pic(r.user, 120)}</div>
      <h1 data-nt>${esc(uname(r.user))}</h1>
      <div class="rs-phandle">${I.logo}<span>@${esc(r.user.username)}</span></div>
      <div class="rs-pstats">${esc(t(f.followers === 1 ? '1 follower' : '{n} followers', { n: num(f.followers || 0) }))} · ${esc(t('{n} following', { n: num(f.following || 0) }))}</div>
      <div class="rs-pbtns"><button type="button" class="rs-btn rs-grey" data-a="shareme">${esc(t('Share'))}</button>
        ${r.me ? `<button type="button" class="rs-btn rs-grey" data-a="editme">${esc(t('Edit profile'))}</button>` : f.canFollow === false && !f.iFollow ? '' : `<button type="button" class="rs-btn ${f.iFollow ? 'rs-dark' : 'rs-red'}" data-a="follow" data-user="${esc(r.user.id)}">${esc(t(f.iFollow ? 'Following' : 'Follow'))}</button>`}</div>
      <div class="rs-ptabs"><button type="button" class="${s.tab === 'created' ? 'on' : ''}" data-a="ptab" data-tab="created">${esc(t('Created'))}</button><button type="button" class="${s.tab === 'saved' ? 'on' : ''}" data-a="ptab" data-tab="saved">${esc(t('Saved'))}</button></div>
    </div>
    <div class="rs-ptab-body"></div>`;
  s.data = r;
  drawUserTab(s);
}
function drawUserTab(s) {
  const r = s.data, box = s.el.querySelector('.rs-ptab-body');
  s.el.querySelectorAll('[data-a=ptab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === s.tab));
  if (s.tab === 'created') {
    box.innerHTML = '<div class="rs-grid"></div>';
    masonry(box.querySelector('.rs-grid'), { list: r.created, more: null, empty: r.me ? `<b>${esc(t('Nothing to show... yet!'))}</b><span>${esc(t('Pins you create will live here.'))}</span><button type="button" class="rs-btn rs-red" data-a="newpin">${esc(t('Create Pin'))}</button>` : `<b>${esc(t('Nothing to show... yet!'))}</b>` });
    return;
  }
  const boards = r.me ? me.boards : r.boards;
  box.innerHTML = `${r.me ? `<div class="rs-bbar"><button type="button" class="rs-round big" data-a="newboard" aria-label="${esc(t('Create board'))}">${I.add}</button></div>` : ''}
    <div class="rs-boards">${boards.map(boardCardHTML).join('')}</div>
    ${boards.length ? '' : `<div class="rs-empty"><b>${esc(t(r.me ? "You haven't saved any Pins yet" : 'No boards yet'))}</b>${r.me ? `<span>${esc(t('Find ideas and save them into boards.'))}</span><button type="button" class="rs-btn rs-red" data-a="home">${esc(t('Find ideas'))}</button>` : ''}</div>`}`;
}
function boardCardHTML(b) {
  const c = b.covers || [];
  return `<button type="button" class="rs-bcard" data-a="openboard" data-board="${esc(b.id)}">
    <div class="rs-bcover"><div class="rs-b1" style="${c[0] ? `background-image:url('${esc(c[0])}')` : ''}"></div><div class="rs-b2" style="${c[1] ? `background-image:url('${esc(c[1])}')` : ''}"></div><div class="rs-b3" style="${c[2] ? `background-image:url('${esc(c[2])}')` : ''}"></div></div>
    <b data-nt>${esc(b.name)}</b>${b.secret ? `<i class="rs-block">${I.lock}</i>` : ''}<small>${esc(t(b.count === 1 ? '1 Pin' : '{n} Pins', { n: b.count }))}</small></button>`;
}
async function drawBoard(s) {
  s.el.innerHTML = '<div class="rs-loading"></div>';
  const r = await req('rs:board', { id: s.id });
  if (!root || !s.el.isConnected) return;
  if (r.error) { s.el.innerHTML = `<div class="rs-empty"><b>${esc(t(r.error))}</b></div>`; return; }
  const b = r.board;
  s.tab ||= 'pins';
  s.el.innerHTML = `<div class="rs-bhead">
      <button type="button" class="rs-pback" data-a="back" aria-label="${esc(t('Back'))}">${I.back}</button>
      <h1><span data-nt>${esc(b.name)}</span>${b.secret ? `<i class="rs-block">${I.lock}</i>` : ''}${b.mine ? `<button type="button" class="rs-round" data-a="editboard" aria-label="${esc(t('Edit board'))}">${I.more}</button>` : ''}</h1>
      ${b.desc ? `<p data-nt>${esc(b.desc)}</p>` : ''}
      <button type="button" class="rs-bwho" data-a="user" data-user="${esc(b.user.id)}">${pic(b.user, 28)}<span data-nt>${esc(uname(b.user))}</span></button>
      <div class="rs-pstats">${esc(t(b.count === 1 ? '1 Pin' : '{n} Pins', { n: b.count }))}</div>
      <div class="rs-ptabs"><button type="button" class="on" data-a="btab" data-tab="pins">${esc(t('Pins'))}</button><button type="button" data-a="btab" data-tab="ideas">${esc(t('More ideas'))}</button></div>
    </div><div class="rs-grid"></div>`;
  s.board = b;
  s.pins = r.pins;
  drawBoardTab(s);
}
function drawBoardTab(s) {
  s.el.querySelectorAll('[data-a=btab]').forEach((x) => x.classList.toggle('on', x.dataset.tab === s.tab));
  const host = s.el.querySelector('.rs-grid');
  if (s.tab === 'pins') masonry(host, { list: s.pins, empty: `<b>${esc(t('There aren’t any Pins on this board yet'))}</b>${s.board.mine ? `<button type="button" class="rs-btn rs-red" data-a="home">${esc(t('Find ideas'))}</button>` : ''}` });
  else masonry(host, { more: feed({ board: s.board.id }), empty: `<b>${esc(t('No ideas for this board yet'))}</b>` });
}

// ------------------------------------------------------------------ create
function drawCreate(s) {
  s.img = null;
  const b = lastBoard();
  s.el.innerHTML = `<div class="rs-create">
    <div class="rs-create-top"><h2>${esc(t('Create Pin'))}</h2><button type="button" class="rs-btn rs-red" data-a="publish" disabled>${esc(t('Publish'))}</button></div>
    <div class="rs-create-body">
      <label class="rs-drop" data-drop>
        <input type="file" accept="image/*" hidden data-file>
        <div class="rs-drop-in"><span class="rs-drop-ic">${I.upload}</span><b>${esc(t('Choose a file or drag and drop it here'))}</b></div>
        <small>${esc(t('We recommend using high quality .jpg files less than 20 MB.'))}</small>
      </label>
      <form class="rs-form" data-create>
        <label>${esc(t('Title'))}<input class="rs-in" name="title" maxlength="100" placeholder="${esc(t('Add a title'))}"></label>
        <label>${esc(t('Description'))}<textarea class="rs-in" name="desc" rows="4" maxlength="500" placeholder="${esc(t('Add a detailed description'))}"></textarea></label>
        <label>${esc(t('Link'))}<input class="rs-in" name="link" maxlength="400" placeholder="${esc(t('Add a link'))}" inputmode="url"></label>
        <label>${esc(t('Board'))}<select class="rs-in" name="board"><option value="">${esc(t('Choose a board'))}</option>${me.boards.map((x) => `<option value="${esc(x.id)}" ${b?.id === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}<option value="+">+ ${esc(t('Create board'))}</option></select></label>
        <label>${esc(t('Tagged topics'))}<input class="rs-in" name="tags" maxlength="200" placeholder="${esc(t('Search for a tag: aesthetic, cats, wallpaper…'))}"></label>
      </form>
    </div></div>`;
  const drop = s.el.querySelector('[data-drop]'), file = s.el.querySelector('[data-file]');
  const take = async (f) => {
    if (!f || !f.type.startsWith('image/')) return;
    if (f.size > 20e6) return toast(t('That picture is too big (20 MB at most).'), 'error');
    const img = await readImage(f, 1600, { keepGifUnder: 2.5e6 }).catch(() => null);
    if (!img) return toast(t('That picture could not be read.'), 'error');
    s.img = img;
    drop.classList.add('has');
    drop.style.setProperty('--r', (img.h / img.w).toFixed(3));
    drop.querySelector('.rs-drop-in').innerHTML = `<img src="${img.url}" alt=""><button type="button" class="rs-round rs-drop-x" data-a="unpick" aria-label="${esc(t('Remove'))}">${I.close}</button>`;
    s.el.querySelector('[data-a=publish]').disabled = false;
  };
  file.onchange = () => take(file.files[0]);
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); take(e.dataTransfer.files[0]); });
  s.el.querySelector('select[name=board]').onchange = (e) => {
    if (e.target.value !== '+') return;
    e.target.value = lastBoard()?.id || '';
    newBoard(null, (nb) => { const o = new Option(nb.name, nb.id, true, true); e.target.insertBefore(o, e.target.options[1] || null); });
  };
  s.unpick = () => { s.img = null; file.value = ''; drop.classList.remove('has'); drop.querySelector('.rs-drop-in').innerHTML = `<span class="rs-drop-ic">${I.upload}</span><b>${esc(t('Choose a file or drag and drop it here'))}</b>`; s.el.querySelector('[data-a=publish]').disabled = true; };
}
async function publish(s, btn) {
  if (!s.img) return toast(t('Choose a picture first.'), 'error');
  const f = s.el.querySelector('[data-create]');
  btn.disabled = true;
  btn.textContent = t('Publishing…');
  const up = await req('clips:photo', { image: s.img.url });
  const r = up.error ? up : await req('rs:post', { image: up.url, w: s.img.w, h: s.img.h, title: f.title.value, desc: f.desc.value, link: f.link.value, tags: f.tags.value, board: f.board.value && f.board.value !== '+' ? f.board.value : '' });
  if (!root) return;
  btn.disabled = false;
  btn.textContent = t('Publish');
  if (r.error) return toast(t(r.error), 'error');
  if (f.board.value) { const b = me.boards.find((x) => x.id === f.board.value); if (b) { b.count++; b.covers = [r.pin.image, ...(b.covers || [])].slice(0, 3); me.last = b.id; } }
  toast(t('Your Pin is published!'));
  screens.pop().el.remove();
  screens.at(-1)?.el.classList.remove('hide');
  openPin(keep(r.pin).id);
}

// ------------------------------------------------------------------ saving into boards
function refreshPin(p) {
  root?.querySelectorAll(`[data-pin="${CSS.escape(p.id)}"]`).forEach((el) => {
    el.querySelectorAll('.rs-save').forEach((b) => { b.classList.toggle('done', !!p.saved); b.textContent = saveLabel(p.saved); });
    const lk = el.querySelector('.rs-plike');
    if (lk) { lk.classList.toggle('on', p.liked); lk.querySelector('[data-likes]').textContent = p.likes ? num(p.likes) : ''; }
  });
  const b = lastBoard();
  if (b) root?.querySelectorAll('.rs-cboard span, .rs-pboard span').forEach((x) => { x.textContent = b.name; });
}
async function saveTo(p, boardId) {
  const r = await req('rs:save', { id: p.id, board: boardId });
  if (r.error) return toast(t(r.error), 'error');
  p.saved = r.saved; p.saves = r.saves;
  const i = me.boards.findIndex((b) => b.id === r.board.id);
  if (i >= 0) me.boards[i] = r.board;
  me.last = r.board.id;
  refreshPin(p);
  toast(r.inBoard ? t('Saved to {name}', { name: r.board.name }) : t('Removed from {name}', { name: r.board.name }));
  return r;
}
/** Save on a pin: into the board you saved into last (no boards yet: make one); already saved: pick boards */
function quickSave(p, btn) {
  const b = lastBoard();
  if (!b) return newBoard(p);
  if (p.saved) return boardPicker(btn, p);
  saveTo(p, b.id);
}
function newBoard(p, done) {
  modal({
    title: t('Create board'), submit: t('Create'), cls: 'rs-modal',
    body: `<label class="field-label">${esc(t('Name'))}</label><input class="input" name="name" maxlength="50" placeholder="${esc(t('Like "Places to go" or "Recipes to make"'))}" autofocus>
      <label class="rs-secret"><input type="checkbox" name="secret"> <span><b>${esc(t('Keep this board secret'))}</b><small>${esc(t('So only you can see it'))}</small></span></label>`,
    onSubmit: async (f) => {
      const r = await req('rs:boardNew', { name: f.name.value, secret: f.secret.checked });
      if (r.error) return { error: t(r.error) };
      me.boards.unshift(r.board);
      me.last = r.board.id;
      if (root) root.querySelectorAll('.rs-s-home .rs-chips').forEach((c) => { const s = screens.find((x) => x.el.contains(c)); c.outerHTML = chipsHTML(s || {}); });
      const prof = screens.find((x) => x.kind === 'user' && x.data?.me);
      if (prof && prof.tab === 'saved') drawUserTab(prof);
      if (p) await saveTo(p, r.board.id);
      done?.(r.board);
    },
  });
}
async function boardPicker(anchor, p) {
  popClose();
  const pop = document.createElement('div');
  pop.className = 'rs-pop rs-picker';
  pop.innerHTML = `<b class="rs-pop-h">${esc(t('Save'))}</b><div class="rs-search rs-search-sm"><span>${I.search}</span><input type="search" placeholder="${esc(t('Search'))}" data-bq></div>
    <small class="rs-pop-sub">${esc(t('All boards'))}</small><div class="rs-blist"><div class="rs-loading small"></div></div>
    <button type="button" class="rs-pop-new" data-a="pnewboard"><span class="rs-round">${I.add}</span>${esc(t('Create board'))}</button>`;
  place(pop, anchor);
  const r = await req('rs:savedIn', { id: p.id });
  const inside = new Set(r.boards || []);
  const draw = (q = '') => {
    const list = me.boards.filter((b) => b.name.toLowerCase().includes(q.toLowerCase()));
    pop.querySelector('.rs-blist').innerHTML = list.map((b) => `<button type="button" class="rs-brow ${inside.has(b.id) ? 'in' : ''}" data-a="pickboard" data-board="${esc(b.id)}">
      <span class="rs-bthumb" style="${b.covers?.[0] ? `background-image:url('${esc(b.covers[0])}')` : ''}"></span><span class="rs-bname" data-nt>${esc(b.name)}</span>${b.secret ? `<i class="rs-block">${I.lock}</i>` : ''}
      <span class="rs-bsave">${inside.has(b.id) ? `${I.check}${esc(savedWord())}` : esc(t('Save'))}</span></button>`).join('') || `<div class="rs-cnone">${esc(t('No boards yet'))}</div>`;
  };
  draw();
  pop.querySelector('[data-bq]').oninput = (e) => draw(e.target.value);
  pop._pick = async (id) => { const x = await saveTo(p, id); if (x) { if (x.inBoard) inside.add(id); else inside.delete(id); popClose(); } };
  pop._new = () => { popClose(); newBoard(p); };
}
/** a pop-up next to `anchor` (kept on screen) */
function place(pop, anchor) {
  root.append(pop);
  if (phone()) { pop.classList.add('rs-pop-phone'); const w = document.createElement('div'); w.className = 'rs-sheet-wrap rs-pop-back'; w.onclick = popClose; root.insertBefore(w, pop); return; }
  const a = anchor.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
  let x = Math.min(innerWidth - w - 12, Math.max(12, a.left + a.width / 2 - w / 2));
  let y = a.bottom + 8;
  if (y + h > innerHeight - 12) y = Math.max(12, a.top - h - 8);
  pop.style.left = x + 'px';
  pop.style.top = y + 'px';
}
function popClose() {
  root?.querySelectorAll('.rs-pop, .rs-pop-back, .rs-drawer').forEach((x) => x.remove());
  root?.querySelectorAll('.rs-sheet-wrap').forEach((x) => { x.classList.add('out'); setTimeout(() => x.remove(), 160); });
  root?.querySelector('[data-nav=create]')?.classList.remove('open');
}

// ------------------------------------------------------------------ ⋯ menus
function pinMenu(anchor, p) {
  popClose();
  const staff = !p.mine && (staffCan('ban') || staffCan('deleteMessages'));
  const pop = document.createElement('div');
  pop.className = 'rs-pop rs-menu';
  pop.innerHTML = `<button type="button" data-m="download">${esc(t('Download image'))}</button>
    <button type="button" data-m="copy">${esc(t('Copy link'))}</button>
    ${p.mine ? `<button type="button" data-m="edit">${esc(t('Edit Pin'))}</button><button type="button" data-m="delete">${esc(t('Delete Pin'))}</button>` : `<button type="button" data-m="report">${esc(t('Report Pin'))}</button>`}
    ${staff ? `<button type="button" data-m="delete">${esc(t('Delete (staff)'))}</button>` : ''}`;
  place(pop, anchor);
  pop.onclick = async (e) => {
    const m = e.target.closest('[data-m]')?.dataset.m;
    if (!m) return;
    popClose();
    if (m === 'download') { const a = document.createElement('a'); a.href = p.image; a.download = (p.title || 'respace').replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 40) + '.' + (p.image.split('.').pop() || 'jpg'); document.body.append(a); a.click(); a.remove(); }
    if (m === 'copy') { await copy(linkOf(p.id)); toast(t('Link copied!')); }
    if (m === 'edit') editPin(p);
    if (m === 'delete') {
      if (!(await confirmModal({ title: t('Delete this Pin?'), body: t('Once you delete a Pin, you can\'t undo it!'), submit: t('Delete'), danger: true }))) return;
      const r = await req('rs:delete', { id: p.id });
      if (r.error) return toast(t(r.error), 'error');
      gone(p.id);
      toast(t('Pin deleted'));
    }
    if (m === 'report') reportPin(p);
  };
}
function gone(id) {
  pins.delete(id);
  for (const s of [...screens]) if (s.kind === 'pin' && s.id === id && screens.length > 1) { const i = screens.indexOf(s); screens.splice(i, 1); s.el.remove(); }
  screens.at(-1)?.el.classList.remove('hide');
  root?.querySelectorAll(`.rs-card[data-pin="${CSS.escape(id)}"]`).forEach((x) => x.remove());
  syncNav();
}
function editPin(p) {
  modal({
    title: t('Edit Pin'), submit: t('Save'), cls: 'rs-modal',
    body: `<label class="field-label">${esc(t('Title'))}</label><input class="input" name="title" maxlength="100" value="${esc(p.title)}">
      <label class="field-label">${esc(t('Description'))}</label><textarea class="input" name="desc" rows="4" maxlength="500">${esc(p.desc)}</textarea>
      <label class="field-label">${esc(t('Link'))}</label><input class="input" name="link" maxlength="400" value="${esc(p.link)}">
      <label class="field-label">${esc(t('Tagged topics'))}</label><input class="input" name="tags" maxlength="200" value="${esc(p.tags.join(', '))}">`,
    onSubmit: async (f) => {
      const r = await req('rs:edit', { id: p.id, title: f.title.value, desc: f.desc.value, link: f.link.value, tags: f.tags.value });
      if (r.error) return { error: t(r.error) };
      keep(r.pin);
      const s = screens.find((x) => x.kind === 'pin' && x.id === p.id);
      if (s) drawPin(s);
      root?.querySelectorAll(`.rs-card[data-pin="${CSS.escape(p.id)}"] .rs-ctitle`).forEach((x) => { x.textContent = p.title; });
    },
  });
}
function reportPin(p) {
  const why = [['inappropriate', 'Nudity or sexual content'], ['harassment', 'Bullying or harassment'], ['spam', 'Spam'], ['violence', 'Violence or self-harm'], ['other', 'Something else']];
  const m = modal({
    title: t('Report Pin'), submit: '', cancel: t('Cancel'), cls: 'rs-modal',
    body: `<div class="rs-why">${why.map(([k, l]) => `<button type="button" class="rs-whyb" data-cat="${k}">${esc(t(l))}</button>`).join('')}</div>`,
  });
  m.el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    await req('rs:report', { id: p.id });
    req('report:create', { type: 'user', userId: p.user.id, field: 'profile', category: b.dataset.cat, details: `ReSpace pin ${p.id}` });
    m.close();
    gone(p.id);
    toast(t("Thanks. You won't see it again, and ReTidl staff will look at it."));
  });
}
function editBoard(s) {
  const b = s.board;
  const m = modal({
    title: t('Edit board'), submit: t('Done'), cls: 'rs-modal',
    body: `<label class="field-label">${esc(t('Name'))}</label><input class="input" name="name" maxlength="50" value="${esc(b.name)}">
      <label class="field-label">${esc(t('Description'))}</label><textarea class="input" name="desc" rows="3" maxlength="300">${esc(b.desc)}</textarea>
      <label class="rs-secret"><input type="checkbox" name="secret" ${b.secret ? 'checked' : ''}> <span><b>${esc(t('Keep this board secret'))}</b><small>${esc(t('So only you can see it'))}</small></span></label>
      <button type="button" class="rs-delboard" data-delboard>${esc(t('Delete board'))}</button>`,
    onSubmit: async (f) => {
      const r = await req('rs:boardEdit', { id: b.id, name: f.name.value, desc: f.desc.value, secret: f.secret.checked });
      if (r.error) return { error: t(r.error) };
      const i = me.boards.findIndex((x) => x.id === b.id);
      if (i >= 0) me.boards[i] = r.board;
      drawBoard(s);
    },
  });
  m.el.querySelector('[data-delboard]').onclick = async () => {
    if (!(await confirmModal({ title: t('Delete this board?'), body: t('The board and the saves in it will be removed. The pins themselves stay on ReSpace.'), submit: t('Delete'), danger: true }))) return;
    const r = await req('rs:boardDelete', { id: b.id });
    if (r.error) return toast(t(r.error), 'error');
    m.close();
    me.boards = me.boards.filter((x) => x.id !== b.id);
    if (me.last === b.id) me.last = me.boards[0]?.id || null;
    back();
    const prof = screens.at(-1);
    if (prof?.kind === 'user' && prof.data?.me) drawUserTab(prof);
  };
}
/** Create (the rail's +): a pin or a board */
function createDrawer(anchor) {
  if (phone()) { const m = root.querySelector('.rs-drawer'); if (m) return popClose(); }
  popClose();
  const d = document.createElement('div');
  d.className = 'rs-drawer';
  d.innerHTML = `<div class="rs-drawer-h"><b>${esc(t('Create'))}</b><button type="button" class="rs-sx2" data-a="popclose">${I.close}</button></div>
    <button type="button" class="rs-drow" data-a="newpin"><span class="rs-dic">${I.pin}</span><span><b>Pin</b><small>${esc(t('Post your pictures and add links, tags and more'))}</small></span></button>
    <button type="button" class="rs-drow" data-a="newboard"><span class="rs-dic">${I.boards}</span><span><b>${esc(t('Board'))}</b><small>${esc(t('Organize a collection of your favorite Pins by creating a board'))}</small></span></button>`;
  root.append(d);
  anchor?.classList.add('open');
  if (phone()) { const w = document.createElement('div'); w.className = 'rs-sheet-wrap rs-pop-back'; w.onclick = popClose; root.insertBefore(w, d); }
}

// ------------------------------------------------------------------ events
function onSubmit(e) {
  e.preventDefault();
  const f = e.target;
  if (f.matches('[data-search]')) {
    const q = f.q.value.trim();
    if (!q) return;
    f.q.blur();
    show({ kind: 'home', q });
    return;
  }
  if (f.matches('[data-comment]')) {
    const s = screens.at(-1), p = pins.get(s?.id);
    const v = f.text.value.trim();
    if (!v || !p) return;
    f.text.value = '';
    const replyTo = f.dataset.replyTo || '';
    delete f.dataset.replyTo;
    f.querySelector('.rs-replying').hidden = true;
    req('rs:comment', { id: p.id, text: v, replyTo }).then((r) => {
      if (r.error) return toast(t(r.error), 'error');
      (s.comments ||= []).push(r.comment);
      p.comments = s.comments.length;
      const box = f.closest('.rs-sheet, .rs-pside').querySelector('.rs-clist');
      drawComments(s, p, box);
      box.closest('.rs-pbody, .rs-sheet')?.classList.add('copen');
      box.querySelector(`[data-c="${CSS.escape(r.comment.id)}"]`)?.scrollIntoView({ block: 'nearest' });
    });
  }
}

async function onClick(e) {
  const btn = e.target.closest('[data-a]');
  const card = e.target.closest('.rs-card');
  if (!btn && card && !e.target.closest('a')) return openPin(card.dataset.pin);
  if (!btn) {
    if (!e.target.closest('.rs-pop, .rs-drawer')) popClose();
    return;
  }
  const a = btn.dataset.a;
  const holder = btn.closest('[data-pin]');
  const p = holder ? pins.get(holder.dataset.pin) : null;
  const s = screens.at(-1);
  if (a !== 'pickboard' && a !== 'pnewboard' && !btn.closest('.rs-pop, .rs-drawer')) popClose();
  switch (a) {
    case 'home': return show({ kind: 'home' }, { rootTab: true });
    case 'search': if (phone()) return show({ kind: 'search' }, { rootTab: true }); root.querySelector('.rs-top input').focus(); return screens.at(-1)?.kind === 'search' || show({ kind: 'search' }, { rootTab: true });
    case 'create': return createDrawer(btn);
    case 'me': return show({ kind: 'user', id: S.me.id }, { rootTab: true });
    case 'kingdom': return show({ kind: 'kingdom' }, { rootTab: true });
    case 'exit': return close();
    case 'back': return back();
    case 'popclose': return popClose();
    case 'clear': { const i = root.querySelector('.rs-top input'); i.value = ''; i.focus(); return; }
    case 'chip': { s.board = btn.dataset.board || null; s.el.querySelectorAll('.rs-chip').forEach((c) => c.classList.toggle('on', c === btn)); s.grid = masonry(s.el.querySelector('.rs-grid'), { more: feed(s.board ? { board: s.board } : {}), empty: `<b>${esc(t('No ideas for this board yet'))}</b><span>${esc(t('Save a few more pins into it, and ideas like them show up here.'))}</span>` }); return; }
    case 'tag': return show({ kind: 'home', q: btn.dataset.tag });
    case 'newpin': popClose(); return show({ kind: 'create' });
    case 'newboard': popClose(); return newBoard(null);
    case 'unpick': e.preventDefault(); return s.unpick?.();
    case 'publish': return publish(s, btn);
    case 'save': e.stopPropagation(); return p && quickSave(p, btn);
    case 'board': return p && boardPicker(btn, p);
    case 'pickboard': return btn.closest('.rs-pop')?._pick(btn.dataset.board);
    case 'pnewboard': return btn.closest('.rs-pop')?._new();
    case 'share': if (!p) return; if (navigator.share && phone()) return navigator.share({ title: p.title || 'ReSpace', url: linkOf(p.id) }).catch(() => {}); await copy(linkOf(p.id)); return toast(t('Link copied!'));
    case 'more': return p && pinMenu(btn, p);
    case 'like': {
      if (!p) return;
      p.liked = !p.liked; p.likes += p.liked ? 1 : -1;
      refreshPin(p);
      const r = await req('rs:like', { id: p.id });
      if (!r.error) { p.liked = r.liked; p.likes = r.likes; refreshPin(p); }
      return;
    }
    case 'comments': if (!p) return; if (phone()) return commentSheet(s, p); { const body = s.el.querySelector('.rs-pbody'); if (!body.classList.contains('copen')) await loadComments(s, p, s.el.querySelector('.rs-pside .rs-clist')); s.el.querySelector('.rs-pside .rs-cform input')?.focus(); } return;
    case 'togglec': { const body = s.el.querySelector('.rs-pbody'); if (body.classList.contains('copen')) body.classList.remove('copen'); else loadComments(s, pins.get(s.id), s.el.querySelector('.rs-pside .rs-clist')); return; }
    case 'reply': {
      const c = s.comments?.find((x) => x.id === btn.closest('[data-c]').dataset.c);
      const f = btn.closest('.rs-sheet, .rs-pside')?.querySelector('[data-comment]');
      if (!c || !f) return;
      f.dataset.replyTo = c.replyTo || c.id;
      const box = f.querySelector('.rs-replying');
      box.hidden = false;
      box.innerHTML = `${esc(t('Replying to {name}', { name: uname(c.user) }))} <button type="button" data-a="noreply">${I.close}</button>`;
      f.text.focus();
      return;
    }
    case 'noreply': { const f = btn.closest('[data-comment]'); delete f.dataset.replyTo; f.querySelector('.rs-replying').hidden = true; return; }
    case 'clike': {
      const id = btn.closest('[data-c]').dataset.c, c = s.comments?.find((x) => x.id === id);
      const r = await req('rs:likeComment', { id: s.id, commentId: id });
      if (r.error || !c) return;
      c.liked = r.liked; c.likes = r.likes;
      btn.classList.toggle('on', c.liked); btn.querySelector('span').textContent = c.likes || '';
      return;
    }
    case 'cdel': {
      const id = btn.closest('[data-c]').dataset.c;
      const r = await req('rs:uncomment', { id: s.id, commentId: id });
      if (r.error) return toast(t(r.error), 'error');
      s.comments = s.comments.filter((c) => c.id !== id && c.replyTo !== id);
      const pp = pins.get(s.id);
      if (pp) pp.comments = s.comments.length;
      drawComments(s, pp, btn.closest('.rs-clist'));
      return;
    }
    case 'user': return show({ kind: 'user', id: btn.dataset.user });
    case 'follow': {
      const uid = btn.dataset.user || p?.user.id;
      const on = !btn.classList.contains('rs-dark');
      const r = await req('follow:set', { userId: uid, on });
      if (r.error) return toast(t(r.error), 'error');
      btn.classList.toggle('rs-dark', r.iFollow); btn.classList.toggle('rs-grey', !r.iFollow && !!p); btn.classList.toggle('rs-red', !r.iFollow && !p);
      btn.textContent = t(r.iFollow ? 'Following' : 'Follow');
      return;
    }
    case 'ptab': s.tab = btn.dataset.tab; return drawUserTab(s);
    case 'btab': s.tab = btn.dataset.tab; return drawBoardTab(s);
    case 'openboard': return show({ kind: 'board', id: btn.dataset.board });
    case 'editboard': return editBoard(s);
    case 'shareme': await copy(`${location.origin}/#respace/user/${s.id}`); return toast(t('Link copied!'));
    case 'editme': return import('./settings.js').then((m) => m.openSettings('profile'));
  }
}

/** a #respace/… link (opening ReTidl with one) */
export function openFromHash(hash = location.hash) {
  const k = /^#respace\/kingdom(?:\/(\w+))?/.exec(hash);
  if (k) { openRespace({ kingdom: k[1] || 'home' }); return true; }
  const m = /^#respace(?:\/(pin|user|board)\/([\w-]+))?/.exec(hash);
  if (!m) return false;
  openRespace(m[1] ? { [m[1]]: m[2] } : {});
  return true;
}
