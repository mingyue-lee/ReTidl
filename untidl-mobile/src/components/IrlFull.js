// IRL full screen, like clips (server/irl.js): one post fills the screen, swipe up for the next. Its photos side by side
// (swipe; a counter and dots), double-tap to like, the heart / comments / ⋯ down the right, and at the bottom who posted
// it, the title, the caption (tap for all of it) and its song, which plays while the post is on screen (Deezer's preview
// through /musicpreview, like a clip's; tap the song to mute it). Used by Sosyal → IRL (app/capp/irl.js) and someone's
// IRL posts from their profile (app/irlview.js).
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer } from 'expo-video';
import Animated, { ZoomIn, ZoomOut } from 'react-native-reanimated';
import { router } from 'expo-router';
import { Alert } from '../lib/alert';
import { Text } from './Txt';
import { Avatar, Icon, haptic } from './ui';
import { Name } from './Name';
import { url } from '../lib/config';
import { onEvent, req } from '../lib/data';
import { solo, useStopWhenAway } from '../lib/playing';
import { staffCan } from '../lib/admin';
import { listTime } from '../lib/format';
import { t } from '../lib/i18n';

/** one post, the size of the screen */
export function IrlFull({ post, active, w, h, bottom = 0, onGone }) {
  const [p, setP] = useState(post);
  const [at, setAt] = useState(0);
  const [heart, setHeart] = useState(false);
  const [more, setMore] = useState(false);
  const [muted, setMuted] = useState(false);
  const lastTap = useRef(0);
  useEffect(() => onEvent('comments:count', (x) => { if (x.kind === 'irl' && x.id === p.id) setP((y) => ({ ...y, comments: Math.max(0, y.comments + x.d) })); }), [p.id]);
  // the song: only while this post is the one on screen
  const song = useVideoPlayer(active && p.music ? url(`/musicpreview/${p.music.id}.mp3`) : null, (pl) => {
    pl.loop = true; pl.volume = p.music?.volume ?? 0.8; pl.currentTime = p.music?.start || 0; solo(pl); pl.play();
  });
  useStopWhenAway(song);
  // (expo-video's player is changed directly: that is how it is meant to be used)
  // eslint-disable-next-line react-hooks/immutability
  useEffect(() => { if (song) song.muted = muted; }, [muted, song]);

  const like = async (only) => {
    if (only && p.liked) return;
    haptic.light();
    setP((x) => ({ ...x, liked: !x.liked, likes: x.likes + (x.liked ? -1 : 1) }));
    const r = await req('irl:like', { id: p.id });
    if (!r.error) setP((x) => ({ ...x, liked: r.liked, likes: r.likes }));
  };
  const tap = () => {
    const now = Date.now();
    if (now - lastTap.current < 300) { like(true); setHeart(true); setTimeout(() => setHeart(false), 700); }
    lastTap.current = now;
  };
  const remove = () => Alert.alert(t('Delete IRL post'), t('This removes the post for everyone. It cannot be undone.'), [{ text: t('Cancel'), style: 'cancel' }, { text: t('Delete'), style: 'destructive', onPress: async () => { const r = await req('irl:delete', { id: p.id }); if (r.error) return Alert.alert('IRL', t(r.error)); haptic.success(); onGone?.(p.id); } }]);
  const report = () => Alert.alert(t('Report this post'), t("What's wrong?"), [
    ...[['inappropriate', 'Nudity or sexual'], ['harassment', 'Bullying or mean'], ['impersonation', "It's not them / someone else's photo"], ['other', 'Something else']].map(([cat, l]) => ({
      text: t(l), onPress: async () => { await req('irl:report', { id: p.id }); req('report:create', { type: 'user', userId: p.user.id, field: 'profile', category: cat, irlId: p.id, details: `IRL post ${p.id}` }); onGone?.(p.id); Alert.alert('IRL', t("Thanks. You won't see it again, and ReTidl staff will look at it.")); },
    })),
    { text: t('Cancel'), style: 'cancel' },
  ]);
  const menu = () => Alert.alert(t('IRL post'), '', [
    ...(p.mine ? [{ text: t('Delete'), style: 'destructive', onPress: remove }]
      : [{ text: t('Report'), style: 'destructive', onPress: report }, ...(staffCan('ban') || staffCan('deleteMessages') ? [{ text: t('Delete (staff)'), style: 'destructive', onPress: remove }] : [])]),
    { text: t('Cancel'), style: 'cancel' },
  ]);

  return (
    <View style={{ width: w, height: h, backgroundColor: '#000' }}>
      <FlatList data={p.photos} horizontal pagingEnabled showsHorizontalScrollIndicator={false} keyExtractor={(x, i) => x + i}
        onMomentumScrollEnd={(e) => setAt(Math.round(e.nativeEvent.contentOffset.x / w))}
        renderItem={({ item }) => (
          <Pressable onPress={tap} style={{ width: w, height: h }}>
            {/* (the photo blurred behind it, so a wide photo doesn't sit on black bars) */}
            <Image source={{ uri: url(item) }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={40} />
            <Image source={{ uri: url(item) }} style={StyleSheet.absoluteFill} contentFit="contain" transition={150} />
          </Pressable>
        )} />
      {heart ? <Animated.View entering={ZoomIn.springify().damping(8)} exiting={ZoomOut} pointerEvents="none" style={st.bigHeart}><Icon name="favorite" size={110} color="#fff" /></Animated.View> : null}
      <LinearGradient pointerEvents="none" colors={['transparent', 'rgba(0,0,0,0.75)']} style={[st.shade, { height: h * 0.45 }]} />
      {p.photos.length > 1 ? (
        <View pointerEvents="none" style={[st.dots, { top: h * 0.12 }]}>
          {p.photos.map((_, i) => <View key={i} style={[st.dot, i === at && st.dotOn]} />)}
        </View>
      ) : null}

      {/* down the right */}
      <View style={[st.rail, { bottom: bottom + 110 }]}>
        <Pressable onPress={() => router.push(`/user/${p.user.id}`)} hitSlop={6}><Avatar u={p.user} size={46} frame={false} /></Pressable>
        <Pressable onPress={() => like(false)} hitSlop={8} style={st.railBtn}><Icon name={p.liked ? 'favorite' : 'favorite-border'} size={34} color={p.liked ? '#ff3b5c' : '#fff'} /><Text style={st.railN}>{p.likes || ''}</Text></Pressable>
        <Pressable onPress={() => router.push({ pathname: '/comments', params: { id: p.id, kind: 'irl', owner: p.user.id } })} hitSlop={8} style={st.railBtn}><Icon name="chat-bubble" size={31} color="#fff" /><Text style={st.railN}>{p.comments || ''}</Text></Pressable>
        <Pressable onPress={menu} hitSlop={8} style={st.railBtn}><Icon name="more-horiz" size={32} color="#fff" /></Pressable>
      </View>

      {/* at the bottom */}
      <View style={[st.info, { bottom: bottom + 18 }]}>
        <Pressable onPress={() => router.push(`/user/${p.user.id}`)} style={st.who}>
          <Name u={p.user} style={st.name} numberOfLines={1} />
          <Text style={st.time}> · {listTime(p.at)}</Text>
        </Pressable>
        {p.title ? <Text style={st.title} numberOfLines={2}>{p.title}</Text> : null}
        {p.caption ? <Pressable onPress={() => setMore((v) => !v)}><Text style={st.caption} numberOfLines={more ? 12 : 2}>{p.caption}</Text></Pressable> : null}
        {p.music ? (
          <Pressable onPress={() => { haptic.select(); setMuted((v) => !v); }} style={st.song}>
            <Icon name={muted ? 'volume-off' : 'music-note'} size={16} color="#fff" />
            <Text style={st.songText} numberOfLines={1}>{p.music.name}{p.music.artist ? ` · ${p.music.artist}` : ''}</Text>
            {p.music.icon ? <Image source={{ uri: url(p.music.icon) }} style={st.songArt} /> : null}
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** posts one under another, a screen each; `onMore` near the end; `start`: the post to open at */
export function IrlPager({ posts, onMore, onGone, start, bottom = 0, header, empty }) {
  const [box, setBox] = useState(null); // { w, h }
  const [active, setActive] = useState(start || posts?.[0]?.id || null);
  // (FlatList wants the same function every time: made once)
  const [onView] = useState(() => ({ viewableItems }) => { const v = viewableItems.find((x) => x.isViewable); if (v) setActive(v.item.id); });
  const first = Math.max(0, posts.findIndex((p) => p.id === start));
  const layout = useCallback((_, i) => ({ length: box?.h || 0, offset: (box?.h || 0) * i, index: i }), [box]);
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }} onLayout={(e) => { const { width, height } = e.nativeEvent.layout; setBox((b) => (b && b.w === width && b.h === height ? b : { w: width, h: height })); }}>
      {!box ? <ActivityIndicator color="#fff" style={{ marginTop: 120 }} /> : posts.length ? (
        <FlatList
          data={posts}
          keyExtractor={(p) => p.id}
          pagingEnabled
          showsVerticalScrollIndicator={false}
          initialScrollIndex={first}
          getItemLayout={layout}
          windowSize={3}
          initialNumToRender={2}
          maxToRenderPerBatch={2}
          onViewableItemsChanged={onView}
          viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
          onEndReached={onMore}
          onEndReachedThreshold={1.5}
          decelerationRate="fast"
          renderItem={({ item }) => <IrlFull post={item} active={item.id === active} w={box.w} h={box.h} bottom={bottom} onGone={onGone} />}
        />
      ) : empty}
      {header}
    </View>
  );
}

const st = StyleSheet.create({
  bigHeart: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
  shade: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  dots: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 5 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.45)' },
  dotOn: { backgroundColor: '#fff', width: 18 },
  rail: { position: 'absolute', right: 10, alignItems: 'center', gap: 20 },
  railBtn: { alignItems: 'center', gap: 2 },
  railN: { color: '#fff', fontWeight: '800', fontSize: 13.5, textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 },
  info: { position: 'absolute', left: 14, right: 80, gap: 6 },
  who: { flexDirection: 'row', alignItems: 'center' },
  name: { color: '#fff', fontSize: 16, fontWeight: '900' },
  time: { color: 'rgba(255,255,255,0.75)', fontSize: 13 },
  title: { color: '#fff', fontSize: 21, fontWeight: '900', lineHeight: 26, textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 4 },
  caption: { color: 'rgba(255,255,255,0.92)', fontSize: 14.5, lineHeight: 20 },
  song: { flexDirection: 'row', alignItems: 'center', gap: 7, alignSelf: 'flex-start', maxWidth: '100%', paddingLeft: 10, paddingRight: 4, height: 30, borderRadius: 15, backgroundColor: 'rgba(0,0,0,0.45)' },
  songText: { color: '#fff', fontWeight: '700', fontSize: 13, flexShrink: 1 },
  songArt: { width: 22, height: 22, borderRadius: 11 },
});
