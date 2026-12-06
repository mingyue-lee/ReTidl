// Art (server/art.js). Without ?userId: Sosyal's Art (the palette next to the bell) with two tabs: Art, a For You feed of
// art (one piece at a time, full width, scrolling on and on: art:fyp), and Commissions (what artists sell: art:offers).
// With ?userId: someone's full art page (their commissions and all their art; ?piece opens one big).
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, RefreshControl, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Alert } from '../lib/alert';
import { Text } from '../components/Txt';
import { Avatar, Icon, haptic } from '../components/ui';
import { Name } from '../components/Name';
import { OfferCard } from '../components/ArtSection';
import { C, SERVER, url } from '../lib/config';
import { S, onEvent, req } from '../lib/data';
import { listTime } from '../lib/format';
import { staffCan } from '../lib/admin';
import { t } from '../lib/i18n';

const canDelete = (p) => p.user.id === S.me?.id || staffCan('ban') || staffCan('deleteMessages');
const REASONS = [['inappropriate', 'Nudity or sexual'], ['copyright', "Stolen / someone else's art"], ['harassment', 'Bullying or mean'], ['other', 'Something else']];
/** report a piece: hidden for you at once; staff get a ticket (3 reports hide it for everyone) */
const askReport = (p, gone) => Alert.alert(t('Report this art'), t("What's wrong?"), [
  ...REASONS.map(([cat, l]) => ({ text: t(l), onPress: async () => {
    const x = await req('art:piece:report', { id: p.id });
    if (x.error) return Alert.alert('ReTidl', t(x.error));
    req('report:create', { type: 'user', userId: p.user.id, field: 'profile', category: cat === 'copyright' ? 'other' : cat, artPieceId: p.id, details: `Art ${p.id}${cat === 'copyright' ? ' (stolen art)' : ''}` });
    gone(p.id);
    Alert.alert('ReTidl', t("Thanks. You won't see it again, and ReTidl staff will look at it."));
  } })),
  { text: t('Cancel'), style: 'cancel' },
]);
/** ⋯ on a piece: Report (not yours), Delete (yours, or staff) */
const pieceMenu = (p, gone) => {
  const mine = p.user.id === S.me?.id;
  if (mine) return askDelete(p, gone);
  Alert.alert(t('Art'), '', [
    { text: t('Report'), style: 'destructive', onPress: () => askReport(p, gone) },
    ...(canDelete(p) ? [{ text: t('Delete (staff)'), style: 'destructive', onPress: () => askDelete(p, gone) }] : []),
    { text: t('Cancel'), style: 'cancel' },
  ]);
};
const askDelete = (p, gone) => Alert.alert(t('Delete this art?'), t('It is removed for everyone.'), [
  { text: t('Cancel'), style: 'cancel' },
  { text: t('Delete'), style: 'destructive', onPress: async () => { const x = await req('art:delete', { id: p.id }); if (x.error) return Alert.alert('ReTidl', t(x.error)); gone(p.id); } },
]);

/** one piece in the For You feed: who, the art full width, the caption */
function FeedPiece({ p: start, width, onGone }) {
  const [ratio, setRatio] = useState(1.25);
  const [p, setP] = useState(start);
  const lastTap = useRef(0);
  useEffect(() => onEvent('comments:count', (x) => { if (x.kind === 'art' && x.id === p.id) setP((y) => ({ ...y, comments: Math.max(0, y.comments + x.d) })); }), [p.id]);
  const like = async (only) => {
    if (only && p.liked) return;
    haptic.light();
    setP((x) => ({ ...x, liked: !x.liked, likes: x.likes + (x.liked ? -1 : 1) }));
    const r = await req('art:like', { id: p.id });
    if (!r.error) setP((x) => ({ ...x, liked: r.liked, likes: r.likes }));
  };
  const repost = async () => {
    if (p.user.id === S.me?.id) return;
    haptic.light();
    const r = await req('art:repost', { id: p.id });
    if (r.error) return Alert.alert('ReTidl', t(r.error));
    setP((x) => ({ ...x, reposted: r.reposted, reposts: r.reposts }));
  };
  const share = () => Share.share({ message: `${p.caption ? p.caption + ' ' : ''}${SERVER}/art/${p.id}` }).catch(() => {});
  const tap = () => { const now = Date.now(); if (now - lastTap.current < 300) like(true); lastTap.current = now; };
  return (
    <View style={st.piece}>
      <View style={st.pieceHead}>
        <Pressable onPress={() => router.push({ pathname: '/art', params: { userId: p.user.id } })} style={st.who}>
          <Avatar u={p.user} size={34} frame={false} />
          <View style={{ flexShrink: 1 }}><Name u={p.user} style={st.whoName} numberOfLines={1} /><Text style={st.time}>{listTime(p.at)}</Text></View>
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable onPress={() => pieceMenu(p, onGone)} hitSlop={10}><Icon name="more-horiz" size={22} color={C.muted} /></Pressable>
      </View>
      <Pressable onPress={tap}>
        <Image source={{ uri: url(p.photo) }} style={{ width, height: Math.min(width * 1.6, Math.max(width * 0.6, width * ratio)), backgroundColor: C.bg1 }} contentFit="contain" transition={150}
          onLoad={(e) => { const w = e.source?.width, h = e.source?.height; if (w && h) setRatio(h / w); }} />
      </Pressable>
      <View style={st.actions}>
        <Pressable onPress={() => like(false)} hitSlop={8} style={st.act}><Icon name={p.liked ? 'favorite' : 'favorite-border'} size={27} color={p.liked ? '#ff3b5c' : C.strong} />{p.likes ? <Text style={st.actN}>{p.likes}</Text> : null}</Pressable>
        <Pressable onPress={() => router.push({ pathname: '/comments', params: { id: p.id, kind: 'art', owner: p.user.id } })} hitSlop={8} style={st.act}><Icon name="chat-bubble-outline" size={25} color={C.strong} />{p.comments ? <Text style={st.actN}>{p.comments}</Text> : null}</Pressable>
        {p.user.id !== S.me?.id ? <Pressable onPress={repost} hitSlop={8} style={st.act}><Icon name="repeat" size={26} color={p.reposted ? C.green : C.strong} />{p.reposts ? <Text style={st.actN}>{p.reposts}</Text> : null}</Pressable> : p.reposts ? <View style={st.act}><Icon name="repeat" size={26} color={C.muted} /><Text style={st.actN}>{p.reposts}</Text></View> : null}
        <Pressable onPress={share} hitSlop={8} style={st.act}><Icon name="send" size={24} color={C.strong} /></Pressable>
      </View>

      {p.caption ? <Text style={st.caption}><Text style={st.capName}>{p.user.displayName || p.user.username} </Text>{p.caption}</Text> : null}
      <Pressable onPress={() => router.push({ pathname: '/art', params: { userId: p.user.id } })} style={st.more}><Text style={st.moreText}>{t('See their art and commissions')}</Text><Icon name="chevron-right" size={18} color={C.muted} /></Pressable>
    </View>
  );
}

/** Sosyal → Art: the two tabs */
function ArtHub() {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState('art');
  const [feed, setFeed] = useState(null);
  const [offers, setOffers] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const loading = useRef(false);
  const loadFeed = useCallback(async (fresh) => {
    if (loading.current) return;
    loading.current = true;
    const offset = fresh ? 0 : feed?.list.length || 0;
    const r = await req('art:fyp', { offset });
    loading.current = false;
    if (r.error) return setFeed((f) => f || { list: [], more: false });
    setFeed((f) => ({ list: fresh || !f ? r.pieces : [...f.list, ...r.pieces.filter((p) => !f.list.some((q) => q.id === p.id))], more: r.more }));
  }, [feed?.list.length]);
  const loadOffers = useCallback(async () => { const r = await req('art:offers'); setOffers(r.error ? [] : r.offers); }, []);
  useFocusEffect(useCallback(() => { if (!feed) loadFeed(true); loadOffers(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const refresh = async () => { setRefreshing(true); await (tab === 'art' ? loadFeed(true) : loadOffers()); setRefreshing(false); };
  const tabs = (
    <View style={st.tabs}>
      {[['art', 'Art', 'palette'], ['commissions', 'Commissions', 'waves']].map(([k, label, icon]) => (
        <Pressable key={k} onPress={() => { haptic.select(); setTab(k); }} style={[st.tab, tab === k && st.tabOn]}>
          <Icon name={icon} size={17} color={tab === k ? C.strong : C.muted} /><Text style={[st.tabText, tab === k && { color: C.strong }]}>{t(label)}</Text>
        </Pressable>
      ))}
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{ headerShown: true, title: t('Art'), headerBackButtonDisplayMode: 'minimal', headerStyle: { backgroundColor: C.bg }, headerTintColor: C.strong, headerShadowVisible: false,
        headerRight: () => <Pressable onPress={() => router.push(tab === 'art' ? '/artpost' : '/artoffer')} hitSlop={10}><Icon name="add-box" size={26} color={C.strong} /></Pressable> }} />
      {tabs}
      {tab === 'art' ? (
        !feed ? <ActivityIndicator style={{ marginTop: 60 }} color={C.muted} /> : (
          <FlatList
            data={feed.list}
            keyExtractor={(p) => p.id}
            renderItem={({ item }) => <FeedPiece p={item} width={width} onGone={(id) => setFeed((f) => ({ ...f, list: f.list.filter((x) => x.id !== id) }))} />}
            onEndReached={() => feed.more && loadFeed(false)}
            onEndReachedThreshold={1.5}
            refreshControl={<RefreshControl tintColor={C.muted} refreshing={refreshing} onRefresh={refresh} />}
            ListFooterComponent={feed.more ? <ActivityIndicator color={C.muted} style={{ margin: 24 }} /> : <View style={{ height: insets.bottom + 40 }} />}
            ListEmptyComponent={<View style={st.empty}><Icon name="palette" size={48} color={C.faint} /><Text style={st.emptyText}>{t('No art yet. Be the first to post yours!')}</Text><Pressable onPress={() => router.push('/artpost')} style={[st.btn, st.btnBrand]}><Text style={[st.btnText, { color: C.onBrand }]}>{t('Post art')}</Text></Pressable></View>}
          />
        )
      ) : (
        <FlatList
          data={offers || []}
          keyExtractor={(o) => o.id}
          contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: insets.bottom + 40 }}
          refreshControl={<RefreshControl tintColor={C.muted} refreshing={refreshing} onRefresh={refresh} />}
          ListHeaderComponent={(
            <View style={st.acts}>
              <Pressable onPress={() => router.push('/artoffer')} style={[st.btn, st.btnBrand]}><Icon name="add" size={17} color={C.onBrand} /><Text style={[st.btnText, { color: C.onBrand }]}>{t('Offer a commission')}</Text></Pressable>
              <Pressable onPress={() => router.push('/artorders')} style={st.btn}><Icon name="receipt-long" size={16} color={C.strong} /><Text style={st.btnText}>{t('My commissions')}</Text></Pressable>
            </View>
          )}
          renderItem={({ item: o }) => (
            <View>
              <Pressable onPress={() => router.push({ pathname: '/art', params: { userId: o.user.id } })} style={[st.who, { marginBottom: 6 }]}><Avatar u={o.user} size={26} frame={false} /><Name u={o.user} style={st.whoName} numberOfLines={1} /></Pressable>
              <OfferCard o={o} mine={o.user.id === S.me?.id} />
            </View>
          )}
          ListEmptyComponent={offers ? <View style={st.empty}><Icon name="waves" size={48} color={C.faint} /><Text style={st.emptyText}>{t('No commissions on offer yet. Offer yours!')}</Text></View> : <ActivityIndicator style={{ marginTop: 40 }} color={C.muted} />}
        />
      )}
    </View>
  );
}

/** someone's full art page */
function ArtPage({ userId, piece }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [r, setR] = useState(null);
  const [big, setBig] = useState(null);
  const opened = useRef(false);
  const load = useCallback(async () => {
    const x = await req('art:of', { userId, all: true });
    setR(x.error ? { pieces: [], offers: [] } : x);
    if (piece && !opened.current && !x.error) { opened.current = true; const p = x.pieces.find((y) => y.id === piece); if (p) setBig(p); }
  }, [userId, piece]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const self = userId === S.me?.id;
  const who = r?.pieces?.[0]?.user || r?.offers?.[0]?.user;
  const title = self ? t('Your Art') : who ? t("{name}'s art", { name: who.displayName || who.username }) : t('Art');
  const tile = (width - 4) / 3;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{ headerShown: true, title, headerBackButtonDisplayMode: 'minimal', headerStyle: { backgroundColor: C.bg }, headerTintColor: C.strong, headerShadowVisible: false }} />
      {!r ? <ActivityIndicator style={{ marginTop: 60 }} color={C.muted} /> : (
        <FlatList
          data={r.pieces}
          numColumns={3}
          keyExtractor={(p) => p.id}
          columnWrapperStyle={{ gap: 2 }}
          contentContainerStyle={{ gap: 2, paddingBottom: insets.bottom + 30 }}
          ListHeaderComponent={(
            <View>
              {r.offers.length ? <><Text style={st.h}>{t('Commissions')}</Text><View style={{ gap: 8, paddingHorizontal: 12 }}>{r.offers.map((o) => <OfferCard key={o.id} o={o} mine={self} />)}</View></> : null}
              <Text style={st.h}>{t('Art')}</Text>
            </View>
          )}
          renderItem={({ item: p }) => (
            <Pressable onPress={() => { haptic.light(); setBig(p); }} style={{ width: tile, height: tile, backgroundColor: C.bg2 }}>
              <Image source={{ uri: url(p.photo) }} style={StyleSheet.absoluteFill} contentFit="cover" transition={120} />
            </Pressable>
          )}
          ListEmptyComponent={<View style={st.empty}><Icon name="palette" size={48} color={C.faint} /><Text style={st.emptyText}>{t('No art yet.')}</Text></View>}
          ListFooterComponent={r.reposts?.length ? (
            <View>
              <Text style={st.h}>{t('Reposted')}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 2 }}>
                {r.reposts.map((p) => <Pressable key={p.id} onPress={() => setBig(p)} style={{ width: tile, height: tile, backgroundColor: C.bg2 }}><Image source={{ uri: url(p.photo) }} style={StyleSheet.absoluteFill} contentFit="cover" /></Pressable>)}
              </View>
            </View>
          ) : null}
        />
      )}
      <Modal visible={!!big} transparent animationType="fade" onRequestClose={() => setBig(null)}>
        {big ? (
          <View style={st.bigWrap}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setBig(null)} />
            <Image source={{ uri: url(big.photo) }} style={{ width, height: width * 1.25 }} contentFit="contain" />
            <View style={[st.bigBar, { paddingBottom: insets.bottom + 14 }]}>
              {big.caption ? <Text style={st.bigCaption}>{big.caption}</Text> : null}
              {canDelete(big) ? <Pressable onPress={() => askDelete(big, (id) => { setBig(null); setR((o) => ({ ...o, pieces: o.pieces.filter((y) => y.id !== id) })); })} style={st.del}><Icon name="delete" size={18} color="#ff6b6b" /><Text style={{ color: '#ff6b6b', fontWeight: '700' }}>{t('Delete')}</Text></Pressable> : null}
              {big.user.id !== S.me?.id ? <Pressable onPress={() => askReport(big, (id) => { setBig(null); setR((o) => ({ ...o, pieces: o.pieces.filter((y) => y.id !== id) })); })} style={st.del}><Icon name="flag" size={18} color="#ff6b6b" /><Text style={{ color: '#ff6b6b', fontWeight: '700' }}>{t('Report')}</Text></Pressable> : null}
            </View>
            <Pressable onPress={() => setBig(null)} hitSlop={12} style={[st.close, { top: insets.top + 10 }]}><Icon name="close" size={26} color="#fff" /></Pressable>
          </View>
        ) : null}
      </Modal>
    </View>
  );
}

export default function ArtScreen() {
  const { userId, piece } = useLocalSearchParams();
  return userId ? <ArtPage userId={String(userId)} piece={piece ? String(piece) : null} /> : <ArtHub />;
}

const st = StyleSheet.create({
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 44, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: C.strong },
  tabText: { color: C.muted, fontWeight: '800', fontSize: 15 },
  piece: { marginBottom: 18 },
  pieceHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '85%' },
  whoName: { color: C.strong, fontWeight: '800', fontSize: 14.5, flexShrink: 1 },
  time: { color: C.muted, fontSize: 12 },
  caption: { color: C.text, fontSize: 15, lineHeight: 21, paddingHorizontal: 12, paddingTop: 8 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 18, paddingHorizontal: 12, paddingTop: 10 },
  act: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  actN: { color: C.strong, fontWeight: '800', fontSize: 15 },
  capName: { color: C.strong, fontWeight: '800' },
  more: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 12, paddingTop: 6 },
  moreText: { color: C.muted, fontWeight: '600', fontSize: 13 },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 4 },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 38, borderRadius: 19, backgroundColor: C.bg2 },
  btnBrand: { backgroundColor: C.brand },
  btnText: { color: C.strong, fontWeight: '700', fontSize: 14 },
  h: { color: C.strong, fontWeight: '800', fontSize: 17, paddingHorizontal: 12, marginTop: 14, marginBottom: 8 },
  empty: { alignItems: 'center', gap: 12, padding: 40 },
  emptyText: { color: C.muted, textAlign: 'center' },
  bigWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.94)', justifyContent: 'center' },
  bigBar: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 14, gap: 8 },
  bigCaption: { color: '#fff', fontSize: 15, lineHeight: 20 },
  del: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  close: { position: 'absolute', right: 14 },
});
