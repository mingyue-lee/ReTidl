// The welcome tour for new accounts: the screen dims, a spotlight glides from one part of the app to the next with a
// little hand tapping it, and a card explains each part with a small animated scene:
//   finding servers, how servers work, adding a friend, messaging a friend, reporting and blocking, your profile, themes.
// It starts by itself once for accounts made in the last 3 days (per device), and can be taken again from Tutorials.
// Esc or "Skip" ends it; ← → move between steps.
import { S, uname } from './state.js';
import { $, esc, lsGet, lsSet } from './util.js';
import { icon } from './icons.js';
import { t } from './i18n.js';
import { navigate } from './app.js';
import { isMobile, showMain } from './mobile.js';
import { tourStarted, tourEnded } from './tourgate.js';

const doneKey = () => 'accord.tour.' + S.me?.id;
const home = (main = false) => {
  if (S.view.guild !== '@me' || S.view.channel) navigate('@me', null);
  if (isMobile()) showMain(main);
};
const friendsPage = () => {
  if (!['online', 'all', 'pending', 'blocked', 'add'].includes(S.view.friendsTab)) S.view.friendsTab = 'online';
  navigate('@me', null);
  if (isMobile()) showMain(true);
};

// each step: where the spotlight goes (the first of these that is on screen; none = a card in the middle)
const STEPS = [
  {
    art: 'discover', prep: () => home(),
    find: ['#rail [data-act="discover"]'],
    title: 'This is how you find new servers',
    text: 'Tap the compass to open Discover: public servers for games, art, music, school and more. Look inside any of them and join with one tap.',
  },
  {
    art: 'servers', prep: () => home(),
    find: ['#rail .rail-item[data-guild]:not([data-guild="@me"])', '#rail [data-act="add-server"]'],
    title: 'This is how servers work',
    text: 'Your servers sit in this column: tap one to go in. Inside, # channels are for writing and 🔊 channels are for talking. Use + to make your own server or join one with an invite.',
  },
  {
    art: 'friend', prep: friendsPage,
    find: ['[data-tab="add"]'],
    title: 'This is how you add a friend',
    text: 'Go to Add Friend, type their username and send a request. When they accept, they show up in your friends list.',
  },
  {
    art: 'dm', prep: () => home(),
    find: ['#sidebar .sb-section', '#rail [data-guild="@me"]'],
    title: 'This is how you message a friend',
    text: 'Your private messages are listed here. Tap a friend, then Message, to start talking. The + makes a group with several friends.',
  },
  {
    art: 'safety', prep: () => home(),
    find: [],
    title: 'This is how you report and block',
    text: 'Right-click someone (or press and hold on a phone), or open their profile, and pick Block or Report. Blocked people can no longer message you. Reports go to the ReTidl team, and the person is not told who sent them.',
  },
  {
    art: 'profile', prep: () => home(),
    find: ['#user-panel .up-user', '#user-panel'],
    title: 'This is how you change your profile',
    text: 'Tap your picture down here, then Edit Profile: change your picture, banner, colours, bio and frame. Everyone sees it on your profile card.',
  },
  {
    art: 'theme', prep: () => home(),
    find: ['#user-panel [data-act="settings"]'],
    title: 'This is how you change the app theme',
    text: 'Open Settings with the gear, then Themes: pick the colours the whole app is drawn in, or make your own.',
  },
];

// the little animated scene at the top of each card
const ART = {
  welcome: () => `<div class="ta ta-welcome"><span class="ta-logo">${icon('logo', 54)}</span>${'<i></i>'.repeat(12)}</div>`,
  discover: () => `<div class="ta ta-discover"><span class="ta-compass">${icon('compass', 46)}</span><b class="b1">${icon('gamepad', 18)}</b><b class="b2">${icon('music', 18)}</b><b class="b3">${icon('star', 18)}</b><b class="b4">${icon('book', 18)}</b></div>`,
  servers: () => `<div class="ta ta-servers"><div class="ta-rail"><i></i><i></i><i></i></div><div class="ta-chans"><span>${icon('hash', 14)}<em></em></span><span>${icon('hash', 14)}<em></em></span><span>${icon('speaker', 14)}<em></em></span></div></div>`,
  friend: () => `<div class="ta ta-friend"><span class="ta-person">${icon('person', 40)}</span><span class="ta-plus">${icon('plus', 18)}</span><span class="ta-sent">${icon('check', 14)} ${esc(t('Friend request sent!'))}</span></div>`,
  dm: () => `<div class="ta ta-dm"><span class="ta-msg l">${esc(t('Hey!'))} 👋</span><span class="ta-typing"><i></i><i></i><i></i></span><span class="ta-msg r">${esc(t('Want to play?'))} 🎮</span></div>`,
  safety: () => `<div class="ta ta-safety"><div class="ta-menu"><span>${icon('person', 14)} ${esc(t('Profile'))}</span><span class="bad">${icon('block', 14)} ${esc(t('Block'))}</span><span class="bad">${icon('flag', 14)} ${esc(t('Report'))}</span></div><span class="ta-shield">${icon('shield', 40)}</span></div>`,
  profile: () => `<div class="ta ta-profile"><div class="ta-banner"></div><span class="ta-av">${icon('person', 30)}</span><em></em><em class="s"></em></div>`,
  theme: () => `<div class="ta ta-theme"><div class="ta-win"><i></i><i></i><i></i></div><div class="ta-sw"><b></b><b></b><b></b><b></b></div></div>`,
  done: () => `<div class="ta ta-welcome ta-done"><span class="ta-logo">${icon('check', 50)}</span>${'<i></i>'.repeat(12)}</div>`,
};

let tour = null;

export function startTour() {
  if (tour || !S.me) return;
  lsSet(doneKey(), true);
  tourStarted(); // (other pop-ups wait: tourgate.js)
  const el = document.createElement('div');
  el.id = 'tour';
  el.innerHTML = `<div class="tour-hole"></div><div class="tour-hand">${HAND}</div><div class="tour-card" role="dialog" aria-live="polite"></div>`;
  document.body.append(el);
  tour = { el, i: -1, raf: 0 };
  el.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey, true);
  addEventListener('resize', place);
  requestAnimationFrame(() => el.classList.add('on'));
  show(-1);
}

/** after logging in: new accounts get the tour once (on this device), when nothing else is open */
export function maybeStartTour(tries = 0) {
  if (!S.me || lsGet(doneKey(), false)) return;
  if (Date.now() - (S.me.createdAt || 0) > 3 * 86400e3) return;
  if (document.querySelector('.modal-layer, .at-overlay') && tries < 40) return setTimeout(() => maybeStartTour(tries + 1), 1500);
  startTour();
}

function end() {
  if (!tour) return;
  const { el } = tour;
  tour = null;
  document.removeEventListener('keydown', onKey, true);
  removeEventListener('resize', place);
  el.classList.remove('on');
  setTimeout(() => el.remove(), 350);
  home();
  tourEnded(); // (now the pop-ups that waited, one after another)
}

function onKey(e) {
  if (!tour) return;
  if (e.key === 'Escape') end();
  else if (e.key === 'ArrowRight' || e.key === 'Enter') show(tour.i + 1);
  else if (e.key === 'ArrowLeft') show(Math.max(-1, tour.i - 1));
  else return;
  e.preventDefault();
  e.stopPropagation();
}
function onClick(e) {
  const b = e.target.closest('[data-tour]');
  if (!b) return;
  const a = b.dataset.tour;
  if (a === 'next') show(tour.i + 1);
  else if (a === 'back') show(Math.max(-1, tour.i - 1));
  else if (a === 'skip' || a === 'end') end();
  else if (a === 'go') show(+b.dataset.i);
}

// -1: welcome, 0..6: the steps, 7: done
function show(i) {
  if (!tour) return;
  if (i > STEPS.length) return end();
  tour.i = i;
  const step = STEPS[i];
  try { step?.prep(); } catch { /* the spotlight just goes to the middle */ }
  const card = $('.tour-card', tour.el);
  card.classList.add('swap');
  // (the page the step needs is drawn first, then the spotlight finds its spot)
  setTimeout(() => {
    if (!tour) return;
    card.innerHTML = cardHTML(i);
    card.classList.remove('swap');
    $('[data-tour="next"]', card)?.focus({ preventScroll: true });
    aim(step, i, 0);
  }, 260);
}
// find the step's part of the app; on a phone the page may still be sliding in, so look again for a moment
function aim(step, i, tries) {
  if (!tour || tour.i !== i) return;
  tour.target = step ? step.find.map((s) => [...document.querySelectorAll(s)].find(visible)).find(Boolean) || null : null;
  tour.target?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  place();
  if (step?.find.length && (!tour.target || tries < 2) && tries < 8) setTimeout(() => aim(step, i, tries + 1), 180);
}

const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; };

function cardHTML(i) {
  const step = STEPS[i];
  const n = STEPS.length;
  if (i === -1) {
    return `${ART.welcome()}
      <h2>${esc(t('Welcome to ReTidl, {name}!', { name: uname(S.me) }))}</h2>
      <p>${esc(t('Let us show you around: it takes less than a minute.'))}</p>
      <div class="tour-btns"><button class="btn btn-grey" data-tour="skip">${esc(t('Skip'))}</button><button class="btn btn-brand" data-tour="next">${esc(t('Show me around'))} ${icon('chevronRight', 16)}</button></div>`;
  }
  if (i === n) {
    return `${ART.done()}
      <h2>${esc(t("You're all set!"))}</h2>
      <p>${esc(t('You can take this tour again any time from Tutorials (the book on the left).'))}</p>
      <div class="tour-btns"><button class="btn btn-grey" data-tour="back">${esc(t('Back'))}</button><button class="btn btn-brand" data-tour="end">${esc(t("Let's go!"))}</button></div>`;
  }
  return `${ART[step.art]()}
    <div class="tour-step">${i + 1} / ${n}</div>
    <h2>${esc(t(step.title))}</h2>
    <p>${esc(t(step.text))}</p>
    <div class="tour-dots">${STEPS.map((_, k) => `<button class="${k === i ? 'on' : k < i ? 'past' : ''}" data-tour="go" data-i="${k}" aria-label="${k + 1}"></button>`).join('')}</div>
    <div class="tour-btns"><button class="btn btn-link" data-tour="skip">${esc(t('Skip'))}</button><span></span><button class="btn btn-grey" data-tour="back">${esc(t('Back'))}</button><button class="btn btn-brand" data-tour="next">${esc(t(i === n - 1 ? 'Finish' : 'Next'))} ${icon('chevronRight', 16)}</button></div>`;
}

// the spotlight, the hand and the card follow the part of the app being shown
function place() {
  if (!tour) return;
  const { el, target } = tour;
  const hole = $('.tour-hole', el), hand = $('.tour-hand', el), card = $('.tour-card', el);
  const mobile = isMobile();
  if (!target || !target.isConnected || !visible(target)) {
    el.classList.add('no-target');
    Object.assign(hole.style, { left: innerWidth / 2 + 'px', top: innerHeight / 2 + 'px', width: '0px', height: '0px' });
    card.style.left = card.style.top = '';
    card.classList.add('center');
    return;
  }
  el.classList.remove('no-target');
  card.classList.remove('center');
  const r = target.getBoundingClientRect();
  const pad = 8;
  Object.assign(hole.style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px' });
  // the hand comes from below-right and taps the middle of it
  hand.style.left = r.left + r.width / 2 + 'px';
  hand.style.top = r.top + r.height / 2 + 'px';
  hand.classList.remove('tap');
  void hand.offsetWidth;
  hand.classList.add('tap');
  // (on a phone the card sits at the bottom, or at the top when what it points at is in the lower half)
  card.classList.toggle('top', mobile && r.top + r.height / 2 > innerHeight / 2);
  if (mobile) { card.style.left = card.style.top = ''; return; }
  const cw = card.offsetWidth || 360, ch = card.offsetHeight || 300, gap = 22;
  let x, y;
  if (r.right + gap + cw < innerWidth - 12) { x = r.right + gap; y = r.top + r.height / 2 - ch / 2; }
  else if (r.left - gap - cw > 12) { x = r.left - gap - cw; y = r.top + r.height / 2 - ch / 2; }
  else { x = r.left + r.width / 2 - cw / 2; y = r.bottom + gap + ch < innerHeight ? r.bottom + gap : r.top - gap - ch; }
  card.style.left = Math.max(12, Math.min(innerWidth - cw - 12, x)) + 'px';
  card.style.top = Math.max(12, Math.min(innerHeight - ch - 12, y)) + 'px';
}

const HAND = '<svg viewBox="0 0 24 24" width="38" height="38"><path fill="#fff" stroke="#17181c" stroke-width="1.2" stroke-linejoin="round" d="M9 11.2V4.5a1.5 1.5 0 0 1 3 0v5.3l.1-.1a1.5 1.5 0 0 1 3 .2v.6a1.5 1.5 0 0 1 3 .3v.9a1.5 1.5 0 0 1 3 .3V16c0 3.6-2.6 6.5-6.2 6.5h-1.6c-2 0-3.4-.8-4.6-2.3L4.6 15a1.6 1.6 0 0 1 2.3-2.2z"/></svg>';
