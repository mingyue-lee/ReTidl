// The Queen MingYue's Official Kingdom of ReTidl (server/kingdom.js): a make-believe country's government website,
// opened from its own crown in the app's rail, under ReSpace (app.js). Pages: Home, Visa, Citizenship, ReID (the citizen's ID card), Government
// (the officials and their photos), Map (every city), Flights (Royal Moon Airlines: search, fares, seats, passengers,
// paying with ReCoins, boarding passes, My trips) and Beauties (ReSpace pins tagged #beauties).
// Every page says it is not a real country. Styles: .kd in app.css (always light, like a government site).
import { S } from './state.js';
import { req } from './net.js';
import { esc, toast, readImage, avatarUrl } from './util.js';
import { confirmModal, registerLayer } from './ui.js';
import { t } from './i18n.js';

const DISCLAIMER = "The Queen MingYue's Official Kingdom Of ReTidl is not a physical and real country";
const PAGES = [['home', 'Home'], ['visa', 'Visa'], ['citizen', 'Citizenship'], ['reid', 'ReID'], ['gov', 'Government'], ['map', 'Map'], ['flights', 'Flights'], ['beauties', 'Beauties']];
let K = null; // what the server sent (kd:state)

const CREST = (size = 44) => `<svg class="kd-crest" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">
  <path d="M32 3 56 12v18c0 15-10 26-24 31C18 56 8 45 8 30V12z" fill="#3b1a6e" stroke="#d4af37" stroke-width="3"/>
  <path d="M32 9 51 16v14c0 12-8 21-19 25C21 51 13 42 13 30V16z" fill="none" stroke="#d4af37" stroke-width="1" opacity=".6"/>
  <path d="M18 36h28l2-14-8 6-8-11-8 11-8-6z" fill="#d4af37"/><rect x="18" y="38" width="28" height="4" rx="1.5" fill="#d4af37"/>
  <circle cx="32" cy="17" r="2.2" fill="#fff"/><circle cx="16" cy="21" r="1.8" fill="#fff"/><circle cx="48" cy="21" r="1.8" fill="#fff"/>
  <path d="M27 48a6 6 0 1 0 8-6 7 7 0 1 1-8 6z" fill="#e9d5ff"/></svg>`;
const ICON = {
  visa: '<svg viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="10" r="3"/><path d="M8 17h8"/></svg>',
  citizen: '<svg viewBox="0 0 24 24"><path d="M12 3 4 7v5c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V7z"/><path d="m9 12 2 2 4-4"/></svg>',
  reid: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="11" r="2"/><path d="M6 15.5c.6-1.2 1.5-1.8 2.5-1.8s1.9.6 2.5 1.8M14 10h4M14 13h3"/></svg>',
  gov: '<svg viewBox="0 0 24 24"><path d="M3 9h18L12 4zM5 9v8M9.5 9v8M14.5 9v8M19 9v8M3 20h18"/></svg>',
  map: '<svg viewBox="0 0 24 24"><path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/></svg>',
  flights: '<svg viewBox="0 0 24 24"><path d="M21 15.5 13.5 11V5.5a1.5 1.5 0 0 0-3 0V11L3 15.5v2l7.5-2.2V19L8 20.5V22l4-1 4 1v-1.5L13.5 19v-3.7l7.5 2.2z"/></svg>',
  beauties: '<svg viewBox="0 0 24 24"><path d="M12 21s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 8.3a4.3 4.3 0 0 1 7.5 2.5C19.5 16.4 12 21 12 21Z"/><path d="M12 3v2M6 5l1 1.5M18 5l-1 1.5"/></svg>',
  home: '<svg viewBox="0 0 24 24"><path d="M3.5 10.5 12 3.8l8.5 6.7V20h-5.5v-6h-6v6H3.5z"/></svg>',
  swap: '<svg viewBox="0 0 24 24"><path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/></svg>',
  plane: '<svg viewBox="0 0 24 24"><path d="M21 15.5 13.5 11V5.5a1.5 1.5 0 0 0-3 0V11L3 15.5v2l7.5-2.2V19L8 20.5V22l4-1 4 1v-1.5L13.5 19v-3.7l7.5 2.2z" fill="currentColor" stroke="none"/></svg>',
  warn: '<svg viewBox="0 0 24 24"><path d="M12 3 2 20h20zM12 10v4M12 17v.5"/></svg>',
};

// ------------------------------------------------------------------ helpers
const name = () => S.me?.displayName || S.me?.username || '';
const city = (id) => K.cities.find((c) => c.id === id);
const cityName = (id) => t(city(id)?.name || id);
const coins = (n) => `Ʀ ${Number(n || 0).toLocaleString('en-US')}`;
const hm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const dur = (m) => t('{h}h {m}m', { h: Math.floor(m / 60), m: m % 60 });
const day = (iso, opts = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(iso + 'T12:00:00').toLocaleDateString(undefined, opts);
const date = (ts) => new Date(ts).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
const isoDay = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const addDays = (iso, n) => isoDay(new Date(Date.parse(iso + 'T12:00:00') + n * 864e5));
const today = () => isoDay(new Date());
const status = () => (K.me.citizen ? 'citizen' : K.me.visa ? 'visa' : 'visitor');
const sel = (list, v) => list.map(([k, label]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(label)}</option>`).join('');
const cityOpts = (v, ph) => `${ph ? `<option value="">${esc(ph)}</option>` : ''}${sel(K.cities.map((c) => [c.id, `${t(c.name)} (${c.id})`]), v)}`;
const VISA = { tourist: ['Tourist visa', 'Sightseeing, pinning and visiting friends.'], student: ['Student visa', 'Study at the universities of Kindness Valley.'],
  work: ['Work visa', 'Work for a company or the Royal Government.'], royal: ['Royal guest visa', 'Invited by the Queen herself.'] };
const FARES = { basic: ['Basic', ['Seat in Economy', 'Hand luggage', '50% refund if you cancel']], classic: ['Classic', ['Seat in Economy', 'Hand luggage', 'Free cancellation', 'Royal snack box']],
  royal: ['Royal', ['Seat in Royal Class', 'Priority boarding', 'Free cancellation', 'Palace lounge', 'Champagne & lilac cake']] };
function processing(host, text, steps = [], ms = 1500) {
  const o = document.createElement('div');
  o.className = 'kd-processing';
  const each = ms / Math.max(1, steps.length);
  o.innerHTML = `<div class="kd-proc-card">${CREST(48)}<b>${esc(text)}</b><div class="kd-bar"><i style="animation-duration:${ms}ms"></i></div>
    <ol>${steps.map((x, i) => `<li style="--d:${Math.round(i * each)}ms;--e:${Math.round((i + 1) * each - 60)}ms"><span></span>${esc(t(x))}</li>`).join('')}</ol></div>`;
  host.append(o);
  return () => o.remove();
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function barcode(text, w = 240, h = 48) {
  let x = 0, bars = '';
  for (const ch of String(text).repeat(3)) {
    const c = ch.charCodeAt(0);
    for (let k = 0; k < 4; k++) { const bw = 1 + ((c >> k) & 1) + ((c >> (k + 3)) & 1); if (k % 2 === 0) bars += `<rect x="${x}" y="0" width="${bw}" height="${h}"/>`; x += bw + 1; }
  }
  return `<svg class="kd-barcode" viewBox="0 0 ${x} ${h}" width="${w}" height="${h}" preserveAspectRatio="none" aria-hidden="true">${bars}</svg>`;
}

// ------------------------------------------------------------------ the window (its own icon in the app's rail, under ReSpace)
let root = null, unlayer = null;
/** open the Kingdom over everything (page: home, visa, …) */
export function openKingdom(page = 'home') {
  if (root) { go(root._s, PAGES.some(([p]) => p === page) ? page : 'home'); return; }
  root = document.createElement('div');
  root.className = 'kd-layer layer';
  (document.getElementById('layers') || document.body).append(root);
  unlayer = registerLayer({ close: closeKingdom });
  const s = { el: root };
  root._s = s;
  drawKingdom(s, { page, openPin: (id) => import('./respace.js').then((m) => m.openRespace({ pin: id })) });
}
export function closeKingdom() {
  unlayer?.();
  unlayer = null;
  const el = root;
  root = null;
  if (/^#kingdom/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  if (!el) return;
  el.classList.add('out');
  setTimeout(() => el.remove(), 220);
}
/** a #kingdom/… link (opening ReTidl with one) */
export function openFromHash(hash = location.hash) {
  const m = /^#kingdom(?:\/(\w+))?/.exec(hash);
  if (!m) return false;
  openKingdom(m[1] || 'home');
  return true;
}

// ------------------------------------------------------------------ the site
/** draw the Kingdom into s.el. openPin opens a ReSpace pin */
export async function drawKingdom(s, { openPin, page = 'home' } = {}) {
  s.page = PAGES.some(([p]) => p === page) ? page : 'home';
  s.openPin = openPin;
  s.el.innerHTML = `<div class="kd"><div class="kd-boot">${CREST(72)}<div class="kd-bar"><i></i></div></div></div>`;
  const [r] = await Promise.all([req('kd:state'), wait(450)]);
  if (r.error) { s.el.querySelector('.kd').innerHTML = `<div class="kd-empty">${esc(t(r.error))}</div>`; return; }
  K = r;
  s.fl ||= { step: 'search', q: { from: 'RTC', to: 'MYH', date: addDays(today(), 7), pax: 1 } };
  s.el.addEventListener('click', (e) => onClick(s, e));
  s.el.addEventListener('submit', (e) => { e.preventDefault(); e.stopPropagation(); onSubmit(s, e.target); });
  frame(s);
}
const FLAG = '<svg class="kd-flag" viewBox="0 0 30 20" width="20" height="13" aria-hidden="true"><rect width="30" height="20" fill="#3b1a6e"/><rect y="7.5" width="30" height="5" fill="#d4af37"/><circle cx="15" cy="10" r="4.2" fill="#3b1a6e" stroke="#d4af37" stroke-width="1.4"/></svg>';
function whoHTML() {
  const st = status();
  return `<span class="kd-acct"><small>${esc(t('Your status'))}</small><b><i class="kd-dot-${st}"></i>${esc(t({ citizen: 'Citizen', visa: 'Visa holder', visitor: 'Visitor' }[st]))}</b></span>
    <span class="kd-acct"><small>${esc(t('Royal Treasury'))}</small><b data-count="${K.me.coins}">${coins(K.me.coins)}</b></span>`;
}
function frame(s) {
  const link = (p, l) => `<li><button type="button" data-k="go" data-p="${p}">${esc(t(l))}</button></li>`;
  s.el.querySelector('.kd').innerHTML = `
    <div class="kd-gov">
      <div class="kd-wrap">${FLAG}<span>${esc(t('An official website of the Kingdom of ReTidl'))}</span>
        <button type="button" class="kd-how" data-k="how" aria-expanded="false">${esc(t('Here’s how you know'))}<svg viewBox="0 0 12 12" width="10" height="10"><path d="m2 4 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8"/></svg></button></div>
      <div class="kd-howbox" hidden><div class="kd-wrap">
        <div><b>${esc(t('Official websites use the royal crest'))}</b><span>${esc(t('Every page of the Royal Government shows the crest of Her Majesty Queen MingYue at the top.'))}</span></div>
        <div><b>${esc(t('This is a make-believe country'))}</b><span>${esc(t(DISCLAIMER))}. ${esc(t('Visas, ReIDs, flights and ReCoins are only for fun inside ReTidl.'))}</span></div>
      </div></div>
    </div>
    <div class="kd-disclaimer" role="note">${ICON.warn}<span>${esc(t(DISCLAIMER))}</span></div>
    <header class="kd-head"><div class="kd-wrap">
      <button type="button" class="kd-brand" data-k="go" data-p="home">${CREST(52)}<span><small>${esc(t("The Queen MingYue's Official"))}</small><b>${esc(t('Kingdom of ReTidl'))}</b></span></button>
      <span class="kd-who">${whoHTML()}</span>
      <button type="button" class="kd-exit" data-k="exit" aria-label="${esc(t('Back to ReTidl'))}" title="${esc(t('Back to ReTidl'))}"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
    </div></header>
    <nav class="kd-nav"><div class="kd-wrap">${PAGES.map(([p, label]) => `<button type="button" data-k="go" data-p="${p}" class="${p === s.page ? 'on' : ''}">${esc(t(label))}</button>`).join('')}<span class="kd-navbar"></span></div></nav>
    <main class="kd-main"></main>
    <footer class="kd-foot">
      <div class="kd-wrap kd-foot-cols">
        <div class="kd-foot-brand">${CREST(40)}<div><b>${esc(t("The Queen MingYue's Official Kingdom of ReTidl"))}</b><span>${esc(t('Moonlight Palace · ReTidl City · Crown Province'))}</span></div></div>
        <div><h4>${esc(t('Services'))}</h4><ul>${link('visa', 'Apply for a visa')}${link('citizen', 'Apply for citizenship')}${link('reid', 'ReID')}${link('flights', 'Book a flight')}</ul></div>
        <div><h4>${esc(t('Government'))}</h4><ul>${link('gov', 'Government')}${link('map', 'Map of the kingdom')}${link('beauties', 'See the beauties')}</ul></div>
      </div>
      <div class="kd-wrap kd-foot-low"><span>© ${new Date().getFullYear()} ${esc(t('Royal Government of the Kingdom of ReTidl'))}</span><small>${esc(t(DISCLAIMER))}.</small></div>
    </footer>`;
  page(s);
  requestAnimationFrame(() => navBar(s));
}
/** the line under the open tab slides to it */
function navBar(s) {
  const on = s.el.querySelector('.kd-nav button.on'), bar = s.el.querySelector('.kd-navbar');
  if (!on || !bar) return;
  bar.style.width = on.offsetWidth + 'px';
  bar.style.transform = `translateX(${on.offsetLeft}px)`;
  on.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
}
function go(s, p) {
  s.page = p;
  s.el.querySelectorAll('.kd-nav button').forEach((b) => b.classList.toggle('on', b.dataset.p === p));
  navBar(s);
  history.replaceState(null, '', '#kingdom' + (p === 'home' ? '' : '/' + p));
  page(s);
  s.el.querySelector('.kd')?.scrollTo?.({ top: 0 });
}
function refreshHead(s) {
  const who = s.el.querySelector('.kd-who');
  if (!who) return;
  const old = Number(who.querySelector('[data-count]')?.dataset.count || 0);
  who.innerHTML = whoHTML();
  countUp(who, old);
}
/** numbers that count up to their value as they appear */
function countUp(box, from = 0) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  box.querySelectorAll('[data-count]').forEach((el) => {
    const to = Number(el.dataset.count), money = el.textContent.includes('Ʀ'), t0 = performance.now(), ms = 900;
    if (to === from) return;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / ms), v = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
      el.textContent = money ? coins(v) : v.toLocaleString();
      if (k < 1 && el.isConnected) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
const CRUMB = { visa: 'Visa', citizen: 'Citizenship', reid: 'ReID', gov: 'Government', map: 'Map', flights: 'Flights', beauties: 'Beauties' };
function page(s) {
  const main = s.el.querySelector('.kd-main');
  const key = s.page + '/' + (s.page === 'flights' ? s.fl.step : '') + (s.renew ? '/r' : '');
  const fresh = key !== s.lastKey;
  s.lastKey = key;
  main.innerHTML = `${s.page === 'home' ? '' : `<div class="kd-pagehead"><div class="kd-wrap"><nav class="kd-crumb"><button type="button" data-k="go" data-p="home">${esc(t('Home'))}</button><span>›</span><b>${esc(t(CRUMB[s.page]))}</b></nav></div></div>`}
    <div class="kd-wrap kd-page kd-p-${s.page}"></div>`;
  const host = main.querySelector('.kd-page');
  ({ home, visa, citizen, reid, gov, map, flights, beauties })[s.page](s, host);
  const head = main.querySelector('.kd-pagehead .kd-wrap');
  if (head) for (const sel of ['.kd-h1', '.kd-lead']) { const x = host.querySelector(':scope > ' + sel); if (x) head.append(x); }
  if (fresh) { host.classList.add('kd-enter'); main.querySelector('.kd-pagehead')?.classList.add('kd-enter'); }
  countUp(main);
}

// ------------------------------------------------------------------ Home
function home(s, host) {
  const st = status();
  const tiles = [['visa', 'Apply for a visa', 'Visit the kingdom for a week or a year.'], ['citizen', 'Apply for citizenship', 'Become a citizen and get your ReID.'],
    ['reid', 'ReID', 'Your official ID card as a citizen.'], ['flights', 'Book a flight', 'Fly between every city with Royal Moon Airlines.'],
    ['map', 'Map of the kingdom', 'Every city, region and island.'], ['gov', 'Government', 'Meet the Queen and her officials.'], ['beauties', 'See the beauties', 'The most beautiful pins of the kingdom.']];
  const next = st === 'visitor' ? ['visa', 'Apply for a visa'] : st === 'visa' ? ['citizen', 'Apply for citizenship'] : ['reid', 'Show my ReID'];
  const arrow = '<svg class="kd-arrow" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M2 8h11M9 3.5 13.5 8 9 12.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const news = [['Royal decree', 'Lilac is now the official colour of every Monday', 'By order of Her Majesty Queen MingYue, everyone is asked to wear or pin something lilac on Mondays.', 2],
    ['Ministry of Transport', 'Royal Moon Airlines now flies to the UnRead Isles', 'New daily flights from ReTidl City. Royal Class passengers get a free book.', 6],
    ['Ministry of Education', 'Secretary Degeneres opens a new university in Kindness Valley', 'Its first lesson: be kind to one another.', 11]];
  host.innerHTML = `
    <section class="kd-hero">
      <div class="kd-hero-text">
        <span class="kd-eyebrow">${esc(t('Official portal of the Royal Government'))}</span>
        <h1>${esc(t('Welcome to the Kingdom of ReTidl'))}</h1>
        <p>${esc(t('Welcome, {name}. Here you can apply for a visa or citizenship, get your ReID, book flights and meet the government.', { name: name() }))}</p>
        <div class="kd-hero-btns"><button type="button" class="kd-btn start" data-k="go" data-p="${next[0]}">${esc(t(next[1]))}${arrow}</button>
          <button type="button" class="kd-btn line" data-k="go" data-p="flights">${esc(t('Book a flight'))}</button></div>
        <p class="kd-motto">“${esc(t('Pin, Clip, Rule.'))}”</p>
      </div>
      <aside class="kd-hero-card kd-st-${st}">
        <small>${esc(t('Your status'))}</small>
        <b class="kd-hero-st"><i class="kd-dot-${st}"></i>${esc(t({ citizen: 'Citizen of the Kingdom of ReTidl', visa: 'Visa holder', visitor: 'Visitor' }[st]))}</b>
        <span>${st === 'citizen' ? esc(t('Citizen number {n} · home city {c}', { n: K.me.citizen.number, c: cityName(K.me.citizen.city) })) : st === 'visa' ? esc(t('{type} {n} · valid until {d}', { type: t(VISA[K.me.visa.type][0]), n: K.me.visa.number, d: date(K.me.visa.until) })) : esc(t('You have no visa yet. Apply for one to fly in the kingdom.'))}</span>
        <hr><small>${esc(t('Royal Treasury'))}</small><b class="kd-hero-coins" data-count="${K.me.coins}">${coins(K.me.coins)}</b>
      </aside>
      <div class="kd-hero-crest" aria-hidden="true">${CREST(320)}</div>
    </section>
    <h2 class="kd-h2">${esc(t('Services'))}</h2>
    <div class="kd-tiles">${tiles.map(([p, a, b]) => `<button type="button" class="kd-tile" data-k="go" data-p="${p}"><span class="kd-tile-ic">${ICON[p]}</span><span class="kd-tile-t"><b>${esc(t(a))}${arrow}</b><span>${esc(t(b))}</span></span></button>`).join('')}</div>
    <div class="kd-two">
      <section><h2 class="kd-h2">${esc(t('News from the Palace'))}</h2>
        ${news.map(([tag, h, p, ago]) => `<article class="kd-news"><div class="kd-news-meta"><span class="kd-tag">${esc(t(tag))}</span><time>${esc(date(Date.now() - ago * 864e5))}</time></div><b>${esc(t(h))}</b><p>${esc(t(p))}</p></article>`).join('')}
      </section>
      <section><h2 class="kd-h2">${esc(t('The kingdom in numbers'))}</h2>
        <div class="kd-stats">
          <div><b data-count="${K.stats.citizens}">${K.stats.citizens.toLocaleString()}</b><span>${esc(t('citizens'))}</span></div>
          <div><b data-count="${K.stats.visas}">${K.stats.visas.toLocaleString()}</b><span>${esc(t('visas given'))}</span></div>
          <div><b data-count="${K.cities.length}">${K.cities.length}</b><span>${esc(t('cities'))}</span></div>
          <div><b data-count="${K.stats.flights}">${K.stats.flights.toLocaleString()}</b><span>${esc(t('flights booked'))}</span></div>
        </div>
        <div class="kd-gov-mini"><h3>${esc(t('Your government'))}</h3>${K.officials.map((o) => `<button type="button" data-k="go" data-p="gov" title="${esc(o.name)}">${o.photo ? `<img src="${esc(o.photo)}" alt="">` : `<span>${esc(initials(o.name))}</span>`}</button>`).join('')}</div>
      </section>
    </div>`;
}
const initials = (n) => n.split(/[\s·]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('');

// ------------------------------------------------------------------ Visa
function visaSticker(v) {
  const mrz = `V<RTD${(S.me.username || '').toUpperCase().replace(/[^A-Z0-9]/g, '<').padEnd(20, '<').slice(0, 20)}<<<<<<<<<<<<<<<<<<<`.slice(0, 44);
  const mrz2 = `${v.number.replace(/-/g, '')}<RTD${new Date(v.until).toISOString().slice(2, 10).replace(/-/g, '')}<${v.type.toUpperCase()}`.padEnd(44, '<').slice(0, 44);
  return `<div class="kd-visa-card">
    <div class="kd-visa-top">${CREST(34)}<b>${esc(t('KINGDOM OF RETIDL · VISA'))}</b><span class="kd-stamp">${esc(t('APPROVED'))}</span></div>
    <div class="kd-visa-body">
      <img class="kd-photo" src="${esc(avatarUrl(S.me))}" alt="">
      <dl>
        <div><dt>${esc(t('Name'))}</dt><dd>${esc(name())}</dd></div>
        <div><dt>${esc(t('Visa type'))}</dt><dd>${esc(t(VISA[v.type][0]))}</dd></div>
        <div><dt>${esc(t('Visa number'))}</dt><dd>${esc(v.number)}</dd></div>
        <div><dt>${esc(t('Port of entry'))}</dt><dd>${esc(cityName(v.city))}</dd></div>
        <div><dt>${esc(t('Issued'))}</dt><dd>${esc(date(v.at))}</dd></div>
        <div><dt>${esc(t('Valid until'))}</dt><dd>${esc(date(v.until))}</dd></div>
      </dl>
    </div>
    <div class="kd-mrz">${esc(mrz)}<br>${esc(mrz2)}</div>
  </div>`;
}
function visa(s, host) {
  const v = K.me.visa;
  if (K.me.citizen) {
    host.innerHTML = `<h1 class="kd-h1">${esc(t('Visa'))}</h1><div class="kd-note ok">${ICON.citizen}<div><b>${esc(t('You are a citizen'))}</b><span>${esc(t('Citizens of the Kingdom of ReTidl don’t need a visa. Your ReID is all you need.'))}</span></div></div>
      <button type="button" class="kd-btn" data-k="go" data-p="reid">${esc(t('Show my ReID'))}</button>`;
    return;
  }
  if (v && !s.renew) {
    host.innerHTML = `<h1 class="kd-h1">${esc(t('Your visa'))}</h1>
      <p class="kd-lead">${esc(t('Your visa has been approved by the Ministry of State. Show it at the airport when you fly.'))}</p>
      ${visaSticker(v)}
      <div class="kd-row"><button type="button" class="kd-btn" data-k="go" data-p="citizen">${esc(t('Apply for citizenship'))}</button><button type="button" class="kd-btn ghost" data-k="renew">${esc(t('Apply for a new visa'))}</button></div>`;
    return;
  }
  host.innerHTML = `<h1 class="kd-h1">${esc(t('Apply for a visa'))}</h1>
    <p class="kd-lead">${esc(t('Fill in the form below. The Ministry of State answers in a few seconds.'))}</p>
    <form class="kd-form" data-kf="visa">
      <fieldset><legend>${esc(t('1. Type of visa'))}</legend>
        <div class="kd-choices">${Object.entries(VISA).map(([k, [a, b]], i) => `<label class="kd-choice"><input type="radio" name="type" value="${k}" ${(v?.type || 'tourist') === k ? 'checked' : i === 0 && !v ? 'checked' : ''}><span><b>${esc(t(a))}</b><small>${esc(t(b))}</small></span></label>`).join('')}</div>
      </fieldset>
      <fieldset><legend>${esc(t('2. Your trip'))}</legend>
        <div class="kd-grid2">
          <label class="kd-field"><span>${esc(t('Full name'))}</span><input class="kd-in" value="${esc(name())}" disabled></label>
          <label class="kd-field"><span>${esc(t('Length of stay'))}</span><select class="kd-in" name="stay">${sel(K.stays.map((d) => [String(d), d === 365 ? t('1 year') : t('{n} days', { n: d })]), String(v?.stay || 30))}</select></label>
          <label class="kd-field"><span>${esc(t('City of arrival'))}</span><select class="kd-in" name="city">${cityOpts(v?.city || 'RTC')}</select></label>
        </div>
        <label class="kd-field"><span>${esc(t('Why are you visiting the kingdom?'))}</span><textarea class="kd-in" name="purpose" rows="3" maxlength="300" placeholder="${esc(t('For example: to see the lilac fields and meet JiaFei.'))}"></textarea></label>
      </fieldset>
      <fieldset><legend>${esc(t('3. Declaration'))}</legend>
        <label class="kd-check"><input type="checkbox" name="pin"><span>${esc(t('I promise to pin at least one beautiful thing during my stay.'))}</span></label>
        <label class="kd-check"><input type="checkbox" name="honest"><span>${esc(t('I confirm that my answers are true.'))}</span></label>
      </fieldset>
      <div class="kd-row"><button class="kd-btn">${esc(t('Submit application'))}</button>${v ? `<button type="button" class="kd-btn ghost" data-k="unrenew">${esc(t('Cancel'))}</button>` : ''}</div>
    </form>`;
}

// ------------------------------------------------------------------ Citizenship
function citizen(s, host) {
  if (K.me.citizen) {
    host.innerHTML = `<h1 class="kd-h1">${esc(t('Citizenship'))}</h1>
      <div class="kd-note ok">${ICON.citizen}<div><b>${esc(t('You are a citizen of the Kingdom of ReTidl'))}</b><span>${esc(t('Citizen number {n} · since {d}', { n: K.me.citizen.number, d: date(K.me.citizen.at) }))}</span></div></div>
      <button type="button" class="kd-btn" data-k="go" data-p="reid">${esc(t('Show my ReID'))}</button>`;
    return;
  }
  if (!K.me.visa) {
    host.innerHTML = `<h1 class="kd-h1">${esc(t('Apply for citizenship'))}</h1>
      <div class="kd-note">${ICON.warn}<div><b>${esc(t('You need a visa first'))}</b><span>${esc(t('Only people with a visa can apply for citizenship. It takes less than a minute.'))}</span></div></div>
      <button type="button" class="kd-btn" data-k="go" data-p="visa">${esc(t('Apply for a visa'))}</button>`;
    return;
  }
  host.innerHTML = `<h1 class="kd-h1">${esc(t('Apply for citizenship'))}</h1>
    <p class="kd-lead">${esc(t('Citizens get a ReID card and a gift of {c} from the Royal Treasury.', { c: coins(2500) }))}</p>
    <form class="kd-form" data-kf="citizen">
      <fieldset><legend>${esc(t('1. Your home city'))}</legend>
        <label class="kd-field"><span>${esc(t('Where will you live?'))}</span><select class="kd-in" name="city">${cityOpts(K.me.visa.city)}</select></label>
      </fieldset>
      <fieldset><legend>${esc(t('2. Citizenship test'))}</legend>
        <p class="kd-hint">${esc(t('All the answers are on the Government and Map pages.'))}</p>
        ${K.quiz.map((q, i) => `<div class="kd-q"><b>${i + 1}. ${esc(t(q.q))}</b>${q.a.map((a, j) => `<label class="kd-check"><input type="radio" name="q${i}" value="${j}"><span>${esc(t(a))}</span></label>`).join('')}</div>`).join('')}
      </fieldset>
      <fieldset><legend>${esc(t('3. Oath of Loyalty'))}</legend>
        <blockquote class="kd-oath">${esc(t('I swear to be loyal to Her Majesty Queen MingYue, to respect the laws of the Kingdom of ReTidl, to be kind to my fellow citizens and to pin beautiful things.'))}</blockquote>
        <label class="kd-check"><input type="checkbox" name="oath"><span>${esc(t('I take the Oath of Loyalty.'))}</span></label>
      </fieldset>
      <button class="kd-btn gold">${esc(t('Become a citizen'))}</button>
    </form>`;
}

// ------------------------------------------------------------------ ReID
const MRZ = (c) => {
  const n = (S.me.username || '').toUpperCase().replace(/[^A-Z0-9]/g, '<');
  const issued = new Date(c.at), until = new Date(c.at); until.setFullYear(until.getFullYear() + 10);
  const d = (x) => x.toISOString().slice(2, 10).replace(/-/g, '');
  return [`IDRTD${c.number}<<<<<<<<<<<<<<<<<<<<<<<<<`.slice(0, 30), `${d(issued)}0X${d(until)}9RTD<<<<<<<<<<<`.slice(0, 30), `${n}<<${c.city}`.padEnd(30, '<').slice(0, 30)];
};
function reid(s, host) {
  const c = K.me.citizen;
  if (!c) {
    host.innerHTML = `<h1 class="kd-h1">${esc(t('ReID'))}</h1>
      <p class="kd-lead">${esc(t('ReID is the official ID card of the Kingdom of ReTidl. Every citizen gets one.'))}</p>
      <div class="kd-reid kd-reid-sample">${reidFront({ number: 'RT000000000', city: 'RTC', at: Date.now() }, true)}</div>
      <div class="kd-note">${ICON.warn}<div><b>${esc(t('Only citizens have a ReID'))}</b><span>${esc(t(K.me.visa ? 'You have a visa. Apply for citizenship to get your ReID.' : 'Get a visa, then apply for citizenship to get your ReID.'))}</span></div></div>
      <button type="button" class="kd-btn" data-k="go" data-p="${K.me.visa ? 'citizen' : 'visa'}">${esc(t(K.me.visa ? 'Apply for citizenship' : 'Apply for a visa'))}</button>`;
    return;
  }
  host.innerHTML = `<h1 class="kd-h1">${esc(t('My ReID'))}</h1>
    <p class="kd-lead">${esc(t('Tap the card to see the back.'))}</p>
    <div class="kd-reid" data-k="flip"><div class="kd-reid-in"><div class="kd-reid-front">${reidFront(c)}</div><div class="kd-reid-back">${reidBack(c)}</div></div></div>
    <div class="kd-row"><button type="button" class="kd-btn" data-k="download">${esc(t('Download picture'))}</button><button type="button" class="kd-btn ghost" data-k="flip">${esc(t('Turn over'))}</button></div>`;
}
function reidFront(c, sample = false) {
  const until = new Date(c.at); until.setFullYear(until.getFullYear() + 10);
  return `<div class="kd-id-face">
    <div class="kd-id-top">${CREST(30)}<div><b>${esc(t('KINGDOM OF RETIDL'))}</b><small>${esc(t('ReID · Royal Identity Card'))}</small></div><span class="kd-chip"></span></div>
    <div class="kd-id-body">
      <div class="kd-id-photo"><img src="${esc(sample ? '/avatars/default-0.png' : avatarUrl(S.me))}" alt=""></div>
      <dl>
        <div class="w"><dt>${esc(t('Name'))}</dt><dd>${esc(sample ? t('Your name') : name())}</dd></div>
        <div><dt>${esc(t('Citizen no.'))}</dt><dd>${esc(c.number)}</dd></div>
        <div><dt>${esc(t('Nationality'))}</dt><dd>${esc(t('ReTidlian'))}</dd></div>
        <div><dt>${esc(t('Home city'))}</dt><dd>${esc(cityName(c.city))}</dd></div>
        <div><dt>${esc(t('Username'))}</dt><dd>@${esc(sample ? 'you' : S.me.username)}</dd></div>
        <div><dt>${esc(t('Issued'))}</dt><dd>${esc(date(c.at))}</dd></div>
        <div><dt>${esc(t('Expires'))}</dt><dd>${esc(date(until.getTime()))}</dd></div>
      </dl>
    </div>
    <div class="kd-id-sign">${esc(sample ? t('Your name') : name())}</div>
    <div class="kd-holo">${CREST(54)}</div>
    ${sample ? `<div class="kd-id-sample">${esc(t('SAMPLE'))}</div>` : ''}
  </div>`;
}
function reidBack(c) {
  return `<div class="kd-id-face kd-id-backface">
    <div class="kd-id-back-top"><span>${esc(t('Address'))}</span><b>${esc(cityName(c.city))}, ${esc(t(city(c.city)?.region || ''))}</b></div>
    <div class="kd-id-back-mid">${barcode(c.number, 220, 44)}<div class="kd-seal">${CREST(46)}<small>${esc(t('Seal of the Queen'))}</small></div></div>
    <p>${esc(t('This card belongs to the Royal Government of the Kingdom of ReTidl. If found, please return it to any Royal Moon Airlines desk.'))}</p>
    <div class="kd-mrz">${MRZ(c).map(esc).join('<br>')}</div>
  </div>`;
}
/** the ReID as a picture (drawn on a canvas, so it can be saved) */
async function downloadReid() {
  const c = K.me.citizen;
  const W = 1012, H = 638, cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const r = (x, y, w, h, rad) => { g.beginPath(); g.roundRect(x, y, w, h, rad); };
  const bg = '#f7f4fb';
  r(0, 0, W, H, 36); g.fillStyle = bg; g.fill();
  g.save(); g.clip();
  g.globalAlpha = 0.09;
  for (let i = 0; i < 14; i++) { g.beginPath(); g.arc(W - 160, H - 120, 40 + i * 32, 0, Math.PI * 2); g.lineWidth = 2; g.strokeStyle = '#3b1a6e'; g.stroke(); }
  for (let y = 120; y < H; y += 14) { g.beginPath(); for (let x = 0; x <= W; x += 8) g.lineTo(x, y + Math.sin(x / 38 + y / 50) * 5); g.lineWidth = 1; g.strokeStyle = '#3b1a6e'; g.stroke(); }
  g.globalAlpha = 1;
  g.fillStyle = '#3b1a6e'; g.fillRect(0, 0, W, 112); g.fillStyle = '#d4af37'; g.fillRect(0, 112, W, 5);
  g.restore();
  const crest = new Image();
  crest.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(CREST(64).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '));
  const photo = new Image();
  photo.src = avatarUrl(S.me);
  await Promise.all([crest, photo].map((im) => new Promise((ok) => { im.onload = ok; im.onerror = ok; })));
  try { g.drawImage(crest, 32, 22, 70, 70); } catch { /* */ }
  g.fillStyle = '#fff'; g.font = '700 34px Georgia, serif'; g.fillText(t('KINGDOM OF RETIDL'), 120, 58);
  g.font = '500 20px system-ui, sans-serif'; g.fillStyle = '#e4d9f5'; g.fillText(t('ReID · Royal Identity Card'), 120, 88);
  r(W - 130, 30, 90, 62, 12); g.fillStyle = '#d4af37'; g.fill();
  r(40, 140, 230, 290, 18); g.save(); g.clip();
  try { g.drawImage(photo, 40, 140, 230, 290); } catch { g.fillStyle = '#ddd'; g.fillRect(40, 140, 230, 290); }
  g.restore();
  const field = (label, value, x, y) => { g.fillStyle = '#6b5b95'; g.font = '600 16px system-ui, sans-serif'; g.fillText(label.toUpperCase(), x, y); g.fillStyle = '#1e1336'; g.font = '700 26px system-ui, sans-serif'; g.fillText(value, x, y + 32); };
  const until = new Date(c.at); until.setFullYear(until.getFullYear() + 10);
  field(t('Name'), name().slice(0, 32), 300, 160);
  field(t('Citizen no.'), c.number, 300, 240); field(t('Nationality'), t('ReTidlian'), 640, 240);
  field(t('Home city'), cityName(c.city), 300, 320); field(t('Username'), '@' + S.me.username, 640, 320);
  field(t('Issued'), date(c.at), 300, 400); field(t('Expires'), date(until.getTime()), 640, 400);
  g.fillStyle = '#3b1d77'; g.font = 'italic 32px "Brush Script MT", "Segoe Script", cursive'; g.fillText(name().slice(0, 28), 44, 484);
  g.fillStyle = 'rgba(255,255,255,.65)'; g.fillRect(0, H - 120, W, 120);
  g.fillStyle = '#1e1336'; g.font = '600 24px ui-monospace, Consolas, monospace';
  MRZ(c).forEach((l, i) => g.fillText(l, 44, H - 82 + i * 30));
  g.fillStyle = '#6b5b95'; g.font = '500 14px system-ui, sans-serif'; g.fillText(t(DISCLAIMER), W - 20 - g.measureText(t(DISCLAIMER)).width, 128);
  const a = document.createElement('a');
  a.href = cv.toDataURL('image/png');
  a.download = `ReID-${c.number}.png`;
  a.click();
}

// ------------------------------------------------------------------ Government
function gov(s, host) {
  host.innerHTML = `<h1 class="kd-h1">${esc(t('Government'))}</h1>
    <p class="kd-lead">${esc(t('The Royal Government of the Kingdom of ReTidl, led by Her Majesty Queen MingYue.'))}</p>
    <div class="kd-officials">${K.officials.map((o, i) => `<article class="kd-official ${i === 0 ? 'queen' : ''}" data-key="${esc(o.key)}" style="--i:${i}">
      <div class="kd-off-photo">${o.photo ? `<img src="${esc(o.photo)}" alt="${esc(o.name)}">` : `<span>${esc(initials(o.name))}</span>`}${i === 0 ? '<svg class="kd-off-crown" viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M3 17.5h18l1.3-11-5.8 4.5L12 4 7.5 11 1.7 6.5z" fill="#f7d774" stroke="#8a5d00" stroke-width="1.2" stroke-linejoin="round"/><rect x="3" y="18.5" width="18" height="2.5" rx="1" fill="#f7d774" stroke="#8a5d00" stroke-width="1"/></svg>' : ''}</div>
      <div class="kd-off-text"><small>${esc(t(o.title))}</small><b>${esc(o.name)}</b><p>${esc(t(o.bio))}</p>
      ${K.canEdit ? `<div class="kd-row"><button type="button" class="kd-btn small ghost" data-k="photo">${esc(t(o.photo ? 'Change photo' : 'Add photo'))}</button>${o.photo ? `<button type="button" class="kd-btn small ghost" data-k="nophoto">${esc(t('Remove'))}</button>` : ''}</div>` : ''}</div>
    </article>`).join('')}</div>
    <h2 class="kd-h2">${esc(t('Ministries'))}</h2>
    <div class="kd-ministries">${[['Ministry of State', 'Visas, embassies and friendships with other countries.'], ['Ministry of Education', 'Schools and the universities of Kindness Valley.'], ['Ministry of Pins', 'Keeps the kingdom beautiful, one pin at a time.'], ['Ministry of Transport', 'Royal Moon Airlines and every airport.'], ['Royal Treasury', 'ReCoins, the currency of the kingdom.']].map(([a, b]) => `<div><b>${esc(t(a))}</b><span>${esc(t(b))}</span></div>`).join('')}</div>`;
}

// ------------------------------------------------------------------ Map
const ISLAND = 'M180 380C150 300 210 205 290 170 360 140 430 92 520 80 600 70 690 118 735 168 795 198 885 232 884 300 886 360 832 402 812 450 790 510 702 522 640 560 570 600 470 572 420 542 360 520 300 502 250 462 210 432 190 410 180 380Z';
function mapSVG(sel) {
  const cap = K.cities.find((c) => c.capital);
  const trees = [[360, 470], [380, 495], [415, 500], [430, 470], [372, 445], [405, 445]].map(([x, y]) => `<path d="M${x} ${y - 12}l7 12h-14z" class="kd-tree"/>`).join('');
  const peaks = [[505, 118, 24], [612, 108, 30], [648, 128, 24], [686, 150, 18]].map(([x, y, h]) => `<path d="M${x - h} ${y + h * 0.7}L${x} ${y - h * 0.3}L${x + h} ${y + h * 0.7}Z" class="kd-peak"/><path d="M${x - h * 0.3} ${y}L${x} ${y - h * 0.3}L${x + h * 0.3} ${y}Z" class="kd-snow"/>`).join('');
  return `<svg class="kd-map" viewBox="120 40 820 580" role="img" aria-label="${esc(t('Map of the Kingdom of ReTidl'))}">
    <defs><pattern id="kdw" width="40" height="22" patternUnits="userSpaceOnUse"><path d="M0 11q10-7 20 0t20 0" fill="none" class="kd-wave"/></pattern>
      <filter id="kdsh"><feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="#3b1d77" flood-opacity=".25"/></filter></defs>
    <rect x="120" y="40" width="820" height="580" class="kd-sea"/><rect x="120" y="40" width="820" height="580" fill="url(#kdw)"/>
    <path d="${ISLAND}" class="kd-land" filter="url(#kdsh)"/>
    <ellipse cx="870" cy="562" rx="34" ry="20" class="kd-land"/><ellipse cx="915" cy="590" rx="18" ry="11" class="kd-land"/><ellipse cx="840" cy="600" rx="14" ry="9" class="kd-land"/>
    <path d="M560 150C540 220 520 280 495 330S330 380 215 400" class="kd-river"/><path d="M495 330C520 400 535 460 545 510" class="kd-river"/>
    <ellipse cx="548" cy="508" rx="34" ry="17" class="kd-lake"/>
    ${peaks}${trees}
    <text x="300" y="290" class="kd-region">${esc(t('Moonlit Coast').toUpperCase())}</text><text x="470" y="400" class="kd-region">${esc(t('Crown Province').toUpperCase())}</text>
    <text x="640" y="260" class="kd-region">${esc(t('Lilac Highlands').toUpperCase())}</text><text x="690" y="510" class="kd-region">${esc(t('Sugar Coast').toUpperCase())}</text>
    <text x="830" y="630" class="kd-region">${esc(t('Outer Isles').toUpperCase())}</text>
    <text x="160" y="560" class="kd-seaname">${esc(t('Lilac Sea'))}</text><text x="852" y="80" class="kd-seaname" text-anchor="end">${esc(t('Moonlight Ocean'))}</text>
    ${K.cities.filter((c) => !c.capital).map((c, i) => `<path style="--i:${i}" d="M${cap.x} ${cap.y}Q${(cap.x + c.x) / 2} ${Math.min(cap.y, c.y) - 40} ${c.x} ${c.y}" class="kd-route ${sel === c.id ? 'on' : ''}"/>`).join('')}
    ${K.cities.map((c, i) => `<g style="--i:${i}" class="kd-city ${c.capital ? 'cap' : ''} ${sel === c.id ? 'on' : ''}" data-k="city" data-city="${c.id}" tabindex="0" role="button" aria-label="${esc(t(c.name))}">
      ${c.capital ? `<path d="M${c.x} ${c.y - 11}l3.2 7 7.6.7-5.7 5 1.7 7.4L${c.x} ${c.y + 7}l-6.8 4.1 1.7-7.4-5.7-5 7.6-.7z" class="kd-star"/>` : `<circle cx="${c.x}" cy="${c.y}" r="7" class="kd-dot"/>`}
      <text x="${c.x}" y="${c.y + (c.y > 520 ? -15 : 24)}" class="kd-cname">${esc(t(c.name))}</text></g>`).join('')}
    <g transform="translate(895 95)" class="kd-compass"><circle r="26"/><path d="M0-22 6 0 0 22-6 0z"/><text y="-30">N</text></g>
    <g transform="translate(150 600)" class="kd-scale"><path d="M0 0h80M0-5v10M40-3v6M80-5v10"/><text x="88" y="4">100 km</text></g>
  </svg>`;
}
function map(s, host) {
  const c = city(s.city || 'RTC');
  host.innerHTML = `<h1 class="kd-h1">${esc(t('Map of the Kingdom of ReTidl'))}</h1>
    <div class="kd-mapwrap">
      <div class="kd-mapbox">${mapSVG(c.id)}</div>
      <aside class="kd-cityinfo">
        <div class="kd-city-em">${c.emoji}</div>
        <small>${esc(t(c.region))}${c.capital ? ' · ' + esc(t('Capital')) : ''}</small>
        <h2>${esc(t(c.name))} <span class="kd-code">${c.id}</span></h2>
        <p>${esc(t(c.desc))}</p>
        <dl><div><dt>${esc(t('Population'))}</dt><dd>${c.pop.toLocaleString()}</dd></div><div><dt>${esc(t('Airport'))}</dt><dd>${esc(t('{c} International', { c: t(c.name) }))}</dd></div></dl>
        <div class="kd-row"><button type="button" class="kd-btn" data-k="flyto" data-city="${c.id}">${esc(t('Fly here'))}</button><button type="button" class="kd-btn ghost" data-k="flyfrom" data-city="${c.id}">${esc(t('Fly from here'))}</button></div>
      </aside>
    </div>
    <h2 class="kd-h2">${esc(t('Every city'))}</h2>
    <div class="kd-citylist">${K.cities.map((x) => `<button type="button" class="${x.id === c.id ? 'on' : ''}" data-k="city" data-city="${x.id}"><span>${x.emoji}</span><b>${esc(t(x.name))}</b><small>${esc(t(x.region))}</small></button>`).join('')}</div>`;
}

// ------------------------------------------------------------------ Flights (Royal Moon Airlines)
const STEPS = [['search', 'Search'], ['results', 'Flights'], ['seats', 'Seats'], ['pax', 'Passengers'], ['pay', 'Payment']];
function flights(s, host) {
  const f = s.fl;
  const steps = f.step === 'trips' || f.step === 'done' ? '' : `<ol class="kd-steps">${STEPS.map(([k, l], i) => `<li class="${k === f.step ? 'on' : STEPS.findIndex(([x]) => x === f.step) > i ? 'done' : ''}">${esc(t(l))}</li>`).join('')}</ol>`;
  host.innerHTML = `<h1 class="kd-h1">${esc(t(f.step === 'trips' ? 'My trips' : 'Book a flight'))}</h1>
    <div class="kd-air-head"><span class="kd-air-logo">${ICON.plane}</span><div><b>Royal Moon Airlines</b><small>${esc(t('The official airline of the Kingdom of ReTidl'))}</small></div>
    <span class="kd-tabs"><button type="button" data-k="fstep" data-step="search" class="${f.step !== 'trips' ? 'on' : ''}">${esc(t('Book'))}</button><button type="button" data-k="fstep" data-step="trips" class="${f.step === 'trips' ? 'on' : ''}">${esc(t('My trips'))}${K.me.trips.filter((b) => !b.cancelled && b.date >= today()).length ? ` <i>${K.me.trips.filter((b) => !b.cancelled && b.date >= today()).length}</i>` : ''}</button></span></div>
    ${steps}<div class="kd-air"></div>`;
  const box = host.querySelector('.kd-air');
  ({ search: fSearch, results: fResults, seats: fSeats, pax: fPax, pay: fPay, done: fDone, trips: fTrips })[f.step](s, box);
}
function fSearch(s, box) {
  const q = s.fl.q;
  box.innerHTML = `<form class="kd-search" data-kf="fsearch">
    <label class="kd-field"><span>${esc(t('From'))}</span><select class="kd-in" name="from">${cityOpts(q.from)}</select></label>
    <button type="button" class="kd-swap" data-k="swap" aria-label="${esc(t('Swap'))}">${ICON.swap}</button>
    <label class="kd-field"><span>${esc(t('To'))}</span><select class="kd-in" name="to">${cityOpts(q.to)}</select></label>
    <label class="kd-field"><span>${esc(t('Departure'))}</span><input class="kd-in" type="date" name="date" value="${esc(q.date)}" min="${today()}" max="${addDays(today(), 330)}"></label>
    <label class="kd-field"><span>${esc(t('Passengers'))}</span><select class="kd-in" name="pax">${sel([1, 2, 3, 4].map((n) => [String(n), n === 1 ? t('1 adult') : t('{n} adults', { n })]), String(q.pax))}</select></label>
    <button class="kd-btn gold big">${esc(t('Search flights'))}</button>
  </form>
  <h2 class="kd-h2">${esc(t('Popular routes'))}</h2>
  <div class="kd-routes">${[['RTC', 'MYH'], ['RTC', 'CKB'], ['JFS', 'URI'], ['CLP', 'DBC'], ['TDP', 'VLP'], ['RTC', 'LLK']].map(([a, b]) => `<button type="button" data-k="route" data-from="${a}" data-to="${b}"><span>${city(b).emoji}</span><b>${esc(cityName(a))} → ${esc(cityName(b))}</b><small>${esc(t('Daily nonstop flights'))}</small></button>`).join('')}</div>`;
}
async function fResults(s, box) {
  const q = s.fl.q;
  box.innerHTML = `<div class="kd-res-head"><b>${esc(cityName(q.from))} → ${esc(cityName(q.to))}</b><span>${esc(day(q.date, { weekday: 'long', day: 'numeric', month: 'long' }))} · ${esc(q.pax === 1 ? t('1 adult') : t('{n} adults', { n: q.pax }))}</span>
    <button type="button" class="kd-btn small ghost" data-k="fstep" data-step="search">${esc(t('Change search'))}</button></div>
    <div class="kd-days"></div>
    <div class="kd-sort"><span>${esc(t('Sort by'))}</span><select class="kd-in small" data-k-sort>${sel([['dep', t('Departure time')], ['price', t('Lowest price')]], s.fl.sort || 'dep')}</select></div>
    <div class="kd-flist"><div class="kd-loading"><div class="kd-spin"></div></div></div>`;
  box.querySelector('[data-k-sort]').onchange = (e) => { s.fl.sort = e.target.value; drawList(); };
  // the week around the day, with the lowest price of each
  const daysBox = box.querySelector('.kd-days');
  const days = [-3, -2, -1, 0, 1, 2, 3].map((n) => addDays(q.date, n)).filter((d) => d >= today());
  daysBox.innerHTML = days.map((d) => `<button type="button" data-k="day" data-day="${d}" class="${d === q.date ? 'on' : ''}"><small>${esc(day(d))}</small><b>…</b></button>`).join('');
  days.forEach(async (d) => {
    const r = await req('kd:flights', { from: q.from, to: q.to, date: d });
    const b = daysBox.querySelector(`[data-day="${d}"] b`);
    if (b) b.textContent = r.flights?.length ? coins(Math.min(...r.flights.map((x) => x.fares.basic))) : '—';
  });
  const r = await req('kd:flights', { from: q.from, to: q.to, date: q.date });
  if (r.error) { box.querySelector('.kd-flist').innerHTML = `<div class="kd-empty">${esc(t(r.error))}</div>`; return; }
  s.fl.list = r.flights;
  function drawList() {
    const list = [...s.fl.list].sort((a, b) => (s.fl.sort === 'price' ? a.fares.basic - b.fares.basic : a.dep - b.dep));
    box.querySelector('.kd-flist').innerHTML = list.map((f) => `<article class="kd-flight ${f.gone ? 'gone' : ''}">
      <div class="kd-ftimes"><div><b>${hm(f.dep)}</b><small>${f.from}</small></div>
        <div class="kd-fline"><small>${esc(dur(f.mins))}</small><span>${ICON.plane}</span><small>${esc(t('Nonstop'))}</small></div>
        <div><b>${hm(f.arr)}${f.arr >= 1440 ? '<sup>+1</sup>' : ''}</b><small>${f.to}</small></div></div>
      <div class="kd-fmeta"><b>${esc(f.code)}</b><span>${esc(f.plane)}</span>${f.gone ? `<span class="kd-red">${esc(t('Departed'))}</span>` : f.left < 20 ? `<span class="kd-red">${esc(t('Only {n} seats left', { n: f.left }))}</span>` : ''}</div>
      <div class="kd-fares">${Object.keys(FARES).map((k) => `<button type="button" data-k="fare" data-flight="${f.id}" data-fare="${k}" ${f.gone ? 'disabled' : ''} class="kd-fare kd-fare-${k}"><small>${esc(t(FARES[k][0]))}</small><b>${coins(f.fares[k])}</b></button>`).join('')}</div>
    </article>`).join('') || `<div class="kd-empty">${esc(t('No flights on this day.'))}</div>`;
  }
  drawList();
}
async function fSeats(s, box) {
  const f = s.fl;
  box.innerHTML = '<div class="kd-loading"><div class="kd-spin"></div></div>';
  const r = await req('kd:seats', { flight: f.flight.id });
  if (r.error) { box.innerHTML = `<div class="kd-empty">${esc(t(r.error))}</div>`; return; }
  const taken = new Set(r.taken), royal = f.fare === 'royal';
  f.seats = f.seats.filter((x) => !taken.has(x));
  const seat = (row, L) => {
    const id = row + L, isRoyal = row <= r.royalRows;
    if (isRoyal && !'ACDF'.includes(L)) return '<span class="kd-seat none"></span>';
    const can = royal ? isRoyal : !isRoyal;
    return `<button type="button" class="kd-seat ${isRoyal ? 'royal' : ''} ${taken.has(id) ? 'taken' : ''} ${f.seats.includes(id) ? 'mine' : ''}" data-k="seat" data-seat="${id}" ${taken.has(id) || !can ? 'disabled' : ''} title="${id}">${f.seats.includes(id) ? f.seats.indexOf(id) + 1 : ''}</button>`;
  };
  box.innerHTML = `<div class="kd-seatwrap">
    <div class="kd-plane">
      <div class="kd-nose">${esc(f.flight.plane)}</div>
      <div class="kd-cols"><span></span>${'ABC'.split('').map((l) => `<span>${l}</span>`).join('')}<span></span>${'DEF'.split('').map((l) => `<span>${l}</span>`).join('')}</div>
      ${Array.from({ length: r.rows }, (_, i) => i + 1).map((row) => `${row === r.royalRows + 1 ? `<div class="kd-cabin">${esc(t('Economy'))}</div>` : row === 1 ? `<div class="kd-cabin royal">${esc(t('Royal Class'))}</div>` : ''}<div class="kd-srow ${row <= r.royalRows ? 'royal' : ''}"><span class="kd-rn">${row}</span>${'ABC'.split('').map((L) => seat(row, L)).join('')}<span class="kd-aisle"></span>${'DEF'.split('').map((L) => seat(row, L)).join('')}</div>`).join('')}
    </div>
    <aside class="kd-seatside">
      <h3>${esc(t('Choose your seats'))}</h3>
      <p>${esc(t('Choose {n} seats ({fare}).', { n: f.q.pax, fare: t(FARES[f.fare][0]) }))}</p>
      <ul class="kd-legend"><li><span class="kd-seat"></span>${esc(t('Free'))}</li><li><span class="kd-seat mine"></span>${esc(t('Your choice'))}</li><li><span class="kd-seat taken"></span>${esc(t('Taken'))}</li></ul>
      <div class="kd-chosen">${Array.from({ length: f.q.pax }, (_, i) => `<div><span>${esc(t('Passenger {n}', { n: i + 1 }))}</span><b>${f.seats[i] || '—'}</b></div>`).join('')}</div>
      <div class="kd-row"><button type="button" class="kd-btn ghost" data-k="fstep" data-step="results">${esc(t('Back'))}</button><button type="button" class="kd-btn" data-k="fstep" data-step="pax" ${f.seats.length === f.q.pax ? '' : 'disabled'}>${esc(t('Continue'))}</button></div>
    </aside></div>`;
}
function fPax(s, box) {
  const f = s.fl;
  f.names ||= [];
  f.names[0] ||= name();
  box.innerHTML = `<form class="kd-form" data-kf="fpax">
    ${Array.from({ length: f.q.pax }, (_, i) => `<fieldset><legend>${esc(t('Passenger {n}', { n: i + 1 }))} · ${esc(t('Seat {s}', { s: f.seats[i] }))}</legend>
      <label class="kd-field"><span>${esc(t('Full name'))}</span><input class="kd-in" name="n${i}" maxlength="60" value="${esc(f.names[i] || '')}" required></label></fieldset>`).join('')}
    <fieldset><legend>${esc(t('Checked bags'))}</legend>
      <div class="kd-bags"><button type="button" class="kd-round" data-k="bags" data-d="-1">−</button><b>${f.bags || 0}</b><button type="button" class="kd-round" data-k="bags" data-d="1">+</button><span>${esc(t('{c} each, up to 2 per passenger', { c: coins(25) }))}</span></div>
    </fieldset>
    <div class="kd-row"><button type="button" class="kd-btn ghost" data-k="fstep" data-step="seats">${esc(t('Back'))}</button><button class="kd-btn">${esc(t('Continue'))}</button></div>
  </form>`;
}
function fPay(s, box) {
  const f = s.fl, fl = f.flight, n = f.q.pax;
  const fare = fl.fares[f.fare] * n, bags = (f.bags || 0) * 25, tax = n * 9, total = fare + bags + tax;
  const ok = K.me.citizen || (K.me.visa && K.me.visa.until >= Date.parse(fl.date));
  box.innerHTML = `<div class="kd-pay">
    <section class="kd-review">
      <h3>${esc(t('Your trip'))}</h3>
      <div class="kd-rflight"><b>${hm(fl.dep)} ${esc(cityName(fl.from))}</b><span>${ICON.plane} ${esc(fl.code)} · ${esc(dur(fl.mins))}</span><b>${hm(fl.arr)} ${esc(cityName(fl.to))}</b></div>
      <p>${esc(day(fl.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))} · ${esc(t(FARES[f.fare][0]))} · ${esc(fl.plane)}</p>
      <ul class="kd-perks">${FARES[f.fare][1].map((x) => `<li>${esc(t(x))}</li>`).join('')}</ul>
      <h3>${esc(t('Passengers'))}</h3>
      <ul class="kd-paxlist">${f.names.map((x, i) => `<li><b>${esc(x)}</b><span>${esc(t('Seat {s}', { s: f.seats[i] }))}</span></li>`).join('')}</ul>
    </section>
    <section class="kd-total">
      <h3>${esc(t('Price'))}</h3>
      <div><span>${esc(t('{n} × {fare} fare', { n, fare: t(FARES[f.fare][0]) }))}</span><b>${coins(fare)}</b></div>
      ${bags ? `<div><span>${esc(t('{n} checked bags', { n: f.bags }))}</span><b>${coins(bags)}</b></div>` : ''}
      <div><span>${esc(t('Royal airport tax'))}</span><b>${coins(tax)}</b></div>
      <div class="sum"><span>${esc(t('Total'))}</span><b>${coins(total)}</b></div>
      <div class="kd-treasury"><span>${esc(t('Pay with'))}</span><b>${esc(t('Royal Treasury account'))}</b><small>${esc(t('Balance: {c}', { c: coins(K.me.coins) }))}</small></div>
      ${!ok ? `<div class="kd-note">${ICON.warn}<div><b>${esc(t('You need a visa or citizenship to fly'))}</b><span>${esc(t('Apply for a visa first. It only takes a minute.'))}</span></div></div><button type="button" class="kd-btn" data-k="go" data-p="visa">${esc(t('Apply for a visa'))}</button>`
        : K.me.coins < total ? `<div class="kd-note">${ICON.warn}<div><b>${esc(t('Not enough ReCoins'))}</b><span>${esc(t('Choose a cheaper fare, or become a citizen to get {c} from the Royal Treasury.', { c: coins(2500) }))}</span></div></div>`
        : `<button type="button" class="kd-btn gold big" data-k="pay">${esc(t('Pay {c}', { c: coins(total) }))}</button>`}
      <button type="button" class="kd-btn ghost" data-k="fstep" data-step="pax">${esc(t('Back'))}</button>
    </section>
  </div>`;
}
function boardingPass(b, i) {
  return `<div class="kd-bp ${b.cancelled ? 'cancelled' : ''}">
    <div class="kd-bp-main">
      <div class="kd-bp-top"><span class="kd-air-logo">${ICON.plane}</span><b>Royal Moon Airlines</b><span>${esc(t('Boarding pass'))}</span></div>
      <div class="kd-bp-route"><div><small>${esc(cityName(b.from))}</small><b>${b.from}</b></div><span>${ICON.plane}</span><div><small>${esc(cityName(b.to))}</small><b>${b.to}</b></div></div>
      <div class="kd-bp-grid">
        <div><small>${esc(t('Passenger'))}</small><b>${esc(b.names[i])}</b></div>
        <div><small>${esc(t('Flight'))}</small><b>${esc(b.code)}</b></div>
        <div><small>${esc(t('Date'))}</small><b>${esc(day(b.date))}</b></div>
        <div><small>${esc(t('Boarding'))}</small><b>${hm(b.dep - 40 + 1440)}</b></div>
        <div><small>${esc(t('Departs'))}</small><b>${hm(b.dep)}</b></div>
        <div><small>${esc(t('Gate'))}</small><b>${esc(b.gate)}</b></div>
        <div><small>${esc(t('Seat'))}</small><b>${esc(b.seats[i])}</b></div>
        <div><small>${esc(t('Class'))}</small><b>${esc(t(FARES[b.fare][0]))}</b></div>
      </div>
    </div>
    <div class="kd-bp-stub"><small>${esc(t('Booking code'))}</small><b>${esc(b.pnr)}</b>${barcode(b.pnr + i, 150, 56)}${b.cancelled ? `<span class="kd-red">${esc(t('Cancelled'))}</span>` : ''}</div>
  </div>`;
}
function fDone(s, box) {
  const b = s.fl.booking;
  box.innerHTML = `<div class="kd-done"><svg class="kd-done-ic" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24"/><path d="m15 27 7 7 15-16"/></svg><h2>${esc(t('Your flight is booked!'))}</h2><p>${esc(t('Booking code {pnr}. Have a royal flight!', { pnr: b.pnr }))}</p></div>
    <div class="kd-bps-done">${b.names.map((_, i) => boardingPass(b, i)).join('')}</div>
    <div class="kd-row"><button type="button" class="kd-btn" data-k="fstep" data-step="trips">${esc(t('My trips'))}</button><button type="button" class="kd-btn ghost" data-k="fstep" data-step="search">${esc(t('Book another flight'))}</button></div>`;
}
function fTrips(s, box) {
  const list = K.me.trips;
  const up = list.filter((b) => !b.cancelled && b.date >= today()), past = list.filter((b) => b.cancelled || b.date < today()).reverse();
  const row = (b) => `<article class="kd-trip ${b.cancelled ? 'cancelled' : ''}" data-pnr="${esc(b.pnr)}">
    <div><b>${esc(cityName(b.from))} → ${esc(cityName(b.to))}</b><span>${esc(day(b.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))} · ${hm(b.dep)} · ${esc(b.code)} · ${esc(t(FARES[b.fare][0]))}</span>
      <small>${esc(t('Booking code {pnr}', { pnr: b.pnr }))} · ${esc(b.names.length === 1 ? t('1 passenger') : t('{n} passengers', { n: b.names.length }))} · ${coins(b.total)}${b.cancelled ? ' · ' + esc(t('Cancelled')) : ''}</small></div>
    <span class="kd-row"><button type="button" class="kd-btn small" data-k="bp">${esc(t('Boarding pass'))}</button>${!b.cancelled && b.date >= today() ? `<button type="button" class="kd-btn small ghost" data-k="cancel">${esc(t('Cancel'))}</button>` : ''}</span>
    <div class="kd-bps" hidden></div>
  </article>`;
  box.innerHTML = `<h2 class="kd-h2">${esc(t('Upcoming trips'))}</h2>${up.map(row).join('') || `<div class="kd-empty">${esc(t('No trips yet. Where do you want to go?'))}<button type="button" class="kd-btn" data-k="fstep" data-step="search">${esc(t('Book a flight'))}</button></div>`}
    ${past.length ? `<h2 class="kd-h2">${esc(t('Past and cancelled'))}</h2>${past.map(row).join('')}` : ''}`;
}

// ------------------------------------------------------------------ Beauties (ReSpace pins)
async function beauties(s, host) {
  host.innerHTML = `<h1 class="kd-h1">${esc(t('Beauties of the Kingdom'))}</h1>
    <p class="kd-lead">${esc(t('The most beautiful pins of the kingdom, from ReSpace. Pin a picture with #beauties to show it here.'))}</p>
    <div class="kd-beauty"><div class="kd-loading"><div class="kd-spin"></div></div></div>`;
  const pins = [], seen = new Set();
  for (const q of ['beauties', 'beauty', 'kingdom']) {
    const r = await req('rs:feed', { q, offset: 0 });
    for (const p of r.pins || []) if (!seen.has(p.id)) { seen.add(p.id); pins.push(p); }
  }
  if (pins.length < 12) { const r = await req('rs:feed', { offset: 0 }); for (const p of r.pins || []) if (!seen.has(p.id)) { seen.add(p.id); pins.push(p); } }
  const box = host.querySelector('.kd-beauty');
  if (!box) return;
  box.innerHTML = pins.map((p) => `<button type="button" class="kd-bpin" data-k="pin" data-pin="${esc(p.id)}"><img src="${esc(p.image)}" alt="${esc(p.title || '')}" loading="lazy" style="aspect-ratio:${p.w || 1}/${p.h || 1}">${p.title ? `<span>${esc(p.title)}</span>` : ''}</button>`).join('')
    || `<div class="kd-empty">${esc(t('No beauties yet. Be the first: pin a beautiful picture with #beauties.'))}</div>`;
}

// ------------------------------------------------------------------ clicks and forms
async function onClick(s, e) {
  const b = e.target.closest('[data-k]');
  if (!b || !s.el.contains(b)) return;
  const k = b.dataset.k, f = s.fl;
  switch (k) {
    case 'go': return go(s, b.dataset.p);
    case 'exit': return closeKingdom();
    case 'how': { const box = s.el.querySelector('.kd-howbox'); box.hidden = !box.hidden; b.setAttribute('aria-expanded', String(!box.hidden)); return; }
    case 'renew': s.renew = true; return page(s);
    case 'unrenew': s.renew = false; return page(s);
    case 'flip': return s.el.querySelector('.kd-reid')?.classList.toggle('flipped');
    case 'download': return downloadReid();
    case 'city': s.city = b.dataset.city; return page(s);
    case 'flyto': f.q.to = b.dataset.city; if (f.q.from === f.q.to) f.q.from = f.q.to === 'RTC' ? 'MYH' : 'RTC'; f.step = 'search'; return go(s, 'flights');
    case 'flyfrom': f.q.from = b.dataset.city; if (f.q.from === f.q.to) f.q.to = f.q.from === 'RTC' ? 'MYH' : 'RTC'; f.step = 'search'; return go(s, 'flights');
    case 'route': f.q.from = b.dataset.from; f.q.to = b.dataset.to; f.step = 'results'; return page(s);
    case 'swap': { const fm = s.el.querySelector('[data-kf="fsearch"]'); [fm.from.value, fm.to.value] = [fm.to.value, fm.from.value]; return; }
    case 'day': f.q.date = b.dataset.day; return page(s);
    case 'fstep': {
      if (b.dataset.step === 'search') { f.seats = []; f.names = []; f.bags = 0; }
      f.step = b.dataset.step;
      return page(s);
    }
    case 'fare': f.flight = f.list.find((x) => x.id === b.dataset.flight); f.fare = b.dataset.fare; f.seats = []; f.step = 'seats'; return page(s);
    case 'seat': {
      const id = b.dataset.seat;
      if (f.seats.includes(id)) f.seats = f.seats.filter((x) => x !== id);
      else { if (f.seats.length >= f.q.pax) f.seats.shift(); f.seats.push(id); }
      s.el.querySelectorAll('.kd-seat[data-seat]').forEach((x) => { const i = f.seats.indexOf(x.dataset.seat); x.classList.toggle('mine', i >= 0); x.textContent = i >= 0 ? i + 1 : ''; });
      s.el.querySelector('.kd-chosen').innerHTML = Array.from({ length: f.q.pax }, (_, i) => `<div><span>${esc(t('Passenger {n}', { n: i + 1 }))}</span><b>${f.seats[i] || '—'}</b></div>`).join('');
      s.el.querySelector('.kd-seatside [data-step="pax"]').disabled = f.seats.length !== f.q.pax;
      return;
    }
    case 'bags': {
      const fm = s.el.querySelector('[data-kf="fpax"]');
      f.names = Array.from({ length: f.q.pax }, (_, i) => fm[`n${i}`].value);
      f.bags = Math.max(0, Math.min(f.q.pax * 2, (f.bags || 0) + Number(b.dataset.d)));
      return page(s);
    }
    case 'pay': {
      b.disabled = true;
      const done = processing(s.el.querySelector('.kd'), t('Paying with the Royal Treasury…'), ['Contacting the Royal Treasury', 'Holding your seats', 'Printing your boarding passes'], 1500);
      const [r] = await Promise.all([req('kd:book', { flight: f.flight.id, fare: f.fare, seats: f.seats, names: f.names, bags: f.bags || 0 }), wait(1500)]);
      done();
      if (r.error) { b.disabled = false; return toast(t(r.error), 'error'); }
      K.me = r.me; f.booking = r.booking; f.step = 'done'; f.seats = []; f.names = []; f.bags = 0;
      refreshHead(s);
      return page(s);
    }
    case 'bp': {
      const art = b.closest('[data-pnr]'), bp = art.querySelector('.kd-bps'), bk = K.me.trips.find((x) => x.pnr === art.dataset.pnr);
      if (bp.hidden) bp.innerHTML = bk.names.map((_, i) => boardingPass(bk, i)).join('');
      bp.hidden = !bp.hidden;
      return;
    }
    case 'cancel': {
      const bk = K.me.trips.find((x) => x.pnr === b.closest('[data-pnr]').dataset.pnr);
      const ok = await confirmModal({ title: t('Cancel this booking?'), body: esc(bk.fare === 'basic' ? t('Basic fares get half of the price back: {c}.', { c: coins(Math.round(bk.total / 2)) }) : t('You get the whole price back: {c}.', { c: coins(bk.total) })), submit: t('Cancel booking'), danger: true });
      if (!ok) return;
      const r = await req('kd:cancel', { pnr: bk.pnr });
      if (r.error) return toast(t(r.error), 'error');
      K.me = r.me;
      refreshHead(s);
      toast(t('Booking cancelled. {c} went back to your Royal Treasury account.', { c: coins(r.refund) }));
      return page(s);
    }
    case 'pin': return s.openPin?.(b.dataset.pin);
    case 'photo': {
      const key = b.closest('[data-key]').dataset.key;
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = 'image/*';
      inp.onchange = async () => {
        const img = await readImage(inp.files[0], 900).catch(() => null);
        if (!img) return toast(t('That picture could not be read.'), 'error');
        const up = await req('clips:photo', { image: img.url });
        if (up.error) return toast(t(up.error), 'error');
        const r = await req('kd:official', { key, photo: up.url });
        if (r.error) return toast(t(r.error), 'error');
        K.officials.find((o) => o.key === key).photo = r.photo;
        page(s);
      };
      inp.click();
      return;
    }
    case 'nophoto': {
      const key = b.closest('[data-key]').dataset.key;
      const r = await req('kd:official', { key, photo: null });
      if (r.error) return toast(t(r.error), 'error');
      K.officials.find((o) => o.key === key).photo = null;
      return page(s);
    }
  }
}
async function onSubmit(s, form) {
  const kind = form.dataset.kf, f = s.fl;
  const btn = form.querySelector('button:not([type])');
  if (kind === 'fsearch') {
    f.q = { from: form.from.value, to: form.to.value, date: form.date.value, pax: Number(form.pax.value) || 1 };
    if (f.q.from === f.q.to) return toast(t('Choose two different cities.'), 'error');
    if (!f.q.date || f.q.date < today()) return toast(t('Choose a date from today on.'), 'error');
    f.step = 'results';
    return page(s);
  }
  if (kind === 'fpax') {
    f.names = Array.from({ length: f.q.pax }, (_, i) => form[`n${i}`].value.trim());
    if (f.names.some((n) => n.length < 2)) return toast(t('Write the name of every passenger.'), 'error');
    f.step = 'pay';
    return page(s);
  }
  if (kind === 'visa') {
    if (!form.pin.checked) return toast(t('Please promise to pin at least one beautiful thing.'), 'error');
    btn.disabled = true;
    const done = processing(s.el.querySelector('.kd'), t('The Ministry of State is checking your application…'), ['Checking your details', 'Checking the list of visas', 'Stamping your visa'], 1600);
    const [r] = await Promise.all([req('kd:visa', { type: form.type.value, stay: Number(form.stay.value), city: form.city.value, purpose: form.purpose.value, honest: form.honest.checked }), wait(1600)]);
    done();
    btn.disabled = false;
    if (r.error) return toast(t(r.error), 'error');
    K.me = r.me; s.renew = false;
    refreshHead(s);
    toast(t('Your visa has been approved!'));
    return page(s);
  }
  if (kind === 'citizen') {
    btn.disabled = true;
    const done = processing(s.el.querySelector('.kd'), t('Preparing your citizenship ceremony…'), ['Marking your test', 'Recording your oath', 'Printing your ReID'], 2000);
    const [r] = await Promise.all([req('kd:citizen', { city: form.city.value, oath: form.oath.checked, answers: K.quiz.map((_, i) => form.querySelector(`[name=q${i}]:checked`)?.value ?? -1) }), wait(1800)]);
    done();
    btn.disabled = false;
    if (r.error) return toast(t(r.error), 'error');
    K.me = r.me;
    refreshHead(s);
    toast(t('Welcome, citizen! {c} from the Royal Treasury are yours.', { c: coins(r.grant) }));
    return go(s, 'reid');
  }
}
