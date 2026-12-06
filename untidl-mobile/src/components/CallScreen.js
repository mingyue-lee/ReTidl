// A call, drawn natively over the app. The call itself is made by the app (lib/call.js, react-native-webrtc) and
// says how it goes in S.call (who is in it, muted, deafened, video streams, who is speaking); on builds without it,
// the hidden web layer makes the call (components/WebHost.js) and shows itself for video.
//   ringing / a DM call:  who it is, a big picture, a glass panel of buttons (as a phone's own call screen)
//   video:                their video full screen, mine in a small box that can be dragged, a glass bar
//   a voice channel or a group call: everyone as tiles (with their video), a glass bar
// Everywhere: what people say as PC-style comic bubbles, the sound panel, deafen.
import { onKeyboard } from '../lib/keyboard';
import { memo, useCallback, useEffect, useState } from 'react';
import { Animated, AppState, Easing, Keyboard, PanResponder, Pressable, Text as RNText, ScrollView, StyleSheet, Vibration, View, useWindowDimensions } from 'react-native';
import { Alert } from '../lib/alert';
import { useVideoPlayer } from 'expo-video';
import { Image } from 'expo-image';
import * as Notifications from 'expo-notifications';
import UntidlCall from '../../modules/untidl-call/src/UntidlCallModule';
import { C, IOS } from '../lib/config';
import { Text, TextInput } from './Txt';
import Reanimated, { FadeIn, FadeInDown, FadeOut, FadeOutUp, LinearTransition, ZoomIn } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { S, changed, dmOther, incomingCall, req, user, useS } from '../lib/data';
import { avatarUrl, channelTitle, uname } from '../lib/format';
import { sendWeb } from '../lib/web';
import { rtc } from '../lib/webrtc';
import { callAction, nativeCalls, startCall } from '../lib/call';
import { canRoute, setCallAudio } from '../lib/callaudio';
import { openPage } from '../lib/nav';
import { Avatar, Icon, haptic } from './ui';
import { Glass } from './Glass';
import { t } from '../lib/i18n';

const DARK = '#0c0c0e'; // (call screens stay dark, whatever the theme: white words on them)
const RED = '#e5202e';
const GREEN = '#22b04b';
const mmss = (ms) => { const x = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`; };

/** the time a call has gone on, ticking by itself (so the rest of the screen isn't drawn again every second) */
function Clock({ since, style }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const tm = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(tm); }, []);
  return <Text style={style}>{mmss(now - (since || now))}</Text>;
}

/** a button that springs when pressed */
function Press({ onPress, disabled, children, style, hitSlop }) {
  const s = useState(() => new Animated.Value(1))[0];
  return (
    <Pressable disabled={disabled} hitSlop={hitSlop} onPress={() => { haptic.light(); onPress(); }}
      onPressIn={() => Animated.spring(s, { toValue: 0.9, useNativeDriver: true, speed: 60, bounciness: 0 }).start()}
      onPressOut={() => Animated.spring(s, { toValue: 1, useNativeDriver: true, speed: 20, bounciness: 0 }).start()}>
      <Animated.View style={[style, { transform: [{ scale: s }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

/** a round glass button (on: white; `color`: a solid one, as End and Accept) */
function Round({ icon, size = 64, on, color, onPress, off, iconSize }) {
  const inner = <Icon name={icon} size={iconSize || Math.round(size * 0.43)} color={on ? '#111' : '#fff'} />;
  return (
    <Press onPress={onPress} disabled={off} style={{ opacity: off ? 0.35 : 1 }}>
      {color || on
        ? <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: on ? '#fff' : color, alignItems: 'center', justifyContent: 'center' }}>{inner}</View>
        : <Glass radius={size / 2} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>{inner}</Glass>}
    </Press>
  );
}
function Btn({ label, ...p }) {
  return (
    <View style={{ alignItems: 'center', gap: 8, width: 92 }}>
      <Round size={68} {...p} />
      <Text style={[st.btnLabel, p.off && { opacity: 0.4 }]} numberOfLines={1}>{label}</Text>
    </View>
  );
}

/**
 * What someone said, as on the PC: a white comic bubble with a thick dark outline and a hard shadow, their name in
 * small blue letters, popping in with a wobble and floating away.
 */
const Comic = memo(function Comic({ name, text, tail = true }) {
  return (
    <Reanimated.View entering={FadeInDown.duration(220)} exiting={FadeOutUp.duration(500)} style={{ alignItems: 'center', maxWidth: 250 }}>
      <View>
        <View style={st.comicShadow} />
        <View style={st.comic}>
          {name ? <RNText style={st.comicName} numberOfLines={1}>{name}</RNText> : null}
          <RNText style={st.comicText} numberOfLines={4}>{text}</RNText>
        </View>
      </View>
      {tail ? <View style={st.comicTail} /> : null}
    </Reanimated.View>
  );
});
const bubbleOf = (s, uid) => { const b = s.bubbles?.[uid]; return b && Date.now() - b.at < 6000 ? b : null; };

/**
 * The phone rings while a call rings for me. Android: its own incoming-call screen (modules/untidl-call, the one a
 * call push shows), with the phone's ringtone. iPhone: our ringtone (the web app's chord, assets/sounds/ring.wav)
 * looping, the phone vibrating, and the phone's own notification sound every few seconds as well.
 */
function useRingtone(ring, name) {
  // (Christmas mode: Jingle Bells on bells)
  const xmas = useS().christmas;
  const player = useVideoPlayer(IOS ? (xmas ? require('../../assets/sounds/xmas-ring.wav') : require('../../assets/sounds/ring.wav')) : null, (p) => { p.loop = true; p.volume = 1; });
  const cid = ring?.channelId || null;
  useEffect(() => {
    if (!cid) return;
    if (!IOS) {
      UntidlCall.showIncomingCall(cid, name || t('Incoming call…'), null, t('Incoming call…'), t('Accept'), t('Decline'));
      return () => UntidlCall.cancelIncomingCall(cid);
    }
    player.currentTime = 0; // eslint-disable-line react-hooks/immutability -- (expo-video's player is changed directly)
    player.play();
    Vibration.vibrate([0, 700, 1300], true);
    let n = 0;
    // (the phone's own sound every few seconds, only while the app is in the background: in front, the ringtone is enough)
    const nudge = () => { if (n++ < 8 && AppState.currentState !== 'active') Notifications.scheduleNotificationAsync({ content: { title: name || t('Incoming call…'), body: t('Incoming call…'), sound: 'default', data: { kind: 'ring' } }, trigger: null }).catch(() => {}); };
    nudge();
    const tm = setInterval(nudge, 4000);
    return () => { clearInterval(tm); player.pause(); Vibration.cancel(); UntidlCall.cancelIncomingCall(cid); Notifications.dismissAllNotificationsAsync().catch(() => {}); };
  }, [cid, player]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** the sound panel in a call: your sounds and your servers'; a tap plays one for everyone here; the note mutes them for you */
function SoundPanel({ bottom, channel, off, onClose, onManage }) {
  const [x, setX] = useState(null);
  const [q, setQ] = useState('');
  useEffect(() => { req('sounds:list').then((r) => setX(r.error ? { mine: [], servers: [] } : r)); }, []);
  const play = useCallback(async (id, serverId) => {
    haptic.light();
    const r = await req('sound:play', { id, serverId });
    if (r.error) Alert.alert('ReTidl', t(r.error));
  }, []);
  const k = q.trim().toLocaleLowerCase('tr');
  const groups = (x ? [[t('My sounds'), x.mine, null], ...x.servers.filter((v) => v.sounds.length && (x.anywhere || v.id === channel?.serverId)).map((v) => [v.name, v.sounds, v.id])] : [])
    .map(([title, list, id]) => [title, k ? list.filter((v) => v.name.toLocaleLowerCase('tr').includes(k)) : list, id]).filter(([, list]) => !k || list.length);
  return (
    <Reanimated.View entering={FadeInDown.duration(200)} exiting={FadeOut.duration(150)} style={[st.soundsWrap, { bottom }]}>
      <Glass radius={26} style={st.sounds}>
        <View style={st.soundsTop}>
          <Text style={st.soundsTitle}>{t('Sounds')}</Text>
          <Pressable onPress={onManage} hitSlop={8}><Text style={st.soundsAdd}>{t('Add a sound')}</Text></Pressable>
          <Pressable onPress={() => { haptic.light(); callAction('soundsOff'); }} hitSlop={8} style={[st.soundsMute, off && { backgroundColor: RED }]}>
            <Icon name={off ? 'music-off' : 'music-note'} size={18} color="#fff" />
            <Text style={st.soundsMuteText}>{t(off ? 'Muted' : 'On')}</Text>
          </Pressable>
          <Pressable onPress={onClose} hitSlop={10}><Icon name="close" size={22} color="#fff" /></Pressable>
        </View>
        <View style={st.soundsSearch}>
          <Icon name="search" size={18} color="rgba(255,255,255,0.5)" />
          <TextInput value={q} onChangeText={setQ} placeholder={t('Find the perfect sound')} placeholderTextColor="rgba(255,255,255,0.5)" style={st.soundsInput} keyboardAppearance="dark" autoCorrect={false} />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled">
          {!x ? <Text style={st.soundsNone}>…</Text> : null}
          {groups.map(([title, list, serverId]) => (
            <View key={serverId || 'mine'}>
              <Text style={st.soundsHead} numberOfLines={1}>{title}</Text>
              <View style={st.soundsGrid}>
                {list.map((v) => <Pressable key={v.id} onPress={() => play(v.id, serverId)} style={({ pressed }) => [st.sound, pressed && { opacity: 0.6, transform: [{ scale: 0.96 }] }]}>{v.emoji ? <Text style={{ fontSize: 16 }}>{v.emoji}</Text> : <Icon name="music-note" size={16} color="rgba(255,255,255,0.6)" />}<Text style={st.soundName} numberOfLines={2}>{v.name}</Text></Pressable>)}
                {!list.length ? <Text style={st.soundsNone}>{t('No sounds yet.')}</Text> : null}
              </View>
            </View>
          ))}
        </ScrollView>
      </Glass>
    </Reanimated.View>
  );
}

/** the box for a bubble ("say something"), on the keyboard */
function SayBar({ onDone }) {
  const insets = useSafeAreaInsets();
  const [kb, setKb] = useState(0);
  const [said, setSaid] = useState('');
  useEffect(() => {
    return onKeyboard(setKb);
  }, []);
  const say = () => {
    const v = said.trim();
    if (v) { callAction('bubble', { text: v }); haptic.light(); }
    setSaid(''); onDone(); Keyboard.dismiss();
  };
  return (
    <Reanimated.View entering={FadeInDown.duration(200)} exiting={FadeOut.duration(120)} style={[st.sayWrap, { bottom: kb ? kb + 10 : insets.bottom + 110 }]}>
      <Glass radius={26} style={st.sayBar}>
        <TextInput value={said} onChangeText={setSaid} autoFocus maxLength={120} placeholder={t('Say something')} placeholderTextColor="rgba(255,255,255,0.55)" onSubmitEditing={say} returnKeyType="send" style={st.sayInput} keyboardAppearance="dark" />
        <Pressable onPress={say} style={st.sayBtn}><Icon name="send" size={18} color="#fff" /></Pressable>
      </Glass>
    </Reanimated.View>
  );
}

/** the extras every call has: the sound panel and the bubble box, opened from the buttons */
function useExtras(c, onHide, bottom) {
  const [saying, setSaying] = useState(false);
  const [sounds, setSounds] = useState(false);
  const extras = (
    <>
      {saying ? <SayBar onDone={() => setSaying(false)} /> : null}
      {sounds ? <SoundPanel bottom={bottom} channel={c} off={S.call?.soundsOff} onClose={() => setSounds(false)} onManage={() => { setSounds(false); onHide(); openPage('sounds'); }} /> : null}
    </>
  );
  return { saying, sounds, extras, toggleSay: () => { setSounds(false); setSaying((v) => !v); }, toggleSounds: () => { setSaying(false); setSounds((v) => !v); } };
}

/** a video, drawn by WebRTC (only on builds with it) */
function Video({ url, mirror, style, fit = 'cover' }) {
  const W = rtc();
  if (!W || !url) return null;
  return <W.RTCView streamURL={url} style={style || StyleSheet.absoluteFill} objectFit={fit} mirror={!!mirror} zOrder={0} />;
}

// ---------------------------------------------------------------- a voice channel / a group call
const Tile = memo(function Tile({ p, u, w, h, bubble, speaking, video, mirror }) {
  return (
    <Reanimated.View entering={ZoomIn.duration(240)} exiting={FadeOut.duration(160)} layout={LinearTransition.duration(220)} style={[st.tile, { width: w, height: h }]}>
      {video ? <View style={[StyleSheet.absoluteFill, { borderRadius: 18, overflow: 'hidden' }]}><Video url={video} mirror={mirror} /></View> : <Avatar u={u} size={Math.min(92, w * 0.42)} />}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, st.tileRing, speaking && st.tileSpeaking]} />
      <Glass radius={10} style={st.tileName}><Text style={st.tileText} numberOfLines={1}>{p.me ? t('You') : uname(u)}</Text></Glass>
      <View style={st.tileIcons}>
        {p.deafened ? <View style={st.tileIc}><Icon name="headset-off" size={13} color="#fff" /></View> : p.muted ? <View style={st.tileIc}><Icon name="mic-off" size={13} color="#fff" /></View> : null}
      </View>
      {bubble ? <View pointerEvents="none" style={st.tileBubble}><Comic key={bubble.at} text={bubble.text} /></View> : null}
    </Reanimated.View>
  );
});

function VoiceRoom({ call, c, s, onHide }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const x = useExtras(c, onHide, insets.bottom + 96);
  const ids = new Map();
  ids.set(S.me?.id, { id: S.me?.id, muted: !!call.muted, deafened: !!call.deafened, me: true });
  for (const p of call.people || []) if (!ids.has(p.id)) ids.set(p.id, p);
  for (const [id, v] of Object.entries(s.voice || {})) if (v?.channelId === call.channelId && !ids.has(id)) ids.set(id, { id, muted: !!v.muted, deafened: !!v.deafened, video: !!(v.video || v.screen) });
  const people = [...ids.values()].filter((p) => p.id);
  const cols = people.length <= 1 ? 1 : 2;
  const gap = 10;
  const tileW = (width - 24 - gap * (cols - 1)) / cols;
  const tileH = people.length <= 2 ? tileW * (cols === 1 ? 0.8 : 1.2) : tileW * 0.9;
  const speaking = new Set(call.speaking || []);
  return (
    <Reanimated.View entering={FadeIn.duration(200)} style={[StyleSheet.absoluteFill, { backgroundColor: DARK }]}>
      <LinearGradient colors={[C.brand + '33', DARK, DARK]} style={StyleSheet.absoluteFill} />
      <View style={[st.vTop, { paddingTop: insets.top + 6 }]}>
        <Round icon="keyboard-arrow-down" size={44} iconSize={26} onPress={onHide} />
        <View style={{ flex: 1, alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Icon name={c?.serverId ? 'volume-up' : 'call'} size={17} color="#fff" /><Text style={st.vName} numberOfLines={1}>{c?.serverId ? c.name : c ? channelTitle(c) : call.title}</Text></View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {call.server || c?.serverId ? <Text style={st.vSub} numberOfLines={1}>{call.server || s.servers[c?.serverId]?.name}</Text> : null}
            <Clock since={call.since} style={st.vSub} />
          </View>
        </View>
        {c?.type === 'group'
          ? <Round icon="person-add" size={44} iconSize={21} onPress={() => { onHide(); router.push({ pathname: '/groupadd', params: { cid: c.id } }); }} />
          : <Round icon="chat-bubble" size={44} iconSize={19} onPress={() => { onHide(); router.push(`/chat/${call.channelId}`); }} />}
      </View>
      {call.noMic && !call.muted ? <NoMic /> : null}
      <ScrollView contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap, padding: 12, paddingTop: 26, paddingBottom: 140 }}>
        {people.map((p) => {
          const me = p.id === S.me?.id;
          const video = me ? call.local : call.remote?.[p.id];
          return <Tile key={p.id} p={p} u={user(p.id)} w={tileW} h={tileH} bubble={bubbleOf(s, p.id)} speaking={speaking.has(p.id)} video={video} mirror={me && call.facing !== 'environment'} />;
        })}
      </ScrollView>
      {x.extras}
      <View pointerEvents="box-none" style={[st.barRow, { bottom: insets.bottom + 14 }]}>
        <Reanimated.View entering={FadeInDown.delay(60).duration(260)}>
          <Glass radius={36} style={st.bar}>
            <Round size={48} iconSize={23} icon={call.muted ? 'mic-off' : 'mic'} on={call.muted} onPress={() => callAction('mute')} />
            <Round size={48} iconSize={23} icon={call.deafened ? 'headset-off' : 'headset'} on={call.deafened} onPress={() => callAction('deafen')} />
            {canRoute ? <Round size={48} iconSize={23} icon="volume-up" on={!!s.speaker} onPress={toggleSpeaker} /> : null}
            <Round size={48} iconSize={23} icon="videocam" on={call.video} onPress={() => callAction('camera')} />
            {c?.type === 'om' ? null : <Round size={48} iconSize={23} icon="music-note" on={x.sounds} onPress={x.toggleSounds} />}
            <Round size={48} iconSize={23} icon="add-comment" on={x.saying} onPress={x.toggleSay} />
            <Round size={48} iconSize={23} icon="call-end" color={RED} onPress={() => { callAction('hangup'); onHide(); }} />
          </Glass>
        </Reanimated.View>
      </View>
    </Reanimated.View>
  );
}

function NoMic() {
  return (
    <Pressable onPress={() => { haptic.light(); callAction('remic'); }} style={({ pressed }) => [st.noMic, pressed && { opacity: 0.7 }]}>
      <Icon name="mic-off" size={18} color="#fff" />
      <Text style={st.noMicText} numberOfLines={2}>{t("Your microphone isn't working. Tap to try again.")}</Text>
    </Pressable>
  );
}

// ---------------------------------------------------------------- a video call (the app's own calls)
function VideoCall({ call, c, s, who, name, onHide }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [chrome, setChrome] = useState(true);
  const x = useExtras(c, onHide, insets.bottom + 100);
  const remoteId = (who?.id && call.remote?.[who.id] ? who.id : Object.keys(call.remote || {})[0]) || null;
  const main = remoteId ? call.remote[remoteId] : call.local;
  const mainMine = !remoteId;
  const pip = remoteId ? call.local : null;
  // the small box: dragged anywhere, then it settles in the nearest corner
  const PW = 112, PH = 168, M = 12;
  const pos = useState(() => new Animated.ValueXY({ x: width - PW - M, y: height - PH - insets.bottom - 120 }))[0];
  const drag = useState(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { pos.extractOffset(); },
    onPanResponderMove: Animated.event([null, { dx: pos.x, dy: pos.y }], { useNativeDriver: false }),
    onPanResponderRelease: (_, g) => {
      pos.flattenOffset();
      const cx = pos.x._value + PW / 2, cy = pos.y._value + PH / 2;
      const tx = cx < width / 2 ? M : width - PW - M;
      const ty = cy < height / 2 ? insets.top + 70 : height - PH - insets.bottom - 120;
      Animated.spring(pos, { toValue: { x: tx, y: ty }, useNativeDriver: false, damping: 18, stiffness: 180, velocity: { x: g.vx, y: g.vy } }).start();
    },
  }))[0];
  const otherMuted = who?.id && s.voice?.[who.id]?.channelId === call.channelId && (s.voice[who.id].muted || s.voice[who.id].deafened);
  const bub = [who?.id, S.me?.id].map((id) => id && bubbleOf(s, id) && { id, ...bubbleOf(s, id) }).filter(Boolean);
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={() => setChrome((v) => !v)}>
        {main ? <Video url={main} mirror={mainMine && call.facing !== 'environment'} /> : <View style={st.mid}><Avatar u={who} size={140} frame={false} /></View>}
      </Pressable>
      {chrome ? (
        <Reanimated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(160)} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
          <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0.55)', 'transparent']} style={[st.shade, { height: insets.top + 120 }]} />
          <View style={[st.head, { paddingTop: insets.top + 6 }]}>
            <Round icon="close-fullscreen" size={48} iconSize={21} onPress={onHide} />
            <View style={{ flex: 1, alignItems: 'center', paddingTop: 2 }}>
              <Text style={st.name} numberOfLines={1}>{name}</Text>
              {call.waiting ? <Text style={st.status}>{t('Ringing…')}</Text> : <Clock since={call.since} style={st.status} />}
            </View>
            <Round icon="chat-bubble" size={48} iconSize={19} onPress={() => { onHide(); router.push(`/chat/${call.channelId}`); }} />
          </View>
          {otherMuted ? <View style={st.pillRow}><Glass radius={20} style={st.pill}><Text style={st.pillText} numberOfLines={1}>{t('{name} is muted', { name: uname(who) })}</Text></Glass></View> : null}
        </Reanimated.View>
      ) : null}
      {call.noMic && !call.muted ? <View style={{ position: 'absolute', top: insets.top + 120, left: 0, right: 0 }}><NoMic /></View> : null}
      <View pointerEvents="none" style={[st.videoBubbles, { top: insets.top + 130 }]}>
        {bub.map((b) => <Comic key={b.id + b.at} name={b.id === S.me?.id ? t('You') : uname(user(b.id))} text={b.text} />)}
      </View>
      {pip ? (
        <Animated.View {...drag.panHandlers} style={[st.pip, { width: PW, height: PH, transform: pos.getTranslateTransform() }]}>
          <Video url={pip} mirror={call.facing !== 'environment'} />
          <Pressable onPress={() => callAction('flipCamera')} hitSlop={6} style={st.pipFlip}><Icon name="flip-camera-ios" size={17} color="#fff" /></Pressable>
        </Animated.View>
      ) : null}
      {x.extras}
      {chrome ? (
        <Reanimated.View entering={FadeInDown.duration(200)} exiting={FadeOut.duration(150)} pointerEvents="box-none" style={[st.barRow, { bottom: insets.bottom + 14 }]}>
          <Glass radius={38} style={st.bar}>
            <Round size={50} iconSize={23} icon="flip-camera-ios" off={!call.video} onPress={() => callAction('flipCamera')} />
            {canRoute ? <Round size={50} iconSize={23} icon="volume-up" on={!!s.speaker} onPress={toggleSpeaker} /> : null}
            <Round size={50} iconSize={23} icon={call.video ? 'videocam' : 'videocam-off'} on={call.video} onPress={() => callAction('camera')} />
            <Round size={50} iconSize={23} icon={call.muted ? 'mic-off' : 'mic'} on={call.muted} onPress={() => callAction('mute')} />
            <Round size={50} iconSize={23} icon="music-note" on={x.sounds} onPress={x.toggleSounds} />
            <Round size={50} iconSize={23} icon="add-comment" on={x.saying} onPress={x.toggleSay} />
            <Round size={50} iconSize={23} icon="call-end" color={RED} onPress={() => { callAction('hangup'); onHide(); }} />
          </Glass>
        </Reanimated.View>
      ) : null}
    </View>
  );
}

// (the speaker button, in every call view)
function toggleSpeaker() { S.speaker = !S.speaker; S.speakerSet = true; setCallAudio(true, S.speaker, true); changed(); }

/**
 * Where the call's sound goes. A call starts on the earpiece, like a phone call (the screen goes dark against the
 * ear); a server's voice channel or a video call on the loudspeaker. The speaker button switches it; headphones and
 * Bluetooth take it when connected. Set again a moment after the call starts (the call sets up its sound then).
 */
function useCallAudio(call) {
  const active = !!call && !call.waiting;
  const video = !!(call?.video || call?.remoteVideo);
  const loud = !!(call?.room && call?.server) || video;
  useEffect(() => {
    if (!active) { S.speakerSet = false; if (S.speaker) { S.speaker = false; changed(); } setCallAudio(false, false); return; }
    if (!S.speakerSet) S.speaker = loud;
    else if (video) S.speaker = true; // (a camera came on: video is watched away from the ear)
    setCallAudio(true, S.speaker);
    changed();
    const a = setTimeout(() => setCallAudio(true, S.speaker), 700);
    const b = setTimeout(() => setCallAudio(true, S.speaker), 2500);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [active, loud, video]);
}

export default function CallScreen() {
  const s = useS();
  const insets = useSafeAreaInsets();
  const pulse = useState(() => new Animated.Value(0))[0];
  const enter = useState(() => new Animated.Value(0))[0];
  const call = s.call;
  useCallAudio(call);
  // a call ringing for me: told by the web app, or seen by the app itself (the server's calls), whichever comes first
  const mine = incomingCall();
  // (the app's own calls: what rings is what the server says, on the app's own connection. The web layer's word
  // stayed when it was frozen in the background: a call declined or answered on another device kept ringing)
  const mineRing = mine ? { channelId: mine.channelId, by: mine.startedBy } : null;
  const ring = !call && (call === null && s.outgoing ? null : nativeCalls() ? mineRing : s.ring || mineRing);
  const video = !!(call && (call.video || call.remoteVideo));
  const webVideo = video && !call.native; // (older builds: the web layer draws the video call)
  const on = !webVideo && ((s.callShown && !!(call || ring || s.outgoing)) || (!call && !!mine));
  const ringChan = ring ? s.channels[ring.channelId] : null;
  const ringName = ring ? (ringChan && ringChan.type !== 'dm' ? channelTitle(ringChan) || uname(user(ring.by)) : uname(user(ring.by))) : '';
  useRingtone(on && ring ? ring : null, ringName);
  const cid = call?.channelId || ring?.channelId || s.outgoing;
  const c = s.channels[cid];
  const ringing = !!ring || !call || call.waiting;
  useEffect(() => {
    if (!on) return;
    enter.setValue(0);
    Animated.spring(enter, { toValue: 1, useNativeDriver: true, damping: 22, stiffness: 240 }).start();
    if (!ringing) return;
    const loop = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 1800, easing: Easing.out(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [on, ringing]); // eslint-disable-line react-hooks/exhaustive-deps
  const hide = () => { S.callShown = false; changed(); };
  const x = useExtras(c, hide, insets.bottom + 290);
  if (!on) return null;
  const caller = ring ? user(ring.by) : null;
  const who = c?.type === 'dm' ? dmOther(c) : caller || (c ? user(c.recipients?.find((r) => r !== S.me?.id)) : null);
  const name = c ? (c.type === 'dm' ? uname(who) : channelTitle(c)) : call?.title || (caller ? uname(caller) : '');
  // a server's voice channel and a group call once answered: everyone as tiles
  if (call && (call.room || c?.serverId || (c?.type === 'group' && !call.waiting))) return <VoiceRoom call={call} c={c} s={s} onHide={hide} />;
  if (call && video) return <VideoCall call={call} c={c} s={s} who={who} name={name} onHide={hide} />;
  const ringScale = (d) => pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.55 + d] });
  const otherMuted = !ring && call && !call.waiting && who?.id && s.voice?.[who.id]?.channelId === call.channelId && (s.voice[who.id].muted || s.voice[who.id].deafened);
  const speaking = new Set(call?.speaking || []);
  const theirBubble = who?.id ? bubbleOf(s, who.id) : null;
  const myBubble = bubbleOf(s, S.me?.id);
  const status = ring ? (c?.type === 'group' ? t('{name} is calling…', { name: uname(caller) }) : t('Incoming call…')) : !call ? t('Calling…') : call.waiting ? t('Ringing…') : null;
  const accept = (v) => { S.callShown = true; changed(); startCall(ring.channelId, v); };
  const decline = () => { sendWeb({ type: 'ringDecline' }); req('call:decline', { channelId: ring.channelId }); hide(); };
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: DARK, opacity: enter, transform: [{ scale: enter.interpolate({ inputRange: [0, 1], outputRange: [1.04, 1] }) }] }]}>
      {/* the background: their picture, blurred and dark */}
      {who && !(c?.type === 'group' && c.icon) ? <Image source={{ uri: avatarUrl(who) }} blurRadius={50} style={[StyleSheet.absoluteFill, { opacity: 0.5 }]} contentFit="cover" /> : null}
      <LinearGradient colors={['rgba(0,0,0,0.3)', 'rgba(0,0,0,0.5)', 'rgba(0,0,0,0.85)']} style={StyleSheet.absoluteFill} />
      <View style={[st.head, { paddingTop: insets.top + 8 }]}>
        <Round icon="close-fullscreen" size={50} iconSize={21} onPress={hide} />
        <View style={{ flex: 1, alignItems: 'center', paddingTop: 4 }}>
          <Text style={st.name} numberOfLines={1}>{name}</Text>
          {status ? <Text style={st.status}>{status}</Text> : <Clock since={call.since} style={st.status} />}
        </View>
        {c?.type === 'group' && !ring
          ? <Round icon="person-add" size={50} iconSize={21} onPress={() => { hide(); router.push({ pathname: '/groupadd', params: { cid: c.id } }); }} />
          : <Round icon="chat-bubble" size={50} iconSize={19} onPress={() => { hide(); if (cid) router.push(`/chat/${cid}`); }} />}
      </View>
      {otherMuted ? (
        <Reanimated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(180)} style={st.pillRow}>
          <Glass radius={21} style={st.pill}><Text style={st.pillText} numberOfLines={1}>{t('{name} is muted', { name: uname(who) })}</Text></Glass>
        </Reanimated.View>
      ) : null}
      {call?.noMic && !call.muted ? <NoMic /> : null}
      <View style={st.mid}>
        <View style={st.midBubbles} pointerEvents="none">
          {theirBubble ? <Comic key={'o' + theirBubble.at} name={uname(who)} text={theirBubble.text} /> : null}
          {myBubble ? <Comic key={'m' + myBubble.at} name={t('You')} text={myBubble.text} /> : null}
        </View>
        {ringing ? [0, 0.3].map((d) => (
          <Animated.View key={d} style={[st.pulse, { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.3, 0] }), transform: [{ scale: ringScale(d) }] }]} />
        )) : null}
        <View style={[st.bigPic, who?.id && speaking.has(who.id) && st.bigPicSpeaking]}>
          {c?.type === 'group' && c.icon ? <Avatar src={c.icon} size={170} /> : <Avatar u={who} size={170} frame={false} />}
        </View>
      </View>
      {x.extras}
      {!ring && call ? (
        <View style={st.chips}>
          <Press onPress={x.toggleSay}><Glass radius={20} style={[st.chip, x.saying && st.chipOn]}><Icon name="add-comment" size={17} color={x.saying ? '#111' : '#fff'} /><Text style={[st.chipText, x.saying && { color: '#111' }]}>{t('Say something')}</Text></Glass></Press>
          <Press onPress={x.toggleSounds}><Glass radius={20} style={[st.chip, x.sounds && st.chipOn]}><Icon name={call.soundsOff ? 'music-off' : 'music-note'} size={17} color={x.sounds ? '#111' : '#fff'} /><Text style={[st.chipText, x.sounds && { color: '#111' }]}>{t('Sounds')}</Text></Glass></Press>
        </View>
      ) : null}
      <Glass radius={36} style={[st.panel, { marginBottom: insets.bottom + 10 }]}>
        {ring ? (
          <View style={st.row}>
            <Btn icon="call-end" label={t('Decline')} color={RED} onPress={decline} />
            <Btn icon="videocam" label={t('Video')} onPress={() => accept(true)} />
            <Btn icon="call" label={t('Accept')} color={GREEN} onPress={() => accept(false)} />
          </View>
        ) : (
          <>
            <View style={st.row}>
              <Btn icon="volume-up" label={t('Speaker')} on={!!s.speaker} off={!canRoute} onPress={toggleSpeaker} />
              <Btn icon="videocam" label={t('Video')} off={!call} onPress={() => callAction('camera')} />
              <Btn icon={call?.muted ? 'mic-off' : 'mic'} label={t(call?.muted ? 'Unmute' : 'Mute')} on={!!call?.muted} off={!call} onPress={() => callAction('mute')} />
            </View>
            <View style={st.row}>
              <Btn icon={call?.deafened ? 'headset-off' : 'headset'} label={t(call?.deafened ? 'Undeafen' : 'Deafen')} on={!!call?.deafened} off={!call} onPress={() => callAction('deafen')} />
              <Btn icon="call-end" label={t('End')} color={RED} onPress={() => { callAction('hangup'); S.outgoing = null; hide(); }} />
              <Btn icon="screen-share" label={t('Share')} on={!!call?.screen} off={!call || call.waiting} onPress={() => callAction('screen')} />
            </View>
          </>
        )}
      </Glass>
    </Animated.View>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 16, gap: 10 },
  shade: { position: 'absolute', top: 0, left: 0, right: 0 },
  name: { color: '#fff', fontSize: 25, fontWeight: '600', textShadowColor: 'rgba(0,0,0,0.4)', textShadowRadius: 6 },
  status: { color: 'rgba(255,255,255,0.7)', fontSize: 17, marginTop: 2, fontVariant: ['tabular-nums'] },
  pillRow: { alignItems: 'center', marginTop: 14 },
  pill: { maxWidth: '80%', paddingHorizontal: 18, height: 42, justifyContent: 'center' },
  pillText: { color: '#fff', fontSize: 15.5, fontWeight: '500' },
  mid: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  midBubbles: { position: 'absolute', top: 10, left: 16, right: 16, alignItems: 'center', gap: 8, zIndex: 3 },
  pulse: { position: 'absolute', width: 178, height: 178, borderRadius: 89, backgroundColor: '#fff' },
  bigPic: { padding: 4, borderRadius: 100, borderWidth: 3, borderColor: 'transparent' },
  bigPicSpeaking: { borderColor: '#23a55a' },
  chips: { flexDirection: 'row', justifyContent: 'center', gap: 10, marginBottom: 12 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 40, paddingHorizontal: 16 },
  chipOn: { backgroundColor: '#fff' },
  chipText: { color: '#fff', fontSize: 14.5, fontWeight: '600' },
  panel: { marginHorizontal: 12, paddingVertical: 22, gap: 18 },
  row: { flexDirection: 'row', justifyContent: 'space-evenly' },
  btnLabel: { color: '#fff', fontSize: 14.5, fontWeight: '500' },
  // the PC's comic bubble (public/css/app.css .vb-bubble)
  comic: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 18, backgroundColor: '#fff', borderWidth: 2.5, borderColor: '#17181c' },
  comicShadow: { position: 'absolute', left: 3, top: 4, right: -3, bottom: -4, borderRadius: 18, backgroundColor: '#17181c' },
  comicName: { color: '#5865f2', fontSize: 11, fontWeight: '800', marginBottom: 1, fontFamily: IOS ? 'ChalkboardSE-Bold' : undefined },
  comicText: { color: '#17181c', fontSize: 14.5, fontWeight: '700', lineHeight: 19, fontFamily: IOS ? 'ChalkboardSE-Bold' : undefined },
  comicTail: { width: 14, height: 14, marginTop: -9, backgroundColor: '#fff', borderRightWidth: 2.5, borderBottomWidth: 2.5, borderColor: '#17181c', transform: [{ rotate: '45deg' }], borderBottomRightRadius: 4 },
  videoBubbles: { position: 'absolute', left: 16, right: 16, alignItems: 'center', gap: 8 },
  pip: { position: 'absolute', left: 0, top: 0, borderRadius: 18, overflow: 'hidden', backgroundColor: '#222', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' },
  pipFlip: { position: 'absolute', right: 6, top: 6, width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  barRow: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  bar: { flexDirection: 'row', gap: 6, padding: 8 },
  vTop: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingBottom: 8 },
  vName: { color: '#fff', fontSize: 17, fontWeight: '800', flexShrink: 1 },
  vSub: { color: 'rgba(255,255,255,0.6)', fontSize: 12.5, marginTop: 1, fontVariant: ['tabular-nums'] },
  tile: { borderRadius: 18, backgroundColor: '#232428', alignItems: 'center', justifyContent: 'center' },
  tileRing: { borderRadius: 18, borderWidth: 3, borderColor: 'transparent' },
  tileSpeaking: { borderColor: '#23a55a' },
  tileName: { position: 'absolute', left: 8, bottom: 8, maxWidth: '75%', paddingHorizontal: 9, height: 26, justifyContent: 'center' },
  tileText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  tileIcons: { position: 'absolute', right: 8, bottom: 8, flexDirection: 'row', gap: 4 },
  tileIc: { width: 26, height: 26, borderRadius: 13, backgroundColor: RED, alignItems: 'center', justifyContent: 'center' },
  tileBubble: { position: 'absolute', top: 8, left: 6, right: 6, alignItems: 'center' },
  noMic: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 12, marginTop: 10, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 14, backgroundColor: RED },
  noMicText: { flex: 1, color: '#fff', fontSize: 13.5, fontWeight: '700' },
  sayWrap: { position: 'absolute', left: 14, right: 14 },
  sayBar: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 6, paddingLeft: 16 },
  sayInput: { flex: 1, color: '#fff', fontSize: 15.5, height: 40 },
  sayBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#5865f2', alignItems: 'center', justifyContent: 'center' },
  soundsWrap: { position: 'absolute', left: 12, right: 12 },
  sounds: { maxHeight: 420, padding: 14 },
  soundsTop: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 4 },
  soundsTitle: { flex: 1, color: '#fff', fontSize: 17, fontWeight: '800' },
  soundsAdd: { color: '#fff', opacity: 0.85, fontSize: 14, fontWeight: '700' },
  soundsMute: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 30, paddingHorizontal: 10, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.14)' },
  soundsMuteText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  soundsSearch: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 38, paddingHorizontal: 10, marginTop: 6, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.3)' },
  soundsInput: { flex: 1, color: '#fff', fontSize: 15, paddingVertical: 0 },
  soundsHead: { color: 'rgba(255,255,255,0.6)', fontSize: 13, fontWeight: '700', marginTop: 10, marginBottom: 6 },
  soundsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sound: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, height: 46, width: '31.5%', paddingHorizontal: 6, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.12)' },
  soundName: { color: '#fff', fontSize: 13, fontWeight: '600', flexShrink: 1 },
  soundsNone: { color: 'rgba(255,255,255,0.5)', fontSize: 13.5 },
});
