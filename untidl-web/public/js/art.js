// Art (server/art.js): art on profiles ("Your Art": 6 small photos and the full art page), the Art tab in Sosyal
// (newest art and the commissions on offer), offering commissions (what you can make, the price in Dalga), ordering
// (paid now, held by ReTidl until the art is delivered and accepted; the artist gets 70%), and "My commissions": deliver,
// accept, or report as not completed.
import { S, nameHTML, uname, staffCan } from './state.js';
import { req } from './net.js';
import { $, $$, esc, avatar, toast, pickFile, readImage } from './util.js';
import { icon } from './icons.js';
import { modal, confirmModal } from './ui.js';
import { t } from './i18n.js';

const dalgaHave = () => Math.floor((S.me?.dalga || 0) / 10);
const STATUS = { paid: ['Being made', 'blue'], delivered: ['Delivered', 'green'], done: ['Done', 'green'], disputed: ['Reported: ReTidl is looking', 'red'], refunded: ['Refunded', 'grey'], cancelled: ['Cancelled', 'grey'] };

async function uploadPhoto(file) {
  const img = await readImage(file, 2048, { keepGifUnder: 0 }).catch(() => null);
  if (!img) return { error: 'That file is not a picture we can read.' };
  return req('clips:photo', { image: img.url });
}

/** 1–5 stars (½ shown as a half); pick: buttons that choose */
export const starsHTML = (v, pick = false) => `<span class="stars${pick ? ' pick' : ''}">${[1, 2, 3, 4, 5].map((i) => {
  const cls = v >= i ? 'full' : v >= i - 0.5 ? 'half' : '';
  return pick ? `<button type="button" class="${cls}" data-star="${i}" aria-label="${i}">★</button>` : `<i class="${cls}">★</i>`;
}).join('')}</span>`;
/** the watermark over a shown commission */
const markHTML = (name) => `<span class="cm-wm" aria-hidden="true">${`<b>ReTidl · @${esc(name)}</b>`.repeat(3)}</span>`;
const offerHTML = (o, me) => `<div class="art-offer">
  <button type="button" class="art-offer-who" data-art-user="${esc(o.user.id)}">${avatar(o.user, 28, { frame: false })}<b data-nt>${nameHTML(o.user)}</b></button>
  <div class="art-offer-title" data-nt>${esc(o.title)}</div>
  ${o.rating ? `<div class="art-rating">${starsHTML(o.rating.avg)} <small>${o.rating.avg.toFixed(1)} (${o.rating.n})</small></div>` : ''}
  ${o.desc ? `<p class="art-offer-desc" data-nt>${esc(o.desc)}</p>` : ''}
  <div class="art-offer-foot"><span class="art-price">${icon('wave', 14)} ${o.price} Dalga</span><small>${t('{n} days', { n: o.days })}</small>
  ${me ? `<button type="button" class="btn btn-grey btn-sm" data-offer-edit="${esc(o.id)}">${t('Edit')}</button>` : `<button type="button" class="btn btn-brand btn-sm" data-offer-order="${esc(o.id)}">${t('Order')}</button>`}</div>
</div>`;
const gridHTML = (pieces) => `<div class="art-grid">${pieces.map((p) => `<button type="button" data-piece="${esc(p.id)}"><img src="${esc(p.photo)}" alt="" loading="lazy"></button>`).join('')}</div>`;

/** the actions every art list shares (clicks inside `el`) */
function bind(el, state, redraw) {
  el.addEventListener('click', async (e) => {
    const pc = e.target.closest('[data-piece]');
    if (pc) { const p = state.pieces.find((x) => x.id === pc.dataset.piece); if (p) openPiece(p, () => { state.pieces = state.pieces.filter((x) => x.id !== p.id); redraw(); }); return; }
    const ord = e.target.closest('[data-offer-order]');
    if (ord) { const o = state.offers.find((x) => x.id === ord.dataset.offerOrder); if (o) openOrder(o); return; }
    const ed = e.target.closest('[data-offer-edit]');
    if (ed) { const o = state.offers.find((x) => x.id === ed.dataset.offerEdit); if (o) openOfferEditor(o, redraw.reload); return; }
    const u = e.target.closest('[data-art-user]');
    if (u) return openArtPage(u.dataset.artUser);
    const a = e.target.closest('[data-art]')?.dataset.art;
    if (a === 'post') return openPostArt(redraw.reload);
    if (a === 'offer') return openOfferEditor(null, redraw.reload);
    if (a === 'orders') return openArtOrders();
    if (a === 'all') return openArtPage(state.uid);
  });
}

// ---------------------------------------------------------------- "Your Art" on a profile
export async function renderArtSection(host, uid) {
  const el = document.createElement('div');
  host.replaceChildren(el);
  const me = uid === S.me.id;
  const state = { uid, pieces: [], offers: [], count: 0 };
  const noWave = !!S.me?.noWave; // (ReTidl, server/lockdown.js: no Wave, so no commissions sold for it)
  const redraw = () => {
    if (noWave) state.offers = [];
    if (!state.count && !state.offers.length && !me) { el.innerHTML = ''; return; }
    el.innerHTML = `<div class="art-sec">
      <div class="art-sec-head"><h3>${icon('palette', 18)} ${t(me ? 'Your Art' : 'Art')}</h3>${state.count ? `<button type="button" class="btn-link" data-art="all">${t('Open art page')} (${state.count})</button>` : ''}</div>
      ${state.pieces.length ? gridHTML(state.pieces) : me ? `<p class="field-hint">${t(noWave ? 'Show off your art here.' : 'Show off your art here, and sell commissions for Dalga.')}</p>` : ''}
      ${state.offers.length ? `<div class="art-offers">${state.offers.map((o) => offerHTML(o, me)).join('')}</div>` : ''}
      ${me ? `<div class="art-sec-acts"><button type="button" class="btn btn-grey btn-sm" data-art="post">${icon('image', 16)} ${t('Post art')}</button>${noWave ? '' : `<button type="button" class="btn btn-grey btn-sm" data-art="offer">${icon('wave', 16)} ${t('Offer a commission')}</button><button type="button" class="btn btn-grey btn-sm" data-art="orders">${icon('palette', 16)} ${t('My commissions')}</button>`}</div>` : ''}
    </div>`;
  };
  redraw.reload = async () => {
    const r = await req('art:of', { userId: uid });
    if (r.error || !el.isConnected) return;
    Object.assign(state, { pieces: r.pieces, offers: r.offers, count: r.count });
    redraw();
  };
  bind(el, state, redraw);
  await redraw.reload();
}

// ---------------------------------------------------------------- a profile's sections
// Stickers (the ones they made: stickers:of), Commissions (finished ones the artist shows, watermarked, with the
// buyer's stars), Art (renderArtSection) and IRL (their posts; a click opens them full screen, irl.js). On someone
// else's profile only the tabs with something in them; all four on your own.
const SECTIONS = [['stickers', 'Stickers', 'sticker'], ['commissions', 'Commissions', 'star'], ['art', 'Art', 'palette'], ['irl', 'IRL', 'image']];
export async function renderProfileSections(host, uid) {
  const el = document.createElement('div');
  host.replaceChildren(el);
  const me = uid === S.me.id;
  const [st, art, irl] = await Promise.all([req('stickers:of', { userId: uid }), req('art:of', { userId: uid }), req('irl:user', { userId: uid })]);
  if (!el.isConnected) return;
  const d = { stickers: st.error ? [] : st.stickers || [], art: art.error ? null : art, irl: irl.error ? [] : irl.posts || [] };
  const has = { stickers: d.stickers.length > 0, commissions: (d.art?.commissions || []).length > 0, art: !!(d.art && (d.art.count || d.art.offers?.length)), irl: d.irl.length > 0 };
  const shown = SECTIONS.filter(([k]) => me || has[k]);
  if (!shown.length) return;
  let tab = shown[0][0];
  const draw = () => {
    el.innerHTML = `<div class="pf-secs">
      <div class="pf-sec-tabs">${shown.map(([k, l, ic]) => `<button type="button" class="${tab === k ? 'on' : ''}" data-sec="${k}">${icon(ic, 16)} ${t(l)}</button>`).join('')}</div>
      <div class="pf-sec-body"></div></div>`;
    const body = $('.pf-sec-body', el);
    if (tab === 'stickers') body.innerHTML = d.stickers.length ? `<div class="pf-stk">${d.stickers.map((x) => `<div><img src="${esc(x.url)}" alt="${esc(x.name)}" title=":${esc(x.name)}:" loading="lazy"></div>`).join('')}</div>` : `<p class="field-hint">${t('Stickers you make show here.')}</p>`;
    if (tab === 'commissions') {
      const list = d.art?.commissions || [];
      body.innerHTML = `${d.art?.rating ? `<div class="art-rating big">${starsHTML(d.art.rating.avg)} <b>${d.art.rating.avg.toFixed(1)}</b> <small>${t('{n} ratings', { n: d.art.rating.n })}</small></div>` : ''}
        ${list.length ? `<div class="cm-grid">${list.map((c, i) => `<button type="button" class="cm-tile" data-cm="${i}"><img src="${esc(c.photo)}" alt="" loading="lazy">${markHTML(c.artist?.username || '')}${c.stars ? `<span class="cm-stars">${starsHTML(c.stars)}</span>` : ''}</button>`).join('')}</div>`
        : `<p class="field-hint">${me ? t('Finished commissions you choose to show (My commissions → Show on my profile) appear here.') : t('No commissions to show yet.')}</p>`}`;
    }
    if (tab === 'art') renderArtSection(body, uid);
    if (tab === 'irl') body.innerHTML = d.irl.length ? `<div class="pf-irl">${d.irl.map((p) => `<button type="button" data-irl-open="${esc(p.id)}"><img src="${esc(p.photos[0])}" alt="" loading="lazy">${p.photos.length > 1 ? `<span class="pf-irl-n">${icon('image', 14)} ${p.photos.length}</span>` : ''}${p.title ? `<b data-nt>${esc(p.title)}</b>` : ''}</button>`).join('')}</div>`
      : `<p class="field-hint">${me ? t('Your IRL posts show here.') : t('No IRL posts yet.')}</p>`;
  };
  el.addEventListener('click', (e) => {
    const s = e.target.closest('[data-sec]');
    if (s) { tab = s.dataset.sec; return draw(); }
    const c = e.target.closest('[data-cm]');
    if (c) {
      const x = d.art.commissions[+c.dataset.cm];
      return modal({ title: x.title, cls: 'cm-big-modal', submit: '', cancel: t('Close'),
        body: `<div class="cm-big"><img src="${esc(x.photo)}" alt="">${markHTML(x.artist?.username || '')}</div>${x.stars ? `<div class="art-rating big">${starsHTML(x.stars)}</div>` : ''}${x.review ? `<p class="cm-review" data-nt>“${esc(x.review)}”</p>` : ''}` });
    }
    const i = e.target.closest('[data-irl-open]');
    if (i) import('./irl.js').then((m) => m.openIrlViewer(uid, i.dataset.irlOpen));
  });
  draw();
}

// ---------------------------------------------------------------- someone's full art page
export async function openArtPage(uid) {
  const r = await req('art:of', { userId: uid, all: true });
  if (r.error) return toast(t(r.error), 'error');
  const who = r.pieces[0]?.user || r.offers[0]?.user || S.users?.[uid] || { id: uid, username: '' };
  const state = { uid, pieces: r.pieces, offers: r.offers };
  const m = modal({
    title: uid === S.me.id ? t('Your Art') : t("{name}'s art", { name: uname(who) }), cls: 'art-modal', submit: '', cancel: t('Close'),
    body: '<div data-art-page></div>',
  });
  const el = $('[data-art-page]', m.el);
  const me = uid === S.me.id;
  const redraw = () => {
    el.innerHTML = `${state.offers.length ? `<h3 class="art-h">${t('Commissions')}</h3><div class="art-offers">${state.offers.map((o) => offerHTML(o, me)).join('')}</div>` : ''}
      <h3 class="art-h">${t('Art')}</h3>${state.pieces.length ? gridHTML(state.pieces) : `<p class="field-hint">${t('No art yet.')}</p>`}`;
  };
  redraw.reload = async () => { const x = await req('art:of', { userId: uid, all: true }); if (!x.error) { state.pieces = x.pieces; state.offers = x.offers; redraw(); } };
  bind(el, state, redraw);
  redraw();
}

/** report a piece: why, then it's hidden for you and staff get a ticket (3 reports hide it for everyone) */
export function reportPiece(p, done) {
  const m = modal({ title: t('Report this art'), desc: t("What's wrong?"), submit: '', cancel: t('Cancel'),
    body: `<div class="irl-menu">${[['inappropriate', 'Nudity or sexual'], ['copyright', "Stolen / someone else's art"], ['harassment', 'Bullying or mean'], ['other', 'Something else']].map(([k, l]) => `<button type="button" class="btn btn-grey" data-cat="${k}">${icon('flag', 16)} ${t(l)}</button>`).join('')}</div>` });
  m.el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    const r = await req('art:piece:report', { id: p.id });
    if (r.error) return toast(t(r.error), 'error');
    req('report:create', { type: 'user', userId: p.user.id, field: 'profile', category: b.dataset.cat === 'copyright' ? 'other' : b.dataset.cat, artPieceId: p.id, details: `Art ${p.id}${b.dataset.cat === 'copyright' ? ' (stolen art)' : ''}` });
    m.close();
    toast(t("Thanks. You won't see it again, and ReTidl staff will look at it."));
    done?.();
  });
}

// ---------------------------------------------------------------- one piece, big
function openPiece(p, onGone) {
  const mine = p.user.id === S.me.id;
  const m = modal({
    title: '', cls: 'art-piece-modal', submit: '', cancel: t('Close'),
    body: `<img class="art-big" src="${esc(p.photo)}" alt="">
      <div class="art-piece-meta"><button type="button" class="art-offer-who" data-who>${avatar(p.user, 28, { frame: false })}<b data-nt>${nameHTML(p.user)}</b></button>
      ${mine || staffCan('ban') || staffCan('deleteMessages') ? `<button type="button" class="btn btn-red-outline btn-sm" data-del>${icon('trash', 14)} ${t('Delete')}</button>` : ''}
      ${mine ? '' : `<button type="button" class="btn btn-grey btn-sm" data-report>${icon('flag', 14)} ${t('Report')}</button>`}</div>
      ${p.caption ? `<p data-nt>${esc(p.caption)}</p>` : ''}`,
  });
  $('[data-who]', m.el).onclick = () => { m.close(); openArtPage(p.user.id); };
  const rep = $('[data-report]', m.el);
  if (rep) rep.onclick = () => reportPiece(p, () => { m.close(); onGone?.(); });
  const del = $('[data-del]', m.el);
  if (del) del.onclick = async () => {
    if (!(await confirmModal({ title: t('Delete this art?'), body: t('It is removed for everyone.'), submit: t('Delete'), danger: true }))) return;
    const r = await req('art:delete', { id: p.id });
    if (r.error) return toast(t(r.error), 'error');
    m.close();
    onGone?.();
  };
}

// ---------------------------------------------------------------- posting art
export function openPostArt(done) {
  let file = null;
  modal({
    title: t('Post your art'), desc: esc(t('Only art you made yourself. Everyone on ReTidl can see it on your profile and in the Art tab.')), submit: t('Post'), cancel: t('Cancel'),
    body: `<button type="button" class="art-pick" data-pick>${icon('image', 28)}<span>${t('Choose a picture')}</span></button>
      <label class="field-label">${t('Caption')}</label><textarea class="input" name="caption" maxlength="300" rows="3" placeholder="${esc(t('Say something about it (optional)'))}"></textarea>`,
    onOpen: (f) => {
      $('[data-pick]', f).onclick = async () => {
        const [x] = await pickFile('image/*');
        if (!x) return;
        file = x;
        $('[data-pick]', f).innerHTML = `<img src="${URL.createObjectURL(x)}" alt="">`;
      };
    },
    onSubmit: async (f) => {
      if (!file) return { error: t('Choose a picture of your art.') };
      const up = await uploadPhoto(file);
      if (up.error) return { error: t(up.error) };
      const r = await req('art:post', { photo: up.url, caption: f.caption.value });
      if (r.error) return { error: t(r.error) };
      toast(t('Your art is up!'));
      done?.();
    },
  });
}

// ---------------------------------------------------------------- offering a commission
export function openOfferEditor(offer, done, sendTo = null) {
  modal({
    title: offer ? t('Edit commission') : t('Offer a commission'),
    desc: esc(t('Say what you can make and the price in Dalga. People pay when they order; ReTidl holds the Dalga until you deliver and they accept it, then you get 70% (ReTidl keeps 30%).')),
    submit: offer ? t('Save') : t('Offer it'), cancel: t('Cancel'),
    body: `<label class="field-label">${t('Title')}</label><input class="input" name="title" maxlength="80" required value="${esc(offer?.title || '')}" placeholder="${esc(t('e.g. A drawing of your profile picture'))}">
      <div class="art-row"><div><label class="field-label">${t('Price (Dalga)')}</label><input class="input" name="price" type="number" min="1" max="5000" step="1" required value="${offer?.price || ''}"></div>
      <div><label class="field-label">${t('Days to make it')}</label><input class="input" name="days" type="number" min="1" max="60" step="1" value="${offer?.days || 7}"></div></div>
      <p class="field-hint" data-get></p>
      <label class="field-label">${t('Details')}</label><textarea class="input" name="desc" maxlength="600" rows="4" placeholder="${esc(t('Style, size, what is included…'))}">${esc(offer?.desc || '')}</textarea>
      ${offer ? `<button type="button" class="btn btn-red-outline btn-sm" data-close-offer>${t('Stop offering it')}</button>` : ''}`,
    onOpen: (f, api) => {
      const get = () => { const n = Number(f.price.value) || 0; $('[data-get]', f).textContent = n ? t('You get {n} Dalga for each order.', { n: Math.round(n * 7) / 10 }) : ''; };
      f.price.oninput = get;
      get();
      const c = $('[data-close-offer]', f);
      if (c) c.onclick = async () => { const r = await req('art:offer:close', { id: offer.id }); if (r.error) return api.error(t(r.error)); api.close(); done?.(); };
    },
    onSubmit: async (f) => {
      const r = await req('art:offer:save', { id: offer?.id, title: f.title.value, desc: f.desc.value, price: Number(f.price.value), days: Number(f.days.value) });
      if (r.error) return { error: t(r.error) };
      // (from a chat's composer: it goes into the chat as a card that can be ordered)
      if (sendTo && r.offer) await req('message:send', { channelId: sendTo, content: `${location.origin}/commission/${r.offer.id}`, nonce: Date.now().toString(36) + Math.random().toString(36).slice(2) });
      toast(offer ? t('Saved') : sendTo ? t('Sent') : t('Your commission is up!'));
      done?.();
    },
  });
}

// ---------------------------------------------------------------- ordering
export function openOrder(o) {
  modal({
    title: t('Order: {title}', { title: o.title }),
    desc: esc(t('You pay {n} Dalga now. ReTidl holds it until {name} delivers the art and you accept it. If it never comes, report it as not completed and ReTidl staff will look.', { n: o.price, name: uname(o.user) })),
    submit: t('Pay {n} Dalga', { n: o.price }), cancel: t('Cancel'),
    body: `<label class="field-label">${t('What do you want?')}</label><textarea class="input" name="details" maxlength="1000" rows="5" required placeholder="${esc(t('Describe it: the idea, colours, references…'))}"></textarea>
      <p class="field-hint">${t('You have {n} Dalga.', { n: dalgaHave() })}</p>`,
    onSubmit: async (f) => {
      if (dalgaHave() < o.price) return { error: t('You do not have enough Dalga.') };
      const r = await req('art:order', { offerId: o.id, details: f.details.value });
      if (r.error) return { error: t(r.error) };
      toast(t('Ordered! {name} has been told.', { name: uname(o.user) }));
      openArtOrders();
    },
  });
}

// ---------------------------------------------------------------- my commissions (ordered and to make)
export async function openArtOrders() {
  const m = modal({ title: t('My commissions'), cls: 'art-modal', submit: '', cancel: t('Close'), body: `<div data-orders><div class="clips-note">${t('Loading…')}</div></div>` });
  const el = $('[data-orders]', m.el);
  let list = [];
  const draw = () => {
    if (!list.length) { el.innerHTML = `<p class="field-hint">${t('No commissions yet. Order one from an artist in the Art tab, or offer your own.')}</p>`; return; }
    el.innerHTML = list.map((o) => {
      const [label, cls] = STATUS[o.status] || [o.status, 'grey'];
      const other = o.mine === 'buyer' ? o.artist : o.buyer;
      const acts = [];
      if (o.mine === 'artist' && o.status === 'paid') acts.push(`<button type="button" class="btn btn-brand btn-sm" data-o="deliver">${t('Deliver')}</button><button type="button" class="btn btn-grey btn-sm" data-o="cancel">${t('Cancel and refund')}</button>`);
      if (o.mine === 'buyer' && o.status === 'delivered') acts.push(`<button type="button" class="btn btn-brand btn-sm" data-o="accept">${t('Accept')}</button>`);
      if (o.mine === 'buyer' && ['paid', 'delivered'].includes(o.status)) acts.push(`<button type="button" class="btn btn-red-outline btn-sm" data-o="report">${icon('flag', 14)} ${t('Not completed')}</button>`);
      return `<div class="art-order" data-id="${esc(o.id)}">
        <div class="art-order-head">${avatar(other, 32, { frame: false })}<div class="art-order-txt"><b data-nt>${esc(o.title)}</b><small>${t(o.mine === 'buyer' ? 'from {name}' : 'for {name}', { name: uname(other) })} · ${o.price} Dalga${o.mine === 'artist' ? ` · ${t('you get {n}', { n: o.get })}` : ''}</small></div><span class="art-status ${cls}">${t(label)}</span></div>
        <p class="art-order-details" data-nt>${esc(o.details)}</p>
        ${o.delivery ? `<div class="art-delivery"><a href="${esc(o.delivery.photo)}" target="_blank" rel="noopener"><img src="${esc(o.delivery.photo)}" alt=""></a>${o.delivery.note ? `<p data-nt>${esc(o.delivery.note)}</p>` : ''}</div>` : ''}
        ${o.status === 'done' && o.mine === 'buyer' ? `<div class="art-rate"><span>${o.rating ? t('Your rating') : t('Rate this commission')}</span>${starsHTML(o.rating?.stars || 0, true)}</div>` : ''}
        ${o.status === 'done' && o.mine === 'artist' && o.rating ? `<div class="art-rate"><span>${t('Their rating')}</span>${starsHTML(o.rating.stars)}${o.rating.text ? `<p data-nt>“${esc(o.rating.text)}”</p>` : ''}</div>` : ''}
        ${o.status === 'done' && o.mine === 'artist' && o.delivery ? `<label class="art-pub"><input type="checkbox" data-o="public" ${o.public ? 'checked' : ''}> ${t('Show on my profile (with a watermark)')}</label>` : ''}
        ${o.autoAt && o.mine === 'buyer' ? `<p class="field-hint">${t('Accepted by itself on {date} unless you report it.', { date: new Date(o.autoAt).toLocaleDateString() })}</p>` : ''}
        ${acts.length ? `<div class="art-order-acts">${acts.join('')}</div>` : ''}
      </div>`;
    }).join('');
  };
  const load = async () => { const r = await req('art:orders'); if (!r.error) { list = r.orders; draw(); } };
  el.onclick = async (e) => {
    const star = e.target.closest('[data-star]');
    if (star) {
      const o = list.find((x) => x.id === star.closest('[data-id]').dataset.id);
      const r = await req('art:rate', { id: o.id, stars: +star.dataset.star });
      if (r.error) return toast(t(r.error), 'error');
      toast(t('Thanks for rating!'));
      return load();
    }
    const b = e.target.closest('[data-o]');
    if (!b) return;
    const o = list.find((x) => x.id === b.closest('[data-id]').dataset.id);
    if (b.dataset.o === 'public') { const r = await req('art:public', { id: o.id, on: b.checked }); if (r.error) toast(t(r.error), 'error'); return load(); }
    const a = b.dataset.o;
    if (a === 'deliver') return deliver(o, load);
    if (a === 'cancel') {
      if (!(await confirmModal({ title: t('Cancel this commission?'), body: t('{name} gets all {n} Dalga back.', { name: uname(o.buyer), n: o.price }), submit: t('Cancel and refund'), danger: true }))) return;
      const r = await req('art:cancel', { id: o.id });
      if (r.error) toast(t(r.error), 'error');
      return load();
    }
    if (a === 'accept') {
      if (!(await confirmModal({ title: t('Accept the art?'), body: t('{name} gets paid now. This cannot be undone.', { name: uname(o.artist) }), submit: t('Accept') }))) return;
      const r = await req('art:accept', { id: o.id });
      if (r.error) toast(t(r.error), 'error'); else toast(t('Done! Thanks for supporting an artist.'));
      return load();
    }
    if (a === 'report') return reportOrder(o, load);
  };
  load();
}

function deliver(o, after) {
  let file = null;
  modal({
    title: t('Deliver: {title}', { title: o.title }), desc: esc(t('Add the finished art. {name} can accept it (you get paid) or report it; with no answer you are paid after 3 days.', { name: uname(o.buyer) })),
    submit: t('Deliver'), cancel: t('Cancel'),
    body: `<button type="button" class="art-pick" data-pick>${icon('image', 28)}<span>${t('Choose the finished art')}</span></button>
      <label class="field-label">${t('A note (optional)')}</label><textarea class="input" name="note" maxlength="600" rows="3"></textarea>`,
    onOpen: (f) => { $('[data-pick]', f).onclick = async () => { const [x] = await pickFile('image/*'); if (!x) return; file = x; $('[data-pick]', f).innerHTML = `<img src="${URL.createObjectURL(x)}" alt="">`; }; },
    onSubmit: async (f) => {
      if (!file) return { error: t('Add a photo of the finished art.') };
      const up = await uploadPhoto(file);
      if (up.error) return { error: t(up.error) };
      const r = await req('art:deliver', { id: o.id, photo: up.url, note: f.note.value });
      if (r.error) return { error: t(r.error) };
      toast(t('Delivered!'));
      after();
    },
  });
}

function reportOrder(o, after) {
  modal({
    title: t('Report: not completed'), desc: esc(t('The Dalga stays held while ReTidl staff look at it. They give it back to you or pay the artist.')), submit: t('Report'), cancel: t('Cancel'), danger: true,
    body: `<label class="field-label">${t('What went wrong?')}</label><textarea class="input" name="reason" maxlength="1000" rows="4" required placeholder="${esc(t('Nothing was delivered, it is not what I ordered, it was stolen art…'))}"></textarea>`,
    onSubmit: async (f) => {
      const r = await req('art:report', { id: o.id, reason: f.reason.value });
      if (r.error) return { error: t(r.error) };
      req('report:create', { type: 'user', userId: o.artist.id, field: 'profile', category: 'other', artOrderId: o.id, details: `Art commission not completed: ${o.title}\n${f.reason.value}` });
      toast(t('Reported. ReTidl staff will look at it.'));
      after();
    },
  });
}

// ---------------------------------------------------------------- the Art tab (Sosyal): Art | Commissions
const feedHTML = (p) => `<article class="art-post">
  <header><button type="button" class="art-offer-who" data-art-user="${esc(p.user.id)}">${avatar(p.user, 34, { frame: false })}<span><b data-nt>${nameHTML(p.user)}</b><small>${new Date(p.at).toLocaleDateString()}</small></span></button>
  ${p.user.id === S.me.id || staffCan('ban') || staffCan('deleteMessages') ? `<button type="button" class="btn-link" data-del-piece="${esc(p.id)}">${icon('trash', 16)}</button>` : ''}</header>
  <img src="${esc(p.photo)}" alt="" loading="lazy" data-piece="${esc(p.id)}">
  ${p.caption ? `<p data-nt><b>${esc(p.user.displayName || p.user.username)}</b> ${esc(p.caption)}</p>` : ''}
  <div class="art-acts"><button type="button" data-art-like="${esc(p.id)}" class="${p.liked ? 'on' : ''}">${icon('heart', 20)} <span>${p.likes || ''}</span></button><button type="button" data-art-comments="${esc(p.id)}">${icon('comment', 20)} <span>${p.comments || ''}</span></button>${p.user.id === S.me.id ? '' : `<button type="button" data-art-repost="${esc(p.id)}" class="${p.reposted ? 'on green' : ''}">${icon('repost', 20)} <span>${p.reposts || ''}</span></button>`}<button type="button" data-art-share="${esc(p.id)}">${icon('forward', 20)}</button></div>
  <button type="button" class="btn-link art-post-more" data-art-user="${esc(p.user.id)}">${t('See their art and commissions')} ›</button>
</article>`;

export async function renderArtTab(host) {
  // (its own box: the tab's body is used again by other tabs, so its clicks must not stay on it)
  const el = document.createElement('div');
  host.replaceChildren(el);
  let tab = 'art', loading = false, observer = null;
  const state = { uid: S.me.id, pieces: [], offers: [], more: true };
  const redraw = () => {
    observer?.disconnect();
    el.innerHTML = `<div class="cp-page art-tab">
      <div class="art-tab-head"><h2>${icon('palette', 24)} ${t('Art')}</h2>
        <div class="art-sec-acts">${tab === 'art' ? `<button type="button" class="btn btn-brand btn-sm" data-art="post">${icon('plus', 16)} ${t('Post art')}</button>` : `<button type="button" class="btn btn-brand btn-sm" data-art="offer">${icon('plus', 16)} ${t('Offer a commission')}</button><button type="button" class="btn btn-grey btn-sm" data-art="orders">${t('My commissions')}</button>`}</div></div>
      <div class="art-tabs"><button type="button" class="${tab === 'art' ? 'active' : ''}" data-art-tab="art">${icon('palette', 18)} ${t('Art')}</button><button type="button" class="${tab === 'commissions' ? 'active' : ''}" data-art-tab="commissions">${icon('wave', 18)} ${t('Commissions')}</button></div>
      ${tab === 'art'
        ? (state.pieces.length ? `<div class="art-feed">${state.pieces.map(feedHTML).join('')}</div>${state.more ? `<div class="art-sentinel">${t('Loading…')}</div>` : ''}` : loading ? `<div class="clips-note">${t('Loading…')}</div>` : `<div class="cp-empty">${icon('palette', 32)}<p>${t('No art yet. Be the first to post yours!')}</p></div>`)
        : (state.offers.length ? `<div class="art-offers art-offers-list">${state.offers.map((o) => offerHTML(o, o.user.id === S.me.id)).join('')}</div>` : `<div class="cp-empty">${icon('wave', 32)}<p>${t('No commissions on offer yet. Offer yours!')}</p></div>`)}
    </div>`;
    // (more art as the end comes into view)
    const sen = $('.art-sentinel', el);
    if (sen) { observer = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) more(); }, { rootMargin: '600px' }); observer.observe(sen); }
  };
  const more = async () => {
    if (loading || !state.more || !el.isConnected) return;
    loading = true;
    const r = await req('art:fyp', { offset: state.pieces.length });
    loading = false;
    if (r.error) { state.more = false; return redraw(); }
    state.pieces = [...state.pieces, ...r.pieces.filter((p) => !state.pieces.some((q) => q.id === p.id))];
    state.more = r.more;
    if (tab === 'art') redraw();
  };
  redraw.reload = async () => {
    const [f, o] = await Promise.all([req('art:fyp', { offset: 0 }), req('art:offers')]);
    if (!el.isConnected) return;
    state.pieces = f.error ? [] : f.pieces; state.more = !f.error && f.more;
    state.offers = o.error ? [] : o.offers;
    redraw();
  };
  bind(el, state, redraw);
  el.addEventListener('click', async (e) => {
    const tb = e.target.closest('[data-art-tab]');
    if (tb) { tab = tb.dataset.artTab; return redraw(); }
    const piece = (id) => state.pieces.find((p) => p.id === id);
    const lk = e.target.closest('[data-art-like]');
    if (lk) { const p = piece(lk.dataset.artLike); const r = await req('art:like', { id: p.id }); if (r.error) return toast(t(r.error), 'error'); Object.assign(p, { liked: r.liked, likes: r.likes }); return redraw(); }
    const rp = e.target.closest('[data-art-repost]');
    if (rp) { const p = piece(rp.dataset.artRepost); const r = await req('art:repost', { id: p.id }); if (r.error) return toast(t(r.error), 'error'); Object.assign(p, { reposted: r.reposted, reposts: r.reposts }); if (r.reposted) toast(t('Reposted it')); return redraw(); }
    const sh = e.target.closest('[data-art-share]');
    if (sh) { await navigator.clipboard?.writeText(`${location.origin}/art/${sh.dataset.artShare}`).catch(() => {}); return toast(t('Link copied')); }
    const cm = e.target.closest('[data-art-comments]');
    if (cm) { const p = piece(cm.dataset.artComments); return openArtComments(p, (d) => { p.comments = (p.comments || 0) + d; redraw(); }); }
    const del = e.target.closest('[data-del-piece]');
    if (del) {
      if (!(await confirmModal({ title: t('Delete this art?'), body: t('It is removed for everyone.'), submit: t('Delete'), danger: true }))) return;
      const r = await req('art:delete', { id: del.dataset.delPiece });
      if (r.error) return toast(t(r.error), 'error');
      state.pieces = state.pieces.filter((p) => p.id !== del.dataset.delPiece);
      redraw();
    }
  });
  loading = true;
  redraw();
  loading = false;
  await redraw.reload();
}

// ---------------------------------------------------------------- a commission sent in a chat (its link): a card with Order
export async function fillCommissionCards() {
  for (const el of $$('.art-chat-card:not(.filled)')) {
    el.classList.add('filled');
    const r = await req('art:offer:get', { id: el.dataset.commission });
    if (!r.offer) { el.innerHTML = `<div class="field-hint">${t('This commission is not available any more.')}</div>`; continue; }
    const o = r.offer;
    el.innerHTML = `<div class="art-offer art-chat-offer"><small class="art-kind">${icon('palette', 14)} ${t('Commission')}</small>${offerHTML(o, o.user.id === S.me.id).replace('<div class="art-offer">', '<div>')}</div>`;
    el.onclick = (e) => {
      if (e.target.closest('[data-offer-order]')) return openOrder(o);
      if (e.target.closest('[data-offer-edit]')) return openOfferEditor(o);
      if (e.target.closest('[data-art-user]')) return openArtPage(o.user.id);
    };
  }
}

// ---------------------------------------------------------------- a piece's comments
export async function openArtComments(p, onCount) {
  const m = modal({ title: t('Comments'), cls: 'art-modal', submit: '', cancel: t('Close'),
    body: `<div class="art-cmts"><div class="clips-note">${t('Loading…')}</div></div><div class="art-cmt-form"><input class="input" maxlength="300" placeholder="${esc(t('Add a comment…'))}"><button type="button" class="btn btn-brand btn-sm" data-send>${t('Send')}</button></div>` });
  const list = $('.art-cmts', m.el), input = $('.art-cmt-form input', m.el);
  let cs = [];
  const draw = () => { list.innerHTML = cs.length ? cs.map((c) => `<div class="art-cmt" data-id="${esc(c.id)}">${avatar(c.user, 30, { frame: false })}<div><b data-nt>${nameHTML(c.user)}</b><p data-nt>${esc(c.text)}</p></div>${c.mine || p.user.id === S.me.id ? `<button type="button" class="btn-link" data-rm>${icon('trash', 14)}</button>` : ''}</div>`).join('') : `<p class="field-hint">${t('No comments yet. Say something nice!')}</p>`; };
  const r = await req('art:comments', { id: p.id });
  cs = r.error ? [] : r.comments;
  draw();
  const send = async () => {
    const v = input.value.trim();
    if (!v) return;
    input.value = '';
    const x = await req('art:comment', { id: p.id, text: v });
    if (x.error) return toast(t(x.error), 'error');
    cs.push(x.comment); draw(); onCount?.(1);
  };
  $('[data-send]', m.el).onclick = send;
  input.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); send(); } };
  list.onclick = async (e) => {
    if (!e.target.closest('[data-rm]')) return;
    const id = e.target.closest('[data-id]').dataset.id;
    const x = await req('art:uncomment', { id: p.id, commentId: id });
    if (x.error) return toast(t(x.error), 'error');
    cs = cs.filter((c) => c.id !== id); draw(); onCount?.(-1);
  };
}

// ---------------------------------------------------------------- art sent in a chat (its link): the picture, who made it, open
export async function fillArtCards() {
  for (const el of $$('.art-piece-card:not(.filled)')) {
    el.classList.add('filled');
    const r = await req('art:piece:get', { id: el.dataset.artPiece });
    if (!r.piece) { el.innerHTML = `<div class="field-hint">${t('That art is gone.')}</div>`; continue; }
    const p = r.piece;
    el.innerHTML = `<button type="button" class="art-card-btn"><img src="${esc(p.photo)}" alt="" loading="lazy"><span class="art-card-who">${avatar(p.user, 20, { frame: false })}<b data-nt>${nameHTML(p.user)}</b></span>${p.caption ? `<span class="art-card-cap" data-nt>${esc(p.caption.slice(0, 90))}</span>` : ''}<span class="art-card-likes">${icon('heart', 13)} ${p.likes || 0}</span></button>`;
    el.onclick = () => openPiece(p);
  }
}
