// Generic UI primitives: modals, context menus, popouts, tooltips, emoji picker, profile card.
import { $, $$, h, esc, avatar, monthDay, STATUS_LABEL } from './util.js';
import { icon } from './icons.js';
import { S, user, uname, nameHTML } from './state.js';
import { myEmojis, emo } from './markdown.js';
import { prefs, savePrefs } from './util.js';
import { emojiImg, loadEmoji, searchEmoji } from './emoji.js';
import { t } from './i18n.js';

const layers = () => $('#layers');

// ---------------------------------------------------------------- modal

const stack = [];

/** the box every purchase screen has (modal({ paid: true }) puts it in; paidAgreed() checks it) */
export const paidAgreeHTML = () => `<label class="check-row pay-agree"><input type="checkbox" data-paid-agree><span>${t('I read and agree to the {terms}.', { terms: `<a href="/paid-terms" target="_blank" rel="noopener">${esc(t('Paid Item Terms'))}</a>` })}</span></label>`;
/** true if the box in `root` is ticked (or there is none); otherwise it shakes and says so */
export function paidAgreed(root) {
  const c = root?.querySelector('[data-paid-agree]');
  if (!c || c.checked) return true;
  const row = c.closest('.pay-agree');
  row.classList.remove('shake');
  void row.offsetWidth;
  row.classList.add('shake', 'need');
  return false;
}
export function modal({ title = '', desc = '', body = '', submit = 'Okay', cancel = 'Cancel', back, danger, cls = '', footer = true, locked = false, paid = false, onSubmit, onOpen, onBack, onClose }) {
  const el = h(`<div class="layer modal-layer">
    <div class="backdrop"></div>
    <form class="modal ${cls}" autocomplete="off">
      ${locked ? '' : `<button type="button" class="modal-x" aria-label="Close">${icon('close')}</button>`}
      ${title || desc ? `<div class="modal-head">${title ? `<h2>${esc(title)}</h2>` : ''}${desc ? `<p>${desc}</p>` : ''}</div>` : ''}
      <div class="modal-body">${body}${paid ? paidAgreeHTML() : ''}</div>
      <div class="modal-error" hidden></div>
      ${footer ? `<div class="modal-foot">
        ${back ? `<button type="button" class="btn-link back">${esc(back)}</button>` : ''}
        <span class="grow"></span>
        ${cancel ? `<button type="button" class="btn-link cancel">${esc(cancel)}</button>` : ''}
        ${submit ? `<button type="submit" class="btn ${danger ? 'btn-red' : 'btn-brand'}">${esc(submit)}</button>` : ''}
      </div>` : ''}
    </form>
  </div>`);
  const form = $('form', el);
  const errBox = $('.modal-error', el);
  let closed = false;
  // (locked: nothing closes it — no X, no backdrop, no Escape or back button; it stays until the page goes, or until
  // api.unlock())
  const close = () => {
    if (closed || locked) return;
    closed = true;
    el.classList.add('closing');
    setTimeout(() => el.remove(), 120);
    stack.splice(stack.indexOf(api), 1);
    onClose?.();
  };
  const api = { el, form, close, unlock() { locked = false; }, error(msg) { errBox.hidden = !msg; errBox.textContent = msg || ''; } };
  $('.backdrop', el).onclick = close;
  $('.modal-x', el)?.addEventListener('click', close);
  $('.cancel', el)?.addEventListener('click', close);
  $('.back', el)?.addEventListener('click', () => { close(); onBack?.(); });
  form.onsubmit = async (e) => {
    e.preventDefault();
    // a button inside the window that was not marked as the submit button (tabs, chips…) must never close it
    if (e.submitter && e.submitter.getAttribute('type') !== 'submit') return;
    if (paid && !paidAgreed(form)) return api.error(t('Tick the box to agree to the Paid Item Terms first.'));
    api.error('');
    if (!onSubmit) return close();
    const btn = $('button[type=submit]', form);
    if (btn) btn.disabled = true;
    try {
      const r = await onSubmit(form, api);
      if (r && r.error) api.error(r.error);
      else if (r !== false) close();
    } finally {
      if (btn) btn.disabled = false;
    }
  };
  layers().append(el);
  stack.push(api);
  onOpen?.(form, api);
  const first = $('input:not([type=hidden]):not([type=file]):not([type=checkbox]):not([type=radio]), textarea', form);
  first?.focus();
  return api;
}

export function confirmModal({ title, body, submit = 'Okay', danger = false, paid = false }) {
  return new Promise((resolve) => {
    let ok = false;
    modal({ title, body: `<p class="modal-text">${body}</p>`, submit, danger, paid, onSubmit: () => { ok = true; }, onClose: () => resolve(ok) });
  });
}

/** a full-screen page that is not a modal joins the same pile, so Escape and the phone's back button close it in turn */
// Anything playing in the page that is not on screen (removed, hidden, scrolled out of view) is stopped, every
// second. A call's sound (#rtc-audio) and the hidden web layer of the phone app (mobileapp.js decides there) aside.
// (everything that started playing is remembered: one taken out of the page plays on unseen, and isn't found in it;
// a sound that was never in the page, like a profile's song preview, belongs to the window on top when it started)
const started = new Set();
const topWindow = () => [...document.querySelectorAll('.lv-screen, .layer, .popout')].filter((x) => x.isConnected).pop() || null;
const inView = (el) => { if (!el?.isConnected || !el.getClientRects().length) return false; const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; };
{
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...args) {
    started.add(this);
    if (!this.isConnected && !this._owner && this.dataset.song == null) this._owner = topWindow() || document.querySelector('.pf, .profile-panel, .side-panel') || null;
    return play.apply(this, args);
  };
}
document.addEventListener('play', (e) => { if (e.target instanceof HTMLMediaElement) started.add(e.target); }, true);
setInterval(() => {
  for (const m of started) if (m.paused) started.delete(m);
  for (const m of new Set([...document.querySelectorAll('video, audio'), ...started])) {
    if (m.paused || m.srcObject || m.dataset.song != null || m.dataset.keep != null) continue; // (a call's or a live's own stream: they stop with their screen; songs: stories.js)
    if (!m.isConnected) { if (m._owner && !inView(m._owner)) { try { m.pause(); } catch { /* fine */ } } continue; }
    if (m.closest('#rtc-audio')) continue;
    const r = m.getClientRects().length ? m.getBoundingClientRect() : null;
    const seen = r && r.width > 1 && r.height > 1 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth && getComputedStyle(m).visibility !== 'hidden';
    if (!seen) { try { m.pause(); } catch { /* fine */ } }
  }
}, 1000);
export function registerLayer(api) { stack.push(api); return () => { const i = stack.indexOf(api); if (i >= 0) stack.splice(i, 1); }; }

export function closeTop() {
  if (menuEl) return closeMenu(), true;
  if (popEl) return closePopout(), true;
  const top = stack[stack.length - 1];
  if (top) return top.close(), true;
  return false;
}

// ---------------------------------------------------------------- context menu

let menuEl = null;
function fadeOut(el) {
  if (!el) return;
  el.classList.add('out');
  el.style.pointerEvents = 'none';
  setTimeout(() => el.remove(), 110);
}
export function closeMenu() {
  fadeOut(menuEl);
  menuEl = null;
}

/** items: [{label, action, danger, brand, icon, disabled, check, sub:[...]}] | 'sep' | {html} */
export function menu(x, y, items) {
  closeMenu();
  const el = h('<div class="ctx-menu" role="menu"></div>');
  const build = (root, list) => {
    for (const it of list.filter(Boolean)) {
      if (it === 'sep') { root.append(h('<div class="ctx-sep"></div>')); continue; }
      if (it.html) { const n = h(`<div class="ctx-custom">${it.html}</div>`); it.bind?.(n); root.append(n); continue; }
      const row = h(`<div class="ctx-item ${it.danger ? 'danger' : ''} ${it.brand ? 'brand' : ''} ${it.disabled ? 'disabled' : ''}" role="menuitem">
        <span class="ctx-label">${esc(it.label)}</span>
        ${it.hint ? `<span class="ctx-hint">${esc(it.hint)}</span>` : ''}
        ${it.check !== undefined ? `<span class="ctx-check ${it.check ? 'on' : ''}">${it.check ? icon('check', 14) : ''}</span>` : ''}
        ${it.sub ? icon('chevronRight', 16) : it.icon ? icon(it.icon, 18) : ''}
      </div>`);
      if (it.sub) {
        const sub = h('<div class="ctx-menu ctx-sub"></div>');
        build(sub, it.sub);
        row.append(sub);
      } else if (!it.disabled) {
        row.onclick = (e) => { e.stopPropagation(); closeMenu(); it.action?.(); };
      }
      root.append(row);
    }
  };
  build(el, items);
  document.body.append(el);
  // taller than the window (a long list, like giving roles in a server with many): it scrolls instead of running off
  // the top and bottom of the screen
  if (el.getBoundingClientRect().height > innerHeight - 16) el.classList.add('ctx-scroll');
  const r = el.getBoundingClientRect();
  el.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px';
  el.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
  menuEl = el;
  return el;
}
export function menuAt(anchor, items, { align = 'below' } = {}) {
  const r = anchor.getBoundingClientRect();
  if (align === 'below') return menu(r.left, r.bottom + 6, items);
  if (align === 'above') {
    const el = menu(r.left, 0, items);
    el.style.top = Math.max(8, r.top - el.offsetHeight - 8) + 'px';
    return el;
  }
  return menu(r.right + 8, r.top, items);
}

// ---------------------------------------------------------------- popout

let popEl = null;
let sheetBack = null; // (phones: the dim layer behind a popout shown as a bottom sheet; tapping it closes the sheet)
export function closePopout() {
  fadeOut(popEl);
  fadeOut(sheetBack);
  popEl = sheetBack = null;
}
/** phones: a popout is a bottom sheet. It closes by tapping the dim layer behind it or by swiping it down. */
function sheetControls(el) {
  sheetBack = h('<div class="sheet-backdrop"></div>');
  sheetBack.addEventListener('pointerdown', (e) => { e.preventDefault(); closePopout(); });
  document.body.insertBefore(sheetBack, el);
  let start = null, dy = 0;
  el.addEventListener('touchstart', (e) => {
    // (only from the top of its content, so scrolling the sheet itself still works)
    start = el.scrollTop <= 0 && e.touches.length === 1 ? e.touches[0].clientY : null;
    dy = 0;
  }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    if (start === null) return;
    dy = e.touches[0].clientY - start;
    if (dy <= 0) { el.style.transform = ''; return; }
    el.style.transition = 'none';
    el.style.transform = `translateY(${dy}px)`;
  }, { passive: true });
  el.addEventListener('touchend', () => {
    if (start === null) return;
    start = null;
    el.style.transition = 'transform .18s ease';
    if (dy > 90) { el.style.transform = 'translateY(100%)'; const me = el; setTimeout(() => popEl === me && closePopout(), 160); } else el.style.transform = '';
  });
}
export function popout(anchor, content, { side = 'right', cls = '' } = {}) {
  closePopout();
  closeMenu();
  const el = h(`<div class="popout ${cls}"></div>`);
  el.dataset.side = side;
  if (typeof content === 'string') el.innerHTML = content;
  else el.append(content);
  document.body.append(el);
  const r = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y, width: 0 };
  const pr = el.getBoundingClientRect();
  let x, y;
  if (side === 'right') { x = r.right + 12; y = r.top; }
  else if (side === 'left') { x = r.left - pr.width - 12; y = r.top; }
  else if (side === 'top') { x = r.left; y = r.top - pr.height - 8; }
  else { x = r.left; y = r.bottom + 8; }
  el.style.left = Math.max(8, Math.min(x, innerWidth - pr.width - 8)) + 'px';
  // keep it inside the window, also when its content arrives a moment later (a profile's likes, games...);
  // taller than the window: it scrolls instead of being cut off
  const fit = () => {
    const h = el.scrollHeight; // (the whole content, also while it scrolls)
    el.classList.toggle('pop-scroll', h > innerHeight - 16);
    el.style.top = Math.max(8, Math.min(y, innerHeight - Math.min(h, innerHeight - 16) - 8)) + 'px';
  };
  fit();
  if (window.ResizeObserver) { const ro = new ResizeObserver(() => { if (el.isConnected) fit(); else ro.disconnect(); }); ro.observe(el); }
  for (const ms of [150, 600]) setTimeout(() => el.isConnected && fit(), ms); // (and once more after things like likes have loaded)
  popEl = el;
  if (document.body.classList.contains('mobile')) sheetControls(el);
  return el;
}

// a tap or click outside closes menus and popouts (pointerdown as well: on touch screens the made-up "mousedown"
// after a tap does not always come, e.g. when the finger moves a little)
const outside = (e) => {
  if (menuEl && !menuEl.contains(e.target)) closeMenu();
  if (popEl && !popEl.contains(e.target) && !e.target.closest('[data-keep-popout]')) closePopout();
};
document.addEventListener('mousedown', outside, true);
document.addEventListener('pointerdown', outside, true);
window.addEventListener('blur', closeMenu);
// On a touch screen the keyboard opening changes the window's height (in the Android app it fires "resize").
// That must not close the picker someone is about to type in, so there only a change of width counts.
const TOUCH = window.matchMedia('(hover: none)').matches;
let lastWidth = innerWidth;
window.addEventListener('resize', () => {
  const widthChanged = innerWidth !== lastWidth;
  lastWidth = innerWidth;
  if (TOUCH && !widthChanged) return;
  closeMenu();
  closePopout();
});

// ---------------------------------------------------------------- tooltip

let tipEl = null;
const noHover = window.matchMedia('(hover: none)');
document.addEventListener('mouseover', (e) => {
  if (noHover.matches) return; // taps on phones would leave tooltips stuck open
  const t = e.target.closest('[data-tip]');
  if (!t) { tipEl?.remove(); tipEl = null; return; }
  if (tipEl?._for === t) return;
  tipEl?.remove();
  const pos = t.dataset.tipPos || 'top';
  tipEl = h(`<div class="tooltip tip-${pos}">${esc(t.dataset.tip)}</div>`);
  tipEl._for = t;
  document.body.append(tipEl);
  const r = t.getBoundingClientRect();
  const tr = tipEl.getBoundingClientRect();
  let x, y;
  if (pos === 'right') { x = r.right + 12; y = r.top + r.height / 2 - tr.height / 2; }
  else if (pos === 'bottom') { x = r.left + r.width / 2 - tr.width / 2; y = r.bottom + 8; }
  else { x = r.left + r.width / 2 - tr.width / 2; y = r.top - tr.height - 8; }
  tipEl.style.left = Math.max(4, Math.min(x, innerWidth - tr.width - 4)) + 'px';
  tipEl.style.top = Math.max(4, y) + 'px';
});
document.addEventListener('mousedown', () => { tipEl?.remove(); tipEl = null; });

// ---------------------------------------------------------------- emoji picker

// Twemoji-rendered picker: categories, search (names, :shortcodes:, keywords), recents, skin tones.
const GROUPS = [
  [0, 'Smileys & Emotion', '😀'], [1, 'People & Body', '👋'], [3, 'Animals & Nature', '🐱'], [4, 'Food & Drink', '🍕'],
  [5, 'Travel & Places', '✈️'], [6, 'Activities', '⚽'], [7, 'Objects', '💡'], [8, 'Symbols', '❤️'], [9, 'Flags', '🏁'],
];
const TONES = ['✋', '✋🏻', '✋🏼', '✋🏽', '✋🏾', '✋🏿'];

function rememberEmoji(u) {
  const list = [u, ...(prefs.emojiRecent || []).filter((x) => x !== u)].slice(0, 27);
  prefs.emojiRecent = list;
  savePrefs();
}

// `custom`: how a custom emoji of this person's servers is handed back when picked. They are offered in every
// picker, a section per server at the top (the server being looked at first):
//   'text' (a box of text: the chat box, the bio)   ":name: ", turned into the emoji when the text is sent or saved
//   'token' (one emoji: a reaction, a status, a tag) "<:name:file>", the emoji itself
//   false                                             not offered (names of servers and channels: plain text only)
// `stay`: the panel stays open after a pick (writing a message: pick several in a row; a click outside or Esc closes it)
export function emojiPicker(anchor, onPick, { side = 'top', custom = 'token', stay = false } = {}) {
  if (custom === true) custom = 'text';
  const own = custom ? myEmojis() : [];
  const ownSections = () => [...new Set(own.map((e) => e.serverId))].map((sid) => `<div class="emoji-section" data-sec="own-${sid}"><div class="emoji-sec-title" data-nt>${esc(S.servers[sid]?.name || '')}</div><div class="emoji-sec-grid">${own.filter((e) => e.serverId === sid).map(ownBtn).join('')}</div></div>`).join('');
  const ownBtn = (e) => `<button type="button" class="emoji-btn" data-custom=":${esc(e.name)}:" data-token="${esc(`<:${e.name}:${e.url.split('/').pop()}>`)}" data-n="${esc(e.name)}"><img class="emoji" src="${esc(e.url)}" alt="" draggable="false" loading="lazy"></button>`;
  const el = h(`<div class="emoji-picker">
    <div class="emoji-top">
      <input class="emoji-search" placeholder="${esc(t('Find the perfect emoji'))}" spellcheck="false">
      <button type="button" class="emoji-tone" data-tip="${esc(t('Skin Tone'))}">${emojiImg(TONES[prefs.skinTone || 0])}</button>
    </div>
    <div class="emoji-main">
      <nav class="emoji-cats"></nav>
      <div class="emoji-grid"></div>
    </div>
    <div class="emoji-footer"><span class="emoji-preview"></span><span class="emoji-name"></span></div>
  </div>`);
  const grid = $('.emoji-grid', el);
  const tone = () => prefs.skinTone || 0;
  const withTone = (e) => (tone() && e.t ? e.t[tone() - 1] || e.u : e.u);
  const btn = (e) => {
    const u = withTone(e);
    return `<button type="button" class="emoji-btn" data-u="${esc(u)}" data-n="${esc(e.s[0])}">${emojiImg(u)}</button>`;
  };
  let all = [];

  const renderAll = () => {
    const recent = (prefs.emojiRecent || []).map((u) => all.find((e) => e.u === u || e.t?.includes(u))).filter(Boolean);
    const sections = [];
    if (recent.length) sections.push(['recent', t('Frequently Used'), recent]);
    for (const [g, name] of GROUPS) sections.push([g, t(name), all.filter((e) => e.g === g)]);
    grid.innerHTML = ownSections() + sections.map(([id, name, list]) => `<div class="emoji-section" data-sec="${id}"><div class="emoji-sec-title">${esc(name)}</div><div class="emoji-sec-grid">${list.map(btn).join('')}</div></div>`).join('');
    $('.emoji-cats', el).innerHTML = [recent.length ? `<button type="button" data-cat="recent" data-tip="${esc(t('Frequently Used'))}" data-tip-pos="right">${icon('clock', 20)}</button>` : '']
      .concat(GROUPS.map(([g, name, sample]) => `<button type="button" data-cat="${g}" data-tip="${esc(t(name))}" data-tip-pos="right">${emojiImg(sample)}</button>`)).join('');
  };
  const renderSearch = (q) => {
    const found = searchEmoji(q, 200);
    const mine = own.filter((e) => e.name.includes(q.toLowerCase().replace(/:/g, '').trim()));
    grid.innerHTML = found.length || mine.length ? `<div class="emoji-sec-grid">${mine.map(ownBtn).join('')}${found.map(btn).join('')}</div>` : `<div class="emoji-empty">${esc(t('No emoji found'))}</div>`;
  };

  $('.emoji-search', el).oninput = (e) => (e.target.value.trim() ? renderSearch(e.target.value) : renderAll());
  $('.emoji-cats', el).onclick = (e) => {
    const c = e.target.closest('[data-cat]');
    if (!c) return;
    $('.emoji-search', el).value = '';
    if (!grid.querySelector('.emoji-section')) renderAll();
    grid.querySelector(`[data-sec="${c.dataset.cat}"]`)?.scrollIntoView({ block: 'start' });
  };
  $('.emoji-tone', el).onclick = () => {
    prefs.skinTone = (tone() + 1) % TONES.length;
    savePrefs();
    $('.emoji-tone', el).innerHTML = emojiImg(TONES[tone()]);
    const q = $('.emoji-search', el).value.trim();
    q ? renderSearch(q) : renderAll();
  };
  grid.onmouseover = (e) => {
    const b = e.target.closest('.emoji-btn');
    if (!b) return;
    $('.emoji-preview', el).innerHTML = b.dataset.custom ? b.innerHTML : emojiImg(b.dataset.u);
    $('.emoji-name', el).textContent = `:${b.dataset.n}:`;
  };
  grid.onclick = (e) => {
    const b = e.target.closest('.emoji-btn');
    if (!b) return;
    if (b.dataset.custom) { onPick(custom === 'token' ? b.dataset.token : b.dataset.custom + ' '); if (!e.shiftKey && !stay) closePopout(); return; }
    rememberEmoji(b.dataset.u);
    onPick(b.dataset.u);
    if (!e.shiftKey && !stay) closePopout();
  };

  grid.innerHTML = `<div class="emoji-empty">…</div>`;
  const p = popout(anchor, el, { side, cls: 'no-pad' });
  if (!TOUCH) $('.emoji-search', el).focus(); // (on a phone that would open the keyboard over the picker)
  loadEmoji().then((list) => {
    all = list;
    renderAll();
  });
  return p;
}

// ---------------------------------------------------------------- profile popout

export function profileCard(uid, { full = false } = {}) {
  const u = user(uid);
  const banner = u.bannerColor || u.avatarColor || '#8b5cf6';
  const serverOwner = S.view.guild !== '@me' && S.servers[S.view.guild]?.ownerId === uid;
  return `<div class="profile-card ${full ? 'full' : ''}" style="--banner:${esc(banner)}">
    <div class="pc-banner"></div>
    <div class="pc-avatar">${avatar(u, full ? 120 : 80, { status: true })}</div>
    <div class="pc-body">
      <div class="pc-names">
        <div class="pc-display">${nameHTML(u)}</div>
        <div class="pc-username">${esc(u.username)}${serverOwner ? `<span class="pc-owner" data-tip="Server Owner">${icon('crown', 14)}</span>` : ''}</div>
        ${u.customStatus ? `<div class="pc-custom">${emo(esc(u.customStatus))}</div>` : ''}
      </div>
      <div class="pc-section">
        ${u.about ? `<h4>About Me</h4><div class="pc-about">${esc(u.about)}</div>` : ''}
        <h4>ReTidl Member Since</h4>
        <div class="pc-since">${monthDay(u.createdAt || Date.now())}</div>
        <h4>Status</h4>
        <div class="pc-since">${STATUS_LABEL[u.status] || 'Offline'}</div>
      </div>
      <div class="pc-actions"></div>
    </div>
  </div>`;
}
