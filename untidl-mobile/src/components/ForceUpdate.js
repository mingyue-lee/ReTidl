// An Android app that is too old has to update, like an expired build in other messaging apps: a full screen over
// everything that can't be closed. "Too old" (server /download/info, android):
// - its version is older than the newest APK on the server (dist/ReTidl-<version>.apk) or than `min`, or
// - its build number (versionCode, every EAS build gets a new one) is lower than `minBuild`, which the founder sets in
//   Admin Panel → Dashboard → "Force app update" (usually: "Require this phone's build" after installing a new APK).
// The button downloads the newest APK from untidl.com (Android installs it over the old one: same signing key), or,
// for a Google Play build once ReTidl is on Play (`play`), opens Google Play (Play's rules: Play apps update there).
// Checked when the app opens and each time it comes back to the front. Android only (iPhone: the App Store's).
import { useEffect, useState } from 'react';
import { AppState, Linking, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Alert } from '../lib/alert';
import { Text } from './Txt';
import { Icon, haptic } from './ui';
import { C, SERVER, VERSION } from '../lib/config';
import { STORE } from '../lib/store';
import { t } from '../lib/i18n';

const PKG = 'com.untidl.app';
/** this install's own version and build number (not the over-the-air update's) */
export const NATIVE_VERSION = Constants.nativeAppVersion || VERSION;
export const BUILD = parseInt(Constants.nativeBuildVersion, 10) || 0;
/** is version a older than b ("1.4.0" < "1.5.0") */
export const olderThan = (a, b) => {
  const x = String(a || '0').split('.').map((n) => parseInt(n, 10) || 0), y = String(b || '0').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); }
  return false;
};

export default function ForceUpdate() {
  const [need, setNeed] = useState(null); // { play } when this build must update, or null
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (Platform.OS !== 'android' || !NATIVE_VERSION) return;
    let live = true;
    const check = () => fetch(`${SERVER}/download/info?app=2`, { cache: 'no-store' }).then((r) => r.json()).then((info) => {
      const a = info?.android;
      if (!live || !a?.available) return;
      // (min: at least this version even without a newer APK; otherwise the newest APK's)
      const want = a.min && olderThan(a.version, a.min) ? a.min : a.version;
      const old = olderThan(NATIVE_VERSION, want) || (a.minBuild > 0 && BUILD > 0 && BUILD < a.minBuild)
        || (STORE !== 'play' && a.minDirectBuild > 0 && BUILD > 0 && BUILD < a.minDirectBuild); // (the APK from untidl.com only)
      setNeed(old ? { play: STORE === 'play' && !!a.play } : null);
    }).catch(() => {});
    check();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') check(); });
    return () => { live = false; sub.remove(); };
  }, []);
  if (!need) return null;
  const update = () => {
    haptic.medium();
    if (need.play) Linking.openURL(`market://details?id=${PKG}`).catch(() => Linking.openURL(`https://play.google.com/store/apps/details?id=${PKG}`).catch(() => {}));
    else Linking.openURL(`${SERVER}/download/android`).catch(() => {});
  };
  const more = () => Alert.alert(t('Update ReTidl'), need.play
    ? t('This version of ReTidl is too old to keep working. Update it on Google Play: your account, chats and everything else stay as they are.')
    : t('This version of ReTidl is too old to keep working. Tap Update ReTidl: the new version downloads from untidl.com. Open the downloaded file and tap Install (or Update). Your account, chats and everything else stay as they are.'));
  return (
    <Modal visible transparent={false} animationType="fade" onRequestClose={() => {}} statusBarTranslucent>
      <View style={[st.wrap, { paddingTop: insets.top + 64, paddingBottom: insets.bottom + 18 }]}>
        <View style={st.icon}><Icon name="system-update" size={44} color={C.brand} /></View>
        <Text style={st.title}>{t('Update ReTidl')}</Text>
        <Text style={st.text}>
          {need.play ? t('This version of ReTidl has expired. Please go to Google Play to update it.') : t('This version of ReTidl has expired. Please download the new version to keep using it.')}
          {' '}<Text style={st.link} onPress={more}>{t('Learn more')}</Text>
        </Text>
        <Text style={st.free}>{t('Your update will be free of charge.')}</Text>
        <Text style={st.ver}>{t('Version {v} (build {b})', { v: NATIVE_VERSION, b: BUILD || '?' })}</Text>
        <View style={{ flex: 1 }} />
        <Pressable onPress={update} style={({ pressed }) => [st.btn, pressed && { opacity: 0.85 }]}>
          <Text style={st.btnText}>{t('Update ReTidl')}</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: C.bg, alignItems: 'center', paddingHorizontal: 22 },
  icon: { width: 88, height: 88, borderRadius: 44, backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center', marginBottom: 22 },
  title: { color: C.strong, fontSize: 27, fontWeight: '900', textAlign: 'center', marginBottom: 14 },
  text: { color: C.strong, fontSize: 16, lineHeight: 22, alignSelf: 'stretch' },
  link: { color: C.brand, fontWeight: '800' },
  free: { color: C.muted, fontSize: 13, textAlign: 'center', marginTop: 16 },
  ver: { color: C.faint, fontSize: 12, textAlign: 'center', marginTop: 6 },
  btn: { alignSelf: 'stretch', height: 50, borderRadius: 16, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: C.onBrand, fontSize: 16, fontWeight: '800' },
});
