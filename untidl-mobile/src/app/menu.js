// The menu behind Sen's gear: your picture, name and status, and grouped rows (as in iOS Settings) to everything else,
// the App look, and Log Out. On iPhone the real SwiftUI list (components/swift/You.ios.js); this one is Android's.
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Alert } from '../lib/alert';
import { Stack, router } from 'expo-router';
import { Text } from '../components/Txt';
import { C, IOS, VERSION } from '../lib/config';
import { logout, useS } from '../lib/data';
import { statusColor, statusLine, uname } from '../lib/format';
import { Avatar, Icon, Row, haptic } from '../components/ui';
import { sendWeb } from '../lib/web';
import { openPage, chooseLook } from '../lib/nav';
import YouSwift from '../components/swift/You';
import MenuList from './(tabs)/menutab/index'; // (named "menutab": "/menu" is this screen)
import { t } from '../lib/i18n';

const GROUPS = [
  [['edit', 'Edit Profile', 'profile-edit'], ['people', 'Friends', 'friends'], ['settings', 'Settings', 'settings'], ['devices', 'Linked Devices', '/devices', '#3ba55c']],
  [['storefront', 'Store', '/store', '#ff9f0a'], ['favorite', 'Tide', '/tide', '#eb459e'], ['waves', 'Dalga', '/dalga', '#58c7ff'], ['music-note', 'Sounds', 'sounds', '#ff375f'], ['card-giftcard', 'Awards', 'awards', '#faa61a'], ['emoji-events', 'Competitions', 'contests', '#faa61a'], ['campaign', 'Announcements', 'news', '#5aa2ff']],
  [['menu-book', 'Tutorials', 'tutorials', '#1abc9c'], ['person-add', 'Invite Friends', 'invites'], ['help', 'Help', 'help', '#5aa2ff'], ['confirmation-number', 'Reports & Tickets', 'tickets', '#ff9f0a']],
];

export default function Menu() {
  const s = useS();
  const me = s.me;
  const head = <Stack.Screen options={{ headerShown: true, title: t('Settings'), headerBackButtonDisplayMode: 'minimal', headerStyle: { backgroundColor: C.bg }, headerTintColor: C.strong, headerShadowVisible: false }} />;
  if (!me) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  if (YouSwift) return <>{head}<YouSwift me={me} /></>;
  // (Android: the list that was Menü's tab, with its switches; it opens from Chats' top bar now)
  if (!IOS) return <><Stack.Screen options={{ headerShown: true, title: t('Menu'), headerBackButtonDisplayMode: 'minimal', headerStyle: { backgroundColor: C.bg }, headerTintColor: C.strong, headerShadowVisible: false }} /><MenuList /></>;
  const st = me.status === 'invisible' ? 'offline' : me.status;
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: C.bg }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 30 }}>
      {head}
      <View style={x.me}>
        <Pressable onPress={() => router.push(`/user/${me.id}`)}><Avatar u={{ ...me, status: st }} size={92} status /></Pressable>
        <Text style={x.name}>{uname(me)}</Text>
        <Text style={x.user}>@{me.username}</Text>
        <Pressable onPress={() => openPage('status')} style={x.pill}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: statusColor(st) }} />
          <Text style={{ color: C.text, fontSize: 14.5 }}>{statusLine(me)}</Text>
        </Pressable>
      </View>
      {GROUPS.map((g, gi) => (
        <View key={gi} style={x.group}>
          {g.filter(([, , to]) => to !== '/tide' || (me.sub?.visible && !me.salesPaused)).map(([ic, label, to, color], i) => (
            <Row key={to} onPress={() => { haptic.light(); if (to.startsWith('/')) router.push(to); else openPage(to); }} style={x.row}>
              <View style={[x.ic, { backgroundColor: color || C.brand }]}><Icon name={ic} size={19} color="#fff" /></View>
              <View style={[x.rowMain, i > 0 && x.sep]}>
                <Text style={x.label}>{t(label)}</Text>
                <Icon name="chevron-right" size={22} color={C.faint} />
              </View>
            </Row>
          ))}
        </View>
      ))}
      <View style={x.group}>
        <Row style={x.row} onPress={() => Alert.alert(t('Log Out'), t('Log out of ReTidl?'), [{ text: t('Cancel'), style: 'cancel' }, { text: t('Log Out'), style: 'destructive', onPress: () => { sendWeb({ type: 'logout' }); logout(); } }])}>
          <View style={[x.rowMain, { justifyContent: 'center' }]}><Text style={[x.label, { color: C.red, flex: 0 }]}>{t('Log Out')}</Text></View>
        </Row>
      </View>
      <Text style={x.ver}>ReTidl {VERSION}</Text>
    </ScrollView>
  );
}

const x = StyleSheet.create({
  me: { alignItems: 'center', gap: 3, paddingTop: 8, paddingBottom: 22 },
  name: { color: C.strong, fontSize: 24, fontWeight: '800', marginTop: 10 },
  user: { color: C.muted, fontSize: 15 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, paddingHorizontal: 16, height: 36, borderRadius: 18, backgroundColor: C.bg1 },
  group: { backgroundColor: C.bg1, borderRadius: 14, overflow: 'hidden', marginBottom: 18 },
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: 14 },
  ic: { width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 50, marginLeft: 12, paddingRight: 10 },
  sep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  label: { flex: 1, color: C.strong, fontSize: 16.5 },
  ver: { color: C.faint, fontSize: 12.5, textAlign: 'center', marginTop: 4 },
});
