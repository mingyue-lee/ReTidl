// One clip, full screen, as in TikTok: the video (native), the creator with a + to follow, like / comments / share
// on the right, a spinning disc for the sound, the name and caption (tap "more" for all of it) bottom left, a thin
// progress line. Tap pauses, double tap likes with a heart where you tapped; holding the left or right edge plays it at
// 2x while held, holding the middle (or the ... button) opens its menu. Sized like TikTok's, with shadows so the white
// shows on light videos too.
import { memo, useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, Easing, FlatList, PanResponder, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Alert } from '../lib/alert';
import * as Clipboard from 'expo-clipboard';
import { Text, TextInput } from './Txt';
import { router } from 'expo-router';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { solo as musicSolo } from '../lib/playing';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Reanimated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LANG, SERVER, url } from '../lib/config';
import { S, req } from '../lib/data';
import { staffCan } from '../lib/admin';
import { avatarUrl } from '../lib/format';
import { commentOpen, openPage, setCommenting } from '../lib/nav';
import { Avatar, Icon, Sheet, haptic } from './ui';
import MessageText from './MessageText';
import { Marks, Name } from './Name';
import ShareSheet from './ShareSheet';
import { t } from '../lib/i18n';
import { prefetchComments } from '../lib/clipcomments';

// boosting a clip with Dalga (the web app's window: public/js/clips.js openBoost); not on iPhone, where nothing can be
// sold outside Apple's in-app purchase
const CAN_BOOST = Platform.OS !== 'ios';

export const short = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace('.0', '') + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1).replace('.0', '') + (LANG === 'tr' ? 'B' : 'K') : String(n || 0));

function Heart({ x, y, onDone }) {
  const a = useState(() => new Animated.Value(0))[0];
  const [tilt] = useState(() => `${Math.round(Math.random() * 40 - 20)}deg`);
  useEffect(() => { Animated.sequence([Animated.spring(a, { toValue: 1, useNativeDriver: true, damping: 11, stiffness: 420, restDisplacementThreshold: 0.02, restSpeedThreshold: 0.5 }), Animated.timing(a, { toValue: 2, duration: 200, delay: 60, easing: Easing.in(Easing.quad), useNativeDriver: true })]).start(onDone); }, []);
  return (
    <Animated.View pointerEvents="none" style={{ position: 'absolute', left: x - 55, top: y - 60, opacity: a.interpolate({ inputRange: [0, 1, 2], outputRange: [0, 1, 0] }), transform: [{ translateY: a.interpolate({ inputRange: [0, 1, 2], outputRange: [10, 0, -70] }) }, { scale: a.interpolate({ inputRange: [0, 1, 2], outputRange: [0.3, 1, 1.25] }) }, { rotate: tilt }] }}>
      <Icon name="favorite" size={110} color="#fe2c55" />
    </Animated.View>
  );
}

/** a shadow under white icons and words, so they show on a light video too */
const Shade = ({ children }) => <View style={st.shade}>{children}</View>;

/** a button on the right: pops a little when pressed */
function Side({ onPress, children }) {
  const s = useState(() => new Animated.Value(1))[0];
  return (
    <Pressable onPress={onPress} onPressIn={() => Animated.spring(s, { toValue: 0.95, useNativeDriver: true, speed: 50 }).start()} onPressOut={() => Animated.spring(s, { toValue: 1, useNativeDriver: true, speed: 20, bounciness: 0 }).start()} style={st.act}>
      <Animated.View style={{ alignItems: 'center', transform: [{ scale: s }] }}>{children}</Animated.View>
    </Pressable>
  );
}

function Disc({ clip, spinning }) {
  const r = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    if (!spinning) return r.stopAnimation();
    const loop = Animated.loop(Animated.timing(r, { toValue: 1, duration: 4500, easing: Easing.linear, useNativeDriver: true }));
    r.setValue(0);
    loop.start();
    return () => loop.stop();
  }, [spinning]);
  return (
    <Animated.View style={[st.disc, { transform: [{ rotate: r.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }]}>
      <Image source={{ uri: clip.music?.cover ? url(clip.music.cover) : avatarUrl(clip.user) }} style={st.discImg} />
    </Animated.View>
  );
}

/**
 * "You reposted" over a clip, as TikTok shows it: a small white pill with the pictures of who reposted it (you, and
 * friends or people you follow) and the note one of them wrote. Only yours: tapping it lets you write or change your
 * note; with others on it, tapping it opens the list of who reposted it, with their notes (app/reposters.js).
 */
function Reposted({ clip, onNote }) {
  const others = clip.repostedBy || [];
  if (!clip.reposted && !others.length) return null;
  const people = [...(clip.reposted ? [{ user: S.me, text: clip.myRepostText || '', me: true }] : []), ...others];
  const first = people[0];
  const name = (p) => (p.me ? t('You') : p.user.displayName || p.user.username);
  const label = people.length === 1 ? t('{name} reposted', { name: name(first) })
    : people.length === 2 ? t('{a} and {b} reposted', { a: name(first), b: name(people[1]) })
      : t('{name} and {n} others reposted', { name: name(first), n: people.length - 1 });
  const note = people.find((p) => p.text)?.text;
  const open = () => {
    haptic.light();
    if (!others.length) return onNote();
    S.repostNote = onNote; // eslint-disable-line react-hooks/immutability -- (when it is tapped, for the list's own row)
    router.push({ pathname: '/reposters', params: { id: clip.id, list: JSON.stringify(people.map(({ user, text, me }) => ({ user, text, me }))) } });
  };
  return (
    <Reanimated.View entering={FadeIn.duration(180)}>
      <Pressable onPress={open} style={({ pressed }) => [st.repost, pressed && { transform: [{ scale: 0.96 }] }]}>
        <View style={{ flexDirection: 'row' }}>
          {people.slice(0, 3).map((p, i) => <View key={p.user.id} style={[st.repostPic, i > 0 && { marginLeft: -8 }]}><Avatar u={p.user} size={20} frame={false} /></View>)}
        </View>
        <View style={{ flexShrink: 1 }}>
          <Text style={st.repostText} numberOfLines={1}>{label}</Text>
          {note ? <Text style={st.repostNote} numberOfLines={2}>“{note}”</Text> : first.me ? <Text style={st.repostAdd}>{t('Add a note')}</Text> : null}
        </View>
        {first.me ? <Icon name="edit" size={13} color="#555" /> : null}
      </Pressable>
    </Reanimated.View>
  );
}

/** a photo post's photos side by side: swipe through them, as TikTok's photo posts (they don't move on by
 * themselves). Taps and holds work on it as on a video. */
function Photos({ clip, width, height, active, paused, onTap, onHold, onRelease, onIndex }) {
  const list = useRef(null);
  const at = useRef(0);
  const touched = useRef(0);
  const n = clip.photos.length;
  return (
    <FlatList
      ref={list}
      horizontal pagingEnabled bounces={false} showsHorizontalScrollIndicator={false}
      data={clip.photos} keyExtractor={(_, i) => String(i)}
      getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
      onScrollBeginDrag={() => { touched.current = Date.now(); }}
      onMomentumScrollEnd={(e) => { const i = Math.round(e.nativeEvent.contentOffset.x / width); at.current = i; touched.current = Date.now(); onIndex(i); }}
      renderItem={({ item }) => (
        <Pressable onPress={onTap} onLongPress={onHold} delayLongPress={320} onPressOut={onRelease} style={{ width, height }}>
          <Image source={{ uri: url(item) }} style={{ width, height }} contentFit="contain" transition={0} />
        </Pressable>
      )}
    />
  );
}

const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** the time bar: a thin line at the bottom; touch it and drag to move through the clip (the time shows over it) */
function TimeBar({ part, length, width, bottom, onSeek }) {
  const [drag, setDrag] = useState(null);
  const [now] = useState(() => ({ width, length, onSeek })); // (what the handlers below use: they stay the same)
  // eslint-disable-next-line react-hooks/immutability -- (read when dragged, not while drawing)
  Object.assign(now, { width, length, onSeek });
  const at = (g) => {
    const p = Math.max(0, Math.min(1, g.moveX / now.width));
    setDrag(p);
    now.onSeek(p * now.length);
  };
  // eslint-disable-next-line react-hooks/refs -- (the handlers run when dragged, not while drawing)
  const [pan] = useState(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e, g) => { haptic.select(); at({ moveX: g.x0 }); },
    onPanResponderMove: (e, g) => at(g),
    onPanResponderRelease: () => setDrag(null),
    onPanResponderTerminate: () => setDrag(null),
  }));
  const shown = drag ?? part;
  return (
    <View {...pan.panHandlers} style={[st.barTouch, { bottom }]}>
      {drag != null ? <Text style={st.barTime}>{mmss(drag * length)} / {mmss(length)}</Text> : null}
      <View style={[st.bar, drag != null && st.barDrag]}><View style={[st.barFill, drag != null && st.barFillDrag, { width: `${shown * 100}%` }]} /></View>
    </View>
  );
}

// Only one clip plays in the whole app at a time (and only its song): starting one stops whichever played before,
// whatever feed or screen it was in, so an old one can never go on playing under the new one.
let nowVideo = null, nowSong = null;
const solo = (which, p) => {
  const was = which === 'v' ? nowVideo : nowSong;
  if (was && was !== p) { try { was.pause(); } catch { /* released */ } }
  if (which === 'v') nowVideo = p; else nowSong = p;
};
const unsolo = (p) => { if (nowVideo === p) nowVideo = null; if (nowSong === p) nowSong = null; };

function ClipItem({ clip, active: chosen, near = true, shrunk, height, muted, setMuted, bottom = 0, onChange, feed, onFast }) {
  const { width, height: screen } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const src = clip.mp4 || clip.video;
  // (only the clip on screen and the ones right next to it load at all: the others have no video until they're close)
  const player = useVideoPlayer(src && near ? url(src) : null, (p) => { p.loop = true; p.muted = muted; p.timeUpdateEventInterval = 0.2; p.volume = clip.music ? clip.videoVolume ?? 1 : 1; });
  // the clip's song (picked in the editor): plays with it from the chosen part, paused and muted with it; a photo post
  // has only this sound (the web app's songPlayer, through /musicpreview so Deezer never sees who listens)
  const song = useVideoPlayer(clip.music && near ? url(`/musicpreview/${clip.music.id}.mp3`) : null, (p) => { p.loop = true; p.volume = clip.music?.volume ?? 0.8; });
  const [photo, setPhoto] = useState(0); // (which of a photo post's photos shows)
  const time = useEvent(player, 'timeUpdate', { currentTime: 0 });
  const [paused, setPaused] = useState(false);
  const [hearts, setHearts] = useState([]);
  const [more, setMore] = useState(false);
  const [fast, setFast] = useState(false); // (an edge is held: 2x)
  const [lock, setLock] = useState(''); // 2x: '' held, 'armed' (dragged down: let go to keep it), 'on' (kept)
  const touch = useRef(null); // (the finger on the clip: where it went down, whether it moved, the hold timer)
  const [menu, setMenu] = useState(false);
  const likeScale = useState(() => new Animated.Value(1))[0];
  const lastTap = useRef(0);
  const single = useRef(null);
  const started = useRef(0);
  const me = clip.user.id === S.me?.id;
  // the pixel check: the feed picked this clip, but it only plays while it really is on the screen right now, where it
  // should be (most of it inside the window, measured every 0.3 s); a clip off the screen, half scrolled away, or in
  // a screen or tab that isn't showing never plays, whatever the feed thinks
  const box = useRef(null);
  const [inView, setInView] = useState(true);
  useEffect(() => {
    if (!chosen) return;
    const check = () => box.current?.measureInWindow?.((x, y, w, h) => {
      const { width: W, height: H } = Dimensions.get('window');
      const vw = Math.max(0, Math.min(x + w, W) - Math.max(x, 0)), vh = Math.max(0, Math.min(y + h, H) - Math.max(y, 0));
      setInView(w > 0 && h > 0 && vw * vh >= 0.6 * w * h);
    });
    check();
    const tm = setInterval(check, 300);
    return () => clearInterval(tm);
  }, [chosen]);
  const active = chosen && inView;

  // (expo-video's player is changed directly: that is how it is meant to be used)
  // eslint-disable-next-line react-hooks/immutability
  useEffect(() => { if (player) player.muted = muted; if (song) song.muted = muted; }, [muted, player, song]);
  /* eslint-disable react-hooks/immutability -- (expo-video's players are changed directly) */
  useEffect(() => {
    // (expo-video gives a player even for no source, so it is the song that is checked)
    if (!song || !clip.music) return;
    const from = clip.music.start || 0;
    if (active && !paused) { if (!song.playing && (song.currentTime < from || song.currentTime === 0)) song.currentTime = from; solo('s', song); musicSolo(song); song.play(); }
    else { song.pause(); if (!chosen) song.currentTime = from; }
  }, [active, chosen, paused, song]);
  /* eslint-enable react-hooks/immutability */
  // the hard rule: a clip's video or song that starts playing while it isn't THE one allowed to play (the clip on the
  // screen, the last one told to play anywhere in the app) is stopped right away, whatever started it: a feed behind
  // another screen, a clip loading in below the one on screen, a player that picked up again after its video loaded
  const allowed = useRef(false);
  useEffect(() => { allowed.current = active && !paused; }, [active, paused]);
  useEffect(() => {
    const subs = [];
    for (const [p, kind] of [[player, 'v'], [song, 's']]) {
      if (!p) continue;
      subs.push(p.addListener('playingChange', ({ isPlaying }) => {
        if (!isPlaying) return;
        const owner = kind === 'v' ? nowVideo === p : nowSong === p;
        if (!owner || !allowed.current) { try { p.pause(); } catch { /* released */ } }
      }));
    }
    return () => subs.forEach((x) => x.remove());
  }, [player, song]);
  // (on screen for a moment: its comments are fetched, so opening them is instant)
  useEffect(() => {
    if (!active) return;
    const tm = setTimeout(() => prefetchComments(clip.id), 1200);
    return () => clearTimeout(tm);
  }, [active, clip.id]);
  /* eslint-disable react-hooks/immutability -- (expo-video's player is changed directly) */
  useEffect(() => {
    if (!player) return;
    if (active && !paused) { solo('v', player); if (!clip.music) { solo('s', null); musicSolo(null); } player.play(); if (!started.current) started.current = Date.now(); return; }
    player.pause();
    if (!chosen) {
      /* eslint-disable react-hooks/immutability, react-hooks/set-state-in-effect -- (the player is changed directly; a clip scrolled away starts over, unpaused) */
      // how much of it was watched (for the feed): parts of the clip's length
      // (a photo post has no length: its photos' time, 3.2 s each, so it counts as watched too and the feed moves on)
      const length = clip.duration || (clip.photos ? Math.max(4, clip.photos.length * 3.2) : 0);
      if (started.current && length) req('clips:view', { id: clip.id, watched: Math.min(3, (Date.now() - started.current) / 1000 / length), ...(clip.photos ? { seconds: (Date.now() - started.current) / 1000 } : {}) });
      started.current = 0;
      player.currentTime = 0;
      player.playbackRate = 1;
      setFast(false);
      setLock('');
      setPaused(false);
      /* eslint-enable react-hooks/immutability, react-hooks/set-state-in-effect */
    }
  }, [active, chosen, paused, player]);  
   

  useEffect(() => () => { for (const p of [player, song]) { try { p?.pause(); } catch { /* released */ } unsolo(p); } }, [player, song]);

  // a dislike: this clip goes to the back of the feed, and fewer like it (a like and a dislike can't both be on)
  const dislike = async () => {
    haptic.light();
    const on = !clip.disliked;
    onChange((c) => ({ ...c, disliked: on, dislikes: Math.max(0, (c.dislikes || 0) + (on === !!c.disliked ? 0 : on ? 1 : -1)), ...(on && c.liked ? { liked: false, likes: c.likes - 1 } : {}) }));
    const r = await req('clips:dislike', { id: clip.id, on });
    if (!r.error) onChange((c) => ({ ...c, ...r }));
  };
  const like = async (on = !clip.liked) => {
    haptic.light();
    if (on) Animated.sequence([Animated.spring(likeScale, { toValue: 1.18, useNativeDriver: true, speed: 60 }), Animated.spring(likeScale, { toValue: 1, useNativeDriver: true, speed: 16, bounciness: 0 })]).start();
    onChange((c) => ({ ...c, liked: on, likes: c.likes + (on === c.liked ? 0 : on ? 1 : -1), ...(on && c.disliked ? { disliked: false, dislikes: Math.max(0, (c.dislikes || 0) - 1) } : {}) }));
    const r = await req('clips:like', { id: clip.id, on });
    if (!r.error) onChange((c) => ({ ...c, ...r }));
  };
  const [sharing, setSharing] = useState(false);
  const [noting, setNoting] = useState(false); // (writing the note on my repost)
  const [note, setNote] = useState('');
  const saveNote = async () => {
    const text = note.trim().slice(0, 150);
    setNoting(false);
    onChange((c) => ({ ...c, myRepostText: text }));
    const r = await req('clips:repost', { id: clip.id, on: true, text });
    if (r.error) Alert.alert('ReTidl', t(r.error));
    else { haptic.success(); onChange((c) => ({ ...c, reposts: r.reposts, reposted: r.reposted, myRepostText: r.repostText ?? text })); }
  };
  const repost = async () => {
    const on = !clip.reposted;
    haptic[on ? 'success' : 'light']();
    onChange((c) => ({ ...c, reposted: on, reposts: (c.reposts || 0) + (on ? 1 : -1) }));
    const r = await req('clips:repost', { id: clip.id, on });
    if (!r.error) onChange((c) => ({ ...c, reposts: r.reposts, reposted: r.reposted, myRepostText: r.repostText || '' }));
  };
  // saving it for later (Menü → Saved clips; nobody else sees it)
  const save = async () => {
    const on = !clip.saved;
    haptic[on ? 'success' : 'light']();
    onChange((c) => ({ ...c, saved: on }));
    const r = await req('clips:save', { id: clip.id, on });
    if (r.error) { onChange((c) => ({ ...c, saved: !on })); Alert.alert('ReTidl', t(r.error)); }
  };
  const follow = async () => {
    haptic.success();
    onChange((c) => ({ ...c, following: true }));
    req('follow:set', { userId: clip.user.id, on: true });
  };
  const onTap = (e) => {
    const { locationX: x, locationY: y } = e.nativeEvent;
    const now = Date.now();
    if (now - lastTap.current < 260) {
      clearTimeout(single.current);
      lastTap.current = 0;
      setHearts((h) => [...h, { id: now, x, y }]);
      if (!clip.liked) like(true); else haptic.light();
      return;
    }
    lastTap.current = now;
    single.current = setTimeout(() => { haptic.select(); setPaused((p) => !p); }, 260);
  };
  // holding: the edges play at 2x while held, the middle opens the menu
  /* eslint-disable react-hooks/immutability -- (expo-video's player is changed directly) */
  const onHold = (e) => {
    const x = e.nativeEvent.locationX;
    haptic.medium();
    if (x < width * 0.28 || x > width * 0.72) { if (player) player.playbackRate = 2; setFast(true); } else setMenu(true);
  };
  const onRelease = () => { if (fast) { if (player) player.playbackRate = 1; setFast(false); setLock(''); } };
  const stopFast = () => { if (player) player.playbackRate = 1; setFast(false); setLock(''); onFast?.(false); };
  // the finger on the clip (instead of a Pressable, so it can move while 2x is held): a tap, a double tap, a hold
  // (edges: 2x while held, the middle: the menu), and while 2x is held, down and let go to keep 2x on
  const LOCK_DY = 90;
  const touchHandlers = {
    onStartShouldSetResponder: () => true,
    onResponderTerminationRequest: () => !touch.current?.fast,
    onResponderGrant: (e) => {
      const { pageX, pageY, locationX, locationY } = e.nativeEvent;
      const t0 = { x: pageX, y: pageY, lx: locationX, ly: locationY, moved: false, held: false, fast: false };
      touch.current = t0;
      t0.timer = setTimeout(() => {
        if (touch.current !== t0 || t0.moved) return;
        t0.held = true;
        if (lock === 'on') return; // (2x kept: holding does nothing more)
        const edge = t0.lx < width * 0.28 || t0.lx > width * 0.72;
        if (edge) { t0.fast = true; onFast?.(true); }
        onHold({ nativeEvent: { locationX: t0.lx } });
      }, 320);
    },
    onResponderMove: (e) => {
      const t0 = touch.current;
      if (!t0) return;
      const dx = e.nativeEvent.pageX - t0.x, dy = e.nativeEvent.pageY - t0.y;
      if (!t0.held && Math.hypot(dx, dy) > 10) { t0.moved = true; clearTimeout(t0.timer); }
      if (t0.fast) {
        const armed = dy > LOCK_DY;
        if (armed !== (lock === 'armed')) { haptic.select(); setLock(armed ? 'armed' : ''); }
      }
    },
    onResponderRelease: (e) => {
      const t0 = touch.current;
      touch.current = null;
      if (!t0) return;
      clearTimeout(t0.timer);
      if (t0.fast) {
        onFast?.(false);
        if (lock === 'armed') { haptic.success(); setLock('on'); } else stopFast();
        return;
      }
      if (t0.held || t0.moved) return;
      if (lock === 'on') { haptic.light(); return stopFast(); } // (a tap ends a kept 2x)
      onTap({ nativeEvent: { locationX: t0.lx, locationY: t0.ly } });
    },
    onResponderTerminate: () => { const t0 = touch.current; touch.current = null; if (t0) { clearTimeout(t0.timer); if (t0.fast) stopFast(); } },
  };
  /* eslint-enable react-hooks/immutability */
  const [reporting, setReporting] = useState(false);
  const report = () => setReporting(true);
  const length = player?.duration || clip.duration || 0;
  const progress = length ? Math.min(1, time.currentTime / length) : 0;
  // eslint-disable-next-line react-hooks/immutability -- (expo-video's player is changed directly)
  const seek = (s) => { if (player) player.currentTime = s; };
  // its comments are open: the clip moves up over the sheet, small, and what is drawn over it goes away
  const room = screen * 0.25 - insets.top - 6;
  const small = shrunk ? { transform: [
    { translateY: commentOpen.interpolate({ inputRange: [0, 1], outputRange: [0, insets.top + room / 2 - height / 2], extrapolate: 'clamp' }) },
    { scale: commentOpen.interpolate({ inputRange: [0, 1], outputRange: [1, room / height], extrapolate: 'clamp' }) },
  ] } : null;
  // (while 2x is held, what is drawn over the clip goes away; it comes back once let go)
  const over = fast && lock !== 'on' ? { opacity: 0 } : shrunk ? { opacity: commentOpen.interpolate({ inputRange: [0, 0.5], outputRange: [1, 0], extrapolate: 'clamp' }) } : null;
  const caption = clip.caption || '';

  return (
    <View ref={box} collapsable={false} style={{ width, height, backgroundColor: '#000', overflow: 'hidden' }}>
      {/* (the whole video, never cut: a clip that isn't phone-shaped gets black bars, as in other short-video apps) */}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, width, height }, small]}>
      {src ? <VideoView player={player} style={{ position: 'absolute', top: 0, left: 0, width, height }} contentFit="contain" nativeControls={false} allowsPictureInPicture={false} surfaceType="textureView" /> : null}
      </Animated.View>
      {/* (a photo post: its photos to swipe through, under the shade; they take the taps themselves) */}
      {!src && clip.photos ? (
        <Animated.View style={[{ position: 'absolute', top: 0, left: 0, width, height }, small]}>
          <Photos clip={clip} width={width} height={height} active={active} paused={paused} onTap={(e) => onTap(e)} onHold={(e) => onHold(e)} onRelease={() => onRelease()} onIndex={setPhoto} />
        </Animated.View>
      ) : null}
      {clip.photos?.length > 1 ? (
        <>
          <Animated.View pointerEvents="none" style={[st.dots, { bottom: bottom + 6 }, over]}>
            {clip.photos.map((_, i) => <View key={i} style={[st.pdot, i === photo && { backgroundColor: '#fff', width: 14 }]} />)}
          </Animated.View>
          {/* (it can be swiped: the count, with arrows to the sides there are more on) */}
          <Animated.View pointerEvents="none" style={[st.pcountRow, { top: insets.top + 54 }, over]}>
            <View style={st.pcount}>
              {photo > 0 ? <Icon name="chevron-left" size={15} color="#fff" /> : null}
              <Text style={st.pcountText}>{photo + 1}/{clip.photos.length}</Text>
              {photo < clip.photos.length - 1 ? <Icon name="chevron-right" size={15} color="#fff" /> : null}
            </View>
          </Animated.View>
        </>
      ) : null}
      {/* ⋯ at the top: the clip's menu */}
      <Animated.View style={[st.dotsBtn, { top: insets.top + 50 }, over]}>
        <Pressable onPress={() => { haptic.light(); setMenu(true); }} hitSlop={12}><Shade><Icon name="more-horiz" size={28} color="#fff" /></Shade></Pressable>
      </Animated.View>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, over]}>
        <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0.35)', 'transparent']} style={[st.grad, { top: 0, height: 140 }]} />
        <LinearGradient pointerEvents="none" colors={['transparent', 'rgba(0,0,0,0.25)', 'rgba(0,0,0,0.6)']} style={[st.grad, { bottom: 0, height: 320 }]} />
      </Animated.View>
      {src || !clip.photos ? <View style={StyleSheet.absoluteFill} {...touchHandlers} /> : null}
      {fast ? (
        <View pointerEvents="none" style={[st.fast, { top: insets.top + 60 }]}>
          <View style={[st.fastPill, lock === 'armed' && { backgroundColor: '#fff' }, lock === 'on' && st.fastOn]}>
            <Icon name={lock ? 'lock' : 'fast-forward'} size={16} color={lock === 'armed' ? '#000' : '#fff'} />
            <Text style={[st.fastText, lock === 'armed' && { color: '#000' }]}>{lock === 'on' ? t('2x locked') : '2x'}</Text>
          </View>
          <Text style={st.fastHint}>{lock === 'on' ? t('Tap to turn 2x off') : lock === 'armed' ? t('Let go to keep 2x on') : t('Drag down to keep 2x on')}</Text>
          {!lock ? <Icon name="keyboard-arrow-down" size={22} color="rgba(255,255,255,0.85)" /> : null}
        </View>
      ) : null}
      {paused ? <Reanimated.View entering={FadeIn.duration(140)} exiting={FadeOut.duration(120)} pointerEvents="none" style={[st.paused, { left: width / 2 - 40, top: height / 2 - 40 }]}><Icon name="play-arrow" size={80} color="rgba(255,255,255,0.7)" /></Reanimated.View> : null}
      {hearts.map((h) => <Heart key={h.id} x={h.x} y={h.y} onDone={() => setHearts((l) => l.filter((x) => x.id !== h.id))} />)}

      <Animated.View style={[st.side, { bottom: bottom + 10 }, over]}>
        <View style={{ marginBottom: 6 }}>
          <Pressable onPress={() => router.push(`/user/${clip.user.id}`)}><Shade><Avatar u={clip.user} size={48} ring="#fff" /></Shade></Pressable>
          {!me && !clip.following ? (
            <Pressable onPress={follow} hitSlop={8} style={st.plus}><Icon name="add" size={16} color="#fff" /></Pressable>
          ) : null}
        </View>
        <Side onPress={() => like()}>
          <Animated.View style={{ transform: [{ scale: likeScale }] }}><Shade><Icon name="favorite" size={38} color={clip.liked ? '#fe2c55' : '#fff'} /></Shade></Animated.View>
          <Text style={st.actN}>{short(clip.likes)}</Text>
        </Side>
        <Side onPress={() => { haptic.light(); setCommenting(clip.id, feed); router.push({ pathname: '/comments', params: { id: clip.id } }); }}>
          <Shade><Icon name="textsms" size={36} color="#fff" /></Shade>
          <Text style={st.actN}>{short(clip.comments)}</Text>
        </Side>
        <Side onPress={repost}>
          <Shade><Icon name="autorenew" size={35} color={clip.reposted ? '#2ee59d' : '#fff'} /></Shade>
          {clip.reposts ? <Text style={st.actN}>{short(clip.reposts)}</Text> : null}
        </Side>
        <Side onPress={save}>
          <Shade><Icon name="bookmark" size={34} color={clip.saved ? '#ffc21a' : '#fff'} /></Shade>
          <Text style={st.actN}>{t(clip.saved ? 'Saved' : 'Save')}</Text>
        </Side>
        <Side onPress={() => { haptic.light(); setSharing(true); }}>
          <Shade><Icon name="forward" size={36} color="#fff" /></Shade>
          <Text style={st.actN}>{t('Share')}</Text>
        </Side>
        <Disc clip={clip} spinning={active && !paused} />
      </Animated.View>

      <Animated.View style={[st.info, { bottom: bottom + 12 }, over]} pointerEvents="box-none">
        <Reposted clip={clip} onNote={() => { setNote(clip.myRepostText || ''); setNoting(true); }} />
        {clip.boosted ? <View style={st.boosted}><Icon name="rocket-launch" size={11} color="#fff" /><Text style={st.boostedText}>{t('Boosted')}</Text></View> : null}
        <Pressable onPress={() => router.push(`/user/${clip.user.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Name u={clip.user} style={st.user} />
          <Marks u={clip.user} size={17} />
        </Pressable>
        {caption ? (
          <Pressable onPress={() => setMore((m) => !m)}>
            <MessageText text={caption} style={st.caption} numberOfLines={more ? 12 : 2} onHashtag={(tag) => router.push({ pathname: '/tag', params: { tag } })} />
            {caption.length > 70 ? <Text style={st.more}>{more ? t('less') : `… ${t('more')}`}</Text> : null}
          </Pressable>
        ) : null}
        {clip.tagged?.length ? (
          <View style={st.tagged}>
            <Icon name="alternate-email" size={14} color="#fff" />
            <Text style={st.taggedText}>{t('with')} </Text>
            {clip.tagged.map((u, i) => <Pressable key={u.id} onPress={() => router.push(`/user/${u.id}`)} hitSlop={4}><Text style={[st.taggedText, { fontWeight: '800' }]}>@{u.username}{i < clip.tagged.length - 1 ? ', ' : ''}</Text></Pressable>)}
          </View>
        ) : null}
        {me && clip.boost ? (
          <View style={[st.boostNote, st.boostOn]}><Icon name="rocket-launch" size={14} color="#fff" /><Text style={st.boostNoteText}>{t('Boosted: {n} of {m} people', { n: clip.boost.n, m: clip.boost.people })}</Text></View>
        ) : me && clip.canBoost && CAN_BOOST ? (
          <Pressable onPress={() => { haptic.light(); openPage('clip-boost', clip.id); }} style={({ pressed }) => [st.boostNote, pressed && { opacity: 0.8 }]}>
            <Icon name="rocket-launch" size={14} color="#ffe08a" />
            <Text style={st.boostNoteText}>{t('This clip could have been way more popular if it was boosted.')} <Text style={st.boostNoteGo}>{t('Boost it')}</Text></Text>
          </Pressable>
        ) : null}
        {clip.music ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="music-note" size={16} color="#fff" />
            <Text style={st.music} numberOfLines={1}>{[clip.music.title || clip.music.name, clip.music.artist].filter(Boolean).join(' · ')}</Text>
          </View>
        ) : null}
      </Animated.View>
      <Sheet visible={noting} onClose={() => setNoting(false)} header={<Text style={st.noteTitle}>{t('Your repost')}</Text>}>
        <View style={{ gap: 12, paddingBottom: 10 }}>
          <TextInput value={note} onChangeText={setNote} placeholder={t('Add a note')} placeholderTextColor="#8a8a8a" maxLength={150} autoFocus multiline style={st.noteInput} keyboardAppearance="dark" />
          <Pressable onPress={saveNote} style={({ pressed }) => [st.noteSave, pressed && { opacity: 0.8 }]}><Text style={st.noteSaveText}>{t('Save')}</Text></Pressable>
        </View>
      </Sheet>
      <Sheet visible={reporting} onClose={() => setReporting(false)} title={t('Why are you reporting this clip?')} actions={[['nudity', 'Nudity', 'visibility-off'], ['violence', 'Violence', 'error-outline'], ['harassment', 'Harassment', 'block'], ['spam', 'Spam', 'not-interested'], ['lowquality', 'Low quality', 'thumb-down'], ['other', 'Another reason', 'more-horiz']].map(([k, label, icon]) => ({
        label: t(label), icon, onPress: async () => { const r = await req('clips:report', { id: clip.id, reason: k }); Alert.alert('ReTidl', r.error ? t(r.error) : t('Thanks, we will look at it.')); },
      }))} />
      <ShareSheet clip={clip} visible={sharing} onClose={() => setSharing(false)} onRepost={repost} onMenu={() => setTimeout(() => setMenu(true), 280)} />
      <Sheet visible={menu} onClose={() => setMenu(false)} actions={[
        { label: muted ? t('Sound on') : t('Mute'), icon: muted ? 'volume-up' : 'volume-off', onPress: () => setMuted(!muted) },
        { label: t('Copy link'), icon: 'link', onPress: () => { Clipboard.setStringAsync(`${SERVER}/clip/${clip.id}`); haptic.success(); } },
        { label: t('Share'), icon: 'ios-share', onPress: () => setSharing(true) },
        me && clip.canBoost && CAN_BOOST && { label: t('Boost'), icon: 'rocket-launch', onPress: () => openPage('clip-boost', clip.id) },
        src && { label: t('Turn into sticker'), icon: 'auto-awesome', onPress: () => router.push({ pathname: '/clipsticker', params: { id: clip.id, src, duration: String(clip.duration || 7) } }) },
        !me && { label: clip.disliked ? t('Remove dislike') : t('Dislike'), icon: 'thumb-down', onPress: dislike },
        !me && { label: t('Not interested'), icon: 'not-interested', onPress: () => { req('clips:skip', { id: clip.id }); haptic.light(); } },
        !me && { label: t('Report'), icon: 'flag', danger: true, onPress: report },
        (me || staffCan('clips')) && { label: me ? t('Delete') : t('Delete (staff)'), icon: 'delete', danger: true, onPress: () => Alert.alert(t('Delete this clip?'), me ? t('This cannot be undone.') : t('This removes it for everyone. It cannot be undone.'), [{ text: t('Cancel'), style: 'cancel' }, { text: t('Delete'), style: 'destructive', onPress: async () => { const r = await req('clips:delete', { id: clip.id }); if (r?.error) Alert.alert('ReTidl', t(r.error)); else if (!me) { haptic.success(); Alert.alert('ReTidl', t('Deleted.')); } } }]) },
      ].filter(Boolean)} />
      {src && length ? <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, over]}><TimeBar part={progress} length={length} width={width} bottom={bottom} onSeek={seek} /></Animated.View> : null}
    </View>
  );
}

const st = StyleSheet.create({
  grad: { position: 'absolute', left: 0, right: 0 },
  repost: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 5, paddingLeft: 6, paddingRight: 10, borderRadius: 14, backgroundColor: '#fff', maxWidth: '100%', shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  repostPic: { borderRadius: 12, borderWidth: 1.5, borderColor: '#fff' },
  repostText: { color: '#111', fontSize: 13, fontWeight: '700' },
  repostNote: { color: '#444', fontSize: 12.5 },
  repostAdd: { color: '#777', fontSize: 12 },
  noteTitle: { color: '#fff', fontSize: 17, fontWeight: '800', textAlign: 'center' },
  noteInput: { color: '#fff', fontSize: 16, minHeight: 80, padding: 12, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.08)', textAlignVertical: 'top' },
  noteSave: { height: 46, borderRadius: 14, backgroundColor: '#fe2c55', alignItems: 'center', justifyContent: 'center' },
  noteSaveText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  // (a shadow under every button and number, so they still show on a white video)
  shadow: { textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 1.5 } },
  // (TikTok's: a big soft play triangle with a shadow, no circle behind it)
  paused: { position: 'absolute', width: 80, height: 80, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 2 } },
  side: { position: 'absolute', right: 6, width: 60, alignItems: 'center', gap: 15 },
  shade: { shadowColor: '#000', shadowOpacity: 0.55, shadowRadius: 4, shadowOffset: { width: 0, height: 1.5 } },
  fast: { position: 'absolute', left: 0, right: 0, alignItems: 'center', gap: 6 },
  fastPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 16, height: 36, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.55)' },
  fastOn: { backgroundColor: 'rgba(254,44,85,0.85)' },
  fastText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  fastHint: { color: '#fff', fontSize: 13, fontWeight: '600', textShadowColor: 'rgba(0,0,0,0.7)', textShadowRadius: 4 },
  plus: { position: 'absolute', bottom: -9, alignSelf: 'center', width: 22, height: 22, borderRadius: 11, backgroundColor: '#fe2c55', alignItems: 'center', justifyContent: 'center' },
  act: { alignItems: 'center' },
  actN: { color: '#fff', fontSize: 12.5, fontWeight: '700', marginTop: 2, textShadowColor: 'rgba(0,0,0,0.85)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  disc: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#222', borderWidth: 8, borderColor: '#161616', alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  discImg: { width: 28, height: 28, borderRadius: 14 },
  info: { position: 'absolute', left: 12, right: 74, gap: 5 },
  boosted: { flexDirection: 'row', alignItems: 'center', gap: 3, alignSelf: 'flex-start', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.22)' },
  boostedText: { color: '#fff', fontSize: 10.5, fontWeight: '800', letterSpacing: 0.3, textTransform: 'uppercase' },
  boostNote: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', maxWidth: '100%', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: 'rgba(255,196,0,0.22)' },
  boostOn: { backgroundColor: 'rgba(255,255,255,0.16)' },
  boostNoteText: { color: '#ffe08a', fontSize: 13, flexShrink: 1 },
  boostNoteGo: { color: '#fff', fontWeight: '800', textDecorationLine: 'underline' },
  user: { color: '#fff', fontSize: 15.5, fontWeight: '800', textShadowColor: 'rgba(0,0,0,0.75)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  tagged: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 3, marginTop: 4 },
  taggedText: { color: '#fff', fontSize: 13.5, fontWeight: '600', textShadowColor: 'rgba(0,0,0,0.75)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  caption: { color: '#fff', fontSize: 14, lineHeight: 19, textShadowColor: 'rgba(0,0,0,0.75)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  more: { color: 'rgba(255,255,255,0.75)', fontSize: 14.5, fontWeight: '700', marginTop: 2 },
  music: { color: '#fff', fontSize: 13, flexShrink: 1, textShadowColor: 'rgba(0,0,0,0.75)', textShadowRadius: 4 },
  dots: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 4 },
  pcountRow: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  pcount: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 10, height: 26, borderRadius: 13, backgroundColor: 'rgba(0,0,0,0.45)' },
  pcountText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  dotsBtn: { position: 'absolute', right: 14 },
  pdot: { width: 5, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.45)' },
  barTouch: { position: 'absolute', left: 0, right: 0, height: 26, justifyContent: 'flex-end' },
  bar: { height: 2, backgroundColor: 'rgba(255,255,255,0.22)' },
  barDrag: { height: 6, borderRadius: 3 },
  barFill: { height: 2, backgroundColor: 'rgba(255,255,255,0.9)' },
  barFillDrag: { height: 6, borderRadius: 3, backgroundColor: '#fff' },
  barTime: { position: 'absolute', bottom: 18, alignSelf: 'center', color: '#fff', fontSize: 22, fontWeight: '800', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 6 },
});

// (drawn again only when its own things change: not on every scroll of the feed around it)
export default memo(ClipItem);
