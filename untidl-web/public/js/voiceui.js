// Voice channel stage, DM call area, incoming-call card and overlay sync.
import './snow.js'; // (Christmas mode: snow in the call screen)
import { emo, customTokens } from './markdown.js';
import { S, user, uname, channelTitle, voiceMembers, isDMish, nameHTML, tickHTML } from './state.js';
import { studyPanelHTML, onStudyClick } from './study.js';
import { req } from './net.js';
import { rtc } from './rtc.js';
import { avatarUrl, $, $$, h, esc, avatar, prefs, savePrefs, loopSfx, pad, toast, setHTML } from './util.js';
import { icon } from './icons.js';
import { menuAt, confirmModal } from './ui.js';
import { userMenu, showProfile, startCall } from './actions.js';
import { navigate } from './app.js';
import { bannerColor } from './profile.js';
import { BACK_BTN } from './mobile.js';
import { matches as matchesKey, getBind, display as displayKey } from './keybinds.js';
import { t, LANG } from './i18n.js';

const native = window.accordNative;
const GAP = 10;

// ---------------------------------------------------------------- tiles

// videos this person hid after reporting them (until they leave the call)
const hiddenVideo = new Set();
// (OmTidl: the stranger shows as S.anon[id], never as who they are)
const who = (uid) => S.anon?.[uid] || user(uid);
function tileHTML(uid, focused, enter = false) {
  const u = who(uid);
  const v = S.voice[uid] || {};
  const video = v.video || v.screen;
  const me = uid === S.me.id;
  return `<div class="tile ${enter ? 'anim-in' : ''} ${video ? 'has-video' : ''} ${me ? 'me' : ''} ${focused === uid ? 'focused' : ''}" data-tile="${uid}" data-speak="${uid}" style="--tile:${esc(bannerColor(u))}">
    ${video
      ? `<video autoplay playsinline muted data-video="${uid}" class="${v.screen ? 'screen' : ''} ${me && v.video && rtc.facing !== 'environment' ? 'mirror' : ''}"></video>`
      : `<div class="tile-bg"></div><div class="tile-avatar">${avatar(u, 80, { still: true })}</div>`}
    ${v.screen ? '<span class="live-badge tile-live">LIVE</span>' : ''}
    <div class="tile-foot">
      <span class="tile-name">${nameHTML(u)}</span>
    </div>
    <div class="tile-state">
      ${v.deafened ? `<span class="tile-ic">${icon('headsetOff', 16)}</span>` : ''}
      ${v.muted && !v.deafened ? `<span class="tile-ic">${icon('micOff', 16)}</span>` : ''}
    </div>
    ${video ? `<button class="tile-full" data-act="tile-full" data-tip="${isFs() ? 'Exit Full Screen' : 'Full Screen'}">${icon(isFs() ? 'fullscreenExit' : 'fullscreen', 18)}</button>` : ''}
    ${video && !me ? `<button class="tile-report" data-act="tile-report" data-tip="${esc(t('Report video'))}">${icon('flag', 16)}</button>` : ''}
    ${video && hiddenVideo.has(uid) ? `<div class="tile-hidden">${icon('eye', 22)}<span>${esc(t('Video hidden'))}</span><button data-act="tile-unhide">${esc(t('Show'))}</button></div>` : ''}
  </div>`;
}

function ringingTile(uid) {
  const u = user(uid);
  return `<div class="tile ringing" data-tile="${uid}" style="--tile:${esc(bannerColor(u))}">
    <div class="tile-bg"></div><div class="tile-avatar"><span class="ring-pulse"></span>${avatar(u, 80)}</div>
    <div class="tile-foot"><span class="tile-name">${nameHTML(u)}</span></div>
    <div class="tile-calling">Calling…</div>
  </div>`;
}

// Choose the column count that gives the largest 16:9 tiles for the space.
function fitTiles(el) {
  const tiles = [...el.children].filter((t) => t.classList.contains('tile'));
  const n = tiles.length;
  if (!n) return;
  const W = el.clientWidth - GAP * 2;
  const H = el.clientHeight - GAP * 2;
  if (W <= 0 || H <= 0) return;
  const focus = el.classList.contains('has-focus') && n > 1;
  const count = focus ? 1 : n;
  const availH = focus ? H - 120 - GAP : H;
  let best = 0;
  for (let cols = 1; cols <= count; cols++) {
    const rows = Math.ceil(count / cols);
    const w = Math.min((W - (cols - 1) * GAP) / cols, ((availH - (rows - 1) * GAP) / rows) * (16 / 9));
    if (w > best) best = w;
  }
  best = Math.max(120, Math.floor(best));
  el.style.setProperty('--tw', best + 'px');
  el.style.setProperty('--th', Math.floor((best * 9) / 16) + 'px');
}

const observers = new WeakMap();
function observe(el) {
  if (observers.has(el)) return;
  const ro = new ResizeObserver(() => fitTiles(el));
  ro.observe(el);
  observers.set(el, ro);
}

// ---------------------------------------------------------------- controls

function controlsHTML(cid, joined) {
  const c = S.channels[cid];
  if (!joined) {
    return `<div class="stage-controls"><button class="btn btn-green join-btn" data-act="join">${icon(c.type === 'voice' ? 'speaker' : 'phone', 20)} ${c.type === 'voice' ? 'Join Voice' : 'Join Call'}</button></div>`;
  }
  const cam = rtc.videoKind === 'camera';
  const scr = rtc.videoKind === 'screen';
  const voiceOnly = c.type === 'om'; // (OmTidl: no camera or screen)
  return `<div class="stage-controls">
    ${voiceOnly ? '' : `<div class="cc-group ${cam ? 'active' : ''}">
      <button class="cc-btn" data-act="camera" data-tip="${cam ? 'Turn Off Camera' : 'Turn On Camera'}">${icon(cam ? 'video' : 'videoOff', 22)}</button>
      ${cam && (rtc.camCount > 1 || /Android|iPhone|iPad/i.test(navigator.userAgent) || window.accordMobile) ? `<button class="cc-btn cc-flip" data-act="flip-camera" data-tip="${t('Switch Camera')}" aria-label="${t('Switch Camera')}">${icon('swap', 20)}</button>` : ''}
      <button class="cc-caret" data-act="camera-menu" data-tip="Camera Options">${icon('chevronDown', 16)}</button>
    </div>`}
    ${navigator.mediaDevices?.getDisplayMedia && !voiceOnly ? `<div class="cc-group ${scr ? 'active live' : ''}">
      <button class="cc-btn" data-act="screen" data-tip="${scr ? 'Stop Streaming' : 'Share Your Screen'}">${icon('screen', 22)}</button>
    </div>` : ''}
    <div class="cc-group ${rtc.muted ? 'danger' : ''}">
      <button class="cc-btn" data-act="mute" data-tip="${rtc.muted ? 'Unmute' : 'Mute'}">${icon(rtc.muted ? 'micOff' : 'mic', 22)}</button>
      <button class="cc-caret" data-act="mic-menu" data-tip="Audio Options">${icon('chevronDown', 16)}</button>
    </div>
    <div class="cc-group ${prefs.deafened ? 'danger' : ''}">
      <button class="cc-btn" data-act="deafen" data-tip="${prefs.deafened ? 'Undeafen' : 'Deafen'}">${icon(prefs.deafened ? 'headsetOff' : 'headset', 22)}</button>
    </div>
    ${voiceOnly ? '' : `<div class="cc-group ${$('.snd-panel') ? 'active' : ''}"><button class="cc-btn" data-act="sounds" data-tip="${esc(t('Sounds'))}">${icon('music', 22)}</button></div>
    <div class="cc-group ${prefs.soundsOff ? 'danger' : ''}"><button class="cc-btn" data-act="sounds-off" data-tip="${esc(t('Sound panels'))}">${icon('musicOff', 22)}</button></div>`}
    <div class="cc-group ${bubble.open ? 'active' : ''}">
      <button class="cc-btn" data-act="bubble" data-tip="${esc(t('Say something'))}">${icon('chat', 22)}</button>
    </div>
    <button class="cc-hangup" data-act="leave" data-tip="Disconnect">${icon('hangup', 24)}</button>
    ${bubble.open ? `<form class="vb-form" data-bubble-form data-custom-emoji><input name="text" maxlength="120" autocomplete="off" value="${esc(bubble.draft)}" placeholder="${esc(t('Say something… (disappears in a few seconds)'))}"><button class="btn btn-brand btn-sm">${icon('send', 16)}</button></form>` : ''}
  </div>`;
}

async function deviceMenu(anchor, kind) {
  let devices = [];
  try { devices = await navigator.mediaDevices.enumerateDevices(); } catch {}
  const list = (k, pref) => {
    const ds = devices.filter((d) => d.kind === k);
    return [{ label: 'Default', check: !prefs[pref], action: () => setDevice(pref, '') }, ...ds.filter((d) => d.deviceId !== 'default').map((d, i) => ({ label: d.label || `Device ${i + 1}`, check: prefs[pref] === d.deviceId, action: () => setDevice(pref, d.deviceId) }))];
  };
  const items = kind === 'mic'
    ? [{ label: 'Input Device', sub: list('audioinput', 'inputId') }, { label: 'Output Device', sub: list('audiooutput', 'outputId') }, 'sep', { label: 'Voice Settings', icon: 'settings', action: openVoiceSettings }]
    : [{ label: 'Camera', sub: list('videoinput', 'videoId') }, 'sep', { label: 'Video Settings', icon: 'settings', action: openVoiceSettings }];
  menuAt(anchor, items, { align: 'above' });
}
function setDevice(pref, id) {
  prefs[pref] = id;
  savePrefs();
  if (pref === 'inputId') rtc.switchInput();
  if (pref === 'outputId') rtc.setOutput(id);
  if (pref === 'videoId' && rtc.videoKind === 'camera') rtc.setCamera(true);
}
const openVoiceSettings = () => import('./settings.js').then((m) => m.openSettings('voice'));

// ---- chat bubbles in voice channels: a short message shown over your tile (or next to your name in the voice list)
// for a few seconds, then gone. Nothing is kept (server: voice:bubble).
const bubble = { open: false, draft: '' };
const BUBBLE_MS = 6000;
function bubbleLayer() {
  let l = document.getElementById('vb-layer');
  if (!l) { l = h('<div id="vb-layer" aria-live="polite"></div>'); document.body.append(l); }
  return l;
}
/** someone in your voice channel said something: a cartoon bubble over their tile, or in the corner of the screen
 * when the call screen is not open */
export function showBubble({ userId, text, channelId }) {
  if (rtc.channelId !== channelId) return;
  // the phone app draws the voice channel itself: it shows the bubble over that person's tile
  if (window.accordMobile?.shell === 'native') window.ReactNativeWebView?.postMessage(JSON.stringify({ type: 'bubble', userId, text }));
  // PC app: also on top of whatever you are doing (a game, another program) when ReTidl is not in front
  if (userId !== S.me?.id && prefs.overlay && native?.overlayBubble) {
    const u = who(userId);
    native.overlayBubble({ name: uname(u), avatar: new URL(avatarUrl(u), location.origin).href, color: u.avatarColor, text, origin: location.origin, pos: prefs.overlayPos });
  }
  const target = [...document.querySelectorAll(`.tile[data-tile="${CSS.escape(userId)}"]`)].find((x) => x.offsetParent);
  if (!target) return cornerBubble(userId, text);
  const r = target.getBoundingClientRect();
  const tile = true;
  const layer = bubbleLayer();
  // (a newer bubble from the same person pushes the older ones up)
  const mine = [...layer.querySelectorAll(`.vb-bubble[data-uid="${CSS.escape(userId)}"]`)];
  mine.forEach((b, i) => { b.style.setProperty('--lift', `${(mine.length - i) * 44}px`); });
  mine.slice(0, -2).forEach((b) => b.remove());
  const b = h(`<div class="vb-bubble ${tile ? 'on-tile' : 'on-row'}" data-uid="${esc(userId)}"><b data-nt>${esc(uname(user(userId)))}${tickHTML(user(userId))}</b><span data-nt>${emo(esc(text))}</span></div>`);
  b.style.left = (tile ? r.left + r.width / 2 : r.right + 8) + 'px';
  b.style.top = (tile ? r.top + 12 : r.top + r.height / 2) + 'px';
  layer.append(b);
  setTimeout(() => b.classList.add('out'), BUBBLE_MS);
  setTimeout(() => b.remove(), BUBBLE_MS + 600);
}
/** the call screen is not open: the bubble shows in the bottom-right corner, with who said it */
function cornerBubble(userId, text) {
  let box = document.getElementById('vb-corner');
  if (!box) { box = h('<div id="vb-corner" aria-live="polite"></div>'); document.body.append(box); }
  const b = h(`<div class="vb-corner-item">${avatar(user(userId), 32, { frame: false })}<div class="vb-bubble in-corner"><b data-nt>${esc(uname(user(userId)))}${tickHTML(user(userId))}</b><span data-nt>${emo(esc(text))}</span></div></div>`);
  box.append(b);
  while (box.children.length > 4) box.firstElementChild.remove();
  setTimeout(() => b.classList.add('out'), BUBBLE_MS);
  setTimeout(() => b.remove(), BUBBLE_MS + 600);
}
async function sendBubble(form) {
  const text = form.text.value.trim();
  if (!text) return;
  // the box is emptied right away (if the server says no, what you typed comes back)
  bubble.draft = '';
  form.text.value = '';
  if (!(await sayBubble(text))) {
    const box = document.querySelector('[data-bubble-form] input');
    if (box && !box.value) { box.value = bubble.draft = text; }
  }
}
/** say something in your voice channel: your bubble shows right away; false if the server said no */
export async function sayBubble(text) {
  text = String(text || '').trim().slice(0, 400);
  if (!text) return true;
  if (!rtc.channelId) { toast(t('Join the voice channel first.'), 'error'); return false; }
  showBubble({ userId: S.me.id, text: customTokens(text).replace(/\s+/g, ' '), channelId: rtc.channelId });
  const r = await req('voice:bubble', { text });
  if (r?.error) { toast(t(r.error), 'error'); return false; }
  return true;
}
/** the keybind (Settings → Keybinds): a small box in the corner to type a bubble in, from anywhere in the app */
export function quickBubble() {
  if (!rtc.channelId) return toast(t('Join the voice channel first.'), 'error');
  let f = document.getElementById('vb-quick');
  if (!f) {
    f = h(`<form id="vb-quick" class="vb-quick" data-custom-emoji><input name="text" maxlength="120" autocomplete="off" placeholder="${esc(t('Say something… (disappears in a few seconds)'))}"><button class="btn btn-brand btn-sm">${esc(t('Send'))}</button></form>`);
    const close = () => f.remove();
    f.onsubmit = async (e) => {
      e.preventDefault();
      const text = f.text.value.trim();
      if (!text) return close();
      close();
      await sayBubble(text);
    };
    f.onkeydown = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
    f.addEventListener('focusout', () => setTimeout(() => { if (f.isConnected && !f.contains(document.activeElement) && !document.querySelector('.emoji-ac-float')) close(); }, 200));
    document.body.append(f);
  }
  f.text.focus();
}

function bindStage(el, cid) {
  el.onsubmit = (e) => { if (e.target.matches('[data-bubble-form]')) { e.preventDefault(); sendBubble(e.target); } };
  el.oninput = (e) => { if (e.target.closest('[data-bubble-form]')) bubble.draft = e.target.value; };
  el.onkeydown = (e) => { if (e.key === 'Escape' && e.target.closest('[data-bubble-form]')) { e.stopPropagation(); bubble.open = false; renderInto(el, cid, true); } };
  el.onclick = (e) => {
    if (e.target.closest('[data-act="bubble"]')) {
      bubble.open = !bubble.open;
      renderInto(el, cid, true);
      if (bubble.open) $('[data-bubble-form] input', el)?.focus();
      return;
    }
    if (e.target.closest('[data-study]')) return onStudyClick(e, cid);
    const actEl = e.target.closest('[data-act]');
    const act = actEl?.dataset.act;
    if (act === 'join') return startCall(cid);
    if (act === 'camera') return rtc.setCamera(rtc.videoKind !== 'camera');
    if (act === 'sounds') return void import('./sounds.js').then((m) => m.openSounds(actEl));
    if (act === 'sounds-off') return void import('./sounds.js').then((m) => m.toggleSoundsOff());
    if (act === 'flip-camera') return rtc.flipCamera();
    if (act === 'screen') return rtc.setScreen(rtc.videoKind !== 'screen');
    if (act === 'mute') return rtc.toggleMute();
    if (act === 'deafen') return rtc.toggleDeafen();
    if (act === 'leave') return rtc.leave();
    if (act === 'mic-menu') return deviceMenu(actEl, 'mic');
    if (act === 'camera-menu') return deviceMenu(actEl, 'camera');
    if (act === 'fullscreen') return toggleFullscreen(el);
    if (act === 'tile-full') return fullscreenTile(el, cid, e.target.closest('.tile').dataset.tile);
    if (act === 'tile-unhide') { hiddenVideo.delete(e.target.closest('.tile').dataset.tile); return renderInto(el, cid, true); }
    if (act === 'tile-report') {
      const id = e.target.closest('.tile').dataset.tile;
      const v = S.voice[id] || {};
      return confirmModal({
        title: t('Report video'),
        body: t("Report {name}'s {what}? It is hidden for you right away. Only report video that breaks the rules (nudity, violence, shocking content…): false reports can get your account restricted.", { name: `<b data-nt>${esc(uname(user(id)))}</b>`, what: t(v.screen ? 'screen share' : 'camera') }),
        submit: t('Report'), danger: true,
      }).then((ok) => {
        if (!ok) return;
        hiddenVideo.add(id);
        renderInto(el, cid, true);
        return req('video:report', { userId: id }).then((r) => toast(r.error ? t(r.error) : r.locked ? t('Thanks. Their video was turned off and the moderators were told.') : r.review ? t('Thanks for reporting. Their video is hidden for you and the moderators were told.') : t('Thanks for reporting. Their video is hidden for you; if someone else reports it too, it is turned off for everyone.'), r.error ? 'error' : 'info'));
      });
    }
    const tile = e.target.closest('.tile');
    if (tile && !tile.classList.contains('ringing')) {
      if (tile.classList.contains('has-video')) {
        el._focus = el._focus === tile.dataset.tile ? null : tile.dataset.tile;
        renderInto(el, cid, true);
      } else if (!S.anon?.[tile.dataset.tile]) showProfile(tile.dataset.tile, tile, 'right');
    }
  };
  el.ondblclick = (e) => {
    const tile = e.target.closest('.tile.has-video');
    if (tile) fullscreenTile(el, cid, tile.dataset.tile);
  };
  el.oncontextmenu = (e) => {
    const tile = e.target.closest('[data-tile]');
    if (tile && !S.anon?.[tile.dataset.tile]) userMenu(e, tile.dataset.tile, { server: !!S.channels[cid]?.serverId });
  };
}

// ---------------------------------------------------------------- fullscreen
// Always fullscreen the whole stage (tiles get re-rendered, so fullscreening one of them breaks);
// "fullscreen a tile" = focus that tile + fullscreen the stage. The same button toggles back out.
const isFs = () => !!document.fullscreenElement;
function toggleFullscreen(stage) {
  if (isFs()) return document.exitFullscreen().catch(() => {});
  return stage.requestFullscreen?.().catch(() => {});
}
function fullscreenTile(stage, cid, uid) {
  if (isFs() && stage._focus === uid) return document.exitFullscreen().catch(() => {});
  stage._focus = uid;
  renderInto(stage, cid, true);
  if (!isFs()) stage.requestFullscreen?.().catch(() => {});
}
document.addEventListener('fullscreenchange', () => {
  // swap the enter/exit icons everywhere
  for (const b of $$('[data-act="fullscreen"], [data-act="tile-full"]')) {
    const small = b.dataset.act === 'tile-full';
    b.innerHTML = icon(isFs() ? 'fullscreenExit' : 'fullscreen', small ? 18 : 20);
    b.dataset.tip = isFs() ? 'Exit Full Screen' : 'Full Screen';
  }
  document.body.classList.toggle('stage-fs', isFs());
});

function stageTitle(c) {
  if (c.type === 'voice') return `${icon('speaker', 18)}<span>${esc(c.name)}</span>`;
  if (c.type === 'om') return `${icon('phone', 18)}<span>OmTidl</span>`;
  return `${icon('phone', 18)}<span>${esc(c.type === 'dm' ? uname(user(c.recipients.find((r) => r !== S.me.id))) : channelTitle(c))}</span>`;
}
function stageSince(c) {
  if (isDMish(c)) return S.calls[c.id]?.startedAt || 0;
  return rtc.channelId === c.id ? rtc.joinedAt : 0;
}

/** the call screen (tiles + controls) in any element: OmTidl uses it (omtidl.js) */
export const renderStage = (el, cid, force = false) => renderInto(el, cid, force);
// Render tiles + controls into a stage element (voice view or DM call area).
function renderInto(el, cid, force = false) {
  const c = S.channels[cid];
  if (!c) return;
  const ids = voiceMembers(cid);
  const call = S.calls[cid];
  const ringing = isDMish(c) ? (call?.ringing || []).filter((u) => !ids.includes(u)) : [];
  const joined = rtc.channelId === cid;
  if (el._focus && !ids.includes(el._focus)) el._focus = null;
  const sig = JSON.stringify([S.study?.[cid] || null, !!c.talk, cid, ids.map((u) => [u, S.voice[u], uname(who(u)), who(u).avatar, bannerColor(who(u))]), ringing, joined, rtc.videoKind, rtc.muted, prefs.deafened, el._focus]);
  if (!force && el._sig === sig) return;
  el._sig = sig;
  const since = stageSince(c);
  const seen = (el._seen ||= new Set());
  const tiles = ids.map((id) => tileHTML(id, el._focus, !seen.has(id))).join('') + ringing.map(ringingTile).join('');
  el._seen = new Set(ids);
  // The call screen is three parts, each drawn again only when it changed: someone muting, unmuting or joining
  // redraws the tiles but not the controls, so the bubble box you are typing in (and the cursor in it) stays.
  // (display: contents: the parts don't change the layout)
  if (el._parts !== cid || !el.querySelector(':scope > [data-part="top"]')) { // (first time, another call, or cleared meanwhile)
    el.innerHTML = '<div style="display:contents" data-part="top"></div><div style="display:contents" data-part="mid"></div><div style="display:contents" data-part="ctrl"></div>';
    el._parts = cid;
  }
  const part = (k) => el.querySelector(`:scope > [data-part="${k}"]`);
  setHTML(part('top'), `
    <div class="stage-top">
      <div class="stage-title">${BACK_BTN}${stageTitle(c)}${since ? `<span class="stage-timer" data-since="${since}">${elapsed(since)}</span>` : ''}</div>
      ${document.fullscreenEnabled ? `<button class="stage-icon" data-act="fullscreen" data-tip="${isFs() ? 'Exit Full Screen' : 'Full Screen'}" data-tip-pos="bottom">${icon(isFs() ? 'fullscreenExit' : 'fullscreen', 20)}</button>` : ''}
    </div>`);
  const midChanged = setHTML(part('mid'), `${studyPanelHTML(c)}${c.talk && !c.stage ? `<div class="talk-note">${icon('mic', 16)}<span>${t("Talk-only: everyone stays unmuted, and a mic that picks up nothing for a minute is taken out.")}</span></div>` : ''}
    ${tiles
      ? `<div class="tiles ${el._focus ? 'has-focus' : ''}">${tiles}</div>`
      : `<div class="stage-empty"><div class="stage-empty-icon">${icon('speaker', 40)}</div><h2>${esc(c.name || channelTitle(c))}</h2><p>No one's here yet. Hop in and others will see you're around.</p></div>`}`);
  // (if the controls do change, e.g. your own mute, the bubble box keeps what you typed and where the cursor was)
  const box = $('[data-bubble-form] input', el);
  const caret = box && document.activeElement === box ? [box.selectionStart, box.selectionEnd] : null;
  if (setHTML(part('ctrl'), controlsHTML(cid, joined) + (el.classList.contains('call-area') ? '<div class="call-resize" data-resize></div>' : '')) && caret) {
    const nb = $('[data-bubble-form] input', el);
    if (nb) { nb.focus({ preventScroll: true }); nb.setSelectionRange(caret[0], caret[1]); }
  }
  const tl = $('.tiles', el);
  if (tl && midChanged) {
    observe(tl);
    fitTiles(tl);
  }
  bindStage(el, cid);
  attachVideos();
  updateSpeaking();
  if (bubble.open && document.activeElement === document.body) $('[data-bubble-form] input', el)?.focus();
}


function elapsed(since) {
  const s = Math.max(0, Math.floor((Date.now() - since) / 1000));
  const hh = Math.floor(s / 3600);
  return `${hh ? hh + ':' : ''}${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}
setInterval(() => $$('.stage-timer[data-since]').forEach((t) => (t.textContent = elapsed(+t.dataset.since))), 1000);

// ---------------------------------------------------------------- voice channel view

export function renderVoiceView(main, c) {
  main.innerHTML = `<div class="voice-stage stage" id="voice-stage" data-cid="${c.id}"></div>`;
  renderInto($('#voice-stage'), c.id, true);
}

// ---------------------------------------------------------------- DM call area

export function renderCallArea(force = false) {
  const el = $('#call-area');
  const c = S.channels[S.view.channel];
  if (!el || !c || !isDMish(c)) return;
  const active = S.calls[c.id] || voiceMembers(c.id).length;
  if (!active) {
    el.innerHTML = '';
    el.className = '';
    el.style.height = '';
    el._sig = null;
    return;
  }
  if (!el.classList.contains('call-area')) {
    el.className = 'call-area stage';
    el.style.height = Math.max(240, Math.min(prefs.callHeight || 380, innerHeight * 0.7)) + 'px';
    bindResize(el);
  }
  renderInto(el, c.id, force);
}

function bindResize(el) {
  el.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('[data-resize]')) return;
    e.preventDefault();
    const startY = e.clientY;
    const startH = el.offsetHeight;
    el.classList.add('resizing');
    const move = (ev) => {
      const hgt = Math.max(200, Math.min(startH + ev.clientY - startY, innerHeight * 0.75));
      el.style.height = hgt + 'px';
    };
    const up = () => {
      el.classList.remove('resizing');
      prefs.callHeight = el.offsetHeight;
      savePrefs();
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  });
}

export function refreshVoice() {
  const vs = $('#voice-stage');
  if (vs) renderInto(vs, vs.dataset.cid);
  renderCallArea();
}

export function attachVideos() {
  for (const v of $$('video[data-video]')) {
    const s = rtc.streamFor(v.dataset.video);
    if (s && v.srcObject?.getTracks()[0] !== s.getTracks()[0]) {
      v.srcObject = s;
      v.play().catch(() => {});
    }
  }
}

// (it runs many times a second while people talk: only the people who started or stopped talking are looked up,
// instead of every picture on screen, which in the official server's member list was hundreds each time; a full
// pass every 2 seconds catches anything drawn again meanwhile)
let wasSpeaking = new Set(), fullAt = 0;
export function updateSpeaking() {
  const now = new Set(rtc.channelId ? [...rtc.speaking.keys()].filter((uid) => S.voice[uid]?.channelId === rtc.channelId) : []);
  if (Date.now() - fullAt > 2000) {
    fullAt = Date.now();
    for (const el of $$('[data-speak]')) { el.classList.toggle('speaking', now.has(el.dataset.speak)); el.classList.toggle('sounding', rtc.sounding?.has(el.dataset.speak) || false); }
  } else {
    for (const uid of new Set([...now, ...wasSpeaking])) {
      if (now.has(uid) === wasSpeaking.has(uid)) continue;
      for (const el of $$(`[data-speak="${CSS.escape(uid)}"]`)) el.classList.toggle('speaking', now.has(uid));
    }
  }
  wasSpeaking = now;
}

// ---------------------------------------------------------------- incoming call

let incomingFor = null;

export function incomingCall() {
  if (S.me?.status === 'dnd') return null;
  return Object.values(S.calls).find((c) => c.ringing.includes(S.me.id) && rtc.channelId !== c.channelId && S.channels[c.channelId]) || null;
}

export function updateIncoming() {
  if (!S.me) return;
  const call = incomingCall();
  const cid = call?.channelId || null;
  // outgoing ring while we wait for others to pick up
  const out = rtc.channelId && S.calls[rtc.channelId]?.ringing.some((u) => u !== S.me.id) && voiceMembers(rtc.channelId).length === 1;
  loopSfx('outgoing', 2600, !!out && !cid);

  if (cid === incomingFor) return syncOverlay();
  incomingFor = cid;
  const old = $('#incoming');
  if (old) { old.classList.add('out'); setTimeout(() => old.remove(), 180); }
  loopSfx('ring', 2600, !!cid);
  if (cid) {
    const c = S.channels[cid];
    const caller = user(call.startedBy);
    const el = h(`<div class="layer" id="incoming"><div class="incoming" style="--c:${esc(bannerColor(caller))}">
      <div class="incoming-glow"></div>
      <div class="incoming-avatar"><span class="ring-pulse"></span><span class="ring-pulse two"></span>${avatar(caller, 88)}</div>
      <div class="incoming-name">${esc(c.type === 'group' ? channelTitle(c) : uname(caller))}</div>
      <div class="incoming-sub">${c.type === 'group' ? `${esc(uname(caller))} is calling…` : `Incoming Call…`}</div>
      <div class="incoming-actions">
        <div><button class="call-btn decline" data-act="decline" data-tip="Decline">${icon('hangup', 26)}</button><kbd>${esc(displayKey(getBind('decline'))) || '&nbsp;'}</kbd></div>
        <div><button class="call-btn video" data-act="accept-video" data-tip="Join with Video">${icon('video', 24)}</button><kbd>&nbsp;</kbd></div>
        <div><button class="call-btn accept" data-act="accept" data-tip="Join Call">${icon('phone', 26)}</button><kbd>${esc(displayKey(getBind('accept'))) || '&nbsp;'}</kbd></div>
      </div>
    </div></div>`);
    el.onclick = (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'accept') acceptCall();
      if (act === 'accept-video') acceptCall(true);
      if (act === 'decline') declineCall();
    };
    $('#layers').append(el);
    window.accordNative?.flash?.();
  }
  syncOverlay();
}

export function acceptCall(video = false) {
  const cid = incomingFor;
  if (!cid) return;
  const c = S.channels[cid];
  navigate(c.serverId || '@me', cid);
  startCall(cid, video);
}
export function declineCall() {
  const cid = incomingFor;
  if (!cid) return;
  req('call:decline', { channelId: cid });
  if (S.calls[cid]) S.calls[cid].ringing = S.calls[cid].ringing.filter((u) => u !== S.me.id);
  updateIncoming();
}

document.addEventListener('keydown', (e) => {
  if (!incomingFor) return;
  if (document.body.classList.contains('recording-keybind')) return;
  if (matchesKey(e, 'accept')) { e.preventDefault(); acceptCall(); }
  else if (matchesKey(e, 'decline')) { e.preventDefault(); declineCall(); }
});
// keep key hints current when keybinds change mid-call
window.addEventListener('accord:keybinds', () => {
  const [dec, , acc] = $$('#incoming kbd');
  if (dec) dec.textContent = displayKey(getBind('decline')) || ' ';
  if (acc) acc.textContent = displayKey(getBind('accept')) || ' ';
  syncOverlay();
});
native?.onOverlayAction?.((a) => {
  if (a === 'accept') acceptCall();
  if (a === 'decline') declineCall();
});

// ---------------------------------------------------------------- native overlay

let overlayQueued = false;
// Labels + key hints the (separate) overlay window should show, in the user's language.
export function overlayText() {
  return {
    lang: LANG,
    text: { incoming: t('Incoming Voice Call'), accept: t('Accept'), decline: t('Decline'), bubble: t('Say something… (disappears in a few seconds)') },
    keys: { accept: displayKey(getBind('accept')), decline: displayKey(getBind('decline')) },
  };
}
export function syncOverlay() {
  if (!native?.setOverlay || overlayQueued) return;
  overlayQueued = true;
  requestAnimationFrame(() => {
    overlayQueued = false;
    if (!S.me) return;
    const call = incomingFor && S.calls[incomingFor];
    let callData = null;
    if (call && prefs.overlayCalls) {
      const c = S.channels[incomingFor];
      const caller = user(call.startedBy);
      callData = { channelId: incomingFor, name: c.type === 'group' ? channelTitle(c) : '@' + caller.username, avatar: new URL(avatarUrl(caller), location.origin).href, color: caller.avatarColor };
    }
    let voiceData = null;
    if (rtc.channelId && S.channels[rtc.channelId]) {
      const c = S.channels[rtc.channelId];
      voiceData = {
        title: c.serverId ? c.name : channelTitle(c),
        members: voiceMembers(rtc.channelId).map((id) => {
          const u = user(id);
          const v = S.voice[id] || {};
          return { id, name: uname(u), avatar: new URL(avatarUrl(u), location.origin).href, color: u.avatarColor, speaking: rtc.speaking.has(id), muted: !!v.muted, deafened: !!v.deafened };
        }),
      };
    }
    native.setOverlay({ enabled: prefs.overlay, pos: prefs.overlayPos, call: callData, voice: voiceData, ...overlayText() });
  });
}
