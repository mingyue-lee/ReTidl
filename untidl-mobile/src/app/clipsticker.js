// Turning a clip into a sticker: drag the square over the part of the picture you want, make it bigger or smaller, pick
// where it starts and how long it is (up to 7 seconds), name it. The server makes the GIF (clips:sticker), and the
// sticker remembers its clip. Opened with ?id=, ?src= and ?duration=.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, PanResponder, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Alert } from '../lib/alert';
import { Text, TextInput } from '../components/Txt';
import { router, useLocalSearchParams } from 'expo-router';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, url } from '../lib/config';
import { S, changed, req } from '../lib/data';
import { Icon, haptic } from '../components/ui';
import { t } from '../lib/i18n';

const MAX = 7;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function Stepper({ label, value, onLess, onMore }) {
  return (
    <View style={st.step}>
      <Text style={st.stepLabel}>{label}</Text>
      <Pressable onPress={onLess} hitSlop={8} style={st.stepBtn}><Icon name="remove" size={20} color={C.strong} /></Pressable>
      <Text style={st.stepValue}>{value}</Text>
      <Pressable onPress={onMore} hitSlop={8} style={st.stepBtn}><Icon name="add" size={20} color={C.strong} /></Pressable>
    </View>
  );
}

export default function ClipSticker() {
  const { id, src, duration } = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const dur = Math.max(1, Number(duration) || 7);
  const player = useVideoPlayer(url(src), (p) => { p.muted = true; p.loop = true; p.timeUpdateEventInterval = 0.1; p.play(); });
  const time = useEvent(player, 'timeUpdate', { currentTime: 0 });
  const track = useEvent(player, 'videoTrackChange', { videoTrack: null });
  const size = track?.videoTrack?.size;
  const ratio = size?.width && size?.height ? size.width / size.height : 9 / 16;
  const maxH = height * 0.48;
  const H = Math.min(maxH, (width - 32) / ratio);
  const W = H * ratio;
  const [start, setStart] = useState(0);
  const [len, setLen] = useState(Math.min(MAX, Math.ceil(dur)));
  const [scale, setScale] = useState(1);
  const [pos, setPos] = useState({ x: 0.5, y: 0.5 });
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const side = Math.min(W, H) * scale;
  const free = useRef({ w: 0, h: 0 });
  // eslint-disable-next-line react-hooks/refs -- (only read while dragging)
  free.current = { w: W - side, h: H - side };
  const from = useRef(pos);
  // eslint-disable-next-line react-hooks/refs -- (the handlers run when dragged, not while drawing)
  const [pan] = useState(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { setPos((p) => { from.current = p; return p; }); },
    onPanResponderMove: (_, g) => setPos({
      x: free.current.w > 0 ? clamp(from.current.x + g.dx / free.current.w, 0, 1) : 0.5,
      y: free.current.h > 0 ? clamp(from.current.y + g.dy / free.current.h, 0, 1) : 0.5,
    }),
  }));
  // (only the part picked plays)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/immutability -- (expo-video's player is changed directly)
    if (time.currentTime < start || time.currentTime >= start + len) player.currentTime = start;
  }, [time, start, len, player]);
  const make = async () => {
    setBusy(true);
    const r = await req('clips:sticker', { id, start, len, x: pos.x, y: pos.y, size: scale, name: name.trim() });
    setBusy(false);
    if (r.error) return Alert.alert('ReTidl', t(r.error));
    haptic.success();
    S.me.stickers = r.stickers; // eslint-disable-line react-hooks/immutability -- (when tapped)
    changed();
    router.back();
  };
  const secs = (v) => `${v.toFixed(1).replace(/\.0$/, '')} ${t('sec')}`;
  return (
    <View style={[st.page, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12 }]}>
      <View style={st.head}>
        <Pressable onPress={() => router.back()} hitSlop={10}><Icon name="close" size={24} color={C.strong} /></Pressable>
        <Text style={st.title}>{t('Turn into sticker')}</Text>
        <View style={{ width: 24 }} />
      </View>
      <View style={{ width: W, height: H, alignSelf: 'center', backgroundColor: '#000' }}>
        <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} allowsPictureInPicture={false} surfaceType="textureView" />
        <View {...pan.panHandlers} style={[st.box, { width: side, height: side, left: (W - side) * pos.x, top: (H - side) * pos.y }]} />
      </View>
      <Text style={st.hint}>{t('Drag the square over the part you want.')}</Text>
      <Stepper label={t('Size')} value={`${Math.round(scale * 100)}%`} onLess={() => setScale((v) => clamp(v - 0.1, 0.3, 1))} onMore={() => setScale((v) => clamp(v + 0.1, 0.3, 1))} />
      <Stepper label={t('Start')} value={secs(start)} onLess={() => setStart((v) => clamp(v - 0.5, 0, dur - 1))} onMore={() => setStart((v) => clamp(v + 0.5, 0, dur - 1))} />
      <Stepper label={t('Length')} value={secs(len)} onLess={() => setLen((v) => clamp(v - 1, 1, MAX))} onMore={() => setLen((v) => clamp(v + 1, 1, Math.min(MAX, Math.ceil(dur - start))))} />
      <TextInput value={name} onChangeText={setName} placeholder={t('Sticker name')} placeholderTextColor={C.faint} maxLength={32} autoCapitalize="none" style={st.input} keyboardAppearance="dark" />
      <Pressable disabled={busy} onPress={make} style={({ pressed }) => [st.make, (pressed || busy) && { opacity: 0.7 }]}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={st.makeText}>{t('Make sticker')}</Text>}
      </Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: 16, gap: 10, backgroundColor: C.bg },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  title: { color: C.strong, fontSize: 17, fontWeight: '800' },
  box: { position: 'absolute', borderWidth: 2, borderColor: '#fff', backgroundColor: 'rgba(255,255,255,0.08)' },
  hint: { color: C.muted, fontSize: 13, textAlign: 'center' },
  step: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 42, paddingHorizontal: 12, borderRadius: 12, backgroundColor: C.bg1 },
  stepLabel: { flex: 1, color: C.strong, fontSize: 15, fontWeight: '600' },
  stepBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center' },
  stepValue: { color: C.strong, fontSize: 14.5, fontWeight: '700', minWidth: 54, textAlign: 'center' },
  input: { height: 44, paddingHorizontal: 12, borderRadius: 12, backgroundColor: C.bg1, color: C.strong, fontSize: 15 },
  make: { height: 48, borderRadius: 12, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center', marginTop: 'auto' },
  makeText: { color: '#fff', fontSize: 16, fontWeight: '800' },
});
