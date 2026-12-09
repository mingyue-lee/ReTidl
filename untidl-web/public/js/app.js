import { setXmas } from './xmas.js'; // (Christmas mode: first, so the connecting screen already has its logo)
import { waitForTour } from './tourgate.js';
import { S, user, uname, channelTitle, isDMish, isUnread, markRead, voiceMembers, sortedDMs, serverChannels, persistView, emit, on, staffCan, nameHTML, tickHTML } from './state.js';
import { emo, plainEmoji } from './markdown.js';
import { can, canOpenSettings, isPrivate } from './perms.js';
import { showNotices, onNotice } from './notices.js';
import { loadAwards, awardsPopup, openAwardCount } from './awards.js';
import { onClipStatus, startClipsAt, startTutorialAt } from './clips.js';
import { streakChip } from './streak.js';
import { boostMarksHTML } from './boosts.js';
import { watchEnglishCaps } from './englishcaps.js';
watchEnglishCaps();
import { loadStories, bindStories, storiesBarHTML, openStories, openStoryEditor } from './stories.js';
import { onStudy, setStudyState, studyBadgeHTML } from './study.js';
import { renderForum, onForum } from './forum.js';
import { unreadAnnouncements, announcementsPopup } from './announcements.js';
import { syncEmailLock } from './emaillock.js';
import { syncAgeLock } from './agelock.js';
import { linkUntidl, untidlDone } from './untidl.js';
import { connect, req, socket, api, serverMoving, serverBack, isMoving, openIncoming } from './net.js';
import { rtc, bindRtcSocket } from './rtc.js';
import { $, $$, h, esc, avatar, initials, lsGet, lsSet, prefs, savePrefs, sfx, toast, STATUS_LABEL, sized, setHTML, shortTime, sameDay, haptic } from './util.js';
import { icon } from './icons.js';
import { serverMarks } from './icons.js';
import { menuAt, closeTop, popout, closePopout, modal } from './ui.js';
import { renderAuth } from './auth.js';
import { renderChat, refreshChat, onMessageEvent, onTyping } from './chat.js';
import { renderFriends, urNowHTML } from './friends.js';
import { renderVoiceView, refreshVoice, updateIncoming, updateSpeaking, attachVideos, syncOverlay } from './voiceui.js';
import { serverMenu, channelMenu, dmMenu, userMenu, showProfile, startCall } from './actions.js';
import { openAddServer, openJoinServer, openInvite, openChannelModal, openCreateChannel, openGroupPicker, openQuickSwitcher, promptInvite } from './modals.js';
import { openSettings } from './settings.js';
import { showMain, closeDrawer } from './mobile.js';
import { loadEmoji } from './emoji.js';
import { onActivity, checkActivityNow, activityLine } from './activity.js';
import { t as tt, LANG, LOCALE } from './i18n.js';
import { matches as matchesKey, syncNative as syncKeybinds } from './keybinds.js';
import { showSelfPopout, rememberAccount, forgetAccount, savedAccounts } from './profile.js';

const native = window.accordNative;
let shellBuilt = false;
// unreads.untidl.com: UnReads alone (server/index.js sendIndex), with its own login
export const STANDALONE = document.querySelector('meta[name="accord-standalone"]')?.content || '';
if (STANDALONE) document.documentElement.classList.add('standalone-' + STANDALONE);
let pendingInvite = null;
let pendingClip = null; // opened from a /clip/<id> link
let pendingLive = null; // ... or a /live/<id> link
let pendingQL = null; // a login QR's link
let pendingTutorial = null; // ... or a /tutorial/<id> link
let pendingStory = null; // ... or a /story/<id> link
let pendingAppCode = false; // ... or the phone app asked for a login code (/appcode)
let pendingGift = null; // ... or a gift code's link (/gift/<code>)

// ---------------------------------------------------------------- boot

export function boot() {
  if (native) document.body.classList.add('electron');
  native?.setLang?.(LANG); // tray menu language
  renderTitlebar();
  const m = location.pathname.match(/^\/invite\/([A-Za-z0-9-]+)/);
  if (m) {
    pendingInvite = m[1];
    history.replaceState(null, '', '/app');
  }
  const sm = location.pathname.match(/^\/story\/(\d+)/);
  if (sm) {
    pendingStory = sm[1];
    history.replaceState(null, '', '/app');
  }
  if (location.pathname === '/appcode') { pendingAppCode = true; history.replaceState(null, '', '/app'); }
  const gm = location.pathname.match(/^\/gift\/([A-Za-z0-9-]{4,40})/);
  if (gm) {
    pendingGift = gm[1];
    history.replaceState(null, '', '/app');
  }
  const tm = location.pathname.match(/^\/tutorial\/(\d+)/);
  if (tm) {
    pendingTutorial = tm[1];
    history.replaceState(null, '', '/app');
  }
  // a login QR's link (untidl.com/ql/<id>), opened here: confirm the login once logged in (js/qrlogin.js)
  const ql = location.pathname.match(/^\/ql\/([\w-]{8,40})/);
  if (ql) {
    pendingQL = ql[1];
    history.replaceState(null, '', '/app');
  }
  const lm = location.pathname.match(/^\/live\/([a-z0-9]{4,30})/);
  if (lm) {
    pendingLive = lm[1];
    history.replaceState(null, '', '/app');
  }
  const cm = location.pathname.match(/^\/clip\/(\d+)/);
  if (cm) {
    pendingClip = cm[1];
    history.replaceState(null, '', '/app');
  }
  // (untidl.com/connect sent you to log in first: after it, back there; server/sso.js)
  const next = new URLSearchParams(location.search).get('next');
  if (next && /^\/(connect\?|developers(\/|$))/.test(next)) lsSet('accord.next', next);
  // "Continue with ReTidl" came back with a one-time code: it becomes a login of this site's own
  const ssoCode = new URLSearchParams(location.search).get('sso');
  if (ssoCode) {
    history.replaceState(null, '', location.pathname);
    api('/api/sso/exchange', { code: ssoCode }).then((r) => {
      if (r?.token) return startSession(r.token);
      renderAuth(startSession);
      whenLoaded().then(() => showConnecting(false));
      if (r?.error) toast(tt(r.error), 'error');
    });
    return;
  }
  const token = lsGet('accord.token', null);
  if (token) startSession(token);
  else {
    renderAuth(startSession);
    whenLoaded().then(() => showConnecting(false));
  }
}

function renderTitlebar() {
  if (!native) return;
  // Newer desktop builds let Windows draw the min/max/close buttons; older ones get ours.
  const tb = h(`<div id="titlebar"><div class="tb-title">${icon('logo', 14)} ReTidl</div>${native.nativeControls ? '' : `<div class="tb-controls">
    <button data-w="min" aria-label="Minimize">${icon('winMin', 16)}</button>
    <button data-w="max" aria-label="Maximize">${icon('winMax', 16)}</button>
    <button data-w="close" class="tb-close" aria-label="Close">${icon('close', 16)}</button></div>`}</div>`);
  tb.onclick = (e) => {
    const w = e.target.closest('[data-w]')?.dataset.w;
    if (w === 'min') native.minimize();
    if (w === 'max') native.maximize();
    if (w === 'close') native.close();
  };
  document.body.prepend(tb);
}

function showVpnBlock(on) {
  let el = document.getElementById('vpn-block');
  if (!on) return el?.remove();
  if (el) return;
  el = document.createElement('div');
  el.id = 'vpn-block';
  el.className = 'vpn-block';
  el.innerHTML = `<div class="vb-card"><div class="vb-ic">${icon('shield', 40)}</div><h2>${tt('Turn off your VPN')}</h2><p>${tt("ReTidl can't be used through a VPN, proxy or Tor. Turn it off and ReTidl connects by itself.")}</p><small>${tt('Trying again…')}</small></div>`;
  document.body.append(el);
}

// the token THIS tab logged in with. (Not localStorage's: that is shared by every tab, so after switching accounts in
// one tab, another tab still on the old account would otherwise save its account with the new account's token, and
// switching back to it would then just load the new account again.)
let sessionToken = null;
export function startSession(token) {
  sessionToken = token;
  lsSet('accord.token', token);
  const sock = connect(token);
  bindRtcSocket();
  sock.on('connect_error', (err) => {
    // on a VPN, proxy or Tor: say so, and try again every few seconds (it works as soon as the VPN is off)
    if (err.message === 'vpn') {
      showVpnBlock(true);
      clearTimeout(startSession.vpnRetry);
      startSession.vpnRetry = setTimeout(() => sock.connect(), 8000);
      return;
    }
    if (err.message === 'unauthorized' || err.message === 'banned') {
      sock.disconnect();
      lsSet('accord.accounts', savedAccounts().filter((x) => x.token !== token));
      logout(false);
    } else if (!plannedRestart()) showConnecting(true);
  });
  // banned by the ReTidl team: remember why, so the login screen can explain it
  sock.on('banned', (info) => lsSet('accord.banNotice', info || {}));
  // logged out from another device (Settings → Devices)
  sock.on('session:revoked', () => {
    lsSet('accord.accounts', savedAccounts().filter((x) => x.token !== token));
    logout(false);
  });
  // a planned restart (npm run restart): a small bar instead of the full connection screen, unless it drags on
  sock.on('server:restarting', () => {
    restarting = Date.now();
    showUpdating(true);
    clearTimeout(restartGuard);
    // (it takes longer than it should: the bar stays, and says it's reconnecting)
    restartGuard = setTimeout(() => { restarting = 0; if (!sock.connected) showConnecting(true); }, 20000);
  });
  // a restart without a gap (scripts/run.js): nothing shows, what is sent waits for the new server (net.js)
  sock.on('server:moving', () => { serverMoving(); restarting = Date.now(); });
  sock.on('server:stayed', () => { serverBack(); restarting = 0; });
  sock.on('connect', () => { if (isMoving()) { serverBack(); restarting = 0; } });
  sock.on('disconnect', (reason) => {
    // (moving to the new server: nothing to show. The old server ended this connection on purpose, and Socket.IO
    // never reconnects by itself after that, so the app does it at once: to the new server, through the same door)
    if (isMoving()) { if (reason === 'io server disconnect') setTimeout(() => { if (!sock.connected) sock.connect(); }, 150); return; }
    if (!plannedRestart()) showConnecting(true);
    // the server closed this connection on purpose (logged out, banned or deleted elsewhere). Socket.IO does not
    // retry on its own then, so try once: a refused login ("unauthorized" / "banned") logs out above.
    if (reason === 'io server disconnect') setTimeout(() => { if (!sock.connected) sock.connect(); }, 1500);
  });
  sock.on('ready', onReady);
  sock.on('untidl:import', untidlDone); // (moving from UnTidl finished: js/untidl.js)
  sock.on('season', (x) => setXmas(!!x?.christmas));
  // something costs more Dalga than you have: straight to where you get more (the phone app: its native Dalga screen)
  if (!startSession.noDalga) {
    startSession.noDalga = true;
    let at = 0;
    window.addEventListener('accord:noDalga', () => {
      if (Date.now() - at < 4000 || S.me?.noWave) return;
      at = Date.now();
      if (window.ReactNativeWebView) return window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'dalga' }));
      if (window.accordMobile?.platform === 'ios') return;
      toast(tt("You don't have enough Dalga. Get more here."));
      openDalgaTab();
    });
  }
  sock.on('theme:sync', (x) => import('./theme.js').then((m) => m.syncFromServer(x, S.me?.id)));
  sock.on('connect', () => showVpnBlock(false));
  // notifications (Home → Notifications): the count in the sidebar, and the page if it is open
  sock.on('notif', (d) => import('./notifs.js').then((m) => { m.onNotif(d); renderSidebar(); }));
  sock.on('notif:remove', (d) => import('./notifs.js').then((m) => { m.onNotifRemove(d); renderSidebar(); }));
  sock.on('clips:censored', (d) => toast(tt(d.ok ? 'The censored clip is live.' : 'The clip could not be censored. Try again.'), d.ok ? 'info' : 'error'));
  sock.on('notif:unread', (d) => { S.notifUnread = d.unread || 0; renderSidebar(); });
  // FriendTidl (friendtidl.js): "Found Friend!", and someone who swiped right on you comes up second
  sock.on('ft:match', (d) => import('./friendtidl.js').then((m) => m.showMatch(d)));
  sock.on('ft:new', (d) => import('./friendtidl.js').then((m) => m.onNew(d)));
  sock.on('ft:liked', (d) => import('./friendtidl.js').then((m) => m.onLiked(d)));
  sock.on('ft:me', (d) => import('./friendtidl.js').then((m) => m.onMe(d)));
  sock.on('ft:reward', (d) => import('./friendtidl.js').then((m) => m.onReward(d)));
  sock.on('app:updated', (d) => { if (!d?.season) showRefreshBar(); }); // (season: Christmas mode changed, handled by 'season') // (an update that changed only the app)
  bindSocket(sock);
  if (!shellBuilt) showConnecting(true);
}

export function logout(tell = true) {
  if (tell) req('user:logout');
  rtc.cleanup();
  if (S.me) forgetAccount(S.me.id);
  socket?.disconnect();
  const next = savedAccounts()[0];
  lsSet('accord.token', tell && next ? next.token : null);
  setTimeout(() => location.reload(), tell ? 150 : 0);
}

/** "ReTidl was updated · Refresh": the code this app runs is older than the server's (see app:updated) */
function showRefreshBar() {
  if ($('#refresh-bar')) return;
  const bar = h(`<div id="refresh-bar" data-nt><span>${esc(tt('ReTidl was updated.'))}</span><button type="button">${esc(tt('Refresh'))}</button></div>`);
  $('button', bar).onclick = () => location.reload();
  document.body.append(bar);
}

// The loading screen is part of index.html so it shows instantly; here we only relabel/hide it.
let restarting = 0;     // when the server said it is restarting
let restartGuard = null;
const plannedRestart = () => Date.now() - restarting < 20000;
function showUpdating(on) {
  let el = $('#updating');
  if (on && !el) document.body.append(h(`<div id="updating" data-nt><i></i><span>${esc(tt('ReTidl is updating. Back in a few seconds…'))}</span></div>`));
  if (!on) el?.remove();
}

function showConnecting(on) {
  // once the app is up, losing the connection is a small bar on top (what's on screen stays, and a call goes on
  // through it: it reconnects by itself); only the first start shows the whole loading screen
  if (shellBuilt) {
    if (on) {
      let bar = $('#updating');
      if (!bar) { document.body.append(h(`<div id="updating" data-nt><i></i><span></span></div>`)); bar = $('#updating'); }
      const span = $('span', bar);
      if (span) span.textContent = tt(plannedRestart() ? 'ReTidl is updating. Back in a few seconds…' : 'Reconnecting…');
      else bar.lastChild.textContent = tt('Reconnecting…');
    } else showUpdating(false);
    $('#connecting')?.remove();
    return;
  }
  let el = $('#connecting');
  if (on) {
    if (!el) {
      el = h(`<div id="connecting" data-nt><div class="spinner-logo">${icon('logo', 64)}</div><div class="connecting-text"></div><div class="connecting-bar"><i></i></div><div class="connecting-tip"></div></div>`);
      document.body.append(el);
    }
    el.classList.remove('out');
    clearTimeout(el._rm);
    $('.connecting-text', el).textContent = tt('Connecting to ReTidl…');
  } else if (el && !el.classList.contains('out')) {
    el.classList.add('out');
    el._rm = setTimeout(() => el.remove(), 320);
  }
}

// Hide the loading screen only once the page is really ready: fonts + emoji data loaded (max 4s).
function whenLoaded() {
  const fonts = document.fonts?.ready || Promise.resolve();
  return Promise.race([Promise.all([fonts, loadEmoji()]), new Promise((r) => setTimeout(r, 4000))]);
}

// ---------------------------------------------------------------- desktop app updates
// The Windows app loads this page from the server, so the page is always current, but the app around it
// (game detection, overlay, call fixes) only changes when a newer one is installed. If the installer on the
// server is newer than the running app, say so once per launch. Apps from before version numbers existed
// (0.1.0) don't report a version at all and count as 0.1.0.
const versionParts = (v) => String(v || '0').split('.').map((n) => parseInt(n, 10) || 0);
function olderThan(a, b) {
  const x = versionParts(a), y = versionParts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0);
  return false;
}
/** in the phone app's Phone web look: it gets no new updates and ends on 1 January 2027 (once a day) */
function phoneWebNotice() {
  const m = window.accordMobile;
  if (!m?.canNative || m.browser) return;
  const day = new Date().toISOString().slice(0, 10);
  if (lsGet('accord.pwNotice', '') === day) return;
  lsSet('accord.pwNotice', day);
  modal({
    title: tt('Phone web is ending'), cls: 'modal-center', submit: tt('Switch to the new look'), cancel: tt('Later'),
    body: `<p>${esc(tt('Phone web gets no new updates: new features only come to the new look. It will stop working on 1 January 2027, and ReTidl will then open in the new look.'))}</p>`,
    onSubmit: () => { window.ReactNativeWebView?.postMessage(JSON.stringify({ type: 'uiMode', mode: 'native' })); },
  });
}
/** an Android app older than 1.5 (its update screen only knew Google Play): the new APK from untidl.com */
async function checkOldApk() {
  const m = window.accordMobile;
  if (!m || m.platform !== 'android' || !m.version || !olderThan(m.version, '1.5.0') || updateAsked) return;
  updateAsked = true;
  modal({
    title: 'Update ReTidl', cls: 'modal-center', submit: 'Download Update', cancel: '',
    body: `<p>${esc(tt(`A new version of the ReTidl app is out. Download it from ${location.host} and install it over this one: your account and chats stay as they are.`))}</p>`,
    onSubmit: () => { window.open(`${location.origin}/download/android`, '_blank'); return false; },
  });
}
let updateAsked = false;
async function checkDesktopUpdate() {
  if (!native?.isElectron || updateAsked || waitForTour('update', checkDesktopUpdate)) return; // (after the welcome tour)
  let info;
  try { info = await (await fetch('/download/info', { cache: 'no-store' })).json(); } catch { return; }
  const mine = native.appVersion || '0.1.0';
  if (!info?.available || !olderThan(mine, info.version)) return;
  updateAsked = true;
  modal({
    title: 'Update ReTidl',
    cls: 'modal-center',
    submit: 'Download Update',
    cancel: '',
    locked: true, // (an old desktop app has to update: the pop-up can't be closed)
    body: `<p class="modal-text">${tt('A newer version of the ReTidl desktop app is ready: {new} (you have {old}).', { new: `<b>${esc(info.version)}</b>`, old: esc(mine) })}</p>
      <p class="modal-text">${tt('Update to get the newest features, like showing the game you are playing. Download it, close ReTidl, then open the downloaded file: it installs over the old one and you stay logged in.')}</p>`,
    onSubmit: () => { window.open(location.origin + '/download/windows', '_blank'); return false; },
  });
}

// ---------------------------------------------------------------- socket events

async function onReady(d) {
  const reconnect = shellBuilt;
  // coming back from a restart: keep what was being typed
  const draft = reconnect ? { channel: S.view?.channel, text: $('#composer-input')?.value || '' } : null;
  restarting = 0;
  clearTimeout(restartGuard);
  showUpdating(false);
  S.me = d.me;
  await import('./e2ee.js').then((m) => m.initE2ee()).catch((e) => console.warn('[e2ee]', e)); // (encrypted DMs: the key on this device)
  document.documentElement.classList.toggle('hide-frames', !!S.me.hideFrames); // (Hide Frames, Tide Pro)
  if ('christmas' in d) setXmas(d.christmas); // (Christmas mode, for everyone: the founder's switch)
  S.notifUnread = d.me.notifUnread || 0;
  S.officialStickers = d.officialStickers || []; // (ReTidl's own sticker pack, for everyone)
  rememberAccount(d.me, sessionToken || lsGet('accord.token', null));
  S.users = d.users;
  S.rels = d.relationships;
  S.channels = d.channels;
  S.servers = Object.fromEntries(d.servers.map((s) => [s.id, s]));
  S.voice = d.voice;
  S.calls = Object.fromEntries(d.calls.map((c) => [c.channelId, c]));
  S.reads = d.reads || {};
  if (d.previews) S.previews = d.previews;
  for (const [cid, n] of Object.entries(d.unread || {})) if (!S.unreadCount[cid]) S.unreadCount[cid] = n; // (what was unread before this visit)
  // the server was updated while this app was open: it still runs the old code until it is reloaded
  if (reconnect && S.version && d.version && d.version !== S.version) showRefreshBar();
  S.version = d.version || '';
  setStudyState(d.study);
  S.latestAnnouncement = d.latestAnnouncement || 0;
  S.messages = {};
  S.hasMore = {};

  const saved = lsGet('accord.serverOrder.' + S.me.id, []);
  S.serverOrder = [...saved.filter((id) => S.servers[id]), ...Object.keys(S.servers).filter((id) => !saved.includes(id))];
  S.hiddenDMs = new Set(lsGet('accord.hiddenDMs.' + S.me.id, []));
  const lr = lsGet('accord.lastRead.' + S.me.id, null);
  if (lr) S.lastRead = lr;
  else {
    // first time on this device: treat existing history as read
    S.lastRead = {};
    for (const c of Object.values(S.channels)) if (c.lastMessageId) S.lastRead[c.id] = c.lastMessageId;
  }

  await whenLoaded();
  showConnecting(false);
  if (!shellBuilt) buildShell();

  // Opening ReTidl (not coming back after a dropped connection): always Home → Friends (Arkadaşlar), not the chat or
  // server that was open last time
  const stayOnMain = document.body.classList.contains('show-main');
  if (!reconnect) { S.view.friendsTab = 'online'; navigate('@me', null, { quiet: true, open: false }); }
  else navigate(S.view.guild === '@me' || S.servers[S.view.guild] ? S.view.guild : '@me', S.channels[S.view.channel] ? S.view.channel : null, { quiet: true, open: reconnect && stayOnMain });

  updateIncoming();
  if (draft?.text && draft.channel === S.view.channel) {
    const input = $('#composer-input');
    if (input && !input.value) { input.value = draft.text; input.dispatchEvent(new Event('input', { bubbles: true })); }
  }
  // back after the connection to the server dropped (an update, a network blip) while in a call: the call goes on
  if (reconnect && rtc.channelId) {
    const cid = rtc.channelId;
    if (S.channels[cid]) rtc.resume(cid); else rtc.cleanup();
  }
  if (pendingInvite) {
    promptInvite(pendingInvite);
    pendingInvite = null;
  }
  loadStories();
  if (pendingStory) {
    const id = pendingStory;
    pendingStory = null;
    import('./stories.js').then((m) => m.openStoryById(id));
  }
  if (pendingClip) {
    openClipsTab(pendingClip);
    pendingClip = null;
  }
  if (pendingLive) {
    const id = pendingLive;
    pendingLive = null;
    openClipsTab();
    import('./lives.js').then((m) => m.openLive(id));
  }
  if (pendingQL) {
    const id = pendingQL;
    pendingQL = null;
    import('./qrlogin.js').then((m) => m.approveLogin(id));
  }
  import('./theme.js').then((m) => m.syncFromServer(d.me?.themeSync || null, d.me?.id));
  if (pendingTutorial) {
    openTutorials(pendingTutorial);
    pendingTutorial = null;
  }
  if (pendingAppCode) {
    pendingAppCode = false;
    import('./auth.js').then((m) => m.showAppCode());
  }
  if (pendingGift) {
    const code = pendingGift;
    pendingGift = null;
    import('./subs.js').then((m) => m.redeemGift(code));
  }
  // back from Stripe's payment page: show the Supporter page (the tier or the gift code arrives by itself)
  // back from buying boosts at Stripe
  const boosted = new URLSearchParams(location.search).get('boost');
  if (boosted) { history.replaceState(null, '', '/app'); if (boosted === 'ok') toast(tt('Thank you! Your boosts arrive in a moment: give them from a server’s menu → Boost This Server.')); }
  // back from a donation at Stripe: say thank you
  // back from buying Dalga at Stripe
  const waves = new URLSearchParams(location.search).get('dalga');
  if (waves) { history.replaceState(null, '', '/app'); if (waves === 'gift') toast(tt('Your gift code is ready: Tide → Your gift codes.')); else if (waves === 'ok') toast(tt('Thank you! Your Dalga arrives in a moment.')); }
  const donated = new URLSearchParams(location.search).get('donate');
  if (donated) {
    history.replaceState(null, '', '/app');
    if (donated === 'ok') import('./subs.js').then((m) => m.donateThanks());
  }
  const paid = new URLSearchParams(location.search).get('sub');
  if (paid) {
    history.replaceState(null, '', '/app');
    if (paid !== 'back') { openSubTab(); toast(paid === 'gift' ? 'Thank you! Your gift code is on this page in a moment.' : 'Thank you! Your tier starts in a moment.'); }
  }
  if (lsGet('accord.welcomeBack', false)) {
    lsSet('accord.welcomeBack', null);
    toast(tt('Welcome back! Your account has been reactivated.'));
  }
  syncEmailLock();
  syncAgeLock();
  if (!reconnect) linkUntidl(); // (signed in with UnTidl before logging in here: link the two now)
  // (logged in to go on to ${location.host}/connect: there now)
  if (!reconnect && lsGet('accord.next', null)) { const n = lsGet('accord.next', null); lsSet('accord.next', null); if (/^\/(connect\?|developers(\/|$))/.test(n)) return void location.assign(n); }
  if (!reconnect && STANDALONE === 'unreads') import('./unreads.js').then((m) => (/^#unreads/.test(location.hash) ? m.maybeOpenFromStart() : m.openUnreads()));
  else if (!reconnect && /^#respace/.test(location.hash)) import('./respace.js').then((m) => m.openFromHash());
  else if (!reconnect && /^#kingdom/.test(location.hash)) import('./kingdom.js').then((m) => m.openFromHash());
  else if (!reconnect && (lsGet('accord.openUnreads', null) || /^#unreads/.test(location.hash))) import('./unreads.js').then((m) => m.maybeOpenFromStart());
  if (!reconnect && !STANDALONE) setTimeout(() => import('./firstrun.js').then((m) => m.maybeFirstRun()), 900); // (new accounts: the setup steps, then the welcome tour, before any other pop-up: firstrun.js, tourgate.js)
  // ReTidl needs donations: the red bar at the top, and the pop-up (subs.js)
  if (!reconnect && !STANDALONE) setTimeout(() => import('./subs.js').then((m) => { m.mountDonateBanner(); m.donateNag('open'); }), 12000);
  setTimeout(showNotices, 600);
  setTimeout(checkDesktopUpdate, reconnect ? 8000 : 2500); // (after a reconnect too: apps left open see a new installer; once per launch)
  if (!reconnect) setTimeout(() => announcementsPopup(), 1200);
  // (the full-screen boost pop-up, now and then: clips.js boostPromo; in the phone app's Yerel look the native side asks)
  if (!reconnect && !STANDALONE && !S.me.adminTestPending && window.accordMobile?.shell !== 'native') setTimeout(() => { if (!document.querySelector('.modal-layer')) import('./clips.js').then((m) => m.boostPromo()); }, 15000);
  if (!reconnect && S.me.adminTestPending && window.accordMobile?.shell !== 'native') setTimeout(() => import('./admintest.js').then((m) => m.maybeAdminTest()), 2500); // (an admin who hasn't passed the admin test: at every login)
  if (!reconnect) setTimeout(() => import('./store.js').then((m) => m.warmStore()), 5000);
  if (!reconnect && !STANDALONE) setTimeout(() => import('./unreads.js').then((m) => m.unreadsIntro()), 7000); // ("UnReads is here", once)
  if (!reconnect && !STANDALONE) setTimeout(() => import('./friendtidl.js').then((m) => m.friendtidlIntro()), 12000);
  if (!reconnect) setTimeout(checkOldApk, 3000); // (an old Android app: update from ${location.host})
  if (!reconnect) setTimeout(phoneWebNotice, 5000); // (Phone web: ending on 1 January 2027)
  // ReTidl Wrapped: "your Wrapped is ready" once; /app#wrapped (the share page's button) opens it
  if (!reconnect && /^#wrapped/.test(location.hash)) { history.replaceState(null, '', location.pathname + location.search); setTimeout(() => import('./wrapped.js').then((m) => m.openWrapped()), 800); }
  else if (!reconnect && !STANDALONE) setTimeout(() => import('./wrapped.js').then((m) => m.wrappedIntro()), 16000); // ("FriendTidl is here", once)
  loadAwards().then(() => {
    refresh();
    setTimeout(() => awardsPopup(openAwardsTab), 1800);
  });
  if (!STANDALONE) setTimeout(() => twoFactorReminder(), 4000); // (unreads.${location.host}: UnReads only, no ReTidl pop-ups)
  if (prefs.notifications && 'Notification' in window && Notification.permission === 'default') {
    const ask = () => { if (!waitForTour('notify', ask)) Notification.requestPermission().catch(() => {}); }; // (after the welcome tour)
    setTimeout(ask, 3000);
  }
}

function bindSocket(sock) {
  import('./lives.js').then((m) => m.bindLives(sock)); // (lives: server/lives.js)
  sock.on('me', (u) => {
    if (S.me && S.me.e2ee !== u.e2ee) setTimeout(() => import('./e2ee.js').then((m) => m.refreshState()).then(refresh)); // (encryption turned on, or a new key)
    const composerChanged = !!S.me && (S.me.mute?.until || 0) !== (u.mute?.until || 0);
    const testNow = !!S.me && !S.me.adminTestPending && !!u.adminTestPending; // (the founder let them try again: the test opens now)
    S.me = u;
    document.documentElement.classList.toggle('hide-frames', !!u.hideFrames);
    if (testNow && window.accordMobile?.shell !== 'native') import('./admintest.js').then((m) => m.maybeAdminTest());
    if (composerChanged) rtc.onMuteChange(); // (muted or unmuted by staff while in a call)
    if (u.videoLock) rtc.stopLockedVideo(); // (video reported or locked by a moderator: the camera / screen share really stops)
    checkActivityNow(); // (going invisible hides the game you're playing)
    rememberAccount(u, sessionToken || lsGet('accord.token', null));
    syncEmailLock();
    syncAgeLock();
    refresh();
    if (composerChanged && S.view.channel) navigate(S.view.guild, S.view.channel); // mute started/ended
  });
  sock.on('notice', onNotice);
  sock.on('study', (ev) => { onStudy(ev); renderSidebar(); refreshVoice(); });
  sock.on('forum', onForum);
  sock.on('announcements', ({ latest }) => {
    S.latestAnnouncement = latest;
    renderSidebar();
    if (S.view.friendsTab === 'news' && $('#friends')) refresh();
  });
  bindStories(sock, () => { if (S.me && S.view.guild === '@me') renderSidebar(); });
  sock.on('clips:status', onClipStatus);
  sock.on('clips:queue', ({ count }) => { S.clipQueue = count; if (S.me) renderRail(); });
  sock.on('contests', () => import('./contests.js').then((m) => m.refreshContests()));
  sock.on('awards', async () => {
    await loadAwards();
    refresh();
  });
  sock.on('ticket:update', ({ id, number, reply }) => {
    if (reply) { sfx('message'); toast(tt('ReTidl Staff replied to your ticket #{n}', { n: number })); }
    else toast(tt('Your ticket #{n} was updated', { n: number }));
    document.querySelector('.settings-page')?._ticketUpdate?.(id);
  });
  sock.on('admin:tickets', () => import('./admin.js').then((m) => m.onAdminTickets()));
  sock.on('user', (u) => {
    S.users[u.id] = u;
    refresh();
  });
  sock.on('relationship', ({ userId, type, user: u }) => {
    const prev = S.rels[userId];
    if (u) S.users[userId] = u;
    if (type) S.rels[userId] = type;
    else delete S.rels[userId];
    if (type === 'blocked') { // (what they wrote in servers and groups goes from the screen at once)
      for (const [id, list] of Object.entries(S.messages)) if (S.channels[id]?.type !== 'dm') S.messages[id] = list.filter((m) => m.authorId !== userId);
      import('./chat.js').then((m) => m.renderMessages());
    }
    if (type === 'incoming' && prev !== 'incoming') {
      sfx('friend');
      toast(`${uname(user(userId))} sent you a friend request`);
    }
    if (type === 'friend' && prev === 'outgoing') toast(`${uname(user(userId))} accepted your friend request`);
    refresh();
  });
  sock.on('channel', ({ channel, users }) => {
    users?.forEach((u) => u && u.id !== S.me.id && (S.users[u.id] = u));
    S.channels[channel.id] = { ...S.channels[channel.id], ...channel };
    refresh();
  });
  sock.on('channel:delete', ({ id }) => {
    delete S.channels[id];
    delete S.messages[id];
    if (rtc.channelId === id) rtc.cleanup();
    if (S.view.channel === id) navigate('@me', null);
    else refresh();
  });
  sock.on('server', ({ server, channels, users }) => {
    const isNew = !S.servers[server.id];
    const wasPending = !!S.servers[server.id]?.onboardPending;
    S.servers[server.id] = server;
    for (const c of Object.values(S.channels)) if (c.serverId === server.id && !server.channels.includes(c.id)) delete S.channels[c.id];
    for (const c of channels) S.channels[c.id] = { ...S.channels[c.id], ...c };
    for (const u of users) if (u.id !== S.me.id) S.users[u.id] = u;
    if (isNew) {
      S.serverOrder.push(server.id);
      lsSet('accord.serverOrder.' + S.me.id, S.serverOrder);
      for (const c of channels) if (c.lastMessageId) S.lastRead[c.id] = c.lastMessageId;
    }
    if (S.view.guild === server.id && S.view.channel && !S.channels[S.view.channel]) navigate(server.id, null);
    else if (S.view.guild === server.id && wasPending !== !!server.onboardPending) {
      // (onboarding done, or new rules to accept: the message box changes with it)
      refresh();
      renderMain();
      if (server.onboardPending) import('./serveronboard.js').then((m) => m.maybeOnboard(server.id));
    } else refresh();
  });
  sock.on('server:delete', ({ id }) => {
    const s = S.servers[id];
    if (!s) return;
    if (s.channels.includes(rtc.channelId)) rtc.cleanup();
    s.channels.forEach((cid) => delete S.channels[cid]);
    delete S.servers[id];
    S.serverOrder = S.serverOrder.filter((x) => x !== id);
    if (S.view.guild === id) navigate('@me', null);
    else refresh();
  });
  // (encrypted DM messages are opened first, one after another so they stay in order: e2ee.js)
  let opening = Promise.resolve();
  const opened = (kind) => (m) => { opening = opening.then(() => openIncoming(m)).then(() => onMessageEvent(kind, m)); };
  sock.on('message', opened('create'));
  sock.on('message:update', opened('update'));
  sock.on('bot:form', (f) => import('./bots.js').then((x) => x.openBotForm(f)));
  // moderators: a camera / screen share was reported in a call (Admin Panel → Live Reports)
  sock.on('staff:live', (d) => {
    if (S.me) S.me.liveOpen = d.open;
    if (d.report) toast(tt('Live report: @{name} ({kind}). See Admin Panel → Live Reports.', { name: d.report.username, kind: tt(d.report.kind === 'screen' ? 'Screen share' : 'Camera') }));
  });
  sock.on('message:delete', (m) => onMessageEvent('delete', m));
  sock.on('typing', onTyping);
  sock.on('activity', (ev) => { onActivity(ev); refresh(); }); // someone started / stopped playing a game
  // "Migrate server from Discord" finished in the browser (server/discord.js)
  // a ban appeal or a whitelist message arrived for a server this user helps run
  sock.on('server:inbox', (d) => {
    const s = S.servers[d.serverId];
    if (s) toast(tt(d.kind === 'appeal' ? 'New ban appeal in {server}. See Server Settings → Bans.' : 'Someone wants to join {server}. See Server Settings → Whitelist.', { server: s.name }));
  });
  sock.on('discord:done', (d) => {
    if (d.error) return toast(d.error === 'cancelled' ? tt('The Discord migration was cancelled. Nothing was changed.') : tt("Couldn't read the server from Discord. Nothing was changed there. Try again in a minute."), 'error');
    if (S.servers[d.serverId]) navigate(d.serverId, d.channelId);
    const left = (d.skipped?.nsfw || 0) + (d.skipped?.other || 0);
    modal({
      title: 'Your server is on ReTidl',
      cls: 'modal-center',
      submit: 'Okay',
      cancel: null,
      body: `<p class="modal-text">${tt('Copied {c} channels in {k} categories and {r} roles.', { c: d.channels, k: d.categories, r: d.roles })}${left ? ' ' + tt('{n} channels were left out (age-restricted or a type ReTidl does not have).', { n: left }) : ''}</p>
        <p class="modal-text">${d.locked ? tt('The announcement is being posted on Discord and writing there is being turned off.') : tt('Nothing was changed on Discord.')}</p>
        <label class="field-label">${tt('Invite link')}</label><input class="input" readonly value="${esc(d.invite)}" onclick="this.select()">`,
    });
  });
  sock.on('read', ({ channelId, userId, messageId }) => {
    ((S.reads ||= {})[channelId] ||= {})[userId] = messageId;
    if (S.view.channel === channelId) refreshChat();
  });
  sock.on('gift:gone', ({ code }) => import('./subs.js').then((m) => m.giftGone(code)));
  sock.on('sound:play', (d) => import('./sounds.js').then((m) => m.playSound(d)));
  sock.on('voice:bubble', (d) => { if (d.userId !== S.me?.id) import('./voiceui.js').then((m) => m.showBubble(d)); }); // (your own shows as you send it)
  sock.on('voice', (ev) => {
    const { userId, channelId, state } = ev;
    const wasServerMuted = !!S.voice[userId]?.serverMuted;
    if (state) S.voice[userId] = state;
    else if (S.voice[userId]?.channelId === channelId) delete S.voice[userId];
    if (!state || state.channelId !== channelId) seenVoice.delete(channelId + ':' + userId);
    if (userId === S.me.id && !state && rtc.channelId === channelId && !rtc.joining) rtc.cleanup();
    if (userId === S.me.id && state && rtc.channelId === channelId && !state.video && !state.screen && S.me.videoLock) rtc.stopLockedVideo();
    if (userId === S.me.id && state && rtc.channelId === channelId && !!state.serverMuted !== wasServerMuted) rtc.onMuteChange(); // (muted or unmuted in voice by a server admin; only on a change, as onMuteChange sends our state again)
    rtc.onVoiceState(ev);
    renderSidebar();
    renderRail();
    renderVoicePanel();
    refreshMain();
    syncOverlay();
  });
  sock.on('call', (c) => {
    if (c.active) S.calls[c.channelId] = c;
    else delete S.calls[c.channelId];
    updateIncoming();
    refreshMain();
    renderSidebar();
  });
}

// read receipts: tell the people in a DM / group DM how far we've read
on('markread', (cid) => {
  const c = S.channels[cid];
  if (!S.me || !isDMish(c) || !c.lastMessageId || String(c.lastMessageId).startsWith('~')) return;
  const mine = ((S.reads ||= {})[cid] ||= {});
  if (mine[S.me.id] === c.lastMessageId) return;
  mine[S.me.id] = c.lastMessageId;
  req('channel:read', { channelId: cid, messageId: c.lastMessageId });
});

on('rtc', () => {
  renderUserPanel();
  renderVoicePanel();
  renderSidebar();
  refreshMain();
  updateIncoming();
  syncOverlay();
});
on('speaking', () => {
  updateSpeaking();
  syncOverlay();
});
on('video', () => attachVideos());

// ---------------------------------------------------------------- shell

function buildShell() {
  shellBuilt = true;
  const showBanner = !window.accordNative && !document.body.classList.contains('mobile') && /Windows/.test(navigator.userAgent) && !lsGet('accord.hideAppBanner', false);
  $('#root').innerHTML = `
    ${showBanner ? `<div class="dl-banner" role="note">
      <span class="dl-ic">${icon('computer', 18)}</span>
      <span class="dl-text">${tt('Download the official ReTidl PC app for the game overlay and a better call experience.')}</span>
      <button class="dl-btn" data-dl-open>${tt('Download')}</button>
      <button class="dl-x" data-dl-close aria-label="${tt('Close')}">${icon('close', 16)}</button>
    </div>` : ''}
    <div class="app">
      <nav class="rail" id="rail" aria-label="Servers"></nav>
      <div class="sidebar">
        <div class="sidebar-body" id="sidebar"></div>
        <div id="voice-panel"></div>
        <div class="user-panel" id="user-panel"></div>
      </div>
      <main class="main" id="main"></main>
      ${window.accordMobile && !window.accordMobile.browser ? '<nav class="app-tabs" id="app-tabs"></nav>' : ''}
    </div>`;
  bindTabs();
  bindRail();
  bindSidebar();
  bindPanels();
  bindKeys();
  const banner = $('.dl-banner');
  if (banner) {
    banner.querySelector('[data-dl-open]').onclick = () => {
      S.view.friendsTab = 'download';
      navigate('@me', null);
    };
    banner.querySelector('[data-dl-close]').onclick = () => {
      lsSet('accord.hideAppBanner', true);
      banner.remove();
    };
  }
}

// Live updates come in bursts (with many people online, several a second): they are gathered and the screen is drawn
// once for all of them, at most about 4 times a second, instead of once for each.
let refreshTimer = null, lastRefresh = 0;
// (App Store rule 1.2 doesn't allow chat with random strangers: OmTidl isn't in the iPhone app)
const NO_OM = window.accordMobile?.platform === 'ios';
// OmTidl was discontinued (low usage): its buttons are gone; its page, if reached, says so (omtidl.js OM_GONE). Nothing deleted.
const OM_GONE = true;
export function refresh() {
  if (!shellBuilt || !S.me || refreshTimer) return;
  refreshTimer = setTimeout(() => { refreshTimer = null; lastRefresh = Date.now(); refreshNow(); }, Math.max(0, 250 - (Date.now() - lastRefresh)));
}
export function refreshNow() {
  if (!shellBuilt || !S.me) return;
  renderRail();
  renderSidebar();
  renderTabs();
  renderUserPanel();
  renderVoicePanel();
  refreshMain();
  updateTitle();
}

export function refreshMain() {
  const c = S.channels[S.view.channel];
  if (!c) {
    if (S.view.guild === '@me') renderFriends($('#main'), true);
  } else if (c.type === 'voice') refreshVoice();
  else refreshChat();
}

export function navigate(guild, channel, { quiet = false, open = true } = {}) {
  closePopout();
  if (guild !== '@me' && !S.servers[guild]) guild = '@me';
  if (guild !== '@me' && !channel) {
    const last = S.lastChannel[guild];
    const chans = serverChannels(S.servers[guild]);
    channel = chans.find((c) => c.id === last)?.id || chans.find((c) => c.type === 'text')?.id || null;
  }
  if (guild === '@me' && channel && !S.channels[channel]) channel = null;
  const changed = S.view.guild !== guild || S.view.channel !== channel;
  const guildChanged = S.view.guild !== guild;
  S.view.guild = guild;
  S.view.channel = channel;
  if (guild !== '@me' && channel) S.lastChannel[guild] = channel;
  if (guild !== '@me') lsSet('accord.lastServer', guild);
  // (the phone app: a server belongs to the Servers tab, a chat to Chats; other pages leave the tab as it is)
  if (appShell()) { if (guild !== '@me') S.appTab = 'servers'; else if (channel) S.appTab = 'chats'; }
  if (changed) {
    S.reply = null;
    S.editing = null;
  }
  if (channel) {
    S.hiddenDMs.delete(channel);
    markRead(channel);
  }
  lsSet('accord.view', { guild, channel });
  persistView();
  renderRail();
  renderSidebar();
  renderTabs();
  if (guildChanged) animateIn($('#sidebar'));
  renderUserPanel();
  renderVoicePanel();
  renderMain();
  updateTitle();
  closeDrawer();
  if (open) showMain(true);
  // (a server with onboarding: its welcome, rules and questions, serveronboard.js)
  if (guildChanged && guild !== '@me' && S.servers[guild]?.onboarding?.on) import('./serveronboard.js').then((m) => m.maybeOnboard(guild));
}

export function animateIn(el, cls = 'view-in') {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth; // restart the animation
  el.classList.add(cls);
  clearTimeout(el._animT);
  el._animT = setTimeout(() => el.classList.remove(cls), 260); // so later re-renders don't replay it
}

// Voice participants we've already shown, so only newcomers animate in.
const seenVoice = new Set();
function enterCls(key) {
  if (seenVoice.has(key)) return '';
  seenVoice.add(key);
  return 'anim-in';
}

function renderMain() {
  const main = $('#main');
  animateIn(main);
  const c = S.channels[S.view.channel];
  // Clips is its own app: no chat list beside it, no header above it (clips.js has its own menu)
  document.body.classList.toggle('clips-app', !c && S.view.guild === '@me' && S.view.friendsTab === 'clips');
  if (!c) renderFriends(main);
  else if (c.type === 'voice') renderVoiceView(main, c);
  else if (c.type === 'forum') renderForum(main, c);
  else renderChat(main, c);
}

function updateTitle() {
  const c = S.channels[S.view.channel];
  const unread = Object.values(S.unreadCount).reduce((a, b) => a + b, 0);
  let t = 'ReTidl';
  if (c) t = `ReTidl | ${c.type === 'text' ? '#' : c.type === 'dm' ? '@' : ''}${channelTitle(c)}${c.serverId ? ' | ' + S.servers[c.serverId]?.name : ''}`;
  else if (S.view.guild === '@me') t = `ReTidl | ${tt({ awards: 'Awards', contests: 'Competitions', download: 'Download', news: 'Announcements', invites: 'Invite Friends', clips: 'Clips', omtidl: 'OmTidl', tutorials: 'Tutorials', sub: 'Supporter' }[S.view.friendsTab] || 'Friends')}`;
  document.title = (unread ? `(${unread}) ` : '') + t;
  native?.setBadge?.(unread);
}
export { updateTitle };

// ---------------------------------------------------------------- rail

function serverIcon(s, size = 48) {
  return s.icon ? `<img src="${esc(s.icon)}" alt="" draggable="false">` : `<span class="rail-initials" style="font-size:${initials(s.name).length > 2 ? 12 : 16}px">${esc(initials(s.name))}</span>`;
}
export function dmIcon(c, size) {
  if (c.type === 'dm') return avatar(dmOther(c), size, { status: size <= 40 });
  if (c.icon) return `<div class="avatar" style="--s:${size}px"><img src="${esc(c.icon)}" alt=""></div>`;
  const colors = ['#8b5cf6', '#3ba55c', '#faa61a', '#ed4245', '#eb459e'];
  const col = colors[parseInt(c.id.slice(-3), 10) % colors.length];
  return `<div class="avatar" style="--s:${size}px"><div class="avatar-default" style="background:${col}">${icon('friends', Math.round(size * 0.55))}</div></div>`;
}
function dmOther(c) {
  return user(c.recipients.find((r) => r !== S.me.id) || S.me.id);
}

export function renderRail() {
  const r = $('#rail');
  if (!r) return;
  const home = S.view.guild === '@me';
  const dmUnread = sortedDMs().filter((c) => S.unreadCount[c.id] && S.view.channel !== c.id);
  const incoming = Object.values(S.rels).filter((t) => t === 'incoming').length;
  setHTML(r, `
    <div class="rail-item ${home && !(['clips', 'omtidl', 'tutorials'].includes(S.view.friendsTab) && !S.view.channel) ? 'active' : ''}" data-guild="@me" data-tip="Direct Messages" data-tip-pos="right">
      <span class="pill"></span><div class="rail-icon home">${icon('logo', 30)}</div>
      ${incoming ? `<span class="badge">${incoming}</span>` : ''}
    </div>
    <div class="rail-item ${home && !S.view.channel && S.view.friendsTab === 'clips' ? 'active' : ''}" data-act="clips" data-tip="${esc(tt('Clips'))}" data-tip-pos="right">
      <span class="pill"></span><div class="rail-icon rail-clips">${icon('clips', 26)}</div>
      ${staffCan('clips') && S.clipQueue ? `<span class="badge">${S.clipQueue}</span>` : ''}
    </div>
    <div class="rail-item rail-unreads" data-act="unreads" data-tip="UnReads" data-tip-pos="right">
      <span class="pill"></span><div class="rail-icon rail-clips"><svg viewBox="0 0 48 48" width="26" height="26" aria-hidden="true"><path d="M24 4C12.4 4 4 12.2 4 23.4c0 6 2.5 11 6.6 14.4L9 44l7.4-3.4c2.4.8 4.9 1.2 7.6 1.2 11.6 0 20-8.2 20-19.4S35.6 4 24 4Z" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linejoin="round"/><path d="M15.5 17v8.2c0 3.6 2.4 5.8 5.6 5.8s5.6-2.2 5.6-5.8V17M31.5 31V22.5c0-3 1.7-4.9 4.6-4.9" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"/></svg></div><span class="rail-new">${esc(tt('New'))}</span>
    </div>
    <div class="rail-item rail-respace" data-act="respace" data-tip="ReSpace" data-tip-pos="right">
      <span class="pill"></span><div class="rail-icon rail-clips"><svg viewBox="0 0 48 48" width="26" height="26" aria-hidden="true"><circle cx="24" cy="24" r="21" fill="none" stroke="currentColor" stroke-width="3.4"/><path fill-rule="evenodd" d="M24 12.5c-6 0-10 4.2-10 9.4 0 3.7 2.1 6.2 5 7l-1.7 7.1 5.3-4.4h1.4c6 0 10-4.3 10-10.6 0-4.6-4-8.5-10-8.5Zm0 5.7a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 1 0 0-7.2Z" fill="currentColor"/></svg></div>
    </div>
    <div class="rail-item rail-kingdom" data-act="kingdom" data-tip="${esc(tt('Kingdom of ReTidl'))}" data-tip-pos="right">
      <span class="pill"></span><div class="rail-icon rail-clips"><svg viewBox="0 0 24 24" width="25" height="25" aria-hidden="true"><path d="M3.5 17.5h17l1.2-10.5-5.4 4.2L12 4.5l-4.3 6.7L2.3 7z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M4 20.5h16" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg></div>
    </div>
    ${NO_OM || OM_GONE ? '' : `<div class="rail-item ${home && !S.view.channel && S.view.friendsTab === 'omtidl' ? 'active' : ''}" data-act="omtidl" data-tip="OmTidl" data-tip-pos="right">
      <span class="pill"></span><div class="rail-icon rail-clips">${icon('shuffle', 24)}</div>
      ${rtc.channelId && S.channels[rtc.channelId]?.type === 'om' ? `<span class="rail-voice">${icon('speaker', 10)}</span>` : ''}
    </div>`}
    <div class="rail-item ${home && !S.view.channel && S.view.friendsTab === 'tutorials' ? 'active' : ''}" data-act="tutorials" data-tip="${esc(tt('Tutorials'))}" data-tip-pos="right">
      <span class="pill"></span><div class="rail-icon rail-clips">${icon('book', 24)}</div>
    </div>
    ${S.me.salesPaused ? '' : `<div class="rail-item" data-act="donate" data-tip="${esc(tt('Donate'))}" data-tip-pos="right">
      <span class="pill"></span><div class="rail-icon rail-donate">${icon('heart', 24)}</div>
    </div>`}
    <div class="rail-item" data-act="lives" data-tip="${esc(tt('LIVE'))}" data-tip-pos="right">
      <span class="pill"></span><div class="rail-icon rail-live">${icon('video', 22)}</div><span class="rail-live-tag">${esc(tt('LIVE'))}</span>
    </div>
    ${window.accordMobile?.browser ? `<div class="rail-item" data-act="applook" data-tip="${esc(tt('App look'))}" data-tip-pos="right">
      <span class="pill"></span><div class="rail-icon rail-clips">${icon('smartphone', 24)}</div>
    </div>` : ''}
    ${dmUnread.map((c) => `
      <div class="rail-item dm" data-dm="${c.id}" data-tip="${esc(channelTitle(c))}" data-tip-pos="right">
        <span class="pill"></span><div class="rail-icon">${dmIcon(c, 48)}</div>
        <span class="badge">${S.unreadCount[c.id]}</span>
      </div>`).join('')}
    <div class="rail-sep"></div>
    ${S.serverOrder.map((id) => S.servers[id]).filter(Boolean).map((s) => {
      const active = S.view.guild === s.id;
      const unread = serverChannels(s).some((c) => c.type === 'text' && isUnread(c));
      const voiceHere = serverChannels(s).some((c) => c.type === 'voice' && voiceMembers(c.id).length);
      return `<div class="rail-item ${active ? 'active' : ''} ${unread ? 'unread' : ''}" data-guild="${s.id}" draggable="true" data-tip="${esc(s.name)}" data-tip-pos="right">
        <span class="pill"></span><div class="rail-icon ${s.icon ? 'has-img' : ''}">${serverIcon(s)}</div>
        ${voiceHere ? `<span class="rail-voice">${icon('speaker', 10)}</span>` : ''}
      </div>`;
    }).join('')}
    <div class="rail-item" data-act="add-server" data-tip="Add a Server" data-tip-pos="right"><div class="rail-icon green">${icon('plus', 24)}</div></div>
    <div class="rail-item" data-act="discover" data-tip="Discover" data-tip-pos="right"><div class="rail-icon green">${icon('compass', 24)}</div></div>`);
}

function bindRail() {
  const r = $('#rail');
  r.onclick = (e) => {
    const it = e.target.closest('.rail-item');
    if (!it) return;
    if (it.dataset.act !== 'discover') $('.discover-page')?._close?.(); // (Discover sits beside the rail: going anywhere else leaves it)
    if (it.dataset.act === 'clips') return openClipsTab();
    if (it.dataset.act === 'unreads') return openUnreads();
    if (it.dataset.act === 'respace') return openRespace();
    if (it.dataset.act === 'kingdom') return openKingdom();
    if (it.dataset.act === 'tutorials') return openTutorials();
    if (it.dataset.act === 'donate') return import('./subs.js').then((m) => m.openDonate());
    if (it.dataset.act === 'lives') return import('./livesoon.js').then((m) => m.openLivesTab()); // (lives: server/lives.js)
    // (the phone app's Full web look: the way to the other looks, under the heart; Settings → Themes has them)
    if (it.dataset.act === 'applook') return openSettings('themes');
    if (it.dataset.act === 'omtidl') return openOmTidl();
    if (it.dataset.act === 'add-server') return openAddServer();
    if (it.dataset.act === 'discover') return import('./discover.js').then((m) => m.openDiscover());
    if (it.dataset.dm) return navigate('@me', it.dataset.dm);
    if (it.dataset.guild === '@me' && ['clips', 'omtidl', 'tutorials'].includes(S.view.friendsTab)) S.view.friendsTab = 'online'; // (the ReTidl icon leaves Clips, OmTidl and Tutorials)
    if (it.dataset.guild === '@me') return navigate('@me', S.view.guild === '@me' ? S.view.channel : lsGet('accord.lastDM', null), { open: false });
    navigate(it.dataset.guild, null, { open: false });
  };
  r.oncontextmenu = (e) => {
    const it = e.target.closest('.rail-item');
    if (it?.dataset.guild && it.dataset.guild !== '@me') serverMenu(e, it.dataset.guild);
    if (it?.dataset.dm) dmMenu(e, it.dataset.dm);
  };
  let dragId = null;
  r.ondragstart = (e) => { dragId = e.target.closest('[data-guild]')?.dataset.guild; };
  r.ondragover = (e) => { if (dragId) e.preventDefault(); };
  r.ondrop = (e) => {
    const target = e.target.closest('[data-guild]')?.dataset.guild;
    if (!dragId || !target || target === '@me' || target === dragId) return;
    const order = S.serverOrder.filter((x) => x !== dragId);
    order.splice(order.indexOf(target) + (S.serverOrder.indexOf(dragId) < S.serverOrder.indexOf(target) ? 1 : 0), 0, dragId);
    S.serverOrder = order;
    lsSet('accord.serverOrder.' + S.me.id, order);
    dragId = null;
    renderRail();
  };
}

// ---------------------------------------------------------------- sidebar

export function renderSidebar() {
  const sb = $('#sidebar');
  if (!sb) return;
  if (sb._frozen) { sb._stale = true; return; } // (a channel is being dragged: drawn when it's let go, channelorder.js)
  renderTabs(); // (its badges follow the lists)
  const scroll = $('.sb-scroll', sb)?.scrollTop || 0;
  const tab = appTab();
  const html = tab === 'chats' ? appChatsHTML()
    : tab === 'notifs' ? `<div class="ap-head"><h1>${tt('Notifications')}</h1></div><section class="sb-scroll ap-scroll ap-notifs" id="app-notifs"></section>`
    : tab === 'you' ? appYouHTML()
    : tab === 'servers' && S.view.guild === '@me' ? appNoServerHTML()
    : S.view.guild === '@me' ? homeSidebar() : serverSidebar(S.servers[S.view.guild]);
  if (!setHTML(sb, html)) return; // (nothing changed)
  if (tab === 'notifs') import('./notifs.js').then((m) => { const box = $('#app-notifs'); if (box) m.renderNotifsPage(box); });
  const sc = $('.sb-scroll', sb);
  if (sc) sc.scrollTop = scroll;
  updateSpeaking();
}

// ---------------------------------------------------------------- the phone app: tabs
// Inside the ReTidl phone app on a phone, the list screen is tabs with a bar at the bottom, as in other chat apps:
// Chats (every DM and group, newest first, with the last message), Servers (the server rail and channels), Clips
// (opens the clips app over everything, with its own bar), Notifications, and You (your profile, settings and the
// rest of the home menu). What a tab opens slides over it as before. In a browser, or on a wider screen, nothing
// here is used.
const appShell = () => !!window.accordMobile && !window.accordMobile.browser && document.body.classList.contains('mobile');
S.appTab = lsGet('accord.appTab', 'chats');
const appTab = () => (appShell() ? S.appTab : null);
const TABS = [['chats', 'chat', 'Chats'], ['servers', 'layers', 'Servers'], ['clips', 'clips', 'Clips'], ['notifs', 'bell', 'Notifications'], ['you', null, 'You']];

export function renderTabs() {
  const bar = $('#app-tabs');
  if (!bar) return;
  const tab = appTab();
  document.body.classList.toggle('app-shell', !!tab);
  document.body.dataset.apptab = tab || '';
  if (!tab) return setHTML(bar, '');
  const chats = sortedDMs().reduce((n, c) => n + (S.view.channel === c.id ? 0 : S.unreadCount[c.id] || 0), 0);
  const servers = Object.values(S.servers).some((s) => serverChannels(s).some((c) => c.type === 'text' && c.id !== S.view.channel && isUnread(c)));
  const badge = { chats: chats ? `<span class="at-badge">${chats > 99 ? '99+' : chats}</span>` : '', servers: servers ? '<span class="at-dot"></span>' : '', notifs: S.notifUnread ? `<span class="at-badge">${S.notifUnread > 99 ? '99+' : S.notifUnread}</span>` : '' };
  setHTML(bar, TABS.map(([k, ic, label]) => `<button type="button" class="at-tab ${tab === k ? 'on' : ''}" data-tab="${k}" aria-label="${esc(tt(label))}">
    <span class="at-ic">${ic ? icon(ic, 26) : avatar(S.me, 26, { frame: false })}${badge[k] || ''}</span><span class="at-label">${esc(tt(label))}</span></button>`).join(''));
}
function bindTabs() {
  const bar = $('#app-tabs');
  if (!bar) return;
  bar.onclick = (e) => {
    const k = e.target.closest('[data-tab]')?.dataset.tab;
    if (!k) return;
    haptic('select');
    if (k === 'clips') return openClipsTab(); // (full screen over the tabs; its own "Chats" button comes back)
    // the open tab again: back to its top
    if (k === S.appTab) return $('#sidebar .sb-scroll')?.scrollTo({ top: 0, behavior: 'smooth' });
    S.appTab = k;
    lsSet('accord.appTab', k);
    $('.discover-page')?._close?.();
    if (k === 'servers' && S.view.guild === '@me') {
      const sid = [lsGet('accord.lastServer', null), ...S.serverOrder, ...Object.keys(S.servers)].find((id) => id && S.servers[id]);
      if (sid) return navigate(sid, null, { open: false });
    }
    if (k === 'chats' && S.view.guild !== '@me') return navigate('@me', null, { open: false });
    renderRail();
    renderSidebar();
    renderTabs();
    animateIn($('#sidebar'));
  };
}

/** a chat list's time: today the hour, then "Yesterday", the weekday, and a date for older */
function listTime(ts) {
  const d = new Date(+ts), now = new Date(), y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (sameDay(d, now)) return shortTime(ts);
  if (sameDay(d, y)) return tt('Yesterday');
  if (now - d < 6 * 86400e3) return d.toLocaleDateString(LOCALE, { weekday: 'long' });
  return d.toLocaleDateString(LOCALE, { day: '2-digit', month: '2-digit', year: '2-digit' });
}
/** the line under a chat's name: its last message (who wrote it, in a group or when it was you) */
function previewLine(c, p) {
  if (p.k === 'ft_match') return `🤝 ${esc(tt('You found each other on FriendTidl! Say hi.'))}`;
  const who = p.a === S.me.id ? `${tt('You')}: ` : c.type === 'group' ? `${uname(user(p.a))}: ` : '';
  const text = (p.t || '')
    .replace(/<:([a-z0-9_]{2,32}):[a-f0-9]{40}\.[a-z]+>/gi, ':$1:')
    .replace(/<@!?(\d+)>/g, (_, id) => '@' + (S.users[id]?.username || '…'))
    .replace(/[*_~`|>]+/g, '');
  const kind = { e2e: `🔒 ${tt('Encrypted message')}`, voice: `🎤 ${tt('Voice message')}`, video: `🎬 ${tt('Video')}`, img: `📷 ${tt('Photo')}`, gif: 'GIF', sticker: tt('Sticker'), poll: `📊 ${tt('Poll')}`, gift: `🎁 ${tt('A gift')}` }[p.k];
  return esc(who) + emo(esc(text ? (kind ? `${kind} · ${text}` : text) : kind || ''));
}
function appChatRow(c) {
  const p = S.previews[c.id];
  const n = S.view.channel === c.id ? 0 : S.unreadCount[c.id] || 0;
  const other = c.type === 'dm' ? dmOther(c) : null;
  const status = other ? `${emo(esc(other.statusEmoji || ''))} ${emo(esc(other.customStatus || ''))}`.trim() || activityLine(other) : tt('{n} Members', { n: c.recipients.length });
  const inCall = voiceMembers(c.id).length > 0;
  return `<div class="dm-item ap-chat ${n ? 'unread' : ''}" data-channel="${c.id}">
    ${other ? avatar(other, 52, { status: true }) : dmIcon(c, 52)}
    <div class="ap-chat-main">
      <div class="ap-chat-top"><span class="ap-chat-name">${other ? nameHTML(other) : esc(channelTitle(c))}</span>${p ? `<span class="ap-time">${esc(listTime(p.ts))}</span>` : ''}</div>
      <div class="ap-chat-bottom"><span class="ap-line">${inCall ? `<span class="ap-call">${icon('speaker', 14)} ${tt('In a call')}</span>` : p ? previewLine(c, p) : status}</span>${streakChip(c).replace(' data-act="streak"', '')}${n ? `<span class="ap-badge">${n > 99 ? '99+' : n}</span>` : ''}</div>
    </div>
  </div>`;
}
function appChatsHTML() {
  const incoming = Object.values(S.rels).filter((x) => x === 'incoming').length;
  const list = sortedDMs();
  return `<div class="ap-head"><h1>${tt('Chats')}</h1>
      <button type="button" class="ap-hbtn" data-act="friends" aria-label="${esc(tt('Friends'))}">${icon('friends', 24)}${incoming ? `<span class="at-badge">${incoming}</span>` : ''}</button>
      <button type="button" class="ap-hbtn" data-act="new-group" aria-label="${esc(tt('New Message'))}">${icon('edit', 22)}</button></div>
    <div class="sb-scroll ap-scroll">
      ${window.accordMobile?.uiModes ? `<button type="button" class="ap-native ap-look" data-act="app-look">${icon('smartphone', 18)}<span>${tt('App look')}</span><small>${tt(window.accordMobile.browser ? 'Full web' : 'Phone web')} · ${tt('ends 1 January 2027')}</small>${icon('chevronRight', 18)}</button>`
        : window.accordMobile?.canNative ? `<button type="button" class="ap-native" data-act="use-native"><b>BETA</b><span>${tt('Try the new mobile UI')}</span>${icon('chevronRight', 18)}</button>` : ''}
      <button type="button" class="ap-search" data-act="find">${icon('search', 18)}<span>${tt('Search')}</span></button>
      ${storiesBarHTML()}
      <div class="ap-urn">${urNowHTML()}</div>
      ${list.map(appChatRow).join('') || `<div class="ap-empty">${icon('chat', 40)}<p>${tt('No chats yet. Find your friends and say hi!')}</p><button type="button" class="btn btn-brand" data-act="friends">${tt('Friends')}</button></div>`}
    </div>`;
}
function appNoServerHTML() {
  return `<div class="ap-head"><h1>${tt('Servers')}</h1></div><div class="sb-scroll ap-scroll"><div class="ap-empty">${icon('layers', 40)}<p>${tt("You're not in a server yet. Join one with an invite, or find one in Discover.")}</p>
    <button type="button" class="btn btn-brand" data-act="me-add-server">${tt('Add a Server')}</button><button type="button" class="btn btn-grey" data-act="me-discover">${tt('Discover')}</button></div></div>`;
}
function appYouHTML() {
  const me = S.me;
  const st = me.status === 'invisible' ? 'offline' : me.status;
  const incoming = Object.values(S.rels).filter((x) => x === 'incoming').length;
  const row = (ic, label, act, badge = '') => `<button type="button" class="ap-row" data-act="${act}"><span class="ap-row-ic">${icon(ic, 20)}</span><span class="ap-row-label">${esc(tt(label))}</span>${badge}${icon('chevronRight', 18)}</button>`;
  const num = (n) => (n ? `<span class="at-badge">${n > 99 ? '99+' : n}</span>` : '');
  return `<div class="sb-scroll ap-scroll ap-you">
    <div class="ap-me">
      <button type="button" class="ap-me-pic" data-act="me-profile">${avatar({ ...me, status: st }, 88, { status: true })}</button>
      <div class="ap-me-name">${nameHTML(me)}</div><div class="ap-me-user">@${esc(me.username)}</div>
      <button type="button" class="ap-pill" data-act="me-status"><span class="status inline s-${st}"></span>${me.customStatus || me.statusEmoji ? `${emo(esc(me.statusEmoji || ''))} ${emo(esc(me.customStatus || ''))}` : esc(STATUS_LABEL[me.status])}</button>
    </div>
    <div class="ap-group">${row('edit', 'Edit Profile', 'me-edit')}${row('friends', 'Friends', 'friends', num(incoming))}${row('settings', 'Settings', 'me-settings')}</div>
    <div class="ap-group">${S.me.sub?.visible ? row('heart', 'Tide', 'sub') : ''}${S.me.noWave ? '' : row('wave', 'Dalga', 'dalga')}${row('gift', 'Awards', 'awards', num(openAwardCount()))}${row('star', 'Competitions', 'contests')}${row('megaphone', 'Announcements', 'news', unreadAnnouncements() ? '<span class="at-dot"></span>' : '')}</div>
    <div class="ap-group">${row('clips', 'Clips', 'me-clips')}${row('pin', 'ReSpace', 'respace')}${NO_OM || OM_GONE ? '' : row('shuffle', 'OmTidl', 'me-omtidl')}${row('book', 'Tutorials', 'me-tutorials')}</div>
    <div class="ap-group">${row('personAdd', 'Invite Friends', 'invites')}${row('help', 'Help', 'help')}</div>
    <div class="ap-ver">ReTidl ${esc(S.version || '')}</div>
  </div>`;
}

function homeSidebar() {
  const incoming = Object.values(S.rels).filter((t) => t === 'incoming').length;
  const home = S.view.guild === '@me' && !S.view.channel;
  const friendsActive = home && !['awards', 'contests', 'download', 'news', 'invites', 'clips', 'omtidl', 'tutorials', 'sub', 'dalga', 'store', 'creators', 'notifs'].includes(S.view.friendsTab);
  const clipsActive = home && S.view.friendsTab === 'clips';
  const awardsActive = home && S.view.friendsTab === 'awards';
  const downloadActive = home && S.view.friendsTab === 'download';
  const newsActive = home && S.view.friendsTab === 'news';
  const contestsActive = home && S.view.friendsTab === 'contests';
  const invitesActive = home && S.view.friendsTab === 'invites';
  const subActive = home && S.view.friendsTab === 'sub';
  const notifsActive = home && S.view.friendsTab === 'notifs';
  const newsUnread = unreadAnnouncements();
  const awardsOpen = openAwardCount();
  return `
    <div class="sb-header"><button class="search-btn" data-act="find">Find or start a conversation</button></div>
    <div class="sb-scroll">
      ${storiesBarHTML()}
      <div class="sb-nav ${friendsActive ? 'active' : ''}" data-act="friends">${icon('friends', 24)}<span>Friends</span>${incoming ? `<span class="badge">${incoming}</span>` : ''}</div>
      <div class="sb-nav ${notifsActive ? 'active' : ''}" data-act="notifs">${icon('bell', 24)}<span>Notifications</span>${S.notifUnread ? `<span class="badge">${S.notifUnread > 99 ? '99+' : S.notifUnread}</span>` : ''}</div>
      ${S.me.sub?.visible && !S.me.salesPaused ? `<div class="sb-nav sb-sub ${subActive ? 'active' : ''}" data-act="sub">${icon('heart', 24)}<span>Tide</span>${S.me.sub.trial && !S.me.sub.tier && S.me.sub.beta && !window.accordMobile ? `<em class="sb-trial">${esc(tt('7 days free'))}</em>` : ''}</div>` : ''}
      ${S.me.noWave ? '' : `<div class="sb-nav sb-sub sb-dalga ${home && S.view.friendsTab === 'dalga' ? 'active' : ''}" data-act="dalga">${icon('wave', 24)}<span>Dalga</span></div>`}
      <div class="sb-nav sb-store ${home && S.view.friendsTab === 'store' ? 'active' : ''}" data-act="store">${icon('store', 24)}<span>${tt('Store')}</span></div>
      <div class="sb-nav sb-unreads" data-act="unreads"><svg viewBox="0 0 48 48" width="24" height="24" aria-hidden="true"><path d="M24 4C12.4 4 4 12.2 4 23.4c0 6 2.5 11 6.6 14.4L9 44l7.4-3.4c2.4.8 4.9 1.2 7.6 1.2 11.6 0 20-8.2 20-19.4S35.6 4 24 4Z" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linejoin="round"/><path d="M15.5 17v8.2c0 3.6 2.4 5.8 5.6 5.8s5.6-2.2 5.6-5.8V17M31.5 31V22.5c0-3 1.7-4.9 4.6-4.9" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/></svg><span>UnReads</span><span class="badge ur-new-badge">${tt('New')}</span></div>
      <div class="sb-nav sb-respace" data-act="respace"><svg viewBox="0 0 48 48" width="24" height="24" aria-hidden="true"><circle cx="24" cy="24" r="21" fill="none" stroke="currentColor" stroke-width="3.4"/><path fill-rule="evenodd" d="M24 12.5c-6 0-10 4.2-10 9.4 0 3.7 2.1 6.2 5 7l-1.7 7.1 5.3-4.4h1.4c6 0 10-4.3 10-10.6 0-4.6-4-8.5-10-8.5Zm0 5.7a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 1 0 0-7.2Z" fill="currentColor"/></svg><span>ReSpace</span><span class="badge ur-new-badge">${tt('New')}</span></div>
      <div class="sb-nav sb-kingdom" data-act="kingdom"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M3.5 17.5h17l1.2-10.5-5.4 4.2L12 4.5l-4.3 6.7L2.3 7z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M4 20.5h16" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg><span>${tt('Kingdom of ReTidl')}</span></div>
      <div class="sb-nav sb-wrapped" data-act="wrapped"><span class="sb-wrap-ic">✨</span><span>Wrapped 2026</span><span class="badge ur-new-badge">${tt('New')}</span></div>
      <div class="sb-nav ${awardsActive ? 'active' : ''}" data-act="awards">${icon('gift', 24)}<span>Awards</span>${awardsOpen ? `<span class="badge">${awardsOpen}</span>` : ''}</div>
      <div class="sb-nav ${downloadActive ? 'active' : ''}" data-act="download">${icon('computer', 24)}<span>Download</span></div>
      <div class="sb-nav ${newsActive ? 'active' : ''}" data-act="news">${icon('megaphone', 24)}<span>Announcements</span>${newsUnread ? '<span class="badge dot-badge"></span>' : ''}</div>
      <div class="sb-nav ${contestsActive ? 'active' : ''}" data-act="contests">${icon('star', 24)}<span>${tt('Competitions')}</span></div>
      <div class="sb-nav ${invitesActive ? 'active' : ''}" data-act="invites">${icon('personAdd', 24)}<span>${tt('Invite Friends')}</span></div>
      <div class="sb-nav" data-act="help">${icon('help', 24)}<span>Help</span></div>
      <div class="sb-section"><span>Direct Messages</span><button data-act="new-group" data-tip="Create DM">${icon('plus', 16)}</button></div>
      ${sortedDMs().map(dmItem).join('') || '<div class="sb-empty"></div>'}
    </div>`;
}

function dmItem(c) {
  const active = S.view.channel === c.id;
  const unread = S.unreadCount[c.id] && !active;
  const inCall = voiceMembers(c.id).length > 0;
  let sub = '';
  if (c.type === 'group') sub = tt('{n} Members', { n: c.recipients.length });
  else sub = `${emo(esc(dmOther(c).statusEmoji || ''))} ${emo(esc(dmOther(c).customStatus || ''))}`.trim() || activityLine(dmOther(c));
  return `<div class="dm-item ${active ? 'active' : ''} ${unread ? 'unread' : ''}" data-channel="${c.id}">
    ${dmIcon(c, 32)}
    <div class="dm-text"><div class="dm-name">${c.type === 'dm' ? nameHTML(dmOther(c)) : esc(channelTitle(c))}</div>${sub ? `<div class="dm-sub">${sub}</div>` : ''}</div>
    ${unread ? `<span class="badge dm-unread">${S.unreadCount[c.id] > 99 ? '99+' : S.unreadCount[c.id]}</span>` : ''}${inCall ? `<span class="dm-call" data-tip="In a call">${icon('speaker', 16)}</span>` : ''}${streakChip(c).replace(' data-act="streak"', '')}
    <button class="dm-close" data-act="close-dm" aria-label="Close DM">${icon('close', 16)}</button>
  </div>`;
}

function serverSidebar(s) {
  if (!s) return '';
  const owner = can(s, 'manageChannels');
  const chans = serverChannels(s);
  const loose = chans.filter((c) => !c.categoryId || !s.categories.some((k) => k.id === c.categoryId));
  let html = `<div class="sb-header server ${s.banner ? 'has-banner' : ''}" data-act="server-menu" ${s.banner ? `style="--sb-banner:url('${esc(sized(s.banner, 'banner'))}')"` : ''}><span class="sb-title"><span data-nt>${esc(s.name)}</span>${serverMarks(s, 18)}${boostMarksHTML(s)}</span>${icon('chevronDown', 20)}</div><div class="sb-scroll server-scroll">`;
  html += loose.map(channelItem).join('');
  for (const cat of s.categories) {
    const inCat = chans.filter((c) => c.categoryId === cat.id);
    if (!inCat.length && !owner) continue; // (every channel in it is hidden from you: so is the category)
    const collapsed = S.collapsed.has(cat.id);
    html += `<div class="cat ${collapsed ? 'collapsed' : ''}" data-cat="${cat.id}">
      <span class="cat-name">${icon('chevronDown', 12)}<span>${esc(cat.name)}</span></span>
      ${owner ? `<button data-act="add-channel" data-tip="Create Channel">${icon('plus', 18)}</button>` : ''}
    </div>`;
    html += inCat.filter((c) => !collapsed || c.id === S.view.channel || voiceMembers(c.id).length).map(channelItem).join('');
  }
  return html + '</div>';
}

function channelItem(c) {
  const s = S.servers[c.serverId];
  const owner = can(s, 'manageChannels');
  const active = S.view.channel === c.id;
  const unread = c.type === 'text' && isUnread(c) && !active;
  const members = c.type === 'voice' ? voiceMembers(c.id) : [];
  return `<div class="ch-item ${active ? 'active' : ''} ${unread ? 'unread' : ''} ${rtc.channelId === c.id ? 'connected' : ''}" data-channel="${c.id}">
      <span class="ch-icon">${icon(c.type === 'voice' ? (c.study ? 'book' : c.talk ? 'mic' : 'speaker') : c.type === 'forum' ? 'forum' : 'hash', 20)}${isPrivate(c) ? `<span class="ch-lock">${icon('lock', 10)}</span>` : ''}</span>
      <span class="ch-name">${esc(c.name)}</span>${studyBadgeHTML(c)}
      <span class="ch-actions">
        ${can(s, 'createInvite') ? `<button data-act="invite" data-tip="Create Invite">${icon('personAdd', 16)}</button>` : ''}
        ${owner ? `<button data-act="edit-channel" data-tip="Edit Channel">${icon('settings', 16)}</button>` : ''}
      </span>
    </div>
    ${members.length ? `<div class="vc-users">${members.map((uid) => vcUser(uid)).join('')}</div>` : ''}`;
}

function vcUser(uid) {
  const u = user(uid);
  const v = S.voice[uid] || {};
  return `<div class="vc-user ${enterCls(S.voice[uid]?.channelId + ':' + uid)}" data-user="${uid}">
    ${avatar(u, 24, { speak: true, still: true })}
    <span class="vc-name">${nameHTML(u)}</span>
    <span class="vc-icons">
      ${v.screen ? '<span class="live-badge">LIVE</span>' : ''}
      ${v.video ? icon('video', 16) : ''}
      ${v.deafened ? icon('headsetOff', 16, 'red') : v.muted ? icon('micOff', 16, 'red') : ''}
    </span>
  </div>`;
}

function bindSidebar() {
  const sb = $('#sidebar');
  sb.onclick = async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    const ch = e.target.closest('[data-channel]')?.dataset.channel;
    const vcu = e.target.closest('.vc-user');
    if (act === 'find') return openQuickSwitcher();
    // (the phone app 1.3+ chose the web UI: back to its new native screens)
    if (act === 'app-look') return import('./settings.js').then((m) => m.openLookModal());
    if (act === 'use-native') return window.ReactNativeWebView?.postMessage(JSON.stringify({ type: 'useNative' }));
    if (act === 'me-profile') return import('./profile.js').then((m) => m.openFullProfile(S.me.id));
    if (act === 'me-status') return statusMenu(e.target.closest('[data-act]'));
    if (act === 'me-edit') return openSettings('profile');
    if (act === 'me-settings') return openSettings();
    if (act === 'me-clips') return openClipsTab();
    if (act === 'me-omtidl') return openOmTidl();
    if (act === 'me-tutorials') return openTutorials();
    if (act === 'me-add-server') return openAddServer();
    if (act === 'me-discover') return import('./discover.js').then((m) => m.openDiscover());
    if (act === 'help') return import('./help.js').then((m) => m.openHelp());
    if (act === 'story-new') return openStoryEditor();
    if (act === 'story-open') return openStories(e.target.closest('[data-uid]').dataset.uid);
    if (act === 'friends') {
      if (['awards', 'contests', 'download', 'news', 'invites', 'clips', 'omtidl', 'tutorials', 'sub', 'dalga', 'store', 'creators', 'notifs'].includes(S.view.friendsTab)) S.view.friendsTab = 'online';
      return navigate('@me', null);
    }
    if (act === 'clips') return openClipsTab();
    if (act === 'awards') return openAwardsTab();
    if (act === 'sub') return openSubTab();
    if (act === 'dalga') return openDalgaTab();
    if (act === 'store') return openHomeTab('store');
    if (act === 'unreads') return openUnreads();
    if (act === 'respace') return openRespace();
    if (act === 'kingdom') return openKingdom();
    if (act === 'wrapped') return import('./wrapped.js').then((m) => m.openWrapped());
    if (act === 'download') { S.view.friendsTab = 'download'; return navigate('@me', null); }
    if (act === 'news') { S.view.friendsTab = 'news'; return navigate('@me', null); }
    if (act === 'contests') return openHomeTab('contests');
    if (act === 'notifs') return openHomeTab('notifs');
    if (act === 'invites') { S.view.friendsTab = 'invites'; return navigate('@me', null); }
    if (act === 'new-group') return openGroupPicker(null, e.target.closest('[data-act]'));
    if (act === 'server-menu') {
      const hdr = e.target.closest('.sb-header');
      const s = S.servers[S.view.guild];
      hdr.classList.add('open');
      const m = menuAt(hdr, serverDropdown(s));
      m.classList.add('server-dropdown');
      m.style.left = hdr.getBoundingClientRect().left + 10 + 'px';
      m.style.width = hdr.offsetWidth - 20 + 'px';
      const obs = new MutationObserver(() => { if (!m.isConnected) { hdr.classList.remove('open'); obs.disconnect(); } });
      obs.observe(document.body, { childList: true });
      return;
    }
    if (act === 'close-dm') {
      e.stopPropagation();
      S.hiddenDMs.add(ch);
      persistView();
      if (S.view.channel === ch) return navigate('@me', null);
      return renderSidebar();
    }
    if (act === 'invite') return openInvite(S.channels[ch].serverId);
    if (act === 'edit-channel') return openChannelModal(ch);
    if (act === 'add-channel') return openCreateChannel(S.view.guild, e.target.closest('[data-cat]').dataset.cat);
    if (vcu) return showProfile(vcu.dataset.user, vcu);
    const cat = e.target.closest('.cat');
    if (cat) {
      const id = cat.dataset.cat;
      S.collapsed.has(id) ? S.collapsed.delete(id) : S.collapsed.add(id);
      persistView();
      return renderSidebar();
    }
    if (ch) {
      const c = S.channels[ch];
      if (c.type === 'voice') {
        if (rtc.channelId !== ch) rtc.join(ch);
        return navigate(c.serverId, ch);
      }
      if (isDMish(c)) lsSet('accord.lastDM', ch);
      navigate(S.view.guild, ch);
    }
  };
  sb.oncontextmenu = (e) => {
    const vcu = e.target.closest('.vc-user');
    if (vcu) return userMenu(e, vcu.dataset.user, { server: true });
    const ch = e.target.closest('[data-channel]')?.dataset.channel;
    const cat = !ch && e.target.closest('.server-scroll .cat');
    // (the browser's own menu has to be stopped now, not after the module loads, or both menus open)
    if (cat) { e.preventDefault(); return import('./channelorder.js').then((m) => m.categoryMenu(e, cat.dataset.cat)); }
    if (!ch) {
      if (e.target.closest('.server-scroll')) {
        e.preventDefault();
        import('./channelorder.js').then((m) => m.emptyAreaMenu(e));
      }
      return;
    }
    const c = S.channels[ch];
    if (isDMish(c)) dmMenu(e, ch);
    else channelMenu(e, ch);
  };
  import('./channelorder.js').then((m) => m.bindChannelDrag(sb));
}

function serverDropdown(s) {
  const owner = s.ownerId === S.me.id;
  return [
    can(s, 'createInvite') && { label: 'Invite People', brand: true, icon: 'personAdd', action: () => openInvite(s.id) },
    canOpenSettings(s) && { label: 'Server Settings', icon: 'settings', hint: (s.inbox?.appeals || 0) + (s.inbox?.requests || 0) || '', action: () => import('./serversettings.js').then((m) => m.openServerSettings(s.id)) },
    s.onboarding?.on && { label: 'Onboarding', icon: 'shield', hint: s.onboardPending ? '!' : '', action: () => import('./serveronboard.js').then((m) => m.openOnboarding(s.id)) },
    { label: 'Edit Server Profile', icon: 'person', action: () => import('./actions.js').then((m) => m.editServerProfile(s.id)) },
    { label: 'Boost This Server', icon: 'gem', hint: s.boost?.level ? `${s.boost.level}` : '', action: () => import('./serversettings.js').then((m) => m.openServerSettings(s.id, 'boost')) },
    s.boost?.perks?.serverClips && { label: 'Server Clips', icon: 'clips', action: () => import('./boosts.js').then((m) => m.openServerClips(s.id)) },
    can(s, 'manageChannels') && { label: 'Create Channel', icon: 'addCircle', action: () => openCreateChannel(s.id) },
    can(s, 'manageChannels') && { label: 'Create Category', icon: 'folder', action: () => import('./modals.js').then((m) => m.openCreateCategory(s.id)) },
    can(s, 'manageServer') && { label: 'Copy Server', icon: 'copy', action: () => import('./actions.js').then((m) => m.copyServer(s.id)) },
    'sep',
    owner
      ? { label: 'Delete Server', danger: true, icon: 'trash', action: () => import('./actions.js').then((m) => m.deleteServer(s.id)) }
      : { label: 'Leave Server', danger: true, icon: 'logout', action: () => import('./actions.js').then((m) => m.leaveServer(s.id)) },
    !owner && { label: 'Report Server', danger: true, icon: 'flag', action: () => import('./report.js').then((m) => m.reportServer(s.id)) },
  ].filter(Boolean);
}

// ---------------------------------------------------------------- user & voice panels

export function renderUserPanel() {
  const p = $('#user-panel');
  if (!p || !S.me) return;
  const me = S.me;
  const st = me.status === 'invisible' ? 'offline' : me.status;
  setHTML(p, `
    <div class="up-user" data-act="status">
      ${avatar({ ...me, status: st }, 32, { status: true, speak: true })}
      <div class="up-names"><div class="up-name">${nameHTML(me)}</div><div class="up-sub"><span class="up-sub-a">${me.customStatus || me.statusEmoji ? `${emo(esc(me.statusEmoji || ''))} ${emo(esc(me.customStatus || ''))}` : esc(STATUS_LABEL[me.status])}</span><span class="up-sub-b">${esc(me.username)}</span></div></div>
    </div>
    <button class="up-btn ${rtc.muted ? 'red' : ''}" data-act="mute" data-tip="${rtc.muted ? 'Unmute' : 'Mute'}">${icon(rtc.muted ? 'micOff' : 'mic', 20)}</button>
    <button class="up-btn ${rtc.deafened ? 'red' : ''}" data-act="deafen" data-tip="${rtc.deafened ? 'Undeafen' : 'Deafen'}">${icon(rtc.deafened ? 'headsetOff' : 'headset', 20)}</button>
    <button class="up-btn" data-act="settings" data-tip="User Settings">${icon('settings', 20)}</button>`);
  updateSpeaking();
}

export function renderVoicePanel() {
  const p = $('#voice-panel');
  if (!p) return;
  const c = S.channels[rtc.channelId];
  if (!c) {
    p._shown = false;
    return setHTML(p, ''); // (through setHTML, so joining the same call again draws the panel)
  }
  const appear = !p._shown;
  p._shown = true;
  const where = c.serverId ? `${esc(c.name)} / ${esc(S.servers[c.serverId]?.name || '')}` : esc(channelTitle(c));
  setHTML(p, `<div class="voice-panel ${appear ? 'slide-up' : ''}">
    <div class="vp-row">
      <div class="vp-info">
        <div class="vp-title ${rtc.status}" ${rtc.status === 'failed' ? `data-tip="A peer could not be reached"` : ''}>${icon('signal', 16)}<span>${rtc.status === 'connecting' ? 'RTC Connecting' : rtc.status === 'failed' ? 'Connection Failed' : 'Voice Connected'}</span>${rtc.hidingIp ? `<span class="vp-shield" tabindex="0">${icon('shield', 14)}<span class="vp-shield-pop"><b>Secured by Cloudflare TURN</b><a href="https://developers.cloudflare.com/realtime/turn/what-is-turn/" target="_blank" rel="noopener noreferrer">Learn More</a></span></span>` : ''}</div>
        ${rtc.mic ? '' : `<div class="vp-warn" data-tip="Your browser didn't give ReTidl microphone access. Check site permissions.">${icon('micOff', 12)} No microphone</div>`}
        <a class="vp-where" data-act="goto-voice">${where}</a>
      </div>
      <button class="up-btn" data-act="disconnect" data-tip="Disconnect">${icon('hangup', 20)}</button>
    </div>

    <div class="vp-buttons">
      ${c.type === 'om' ? '' : `<button class="vp-btn ${rtc.videoKind === 'camera' ? 'on' : ''}" data-act="camera" data-tip="${rtc.videoKind === 'camera' ? 'Turn Off Camera' : 'Turn On Camera'}">${icon(rtc.videoKind === 'camera' ? 'video' : 'videoOff', 20)}</button>`}
      ${navigator.mediaDevices?.getDisplayMedia && c.type !== 'om' ? `<button class="vp-btn ${rtc.videoKind === 'screen' ? 'on' : ''}" data-act="screen" data-tip="${rtc.videoKind === 'screen' ? 'Stop Streaming' : 'Share Your Screen'}">${icon('screen', 20)}</button>` : ''}
    </div>
  </div>`);
}

function bindPanels() {
  const handler = (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    if (act === 'sounds') return void import('./sounds.js').then((m) => m.openSounds(el));
    if (act === 'mute') rtc.toggleMute();
    if (act === 'deafen') rtc.toggleDeafen();
    if (act === 'settings') openSettings();
    if (act === 'disconnect') rtc.leave();
    if (act === 'camera') rtc.setCamera(rtc.videoKind !== 'camera');
    if (act === 'screen') rtc.setScreen(rtc.videoKind !== 'screen');
    if (act === 'goto-voice') {
      const c = S.channels[rtc.channelId];
      if (c.type === 'om') return openOmTidl(); // (an OmTidl call: back to its page)
      navigate(c.serverId || '@me', c.id);
    }
    if (act === 'status') showSelfPopout(el.closest('.user-panel') || el, 'top');
  };
  $('#user-panel').onclick = handler;
  $('#voice-panel').onclick = handler;
}

function statusMenu(anchor) {
  const set = (status) => req('user:update', { status });
  const row = (st, label, desc) => ({
    html: `<div class="status-row" data-st="${st}"><span class="status inline s-${st === 'invisible' ? 'offline' : st}"></span><div><div>${label}</div>${desc ? `<small>${desc}</small>` : ''}</div></div>`,
    bind: (n) => (n.onclick = () => { set(st); closeTop(); }),
  });
  const m = menuAt(anchor, [
    { html: `<div class="status-profile">${avatar(S.me, 40)}<div><b>${esc(uname(S.me))}${tickHTML(S.me)}</b><div>${esc(S.me.username)}</div></div></div>`, bind: (n) => (n.onclick = () => { closeTop(); showProfile(S.me.id, anchor, 'top'); }) },
    'sep',
    row('online', 'Online'),
    row('idle', 'Idle'),
    row('dnd', 'Do Not Disturb', 'You will not receive any desktop notifications.'),
    row('invisible', 'Invisible', 'You will not appear online, but will have full access to all of ReTidl.'),
    'sep',
    { label: S.me.customStatus ? 'Edit Custom Status' : 'Set Custom Status', action: customStatusModal },
    S.me.customStatus && { label: 'Clear Custom Status', danger: true, action: () => req('user:update', { customStatus: '' }) },
    'sep',
    { label: 'Edit Profile', icon: 'edit', action: () => openSettings('profile') },
  ].filter(Boolean), { align: 'above' });
  m.classList.add('status-menu');
}

function customStatusModal() {
  modal({
    title: 'Set a custom status',
    body: `<label class="field-label">What's cookin', ${esc(uname(S.me))}?</label><input class="input" name="cs" maxlength="128" data-custom-emoji value="${esc(plainEmoji(S.me.customStatus || ''))}" placeholder="Support has arrived!">`,
    submit: 'Save',
    onSubmit: (f) => req('user:update', { customStatus: f.cs.value }),
  });
}

// ---------------------------------------------------------------- keyboard

function bindKeys() {
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (closeTop()) return e.preventDefault();
    }
    if (document.body.classList.contains('recording-keybind')) return; // settings is capturing a new combo
    const run = (fn) => { e.preventDefault(); fn(); };
    if (matchesKey(e, 'quickSwitcher')) return run(openQuickSwitcher);
    if (matchesKey(e, 'mute')) return run(() => rtc.toggleMute());
    if (matchesKey(e, 'deafen')) return run(() => rtc.toggleDeafen());
    if (matchesKey(e, 'bubble')) return run(() => import('./voiceui.js').then((m) => m.quickBubble()));
    if (matchesKey(e, 'prevChannel')) return run(() => cycleChannel(-1));
    if (matchesKey(e, 'nextChannel')) return run(() => cycleChannel(1));
  });
  window.addEventListener('focus', () => {
    if (S.view.channel) {
      markRead(S.view.channel);
      renderRail();
      renderSidebar();
      updateTitle();
    }
  });
  syncKeybinds(); // hand the global shortcuts to the desktop app
  window.addEventListener('accord:keybinds-failed', () => toast(tt('Some global shortcuts are used by another app. Check Settings → Keybinds.'), 'error'));
  native?.onAction?.((a) => {
    if (a === 'toggle-mute') rtc.toggleMute();
    if (a === 'toggle-deafen') rtc.toggleDeafen();
    if (a === 'open-bubble') import('./voiceui.js').then((m) => m.quickBubble());
    if (a?.type === 'bubble' && typeof a.text === 'string') import('./voiceui.js').then((m) => m.sayBubble(a.text)); // (typed in the game overlay)
  });
}

function cycleChannel(dir) {
  let list;
  if (S.view.guild === '@me') list = [null, ...sortedDMs().map((c) => c.id)];
  else list = serverChannels(S.servers[S.view.guild]).filter((c) => c.type === 'text').map((c) => c.id);
  const i = list.indexOf(S.view.channel);
  const next = list[(i + dir + list.length) % list.length];
  navigate(S.view.guild, next);
}

/** Home → Clips (optionally starting at one clip, from a shared link) */
/** ReTidl Studio, on one of its parts: Clips → Studio */
export async function openStudio(part = 'overview') {
  (await import('./studio.js')).setStudioSection(part);
  openClipsTab();
  setTimeout(() => document.querySelector('.capp-nav [data-ctab="mine"]')?.click(), 400);
}
export function openClipsTab(clipId) {
  startClipsAt(clipId || null);
  S.view.friendsTab = 'clips';
  navigate('@me', null);
}

/** OmTidl: voice calls with strangers (the rail icon under Clips) */
export function openOmTidl() {
  if (NO_OM) return;
  S.view.friendsTab = 'omtidl';
  navigate('@me', null);
}

/** Home → Tutorials (optionally playing one, from a shared link) */
export function openTutorials(id) {
  startTutorialAt(id || null);
  S.view.friendsTab = 'tutorials';
  navigate('@me', null);
}

/** Home → Tide (the supporter tiers) */
export function openDalgaTab() {
  if (S.me?.noWave) return; // (ReTidl: no Wave)
  S.view.friendsTab = 'dalga';
  navigate('@me', null);
}
export function openStoreTab() {
  S.view.friendsTab = 'store';
  navigate('@me', null);
}
export function openSubTab() {
  S.view.friendsTab = 'sub';
  navigate('@me', null);
}

/** one of the pages of Home (Awards, Competitions, Tide, …): for the #links in chat (markdown.js) too */
/** ReSpace: pins and boards, its own little app over everything (respace.js) */
export function openRespace(to = {}) {
  closeDrawer?.();
  return import('./respace.js').then((m) => m.openRespace(to));
}
/** The Queen MingYue's Official Kingdom of ReTidl: a make-believe government site over everything (kingdom.js) */
export function openKingdom(page = 'home') {
  closeDrawer?.();
  return import('./kingdom.js').then((m) => m.openKingdom(page));
}
/** UnReads: short posts, its own little app over everything (unreads.js) */
export function openUnreads(to = {}) {
  closeDrawer?.();
  return import('./unreads.js').then((m) => m.openUnreads(to));
}

export function openHomeTab(tab) {
  S.view.friendsTab = tab;
  navigate('@me', null);
}

/** Friends → Awards */
export function openAwardsTab() {
  S.view.friendsTab = 'awards';
  navigate('@me', null);
}

/** Reminder to turn on two-factor authentication (snoozed for a week with "Later"). */
function twoFactorReminder(tries = 0) {
  if (!S.me || S.me.twoFactor || S.me.totp || waitForTour('2fa', () => twoFactorReminder())) return; // (after the welcome tour)
  const key = 'accord.2faReminder.' + S.me.id;
  if (Date.now() < (lsGet(key, 0) || 0)) return;
  // wait until other pop-ups (notices, awards) are closed
  if (document.querySelector('.modal-layer, #tour, .fr-layer, .ob-layer')) return tries < 40 && setTimeout(() => twoFactorReminder(tries + 1), 3000); // (also the welcome tour)
  lsSet(key, Date.now() + 7 * 86400e3);
  const hasEmail = !!S.me.email;
  modal({
    cls: 'tfa-pop',
    title: '',
    body: `<div class="tfa-pop-ic">${icon('shield', 34)}</div>
      <h2>${tt('Protect your account')}</h2>
      <p>${hasEmail
        ? tt("Turn on two-factor authentication. When you log in with your password, you'll also need a code we send to your email — so nobody can get in with just your password.")
        : tt('Add an email address to your account, then turn on two-factor authentication so nobody can get in with just your password.')}</p>`,
    submit: hasEmail ? 'Turn On 2FA' : 'Add Email',
    cancel: 'Later',
    onSubmit: () => {
      lsSet(key, Date.now() + 86400e3); // ask again tomorrow if they don't finish
      openSettings('account');
    },
  });
}

// "@2324" in a message: the @ Orbit (Settings -> Credits) opens
document.addEventListener('click', (e) => {
  if (e.target.closest?.('[data-at-orbit]')) import('./settings.js').then((m) => m.openAtOrbit());
});
