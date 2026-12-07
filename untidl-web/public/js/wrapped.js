// ReTidl Wrapped 2026 (server/wrapped.js): your year on ReTidl as full-screen story slides, like the stories: bars at
// the top, tap the right side (or →) for the next, the left (←) for the one before, hold to pause; each slide moves on
// by itself. Slides without anything to show are left out. The last one is a card to share: a link (/wrapped/<code>,
// only numbers and the title) or a picture of it.
import { S } from './state.js';
import { req } from './net.js';
import { esc, avatar, toast, copy, lsGet, lsSet } from './util.js';
import { icon } from './icons.js';
import { t, LOCALE } from './i18n.js';
import { modal } from './ui.js';

const TITLES = {
  creator: ['The Creator', 'You made things people watched.'], streak: ['The Streak Legend', 'You never let a streak die.'],
  night: ['The Night Owl', 'Your best talks happen after midnight.'], chatter: ['The Chatterbox', 'You never ran out of things to say.'],
  explorer: ['The Explorer', 'Everywhere at once, in every server.'], loyal: ['The Loyal Friend', 'One person was your whole year.'],
  thinker: ['The Thinker', 'You said it in UnReads.'], connector: ['The Connector', 'You found new friends and kept them.'],
  butterfly: ['The Social Butterfly', 'A little bit of everything, with everyone.'],
};
const BGS = ['#7b5cff,#ff5fa2', '#ff5fa2,#ff9f1c', '#2bb3c0,#7b5cff', '#3ecf8e,#2bb3c0', '#ff9f1c,#ff5470', '#5b2bd6,#2bb3c0', '#ff5470,#7b5cff', '#ffd23f,#ff5fa2', '#2bb3c0,#3ecf8e', '#7b5cff,#120d26', '#ff5fa2,#5b2bd6'];
const DAYS = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];
const num = (n) => Number(n || 0).toLocaleString(LOCALE);
const hh = (h) => `${String(h).padStart(2, '0')}:00`;

/** the slides for these numbers (only the ones with something to show) */
function slides(x) {
  const out = [];
  const title = TITLES[x.title] || TITLES.butterfly;
  out.push(`<div class="wr-center"><div class="wr-kicker">RETIDL WRAPPED</div><div class="wr-year">${x.year}</div><h1>${esc(t('Your year on ReTidl'))}</h1><p>${esc(t("Let's see how {year} went, {name}.", { year: x.year, name: x.name }))}</p><div class="wr-float">💬 🔥 🎮 ✨ 🌊</div></div>`);
  if (x.messages) {
    const pages = Math.max(1, Math.round(x.chars / 1800));
    out.push(`<div class="wr-center"><p class="wr-pre">${esc(t('This year you sent'))}</p><div class="wr-big" data-count="${x.messages}">0</div><h2>${esc(t('messages'))}</h2><p>${esc(t("That's about {n} pages of a book.", { n: num(pages) }))}</p>${x.percentile ? `<div class="wr-pill">${esc(t('More than {p}% of ReTidlers', { p: x.percentile }))}</div>` : ''}</div>`);
    const max = Math.max(...x.hours, 1);
    out.push(`<div class="wr-center"><p class="wr-pre">${esc(t('You write most at'))}</p><div class="wr-big">${hh(x.topHour)}</div><div class="wr-bars">${x.hours.map((n, h) => `<i style="--h:${Math.round((n / max) * 100)}%;--d:${h * 25}ms" class="${h === x.topHour ? 'on' : ''}"></i>`).join('')}</div><div class="wr-hours"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div><p>${esc(t('And {day} are your days.', { day: t(DAYS[x.topDay]) }))}</p>${x.busiestDay ? `<div class="wr-pill">${esc(t('Your biggest day: {date}, {n} messages', { date: new Date(x.busiestDay.day + 'T12:00:00Z').toLocaleDateString(LOCALE, { day: 'numeric', month: 'long' }), n: num(x.busiestDay.n) }))}</div>` : ''}</div>`);
  }
  if (x.friends.length) out.push(`<div class="wr-list"><p class="wr-pre">${esc(t('Your people'))}</p><h2>${esc(t('Your top friends'))}</h2>${x.friends.map((f, i) => `<div class="wr-row" style="--d:${200 + i * 160}ms"><b>${i + 1}</b>${avatar(f.user, 44, { frame: false })}<span data-nt>${esc(f.user.displayName || f.user.username)}</span><em>${num(f.n)}</em></div>`).join('')}<p class="wr-note">${esc(t('messages between you this year'))}</p></div>`);
  if (x.servers.length) out.push(`<div class="wr-list"><p class="wr-pre">${esc(t('Your places'))}</p><h2>${esc(t('Your top servers'))}</h2>${x.servers.map((s, i) => `<div class="wr-row" style="--d:${200 + i * 160}ms"><b>${i + 1}</b>${s.icon ? `<img class="wr-sicon" src="${esc(s.icon)}" alt="">` : `<span class="wr-sicon wr-sl">${esc((s.name || '?').slice(0, 1))}</span>`}<span data-nt>${esc(s.name)}</span><em>${num(s.n)}</em></div>`).join('')}<p class="wr-note">${esc(t('messages you sent there'))}</p></div>`);
  if (x.streak?.best) out.push(`<div class="wr-center"><div class="wr-fire">🔥</div><div class="wr-big" data-count="${x.streak.best}">0</div><h2>${esc(t('days: your best streak'))}</h2><p data-nt>${esc(t('with {name}. That is real friendship.', { name: x.streak.user.displayName || x.streak.user.username }))}</p></div>`);
  if (x.emoji.length) out.push(`<div class="wr-center"><p class="wr-pre">${esc(t('Your emoji of the year'))}</p><div class="wr-emoji">${esc(x.emoji[0].e)}</div><h2>${esc(t('{n} times', { n: num(x.emoji[0].n) }))}</h2>${x.emoji.length > 1 ? `<p>${esc(t('Then: {list}', { list: x.emoji.slice(1).map((e) => `${e.e} ${num(e.n)}`).join('   ') }))}</p>` : ''}</div>`);
  if (x.clips || x.reads) out.push(`<div class="wr-center"><p class="wr-pre">${esc(t('You made things'))}</p><div class="wr-grid">${x.clips ? `<div><b data-count="${x.clips.count}">0</b><span>${esc(t('clips'))}</span></div><div><b data-count="${x.clips.views}">0</b><span>${esc(t('views'))}</span></div><div><b data-count="${x.clips.likes}">0</b><span>${esc(t('likes'))}</span></div>` : ''}${x.reads ? `<div><b data-count="${x.reads}">0</b><span>${esc(t('reads'))}</span></div>` : ''}</div></div>`);
  out.push(`<div class="wr-center"><p class="wr-pre">${esc(t('Your circle'))}</p><div class="wr-grid"><div><b data-count="${x.friendsCount}">0</b><span>${esc(t('friends'))}</span></div><div><b data-count="${x.followers}">0</b><span>${esc(t('followers'))}</span></div>${x.ftFound ? `<div><b data-count="${x.ftFound}">0</b><span>${esc(t('found on FriendTidl'))}</span></div>` : ''}</div>${x.newThisYear ? `<p>${esc(t('And you only joined this year. Welcome!'))}</p>` : ''}</div>`);
  out.push(`<div class="wr-center wr-reveal"><p class="wr-pre">${esc(t('Your {year} title', { year: x.year }))}</p><h1 class="wr-title">${esc(t(title[0]))}</h1><p>${esc(t(title[1]))}</p></div>`);
  out.push(`<div class="wr-center"><div class="wr-card" data-card><div class="wr-ck">RETIDL WRAPPED</div><div class="wr-cy">${x.year}</div><div class="wr-cn" data-nt>${esc(x.name)}${x.emoji[0] ? ` ${esc(x.emoji[0].e)}` : ''}</div><div class="wr-ct">${esc(t(title[0]))}</div><div class="wr-cbig">${num(x.messages)}</div><div class="wr-cl">${esc(t('messages'))}</div><div class="wr-cg">${x.streak?.best ? `<div><b>${x.streak.best}</b><span>${esc(t('day streak'))}</span></div>` : ''}<div><b>${x.servers.length}</b><span>${esc(t('servers'))}</span></div>${x.topHour != null ? `<div><b>${hh(x.topHour)}</b><span>${esc(t('favourite hour'))}</span></div>` : ''}</div></div>
    <div class="wr-share"><button type="button" class="wr-btn" data-share>${icon('share', 18)} ${esc(t('Share'))}</button><button type="button" class="wr-btn ghost" data-image>${icon('download', 18)} ${esc(t('Save picture'))}</button></div></div>`);
  return out;
}

/** on the website, the PC app and Phone web: Wrapped is only in the ReTidl phone app's new look */
export function onlyInApp() {
  const inApp = !!window.accordMobile;
  modal({
    title: t('ReTidl Wrapped is in the phone app'), cls: 'modal-center wr-only', submit: inApp ? t('Switch to the new look') : t('Get the app'), cancel: t('Close'),
    body: `<div class="wr-only-art">2026</div><p>${esc(t('ReTidl Wrapped 2026 is only in the ReTidl phone app, in its new look. Open the app on your phone and find it at the top of Chats or in the Menu.'))}</p>${inApp ? `<p>${esc(t('You are using the old Phone web look: switch to the new look to see your Wrapped.'))}</p>` : ''}`,
    onSubmit: () => { if (inApp) window.ReactNativeWebView?.postMessage(JSON.stringify({ type: 'uiMode', mode: 'native' })); else window.open('/download', '_blank'); },
  });
}

let open = false;
/** the Wrapped, full screen (only in the phone app's new look: everywhere else, where to find it) */
export async function openWrapped() {
  if (!window.accordMobile || window.accordMobile.canNative) return onlyInApp();
  if (open) return;
  open = true;
  const el = document.createElement('div');
  el.className = 'wr';
  el.innerHTML = `<div class="wr-load">${esc(t('Wrapping up your year…'))}</div>`;
  document.body.appendChild(el);
  const x = await req('wrapped:get');
  if (x.error) { el.remove(); open = false; return toast(t(x.error), 'error'); }
  lsSet(`accord.wrapSeen.${S.me?.id}`, true);
  const list = slides(x);
  let i = 0, timer = null, paused = false, startAt = 0, left = 0;
  const DUR = 6500;
  const close = () => { clearTimeout(timer); document.removeEventListener('keydown', key); el.remove(); open = false; };
  const draw = () => {
    clearTimeout(timer);
    const last = i === list.length - 1;
    el.style.setProperty('--bg', `linear-gradient(160deg,${BGS[i % BGS.length]})`);
    el.innerHTML = `<div class="wr-bg"></div><div class="wr-bars-top">${list.map((_, k) => `<span><i class="${k < i ? 'done' : k === i ? 'now' : ''}" style="${k === i ? `animation-duration:${DUR}ms` : ''}"></i></span>`).join('')}</div>
      <button type="button" class="wr-x" aria-label="${esc(t('Close'))}">${icon('close', 26)}</button>
      <div class="wr-slide">${list[i]}</div>${last ? '' : '<button type="button" class="wr-tap l" aria-label="Back"></button><button type="button" class="wr-tap r" aria-label="Next"></button>'}`;
    for (const n of el.querySelectorAll('[data-count]')) countUp(n, +n.dataset.count);
    el.querySelector('.wr-x').onclick = close;
    el.querySelector('.wr-tap.l')?.addEventListener('click', () => go(-1));
    el.querySelector('.wr-tap.r')?.addEventListener('click', () => go(1));
    el.querySelector('[data-share]')?.addEventListener('click', share);
    el.querySelector('[data-image]')?.addEventListener('click', () => picture(x));
    startAt = Date.now(); left = DUR;
    if (!last) timer = setTimeout(() => go(1), DUR);
  };
  const go = (d) => { i = Math.max(0, Math.min(list.length - 1, i + d)); paused = false; el.classList.remove('paused'); draw(); };
  // (hold to pause)
  el.addEventListener('pointerdown', (e) => { if (e.target.closest('.wr-x, .wr-btn') || i === list.length - 1) return; paused = true; el.classList.add('paused'); clearTimeout(timer); left -= Date.now() - startAt; });
  el.addEventListener('pointerup', () => { if (!paused) return; paused = false; el.classList.remove('paused'); startAt = Date.now(); timer = setTimeout(() => go(1), Math.max(400, left)); });
  const key = (e) => { if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', key);
  const link = `${location.origin}/wrapped/${x.code}`;
  async function share() {
    const text = t('My ReTidl Wrapped {year}', { year: x.year });
    if (navigator.share) { try { await navigator.share({ title: text, text, url: link }); return; } catch { /* cancelled */ } }
    copy(link);
    toast(t('Link copied'));
  }
  draw();
}

function countUp(n, to) {
  const start = performance.now(), dur = 1400;
  const step = (now) => { const p = Math.min(1, (now - start) / dur); n.textContent = num(Math.round(to * (1 - Math.pow(1 - p, 3)))); if (p < 1 && n.isConnected) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

/** the share card as a picture (1080 × 1350), drawn on a canvas */
function picture(x) {
  const title = TITLES[x.title] || TITLES.butterfly;
  const c = document.createElement('canvas');
  c.width = 1080; c.height = 1350;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 1080, 1350);
  grad.addColorStop(0, '#ff5fa2'); grad.addColorStop(0.45, '#7b5cff'); grad.addColorStop(1, '#2bb3c0');
  g.fillStyle = grad; g.fillRect(0, 0, 1080, 1350);
  g.fillStyle = 'rgba(255,255,255,0.12)'; g.beginPath(); g.arc(950, 120, 330, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff';
  const f = (w, s) => `${w} ${s}px Inter, system-ui, sans-serif`;
  g.font = f(900, 38); g.fillText('RETIDL WRAPPED', 90, 150);
  g.font = f(900, 200); g.fillText(String(x.year), 80, 360);
  g.font = f(800, 60); g.fillText(`${x.name}${x.emoji[0] ? ' ' + x.emoji[0].e : ''}`, 90, 470);
  g.fillStyle = 'rgba(0,0,0,0.28)'; const tt = t(title[0]); g.font = f(900, 52); const tw = g.measureText(tt).width; g.beginPath(); g.roundRect(80, 520, tw + 70, 96, 48); g.fill();
  g.fillStyle = '#fff'; g.fillText(tt, 115, 586);
  g.font = f(900, 170); g.fillText(num(x.messages), 80, 820);
  g.font = f(700, 50); g.fillText(t('messages'), 90, 895);
  const stats = [x.streak?.best ? [String(x.streak.best), t('day streak')] : null, [String(x.servers.length), t('servers')], x.topHour != null ? [hh(x.topHour), t('favourite hour')] : null].filter(Boolean);
  stats.forEach(([a, b], k) => {
    const X = 80 + k * 310;
    g.fillStyle = 'rgba(0,0,0,0.22)'; g.beginPath(); g.roundRect(X, 980, 290, 190, 36); g.fill();
    g.fillStyle = '#fff'; g.font = f(900, 72); g.fillText(a, X + 30, 1080); g.font = f(700, 32); g.fillText(b, X + 30, 1135);
  });
  g.font = f(700, 34); g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillText('${location.host}', 90, 1275);
  c.toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `untidl-wrapped-${x.year}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }, 'image/png');
}

/** "Your ReTidl Wrapped is ready": once per account, a little after the app opens */
export async function wrappedIntro() {
  const key = `accord.wrapSeen.${S.me?.id}`;
  if (!S.me || lsGet(key, false) || window.accordMobile?.shell === 'page' || window.accordMobile?.shell === 'native') return;
  for (let k = 0; k < 40 && document.querySelector('.modal-layer, #tour, .fr-layer, .ob-layer'); k++) await new Promise((ok) => setTimeout(ok, 3000));
  if (document.querySelector('.modal-layer, #tour, .fr-layer, .ob-layer') || lsGet(key, false)) return;
  lsSet(key, true);
  const m = modal({
    cls: 'wr-intro', footer: false,
    body: `<div class="wr-intro-art"><span>2026</span><i>💬</i><i>🔥</i><i>🎮</i><i>✨</i></div><h2>${esc(t('Your ReTidl Wrapped 2026 is here'))}</h2><p>${esc(t('Your year on ReTidl: your messages, your people, your streaks, your emoji and the title of your year.'))}</p><p><b>${esc(t('Only in the ReTidl phone app, in its new look.'))}</b></p>
      <div class="ft-intro-btns"><button type="button" class="btn btn-grey" data-later>${esc(t('Later'))}</button><button type="button" class="btn ft-intro-go" data-go>${esc(t('See my Wrapped'))}</button></div>`,
    onOpen: (f) => f.addEventListener('click', (e) => { if (e.target.closest('[data-later]')) m.close?.(); if (e.target.closest('[data-go]')) { m.close?.(); openWrapped(); } }),
  });
}
