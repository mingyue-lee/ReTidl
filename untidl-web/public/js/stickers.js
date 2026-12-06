// Stickers: like emoji, but big, and sent as a message of their own.
//   your own stickers (up to 30, made here in the picker) can be used in any chat;
//   a server's stickers (Server Settings → Stickers) can be used by its members, also in any chat.
import { S } from './state.js';
import { req } from './net.js';
import { $, h, esc, toast, pickFile, readImage, avatar, prefs, savePrefs } from './util.js';
import { icon } from './icons.js';
import { popout, closePopout, modal, confirmModal } from './ui.js';
import { t } from './i18n.js';

/** how many stickers of my own I can have: 30, more with a supporter tier */
const myMax = () => (S.me?.sub?.perks?.stickers || 30) + (S.me?.stickerRoom || 0); // (room bought with Dalga too)

/** the window that asks what a new sticker is called (with the sticker in it); gives the name, or null if it is closed */
function askStickerName(url, suggested) {
  return new Promise((resolve) => {
    let done = false;
    modal({
      title: 'Name Your Sticker',
      cls: 'sticker-name-modal',
      submit: 'Add Sticker',
      body: `<div class="stn-preview"><img src="${esc(url)}" alt=""></div>
        <label class="field-label">${t('Sticker name')}</label>
        <input class="input" name="name" maxlength="32" required spellcheck="false" data-no-emoji value="${esc(suggested)}">
        <p class="field-hint">${t('Letters, numbers and _ only. People see the name when they point at the sticker.')}</p>`,
      onOpen: (f) => { f.name.oninput = () => { f.name.value = f.name.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'); }; f.name.select(); },
      onSubmit: (f) => {
        if (f.name.value.replace(/_/g, '').length < 2) return { error: t('Sticker names need at least 2 letters or numbers.') };
        done = true;
        resolve(f.name.value);
      },
      onClose: () => { if (!done) resolve(null); },
    });
  });
}

/** shrink a picked picture to sticker size, ask for its name, and hand it to the server (for me, or for a server) */
export async function uploadSticker(file, serverId = null) {
  const img = await readImage(file, 320, { keepGifUnder: 3e6 }).catch(() => null);
  if (!img) return { error: 'That file is not a picture we can read.' };
  const suggested = file.name.replace(/\.\w+$/, '').toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32) || 'sticker';
  const name = await askStickerName(img.url, suggested);
  if (name === null) return { cancelled: true };
  return req('sticker:add', { serverId, name, image: img.url });
}

/** the sticker of a message */
export const stickerHTML = (s) => `<img class="sticker" data-sticker-info="${esc(s.url)}" data-name="${esc(s.name || '')}" src="${esc(s.url)}" alt="${esc(s.name || 'sticker')}" data-tip="${esc(t('Sticker'))} · :${esc(s.name || 'sticker')}:" data-nt draggable="false" loading="lazy">`;

// The sticker picker, laid out like Discord's: a search on top, the packs down the left (recently used, favourites,
// your own, ReTidl's official pack, then each server's), big tiles, and the sticker you point at shown large at the
// bottom with its name and pack. ☆ on a tile keeps it in Favourites. (Recent and favourites stay on this device.)
const RECENT_MAX = 4;
const remember = (st) => {
  prefs.stickerRecent = [st, ...(prefs.stickerRecent || []).filter((x) => x.url !== st.url)].slice(0, RECENT_MAX);
  savePrefs();
};
const isFav = (url) => (prefs.stickerFavs || []).some((x) => x.url === url);
const toggleFav = (st) => {
  prefs.stickerFavs = isFav(st.url) ? prefs.stickerFavs.filter((x) => x.url !== st.url) : [st, ...(prefs.stickerFavs || [])].slice(0, 60);
  savePrefs();
};

export function stickerPicker(anchor, onPick) {
  const el = h(`<div class="sticker-picker sp2">
    <div class="sp2-top"><input class="sp2-search" placeholder="${esc(t('Find stickers'))}" spellcheck="false" data-no-emoji>${icon('search', 16)}</div>
    <div class="sp2-main"><nav class="sp2-packs"></nav><div class="sp2-scroll"></div></div>
    <div class="sp2-foot"><img class="sp2-big" alt="" hidden><div class="sp2-info"><b></b><small></small></div></div>
  </div>`);
  const scroll = $('.sp2-scroll', el), packsEl = $('.sp2-packs', el), search = $('.sp2-search', el);
  // every pack this person can use: { id, name, icon (html), list: [{ id?, name, url }], own? }
  const packs = () => {
    const usable = new Set();
    const mine = S.me.stickers || [];
    const official = S.officialStickers || [];
    const servers = [S.servers[S.view.guild], ...Object.values(S.servers)].filter((x, i, arr) => x?.stickers?.length && arr.indexOf(x) === i);
    for (const x of [...mine, ...official, ...servers.flatMap((v) => v.stickers)]) usable.add(x.url);
    const keep = (list) => list.filter((x) => usable.has(x.url)); // (a sticker of a server you left can't be sent any more)
    return [
      { id: 'recent', name: t('Recently Used'), icon: icon('clock', 20), list: keep(prefs.stickerRecent || []).slice(0, RECENT_MAX) },
      { id: 'favs', name: t('Favourites'), icon: icon('star', 20), list: keep(prefs.stickerFavs || []) },
      { id: 'mine', name: t('My stickers'), icon: `<span class="sp2-av">${avatar(S.me, 28, { frame: false })}</span>`, list: mine, own: true },
      official.length && { id: 'untidl', name: 'ReTidl', icon: `<span class="sp2-logo">${icon('logo', 20)}</span>`, list: official },
      ...servers.map((v) => ({ id: 'srv-' + v.id, name: v.name, icon: v.icon ? `<img src="${esc(v.icon)}" alt="">` : `<span class="sp2-srv">${esc(v.name.slice(0, 2))}</span>`, list: v.stickers })),
    ].filter(Boolean);
  };
  const tile = (st, pack) => `<button type="button" class="st-tile sp2-tile" data-url="${esc(st.url)}" data-name="${esc(st.name || '')}" data-pack="${esc(pack.name)}" data-nt><img src="${esc(st.url)}" alt="" loading="lazy" draggable="false">
    <span class="sp2-fav ${isFav(st.url) ? 'on' : ''}" data-fav aria-label="${esc(t('Favourite'))}">${icon('star', 14)}</span>${pack.own ? `<i data-del="${st.id}" aria-label="${t('Delete')}">${icon('close', 12)}</i>` : ''}</button>`;
  const draw = () => {
    const q = search.value.trim().toLowerCase().replace(/^:|:$/g, '');
    const all = packs();
    if (q) {
      const seen = new Set();
      const hits = all.filter((pk) => pk.id !== 'recent' && pk.id !== 'favs').flatMap((pk) => pk.list.filter((x) => (x.name || '').toLowerCase().includes(q) && !seen.has(x.url) && seen.add(x.url)).map((x) => tile(x, pk)));
      packsEl.innerHTML = '';
      scroll.innerHTML = hits.length ? `<div class="st-grid sp2-grid">${hits.join('')}</div>` : `<div class="sp2-empty">${icon('search', 32)}<p>${t('No stickers called “{q}”.', { q: esc(q) })}</p></div>`;
      return;
    }
    const shown = all.filter((pk) => pk.list.length || pk.id === 'mine');
    packsEl.innerHTML = shown.map((pk) => `<button type="button" class="sp2-pack" data-go="${pk.id}" data-tip="${esc(pk.name)}" data-tip-pos="right" data-nt>${pk.icon}</button>`).join('');
    const mineMax = myMax(), mineN = (S.me.stickers || []).length;
    scroll.innerHTML = shown.map((pk) => `<section class="sp2-sec" data-sec="${pk.id}"><h4 class="st-title sp2-h"><span class="sp2-h-ic">${pk.icon}</span><span data-nt>${esc(pk.name)}</span>${pk.own ? `<small>${mineN}/${mineMax}</small>` : ''}</h4>
      <div class="st-grid sp2-grid">${pk.list.map((x) => tile(x, pk)).join('')}${pk.own && mineN < mineMax ? `<button type="button" class="st-tile st-add" data-add data-tip="${t('Make a sticker')}">${icon('plus', 26)}</button>` : ''}</div>
      ${pk.own && !mineN ? `<p class="field-hint">${t('Make your own stickers from any picture. You can use them in every chat.')}</p>` : ''}</section>`).join('');
    markPack();
  };
  // the pack you are looking at is lit up on the left
  const markPack = () => {
    const secs = [...scroll.querySelectorAll('[data-sec]')];
    const top = scroll.scrollTop + 8;
    const cur = secs.filter((x) => x.offsetTop <= top).pop() || secs[0];
    packsEl.querySelectorAll('[data-go]').forEach((b) => b.classList.toggle('on', b.dataset.go === cur?.dataset.sec));
  };
  scroll.addEventListener('scroll', markPack, { passive: true });
  search.addEventListener('input', draw);
  // the preview at the bottom
  const foot = $('.sp2-foot', el);
  el.addEventListener('pointerover', (e) => {
    const b = e.target.closest('[data-url]');
    if (!b) return;
    $('.sp2-big', foot).src = b.dataset.url;
    $('.sp2-big', foot).hidden = false;
    $('b', foot).textContent = b.dataset.name ? `:${b.dataset.name}:` : t('Sticker');
    $('small', foot).textContent = t('from {pack}', { pack: b.dataset.pack });
  });
  packsEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-go]');
    const sec = b && scroll.querySelector(`[data-sec="${b.dataset.go}"]`);
    if (sec) scroll.scrollTo({ top: sec.offsetTop - 4, behavior: 'smooth' });
  });
  el.addEventListener('click', async (e) => {
    const fav = e.target.closest('[data-fav]');
    if (fav) {
      e.stopPropagation();
      const b = fav.closest('[data-url]');
      toggleFav({ url: b.dataset.url, name: b.dataset.name });
      return draw();
    }
    const del = e.target.closest('[data-del]');
    if (del) {
      e.stopPropagation();
      const r = await req('sticker:delete', { id: del.dataset.del });
      if (r.error) return toast(t(r.error), 'error');
      S.me.stickers = r.stickers;
      return draw();
    }
    if (e.target.closest('[data-add]')) {
      const files = await pickFile('image/*', true, { title: 'Crop Sticker' }); // (one picture: crop it first; several: as they are)
      for (const file of files.slice(0, myMax() - (S.me.stickers || []).length)) {
        const r = await uploadSticker(file);
        if (r.cancelled) continue;
        if (r.error) { toast(t(r.error), 'error'); break; }
        S.me.stickers = r.stickers;
      }
      return el.isConnected ? draw() : stickerPicker(anchor, onPick); // (the name window closed the picker: open it again with the new sticker in it)
    }
    const b = e.target.closest('[data-url]');
    if (!b) return;
    remember({ url: b.dataset.url, name: b.dataset.name });
    onPick({ url: b.dataset.url });
    closePopout();
  });
  draw();
  popout(anchor, el, { side: 'top', cls: 'no-pad' });
  // (open where you left off: Recently Used if there is any, else your own)
  if (!matchMedia('(hover: none)').matches) setTimeout(() => search.focus({ preventScroll: true }), 30); // (not on a phone: the keyboard would cover the stickers)
}

/** a sticker in a chat, clicked: who made it, where it comes from, save it or join its server; staff can delete it */
async function stickerInfo(url, name) {
  const x = await req('sticker:info', { url, name });
  if (x.error) return toast(t(x.error), 'error');
  const from = x.official ? 'ReTidl' : x.server ? esc(x.server.name) : t(x.serverGone ? 'A server that no longer has it' : 'A profile');
  const m = modal({
    title: x.name ? `:${x.name}:` : t('Sticker'), footer: false, cls: 'sticker-info',
    body: `<div class="sti-pic"><img src="${esc(url)}" alt=""></div>
      ${x.by ? `<div class="sti-row" data-user="${esc(x.by.id)}">${avatar(x.by, 32, { frame: false })}<div><small>${t('Made by')}</small><b data-nt>${esc(x.by.displayName || x.by.username)}</b></div></div>` : ''}
      <div class="sti-row">${icon(x.server ? 'compass' : 'friends', 22)}<div><small>${t('Comes from')}</small><b data-nt>${from}</b></div></div>
      <div class="sti-btns">
        ${x.canSave ? `<button type="button" class="btn btn-brand" data-sti="save">${t('Save to my stickers')}</button>` : ''}
        ${x.clip ? `<button type="button" class="btn btn-grey" data-sti="watch">${t('Watch clip')}</button>` : ''}
        ${x.mine ? `<p class="field-hint">${t('It is in your stickers.')}</p>` : ''}
        ${x.server && !x.server.member && x.server.public ? `<button type="button" class="btn btn-brand" data-sti="join">${t('Join the server to get it')}</button>` : ''}
        ${x.server && !x.server.member && !x.server.public ? `<p class="field-hint">${t('This server is private: you need an invite to get it.')}</p>` : ''}
        ${x.canDelete ? `<button type="button" class="btn btn-red-outline" data-sti="purge">${t('Delete everywhere')}</button>` : ''}
      </div>`,
    onOpen: (f) => f.addEventListener('click', async (e) => {
      const a = e.target.closest('[data-sti]')?.dataset.sti;
      if (a === 'watch') { m.close(); (await import('./app.js')).openClipsTab(x.clip); }
      if (a === 'save') {
        const r = await req('sticker:save', { url, name: x.name });
        if (r.error) return toast(t(r.error), 'error');
        S.me.stickers = r.stickers;
        toast(t('Saved.'));
        m.close();
      }
      if (a === 'join') {
        const r = await req('discover:join', { serverId: x.server.id });
        if (r.error) return toast(t(r.error), 'error');
        toast(t('You joined {name}.', { name: x.server.name }));
        m.close();
      }
      if (a === 'purge' && await confirmModal({ title: t('Delete this sticker everywhere?'), body: t('It goes from everyone who has it and from the chats it was sent in.'), submit: t('Delete'), danger: true })) {
        const r = await req('sticker:purge', { url });
        if (r.error) return toast(t(r.error), 'error');
        toast(t('Deleted.'));
        m.close();
      }
    }),
  });
}
document.addEventListener('click', (e) => {
  const s = e.target.closest?.('[data-sticker-info]');
  if (s) stickerInfo(s.dataset.stickerInfo, s.dataset.name);
});
