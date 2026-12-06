// Adding people to a group chat (the group's menu → Add people): your friends who aren't in it yet, with a search;
// tap to tick them, then Add (group:add; a group can have 15 people). Opened with ?cid=.
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Alert } from '../lib/alert';
import { Text } from '../components/Txt';
import Reanimated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { C } from '../lib/config';
import { req, useS } from '../lib/data';
import { uname } from '../lib/format';
import { Avatar, Icon, SearchBox, haptic } from '../components/ui';
import { t } from '../lib/i18n';

export default function GroupAdd() {
  const { cid } = useLocalSearchParams();
  const s = useS();
  const c = s.channels[cid];
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(false);
  const room = c ? 15 - c.recipients.length : 0;
  const low = (v) => String(v || '').toLocaleLowerCase('tr');
  const friends = Object.entries(s.rels || {}).filter(([id, r]) => r === 'friend' && !c?.recipients.includes(id)).map(([id]) => s.users[id]).filter(Boolean)
    .filter((u) => !q || low(uname(u)).includes(low(q)) || low(u.username).includes(low(q))).sort((a, b) => uname(a).localeCompare(uname(b)));
  const toggle = (id) => {
    haptic.select();
    setPicked((l) => (l.includes(id) ? l.filter((x) => x !== id) : l.length >= room ? (Alert.alert('ReTidl', t('Group DMs can have at most 15 members.')), l) : [...l, id]));
  };
  const add = async () => {
    setBusy(true);
    const r = await req('group:add', { channelId: cid, userIds: picked });
    setBusy(false);
    if (r.error) return Alert.alert('ReTidl', t(r.error));
    haptic.success();
    router.back();
  };
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{
        headerShown: true, title: t('Add people'), headerBackButtonDisplayMode: 'minimal', headerStyle: { backgroundColor: C.bg }, headerTintColor: C.strong, headerShadowVisible: false,
        headerRight: () => (picked.length ? <Pressable onPress={add} disabled={busy} hitSlop={10}><Text style={st.addText}>{t('Add')} ({picked.length})</Text></Pressable> : null),
      }} />
      <SearchBox value={q} onChangeText={setQ} placeholder={t('Search friends')} style={{ marginTop: 8 }} />
      <Text style={st.room}>{t('{n} more people can join this group.', { n: Math.max(0, room - picked.length) })}</Text>
      <FlatList
        data={friends}
        keyExtractor={(u) => u.id}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item: u, index }) => {
          const on = picked.includes(u.id);
          return (
            <Reanimated.View entering={FadeInDown.delay(Math.min(index, 10) * 30).duration(260)}>
            <Pressable onPress={() => toggle(u.id)} style={({ pressed }) => [st.row, pressed && { backgroundColor: 'rgba(255,255,255,0.05)' }]}>
              <Avatar u={u} size={42} status />
              <View style={{ flex: 1 }}><Text style={st.name} numberOfLines={1}>{uname(u)}</Text><Text style={st.user}>@{u.username}</Text></View>
              <View style={[st.check, on && st.checkOn]}>{on ? <Reanimated.View entering={ZoomIn.duration(160)}><Icon name="check" size={16} color={C.onBrand} /></Reanimated.View> : null}</View>
            </Pressable>
            </Reanimated.View>
          );
        }}
        ListEmptyComponent={<Text style={st.empty}>{t(q ? 'Nobody matches that.' : 'All your friends are in this group already.')}</Text>}
        contentContainerStyle={{ paddingBottom: 40 }}
      />
      {picked.length ? (
        <Reanimated.View entering={FadeInDown.duration(220)} style={st.ctaWrap}>
        <Pressable onPress={add} disabled={busy} style={({ pressed }) => [st.cta, (pressed || busy) && { opacity: 0.8 }]}>
          <Text style={st.ctaText}>{t('Add to group')} ({picked.length})</Text>
        </Pressable>
        </Reanimated.View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  room: { color: C.muted, fontSize: 13, marginHorizontal: 18, marginVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  name: { color: C.strong, fontSize: 16, fontWeight: '700' },
  user: { color: C.muted, fontSize: 13 },
  check: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: C.faint, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: C.brand, borderColor: C.brand },
  empty: { color: C.muted, textAlign: 'center', marginTop: 40, paddingHorizontal: 30 },
  addText: { color: C.brand, fontSize: 16, fontWeight: '800' },
  ctaWrap: { position: 'absolute', left: 16, right: 16, bottom: 30 },
  cta: { height: 52, borderRadius: 16, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' },
  ctaText: { color: C.onBrand, fontSize: 16, fontWeight: '800' },
});
