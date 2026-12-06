// An UnReads profile (native): name, @username, picture (with its frame), bio, followers, link; Follow / Edit;
// Reads, Replies and Reposts. Yours (the Profile tab) or someone's (app/uruser.js).
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, Pressable, Share, StyleSheet, View } from 'react-native';
import { Alert } from '../lib/alert';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Text } from './Txt';
import { Avatar, Icon, haptic } from './ui';
import ReadItem, { Rich } from './ReadItem';
import { SERVER } from '../lib/config';
import { req } from '../lib/data';
import { keep, num, useUR } from '../lib/ureads';
import { t } from '../lib/i18n';

export default function URProfile({ id, username, back = false }) {
  const c = useUR();
  const ins = useSafeAreaInsets();
  const [p, setP] = useState(null);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState('reads');
  const [items, setItems] = useState([]);
  const [next, setNext] = useState(0);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async () => {
    const r = await req('reads:user', id ? { id } : { username });
    if (r.error) return setErr(t(r.error));
    setP(r);
  }, [id, username]);
  useEffect(() => { loadProfile(); }, [loadProfile]); // eslint-disable-line react-hooks/set-state-in-effect -- (loads from the server and shows what came back)
  const load = useCallback(async (from = 0) => {
    if (!p) return;
    const r = await req('reads:userposts', { id: p.user.id, tab, from });
    setLoading(false);
    if (r.error) return;
    const got = r.items.map((x) => ({ key: (x.repostBy ? 'r' : '') + x.id, id: keep(x).id, repostBy: x.repostBy || null }));
    setItems((was) => (from ? [...was, ...got] : got));
    setNext(r.next);
  }, [p?.user.id, tab]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setLoading(true); setItems([]); load(0); }, [load]); // eslint-disable-line react-hooks/set-state-in-effect -- (loads from the server and shows what came back)

  const follow = async () => {
    haptic.light();
    const r = await req('reads:follow', { id: p.user.id, on: !p.iFollow });
    if (r.error) return Alert.alert(t(r.error));
    setP(r);
  };
  if (err) return <View style={[st.center, { backgroundColor: c.bg }]}><Text style={{ color: c.muted }}>{err}</Text></View>;
  if (!p) return <View style={[st.center, { backgroundColor: c.bg }]}><ActivityIndicator color={c.muted} /></View>;
  const u = p.user;
  const header = (
    <View style={{ paddingTop: ins.top }}>
      <View style={st.bar}>
        {back ? <Pressable onPress={() => router.back()} hitSlop={12}><Icon name="arrow-back-ios-new" size={22} color={c.text} /></Pressable> : <View />}
        <Pressable onPress={() => Share.share({ message: `${SERVER}/#unreads/@${u.username}` })} hitSlop={12}><Icon name="ios-share" size={22} color={c.text} /></Pressable>
      </View>
      <View style={st.top}>
        <View style={{ flex: 1 }}>
          <Text style={[st.name, { color: c.text }]}>{u.displayName || u.username}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
            <Text style={{ color: c.text, fontSize: 15 }}>{u.username}</Text>
            <View style={[st.chip, { backgroundColor: c.bg2 }]}><Text style={{ color: c.muted, fontSize: 11 }}>unreads</Text></View>
          </View>
        </View>
        <Avatar u={u} size={76} />
      </View>
      {p.bio ? <Rich text={p.bio} c={c} style={{ color: c.text, fontSize: 15, lineHeight: 21, paddingHorizontal: 16, marginTop: 10 }} /> : null}
      <View style={st.meta}>
        <Text style={{ color: c.muted }} onPress={() => router.push({ pathname: '/urpeople', params: { id: u.id, which: 'followers' } })}>{t(p.followers === 1 ? '1 follower' : '{n} followers', { n: num(p.followers) })}</Text>
        {p.link ? <Text style={{ color: c.blue }} onPress={() => Linking.openURL(p.link).catch(() => {})}> · {p.link.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</Text> : null}
        {p.followsMe && !p.me ? <Text style={{ color: c.muted }}> · {t('Follows you')}</Text> : null}
      </View>
      {!p.joined ? <Text style={[st.note, { backgroundColor: c.bg2, color: c.muted }]}>{t("{name} isn't on UnReads yet. If you follow them, you'll see their reads once they join.", { name: u.username })}</Text> : null}
      <View style={st.btns}>
        {p.me ? (
          <>
            <Pressable style={[st.btn, { borderColor: c.line }]} onPress={() => router.push('/urjoin?edit=1')}><Text style={[st.btnT, { color: c.text }]}>{t('Edit profile')}</Text></Pressable>
            <Pressable style={[st.btn, { borderColor: c.line }]} onPress={() => Share.share({ message: `${SERVER}/#unreads/@${u.username}` })}><Text style={[st.btnT, { color: c.text }]}>{t('Share profile')}</Text></Pressable>
          </>
        ) : (
          <>
            <Pressable style={[st.btn, p.iFollow ? { borderColor: c.line } : { backgroundColor: c.dark, borderColor: c.dark }]} onPress={follow}><Text style={[st.btnT, { color: p.iFollow ? c.text : c.darkText }]}>{t(p.iFollow ? 'Following' : p.followsMe ? 'Follow back' : 'Follow')}</Text></Pressable>
            <Pressable style={[st.btn, { borderColor: c.line }]} onPress={() => router.push(`/user/${u.id}`)}><Text style={[st.btnT, { color: c.text }]}>{t('ReTidl profile')}</Text></Pressable>
          </>
        )}
      </View>
      <View style={[st.tabs, { borderBottomColor: c.line }]}>
        {[['reads', 'Reads'], ['replies', 'Replies'], ['reposts', 'Reposts']].map(([k, l]) => (
          <Pressable key={k} onPress={() => setTab(k)} style={st.tab}>
            <Text style={{ color: tab === k ? c.text : c.muted, fontWeight: '700' }}>{t(l)}</Text>
            {tab === k ? <View style={[st.under, { backgroundColor: c.text }]} /> : null}
          </Pressable>
        ))}
      </View>
    </View>
  );
  return (
    <FlatList
      style={{ flex: 1, backgroundColor: c.bg }}
      data={items}
      keyExtractor={(x) => x.key}
      renderItem={({ item }) => <ReadItem id={item.id} repostBy={item.repostBy} />}
      ListHeaderComponent={header}
      ListEmptyComponent={loading ? <ActivityIndicator color={c.muted} style={{ marginTop: 30 }} /> : <Text style={{ color: c.muted, textAlign: 'center', marginTop: 40 }}>{t(tab === 'replies' ? 'No replies yet.' : tab === 'reposts' ? 'No reposts yet.' : p.me ? 'Your reads will show up here.' : 'No reads yet.')}</Text>}
      onEndReached={() => { if (next !== null && items.length) load(next); }}
      onEndReachedThreshold={1.5}
      ListFooterComponent={<View style={{ height: 40 }} />}
    />
  );
}

const st = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  bar: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10 },
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 16 },
  name: { fontSize: 24, fontWeight: '800' },
  chip: { borderRadius: 20, paddingHorizontal: 8, paddingVertical: 2 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16, marginTop: 10 },
  note: { marginHorizontal: 16, marginTop: 12, padding: 10, borderRadius: 10, fontSize: 14 },
  btns: { flexDirection: 'row', gap: 8, padding: 16 },
  btn: { flex: 1, height: 36, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  btnT: { fontWeight: '700', fontSize: 14.5 },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, height: 46, alignItems: 'center', justifyContent: 'center' },
  under: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 1.5 },
});
