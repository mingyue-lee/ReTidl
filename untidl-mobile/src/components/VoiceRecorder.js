// Recording a voice message (server/voicenotes.js), over the composer: the phone app has no recorder of its own, so
// the web layer behind it records (public/js/mobileapp.js voiceCmd: start / stop / cancel, its answers come back
// through lib/web onVrec). Recording (time, live bars) → listening to it before sending (play, listen once or not,
// delete) → send.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native';
import Reanimated, { FadeIn } from 'react-native-reanimated';
import { Camera } from 'expo-camera';
import { useVideoPlayer } from 'expo-video';
import { Text } from './Txt';
import { Icon, haptic } from './ui';
import { Alert } from '../lib/alert';
import { C } from '../lib/config';
import { req } from '../lib/data';
import { onVrec, sendWeb } from '../lib/web';
import { solo, unsolo } from '../lib/playing';
import { t } from '../lib/i18n';

export const mmss = (s) => `${Math.floor((s || 0) / 60)}:${String(Math.floor((s || 0) % 60)).padStart(2, '0')}`;

export function Bars({ wave, progress = 0, color = C.brand, idle = C.muted, n = 36 }) {
  const w = wave?.length ? wave : Array.from({ length: n }, (_, i) => 2 + ((i * 7) % 5));
  return (
    <View style={st.bars}>
      {w.map((x, i) => <View key={i} style={[st.bar, { height: `${Math.max(1, x) * 10 + 8}%`, backgroundColor: i / w.length < progress ? color : idle, opacity: i / w.length < progress ? 1 : 0.55 }]} />)}
    </View>
  );
}

export default function VoiceRecorder({ c, replyTo, onClose, onSent }) {
  const [state, setState] = useState('starting'); // starting | recording | uploading | ready | sending
  const [sec, setSec] = useState(0);
  const [live, setLive] = useState([]);
  const [ready, setReady] = useState(null); // { voiceId, duration, wave, preview }
  const [once, setOnce] = useState(false);
  const [playing, setPlaying] = useState(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    const off = onVrec((m) => {
      if (!alive.current) return;
      if (m.state === 'recording') setState('recording');
      else if (m.state === 'level') { setSec(m.sec); setLive((l) => [...l.slice(-44), m.v]); }
      else if (m.state === 'uploading') setState('uploading');
      else if (m.state === 'ready') { setReady(m); setState('ready'); haptic.light(); }
      else if (m.state === 'error') { Alert.alert('ReTidl', t(m.error)); onClose(); }
    });
    (async () => {
      // the microphone for this app first (the web layer can only use it then)
      let ok = true;
      try { ok = (await Camera.requestMicrophonePermissionsAsync()).granted; } catch { ok = true; }
      if (!alive.current) return;
      if (!ok) {
        Alert.alert(t('Microphone'), t('Allow the microphone to record a voice message.'), [{ text: t('Cancel'), style: 'cancel' }, { text: t('Open Settings'), onPress: () => Linking.openSettings().catch(() => {}) }]);
        return onClose();
      }
      haptic.medium();
      sendWeb({ type: 'vrec', action: 'start' });
    })();
    return () => { alive.current = false; off(); sendWeb({ type: 'vrec', action: 'cancel' }); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const stop = () => { haptic.light(); setState('uploading'); sendWeb({ type: 'vrec', action: 'stop' }); };
  const cancel = () => { haptic.light(); sendWeb({ type: 'vrec', action: 'cancel' }); onClose(); };
  const send = async () => {
    if (!ready) return;
    setState('sending');
    setPlaying(false);
    const r = await req('message:send', { channelId: c.id, content: '', voice: { id: ready.voiceId, once, wave: ready.wave }, nonce: String(Date.now()) + 'vn', ...(replyTo ? { replyTo } : {}) });
    if (r.error) { Alert.alert('ReTidl', t(r.error)); setState('ready'); return; }
    haptic.success();
    if (ready.left !== undefined && ready.left <= 3) Alert.alert('ReTidl', t('{n} voice messages left this week.').replace('{n}', ready.left));
    onSent?.();
    onClose();
  };

  return (
    <Reanimated.View entering={FadeIn.duration(160)} style={st.wrap}>
      {state === 'starting' || state === 'recording' ? (
        <>
          <View style={st.dot} />
          <Text style={st.timer}>{mmss(sec)}</Text>
          <View style={st.live}>{live.map((v, i) => <View key={i} style={[st.liveBar, { height: `${Math.max(1, Math.round(v * 9)) * 10 + 8}%` }]} />)}</View>
          <Pressable hitSlop={8} onPress={cancel} style={st.x}><Icon name="delete" size={22} color={C.muted} /></Pressable>
          <Pressable onPress={stop} disabled={state !== 'recording'} style={[st.stop, state !== 'recording' && { opacity: 0.5 }]}><View style={st.sq} /></Pressable>
        </>
      ) : state === 'uploading' || state === 'sending' ? (
        <View style={st.center}><ActivityIndicator color={C.brand} /><Text style={st.muted}>{t(state === 'sending' ? 'Sending voice message…' : 'Recording…')}</Text></View>
      ) : ready ? (
        <>
          <Pressable onPress={() => { haptic.light(); setPlaying((p) => !p); }} style={st.play}><Icon name={playing ? 'pause' : 'play-arrow'} size={24} color="#fff" /></Pressable>
          {playing ? <Preview url={ready.preview} duration={ready.duration} wave={ready.wave} onEnd={() => setPlaying(false)} /> : <View style={{ flex: 1 }}><Bars wave={ready.wave} /></View>}
          <Text style={st.time}>{mmss(ready.duration)}</Text>
          <Pressable hitSlop={6} onPress={() => { haptic.light(); setOnce((o) => !o); }} style={[st.once, once && st.onceOn]}><Text style={[st.oneText, once && { color: C.onBrand }]}>1</Text></Pressable>
          <Pressable hitSlop={8} onPress={cancel} style={st.x}><Icon name="delete" size={22} color={C.muted} /></Pressable>
          <Pressable onPress={send} style={st.send}><Icon name="send" size={19} color={C.onBrand} /></Pressable>
        </>
      ) : null}
    </Reanimated.View>
  );
}

/** the recording, playing before it's sent (from the server's preview link) */
function Preview({ url, duration, wave, onEnd }) {
  const player = useVideoPlayer(url, (p) => { solo(p); p.play(); });
  const [p, setP] = useState(0);
  useEffect(() => {
    const iv = setInterval(() => {
      const d = player.duration || duration || 1;
      setP(Math.min(1, player.currentTime / d));
      if (player.currentTime >= d - 0.15 && !player.playing) { clearInterval(iv); onEnd(); }
    }, 100);
    return () => { clearInterval(iv); unsolo(player); };
  }, [player]); // eslint-disable-line react-hooks/exhaustive-deps
  return <View style={{ flex: 1 }}><Bars wave={wave} progress={p} /></View>;
}

const st = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 10, marginTop: 8, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 22, backgroundColor: C.bg1, minHeight: 54 },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#ff453a' },
  timer: { color: C.strong, fontWeight: '700', fontSize: 15, minWidth: 40, fontVariant: ['tabular-nums'] },
  live: { flex: 1, height: 30, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 2, overflow: 'hidden' },
  liveBar: { width: 3, borderRadius: 2, backgroundColor: '#ff453a' },
  bars: { height: 30, flexDirection: 'row', alignItems: 'center', gap: 2 },
  bar: { flex: 1, maxWidth: 4, minWidth: 2, borderRadius: 2 },
  x: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  stop: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#ff453a', alignItems: 'center', justifyContent: 'center' },
  sq: { width: 14, height: 14, borderRadius: 3, backgroundColor: '#fff' },
  play: { width: 38, height: 38, borderRadius: 19, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' },
  time: { color: C.muted, fontSize: 13, minWidth: 34, fontVariant: ['tabular-nums'] },
  once: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.brand, alignItems: 'center', justifyContent: 'center' },
  onceOn: { backgroundColor: C.brand, borderStyle: 'solid' },
  oneText: { color: C.brand, fontSize: 12, fontWeight: '800' },
  send: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  muted: { color: C.muted, fontSize: 14 },
});
