// ReTidl Wrapped 2026's ways in (app/wrapped.js): "Your ReTidl Wrapped 2026 is here" once per account, a few seconds
// after the app opens, and a card at the top of Chats until it's been watched.
import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import * as SecureStore from 'expo-secure-store';
import { router } from 'expo-router';
import { Text } from './Txt';
import { Icon, haptic } from './ui';
import { S, useS } from '../lib/data';
import { t } from '../lib/i18n';

const KEY = (uid) => `untidl.wrapSeen.${uid || ''}`;
const open = () => { haptic.medium(); router.push('/wrapped'); };

export default function WrapPromo() {
  const s = useS();
  const [show, setShow] = useState(false);
  const ready = !!(s.ready && s.token && s.me?.id && s.uiMode === 'native' && !s.me?.underage);
  useEffect(() => {
    if (!ready) return;
    const tm = setTimeout(async () => {
      if (await SecureStore.getItemAsync(KEY(S.me?.id)).catch(() => '1')) return;
      if (S.callShown) return;
      S.promoShown = true; // (the FriendTidl pop-up waits for another time)
      SecureStore.setItemAsync(KEY(S.me?.id), '1').catch(() => {});
      setShow(true);
    }, 4000);
    return () => clearTimeout(tm);
  }, [ready]);
  if (!show) return null;
  const close = () => setShow(false);
  return (
    <Modal visible transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <View style={st.dim}>
        <Animated.View entering={FadeInDown.springify().damping(15)} style={st.sheet}>
          <LinearGradient colors={['#ff5fa2', '#7b5cff', '#2bb3c0']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={st.art}>
            <Animated.Text entering={ZoomIn.delay(150).springify().damping(8)} style={st.year}>2026</Animated.Text>
            <Text style={[st.e, { left: 22, top: 20 }]}>💬</Text><Text style={[st.e, { right: 24, top: 26 }]}>🔥</Text><Text style={[st.e, { left: 30, bottom: 18 }]}>🎮</Text><Text style={[st.e, { right: 30, bottom: 20 }]}>✨</Text>
          </LinearGradient>
          <Text style={st.title}>{t('Your ReTidl Wrapped 2026 is here')}</Text>
          <Text style={st.sub}>{t('Your year on ReTidl: your messages, your people, your streaks, your emoji and the title of your year.')}</Text>
          <View style={st.btns}>
            <Pressable onPress={close} style={({ pressed }) => [st.later, pressed && { opacity: 0.7 }]}><Text style={st.laterText}>{t('Later')}</Text></Pressable>
            <Pressable onPress={() => { close(); open(); }} style={({ pressed }) => [st.go, pressed && { opacity: 0.85 }]}><Text style={st.goText}>{t('See my Wrapped')}</Text></Pressable>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

/** at the top of Chats */
export function WrapBanner() {
  const s = useS();
  const [seen, setSeen] = useState(true);
  useEffect(() => { SecureStore.getItemAsync(`untidl.wrapOpened.${s.me?.id || ''}`).then((v) => setSeen(v === '1')).catch(() => {}); }, [s.me?.id]);
  if (seen || s.me?.underage) return null;
  return (
    <Pressable onPress={() => { SecureStore.setItemAsync(`untidl.wrapOpened.${S.me?.id || ''}`, '1').catch(() => {}); setSeen(true); open(); }} style={({ pressed }) => [{ marginHorizontal: 12, marginVertical: 6 }, pressed && { opacity: 0.85 }]}>
      <LinearGradient colors={['#ff5fa2', '#7b5cff', '#2bb3c0']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={st.banner}>
        <Text style={st.bannerYear}>2026</Text>
        <View style={{ flex: 1 }}>
          <Text style={st.bannerTitle}>ReTidl Wrapped</Text>
          <Text style={st.bannerSub} numberOfLines={1}>{t('Your year on ReTidl')}</Text>
        </View>
        <Icon name="play-circle-filled" size={30} color="#fff" />
      </LinearGradient>
    </Pressable>
  );
}

const st = StyleSheet.create({
  dim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 18 },
  sheet: { borderRadius: 28, backgroundColor: '#17122e', overflow: 'hidden', alignItems: 'center', paddingBottom: 20, gap: 10 },
  art: { alignSelf: 'stretch', height: 180, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  year: { color: '#fff', fontSize: 86, fontWeight: '900', letterSpacing: -3 },
  e: { position: 'absolute', fontSize: 30 },
  title: { color: '#fff', fontSize: 24, fontWeight: '900', textAlign: 'center', paddingHorizontal: 18 },
  sub: { color: 'rgba(255,255,255,0.75)', fontSize: 15, lineHeight: 21, textAlign: 'center', paddingHorizontal: 22 },
  btns: { flexDirection: 'row', gap: 10, alignSelf: 'stretch', paddingHorizontal: 18, marginTop: 6 },
  later: { flex: 1, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.08)' },
  laterText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  go: { flex: 1.4, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffd23f' },
  goText: { color: '#1b1530', fontWeight: '900', fontSize: 16 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 20 },
  bannerYear: { color: '#fff', fontSize: 30, fontWeight: '900', letterSpacing: -1 },
  bannerTitle: { color: '#fff', fontSize: 16, fontWeight: '900' },
  bannerSub: { color: 'rgba(255,255,255,0.85)', fontSize: 13 },
});
