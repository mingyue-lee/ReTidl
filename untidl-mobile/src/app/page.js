// A web app screen inside a native one (lib/nav.js openPage). The page opens just that screen
// (public/js/mobileapp.js, shell 'page') and says when it is closed, or when a chat should open natively.
import { useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, IOS, SERVER, VERSION } from '../lib/config';
import { S, setUiMode } from '../lib/data';
import { haptic } from '../components/ui';
import { sendWeb } from '../lib/web';
import { startCall } from '../lib/call';
import * as billing from '../lib/billing';
import { STORE } from '../lib/store';

export default function Page() {
  const { to, arg } = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(true);
  const closed = useRef(false);
  const web = useRef(null);
  const toPage = (detail) => web.current?.injectJavaScript(`window.dispatchEvent(new CustomEvent('accord:mobile', { detail: ${JSON.stringify(detail)} })); true;`);
  const close = () => { if (!closed.current) { closed.current = true; if (router.canGoBack()) router.back(); } };

  function onMessage(e) {
    let m;
    try { m = JSON.parse(e.nativeEvent.data); } catch { return; }
    if (m.type === 'pageReady') setLoading(false);
    else if (m.type === 'close') close();
    // (Settings → Advanced → Older app looks: the web look, until the app is closed)
    else if (m.type === 'uiMode') { close(); setUiMode(m.mode); }
    else if (m.type === 'open' && m.channelId) { closed.current = true; router.replace(`/chat/${m.channelId}`); }
    else if (m.type === 'call' && m.channelId) { startCall(m.channelId); close(); }
    else if (m.type === 'haptic') (haptic[m.kind] || haptic.light)();
    // Google Play (lib/billing.js): the packs' prices, and buying one
    else if (m.type === 'billing:products') billing.products().then((list) => toPage({ type: 'billing:products', products: list })).catch(() => toPage({ type: 'billing:products', products: [] }));
    else if (m.type === 'billing:buy') billing.buy(String(m.sku || ''), (r) => toPage({ type: 'billing:result', ...r }));
  }
  // (a frame inside the page stays in it: the security check on the login page is Cloudflare's, in a frame)
  const isOurs = (u, frame) => frame === false || (u.startsWith(SERVER) && !u.startsWith(`${SERVER}/human?`) && u !== `${SERVER}/appcode`) || u.startsWith('https://challenges.cloudflare.com/') || u.startsWith('about:') || u.startsWith('data:') || u.startsWith('blob:');
  const shell = { platform: Platform.OS, store: STORE, version: VERSION, haptics: true, shell: 'page', uiModes: true, page: to, arg: arg || null, billing: billing.available() };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: IOS ? 0 : insets.top, paddingBottom: IOS ? 0 : insets.bottom }}>
      <WebView
        ref={web}
        style={{ flex: 1, backgroundColor: C.bg }}
        source={{ uri: SERVER + '/app' }}
        injectedJavaScriptBeforeContentLoaded={`window.accordMobile = ${JSON.stringify(shell)}; try { localStorage.setItem('accord.token', JSON.stringify(${JSON.stringify(S.token || '')})); } catch {} true;`}
        onMessage={onMessage}
        onShouldStartLoadWithRequest={(r) => { if (isOurs(r.url, r.isTopFrame)) return true; Linking.openURL(r.url).catch(() => {}); return false; }}
        setSupportMultipleWindows
        onOpenWindow={(e) => Linking.openURL(e.nativeEvent.targetUrl).catch(() => {})}
        javaScriptEnabled
        domStorageEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        mediaCapturePermissionGrantType="grant"
        allowFileAccess={false}
        bounces={false}
        allowsLinkPreview={false}
        hideKeyboardAccessoryView
        automaticallyAdjustContentInsets={false}
        contentInsetAdjustmentBehavior="never"
        keyboardDisplayRequiresUserAction={false}
        textZoom={100}
        overScrollMode="never"
        applicationNameForUserAgent="ReTidlApp"
      />
      {loading ? <View style={[StyleSheet.absoluteFill, { backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }]}><ActivityIndicator color={C.muted} /></View> : null}
    </View>
  );
}
