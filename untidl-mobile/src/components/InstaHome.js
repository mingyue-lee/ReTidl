// NonUnified UI's Sosyal home (app/capp/index.js, when Menü → NonUnified UI is on): a photo app's home. The app's name
// at the top (+ to post, the heart for notifications), the stories in gradient rings, then the posts as a list of
// cards: the person, Follow and ⋯ over the picture (a photo post swipes sideways with its "1/5"; a video shows its
// picture and opens full screen in the clips player), the heart, comment, repost, send and save row, the likes, the
// caption and the comments link. Double tap a picture to like it (a heart pops). Pull to refresh; more load at the end.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, FlatList, Pressable, RefreshControl, ScrollView, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './Txt';
import { Avatar, Icon, haptic } from './ui';
import { C, SERVER, url } from '../lib/config';
import { S, req, useS } from '../lib/data';
import { uname } from '../lib/format';
import { playClips } from '../lib/nav';
import { t } from '../lib/i18n';

const RING = ['#feda75', '#fa7e1e', '#d62976', '#962fbf', '#4f5bd5'];
const short = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.0', '')}M` : n >= 1e4 ? `${Math.round(n / 1e3)}K` : String(n || 0));
const ago = (ts) => {
  const m = Math.max(1, Math.round((Date.now() - ts) / 60000));
  return m < 60 ? t('{n}m', { n: m }) : m < 1440 ? t('{n}h', { n: Math.round(m / 60) }) : t('{n}d', { n: Math.round(m / 1440) });
};

function Story({ g, mine, onPress }) {
  const fresh = g?.stories.some((x) => !x.seen);
  const u = g?.user || S.me;
  return (
    <Pressable onPress={() => { haptic.light(); onPress(); }} style={st.story}>
      {fresh ? <LinearGradient colors={RING} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={st.ring} /> : <View style={[st.ring, { backgroundColor: mine ? 'transparent' : C.line }]} />}
      <View style={st.ringIn}><Avatar u={u} size={70} frame={false} /></View>
      {mine && !g ? <View style={st.add}><Icon name="add" size={15} color="#fff" /></View> : null}
      <Text style={st.storyName} numberOfLines={1}>{mine ? t('Your story') : uname(u)}</Text>
    </Pressable>
  );
}

function Post({ c, list, index, onChange }) {
  const { width } = useWindowDimensions();
  const [page, setPage] = useState(0);
  const heart = useState(() => new Animated.Value(0))[0];
  const last = useRef(0);
  const pics = c.photos?.length ? c.photos : [c.thumb].filter(Boolean);
  const video = !c.photos?.length;
  const like = async (on = !c.liked) => {
    haptic.light();
    onChange({ ...c, liked: on, likes: c.likes + (on === c.liked ? 0 : on ? 1 : -1) });
    const r = await req('clips:like', { id: c.id, on });
    if (!r.error) onChange((x) => ({ ...x, ...r }));
  };
  const tap = () => {
    const now = Date.now();
    if (now - last.current < 280) {
      last.current = 0;
      if (!c.liked) like(true);
      heart.setValue(0);
      Animated.sequence([Animated.spring(heart, { toValue: 1, useNativeDriver: true, speed: 30, bounciness: 12 }), Animated.delay(350), Animated.timing(heart, { toValue: 0, duration: 200, useNativeDriver: true })]).start();
      return;
    }
    last.current = now;
    if (video) setTimeout(() => { if (last.current === now) playClips(list, index); }, 290);
  };
  const toggle = async (key, ev) => {
    const on = !c[key];
    haptic.light();
    onChange({ ...c, [key]: on, ...(key === 'reposted' ? { reposts: (c.reposts || 0) + (on ? 1 : -1) } : {}) });
    const r = await req(ev, { id: c.id, on });
    if (r.error) onChange((x) => ({ ...x, [key]: !on }));
  };
  const H = Math.round(width * 1.25);
  return (
    <View style={st.post}>
      <View style={st.head}>
        <Pressable onPress={() => router.push(`/user/${c.user.id}`)} style={st.who}>
          <Avatar u={c.user} size={34} frame={false} />
          <Text style={st.handle} numberOfLines={1}>{c.user.username}</Text>
        </Pressable>
        {!c.following && c.user.id !== S.me?.id ? (
          <Pressable onPress={() => { haptic.success(); onChange({ ...c, following: true }); req('follow:set', { userId: c.user.id, on: true }); }} style={st.follow}><Text style={st.followT}>{t('Follow')}</Text></Pressable>
        ) : null}
        <Pressable hitSlop={10} onPress={() => playClips(list, index)}><Icon name="more-horiz" size={24} color={C.strong} /></Pressable>
      </View>
      <View style={{ width, height: H, backgroundColor: '#000' }}>
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}>
          {pics.map((p, i) => (
            <Pressable key={p + i} onPress={tap}>
              <Image source={{ uri: url(p) }} style={{ width, height: H }} contentFit="cover" transition={120} />
            </Pressable>
          ))}
        </ScrollView>
        {pics.length > 1 ? <View style={st.count}><Text style={st.countT}>{page + 1}/{pics.length}</Text></View> : null}
        {video ? <View pointerEvents="none" style={st.reel}><Icon name="play-arrow" size={22} color="#fff" /></View> : null}
        <Animated.View pointerEvents="none" style={[st.pop, { opacity: heart, transform: [{ scale: heart.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }]}>
          <Icon name="favorite" size={110} color="#fff" />
        </Animated.View>
      </View>
      {pics.length > 1 ? <View style={st.dots}>{pics.slice(0, 10).map((_, i) => <View key={i} style={[st.dotP, i === page && { backgroundColor: '#0a84ff' }]} />)}</View> : null}
      <View style={st.acts}>
        <Pressable hitSlop={6} onPress={() => like()} style={st.act}><Icon name={c.liked ? 'favorite' : 'favorite-border'} size={27} color={c.liked ? '#ff3040' : C.strong} />{c.likes ? <Text style={st.actN}>{short(c.likes)}</Text> : null}</Pressable>
        <Pressable hitSlop={6} onPress={() => router.push({ pathname: '/comments', params: { id: c.id } })} style={st.act}><Icon name="chat-bubble-outline" size={25} color={C.strong} />{c.comments ? <Text style={st.actN}>{short(c.comments)}</Text> : null}</Pressable>
        <Pressable hitSlop={6} onPress={() => toggle('reposted', 'clips:repost')} style={st.act}><Icon name="repeat" size={26} color={c.reposted ? '#00ba7c' : C.strong} />{c.reposts ? <Text style={st.actN}>{short(c.reposts)}</Text> : null}</Pressable>
        <Pressable hitSlop={6} onPress={() => Share.share({ message: `${SERVER}/clips/${c.id}` }).catch(() => {})} style={st.act}><Icon name="send" size={24} color={C.strong} /></Pressable>
        <View style={{ flex: 1 }} />
        <Pressable hitSlop={6} onPress={() => toggle('saved', 'clips:save')}><Icon name={c.saved ? 'bookmark' : 'bookmark-border'} size={27} color={C.strong} /></Pressable>
      </View>
      {c.caption ? (
        <Text style={st.cap} numberOfLines={2}><Text style={st.capName}>{c.user.username} </Text>{c.caption}</Text>
      ) : null}
      {c.comments ? <Pressable onPress={() => router.push({ pathname: '/comments', params: { id: c.id } })}><Text style={st.more}>{t('View all {n} comments', { n: c.comments })}</Text></Pressable> : null}
      <Text style={st.time}>{ago(c.createdAt)}</Text>
    </View>
  );
}

export default function InstaHome() {
  const s = useS();
  const insets = useSafeAreaInsets();
  const [list, setList] = useState([]);
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const load = async (fresh = false) => {
    if (loading && !fresh) return;
    setLoading(true);
    const have = fresh ? [] : list;
    const r = await req('clips:feed', { exclude: have.map((c) => c.id).slice(-50) });
    setLoading(false);
    if (r.clips) setList(fresh ? r.clips : [...have, ...r.clips.filter((c) => !have.some((x) => x.id === c.id))]);
  };
  const loadStories = async () => { const r = await req('stories:list'); if (r.groups) setGroups(r.groups); };
  const live = s.ready && s.online;
  useEffect(() => { if (live) load(true); }, [live]); // eslint-disable-line react-hooks/exhaustive-deps, react-hooks/set-state-in-effect
  useFocusEffect(useCallback(() => { if (live) loadStories(); }, [live]));
  const refresh = async () => { setRefreshing(true); await Promise.all([load(true), loadStories()]); setRefreshing(false); };
  const mine = groups.find((g) => g.user.id === S.me?.id);
  const others = groups.filter((g) => g.user.id !== S.me?.id);
  const change = (i) => (next) => setList((l) => l.map((x, j) => (j === i ? (typeof next === 'function' ? next(x) : next) : x)));
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top }}>
      <View style={st.bar}>
        <Pressable hitSlop={10} onPress={() => { haptic.light(); router.push('/upload'); }}><Icon name="add" size={30} color={C.strong} /></Pressable>
        <View style={st.brand}><Text style={st.brandT}>ReTidl</Text><Icon name="expand-more" size={20} color={C.strong} /></View>
        <Pressable hitSlop={10} onPress={() => { haptic.light(); router.push('/notifs'); }}><Icon name="favorite-border" size={27} color={C.strong} /></Pressable>
      </View>
      <FlatList
        data={list}
        keyExtractor={(c) => c.id}
        renderItem={({ item, index }) => <Post c={item} list={list} index={index} onChange={change(index)} />}
        onEndReached={() => load()}
        onEndReachedThreshold={2}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.muted} />}
        ListHeaderComponent={(
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 8, gap: 6, paddingBottom: 10 }} style={st.storiesBox}>
            <Story g={mine} mine onPress={() => router.push(mine ? { pathname: '/story', params: { uid: S.me.id } } : '/storypost')} />
            {others.map((g) => <Story key={g.user.id} g={g} onPress={() => router.push({ pathname: '/story', params: { uid: g.user.id } })} />)}
          </ScrollView>
        )}
        ListFooterComponent={loading ? <ActivityIndicator color={C.muted} style={{ margin: 24 }} /> : <View style={{ height: 100 }} />}
      />
    </View>
  );
}

const st = StyleSheet.create({
  bar: { height: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  brandT: { color: C.strong, fontSize: 27, fontWeight: '800', fontStyle: 'italic', letterSpacing: -0.8 },
  storiesBox: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  story: { width: 84, alignItems: 'center', paddingTop: 4 },
  ring: { width: 82, height: 82, borderRadius: 41 },
  ringIn: { position: 'absolute', top: 4 + 3, width: 76, height: 76, borderRadius: 38, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  add: { position: 'absolute', top: 60, right: 6, width: 24, height: 24, borderRadius: 12, backgroundColor: '#0a84ff', borderWidth: 2.5, borderColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  storyName: { color: C.text, fontSize: 12, marginTop: 5, maxWidth: 80 },
  post: { paddingBottom: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 9 },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 0 },
  handle: { color: C.strong, fontWeight: '700', fontSize: 14.5, flexShrink: 1 },
  follow: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 8, backgroundColor: C.bg1 },
  followT: { color: C.strong, fontWeight: '700', fontSize: 14 },
  count: { position: 'absolute', top: 12, right: 12, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.6)' },
  countT: { color: '#fff', fontSize: 12.5, fontWeight: '700' },
  reel: { position: 'absolute', top: 12, right: 12, width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  pop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 4, marginTop: 8, marginBottom: -24 },
  dotP: { width: 6, height: 6, borderRadius: 3, backgroundColor: C.faint },
  acts: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 4 },
  act: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  actN: { color: C.strong, fontWeight: '600', fontSize: 14 },
  cap: { color: C.text, fontSize: 14.5, lineHeight: 20, paddingHorizontal: 12, marginTop: 4 },
  capName: { color: C.strong, fontWeight: '700' },
  more: { color: C.muted, fontSize: 14, paddingHorizontal: 12, marginTop: 4 },
  time: { color: C.faint, fontSize: 12, paddingHorizontal: 12, marginTop: 4 },
});
