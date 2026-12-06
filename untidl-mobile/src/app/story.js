// Stories, native, as Instagram shows them: full screen, a bar per story at the top filling as it plays, the person
// and how long ago. Tap the right side for the next one, the left for the one before, hold to pause, swipe down to
// close; after someone's last story come the next person's. A photo shows for 6 seconds, a video for its length;
// the song plays with it. At the bottom: a reply (it goes to your DM with them) and a heart; on your own, how many
// saw it and delete. Opened with ?uid= (whose stories to start with). A clip shared to a story plays in it; tapping
// its middle opens the clip (the sides still go to the next / the one before). Swiping up starts a reply; the plane
// sends the story to a chat (or anywhere, with the phone's share).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, KeyboardAvoidingView, Pressable, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Alert } from '../lib/alert';
import { Text, TextInput } from '../components/Txt';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { solo, useStopWhenAway } from '../lib/playing';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, IOS, SERVER, url } from '../lib/config';
import { S, req, sendMessage, sortedDMs } from '../lib/data';
import { channelTitle, uname } from '../lib/format';
import { Avatar, Icon, Sheet, haptic } from '../components/ui';
import { t } from '../lib/i18n';

const PHOTO_MS = 6000;
const ago = (ts) => { const m = Math.max(0, Math.floor((Date.now() - ts) / 60000)); return m < 1 ? t('now') : m < 60 ? `${m}${t('m')}` : `${Math.floor(m / 60)}${t('h')}`; };

/** a story's song: from the part that was picked, looping (lib: the web's songPlayer, stories.js) */
function useSong(music, playing) {
  const player = useVideoPlayer(music ? url(`/musicpreview/${music.id}.mp3`) : null, (p) => { p.loop = true; p.volume = music?.volume ?? 0.8; });
  const here = useStopWhenAway(player);
  /* eslint-disable react-hooks/immutability -- (expo-video's player is changed directly) */
  useEffect(() => {
    if (!player || !music) return;
    if (playing && here) { player.currentTime = music.start || 0; solo(player); player.play(); } else player.pause();
  }, [playing, here, music?.id]);
  /* eslint-enable react-hooks/immutability */
}

export default function Story() {
  const { uid } = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [groups, setGroups] = useState(null);
  const [g, setG] = useState(0);
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reply, setReply] = useState('');
  const [typing, setTyping] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [away, setAway] = useState(false); // (a clip opened from the story is in front: the story waits)
  useFocusEffect(useCallback(() => { setAway(false); return () => setAway(true); }, []));
  const [input, setInput] = useState(null);
  const progress = useState(() => new Animated.Value(0))[0];
  const drag = useState(() => new Animated.Value(0))[0];
  const anim = useRef(null);
  const left = useRef(0); // (ms left of this story when paused)

  useEffect(() => {
    req('stories:list').then((r) => {
      if (r.error || !r.groups?.length) return router.back();
      const at = Math.max(0, r.groups.findIndex((x) => x.user.id === uid));
      const first = r.groups[at].stories.findIndex((x) => !x.seen);
      setGroups(r.groups); setG(at); setI(first > 0 ? first : 0);
    });
  }, []);
  const group = groups?.[g];
  const story = group?.stories[i];
  const mine = story?.mine;
  // a clip shared to the story plays as its video (its mp4: what phones play)
  const clip = story?.clip && !story.clip.gone ? story.clip : null;
  const video = story?.video && !story.processing ? story.video : clip?.mp4 ? { src: clip.mp4, duration: clip.duration } : null;
  const player = useVideoPlayer(video ? url(video.src) : null, (p) => { p.loop = false; p.volume = story?.videoVolume ?? 1; });
  useSong(story?.music || clip?.music, !!story && !paused && !typing && !sharing && !away);

  const next = () => {
    if (!groups) return;
    if (i + 1 < group.stories.length) return setI(i + 1);
    if (g + 1 < groups.length) { setG(g + 1); setI(0); return; }
    router.back();
  };
  const prev = () => {
    if (i > 0) return setI(i - 1);
    if (g > 0) { setG(g - 1); setI(groups[g - 1].stories.length - 1); return; }
    run(true);
  };
  // the bar of this story fills over its time, then the next one comes
  /* eslint-disable react-hooks/immutability -- (the running animation and the time left are kept between draws) */
  const run = (fresh) => {
    anim.current?.stop();
    const total = video ? Math.max(1, (video.duration || 15)) * 1000 : PHOTO_MS;
    if (fresh) { progress.setValue(0); left.current = total; }
    anim.current = Animated.timing(progress, { toValue: 1, duration: left.current, easing: Easing.linear, useNativeDriver: false });
    anim.current.start(({ finished }) => { if (finished) next(); });
  };
  useEffect(() => {
    if (!story) return;
    if (!mine && !story.seen) { req('story:view', { id: story.id }); story.seen = true; } // eslint-disable-line react-hooks/immutability -- (the list's own copy)
    /* eslint-disable react-hooks/immutability -- (expo-video's player is changed directly) */
    if (player && video) { player.currentTime = 0; player.play(); }
    /* eslint-enable react-hooks/immutability */
    setPaused(false); // eslint-disable-line react-hooks/set-state-in-effect -- (a new story starts playing)
    run(true);
    return () => anim.current?.stop();
  }, [story?.id]);
  useEffect(() => {
    if (!story) return;
    if (paused || typing || sharing || away) {
      anim.current?.stop();
      progress.stopAnimation((v) => { const total = video ? Math.max(1, (video.duration || 15)) * 1000 : PHOTO_MS; left.current = (1 - v) * total; });
      player?.pause();
    } else { player?.play(); run(false); }
  }, [paused, typing, sharing, away]);
  /* eslint-enable react-hooks/immutability */

  const like = async () => {
    haptic.light();
    const on = !story.liked;
    story.liked = on; // eslint-disable-line react-hooks/immutability -- (the list's own copy)
    setGroups([...groups]);
    req('story:like', { id: story.id, on });
  };
  const send = async () => {
    const v = reply.trim();
    if (!v) return;
    setReply('');
    setTyping(false);
    const r = await req('story:reply', { id: story.id, text: v });
    if (r.error) Alert.alert('ReTidl', r.error); else haptic.success();
  };
  const remove = () => Alert.alert(t('Delete this story?'), t('This cannot be undone.'), [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Delete'), style: 'destructive', onPress: async () => { await req('story:delete', { id: story.id }); router.back(); } },
  ]);

  // tap: left third back, the rest on; hold: pause; drag down: close
  const openClip = () => { haptic.light(); setAway(true); router.push({ pathname: '/clipview', params: { id: clip.id } }); };
  // eslint-disable-next-line react-hooks/refs -- (the timer refs are used when tapped, not while drawing)
  const tap = Gesture.Tap().runOnJS(true).maxDuration(250).onEnd((e) => {
    if (clip && e.x > width * 0.3 && e.x < width * 0.7) return openClip(); // (a clip: its middle opens it)
    if (e.x < width / 3) prev(); else next();
  });
  const hold = Gesture.LongPress().runOnJS(true).minDuration(200).onStart(() => setPaused(true)).onEnd(() => setPaused(false)).onFinalize(() => setPaused(false));
  // down: close; up: reply (someone else's story)
  const pan = Gesture.Pan().runOnJS(true).activeOffsetY([-14, 14]).failOffsetX([-30, 30])
    .onUpdate((e) => drag.setValue(Math.max(0, e.translationY)))
    .onEnd((e) => {
      if (e.translationY < -60 || e.velocityY < -700) { drag.setValue(0); if (!mine) { haptic.light(); input?.focus(); } return; }
      if (e.translationY > 120 || e.velocityY > 900) { haptic.light(); router.back(); }
      else Animated.spring(drag, { toValue: 0, useNativeDriver: true, damping: 20, stiffness: 240 }).start();
    });
  const gestures = useMemo(() => Gesture.Exclusive(pan, hold, tap), [pan, hold, tap]);

  if (!group || !story) return <View style={{ flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color="#fff" /></View>;
  const shrink = drag.interpolate({ inputRange: [0, height], outputRange: [1, 0.75], extrapolate: 'clamp' });
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: 'transparent' }} behavior={IOS ? 'padding' : undefined}>
      <Stack.Screen options={{ headerShown: false }} />
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: drag.interpolate({ inputRange: [0, 400], outputRange: [1, 0.2], extrapolate: 'clamp' }) }]} />
      <GestureDetector gesture={gestures}>
        <Animated.View style={[st.card, { marginTop: insets.top, transform: [{ translateY: drag }, { scale: shrink }] }]}>
          {video ? <VideoView player={player} style={StyleSheet.absoluteFill} contentFit={clip ? 'contain' : 'cover'} nativeControls={false} />
            : clip ? <Image source={{ uri: url(clip.thumb) }} style={StyleSheet.absoluteFill} contentFit="contain" />
            : story.image ? <Image source={{ uri: url(story.image) }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} /> : null}
          {video && story.overlay ? <Image source={{ uri: url(story.overlay) }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
          {(story.stickers || []).map((x, k) => (
            <Image key={k} source={{ uri: x.url }} style={{ position: 'absolute', left: (x.x - x.w / 2) * width, top: `${x.y * 100}%`, width: x.w * width, height: x.w * width * x.ratio, transform: [{ translateY: -(x.w * width * x.ratio) / 2 }] }} contentFit="contain" />
          ))}
          <View style={st.shade} pointerEvents="none" />
          {/* the bars, one per story of this person */}
          <View style={st.bars} pointerEvents="none">
            {group.stories.map((x, k) => (
              <View key={x.id} style={st.barBack}>
                <Animated.View style={[st.barFill, { width: k < i ? '100%' : k > i ? '0%' : progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]} />
              </View>
            ))}
          </View>
          {clip ? (
            <Pressable onPress={openClip} style={st.clipPill}>
              <Avatar u={clip.user} size={22} frame={false} />
              <Text style={st.clipText} numberOfLines={1}>{t('Watch the clip')}{clip.user ? ` · ${uname(clip.user)}` : ''}</Text>
              <Icon name="play-arrow" size={18} color="#111" />
            </Pressable>
          ) : null}
          <View style={st.head}>
            <Pressable onPress={() => router.push(`/user/${group.user.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 9, flex: 1 }}>
              <Avatar u={group.user} size={34} frame={false} />
              <Text style={st.name} numberOfLines={1}>{mine ? t('Your story') : uname(group.user)}</Text>
              <Text style={st.ago}>{ago(story.createdAt)}</Text>
            </Pressable>
            {story.music ? <View style={st.song}><Icon name="music-note" size={13} color="#fff" /><Text style={st.songText} numberOfLines={1}>{story.music.name}</Text></View> : null}
            <Pressable onPress={() => router.back()} hitSlop={12} style={{ padding: 4 }}><Icon name="close" size={26} color="#fff" /></Pressable>
          </View>
        </Animated.View>
      </GestureDetector>
      <View style={[st.foot, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        {mine ? (
          <>
            <View style={st.views}><Icon name="visibility" size={18} color="#fff" /><Text style={st.viewsText}>{t('{n} views', { n: story.views || 0 })}</Text></View>
            <View style={{ flex: 1 }} />
            <Pressable onPress={() => setSharing(true)} hitSlop={10}><Icon name="send" size={23} color="#fff" /></Pressable>
            <Pressable onPress={remove} hitSlop={10}><Icon name="delete" size={24} color="#fff" /></Pressable>
          </>
        ) : (
          <>
            <TextInput ref={setInput} value={reply} onChangeText={setReply} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} placeholder={t('Reply to {name}…', { name: uname(group.user) })} placeholderTextColor="rgba(255,255,255,0.75)" style={st.reply} keyboardAppearance="dark" selectionColor={C.brand} returnKeyType="send" onSubmitEditing={send} />
            {reply.trim() ? (
              <Pressable onPress={send} hitSlop={10}><Icon name="send" size={25} color="#fff" /></Pressable>
            ) : (
              <>
                <Pressable onPress={like} hitSlop={10}><Icon name={story.liked ? 'favorite' : 'favorite-border'} size={28} color={story.liked ? '#fe2c55' : '#fff'} /></Pressable>
                <Pressable onPress={() => setSharing(true)} hitSlop={10}><Icon name="send" size={25} color="#fff" /></Pressable>
              </>
            )}
          </>
        )}
      </View>
      {/* sending the story: to a chat (its link shows as the story there), or anywhere with the phone's share */}
      <Sheet inline visible={sharing} onClose={() => { setSharing(false); }} actions={[
        ...sortedDMs().slice(0, 6).map((x) => ({ label: channelTitle(x), icon: x.type === 'group' ? 'people' : 'person', onPress: async () => { const r = await sendMessage(x.id, `${SERVER}/story/${story.id}`); if (!r?.error) haptic.success(); } })),
        { label: t('Share…'), icon: 'ios-share', onPress: () => Share.share({ message: `${SERVER}/story/${story.id}` }).catch(() => {}) },
      ]} />
    </KeyboardAvoidingView>
  );
}

const st = StyleSheet.create({
  clipPill: { position: 'absolute', alignSelf: 'center', bottom: 22, flexDirection: 'row', alignItems: 'center', gap: 7, paddingLeft: 6, paddingRight: 12, height: 36, borderRadius: 18, backgroundColor: '#fff', maxWidth: '80%' },
  clipText: { color: '#111', fontWeight: '700', fontSize: 14, flexShrink: 1 },
  card: { flex: 1, borderRadius: 14, overflow: 'hidden', backgroundColor: '#111' },
  shade: { position: 'absolute', left: 0, right: 0, top: 0, height: 110, backgroundColor: 'rgba(0,0,0,0.18)' },
  bars: { position: 'absolute', top: 8, left: 8, right: 8, flexDirection: 'row', gap: 4 },
  barBack: { flex: 1, height: 2.5, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.35)', overflow: 'hidden' },
  barFill: { height: 2.5, backgroundColor: '#fff' },
  head: { position: 'absolute', top: 20, left: 12, right: 8, flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { color: '#fff', fontWeight: '700', fontSize: 15, flexShrink: 1, textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 4 },
  ago: { color: 'rgba(255,255,255,0.75)', fontSize: 13.5, textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 4 },
  song: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: 120, paddingHorizontal: 8, height: 24, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.35)' },
  songText: { color: '#fff', fontSize: 12, fontWeight: '600', flexShrink: 1 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 14, paddingTop: 10 },
  reply: { flex: 1, height: 44, borderRadius: 22, borderWidth: 1, borderColor: 'rgba(255,255,255,0.45)', paddingHorizontal: 16, color: '#fff', fontSize: 15.5 },
  views: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  viewsText: { color: '#fff', fontWeight: '600' },
});
