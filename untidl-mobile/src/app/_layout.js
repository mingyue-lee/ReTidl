// The app: native screens (Expo Router) over the web app that logs in and makes calls (components/WebHost.js).
// With another App look chosen (S.uiMode 'web' or 'browser'), the whole app is the web page instead.
import { useEffect, useRef } from 'react';
import { AppState, Platform, Pressable, View } from 'react-native';
import { Alert } from '../lib/alert';
import { Text } from '../components/Txt';
import { Stack, ThemeProvider, DarkTheme, DefaultTheme, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from '../lib/keyboard';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import { checkForUpdate } from '../lib/updates';
import { C } from '../lib/config';
import { S, boot, changed, showCall, useS, onEvent } from '../lib/data';
import { report } from '../lib/errors';
import '../lib/gate';
import { openPage } from '../lib/nav';
import WebHost, { hideSplash, splashShowing } from '../components/WebHost';
import { PortalHost } from '../components/Portal';
import { DialogHost } from '../components/Dialog';
import CallScreen from '../components/CallScreen';
import { ScreenPicker } from '../lib/screenshare';
import BotForm from '../components/BotForm';
import NotifBanner from '../components/NotifBanner';
import LookPicker from '../components/LookPicker';
import ForceUpdate from '../components/ForceUpdate';
import FtMatch from '../components/FtMatch';
import FtPromo from '../components/FtPromo';
import WrapPromo from '../components/WrapPromo';
import AgeLock from '../components/AgeLock';
import { haptic, Icon } from '../components/ui';
import { t } from '../lib/i18n';

// the logo stays until there is something to show, then fades away
SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions?.({ fade: true, duration: 250 });
setTimeout(hideSplash, 10000);

/** what went wrong, and a way on (instead of the app closing); the error is in the server log too */
function Oops({ message, onRetry }) {
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 14 }}>
      <Icon name="error-outline" size={48} color={C.yellow} />
      <Text style={{ color: C.strong, fontSize: 19, fontWeight: '800', textAlign: 'center' }}>{t('Something went wrong')}</Text>
      <Text style={{ color: C.muted, fontSize: 13.5, textAlign: 'center' }} selectable>{message}</Text>
      <Pressable onPress={onRetry} style={{ backgroundColor: C.brand, paddingHorizontal: 26, height: 44, borderRadius: 12, justifyContent: 'center' }}>
        <Text style={{ color: C.onBrand, fontWeight: '700', fontSize: 15.5 }}>{t('Continue')}</Text>
      </Pressable>
    </View>
  );
}

/** an error while a screen was being drawn (Expo Router shows this instead of the screen) */
export function ErrorBoundary({ error, retry }) {
  useEffect(() => { report(error, 'render'); }, [error]);
  return <Oops message={String(error?.message || error)} onRetry={retry} />;
}

// (a light theme from Settings: the status bar's clock and icons in black)
const LIGHT_BG = C.scheme === 'light';
const BASE = LIGHT_BG ? DefaultTheme : DarkTheme;
const theme = { ...BASE, colors: { ...BASE.colors, background: C.bg, card: C.bg, text: C.strong, border: C.line, primary: C.brand } };

/** while a call goes on with the web app minimized: a green bar at the top leads back to it */
function CallBar() {
  const s = useS();
  const insets = useSafeAreaInsets();
  if (!s.call || s.callShown) return null;
  return (
    // (a full-width row that centres the pill: an absolute view's own alignSelf doesn't centre it any more)
    <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 4, left: 0, right: 0, alignItems: 'center' }}>
      <Pressable onPress={() => { haptic.light(); showCall(); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 32, maxWidth: '86%', borderRadius: 16, backgroundColor: C.green }}>
        <Icon name="call" size={16} color="#fff" />
        <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13.5, flexShrink: 1 }} numberOfLines={1}>{s.call.title ? `${s.call.title} · ` : ''}{t('Back to the call')}</Text>
      </Pressable>
    </View>
  );
}

// A message from the ReTidl team (a warning, a mute, live access taken away): the web app's pop-up (public/js/notices.js),
// one after the other, each once while the app is open. A screen that is open goes first.
function Notices() {
  const s = useS();
  const shown = useRef(new Set());
  // eslint-disable-next-line react-hooks/refs -- (a set of what was opened, not something drawn)
  const n = (s.me?.notices || []).find((x) => !x.ack && !shown.current.has(x.id));
  const busy = !!s.page;
  useEffect(() => {
    if (!n || busy) return;
    const tm = setTimeout(() => { shown.current.add(n.id); openPage('notices'); }, 1200);
    return () => clearTimeout(tm);
  }, [n, busy]);
  return null;
}

const IOS_MODAL = Platform.OS === 'ios' ? 'modal' : 'card';
export default function Root() {
  const s = useS();
  // (built into the app by the expo-font plugin; this loads them for the web preview)
  useFonts({
    'Inter-400': require('../../assets/fonts/Inter-400.ttf'), 'Inter-500': require('../../assets/fonts/Inter-500.ttf'),
    'Inter-600': require('../../assets/fonts/Inter-600.ttf'), 'Inter-700': require('../../assets/fonts/Inter-700.ttf'),
    'Inter-800': require('../../assets/fonts/Inter-800.ttf'),
  });
  useEffect(() => {
    // (what the app had last time: drawn at once, the logo goes; the server's fresh data follows a moment later)
    boot().then(() => { if (S.warm) setTimeout(hideSplash, 80); });
    // a newer version of these screens (EAS Update): fetched in the background. Ready while the logo still shows: the
    // app restarts into it now; later than that, it is used the next time the app opens (no waiting at the start)
    // (later than that: it asks to restart, lib/updates.js; and again each time the app comes back to the front)
    checkForUpdate({ quiet: true, onSplash: splashShowing });
    const back = AppState.addEventListener('change', (st) => { if (st === 'active') checkForUpdate({ quiet: true }); });
    const off = onEvent('ready', () => setTimeout(hideSplash, 150));
    return () => { off(); back.remove(); };
  }, []);
  // (Google Play purchases left unfinished last time get their Dalga: lib/billing.js)
  useEffect(() => onEvent('ready', () => setTimeout(() => import('../lib/billing').then((b) => b.connect()).catch(() => {}), 4000)), []);
  // the admin test (app/admintest.js): at login for an admin who hasn't passed it, and the moment it becomes theirs
  // to take (the founder let them try again, the test was turned on)
  useEffect(() => {
    let shown = false;
    const open = () => setTimeout(() => { if (S.me?.adminTestPending) { shown = true; router.push('/admintest'); } }, 1500);
    const a = onEvent('ready', () => { if (!shown) open(); });
    const b = onEvent('adminTest', open);
    return () => { a(); b(); };
  }, []);
  // lives: a reward, and the day they open (server/lives.js)
  useEffect(() => {
    const a = onEvent('live:reward', (d) => Alert.alert('🎁', d.k === 'first' ? t('Your first live! You got {n} Dalga.', { n: d.n }) : t('100 people watched you at once! You got {n} Dalga.', { n: d.n })));
    const b = onEvent('lives:open', (d) => { if (d?.open) Alert.alert('🔴 ' + t('LIVE is here!'), t('Go live and get wave gifts from everyone watching.')); });
    return () => { a(); b(); };
  }, []);
  if (!s.booted) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  if (s.crash) return <Oops message={s.crash} onRetry={() => { S.crash = null; changed(); }} />;
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: C.bg }}>
      <SafeAreaProvider>
        <KeyboardProvider>
        <ThemeProvider value={theme}>
          <StatusBar style={LIGHT_BG ? 'dark' : 'light'} />
          {s.uiMode !== 'native' ? <WebHost key={s.uiMode} legacy browser={s.uiMode === 'browser'} /> : s.me?.underage || s.me?.ageGate === 'scan' || s.me?.ageGate === 'fix' ? (
            // (marked as under 13, or the age check for a date of birth under 13 / over 20: only that screen; the web layer stays behind it)
            <>
              <AgeLock />
              {Platform.OS === 'web' ? null : <WebHost key="native" />}
            </>
          ) : (
            <>
              <View style={{ flex: 1 }}>
                {/* (every screen has the app's pop-up in it: one shown over everything draws it on top: lib/alert.js) */}
                <Stack screenLayout={({ children }) => <View style={{ flex: 1 }}>{children}<DialogHost /></View>} screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg }, fullScreenGestureEnabled: true, animation: Platform.OS === 'android' ? 'slide_from_right' : 'default' }}>
                  <Stack.Screen name="(tabs)" />
                  {/* (a chat swipes back from the edge only: swiping a message answers it) */}
                  <Stack.Screen name="chat/[id]" options={{ fullScreenGestureEnabled: false }} />
                  <Stack.Screen name="page" />
                  <Stack.Screen name="user/[id]" />
                  {/* (full screen, slides in from the right; swiping right anywhere goes back, as in TikTok) */}
                  <Stack.Screen name="clipview" options={{ animation: 'slide_from_right', gestureEnabled: true, fullScreenGestureEnabled: true, animationDuration: 280, contentStyle: { backgroundColor: '#000' } }} />
                  {/* (Clips is its own app: it fades in over everything, and leaves by its Chats tab) */}
                  <Stack.Screen name="capp" options={{ animation: 'fade', gestureEnabled: false, contentStyle: { backgroundColor: '#000' } }} />
                  {/* (UnReads, native: its own app over everything, as Sosyal) */}
                  <Stack.Screen name="ureads" options={{ animation: 'fade', gestureEnabled: false }} />
                  <Stack.Screen name="urthread" options={{ animation: 'slide_from_right' }} />
                  <Stack.Screen name="uruser" options={{ animation: 'slide_from_right' }} />
                  <Stack.Screen name="urpeople" options={{ presentation: 'formSheet', sheetAllowedDetents: [0.7, 1], sheetGrabberVisible: true, sheetCornerRadius: 22 }} />
                  <Stack.Screen name="urcompose" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
                  <Stack.Screen name="urjoin" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
                  <Stack.Screen name="scan" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', headerShown: false }} />
                  <Stack.Screen name="linkdevice" options={{ presentation: 'modal', headerShown: false }} />
                  <Stack.Screen name="menu" />
                  <Stack.Screen name="admintest" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', gestureEnabled: false }} />
                  <Stack.Screen name="notifs" />
                  <Stack.Screen name="story" options={{ presentation: 'transparentModal', animation: 'fade_from_bottom', contentStyle: { backgroundColor: 'transparent' }, gestureEnabled: false }} />
                  <Stack.Screen name="storypost" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', contentStyle: { backgroundColor: '#000' } }} />
                  <Stack.Screen name="upload" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', contentStyle: { backgroundColor: '#000' } }} />
                  <Stack.Screen name="media" options={{ presentation: 'transparentModal', animation: 'none', contentStyle: { backgroundColor: 'transparent' }, gestureEnabled: false }} />
                  <Stack.Screen name="banfire" options={{ presentation: 'transparentModal', animation: 'none', contentStyle: { backgroundColor: 'transparent' }, gestureEnabled: false }} />
                  <Stack.Screen name="clipsticker" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', contentStyle: { backgroundColor: C.bg } }} />
                  <Stack.Screen name="sticker" options={{ presentation: 'formSheet', sheetAllowedDetents: [0.7, 1], sheetGrabberVisible: true, sheetCornerRadius: 22, contentStyle: { backgroundColor: C.bg2 } }} />
                  <Stack.Screen name="reposters" options={{ presentation: 'formSheet', sheetAllowedDetents: [0.6, 1], sheetGrabberVisible: true, sheetCornerRadius: 22, contentStyle: { backgroundColor: C.bg2 } }} />
                  {/* (poll: a full screen, not a form sheet: with set heights the sheet drew it empty) */}
                  <Stack.Screen name="poll" options={{ presentation: IOS_MODAL, contentStyle: { backgroundColor: C.bg2 } }} />
                  {/* (comments draw their own sheet over the clip: a system sheet's keyboard handling left the box under the keyboard) */}
                  <Stack.Screen name="comments" options={{ presentation: 'transparentModal', animation: 'none', contentStyle: { backgroundColor: 'transparent' }, gestureEnabled: false }} />
                </Stack>
                <CallBar />
              </View>
              {Platform.OS === 'web' ? null : <WebHost key="native" />}
              <CallScreen />
              <ScreenPicker />
              <Notices />
              <BotForm />
              <NotifBanner />
              <ForceUpdate />
              <FtMatch />
              <WrapPromo />
              <FtPromo />
            </>
          )}
          <PortalHost />
          <DialogHost base />
          <LookPicker />
        </ThemeProvider>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
