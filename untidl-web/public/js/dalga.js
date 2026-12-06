// Dalga, ReTidl's own currency (server/dalga.js): its own page on Home (the balance, buying it, a code, frames, a tier,
// taking tips, the history), giving it to a friend, and a tip with a comment on a clip. The founder also makes gift links for Dalga or a frame here (gift codes, as for a tier: subs.js shows their card in a chat).
// On iPhone only the balance shows: nothing can be bought or spent there (App Store rules).
import { S, uname } from './state.js';
import { req } from './net.js';
import { $, avatar, copy, esc, toast, FRAMES } from './util.js';
import { icon } from './icons.js';
import { modal, confirmModal } from './ui.js';
import { t, LOCALE } from './i18n.js';

export const NO_PAY = window.accordMobile?.platform === 'ios';
// (in any phone app nothing is paid for with money: Google Play and the App Store want their own billing for it)
// (in the phone apps money is not taken by card, except in the Android APK from untidl.com: store 'direct'. A Google
// Play build never shows Stripe, Play's rules)
export const NO_MONEY = !!window.accordMobile && window.accordMobile.store !== 'direct';
// (an Android app build with Google Play Billing: packs are bought through Google, app/page.js + lib/billing.js)
const PLAY = NO_MONEY && !NO_PAY && !!window.accordMobile?.billing;
const toApp = (m) => window.ReactNativeWebView?.postMessage(JSON.stringify(m));
const fromApp = (type, ms = 8000) => new Promise((ok) => {
  const on = (e) => { if (e.detail?.type !== type) return; window.removeEventListener('accord:mobile', on); clearTimeout(tm); ok(e.detail); };
  const tm = setTimeout(() => { window.removeEventListener('accord:mobile', on); ok(null); }, ms);
  window.addEventListener('accord:mobile', on);
});
/** an amount as the server keeps it (tenths), as people read it */
export const dalgaText = (units) => `${((units || 0) / 10).toLocaleString(LOCALE, { maximumFractionDigits: 1 })}`;
/** an amount with the wave next to it, where a price shows */
export const wave = (n) => `<span class="wv">${n}${icon('wave', 15)}</span>`;
const TIER_NAMES = ['Tide Basic', 'Tide Plus', 'Tide Pro'];
const TIER_COLORS = ['#cd7f32', '#c0c7d1', '#ffd24a'];
const WHY = { slot: 'More room', invites: 'Invites', code: 'Code', buy: 'Bought', send: 'Sent to a friend', send_in: 'From a friend', tip: 'Tip', tip_in: 'Tip you got', sub: 'Tier', gift: 'Gift code', frame: 'Frame', staff: 'From ReTidl', boost: 'Clip boost', boost_back: 'Boost: back from what it didn’t reach' };
const nice = (k) => k.charAt(0).toUpperCase() + k.slice(1);

/** the page, from the wallet's button */
export const openDalga = () => import('./app.js').then((m) => m.openDalgaTab());

const heroHTML = (balance) => `<div class="dl-hero"><i class="dl-sea s1"></i><i class="dl-sea s2"></i>
  <div class="dl-brand">${icon('wave', 20)} ReTidl Dalga</div>
  <div class="dl-amount"><b>${dalgaText(balance)}</b>${icon('wave', 44)}</div>
  <p>${t('It can only be used inside ReTidl and can never be cashed out or refunded.')}</p>
</div>`;

// (from the server, so the page never promises extra Dalga before the server gives it)
let bonus = {};
export async function dalgaPage(page) {
  if (!$('.dalga-page', page)) page.innerHTML = `<div class="dalga-page">${heroHTML(S.me.dalga || 0)}<p class="field-hint dl-center" data-wait>${t('Loading…')}</p></div>`;
  const [r, fr] = await Promise.all([req('dalga:info'), req('frames:list')]);
  if (r.error) {
    $('.dalga-page', page).insertAdjacentHTML('beforeend', `<div class="nt-box dl-box dl-center">${esc(t(r.error))} <button type="button" class="btn btn-grey btn-sm" data-retry>${t('Try again')}</button></div>`);
    if (PLAY) playPrices(page);
    page.onclick = (e) => { if (e.target.closest('[data-retry]')) dalgaPage(page); };
    return;
  }
  bonus = r.bonus || {};
  const when = (ts) => new Date(ts).toLocaleDateString(LOCALE, { dateStyle: 'medium' });
  const again = () => dalgaPage(page);
  const shop = fr.error ? [] : [
    ...FRAMES.map((k) => ({ key: k, name: nice(k), price: fr.rules[k]?.price, look: { frame: k } })),
    ...fr.frames.map((x) => ({ key: `x:${x.id}`, name: x.name, price: x.price, look: { frame: `x:${x.id}`, frameImg: x.image, frameFit: x.fit } })),
  ].filter((x) => x.price && !fr.owned.includes(x.key));
  const section = (title, body) => `<h2 class="nt-h dl-title">${esc(title)}</h2>${body}`;

  $('.dalga-page', page).innerHTML = `${heroHTML(r.balance)}
    ${NO_PAY ? `<p class="field-hint dl-center">${t('You cannot use Dalga in the iPhone app.')}</p>` : `
    ${S.me.salesPaused ? section(t('Buy Dalga'), `<div class="nt-box dl-box dl-center">${t('Purchases are paused for now.')}</div>`) : section(t('Buy Dalga'), PLAY
      ? `<div class="dl-cards" data-play-cards>${r.packs.map((n, i) => `<button type="button" class="dl-card ${i === 1 ? 'best' : ''}" data-play="dalga_${n}" disabled><span class="dl-card-ic">${icon('wave', 26)}</span><b>${n + (r.bonus?.[n] || 0)}</b>${r.bonus?.[n] ? `<span class="dl-bonus">${n} + ${r.bonus[n]}</span>` : ''}<small data-play-price>…</small></button>`).join('')}</div>`
      : NO_MONEY
      ? `<div class="nt-box dl-box dl-center">${t('Buying Dalga is coming to the Android app soon.')}</div>`
      : r.canBuy
      ? `<div class="dl-cards">${r.packs.map((n, i) => `<button type="button" class="dl-card ${i === 1 ? 'best' : ''}" data-pack="${n}"><span class="dl-card-ic">${icon('wave', 26)}</span><b>${n + (bonus[n] || 0)}</b>${bonus[n] ? `<span class="dl-bonus">${n} + ${bonus[n]}</span>` : ''}<small>₺${n * 10}</small></button>`).join('')}<button type="button" class="dl-card dl-invite" data-invite><span class="dl-inv-ic">${icon('personAdd', 26)}</span><b>${t('Free')}</b><span class="dl-inv-line">${t('Bring your crew, ride the wave')}</span><small>${t('Invite friends, earn Dalga')}</small></button></div>`
      : `<div class="nt-box dl-box">${t('Dalga is not on sale yet.')}</div>`)}
    ${section(t('Use a code'), `<div class="nt-box dl-box"><div class="row-gap"><input class="input" data-code placeholder="XXXX-XXXX-XXXX-XXXX" spellcheck="false" data-no-emoji><button type="button" class="btn btn-brand" data-redeem>Link</button></div></div>`)}
    ${shop.length ? section(t('Frames'), `<div class="dl-shop">${shop.map((x) => `<button type="button" class="dl-frameitem" data-buyframe="${esc(x.key)}" data-name="${esc(x.name)}" data-price="${x.price}">${avatar({ ...S.me, ...x.look }, 64)}<span data-nt>${esc(x.name)}</span>${wave(x.price)}</button>`).join('')}</div>`) : ''}
    ${section(t('More room'), `<div class="dl-cards">${[['stickers', 'sticker', 'One more sticker'], ['sounds', 'music', 'One more sound']].map(([k, ic, l]) => `<button type="button" class="dl-card" data-slot="${k}"><span class="dl-card-ic">${icon(ic, 26)}</span><b class="dl-tier" style="--tc:var(--text-strong)">${t(l)}</b>${wave(1)}<small>${t('2 months')}${r.slots?.[k] ? ` · ${t('{n} active', { n: r.slots[k] })}` : ''}</small></button>`).join('')}</div>`)}
    ${S.me.salesPaused ? '' : section(t('Get a tier with Dalga'), `<div class="dl-cards">${r.prices.map((p, i) => `<button type="button" class="dl-card" style="--tc:${TIER_COLORS[i]}" data-tier="${i + 1}" data-price="${p}"><b class="dl-tier">${esc(TIER_NAMES[i])}</b>${wave(p)}<small>${t('30 days')}</small></button>`).join('')}</div>`)}
    ${section(t('Gifts'), `<div class="nt-box dl-box"><label class="check-row dl-adult"><input type="checkbox" data-adult ${r.adult ? 'checked' : ''}><span>${t('People can send me tips. ReTidl keeps 20%, and it can never be cashed out.')}</span></label></div>`)}
    ${r.founder ? section(t('Founder'), `<div class="nt-box dl-box">
      <div class="dl-make">
        <select class="input" data-mk-kind><option value="dalga">Dalga</option><option value="frame">${t('Frame')}</option></select>
        <input class="input" type="number" min="1" max="100000" value="10" data-mk-n aria-label="${esc(t('Amount'))}">
        <select class="input" data-mk-key hidden>${[...FRAMES.map((k) => [k, nice(k)]), ...(fr.frames || []).map((x) => [`x:${x.id}`, x.name])].map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join('')}</select>
        <input class="input" type="number" min="1" max="20" value="1" data-mk-count aria-label="${esc(t('How many codes'))}">
        <button type="button" class="btn btn-brand" data-make>${t('Make codes')}</button>
      </div>
      <div class="dl-log dl-codes"></div>
      <button type="button" class="btn btn-grey btn-sm dl-pricing" data-pricing>${t('Frame prices')}</button>
      <div class="settings-divider"></div><label class="field-label">${t('Stripe publishable key')}</label>
      <div class="row-gap"><input class="input" data-paykey value="${esc(S.me.sub?.payKey || '')}" placeholder="pk_live_…" spellcheck="false" data-no-emoji><button type="button" class="btn btn-brand" data-savekey>${t('Save')}</button></div>
      <p class="field-hint">${t('Stripe Dashboard → Developers → API keys. This key is public, and turns on paying by card here.')}</p></div>`) : ''}`}
    ${r.log.length ? section(t('History'), `<div class="nt-box dl-box"><div class="dl-log">${r.log.map((l) => `<div><span>${esc(t(WHY[l.why] || l.why))}${l.who ? ` · <span data-nt>${esc(l.who)}</span>` : ''}</span><small>${when(l.at)}</small><b class="${l.n > 0 ? 'in' : ''}">${wave(`${l.n > 0 ? '+' : ''}${dalgaText(l.n)}`)}</b></div>`).join('')}</div></div>`) : ''}`;

  const codes = async () => {
    const box = $('.dl-codes', page);
    if (!box) return;
    const x = await req('dalga:codes');
    if (x.error) return;
    box.innerHTML = x.codes.map((c) => `<div class="${c.used ? 'used' : ''}"><span class="dl-what">${c.kind === 'frame' ? `${icon('sparkle', 14)} <span data-nt>${esc(c.name)}</span>` : wave(c.n)}</span><code>${esc(c.code)}</code><small data-nt>${c.used ? `${t('Used')} · ${esc(c.by || '')}` : ''}</small>${c.used ? '' : `<button type="button" class="btn btn-grey btn-sm" data-copylink="${esc(c.link)}">${icon('copy', 14)} ${t('Copy link')}</button>`}</div>`).join('');
  };
  codes();

  page.onchange = async (e) => {
    if (e.target.matches('[data-adult]')) {
      const x = await req('dalga:adult', { on: e.target.checked });
      if (x.error) { e.target.checked = !e.target.checked; toast(t(x.error), 'error'); }
    }
    if (e.target.matches('[data-mk-kind]')) {
      const frame = e.target.value === 'frame';
      $('[data-mk-n]', page).hidden = frame;
      $('[data-mk-key]', page).hidden = !frame;
    }
  };
  page.onclick = async (e) => {
    const cl = e.target.closest('[data-copylink]');
    if (cl) { copy(cl.dataset.copylink); return toast(t('Link copied')); }
    const play = e.target.closest('[data-play]');
    if (play) return buyOnPlay(play, page);
    if (e.target.closest('[data-invite]')) return import('./app.js').then((a) => a.openHomeTab('invites'));
    if (e.target.closest('[data-pricing]')) return pricingModal();
    if (e.target.closest('[data-savekey]')) {
      const key = $('[data-paykey]', page).value.trim();
      const x = await req('pay:key', { key });
      if (!x.error && S.me.sub) S.me.sub.payKey = key;
      return toast(x.error ? t(x.error) : t('Changes saved'), x.error ? 'error' : 'info');
    }
    if (e.target.closest('[data-make]')) {
      const x = await req('dalga:code', { kind: $('[data-mk-kind]', page).value, n: +$('[data-mk-n]', page).value, key: $('[data-mk-key]', page).value, count: +$('[data-mk-count]', page).value });
      if (x.error) return toast(t(x.error), 'error');
      copy(x.made.map((c) => c.link).join('\n'));
      toast(t('Link copied'));
      return codes();
    }
    if (e.target.closest('[data-redeem]')) {
      const code = $('[data-code]', page).value.trim();
      if (!code) return;
      if (/^DLG-/i.test(code)) { // (the first codes, from before they were gift links)
        const x = await req('dalga:redeem', { code });
        if (x.error) return toast(t(x.error), 'error');
        toast(t('Used'));
        return again();
      }
      return import('./subs.js').then((m) => m.redeemGift(code, again));
    }
    const p = e.target.closest('[data-pack]');
    if (p) return payScreen(+p.dataset.pack, page);
    const sl = e.target.closest('[data-slot]');
    if (sl) {
      if (!(await confirmModal({ title: t('More room'), body: t(sl.dataset.slot === 'sounds' ? 'One more sound for 2 months costs {n}.' : 'One more sticker for 2 months costs {n}.', { n: wave(1) }), submit: t('Pay') }))) return;
      const x = await req('dalga:slot', { kind: sl.dataset.slot });
      if (x.error) return toast(t(x.error), 'error');
      toast(t('Changes saved'));
      return again();
    }
    const f = e.target.closest('[data-buyframe]');
    if (f) { if (await buyFrame(f.dataset.buyframe, f.dataset.name, f.dataset.price)) again(); return; }
    const s = e.target.closest('[data-tier]');
    if (!s) return;
    if (!(await confirmModal({ title: t('Get a tier with Dalga'), body: t('{tier} for 30 days costs {n}. It does not renew by itself.', { tier: TIER_NAMES[+s.dataset.tier - 1], n: wave(s.dataset.price) }), submit: t('Pay') , paid: true }))) return;
    const x = await req('dalga:sub', { tier: +s.dataset.tier });
    if (x.error) return toast(t(x.error), 'error');
    toast(t('Enjoy your tier!'));
    again();
  };
}

/** "Ödeme", as for a tier: what is being bought and for how much; the button leads to Stripe's page */
function payScreen(count, page, gift = false) {
  if (NO_MONEY) return;
  const price = `₺${count * 10}`;
  let payIn = null;
  modal({
    title: 'Payment', cls: 'pay-modal', paid: true, cancel: null, submit: 'Continue to payment',
    body: `<div class="pay-for"><button type="button" data-for="me" class="${gift ? '' : 'on'}">${icon('person', 18)} ${t('Get it for yourself')}</button><button type="button" data-for="code" class="${gift ? 'on' : ''}">${icon('gift', 18)} ${t('Get a code')}</button></div>
      <div class="pay-plan" style="--tc:#58c7ff">${icon(gift ? 'gift' : 'wave', 30)}<div><b>${wave(count + (bonus[count] || 0))}</b>${bonus[count] ? `<span class="dl-bonus">${t('{n} + {extra} free', { n: count, extra: bonus[count] })}</span>` : ''}<span>${t(gift ? 'A gift code: whoever uses it first gets it' : 'One time')}</span></div><b class="pay-amount">${price}</b></div>
      <p class="field-hint">${t('Dalga can only be used inside ReTidl. It can never be cashed out, and it is not refunded except where the law says so.')}</p>
      <div class="pay-total"><span>${t("Today's total")}</span><b>${price}</b></div>
      <p class="field-hint pay-note">${icon('shield', 14)} ${t("You pay on Stripe's page. ReTidl never sees your card.")}</p>`,
    onOpen: async (f, api) => {
      f.addEventListener('click', (e) => {
        const b = e.target.closest('[data-for]');
        if (!b || (b.dataset.for === 'code') === gift) return;
        api.close();
        setTimeout(() => payScreen(count, page, b.dataset.for === 'code'), 120);
      });
      // (a code can also be made from Dalga you have)
      if (gift) {
        f.querySelector('.pay-plan').insertAdjacentHTML('afterend', `<button type="button" class="btn dl-waves dl-paywave" data-codewaves>${t('Buy with Waves')} · ${wave(count)}</button>`);
        f.querySelector('[data-codewaves]').onclick = async () => {
          const x = await req('dalga:giftcode', { count });
          if (x.error) return toast(t(x.error), 'error');
          api.close();
          showCode(x, page);
        };
      }
      const key = S.me.sub?.payKey;
      if (!key) return;
      const { methodsHTML, bindMethods } = await import('./pay.js');
      f.querySelector('.pay-note')?.remove();
      f.querySelector('.pay-total').insertAdjacentHTML('afterend', methodsHTML());
      payIn = bindMethods(f, { key, what: { what: 'dalga', count, gift }, lira: count * 10, openStripe: toStripe, close: api.close, done: (r) => (r.code ? showCode(r, page) : dalgaPage(page)) });
    },
    onSubmit: () => (payIn ? payIn() : toStripe()),
  });
  async function toStripe() {
      const x = await req('dalga:buy', { count, gift });
      if (x.error) return { error: t(x.error) };
      // (as for a tier: Stripe's page opens in this tab and comes back to ReTidl; the desktop app opens it in the browser)
      if (window.accordNative) { window.open(x.url, '_blank', 'noopener'); toast(t('The payment page is open. Your Dalga arrives as soon as the payment goes through.')); return; }
      toast(t('Opening the payment page…'));
      location.assign(x.url);
      return undefined;
  }
}

const showCode = (g, page) => import('./subs.js').then((m) => { m.showGiftCode(g); dalgaPage(page); });

/** the founder: for every frame, the tier it comes with (rented with the sub) and its price in Dalga (bought for good) */
async function pricingModal() {
  const r = await req('frames:list');
  if (r.error) return toast(t(r.error), 'error');
  const rows = [
    ...FRAMES.map((k) => ({ key: k, name: nice(k), ...r.rules[k], look: { frame: k } })),
    ...r.frames.map((x) => ({ key: `x:${x.id}`, name: x.name, tier: x.tier, price: x.price, look: { frame: `x:${x.id}`, frameImg: x.image, frameFit: x.fit } })),
  ];
  const TIERS = ['No tier', ...TIER_NAMES];
  modal({
    title: t('Frame prices'), footer: false, cls: 'dl-prices',
    desc: t('Tier: anyone with that tier wears it while they have it. Dalga: anyone can buy it for good. 0 means not for sale.'),
    body: `<input class="input" data-find placeholder="${esc(t('Search'))}" spellcheck="false" data-no-emoji>
      <div class="dl-frames">${rows.map((x) => `<div class="dl-frame" data-key="${esc(x.key)}" data-name="${esc(x.name.toLocaleLowerCase('tr'))}">${avatar({ ...S.me, ...x.look }, 40)}<span data-nt>${esc(x.name)}</span>
        <select class="input" data-tier-of>${TIERS.map((n, i) => `<option value="${i}" ${x.tier === i ? 'selected' : ''}>${esc(i ? n : t(n))}</option>`).join('')}</select>
        <input class="input" type="number" min="0" max="10000" value="${x.price}" data-price-of aria-label="Dalga">${icon('wave', 16)}</div>`).join('')}</div>`,
    onOpen: (f) => {
      f.querySelector('[data-find]').oninput = (e) => { const q = e.target.value.trim().toLocaleLowerCase('tr'); f.querySelectorAll('.dl-frame').forEach((x) => { x.hidden = !x.dataset.name.includes(q); }); };
      f.addEventListener('change', async (e) => {
        const row = e.target.closest('.dl-frame');
        if (!row) return;
        const x = await req('frames:rule', { key: row.dataset.key, tier: +row.querySelector('[data-tier-of]').value, price: +row.querySelector('[data-price-of]').value });
        toast(x.error ? t(x.error) : t('Changes saved'), x.error ? 'error' : 'info');
      });
    },
  });
}

const amountField = (presets) => `<div class="dl-packs">${presets.map((n, i) => `<label class="dl-pack dl-amt"><input type="radio" name="count" value="${n}" ${i ? '' : 'checked'}><b>${wave(n)}</b></label>`).join('')}</div>`;

/** give Dalga to a friend */
export function sendDalga(uid) {
  if (NO_PAY) return;
  const u = S.users[uid];
  modal({
    title: t('Send Dalga to {name}', { name: u ? uname(u) : '' }), submit: 'Send',
    desc: t('They get all of it. This cannot be undone.'),
    body: amountField([1, 5, 10, 25, 50]),
    onSubmit: async (f) => {
      const r = await req('dalga:send', { userId: uid, count: +f.count.value });
      if (r.error) return { error: t(r.error) };
      toast(t('Sent!'));
    },
  });
}

/**
 * A gift with a comment under someone's clip, as YouTube's Super Thanks: the comment as it will show, four amounts, and
 * a button. It stays at the top of the comments. `done(x)` gets what clips:comment answered.
 */
export function tipModal(clipId, creator, done) {
  if (NO_PAY) return;
  const AMOUNTS = [1, 5, 10, 50];
  const color = (n) => (n >= 50 ? '#ff4d6d' : n >= 10 ? '#ffb020' : n >= 5 ? '#2fd08a' : '#2aa7e8');
  let count = AMOUNTS[0];
  modal({
    title: creator ? t('Thank {name}', { name: uname(creator) }) : t('Send a gift'), submit: 'Send', cls: 'st-modal',
    desc: t('Send a gift to support the creator directly. They get 80%.'),
    body: `<div class="st-box"><span class="st-label">${t('Bonus')}</span><div class="st-comment">${avatar(S.me, 36)}<div><b data-nt>${esc(uname(S.me))}</b><div class="st-line"><span class="st-chip" data-chip></span><span class="st-said" data-said data-nt>${esc(t('Thanks!'))}</span></div></div></div></div>
      <div class="st-amounts">${AMOUNTS.map((n, i) => `<button type="button" class="st-amt ${i ? '' : 'on'}" data-amt="${n}">${wave(n)}</button>`).join('')}</div>
      <input class="input" name="text" maxlength="300" autocomplete="off" placeholder="${esc(t('Thanks!'))}">
      <p class="field-hint">${t('The comment above is published with your gift and stays at the top. It cannot be cashed out or undone.')}</p>`,
    onOpen: (f) => {
      const draw = () => {
        const chip = f.querySelector('[data-chip]');
        chip.innerHTML = wave(count);
        chip.style.background = color(count);
      };
      draw();
      f.text.oninput = () => { f.querySelector('[data-said]').textContent = f.text.value.trim() || t('Thanks!'); };
      f.addEventListener('click', (e) => {
        const b = e.target.closest('[data-amt]');
        if (!b) return;
        count = +b.dataset.amt;
        f.querySelectorAll('[data-amt]').forEach((x) => x.classList.toggle('on', x === b));
        draw();
      });
    },
    onSubmit: async (f) => {
      const x = await req('clips:comment', { id: clipId, text: f.text.value.trim() || t('Thanks!'), dalga: count });
      if (x.error) return { error: t(x.error) };
      done?.(x);
    },
  });
}

/** buy a frame; true once it is yours */
export async function buyFrame(key, name, price) {
  if (NO_PAY) return false;
  if (!(await confirmModal({ title: t('Buy this frame'), body: t('{name} costs {n}.', { name: esc(name), n: wave(price) }), submit: t('Buy'), paid: true }))) return false;
  const r = await req('frame:buy', { key });
  if (r.error) { toast(t(r.error), 'error'); return false; }
  toast(t('The frame is yours!'));
  return true;
}

/** Google's prices for the packs (in the phone's currency), from the app */
async function playPrices(page) {
  toApp({ type: 'billing:products' });
  const r = await fromApp('billing:products');
  const box = page.querySelector('[data-play-cards]');
  if (!box) return;
  const price = Object.fromEntries((r?.products || []).map((x) => [x.id, x.price]));
  box.querySelectorAll('[data-play]').forEach((b) => {
    const p = price[b.dataset.play];
    b.disabled = !p;
    b.querySelector('[data-play-price]').textContent = p || t('Not available yet');
  });
}
/** one pack through Google Play: Google's sheet, then the server checks it and gives the Dalga */
async function buyOnPlay(btn, page) {
  if (btn.disabled) return;
  btn.disabled = true;
  toApp({ type: 'billing:buy', sku: btn.dataset.play });
  let r = await fromApp('billing:result', 10 * 60e3);
  while (r?.type === 'pending') { toast(t('The payment is still pending. Your Dalga arrives when it goes through.')); r = await fromApp('billing:result', 10 * 60e3); }
  btn.disabled = false;
  if (r?.type === 'done') { toast(t('{what} added.', { what: `${r.dalga} Dalga` })); return dalgaPage(page); }
  if (r?.type === 'error') toast(t(r.message || 'The payment did not go through.'), 'error');
}
