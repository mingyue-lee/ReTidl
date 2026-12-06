// Calls made by the app itself (react-native-webrtc, in app 1.5.0 and later), instead of the hidden web layer's
// (public/js/rtc.js, which kept losing the microphone on iPhone and showed the web app for video). It speaks the same
// protocol as the web app, so phones, PCs and browsers call each other as before:
//   ice:get                                  the relay servers (calls only go through them: nobody sees your IP)
//   voice:join { channelId, muted, deafened, sa } -> { peers }   I send an offer to everyone already there
//   rtc:signal { to, data: { sdp } | { candidate } } out, 'rtc:signal' { from, data } in (relayed by the server)
//   each connection: audio (mic), video (camera), and a second audio (their screen's sound) when they share one
//   voice:state / voice:leave / voice:bubble / voice:sound;  'voice' { userId, channelId, state } says who is where
// Builds without the native part (rtc() is null) keep the web layer's calls (lib/web.js 'accept', …).
import { AppState, Platform } from 'react-native';
import { createVideoPlayer } from 'expo-video';
import UntidlCall from '../../modules/untidl-call/src/UntidlCallModule';
import { rtc } from './webrtc';
import { S, changed, onEvent, req } from './data';
import { sendWeb } from './web';
import { Alert } from './alert';
import { channelTitle } from './format';
import { SERVER } from './config';
import { t } from './i18n';
import { askCall } from './media';
import { liveSound, setCallAudio } from './callaudio';
import { canShareScreen, showScreenPicker } from './screenshare';

// (a switch on the website, public/app-flags.json: "nativeCalls": false sends every phone back to the web layer's
// calls with just a sync, if these ever break)
let off = false;
/** does this app make calls itself */
export const nativeCalls = () => !off && !!rtc();

const E = {
  channelId: null, joining: false, since: 0,
  mic: null, cam: null, screen: null, facing: 'user',
  muted: false, deafened: false, soundsOff: false,
  peers: new Map(), present: new Set(), speaking: new Set(),
  ice: [], relay: true, timer: null, soundAt: 0,
};

const micTrack = () => E.mic?.getAudioTracks()[0] || null;
const camTrack = () => E.cam?.getVideoTracks()[0] || null;
// (what goes out as video: the shared screen while sharing, else the camera)
const vidTrack = () => E.screen?.getVideoTracks()[0] || camTrack();
const micOk = () => { const tr = micTrack(); return !!tr && tr.readyState !== 'ended'; };
const silenced = () => !!S.voice[S.me?.id]?.silenced;

// ---------------------------------------------------------------- what the call screens read (S.call)
let lastSig = '';
function publish() {
  const id = E.channelId;
  if (!id) {
    if (S.call) { S.call = null; lastSig = ''; changed(); }
    return;
  }
  const c = S.channels[id];
  const others = Object.entries(S.voice).filter(([u, v]) => u !== S.me?.id && v?.channelId === id);
  const remote = {};
  for (const [uid, p] of E.peers) if (p.videoUrl && (S.voice[uid]?.video || S.voice[uid]?.screen)) remote[uid] = p.videoUrl;
  const call = {
    native: true, channelId: id, title: c ? (c.serverId ? c.name : channelTitle(c)) : '', since: E.since,
    muted: E.muted || E.deafened, deafened: E.deafened, soundsOff: E.soundsOff, screen: !!E.screen,
    video: !!E.cam, local: E.cam ? E.cam.toURL() : null, facing: E.facing, remote, remoteVideo: Object.keys(remote).length > 0,
    room: !!c?.serverId, server: c?.serverId ? S.servers[c.serverId]?.name || '' : '',
    waiting: !c?.serverId && !others.length, people: null, noMic: !micOk(),
    speaking: [...E.speaking], connecting: [...E.peers.values()].some((p) => p.state !== 'connected'),
  };
  const sig = JSON.stringify(call);
  if (sig === lastSig) return;
  lastSig = sig;
  S.call = call;
  changed();
}

// ---------------------------------------------------------------- joining and leaving
async function loadIce() {
  for (let i = 0; i < 2; i++) {
    const r = await Promise.race([req('ice:get'), new Promise((ok) => setTimeout(() => ok({}), 10000))]);
    if (r?.iceServers) { E.ice = r.iceServers; E.relay = !!r.relay; return true; }
  }
  return false;
}

async function openMic() {
  const W = rtc();
  // (in the background, e.g. accepted on the lock screen, the phone can't show the question: the mic is tried anyway)
  if (AppState.currentState === 'active' && !(await askCall(false))) return false;
  try {
    const s = await W.mediaDevices.getUserMedia({ audio: true, video: false });
    const old = E.mic;
    E.mic = s;
    old?.getTracks().forEach((x) => x.stop());
    applyMute();
    for (const p of E.peers.values()) p.audioSender?.replaceTrack(micTrack()).catch?.(() => {});
    return true;
  } catch {
    return false;
  }
}

/** a DM, group or voice channel: join it (`video`: with my camera on) */
export async function joinCall(channelId, { video = false } = {}) {
  const W = rtc();
  if (!W || !channelId) return false;
  S.callShown = true;
  if (E.channelId === channelId) { if (video && !E.cam) setCamera(true); changed(); return true; }
  if (E.joining) return false;
  E.joining = true;
  S.outgoing = channelId;
  changed();
  try {
    if (E.channelId) await leaveCall(true);
    UntidlCall.cancelIncomingCall(channelId);
    if (!(await openMic())) Alert.alert('ReTidl', t('Could not access your microphone. You joined without it.'));
    await loadIce();
    const r = await req('voice:join', { channelId, muted: E.muted, deafened: E.deafened, sa: true });
    if (r.error) {
      stopMedia();
      S.outgoing = null;
      changed();
      Alert.alert('ReTidl', t(r.error));
      return false;
    }
    E.channelId = channelId;
    E.since = Date.now();
    S.outgoing = null;
    for (const uid of r.peers || []) { E.present.add(uid); createPeer(uid, true); }
    startTimer();
    const c = S.channels[channelId];
    UntidlCall.startOngoingCall({ title: c ? (c.serverId ? c.name : channelTitle(c)) : 'ReTidl', text: t('In a call'), muted: E.muted, since: E.since, hangupLabel: t('Hang up'), muteLabel: t('Mute'), unmuteLabel: t('Unmute') });
    publish();
    if (video) setCamera(true);
    return true;
  } finally {
    E.joining = false;
  }
}

/** hang up (`quiet`: switching to another call) */
export async function leaveCall(quiet = false) {
  if (!E.channelId) { S.outgoing = null; changed(); return; }
  req('voice:leave');
  cleanup();
  if (!quiet) { S.callShown = false; changed(); }
}

function stopMedia() {
  E.mic?.getTracks().forEach((x) => x.stop());
  E.cam?.getTracks().forEach((x) => x.stop());
  E.screen?.getTracks().forEach((x) => x.stop());
  E.mic = null;
  E.cam = null;
  E.screen = null;
}

function cleanup() {
  for (const uid of [...E.peers.keys()]) closePeer(uid);
  stopMedia();
  E.channelId = null;
  E.present.clear();
  E.speaking.clear();
  clearInterval(E.timer);
  E.timer = null;
  UntidlCall.stopOngoingCall();
  publish();
  setTimeout(settle, 800);
}

// once no call (and no live) is going, the phone must stop thinking it is in one: the iPhone's call (CallKit) is
// ended and its sound goes back from "voice call" to normal (the earpiece, the screen going dark against the ear and
// the call volume off). Called when a call or a live ends and each time the app comes back to the front, so a call
// that ended while the app wasn't looking can't leave the phone stuck in one.
let live = false;
/** a live is open (its sound is a WebRTC one too): nothing is reset under it */
export function setLiveAudio(on) {
  live = !!on;
  if (on) return liveSound(true);
  liveSound(false, E.channelId || E.joining || S.call?.channelId);
  setTimeout(settle, 800);
}
export function settle() {
  if (E.channelId || E.joining || live || S.call?.channelId) return;
  try { UntidlCall.stopOngoingCall(); } catch { /* an older app */ }
  setCallAudio(false, false);
}

// ---------------------------------------------------------------- the connections
function signal(to, data) { req('rtc:signal', { to, data }); }
const plainDesc = (d) => ({ type: d.type, sdp: d.sdp });
const plainCand = (c) => ({ candidate: c.candidate, sdpMid: c.sdpMid, sdpMLineIndex: c.sdpMLineIndex });

function createPeer(uid, initiator) {
  const W = rtc();
  closePeer(uid);
  const pc = new W.RTCPeerConnection({ iceServers: E.ice, iceTransportPolicy: E.relay ? 'relay' : 'all' });
  const p = { pc, pending: [], initiator, state: 'connecting', tries: 0, audio: null, screenAudio: null, videoUrl: null, stream: null };
  E.peers.set(uid, p);
  p.watch = setTimeout(() => unstick(uid), 20000);
  pc.addEventListener('icecandidate', (e) => { if (e.candidate) signal(uid, { candidate: plainCand(e.candidate) }); });
  pc.addEventListener('track', () => setTimeout(() => collect(uid, p), 0));
  pc.addEventListener('connectionstatechange', () => {
    const st = pc.connectionState;
    if (st === 'connected') { clearTimeout(p.watch); p.state = 'connected'; p.tries = 0; tune(p); }
    else if (st === 'failed') { p.state = 'failed'; if (p.initiator) restart(uid); }
    else if (st === 'connecting' || st === 'new') p.state = 'connecting';
    publish();
  });
  if (initiator) {
    const at = pc.addTransceiver('audio', { direction: 'sendrecv' });
    const vt = pc.addTransceiver('video', { direction: 'sendrecv' });
    p.audioSender = at.sender;
    p.videoSender = vt.sender;
    at.sender.replaceTrack(micTrack()).catch?.(() => {});
    if (E.cam || E.screen) vt.sender.replaceTrack(vidTrack()).catch?.(() => {});
    if (S.voice[uid]?.sa) p.screenSender = pc.addTransceiver('audio', { direction: 'sendrecv' }).sender;
    offer(uid, p);
  }
  return p;
}

async function offer(uid, p, iceRestart = false) {
  try {
    const o = await p.pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
    await p.pc.setLocalDescription(o);
    signal(uid, { sdp: plainDesc(p.pc.localDescription || o) });
  } catch { /* the connection closed meanwhile */ }
}

/** what came in on a connection: their voice, their screen's sound (the second audio), their video */
function collect(uid, p) {
  const W = rtc();
  let audios = 0;
  for (const x of p.pc.getTransceivers()) {
    const tr = x.receiver?.track;
    if (!tr) continue;
    if (tr.kind === 'audio') { if (audios++ === 0) p.audio = tr; else p.screenAudio = tr; }
    else if (tr.kind === 'video' && (!p.stream || !p.stream.getTracks().some((o) => o.id === tr.id))) {
      p.stream = new W.MediaStream();
      p.stream.addTrack(tr);
      p.videoUrl = p.stream.toURL();
    }
  }
  applyAudio(uid);
  publish();
}

function closePeer(uid) {
  const p = E.peers.get(uid);
  if (!p) return;
  clearTimeout(p.watch);
  try { p.pc.close(); } catch { /* fine */ }
  E.peers.delete(uid);
  E.speaking.delete(uid);
}

/** still not connected: fresh relay logins and the connection checks again (3 times), by the side that started it */
async function unstick(uid) {
  const p = E.peers.get(uid);
  if (!p || p.state === 'connected' || !E.channelId) return;
  if (++p.tries > 3) { p.state = 'failed'; return publish(); }
  if (p.initiator) await restart(uid);
  p.watch = setTimeout(() => unstick(uid), 20000);
}
async function restart(uid) {
  const p = E.peers.get(uid);
  if (!p) return;
  await loadIce();
  try { p.pc.setConfiguration({ iceServers: E.ice, iceTransportPolicy: E.relay ? 'relay' : 'all' }); } catch { /* keeps the old ones */ }
  offer(uid, p, true);
}

async function onSignal({ from, data }) {
  if (!E.channelId || !data) return;
  const W = rtc();
  let p = E.peers.get(from);
  try {
    if (data.sdp?.type === 'offer') {
      if (!p) p = createPeer(from, false);
      const pc = p.pc;
      await pc.setRemoteDescription(new W.RTCSessionDescription(data.sdp));
      if (!p.audioSender) {
        let audios = 0;
        for (const x of pc.getTransceivers()) {
          const kind = x.receiver?.track?.kind;
          try { x.direction = 'sendrecv'; } catch { /* older */ }
          if (kind === 'audio' && audios++ === 0) { p.audioSender = x.sender; await x.sender.replaceTrack(micTrack()); }
          else if (kind === 'audio') p.screenSender = x.sender;
          else if (kind === 'video') { p.videoSender = x.sender; await x.sender.replaceTrack(vidTrack()); }
        }
      }
      const a = await pc.createAnswer();
      await pc.setLocalDescription(a);
      signal(from, { sdp: plainDesc(pc.localDescription || a) });
      await flush(p);
    } else if (data.sdp?.type === 'answer') {
      if (!p) return;
      await p.pc.setRemoteDescription(new W.RTCSessionDescription(data.sdp));
      await flush(p);
    } else if (data.candidate) {
      if (!p || !p.pc.remoteDescription) { p?.pending.push(data.candidate); return; }
      await p.pc.addIceCandidate(new W.RTCIceCandidate(data.candidate));
    }
  } catch { /* a stale message */ }
}
async function flush(p) {
  const W = rtc();
  for (const c of p.pending.splice(0)) await p.pc.addIceCandidate(new W.RTCIceCandidate(c)).catch(() => {});
}

/** a phone's upload is small: the voice first, the camera at most 0.8 Mbps per person */
function tune(p) {
  try {
    const prm = p.videoSender?.getParameters?.();
    if (!prm?.encodings?.length) return;
    prm.encodings[0].maxBitrate = E.cam ? Math.max(300e3, Math.min(800e3, 1.6e6 / Math.max(1, E.peers.size))) : undefined;
    p.videoSender.setParameters(prm).catch?.(() => {});
  } catch { /* the usual quality */ }
}

// ---------------------------------------------------------------- sound
function applyMute() {
  const tr = micTrack();
  if (tr) tr.enabled = !E.muted && !E.deafened && !silenced();
}
function applyAudio(uid) {
  const p = E.peers.get(uid);
  if (!p) return;
  const v = S.voice[uid];
  const off = E.deafened || !!v?.silenced;
  if (p.audio) p.audio.enabled = !off;
  if (p.screenAudio) p.screenAudio.enabled = !off && !!v?.screen;
}
function sendState() {
  return req('voice:state', { muted: E.muted || E.deafened, deafened: E.deafened, video: !!E.cam, screen: !!E.screen, screenAudio: false });
}

export async function toggleMute() {
  if (!E.channelId) return;
  if (E.deafened) { E.deafened = false; E.muted = false; } else E.muted = !E.muted;
  applyMute();
  for (const uid of E.peers.keys()) applyAudio(uid);
  publish();
  const r = await sendState();
  if (r?.talk) { E.muted = false; E.deafened = false; applyMute(); publish(); Alert.alert('ReTidl', t(r.error)); }
}
export async function toggleDeafen() {
  if (!E.channelId) return;
  E.deafened = !E.deafened;
  applyMute();
  for (const uid of E.peers.keys()) applyAudio(uid);
  publish();
  const r = await sendState();
  if (r?.talk) { E.muted = false; E.deafened = false; applyMute(); for (const uid of E.peers.keys()) applyAudio(uid); publish(); Alert.alert('ReTidl', t(r.error)); }
}

/** the microphone again (the phone took it away: another app, a phone call) */
export function remic() { if (E.channelId) openMic().then(publish); }

// ---------------------------------------------------------------- camera
export async function setCamera(on) {
  const W = rtc();
  if (!E.channelId || !W) return;
  if (!on) {
    E.cam?.getTracks().forEach((x) => x.stop());
    E.cam = null;
    for (const p of E.peers.values()) p.videoSender?.replaceTrack(vidTrack()).catch?.(() => {});
    sendState();
    return publish();
  }
  if (silenced()) return Alert.alert('ReTidl', t('You are muted and cannot do that right now.'));
  if (!(await askCall(true))) return;
  try {
    const s = await W.mediaDevices.getUserMedia({ audio: false, video: { facingMode: E.facing, width: 1280, height: 720, frameRate: 30 } });
    E.cam = s;
    for (const p of E.peers.values()) { p.videoSender?.replaceTrack(vidTrack()).catch?.(() => {}); tune(p); }
    publish();
    const r = await sendState();
    if (r?.error) { setCamera(false); Alert.alert('ReTidl', t(r.error, { days: S.me?.videoMinDays ?? 7 })); }
  } catch {
    Alert.alert('ReTidl', t('Could not access your camera.'));
  }
}
export const toggleCamera = () => setCamera(!E.cam);

// ---------------------------------------------------------------- screen sharing (lib/screenshare.js)
export async function setScreen(on) {
  const W = rtc();
  if (!E.channelId || !W) return;
  if (!on) {
    const s = E.screen;
    E.screen = null;
    s?.getTracks().forEach((x) => x.stop());
    for (const p of E.peers.values()) p.videoSender?.replaceTrack(vidTrack()).catch?.(() => {});
    sendState();
    return publish();
  }
  if (E.screen) return;
  if (!canShareScreen()) return Alert.alert(t('Screen sharing'), t('Update ReTidl to share your screen from the phone.'));
  if (silenced()) return Alert.alert('ReTidl', t('You are muted and cannot do that right now.'));
  let s;
  try { s = await W.mediaDevices.getDisplayMedia({ video: true }); } catch { return; } // (said no)
  if (!E.channelId) { s.getTracks().forEach((x) => x.stop()); return; }
  E.screen = s;
  const tr = s.getVideoTracks()[0];
  // (stopped from outside: iPhone's red bar / Control Center, Android's notification)
  tr?.addEventListener?.('ended', () => { if (E.screen === s) setScreen(false); });
  for (const p of E.peers.values()) { p.videoSender?.replaceTrack(vidTrack()).catch?.(() => {}); tune(p); }
  if (Platform.OS === 'ios') setTimeout(() => { if (E.screen === s && !showScreenPicker()) { setScreen(false); Alert.alert(t('Screen sharing'), t('Could not start screen sharing.')); } }, 150);
  publish();
  const r = await sendState();
  if (r?.error) { setScreen(false); Alert.alert('ReTidl', t(r.error, { days: S.me?.videoMinDays ?? 7 })); }
}
export function flipCamera() {
  const tr = camTrack();
  if (!tr) return;
  try { tr._switchCamera(); E.facing = E.facing === 'user' ? 'environment' : 'user'; publish(); } catch { /* one camera */ }
}

// ---------------------------------------------------------------- bubbles and the sound panel
export async function sayBubble(text) {
  const v = String(text || '').trim().slice(0, 120);
  if (!v || !E.channelId) return;
  S.bubbles[S.me.id] = { text: v, at: Date.now() };
  changed();
  setTimeout(changed, 6200);
  const r = await req('voice:bubble', { text: v });
  if (r?.error) Alert.alert('ReTidl', t(r.error));
}
export function toggleSoundsOff() { E.soundsOff = !E.soundsOff; publish(); }
function playSound(d) {
  if (!E.channelId || E.soundsOff || E.deafened || !d?.url) return;
  try {
    const pl = createVideoPlayer({ uri: /^https?:/.test(d.url) ? d.url : SERVER + d.url });
    pl.volume = 0.9;
    pl.play();
    setTimeout(() => { try { pl.release(); } catch { /* gone */ } }, Math.min(16, (d.dur || 10) + 1) * 1000);
  } catch { /* no sound */ }
}

// ---------------------------------------------------------------- who speaks (a green ring), the mic's health
function startTimer() {
  clearInterval(E.timer);
  let n = 0;
  E.timer = setInterval(async () => {
    if (!E.channelId) return;
    n++;
    const now = new Set();
    let mine = 0;
    for (const [uid, p] of E.peers) {
      if (p.state !== 'connected') continue;
      try {
        const stats = await p.pc.getStats();
        stats.forEach((r) => {
          if (r.type === 'inbound-rtp' && r.kind === 'audio' && (!p.audio || !r.trackIdentifier || r.trackIdentifier === p.audio.id) && r.audioLevel > 0.03) now.add(uid);
          if (r.type === 'media-source' && r.kind === 'audio' && r.audioLevel > mine) mine = r.audioLevel;
        });
      } catch { /* closed */ }
    }
    if (mine > 0.03 && !E.muted && !E.deafened) {
      now.add(S.me.id);
      // (talk-only channels: the server knows the mic picks something up)
      if (Date.now() - E.soundAt > 4000) { E.soundAt = Date.now(); req('voice:sound'); }
    }
    const was = [...E.speaking].sort().join(), is = [...now].sort().join();
    E.speaking = now;
    if (was !== is) publish();
    if (n % 6 === 0) { if (!micOk() && AppState.currentState === 'active') openMic(); publish(); }
  }, 500);
}

// ---------------------------------------------------------------- the server's messages
let started = false;
/** once, at the app's start (WebHost): listens to the server for calls */
export function startCalls() {
  if (started || !rtc()) return;
  started = true;
  fetch(`${SERVER}/app-flags.json?t=${Date.now()}`).then((r) => r.json()).then((f) => { if (f && f.nativeCalls === false && !E.channelId) off = true; }).catch(() => {});
  onEvent('rtc:signal', onSignal);
  onEvent('sound:play', playSound);
  onEvent('voice:kicked', () => { if (E.channelId) { cleanup(); S.callShown = false; changed(); } });
  onEvent('voice', ({ userId, state }) => {
    if (!E.channelId || E.joining) return;
    if (userId === S.me?.id) {
      // the server took me out (the call ended, a moderator moved me): the call is over here too
      if (!state || state.channelId !== E.channelId) { cleanup(); S.callShown = false; changed(); return; }
      applyMute();
      return;
    }
    const inMine = state?.channelId === E.channelId;
    const p = E.peers.get(userId);
    if (!inMine && (p || E.present.has(userId))) { closePeer(userId); E.present.delete(userId); }
    else if (inMine && !E.present.has(userId)) E.present.add(userId); // (they send me an offer)
    else if (inMine && p && (p.state === 'failed' || p.pc.connectionState === 'closed') && S.me.id < userId) createPeer(userId, true);
    applyAudio(userId);
    publish();
  });
  // the connection to the server came back during a call: still here; broken connections start again
  onEvent('connect', async () => {
    if (!E.channelId) return;
    await loadIce();
    const r = await req('voice:join', { channelId: E.channelId, muted: E.muted || E.deafened, deafened: E.deafened, sa: true, resume: true, video: !!E.cam });
    if (r?.error) { cleanup(); S.callShown = false; changed(); return; }
    for (const uid of r.peers || []) {
      E.present.add(uid);
      const p = E.peers.get(uid);
      if ((!p || p.state === 'failed') && S.me.id < uid) createPeer(uid, true);
    }
    publish();
  });
  AppState.addEventListener('change', (st) => { if (st === 'active' && E.channelId && !micOk()) openMic().then(publish); if (st === 'active') setTimeout(settle, 1500); });
  setTimeout(settle, 3000);
}

// ---------------------------------------------------------------- what the screens call
/** start or join a call (or a voice channel) from anywhere; the web layer's on builds without native calls */
export function startCall(channelId, video = false) {
  if (!nativeCalls()) { S.outgoing = channelId; sendWeb({ type: 'accept', channelId, video }); S.callShown = true; changed(); return; }
  joinCall(channelId, { video });
}
/** a call screen's button (or the call notification's / iPhone call screen's): `type` as the web layer's messages */
export function callAction(type, extra = {}) {
  if (!nativeCalls()) return sendWeb({ type, ...extra });
  if (type === 'hangup') return leaveCall();
  if (type === 'mute') return toggleMute();
  if (type === 'deafen') return toggleDeafen();
  if (type === 'camera') return toggleCamera();
  if (type === 'flipCamera') return flipCamera();
  if (type === 'remic') return remic();
  if (type === 'soundsOff') return toggleSoundsOff();
  if (type === 'bubble') return sayBubble(extra.text);
  if (type === 'screen') return setScreen(!E.screen);
  return sendWeb({ type, ...extra });
}
