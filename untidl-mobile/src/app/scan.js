// Scan a QR code, as WhatsApp's: the QR on ReTidl's login page (a computer) logs it in after you confirm
// (app/linkdevice.js), and ReTidl links (invites, clips, reads, gifts, stories) open here in the app.
// The camera is expo-camera's; an app built before it was added doesn't have it, so the web app's scanner is used then.
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Alert } from '../lib/alert';
import { Stack, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../components/Txt';
import { Icon, haptic } from '../components/ui';
import { C } from '../lib/config';
import { req } from '../lib/data';
import { openPage } from '../lib/nav';
import { openLink } from '../components/MessageText';
import { askCamera } from '../lib/photos';
import { t } from '../lib/i18n';

// (null in an app built without the camera module: requiring it throws)
const Cam = (() => {
  try {
    const m = require('expo-camera');
    return m?.CameraView ? m : null;
  } catch {
    return null;
  }
})();

let busy = false; // (one code at a time: the camera keeps reporting the same one)

/** what a scanned text is, and what happens with it */
async function handle(text, again) {
  const s = String(text || '');
  const ql = s.match(/\/ql\/([\w-]{8,40})/);
  if (ql) { haptic.success(); return router.replace({ pathname: '/linkdevice', params: { id: ql[1] } }); }
  const inv = s.match(/(?:untidl\.com|localhost:\d+)\/(?:invite|i)\/([A-Za-z0-9-]{2,32})/);
  if (inv) {
    haptic.success();
    const r = await req('invite:resolve', { code: inv[1] });
    if (r.error || !r.server) { Alert.alert(t('Invite'), t(r.error || 'This invite is invalid or has expired.'), [{ text: t('Okay'), onPress: again }]); return; }
    Alert.alert(r.server.name, t('Join this server?'), [
      { text: t('Cancel'), style: 'cancel', onPress: again },
      { text: t('Join'), onPress: async () => { const x = await req('server:join', { code: inv[1] }); if (x.error) { Alert.alert(t(x.error)); again(); } else router.back(); } },
    ]);
    return;
  }
  if (/^https?:\/\/(www\.)?(untidl\.com|unreads\.untidl\.com)\//i.test(s)) { haptic.success(); router.back(); return setTimeout(() => openLink(s), 250); }
  haptic.error?.();
  Alert.alert(t('Not an ReTidl QR code'), t('Scan the QR code on the ReTidl login page, or an ReTidl invite.'), [{ text: t('Okay'), onPress: again }]);
}

function Camera({ torch, onFail }) {
  const [perm, ask] = Cam.useCameraPermissions();
  const [on, setOn] = useState(true);
  // (allowed, but the picture never starts within a few seconds: onFail)
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!perm?.granted || ready) return;
    const tm = setTimeout(onFail, 3500);
    return () => clearTimeout(tm);
  }, [perm?.granted, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!perm) return <View style={{ flex: 1, backgroundColor: '#000' }} />;
  if (!perm.granted) {
    return (
      <View style={st.center}>
        <Icon name="photo-camera" size={48} color="#fff" />
        <Text style={st.big}>{t('Allow the camera')}</Text>
        <Text style={st.sub}>{t('ReTidl needs the camera to scan QR codes. Nothing is recorded.')}</Text>
        <Pressable onPress={ask} style={st.btn}><Text style={st.btnText}>{t('Allow')}</Text></Pressable>
      </View>
    );
  }
  return (
    <Cam.CameraView
      style={StyleSheet.absoluteFill}
      facing="back"
      enableTorch={!!torch}
      onCameraReady={() => setReady(true)}
      onMountError={onFail}
      barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
      onBarcodeScanned={on ? ({ data }) => {
        if (busy) return;
        busy = true;
        setOn(false);
        handle(data, () => { busy = false; setOn(true); });
      } : undefined}
    />
  );
}

// the square the code goes in, as WhatsApp's: the camera dimmed around it, white corners
const BOX = 260;
function Viewfinder() {
  const corner = (pos) => <View style={[st.corner, pos]} />;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={st.dim} />
      <View style={{ flexDirection: 'row', height: BOX }}>
        <View style={st.dim} />
        <View style={{ width: BOX, height: BOX }}>
          {corner({ top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 18 })}
          {corner({ top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 18 })}
          {corner({ bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 18 })}
          {corner({ bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 18 })}
        </View>
        <View style={st.dim} />
      </View>
      <View style={st.dim} />
    </View>
  );
}

export default function Scan() {
  const ins = useSafeAreaInsets();
  const [torch, setTorch] = useState(false);
  // the app's camera didn't start (it stays black: a build whose camera part doesn't match these screens): the web
  // layer's scanner instead, which uses the phone's camera through the browser and reads the same codes
  const useWebScanner = () => { router.back(); setTimeout(() => openPage('qr-login'), 250); };
  useEffect(() => { busy = false; }, []); // (a fresh scanner takes the next code)
  // (an app built without the camera module: ask Android / iOS for the camera here, then the web app's scanner
  // opens at once; without the permission first, its camera stayed black)
  useEffect(() => {
    if (Cam) return;
    let live = true;
    askCamera().then((ok) => {
      if (!live) return;
      router.back();
      if (ok) setTimeout(() => openPage('qr-login'), 250);
    });
    return () => { live = false; };
  }, []);
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <Stack.Screen options={{ headerShown: false, animation: 'slide_from_bottom' }} />
      {Cam ? <Camera torch={torch} onFail={useWebScanner} /> : (
        <View style={st.center}>
          <Icon name="qr-code-scanner" size={48} color="#fff" />
          <Text style={st.big}>{t('Scan a QR code')}</Text>
        </View>
      )}
      {Cam ? <Viewfinder /> : null}
      <View style={[st.top, { paddingTop: ins.top + 8 }]}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={st.close}><Icon name="arrow-back-ios-new" size={22} color="#fff" /></Pressable>
        <Text style={st.title}>{t('Scan QR Code')}</Text>
        {Cam ? <Pressable onPress={() => { haptic.light(); setTorch((x) => !x); }} hitSlop={12} style={[st.close, torch && { backgroundColor: '#fff' }]}><Icon name={torch ? 'flash-on' : 'flash-off'} size={22} color={torch ? '#000' : '#fff'} /></Pressable> : <View style={{ width: 40 }} />}
      </View>
      {Cam ? (
        <View pointerEvents="box-none" style={[st.under, { top: '50%', marginTop: BOX / 2 + 26 }]}>
          <Text style={st.hint}>{t('Scan the QR code on the ReTidl login page to log in on a computer, or scan an ReTidl invite.')}</Text>
        </View>
      ) : null}
      {Cam ? (
        <View style={[st.bottom, { paddingBottom: ins.bottom + 24 }]}>
          <Pressable onPress={() => router.replace('/devices')} style={st.pill}><Icon name="devices" size={18} color="#fff" /><Text style={st.pillText}>{t('Linked Devices')}</Text></Pressable>
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  top: { position: 'absolute', left: 0, right: 0, top: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12 },
  close: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)' },
  title: { color: '#fff', fontSize: 17, fontWeight: '700' },
  dim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  corner: { position: 'absolute', width: 46, height: 46, borderColor: '#fff' },
  under: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: 34 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', gap: 16, paddingHorizontal: 28 },
  hint: { color: '#fff', textAlign: 'center', fontSize: 15, lineHeight: 21, textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 4 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.18)' },
  pillText: { color: '#fff', fontWeight: '700' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 32 },
  big: { color: '#fff', fontSize: 20, fontWeight: '800', textAlign: 'center' },
  sub: { color: 'rgba(255,255,255,0.75)', fontSize: 15, textAlign: 'center', lineHeight: 21 },
  btn: { marginTop: 8, height: 46, paddingHorizontal: 24, borderRadius: 14, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: C.onBrand, fontWeight: '800', fontSize: 16 },
});
