// A live, native (server/lives.js; the web app's is public/js/lives.js): watching one (?id=), or going live (?start=1:
// the camera first, a title, "take gifts", then live). The video goes through Cloudflare's SFU, each step asked of our
// server (live:sfu), with react-native-webrtc (lib/webrtc: only in builds that have it, app 1.5.0+; older ones are
// told to update). Chat, hearts (tap ♥ or double-tap the video), wave gifts with their waves, a song for everyone,
// asking to join with your camera (the host lets up to 3 guests in), share, report.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, FlatList, Keyboard, Pressable, ScrollView, Share, StyleSheet, Switch, View, useWindowDimensions } from 'react-native';
import Reanimated, { FadeIn, FadeInDown, FadeOut, SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import { Glass } from '../components/Glass';
import { Alert } from '../lib/alert';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useVideoPlayer } from 'expo-video';
import { solo, useStopWhenAway } from '../lib/playing';
import { KeyboardAvoidingView, onKeyboard } from '../lib/keyboard';
import { Text, TextInput } from '../components/Txt';
import { Avatar, Icon, Sheet, haptic } from '../components/ui';
import { C, IOS, SERVER, url } from '../lib/config';
import { S, onEvent, req, useS, user } from '../lib/data';
import { uname } from '../lib/format';
import { rtc } from '../lib/webrtc';
import { openPage } from '../lib/nav';
import { askMedia } from '../lib/media';
import { t } from '../lib/i18n';
import { FX, giftPlan, art } from '../lib/giftfx';
import { setLiveAudio } from '../lib/call';
import { Image } from 'expo-image';

const RED = '#ff2d55';
const ICE = [{ urls: 'stun:stun.cloudflare.com:3478' }];
// (spending Dalga you already have — gifts, a song — is on for iPhone too, the founder's choice (2026-11-17), although
// Apple's rule 3.1.1 wants its own in-app purchase for it; buying Dalga stays off on iPhone)
const NO_SPEND = false;
const PREVIEW_SEC = 30;
// (the gifts' drawings are fetched once, a moment after the app opens, so a gift's show never waits for them)
const ART = [...new Set(Object.entries(FX).flatMap(([k, f]) => [k, ...['rain', 'rise', 'flames', 'burst', 'fireworks', 'trail', 'twinkle', 'orbit'].flatMap((x) => f[x] || [])]))];
setTimeout(() => { Image.prefetch(ART.map((n) => url(art(n))), 'memory-disk').catch(() => {}); }, 4000);
const GIFT_COLOR = { 1: '#2aa7e8', 3: '#58d0ff', 5: '#1d8fe0', 10: '#2fd08a', 25: '#7b61ff', 50: '#ffb020', 100: '#ff4d6d' };

// ---------------------------------------------------------------- the SFU link (one RTCPeerConnection)
class Link {
  constructor(W, liveId, onStream) {
    this.W = W; this.liveId = liveId; this.onStream = onStream;
    this.pc = null;
    this.queue = Promise.resolve();
    this.byMid = new Map(); this.streams = new Map();
    // (Cloudflare's STUN, plus our TURN relay when the server gives one: networks that block UDP reach the SFU through it)
    this.ready = Promise.race([req('ice:get'), new Promise((ok) => setTimeout(() => ok({}), 5000))]).catch(() => ({})).then((r) => {
      this.pc = new W.RTCPeerConnection({ iceServers: [...ICE, ...(Array.isArray(r?.iceServers) ? r.iceServers : [])], bundlePolicy: 'max-bundle' });
      this.pc.addEventListener('track', () => setTimeout(() => this.collect(), 0));
      if (this.closed) this.close();
    });
  }
  run(fn) { const p = this.queue.then(fn, fn); this.queue = p.catch(() => {}); return p; }
  async sfu(op, d = {}) { const r = await req('live:sfu', { liveId: this.liveId, op, sessionId: this.sid, ...d }); if (r?.error) throw new Error(r.error); return r; }
  async open() { await this.ready; if (this.closed) throw new Error('closed'); if (!this.sid) this.sid = (await this.sfu('new')).sessionId; }
  push(stream) {
    return this.run(async () => {
      await this.open();
      const tx = stream.getTracks().map((tr) => this.pc.addTransceiver(tr, { direction: 'sendonly' }));
      const offer = await this.pc.createOffer();
      await this.pc.setLocalDescription(offer);
      const r = await this.sfu('push', { sdp: this.pc.localDescription.sdp, tracks: tx.map((x) => ({ mid: x.mid, trackName: x.sender.track.kind === 'audio' ? 'a' : 'v' })) });
      await this.pc.setRemoteDescription(new this.W.RTCSessionDescription({ type: 'answer', sdp: r.sdp }));
    });
  }
  pull(uid) {
    return this.run(async () => {
      if ([...this.byMid.values()].some((x) => x.uid === uid)) return;
      await this.open();
      const r = await this.sfu('pull', { from: uid });
      for (const tr of r.tracks || []) this.byMid.set(tr.mid, { uid, kind: tr.trackName });
      if (r.sdp) {
        await this.pc.setRemoteDescription(new this.W.RTCSessionDescription({ type: 'offer', sdp: r.sdp }));
        const ans = await this.pc.createAnswer();
        await this.pc.setLocalDescription(ans);
        await this.sfu('answer', { sdp: this.pc.localDescription.sdp });
      }
      this.collect();
    });
  }
  drop(uid) {
    return this.run(async () => {
      const mids = [...this.byMid].filter(([, x]) => x.uid === uid).map(([m]) => m);
      for (const m of mids) this.byMid.delete(m);
      this.streams.delete(uid);
      if (mids.length) await this.sfu('close', { mids }).catch(() => {});
    });
  }
  collect() {
    if (!this.pc) return;
    for (const x of this.pc.getTransceivers()) {
      const who = x.mid != null && this.byMid.get(x.mid);
      const tr = x.receiver?.track;
      if (!who || !tr) continue;
      let s = this.streams.get(who.uid);
      if (!s) { s = new this.W.MediaStream(); this.streams.set(who.uid, s); }
      if (!s.getTracks().some((o) => o.id === tr.id)) { s.addTrack(tr); this.onStream(who.uid, s); }
    }
  }
  close() { this.closed = true; try { this.pc?.close(); } catch { /* fine */ } }
}

// ---------------------------------------------------------------- no SFU on the server: straight to each viewer
// The same steps as the web app's P2P (public/js/lives.js): whoever sends (the host, a guest) says "my camera is
// ready" (live:sfu op p2p); each viewer says hello to them, and they send that viewer an offer; the messages go
// through live:signal. Through the relay (ice:get), like calls.
class P2PLink {
  constructor(W, liveId, onStream) {
    this.W = W; this.liveId = liveId; this.onStream = onStream;
    this.out = new Map(); // viewer -> connection (I send to them)
    this.in = new Map();  // sender -> connection (I watch them)
    this.streams = new Map();
    this.stream = null;
    this.ready = req('ice:get').then((r) => { this.ice = { iceServers: r?.iceServers || ICE, iceTransportPolicy: r?.relay ? 'relay' : 'all' }; });
  }
  send(to, data) { req('live:signal', { liveId: this.liveId, to, data }); }
  async push(stream) {
    this.stream = stream;
    await this.ready;
    const r = await req('live:sfu', { liveId: this.liveId, op: 'p2p' });
    if (r?.error) throw new Error(r.error);
  }
  unpublish() { this.stream = null; for (const pc of this.out.values()) pc.close(); this.out.clear(); }
  async pull(uid) {
    await this.ready;
    if (this.in.has(uid)) return;
    this.in.set(uid, null);
    this.send(uid, { t: 'hello' });
    setTimeout(() => { if (this.in.get(uid) === null) { this.in.delete(uid); this.pull(uid); } }, 8000); // (no answer: ask again)
  }
  drop(uid) { try { this.in.get(uid)?.close(); } catch { /* fine */ } this.in.delete(uid); this.streams.delete(uid); }
  cand(c) { return { candidate: c.candidate, sdpMid: c.sdpMid, sdpMLineIndex: c.sdpMLineIndex }; }
  async onSignal(from, d) {
    const W = this.W;
    await this.ready;
    try {
      if (d.t === 'hello' && this.stream) {
        try { this.out.get(from)?.close(); } catch { /* fine */ }
        const pc = new W.RTCPeerConnection(this.ice);
        this.out.set(from, pc);
        for (const tr of this.stream.getTracks()) pc.addTrack(tr, this.stream);
        pc.addEventListener('icecandidate', (e) => e.candidate && this.send(from, { t: 'ice', to: 'in', c: this.cand(e.candidate) }));
        pc.addEventListener('connectionstatechange', () => { if (['failed', 'closed'].includes(pc.connectionState) && this.out.get(from) === pc) this.out.delete(from); });
        const o = await pc.createOffer();
        await pc.setLocalDescription(o);
        this.send(from, { t: 'offer', sdp: (pc.localDescription || o).sdp });
      } else if (d.t === 'offer') {
        try { this.in.get(from)?.close(); } catch { /* fine */ }
        const pc = new W.RTCPeerConnection(this.ice);
        this.in.set(from, pc);
        pc.addEventListener('track', (e) => {
          let st = this.streams.get(from);
          if (!st) { st = new W.MediaStream(); this.streams.set(from, st); }
          if (!st.getTracks().some((x) => x.id === e.track.id)) st.addTrack(e.track);
          this.onStream(from, st);
        });
        pc.addEventListener('icecandidate', (e) => e.candidate && this.send(from, { t: 'ice', to: 'out', c: this.cand(e.candidate) }));
        await pc.setRemoteDescription(new W.RTCSessionDescription({ type: 'offer', sdp: d.sdp }));
        const a = await pc.createAnswer();
        await pc.setLocalDescription(a);
        this.send(from, { t: 'answer', sdp: (pc.localDescription || a).sdp });
      } else if (d.t === 'answer') {
        await this.out.get(from)?.setRemoteDescription(new W.RTCSessionDescription({ type: 'answer', sdp: d.sdp }));
      } else if (d.t === 'ice') {
        const pc = d.to === 'in' ? this.in.get(from) : this.out.get(from);
        await pc?.addIceCandidate(new W.RTCIceCandidate(d.c));
      }
    } catch { /* a stale message */ }
  }
  close() { for (const pc of [...this.out.values(), ...this.in.values()]) { try { pc?.close(); } catch { /* fine */ } } this.out.clear(); this.in.clear(); }
}
const linkFor = (W, mode, id, onStream) => (mode === 'p2p' ? new P2PLink(W, id, onStream) : new Link(W, id, onStream));
const camera = async (W) => {
  if (!(await askMedia())) throw new Error(t('Could not open your camera and microphone. Allow them for ReTidl and try again.'));
  return getMedia(W);
};
const getMedia = (W) => W.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 1280, height: 720, frameRate: 30 }, audio: true });

// ---------------------------------------------------------------- floating hearts and gift waves
function Heart({ onDone }) {
  const v = useState(() => new Animated.Value(0))[0];
  const [dx] = useState(() => (Math.random() - 0.5) * 60);
  const [color] = useState(() => ['#ff4d6d', '#ff8fab', '#ffb020', '#58d0ff', '#2fd08a'][Math.floor(Math.random() * 5)]);
  useEffect(() => { Animated.timing(v, { toValue: 1, duration: 2200, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(onDone); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Animated.View pointerEvents="none" style={[st.heart, { opacity: v.interpolate({ inputRange: [0, 0.1, 0.8, 1], outputRange: [0, 1, 1, 0] }), transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -260] }) }, { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, dx] }) }, { scale: v.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0.4, 1.15, 0.8] }) }] }]}>
      <Icon name="favorite" size={30} color={color} />
    </Animated.View>
  );
}
function Wave({ g, from, onDone, level, card = true }) {
  const { height, width } = useWindowDimensions();
  const v = useState(() => new Animated.Value(0))[0];
  const slide = useState(() => new Animated.Value(0))[0];
  const big = level ? [0.22, 0.22, 0.4, 0.72][level] : g.n >= 50 ? 0.72 : g.n >= 10 ? 0.4 : 0.22;
  useEffect(() => {
    Animated.loop(Animated.timing(slide, { toValue: 1, duration: 1600, easing: Easing.linear, useNativeDriver: true })).start();
    Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.delay(2400 + big * 2000),
      Animated.timing(v, { toValue: 2, duration: 900, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
    ]).start(onDone);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const h = height * big, color = g.c || GIFT_COLOR[g.n] || '#2aa7e8';
  const bump = (o, d) => (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: o, transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: d ? [0, -width] : [-width, 0] }) }] }]}>
      {Array.from({ length: 6 }, (_, i) => <View key={i} style={{ position: 'absolute', top: -h * 0.12, left: i * (width / 2) - width / 4, width: width * 0.62, height: h * 0.3, borderRadius: h, backgroundColor: color }} />)}
      <View style={{ position: 'absolute', top: h * 0.05, left: -width, right: -width, bottom: 0, backgroundColor: color }} />
    </Animated.View>
  );
  return (
    <Animated.View pointerEvents="none" style={[st.wave, { height: h, transform: [{ translateY: v.interpolate({ inputRange: [0, 1, 2], outputRange: [h, 0, h] }) }] }]}>
      {bump(0.5, false)}{bump(0.35, true)}
      {card ? <GiftCard g={g} from={from} /> : null}
    </Animated.View>
  );
}

function GiftCard({ g, from, style }) {
  return (
    <View style={[st.giftCard, style]}>
      <Avatar u={from} size={36} frame={false} />
      <View><Text style={st.giftName} numberOfLines={1}>{uname(from)}</Text><Text style={st.giftSub}>{t('sent {g}', { g: t(g.name) })}</Text></View>
      <Image source={{ uri: url(art(g.k)) }} style={{ width: 36, height: 36 }} /><Text style={st.giftX}>×{g.n}</Text>
    </View>
  );
}

// a gift's own show (lib/giftfx.js, the same plan as the website's): petals, balloons, a dolphin jumping, a rocket with
// its fire trail, a dragon, a roaring lion (the phone buzzes), a planet with its moons, the universe full of stars...
function FxItem({ it }) {
  const v = useState(() => new Animated.Value(-1))[0]; // (-1: not its turn yet, hidden)
  useEffect(() => {
    Animated.sequence([
      Animated.delay(it.delay),
      Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: true }),
      Animated.timing(v, { toValue: 1, duration: it.dur, easing: it.hero ? Easing.inOut(Easing.quad) : Easing.linear, useNativeDriver: true }),
    ]).start();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const inputRange = [-1, ...it.pts.map((q, i) => q.t + i * 1e-6)];
  const I = (f) => v.interpolate({ inputRange, outputRange: [f(it.pts[0], true), ...it.pts.map((q) => f(q))], extrapolate: 'clamp' });
  return (
    <Animated.View style={{ position: 'absolute', left: -it.size / 2, top: -it.size / 2, width: it.size, height: it.size,
      opacity: I((q, before) => (before ? 0 : q.o)),
      transform: [{ translateX: I((q) => q.x) }, { translateY: I((q) => q.y) }, { scale: I((q) => q.s) }, { rotate: I((q) => `${q.r}deg`) }] }}>
      <Image source={{ uri: url(art(it.e)) }} style={{ width: it.size, height: it.size }} cachePolicy="memory-disk" />
    </Animated.View>
  );
}
const RAINBOW = ['#ff4d6d', '#ff9f43', '#ffe14d', '#2fd08a', '#3d7bff', '#8a5cff'];
function GiftFx({ g, from, onDone }) {
  const { width: W, height: H } = useWindowDimensions();
  const [plan] = useState(() => giftPlan(g, W, H));
  const v = useState(() => new Animated.Value(0))[0];
  const shake = useState(() => new Animated.Value(0))[0];
  const flash = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: plan.dur, easing: Easing.linear, useNativeDriver: true }).start();
    const tms = [setTimeout(onDone, plan.dur + 400)];
    if (plan.shake || plan.flash) tms.push(setTimeout(() => {
      haptic.heavy?.();
      if (plan.shake) Animated.sequence([-9, 8, -7, 6, -4, 3, 0].map((x) => Animated.timing(shake, { toValue: x, duration: 80, useNativeDriver: true }))).start();
      if (plan.flash) Animated.sequence([Animated.timing(flash, { toValue: 0.7, duration: 70, useNativeDriver: true }), Animated.timing(flash, { toValue: 0, duration: 600, useNativeDriver: true })]).start();
    }, plan.shakeAt));
    return () => tms.forEach(clearTimeout);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const fade = (o) => v.interpolate({ inputRange: [0, 0.12, 0.85, 1], outputRange: [0, o, o, 0] });
  const rw = W * 1.1;
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.fx, { transform: [{ translateX: shake }, { translateY: shake.interpolate({ inputRange: [-10, 10], outputRange: [4, -4] }) }] }]}>
      {plan.dark ? <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#05021a', opacity: fade(plan.dark) }]} /> : null}
      {plan.glow ? <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade(0.75) }]}><LinearGradient colors={['transparent', plan.glow + '99', 'transparent']} locations={[0.1, 0.42, 0.8]} style={StyleSheet.absoluteFill} /></Animated.View> : null}
      {plan.rainbow ? (
        <Animated.View style={{ position: 'absolute', left: (W - rw) / 2, bottom: H * 0.08, width: rw, height: rw / 2, overflow: 'hidden', opacity: fade(0.85), transform: [{ scale: v.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.6, 1, 1.05] }) }] }}>
          {RAINBOW.map((c, i) => { const d = rw * (1 - i * 0.09); return <View key={c} style={{ position: 'absolute', left: (rw - d) / 2, top: (rw - d) / 2, width: d, height: d, borderRadius: d / 2, borderWidth: rw * 0.045, borderColor: c }} />; })}
        </Animated.View>
      ) : null}
      {plan.wave ? <Wave g={g} from={from} level={plan.wave} card={false} onDone={() => {}} /> : null}
      {plan.items.map((it, i) => <FxItem key={i} it={it} />)}
      {plan.flash ? <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#fff', opacity: flash }]} /> : null}
      <Animated.View style={{ position: 'absolute', left: 0, top: H * 0.2, opacity: fade(1), transform: [{ translateX: v.interpolate({ inputRange: [0, 0.08, 1], outputRange: [-40, 0, 0] }) }] }}>
        <GiftCard g={g} from={from} style={{ top: 0 }} />
      </Animated.View>
    </Animated.View>
  );
}

// ---------------------------------------------------------------- going live: the camera first
function Start({ W }) {
  const insets = useSafeAreaInsets();
  const [stream, setStream] = useState(null);
  const [can, setCan] = useState(null);
  const [title, setTitle] = useState('');
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const kept = useRef(false);
  useEffect(() => {
    let s = null;
    req('live:can').then((r) => {
      setCan(r);
      // (no SFU on the server: the live goes straight to each viewer, P2PLink)
    });
    camera(W).then((x) => { s = x; setStream(x); }).catch(() => Alert.alert('ReTidl', t('Could not open your camera and microphone. Allow them for ReTidl and try again.')));
    return () => { if (!kept.current) s?.getTracks().forEach((x) => x.stop()); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const why = can && !can.ok ? ({ soon: t('Lives are coming with the Christmas Update.'), setup: t('Lives are not set up yet.'), age: t('You must be 13 or older to go live.'), locked: t("You can't share video right now."), followers: t('You need {n} followers to go live. You have {m}.', { n: can.need, m: can.followers }) }[can.reason] || t('You cannot go live right now.')) : null;
  const go = async () => {
    if (busy || !stream) return;
    setBusy(true);
    const r = await req('live:start', { title, adult });
    setBusy(false);
    if (r.error) return Alert.alert('ReTidl', t(r.error, { n: can?.need }));
    kept.current = true;
    haptic.success();
    pending = { id: r.live.id, data: r.live, stream };
    router.replace({ pathname: '/live', params: { id: r.live.id, hosting: '1' } });
  };
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#000' }} behavior="padding">
      {stream ? <W.RTCView streamURL={stream.toURL()} style={StyleSheet.absoluteFill} objectFit="cover" mirror /> : <ActivityIndicator color="#fff" style={{ flex: 1 }} />}
      <View style={[st.top, { paddingTop: insets.top + 8 }]}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={st.round}><Icon name="close" size={22} color="#fff" /></Pressable>
        <View style={st.badgeBig}><Text style={st.badgeText}>{t('LIVE')}</Text></View>
        <View style={{ width: 40 }} />
      </View>
      <View style={{ flex: 1 }} />
      <View style={[st.startBox, { paddingBottom: insets.bottom + 16 }]}>
        {why ? <Text style={st.why}>{why}</Text> : null}
        <TextInput value={title} onChangeText={setTitle} placeholder={t('What are you up to?')} placeholderTextColor="rgba(255,255,255,0.6)" maxLength={80} style={st.titleInput} keyboardAppearance="dark" />
        {can?.giftsAllowed && !NO_SPEND ? (
          <View style={st.optRow}><Icon name="waves" size={18} color="#58d0ff" /><Text style={st.optText}>{t("I'm 13 or over. Viewers can send me wave gifts with Dalga (ReTidl keeps 20%).")}</Text><Switch value={adult} onValueChange={(v) => { haptic.select(); setAdult(v); }} trackColor={{ true: RED }} /></View>
        ) : null}
        <Text style={st.hint}>{t('Your friends get a notification. Keep it friendly: lives that break the rules are ended and can lose you live access.')}</Text>
        <Pressable onPress={go} disabled={!can?.ok || !stream || busy} style={({ pressed }) => [st.goBtn, (!can?.ok || !stream) && { opacity: 0.45 }, pressed && { opacity: 0.85 }]}>
          {busy ? <ActivityIndicator color="#fff" /> : <><Icon name="videocam" size={20} color="#fff" /><Text style={st.goText}>{t('Go LIVE')}</Text></>}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}
let pending = null; // (going live hands its camera to the live screen)

// ---------------------------------------------------------------- the live
// Drawn in layers, so nothing can sit over the buttons: the video (never touched), a tap layer for double-tap hearts,
// then everything you can press, last and highest. No pop-ups of the app's here: what needs an answer (end the live?,
// the ⋯ menu, invite, the end of the live) is drawn in this screen, in glass cards that slide up.
function Live({ W, id }) {
  const insets = useSafeAreaInsets();
  const [d, setD] = useState(null);
  const [streams, setStreams] = useState({}); // uid -> stream URL
  const [chat, setChat] = useState([]);
  const [text, setText] = useState('');
  const [hearts, setHearts] = useState([]);
  const [waves, setWaves] = useState([]);
  const [song, setSong] = useState(null);
  const [panel, setPanel] = useState(null); // 'gift' | 'reqs' | 'more' | 'invite' | 'end' | null
  const [notice, setNotice] = useState(null); // { text, k, action?: { label, run } }
  const [ended, setEnded] = useState(null); // the card at the end: { mine, minutes, peak, likes, earned, why }
  const [kb, setKb] = useState(0);
  const chatRef = useRef(null);
  const ref = useRef({ link: null, pushLink: null, mine: null, guest: null, likeBuf: 0, likeTimer: 0, lastTap: 0, closing: false, noticeTm: 0 });
  const songPlayer = useVideoPlayer(song ? url(`/musicpreview/${song.id}.mp3`) : null, (p) => { p.volume = 0.7; });
  const songHere = useStopWhenAway(songPlayer);

  useEffect(() => {
    return onKeyboard(setKb);
  }, []);
  /** a line over the live for a few seconds (`action`: a button in it) */
  const say = (msg, action = null, ms = 3500) => {
    const R = ref.current;
    clearTimeout(R.noticeTm);
    setNotice({ text: msg, k: Date.now(), action });
    R.noticeTm = setTimeout(() => setNotice(null), action ? 12000 : ms);
  };

  const show = (uid, s) => { if (uid === ref.current.data?.host?.id) ref.current.hostOk = true; setStreams((o) => ({ ...o, [uid]: s.toURL() })); };
  /** let go of everything (camera, the video links) and leave the screen */
  const leave = ({ tell = true } = {}) => {
    const R = ref.current;
    if (R.closing) return;
    R.closing = true;
    if (tell) req('live:leave', { id });
    for (const s of [R.mine, R.guest]) s?.getTracks().forEach((x) => x.stop());
    R.link?.close();
    if (R.pushLink && R.pushLink !== R.link) R.pushLink.close();
    if (router.canGoBack()) router.back(); else router.replace('/');
  };
  /** the host takes a guest off the live (they keep watching) */
  const kick = (g) => Alert.alert(t('Remove from the live?'), t('{name} is taken off the live. They can still watch.', { name: uname(g) }), [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Remove'), style: 'destructive', onPress: async () => { haptic.medium(); const r = await req('live:guest:leave', { id, userId: g.id }); if (r?.error) say(t(r.error)); } },
  ]);
  /** ✕ / End: the host is asked first (in a card), a viewer just leaves */
  const close = () => { haptic.light(); if (d?.isHost) setPanel('end'); else leave(); };
  const endLive = async () => {
    setPanel(null);
    haptic.heavy?.();
    const r = await req('live:end', { id });
    if (r?.error) return say(t(r.error));
    const R = ref.current;
    for (const s of [R.mine, R.guest]) s?.getTracks().forEach((x) => x.stop());
    setEnded({ mine: true, minutes: r.minutes, peak: r.peak, likes: r.likes, earned: r.earned });
  };

  // join (or carry on from "Go LIVE"), connect the video
  useEffect(() => {
    let alive = true;
    const R = ref.current;
    (async () => {
      let data, mine = null;
      if (pending?.id === id) { data = pending.data; mine = pending.stream; pending = null; }
      else { const r = await req('live:join', { id }); if (r.error) { if (alive) setEnded({ why: r.error }); return; } data = r.live; }
      if (!alive) return;
      setD(data); setChat(data.chat || []); setSong(null); // (songs on lives were taken out)
      R.link = linkFor(W, data.mode, id, show);
      if (mine) { R.mine = mine; setStreams((o) => ({ ...o, [S.me.id]: mine.toURL() })); R.pushLink = R.link; R.link.push(mine).catch((e) => say(t(e.message))); }
      for (const u of data.pubs) if (u !== S.me.id) R.link.pull(u).catch(() => {});
      R.data = data;
    })();
    let tries = 0;
    const watch = setInterval(() => {
      const data = R.data;
      if (!alive || !data || data.isHost || R.closing) return;
      const host = data.host.id;
      if (R.hostOk) { tries = 0; return; }
      tries++;
      if (tries === 5) say(t("The live video isn't coming through. Trying again…"));
      if (tries % 2 === 0 && data.mode !== 'p2p') {
        // (a new link: the old one may never have connected)
        try { R.link?.close(); } catch { /* fine */ }
        R.link = linkFor(W, data.mode, id, show);
        req('live:join', { id }).then((r) => { if (!alive) return; if (r?.error) return setEnded({ why: t(r.error) }); R.data = { ...data, ...r.live }; for (const u of r.live.pubs) if (u !== S.me.id) R.link.pull(u).catch(() => {}); });
      } else R.link?.pull(host).catch(() => {});
    }, 6000);
    setLiveAudio(true);
    return () => { alive = false; clearInterval(watch); setLiveAudio(false); if (!R.closing) { R.closing = true; req('live:leave', { id }); for (const s of [R.mine, R.guest]) s?.getTracks().forEach((x) => x.stop()); R.link?.close(); if (R.pushLink && R.pushLink !== R.link) R.pushLink.close(); } };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  // the song: from where it is now, stopped when its 30 seconds are over
  useEffect(() => {
    if (!song || !songPlayer) return;
    const gone = (Date.now() - song.at) / 1000;
    if (!songHere) return;
    try { songPlayer.currentTime = Math.min(PREVIEW_SEC - 1, (song.start || 0) + gone); solo(songPlayer); songPlayer.play(); } catch { /* fine */ }
    const tm = setTimeout(() => setSong(null), Math.max(0, (PREVIEW_SEC - (song.start || 0) - gone) * 1000));
    return () => clearTimeout(tm);
  }, [song, songPlayer, songHere]);

  // what happens on the live
  useEffect(() => {
    const R = ref.current;
    const mine = (x) => x?.id === id;
    const offs = [
      onEvent('live:viewers', (x) => mine(x) && setD((o) => o && { ...o, viewers: x.n })),
      onEvent('live:chat', (x) => mine(x) && setChat((c) => [...c.slice(-80), x.m])),
      onEvent('live:likes', (x) => { if (!mine(x)) return; setD((o) => o && { ...o, likes: x.likes }); if (x.from !== S.me.id) addHearts(Math.min(3, x.n)); }),
      onEvent('live:gift', (x) => { if (!mine(x)) return; setChat((c) => [...c.slice(-80), x.m]); setWaves((w) => [...w, { k: Date.now() + Math.random(), g: x.gift, from: x.from }]); haptic.success(); setD((o) => o && (o.isHost ? { ...o, earned: x.earned } : o)); }),
      onEvent('live:song', (x) => { if (!mine(x)) return; setSong(null); }),
      onEvent('live:pubs', (x) => { if (!mine(x)) return; for (const u of x.pubs) if (u !== S.me.id) R.link?.pull(u).catch(() => {}); }),
      onEvent('live:signal', (x) => { if (mine(x)) R.link?.onSignal?.(x.from, x.data); }),
      onEvent('live:guests', (x) => {
        if (!mine(x)) return;
        setD((o) => o && { ...o, guests: x.guests });
        if (x.gone) {
          if (x.gone === S.me.id) { stopGuest(); if (x.why === 'removed') say(t('The host took you off the live.')); }
          else { R.link?.drop(x.gone); setStreams((o) => { const n = { ...o }; delete n[x.gone]; return n; }); }
        }
      }),
      onEvent('live:requests', (x) => { if (!mine(x)) return; setD((o) => o && { ...o, requests: x.requests }); if (x.from) { haptic.medium(); say(t('{name} asks to join your live.', { name: uname(x.from) }), { label: t('See'), run: () => setPanel('reqs') }); } }),
      onEvent('live:invited', (x) => { if (!mine(x)) return; haptic.success(); say(t('The host let you in. Your camera and microphone turn on and everyone watching sees and hears you.'), { label: t('Join with camera'), run: becomeGuest }); }),
      onEvent('live:declined', (x) => { if (!mine(x)) return; setD((o) => o && { ...o, requested: false }); say(t('The host did not let you in this time.')); }),
      onEvent('live:ended', (x) => {
        if (!mine(x)) return;
        if (x.why === 'ended' && d?.isHost) return; // (the host's own end: their card is already up)
        const R2 = ref.current;
        for (const s of [R2.mine, R2.guest]) s?.getTracks().forEach((y) => y.stop());
        setEnded({ why: x.why === 'staff' ? t('This live was ended by a moderator.') : x.why === 'host_gone' ? t('The host lost their connection. The live has ended.') : t('This live has ended.') });
      }),
      onEvent('connect', () => req('live:join', { id }).then((r) => { if (r?.error) return setEnded({ why: t('This live has ended.') }); for (const u of r.live?.pubs || []) if (u !== S.me.id) R.link?.pull(u).catch(() => {}); })),
    ];
    return () => offs.forEach((f) => f());
  }, [id, d?.isHost]); // eslint-disable-line react-hooks/exhaustive-deps

  const addHearts = (n) => setHearts((h) => [...h, ...Array.from({ length: n }, () => Date.now() + Math.random())].slice(-24));
  const like = (n = 1) => {
    const R = ref.current;
    haptic.light();
    addHearts(n);
    R.likeBuf += n;
    if (R.likeTimer) return;
    R.likeTimer = setTimeout(() => { const k = R.likeBuf; R.likeBuf = 0; R.likeTimer = 0; if (k) req('live:like', { id, n: k }); }, 700);
  };
  const send = async () => {
    const v = text.trim();
    if (!v) return;
    setText('');
    haptic.light();
    const r = await req('live:chat', { id, text: v });
    if (r?.error) { say(t(r.error)); setText(v); }
  };
  const becomeGuest = async () => {
    const R = ref.current;
    setNotice(null);
    try {
      const s = await camera(W);
      R.guest = s;
      setStreams((o) => ({ ...o, [S.me.id]: s.toURL() }));
      setD((o) => o && { ...o, isGuest: true, requested: false });
      R.pushLink = d.mode === 'p2p' ? R.link : new Link(W, id, show);
      await R.pushLink.push(s);
    } catch (e) { say(t(e?.message || 'Could not open your camera and microphone. Allow them for ReTidl and try again.')); req('live:guest:leave', { id }); }
  };
  function stopGuest() {
    const R = ref.current;
    R.guest?.getTracks().forEach((x) => x.stop());
    R.guest = null;
    if (R.pushLink === R.link) R.link?.unpublish?.();
    if (R.pushLink && R.pushLink !== R.link) R.pushLink.close();
    R.pushLink = null;
    setStreams((o) => { const n = { ...o }; delete n[S.me.id]; return n; });
    setD((o) => o && { ...o, isGuest: false });
  }
  const ask = async () => {
    haptic.light();
    const r = await req('live:request', { id, cancel: d.requested });
    if (r?.error) return say(t(r.error));
    haptic.select();
    if (!d.requested) say(t('Asked to join. If the host lets you in, your camera turns on.'));
    setD({ ...d, requested: !d.requested });
  };
  const link = `${SERVER}/live/${id}`;
  const share = () => { setPanel(null); Share.share({ message: link, url: link }).catch(() => {}); };
  const gift = async (g) => {
    setPanel(null);
    const r = await req('live:gift', { id, kind: g.k });
    if (r?.error) say(t(r.error));
  };

  if (ended) return <Ended e={ended} host={d?.host} onDone={() => leave({ tell: !ended.mine && !ended.why })} insets={insets} />;
  // (still joining: a way out too, or a live that never answers keeps you stuck on a spinner)
  if (!d) return <View style={{ flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color="#fff" /><View style={{ position: 'absolute', top: insets.top + 8, right: 10 }}><Btn icon="close" onPress={() => leave()} /></View></View>;
  const hostUrl = streams[d.host.id];
  const guests = d.guests.filter((g) => streams[g.id]);
  const bottomPad = kb ? kb + 8 : insets.bottom + 8;
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      {/* 1. the video: drawn, never touched */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {hostUrl ? <W.RTCView streamURL={hostUrl} style={StyleSheet.absoluteFill} objectFit="cover" mirror={d.isHost} /> : <View style={st.connecting}><ActivityIndicator color="#fff" /><Text style={{ color: '#fff', opacity: 0.7 }}>{t('Connecting…')}</Text></View>}
        <LinearGradient colors={['rgba(0,0,0,0.45)', 'transparent']} style={[st.shade, { top: 0, height: insets.top + 110 }]} />
        <LinearGradient colors={['transparent', 'rgba(0,0,0,0.6)']} style={[st.shade, { bottom: 0, height: 320 }]} />
      </View>
      {/* 2. a double tap anywhere on the video: hearts (a single tap closes the keyboard) */}
      <Pressable style={StyleSheet.absoluteFill} onPress={() => { Keyboard.dismiss(); const R = ref.current; if (!d.isHost && Date.now() - R.lastTap < 320) like(3); R.lastTap = Date.now(); }} />
      {/* 3. guests, gift waves, hearts */}
      <View pointerEvents="box-none" style={[st.guests, { top: insets.top + 64 }]}>
        {guests.map((g) => (
          <Reanimated.View key={g.id} entering={FadeIn.duration(200)} exiting={FadeOut}>
            <Pressable onLongPress={() => d.isHost && say(uname(g), { label: t('Take off the live'), run: () => req('live:guest:leave', { id, userId: g.id }) })} style={st.guestBox}>
              <W.RTCView streamURL={streams[g.id]} style={StyleSheet.absoluteFill} objectFit="cover" mirror={g.id === S.me.id} />
              <Text style={st.guestName} numberOfLines={1}>{uname(g)}</Text>
              {d.isHost && g.id !== S.me.id ? <Pressable onPress={() => kick(g)} hitSlop={8} style={st.kick} accessibilityLabel={t('Remove from the live')}><Icon name="close" size={15} color="#fff" /></Pressable> : null}
            </Pressable>
          </Reanimated.View>
        ))}
        {d.isGuest && streams[S.me.id] && !guests.some((g) => g.id === S.me.id) ? <View style={st.guestBox}><W.RTCView streamURL={streams[S.me.id]} style={StyleSheet.absoluteFill} objectFit="cover" mirror /></View> : null}
      </View>
      {waves.map((w) => <GiftFx key={w.k} g={w.g} from={w.from} onDone={() => setWaves((x) => x.filter((y) => y.k !== w.k))} />)}
      <View pointerEvents="none" style={st.hearts}>{hearts.map((k) => <Heart key={k} onDone={() => setHearts((h) => h.filter((x) => x !== k))} />)}</View>

      {/* 4. everything you can press: on top of all of it */}
      <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, st.controls]}>
        <View style={[st.top, { paddingTop: insets.top + 8 }]}>
          <Pressable onPress={() => router.push(`/user/${d.host.id}`)} style={{ flexShrink: 1, minWidth: 0 }}>
            <Glass radius={24} style={st.host}>
              <Avatar u={d.host} size={34} frame={false} />
              <View style={{ flexShrink: 1, maxWidth: 120 }}><Text style={st.hostName} numberOfLines={1}>{uname(d.host)}</Text>{d.title ? <Text style={st.hostTitle} numberOfLines={1}>{d.title}</Text> : null}</View>
            </Glass>
          </Pressable>
          <LiveBadge />
          <Glass radius={13} style={st.viewers}><Icon name="visibility" size={14} color="#fff" /><Text style={st.viewersText}>{d.viewers}</Text></Glass>
          <View style={{ flex: 1, minWidth: 0 }} />
          <Btn icon="person-add-alt" onPress={() => { haptic.light(); setPanel('invite'); }} />
          <Btn icon="more-horiz" onPress={() => { haptic.light(); setPanel('more'); }} />
          <Btn icon="close" onPress={close} />
        </View>
        {song ? (
          <Reanimated.View entering={FadeInDown} exiting={FadeOut} style={[st.songWrap, { top: insets.top + 62 }]}>
            <Glass radius={15} style={st.song}><Icon name="music-note" size={14} color="#fff" /><Text style={st.songText} numberOfLines={1}>{song.name}{song.artist ? ` · ${song.artist}` : ''}</Text>{d.isHost ? <Pressable hitSlop={10} onPress={() => req('live:song', { id, stop: true })}><Icon name="close" size={15} color="#fff" /></Pressable> : null}</Glass>
          </Reanimated.View>
        ) : null}
        <View pointerEvents="none" style={[st.side, { bottom: bottomPad + 300 }]}>
          <Glass radius={13} style={st.pill}><Icon name="favorite" size={14} color="#ff4d6d" /><Text style={st.pillText}>{d.likes || 0}</Text></Glass>
          {d.isHost && d.gifts ? <Glass radius={13} style={st.pill}><Icon name="waves" size={14} color="#58d0ff" /><Text style={st.pillText}>{d.earned || 0}</Text></Glass> : null}
        </View>
        {notice ? (
          <Reanimated.View key={notice.k} entering={FadeInDown.duration(220)} exiting={FadeOut} style={[st.noticeWrap, { top: insets.top + 100 }]}>
            <Glass radius={18} style={st.notice}>
              <Text style={st.noticeText}>{notice.text}</Text>
              {notice.action ? <Pressable onPress={() => { haptic.light(); const a = notice.action; setNotice(null); a.run(); }} style={st.noticeBtn}><Text style={st.noticeBtnText}>{notice.action.label}</Text></Pressable> : null}
            </Glass>
          </Reanimated.View>
        ) : null}
        <View style={{ flex: 1 }} pointerEvents="none" />
        {/* the chat and what you can do */}
        <View pointerEvents="box-none" style={[st.bottom, { paddingBottom: bottomPad }]}>
          <FlatList ref={chatRef} data={chat} keyExtractor={(m) => m.id} style={st.chat} keyboardShouldPersistTaps="handled" onContentSizeChange={() => chatRef.current?.scrollToEnd({ animated: true })} renderItem={({ item: m }) => {
            const g = m.gift && d.giftList.find((x) => x.k === m.gift);
            return (
              <Reanimated.View entering={FadeInDown.duration(220)} style={[st.msg, g && st.msgGiftRow]}>
                <Avatar u={m.user} size={24} frame={false} />
                <Text style={[st.msgText, m.kind && st.msgKind]}><Text style={st.msgName}>{uname(m.user)} </Text>{g ? t('sent {g}', { g: t(g.name) }) : m.kind === 'join' ? t('joined the LIVE') : m.kind === 'like' ? <>{t('liked the LIVE')} <Text style={{ color: '#ff4d6d' }}>♥</Text></> : m.text}</Text>{g ? <Image source={{ uri: url(art(g.k)) }} style={{ width: 20, height: 20, marginLeft: 4 }} /> : null}
              </Reanimated.View>
            );
          }} />
          <View style={st.actRow}>
            <Glass radius={22} style={st.inputBox}>
              <TextInput value={text} onChangeText={setText} onSubmitEditing={send} returnKeyType="send" placeholder={t('Say something…')} placeholderTextColor="rgba(255,255,255,0.7)" maxLength={200} style={st.input} keyboardAppearance="dark" blurOnSubmit={false} />
              {text.trim() ? <Pressable onPress={send} hitSlop={8} style={st.sendBtn}><Icon name="send" size={17} color="#fff" /></Pressable> : null}
            </Glass>
            {!d.isHost ? <Btn icon="favorite" color="#ff4d6d" onPress={() => like(1)} big /> : null}
            {!d.isHost && d.gifts && !NO_SPEND ? <Btn icon="card-giftcard" tint="#3d6bff" onPress={() => { haptic.light(); setPanel('gift'); }} big /> : null}
            {d.isHost ? (
              <>
                <View>
                  <Btn icon="group-add" onPress={() => { haptic.light(); setPanel('reqs'); }} big />
                  {d.requests?.length ? <View pointerEvents="none" style={st.dot}><Text style={st.dotText}>{d.requests.length}</Text></View> : null}
                </View>
                <Pressable onPress={close} style={({ pressed }) => [st.end, pressed && { transform: [{ scale: 0.95 }] }]}><Text style={st.endText}>{t('End')}</Text></Pressable>
              </>
            ) : d.isGuest ? <Pressable onPress={() => { req('live:guest:leave', { id }); stopGuest(); }} style={st.end}><Text style={st.endText}>{t('Leave')}</Text></Pressable>
              : <Btn icon={d.requested ? 'hourglass-empty' : 'videocam'} onPress={ask} big on={d.requested} />}
          </View>
        </View>
      </View>

      {/* 5. cards that slide up */}
      <Card visible={panel === 'end'} onClose={() => setPanel(null)} insets={insets}>
        <Text style={st.cardTitle}>{t('End the live?')}</Text>
        <Text style={st.cardText}>{t('Everyone watching is taken out.')}</Text>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
          <Pressable onPress={() => setPanel(null)} style={[st.cardBtn, st.cardBtnQuiet]}><Text style={st.cardBtnText}>{t('Cancel')}</Text></Pressable>
          <Pressable onPress={endLive} style={[st.cardBtn, { backgroundColor: RED }]}><Text style={st.cardBtnText}>{t('End LIVE')}</Text></Pressable>
        </View>
      </Card>
      <Card visible={panel === 'more'} onClose={() => setPanel(null)} insets={insets}>
        <Text style={st.cardTitle}>{uname(d.host)}</Text>
        {d.title ? <Text style={st.cardText}>{d.title}</Text> : null}
        <Row icon="ios-share" label={t('Share')} onPress={share} />
        <Row icon="link" label={t('Copy link')} onPress={() => { setPanel(null); Clipboard.setStringAsync(link); haptic.success(); say(t('Link copied.')); }} />
        <Row icon="person-add-alt" label={t('Invite friends')} onPress={() => setPanel('invite')} />
        {!d.isHost ? <Row icon="flag" danger label={t('Report live')} onPress={() => { setPanel(null); req('live:report', { id, reason: 'reported from the app' }).then(() => say(t('Thanks. Our moderators will look at it.'))); }} /> : null}
      </Card>
      <Card visible={panel === 'invite'} onClose={() => setPanel(null)} insets={insets} tall>
        <Invite link={link} onSent={(n) => say(t('Invited {n}', { n }))} />
      </Card>
      <Card visible={panel === 'gift'} onClose={() => setPanel(null)} insets={insets}>
        <Text style={st.cardTitle}>{t('Send a gift')}</Text>
        <Text style={st.cardText}>{t('The host gets 80%.')}</Text>
        <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={st.gifts} showsVerticalScrollIndicator={false}>
          {d.giftList.map((g, i) => (
            <Reanimated.View key={g.k} entering={FadeIn.delay(Math.min(i, 12) * 18).duration(160)} style={{ width: '23%' }}>
              <Pressable onPress={() => { haptic.medium(); gift(g); }} style={({ pressed }) => [st.giftOpt, pressed && { transform: [{ scale: 0.92 }] }]}>
                <Image source={{ uri: url(art(g.k)) }} style={{ width: 44, height: 44 }} /><Text style={st.giftOptName} numberOfLines={1}>{t(g.name)}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}><Icon name="waves" size={12} color="#58d0ff" /><Text style={st.giftOptN}>{g.n}</Text></View>
              </Pressable>
            </Reanimated.View>
          ))}
        </ScrollView>
        <Pressable onPress={() => { setPanel(null); router.push('/dalga'); }} style={st.getDalga}><Text style={{ color: '#fff', fontWeight: '800' }}>{t('Get Dalga')}</Text></Pressable>
      </Card>
      <Card visible={panel === 'reqs'} onClose={() => setPanel(null)} insets={insets}>
        <Text style={st.cardTitle}>{t('Join requests')}</Text>
        {(d.requests || []).length ? d.requests.map((u) => (
          <Reanimated.View key={u.id} entering={FadeInDown} style={st.reqRow}>
            <Avatar u={u} size={40} frame={false} /><Text style={st.reqName} numberOfLines={1}>{uname(u)}</Text>
            <Pressable onPress={() => req('live:answer', { id, userId: u.id, ok: false })} style={st.reqNo}><Text style={{ color: '#fff', fontWeight: '700' }}>{t('Decline')}</Text></Pressable>
            <Pressable onPress={() => { haptic.success(); req('live:answer', { id, userId: u.id, ok: true }).then((r) => r?.error && say(t(r.error))); }} style={st.reqYes}><Text style={{ color: '#fff', fontWeight: '800' }}>{t('Let in')}</Text></Pressable>
          </Reanimated.View>
        )) : <Text style={[st.cardText, { textAlign: 'center', marginVertical: 18 }]}>{t('Nobody is asking to join right now.')}</Text>}
        <Text style={[st.cardText, { fontSize: 12.5 }]}>{t('Up to 3 guests can be on your live with their camera.')}</Text>
      </Card>
    </View>
  );
}

/** a round glass button over the live */
function Btn({ icon, onPress, big, color = '#fff', tint, on }) {
  const s = big ? 44 : 38;
  return (
    <Pressable onPress={onPress} hitSlop={6} style={({ pressed }) => pressed && { opacity: 0.7 }}>
      <Glass radius={s / 2} tint={tint} style={[{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }, tint && { backgroundColor: tint }, on && { backgroundColor: '#fff' }]}>
        <Icon name={icon} size={big ? 22 : 21} color={on ? '#111' : color} />
      </Glass>
    </Pressable>
  );
}
/** LIVE, softly pulsing */
function LiveBadge() {
  const p = useState(() => new Animated.Value(0))[0];
  useEffect(() => { const l = Animated.loop(Animated.sequence([Animated.timing(p, { toValue: 1, duration: 800, useNativeDriver: true }), Animated.timing(p, { toValue: 0, duration: 800, useNativeDriver: true })])); l.start(); return () => l.stop(); }, [p]);
  return <Animated.View style={[st.badge, { transform: [{ scale: p.interpolate({ inputRange: [0, 1], outputRange: [1, 1.03] }) }] }]}><Text style={st.badgeText}>{t('LIVE')}</Text></Animated.View>;
}
/** a card that slides up from the bottom, over the live (tap outside to close) */
function Card({ visible, onClose, children, insets, tall }) {
  if (!visible) return null;
  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 60, elevation: 60 }]}>
      <Reanimated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(160)} style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      </Reanimated.View>
      <Reanimated.View entering={SlideInDown.duration(260)} exiting={SlideOutDown.duration(200)} style={[st.cardWrap, { paddingBottom: insets.bottom + 10 }, tall && { top: insets.top + 90 }]}>
        <Glass radius={28} style={[st.card, tall && { flex: 1 }]}>{children}</Glass>
      </Reanimated.View>
    </View>
  );
}
function Row({ icon, label, onPress, danger }) {
  return (
    <Pressable onPress={() => { haptic.light(); onPress(); }} style={({ pressed }) => [st.row, pressed && { backgroundColor: 'rgba(255,255,255,0.08)' }]}>
      <Icon name={icon} size={21} color={danger ? RED : '#fff'} /><Text style={[st.rowText, danger && { color: RED }]}>{label}</Text>
    </Pressable>
  );
}
/** invite friends to the live: a DM with its link to each one picked */
function Invite({ link, onSent }) {
  const s = useS();
  const [q, setQ] = useState('');
  const [sent, setSent] = useState({});
  const friends = Object.entries(s.rels || {}).filter(([, k]) => k === 'friend').map(([uid]) => user(uid)).filter((u) => u?.username)
    .filter((u) => !q || uname(u).toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr')) || u.username.includes(q.toLowerCase()));
  const invite = async (u) => {
    if (sent[u.id]) return;
    haptic.light();
    setSent((o) => ({ ...o, [u.id]: 'busy' }));
    const r = await req('dm:open', { userId: u.id });
    const m = r?.channelId ? await req('message:send', { channelId: r.channelId, content: `${t("I'm live! Come watch")} 🔴 ${link}`, nonce: String(Date.now()) }) : r;
    setSent((o) => ({ ...o, [u.id]: m?.error ? null : 'done' }));
    if (!m?.error) { haptic.success(); onSent(1); }
  };
  return (
    <View style={{ flex: 1, gap: 10 }}>
      <Text style={st.cardTitle}>{t('Invite friends')}</Text>
      <View style={st.search}><Icon name="search" size={18} color="rgba(255,255,255,0.6)" /><TextInput value={q} onChangeText={setQ} placeholder={t('Search')} placeholderTextColor="rgba(255,255,255,0.55)" style={st.searchInput} keyboardAppearance="dark" autoCorrect={false} /></View>
      <FlatList data={friends} keyExtractor={(u) => u.id} keyboardShouldPersistTaps="handled" ListEmptyComponent={<Text style={[st.cardText, { textAlign: 'center', marginTop: 20 }]}>{t('No friends to invite yet.')}</Text>} renderItem={({ item: u }) => (
        <View style={st.reqRow}>
          <Avatar u={u} size={40} status /><Text style={st.reqName} numberOfLines={1}>{uname(u)}</Text>
          <Pressable onPress={() => invite(u)} style={[st.inviteBtn, sent[u.id] === 'done' && st.inviteDone]}>
            {sent[u.id] === 'busy' ? <ActivityIndicator color="#fff" size="small" /> : <Text style={{ color: '#fff', fontWeight: '800' }}>{sent[u.id] === 'done' ? t('Invited') : t('Invite')}</Text>}
          </Pressable>
        </View>
      )} />
    </View>
  );
}
/** the end of a live: how it went (the host), or that it is over (watching) */
function Ended({ e, host, onDone, insets }) {
  const stat = (n, label, icon, color, i) => (
    <Reanimated.View entering={FadeInDown.delay(200 + i * 90).duration(260)} style={st.stat}>
      <Icon name={icon} size={22} color={color} /><Text style={st.statN}>{n ?? 0}</Text><Text style={st.statL}>{label}</Text>
    </Reanimated.View>
  );
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: '#05060a', alignItems: 'center', justifyContent: 'center', padding: 24, paddingTop: insets.top + 24 }]}>
      <LinearGradient colors={[RED + '55', '#05060a', '#05060a']} style={StyleSheet.absoluteFill} />
      <Reanimated.View entering={FadeIn.duration(260)}>{host ? <Avatar u={host} size={96} frame={false} /> : <Icon name="videocam-off" size={64} color="#fff" />}</Reanimated.View>
      <Reanimated.Text entering={FadeInDown.delay(120)} style={st.endTitle}>{e.mine ? t('Your live has ended') : t('LIVE is over')}</Reanimated.Text>
      {e.why ? <Reanimated.Text entering={FadeInDown.delay(180)} style={st.endWhy}>{t(e.why)}</Reanimated.Text> : null}
      {e.mine ? (
        <View style={st.stats}>
          {stat(e.minutes, t('minutes'), 'schedule', '#fff', 0)}
          {stat(e.peak, t('viewers at most'), 'visibility', '#58d0ff', 1)}
          {stat(e.likes, t('hearts'), 'favorite', '#ff4d6d', 2)}
          {e.earned ? stat(e.earned, 'Dalga', 'waves', '#2fd08a', 3) : null}
        </View>
      ) : null}
      <Reanimated.View entering={FadeInDown.delay(500)} style={{ alignSelf: 'stretch', marginTop: 28 }}>
        <Pressable onPress={() => { haptic.light(); onDone(); }} style={({ pressed }) => [st.doneBtn, pressed && { opacity: 0.85 }]}><Text style={st.doneText}>{t('Done')}</Text></Pressable>
      </Reanimated.View>
    </View>
  );
}

export default function LiveScreen() {
  const p = useLocalSearchParams();
  const W = rtc();
  // (a build without WebRTC: the live opens in the app's web layer instead, which has it, as calls do)
  useEffect(() => {
    if (W || (!p.start && !p.id)) return;
    router.back();
    (p.start ? askMedia() : Promise.resolve(true)).then((ok) => ok && setTimeout(() => openPage(p.start ? 'golive' : 'live', p.start ? null : String(p.id)), 250));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <Stack.Screen options={{ headerShown: false, animation: 'fade', gestureEnabled: false }} />
      {!W ? <View style={st.update}><ActivityIndicator color="#fff" /></View> : p.start ? <Start W={W} /> : p.id ? <Live W={W} id={String(p.id)} /> : null}
    </>
  );
}

const st = StyleSheet.create({
  top: { position: 'absolute', left: 0, right: 0, top: 0, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, zIndex: 5 },
  round: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center', justifyContent: 'center' },
  host: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 3, paddingRight: 12, paddingVertical: 3 },
  hostName: { color: '#fff', fontWeight: '800', fontSize: 14 },
  hostTitle: { color: 'rgba(255,255,255,0.8)', fontSize: 12 },
  badge: { backgroundColor: RED, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
  badgeBig: { backgroundColor: RED, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 8 },
  badgeText: { color: '#fff', fontWeight: '900', fontSize: 12, letterSpacing: 0.6 },
  viewers: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4 },
  viewersText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  connecting: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  guests: { position: 'absolute', right: 10, gap: 8, zIndex: 4 },
  guestBox: { width: 96, height: 150, borderRadius: 12, overflow: 'hidden', borderWidth: 2, borderColor: 'rgba(255,255,255,0.7)', backgroundColor: '#111' },
  kick: { position: 'absolute', top: 4, right: 4, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  guestName: { position: 'absolute', left: 5, right: 5, bottom: 4, color: '#fff', fontSize: 11.5, fontWeight: '700', textShadowColor: '#000', textShadowRadius: 3 },
  song: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6 },
  songText: { color: '#fff', fontSize: 12.5, flexShrink: 1 },
  side: { position: 'absolute', right: 12, gap: 8, alignItems: 'flex-end' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 4 },
  pillText: { color: '#fff', fontSize: 12.5, fontWeight: '700' },
  hearts: { position: 'absolute', right: 26, bottom: 190, width: 60, height: 1, zIndex: 6 },
  heart: { position: 'absolute', bottom: 0, left: 14 },
  wave: { position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 3, overflow: 'visible' },
  fx: { zIndex: 3, overflow: 'hidden' },
  giftCard: { position: 'absolute', left: 16, top: -90, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 26, paddingLeft: 4, paddingRight: 14, paddingVertical: 4, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' },
  giftName: { color: '#fff', fontWeight: '800', fontSize: 13.5, maxWidth: 120 },
  giftSub: { color: 'rgba(255,255,255,0.8)', fontSize: 12 },
  giftX: { color: '#ffd84d', fontWeight: '900', fontSize: 20 },
  bottom: { paddingHorizontal: 10, gap: 8, zIndex: 5 },
  chat: { maxHeight: 230, flexGrow: 0, width: '80%' },
  msg: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 6 },
  msgKind: { opacity: 0.8, fontStyle: 'italic' },
  msgText: { flexShrink: 1, color: '#fff', fontSize: 14, lineHeight: 18, textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 3 },
  msgName: { fontWeight: '800', color: 'rgba(255,255,255,0.85)' },
  msgGift: { backgroundColor: 'rgba(42,167,232,0.5)', borderRadius: 8, overflow: 'hidden', paddingHorizontal: 6 },
  actRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  input: { flex: 1, height: 42, color: '#fff', fontSize: 14.5 },
  act: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: -3, right: -3, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: RED, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  dotText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  end: { height: 42, paddingHorizontal: 16, borderRadius: 21, backgroundColor: RED, alignItems: 'center', justifyContent: 'center' },
  endText: { color: '#fff', fontWeight: '800' },
  gifts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  giftOpt: { alignItems: 'center', gap: 2, paddingVertical: 12, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.1)' },
  giftOptName: { color: '#fff', fontWeight: '700', fontSize: 13 },
  giftOptN: { color: '#2aa7e8', fontWeight: '800', fontSize: 12.5 },
  getDalga: { marginTop: 12, height: 44, borderRadius: 12, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' },
  reqRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  reqName: { flex: 1, color: '#fff', fontWeight: '700', fontSize: 15 },
  reqNo: { height: 34, paddingHorizontal: 12, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.14)', justifyContent: 'center' },
  reqYes: { height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: RED, justifyContent: 'center' },
  startBox: { gap: 10, paddingHorizontal: 14, paddingTop: 20, backgroundColor: 'rgba(0,0,0,0.45)' },
  why: { color: '#ffd84d', fontWeight: '700', textAlign: 'center' },
  titleInput: { height: 46, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.14)', color: '#fff', fontSize: 16, paddingHorizontal: 14 },
  optRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.1)' },
  optText: { flex: 1, color: '#fff', fontSize: 13.5 },
  hint: { color: 'rgba(255,255,255,0.7)', fontSize: 12.5 },
  goBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 52, borderRadius: 26, backgroundColor: RED, paddingHorizontal: 30 },
  goText: { color: '#fff', fontSize: 17, fontWeight: '900' },
  controls: { zIndex: 20, elevation: 20 },
  shade: { position: 'absolute', left: 0, right: 0 },
  songWrap: { position: 'absolute', left: 12, maxWidth: '72%', zIndex: 21 },
  noticeWrap: { position: 'absolute', left: 14, right: 14, alignItems: 'center', zIndex: 22 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 14, maxWidth: 420 },
  noticeText: { flex: 1, color: '#fff', fontSize: 14, fontWeight: '600', lineHeight: 19 },
  noticeBtn: { paddingHorizontal: 12, height: 32, borderRadius: 16, backgroundColor: RED, justifyContent: 'center' },
  noticeBtnText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  inputBox: { flex: 1, flexDirection: 'row', alignItems: 'center', height: 44, paddingLeft: 14, paddingRight: 4 },
  sendBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: RED, alignItems: 'center', justifyContent: 'center' },
  msgGiftRow: { alignSelf: 'flex-start', backgroundColor: 'rgba(42,167,232,0.35)', borderRadius: 14, paddingHorizontal: 6, paddingVertical: 3 },
  cardWrap: { position: 'absolute', left: 10, right: 10, bottom: 0 },
  card: { padding: 18, gap: 12 },
  cardTitle: { color: '#fff', fontSize: 19, fontWeight: '900' },
  cardText: { color: 'rgba(255,255,255,0.75)', fontSize: 14.5, lineHeight: 20 },
  cardBtn: { flex: 1, height: 50, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  cardBtnQuiet: { backgroundColor: 'rgba(255,255,255,0.14)' },
  cardBtnText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, height: 50, paddingHorizontal: 8, borderRadius: 14 },
  rowText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 42, paddingHorizontal: 12, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.1)' },
  searchInput: { flex: 1, color: '#fff', fontSize: 15 },
  inviteBtn: { minWidth: 84, height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: RED, alignItems: 'center', justifyContent: 'center' },
  inviteDone: { backgroundColor: 'rgba(255,255,255,0.16)' },
  endTitle: { color: '#fff', fontSize: 28, fontWeight: '900', marginTop: 18, textAlign: 'center' },
  endWhy: { color: 'rgba(255,255,255,0.75)', fontSize: 15, marginTop: 8, textAlign: 'center' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12, marginTop: 26 },
  stat: { width: 140, alignItems: 'center', gap: 4, paddingVertical: 16, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.07)' },
  statN: { color: '#fff', fontSize: 26, fontWeight: '900' },
  statL: { color: 'rgba(255,255,255,0.65)', fontSize: 12.5, fontWeight: '600', textAlign: 'center' },
  doneBtn: { height: 54, borderRadius: 18, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  doneText: { color: '#111', fontSize: 17, fontWeight: '900' },
  update: { flex: 1, backgroundColor: '#05070d', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 30 },
  updateTitle: { color: '#fff', fontSize: 20, fontWeight: '800', textAlign: 'center' },
  updateText: { color: 'rgba(255,255,255,0.75)', fontSize: 15, textAlign: 'center' },
});
