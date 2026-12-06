// ReTidl for phones: the web app (untidl.com/app, which has a phone layout) in a WebView, plus what a
// website can't do on its own: push notifications, a real incoming-call screen, and keeping calls going
// in the background. The page and the app talk through public/js/mobileapp.js on the web side.
import { useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Linking, Platform, StyleSheet, View, Text, Pressable } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import * as SplashScreen from 'expo-splash-screen';
import * as Haptics from 'expo-haptics';
import Constants from 'expo-constants';
import UntidlCall from './modules/untidl-call/src/UntidlCallModule';

const SERVER = (Constants.expoConfig?.extra?.serverUrl || 'https://untidl.com').replace(/\/$/, '');
const BG = '#0c0a14';
const PUSH_TASK = 'untidl-push';
const IOS = Platform.OS === 'ios';

// The logo stays on screen until ReTidl has drawn itself (no blank page while it loads), then fades away.
SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions?.({ fade: true, duration: 250 });
let splashUp = true;
const hideSplash = () => { if (splashUp) { splashUp = false; SplashScreen.hideAsync().catch(() => {}); } };
setTimeout(hideSplash, 10000); // (never longer than this, even if the page is slow)

// the page asks for a tap felt in the hand (public/js/util.js haptic())
const HAPTIC = {
  light: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
  medium: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium),
  heavy: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy),
  select: () => Haptics.selectionAsync(),
  success: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
  warning: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning),
  error: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error),
};

// ---------------------------------------------------------------- push in the background / app closed
// Calls arrive as data-only pushes ({ type: 'call' | 'call-end', ... }); this runs even when the app is closed.
function pushData(payload) {
  // the shape differs between platforms and Expo versions: find our fields wherever they are
  const tryParse = (x) => { if (typeof x !== 'string') return x; try { return JSON.parse(x); } catch { return null; } };
  for (const c of [payload, payload?.data, tryParse(payload?.data?.body), tryParse(payload?.data?.data), tryParse(payload?.body), payload?.notification?.request?.content?.data, payload?.request?.content?.data]) {
    const d = tryParse(c);
    if (d && typeof d === 'object' && typeof d.type === 'string') return d;
  }
  return null;
}
function handleCallPush(d) {
  if (!d) return false;
  if (d.type === 'call') {
    const text = (() => { try { return JSON.parse(d.text); } catch { return {}; } })();
    const avatar = d.avatar ? new URL(d.avatar, SERVER).href : null;
    UntidlCall.showIncomingCall(d.channelId, d.name || 'ReTidl', avatar, text.incoming || 'Incoming voice call', text.accept || 'Accept', text.decline || 'Decline');
    return true;
  }
  if (d.type === 'call-end') {
    UntidlCall.cancelIncomingCall(d.channelId || null);
    return true;
  }
  return false;
}
TaskManager.defineTask(PUSH_TASK, ({ data, error }) => {
  if (!error) handleCallPush(pushData(data));
  return Notifications.BackgroundNotificationTaskResult?.NoData;
});
Notifications.registerTaskAsync(PUSH_TASK).catch(() => {});

// in front: the web app shows its own call screen and messages, so nothing pops up from here
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldPlaySound: false, shouldSetBadge: false, shouldShowBanner: false, shouldShowList: true }),
});

async function setupNotifications() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('messages', {
      name: 'Messages',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 200, 120, 200],
      lightColor: '#8b5cf6',
    });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return null;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId;
  // Google's push service can be unreachable for a moment (bad connection, just booted): keep trying
  for (const waitMs of [0, 5000, 15000, 30000, 60000, 120000]) {
    if (waitMs) await new Promise((r) => setTimeout(r, waitMs));
    try {
      return (await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)).data;
    } catch (e) {
      console.warn('[push] no token:', e?.message);
    }
  }
  return null;
}

// ---------------------------------------------------------------- the app
const LABELS = {
  en: { inCall: 'In a call', hangupLabel: 'Hang up', muteLabel: 'Mute', unmuteLabel: 'Unmute', offline: "Can't reach ReTidl", retry: 'Try again' },
  tr: { inCall: 'Aramada', hangupLabel: 'Kapat', muteLabel: 'Sesi kapat', unmuteLabel: 'Sesi aç', offline: "ReTidl'a ulaşılamıyor", retry: 'Tekrar dene' },
};

export default function App() {
  const web = useRef(null);
  const ready = useRef(false); // the page loaded and can take events
  const queue = useRef([]);
  const lang = useRef(/^tr/i.test(Intl.DateTimeFormat().resolvedOptions().locale) ? 'tr' : 'en');
  const callSince = useRef(0);
  const [failed, setFailed] = useState(false);

  const send = (detail) => {
    if (!ready.current) return void queue.current.push(detail);
    const js = `window.dispatchEvent(new CustomEvent('accord:mobile', { detail: ${JSON.stringify(detail)} })); true;`;
    // the native way also works while the app is in the background (notification buttons during a call)
    if (!UntidlCall.evalJs?.(js)) web.current?.injectJavaScript(js);
  };
  const flush = () => { const q = queue.current; queue.current = []; q.forEach(send); };

  useEffect(() => {
    // push token for this phone
    setupNotifications().then((token) => token && send({ type: 'pushToken', token }));
    // opened from a call screen's "Accept" or a message notification
    const launch = UntidlCall.takeLaunchAction();
    if (launch) send(launch);
    const last = Notifications.getLastNotificationResponse?.();
    const lastData = last && pushData(last.notification?.request?.content?.data);
    if (lastData?.channelId && lastData.type === 'message') send({ type: 'open', channelId: lastData.channelId });

    const subs = [
      UntidlCall.addListener('onAction', (a) => send(a)),
      // (on iPhone a call is a normal notification: tapping it opens the call's chat, which is still ringing)
      Notifications.addNotificationResponseReceivedListener((r) => {
        const d = pushData(r.notification?.request?.content?.data);
        if (d?.channelId) send({ type: 'open', channelId: d.channelId });
      }),
      // a call push while the app is open: the web app rings itself; just keep the native screen for when we're in the background
      Notifications.addNotificationReceivedListener((n) => {
        if (AppState.currentState !== 'active') handleCallPush(pushData(n.request?.content?.data));
      }),
      AppState.addEventListener('change', (s) => {
        send({ type: 'active', value: s === 'active' });
        if (s === 'active') UntidlCall.cancelIncomingCall(null); // the app's own call screen takes over
      }),
      BackHandler.addEventListener('hardwareBackPress', () => { send({ type: 'back' }); return true; }),
    ];
    return () => subs.forEach((s) => s.remove());
  }, []);

  function onMessage(e) {
    let m;
    try { m = JSON.parse(e.nativeEvent.data); } catch { return; }
    if (m.type === 'haptic') {
      (HAPTIC[m.kind] || HAPTIC.light)().catch(() => {});
    } else if (m.type === 'loaded') {
      // (a moment for the first screen to paint before the logo goes)
      setTimeout(hideSplash, 150);
      ready.current = true;
      send({ type: 'active', value: AppState.currentState === 'active' });
      flush();
    } else if (m.type === 'session') {
      if (m.lang) lang.current = m.lang === 'tr' ? 'tr' : 'en';
      UntidlCall.setSession(m.token || null, m.origin || SERVER);
    } else if (m.type === 'call') {
      const L = LABELS[lang.current];
      if (m.active) {
        if (!callSince.current) callSince.current = Date.now();
        UntidlCall.startOngoingCall({ title: m.title || 'ReTidl', text: L.inCall, muted: !!m.muted, since: callSince.current, hangupLabel: L.hangupLabel, muteLabel: L.muteLabel, unmuteLabel: L.unmuteLabel });
      } else {
        callSince.current = 0;
        UntidlCall.stopOngoingCall();
      }
    } else if (m.type === 'backUnhandled') {
      UntidlCall.moveToBack();
    } else if (__DEV__ && m.type === 'debugPush') {
      handleCallPush(m.data); // development builds only: pretend a push arrived (no Firebase needed)
    }
  }

  // links to other sites open in the browser; ReTidl itself stays in the app
  const isOurs = (url) => url.startsWith(SERVER) || url.startsWith('about:') || url.startsWith('data:') || url.startsWith('blob:');
  const openOutside = (url) => Linking.openURL(url).catch(() => {});

  return (
    <SafeAreaProvider>
      <StatusBar style="light" backgroundColor={BG} />
      {/* iPhone: the page fills the whole screen and keeps clear of the clock and home bar itself, like other apps.
          Android: the app keeps it clear of the status and gesture bars. */}
      <SafeAreaView style={styles.root} edges={IOS ? [] : ['top', 'bottom', 'left', 'right']}>
        {failed ? (
          <View style={styles.offline}>
            <Text style={styles.offlineText}>{LABELS[lang.current].offline}</Text>
            <Pressable style={styles.retry} onPress={() => { setFailed(false); web.current?.reload(); }}>
              <Text style={styles.retryText}>{LABELS[lang.current].retry}</Text>
            </Pressable>
          </View>
        ) : null}
        <WebView
          ref={web}
          style={[styles.web, failed && { display: 'none' }]}
          source={{ uri: SERVER + '/app' }}
          injectedJavaScriptBeforeContentLoaded={`window.accordMobile = { platform: ${JSON.stringify(Platform.OS)}, version: ${JSON.stringify(Constants.expoConfig?.version || '')}, haptics: true }; true;`}
          onMessage={onMessage}
          onLoadStart={() => { ready.current = false; }}
          onError={() => { setFailed(true); hideSplash(); }}
          onRenderProcessGone={() => web.current?.reload()}
          onContentProcessDidTerminate={() => web.current?.reload()}
          onShouldStartLoadWithRequest={(r) => {
            if (isOurs(r.url)) return true;
            openOutside(r.url);
            return false;
          }}
          setSupportMultipleWindows
          onOpenWindow={(e) => openOutside(e.nativeEvent.targetUrl)}
          javaScriptEnabled
          domStorageEnabled
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          allowFileAccess={false}
          mixedContentMode="never"
          pullToRefreshEnabled={false}
          overScrollMode="never"
          textZoom={100}
          setBuiltInZoomControls={false}
          // iPhone: no rubber-band scrolling or link previews, the web app handles the screen edges itself,
          // and the microphone/camera ask once (the app's permission) instead of on every call
          bounces={false}
          allowsLinkPreview={false}
          hideKeyboardAccessoryView
          automaticallyAdjustContentInsets={false}
          contentInsetAdjustmentBehavior="never"
          keyboardDisplayRequiresUserAction={false}
          mediaCapturePermissionGrantType="grant"
          webviewDebuggingEnabled={__DEV__}
          applicationNameForUserAgent="ReTidlApp"
          startInLoadingState
          renderLoading={() => <View style={[StyleSheet.absoluteFill, { backgroundColor: BG }]} />}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  web: { flex: 1, backgroundColor: BG },
  offline: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
  offlineText: { color: '#dbdee1', fontSize: 17, fontWeight: '600' },
  retry: { backgroundColor: '#8b5cf6', paddingHorizontal: 22, paddingVertical: 11, borderRadius: 8 },
  retryText: { color: '#111', fontSize: 15, fontWeight: '700' },
});
