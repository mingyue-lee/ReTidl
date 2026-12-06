// Stories: a photo or a short video your friends can see for 24 hours (the rules are in server/stories.js).
//   the row of circles at the top of Home · the editor (photo, filter, text, GIF stickers, mentions) · the viewer
import { S, uname, friendsList, nameHTML, tickHTML } from './state.js';
import { req } from './net.js';
import { $, $$, h, esc, avatar, toast, pickFile, readImage, lsGet } from './util.js';
import { icon } from './icons.js';
import { modal, menu, confirmModal } from './ui.js';
import { t } from './i18n.js';
import { gifPicker, gifSrc } from './gifs.js';

const APPLE = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) || (/Safari\//.test(navigator.userAgent) && !/Chrome|Chromium|Android|Edg\//.test(navigator.userAgent));
const W = 1080, H = 1920;          // the picture a story is saved as (9:16)
const SHOW_MS = 6000;              // how long one story stays up in the viewer
export const FILTERS = [['none', 'Normal', ''], ['bw', 'B&W', 'grayscale(1)'], ['warm', 'Warm', 'sepia(.35) saturate(1.3)'], ['cool', 'Cool', 'hue-rotate(-12deg) saturate(1.15) brightness(1.03)'],
  ['vivid', 'Vivid', 'saturate(1.6) contrast(1.08)'], ['fade', 'Faded', 'contrast(.85) brightness(1.1) saturate(.8)'], ['dark', 'Moody', 'brightness(.8) contrast(1.2)']];
export const TEXT_COLORS = ['#ffffff', '#000000', '#f23f43', '#f0b232', '#a78bfa', '#4c8dff', '#eb459e'];

const videoSeconds = () => S.me?.sub?.perks?.storySec || 30; // a longer video is cut here by the server (more with a supporter tier)
const VIDEO_MAX_MB = 60;
const filterCssOf = (f) => (f ? `${FILTERS.find(([k]) => k === f.name)?.[2] || ''} brightness(${f.bright / 100}) contrast(${f.contrast / 100})`.trim() : '');
let soundOff = false;              // the viewer's sound button, remembered while the app is open
const MUSIC_PHOTO_MS = 15000;      // a photo story with a song stays up this long (the part of the song you picked)
export const PREVIEW_SEC = 30;            // Deezer's previews are 30 seconds
export const mmss = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
/**
 * The chosen part of a song, looping: plays from `start` for `len` seconds, again and again (the story's song in
 * the editor and in the viewer). Through /musicpreview, so Deezer never sees who is listening.
 */
const songs = new Set(); // (every song player made, so they can all be stopped at once: pauseSongs)
/** stops every song playing (the phone app closed the screen it was in) */
export function pauseSongs() { for (const a of songs) if (!a.paused) a.pause(); }
// What a song was started in (a clip, a story, a pop-up, the live screen): when that is gone or not on screen any
// more, the song stops (checked every second). Given to play(); without one, the window on top when it started.
const onScreen = (el) => !!el && el.isConnected && el.getClientRects().length > 0 && (() => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; })();
const topWindow = () => [...document.querySelectorAll('.lv-screen, .layer, .sv-screen, .story-viewer')].filter((x) => x.isConnected).pop() || null;
setInterval(() => { for (const a of songs) if (!a.paused && a._owner && !onScreen(a._owner)) a.pause(); }, 1000);
export function songPlayer() {
  const a = new Audio();
  a.dataset.song = '';
  songs.add(a);
  a.preload = 'auto';
  let m = null, len = 15;
  a.addEventListener('timeupdate', () => { if (m && a.currentTime >= Math.min(PREVIEW_SEC, m.start + len) - 0.05) a.currentTime = m.start; });
  a.addEventListener('ended', () => { if (m) { a.currentTime = m.start; a.play().catch(() => {}); } });
  return {
    set(song, seconds) {
      m = song; len = Math.max(1, seconds || 15);
      if (!m) { a.pause(); a.removeAttribute('src'); return; }
      const src = `/musicpreview/${m.id}.mp3`;
      if (!a.src.endsWith(src)) a.src = src;
      a.volume = m.volume ?? 0.8;
    },
    play(fromStart = false, owner = null) {
      if (!m) return;
      a._owner = owner || topWindow() || a._owner || null;
      const at = m.start;
      // (a jump before the song has loaded can be ignored by the browser: then it jumps once it knows the song)
      const seek = () => { if (m && (fromStart || a.currentTime < m.start || a.currentTime > m.start + len)) a.currentTime = at; };
      if (a.readyState >= 1) seek(); else a.addEventListener('loadedmetadata', seek, { once: true });
      a.play().catch(() => {});
    },
    pause() { a.pause(); },
    volume(v) { a.volume = v; },
    mute(on) { a.muted = on; },
    stop() { a.pause(); m = null; a.removeAttribute('src'); },
  };
}
/** pick a song (Deezer search; nothing typed: what is popular) */
export function songPicker() {
  return new Promise((resolve) => {
    let picked = null, list = [], timer = 0, seq = 0;
    const preview = songPlayer();
    modal({
      title: 'Add Music', cls: 'song-pick-modal', footer: false,
      body: `<input class="input" name="q" placeholder="${t('Search for a song or artist')}" autocomplete="off"><div class="song-pick-list"><div class="field-hint">${t('Loading…')}</div></div><p class="field-hint">${t('Songs and 30-second previews from Deezer.')}</p>`,
      onOpen: (f, api) => {
        const box = f.querySelector('.song-pick-list');
        const draw = () => {
          box.innerHTML = list.map((s, i) => `<div class="song-pick" data-pick="${i}">${s.icon ? `<img src="${esc(s.icon)}" alt="">` : `<span class="sp-art">${icon('music', 18)}</span>`}<span class="sp-text"><b data-nt>${esc(s.name)}</b><small data-nt>${esc(s.artist)}</small></span><button type="button" class="sp-play" data-play="${i}" aria-label="${t('Listen')}">${icon('play', 16)}</button></div>`).join('')
            || `<div class="field-hint">${t('No songs found.')}</div>`;
        };
        const search = async (q) => {
          const my = ++seq;
          const r = await req('music:search', { q });
          if (my !== seq) return;
          list = r.music || [];
          draw();
        };
        f.q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => search(f.q.value.trim()), 300); });
        f.addEventListener('click', (e) => {
          const pl = e.target.closest('[data-play]');
          if (pl) { const s = list[+pl.dataset.play]; preview.set({ ...s, start: 0, volume: 0.8 }, PREVIEW_SEC); return preview.play(true); }
          const row = e.target.closest('[data-pick]');
          if (row) { picked = list[+row.dataset.pick]; api.close(); }
        });
        search('');
        setTimeout(() => f.q.focus(), 50);
      },
      onClose: () => { preview.stop(); resolve(picked); },
    });
  });
}

let groups = [];
let onChange = () => {};

/** load everyone's stories and redraw whatever shows them */
export async function loadStories() {
  const r = await req('stories:list');
  if (!r.error) { groups = r.groups; onChange(); }
}
export function bindStories(sock, redraw) {
  onChange = redraw;
  sock.on('stories:new', loadStories);
  sock.on('story:failed', ({ reason }) => toast(t('Your story video could not be prepared.') + ' ' + t(reason || ''), 'error'));
}

/** the row at the top of Home: "your story" and every friend who has one up */
export function storiesBarHTML() {
  const mine = groups.find((g) => g.user.id === S.me.id);
  const others = groups.filter((g) => g.user.id !== S.me.id);
  const ring = (g) => `<button class="story-ring ${g.stories.some((x) => !x.seen) ? 'new' : ''}" data-act="story-open" data-uid="${g.user.id}" data-tip="${esc(uname(g.user))}" data-tip-pos="bottom">${avatar(g.user, 44, { frame: false })}<span data-nt>${esc(uname(g.user))}</span></button>`;
  return `<div class="stories-bar">
    <button class="story-ring ${mine ? 'mine' : 'add'}" data-act="${mine ? 'story-open' : 'story-new'}" data-uid="${S.me.id}">${avatar(S.me, 44, { frame: false })}${mine ? '' : `<i>${icon('plus', 14)}</i>`}<span>${t('Your story')}</span></button>
    ${mine ? `<button class="story-ring add only-plus" data-act="story-new" data-tip="${t('Add to your story')}" data-tip-pos="bottom"><b>${icon('plus', 22)}</b><span>${t('Add')}</span></button>` : ''}
    ${others.map(ring).join('')}
  </div>`;
}

// ---------------------------------------------------------------- editor

export async function openStoryEditor() {
  const [file] = await pickFile('image/*,video/*', false, { aspect: 9 / 16, title: 'Crop Story Photo' });
  if (!file) return;
  // a video stays a video: it plays in the editor, and what is added to it is laid over it
  const isVideo = file.type.startsWith('video/') || /\.(mp4|mov|webm|mkv|m4v|3gp)$/i.test(file.name);
  let img = null, vid = null;
  if (isVideo) {
    if (file.size > VIDEO_MAX_MB * 1048576) return toast(t('Videos can be up to {n} MB.', { n: VIDEO_MAX_MB }), 'error');
    vid = document.createElement('video');
    vid.className = 'se-video';
    vid.muted = true; vid.loop = true; vid.playsInline = true; vid.autoplay = true;
    vid.src = URL.createObjectURL(file);
  } else {
    let photo;
    try { photo = await readImage(file, 1920, { keepGifUnder: 0 }); } catch { return toast(t('That file is not a picture we can read.'), 'error'); }
    img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = photo.url; }).catch(() => null);
    if (!img) return toast(t('That file is not a picture we can read.'), 'error');
  }

  const st = { filter: 'none', bright: 100, contrast: 100, items: [], sel: null, music: null, videoVolume: 1 };
  const song = songPlayer();
  // (how long the song plays before it starts over: as long as the video, or 15 seconds with a photo)
  const songLen = () => (vid ? Math.min(PREVIEW_SEC, vid.duration || 15) : MUSIC_PHOTO_MS / 1000);
  const filterCss = () => `${FILTERS.find(([k]) => k === st.filter)[2]} brightness(${st.bright / 100}) contrast(${st.contrast / 100})`.trim();
  const el = h(`<div class="layer story-layer"><div class="story-edit">
    <div class="se-stage"><canvas width="${W}" height="${H}"></canvas><div class="se-items"></div><div class="se-hint">${t('Drag things to move them. Tap one to change or remove it.')}</div></div>
    <div class="se-tools">
      <div class="se-row se-top"><button class="btn-link" data-se="cancel">${t('Cancel')}</button><b>${t('New Story')}</b><button class="btn btn-brand btn-sm" data-se="post">${t('Share Story')}</button></div>
      <label class="field-label">${t('Filter')}</label>
      <div class="se-filters">${FILTERS.map(([k, name]) => `<button class="${k === 'none' ? 'on' : ''}" data-filter="${k}">${t(name)}</button>`).join('')}</div>
      <label class="field-label">${t('Brightness')}</label><input type="range" min="50" max="150" value="100" data-range="bright">
      <label class="field-label">${t('Contrast')}</label><input type="range" min="50" max="150" value="100" data-range="contrast">
      <label class="field-label">${t('Add')}</label>
      <div class="se-row"><button class="btn btn-grey btn-sm" data-se="text">${icon('edit', 16)} ${t('Text')}</button><button class="btn btn-grey btn-sm" data-se="gif" data-keep-popout>GIF</button><button class="btn btn-grey btn-sm" data-se="mention">${icon('at', 16)} ${t('Mention')}</button><button class="btn btn-grey btn-sm" data-se="music">${icon('music', 16)} ${t('Music')}</button></div>
      <div class="se-sel" hidden></div>
      <div class="se-music" hidden></div>
      <p class="field-hint">${t('Your friends can see it for 24 hours.')}${isVideo ? ' ' + t('Videos can be up to {n} seconds; a longer one is cut.', { n: videoSeconds() }) : ''}</p>
      <div class="se-progress" hidden><i></i></div>
    </div></div></div>`);
  $('#layers').append(el);
  const canvas = $('canvas', el), ctx = canvas.getContext('2d'), itemsEl = $('.se-items', el), selEl = $('.se-sel', el);

  // the photo fills the 9:16 frame (cropped at the sides or top/bottom as needed)
  const drawPhoto = (c = ctx, filter = true) => {
    if (vid) { vid.style.filter = filterCss(); return; }
    const s = Math.max(W / img.width, H / img.height);
    c.save();
    c.fillStyle = '#000';
    c.fillRect(0, 0, W, H);
    if (filter) c.filter = filterCss();
    c.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s);
    c.restore();
  };
  // an item is shown as an element over the canvas; x, y (its centre) and size are parts of the frame
  const itemHTML = (it, i) => {
    const pos = `left:${it.x * 100}%;top:${it.y * 100}%;`;
    if (it.type === 'gif') return `<img class="se-item ${st.sel === i ? 'sel' : ''}" data-i="${i}" src="${esc(gifSrc(it.url))}" style="${pos}width:${it.w * 100}%" draggable="false" alt="">`;
    return `<span class="se-item se-text ${it.type === 'mention' ? 'se-mention' : ''} ${st.sel === i ? 'sel' : ''}" data-i="${i}" style="${pos}font-size:${it.size * 100}cqw;color:${it.color}" data-nt>${esc(it.type === 'mention' ? '@' + it.name : it.text)}</span>`;
  };
  const redraw = () => {
    itemsEl.innerHTML = st.items.map(itemHTML).join('');
    $('.se-hint', el).hidden = st.items.length > 0;
    const it = st.items[st.sel];
    selEl.hidden = !it;
    if (!it) return;
    selEl.innerHTML = `<label class="field-label">${t(it.type === 'gif' ? 'This GIF' : it.type === 'mention' ? 'This mention' : 'This text')}</label>
      ${it.type === 'text' ? `<input class="input" data-it="text" maxlength="60" value="${esc(it.text)}">` : ''}
      ${it.type !== 'gif' ? `<div class="se-colors">${TEXT_COLORS.map((c) => `<button data-color="${c}" class="${c === it.color ? 'on' : ''}" style="background:${c}" aria-label="${c}"></button>`).join('')}</div>` : ''}
      <label class="field-label">${t('Size')}</label><input type="range" data-it="size" min="${it.type === 'gif' ? 15 : 3}" max="${it.type === 'gif' ? 90 : 14}" value="${Math.round((it.type === 'gif' ? it.w : it.size) * 100)}">
      <button class="btn-link danger" data-se="remove">${t('Remove')}</button>`;
  };
  // (each new thing lands a little lower than the last, so they do not sit on top of each other)
  const add = (it) => { st.items.push({ x: 0.5, y: 0.3 + 0.1 * (st.items.length % 5), ...it }); st.sel = st.items.length - 1; redraw(); };
  const close = () => { song.stop(); el.remove(); document.removeEventListener('keydown', onKey, true); if (vid) { vid.pause(); URL.revokeObjectURL(vid.src); } };
  // the song: which one, which part of it, how loud it is and how loud the video's own sound is
  const musicEl = $('.se-music', el);
  const renderMusic = () => {
    const m = st.music;
    musicEl.hidden = !m;
    if (!m) return;
    const maxStart = Math.max(0, PREVIEW_SEC - songLen());
    musicEl.innerHTML = `<label class="field-label">${t('Music')}</label>
      <div class="se-song">${m.icon ? `<img src="${esc(m.icon)}" alt="">` : `<span class="sp-art">${icon('music', 18)}</span>`}<span class="sp-text"><b data-nt>${esc(m.name)}</b><small data-nt>${esc(m.artist)}</small></span>
        <button type="button" class="btn-link" data-se="music">${t('Change')}</button><button type="button" class="btn-link danger" data-se="music-rm">${t('Remove')}</button></div>
      <label class="field-label">${t('Part of the song')} <span class="se-time">${mmss(m.start)} – ${mmss(Math.min(PREVIEW_SEC, m.start + songLen()))}</span></label>
      <input type="range" data-music="start" min="0" max="${maxStart}" step="0.5" value="${m.start}" ${maxStart ? '' : 'disabled'}>
      <label class="field-label">${t('Song volume')}</label><input type="range" data-music="volume" min="0" max="100" value="${Math.round(m.volume * 100)}">
      ${vid ? `<label class="field-label">${t('Video sound')}</label><input type="range" data-music="videoVolume" min="0" max="100" value="${Math.round(st.videoVolume * 100)}">` : ''}`;
  };
  const startSong = () => {
    song.set(st.music, songLen());
    if (vid) { vid.muted = !st.music || st.videoVolume === 0; vid.volume = st.videoVolume; vid.currentTime = 0; vid.play().catch(() => {}); }
    song.play(true);
  };
  if (vid) { canvas.hidden = true; canvas.before(vid); vid.play().catch(() => {}); }
  const onKey = (e) => { if (e.key === 'Escape' && !$('.modal-layer') && !$('.popout')) { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  drawPhoto();

  // dragging
  let drag = null;
  itemsEl.addEventListener('pointerdown', (e) => {
    const node = e.target.closest('.se-item');
    if (!node) { st.sel = null; return redraw(); }
    const i = +node.dataset.i;
    st.sel = i;
    drag = { i, box: itemsEl.getBoundingClientRect() };
    redraw();
    e.preventDefault();
  });
  window.addEventListener('pointermove', (e) => {
    if (!drag || !el.isConnected) return;
    const it = st.items[drag.i];
    it.x = Math.max(0.03, Math.min(0.97, (e.clientX - drag.box.left) / drag.box.width));
    it.y = Math.max(0.03, Math.min(0.97, (e.clientY - drag.box.top) / drag.box.height));
    const node = $(`.se-item[data-i="${drag.i}"]`, itemsEl);
    if (node) { node.style.left = it.x * 100 + '%'; node.style.top = it.y * 100 + '%'; }
  });
  window.addEventListener('pointerup', () => { drag = null; });

  el.addEventListener('input', (e) => {
    const r = e.target.dataset.range;
    if (r) { st[r] = +e.target.value; drawPhoto(); }
    const mu = e.target.dataset.music;
    if (mu && st.music) {
      const v = +e.target.value;
      if (mu === 'start') { st.music.start = v; const tm = $('.se-time', musicEl); if (tm) tm.textContent = `${mmss(v)} – ${mmss(Math.min(PREVIEW_SEC, v + songLen()))}`; }
      if (mu === 'volume') { st.music.volume = v / 100; song.volume(st.music.volume); }
      if (mu === 'videoVolume' && vid) { st.videoVolume = v / 100; vid.volume = st.videoVolume; vid.muted = st.videoVolume === 0; }
      return;
    }
    const it = st.items[st.sel];
    if (!it) return;
    if (e.target.dataset.it === 'text') { it.text = e.target.value; const n = $(`.se-item[data-i="${st.sel}"]`, itemsEl); if (n) n.textContent = it.text; }
    if (e.target.dataset.it === 'size') { const v = +e.target.value / 100; if (it.type === 'gif') it.w = v; else it.size = v; const n = $(`.se-item[data-i="${st.sel}"]`, itemsEl); if (n) { if (it.type === 'gif') n.style.width = v * 100 + '%'; else n.style.fontSize = v * 100 + 'cqw'; } }
  });
  el.addEventListener('change', (e) => { if (e.target.dataset.music === 'start' && st.music) startSong(); });
  el.addEventListener('click', async (e) => {
    const f = e.target.closest('[data-filter]');
    if (f) { st.filter = f.dataset.filter; $$('[data-filter]', el).forEach((b) => b.classList.toggle('on', b === f)); return drawPhoto(); }
    const col = e.target.closest('[data-color]');
    if (col && st.items[st.sel]) { st.items[st.sel].color = col.dataset.color; return redraw(); }
    const act = e.target.closest('[data-se]')?.dataset.se;
    if (act === 'cancel') return close();
    if (act === 'music') {
      song.pause();
      const s = await songPicker();
      if (s) st.music = { id: s.id, name: s.name, artist: s.artist, icon: s.icon, start: 0, volume: st.music?.volume ?? 0.8 };
      renderMusic();
      if (st.music) startSong();
      return;
    }
    if (act === 'music-rm') { st.music = null; song.stop(); if (vid) vid.muted = true; return renderMusic(); }
    if (act === 'remove') { st.items.splice(st.sel, 1); st.sel = null; return redraw(); }
    if (act === 'text') { add({ type: 'text', text: t('Your text'), color: '#ffffff', size: 0.07 }); const inp = $('[data-it=text]', selEl); inp?.focus(); inp?.select(); return; }
    if (act === 'gif') {
      if (st.items.filter((x) => x.type === 'gif').length >= 5) return toast(t('A story can have up to 5 GIFs.'), 'error');
      return gifPicker(e.target.closest('[data-se]'), (g) => add({ type: 'gif', url: g.url, w: 0.4, ratio: (g.h || 1) / (g.w || 1) }));
    }
    if (act === 'mention') {
      const friends = friendsList().filter(Boolean);
      if (!friends.length) return toast(t('Add friends to mention them.'));
      const r = e.target.closest('[data-se]').getBoundingClientRect();
      return menu(r.left, r.top - 8, friends.slice(0, 40).map((u) => ({ html: `<div class="ctx-item">${avatar(u, 20)}<span data-nt>${esc(uname(u))}${tickHTML(u)}</span></div>`, bind: (n) => (n.onclick = () => { n.closest('.ctx-menu')?.remove(); if (st.items.filter((x) => x.type === 'mention').length < 5) add({ type: 'mention', userId: u.id, name: uname(u), color: '#ffffff', size: 0.055 }); }) })));
    }
    if (act === 'post') {
      const btn = e.target.closest('[data-se]');
      btn.disabled = true;
      // bake the photo, its filter and every piece of text into one picture; GIFs and mentions travel beside it
      const out = document.createElement('canvas');
      out.width = W; out.height = H;
      const c = out.getContext('2d');
      if (!vid) drawPhoto(c);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      for (const it of st.items) {
        if (it.type === 'gif') continue;
        const text = it.type === 'mention' ? '@' + it.name : it.text;
        if (!text.trim()) continue;
        const px = it.size * W;
        c.font = `800 ${px}px Inter, system-ui, sans-serif`;
        const x = it.x * W, y = it.y * H;
        if (it.type === 'mention') { // a pill behind the name, so it reads as something to tap
          const w = c.measureText(text).width + px * 0.9;
          c.fillStyle = 'rgba(0,0,0,.55)';
          c.beginPath(); c.roundRect(x - w / 2, y - px * 0.75, w, px * 1.5, px * 0.75); c.fill();
        } else { c.lineWidth = px * 0.14; c.lineJoin = 'round'; c.strokeStyle = it.color === '#000000' ? 'rgba(255,255,255,.85)' : 'rgba(0,0,0,.6)'; c.strokeText(text, x, y); }
        c.fillStyle = it.color;
        c.fillText(text, x, y);
      }
      const extras = {
        stickers: st.items.filter((x) => x.type === 'gif').map((x) => ({ url: x.url, x: x.x, y: x.y, w: x.w, ratio: x.ratio })),
        ...(st.music ? { music: st.music } : {}), ...(vid ? { videoVolume: st.videoVolume } : {}),
        mentions: st.items.filter((x) => x.type === 'mention').map((x) => ({ userId: x.userId, x: x.x, y: x.y })),
      };
      let r;
      if (vid) {
        // the video goes up first (with a progress bar), then the story is made from it
        const bar = $('.se-progress', el);
        bar.hidden = false;
        const up = await sendVideo(file, (p) => { bar.firstElementChild.style.width = Math.round(p * 100) + '%'; });
        bar.hidden = true;
        r = up.error ? up : await req('story:post', {
          videoId: up.videoId, filter: { name: st.filter, bright: st.bright, contrast: st.contrast },
          overlay: st.items.some((x) => x.type !== 'gif') ? out.toDataURL('image/png') : null, ...extras,
        });
      } else r = await req('story:post', { image: out.toDataURL('image/jpeg', 0.86), ...extras });
      btn.disabled = false;
      if (r.error) return toast(t(r.error), 'error');
      toast(t(r.processing ? 'Your video is being prepared. It shows in your story when it is ready.' : 'Your story is up for 24 hours.'));
      close();
      loadStories();
    }
  });
}

/** the video goes up as the body of a plain request (like a clip), so there is a progress bar */
function sendVideo(file, onProgress) {
  return new Promise((resolve) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/api/stories/upload');
    x.setRequestHeader('Authorization', 'Bearer ' + lsGet('accord.token', ''));
    x.setRequestHeader('Content-Type', 'application/octet-stream');
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    x.onload = () => { try { resolve(JSON.parse(x.responseText)); } catch { resolve({ error: 'Could not reach the server.' }); } };
    x.onerror = () => resolve({ error: 'Could not reach the server.' });
    x.send(file);
  });
}

// ---------------------------------------------------------------- viewer

const ago = (ts) => { const m = Math.max(0, Math.floor((Date.now() - ts) / 60000)); return m < 1 ? t('now') : m < 60 ? t('{n}m', { n: m }) : t('{n}h', { n: Math.floor(m / 60) }); };

/** open the viewer on one story (from a shared link or a card in a chat) */
export async function openStoryById(id) {
  await loadStories();
  const g = groups.find((x) => x.stories.some((y) => y.id === id));
  if (!g) return toast(t('That story is gone, or you cannot see it.'), 'error');
  openStories(g.user.id, id);
}

/** Story links in a chat become a small card; a click opens the story (if you are allowed to see it). */
const peeks = new Map();
export async function fillStoryEmbeds(root = document) {
  for (const el of $$('.story-embed:not(.filled)', root)) {
    el.classList.add('filled');
    const id = el.dataset.storyId;
    let r = peeks.get(id);
    if (!r) { r = await req('story:peek', { id }); peeks.set(id, r); setTimeout(() => peeks.delete(id), 60000); }
    el.innerHTML = r.error
      ? `<div class="ce-text"><small>${icon('clock', 14)} ${t(el.classList.contains('mini') ? 'This story is no longer up.' : 'That story is gone, or you cannot see it.')}</small></div>`
      : `<button type="button" class="ce-media story-thumb" data-act="open-story" data-story-id="${esc(id)}">${r.thumb ? `<img src="${esc(r.thumb)}" alt="" loading="lazy">` : ''}</button>
        <div class="ce-text"><div class="ce-user">${avatar(r.user, 20)}<b data-nt>${nameHTML(r.user)}</b></div><small>${icon('clock', 14)} ${t('Story')}</small></div>`;
  }
}

export function openStories(userId, startId = null) {
  let gi = groups.findIndex((g) => g.user.id === userId);
  if (gi < 0) return;
  let si = Math.max(0, groups[gi].stories.findIndex((x) => (startId ? x.id === startId : !x.seen)));
  if (!startId && groups[gi].stories.every((x) => x.seen)) si = 0;
  const el = h(`<div class="layer story-layer"><div class="story-view">
    <div class="sv-bars"></div>
    <div class="sv-head"><button class="sv-user" data-sv="profile"></button><span class="grow"></span><button data-sv="mute" aria-label="${t('Sound')}" hidden></button><button data-sv="menu" aria-label="${t('More')}">${icon('more', 22)}</button><button data-sv="close" aria-label="${t('Close')}">${icon('close', 24)}</button></div>
    <div class="sv-stage"><div class="sv-media"></div><div class="sv-items"></div><button class="sv-nav prev" data-sv="prev" aria-label="${t('Previous')}"></button><button class="sv-nav next" data-sv="next" aria-label="${t('Next')}"></button></div>
    <div class="sv-foot"></div>
  </div></div>`);
  $('#layers').append(el);
  let timer = null, started = 0, left = SHOW_MS, paused = false;
  const song = songPlayer(); // (the story's song, if it has one)
  const cur = () => groups[gi]?.stories[si];
  const close = () => { clearTimeout(timer); song.stop(); el.remove(); document.removeEventListener('keydown', onKey, true); onChange(); };
  const go = (dir) => {
    si += dir;
    if (si < 0) { gi--; if (gi < 0) return close(); si = groups[gi].stories.length - 1; }
    else if (si >= groups[gi].stories.length) { gi++; si = 0; if (gi >= groups.length) return close(); }
    show();
  };
  const run = () => { clearTimeout(timer); started = Date.now(); timer = setTimeout(() => go(1), left); $('.sv-bars i.on b', el)?.style.setProperty('animation-play-state', 'running'); $('.sv-media video', el)?.play().catch(() => {}); song.play(); };
  const pause = () => { if (paused) return; paused = true; clearTimeout(timer); left = Math.max(300, left - (Date.now() - started)); $('.sv-bars i.on b', el)?.style.setProperty('animation-play-state', 'paused'); $('.sv-media video', el)?.pause(); song.pause(); };
  const muteIcon = () => { const s = cur(); const b = $('[data-sv=mute]', el); b.hidden = !s?.video && !s?.music && !(s?.clip && !s.clip.gone && (!s.clip.photos || s.clip.music)); b.innerHTML = icon(soundOff ? 'volumeOff' : 'volume', 22); };
  const resume = () => { if (!paused || !el.isConnected) return; paused = false; run(); };
  function show() {
    const g = groups[gi], s = cur();
    if (!s) return close();
    const clipVid = s.clip && !s.clip.gone && !s.clip.photos; // (a clip someone put in their story: it plays with its sound and its song)
    const ms = s.video ? Math.max(2000, (s.video.duration || 6) * 1000) : clipVid ? Math.max(3000, Math.min(60, s.clip.duration || 15) * 1000) : s.music || s.clip?.music ? MUSIC_PHOTO_MS : SHOW_MS; // a video stays up for as long as it runs
    left = ms; paused = false;
    $('.sv-bars', el).innerHTML = g.stories.map((x, i) => `<i class="${i < si ? 'done' : i === si ? 'on' : ''}"><b style="animation-duration:${ms}ms"></b></i>`).join('');
    $('.sv-user', el).innerHTML = `${avatar(g.user, 34)}<b data-nt>${nameHTML(g.user)}</b><small>${ago(s.createdAt)}</small>`;
    // a picture story, or a clip someone put in their story (with its sound and song, like in Clips; the button opens it there)
    $('.sv-media', el).innerHTML = s.video ? `<video class="sv-img" src="${esc(s.video.src)}" poster="${esc(s.video.thumb)}" style="filter:${esc(filterCssOf(s.filter))}" playsinline></video>${s.overlay ? `<img class="sv-img sv-overlay" src="${esc(s.overlay)}" alt="">` : ''}`
      : !s.clip ? `<img class="sv-img" src="${esc(s.image)}" alt="">`
      : s.clip.gone ? `<div class="sv-gone">${icon('clips', 44)}<p>${t('That clip is not available.')}</p></div>`
        : `${s.clip.photos ? `<img class="sv-img sv-fit" src="${esc(s.clip.thumb)}" alt="">` : `<video class="sv-img sv-fit" poster="${esc(s.clip.thumb)}" loop playsinline>${APPLE && s.clip.mp4 ? '' : `<source src="${esc(s.clip.video)}" type="video/webm">`}${s.clip.mp4 ? `<source src="${esc(s.clip.mp4)}" type="video/mp4">` : ''}</video>`}
          <button class="sv-clip" data-sv="clip">${icon('clips', 18)}<span><b data-nt>${esc(uname(s.clip.user))}${tickHTML(s.clip.user)}</b>${s.clip.caption ? `<small data-nt>${esc(s.clip.caption)}</small>` : ''}</span><i>${t('Open clip')}</i></button>`;
    $('.sv-items', el).innerHTML = s.stickers.map((x) => `<img class="sv-gif" src="${esc(gifSrc(x.url))}" style="left:${x.x * 100}%;top:${x.y * 100}%;width:${x.w * 100}%" alt="" draggable="false">`).join('')
      + s.mentions.map((m) => `<button class="sv-mention" data-sv="mention" data-uid="${m.user.id}" style="left:${m.x * 100}%;top:${m.y * 100}%" aria-label="${esc(uname(m.user))}"></button>`).join('')
      + (s.music ? `<div class="sv-music">${icon('music', 14)}<span data-nt><b>${esc(s.music.name)}</b>${s.music.artist ? ' · ' + esc(s.music.artist) : ''}</span></div>` : '');
    // the song: the part the poster picked, looping for as long as the story is up
    song.set(s.music || (s.clip && !s.clip.gone ? s.clip.music : null) || null, s.video ? Math.max(1, s.video.duration || 15) : clipVid ? Math.max(1, s.clip.duration || 15) : MUSIC_PHOTO_MS / 1000);
    song.mute(soundOff);
    $('.sv-foot', el).innerHTML = s.mine
      ? `<button class="sv-views" data-sv="viewers">${icon('eye', 18)} ${t('{n} seen', { n: s.views || 0 })}${s.likes ? ` · ${icon('heart', 16)} ${s.likes}` : ''}</button><button class="sv-share" data-sv="share">${icon('forward', 22)} ${t('Share')}</button>`
      : `<form class="sv-reply" data-custom-emoji><div class="sv-box"><input name="text" maxlength="500" autocomplete="off" placeholder="${esc(t('Reply…'))}" aria-label="${esc(t('Reply to {name}…', { name: uname(g.user) }))}"><button type="button" class="sv-gifbtn" data-sv="gif" data-keep-popout aria-label="GIF">GIF</button></div><button class="sv-send" aria-label="${t('Send')}">${icon('send', 20)}</button></form><button type="button" class="sv-like ${s.liked ? 'on' : ''}" data-sv="like" aria-label="${t('Like')}">${icon('heart', 24)}</button><button class="sv-share" data-sv="share">${icon('forward', 22)} ${t('Share')}</button>`;
    if (!s.seen) { s.seen = true; req('story:view', { id: s.id }); }
    muteIcon();
    if (s.video || clipVid) { // with sound when the device allows it, without otherwise
      const v = $('.sv-media video', el);
      v.muted = soundOff;
      v.volume = (s.video ? s.videoVolume : s.clip.videoVolume) ?? 1; // (as loud as the poster set it next to their song)
      v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
    }
    song.play(true);
    run();
  }
  const onKey = (e) => {
    if ($('.modal-layer') || e.target.closest?.('input')) { if (e.key === 'Escape' && !$('.modal-layer')) e.target.blur(); return; }
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); go(1); }
    if (e.key === 'ArrowLeft') go(-1);
  };
  document.addEventListener('keydown', onKey, true);
  el.addEventListener('focusin', (e) => { if (e.target.matches('input')) pause(); });
  el.addEventListener('focusout', (e) => { if (e.target.matches('input') && !e.target.value) resume(); });
  el.addEventListener('pointerdown', (e) => { if (e.target.closest('.sv-nav')) pause(); });
  el.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = e.target.text.value.trim();
    if (!text) return;
    const r = await req('story:reply', { id: cur().id, text });
    if (r.error) return toast(t(r.error), 'error');
    e.target.text.value = '';
    e.target.text.blur();
    toast(t('Reply sent'));
    resume();
  });
  // carry on once the menu or window that was opened over the story is gone
  const whenClosed = () => { const off = () => setTimeout(() => { if (!$('.ctx-menu') && !$('.modal-layer')) { resume(); document.removeEventListener('click', off, true); } }, 200); document.addEventListener('click', off, true); };
  el.addEventListener('click', async (e) => {
    const act = e.target.closest('[data-sv]')?.dataset.sv;
    const g = groups[gi], s = cur();
    if (e.target === el) return close();
    if (!act) return;
    if (act === 'close') return close();
    if (act === 'like') {
      const b = e.target.closest('[data-sv]');
      const r = await req('story:like', { id: s.id, on: !s.liked });
      if (r.error) return toast(t(r.error), 'error');
      s.liked = r.liked;
      b.classList.toggle('on', s.liked);
      b.classList.remove('pop'); void b.offsetWidth; if (s.liked) b.classList.add('pop');
      return;
    }
    if (act === 'gif') { // a GIF as the reply (with whatever is typed in the box)
      pause();
      const form = e.target.closest('form');
      gifPicker(e.target.closest('[data-sv]'), async (g2) => {
        const r = await req('story:reply', { id: s.id, text: form.text.value.trim(), gif: { url: g2.url, w: g2.w, h: g2.h } });
        if (r.error) return toast(t(r.error), 'error');
        form.text.value = '';
        toast(t('Reply sent'));
        resume();
      });
      return setTimeout(whenClosed, 50);
    }
    if (act === 'mute') { soundOff = !soundOff; const v = $('.sv-media video', el); if (v) v.muted = soundOff; song.mute(soundOff); return muteIcon(); }
    if (act === 'share') {
      pause();
      (await import('./clips.js')).sharePicker({ url: `${location.origin}/story/${s.id}`, title: 'Share Story' });
      return setTimeout(whenClosed, 50);
    }
    if (act === 'clip') { const id = s.clip.id; close(); return (await import('./app.js')).openClipsTab(id); }
    if (act === 'prev' || act === 'next') { paused = false; return go(act === 'next' ? 1 : -1); }
    if (act === 'mention' || act === 'profile') { pause(); const uid = act === 'mention' ? e.target.closest('[data-uid]').dataset.uid : g.user.id; close(); return (await import('./profile.js')).openFullProfile(uid); }
    if (act === 'viewers') {
      pause();
      const r = await req('story:viewers', { id: s.id });
      modal({ title: t('Seen by') + ` — ${r.users?.length || 0}`, cls: 'invite-modal', footer: false, onClose: resume,
        body: r.users?.length ? `<div class="invite-list share-list">${r.users.map((u) => `<div class="invite-row">${avatar(u, 32)}<span data-nt>${esc(uname(u))}</span><small data-nt>${esc(u.username)}</small>${u.likedStory ? `<i class="sv-liked" data-tip="${t('Liked your story')}">${icon('heart', 18)}</i>` : ''}</div>`).join('')}</div>` : `<div class="cm-empty">${t('Nobody has seen it yet.')}</div>` });
      return;
    }
    if (act === 'menu') {
      pause();
      const r = e.target.closest('[data-sv]').getBoundingClientRect();
      const del = async () => {
        if (!(await confirmModal({ title: t('Delete Story'), body: t('This removes the story for everyone.'), submit: 'Delete', danger: true }))) return resume();
        const x = await req('story:delete', { id: s.id });
        if (x.error) { toast(x.error, 'error'); return resume(); }
        await loadStories();
        close();
      };
      menu(r.left - 170, r.bottom + 4, [
        (s.mine || S.me.founder || S.me.staffPerms?.includes('deleteMessages')) && { label: t('Delete Story'), icon: 'trash', danger: true, action: del },
        !s.mine && { label: t('Report'), icon: 'flag', danger: true, action: async () => { close(); (await import('./report.js')).reportUser(g.user.id, 'profile'); } },
      ].filter(Boolean));
      setTimeout(whenClosed, 50);
    }
  });
  show();
}
