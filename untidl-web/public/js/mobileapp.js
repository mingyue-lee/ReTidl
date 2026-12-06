// Glue between the web app and the ReTidl mobile app (Expo, Android/iOS), which shows this page in a WebView.
// The app injects window.accordMobile before the page loads; nothing here runs in a normal browser.
//   page -> app:  window.ReactNativeWebView.postMessage(JSON)   (session, call state, "back not handled")
//   app -> page:  'accord:mobile' events                         (push token, on screen or not, back, call actions)
// accordMobile.shell says how the app uses the page:
//   (none)     app builds before 1.1: the whole app is this page
//   'native'   the app's screens are native (mobile/src): this page runs behind them, logs in, and makes the calls;
//              it asks to be shown while a call rings or goes on ('show')
//   'page'     one screen of the web app inside a native one (accordMobile.page: settings, profile, …); it says when
//              that screen is closed ('close') or a chat should open natively ('open')
import { S, channelTitle, on } from './state.js';
import { req, socket } from './net.js';
import { rtc } from './rtc.js';
import { lsGet, lsSet, prefs } from './util.js';
import { closeTop } from './ui.js';
import { showMain, closeDrawer } from './mobile.js';
import { navigate } from './app.js';
import { startCall } from './actions.js';
import { LANG } from './i18n.js';

const app = window.accordMobile;
const post = (msg) => window.ReactNativeWebView?.postMessage(JSON.stringify(msg));

if (app?.shell === 'page') pageShell();
else if (app) {
  // (App look "Full web", accordMobile.browser: the page as a phone's browser shows it, without the app's tabs)
  if (!app.browser) document.body.classList.add('in-app', 'in-' + (app.platform || 'android'));
  if (app.shell === 'native') nativeShell();
  let pushToken = null;
  let active = true;
  let lastSocket = null;
  const pending = []; // actions from a notification, waiting until we're logged in and loaded

  // Each new connection (first load, reconnects) has to be told again about this phone.
  setInterval(() => {
    if (!S.me || !socket?.connected || socket.id === lastSocket) return;
    lastSocket = socket.id;
    post({ type: 'session', token: lsGet('accord.token', null), origin: location.origin, lang: LANG, userId: S.me.id });
    if (pushToken) req('push:register', { token: pushToken, platform: app.platform, lang: LANG });
    req('push:active', { active });
    while (pending.length) run(pending.shift());
  }, 500);

  // the call keeps going in the background: the app shows an "in a call" notification while we're in one
  // (the native app draws its own call screen from this: who, since when, muted, and whether there is video to show)
  let lastCall = '';
  let since = 0;
  const syncCall = () => {
    const c = rtc.channelId && S.channels[rtc.channelId];
    if (c && !since) since = Date.now();
    if (!c) since = 0;
    const others = c ? Object.entries(S.voice || {}).filter(([u, v]) => u !== S.me?.id && v?.channelId === c.id).map(([, v]) => v) : [];
    const state = c ? {
      active: true, soundsOff: !!prefs.soundsOff, channelId: c.id, title: c.serverId ? c.name : channelTitle(c), muted: !!rtc.muted, deafened: !!prefs.deafened, since,
      video: rtc.videoKind === 'camera', screen: rtc.videoKind === 'screen', remoteVideo: others.some((v) => v.video || v.screen),
      // a server's voice channel is a room, not a call: nobody is rung, and everyone in it is shown
      room: !!c.serverId, server: c.serverId ? S.servers[c.serverId]?.name || '' : undefined,
      // everyone in it (a server's voice channel, and a DM or group call too: the app shows them all as tiles)
      people: [{ id: S.me.id, muted: !!rtc.muted }, ...Object.entries(S.voice || {}).filter(([u, v]) => u !== S.me.id && v?.channelId === c.id).map(([id, v]) => ({ id, muted: !!(v.muted || v.deafened) }))],
      waiting: !c.serverId && !others.length, // (nobody else is in it yet: it is still ringing them)
      noMic: !rtc.joining && !rtc.micOk?.(), // (the phone gives no microphone: the app says so, with a way to try again)
    } : { active: false };
    // (a video call in the native app: only the call's video and buttons, full screen, not the chat around it)
    document.body.classList.toggle('native-call', app.shell === 'native' && !!(state.video || state.remoteVideo));
    const sig = JSON.stringify(state);
    if (sig !== lastCall) { lastCall = sig; post({ type: 'call', ...state }); }
  };
  on('rtc', syncCall);
  setInterval(syncCall, 1000);
  // in a call without a working microphone (it opened in the background, or the phone cut it off): opened again
  // every few seconds while the app is in front
  setInterval(() => { if (active && rtc.channelId) rtc.ensureMic?.(); }, 3000);

  function run(a) {
    const c = S.channels[a.channelId];
    if (!c) return;
    if (a.type === 'accept') {
      navigate(c.serverId || '@me', c.id);
      startCall(c.id, !!a.video);
    } else if (a.type === 'open') {
      navigate(c.serverId || '@me', c.id);
    }
  }

  window.addEventListener('accord:mobile', (e) => {
    const d = e.detail || {};
    if (d.type === 'vrec') return voiceCmd(d);
    if (d.type === 'pushToken') {
      pushToken = d.token;
      if (S.me && socket?.connected) req('push:register', { token: pushToken, platform: app.platform, lang: LANG });
    } else if (d.type === 'active') {
      active = !!d.value;
      app.background = !active; // (sfx.js: no ring / message sounds from the page while in the background)
      if (active && rtc.channelId) setTimeout(() => rtc.ensureMic?.(), 300); // (a call accepted from the lock screen: its mic now)
      if (S.me && socket?.connected) req('push:active', { active });
    } else if (d.type === 'back') {
      // close whatever is on top; at the list with nothing open, the app goes to the background
      if (closeTop()) return;
      if (document.body.classList.contains('drawer-open')) return closeDrawer();
      if (document.body.classList.contains('show-main')) return showMain(false);
      post({ type: 'backUnhandled' });
    } else if (d.type === 'hangup') {
      rtc.leave();
    } else if (d.type === 'remic') {
      // (the app changed the phone's sound setup, or the mic button "try again": the microphone is opened again)
      if (rtc.channelId) rtc.switchInput().then(syncCall, syncCall);
    } else if (d.type === 'mute') {
      rtc.toggleMute();
      syncCall();
    } else if (d.type === 'camera') {
      rtc.setCamera(rtc.videoKind !== 'camera').then(syncCall);
    } else if (d.type === 'soundsOff') {
      import('./sounds.js').then((m) => { m.toggleSoundsOff(); syncCall(); });
    } else if (d.type === 'deafen') {
      rtc.toggleDeafen();
      syncCall();
    } else if (d.type === 'screen') {
      // sharing the screen from the phone (the native call screen's button)
      rtc.setScreen(rtc.videoKind !== 'screen').then(syncCall);
    } else if (d.type === 'bubble') {
      import('./voiceui.js').then((m) => m.sayBubble(String(d.text || '')));
    } else if (d.type === 'flipCamera') {
      rtc.flipCamera();
    } else if (d.type === 'ringAccept') {
      import('./voiceui.js').then((m) => m.acceptCall(!!d.video));
    } else if (d.type === 'ringDecline') {
      import('./voiceui.js').then((m) => m.declineCall());
    } else if (d.type === 'accept' || d.type === 'open') {
      if (S.me && S.channels[d.channelId]) run(d);
      else pending.push(d);
    } else if (d.type === 'logout') {
      import('./app.js').then((m) => m.logout(false));
    }
  });
  post({ type: 'loaded' });
  // (language and colours: only theme.js sends them, when the theme is applied; a second, slightly different copy from
  // here made the phone app restart over and over)
}

/**
 * In the app, a page the web app opens in a new window (Discord for moving a server, a payment page…) goes to the
 * phone's browser: a WebView doesn't open windows, and one opened after a wait (not right on a tap) is blocked anyway.
 */
if (app && window.ReactNativeWebView) {
  window.open = (u) => { if (u) post({ type: 'openUrl', url: new URL(String(u), location.href).href }); return null; };
}

/** shell 'native': behind the native screens. Shown only while a call rings or goes on; says when nobody is logged in. */
/** an iPhone app older than 1.5.0 (its screens can't get the new over-the-air updates): once logged in, a pop-up
 * says to update it (the app shows the web app's 'notice' as an alert), at most every 12 hours */
function oldIphoneApp() {
  const older = (a, b) => { const x = String(a || '0').split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); return false; };
  if (app.platform !== 'ios' || !older(app.version, '1.5.0')) return;
  const tm = setInterval(() => {
    if (!S.me) return;
    clearInterval(tm);
    if (Date.now() - (+lsGet('accord.oldAppNote', 0) || 0) < 12 * 3600e3) return;
    lsSet('accord.oldAppNote', String(Date.now()));
    const tr = LANG === 'tr';
    setTimeout(() => post({ type: 'notice', text: tr
      ? `ReTidl'ın yeni bir sürümü var! Sende ${app.version} var. TestFlight'ı (ya da App Store'u) aç ve ReTidl'ı güncelle: yeni özellikler ve düzeltmeler ancak güncelleyince gelir.`
      : `A new version of ReTidl is out! You have ${app.version}. Open TestFlight (or the App Store) and update ReTidl: new features and fixes only reach you after updating.` }), 2500);
  }, 1000);
}

function nativeShell() {
  document.body.classList.add('native-shell');
  // This page runs hidden behind the app's own screens. While none of it is on screen (no web screen opened over the
  // app, no web video call), nothing in it may play: its clip feed, a story or a song kept starting again by itself
  // in the background, over the app's own clips. Only a call's sound (#rtc-audio, the sound panel's sounds) plays.
  const onScreen = () => document.body.classList.contains('native-page') || document.body.classList.contains('native-call');
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...args) {
    const callSound = this.closest?.('#rtc-audio') || (rtc.channelId && !this.isConnected);
    if (!onScreen() && !callSound) { try { this.pause(); } catch { /* fine */ } return Promise.resolve(); }
    return play.apply(this, args);
  };
  document.addEventListener('play', (e) => {
    const m = e.target;
    if (!onScreen() && m instanceof HTMLMediaElement && !m.closest('#rtc-audio')) m.pause();
  }, true);
  nativePages();
  oldIphoneApp();
  let shown = '', had = false;
  setInterval(async () => {
    if (S.me) had = true;
    else if (had && !lsGet('accord.token', null)) { had = false; post({ type: 'loggedOut' }); }
    if (!S.me) return;
    const { incomingCall } = await import('./voiceui.js');
    const ring = incomingCall?.();
    const want = !!(rtc.channelId || ring);
    const sig = `${want}:${ring?.channelId || ''}`;
    if (sig === shown) return;
    shown = sig;
    if (want) {
      // (the call's own screen: its chat with the call on top, shown by the app only for video)
      const c = S.channels[rtc.channelId || ring?.channelId];
      if (c && !ring) { navigate(c.serverId || '@me', c.id); showMain(true); }
    }
    post({ type: 'show', on: want, ring: ring ? { channelId: ring.channelId, by: ring.startedBy } : null });
  }, 400);
}

/** shell 'page': one screen of the web app inside a native one, then 'close' when the person leaves it */
/** one screen of the web app (Settings, a full profile, …): `to` is its name, `arg` what it is about */
async function openTarget(to, arg) {
  const A = await import('./app.js');
  const home = (tab) => { S.view.friendsTab = tab; A.navigate('@me', null); showMain(true); };
  const go = {
    settings: () => import('./settings.js').then((m) => m.openSettings()),
    'profile-edit': () => import('./settings.js').then((m) => m.openSettings('profile')),
    status: () => import('./profile.js').then((m) => m.customStatusModal()),
    profile: () => import('./profile.js').then((m) => m.openFullProfile(arg)),
    friends: () => home('online'),
    'new-dm': () => import('./modals.js').then((m) => m.openGroupPicker(null, document.body)),
    awards: () => A.openAwardsTab(),
    contests: () => A.openHomeTab('contests'),
    news: () => home('news'),
    invites: () => home('invites'),
    tutorials: () => A.openTutorials(),
    omtidl: () => A.openOmTidl(),
    sub: () => A.openSubTab(),
    help: () => import('./help.js').then((m) => m.openHelp()),
    // the admin test (admintest.js), opened by the native app at login for an admin who hasn't passed it
    admintest: () => import('./admintest.js').then((m) => m.startAdminTest(() => post({ type: 'close' }))),
    clip: () => A.openClipsTab(arg),
    'clips-search': () => { A.openClipsTab(); setTimeout(() => document.querySelector('[data-ctab="search"]')?.click(), 400); },
    'clips-saved': () => { A.openClipsTab(); setTimeout(() => document.querySelector('.capp-nav [data-ctab="saved"]')?.click(), 400); },
    'clips-studio': () => { A.openClipsTab(); setTimeout(() => document.querySelector('.capp-nav [data-ctab="mine"]')?.click(), 400); },
    poll: () => S.channels[arg] && import('./poll.js').then((m) => m.openPollCreator(S.channels[arg])),
    gift: () => S.channels[arg] && import('./subs.js').then((m) => m.giftToChat(S.channels[arg])),
    'clips-post': () => import('./clips.js').then((m) => m.openUpload(() => post({ type: 'close' }))),
    // boosting a clip with Dalga (the native clip's ⋯ menu, or the line under your own clip)
    // the full-screen boost pop-up (the native app asked the server: clips:boost:promo)
    'boost-promo': () => import('./clips.js').then(async (m) => { const r = await req('clips:boosts:mine'); m.boostPromo(r.boostable?.find((c) => c.id === arg) || null, () => post({ type: 'close' })); }),
    'clip-boost': () => import('./clips.js').then((m) => m.openBoost({ id: arg }, null, () => post({ type: 'close' }))),
    // lives, for phone builds without their own video (no WebRTC yet): the web live screen in the app
    live: () => import('./lives.js').then((m) => m.openLive(arg)),
    golive: () => import('./lives.js').then((m) => m.openGoLive()),
    'qr-login': () => import('./qrlogin.js').then((m) => m.scanLogin(() => post({ type: 'close' }))),
    streak: () => import('./streak.js').then((m) => m.openStreak(arg)),
    'story-new': () => import('./stories.js').then((m) => m.openStoryEditor()),
    story: () => import('./stories.js').then((m) => m.loadStories().then(() => m.openStories(arg))),
    'add-server': () => import('./modals.js').then((m) => m.openAddServer()),
    discover: () => import('./discover.js').then((m) => m.openDiscover()),
    invite: () => import('./modals.js').then((m) => m.openInvite(arg)),
    'server-settings': () => import('./serversettings.js').then((m) => m.openServerSettings(arg)),
    channel: () => { const c = S.channels[arg]; if (c) { A.navigate(c.serverId || '@me', c.id); showMain(true); } },
    group: () => import('./actions.js').then((m) => m.editGroup(arg)),
    'group-bots': () => import('./bots.js').then((m) => m.openGroupBots(arg)),
    // a message that is one emoji, tapped: Emoji Jump with that emoji as the jumper (arg: its picture)
    'emoji-jump': () => import('./emojijump.js').then((m) => m.emojiJump(arg)),
    'leave-group': () => import('./actions.js').then((m) => m.leaveGroup(arg)),
    // a server's menu (the native one lists what the PC's server name menu has)
    'server-profile': () => import('./actions.js').then((m) => m.editServerProfile(arg)),
    'channel-edit': () => import('./modals.js').then((m) => m.openChannelModal(arg)),
    'channel-perms': () => import('./channelperms.js').then((m) => m.openChannelPerms(arg)),
    boost: () => import('./serversettings.js').then((m) => m.openServerSettings(arg, 'boost')),
    'server-clips': () => import('./boosts.js').then((m) => m.openServerClips(arg)),
    'create-channel': () => import('./modals.js').then((m) => m.openCreateChannel(arg)),
    'create-category': () => import('./modals.js').then((m) => m.openCreateCategory(arg)),
    'copy-server': () => import('./actions.js').then((m) => m.copyServer(arg)),
    'leave-server': () => import('./actions.js').then((m) => m.leaveServer(arg)),
    'delete-server': () => import('./actions.js').then((m) => m.deleteServer(arg)),
    'report-server': () => import('./report.js').then((m) => m.reportServer(arg)),
    'report-user': () => import('./report.js').then((m) => m.reportWhat(arg)),
    // ('<channel>:<message>')
    'report-message': () => import('./report.js').then((m) => m.reportMessages(...String(arg).split(':').map((x, i) => (i ? [x] : x)))),
    dalga: () => A.openDalgaTab(),
    store: () => A.openHomeTab('store'),
    unreads: () => A.openUnreads(arg ? { user: arg } : {}),
    studio: () => A.openStudio(arg || 'overview'),
    'dalga-tip': () => import('./dalga.js').then((m) => m.tipModal(arg, null)),
    'dalga-send': () => import('./dalga.js').then((m) => m.sendDalga(arg)),
    sounds: () => import('./sounds.js').then((m) => m.openSounds()),
    tickets: () => import('./settings.js').then((m) => m.openSettings('tickets')),
    // a message from the ReTidl team, one at a time (the app says when: mobile/src/app/_layout.js Notices)
    notices: () => import('./notices.js').then((m) => { if (!m.showNotices()) post({ type: 'close' }); }),
    // ReTidl's own staff: the Admin Panel
    admin: () => import('./admin.js').then((m) => m.openAdmin()),
    themes: () => import('./settings.js').then((m) => m.openSettings('themes')),
    'buy-boosts': () => import('./boosts.js').then((m) => m.buyBoosts()),
    // ('2:code': Tide Plus as a gift code)
    'buy-sub': () => import('./subs.js').then((m) => m.buyTier(+String(arg).split(':')[0] || 1, String(arg).endsWith(':code'))),
    'gift-boosts': () => import('./boosts.js').then((m) => m.buyBoosts({ gift: true, channelId: arg || '' })),
    // "#destekçi", "#davet"… in a message: that page of the app
    applink: () => (arg === 'unreads' ? A.openUnreads() : A.openHomeTab(arg)),
  }[to];
  await go?.();
}

/**
 * Watches the screen just opened: says 'close' once nothing of it is open any more (a layer, a pop-up, or the
 * slid-in page), or 'open' when a chat was opened from it (Message on a profile, …), which the app opens natively.
 * Gives back a function that stops watching.
 */
function watchTarget() {
  const startView = S.view.channel;
  const busy = () => !!document.querySelector('.layer, .modal-layer, .popout, .settings-layer, .discover-page') || document.body.classList.contains('show-main') || S.pageHold > Date.now();
  let seen = false;
  const watch = setInterval(() => {
    const c = S.channels[S.view.channel];
    if (c && S.view.channel !== startView && ['dm', 'group', 'text'].includes(c.type)) { clearInterval(watch); return post({ type: 'open', channelId: c.id }); }
    if (busy()) seen = true;
    else if (seen) { clearInterval(watch); post({ type: 'close' }); }
  }, 300);
  return () => clearInterval(watch);
}

/**
 * shell 'native' also shows one screen of the web app on request ('page'), over the native screens: instantly, as
 * this page is already loaded and logged in. 'closePage' (the app's back button) closes whatever of it is open.
 */
function nativePages() {
  let stop = null;
  const shut = () => {
    stop?.();
    stop = null;
    for (let i = 0; i < 8 && closeTop(); i++);
    // (screens that don't join closeTop's pile, as Settings, stories or the clip editor: they stayed on top, and every
    // later screen opened under the first one)
    if (document.querySelector('.settings-layer')) import('./settings.js').then((m) => m.closeSettings());
    for (const el of document.querySelectorAll('#layers > *:not(.settings-layer)')) {
      const x = el.querySelector('[data-layer-close], [data-close], .modal-close');
      if (x) x.click(); else el.remove();
    }
    for (const el of document.querySelectorAll('#layers > *:not(.settings-layer)')) el.remove();
    // (pop-ups put somewhere else than #layers, still fading out: gone too, so none shows behind the next screen)
    for (const el of document.querySelectorAll('.modal-layer, .layer:not(.settings-layer)')) if (!el.closest('#layers')) el.remove();
    if (document.body.classList.contains('show-main')) showMain(false);
    // (back to the plain start, so the next screen — a pop-up like the pet's, or a whole page — never shows the last one behind it)
    S.view.friendsTab = 'online';
    document.body.classList.remove('native-page', 'native-popup');
    // (a clip, a story or a song left playing in the closed screen went on playing behind the app, unseen)
    pauseHidden();
  };
  const pauseHidden = () => {
    for (const m of document.querySelectorAll('video, audio')) if (!m.closest('#rtc-audio') && !m.paused) { try { m.pause(); } catch { /* fine */ } }
    import('./stories.js').then((m) => m.pauseSongs?.()).catch(() => {});
  };
  // (and the app went to its own screens some other way, or to the background: nothing of a closed screen plays)
  window.addEventListener('accord:mobile', (e) => { if (e.detail?.type === 'active' && !e.detail.value) pauseHidden(); });
  window.addEventListener('accord:mobile', async (e) => {
    const d = e.detail || {};
    if (d.type === 'page') {
      shut();
      document.body.classList.add('native-page');
      const run = async () => {
        await openTarget(d.to, d.arg || null);
        // a pop-up (not a whole page): only it, over a plain background
        setTimeout(() => document.body.classList.toggle('native-popup', !document.body.classList.contains('show-main')), 50);
        stop = watchTarget();
        post({ type: 'pageReady' });
      };
      if (S.me && socket?.connected) run();
      else { const w = setInterval(() => { if (S.me && socket?.connected) { clearInterval(w); run(); } }, 200); }
    } else if (d.type === 'closePage') shut();
    // (the native screens are in front and nothing of this page shows: no animations, nothing painted; a page, the
    // login or a call takes it away again)
    else if (d.type === 'idle') document.documentElement.classList.toggle('native-idle', !!d.on);
  });
}

/** shell 'page': one screen of the web app inside a native one, then 'close' when the person leaves it */
function pageShell() {
  document.body.classList.add('in-app', 'in-' + (app.platform || 'android'), 'native-page');
  app.background = true; // (no message sounds or ringing here: the app's main page does that)
  const open = async () => {
    await openTarget(app.page, app.arg);
    post({ type: 'pageReady' });
    watchTarget();
  };
  const wait = setInterval(() => { if (S.me && socket?.connected) { clearInterval(wait); open(); } }, 200);
  // (back on Android: the screen's own back first)
  window.addEventListener('accord:mobile', (e) => { if (e.detail?.type === 'back' && !closeTop()) post({ type: 'close' }); });
}

// ---- voice messages for the phone app: it says start / stop / cancel ('vrec'); this page records (voicenote.js),
// tells it the level as it goes, and when stopped sends the recording up and hands back { voiceId, duration, wave,
// preview } (the phone listens to the preview, then sends the message itself)
let vrec = null;
async function voiceCmd(d) {
  const post = (msg) => window.ReactNativeWebView?.postMessage(JSON.stringify({ type: 'vrec', ...msg }));
  const vn = await import('./voicenote.js');
  if (d.action === 'start') {
    if (vrec) return;
    vrec = { starting: true };
    try {
      vrec.rec = await vn.record((v, sec) => post({ state: 'level', v, sec }), () => voiceCmd({ action: 'stop' }));
      post({ state: 'recording' });
      if (vrec.cancelled) { vrec.rec.cancel(); vrec = null; }
    } catch (e) { vrec = null; post({ state: 'error', error: 'Allow the microphone to record a voice message.' }); }
  } else if (d.action === 'cancel') {
    if (vrec?.rec) vrec.rec.cancel(); else if (vrec) vrec.cancelled = true;
    vrec = null;
  } else if (d.action === 'stop') {
    const v = vrec;
    if (!v?.rec) return;
    vrec = null;
    const r = await v.rec.stop();
    if (r.duration < 0.7) return post({ state: 'error', error: 'That recording is too short.' });
    post({ state: 'uploading' });
    const up = await vn.upload(r.blob);
    if (up.error) return post({ state: 'error', error: up.error });
    post({ state: 'ready', voiceId: up.voiceId, duration: up.duration, wave: r.wave, preview: new URL(up.preview, location.href).href, left: up.left });
  }
}
