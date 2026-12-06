// Linked Devices, as WhatsApp's: "Link a device" (scan the QR on a computer's login page, app/scan.js) and every device
// logged in to your account, with when it was last used; tap one to log it out (server: sessions:list / sessions:revoke).
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Alert } from '../lib/alert';
import { Stack, router, useFocusEffect } from 'expo-router';
import { Text } from '../components/Txt';
import { Icon, haptic } from '../components/ui';
import { C } from '../lib/config';
import { req } from '../lib/data';
import { t } from '../lib/i18n';

/** "Chrome · Windows" from a browser's description */
function what(ua) {
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
  const app = /Electron/.test(ua) ? t('ReTidl for Windows') : /Expo|okhttp|CFNetwork|ReTidlApp/.test(ua) ? t('ReTidl app') : /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : t('Browser');
  return [app, os].filter(Boolean).join(' · ');
}
const phone = (ua) => /Android|iPhone|iPad|Expo|okhttp|CFNetwork/.test(ua) && !/Windows|Mac OS X(?!.*Mobile)/.test(ua);
function when(x) {
  if (x.online) return t('Active now');
  if (!x.lastSeen) return '';
  const m = Math.round((Date.now() - x.lastSeen) / 60e3);
  return m < 60 ? t('Last active {n} min ago', { n: Math.max(1, m) }) : m < 1440 ? t('Last active {n} h ago', { n: Math.round(m / 60) }) : t('Last active {date}', { date: new Date(x.lastSeen).toLocaleDateString() });
}

export default function Devices() {
  const [list, setList] = useState(null);
  const load = useCallback(() => { req('sessions:list').then((r) => setList(r.sessions || [])); }, []);
  useFocusEffect(load);
  const out = (x) => Alert.alert(what(x.ua), t('Log out of this device?'), [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Log Out'), style: 'destructive', onPress: async () => { const r = await req('sessions:revoke', { id: x.id }); if (r.error) Alert.alert(t(r.error)); else { haptic.success(); load(); } } },
  ]);
  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      <Stack.Screen options={{ headerShown: true, title: t('Linked Devices'), headerBackButtonDisplayMode: 'minimal', headerStyle: { backgroundColor: C.bg }, headerTintColor: C.strong, headerShadowVisible: false }} />
      <View style={st.hero}>
        <View style={st.heroIc}><Icon name="devices" size={44} color={C.brand} /></View>
        <Text style={st.heroText}>{t('Use ReTidl on your computer: open untidl.com/app, then scan the QR code on the login page.')}</Text>
        <Pressable onPress={() => { haptic.light(); router.push('/scan'); }} style={st.link}><Icon name="qr-code-scanner" size={20} color={C.onBrand} /><Text style={st.linkText}>{t('Link a device')}</Text></Pressable>
      </View>
      <Text style={st.h}>{t('Logged-in devices')}</Text>
      {!list ? <ActivityIndicator color={C.muted} style={{ marginTop: 20 }} /> : (
        <View style={st.group}>
          {list.map((x, i) => (
            <Pressable key={x.id} disabled={x.current} onPress={() => out(x)} style={({ pressed }) => [st.row, i > 0 && st.sep, pressed && { opacity: 0.7 }]}>
              <View style={st.ic}><Icon name={phone(x.ua) ? 'smartphone' : 'computer'} size={22} color={C.strong} /></View>
              <View style={{ flex: 1 }}>
                <Text style={st.name}>{what(x.ua)}</Text>
                <Text style={st.sub}>{x.current ? t('This device') : [when(x), [x.city, x.country].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}</Text>
              </View>
              {x.current ? null : <Icon name="chevron-right" size={22} color={C.faint} />}
            </Pressable>
          ))}
        </View>
      )}
      <Text style={st.foot}>{t('Tap a device to log it out. If you don’t recognise one, log it out and change your password.')}</Text>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  hero: { alignItems: 'center', gap: 12, paddingVertical: 18 },
  heroIc: { width: 88, height: 88, borderRadius: 44, backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center' },
  heroText: { color: C.muted, textAlign: 'center', fontSize: 15, lineHeight: 21, paddingHorizontal: 12 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 46, paddingHorizontal: 22, borderRadius: 23, backgroundColor: C.brand, marginTop: 4 },
  linkText: { color: C.onBrand, fontWeight: '800', fontSize: 15.5 },
  h: { color: C.muted, fontSize: 13, fontWeight: '700', marginTop: 18, marginBottom: 8, marginLeft: 4 },
  group: { borderRadius: 14, backgroundColor: C.bg2, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  sep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line || 'rgba(255,255,255,0.08)' },
  ic: { width: 40, height: 40, borderRadius: 12, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  name: { color: C.strong, fontSize: 15.5, fontWeight: '700' },
  sub: { color: C.muted, fontSize: 13, marginTop: 2 },
  foot: { color: C.faint, fontSize: 13, marginTop: 12, marginHorizontal: 4, lineHeight: 18 },
});
