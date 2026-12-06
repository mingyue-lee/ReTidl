// IRL on the PC / website (server/irl.js), like the phone app's: Sosyal → IRL shows your age group's photo dumps one at
// a time, filling the page like clips (scroll or ↑ ↓ for the next). Each post: its photos (‹ › and dots), a heart
// (or double-click), comments, ⋯ (report, or delete your own), who posted it, the title, the caption and its song,
// which plays while the post is on screen (stories.js songPlayer: Deezer's preview through /musicpreview). Post your
// own from here (photos, title, caption, song). Someone's IRL posts from their profile open the same way (openIrlViewer).
import { S, nameHTML, uname, staffCan } from './state.js';
import { req } from './net.js';
import { $, esc, avatar, toast, pickFile, readImage } from './util.js';
import { icon } from './icons.js';
import { modal, confirmModal } from './ui.js';
import { t } from './i18n.js';
import { songPlayer, songPicker } from './stories.js';

const MAX = 10;
let player = null;
const song = () => (player ||= songPlayer());
/** leaving IRL: its song stops */
export function leaveIrl() { player?.stop(); }

const when = (at) => {
  const s = (Date.now() - at) / 1000;
  return s < 60 ? t('now') : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : new Date(at).toLocaleDateString();
};

function slideHTML(p) {
  const many = p.photos.length > 1;
  return `<section class="irl-slide" data-irl="${esc(p.id)}">
    <div class="irl-card">
      <div class="irl-photos" data-at="0">
        ${p.photos.map((x, i) => `<div class="irl-ph${i ? '' : ' on'}" style="--bg:url('${esc(x)}')"><img src="${esc(x)}" alt="" loading="lazy"></div>`).join('')}
        ${many ? `<button type="button" class="irl-nav prev" data-ia="prev" aria-label="${t('Back')}">${icon('chevronRight', 22)}</button><button type="button" class="irl-nav next" data-ia="next" aria-label="${t('Next')}">${icon('chevronRight', 22)}</button>
          <div class="irl-dots">${p.photos.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>` : ''}
        <div class="irl-heart">${icon('heart', 96)}</div>
      </div>
      <div class="irl-info">
        <button type="button" class="irl-who" data-ia="user">${avatar(p.user, 36, { frame: false })}<b data-nt>${nameHTML(p.user)}</b><small>· ${when(p.at)}</small></button>
        ${p.title ? `<h3 class="irl-title" data-nt>${esc(p.title)}</h3>` : ''}
        ${p.caption ? `<p class="irl-cap" data-nt data-ia="more">${esc(p.caption)}</p>` : ''}
        ${p.music ? `<button type="button" class="irl-song" data-ia="mute">${icon('music', 15)}<span data-nt>${esc(p.music.name)}${p.music.artist ? ` · ${esc(p.music.artist)}` : ''}</span>${p.music.icon ? `<img src="${esc(p.music.icon)}" alt="">` : ''}</button>` : ''}
      </div>
    </div>
    <div class="irl-rail">
      <button type="button" class="irl-btn ${p.liked ? 'on' : ''}" data-ia="like">${icon('heart', 30)}<span data-likes>${p.likes || ''}</span></button>
      <button type="button" class="irl-btn" data-ia="comments">${icon('comment', 28)}<span data-comments>${p.comments || ''}</span></button>
      <button type="button" class="irl-btn" data-ia="menu">${icon('more', 28)}</button>
    </div>
  </section>`;
}

/**
 * The posts one under another, a page each, in `box`. `more()` gives the next page (or nothing); `start` scrolls to a post.
 * Returns { add(posts), remove(id) }.
 */
function pager(box, posts, { more, start } = {}) {
  const list = [...posts];
  let loading = false, muted = false;
  box.innerHTML = `<div class="irl-feed">${list.map(slideHTML).join('')}${list.length ? '' : `<div class="irl-empty">${icon('image', 48)}<b>${t('Nothing here yet')}</b><span>${t('Be the first: post a photo dump of your real life. Everyone your age sees it.')}</span></div>`}</div>`;
  const feed = $('.irl-feed', box);
  const byId = (id) => list.find((p) => p.id === id);
  let current = null;
  const play = (p) => {
    if (current === p?.id) return;
    current = p?.id || null;
    if (!p?.music) return song().stop();
    song().set({ ...p.music }, 30);
    song().mute(muted);
    song().play(true);
  };
  const io = new IntersectionObserver((entries) => {
    if (!feed.isConnected) { io.disconnect(); return song().stop(); }
    for (const e of entries) if (e.isIntersecting && e.intersectionRatio > 0.6) play(byId(e.target.dataset.irl));
  }, { root: feed, threshold: [0.6] });
  const watch = () => feed.querySelectorAll('.irl-slide:not([data-w])').forEach((s) => { s.dataset.w = 1; io.observe(s); });
  watch();
  if (start) requestAnimationFrame(() => feed.querySelector(`[data-irl="${CSS.escape(start)}"]`)?.scrollIntoView({ block: 'start' }));
  feed.addEventListener('scroll', async () => {
    if (!more || loading || feed.scrollTop + feed.clientHeight * 2 < feed.scrollHeight) return;
    loading = true;
    const next = await more(list[list.length - 1]);
    loading = false;
    if (!next?.length) { more = null; return; }
    const fresh = next.filter((p) => !byId(p.id));
    list.push(...fresh);
    feed.insertAdjacentHTML('beforeend', fresh.map(slideHTML).join(''));
    watch();
  }, { passive: true });
  // ↑ ↓ for the next one, ← → through the photos
  const keys = (e) => {
    if (!feed.isConnected) return document.removeEventListener('keydown', keys);
    if (e.target.closest('input, textarea, [contenteditable]') || document.querySelector('.modal-layer, .modal-wrap .modal')) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); feed.scrollBy({ top: (e.key === 'ArrowDown' ? 1 : -1) * feed.clientHeight, behavior: 'smooth' }); }
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const s = feed.querySelector(`[data-irl="${CSS.escape(current || '')}"]`); if (s) turn(s, e.key === 'ArrowRight' ? 1 : -1); }
  };
  document.addEventListener('keydown', keys);

  const turn = (slide, d) => {
    const ph = slide.querySelector('.irl-photos'), all = ph.querySelectorAll('.irl-ph');
    const at = Math.max(0, Math.min(all.length - 1, +ph.dataset.at + d));
    ph.dataset.at = at;
    all.forEach((x, i) => x.classList.toggle('on', i === at));
    ph.querySelectorAll('.irl-dots i').forEach((x, i) => x.classList.toggle('on', i === at));
  };
  const like = async (slide, p, only) => {
    if (only && p.liked) return;
    p.liked = !p.liked; p.likes += p.liked ? 1 : -1;
    const b = slide.querySelector('[data-ia=like]');
    b.classList.toggle('on', p.liked); b.querySelector('[data-likes]').textContent = p.likes || '';
    const r = await req('irl:like', { id: p.id });
    if (!r.error) { p.liked = r.liked; p.likes = r.likes; b.classList.toggle('on', p.liked); b.querySelector('[data-likes]').textContent = p.likes || ''; }
  };
  const gone = (id) => { const i = list.findIndex((p) => p.id === id); if (i >= 0) list.splice(i, 1); feed.querySelector(`[data-irl="${CSS.escape(id)}"]`)?.remove(); };
  feed.addEventListener('dblclick', (e) => {
    const slide = e.target.closest('.irl-photos') && e.target.closest('.irl-slide');
    if (!slide) return;
    like(slide, byId(slide.dataset.irl), true);
    const h = slide.querySelector('.irl-heart');
    h.classList.remove('pop'); void h.offsetWidth; h.classList.add('pop');
  });
  feed.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-ia]');
    if (!b) return;
    const slide = b.closest('.irl-slide'), p = byId(slide?.dataset.irl);
    if (!p) return;
    const a = b.dataset.ia;
    if (a === 'prev' || a === 'next') turn(slide, a === 'next' ? 1 : -1);
    if (a === 'like') like(slide, p);
    if (a === 'more') b.classList.toggle('open');
    if (a === 'mute') { muted = !muted; song().mute(muted); b.classList.toggle('muted', muted); }
    if (a === 'user') import('./profile.js').then((m) => m.openFullProfile(p.user.id)).catch(() => {});
    if (a === 'comments') openComments(p, (d) => { p.comments = Math.max(0, p.comments + d); slide.querySelector('[data-comments]').textContent = p.comments || ''; });
    if (a === 'menu') menu(p, () => gone(p.id));
  });
  return {
    add(ps) { const fresh = ps.filter((p) => !byId(p.id)); list.unshift(...fresh); feed.querySelector('.irl-empty')?.remove(); feed.insertAdjacentHTML('afterbegin', fresh.map(slideHTML).join('')); watch(); feed.scrollTop = 0; },
    remove: gone,
  };
}

function menu(p, onGone) {
  const staff = !p.mine && (staffCan('ban') || staffCan('deleteMessages'));
  const m = modal({
    title: t('IRL post'), submit: '', cancel: t('Close'),
    body: `<div class="irl-menu">${p.mine || staff ? `<button type="button" class="btn btn-red" data-m="delete">${icon('trash', 16)} ${t(p.mine ? 'Delete' : 'Delete (staff)')}</button>` : ''}
      ${p.mine ? '' : [['inappropriate', 'Nudity or sexual'], ['harassment', 'Bullying or mean'], ['impersonation', "It's not them / someone else's photo"], ['other', 'Something else']].map(([k, l]) => `<button type="button" class="btn btn-grey" data-m="report" data-cat="${k}">${icon('flag', 16)} ${t(l)}</button>`).join('')}</div>`,
  });
  m.el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-m]');
    if (!b) return;
    if (b.dataset.m === 'delete') {
      if (!(await confirmModal({ title: t('Delete IRL post'), body: t('This removes the post for everyone. It cannot be undone.'), submit: t('Delete'), danger: true }))) return;
      const r = await req('irl:delete', { id: p.id });
      if (r.error) return toast(t(r.error), 'error');
      m.close(); onGone();
    } else {
      await req('irl:report', { id: p.id });
      req('report:create', { type: 'user', userId: p.user.id, field: 'profile', category: b.dataset.cat, irlId: p.id, details: `IRL post ${p.id}` });
      m.close(); onGone();
      toast(t("Thanks. You won't see it again, and ReTidl staff will look at it."));
    }
  });
}

async function openComments(p, onCount) {
  const m = modal({ title: t('Comments'), cls: 'irl-comments', submit: '', cancel: t('Close'),
    body: `<div class="irl-clist"><div class="field-hint">${t('Loading…')}</div></div><div class="irl-cform"><input class="input" maxlength="300" placeholder="${t('Add a comment…')}"><button type="button" class="irl-send" data-send aria-label="${t('Send')}">${icon('send', 16)}</button></div>` });
  const box = $('.irl-clist', m.el), inp = $('.irl-cform input', m.el);
  let list = [];
  const draw = () => {
    box.innerHTML = list.length ? list.map((c) => `<div class="irl-c" data-c="${esc(c.id)}">${avatar(c.user, 32, { frame: false })}<div class="irl-ctext"><b data-nt>${esc(uname(c.user))}</b> <small>${when(c.at)}</small><p data-nt>${esc(c.text)}</p></div>${c.mine || p.mine ? `<button type="button" class="btn-link" data-del aria-label="${t('Delete')}">${icon('trash', 14)}</button>` : ''}</div>`).join('')
      : `<div class="field-hint">${t('No comments yet. Say something nice!')}</div>`;
  };
  const r = await req('irl:comments', { id: p.id });
  list = r.error ? [] : r.comments;
  draw();
  const send = async () => {
    const v = inp.value.trim();
    if (!v) return;
    inp.value = '';
    const x = await req('irl:comment', { id: p.id, text: v });
    if (x.error) return toast(t(x.error), 'error');
    list.push(x.comment); draw(); onCount(1);
  };
  $('[data-send]', m.el).onclick = send;
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); send(); } });
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-del]');
    if (!b) return;
    const id = b.closest('[data-c]').dataset.c;
    const x = await req('irl:uncomment', { id: p.id, commentId: id });
    if (x.error) return toast(t(x.error), 'error');
    list = list.filter((c) => c.id !== id); draw(); onCount(-1);
  });
}

/** Posting from the PC: up to 10 photos, a title, a caption and a song, and the rule ticked */
export function openIrlPost(done) {
  let photos = [], music = null;
  const m = modal({
    title: t('New IRL post'), cls: 'irl-post-modal', submit: t('Post'),
    body: `<div class="irl-warn">${icon('warning', 18)} <span><b>${t('IRL is for real-life photos of you only')}</b><br>${t("Only real-life photos of you. If a digital, fake or someone else's photo is found, you will be banned for 1 day.")}</span></div>
      <div class="irl-pick"></div>
      <input class="input" name="title" maxlength="80" placeholder="${t('Title')}">
      <textarea class="input" name="caption" rows="3" maxlength="300" placeholder="${t('Write a caption…')}"></textarea>
      <button type="button" class="irl-songpick" data-song>${icon('music', 18)} <span>${t('Add a song')}</span></button>
      <label class="irl-agree"><input type="checkbox" name="agree"> <span>${t('I understand: these are real photos of me, and posting anything else gets me banned for 1 day.')}</span></label>`,
    onOpen: (f) => {
      const grid = $('.irl-pick', f);
      const draw = () => {
        grid.innerHTML = photos.map((p, i) => `<button type="button" class="irl-tile" data-rm="${i}" title="${t('Remove')}"><img src="${p.url}" alt=""><b>${i + 1}</b><span>${icon('close', 14)}</span></button>`).join('')
          + (photos.length < MAX ? `<button type="button" class="irl-tile irl-add" data-add>${icon('image', 26)}<span>${t('Add photos')}</span></button>` : '');
      };
      draw();
      grid.onclick = async (e) => {
        const rm = e.target.closest('[data-rm]');
        if (rm) { photos.splice(+rm.dataset.rm, 1); return draw(); }
        if (!e.target.closest('[data-add]')) return;
        const files = await pickFile('image/*', true);
        for (const file of (files || []).slice(0, MAX - photos.length)) {
          const img = await readImage(file, 2048, { keepGifUnder: 0 }).catch(() => null);
          if (img) photos.push(img);
        }
        draw();
      };
      $('[data-song]', f).onclick = async () => {
        const s = await songPicker();
        if (!s) return;
        music = { id: s.id, name: s.name, artist: s.artist, icon: s.icon, start: 0, volume: 0.8 };
        $('[data-song] span', f).textContent = `${s.name}${s.artist ? ` · ${s.artist}` : ''}`;
        $('[data-song]', f).classList.add('on');
      };
    },
    onSubmit: async (f) => {
      if (!photos.length) return { error: t('Choose at least one photo.') };
      if (!f.agree.checked) return { error: t('Tick the box first: only real-life photos of you.') };
      const urls = [];
      for (const p of photos) {
        const r = await req('clips:photo', { image: p.url });
        if (r.error) return { error: t(r.error) };
        urls.push(r.url);
      }
      const r = await req('irl:post', { photos: urls, title: f.title.value.trim(), caption: f.caption.value.trim(), ...(music ? { music } : {}) });
      if (r.error) return { error: t(r.error) };
      toast(t('Posted!'));
      done?.(r.post);
    },
  });
}

/** Sosyal → IRL (the clips page's tab) */
export async function drawIrl(host) {
  const el = document.createElement('div');
  el.className = 'irl-page';
  host.replaceChildren(el);
  el.innerHTML = `<div class="irl-loading">${t('Loading…')}</div>`;
  const r = await req('irl:feed', {});
  if (!el.isConnected) return;
  if (r.error || r.needBirth || r.tooYoung) {
    el.innerHTML = `<div class="irl-empty">${icon('image', 48)}<b>${r.tooYoung ? t('IRL is for 13 and over') : r.needBirth ? t('Add your date of birth first') : t(r.error || "Couldn't load this. Try again in a moment.")}</b>
      ${r.needBirth ? `<span>${t('IRL shows you people your own age. Add your real date of birth in FriendTidl, then come back.')}</span>` : ''}</div>`;
    return;
  }
  el.innerHTML = `<div class="irl-top"><h2>IRL</h2><button type="button" class="btn btn-brand btn-sm" data-irl-post>${icon('plus', 16)} ${t('Post')}</button></div><div class="irl-box"></div>`;
  const pg = pager($('.irl-box', el), r.posts, {
    more: async (last) => { const x = await req('irl:feed', { before: last.at }); return x.error ? [] : x.posts; },
  });
  $('[data-irl-post]', el).onclick = () => openIrlPost((p) => pg.add([p]));
}

/** someone's IRL posts, full screen over everything, starting at `start` (their profile's IRL tab) */
export async function openIrlViewer(userId, start) {
  const r = await req('irl:user', { userId });
  if (r.error) return toast(t(r.error), 'error');
  const layer = document.createElement('div');
  layer.className = 'irl-viewer';
  layer.innerHTML = `<button type="button" class="irl-close" aria-label="${t('Close')}">${icon('close', 24)}</button><div class="irl-box"></div>`;
  document.body.append(layer);
  const close = () => { song().stop(); layer.remove(); document.removeEventListener('keydown', esc_); };
  const esc_ = (e) => { if (e.key === 'Escape' && !document.querySelector('.modal')) close(); };
  document.addEventListener('keydown', esc_);
  layer.querySelector('.irl-close').onclick = close;
  pager($('.irl-box', layer), r.posts, { start });
}
