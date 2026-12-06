// Posting in Sosyal, as Instagram's: two steps.
//  1. The editor: the post full screen, a song chip at the top (a suggested song until one is chosen, + to take it),
//     the tools in a row at the bottom (Audio, Text, Sticker, Filter, Edit), the chosen photos / video in a strip
//     with + to choose more, and Next. Words (Text) and GIFs (Sticker) are dragged where they go; the filter and the
//     light are shown on the post as they will look.
//  2. New post: a small preview, the caption (with the hashtags people use most, one tap to add), a song (suggested
//     ones in a row), tag friends, who can see it, downloads, and Share.
// A video goes as the web app's upload does (in pieces: sendVideo; the editor's choices in X-Clip-Edit: the server
// draws the words in (drawtext), lays the GIFs over it, and puts the filter and light in while converting:
// server/clips.js). Photos go one by one (clips:photo), then clips:photos:post (the song, the tags, who can see it).
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, FlatList, Modal, PanResponder, Pressable, ScrollView, StyleSheet, Switch, View, useWindowDimensions } from 'react-native';
import { Alert } from '../lib/alert';
import { KeyboardAvoidingView } from '../lib/keyboard';
import { Text, TextInput } from '../components/Txt';
import { Stack, router } from 'expo-router';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { askPhotos } from '../lib/photos';
import PlusTypes from '../components/PlusTypes';
import { useVideoPlayer, VideoView } from 'expo-video';
import { fetch as xfetch } from 'expo/fetch';
import { solo, useStopWhenAway } from '../lib/playing';
import { C, SERVER, url } from '../lib/config';
import { S, req } from '../lib/data';
import { uname } from '../lib/format';
import { Avatar, Icon, SearchBox, Sheet, haptic } from '../components/ui';
import SongSheet from '../components/SongSheet';
import { GifSheet } from '../components/Pickers';
import { t } from '../lib/i18n';

/**
 * Before photos are posted as a clip: one big warning that can't be skipped for 8 seconds (photo clips are shown to
 * fewer people: server/clips.js PHOTO_DOWNGRADE). "Post on UnReads" works at once; posting as a clip anyway, or going
 * back, only once the 8 seconds are over (Android's back button does nothing until then).
 * onDone('clip' | 'unreads' | null)
 */
const PHOTO_WARN_S = 8;
function PhotoWarn({ onDone }) {
  const insets = useSafeAreaInsets();
  const [left, setLeft] = useState(PHOTO_WARN_S);
  const bar = useState(() => new Animated.Value(1))[0];
  useEffect(() => {
    Animated.timing(bar, { toValue: 0, duration: PHOTO_WARN_S * 1000, easing: Easing.linear, useNativeDriver: false }).start();
    const tm = setInterval(() => setLeft((n) => { if (n <= 1) clearInterval(tm); return Math.max(0, n - 1); }), 1000);
    haptic.warn?.();
    return () => clearInterval(tm);
  }, [bar]);
  const done = left === 0;
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => { if (done) onDone(null); }}>
      <View style={[pw.wrap, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 18 }]}>
        <View style={{ flex: 1, justifyContent: 'center', gap: 18 }}>
          <View style={pw.alert}><Icon name="warning" size={38} color="#ff4d4f" /></View>
          <Text style={pw.title}>{t('Your post will be downgraded')}</Text>
          <Text style={pw.text}>{t('This post will be downgraded in views automatically by the algorithm and will be shown to fewer people. Post inside UnReads to not get downgraded.')}</Text>
          <View style={pw.vs}>
            <View style={pw.vsRow}><Text style={pw.vsName}>UnReads</Text><View style={[pw.vsBar, { flex: 1, backgroundColor: '#23a55a' }]} /><Text style={pw.vsTag}>{t('More views')}</Text></View>
            <View style={pw.vsRow}><Text style={pw.vsName}>{t('Clip')}</Text><View style={{ flex: 1 }}><View style={[pw.vsBar, { width: '45%', backgroundColor: '#ff4d4f' }]} /></View><Text style={pw.vsTag}>{t('Fewer views')}</Text></View>
          </View>
        </View>
        <Pressable onPress={() => { haptic.light(); onDone('unreads'); }} style={({ pressed }) => [pw.ur, pressed && { opacity: 0.85 }]}>
          <Icon name="forum" size={20} color="#fff" /><Text style={pw.urText}>{t('Post on UnReads')}</Text>
        </Pressable>
        <View style={pw.timer}><Animated.View style={[pw.timerFill, { width: bar.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]} /></View>
        <View style={pw.foot}>
          <Pressable disabled={!done} onPress={() => onDone(null)} style={[pw.ghost, !done && pw.off]}><Text style={pw.ghostText}>{t('Back')}</Text></Pressable>
          <Pressable disabled={!done} onPress={() => onDone('clip')} style={[pw.ghost, { flex: 1.6 }, !done && pw.off]}>
            <Text style={pw.ghostText}>{t('Post as a clip anyway')}{done ? '' : ` (${left})`}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
const pw = StyleSheet.create({
  wrap: { flex: 1, paddingHorizontal: 22, backgroundColor: 'rgba(8,8,10,0.97)' },
  alert: { alignSelf: 'center', width: 80, height: 80, borderRadius: 40, backgroundColor: 'rgba(255,77,79,0.15)', alignItems: 'center', justifyContent: 'center' },
  title: { color: '#fff', fontSize: 26, fontWeight: '900', textAlign: 'center' },
  text: { color: 'rgba(255,255,255,0.9)', fontSize: 17.5, lineHeight: 25, fontWeight: '600', textAlign: 'center' },
  vs: { gap: 12, padding: 16, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.06)', marginTop: 6 },
  vsRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  vsName: { color: '#fff', fontSize: 14, fontWeight: '800', width: 72 },
  vsBar: { height: 10, borderRadius: 5 },
  vsTag: { color: 'rgba(255,255,255,0.6)', fontSize: 12.5, width: 88, textAlign: 'right' },
  ur: { flexDirection: 'row', gap: 8, height: 54, borderRadius: 16, backgroundColor: '#5865f2', alignItems: 'center', justifyContent: 'center' },
  urText: { color: '#fff', fontSize: 17, fontWeight: '900' },
  timer: { height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.12)', overflow: 'hidden', marginTop: 14 },
  timerFill: { height: '100%', backgroundColor: '#ff4d4f' },
  foot: { flexDirection: 'row', gap: 10, marginTop: 12 },
  ghost: { flex: 1, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.1)' },
  ghostText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  off: { opacity: 0.4 },
});

/** The video goes up in pieces (server/clips.js: start → each piece its own short request → finish): one long request
 * for a whole long video was cut off on the way (the tunnel allows about 100 seconds and 100 MB per request). A piece
 * that fails is sent again from where the server got to. A server from before pieces: the whole video at once. */
/** a part of the file as its bytes (the phone's Blob may not have arrayBuffer(): then through a FileReader) */
const bufferOf = (b) => (typeof b.arrayBuffer === 'function' ? b.arrayBuffer() : new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error || new Error('read')); r.readAsArrayBuffer(b); }));
async function sendVideo(body, headers, onProgress) {
  const json = (r) => r.json().catch(() => null);
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  // (where it stopped, said with the error: "Could not send. (piece 3 · 413)")
  const why = (msg, where) => new Error(`${msg || t('Could not send.')}${where ? ` (${where})` : ''}`);
  if (!body?.size) throw why(t('That file is not a video we can read.'), 'empty');
  const st = await fetch(`${SERVER}/api/clips/upload/start`, { method: 'POST', headers: { ...headers, 'X-Clip-Size': String(body.size) } });
  const sj = await json(st);
  if (st.status === 404 && !sj?.error) {
    const res = await fetch(`${SERVER}/api/clips/upload`, { method: 'POST', headers, body });
    const j = (await json(res)) || {};
    if (!res.ok || j.error) throw why(j.error, `upload ${res.status}`);
    return;
  }
  if (!sj?.id) throw why(sj?.error, `start ${st.status}`);
  const auth = { Authorization: headers.Authorization };
  let got = 0, tries = 0, last = '';
  while (got < body.size) {
    let r = null, j = null;
    try {
      // each piece read out as its bytes and sent as exactly those (a cut-out part of the phone's file was sometimes
      // sent whole, or not at all)
      const bytes = new Uint8Array(await bufferOf(body.slice(got, Math.min(body.size, got + sj.piece))));
      r = await xfetch(`${SERVER}/api/clips/upload/${sj.id}?at=${got}`, { method: 'PUT', headers: { ...auth, 'Content-Type': 'application/octet-stream' }, body: bytes });
      j = await json(r);
    } catch (e) { last = String(e?.message || e).slice(0, 60); } // (the connection dropped: again below)
    if (r?.status === 200 && Number.isFinite(j?.got)) { got = j.got; tries = 0; onProgress(got / body.size); continue; }
    if (r?.status === 409 && Number.isFinite(j?.got)) { got = j.got; continue; } // (it got there after all)
    if (j?.error && r.status !== 500) throw why(j.error, `piece ${Math.floor(got / sj.piece) + 1} · ${r.status}`);
    if (++tries > 6) throw why(null, `piece ${Math.floor(got / sj.piece) + 1} · ${r?.status || last || 'no connection'}`);
    await wait(Math.min(15e3, 1000 * 2 ** tries));
  }
  for (let i = 0; i < 6; i++) {
    let r = null, j = null;
    try { r = await fetch(`${SERVER}/api/clips/upload/${sj.id}/finish`, { method: 'POST', headers: auth }); j = await json(r); } catch { /* again */ }
    if (j?.clip) return;
    if (j?.error && r.status !== 500) throw why(j.error, `finish ${r.status}`);
    await wait(1500 * (i + 1));
  }
  throw why(null, 'finish');
}

const PHOTOS_MAX = 20; // (server/clips.js)
const BLUE = '#4a5cff';
const AUDIENCES = [['', 'Everyone Can See This Clip', 'public'], ['friends', 'Only Friends Can See This Clip', 'people'], ['unlisted', 'On my profile only, not on the feed', 'person'], ['except', 'Everyone except people…', 'person-off']];
// the filters (server/clips.js FILTER_VF) and how they are shown here, over the picture
const FILTERS = [
  ['', 'Normal', null],
  ['bw', 'B&W', { backgroundColor: '#808080', mixBlendMode: 'saturation' }],
  ['warm', 'Warm', { backgroundColor: 'rgba(255,140,40,0.22)', mixBlendMode: 'soft-light' }],
  ['cool', 'Cool', { backgroundColor: 'rgba(40,130,255,0.24)', mixBlendMode: 'soft-light' }],
  ['vivid', 'Vivid', { backgroundColor: 'rgba(255,40,120,0.16)', mixBlendMode: 'overlay' }],
  ['fade', 'Fade', { backgroundColor: 'rgba(255,255,255,0.18)' }],
  ['dark', 'Dark', { backgroundColor: 'rgba(0,0,0,0.28)' }],
];
const COLORS = ['#ffffff', '#000000', '#ffd84d', '#ff2d55', '#2fd08a', '#58d0ff', '#7b61ff'];
const SIZES = [0.04, 0.055, 0.075];

/** a slider from min to max (light: 50…150 with 100 in the middle; sound: 0…100 %) */
function Slider({ value, onChange, label, min = 50, max = 150, show = (v) => `${v - 100 > 0 ? '+' : ''}${v - 100}` }) {
  const track = useRef(null);
  const geo = useRef({ x: 0, w: 1 });
  const cb = useRef(onChange);
  cb.current = onChange;
  const [w, setW] = useState(1);
  const measure = () => track.current?.measureInWindow?.((x, _y, width) => { geo.current = { x, w: width || 1 }; });
  const set = (pageX) => { const r = Math.max(0, Math.min(1, (pageX - geo.current.x) / geo.current.w)); cb.current(Math.round(min + r * (max - min))); };
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true, onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => { measure(); set(e.nativeEvent.pageX); },
    onPanResponderMove: (e) => set(e.nativeEvent.pageX),
  })).current;
  const at = ((value - min) / (max - min)) * w;
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={st.toolLabel}>{label}</Text><Text style={st.toolLabel}>{show(value)}</Text></View>
      <View ref={track} onLayout={(e) => { setW(e.nativeEvent.layout.width || 1); measure(); }} {...pan.panHandlers} style={st.track}>
        <View pointerEvents="none" style={[st.trackFill, { width: at }]} />
        <View pointerEvents="none" style={[st.knob, { left: at - 11 }]} />
      </View>
    </View>
  );
}
const pct = (v) => `${v}%`;

/** something laid over the post (words or a GIF) that can be dragged; a tap edits / removes it */
function Draggable({ item, box, onMove, onTap, children }) {
  const start = useRef({ x: 0, y: 0 });
  const moved = useRef(false);
  const latest = useRef(item);
  latest.current = item;
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { start.current = { x: latest.current.x, y: latest.current.y }; moved.current = false; },
    onPanResponderMove: (_, g) => { if (Math.abs(g.dx) + Math.abs(g.dy) > 4) moved.current = true; onMove(Math.max(0.02, Math.min(0.98, start.current.x + g.dx / box.w)), Math.max(0.03, Math.min(0.97, start.current.y + g.dy / box.h))); },
    onPanResponderRelease: () => { if (!moved.current) onTap(); },
  })).current;
  return <View {...pan.panHandlers} style={{ position: 'absolute', left: item.x * box.w, top: item.y * box.h, transform: [{ translateX: '-50%' }, { translateY: '-50%' }] }}>{children}</View>;
}

/** friends to tag (at most 5, as the server takes) */
function TagSheet({ visible, onClose, tagged, setTagged }) {
  const [q, setQ] = useState('');
  const low = (v) => String(v || '').toLocaleLowerCase('tr');
  const friends = visible ? Object.entries(S.rels || {}).filter(([, r]) => r === 'friend').map(([id]) => S.users[id]).filter(Boolean).sort((a, b) => uname(a).localeCompare(uname(b)))
    .filter((u) => !q || low(uname(u)).includes(low(q)) || low(u.username).includes(low(q))) : [];
  return (
    <Sheet inline visible={visible} onClose={onClose} tall header={<SearchBox value={q} onChangeText={setQ} placeholder={t('Search friends')} style={{ marginHorizontal: 0 }} />}>
      <FlatList data={friends} keyExtractor={(u) => u.id} keyboardShouldPersistTaps="handled" ListEmptyComponent={<Text style={st.none}>{t('Add friends first.')}</Text>} renderItem={({ item: u }) => {
        const on = tagged.includes(u.id);
        return (
          <Pressable onPress={() => { haptic.select(); if (!on && tagged.length >= 5) return Alert.alert('ReTidl', t('You can tag up to 5 friends.')); setTagged(on ? tagged.filter((x) => x !== u.id) : [...tagged, u.id]); }} style={({ pressed }) => [st.person, pressed && { opacity: 0.7 }]}>
            <Avatar u={u} size={38} frame={false} />
            <Text style={st.personName} numberOfLines={1}>{uname(u)}</Text>
            <Icon name={on ? 'check-circle' : 'radio-button-unchecked'} size={23} color={on ? BLUE : C.muted} />
          </Pressable>
        );
      }} />
    </Sheet>
  );
}
/** "Everyone except": your friends, tap to leave them out */
function ExceptSheet({ visible, onClose, except, setExcept }) {
  return <TagSheet visible={visible} onClose={onClose} tagged={except} setTagged={setExcept} />;
}

export default function Upload() {
  const [warn, setWarn] = useState(null); // (the photo warning, waiting for an answer: its resolve)
  const photoWarnings = () => new Promise((resolve) => setWarn(() => resolve));
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [step, setStep] = useState('edit');
  const [video, setVideo] = useState(null);
  const [photos, setPhotos] = useState([]);
  const [asked, setAsked] = useState(false);
  // the editor
  const [song, setSong] = useState(null);
  const [suggested, setSuggested] = useState([]);
  const [songs, setSongs] = useState(false);
  const [tool, setTool] = useState(null); // 'filter' | 'edit' | 'audio'
  const [videoVol, setVideoVol] = useState(100); // the video's own sound, %
  const [songVol, setSongVol] = useState(80);    // the song, %
  const [filter, setFilter] = useState('');
  const [bright, setBright] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [texts, setTexts] = useState([]); // { id, t, x, y, s, c, bg }
  const [writing, setWriting] = useState(null); // the words being typed
  const [stickers, setStickers] = useState([]); // { id, url, x, y, w, ratio }
  const [gifs, setGifs] = useState(false);
  const [box, setBox] = useState({ w: 1, h: 1 });
  // the post
  const [caption, setCaption] = useState('');
  const [tags, setTags] = useState([]);
  const [tagged, setTagged] = useState([]);
  const [tagging, setTagging] = useState(false);
  const [download, setDownload] = useState(true);
  const [audience, setAudience] = useState('');
  const [except, setExcept] = useState([]);
  const [asking, setAsking] = useState(false);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState('');
  const who = audience === 'except' ? (except.length ? { audience, except } : {}) : audience ? { audience } : {};
  const player = useVideoPlayer(video?.uri || null, (p) => { p.loop = true; p.play(); });
  const songPlayer = useVideoPlayer(song ? url(`/musicpreview/${song.id}.mp3`) : null, (p) => { p.loop = true; p.volume = 0.8; solo(p); p.play(); });
  useStopWhenAway(songPlayer);
  const has = !!video || photos.length > 0;
  // listening to a song before adding it (the ▶ on a song): its own player; the added song waits meanwhile
  const [prevId, setPrevId] = useState(null);
  const prevPlayer = useVideoPlayer(prevId ? url(`/musicpreview/${prevId}.mp3`) : null, (p) => { p.loop = true; p.volume = 0.9; solo(p); p.play(); });
  useStopWhenAway(prevPlayer);
  const [songPaused, setSongPaused] = useState(false);
  /* eslint-disable react-hooks/immutability -- (expo-video's players are changed directly) */
  useEffect(() => {
    if (!songPlayer) return;
    if (prevId || songPaused) songPlayer.pause(); else if (song) songPlayer.play();
  }, [prevId, songPaused, songPlayer, song]);
  /* eslint-enable react-hooks/immutability */
  useEffect(() => { setPrevId(null); setSongPaused(false); }, [song]); // eslint-disable-line react-hooks/set-state-in-effect -- (a song picked: the preview stops)
  const listen = (x) => { haptic.select(); setPrevId((id) => (id === x.id ? null : x.id)); };
  // which photo shows in the editor (the strip at the bottom picks one)
  const pager = useRef(null);
  const [cur, setCur] = useState(0);
  // (each photo has its own edits: the ones on screen are the shown photo's; the others wait in `perPhoto`)
  const perPhoto = useRef({});
  const nowEdit = () => ({ texts, stickers, filter, bright, contrast });
  const switchTo = (i) => {
    if (i === cur || video) return;
    perPhoto.current[cur] = nowEdit();
    const e = perPhoto.current[i] || { texts: [], stickers: [], filter: '', bright: 100, contrast: 100 };
    setTexts(e.texts); setStickers(e.stickers); setFilter(e.filter); setBright(e.bright); setContrast(e.contrast);
    setCur(i);
  };
  const showPhoto = (i) => { haptic.select(); switchTo(i); pager.current?.scrollTo({ x: i * width, animated: true }); };

  // eslint-disable-next-line react-hooks/immutability -- (expo-video's player is changed directly)
  useEffect(() => { if (player) player.volume = videoVol / 100; }, [videoVol, player]);
  // eslint-disable-next-line react-hooks/immutability -- (expo-video's player is changed directly)
  useEffect(() => { if (songPlayer) songPlayer.volume = songVol / 100; }, [songVol, songPlayer]);
  // (a song added: the video's own sound goes down under it, as before; it can be set on the sliders)
  const hadSong = useRef(false);
  useEffect(() => { if (song && !hadSong.current) setVideoVol((v) => (v === 100 ? 35 : v)); hadSong.current = !!song; }, [song]); // eslint-disable-line react-hooks/set-state-in-effect
  // the songs and hashtags people use now: the suggestions
  useEffect(() => {
    req('music:search', { q: '' }).then((r) => setSuggested((r.music || []).slice(0, 8)));
    req('clips:explore').then((r) => setTags((r.tags || []).slice(0, 10).map((x) => x.tag)));
  }, []);

  const pick = async (add = false) => {
    setAsked(true);
    if (!(await askPhotos())) return;
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: add && photos.length ? ['images'] : ['videos', 'images'], allowsMultipleSelection: true, selectionLimit: PHOTOS_MAX - (add ? photos.length : 0), quality: 0.7, base64: true,
      preferredAssetRepresentationMode: 'compatible', orderedSelection: true,
    });
    if (r.canceled || !r.assets?.length) return;
    const v = r.assets.find((a) => a.type === 'video');
    // photos (not a video) for a new post: they do better on UnReads, two warnings first
    if (!v && !add && !photos.length) {
      const go = await photoWarnings();
      if (go === 'unreads') return router.replace('/urcompose');
      if (go !== 'clip') return;
    }
    if (v && !add) { setVideo(v); setPhotos([]); } else if (!v) { setVideo(null); setPhotos(add ? [...photos, ...r.assets.filter((a) => a.base64)].slice(0, PHOTOS_MAX) : r.assets.filter((a) => a.base64)); }
    haptic.light();
  };
  useEffect(() => { const tm = setTimeout(() => pick(), 550); return () => clearTimeout(tm); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const tap = (fn) => () => { haptic.light(); fn(); };
  /**
   * The editor's words, GIFs, filter and light for one photo, placed on that photo: the editor shows it whole inside
   * the box (`contain`), so a place in the box becomes a place on the photo (and sizes a share of the photo's).
   */
  const photoEdit = (a, e) => {
    if (!e) return null;
    const { texts, stickers, filter, bright, contrast } = e;
    if (!texts.length && !stickers.length && !filter && bright === 100 && contrast === 100) return null;
    const pw = a.width || box.w, ph = a.height || box.h;
    const sc = Math.min(box.w / pw, box.h / ph), iw = pw * sc, ih = ph * sc, ox = (box.w - iw) / 2, oy = (box.h - ih) / 2;
    const X = (x) => (x * box.w - ox) / iw, Y = (y) => (y * box.h - oy) / ih;
    return {
      ...(filter ? { filter } : {}), ...(bright !== 100 ? { bright } : {}), ...(contrast !== 100 ? { contrast } : {}),
      ...(texts.length ? { draw: texts.map((x) => ({ t: x.t, x: X(x.x), y: Y(x.y), s: (x.s * box.h) / ih, c: x.c, bg: x.bg })) } : {}),
      ...(stickers.length ? { stickers: stickers.map((g) => ({ url: g.url, x: X(g.x), y: Y(g.y), w: (g.w * box.w) / iw, ratio: g.ratio })) } : {}),
    };
  };
  const done = () => {
    haptic.success();
    Alert.alert(t('Posted!'), t('Your clip is being prepared. It shows up for everyone once it is approved.'));
    router.back();
  };
  const music = song ? { id: song.id, name: song.name, artist: song.artist, icon: song.icon, start: 0, volume: songVol / 100 } : undefined;
  const post = async () => {
    if (!has || busy) return;
    try {
      if (video) {
        setBusy(t('Uploading…'));
        let body = null;
        try { body = await (await fetch(video.uri)).blob(); } catch (e) { throw new Error(`${t('That file is not a video we can read.')} (${String(e?.message || e).slice(0, 60)})`); }
        const edit = {
          ...(music ? { music, videoVolume: videoVol / 100 } : {}), ...(download ? {} : { download: false }), ...who,
          ...(filter ? { filter } : {}), ...(bright !== 100 ? { bright } : {}), ...(contrast !== 100 ? { contrast } : {}),
          ...(texts.length ? { draw: texts.map((x) => ({ t: x.t, x: x.x, y: x.y, s: x.s, c: x.c, bg: x.bg })) } : {}),
          ...(stickers.length ? { stickers: stickers.map((g) => ({ url: g.url, x: g.x, y: g.y, w: g.w, ratio: g.ratio })) } : {}),
          ...(tagged.length ? { mentions: tagged } : {}),
        };
        const headers = { Authorization: `Bearer ${S.token}`, 'Content-Type': video.mimeType || 'video/mp4', 'X-Clip-Caption': encodeURIComponent(caption.trim()), 'X-Clip-Edit': encodeURIComponent(JSON.stringify(edit)) };
        await sendVideo(body, headers, (p) => setBusy(`${t('Uploading…')} ${Math.round(p * 100)}%`));
        return done();
      }
      const urls = [];
      for (let i = 0; i < photos.length; i++) {
        setBusy(t('Uploading {a} / {b}', { a: i + 1, b: photos.length }));
        const a = photos[i];
        const r = await req('clips:photo', { image: `data:${a.mimeType && /png|webp/.test(a.mimeType) ? a.mimeType : 'image/jpeg'};base64,${a.base64}` });
        if (r.error) throw new Error(t(r.error));
        urls.push(r.url);
      }
      const edits = photos.map((a, i) => photoEdit(a, i === cur ? nowEdit() : perPhoto.current[i]));
      if (edits.some(Boolean)) setBusy(t('Putting your edits on the photos…'));
      const r = await req('clips:photos:post', { photos: urls, caption: caption.trim(), music, mentions: tagged, ...who, ...(edits.some(Boolean) ? { edits } : {}) });
      if (r.error) throw new Error(t(r.error));
      done();
    } catch (e) {
      Alert.alert('ReTidl', String(e.message || e));
    } finally {
      setBusy('');
    }
  };

  // what the post looks like (the editor's big one, and New post's small one)
  const look = FILTERS.find((f) => f[0] === filter)?.[2];
  const light = bright !== 100 ? { backgroundColor: bright > 100 ? `rgba(255,255,255,${(bright - 100) / 250})` : `rgba(0,0,0,${(100 - bright) / 160})` } : null;
  const media = (fit, small = false) => (
    <>
      {video ? <VideoView player={player} style={StyleSheet.absoluteFill} contentFit={fit} nativeControls={false} />
        : photos.length ? (
          small ? <Image source={{ uri: photos[0].uri }} style={StyleSheet.absoluteFill} contentFit="cover" /> : (
            <ScrollView ref={pager} horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={StyleSheet.absoluteFill} onMomentumScrollEnd={(e) => switchTo(Math.round(e.nativeEvent.contentOffset.x / width))}>
              {photos.map((p, i) => <Image key={p.uri + i} source={{ uri: p.uri }} style={{ width, height: '100%' }} contentFit="contain" />)}
            </ScrollView>
          )) : null}
      {look ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, look]} /> : null}
      {light ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, light]} /> : null}
      {contrast !== 100 ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: contrast > 100 ? `rgba(0,0,0,${(contrast - 100) / 400})` : `rgba(128,128,128,${(100 - contrast) / 160})` }]} /> : null}
    </>
  );
  const songChip = song || suggested[0];

  // ---------------------------------------------------------------- 2. New post
  if (step === 'post') {
    return (
      // (the sheets sit outside the keyboard-avoiding part: they move up over the keyboard themselves, or they'd go up twice)
      <View style={{ flex: 1, backgroundColor: C.bg }}>
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior="padding">
        <Stack.Screen options={{ headerShown: false }} />
        <View style={[st.postHead, { paddingTop: insets.top + 6 }]}>
          <Pressable onPress={() => { haptic.light(); setStep('edit'); }} hitSlop={10} style={st.headBtn}><Icon name="chevron-left" size={30} color={C.strong} /></Pressable>
          <Text style={st.postTitle}>{t('New post')}</Text>
          <View style={{ width: 44 }} />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 20 }}>
          <View style={st.thumbWrap}><View style={st.thumb}>{media('cover', true)}</View></View>
          <TextInput value={caption} onChangeText={setCaption} placeholder={t('Add a caption…')} placeholderTextColor={C.muted} maxLength={150} multiline style={st.captionBig} selectionColor={BLUE} />
          {tags.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chips}>
              {tags.map((x) => (
                <Pressable key={x} onPress={() => { haptic.select(); if (!caption.includes('#' + x)) setCaption((c) => (c.trim() ? c.trim() + ' ' : '') + '#' + x + ' '); }} style={({ pressed }) => [st.chip, pressed && { opacity: 0.7 }]}>
                  <Text style={st.chipText}>#{x}</Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
          <Pressable onPress={() => setSongs(true)} style={({ pressed }) => [st.row, pressed && st.rowOn]}>
            <Icon name="music-note" size={26} color={C.strong} />
            <Text style={st.rowText} numberOfLines={1}>{song ? `${song.name} · ${song.artist}` : t('Add audio')}</Text>
            {song ? <Pressable hitSlop={10} onPress={() => { haptic.select(); setSongPaused((x) => !x); }}><Icon name={songPaused ? 'play-arrow' : 'pause'} size={22} color={C.strong} /></Pressable> : null}
            {song ? <Pressable hitSlop={10} onPress={() => { haptic.light(); setSong(null); }}><Icon name="close" size={20} color={C.muted} /></Pressable> : <Icon name="chevron-right" size={26} color={C.muted} />}
          </Pressable>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chips}>
            {suggested.map((x) => (
              <Pressable key={x.id} onPress={() => { haptic.select(); setSong(song?.id === x.id ? null : x); }} style={[st.songChip, song?.id === x.id && { borderColor: BLUE }]}>
                {x.icon ? <Image source={{ uri: url(x.icon) }} style={st.songChipArt} /> : <View style={[st.songChipArt, { alignItems: 'center', justifyContent: 'center' }]}><Icon name="music-note" size={16} color={C.muted} /></View>}
                <Text style={st.songChipText} numberOfLines={1}>{x.name}{x.artist ? ` · ${x.artist}` : ''}</Text>
                {song?.id !== x.id ? <Pressable hitSlop={8} onPress={() => listen(x)}><Icon name={prevId === x.id ? 'pause' : 'play-arrow'} size={18} color={C.strong} /></Pressable> : null}
              </Pressable>
            ))}
          </ScrollView>
          <Pressable onPress={() => { haptic.light(); setTagging(true); }} style={({ pressed }) => [st.row, pressed && st.rowOn]}>
            <Icon name="person-pin" size={26} color={C.strong} />
            <Text style={st.rowText}>{tagged.length ? t('{n} people tagged', { n: tagged.length }) : t('Tag people')}</Text>
            <Icon name="chevron-right" size={26} color={C.muted} />
          </Pressable>
          {tagged.length ? <View style={[st.chips, { flexDirection: 'row', flexWrap: 'wrap' }]}>{tagged.map((id) => <View key={id} style={st.chip}><Text style={st.chipText}>@{uname(S.users[id])}</Text></View>)}</View> : null}
          <Pressable onPress={() => { haptic.light(); setAsking(true); }} style={({ pressed }) => [st.row, pressed && st.rowOn]}>
            <Icon name={AUDIENCES.find(([v]) => v === audience)[2]} size={26} color={C.strong} />
            <Text style={st.rowText} numberOfLines={1}>{audience === 'except' && except.length ? t('Everyone except {n}', { n: except.length }) : t(AUDIENCES.find(([v]) => v === audience)[1])}</Text>
            <Icon name="chevron-right" size={26} color={C.muted} />
          </Pressable>
          {video ? (
            <View style={st.row}>
              <Icon name="download" size={26} color={C.strong} />
              <Text style={st.rowText}>{t('Allow downloads')}</Text>
              <Switch value={download} onValueChange={(v) => { haptic.select(); setDownload(v); }} trackColor={{ true: BLUE }} />
            </View>
          ) : null}
          <Text style={st.note}>{t('Clips are checked before everyone can see them. Tagged friends are told once it is public.')}</Text>
        </ScrollView>
        <View style={[st.shareBar, { paddingBottom: insets.bottom + 10 }]}>
          {busy ? <Text style={st.busy}>{busy}</Text> : null}
          <Pressable onPress={post} disabled={!!busy} style={({ pressed }) => [st.share, (pressed || busy) && { opacity: 0.8 }]}>
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={st.shareText}>{t('Share')}</Text>}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
        <TagSheet visible={tagging} onClose={() => setTagging(false)} tagged={tagged} setTagged={setTagged} />
        <Sheet inline visible={asking} onClose={() => setAsking(false)} title={t('Who can see this')} actions={AUDIENCES.map(([v, label, icon]) => ({ label: t(label), icon, onPress: () => { setAudience(v); if (v === 'except') setPicking(true); } }))} />
        <ExceptSheet visible={picking} onClose={() => setPicking(false)} except={except} setExcept={setExcept} />
        <SongSheet visible={songs} onClose={() => setSongs(false)} onPick={(x) => { setSong(x); setSongs(false); }} />
      </View>
    );
  }

  // ---------------------------------------------------------------- 1. The editor
  const TOOLS = [
    ['audio', 'Audio', 'library-music', () => { haptic.light(); if (!song && !video) return setSongs(true); setTool(tool === 'audio' ? null : 'audio'); }],
    ['text', 'Text', 'text-fields', tap(() => setWriting({ id: Date.now(), t: '', x: 0.5, y: 0.4, s: SIZES[1], c: '#ffffff', bg: false, isNew: true }))],
    ['sticker', 'Sticker', 'gif-box', tap(() => setGifs(true))],
    ['filter', 'Filter', 'filter-vintage', tap(() => setTool(tool === 'filter' ? null : 'filter'))],
    ['edit', 'Edit', 'tune', tap(() => setTool(tool === 'edit' ? null : 'edit'))],
  ];
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <Stack.Screen options={{ headerShown: false }} />
      {warn ? <PhotoWarn onDone={(a) => { const r = warn; setWarn(null); r(a); }} /> : null}
      <View style={[st.stage, { marginTop: insets.top + 64 }]} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {has ? media('cover') : (
          <View style={[StyleSheet.absoluteFill, st.empty]}>
            {!asked ? <ActivityIndicator color="#fff" /> : (
              <>
                <Icon name="video-library" size={54} color="rgba(255,255,255,0.5)" />
                <Text style={st.emptyTitle}>{t('Post a clip or photos')}</Text>
                <Pressable onPress={() => pick()} style={({ pressed }) => [st.choose, pressed && { opacity: 0.8 }]}><Text style={st.chooseText}>{t('Choose from library')}</Text></Pressable>
                <View style={{ marginTop: 22 }}><PlusTypes on="clip" dark /></View>
              </>
            )}
          </View>
        )}
        {stickers.map((g) => (
          <Draggable key={g.id} item={g} box={box} onMove={(x, y) => setStickers((a) => a.map((o) => (o.id === g.id ? { ...o, x, y } : o)))} onTap={() => Alert.alert(t('Sticker'), '', [{ text: t('Cancel'), style: 'cancel' }, { text: t('Remove'), style: 'destructive', onPress: () => setStickers((a) => a.filter((o) => o.id !== g.id)) }])}>
            <Image source={{ uri: url('/gif?u=' + encodeURIComponent(g.url)) }} style={{ width: g.w * box.w, height: g.w * box.w * g.ratio }} contentFit="contain" autoplay />
          </Draggable>
        ))}
        {texts.map((x) => (
          <Draggable key={x.id} item={x} box={box} onMove={(nx, ny) => setTexts((a) => a.map((o) => (o.id === x.id ? { ...o, x: nx, y: ny } : o)))} onTap={() => { haptic.light(); setWriting({ ...x }); }}>
            <Text style={[st.overlay, { fontSize: x.s * box.h, color: x.c }, x.bg ? st.overlayBg : st.overlayShadow]}>{x.t}</Text>
          </Draggable>
        ))}
      </View>
      {/* top: close, the song chip */}
      <View style={[st.top, { paddingTop: insets.top + 8 }]}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={st.round}><Icon name="close" size={26} color="#fff" /></Pressable>
        {songChip ? (
          <Pressable onPress={() => { haptic.light(); setSongs(true); }} style={({ pressed }) => [st.songTop, pressed && { opacity: 0.85 }]}>
            {songChip.icon ? <Image source={{ uri: url(songChip.icon) }} style={st.songArt} /> : <View style={[st.songArt, { alignItems: 'center', justifyContent: 'center' }]}><Icon name="music-note" size={18} color="#fff" /></View>}
            <View style={{ flex: 1 }}>
              <Text style={st.songName} numberOfLines={1}>{songChip.name}{songChip.artist ? ` · ${songChip.artist}` : ''}</Text>
              <Text style={st.songSub} numberOfLines={1}>{song ? t('Added') : t('Suggested…')}</Text>
            </View>
            <Pressable hitSlop={8} onPress={() => (song ? (haptic.select(), setSongPaused((x) => !x)) : listen(songChip))} style={st.songPlus}><Icon name={(song ? !songPaused : prevId === songChip.id) ? 'pause' : 'play-arrow'} size={24} color="#fff" /></Pressable>
            <Pressable hitSlop={8} onPress={() => { haptic.select(); setSong(song ? null : songChip); }} style={st.songPlus}><Icon name={song ? 'close' : 'add'} size={24} color="#fff" /></Pressable>
          </Pressable>
        ) : <View />}
        <View style={{ width: 44 }} />
      </View>
      {/* the filter / light panel */}
      {tool === 'filter' ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={st.panel} contentContainerStyle={{ gap: 10, paddingHorizontal: 14 }}>
          {FILTERS.map(([k, name, ov]) => (
            <Pressable key={k || 'n'} onPress={() => { haptic.select(); setFilter(k); }} style={{ alignItems: 'center', gap: 5 }}>
              <View style={[st.filterBox, filter === k && { borderColor: '#fff' }]}>
                {video ? <View style={[StyleSheet.absoluteFill, { backgroundColor: '#334' }]} /> : null}
                <View style={[StyleSheet.absoluteFill, { backgroundColor: '#5d7ba8' }]} />
                <View style={[StyleSheet.absoluteFill, { top: '55%', backgroundColor: '#d9a066' }]} />
                {ov ? <View style={[StyleSheet.absoluteFill, ov]} /> : null}
              </View>
              <Text style={[st.toolLabel, filter === k && { color: '#fff', fontWeight: '800' }]}>{t(name)}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : tool === 'audio' ? (
        <View style={[st.panel, { paddingHorizontal: 18, gap: 14 }]}>
          <Pressable onPress={() => { haptic.light(); setSongs(true); }} style={st.songPick}>
            <Icon name="music-note" size={18} color="#fff" />
            <Text style={st.songPickText} numberOfLines={1}>{song ? `${song.name} · ${song.artist}` : t('Add a song')}</Text>
            {song ? <Pressable hitSlop={8} onPress={() => { haptic.light(); setSong(null); }}><Icon name="close" size={18} color="#fff" /></Pressable> : <Icon name="chevron-right" size={20} color="#fff" />}
          </Pressable>
          {video ? <Slider value={videoVol} onChange={setVideoVol} min={0} max={100} show={pct} label={t('Video sound')} /> : null}
          {song ? <Slider value={songVol} onChange={setSongVol} min={0} max={100} show={pct} label={t('Song')} /> : null}
        </View>
      ) : tool === 'edit' ? (
        <View style={[st.panel, { paddingHorizontal: 18, gap: 14 }]}>
          <Slider value={bright} onChange={setBright} label={t('Brightness')} />
          <Slider value={contrast} onChange={setContrast} label={t('Contrast')} />
        </View>
      ) : null}
      {/* the tools */}
      <View style={st.tools}>
        {TOOLS.map(([k, label, icon, fn]) => (
          <Pressable key={k} onPress={fn} style={({ pressed }) => [st.tool, (tool === k || (k === 'audio' && song)) && st.toolOn, pressed && { opacity: 0.75 }]}>
            <Icon name={icon} size={24} color="#fff" />
            <Text style={st.toolText}>{t(label)}</Text>
          </Pressable>
        ))}
      </View>
      {/* what was chosen, + for more, Next */}
      <View style={[st.foot, { paddingBottom: insets.bottom + 10 }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, alignItems: 'center' }} style={{ flex: 1 }}>
          {video ? <View style={[st.mini, st.miniOn]}><Icon name="videocam" size={20} color="#fff" /></View>
            : photos.map((p, i) => <Pressable key={p.uri + i} onPress={() => showPhoto(i)}><Image source={{ uri: p.uri }} style={[st.mini, i === cur && st.miniOn]} contentFit="cover" /></Pressable>)}
          <Pressable onPress={() => pick(photos.length > 0)} style={st.miniAdd}><Icon name="add" size={26} color="#fff" /></Pressable>
        </ScrollView>
        <Pressable onPress={() => { if (!has) return pick(); haptic.medium(); setTool(null); setStep('post'); }} style={({ pressed }) => [st.next, !has && { opacity: 0.5 }, pressed && { opacity: 0.85 }]}>
          <Text style={st.nextText}>{t('Next')}</Text><Icon name="arrow-forward" size={20} color="#fff" />
        </Pressable>
      </View>
      {/* typing words onto the post */}
      {writing ? (
        <KeyboardAvoidingView behavior="padding" style={[StyleSheet.absoluteFill, st.writeBg]}>
          <View style={[st.writeTop, { paddingTop: insets.top + 8 }]}>
            <Pressable onPress={() => setWriting({ ...writing, bg: !writing.bg })} style={[st.round, writing.bg && { backgroundColor: '#fff' }]}><Text style={{ color: writing.bg ? '#000' : '#fff', fontWeight: '900', fontSize: 16 }}>A</Text></Pressable>
            <Pressable onPress={() => setWriting({ ...writing, s: SIZES[(SIZES.indexOf(writing.s) + 1) % SIZES.length] })} style={st.round}><Icon name="format-size" size={20} color="#fff" /></Pressable>
            {!writing.isNew ? <Pressable onPress={() => { setTexts((a) => a.filter((o) => o.id !== writing.id)); setWriting(null); }} style={st.round}><Icon name="delete" size={20} color="#fff" /></Pressable> : null}
            <View style={{ flex: 1 }} />
            <Pressable onPress={() => {
              const w = writing;
              setWriting(null);
              if (!w.t.trim()) { setTexts((a) => a.filter((o) => o.id !== w.id)); return; }
              const { isNew, ...x } = w; // eslint-disable-line no-unused-vars
              setTexts((a) => (a.some((o) => o.id === w.id) ? a.map((o) => (o.id === w.id ? x : o)) : [...a, x]));
            }} style={st.doneBtn}><Text style={st.doneText}>{t('Done')}</Text></Pressable>
          </View>
          <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 20 }}>
            <TextInput autoFocus value={writing.t} onChangeText={(v) => setWriting({ ...writing, t: v })} maxLength={120} multiline textAlign="center" style={[st.writeInput, { color: writing.c, fontSize: Math.max(22, writing.s * 520) }, writing.bg && st.overlayBg]} keyboardAppearance="dark" selectionColor="#fff" />
          </View>
          <View style={st.colors}>
            {COLORS.map((c) => <Pressable key={c} onPress={() => { haptic.select(); setWriting({ ...writing, c }); }} style={[st.color, { backgroundColor: c }, writing.c === c && st.colorOn]} />)}
          </View>
        </KeyboardAvoidingView>
      ) : null}
      <SongSheet visible={songs} onClose={() => setSongs(false)} onPick={(x) => { setSong(x); setSongs(false); songPlayer?.play(); }} />
      <GifSheet inline visible={gifs} onClose={() => setGifs(false)} onPick={(g) => { if (stickers.length >= 5) return Alert.alert('ReTidl', t('Up to 5 stickers.')); setStickers((a) => [...a, { id: Date.now(), url: g.url, x: 0.5, y: 0.5, w: 0.4, ratio: (g.h || 1) / (g.w || 1) }]); }} />
    </View>
  );
}

const st = StyleSheet.create({
  stage: { flex: 1, marginHorizontal: 0, borderRadius: 18, overflow: 'hidden', backgroundColor: '#000', marginBottom: 10 },
  top: { position: 'absolute', left: 0, right: 0, top: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, gap: 10 },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  songTop: { flex: 1, maxWidth: 300, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'rgba(40,40,44,0.92)', borderRadius: 28, paddingLeft: 6, paddingRight: 6, paddingVertical: 6 },
  songArt: { width: 42, height: 42, borderRadius: 9, backgroundColor: '#333' },
  songName: { color: '#fff', fontWeight: '800', fontSize: 14.5 },
  songSub: { color: 'rgba(255,255,255,0.65)', fontSize: 13 },
  songPlus: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  tools: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, paddingHorizontal: 12, paddingBottom: 10 },
  tool: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 9, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.12)' },
  toolOn: { backgroundColor: 'rgba(74,92,255,0.55)' },
  toolText: { color: '#fff', fontSize: 12.5, fontWeight: '600' },
  toolLabel: { color: 'rgba(255,255,255,0.8)', fontSize: 12.5 },
  panel: { maxHeight: 190, paddingVertical: 10, marginBottom: 6, flexGrow: 0 },
  songPick: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 42, paddingHorizontal: 12, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.12)' },
  songPickText: { flex: 1, color: '#fff', fontWeight: '700', fontSize: 14.5 },
  filterBox: { width: 64, height: 80, borderRadius: 10, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent' },
  track: { height: 26, justifyContent: 'center' },
  trackFill: { position: 'absolute', left: 0, height: 4, borderRadius: 2, backgroundColor: BLUE },
  knob: { position: 'absolute', width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff' },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12 },
  mini: { width: 46, height: 60, borderRadius: 9, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  miniOn: { borderWidth: 2, borderColor: '#fff' },
  miniAdd: { width: 46, height: 60, borderRadius: 9, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  next: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 50, paddingHorizontal: 24, borderRadius: 25, backgroundColor: BLUE },
  nextText: { color: '#fff', fontSize: 17, fontWeight: '800' },
  empty: { alignItems: 'center', justifyContent: 'center', gap: 14, paddingHorizontal: 30 },
  artBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.14)' },
  artBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  emptyTitle: { color: '#fff', fontSize: 20, fontWeight: '800' },
  choose: { height: 48, paddingHorizontal: 26, borderRadius: 14, backgroundColor: BLUE, justifyContent: 'center', marginTop: 6 },
  chooseText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  overlay: { fontWeight: '800', textAlign: 'center', maxWidth: 320 },
  overlayBg: { backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, overflow: 'hidden' },
  overlayShadow: { textShadowColor: 'rgba(0,0,0,0.7)', textShadowRadius: 4, textShadowOffset: { width: 1, height: 1 } },
  writeBg: { backgroundColor: 'rgba(0,0,0,0.6)' },
  writeTop: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12 },
  writeInput: { fontWeight: '800', textAlign: 'center', minHeight: 60 },
  doneBtn: { height: 40, paddingHorizontal: 18, borderRadius: 20, backgroundColor: '#fff', justifyContent: 'center' },
  doneText: { color: '#000', fontWeight: '800', fontSize: 15 },
  colors: { flexDirection: 'row', justifyContent: 'center', gap: 12, paddingBottom: 18 },
  color: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: 'rgba(255,255,255,0.6)' },
  colorOn: { borderColor: '#fff', borderWidth: 3, transform: [{ scale: 1.15 }] },
  // New post
  postHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, paddingBottom: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  headBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center' },
  postTitle: { color: C.strong, fontSize: 19, fontWeight: '800' },
  thumbWrap: { alignItems: 'center', paddingVertical: 16 },
  thumb: { width: 180, height: 240, borderRadius: 14, overflow: 'hidden', backgroundColor: '#000' },
  captionBig: { color: C.strong, fontSize: 17, minHeight: 70, paddingHorizontal: 18, paddingVertical: 8, textAlignVertical: 'top' },
  chips: { gap: 8, paddingHorizontal: 16, paddingBottom: 6 },
  chip: { paddingHorizontal: 14, height: 36, borderRadius: 10, backgroundColor: C.bg2, justifyContent: 'center' },
  chipText: { color: C.strong, fontWeight: '700', fontSize: 14.5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 18, paddingVertical: 15 },
  rowOn: { backgroundColor: 'rgba(255,255,255,0.04)' },
  rowText: { flex: 1, color: C.strong, fontSize: 17 },
  songChip: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: 230, height: 46, paddingRight: 12, borderRadius: 10, backgroundColor: C.bg2, overflow: 'hidden', borderWidth: 1.5, borderColor: 'transparent' },
  songChipArt: { width: 46, height: 46, backgroundColor: C.bg1 },
  songChipText: { color: C.strong, fontSize: 14.5, flexShrink: 1 },
  note: { color: C.muted, fontSize: 13.5, paddingHorizontal: 18, paddingTop: 10 },
  shareBar: { paddingHorizontal: 16, paddingTop: 10, gap: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  share: { height: 52, borderRadius: 16, backgroundColor: BLUE, alignItems: 'center', justifyContent: 'center' },
  shareText: { color: '#fff', fontSize: 17, fontWeight: '800' },
  busy: { color: C.muted, fontSize: 13, textAlign: 'center' },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  personName: { flex: 1, color: C.strong, fontSize: 15.5, fontWeight: '600' },
  none: { color: C.muted, textAlign: 'center', marginTop: 30 },
});
