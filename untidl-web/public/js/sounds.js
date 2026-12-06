// The sound panel (server/sounds.js), a panel over the call as on Discord: a search box and the volume, the most played
// sounds, then yours and each server's, with a rail of pictures to jump between them. In a voice channel or call a tap
// plays a sound for everyone there; outside one it only plays for you. Sounds played by others come here too
// ('sound:play'): each is its own player, so several sound at once. The phone app's call screen has its own list.
import { S, uname } from './state.js';
import { req } from './net.js';
import { rtc } from './rtc.js';
import { $, h, esc, avatar, toast, lsGet, pickFile, prefs, savePrefs } from './util.js';
import { icon } from './icons.js';
import { modal, emojiPicker } from './ui.js';
import { emojiImg } from './emoji.js';
import { t } from './i18n.js';

const UPLOAD_MB = 30;
const CROP_MAX = 15;
// (its own setting, 0 to 1: prefs.soundVolume is the volume of the app's own sounds, 0 to 100, and a player refuses 80)
const volume = () => prefs.panelVolume ?? 0.7;
const playing = new Set();

function hear(url) {
  if (playing.size >= 10) return;
  const a = new Audio(url);
  a.dataset.keep = ''; // (a sound everyone in the call hears: never stopped for being off screen)
  a.volume = volume();
  if (prefs.outputId && a.setSinkId) a.setSinkId(prefs.outputId).catch(() => {});
  playing.add(a);
  const done = () => playing.delete(a);
  a.onended = done;
  a.onerror = () => { done(); toast(t('This sound could not be played.'), 'error'); };
  a.play().catch((e) => { done(); toast(`${t('This sound could not be played.')} (${e.name})`, 'error'); });
}
/** a sound in your call: from someone else, or your own from the phone's panel (the panel here has already played yours) */
const mine = new Set();
export function playSound({ url, by, dur }) {
  showPlaying(by, dur, url);
  if (!rtc.channelId || rtc.deafened) return;
  if (by === S.me?.id && mine.delete(url)) return;
  if (!prefs.soundsOff) hear(url);
}
/** whoever plays a sound gets a yellow ring while it lasts, as the green one when talking */
function showPlaying(uid, dur, url) {
  // (a little longer than the sound: it starts a moment after this)
  const hold = (seconds) => {
    const until = Math.max(rtc.sounding.get(uid) || 0, Date.now() + seconds * 1000 + 400);
    rtc.sounding.set(uid, until);
    window.ReactNativeWebView?.postMessage(JSON.stringify({ type: 'sounding', uid, until }));
  };
  rtc.sounding ||= new Map();
  hold(dur || 3);
  if (!dur) { const a = new Audio(url); a.preload = 'metadata'; a.onloadedmetadata = () => { if (Number.isFinite(a.duration)) hold(a.duration); }; } // (the file itself says how long)
  ringing ||= setInterval(paintRings, 250); // (again and again: a tile drawn anew has lost its ring)
  paintRings();
}
let ringing = null;
function paintRings() {
  const now = Date.now();
  for (const [uid, until] of rtc.sounding) if (until <= now) rtc.sounding.delete(uid);
  document.querySelectorAll('[data-speak]').forEach((el) => el.classList.toggle('sounding', rtc.sounding.has(el.dataset.speak)));
  if (!rtc.sounding.size) { clearInterval(ringing); ringing = null; }
}
/** the crossed-out note: you stop hearing sound panels, yours and everyone's */
export function toggleSoundsOff() {
  prefs.soundsOff = !prefs.soundsOff;
  savePrefs();
  if (prefs.soundsOff) { for (const a of playing) a.pause(); playing.clear(); }
  document.querySelectorAll('[data-act="sounds-off"]').forEach((b) => { b.closest('.cc-group')?.classList.toggle('danger', !!prefs.soundsOff); });
  toast(t(prefs.soundsOff ? 'You no longer hear sound panels.' : 'You hear sound panels again.'));
}

function upload(file, serverId, name, emoji, crop) {
  return new Promise((resolve) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/api/sounds/upload');
    x.setRequestHeader('Authorization', 'Bearer ' + lsGet('accord.token', ''));
    x.setRequestHeader('Content-Type', 'application/octet-stream');
    x.setRequestHeader('X-Sound-Name', encodeURIComponent(name));
    if (emoji) x.setRequestHeader('X-Sound-Emoji', encodeURIComponent(emoji));
    if (serverId) x.setRequestHeader('X-Sound-Server', serverId);
    x.setRequestHeader('X-Sound-Start', crop.start.toFixed(2));
    x.setRequestHeader('X-Sound-Length', (crop.end - crop.start).toFixed(2));
    x.onload = () => { try { resolve(JSON.parse(x.responseText)); } catch { resolve({ error: 'Could not reach the server.' }); } };
    x.onerror = () => resolve({ error: 'Could not reach the server.' });
    x.send(file);
  });
}

async function decode(file) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const buf = await ctx.decodeAudioData(await file.arrayBuffer());
    ctx.close();
    return buf;
  } catch { return null; }
}
const clock = (v) => `${Math.floor(v / 60)}:${(v % 60).toFixed(1).padStart(4, '0')}`;

/**
 * The cropper: the file's sound drawn as bars, and a window over it to drag (or its two ends) to the part to keep, up to
 * 15 seconds. The server cuts it. A file the browser can't read (some videos): the first 15 seconds, with no picture.
 */
function bindCrop(box, file, crop) {
  const url = URL.createObjectURL(file);
  const audio = new Audio(url);
  audio.dataset.keep = '';
  const sel = $('.snd-sel', box), times = $('.snd-times', box), cv = $('canvas', box);
  let total = 0;
  const show = () => {
    sel.style.left = `${(crop.start / total) * 100}%`;
    sel.style.width = `${((crop.end - crop.start) / total) * 100}%`;
    times.textContent = `${clock(crop.start)} – ${clock(crop.end)} · ${(crop.end - crop.start).toFixed(1)} ${t('sec')}`;
  };
  const draw = (buf) => {
    const W = cv.width = cv.clientWidth * devicePixelRatio, H = cv.height = cv.clientHeight * devicePixelRatio;
    const g = cv.getContext('2d'), data = buf.getChannelData(0), bars = Math.floor(W / (3 * devicePixelRatio)), step = Math.max(1, Math.floor(data.length / bars / 40));
    g.fillStyle = 'rgba(255, 255, 255, .55)';
    for (let i = 0; i < bars; i++) {
      let top = 0;
      const from = Math.floor((i / bars) * data.length), to = Math.floor(((i + 1) / bars) * data.length);
      for (let j = from; j < to; j += step) top = Math.max(top, Math.abs(data[j]));
      const b = Math.max(2 * devicePixelRatio, top * H);
      g.fillRect(i * 3 * devicePixelRatio, (H - b) / 2, 2 * devicePixelRatio, b);
    }
  };
  decode(file).then((buf) => {
    if (!box.isConnected) return;
    if (!buf) { box.classList.add('off'); $('.snd-crop-note', box).hidden = false; crop.end = CROP_MAX; return; }
    total = buf.duration;
    crop.end = Math.min(CROP_MAX, total);
    box.classList.add('ready');
    draw(buf);
    show();
  });
  let drag = null;
  const at = (e) => { const r = cv.getBoundingClientRect(); return (Math.max(0, Math.min(r.width, e.clientX - r.left)) / r.width) * total; };
  $('.snd-wave', box).addEventListener('pointerdown', (e) => {
    if (!total) return;
    e.preventDefault();
    e.target.setPointerCapture?.(e.pointerId);
    drag = { kind: e.target.dataset.h || 'move', from: at(e), start: crop.start, end: crop.end };
    audio.pause();
  });
  $('.snd-wave', box).addEventListener('pointermove', (e) => {
    if (!drag) return;
    const now = at(e);
    if (drag.kind === 'l') { crop.start = Math.max(0, Math.min(now, crop.end - 0.3)); crop.end = Math.min(crop.end, crop.start + CROP_MAX); }
    else if (drag.kind === 'r') { crop.end = Math.min(total, Math.max(now, crop.start + 0.3)); crop.start = Math.max(crop.start, crop.end - CROP_MAX); }
    else { const len = drag.end - drag.start; crop.start = Math.max(0, Math.min(total - len, drag.start + now - drag.from)); crop.end = crop.start + len; }
    show();
  });
  $('.snd-wave', box).addEventListener('pointerup', () => { drag = null; });
  audio.ontimeupdate = () => { if (audio.currentTime >= crop.end) audio.pause(); };
  $('[data-listen]', box).onclick = () => {
    if (!audio.paused) return audio.pause();
    audio.volume = volume();
    audio.currentTime = crop.start;
    audio.play().catch((e) => toast(`${t('This sound could not be played.')} (${e.name})`, 'error'));
  };
  return () => { audio.pause(); URL.revokeObjectURL(url); };
}

/** after the file is picked: the part to keep, what it is called and its emoji */
function askDetails(file, serverId, done) {
  let emoji = '', stop = null;
  const crop = { start: 0, end: CROP_MAX };
  modal({
    title: t('Add a sound'), submit: 'Add',
    body: `<div class="snd-crop"><div class="snd-wave"><canvas></canvas><div class="snd-sel"><i data-h="l"></i><i data-h="r"></i></div></div>
        <div class="snd-crop-row"><button type="button" class="btn btn-grey btn-sm" data-listen>${icon('play', 14)} ${t('Listen')}</button><span class="snd-times"></span></div>
        <p class="field-hint snd-crop-note" hidden>${t('This file can only be cut here from its start: the first {n} seconds are kept.', { n: CROP_MAX })}</p></div>
      <label class="field-label">${t('Name')}</label><input class="input" name="name" maxlength="32" required value="${esc(file.name.replace(/\.\w+$/, '').slice(0, 32))}">
      <label class="field-label">${t('Emoji')}</label><button type="button" class="snd-pick" data-emoji>${icon('emoji', 20)}</button>`,
    onClose: () => { stop?.(); if (panel) panel.hidden = false; },
    onOpen: (f) => {
      stop = bindCrop(f.querySelector('.snd-crop'), file, crop);
      const b = f.querySelector('[data-emoji]');
      b.onclick = () => emojiPicker(b, (em) => { emoji = em; b.innerHTML = emojiImg(em, 'snd-emo'); }, { side: 'top', custom: false });
    },
    onSubmit: async (f) => {
      const r = await upload(file, serverId, f.name.value.trim(), emoji, crop);
      if (r.error) return { error: t(r.error) };
      done();
    },
  });
}

let panel = null;
// (a toggle, as the chat next to it: its button, its X or Esc close it, not clicking somewhere else)
const showOpen = () => document.querySelectorAll('[data-act="sounds"]').forEach((b) => b.closest('.cc-group')?.classList.toggle('active', !!panel));
const onKey = (e) => { if (e.key === 'Escape' && !document.querySelector('.modal-layer')) closePanel(); };
function closePanel() {
  document.querySelectorAll('.snd-panel').forEach((el) => el.remove()); // (every one: also from before the app updated)
  panel = null;
  showOpen();
  document.removeEventListener('keydown', onKey, true);
}

/** `anchor`: the button it opens over (from a menu: in the middle of the screen) */
/** Server Settings → Sounds: what the server has, how many it may have, adding and removing */
export async function serverSoundsPage(page, serverId) {
  const r = await req('sounds:list');
  if (r.error) return void (page.innerHTML = `<h2>${t('Sounds')}</h2><p class="field-hint">${esc(t(r.error))}</p>`);
  const s = r.servers.find((x) => x.id === serverId);
  if (!s) return;
  const again = () => serverSoundsPage(page, serverId);
  page.innerHTML = `<h2>${t('Sounds')}</h2>
    <p class="field-hint">${t("Members play these in this server's voice channels from the sound panel. Up to {n} seconds each. Boost levels give more room.", { n: r.seconds })}</p>
    <div class="row-gap snd-head"><b>${s.sounds.length} / ${s.max}</b>${s.sounds.length < s.max ? `<button type="button" class="btn btn-brand btn-sm" data-add>${icon('plus', 16)} ${t('Add a sound')}</button>` : ''}</div>
    <div class="snd-grid">${s.sounds.map((x) => `<span class="snd"><button type="button" class="snd-play" data-hear="${esc(x.url)}">${x.emoji ? emojiImg(x.emoji, 'snd-emo') : `<span class="snd-ic">${icon('music', 18)}</span>`}<span class="snd-name" data-nt>${esc(x.name)}</span></button><button type="button" class="snd-del" data-del="${esc(x.id)}" aria-label="${esc(t('Delete'))}">×</button></span>`).join('') || `<small class="field-hint">${t('No sounds yet.')}</small>`}</div>`;
  page.onclick = async (e) => {
    const h = e.target.closest('[data-hear]');
    if (h) return hear(h.dataset.hear);
    const del = e.target.closest('[data-del]');
    if (del) {
      const x = await req('sound:delete', { id: del.dataset.del, serverId });
      if (x.error) toast(t(x.error), 'error');
      return again();
    }
    if (!e.target.closest('[data-add]')) return;
    const [file] = await pickFile('audio/*,video/*', false);
    if (!file) return;
    if (file.size > UPLOAD_MB * 1048576) return toast(t('Sound files can be up to 30 MB.'), 'error');
    askDetails(file, serverId, again);
  };
}

export async function openSounds(anchor) {
  if (document.querySelector('.snd-panel')) return closePanel();
  let list = await req('sounds:list');
  if (list.error) return toast(t(list.error), 'error');
  let q = '';
  let showVol = false;
  const shut = new Set();
  const here = () => S.servers[S.channels[rtc.channelId]?.serverId]?.id || S.view.guild;

  // (a server's sounds: only in its own voice channels, unless you have Tide Pro; shown dimmed elsewhere)
  const locked = (serverId) => !!serverId && !!rtc.channelId && !list.anywhere && serverId !== S.channels[rtc.channelId]?.serverId;
  const tile = (x, serverId, canDelete) => `<span class="snd ${locked(serverId) ? 'locked' : ''}"><button type="button" class="snd-play" data-play="${esc(x.id)}" data-url="${esc(x.url)}" data-srv="${esc(serverId)}">${x.emoji ? emojiImg(x.emoji, 'snd-emo') : `<span class="snd-ic">${icon('music', 18)}</span>`}<span class="snd-name" data-nt>${esc(x.name)}</span></button>${canDelete ? `<button type="button" class="snd-del" data-del="${esc(x.id)}" data-srv="${esc(serverId)}" aria-label="${esc(t('Delete'))}">×</button>` : ''}</span>`;
  const section = (key, pic, title, sounds, { max, serverId = '', manage = false, top = false }) => {
    const found = q ? sounds.filter((x) => x.name.toLocaleLowerCase('tr').includes(q)) : sounds;
    if (q && !found.length) return '';
    const open = !shut.has(key) || q;
    return `<section data-sec="${esc(key)}"><h4 class="snd-h"><button type="button" class="snd-fold" data-fold="${esc(key)}">${pic}<span class="snd-title" data-nt>${esc(title)}</span>${icon(open ? 'chevronDown' : 'chevronRight', 16)}</button>
      ${top ? '' : `<small>${sounds.length} / ${max}</small>`}${manage && sounds.length < max && !q ? `<button type="button" class="snd-add" data-add="${esc(serverId)}" aria-label="${esc(t('Add a sound'))}" data-tip="${esc(t('Add a sound'))}">${icon('plus', 16)}</button>` : ''}</h4>
      ${open ? `<div class="snd-grid">${found.map((x) => tile(x, x.srv ?? serverId, manage && !top)).join('') || `<small class="field-hint">${t('No sounds yet.')}</small>`}</div>` : ''}</section>`;
  };
  const srvPic = (x, n = 18) => (x.icon || S.servers[x.id]?.icon ? `<img class="snd-pic" src="${esc(x.icon || S.servers[x.id].icon)}" alt="" style="width:${n}px;height:${n}px">` : `<span class="snd-pic txt" style="width:${n}px;height:${n}px">${esc(x.name.slice(0, 1))}</span>`);
  const usable = () => list.servers.filter((s) => s.sounds.length); // (a server's are added in its settings)
  const best = () => {
    const s = usable().find((x) => x.id === here()) || usable().find((x) => x.sounds.length);
    const top = s ? s.sounds.filter((x) => x.plays).sort((a, b) => b.plays - a.plays).slice(0, 3).map((x) => ({ ...x, srv: s.id })) : [];
    return top.length ? section('top', icon('star', 18), t('Top sounds in {name}', { name: s.name }), top, { top: true }) : '';
  };
  const rail = () => `${list.servers.some((s) => s.sounds.some((x) => x.plays)) ? `<button type="button" data-jump="top" aria-label="${esc(t('Top sounds'))}">${icon('star', 22)}</button>` : ''}
    <button type="button" data-jump="me" data-tip="${esc(uname(S.me))}">${avatar(S.me, 34)}</button>
    ${usable().map((s) => `<button type="button" data-jump="${esc(s.id)}" data-tip="${esc(s.name)}">${srvPic(s, 34)}</button>`).join('')}`;
  const sections = () => `${q ? '' : best()}${section('me', avatar(S.me, 18), t('My sounds'), list.mine, { max: list.max, manage: true })}
    ${q ? '' : `<p class="field-hint snd-limits">${t('You can have {n} sounds of your own. Servers: 1, then 3, 10 and 15 with boost levels.', { n: list.max })}</p>`}
    ${usable().map((s) => section(s.id, srvPic(s), s.name, s.sounds, { max: s.max, serverId: s.id, manage: s.manage })).join('')}`;

  panel = h(`<div class="popout snd-panel">
    <div class="snd-top"><label class="snd-search">${icon('search', 18)}<input data-q placeholder="${esc(t('Find the perfect sound'))}" spellcheck="false" autocomplete="off"></label><button type="button" class="snd-volbtn" data-volbtn aria-label="${esc(t('Volume'))}">${icon('volume', 22)}</button><button type="button" class="snd-volbtn" data-closepanel aria-label="${esc(t('Close'))}">${icon('close', 22)}</button></div>
    <label class="snd-vol" hidden><input type="range" min="0" max="100" value="${Math.round(volume() * 100)}" data-vol aria-label="${esc(t('Volume'))}"></label>
    <div class="snd-main"><nav class="snd-rail">${rail()}</nav><div class="snd-list">${sections()}</div></div>
    ${rtc.channelId ? '' : `<div class="snd-note">${t('Join a voice channel or a call to play sounds for everyone.')}</div>`}
  </div>`);
  $('#layers').append(panel);
  const body = $('.snd-list', panel);
  const redraw = () => { body.innerHTML = sections(); $('.snd-rail', panel).innerHTML = rail(); };
  const reload = async () => {
    const r = await req('sounds:list');
    if (!r.error) list = r;
    if (panel) redraw();
  };

  if (anchor?.getBoundingClientRect && !document.body.classList.contains('mobile')) {
    const b = anchor.getBoundingClientRect(), W = panel.offsetWidth, H = panel.offsetHeight;
    panel.style.left = `${Math.max(8, Math.min(innerWidth - W - 8, b.left + b.width / 2 - W / 2))}px`;
    panel.style.top = `${Math.max(8, b.top - H - 10)}px`;
  } else if (!document.body.classList.contains('mobile')) {
    panel.style.left = `${(innerWidth - panel.offsetWidth) / 2}px`;
    panel.style.top = `${Math.max(8, (innerHeight - panel.offsetHeight) / 2)}px`;
  }
  showOpen();
  setTimeout(() => document.addEventListener('keydown', onKey, true));
  if (!document.body.classList.contains('mobile')) $('[data-q]', panel).focus();

  panel.addEventListener('input', (e) => {
    if (e.target.matches('[data-q]')) { q = e.target.value.trim().toLocaleLowerCase('tr'); body.innerHTML = sections(); }
    if (e.target.matches('[data-vol]')) { prefs.panelVolume = +e.target.value / 100; savePrefs(); }
  });
  panel.addEventListener('click', async (e) => {
    if (e.target.closest('[data-closepanel]')) return closePanel();
    if (e.target.closest('[data-volbtn]')) { showVol = !showVol; $('.snd-vol', panel).hidden = !showVol; return; }
    const fold = e.target.closest('[data-fold]');
    if (fold) { const k = fold.dataset.fold; if (shut.has(k)) shut.delete(k); else shut.add(k); body.innerHTML = sections(); return; }
    const jump = e.target.closest('[data-jump]');
    if (jump) return $(`[data-sec="${CSS.escape(jump.dataset.jump)}"]`, body)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const del = e.target.closest('[data-del]');
    if (del) {
      const r = await req('sound:delete', { id: del.dataset.del, serverId: del.dataset.srv || null });
      if (r.error) toast(t(r.error), 'error');
      return reload();
    }
    const add = e.target.closest('[data-add]');
    if (add) {
      const [file] = await pickFile('audio/*,video/*', false);
      if (!file) return;
      if (file.size > UPLOAD_MB * 1048576) return toast(t('Sound files can be up to 30 MB.'), 'error');
      panel.hidden = true; // (the dialog on its own, not under the panel)
      return askDetails(file, add.dataset.add, reload);
    }
    const p = e.target.closest('[data-play]');
    if (!p) return;
    if (!rtc.channelId) return hear(p.dataset.url);
    if (p.closest('.locked')) return toast(t("A server's sounds work in its own voice channels. With Tide Pro they work anywhere."), 'error');
    // (it plays for you at once, right on the tap, where the browser surely allows it; the server's message then changes nothing)
    const url = p.dataset.url;
    mine.add(url);
    if (!rtc.deafened && !prefs.soundsOff) hear(url);
    const r = await req('sound:play', { id: p.dataset.play, serverId: p.dataset.srv || null });
    if (r.error) { mine.delete(url); toast(t(r.error), 'error'); }
  });
}
