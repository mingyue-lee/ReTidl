// Lives (TikTok style), the app side: going live, the live screen (watching, hosting, being a guest), chat, hearts,
// wave gifts with their animations, songs, join requests, the Lives section in Clips and lives popping up in the feed.
// The video goes through Cloudflare's SFU; every step of it is asked of our server (server/lives.js), which holds the
// keys and checks who may send what.
import { S, nameHTML, staffCan } from './state.js';
import { req } from './net.js';
import { $, $$, h, esc, avatar, toast, copy } from './util.js';
import { icon } from './icons.js';
import { modal, confirmModal, registerLayer } from './ui.js';
import { t } from './i18n.js';
import { emo } from './markdown.js';
import { songPicker, songPlayer, PREVIEW_SEC } from './stories.js';
import { giftPlan, art } from './giftfx.js';

// (iPhone: no Dalga spending in the app, Apple rule 3.1.1)
const NO_SPEND = window.accordMobile?.platform === 'ios';
const ICE = [{ urls: 'stun:stun.cloudflare.com:3478' }];
const liveUrl = (id) => `${location.origin}/live/${id}`;
let cur = null; // the live open on screen: { id, el, data, links, ... }
let liveCount = 0;
const countFns = new Set();

// ---------------------------------------------------------------- the SFU link (one RTCPeerConnection)
class Link {
  constructor(liveId) {
    this.liveId = liveId;
    this.pc = new RTCPeerConnection({ iceServers: ICE, bundlePolicy: 'max-bundle' });
    this.queue = Promise.resolve();
    this.byMid = new Map(); // mid -> { uid, kind }
    this.streams = new Map(); // uid -> MediaStream
    this.onStream = () => {};
    this.pc.ontrack = () => setTimeout(() => this.collect(), 0);
  }
  run(fn) { const p = this.queue.then(fn, fn); this.queue = p.catch(() => {}); return p; }
  async sfu(op, d = {}) {
    const r = await req('live:sfu', { liveId: this.liveId, op, sessionId: this.sid, ...d });
    if (r?.error) throw new Error(r.error);
    return r;
  }
  async open() { if (!this.sid) this.sid = (await this.sfu('new')).sessionId; }
  /** send my camera and mic */
  push(stream) {
    return this.run(async () => {
      await this.open();
      const tx = stream.getTracks().map((tr) => this.pc.addTransceiver(tr, { direction: 'sendonly' }));
      await this.pc.setLocalDescription(await this.pc.createOffer());
      const r = await this.sfu('push', { sdp: this.pc.localDescription.sdp, tracks: tx.map((x) => ({ mid: x.mid, trackName: x.sender.track.kind === 'audio' ? 'a' : 'v' })) });
      await this.pc.setRemoteDescription({ type: 'answer', sdp: r.sdp });
      for (const x of tx) if (x.sender.track.kind === 'video') { try { const p = x.sender.getParameters(); p.encodings = p.encodings?.length ? p.encodings : [{}]; p.encodings[0].maxBitrate = 1_500_000; await x.sender.setParameters(p); } catch { /* fine */ } }
    });
  }
  /** receive someone's camera and mic */
  pull(uid) {
    return this.run(async () => {
      if (this.streams.has(uid) && [...this.byMid.values()].some((x) => x.uid === uid)) return;
      await this.open();
      const r = await this.sfu('pull', { from: uid });
      for (const tr of r.tracks || []) this.byMid.set(tr.mid, { uid, kind: tr.trackName });
      if (r.sdp) {
        await this.pc.setRemoteDescription({ type: 'offer', sdp: r.sdp });
        await this.pc.setLocalDescription(await this.pc.createAnswer());
        await this.sfu('answer', { sdp: this.pc.localDescription.sdp });
      }
      this.collect();
    });
  }
  /** someone stopped sending (a guest left) */
  drop(uid) {
    return this.run(async () => {
      const mids = [...this.byMid].filter(([, x]) => x.uid === uid).map(([m]) => m);
      for (const m of mids) this.byMid.delete(m);
      this.streams.delete(uid);
      if (mids.length) await this.sfu('close', { mids }).catch(() => {});
    });
  }
  collect() {
    for (const x of this.pc.getTransceivers()) {
      const who = x.mid != null && this.byMid.get(x.mid);
      const tr = x.receiver?.track;
      if (!who || !tr) continue;
      let s = this.streams.get(who.uid);
      if (!s) { s = new MediaStream(); this.streams.set(who.uid, s); }
      if (!s.getTracks().includes(tr)) { for (const o of s.getTracks()) if (o.kind === tr.kind) s.removeTrack(o); s.addTrack(tr); this.onStream(who.uid, s); }
    }
  }
  close() { try { this.pc.close(); } catch { /* fine */ } }
}

// ---------------------------------------------------------------- without the SFU: straight to each viewer
// (server/lives.js P2P_MAX): whoever sends (the host, a guest) gets a connection per viewer; a viewer asks each sender
// with "hello", the sender offers its camera, the viewer answers. Through our TURN relay, so no one sees anyone's IP.
// It has the same face as Link: push (my camera), pull (someone's), drop, close.
class P2P {
  constructor(liveId) {
    this.liveId = liveId;
    this.out = new Map(); // viewer uid -> RTCPeerConnection (I send to them)
    this.in = new Map();  // sender uid -> RTCPeerConnection (I watch them)
    this.stream = null;
    this.onStream = () => {};
    this.ready = (async () => { const { rtc } = await import('./rtc.js'); await rtc.loadIce(); this.ice = { iceServers: rtc.ice, iceTransportPolicy: rtc.hidingIp ? 'relay' : 'all' }; })();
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
    // (no answer within 8 s: ask again)
    setTimeout(() => { if (this.in.get(uid) === null) { this.in.delete(uid); this.pull(uid); } }, 8000);
  }
  drop(uid) { this.in.get(uid)?.close(); this.in.delete(uid); }
  async onSignal(from, d) {
    await this.ready;
    if (d.t === 'hello' && this.stream) {
      this.out.get(from)?.close();
      const pc = new RTCPeerConnection(this.ice);
      this.out.set(from, pc);
      for (const tr of this.stream.getTracks()) pc.addTrack(tr, this.stream);
      pc.onicecandidate = (e) => e.candidate && this.send(from, { t: 'ice', to: 'in', c: e.candidate });
      pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState) && this.out.get(from) === pc) this.out.delete(from); };
      await pc.setLocalDescription(await pc.createOffer());
      this.send(from, { t: 'offer', sdp: pc.localDescription.sdp });
    } else if (d.t === 'offer') {
      this.in.get(from)?.close();
      const pc = new RTCPeerConnection(this.ice);
      this.in.set(from, pc);
      pc.ontrack = (e) => this.onStream(from, e.streams[0] || new MediaStream([e.track]));
      pc.onicecandidate = (e) => e.candidate && this.send(from, { t: 'ice', to: 'out', c: e.candidate });
      await pc.setRemoteDescription({ type: 'offer', sdp: d.sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      this.send(from, { t: 'answer', sdp: pc.localDescription.sdp });
    } else if (d.t === 'answer') {
      await this.out.get(from)?.setRemoteDescription({ type: 'answer', sdp: d.sdp }).catch(() => {});
    } else if (d.t === 'ice') {
      const pc = d.to === 'in' ? this.in.get(from) : this.out.get(from);
      await pc?.addIceCandidate(d.c).catch(() => {});
    }
  }
  close() { for (const pc of [...this.out.values(), ...this.in.values()]) pc?.close(); this.out.clear(); this.in.clear(); }
}

// (inside the phone app: the phone's own camera / microphone permission is asked first, by the app)
const askNative = () => new Promise((res) => {
  if (window.accordMobile?.shell !== 'native' || !window.ReactNativeWebView) return res(true);
  const on = (e) => { if (e.detail?.type === 'mediaPerm') { window.removeEventListener('accord:mobile', on); res(!!e.detail.ok); } };
  window.addEventListener('accord:mobile', on);
  window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'askMedia' }));
  setTimeout(() => { window.removeEventListener('accord:mobile', on); res(true); }, 60000);
});
async function camera() {
  if (!(await askNative())) return null;
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 1280 }, frameRate: { ideal: 30, max: 30 } },
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch {
    toast(t('Could not open your camera and microphone. Allow them for ReTidl and try again.'), 'error');
    return null;
  }
}

// ---------------------------------------------------------------- going live
export async function openGoLive() {
  if (cur) return toast(t('Close the live you are in first.'), 'error');
  const can = await req('live:can');
  if (can.error) return toast(t(can.error), 'error');
  if (!can.ok) {
    const why = {
      soon: t('Lives are coming with the Christmas Update.'),
      setup: t('Lives are not set up yet.'),
      age: t('You must be 13 or older to go live.'),
      locked: t("You can't share video right now."),
      followers: t('You need {n} followers to go live. You have {m}.', { n: can.need, m: can.followers }),
    }[can.reason] || t('You cannot go live right now.');
    return modal({ title: t('Go LIVE'), body: `<div class="lv-cant">${icon('video', 40)}<p>${esc(why)}</p></div>`, submit: t('Okay'), cancel: false, onSubmit: () => {} });
  }
  const stream = await camera();
  if (!stream) return;
  let started = false;
  modal({
    title: t('Go LIVE'), cls: 'lv-start-modal', submit: t('Go LIVE'),
    body: `<div class="lv-preview"><video autoplay muted playsinline></video><span class="lv-badge">${t('LIVE')}</span></div>
      <label class="field-label">${t('Title')}</label><input class="input" name="title" maxlength="80" placeholder="${esc(t('What are you up to?'))}">
      ${can.giftsAllowed && !S.me?.noWave ? `<label class="toggle-row"><div><div class="tr-label">${icon('wave', 16)} ${t('Take gifts')}</div><div class="tr-desc">${t("I'm 13 or over. Viewers can send me wave gifts with Dalga (ReTidl keeps 20%).")}</div></div><input type="checkbox" name="adult"><span class="switch"></span></label>` : ''}
      <p class="field-hint">${t('Your friends get a notification. Keep it friendly: lives that break the rules are ended and can lose you live access.')}</p>`,
    onOpen: (f) => { const v = $('video', f); v.srcObject = stream; v.play().catch(() => {}); f.title.focus(); },
    onClose: () => { if (!started) stream.getTracks().forEach((x) => x.stop()); },
    onSubmit: async (f) => {
      const r = await req('live:start', { title: f.title.value, adult: !!f.adult?.checked });
      if (r.error) return { error: t(r.error, { n: can.need }) };
      started = true;
      setTimeout(() => openLive(r.live.id, { data: r.live, stream }), 0);
    },
  });
}

// ---------------------------------------------------------------- the live screen
/** open a live (watching, or hosting with `stream`) */
export async function openLive(id, { data = null, stream = null } = {}) {
  if (cur?.id === id) return;
  if (cur) await closeLive();
  if (!data) {
    const r = await req('live:join', { id });
    if (r.error) return toast(t(r.error), 'error');
    data = r.live;
  }
  const el = h(`<div class="lv-screen" data-live="${esc(id)}" tabindex="-1">
    <div class="lv-stage"><div class="lv-main"></div><div class="lv-guests"></div></div>
    <div class="lv-waves" aria-hidden="true"></div>
    <div class="lv-hearts" aria-hidden="true"></div>
    <div class="lv-top">
      <div class="lv-host"></div>
      <span class="lv-badge">${t('LIVE')}</span>
      <span class="lv-viewers">${icon('eye', 14)} <b data-viewers>0</b></span>
      <span class="grow"></span>
      <button class="lv-btn" data-lv="share" aria-label="${t('Share')}">${icon('forward', 20)}</button>
      <button class="lv-btn" data-lv="more" aria-label="${t('More')}">${icon('more', 20)}</button>
      <button class="lv-btn" data-lv="close" aria-label="${t('Close')}">${icon('close', 22)}</button>
    </div>
    <div class="lv-song" hidden></div>
    <div class="lv-side"></div>
    <div class="lv-bottom">
      <div class="lv-chat"></div>
      <form class="lv-form"><input class="lv-input" maxlength="200" placeholder="${esc(t('Say something…'))}" autocomplete="off"></form>
      <div class="lv-acts"></div>
    </div>
  </div>`);
  document.body.append(el);
  document.body.classList.add('live-open');
  const c = { id, el, data, stream, link: null, pushLink: null, guestStream: null, song: songPlayer(), likeBuf: 0, likeTimer: 0, unlayer: null, alive: true };
  cur = c;
  c.unlayer = registerLayer({ close: () => closeLive() });
  // a second live screen on a phone: the video takes the whole screen
  drawAll(c);
  bindLive(c);
  el.focus();
  // the video
  c.link = data.mode === 'p2p' ? new P2P(id) : new Link(id);
  c.link.onStream = (uid, s) => showStream(c, uid, s);
  if (stream && data.isHost) {
    showStream(c, S.me.id, stream, true);
    c.pushLink = c.link; // (the host only sends; it has nothing to receive but its guests)
    try { await c.pushLink.push(stream); } catch (e) { toast(t(e.message || 'The live video could not connect. Try again in a moment.'), 'error'); }
  }
  for (const uid of data.pubs) if (uid !== S.me.id) c.link.pull(uid).catch(() => {});
  playSong(c, data.song);
}

export async function closeLive({ ended = false } = {}) {
  const c = cur;
  if (!c) return;
  if (c.data.isHost && !ended) {
    if (!(await confirmModal({ title: t('End the live?'), body: t('Everyone watching is taken out.'), submit: t('End LIVE'), danger: true }))) return;
    const r = await req('live:end', { id: c.id });
    if (!r.error) toast(t('Live ended: {m} min, {p} viewers at most, {l} hearts.', { m: r.minutes, p: r.peak, l: r.likes }) + (r.earned ? ' ' + t('You earned {n} Dalga.', { n: r.earned }) : ''));
  } else if (!ended) req('live:leave', { id: c.id });
  cur = null;
  c.alive = false;
  c.unlayer?.();
  c.song.stop();
  document.body.classList.remove('live-open');
  clearTimeout(c.songTimer);
  for (const m of c.el.querySelectorAll('video, audio')) { try { m.pause(); m.srcObject = null; } catch { /* fine */ } }
  // (shown by the phone app as one of its screens: that screen closes too)
  if (window.accordMobile?.shell === 'native') window.ReactNativeWebView?.postMessage(JSON.stringify({ type: 'close' }));
  clearTimeout(c.likeTimer);
  for (const s of [c.stream, c.guestStream]) s?.getTracks().forEach((x) => x.stop());
  c.link?.close();
  if (c.pushLink && c.pushLink !== c.link) c.pushLink.close();
  c.el.remove();
}

function showStream(c, uid, s, mine = false) {
  const isHost = uid === c.data.host.id;
  const box = isHost ? $('.lv-main', c.el) : $('.lv-guests', c.el);
  let v = $(`video[data-uid="${CSS.escape(uid)}"]`, c.el);
  if (!v) {
    const wrap = h(`<div class="lv-vid ${isHost ? '' : 'lv-guest'}" data-vid="${esc(uid)}"><video autoplay playsinline data-uid="${esc(uid)}"></video>${isHost ? '' : `<span class="lv-gname"></span>${(c.data.isHost || staffCan('mute')) && uid !== S.me.id ? `<button class="lv-gkick" data-lv="kick" data-uid="${esc(uid)}" title="${esc(t('Remove from the live'))}" aria-label="${esc(t('Remove from the live'))}">${icon('close', 14)}</button>` : ''}`}</div>`);
    box.append(wrap);
    v = $('video', wrap);
    const g = c.data.guests.find((x) => x.id === uid);
    if (g) $('.lv-gname', wrap).innerHTML = nameHTML(g);
  }
  if (mine) { v.muted = true; v.classList.add('mirror'); }
  if (v.srcObject !== s) v.srcObject = s;
  v.play().catch(() => { v.muted = true; v.play().catch(() => {}); c.el.classList.add('needs-tap'); });
  drawGuests(c);
}
function removeStream(c, uid) {
  $(`[data-vid="${CSS.escape(uid)}"]`, c.el)?.remove();
}

// ---------------------------------------------------------------- drawing
function drawAll(c) {
  const d = c.data;
  $('.lv-host', c.el).innerHTML = `<button type="button" class="lv-hostbtn" data-lv="profile" data-user="${esc(d.host.id)}">${avatar(d.host, 36, { frame: false })}<span><b data-nt>${nameHTML(d.host)}</b>${d.title ? `<small data-nt>${emo(esc(d.title))}</small>` : ''}</span></button>`;
  $('[data-viewers]', c.el).textContent = d.viewers;
  $('.lv-chat', c.el).innerHTML = '';
  for (const m of d.chat) addChat(c, m, false);
  drawActs(c);
  drawSide(c);
  drawGuests(c);
}
function drawActs(c) {
  const d = c.data;
  $('.lv-acts', c.el).innerHTML = `
    ${d.isHost ? '' : `<button class="lv-act" data-lv="like" aria-label="${t('Like')}">${icon('heart', 24)}</button>`}
    ${!d.isHost && d.gifts && !NO_SPEND && !S.me?.noWave ? `<button class="lv-act lv-gift-btn" data-lv="gift" aria-label="${t('Gift')}">${icon('gift', 24)}</button>` : ''}
    ${d.isHost ? `<button class="lv-act lv-req-btn" data-lv="requests" aria-label="${t('Join requests')}">${icon('personAdd', 22)}<span class="badge" ${d.requests?.length ? '' : 'hidden'}>${d.requests?.length || ''}</span></button>
      <button class="lv-act lv-end" data-lv="end">${t('End')}</button>`
      : d.isGuest || c.guestStream ? `<button class="lv-act lv-end" data-lv="guest-leave">${t('Leave')}</button>`
      : `<button class="lv-act" data-lv="request" aria-label="${t('Ask to join')}" data-tip="${esc(d.requested ? t('Cancel your request') : t('Ask to join with your camera'))}">${icon(d.requested ? 'hourglass' : 'video', 22)}</button>`}`;
}
function drawSide(c) {
  const d = c.data;
  $('.lv-side', c.el).innerHTML = `<div class="lv-likes">${icon('heart', 16)} <b>${fmt(d.likes)}</b></div>${d.isHost && d.gifts ? `<div class="lv-earned">${icon('wave', 16)} <b>${d.earned || 0}</b></div>` : ''}`;
}
function drawGuests(c) {
  const n = $$('.lv-guest', c.el).length;
  c.el.classList.toggle('has-guests', n > 0);
}
const fmt = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'K' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(n || 0));

function addChat(c, m, live = true) {
  const box = $('.lv-chat', c.el);
  const near = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
  const g = m.gift && c.data.giftList.find((x) => x.k === m.gift);
  const row = h(`<div class="lv-msg ${g ? 'lv-msg-gift' : ''}">${avatar(m.user, 24, { frame: false })}<span><b data-nt>${nameHTML(m.user)}</b> ${g ? `${esc(t('sent {g}', { g: t(g.name) }))} <img class="lv-msg-art" src="${art(g.k)}" alt="">` : m.kind === 'join' ? `<i class="lv-msg-kind">${esc(t('joined the LIVE'))}</i>` : m.kind === 'like' ? `<i class="lv-msg-kind">${esc(t('liked the LIVE'))} <span style="color:#ff4d6d">♥</span></i>` : `<span data-nt>${emo(esc(m.text || ''))}</span>`}</span></div>`);
  box.append(row);
  while (box.children.length > 120) box.firstElementChild.remove();
  if (near || !live) box.scrollTop = box.scrollHeight;
}

// a gift: its own show (public/js/giftfx.js: petals, balloons, a dolphin jumping, a rocket, a dragon, stars...), the
// waves for the wave gifts, and who sent it
function giftWave(c, from, g) {
  const layer = $('.lv-waves', c.el);
  const W = layer.clientWidth || innerWidth, H = layer.clientHeight || innerHeight;
  const plan = giftPlan(g, W, H);
  const hue = g.c || '#2aa7e8';
  const box = h(`<div class="lv-fx" style="--wc:${hue}"></div>`);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fade = (el, o, d = plan.dur) => el.animate([{ opacity: 0 }, { opacity: o, offset: 0.12 }, { opacity: o, offset: 0.85 }, { opacity: 0 }], { duration: d, fill: 'both' });
  if (plan.dark) fade(box.appendChild(h('<div class="lv-fx-dark"></div>')), plan.dark);
  if (plan.glow) { const gl = box.appendChild(h(`<div class="lv-fx-glow" style="--gc:${plan.glow}"></div>`)); fade(gl, 0.9); }
  if (plan.rainbow) {
    const rb = box.appendChild(h('<div class="lv-fx-rainbow"></div>'));
    rb.animate([{ clipPath: 'inset(0 100% 0 0)', opacity: 1 }, { clipPath: 'inset(0 0 0 0)', opacity: 1, offset: 0.3 }, { clipPath: 'inset(0 0 0 0)', opacity: 1, offset: 0.85 }, { clipPath: 'inset(0 0 0 0)', opacity: 0 }], { duration: plan.dur, fill: 'both', easing: 'ease-out' });
  }
  if (plan.wave) {
    box.append(h(`<div class="lv-wave lv-wave-${plan.wave}">
      <svg viewBox="0 0 1200 200" preserveAspectRatio="none"><path d="M0 100 Q150 30 300 100 T600 100 T900 100 T1200 100 V200 H0Z"/></svg>
      <svg viewBox="0 0 1200 200" preserveAspectRatio="none" class="lv-wave2"><path d="M0 110 Q150 170 300 110 T600 110 T900 110 T1200 110 V200 H0Z"/></svg></div>`));
  }
  if (!still) for (const it of plan.items) {
    const el = h(`<img class="lv-fx-i${it.hero ? ' lv-fx-hero' : ''}" src="${art(it.e)}" alt="" style="width:${it.size}px;height:${it.size}px">`);
    box.append(el);
    el.animate(it.pts.map((q) => ({ offset: q.t, opacity: q.o, transform: `translate(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px) translate(-50%, -50%) scale(${q.s}) rotate(${q.r}deg)` })), { duration: it.dur, delay: it.delay, fill: 'forwards', easing: it.hero ? 'ease-in-out' : 'linear' }); // (hidden until its turn: .lv-fx-i is see-through)
  }
  if (plan.flash) box.appendChild(h('<div class="lv-fx-flash"></div>')).animate([{ opacity: 0 }, { opacity: 0.7, offset: 0.1 }, { opacity: 0 }], { duration: 700, delay: plan.shakeAt, fill: 'both' });
  box.append(h(`<div class="lv-gift-card">${avatar(from, 40, { frame: false })}<span><b data-nt>${nameHTML(from)}</b><small>${esc(t('sent {g}', { g: t(g.name) }))}</small></span><img class="lv-card-art" src="${art(g.k)}" alt=""><em>×${g.n}</em></div>`));
  layer.append(box);
  if (plan.shake && !still) $('.lv-stage', c.el)?.animate([0, -9, 8, -7, 6, -4, 3, 0].map((x, i) => ({ transform: `translate(${x}px, ${i % 2 ? 4 : -3}px)` })), { duration: 650, delay: plan.shakeAt });
  setTimeout(() => box.remove(), plan.dur + 400);
}
function hearts(c, n = 1) {
  const layer = $('.lv-hearts', c.el);
  for (let i = 0; i < Math.min(n, 6); i++) {
    const hh = h(`<i style="--x:${Math.round(Math.random() * 40 - 20)}px;--d:${(Math.random() * 0.6).toFixed(2)}s;--c:${['#ff4d6d', '#ff8fab', '#ffb020', '#58d0ff', '#2fd08a'][Math.floor(Math.random() * 5)]}">${icon('heart', 26)}</i>`);
    layer.append(hh);
    setTimeout(() => hh.remove(), 2600);
  }
}

// the song everyone hears: the 30-second preview, from where it is now for those who join later
function playSong(c, song) {
  const box = $('.lv-song', c.el);
  clearTimeout(c.songTimer);
  song = null; // (songs on lives were taken out: nothing plays, whatever an old server sends)
  if (!song) { c.song.stop(); box.hidden = true; return; }
  const gone = (Date.now() - song.at) / 1000;
  if (gone >= PREVIEW_SEC - song.start) { box.hidden = true; return; }
  c.song.set({ ...song, start: Math.min(PREVIEW_SEC - 1, song.start + gone), volume: 0.7 }, PREVIEW_SEC);
  c.song.play(true);
  box.hidden = false;
  box.innerHTML = `${icon('music', 14)}<span data-nt><b>${esc(song.name)}</b>${song.artist ? ' · ' + esc(song.artist) : ''}</span><small data-nt>${esc(t('by {name}', { name: song.by?.displayName || song.by?.username || '' }))}</small>${c.data.isHost ? `<button type="button" data-lv="song-stop" aria-label="${t('Stop')}">${icon('close', 14)}</button>` : ''}`;
  c.songTimer = setTimeout(() => { c.song.stop(); box.hidden = true; }, (PREVIEW_SEC - song.start - gone) * 1000);
}

// ---------------------------------------------------------------- what you can do on a live
function bindLive(c) {
  const el = c.el;
  $('.lv-form', el).onsubmit = async (e) => {
    e.preventDefault();
    const i = $('.lv-input', el);
    const text = i.value.trim();
    if (!text) return;
    i.value = '';
    const r = await req('live:chat', { id: c.id, text });
    if (r?.error) { toast(t(r.error), 'error'); i.value = text; }
  };
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.target.closest('input')) { e.stopPropagation(); closeLive(); } });
  el.onclick = async (e) => {
    if (el.classList.contains('needs-tap')) { el.classList.remove('needs-tap'); $$('video', el).forEach((v) => { if (!v.classList.contains('mirror')) v.muted = false; v.play().catch(() => {}); }); }
    const b = e.target.closest('[data-lv]');
    // a double tap on the video: hearts (as on TikTok)
    if (!b && e.target.closest('.lv-stage') && !c.data.isHost) { if (Date.now() - (c.lastTap || 0) < 320) like(c, 3); c.lastTap = Date.now(); return; }
    if (!b) return;
    const a = b.dataset.lv;
    if (a === 'close') return closeLive();
    if (a === 'end') return closeLive();
    if (a === 'like') return like(c, 1);
    if (a === 'share') return shareLive(c);
    if (a === 'profile') return import('./actions.js').then((m) => m.showProfile(b.dataset.user));
    if (a === 'gift') return giftPicker(c);
    if (a === 'song-stop') return req('live:song', { id: c.id, stop: true });
    if (a === 'requests') return requestsPanel(c);
    if (a === 'request') {
      const r = await req('live:request', { id: c.id, cancel: c.data.requested });
      if (r?.error) return toast(t(r.error), 'error');
      c.data.requested = !c.data.requested;
      if (c.data.requested) toast(t('Asked to join. If the host lets you in, your camera turns on.'));
      return drawActs(c);
    }
    if (a === 'guest-leave') { req('live:guest:leave', { id: c.id }); return stopGuest(c); }
    if (a === 'kick') {
      const g = c.data.guests.find((x) => x.id === b.dataset.uid);
      if (!(await confirmModal({ title: t('Remove from the live?'), body: t('{name} is taken off the live. They can still watch.', { name: g ? (g.displayName || g.username) : '' }), submit: t('Remove'), danger: true }))) return;
      const r = await req('live:guest:leave', { id: c.id, userId: b.dataset.uid });
      if (r?.error) toast(t(r.error), 'error');
      return;
    }
    if (a === 'more') return moreMenu(c, b);
  };
}
function like(c, n) {
  hearts(c, n);
  c.likeBuf += n;
  if (c.likeTimer) return;
  c.likeTimer = setTimeout(() => { const k = c.likeBuf; c.likeBuf = 0; c.likeTimer = 0; if (c.alive && k) req('live:like', { id: c.id, n: k }); }, 700);
}
function shareLive(c) {
  const url = liveUrl(c.id);
  if (navigator.share && /Mobi|Android|iPhone/i.test(navigator.userAgent)) return navigator.share({ title: 'ReTidl LIVE', url }).catch(() => {});
  copy(url);
  toast(t('Link copied.'));
}
async function moreMenu(c, anchor) {
  const { menuAt } = await import('./ui.js');
  const items = [{ label: t('Copy link'), icon: 'link', action: () => { copy(liveUrl(c.id)); toast(t('Link copied.')); } }];
  if (!c.data.isHost) items.push({ label: t('Report live'), icon: 'flag', danger: true, action: () => reportLive(c) });
  if (!c.data.isHost && staffCan('mute')) items.push({ label: t('End this live (staff)'), icon: 'close', danger: true, action: async () => { const r = await req('live:end', { id: c.id, reason: 'staff' }); if (r.error) toast(t(r.error), 'error'); } });
  menuAt(anchor, items);
}
function reportLive(c) {
  modal({
    title: t('Report live'), submit: t('Report'),
    body: `<label class="field-label">${t('What is wrong?')}</label><input class="input" name="reason" maxlength="200" placeholder="${esc(t('Nudity, violence, bullying…'))}">`,
    onSubmit: async (f) => { const r = await req('live:report', { id: c.id, reason: f.reason.value }); if (r.error) return r; toast(t('Thanks. Our moderators will look at it.')); },
  });
}
async function giftPicker(c) {
  const info = await req('dalga:info');
  const bal = info.error ? 0 : info.balance / 10;
  modal({
    title: t('Send a gift'), cls: 'lv-gift-modal', footer: false,
    body: `<p class="field-hint">${t('Your Dalga: {n}', { n: bal })}. ${t('The host gets 80%.')}</p><div class="lv-gifts">${c.data.giftList.map((g) => `<button type="button" class="lv-giftopt" data-g="${g.k}" ${bal < g.n ? 'disabled' : ''}><img class="lv-opt-art" src="${art(g.k)}" alt=""><b>${esc(t(g.name))}</b><small>${icon('wave', 12)} ${g.n}</small></button>`).join('')}</div>
      ${bal < 1 ? `<button type="button" class="btn btn-brand" data-buy>${t('Get Dalga')}</button>` : ''}`,
    onOpen: (f, api) => {
      f.onclick = async (e) => {
        if (e.target.closest('[data-buy]')) { api.close(); return import('./dalga.js').then((m) => m.openDalga()); }
        const b = e.target.closest('[data-g]');
        if (!b || b.disabled) return;
        b.disabled = true;
        const r = await req('live:gift', { id: c.id, kind: b.dataset.g });
        if (r.error) { b.disabled = false; return toast(t(r.error), 'error'); }
        api.close();
      };
    },
  });
}
async function pickSong(c) {
  if (!c.data.isHost && !(await confirmModal({ title: t('Play a song'), body: t('Everyone on the live hears the song you pick. It costs {n} Dalga.', { n: c.data.songPrice }), submit: t('Pick a song') }))) return;
  const song = await songPicker();
  if (!song) return;
  const r = await req('live:song', { id: c.id, song });
  if (r?.error) toast(t(r.error), 'error');
}
function requestsPanel(c) {
  const list = c.data.requests || [];
  modal({
    title: t('Join requests'), footer: false,
    body: list.length ? `<div class="lv-reqs">${list.map((u) => `<div class="lv-req">${avatar(u, 36, { frame: false })}<b data-nt>${nameHTML(u)}</b><span class="grow"></span><button type="button" class="btn btn-grey btn-sm" data-no="${esc(u.id)}">${t('Decline')}</button><button type="button" class="btn btn-brand btn-sm" data-yes="${esc(u.id)}">${t('Let in')}</button></div>`).join('')}</div><p class="field-hint">${t('Up to 3 guests can be on your live with their camera.')}</p>`
      : `<p class="field-hint">${t('Nobody is asking to join right now.')}</p>`,
    onOpen: (f, api) => {
      f.onclick = async (e) => {
        const b = e.target.closest('[data-yes],[data-no]');
        if (!b) return;
        const r = await req('live:answer', { id: c.id, userId: b.dataset.yes || b.dataset.no, ok: !!b.dataset.yes });
        if (r?.error) toast(t(r.error), 'error');
        b.closest('.lv-req').remove();
        if (!f.querySelector('.lv-req')) api.close();
      };
    },
  });
}
async function becomeGuest(c) {
  const stream = await camera();
  if (!stream || !c.alive) { stream?.getTracks().forEach((x) => x.stop()); req('live:guest:leave', { id: c.id }); return; }
  c.guestStream = stream;
  c.data.isGuest = true;
  c.data.requested = false;
  showStream(c, S.me.id, stream, true);
  c.pushLink = c.data.mode === 'p2p' ? c.link : new Link(c.id);
  try { await c.pushLink.push(stream); } catch (e) { toast(t(e.message), 'error'); }
  drawActs(c);
}
function stopGuest(c) {
  c.guestStream?.getTracks().forEach((x) => x.stop());
  c.guestStream = null;
  if (c.pushLink && c.pushLink !== c.link) c.pushLink.close();
  else c.link?.unpublish?.();
  c.pushLink = null;
  c.data.isGuest = false;
  removeStream(c, S.me.id);
  drawGuests(c);
  drawActs(c);
}

// ---------------------------------------------------------------- socket events
export function bindLives(sock) {
  const mine = (d) => cur && d?.id === cur.id ? cur : null;
  sock.on('live:reward', (d) => toast(d.k === 'first' ? t('Your first live! You got {n} Dalga.', { n: d.n }) : t('100 people watched you at once! You got {n} Dalga.', { n: d.n })));
  sock.on('lives:open', (d) => { import('./livesoon.js').then((m) => m.forgetPromo()); if (d.open) toast(t('LIVE is here! Go to Clips → LIVE.')); });
  sock.on('lives:count', (d) => { liveCount = d.n || 0; countFns.forEach((f) => f(liveCount)); });
  sock.on('live:viewers', (d) => { const c = mine(d); if (c) { c.data.viewers = d.n; $('[data-viewers]', c.el).textContent = d.n; } });
  sock.on('live:signal', (d) => { const c = mine(d); if (c) c.link?.onSignal?.(d.from, d.data); });
  sock.on('live:chat', (d) => { const c = mine(d); if (c) addChat(c, d.m); });
  sock.on('live:likes', (d) => { const c = mine(d); if (!c) return; c.data.likes = d.likes; drawSide(c); if (d.from !== S.me.id) hearts(c, Math.min(3, d.n)); });
  sock.on('live:gift', (d) => { const c = mine(d); if (!c) return; addChat(c, d.m); giftWave(c, d.from, d.gift); if (c.data.isHost) { c.data.earned = d.earned; drawSide(c); } });
  sock.on('live:song', (d) => { const c = mine(d); if (!c) return; c.data.song = d.song; playSong(c, d.song); if (c.data.isHost && d.earned != null) { c.data.earned = d.earned; drawSide(c); } });
  sock.on('live:pubs', (d) => { const c = mine(d); if (!c) return; c.data.pubs = d.pubs; for (const u of d.pubs) if (u !== S.me.id) c.link.pull(u).catch(() => {}); });
  sock.on('live:guests', (d) => {
    const c = mine(d);
    if (!c) return;
    c.data.guests = d.guests;
    c.data.pubs = d.pubs;
    if (d.gone) {
      if (d.gone === S.me.id && c.guestStream) { stopGuest(c); if (d.why === 'removed') toast(t('The host took you off the live.')); }
      else { c.link.drop(d.gone); removeStream(c, d.gone); }
    }
    for (const g of d.guests) { const n = $(`[data-vid="${CSS.escape(g.id)}"] .lv-gname`, c.el); if (n) n.innerHTML = nameHTML(g); }
    drawGuests(c);
  });
  sock.on('live:requests', (d) => {
    const c = mine(d);
    if (!c || !c.data.isHost) return;
    c.data.requests = d.requests;
    const badge = $('.lv-req-btn .badge', c.el);
    if (badge) { badge.hidden = !d.requests.length; badge.textContent = d.requests.length; }
    if (d.from) toast(t('{name} asks to join your live.', { name: d.from.displayName || d.from.username }));
  });
  sock.on('live:invited', async (d) => {
    const c = mine(d);
    if (!c) return;
    if (await confirmModal({ title: t('You can join the live'), body: t('The host let you in. Your camera and microphone turn on and everyone watching sees and hears you.'), submit: t('Join with camera') })) becomeGuest(c);
    else req('live:guest:leave', { id: c.id });
  });
  sock.on('live:declined', (d) => { const c = mine(d); if (!c) return; c.data.requested = false; drawActs(c); toast(t('The host did not let you in this time.')); });
  sock.on('live:ended', (d) => {
    const c = mine(d);
    if (!c) return;
    const msg = d.why === 'staff' ? t('This live was ended by a moderator.') : d.why === 'host_gone' ? t('The host lost their connection. The live has ended.') : t('This live has ended.');
    if (!c.data.isHost || d.why !== 'ended') toast(msg, d.why === 'staff' ? 'error' : 'info');
    closeLive({ ended: true });
  });
  // back after a lost connection: still in the live (the video never went through us)
  sock.on('connect', () => { if (cur) req('live:join', { id: cur.id }).then((r) => { if (r?.error && cur) { toast(t(r.error), 'error'); closeLive({ ended: true }); } }); });
}

// ---------------------------------------------------------------- the Lives section in Clips
const cardHTML = (l) => `<button type="button" class="lv-card" data-open-live="${esc(l.id)}">
  <div class="lv-card-av">${avatar(l.host, 96, { frame: false })}<span class="lv-badge">${t('LIVE')}</span></div>
  <b data-nt>${nameHTML(l.host)}</b>
  ${l.title ? `<small data-nt>${emo(esc(l.title))}</small>` : ''}
  <span class="lv-card-meta">${icon('eye', 13)} ${fmt(l.viewers)}${l.guests ? ` · ${icon('friends', 13)} ${l.guests}` : ''}</span>
</button>`;
export async function drawLives(body, { test = false } = {}) {
  // before lives open: the teaser (the founder and staff can try the real thing)
  // (a server that doesn't know lives yet, or doesn't answer: the teaser anyway, with the launch's usual rewards)
  let first = await Promise.race([req('lives:list'), new Promise((r) => setTimeout(() => r({ error: 'timeout' }), 4000))]);
  if (first?.error || !first?.rewards) first = { lives: [], n: 0, open: false, tester: false, launch: Date.parse('2026-12-24T21:00:00Z'), reminded: false, reminders: 0, rewards: [{ k: 'remind', n: 3 }, { k: 'viewers100', n: 50 }, { k: 'nocut' }] };
  if (!body.isConnected) return;
  if (!first.open && (!first.tester || !test)) {
    const { drawSoon } = await import('./livesoon.js');
    return drawSoon(body, first, { onTest: () => drawLives(body, { test: true }) });
  }
  body.innerHTML = `<div class="lv-page">${first.open ? '' : `<div class="lv-testbar">${icon('shield', 16)} ${t('Test mode: only the founder and staff see lives until they open.')} <button type="button" class="btn-link" data-soon>${t('See the teaser')}</button></div>`}<div class="lv-page-top"><h2>${icon('video', 24)} ${t('LIVE')}</h2><button type="button" class="btn btn-red" data-golive>${icon('video', 18)} ${t('Go LIVE')}</button></div><div class="lv-grid"><div class="cm-empty">${t('Loading…')}</div></div></div>`;
  body.onclick = (e) => {
    if (e.target.closest('[data-golive]')) return openGoLive();
    if (e.target.closest('[data-soon]')) return drawLives(body);
    const b = e.target.closest('[data-open-live]');
    if (b) openLive(b.dataset.openLive);
  };
  const r = first;
  const grid = $('.lv-grid', body);
  if (!grid?.isConnected) return;
  grid.innerHTML = r.lives?.length ? r.lives.map(cardHTML).join('') : `<div class="cm-empty lv-empty">${icon('video', 40)}<p>${t('Nobody is live right now. Be the first!')}</p></div>`;
}

// lives in the feed: a LIVE chip in the corner (who is live now, changing every so often) and now and then a bigger
// card that slides in
export function feedPeek(body) {
  let timer = 0, list = [], i = 0, shown = 0;
  const chip = h(`<button type="button" class="lv-peek" hidden><span class="lv-peek-av"></span><span class="lv-badge">${t('LIVE')}</span></button>`);
  body.append(chip);
  chip.onclick = () => list[i % list.length] && openLive(list[i % list.length].id);
  const load = async () => {
    if (!chip.isConnected) return clearInterval(timer);
    const r = await req('lives:list');
    if (!r.open && !r.tester) {
      chip.hidden = true;
      if (Date.now() - shown > 90e3) {
        shown = Date.now();
        const remind = r.rewards?.find((x) => x.k === 'remind');
        const card = h(`<div class="lv-pop lv-pop-soon"><span class="lv-ad-ic">${icon('video', 20)}</span><span><b>${t('LIVE is coming with the Christmas Update')}</b><small>${esc(r.reminded ? t("You'll be told when it opens, with your Dalga.") : t('Tap "Remind me" and get {n} Dalga when it opens.', { n: remind?.n || 0 }))}</small></span><button type="button" class="btn btn-red btn-sm">${t(r.reminded ? 'See more' : 'Remind me')}</button><button type="button" class="lv-pop-x" aria-label="${t('Close')}">${icon('close', 16)}</button></div>`);
        body.append(card);
        card.onclick = async (e) => {
          card.remove();
          if (e.target.closest('.lv-pop-x')) return;
          if (!r.reminded) { await req('lives:remind', { on: true }); toast(t("We'll tell you when lives open, with your Dalga.")); }
          import('./livesoon.js').then((m) => m.openLivesTab());
        };
        setTimeout(() => card.classList.add('out'), 12000);
        setTimeout(() => card.remove(), 12600);
      }
      return;
    }
    list = (r.lives || []).filter((l) => l.host?.id !== S.me.id);
    chip.hidden = !list.length;
    if (!list.length) return;
    i = Math.floor(Math.random() * list.length);
    const l = list[i];
    $('.lv-peek-av', chip).innerHTML = avatar(l.host, 30, { frame: false });
    chip.dataset.tip = `${l.host.displayName || l.host.username}${l.title ? ': ' + l.title : ''}`;
    // a bigger card, sometimes (not more than every 2 minutes)
    if (Date.now() - shown > 120e3 && Math.random() < 0.5) {
      shown = Date.now();
      const card = h(`<div class="lv-pop">${avatar(l.host, 44, { frame: false })}<span><b data-nt>${nameHTML(l.host)}</b><small data-nt>${l.title ? emo(esc(l.title)) : esc(t('is LIVE now'))}</small></span><button type="button" class="btn btn-red btn-sm">${t('Watch')}</button><button type="button" class="lv-pop-x" aria-label="${t('Close')}">${icon('close', 16)}</button></div>`);
      body.append(card);
      card.onclick = (e) => { if (!e.target.closest('.lv-pop-x')) openLive(l.id); card.remove(); };
      setTimeout(() => card.classList.add('out'), 9000);
      setTimeout(() => card.remove(), 9600);
    }
  };
  shown = Date.now() - 80e3; // (the first ad shows ~10 s after opening the feed)
  setTimeout(load, 10e3);
  timer = setInterval(load, 40e3);
}

/** how many are live (for a dot on the Lives tab) */
export const onLiveCount = (f) => { countFns.add(f); f(liveCount); return () => countFns.delete(f); };
