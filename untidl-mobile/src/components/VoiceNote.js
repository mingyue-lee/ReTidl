// A voice message in a chat (server/voicenotes.js): play / pause with its bars and time; "listen once" ones ask
// first and then play their one time; heard or expired ones say so. The link to listen comes from voice:url.
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useVideoPlayer } from 'expo-video';
import { Text } from './Txt';
import { Icon, haptic } from './ui';
import { Alert } from '../lib/alert';
import { C, SERVER } from '../lib/config';
import { S, req } from '../lib/data';
import { solo, unsolo } from '../lib/playing';
import { t } from '../lib/i18n';
import { Bars, mmss } from './VoiceRecorder';

export default function VoiceNote({ m, c, onHold, width = 240 }) {
  const v = m.voice;
  const [url, setUrl] = useState(null);
  const [state, setState] = useState({ p: 0, at: 0, paused: false });
  if (!v) return null;
  const mine = m.authorId === S.me?.id;
  if (v.expired || (v.once && !mine && v.heard?.[S.me?.id] && !url)) {
    return (
      <Pressable onLongPress={onHold} delayLongPress={260} style={[st.box, st.gone, { width }]}>
        {v.once ? <View style={st.one}><Text style={st.oneText}>1</Text></View> : <Icon name="mic" size={18} color={C.muted} />}
        <Text style={st.goneText}>{t(v.expired && !v.once ? 'This voice message has expired.' : 'Voice message · opened')}</Text>
      </Pressable>
    );
  }
  const start = async () => {
    haptic.light();
    if (url) return setState((s) => ({ ...s, paused: !s.paused }));
    const go = async () => {
      const r = await req('voice:url', { channelId: c.id, id: m.id });
      if (r.error) return Alert.alert('ReTidl', t(r.error));
      setState({ p: 0, at: 0, paused: false });
      setUrl(r.url.startsWith('http') ? r.url : SERVER + r.url);
    };
    if (v.once && !mine) Alert.alert(t('Listen-once voice message'), t('Listen to it once? It disappears after that.'), [{ text: t('Cancel'), style: 'cancel' }, { text: t('Listen'), onPress: go }]);
    else go();
  };
  if (v.once && !mine && !url) {
    return (
      <Pressable onPress={start} onLongPress={onHold} delayLongPress={260} style={[st.box, st.onceBox, { width }]}>
        <View style={st.one}><Text style={st.oneText}>1</Text></View>
        <Text style={st.onceText}>{t('Listen-once voice message')} · {mmss(v.duration)}</Text>
      </Pressable>
    );
  }
  return (
    <Pressable onPress={start} onLongPress={onHold} delayLongPress={260} style={[st.box, { width }]}>
      <View style={st.play}><Icon name={url && !state.paused ? 'pause' : 'play-arrow'} size={24} color="#fff" /></View>
      <View style={{ flex: 1 }}><Bars wave={v.wave} progress={state.p} /></View>
      <Text style={st.time}>{mmss(url ? state.at : v.duration)}</Text>
      {v.once ? <View style={st.one}><Text style={st.oneText}>1</Text></View> : null}
      {url ? <Player url={url} paused={state.paused} duration={v.duration} onTime={(p, at) => setState((s) => ({ ...s, p, at }))} onEnd={() => { setUrl(null); setState({ p: 0, at: 0, paused: false }); }} /> : null}
    </Pressable>
  );
}

function Player({ url, paused, duration, onTime, onEnd }) {
  const player = useVideoPlayer(url, (p) => { solo(p); p.play(); });
  useEffect(() => { if (paused) player.pause(); else { solo(player); player.play(); } }, [paused, player]);
  useEffect(() => {
    let started = false;
    const iv = setInterval(() => {
      const d = player.duration || duration || 1;
      if (player.playing) started = true;
      onTime(Math.min(1, player.currentTime / d), player.currentTime);
      if (started && !player.playing && player.currentTime >= d - 0.2) { clearInterval(iv); onEnd(); }
    }, 100);
    return () => { clearInterval(iv); unsolo(player); };
  }, [player]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

const st = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingLeft: 8, paddingRight: 12, borderRadius: 22, backgroundColor: C.bg1 },
  play: { width: 38, height: 38, borderRadius: 19, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' },
  time: { color: C.muted, fontSize: 12.5, minWidth: 32, fontVariant: ['tabular-nums'] },
  one: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.brand, alignItems: 'center', justifyContent: 'center' },
  oneText: { color: C.brand, fontSize: 11, fontWeight: '800' },
  onceBox: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.brand, paddingHorizontal: 14, paddingVertical: 12 },
  onceText: { flex: 1, color: C.strong, fontSize: 14 },
  gone: { paddingHorizontal: 14, paddingVertical: 12 },
  goneText: { flex: 1, color: C.muted, fontSize: 14 },
});
