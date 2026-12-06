// Friends, native: your friends (search them, tap one for the chat), the requests waiting for you (accept /
// decline), the ones you sent (cancel), and adding someone by username, as tabs at the top. With ?pick=1 it is
// "New message": only your friends, and tapping one opens the chat with them.
import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { Alert } from '../lib/alert';
import { useRefresh } from '../lib/refresh';
import { Text, TextInput } from '../components/Txt';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C } from '../lib/config';
import { req, setRel, useS, user } from '../lib/data';
import { statusLine, uname } from '../lib/format';
import { Avatar, Icon, Row, SearchBox, haptic } from '../components/ui';
import { openDM } from '../lib/nav';
import { t } from '../lib/i18n';

const TABS = [['friend', 'Friends'], ['incoming', 'Requests'], ['outgoing', 'Sent'], ['add', 'Add']];

export default function Friends() {
  const { pick } = useLocalSearchParams();
  const s = useS();
  const insets = useSafeAreaInsets();
  const [refreshing, onRefresh] = useRefresh(); // (friends and requests come again with everything else)
  const [tab, setTab] = useState('friend');
  const [q, setQ] = useState('');
  const [add, setAdd] = useState('');
  const [busy, setBusy] = useState(false);
  // (worked out on every redraw: relationships change in place when the server says so)
  const k = q.trim().toLocaleLowerCase('tr');
  const of = (type) => Object.entries(s.rels).filter(([, x]) => x === type).map(([id]) => user(id))
    .filter((u) => !k || uname(u).toLocaleLowerCase('tr').includes(k) || (u.username || '').toLocaleLowerCase('tr').includes(k))
    .sort((a, b) => (a.status === 'offline' || !a.status) - (b.status === 'offline' || !b.status) || uname(a).localeCompare(uname(b), 'tr'));
  const count = (type) => Object.values(s.rels).filter((x) => x === type).length;
  const shown = pick ? 'friend' : tab;
  const list = shown === 'add' ? [] : of(shown);

  const sendRequest = async () => {
    const name = add.trim().replace(/^@/, '');
    if (!name || busy) return;
    setBusy(true);
    const r = await req('friend:request', { username: name });
    setBusy(false);
    if (r.error) return Alert.alert('ReTidl', r.error);
    haptic.success();
    setAdd('');
    Alert.alert('ReTidl', t('Friend request sent to {name}.', { name }));
  };
  const answer = async (u, yes) => {
    haptic.light();
    const r = await req(yes ? 'friend:accept' : 'friend:remove', { userId: u.id });
    if (!r.error) setRel(u.id, yes ? 'friend' : null);
  };
  const remove = (u) => Alert.alert(uname(u), t('Remove this friend?'), [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Remove Friend'), style: 'destructive', onPress: () => answer(u, false) },
  ]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{ headerShown: true, title: pick ? t('New message') : t('Friends'), headerStyle: { backgroundColor: C.bg }, headerTintColor: C.strong, headerShadowVisible: false, headerBackButtonDisplayMode: 'minimal' }} />
      {!pick ? (
        <View style={st.tabs}>
          {TABS.map(([key, label]) => {
            const n = key === 'add' ? 0 : count(key);
            return (
              <Pressable key={key} onPress={() => { haptic.select(); setTab(key); }} style={[st.tab, tab === key && st.tabOn]}>
                <Text style={[st.tabText, tab === key && st.tabTextOn]}>{t(label)}{n && key !== 'friend' ? ` ${n}` : ''}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {shown === 'add' ? (
        <View style={{ padding: 16, gap: 10 }}>
          <Text style={st.help}>{t('You can add friends with their ReTidl username.')}</Text>
          <View style={st.add}>
            <TextInput value={add} onChangeText={setAdd} placeholder={t('Add a friend by username')} placeholderTextColor={C.muted} autoCapitalize="none" autoCorrect={false} style={st.addInput} keyboardAppearance={C.scheme} selectionColor={C.brand} onSubmitEditing={sendRequest} returnKeyType="send" autoFocus />
            <Pressable onPress={sendRequest} disabled={!add.trim() || busy} style={[st.addBtn, (!add.trim() || busy) && { opacity: 0.5 }]}><Text style={st.addBtnText}>{t('Send')}</Text></Pressable>
          </View>
        </View>
      ) : (
        <>
          <SearchBox value={q} onChangeText={setQ} placeholder={t('Search')} style={{ marginTop: 6 }} />
          <FlatList
            data={list}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.muted} />}
            keyExtractor={(u) => u.id}
            keyboardDismissMode="on-drag"
            contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}
            ListHeaderComponent={list.length ? <Text style={st.section}>{`${t(TABS.find(([x]) => x === shown)[1])} — ${list.length}`.toLocaleUpperCase('tr')}</Text> : null}
            ListEmptyComponent={(
              <View style={st.empty}>
                <Icon name={shown === 'friend' ? 'people' : 'person-add'} size={40} color={C.faint} />
                <Text style={st.emptyText}>{k ? t('No results') : shown === 'friend' ? t('No friends yet. Add someone by their username!') : shown === 'incoming' ? t('No requests waiting.') : t('No requests sent.')}</Text>
              </View>
            )}
            renderItem={({ item: u }) => (
              <Row onPress={() => (shown === 'friend' ? openDM(u.id, !!pick) : router.push(`/user/${u.id}`))} onLongPress={shown === 'friend' && !pick ? () => remove(u) : undefined} style={st.row}>
                <Avatar u={u} size={44} status />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.name} numberOfLines={1}>{uname(u)}</Text>
                  <Text style={st.sub} numberOfLines={1}>{shown === 'incoming' ? t('Friend request') : shown === 'outgoing' ? t('Request Sent') : statusLine(u) || `@${u.username}`}</Text>
                </View>
                {shown === 'incoming' ? (
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Pressable onPress={() => answer(u, true)} style={[st.circle, { backgroundColor: C.brand }]}><Icon name="check" size={20} color={C.onBrand} /></Pressable>
                    <Pressable onPress={() => answer(u, false)} style={st.circle}><Icon name="close" size={20} color={C.strong} /></Pressable>
                  </View>
                ) : shown === 'outgoing' ? (
                  <Pressable onPress={() => answer(u, false)} style={st.circle}><Icon name="close" size={20} color={C.strong} /></Pressable>
                ) : <View style={st.circle}><Icon name="chat-bubble" size={18} color={C.strong} /></View>}
              </Row>
            )}
          />
        </>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 6, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 6 },
  tab: { flex: 1, height: 34, borderRadius: 17, backgroundColor: C.bg1, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: C.brand },
  tabText: { color: C.text, fontSize: 13.5, fontWeight: '600' },
  tabTextOn: { color: C.onBrand, fontWeight: '700' },
  help: { color: C.muted, fontSize: 14 },
  add: { flexDirection: 'row', gap: 8 },
  addInput: { flex: 1, height: 46, borderRadius: 12, backgroundColor: C.bg1, color: C.strong, fontSize: 16, paddingHorizontal: 14 },
  addBtn: { height: 46, paddingHorizontal: 18, borderRadius: 12, backgroundColor: C.brand, justifyContent: 'center' },
  addBtnText: { color: C.onBrand, fontWeight: '700', fontSize: 15 },
  section: { color: C.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.4, marginHorizontal: 18, marginTop: 6, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  name: { color: C.strong, fontSize: 16, fontWeight: '600' },
  sub: { color: C.muted, fontSize: 13.5, marginTop: 1 },
  circle: { width: 38, height: 38, borderRadius: 19, backgroundColor: C.bg1, alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', gap: 12, paddingTop: 60, paddingHorizontal: 30 },
  emptyText: { color: C.muted, fontSize: 15, textAlign: 'center' },
});
