// The ReTidl web app, kept running behind the native screens. It is what logs in (shown full screen while nobody
// is logged in) and what makes calls (shown full screen while a call rings or goes on, until it is minimized).
// Everything else is native. The page knows it runs here from window.accordMobile.shell = 'native'.
// It also shows the web app's screens that aren't native yet (lib/nav.js openPage): one slides in over the native
// screens, with a back button and the swipe back from the left edge.
// `legacy`: the whole app is the web page again (App look 'web' or 'browser', lib/data.js setUiMode): always on
// screen, with no shell; the page offers the way back (accordMobile.canNative → 'useNative' / 'uiMode').
import { useEffect, useRef, useState } from 'react';
import { STORE } from '../lib/store';
import { Animated, AppState, BackHandler, DevSettings, Dimensions, Linking, PanResponder, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Alert } from '../lib/alert';
import { Text } from './Txt';
import { WebView } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';
import * as SplashScreen from 'expo-splash-screen';
import { router } from 'expo-router';
import UntidlCall from '../../modules/untidl-call/src/UntidlCallModule';
import { C, IOS, LANG, PREFS, SERVER, VERSION } from '../lib/config';
import * as SecureStore from 'expo-secure-store';
import * as Updates from 'expo-updates';
import { S, changed, req, setToken, logout, useS, onEvent, showCall, setUiMode } from '../lib/data';
import { closePage, openPage, playClips } from '../lib/nav';
import { sendWeb, setWebRef, setWebReady, emitVrec } from '../lib/web';
import { callAction, nativeCalls, startCall, startCalls } from '../lib/call';
import { pushData, pushToken, handleCallPush } from '../lib/push';
import { openNotif } from '../lib/notifopen';
import { haptic, Icon } from './ui';
import { t } from '../lib/i18n';

const LABELS = {
  en: { inCall: 'In a call', hangupLabel: 'Hang up', muteLabel: 'Mute', unmuteLabel: 'Unmute' },
  tr: { inCall: 'Aramada', hangupLabel: 'Kapat', muteLabel: 'Sesi kapat', unmuteLabel: 'Sesi aç' },
};
/**
 * The language and colors from the web app's Settings: kept for the next start (lib/config.js reads them before
 * anything is drawn), and when they changed, the app starts again at once in them.
 */
// (stable: the same colours in another key order are the same)
const stable = (o) => (o && typeof o === 'object' ? JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]])) : JSON.stringify(o ?? null));
let prefsReloaded = false;
function keepPrefs(m, legacy) {
  // (no language sent: the saved one stays; it isn't a change)
  const lang = m.lang === 'tr' || m.lang === 'en' ? m.lang : PREFS.lang || null;
  const theme = m.theme || PREFS.theme || null;
  if (lang === (PREFS.lang || null) && stable(theme) === stable(PREFS.theme || null)) return;
  try { SecureStore.setItem('untidl.prefs', JSON.stringify({ lang, theme })); } catch { return; }
  // (Phone web: nothing native shows the colours, so no restart at all; the saved ones are used next time)
  if (legacy) return;
  // at most one restart for it, and none if there was one in the last 3 minutes: never a loop
  if (prefsReloaded) return;
  prefsReloaded = true;
  let last = 0;
  try { last = Number(SecureStore.getItem('untidl.prefsReloadAt') || 0); } catch { /* none */ }
  if (Date.now() - last < 180e3) return;
  try { SecureStore.setItem('untidl.prefsReloadAt', String(Date.now())); } catch { /* fine */ }
  setTimeout(() => (__DEV__ ? DevSettings.reload() : Updates.reloadAsync()).catch?.(() => {}), 300);
}

let splashUp = true;
export const hideSplash = () => { if (splashUp) { splashUp = false; SplashScreen.hideAsync().catch(() => {}); } };
export const splashShowing = () => splashUp;

/** open a chat from anywhere (a notification, the web app) */
export function openChat(cid) {
  if (!cid || !S.channels[cid]) return;
  router.push(`/chat/${cid}`);
}

// the titles of the web app's screens (public/js/mobileapp.js openTarget)
const TITLES = {
  settings: 'Settings', 'profile-edit': 'Edit Profile', status: 'Status', profile: 'Profile', friends: 'Friends', 'new-dm': 'New Message',
  awards: 'Awards', contests: 'Competitions', news: 'Announcements', invites: 'Invite Friends', tutorials: 'Tutorials', omtidl: 'OmTidl',
  dalga: 'Dalga', sounds: 'Sounds', tickets: 'Reports & Tickets', sub: 'Tide', help: 'Help', clip: 'Clips', 'clips-search': 'Explore', 'clips-studio': 'ReTidl Studio', poll: 'Poll', gift: 'Send a gift',
  'clips-post': 'Post a Clip', 'add-server': 'Add a Server', discover: 'Discover', invite: 'Invite People', 'server-settings': 'Server Settings', group: 'Group', story: 'Story', 'story-new': 'New Story',
};

// the web parts stay the size they are, on iPads too: no pinching, no double tap to zoom
const NO_ZOOM = `document.addEventListener('DOMContentLoaded', function () {
  var m = document.querySelector('meta[name=viewport]');
  if (m) m.content = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover, interactive-widget=resizes-content';
  document.documentElement.style.touchAction = 'pan-x pan-y';
});
['gesturestart', 'gesturechange'].forEach(function (e) { document.addEventListener(e, function (ev) { ev.preventDefault(); }, { passive: false }); });`;

let askedTest = false; // (the admin test: once per start of the app)
let askedBoost = false; // (the boost pop-up: asked once per start of the app)
export default function WebHost({ legacy = false, browser = false }) {
  const s = useS();
  const web = useRef(null);
  const insets = useSafeAreaInsets();
  const callSince = useRef(0);
  const [failed, setFailed] = useState(false);
  // (a call shows the web app only for video: components/CallScreen.js draws the rest natively)
  const videoCall = s.callShown && !s.call?.native && !!(s.call?.video || s.call?.remoteVideo);
  const show = legacy ? 'all' : s.booted && !s.token ? 'login' : videoCall ? 'call' : s.page ? 'page' : null;
  const W = Dimensions.get('window').width;
  // (UnReads is its own app: full screen, with its own way back; no bar of the app's on top)
  const fullPage = s.page?.to === 'unreads';

  // a web screen slides in from the right, and out again (it stays drawn until it is out)
  const x = useState(() => new Animated.Value(0))[0];
  const [leaving, setLeaving] = useState(false);
  const wasPage = useRef(false);
  useEffect(() => {
    const on = show === 'page';
    if (on === wasPage.current) return;
    wasPage.current = on;
    if (on) {
      x.setValue(W);
      Animated.spring(x, { toValue: 0, useNativeDriver: true, damping: 30, stiffness: 300, mass: 0.9 }).start();
    } else if (show === null) {
      setLeaving(true); // eslint-disable-line react-hooks/set-state-in-effect -- (kept on screen while it slides out)
      Animated.timing(x, { toValue: W, duration: 230, useNativeDriver: true }).start(() => { setLeaving(false); x.setValue(0); });
    }
  }, [show]);  
  // the swipe back from the left edge, as on the native screens
  const [edge] = useState(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderMove: (_, g) => x.setValue(Math.max(0, g.dx)),
    onPanResponderRelease: (_, g) => {
      if (g.dx > W * 0.33 || g.vx > 0.6) { haptic.light(); closePage(); }
      else Animated.spring(x, { toValue: 0, useNativeDriver: true, damping: 30, stiffness: 300 }).start();
    },
  }));
  const paging = show === 'page' || leaving;
  // Nothing of the web layer showing (the native screens are in front): on Android it goes right off the screen, so
  // the phone doesn't draw a full-screen invisible web page under every frame of the native app (that made the whole
  // app slow on Android). The web app is told it's idle too: it stops its animations and its painting (public/js/
  // mobileapp.js 'idle'). Its connection, calls and everything else keep running.
  const idle = !legacy && !show && !leaving;
  useEffect(() => { sendWeb({ type: 'idle', on: idle }); }, [idle]);

  /** Android 14+: a call can only take over the lock screen (ring like a phone call) with this permission, which
   * the phone often keeps off for apps from outside the Play Store. Asked once, with a way to Settings. */
  function askFullScreen() {
    if (Platform.OS !== 'android' || UntidlCall.canRingFullScreen?.() !== false) return;
    try { if (SecureStore.getItem('untidl.askedFullScreen')) return; SecureStore.setItem('untidl.askedFullScreen', '1'); } catch { return; }
    setTimeout(() => Alert.alert(t('Ring like a phone call'), t('Allow ReTidl to show calls on the full screen, so calls ring on your lock screen like a normal phone call instead of a small notification.'), [
      { text: t('Not now'), style: 'cancel' },
      { text: t('Open Settings'), onPress: () => UntidlCall.openFullScreenSettings?.() },
    ]), 1500);
  }
  /** an admin who hasn't passed the admin test (server/admintest.js): it opens once each time the app starts, as the
   * web app's screen over the native ones (in the web looks the web app shows it itself) */
  function askAdminTest() {
    if (legacy || askedTest || !S.me?.adminTestPending) return;
    askedTest = true;
    setTimeout(() => { if (!S.page && S.me?.adminTestPending) openPage('admintest'); }, 2500);
  }
  /** the full-screen boost pop-up, now and then (the server decides: at most every 3 days); not on iPhone, where
   * nothing can be sold outside Apple's in-app purchase */
  function askBoost() {
    if (legacy || askedBoost || Platform.OS === 'ios' || S.me?.adminTestPending) return;
    askedBoost = true;
    setTimeout(async () => {
      if (S.page || S.callShown) return;
      const r = await req('clips:boost:promo');
      if (r?.clip && !S.page && !S.callShown) openPage('boost-promo', r.clip.id);
    }, 15000);
  }
  /** once the app is logged in and its screens are there (a notification tapped while it was closed) */
  function whenReady(fn) {
    const go = () => (S.ready ? setTimeout(fn, 300) : setTimeout(go, 400));
    go();
  }
  function onLaunch(a) {
    if (a.type === 'accept') {
      // (the app's own calls: joined as soon as the app is connected; the web layer's waits by itself)
      if (nativeCalls()) whenReady(() => startCall(a.channelId, !!a.video));
      else sendWeb({ type: 'accept', channelId: a.channelId, video: !!a.video });
      showCall();
      // iPhone: a call accepted on the lock screen (CallKit) while the app is in the background. The phone gives the
      // call's microphone only once the app is open, so it says so (the web app opens the mic as soon as it is)
      if (!nativeCalls() && Platform.OS === 'ios' && AppState.currentState !== 'active') {
        setTimeout(() => {
          if (AppState.currentState === 'active' || !S.call?.noMic) return;
          Notifications.scheduleNotificationAsync({ content: { title: 'ReTidl', body: t('Open ReTidl to turn on your microphone'), sound: null, data: { kind: 'mic' } }, trigger: null }).catch(() => {});
        }, 5000);
      }
      return;
    }
    const go = () => (S.ready ? openChat(a.channelId) : setTimeout(go, 400));
    go();
  }
  useEffect(() => {
    setWebRef(web.current);
    startCalls();
    // the phone's push token, for this session (the server keeps it with the session)
    let token = null;
    const register = () => token && req('push:register', { token, platform: Platform.OS, lang: LANG });
    pushToken().then((x) => { token = x; register(); });
    // iPhone: calls ring as real phone calls (CallKit), woken by a VoIP push sent to this token (modules/untidl-call/ios)
    let voip = Platform.OS === 'ios' ? UntidlCall.voipToken?.() || null : null;
    const registerVoip = () => voip && req('push:voip', { token: voip });
    const voipSub = Platform.OS === 'ios' ? UntidlCall.addListener('onVoipToken', (e) => { voip = e?.token || null; registerVoip(); }) : null;
    // a bot opened a channel for me (a ticket): straight into it, once the app has it
    const offOpen = onEvent('openChannel', (cid) => {
      const go = (n = 0) => { if (S.channels[cid]) { closePage(); openChat(cid); } else if (n < 20) setTimeout(() => go(n + 1), 150); };
      setTimeout(go, 50);
    });
    const offReady = onEvent('ready', () => {
      register();
      registerVoip();
      req('push:active', { active: AppState.currentState === 'active' });
      askFullScreen();
      askAdminTest();
      askBoost();
    });
    // opened from a call screen's "Accept" (Android) or a notification
    const launch = UntidlCall.takeLaunchAction();
    if (launch) onLaunch(launch);
    const last = Notifications.getLastNotificationResponse?.();
    const lastData = last && pushData(last.notification?.request?.content?.data);
    if (lastData?.channelId) setTimeout(() => onLaunch({ type: lastData.type === 'call' ? 'accept' : 'open', channelId: lastData.channelId }), 800);
    else if (lastData?.type === 'notif') whenReady(() => openNotif(lastData)); // (a like, a follow, a live…: where it happened)

    const subs = [
      UntidlCall.addListener('onAction', (a) => (a.type === 'accept' || a.type === 'open' ? onLaunch(a) : a.type === 'decline' ? sendWeb({ type: 'ringDecline' }) : callAction(a.type))),
      Notifications.addNotificationResponseReceivedListener((r) => {
        const d = pushData(r.notification?.request?.content?.data);
        if (d?.channelId) onLaunch({ type: d.type === 'call' ? 'accept' : 'open', channelId: d.channelId });
        else if (d?.type === 'notif') whenReady(() => openNotif(d));
      }),
      // a call push while the app is open: the web app rings itself; the native screen only for the background
      Notifications.addNotificationReceivedListener((n) => {
        if (AppState.currentState !== 'active') handleCallPush(pushData(n.request?.content?.data));
      }),
      AppState.addEventListener('change', (st) => {
        const active = st === 'active';
        sendWeb({ type: 'active', value: active });
        req('push:active', { active });
        if (active) UntidlCall.cancelIncomingCall(null); // (the app's own call screen takes over)
      }),
      BackHandler.addEventListener('hardwareBackPress', () => {
        if (S.callShown || S.page || legacy) { sendWeb({ type: 'back' }); return true; }
        return false; // (the native screens go back themselves)
      }),
    ];
    return () => { offReady(); offOpen(); voipSub?.remove(); subs.forEach((x) => x.remove()); };
  }, []);



  /* eslint-disable react-hooks/immutability, react-hooks/purity -- (S is the app's shared store: the web app's messages change it, as everywhere; this runs on a message, not while drawing) */
  function onMessage(e) {
    let m;
    try { m = JSON.parse(e.nativeEvent.data); } catch { return; }
    if (m.type === 'loaded') {
      setWebReady(true);
      sendWeb({ type: 'active', value: AppState.currentState === 'active' });
      if (!S.token || legacy) setTimeout(hideSplash, 150);
    } else if (m.type === 'session') {
      UntidlCall.setSession(m.token || null, m.origin || SERVER);
      if (m.token) setToken(m.token);
    } else if (m.type === 'vrec') {
      emitVrec(m);
    } else if (m.type === 'prefs') {
      keepPrefs(m, legacy);
    } else if (m.type === 'useNative') {
      setUiMode('native');
    } else if (m.type === 'uiMode') {
      setUiMode(m.mode);
    } else if (m.type === 'close') {
      closePage(false); // (the web screen closed itself)
    } else if (m.type === 'dalga') {
      // (not enough Dalga for something in a web screen: the native Dalga screen)
      closePage();
      setTimeout(() => router.push('/dalga'), 250);
    } else if (m.type === 'loggedOut') {
      if (S.token) logout();
    } else if (m.type === 'show') {
      // the web app wants to be seen: a call rings or started (or it is over)
      S.ring = m.ring || null;
      if (nativeCalls()) {
        // (the app makes the calls itself: from the web layer only that something rings)
        if (m.on) S.callShown = true;
        else if (!S.call && !S.outgoing) S.callShown = false;
      } else {
        S.callShown = !!m.on;
        if (!m.on) S.outgoing = null;
      }
      changed();
    } else if (m.type === 'open') {
      S.callShown = false;
      changed();
      closePage();
      openChat(m.channelId);
    } else if (m.type === 'sounding') {
      S.sounding = { ...S.sounding, [m.uid]: m.until };
      changed();
      setTimeout(changed, Math.max(0, m.until - Date.now()) + 50);
    } else if (m.type === 'call') {
      if (nativeCalls()) return; // (the app's own call says how it goes: lib/call.js)
      const L = LABELS[LANG];
      S.call = m.active ? { channelId: m.channelId, title: m.title, muted: !!m.muted, deafened: !!m.deafened, screen: !!m.screen, since: m.since, video: !!m.video, remoteVideo: !!m.remoteVideo, waiting: !!m.waiting, room: !!m.room, server: m.server || '', people: m.people || null, noMic: !!m.noMic } : null;
      if (m.active) S.outgoing = null;
      changed();
      if (m.active) {
        if (!callSince.current) callSince.current = Date.now();
        UntidlCall.startOngoingCall({ title: m.title || 'ReTidl', text: L.inCall, muted: !!m.muted, since: callSince.current, hangupLabel: L.hangupLabel, muteLabel: L.muteLabel, unmuteLabel: L.unmuteLabel });
      } else {
        callSince.current = 0;
        UntidlCall.stopOngoingCall();
      }
    } else if (m.type === 'backUnhandled') {
      if (S.page && !S.callShown) closePage();
      else if (S.callShown && !legacy) { S.callShown = false; changed(); } else UntidlCall.moveToBack();
    } else if (m.type === 'bubble' && !nativeCalls()) {
      // someone in my voice channel said something (the web app has the voice connection): over their tile
      S.bubbles[m.userId] = { text: m.text, at: Date.now() };
      changed();
      setTimeout(changed, 6200);
    } else if (m.type === 'openUrl') {
      // a page the web app opens in a new window (Discord for moving a server, a payment…): the phone's browser
      if (/^https?:/.test(m.url || '')) openOutside(m.url);
    } else if (m.type === 'clips') {
      // a clip tapped in a web screen: it plays in the app's own full-screen player (with the others of that list)
      const list = Array.isArray(m.clips) ? m.clips : null;
      const at = list ? Math.max(0, list.findIndex((c) => c.id === m.id)) : 0;
      if (list) playClips(list, at);
      else router.push({ pathname: '/clipview', params: { id: m.id } });
    } else if (m.type === 'askMedia') {
      // (the web layer wants the camera and microphone: a live)
      import('../lib/media').then(({ askMedia }) => askMedia()).then((ok) => sendWeb({ type: 'mediaPerm', ok }));
    } else if (m.type === 'notice') {
      // (something the web app says that has to be seen: e.g. a talk-only voice channel's rules)
      Alert.alert('ReTidl', String(m.text || '').slice(0, 300));
    } else if (m.type === 'haptic') {
      (haptic[m.kind] || haptic.light)();
    } else if (__DEV__ && m.type === 'debugPush') {
      handleCallPush(m.data);
    }
  }
  /* eslint-enable react-hooks/immutability, react-hooks/purity */

  // (a frame inside the page stays in it: the security check on the login page is Cloudflare's, in a frame)
  const isOurs = (u, frame) => frame === false || (u.startsWith(SERVER) && !u.startsWith(`${SERVER}/human?`) && u !== `${SERVER}/appcode`) || u.startsWith('https://challenges.cloudflare.com/') || u.startsWith('about:') || u.startsWith('data:') || u.startsWith('blob:');
  const openOutside = (u) => Linking.openURL(u).catch(() => {});

  return (
    <Animated.View pointerEvents={show ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, { opacity: show || leaving ? 1 : 0, backgroundColor: C.bg }, paging && { transform: [{ translateX: x }], shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 16 }, idle && !IOS && { left: Dimensions.get('window').width * 3, right: -Dimensions.get('window').width * 3 }]}>
      {paging && !fullPage ? (
        <View style={[st.bar, { paddingTop: insets.top, height: insets.top + 46 }]}>
          <Pressable onPress={() => { haptic.light(); closePage(); }} hitSlop={12} style={({ pressed }) => [st.back, pressed && { opacity: 0.5 }]}>
            <Icon name="arrow-back-ios-new" size={24} color={C.strong} />
          </Pressable>
          <Text style={st.barTitle} numberOfLines={1}>{s.page ? t(TITLES[s.page.to] || '') : ''}</Text>
          <View style={{ width: 44 }} />
        </View>
      ) : null}
      {failed ? (
        <View style={st.offline}>
          <Text style={st.offlineText}>{t("Can't reach ReTidl")}</Text>
          <Pressable style={st.retry} onPress={() => { setFailed(false); web.current?.reload(); }}><Text style={st.retryText}>{t('Try again')}</Text></Pressable>
        </View>
      ) : null}
      {/* (iPhone: the page draws under the notch itself, except as a phone's browser shows it) */}
      <View style={{ flex: 1, paddingTop: (paging && !fullPage) || (IOS && !browser) ? 0 : insets.top, paddingBottom: IOS && !browser ? 0 : browser ? Math.max(insets.bottom, 34) : insets.bottom }}>
        <WebView
          ref={(r) => { web.current = r; setWebRef(r); }}
          style={{ flex: 1, backgroundColor: C.bg, display: failed ? 'none' : 'flex' }}
          source={{ uri: SERVER + '/app' }}
          injectedJavaScriptBeforeContentLoaded={`${NO_ZOOM} window.accordMobile = { platform: ${JSON.stringify(Platform.OS)}, store: ${JSON.stringify(STORE)}, version: ${JSON.stringify(VERSION)}, haptics: true, uiModes: true, ${legacy ? `canNative: true, browser: ${browser}` : "shell: 'native'"} }; true;`}
          onMessage={onMessage}
          onLoadStart={() => setWebReady(false)}
          onError={() => { setFailed(true); hideSplash(); }}
          onRenderProcessGone={() => web.current?.reload()}
          onContentProcessDidTerminate={() => web.current?.reload()}
          onShouldStartLoadWithRequest={(r) => { if (isOurs(r.url, r.isTopFrame)) return true; openOutside(r.url); return false; }}
          setSupportMultipleWindows
          onOpenWindow={(e) => openOutside(e.nativeEvent.targetUrl)}
          javaScriptEnabled
          domStorageEnabled
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          mediaCapturePermissionGrantType="grant"
          allowFileAccess={false}
          mixedContentMode="never"
          pullToRefreshEnabled={false}
          overScrollMode="never"
          textZoom={100}
          setBuiltInZoomControls={false}
          bounces={false}
          allowsLinkPreview={false}
          hideKeyboardAccessoryView
          automaticallyAdjustContentInsets={false}
          contentInsetAdjustmentBehavior="never"
          keyboardDisplayRequiresUserAction={false}
          webviewDebuggingEnabled={__DEV__}
          applicationNameForUserAgent="ReTidlApp"
        />
      </View>
      {show === 'call' ? (
        <Pressable onPress={() => { haptic.light(); S.callShown = false; changed(); }} hitSlop={12} style={[st.minimize, { top: insets.top + 6 }]}>
          <Icon name="keyboard-arrow-down" size={30} color="#fff" />
        </Pressable>
      ) : null}
      {paging ? <View {...edge.panHandlers} style={[st.edge, { top: insets.top + 46 }]} /> : null}
      {/* (Full web: the way to the other looks is in the page's own left rail, under the heart: public/js/app.js 'applook') */}
    </Animated.View>
  );
}

const st = StyleSheet.create({
  offline: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 16, zIndex: 2 },
  offlineText: { color: C.text, fontSize: 17, fontWeight: '600' },
  retry: { backgroundColor: C.brand, paddingHorizontal: 22, paddingVertical: 11, borderRadius: 10 },
  retryText: { color: C.onBrand, fontSize: 15, fontWeight: '700' },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, backgroundColor: C.bg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  barTitle: { flex: 1, textAlign: 'center', color: C.strong, fontSize: 17, fontWeight: '600' },
  edge: { position: 'absolute', left: 0, bottom: 0, width: 22 },
  look: { position: 'absolute', left: 12, flexDirection: 'row', alignItems: 'center', gap: 5, height: 26, paddingHorizontal: 10, borderRadius: 13, backgroundColor: 'rgba(255,255,255,0.12)' },
  lookText: { color: C.strong, fontSize: 12, fontWeight: '600' },
  minimize: { position: 'absolute', left: 12, width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
});
