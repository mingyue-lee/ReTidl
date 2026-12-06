// WebRTC mesh voice/video. The joiner creates offers to everyone already in the room;
// each connection carries one audio (mic), one video and one more audio transceiver (the sound of a
// screen share), so turning the camera or screen share on/off is a replaceTrack() with no renegotiation.
import { req, socket } from './net.js';
import { prefs, savePrefs, sfx, toast } from './util.js';
import { S, emit } from './state.js';
import { can } from './perms.js';
import { t, LOCALE } from './i18n.js';

// cameras that are really software playing a video (OBS Virtual Camera, ManyCam, XSplit, Snap Camera…)
const VIRTUAL_CAM = /obs|virtual|manycam|xsplit|snap camera|splitcam|e2esoft|vcam|camtwist|youcam|webcamoid|fake|unity video|nvidia broadcast|streamlabs/i;

const FALLBACK_ICE = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];

// Remote audio must live in the DOM (iOS Safari won't play detached <audio> elements).
function audioHost() {
  let el = document.getElementById('rtc-audio');
  if (!el) {
    el = document.createElement('div');
    el.id = 'rtc-audio';
    el.style.cssText = 'position:fixed;width:0;height:0;overflow:hidden;opacity:0;pointer-events:none';
    document.body.append(el);
  }
  return el;
}

// a phone or tablet: its cameras are picked by which way they face, not by name
const isPhone = () => !!window.accordMobile || /Android|iPhone|iPad/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const rtc = {
  channelId: null,
  mic: null,          // MediaStream (audio) or null
  videoTrack: null,
  videoKind: null,    // 'camera' | 'screen'
  screenAudio: null,  // sound shared with the screen (MediaStreamTrack) or null
  peers: new Map(),   // uid -> { pc, audioSender, videoSender, screenSender, audioEl, screenEl, audio, video, pending, analyser }
  speaking: new Map(),
  present: new Set(), // other users in my channel (for join/leave sounds)
  joinedAt: 0,
  localAnalyser: null,
  joining: false,
  ice: FALLBACK_ICE,
  relay: false,         // true when a TURN relay is configured on the server
  status: 'idle',       // 'connecting' | 'connected' | 'failed' (worst peer wins)

  get muted() { return (!this.noMute && (prefs.muted || prefs.deafened)) || this.silenced; },
  get deafened() { return !this.noMute && !!prefs.deafened; },
  // a talk-only voice channel: you have to stay unmuted, and a silent mic for a minute takes you out
  get inTalk() { const c = S.channels[this.channelId || this.joiningId]; return !!(c?.talk && c.type === 'voice' && !c.stage && !can(S.servers[c.serverId], 'muteMembers')); }, // (moderators can still mute)
  get noMute() { return this.inOm || this.inTalk; },
  talkNoMute() { tell(t("This is a talk-only channel: you have to stay unmuted. If your mic picks up nothing for a minute, you're taken out."), 'error'); },
  // OmTidl: you can leave any time, but not mute or deafen yourself (talking is the point; otherwise it's a chat room)
  get inOm() { return S.channels[this.channelId || this.joiningId]?.type === 'om'; },
  omNoMute() { toast(t("You can leave OmTidl any time, but you can't mute yourself: talking is the point, otherwise it's just a chat room."), 'error'); },
  // muted by ReTidl staff: in voice you can listen, but your mic, camera and screen share stay off until it ends
  // muted by ReTidl staff, or in voice by the admins of the server this call is in
  get silenced() { return (S.me?.mute?.until || 0) > Date.now() || !!S.voice[S.me?.id]?.serverMuted; },
  silencedToast() {
    if (!((S.me?.mute?.until || 0) > Date.now())) return toast(t('A server admin muted you in voice. You can listen, but not talk or share.'), 'error');
    toast(t('You are muted until {date}. You can listen, but not talk or share.', { date: new Date(S.me.mute.until).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' }) }), 'error');
  },
  /** my mute changed (staff muted or unmuted me): apply it to the call right away */
  onMuteChange() {
    if (!this.channelId) return;
    if (this.silenced && this.videoKind) this.setVideoTrack(null, null);
    this.applyMute();
    this.sendState();
    emit('rtc');
  },
  // Relay-only: media goes through the TURN server, so nobody in the call sees your IP.
  get hidingIp() { return this.relay && (this.forceRelay || prefs.hideIp !== false); },

  async join(channelId) {
    if (this.joining) return;
    if (this.channelId === channelId) return;
    this.joining = true;
    this.joiningId = channelId;
    try {
      // the first time in a talk-only channel: the rules first, and joining only if they agree (remembered per account)
      const seenKey = 'accord.talkSeen.' + S.me?.id;
      if (this.inTalk && !localStorage.getItem(seenKey) && window.accordMobile?.shell === 'native') {
        // (the phone app: this page is hidden, so the rules are said natively and joining goes on)
        tell(`${t('Talk-only channel')}: ${t("You can't mute or deafen yourself here.")} ${t('You need a working microphone.')} ${t("If your mic picks up no sound for a minute, you're taken out of the channel (you get a warning at 40 seconds).")}`);
        try { localStorage.setItem(seenKey, '1'); } catch { /* fine */ }
      }
      if (this.inTalk && !localStorage.getItem(seenKey)) {
        const { confirmModal } = await import('./ui.js');
        const yes = await confirmModal({
          title: t('Talk-only channel'),
          body: `<p>${t('This voice channel is talk-only:')}</p><ul class="talk-rules"><li>${t("You can't mute or deafen yourself here.")}</li><li>${t('You need a working microphone.')}</li><li>${t("If your mic picks up no sound for a minute, you're taken out of the channel (you get a warning at 40 seconds).")}</li></ul>`,
          submit: t('Got it, join'),
        });
        if (!yes) return false;
        try { localStorage.setItem(seenKey, '1'); } catch { /* fine */ }
      }
      if (this.channelId) await this.leave(true);
      if (window.accordMobile) {
        // the phone app: a phone holds the microphone back while the app is in the background (a call accepted from
        // the lock screen), so joining doesn't wait more than 4 s for it; the call connects, and the microphone joins
        // it once it opens (or ensureMic opens it again when the app comes to the front)
        const opening = this.openMic(false, true);
        await Promise.race([opening, new Promise((r) => setTimeout(r, 4000))]);
        if (!this.mic) opening.then(() => { if (this.channelId || this.joining) this.attachMic(); else this.stopMic(); });
      } else await this.openMic();
      if (this.inTalk && !this.mic) { toast(t('Talk-only channels need a working microphone.'), 'error'); return false; }
      await this.loadIce();
      const res = await req('voice:join', { channelId, muted: this.muted, deafened: this.deafened, sa: true });
      if (res.error) {
        this.stopMic();
        toast(res.error, 'error');
        return false;
      }
      this.channelId = channelId;
      this.joinedAt = Date.now();
      this.heardAt = Date.now();
      this.talkWarned = false;
      this.wasTalk = this.inTalk;
      if (this.inTalk) { this.applyMute(); tell(t("Talk-only channel: you stay unmuted. If your mic picks up nothing for a minute, you're taken out.")); }
      sfx('connect');
      for (const uid of res.peers) {
        this.present.add(uid);
        this.createPeer(uid, true);
      }
      this.updateStatus();
      emit('rtc');
      return true;
    } finally {
      this.joining = false;
      this.joiningId = null;
    }
  },

  /**
   * The relay servers (and a login for them) from the server. Calls only connect through the relay (IP hiding), so
   * joining without it can never connect: wait for it (up to 10 s), and ask a second time if the first goes unanswered.
   */
  async loadIce() {
    for (let i = 0; i < 2; i++) {
      const ice = await Promise.race([req('ice:get'), new Promise((r) => setTimeout(() => r({}), 10000))]);
      if (ice.iceServers) {
        this.ice = ice.iceServers;
        this.relay = !!ice.relay;
        this.forceRelay = !!ice.forceRelay;
        return true;
      }
    }
    return false;
  },

  /**
   * A connection still "connecting" after 20 seconds: fetch fresh relay logins, give them to the connection and start
   * its connection checks again (only the side that started it, so the two do not talk over each other). After 3 tries
   * only that person is marked as not reachable; the rest of the call goes on.
   */
  async unstick(uid) {
    const p = this.peers.get(uid);
    if (!p || p.state === 'connected' || !this.channelId) return;
    p.stuckTries = (p.stuckTries || 0) + 1;
    this.report(uid, p, 'stuck');
    if (p.stuckTries > 3) { p.state = 'failed'; return this.updateStatus(); }
    await this.loadIce();
    if (this.peers.get(uid) !== p) return; // (replaced meanwhile)
    try { p.pc.setConfiguration({ ...p.pc.getConfiguration(), iceServers: this.ice }); } catch { /* keeps the old ones */ }
    if (p.initiator) p.pc.restartIce?.();
    clearTimeout(p.watch);
    p.watch = setTimeout(() => this.unstick(uid), 20000);
  },

  /**
   * The connection to the server came back (an update, or a network blip) while in a call. The call itself goes on
   * directly between people through the relay, so nothing is torn down: the server is told we are still here, working
   * connections are kept, and only broken ones start again (by the side with the smaller id, so the two sides don't
   * talk over each other; the other side does it when that person shows up again, see onVoiceState).
   */
  async resume(channelId) {
    await this.loadIce();
    const res = await req('voice:join', {
      channelId, muted: this.muted, deafened: this.deafened, sa: true, resume: true,
      video: !!this.videoTrack && this.videoKind === 'camera', screen: this.videoKind === 'screen', screenAudio: !!this.screenAudio,
    });
    if (res.error) { this.cleanup(); emit('rtc'); return toast(t(res.error), 'error'); }
    for (const uid of res.peers) {
      this.present.add(uid);
      this.mendPeer(uid);
    }
    this.updateStatus();
    emit('rtc');
    emit('video');
  },
  /** a connection to someone that is broken (or missing) starts again, if it is our side's turn to start it */
  mendPeer(uid) {
    const p = this.peers.get(uid);
    if (p && p.state !== 'failed' && p.pc.connectionState !== 'closed' && p.pc.connectionState !== 'failed') return;
    if (p) this.closePeer(uid);
    if (S.me.id < uid) this.createPeer(uid, true);
  },

  /** a connection that is stuck: what state it is in (numbers and states only, never addresses) for the server log */
  async report(uid, p, why) {
    try {
      let pair = null;
      (await p.pc.getStats()).forEach((s) => { if (s.type === 'candidate-pair' && s.nominated) pair = s.state; });
      req('rtc:report', {
        to: uid, why, tries: p.stuckTries || 0, initiator: !!p.initiator,
        conn: p.pc.connectionState, ice: p.pc.iceConnectionState, gather: p.pc.iceGatheringState, signaling: p.pc.signalingState,
        localRelay: p.diag?.localRelay || 0, localOther: p.diag?.localOther || 0, remote: p.diag?.remote || 0, pending: p.pending?.length || 0,
        relayServers: (this.ice || []).filter((x) => [].concat(x.urls).some((u) => /^turns?:/.test(u))).length, forceRelay: !!this.forceRelay,
        pair, video: !!p.video, app: window.accordNative ? 'pc-app' : window.accordMobile ? 'phone-app' : 'browser',
      });
    } catch { /* fine */ }
  },

  async leave(silent = false) {
    if (!this.channelId) return;
    const type = S.channels[this.channelId]?.type;
    req('voice:leave');
    this.cleanup();
    if (!silent) sfx(type === 'dm' || type === 'group' ? 'callEnd' : 'disconnect');
    if (!silent) setTimeout(() => import('./subs.js').then((m) => m.donateNag('call')), 1500); // (ReTidl needs donations)
  },

  cleanup() {
    for (const uid of [...this.peers.keys()]) this.closePeer(uid);
    this.setVideoTrack(null, null, false);
    this.stopMic();
    this.channelId = null;
    this.status = 'idle';
    this.present.clear();
    this.speaking.clear();
    emit('rtc');
    emit('speaking');
  },

  /** `keep`: the microphone in use stays until the new one is open (and stays if it can't be); `quiet`: no toast */
  async openMic(keep = false, quiet = false) {
    if (!keep) this.stopMic();
    if (!navigator.mediaDevices?.getUserMedia) {
      toast('Microphone unavailable: voice needs HTTPS or localhost.', 'error');
      return;
    }
    try {
      const fresh = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: prefs.inputId ? { ideal: prefs.inputId } : undefined,
          echoCancellation: prefs.echoCancellation,
          noiseSuppression: prefs.noiseSuppression,
          autoGainControl: prefs.autoGain,
        },
      });
      const old = this.mic;
      this.mic = fresh;
      if (old && old !== fresh) old.getTracks().forEach((x) => x.stop());
      this.applyMute();
      this.localAnalyser = makeAnalyser(this.mic);
      // in the phone app: if the phone cuts the microphone off (its sound setup changed, another app took it) and it
      // doesn't come back by itself, it is opened again (at most 3 times a minute)
      if (window.accordMobile) {
        const tr = this.mic.getAudioTracks()[0];
        const again = () => {
          if (!this.channelId || this.mic?.getAudioTracks()[0] !== tr) return;
          const now = Date.now();
          this.remics = (this.remics || []).filter((x) => now - x < 60e3);
          if (this.remics.length >= 3) return;
          this.remics.push(now);
          this.switchInput();
        };
        tr?.addEventListener('ended', () => setTimeout(again, 400));
        tr?.addEventListener('mute', () => setTimeout(() => { if (tr.muted) again(); }, 1500));
      }
    } catch (e) {
      console.warn('mic error', e);
      if (keep && this.micOk()) return; // (the one in use still works: it stays)
      if (keep) this.stopMic();
      if (!quiet && !window.accordMobile) toast('Could not access your microphone. You joined without it.', 'error');
      this.mic = null;
    }
  },

  /** is the microphone really giving sound (open, not ended, not cut off by the phone) */
  micOk() {
    const tr = this.mic?.getAudioTracks()[0];
    return !!tr && tr.readyState === 'live' && !tr.muted;
  },

  /** the microphone (as it is now) into every connection of the call */
  attachMic() {
    const track = this.mic?.getAudioTracks()[0] || null;
    for (const p of this.peers.values()) p.audioSender?.replaceTrack(track).catch?.(() => {});
    this.applyMute();
    emit('rtc');
  },

  /** in a call without a working microphone: open it again (the phone app, when it comes to the front, and every few seconds) */
  async ensureMic() {
    if (!this.channelId || this.joining || this.fixingMic || this.micOk()) return;
    this.fixingMic = true;
    try { await this.switchInput(); } finally { this.fixingMic = false; }
  },

  stopMic() {
    this.mic?.getTracks().forEach((t) => t.stop());
    this.mic = null;
    this.localAnalyser = null;
  },

  /** the microphone opened again (another input chosen, or the phone cut it off): the old one stays until the new one works */
  async switchInput() {
    if (!this.channelId) return;
    await this.openMic(true, true);
    this.attachMic();
  },

  applyMute() {
    this.mic?.getAudioTracks().forEach((t) => (t.enabled = !this.muted));
    for (const [uid, p] of this.peers) {
      const quiet = this.deafened || !!S.voice[uid]?.silenced; // (someone muted by staff is never played)
      if (p.audioEl) p.audioEl.muted = quiet;
      if (p.screenEl) p.screenEl.muted = quiet || !S.voice[uid]?.screen;
    }
  },

  toggleMute() {
    if (this.inOm) return this.omNoMute();
    if (this.inTalk) return this.talkNoMute();
    if (this.silenced && (prefs.muted || !prefs.deafened)) return this.silencedToast(); // (undeafening is fine; talking is not)
    if (prefs.deafened) {
      prefs.deafened = false;
      prefs.muted = false;
    } else prefs.muted = !prefs.muted;
    savePrefs();
    sfx(this.muted ? 'mute' : 'unmute');
    this.applyMute();
    this.sendState();
    emit('rtc');
  },

  toggleDeafen() {
    if (this.inOm) return this.omNoMute();
    if (this.inTalk) return this.talkNoMute();
    prefs.deafened = !prefs.deafened;
    savePrefs();
    sfx(prefs.deafened ? 'deafen' : 'undeafen');
    this.applyMute();
    this.sendState();
    emit('rtc');
  },

  sendState() {
    if (!this.channelId) return;
    req('voice:state', { muted: this.muted, deafened: this.deafened, video: this.videoKind === 'camera', screen: this.videoKind === 'screen', screenAudio: !!this.screenAudio })
      .then((r) => { if (r?.error && this.videoTrack) { this.setVideoTrack(null, null, false); toast(t(r.error, { days: S.me?.videoMinDays ?? 7 }), 'error'); } });
  },

  // which camera: on a phone the front ('user') or the back ('environment') one; on a PC the one picked in Settings
  // (or the one switched to with the switch button)
  facing: 'user',
  camId: null,
  camCount: 0,
  /** the server turned this account's video off (reported, or locked by a moderator): stop capturing and sending it */
  stopLockedVideo() {
    if (!this.videoTrack) return;
    this.setVideoTrack(null, null, false);
    this.videoLocked();
  },
  /** may this account turn on video at all? (the server decides too: server/index.js videoLock) */
  videoLocked() {
    const l = S.me?.videoLock;
    if (!l) return false;
    const msg = { staff: 'The ReTidl team turned off your camera and screen sharing.', reported: 'Your camera and screen sharing are turned off for a while because people in a call reported your video.', new: 'New accounts can turn on their camera or share their screen after {days} days.', email: 'Add an email address to your account to turn on your camera or share your screen.' }[l.reason];
    toast(t(msg, { days: S.me?.videoMinDays ?? 7 }), 'error');
    return true;
  },
  async setCamera(on) {
    if (!this.channelId) return;
    if (on && this.silenced) return this.silencedToast();
    if (!on) return this.setVideoTrack(null, null);
    if (this.videoLocked()) return;
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: this.cameraWanted() });
      const track = s.getVideoTracks()[0];
      // virtual cameras (OBS, ManyCam…) play any video as if it were a camera: not allowed in calls (only the founder may)
      if (VIRTUAL_CAM.test(track?.label || '') && !S.me?.founder) { s.getTracks().forEach((x) => x.stop()); return toast(t("Virtual cameras (like OBS) can't be used in calls. Pick a real camera in Settings → Voice & Video."), 'error'); }
      this.setVideoTrack(track, 'camera');
      navigator.mediaDevices.enumerateDevices().then((l) => { this.camCount = l.filter((d) => d.kind === 'videoinput').length; emit('rtc'); }).catch(() => {});
    } catch (e) {
      toast('Could not access your camera.', 'error');
    }
  },
  cameraWanted() {
    const size = { width: { ideal: 1280 }, height: { ideal: 720 } };
    if (isPhone()) return { facingMode: { ideal: this.facing }, ...size };
    const id = this.camId || prefs.videoId;
    return { deviceId: id ? { ideal: id } : undefined, ...size };
  },
  /** the switch-camera button: front ↔ back on a phone, the next camera on a PC */
  async flipCamera() {
    if (this.videoKind !== 'camera') return;
    const before = { facing: this.facing, camId: this.camId };
    if (isPhone()) this.facing = this.facing === 'user' ? 'environment' : 'user';
    else {
      const cams = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter((d) => d.kind === 'videoinput');
      if (cams.length < 2) return toast(t('There is only one camera.'));
      const now = this.videoTrack?.getSettings?.().deviceId;
      this.camId = cams[(cams.findIndex((d) => d.deviceId === now) + 1) % cams.length].deviceId;
    }
    // (the old camera is let go first: many phones can't have both cameras open at once)
    this.videoTrack?.stop();
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: this.cameraWanted() });
      this.setVideoTrack(s.getVideoTracks()[0], 'camera');
    } catch {
      Object.assign(this, before);
      toast(t("Couldn't switch the camera."), 'error');
      try { const s = await navigator.mediaDevices.getUserMedia({ video: this.cameraWanted() }); this.setVideoTrack(s.getVideoTracks()[0], 'camera'); } catch { this.setVideoTrack(null, null); }
    }
  },

  async setScreen(on) {
    if (!this.channelId) return;
    if (on && this.silenced) return this.silencedToast();
    if (!on) return this.setVideoTrack(null, null);
    if (this.videoLocked()) return;
    try {
      // Supporter tiers can share in 1080p at a higher quality (Tide Plus) and at 60 fps (Tide Pro); it is a choice
      // in Settings → Supporter, off unless picked. Everyone else shares exactly as before.
      const allowed = S.me?.sub?.perks?.screen || 'std';
      let q = prefs.screenQuality === 'hd60' && allowed === 'hd60' ? 'hd60' : (prefs.screenQuality === 'hd' || prefs.screenQuality === 'hd60') && allowed !== 'std' ? 'hd' : 'std';
      // a boosted server's voice channel shares at its level's quality for everyone (better of the two)
      const srvQ = S.servers[S.channels[this.channelId]?.serverId]?.boost?.perks?.screen || 'std';
      const rankQ = { std: 0, hd: 1, hd60: 2 };
      if (rankQ[srvQ] > rankQ[q]) q = srvQ;
      this.screenQuality = q;
      const s = await navigator.mediaDevices.getDisplayMedia({
        video: q === 'std' ? { frameRate: 30 } : { frameRate: q === 'hd60' ? 60 : 30, width: { ideal: 1920 }, height: { ideal: 1080 } },
        // The sound of the screen / app / tab. Echo cancellation uses ReTidl's own playback as the reference,
        // so the call itself is removed from the shared sound and nobody hears themselves back.
        audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false, restrictOwnAudio: true, suppressLocalAudioPlayback: false },
        systemAudio: 'include',
        windowAudio: 'system',
      });
      const track = s.getVideoTracks()[0];
      // (a game or a video moves; 'detail' held every pixel and sent big bursts, which is what got lost)
      track.contentHint = q === 'std' ? 'motion' : 'detail';
      track.addEventListener('ended', () => {
        if (this.videoTrack === track) this.setVideoTrack(null, null);
      });
      this.setVideoTrack(track, 'screen');
      this.setScreenAudio(s.getAudioTracks()[0] || null);
      sfx('streamStart');
    } catch (e) {
      if (e.name !== 'NotAllowedError') toast('Could not start screen share.', 'error');
    }
  },

  setVideoTrack(track, kind, send = true) {
    const old = this.videoTrack;
    if (this.videoKind === 'screen' && kind !== 'screen' && send) sfx('streamStop');
    this.videoTrack = track;
    this.videoKind = track ? kind : null;
    for (const p of this.peers.values()) p.videoSender?.replaceTrack(track).catch(() => {});
    this.tuneVideo();
    if (old && old !== track) old.stop();
    if (old !== track) this.setScreenAudio(null, false); // a new share brings its own sound
    if (send) this.sendState();
    emit('rtc');
    emit('video');
  },

  /**
   * A call is a mesh: everyone gets their own copy of your camera or screen, so your PC encodes it once per person.
   * With 5+ people a 1080p screen share meant 4-5 full encodes and 30+ Mbps of upload at once, which overloaded (or
   * crashed) the sharer's PC. There is now a total budget shared by everyone watching: the more people, the lighter
   * each copy (less data, then 720p / fewer frames). Run again whenever someone joins or leaves, and when a connection
   * starts losing packets (watchLoss: p.cut is how much of its share that connection gets right now).
   */
  tuneVideo() {
    const live = [...this.peers.values()].filter((p) => p.videoSender);
    const n = Math.max(1, live.length);
    const screen = this.videoTrack && this.videoKind === 'screen';
    const q = screen ? this.screenQuality || 'std' : 'camera';
    const phone = !!window.accordMobile || /Android|iPhone|iPad/i.test(navigator.userAgent); // (a phone's upload is the weakest: less, so the voice keeps flowing)
    const each = { hd60: 8e6, hd: 6e6, std: 1.8e6, camera: phone ? 0.8e6 : 1.5e6 }[q]; // (the most one copy may use)
    const total = { hd60: 14e6, hd: 12e6, std: 5e6, camera: phone ? 1.6e6 : 4e6 }[q]; // (all copies together)
    const bitrate = Math.round(Math.max(300e3, Math.min(each, total / n)));
    const scale = n >= 7 ? 2 : n >= 4 ? 1.5 : 1; // (1080p -> 720p -> 540p)
    const fps = n >= 6 ? 15 : n >= 3 && q === 'hd60' ? 30 : 0;
    for (const p of live) {
      try {
        const prm = p.videoSender.getParameters();
        if (!prm?.encodings?.length) continue; // (not connected yet: done again once it is)
        const e = prm.encodings[0];
        // (the voice goes first; set here, as a second change right after this one was refused)
        e.priority = 'low';
        e.networkPriority = 'low';
        if (this.videoTrack) {
          const cut = p.cut || 1;
          e.maxBitrate = Math.round(Math.max(150e3, bitrate * cut));
          e.scaleResolutionDownBy = scale * (cut < 0.5 ? 1.5 : 1);
          const slow = cut < 0.5 ? 15 : fps;
          if (slow) e.maxFramerate = slow; else delete e.maxFramerate;
        } else { delete e.maxBitrate; delete e.maxFramerate; e.scaleResolutionDownBy = 1; p.cut = 1; }
        p.videoSender.setParameters(prm).catch(() => {});
      } catch { /* not supported here: the usual quality */ }
    }
    for (const p of this.peers.values()) prioritize(p);
  },

  setScreenAudio(track, send = true) {
    const old = this.screenAudio;
    if (old === track) return;
    this.screenAudio = track;
    if (track) track.contentHint = 'music';
    for (const p of this.peers.values()) {
      p.screenSender?.replaceTrack(track).catch(() => {});
      boostAudio(p.screenSender);
    }
    old?.stop();
    if (send) this.sendState();
  },

  // ------------------------------------------------ peers
  createPeer(uid, initiator) {
    this.closePeer(uid);
    const pc = new RTCPeerConnection({ iceServers: this.ice, iceTransportPolicy: this.hidingIp ? 'relay' : 'all' });
    const p = { pc, pending: [], audio: null, video: null, audioEl: null, analyser: null, state: 'connecting', restarts: 0, initiator };
    this.peers.set(uid, p);
    p.watch = setTimeout(() => this.unstick(uid), 20000); // (still not connected by then: retried, see unstick)

    p.diag = { localRelay: 0, localOther: 0, remote: 0 }; // (counts only, for rtc:report)
    pc.onicecandidate = (e) => {
      if (!e.candidate) return;
      if (/ typ relay /.test(e.candidate.candidate)) p.diag.localRelay++; else p.diag.localOther++;
      this.signal(uid, { candidate: e.candidate });
    };
    pc.ontrack = (e) => {
      const stream = new MediaStream([e.track]);
      // the second audio transceiver is the sound of their screen share
      if (e.track.kind === 'audio' && pc.getTransceivers().filter((t) => t.receiver.track.kind === 'audio').indexOf(e.transceiver) === 1) {
        let el = p.screenEl;
        if (!el) {
          el = document.createElement('audio');
          el.setAttribute('playsinline', '');
          el.autoplay = true;
          audioHost().append(el);
        }
        el.srcObject = stream;
        el.muted = rtc.deafened || !!S.voice[uid]?.silenced || !S.voice[uid]?.screen;
        el.volume = Math.min(1, (prefs.streamVolumes?.[uid] ?? 100) / 100);
        if (prefs.outputId && el.setSinkId) el.setSinkId(prefs.outputId).catch(() => {});
        el.play().catch(() => this.needsUnlock = true);
        p.screenEl = el;
        return;
      }
      if (e.track.kind === 'audio') {
        p.audio = stream;
        let el = p.audioEl;
        if (!el) {
          el = document.createElement('audio');
          el.setAttribute('playsinline', '');
          el.autoplay = true;
          audioHost().append(el);
        }
        el.srcObject = stream;
        el.muted = rtc.deafened || !!S.voice[uid]?.silenced;
        el.volume = Math.min(1, (prefs.volumes[uid] ?? 100) / 100);
        if (prefs.outputId && el.setSinkId) el.setSinkId(prefs.outputId).catch(() => {});
        el.play().catch(() => this.needsUnlock = true);
        p.audioEl = el;
        p.analyser = makeAnalyser(stream);
      } else {
        p.video = stream;
        emit('video');
      }
    };
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      if (st === 'connected') {
        clearTimeout(p.watch);
        p.stuckTries = 0;
        p.state = 'connected';
        boostAudio(p.screenSender);
        this.tuneVideo(); // (one more person: everyone's copy of your video gets a share of the budget)
      }
      else if (st === 'failed') {
        console.warn('peer connection failed with', uid, this.relay ? '' : '(no TURN relay configured)');
        // retry once or twice with fresh ICE before declaring failure
        if (initiator && p.restarts < 2) {
          p.restarts++;
          p.state = 'connecting';
          pc.restartIce?.();
        } else p.state = 'failed';
      } else if (st === 'connecting' || st === 'new') p.state = 'connecting';
      this.updateStatus();
    };

    if (initiator) {
      const at = pc.addTransceiver('audio', { direction: 'sendrecv' });
      const vt = pc.addTransceiver('video', { direction: 'sendrecv' });
      p.audioSender = at.sender;
      p.videoSender = vt.sender;
      voiceBoost(at.sender, this.channelId);
      at.sender.replaceTrack(this.mic?.getAudioTracks()[0] || null);
      if (this.videoTrack) vt.sender.replaceTrack(this.videoTrack);
      // screen-share sound: only with apps that understand it (older ones would play it as the mic)
      if (S.voice[uid]?.sa) {
        const st = pc.addTransceiver('audio', { direction: 'sendrecv' });
        p.screenSender = st.sender;
        if (this.screenAudio) st.sender.replaceTrack(this.screenAudio);
      }
      pc.onnegotiationneeded = async () => {
        try {
          await pc.setLocalDescription(await pc.createOffer());
          this.signal(uid, { sdp: pc.localDescription });
        } catch (e) {
          console.error('offer failed', e);
        }
      };
    }
    return p;
  },

  closePeer(uid) {
    const p = this.peers.get(uid);
    if (!p) return;
    clearTimeout(p.watch);
    p.pc.close();
    for (const el of [p.audioEl, p.screenEl]) {
      if (!el) continue;
      el.srcObject = null;
      el.remove();
    }
    this.peers.delete(uid);
    this.speaking.delete(uid);
    this.tuneVideo(); // (one person fewer: the others may get a better copy again)
    this.updateStatus();
    emit('video');
  },

  // Overall connection health shown in the voice panel.
  updateStatus() {
    let st = this.channelId ? 'connected' : 'idle';
    for (const p of this.peers.values()) {
      if (p.state === 'failed') { st = 'failed'; break; }
      if (p.state === 'connecting') st = 'connecting';
    }
    if (st !== this.status) {
      this.status = st;
      emit('rtc');
      if (st === 'failed') toast(this.relay ? "Couldn't connect voice to someone. Their network may be blocking calls." : "Couldn't connect voice to someone. Their network may be blocking calls.", 'error');
    }
  },

  // iOS/Safari only start audio after a user gesture; retry playback on the next tap.
  unlockAudio() {
    for (const p of this.peers.values()) for (const el of [p.audioEl, p.screenEl]) if (el?.paused) el.play().catch(() => {});
    if (actx?.state === 'suspended') actx.resume();
    this.needsUnlock = false;
  },

  signal(to, data) {
    req('rtc:signal', { to, data: JSON.parse(JSON.stringify(data)) });
  },

  async onSignal({ from, data }) {
    if (!this.channelId) {
      if (data.sdp?.type === 'offer') req('rtc:report', { to: from, why: 'offer-while-not-in-call', app: window.accordNative ? 'pc-app' : window.accordMobile ? 'phone-app' : 'browser' });
      return;
    }
    let p = this.peers.get(from);
    try {
      if (data.sdp?.type === 'offer') {
        if (!p) p = this.createPeer(from, false);
        const pc = p.pc;
        await pc.setRemoteDescription(data.sdp);
        if (!p.audioSender) {
          let audios = 0;
          for (const t of pc.getTransceivers()) {
            const kind = t.receiver.track.kind;
            t.direction = 'sendrecv';
            if (kind === 'audio' && audios++ === 0) {
              p.audioSender = t.sender;
              await t.sender.replaceTrack(this.mic?.getAudioTracks()[0] || null);
              voiceBoost(t.sender, this.channelId);
            } else if (kind === 'audio') {
              p.screenSender = t.sender;
              await t.sender.replaceTrack(this.screenAudio || null);
            } else if (kind === 'video') {
              p.videoSender = t.sender;
              await t.sender.replaceTrack(this.videoTrack || null);
            }
          }
        }
        await pc.setLocalDescription(await pc.createAnswer());
        this.signal(from, { sdp: pc.localDescription });
        await this.flush(p);
      } else if (data.sdp?.type === 'answer') {
        if (!p) return;
        await p.pc.setRemoteDescription(data.sdp);
        await this.flush(p);
      } else if (data.candidate) {
        if (p?.diag) p.diag.remote++;
        if (!p || !p.pc.remoteDescription) {
          if (p) p.pending.push(data.candidate);
          return;
        }
        await p.pc.addIceCandidate(data.candidate);
      }
    } catch (e) {
      console.error('signal error', e);
    }
  },

  async flush(p) {
    const list = p.pending.splice(0);
    for (const c of list) await p.pc.addIceCandidate(c).catch(() => {});
  },

  // someone's voice state changed
  onVoiceState({ userId, channelId, state }) {
    if (!this.channelId || userId === S.me.id) return;
    const p = this.peers.get(userId); // (muted by staff, or not any more: play them or not)
    if (p) for (const el of [p.audioEl, p.screenEl]) if (el) el.muted = rtc.deafened || !!state?.silenced || (el === p.screenEl && !state?.screen);
    const inMine = state && state.channelId === this.channelId;
    // they went live: if no picture from them has arrived 15 seconds later, report it (see report)
    if (inMine && state.screen && p && !p.liveCheck) {
      p.liveCheck = setTimeout(() => {
        p.liveCheck = null;
        const tr = p.video?.getVideoTracks?.()[0];
        if (this.peers.get(userId) === p && S.voice[userId]?.screen && (!tr || tr.muted)) this.report(userId, p, tr ? 'nopicture' : 'novideotrack');
      }, 15000);
    }
    const wasHere = this.peers.has(userId) || this.present.has(userId);
    if (!inMine && wasHere) {
      this.closePeer(userId);
      this.present.delete(userId);
      sfx('userLeave');
    } else if (inMine && !wasHere) {
      this.present.add(userId);
      sfx('userJoin'); // they will send us an offer
    } else if (inMine && p) this.mendPeer(userId); // (back after their connection to the server came back)
  },

  setVolume(uid, vol) {
    prefs.volumes[uid] = vol;
    savePrefs();
    const p = this.peers.get(uid);
    if (p?.audioEl) p.audioEl.volume = Math.min(1, vol / 100);
  },

  setStreamVolume(uid, vol) {
    (prefs.streamVolumes ||= {})[uid] = vol;
    savePrefs();
    const p = this.peers.get(uid);
    if (p?.screenEl) p.screenEl.volume = Math.min(1, vol / 100);
  },

  setOutput(id) {
    for (const p of this.peers.values()) for (const el of [p.audioEl, p.screenEl]) if (el?.setSinkId) el.setSinkId(id).catch(() => {});
  },

  streamFor(uid) {
    if (uid === S.me.id) return this.videoTrack ? new MediaStream([this.videoTrack]) : null;
    return this.peers.get(uid)?.video || null;
  },
};

// Your voice goes first: when your upload is busy (camera, screen share, a weak phone connection), the voice is sent
// ahead of the picture, and marked as urgent for the network. Calls lagged because a busy upload made the voice
// arrive unevenly, and the other side's app then waits longer before playing it (the call reports showed audio
// waiting 0.2-0.6 s). (Once per connection, when it is up; also screen-share sound.)
function prioritize(p) {
  if (p.prioritized) return;
  const set = (sender, level) => {
    const prm = sender?.getParameters?.();
    if (!prm?.encodings?.length) return false;
    for (const e of prm.encodings) { e.priority = level; e.networkPriority = level; }
    sender.setParameters(prm).catch(() => {});
    return true;
  };
  try {
    if (set(p.audioSender, 'high')) p.prioritized = true;
    set(p.screenSender, 'high');
    set(p.videoSender, 'low');
  } catch { /* not supported here */ }
}

// A boosted server's voice channels sound better: the voice is sent at its level's bitrate (64 / 96 / 128 kbps)
function voiceBoost(sender, channelId) {
  const kbps = S.servers[S.channels[channelId]?.serverId]?.boost?.perks?.voiceKbps;
  if (!kbps || !sender) return;
  try {
    const prm = sender.getParameters();
    if (!prm?.encodings?.length) prm.encodings = [{}];
    prm.encodings[0].maxBitrate = kbps * 1000;
    sender.setParameters(prm).catch(() => {});
  } catch { /* not supported here */ }
}

// Shared sound is usually music or a game: give it more bitrate than a voice (Opus defaults to ~32 kbps).
function boostAudio(sender) {
  try {
    const prm = sender?.getParameters();
    if (!prm?.encodings?.length || prm.encodings[0].maxBitrate === 128000) return;
    prm.encodings[0].maxBitrate = 128000;
    sender.setParameters(prm).catch(() => {});
  } catch {}
}

// a message about the call that has to be seen: in the phone app (where this page is hidden) it shows natively
function tell(text, kind) {
  if (window.accordMobile?.shell === 'native' && window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'notice', text }));
  else toast(text, kind);
}

// ------------------------------------------------ speaking detection

let actx;
function makeAnalyser(stream) {
  try {
    actx ||= new AudioContext();
    if (actx.state === 'suspended') actx.resume();
    const src = actx.createMediaStreamSource(stream);
    const an = actx.createAnalyser();
    an.fftSize = 512;
    src.connect(an);
    return { an, buf: new Uint8Array(an.fftSize) };
  } catch {
    return null;
  }
}
function level(a) {
  if (!a) return 0;
  a.an.getByteTimeDomainData(a.buf);
  let sum = 0;
  for (const v of a.buf) sum += (v - 128) * (v - 128);
  return Math.sqrt(sum / a.buf.length);
}
export const micLevel = () => level(rtc.localAnalyser);

setInterval(() => {
  if (!rtc.channelId) return;
  let changed = false;
  const set = (uid, v) => {
    const hold = rtc.speaking.get(uid);
    const now = Date.now();
    if (v) {
      if (!hold) changed = true;
      rtc.speaking.set(uid, now);
    } else if (hold && now - hold > 250) {
      rtc.speaking.delete(uid);
      changed = true;
    }
  };
  const th = Math.max(2, prefs.inputSensitivity / 2);
  const mine = !rtc.muted && level(rtc.localAnalyser) > th;
  set(S.me.id, mine);
  if (rtc.inTalk && !rtc.silenced) {
    const now = Date.now();
    if (mine) {
      rtc.heardAt = now;
      rtc.talkWarned = false;
      if (now - (rtc.soundSent || 0) > 4000) { rtc.soundSent = now; socket.emit('voice:sound'); }
    } else if (!rtc.talkWarned && now - (rtc.heardAt || now) > 40000) {
      rtc.talkWarned = true;
      sfx('mute');
      tell(t("Say something: in a talk-only channel a silent mic is taken out after a minute."), 'error');
    }
  }
  for (const [uid, p] of rtc.peers) set(uid, !rtc.deafened && !S.voice[uid]?.muted && level(p.analyser) > 3);
  if (changed) emit('speaking');
}, 80);

// ---- call quality, reported once a minute while in a call (numbers only: never addresses or who it is with), to
// find where call lag comes from: the delay to each person (round trip), how the relay is reached (udp is best;
// tcp / tls add delay), how much audio waits in the buffer before it plays, audio lost, and how often the app itself
// froze (long tasks) during that minute.
let longMs = 0, longN = 0;
try {
  new PerformanceObserver((l) => { for (const e of l.getEntries()) { longN++; longMs += e.duration; } }).observe({ type: 'longtask', buffered: false });
} catch { /* not in this browser */ }
const prevIn = new Map(); // uid -> last inbound audio counters (to report this minute only)
setInterval(async () => {
  if (!rtc.channelId || document.hidden && !window.accordNative) { longMs = longN = 0; return; }
  const peers = [];
  for (const [uid, p] of rtc.peers) {
    if (p.pc.connectionState !== 'connected') continue;
    try {
      const st = await p.pc.getStats();
      let pair = null, local = null, audio = null;
      st.forEach((s) => { if (s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded') pair = s; });
      if (pair) local = st.get(pair.localCandidateId);
      st.forEach((s) => { if (s.type === 'inbound-rtp' && s.kind === 'audio') audio = s; });
      const q = { rtt: pair?.currentRoundTripTime != null ? Math.round(pair.currentRoundTripTime * 1000) : null, via: local ? (local.candidateType === 'relay' ? 'relay-' + (local.relayProtocol || '?') : local.candidateType) : '?' };
      if (audio) {
        const was = prevIn.get(uid) || {};
        const d = (k) => (audio[k] || 0) - (was[k] || 0);
        if (d('jitterBufferEmittedCount') > 0) q.buffer = Math.round((d('jitterBufferDelay') / d('jitterBufferEmittedCount')) * 1000);
        const got = d('packetsReceived'), lost = d('packetsLost');
        if (got + lost > 0) q.loss = Math.round((Math.max(0, lost) / (got + lost)) * 1000) / 10;
        if (d('totalSamplesReceived') > 0) q.concealed = Math.round((d('concealedSamples') / d('totalSamplesReceived')) * 1000) / 10;
        q.jitter = audio.jitter != null ? Math.round(audio.jitter * 1000) : null;
        prevIn.set(uid, { jitterBufferDelay: audio.jitterBufferDelay, jitterBufferEmittedCount: audio.jitterBufferEmittedCount, packetsReceived: audio.packetsReceived, packetsLost: audio.packetsLost, totalSamplesReceived: audio.totalSamplesReceived, concealedSamples: audio.concealedSamples });
      }
      peers.push(q);
    } catch { /* fine */ }
  }
  const frozen = { n: longN, ms: Math.round(longMs) };
  longMs = longN = 0;
  if (!peers.length) return;
  req('rtc:quality', { peers: peers.slice(0, 25), frozen, people: rtc.peers.size + 1, video: [...rtc.peers.values()].filter((p) => p.video).length, app: window.accordNative ? 'pc-app' : window.accordMobile ? 'phone-app' : 'browser' });
}, 60000);

// Every 2 s while you send a camera or screen: what the other side says it lost. Past 5% that connection sends less at
// once; after 10 s under 2% it slowly gets its quality back. The browser's own guess follows too slowly through the
// relay, so a busy connection went on losing voice and picture together.
setInterval(async () => {
  if (!rtc.videoTrack) return;
  let changed = false;
  for (const p of rtc.peers.values()) {
    if (p.pc.connectionState !== 'connected' || !p.videoSender) continue;
    try {
      let loss = 0;
      for (const sender of [p.videoSender, p.audioSender]) {
        (await sender.getStats()).forEach((s) => { if (s.type === 'remote-inbound-rtp') loss = Math.max(loss, s.fractionLost || 0); });
      }
      const was = p.cut || 1;
      if (loss > 0.05) { p.cut = Math.max(0.2, was * 0.7); p.calm = 0; }
      else if (loss < 0.02 && was < 1 && (p.calm = (p.calm || 0) + 1) >= 5) { p.cut = Math.min(1, was * 1.2); p.calm = 0; }
      if (p.cut !== was) changed = true;
    } catch { /* fine */ }
  }
  if (changed) rtc.tuneVideo();
}, 2000);

// every 15 s: a connection to someone who (by the server's list) is no longer in this call is closed, instead of
// waiting forever for someone who left (they get a fresh one if they come back)
setInterval(() => {
  if (!rtc.channelId) return;
  for (const uid of [...rtc.peers.keys()]) {
    const v = S.voice[uid];
    if (!v || v.channelId !== rtc.channelId) { rtc.closePeer(uid); rtc.present.delete(uid); }
  }
}, 15000);

setInterval(() => {
  if (!rtc.channelId) return;
  const now = rtc.inTalk;
  if (now === rtc.wasTalk) return;
  rtc.wasTalk = now;
  rtc.heardAt = Date.now();
  rtc.talkWarned = false;
  rtc.applyMute();
  rtc.sendState();
  emit('rtc');
  if (now) toast(t("This channel is now talk-only: you stay unmuted. If your mic picks up nothing for a minute, you're taken out."));
}, 1000);

for (const ev of ['pointerdown', 'touchend', 'keydown']) document.addEventListener(ev, () => rtc.channelId && rtc.unlockAudio(), { passive: true });

export function bindRtcSocket() {
  socket.on('rtc:signal', (d) => rtc.onSignal(d));
  // why the server took us out: only joining somewhere else says "another device" (a call that ended because the
  // other person left says nothing; an older server sends no reason, so nothing is said then either)
  socket.on('voice:kicked', (d) => {
    rtc.cleanup();
    if (d?.why === 'device') toast('You joined voice from another device.');
    else if (d?.why === 'silent') tell(t('You were taken out of the talk-only channel: your mic picked up nothing for a minute.'), 'error');
    else if (d?.why === 'perm') toast('You can no longer be in that voice channel.');
  });
}
