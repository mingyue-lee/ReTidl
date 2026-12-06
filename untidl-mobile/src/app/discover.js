// Keşfet (Discover servers), native: public servers as cards (banner, icon, name, what it is, who's online), a search,
// and Join (or Go to server). The same list as the web app's (server discover:list / discover:join).
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { Alert } from '../lib/alert';
import { useRefresh } from '../lib/refresh';
import { Text } from '../components/Txt';
import { Stack, router } from 'expo-router';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, url } from '../lib/config';
import { S, changed, req, useS } from '../lib/data';
import { Icon, SearchBox, haptic } from '../components/ui';
import MessageText from '../components/MessageText';
import { t } from '../lib/i18n';

function Card({ x }) {
  const s = useS();
  const [busy, setBusy] = useState(false);
  const joined = !!s.servers[x.id];
  const go = async () => {
    haptic.light();
    if (!joined) {
      setBusy(true);
      const r = await req('discover:join', { serverId: x.id });
      setBusy(false);
      if (r.error) return Alert.alert('ReTidl', r.error);
      haptic.success();
    }
    S.goServer = x.id; // (the Servers tab opens it: app/(tabs)/servers)
    changed();
    router.navigate('/servers');
  };
  return (
    // (a boosted server is "Highlighted": higher up, with a pink edge and the label over its picture)
    <View style={[st.card, (x.highlighted || x.featured) && st.hl]}>
      <View style={st.art}>
        {x.banner || x.icon ? <Image source={{ uri: url(x.banner || x.icon) }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={x.banner ? 0 : 20} transition={150} /> : null}
        {x.highlighted || x.featured ? <View style={st.hlTag}><Icon name="diamond" size={12} color={BOOST} /><Text style={st.hlText}>{t('Highlighted')}</Text></View> : null}
      </View>
      <View style={st.icon}>
        {x.icon ? <Image source={{ uri: url(x.icon) }} style={{ width: 52, height: 52, borderRadius: 16 }} /> : <Text style={st.iconText}>{(x.name || '?').slice(0, 2)}</Text>}
      </View>
      <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={st.name} numberOfLines={1}>{x.name}</Text>
          {x.official ? <Icon name="verified" size={16} color={C.brand} /> : null}
        </View>
        {x.description ? <MessageText text={x.description} style={st.desc} numberOfLines={2} /> : null}
        <View style={st.foot}>
          <View style={[st.dot, { backgroundColor: C.green }]} /><Text style={st.count}>{t('{n} Online', { n: x.online })}</Text>
          <View style={[st.dot, { backgroundColor: C.faint }]} /><Text style={st.count}>{t('{n} Members', { n: x.members })}</Text>
          <View style={{ flex: 1 }} />
          <Pressable onPress={go} disabled={busy} style={({ pressed }) => [st.join, joined && { backgroundColor: C.bg1 }, (pressed || busy) && { opacity: 0.7 }]}>
            {busy ? <ActivityIndicator color={C.onBrand} size="small" /> : <Text style={[st.joinText, joined && { color: C.strong }]}>{t(joined ? 'Go to server' : 'Join')}</Text>}
          </Pressable>
        </View>
      </View>
    </View>
  );
}

export default function Discover() {
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState('');
  const [list, setList] = useState(null);
  const asked = useRef(0);
  const [refreshing, onRefresh] = useRefresh(() => req('discover:list', { q: q.trim() }).then((r) => !r.error && setList(r.servers)));
  useEffect(() => {
    const n = ++asked.current;
    const tm = setTimeout(() => req('discover:list', { q: q.trim() }).then((r) => { if (n === asked.current) setList(r.error ? [] : r.servers); }), q ? 250 : 0);
    return () => clearTimeout(tm);
  }, [q]);
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{ headerShown: true, title: t('Discover'), headerBackButtonDisplayMode: 'minimal', headerStyle: { backgroundColor: C.bg }, headerTintColor: C.strong, headerShadowVisible: false }} />
      <SearchBox value={q} onChangeText={setQ} placeholder={t('Search servers…')} style={{ marginTop: 6 }} />
      {list ? (
        <FlatList
          data={list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.muted} />}
          keyExtractor={(x) => x.id}
          renderItem={({ item }) => <Card x={item} />}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 20, gap: 14 }}
          keyboardDismissMode="on-drag"
          ListEmptyComponent={<Text style={st.empty}>{t(q ? 'No public server matches that.' : 'There are no public servers yet.')}</Text>}
        />
      ) : <ActivityIndicator color={C.muted} style={{ marginTop: 40 }} />}
    </View>
  );
}

const BOOST = '#ff73fa'; // (the web app's --boost)
const st = StyleSheet.create({
  hl: { borderWidth: 1.5, borderColor: BOOST, shadowColor: BOOST, shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 2 } },
  hlTag: { position: 'absolute', top: 8, left: 8, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, height: 24, borderRadius: 12, backgroundColor: 'rgba(20,20,24,0.78)' },
  hlText: { color: BOOST, fontSize: 12, fontWeight: '800' },
  card: { borderRadius: 18, backgroundColor: C.bg2, overflow: 'hidden' },
  art: { height: 96, backgroundColor: C.bg1 },
  icon: { width: 60, height: 60, borderRadius: 20, backgroundColor: C.bg2, marginTop: -30, marginLeft: 14, marginBottom: 6, alignItems: 'center', justifyContent: 'center' },
  iconText: { color: C.strong, fontWeight: '800', fontSize: 18 },
  name: { color: C.strong, fontSize: 17, fontWeight: '800', flexShrink: 1 },
  desc: { color: C.muted, fontSize: 14, lineHeight: 19 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  count: { color: C.muted, fontSize: 12.5, marginRight: 6 },
  join: { height: 34, paddingHorizontal: 16, borderRadius: 17, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center', minWidth: 70 },
  joinText: { color: C.onBrand, fontWeight: '700', fontSize: 14 },
  empty: { color: C.muted, textAlign: 'center', marginTop: 40, paddingHorizontal: 30 },
});
