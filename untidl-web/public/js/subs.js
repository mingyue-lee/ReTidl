// Tide: ReTidl's subscription, Tide Basic / Plus / Pro (server/subs.js). A page on Home: a deep-sea header over
// rolling waves (your Tide, or what Tide is), the three tiers as cards, everything side by side, your Tide's settings
// (name style, effect, screen share), the wallet and gift codes, and the founder's tools folded away.
// Paying happens on Stripe's page; gifts are codes (untidl.com/gift/CODE) that show as a card in a chat.
import { S, uname, nameAttrs } from './state.js';
import { req } from './net.js';
import { avatar, $, $$, h, esc, toast, prefs, savePrefs, copy, lsGet, lsSet } from './util.js';
import { waitForTour } from './tourgate.js';
import { icon } from './icons.js';
import { modal, confirmModal, paidAgreed } from './ui.js';
import { t, LOCALE } from './i18n.js';

const TIERS = [
  null,
  { name: 'Tide Basic', color: '#cd7f32', icon: 'heart', price: 60, list: ['Bronze supporter badge', 'Sound panel: 10 sounds', '60 stickers of your own', 'Clips up to 100 MB and 90 seconds', '25 clips a day', 'Story videos up to 45 seconds', 'A 300-character bio', '1 streak freeze a month', '10 Fast-Change profile slots'] },
  { name: 'Tide Plus', color: '#c0c7d1', icon: 'heart', price: 100, popular: true, list: ['Silver supporter badge', 'Sound panel: 15 sounds', '13 special profile picture frames', '100 stickers of your own', 'Clips up to 150 MB and 120 seconds', '40 clips a day', 'Story videos up to 60 seconds', 'A 400-character bio', '2 streak freezes a month', '10 Fast-Change profile slots', 'Two-colour name', '1080p high-quality screen share', '+25 emoji for a server you own'] },
  { name: 'Tide Pro', color: '#ffd24a', icon: 'crown', price: 170, list: ['Gold supporter badge', 'Clips up to 2 minutes (120 seconds)', 'Sound panel: 20 sounds', "Your servers' sounds in any call", 'Everything in Tide Plus', 'A 500-character bio', '4 streak freezes a month', 'Name fonts', 'Profile effects', 'Custom profile picture frames', 'Six more pet accessories', '1080p screen share at 60 fps', '+50 emoji for a server you own'], bonus: true },
];
// The iPhone app can't sell anything outside Apple's in-app purchase (App Store rules): there, nothing here can be
// bought, gifted or donated. A tier you already have still shows, and can be cancelled.
const NO_PAY = window.accordMobile?.platform === 'ios';
// (the Android app: a tier only with Dalga, no card or subscription)
// (in the phone apps money is not taken by card, except in the Android APK from untidl.com: store 'direct'. A Google
// Play build never shows Stripe, Play's rules)
const NO_MONEY = !!window.accordMobile && window.accordMobile.store !== 'direct';
const FEATURES = [
  ['heart', 'A badge next to your name', 'Bronze, silver or gold, on your messages and your profile.'],
  ['sticker', 'More stickers', 'Up to 100 of your own, in every chat.'],
  ['music', 'Sound panel', 'Up to 20 of your own, for every call.'],
  ['clips', 'Longer clips', 'Up to 150 MB and 2 minutes, and more of them a day.'],
  ['edit', 'A name that stands out', 'Two colours and your own font for your name.'],
  ['sparkle', 'Profile effects', 'A moving effect over your profile, and a longer bio.'],
  ['star', 'Streak freezes', 'A missed day does not end your streak.'],
  ['video', 'Sharper screen share', '1080p in high quality, up to 60 fps.'],
  ['gift', 'Gifts', 'Give a month to a friend with a gift code.'],
];
const FONTS = [['', 'Normal'], ['serif', 'Classic'], ['mono', 'Typewriter'], ['script', 'Handwriting'], ['bolditalic', 'Bold italic'], ['wide', 'Wide'], ['caps', 'Small caps'],
  ['rounded', 'Rounded'], ['heavy', 'Heavy'], ['elegant', 'Elegant'], ['thin', 'Thin'], ['retro', 'Retro'], ['outline', 'Outline']];
// a moving name (Tide Pro, like the fonts)
const ANIMS = [['', 'None'], ['glow', 'Glow'], ['shimmer', 'Shine'], ['rainbow', 'Rainbow'], ['pulse', 'Pulse'], ['neon', 'Neon'], ['wave', 'Wave']];
const openEffects = (done) => import('./store.js').then((m) => m.openEffectPicker(done));
const day = (ts) => new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
const tl = (n) => `₺${n}`;
// a tier on sale: the old price crossed out, the new one, and how much less it is
const off = (x) => (x.was ? Math.round((1 - x.price / x.was) * 100) : 0);
const priceHTML = (x) => (NO_PAY ? t('You cannot upgrade from the app.') : NO_MONEY ? t('Get it with Dalga') : `${x.was ? `<s class="price-was">${tl(x.was)}</s> ` : ''}<b>${tl(x.price)}</b>`);
const saleTag = (x) => (x.was && !NO_MONEY ? `<span class="price-off">${t('{n}% off', { n: off(x) })}</span>` : '');
/** "Bir aylık Tide Pro", "7 günlük Tide Pro", "3 aylık Tide Pro", "1 yıllık Tide Pro": what a gift gives */
const giftText = (tierName, days = 30) => (days === 30 ? t('One month of {tier}', { tier: tierName })
  : days % 365 === 0 ? t('{n} years of {tier}', { n: days / 365, tier: tierName })
    : days % 30 === 0 ? t('{n} months of {tier}', { n: days / 30, tier: tierName }) : t('{n} days of {tier}', { n: days, tier: tierName }));

/** a boost code (server boosts instead of a tier): how it looks, and what it gives in words */
const BOOST_LOOK = { name: 'Server Boost', color: '#ff73fa', boost: true };
const timeText = (days = 30) => (days % 365 === 0 ? t('{n} years', { n: days / 365 }) : days % 30 === 0 ? (days === 30 ? t('a month') : t('{n} months', { n: days / 30 })) : days === 1 ? t('a day') : t('{n} days', { n: days }));
const boostText = (n, days = 30) => t(n === 1 ? '1 server boost for {time}' : '{n} server boosts for {time}', { n, time: timeText(days) });
/** what a gift code gives, in words: a tier for a while, or server boosts */
const giftWhat = (g) => (g.shop ? esc(g.shopName) : g.dalga ? `${g.dalga} Dalga` : g.frame ? t('The {name} frame', { name: esc(g.frameName) }) : g.boosts ? boostText(g.boosts, g.days) : giftText(esc(TIERS[g.tier].name), g.days));
const lookOf = (g) => (g.shop ? { name: g.shopName, color: '#8a5cf6' } : g.dalga ? { name: String(g.dalga), color: '#1f9be0', dalga: true } : g.frame ? { name: g.frameName, color: '#8a5cf6', framed: g } : g.boosts ? { ...BOOST_LOOK, name: t(BOOST_LOOK.name) } : TIERS[g.tier]);

/** what the pay screens say about paying: Stripe's page, Stripe's test mode, or (no Stripe set up) no payment at all */
const payNote = (sub) => (sub.pay === 'stripe'
  ? `<p class="field-hint pay-note">${icon('shield', 14)} ${t("You pay on Stripe's page. ReTidl never sees your card.")}</p>`
  : `<div class="sub-test">${icon('warning', 18)}<span>${t(sub.pay === 'stripe-test' ? "Stripe test mode: the payment page takes Stripe's test cards and no money moves." : 'This is a test. No payment is asked for and nothing is charged: confirming gives you the tier at once.')}</span></div>`);
// Tide Pro's extra: a free Tide Basic (bronze) gift code every month, to give anyone
const bonusHTML = (x) => (!x.bonus ? '' : `<span class="plan-2for1"><span class="p21-tag">${t('2 FOR THE PRICE OF 1')}</span>
  <span class="p21-halves"><span class="p21-half" style="--hc:${x.color}">${icon(x.icon, 22)}<b>${esc(x.name)}</b><small>${t('for you')}</small></span>
    <span class="p21-plus">+</span>
    <span class="p21-half" style="--hc:${TIERS[1].color}">${icon('gift', 22)}<b>${esc(TIERS[1].name)}</b><small>${t('free, every month, to give anyone')}</small></span></span>
  ${NO_MONEY ? '' : `<small class="p21-worth">${t('Worth {a} a month, you pay {b}', { a: `<s>${tl(x.price + TIERS[1].price)}</s>`, b: `<b>${tl(x.price)}</b>` })}</small>`}</span>`);
// a year at once: YEAR_MONTHS months' price (two months free); it renews every year (server/subs.js)
const YEAR = () => S.me?.sub?.yearMonths || 10;
const hasYear = () => !!S.me?.sub?.yearMonths; // (a server from before yearly: monthly only)
const yearTL = (x) => x.price * YEAR();
const yearLine = (x) => (NO_MONEY || NO_PAY || !hasYear() ? '' : `<span class="plan-year">${t('or {p} a year', { p: `<b>${tl(yearTL(x))}</b>` })} <em>${t('{n} months free', { n: 12 - YEAR() })}</em></span>`);
const planCard = (x, i) => `<button type="button" class="plan-card ${x.popular ? 'popular' : ''}" data-plan="${i}" style="--tc:${x.color}">
  ${x.popular ? `<span class="plan-pop">${t('POPULAR')}</span>` : ''}
  <span class="plan-name">${icon(x.icon, 22)} ${esc(x.name)}</span>
  <span class="plan-price">${priceHTML(x)}${NO_MONEY ? '' : `/${t('month')}`} ${saleTag(x)}</span>
  ${yearLine(x)}
  ${bonusHTML(x)}
  <span class="plan-list">${x.list.slice(0, 6).map((l) => `<span>${icon('check', 14)} ${t(l)}</span>`).join('')}</span></button>`;

const mayWave = () => !NO_PAY;
const wavePrice = (x) => x.price / 10 - 1; // (paid with Dalga: one cheaper; server/dalga.js TIER_OFF)
/** a month of a tier, paid with Dalga: it does not renew */
async function payWithWaves(tier, after, gift = false, channel = null, agreed = false) {
  const { wave } = await import('./dalga.js');
  const x = TIERS[tier];
  let yearly = false;
  if (gift || !hasYear()) {
    if (!(await confirmModal({ title: t('Buy with Waves'), body: gift ? t('A gift code for {tier} costs {n}.', { tier: esc(x.name), n: wave(wavePrice(x)) }) : t('{tier} for 30 days costs {n}. It does not renew by itself.', { tier: esc(x.name), n: wave(wavePrice(x)) }), paid: !agreed, submit: t('Pay') }))) return false;
  } else {
    // (yourself: 30 days, or a year for YEAR months' price; neither renews by itself)
    const choice = await new Promise((resolve) => {
      let done = false;
      modal({
        title: 'Buy with Waves', submit: 'Pay', paid: !agreed,
        body: `<div class="pay-len"><label><input type="radio" name="len" value="m" checked><span><b>${t('30 days')}</b><small>${wave(wavePrice(x))}</small></span></label>
          <label><input type="radio" name="len" value="y"><span><b>${t('1 year')} <em>${t('{n} months free', { n: 12 - YEAR() })}</em></b><small>${wave(x.price * YEAR() / 10 - 1)}</small></span></label></div>
          <p class="field-hint">${t('{tier} with Dalga does not renew by itself.', { tier: esc(x.name) })}</p>`,
        onSubmit: (f) => { done = true; resolve(f.len.value === 'y' ? 'y' : 'm'); },
        onClose: () => { if (!done) resolve(null); },
      });
    });
    if (!choice) return false;
    yearly = choice === 'y';
  }
  const r = await req(gift ? 'dalga:gift' : 'dalga:sub', { tier, channelId: channel, yearly });
  if (r.error) { toast(t(r.error), 'error'); return false; }
  if (!gift) toast(t('Enjoy your tier!'));
  else if (!channel) setTimeout(() => showGiftCode(r), 150);
  after?.();
  return true;
}

/** "Plan seç": the plans to choose from; picking one goes on to the payment screen */
function pickPlan(sub, { gift = false, channel = null, done } = {}) {
  if (NO_PAY) return;
  const m = modal({
    title: gift ? 'Choose a Gift' : 'Choose a Plan',
    cls: 'plan-modal',
    footer: false,
    body: `<div class="plan-pick">${TIERS.slice(1).map((x, i) => (!gift && sub.tier === i + 1 && sub.renews ? '' : planCard(x, i + 1))).join('')}</div>`,
  });
  m.el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-plan]');
    if (!b) return;
    m.close();
    setTimeout(() => payScreen(+b.dataset.plan, sub, { gift, channel, done }), 130);
  });
}

/** "Ödeme": what is being bought and for how much; the button leads to Stripe's page */
function payScreen(tier, sub, { gift = false, channel = null, done, yearly = false } = {}) {
  if (NO_MONEY) return void payWithWaves(tier, done, gift, channel);
  let payIn = null;
  const x = TIERS[tier], cur = !gift && sub.tier ? TIERS[sub.tier] : null;
  if (gift) yearly = false;
  const lira = yearly ? yearTL(x) : x.price;
  modal({
    title: 'Payment',
    cls: 'pay-modal',
    paid: true,
    back: 'Back',
    onBack: () => pickPlan(sub, { gift, channel, done }),
    cancel: null,
    submit: sub.pay === 'none' ? (gift ? 'Get the gift code' : cur ? 'Switch' : 'Subscribe') : cur && sub.paid ? 'Switch' : 'Continue to payment',
    // (who it is for: you, or a gift code to give anyone; from a chat's gift button it is always a code)
    body: `${channel ? '' : `<div class="pay-for"><button type="button" data-for="me" class="${gift ? '' : 'on'}">${icon('person', 16)} ${t('Get it for yourself')}</button><button type="button" data-for="code" class="${gift ? 'on' : ''}">${icon('gift', 16)} ${t('Get a code')}</button></div>`}
      ${gift || !hasYear() ? '' : `<div class="pay-bill"><button type="button" data-bill="m" class="${yearly ? '' : 'on'}">${t('Monthly')}</button><button type="button" data-bill="y" class="${yearly ? 'on' : ''}">${t('Yearly')} <em>${t('{n} months free', { n: 12 - YEAR() })}</em></button></div>`}
      <div class="pay-plan" style="--tc:${x.color}">${icon(gift ? 'gift' : x.icon, 30)}<div><b>${esc(x.name)}</b><span>${t(gift ? 'A gift: one month' : yearly ? 'Yearly' : 'Monthly')}</span></div><b class="pay-amount">${!yearly && x.was ? `<s class="price-was">${tl(x.was)}</s> ` : yearly ? `<s class="price-was">${tl(x.price * 12)}</s> ` : ''}${tl(lira)}</b></div>
      <p class="field-hint">${gift ? t('You get a gift code and a link. Whoever uses it first gets one month of {tier}. It is a one-time payment and does not renew.', { tier: `<b>${esc(x.name)}</b>` })
        : cur ? t('You switch from {a} to {b} right away. Your current month keeps its end date ({date}).', { a: `<b>${esc(cur.name)}</b>`, b: `<b>${esc(x.name)}</b>`, date: day(sub.until) })
          : yearly ? t('{tier} is a subscription that renews every year. You can cancel it any time on this page.', { tier: `<b>${esc(x.name)}</b>` }) : t('{tier} is a subscription that renews every month. You can cancel it any time on this page.', { tier: `<b>${esc(x.name)}</b>` })}</p>
      <div class="pay-total"><span>${t("Today's total")} ${yearly ? '' : saleTag(x)}</span><b>${tl(lira)}</b></div>
      ${payNote(sub)}`,
    onOpen: async (f, api) => {
      // (Monthly | Yearly: the same screen again, with the other price)
      f.querySelectorAll('[data-bill]').forEach((b) => b.addEventListener('click', () => {
        const y = b.dataset.bill === 'y';
        if (y === yearly) return;
        api.close();
        setTimeout(() => payScreen(tier, sub, { gift, channel, done, yearly: y }), 130);
      }));
      // yourself, a first subscription: the three ways to pay, right here (public/js/pay.js)
      const key = S.me.sub?.payKey;
      if (key && !gift && !sub.paid) {
        const { methodsHTML, bindMethods } = await import('./pay.js');
        f.querySelector('.pay-note')?.remove();
        // (the third way: the Dalga you have; it does not renew)
        const wPrice = yearly ? x.price * YEAR() / 10 - 1 : wavePrice(x);
        const wave = mayWave() ? { price: wPrice, have: Math.floor((S.me.dalga || 0) / 10), note: t(yearly ? '{tier} for a year with Dalga. It does not renew by itself.' : '{tier} for 30 days with Dalga. It does not renew by itself.', { tier: esc(x.name) }) } : null;
        f.querySelector('.pay-total')?.insertAdjacentHTML('afterend', methodsHTML(wave));
        const toStripe = async () => {
          const r = await req('sub:buy', { tier, yearly });
          if (r.error) return { error: t(r.error) };
          if (window.accordNative) window.open(r.url, '_blank', 'noopener'); else location.assign(r.url);
          return undefined;
        };
        const payWave = async () => {
          const r = await req('dalga:sub', { tier, yearly });
          if (r.error) return { error: t(r.error) };
          toast(t('Enjoy your tier!'));
          setTimeout(() => done?.(), 150);
          return undefined;
        };
        payIn = bindMethods(f, { key, what: { what: 'sub', tier, yearly }, openStripe: toStripe, payWave: wave ? payWave : null, close: api.close, done: (r) => { S.me.sub = r.sub; done?.(); } });
      }
      // (the other way to pay, next to the card: only where the three ways aren't shown, which have Dalga as one)
      if (mayWave() && !payIn) {
        f.querySelector('.pay-plan')?.insertAdjacentHTML('afterend', `<button type="button" class="btn dl-waves dl-paywave" data-paywaves>${t('Buy with Waves')} · <span class="wv">${wavePrice(x)}${icon('wave', 15)}</span></button>`);
        f.querySelector('[data-paywaves]')?.addEventListener('click', async () => { if (!paidAgreed(f)) return api.error(t('Tick the box to agree to the Paid Item Terms first.')); if (await payWithWaves(tier, done, gift, channel, true)) api.close(); });
      }
      f.addEventListener('click', (e) => {
        const b = e.target.closest('[data-for]');
        if (!b || (b.dataset.for === 'code') === gift) return;
        api.close();
        setTimeout(() => payScreen(tier, sub, { gift: b.dataset.for === 'code', channel, done }), 120);
      });
    },
    onSubmit: async () => {
      if (payIn) return payIn();
      const r = gift ? await req('gift:buy', { tier, channelId: channel }) : await req('sub:buy', { tier, yearly });
      if (r.error) return { error: t(r.error) };
      if (r.url) {
        // Stripe's page opens in this same tab, and Stripe brings you back to ReTidl after paying. (A new tab
        // opened after waiting for the server is blocked by phone browsers.) The desktop app opens it in the
        // browser either way.
        if (window.accordNative) { window.open(r.url, '_blank', 'noopener'); toast(t(gift ? 'The payment page is open. Your gift code arrives as soon as the payment goes through.' : 'The payment page is open. Your tier starts as soon as the payment goes through.')); return; }
        toast(t('Opening the payment page…'));
        location.assign(r.url);
        return;
      }
      if (r.sub) { S.me.sub = r.sub; toast(t('You now have {name}.', { name: x.name })); }
      if (r.code && !channel) setTimeout(() => showGiftCode(r), 150);
      setTimeout(() => done?.(), 150);
    },
  });
}
/** the phone app's Tide tab: straight to paying for one tier, for yourself or as a gift code */
export function buyTier(tier, gift = false) {
  if (NO_PAY) return;
  payScreen(tier, S.me.sub || { tier: 0, perks: {} }, { gift });
}
/** a gift code that was just made: the code and its link, ready to copy */
export function showGiftCode(g, after = null) {
  modal({
    title: 'Your Gift Code',
    desc: esc(t('Send this link or code to someone. Whoever uses it first gets the gift.')),
    submit: 'Done',
    cancel: null,
    body: `<div class="gift-code">${esc(g.code)}</div><div class="copy-box"><input class="input" readonly value="${esc(g.link)}"><button type="button" class="btn btn-brand btn-sm" data-copy>${t('Copy')}</button></div>
      ${after ? `<button type="button" class="btn-link gift-self" data-self>${icon('gift', 16)} ${t('Use it myself')}</button>` : ''}`,
    onOpen: (f, api) => {
      $('[data-copy]', f).onclick = () => { copy(g.link); toast(t('Link copied')); };
      if (after) $('[data-self]', f).onclick = () => { api.close(); setTimeout(() => redeemGift(g.code, after), 150); };
    },
  });
}

/** the gift button of a chat: choose a tier, pay, and the gift link is put in the chat */
export function giftToChat(c) {
  if (NO_PAY) return;
  pickPlan(S.me.sub || {}, { gift: true, channel: c.id });
}

/** use a gift code (typed in, or from a link someone sent) */
export async function redeemGift(code, after) {
  const p = await req('gift:peek', { code });
  if (p.error) return toast(t(p.error), 'error');
  const x = lookOf(p);
  if (p.claimed) return toast(t(p.byMe ? 'You already used this gift.' : 'That gift code was already used.'), 'error');
  modal({
    title: 'A Gift for You',
    cls: 'pay-modal',
    submit: 'Accept',
    body: `<div class="pay-plan" style="--tc:${x.color}">${icon(p.dalga ? 'wave' : p.boosts ? 'gem' : 'gift', 30)}<div><b>${giftWhat(p)}</b><span>${p.from ? t('from {name}', { name: `<span data-nt>${esc(p.from)}</span>` }) : ''}</span></div></div>
      <p class="field-hint">${t(p.boosts ? 'Accepting adds the boosts to yours. Give them to any server you are in from its menu: Boost This Server.' : 'Accepting gives you the tier for that long. It does not renew and you are not charged.')}</p>`,
    onSubmit: async () => {
      const r = await req('gift:redeem', { code: p.code });
      if (r.error) return { error: t(r.error) };
      if (r.trolled) { setTimeout(trolled, 120); return; }
      S.me.sub = r.sub;
      toast(r.shop ? t('It is yours!') : r.dalga ? t('{what} added.', { what: `${r.dalga} Dalga` }) : r.frame ? t('The frame is yours!') : r.boosts ? t('You got {n} server boosts. Give them to a server from its menu: Boost This Server.', { n: r.boosts }) : t('You now have {name}.', { name: TIERS[r.sub.tier].name }));
      peeks.delete(p.code);
      $$('.gift-embed.filled').forEach((el) => el.classList.remove('filled'));
      fillGiftEmbeds();
      after?.();
    },
  });
}

/** Gift links in a chat become a card: which tier, from whom, and a button to accept it. */
const peeks = new Map();
/**
 * A gift in chat, laid out like Discord's: the text and the button on the left, the tier's own artwork on the
 * right (its colour, name and logo).
 */
function giftBoxHTML({ x, title, line, button = '', gone = false }) {
  return `<div class="gift-box ${gone ? 'gone' : ''} ${x.dalga ? 'gb-dalga' : ''} ${x.framed ? 'gb-frame' : ''}" style="--tc:${x.color}">
    <div class="gb-left"><h4>${title}</h4><p>${line}</p>${button ? `<div class="gb-foot">${button}</div>` : ''}</div>
    <div class="gb-art">${x.dalga ? '<i class="dl-sea s1"></i><i class="dl-sea s2"></i>' : ''}<span class="gb-logo">${x.framed ? avatar({ ...S.me, frame: x.framed.frame, frameImg: x.framed.frameImg, frameFit: x.framed.frameFit }, 64) : icon(x.dalga ? 'wave' : 'logo', 34)}</span><b lang="en">${esc(x.name)}</b><small>${x.dalga ? 'ReTidl DALGA' : x.framed ? t('ReTidl FRAME') : t(x.boost ? 'ReTidl SERVER BOOST' : 'ReTidl TIDE')}</small><span class="gb-gift">${icon(x.dalga ? 'wave' : x.boost ? 'gem' : 'gift', 64)}</span></div>
  </div>`;
}

/** someone pressed Accept on a troll code: rickrolled (in a new tab; when the browser blocks that, right here) */
const RICKROLL = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
function trolled() {
  const w = window.open(RICKROLL, '_blank', 'noopener');
  // (the desktop app sends it to the browser and says "blocked": that's done too)
  if (w || window.accordNative?.isElectron || document.querySelector('.rickroll')) return;
  const el = document.createElement('div');
  el.className = 'rickroll';
  el.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0" allow="autoplay; encrypted-media; fullscreen" allowfullscreen title="🎵"></iframe><button type="button" aria-label="${esc(t('Close'))}">${icon('close', 22)}</button>`;
  el.querySelector('button').onclick = () => el.remove();
  document.body.append(el);
}

/** a gift was just used, somewhere: its cards on screen show that at once */
export function giftGone(code) {
  peeks.delete(code);
  $$('.gift-embed').forEach((el) => { if (el.dataset.giftCode === code) el.classList.remove('filled'); });
  fillGiftEmbeds();
}
export async function fillGiftEmbeds(root = document) {
  for (const el of $$('.gift-embed:not(.filled)', root)) {
    el.classList.add('filled');
    const code = el.dataset.giftCode;
    let r = peeks.get(code);
    if (!r) { r = await req('gift:peek', { code }); peeks.set(code, r); setTimeout(() => peeks.delete(code), 30000); }
    if (r.error) { el.innerHTML = giftBoxHTML({ x: { name: t('Gift'), color: '#80848e' }, title: t('This gift is not available'), line: esc(t(r.error)), gone: true }); continue; }
    const x = lookOf(r);
    el.innerHTML = giftBoxHTML({
      x, title: t(r.claimed ? 'This gift was taken' : r.shop ? "You've been gifted something from the Store!" : r.dalga ? "You've been gifted Dalga!" : r.frame ? "You've been gifted a frame!" : r.boosts ? "You've been gifted server boosts!" : "You've been gifted a subscription!"),
      line: r.claimed ? (r.claimedBy ? t('Taken by {name}', { name: `<b data-nt>${esc(r.claimedBy)}</b>` }) : t('That gift code was already used.'))
        : r.from ? t('{name} has gifted you {what}!', { name: `<b data-nt>${esc(r.from)}</b>`, what: `<b>${giftWhat(r).replace(/^\p{Lu}/u, (ch) => ch.toLocaleLowerCase(LOCALE))}</b>` }) : `<b>${giftWhat(r)}</b>`,
      button: r.claimed ? '' : `<button type="button" class="btn gb-accept" data-redeem="${esc(r.code)}">${t('Accept')}</button>`,
      gone: r.claimed,
    });
  }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-redeem]');
  if (b) redeemGift(b.dataset.redeem);
});

// (gift cards from before gifts were codes)
export function giftCardHTML(m, claimerName) {
  const x = TIERS[m.gift.tier] || TIERS[1];
  const mineGift = m.authorId === S.me.id;
  return giftBoxHTML({
    x, title: t(m.gift.claimedBy ? 'This gift was taken' : mineGift ? 'You dropped a gift!' : 'A gift for whoever is fastest!'),
    line: m.gift.claimedBy ? t('Taken by {name}', { name: `<b data-nt>${esc(claimerName)}</b>` }) : t(mineGift ? 'Waiting for someone to take it.' : 'The first person to press the button gets it.'),
    button: m.gift.claimedBy || mineGift ? '' : `<button type="button" class="btn gb-accept" data-claim="${esc(m.gift.id)}">${t('Take it')}</button>`,
    gone: !!m.gift.claimedBy,
  });
}
export async function claimGift(id) {
  const r = await req('gift:claim', { id });
  if (r.error) return toast(t(r.error), 'error');
  S.me.sub = r.sub;
  toast(t('You now have {name}.', { name: TIERS[r.sub.tier].name }));
}

// ---------------------------------------------------------------- the page

/**
 * "Your name" (colours, font, effect) and "Profile effect": on the Tide page and in Settings → Profiles.
 * `head(text)`: how a section title looks where it is shown.
 */
function styleBoxesHTML(sub, colors, head = (x) => `<h2 class="nt-h">${x}</h2>`) {
  const p = sub.perks || {};
  return `${p.gradient || p.font ? `${head(t('YOUR NAME'))}<div class="nt-box">
      <div class="sub-name-preview"><span data-name-preview data-nt>${esc(uname(S.me))}</span></div>
      ${p.gradient ? `<label class="field-label">${t('Name colours')}</label>
        <div class="theme-colors"><label><input type="color" data-nc="0" value="${colors?.[0] || '#a78bfa'}"><span>${t('First colour')}</span></label><label><input type="color" data-nc="1" value="${colors?.[1] || '#4c8dff'}"><span>${t('Second colour')}</span></label><button type="button" class="btn-link" data-act="no-colors">${t('Remove')}</button></div>` : ''}
      ${p.font ? `<label class="field-label">${t('Name font')}</label><div class="sub-fonts">${FONTS.map(([k, n]) => `<button type="button" data-font="${k}" ${k ? `data-nf="${k}"` : ''}>${t(n)}</button>`).join('')}</div>
        <p class="field-hint">${t('These fonts come from the device that shows them, so they can look a little different on a phone.')}</p>
        <label class="field-label">${t('Name effect')}</label><div class="sub-fonts">${ANIMS.map(([k, n]) => `<button type="button" data-anim="${k}" ${k ? `data-na="${k}"` : ''}>${t(n)}</button>`).join('')}</div>` : ''}
      <div class="ss-save"><button type="button" class="btn btn-brand btn-sm" data-act="save-name">${t('Save Changes')}</button></div></div>` : ''}
    ${head(t('PROFILE EFFECT'))}<div class="nt-box"><button type="button" class="btn btn-brand btn-sm" data-open-effects>${t('Change Effect')}</button>
      <p class="field-hint">${t('A moving effect over your profile. Everyone sees it.')}</p></div>`;
}

/** the same boxes in Settings → Profiles, working on their own (saved with their own button, like on the Tide page) */
export function mountStyleEditor(box, onSaved) {
  const sub = S.me.sub || { tier: 0, perks: {} };
  const p = sub.perks || {};
  if (!p.gradient && !p.font) {
    box.innerHTML = `<label class="field-label">${t('Name style and profile effect')}</label>
      <div class="field-hint">${t('Name colours come with Tide Plus; name fonts, name effects and profile effects with Tide Pro.')} <button type="button" class="btn-link" data-act="open-sub">${t('See Tide')}</button></div><button type="button" class="btn btn-grey btn-sm" data-open-effects>${t('Change Effect')}</button>`;
    box.onclick = (e) => { if (e.target.closest('[data-open-effects]')) return openEffects(onSaved); if (e.target.closest('[data-act=open-sub]')) Promise.all([import('./settings.js'), import('./app.js')]).then(([st, app]) => { st.closeSettings(); app.openSubTab(); }); };
    return;
  }
  let colors = sub.nameStyle?.colors ? [...sub.nameStyle.colors] : null;
  let font = sub.nameStyle?.font || '';
  let anim = sub.nameStyle?.anim || '';
  box.innerHTML = styleBoxesHTML(sub, colors, (x) => `<label class="field-label">${x}</label>`);
  const preview = () => {
    const el = $('[data-name-preview]', box);
    if (el) el.outerHTML = `<span data-name-preview data-nt${nameAttrs({ nameStyle: { colors, font, anim } })}>${esc(uname(S.me))}</span>`;
    $$('[data-font]', box).forEach((b) => b.classList.toggle('on', b.dataset.font === font));
    $$('[data-anim]', box).forEach((b) => b.classList.toggle('on', b.dataset.anim === anim));
  };
  preview();
  box.oninput = (e) => {
    if (!e.target.dataset.nc) return;
    e.stopPropagation(); // (not part of the profile's own save bar)
    colors ||= [$('[data-nc="0"]', box).value, $('[data-nc="1"]', box).value];
    colors[+e.target.dataset.nc] = e.target.value;
    preview();
  };
  box.onclick = async (e) => {
    const f = e.target.closest('[data-font]');
    if (f) { font = f.dataset.font; return preview(); }
    const an = e.target.closest('[data-anim]');
    if (an) { anim = an.dataset.anim; return preview(); }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'no-colors') { colors = null; return preview(); }
    if (e.target.closest('[data-open-effects]')) return openEffects(onSaved);
    if (act === 'save-name') {
      const r = await req('sub:name', { colors, font, anim });
      if (r.error) return toast(t(r.error), 'error');
      S.me.sub = r.sub;
      toast(t('Changes saved'));
      onSaved?.();
    }
  };
}

export async function subPage(page, rerender) {
  if (S.me.salesPaused) {
    const own = S.me.sub?.tier ? TIERS[S.me.sub.tier] : null;
    page.innerHTML = `<div class="tide"><section class="td-hero"><div class="td-hero-in"><div class="td-word">TIDE</div><h1 class="td-big">${t('Purchases are paused for now.')}</h1>
      <p class="td-status">${t('Nothing can be bought at the moment. Everything free on ReTidl keeps working.')}</p>
      ${own ? `<p class="td-status">${esc(own.name)} · ${t(S.me.sub.renews ? 'renews on {date}' : 'ends on {date}', { date: new Date(S.me.sub.until).toLocaleDateString(LOCALE) })}</p><div class="td-cta"><button type="button" class="btn td-white" data-act="manage">${icon('settings', 18)} ${t('Manage')}</button></div>` : ''}
      </div></section></div>`;
    page.onclick = (e) => { if (e.target.closest('[data-act="manage"]')) manageTide(S.me.sub, () => subPage(page, rerender)); };
    return;
  }
  const sub = S.me.sub || { tier: 0, perks: {} };
  const p = sub.perks || {};
  const mine = TIERS[sub.tier];
  let colors = sub.nameStyle?.colors ? [...sub.nameStyle.colors] : null;
  let font = sub.nameStyle?.font || '';
  let anim = sub.nameStyle?.anim || '';
  const soon = !sub.beta; // the page is open, but buying is not (yet) for this account
  const again = () => (rerender ? rerender() : subPage(page));

  // (two waves' worth side by side, rolled left by one: a seamless loop)
  const wave = (y, h) => `M0 ${y} Q 360 ${y - h} 720 ${y} T 1440 ${y} T 2160 ${y} T 2880 ${y} V220 H0Z`;
  const waves = `<svg class="td-waves" viewBox="0 0 2880 220" preserveAspectRatio="none" aria-hidden="true">
      <path class="w1" d="${wave(110, 50)}"/><path class="w2" d="${wave(145, 40)}"/><path class="w3" d="${wave(180, 30)}"/></svg>`;
  const tierCard = (x, i) => {
    const n = i + 1, here = sub.tier === n;
    return `<div class="td-tier ${here ? 'here' : ''} ${x.popular ? 'pop' : ''}" style="--tc:${x.color}">
      ${x.popular ? `<span class="td-pop">${t('POPULAR')}</span>` : ''}
      ${n === 3 && !here && !sub.tier && sub.trial && !soon && !NO_MONEY && !NO_PAY ? `<span class="td-ribbon">${esc(t('7 days free'))}</span>` : ''}
      <div class="td-tier-top"><span class="td-tier-ic">${icon(x.icon, 24)}</span><h3>${esc(x.name)}</h3></div>
      <div class="td-price">${priceHTML(x)}${NO_MONEY || NO_PAY ? '' : `<small>/${t('month')}</small>`} ${saleTag(x)}</div>
      ${yearLine(x)}
      ${mayWave() ? `<span class="td-wprice">${t('or with Dalga')}: <span class="wv">${wavePrice(x)}${icon('wave', 15)}</span><small>/30 ${t('days')}</small></span>` : ''}
      ${bonusHTML(x)}
      <ul class="td-list"><li class="plan-frames" data-frames-tier="${n}" hidden></li>${x.list.map((l) => `<li>${icon('check', 15)}<span>${t(l)}</span></li>`).join('')}</ul>
      <div class="td-tier-btns">${n === 3 && !here && !sub.tier && sub.trial && !soon && !NO_MONEY && !NO_PAY ? `<button type="button" class="btn td-trial td-trial-card" data-act="trial">${icon('crown', 18)} ${t('Try Tide Pro free for 7 days')}</button>` : ''}${here ? `<span class="td-here">${icon('check', 16)} ${t('Your tier')}</span>`
        : `<button type="button" class="btn td-buy" data-buy="${n}" ${soon ? 'disabled' : ''}>${t(soon ? 'Coming soon' : NO_MONEY ? 'Buy with Card' : 'Monthly')} · <b>${tl(x.price)}</b></button>${!NO_MONEY && !NO_PAY && hasYear() ? `<button type="button" class="btn td-waves-btn" data-buyyear="${n}">${t('Yearly')} · <b>${tl(yearTL(x))}</b> <em class="td-free">${t('{n} months free', { n: 12 - YEAR() })}</em></button>` : mayWave() ? `<button type="button" class="btn td-waves-btn" data-buywaves="${n}">${t('Buy with Waves')} · <span class="wv">${wavePrice(x)}${icon('wave', 15)}</span></button>` : ''}`}</div>
    </div>`;
  };
  // everything side by side: [what, Basic, Plus, Pro] (true / false / how much)
  const COMPARE = [
    ['Supporter badge', 'Bronze', 'Silver', 'Gold'], ['Server boosts', '1', '2', '3'], ['Sound panel', '10', '15', '20'], ['Stickers of your own', '60', '100', '100'],
    ['Clip length', '90 s', '120 s', '120 s'], ['Clip size', '100 MB', '150 MB', '150 MB'], ['Clips a day', '25', '40', '40'], ['Story videos', '45 s', '60 s', '60 s'],
    ['Bio length', '300', '400', '500'], ['Streak freezes a month', '1', '2', '4'], ['Profile slots 6-10', true, true, true], ['Two-colour name', false, true, true],
    ['Special profile picture frames', false, '13', 'All + custom'], ['1080p screen share', false, true, '60 fps'], ['Extra emoji for a server you own', false, '+25', '+50'],
    ['Name fonts and effects', false, false, true], ['Profile effects', false, false, true], ["Your servers' sounds in any call", false, false, true],
    ['Six more pet accessories', false, false, true], ['A Tide Basic to gift every month', false, false, true],
  ];
  const cell = (v, n) => (v === true ? `<span class="td-yes" style="--tc:${TIERS[n].color}">${icon('check', 16)}</span>` : v === false ? '<span class="td-no">–</span>' : `<b>${esc(t(v))}</b>`);

  page.innerHTML = `<div class="tide">
    <section class="td-hero ${mine ? 'has' : ''}" style="${mine ? `--tc:${mine.color}` : ''}">
      <i class="td-bubble b1"></i><i class="td-bubble b2"></i><i class="td-bubble b3"></i><i class="td-bubble b4"></i><i class="td-bubble b5"></i>
      <div class="td-hero-in">
        <div class="td-word">TIDE${sub.pay !== 'stripe' ? `<span class="sub-beta">${t('TEST')}</span>` : ''}</div>
        ${mine ? `<div class="td-mine">${icon(mine.icon, 30)}<h1>${esc(mine.name)}</h1></div>
          <p class="td-status">${t(sub.renews ? 'renews on {date}' : 'ends on {date}', { date: day(sub.until) })} · ${t('{n} streak freezes left this month', { n: sub.freezesLeft })}</p>
          <div class="td-cta"><button type="button" class="btn td-white" data-act="manage">${icon('settings', 18)} ${t('Manage')}</button>
            ${sub.renews ? '' : soon || !sub.canRenew ? `<button type="button" class="btn td-ghost" disabled>${t('Does not renew')}</button>` : `<button type="button" class="btn td-ghost" data-act="resume">${t('Keep it')}</button>`}
            <button type="button" class="btn td-ghost" data-act="gift" ${soon ? 'disabled' : ''}>${icon('gift', 18)} ${t('Gift')}</button></div>`
        : `<h1 class="td-big">${t('Ride the wave.')}</h1>
          <p class="td-status">${t('ReTidl is free and has no ads. Tide adds the extras, and keeps ReTidl going.')}</p>
          ${sub.trial && !soon && !NO_MONEY && !NO_PAY ? `<button type="button" class="btn td-trial" data-act="trial">${icon('crown', 18)} ${t('Try Tide Pro free for 7 days')}</button><p class="td-fine">${t('Your card is needed. After 7 days it renews as Tide Pro every month until you cancel; cancel any time before and nothing is charged.')}</p>` : ''}
          <div class="td-cta"><button type="button" class="btn td-white" data-act="plans" ${soon ? 'disabled' : ''}>${t(soon ? 'Coming soon' : 'Subscribe')}</button><button type="button" class="btn td-ghost" data-act="gift" ${soon ? 'disabled' : ''}>${icon('gift', 18)} ${t('Gift')}</button></div>
          <p class="td-fine">${t(NO_PAY ? 'You cannot subscribe in the app.' : NO_MONEY ? 'In the app a tier is bought with Dalga: 30 days, and it does not renew by itself.' : 'Tide is a subscription that renews every month. You can cancel it any time on this page.')}</p>`}
        ${mine && NO_PAY ? `<p class="td-fine">${t('You cannot subscribe in the app.')}</p>` : ''}
      </div>
      ${waves}
    </section>

    <section class="td-sec"><h2 class="td-h">${t('Pick your tide')}</h2>
      <div class="td-tiers">${TIERS.slice(1).map(tierCard).join('')}</div></section>

    <section class="td-sec"><h2 class="td-h">${t('Compare')}</h2>
      <div class="td-cmp"><table><thead><tr><th></th>${[1, 2, 3].map((n) => `<th style="--tc:${TIERS[n].color}" class="${sub.tier === n ? 'here' : ''}">${icon(TIERS[n].icon, 16)} ${esc(TIERS[n].name.replace('Tide ', ''))}</th>`).join('')}</tr></thead>
        <tbody>${COMPARE.map((r) => `<tr><td>${t(r[0])}</td>${[1, 2, 3].map((n) => `<td class="${sub.tier === n ? 'here' : ''}">${cell(r[n], n)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>

    ${mine ? `<section class="td-sec"><h2 class="td-h">${t('Your Tide')}</h2><div class="td-grid td-yours">
      ${styleBoxesHTML(sub, colors, (x) => `<h3 class="td-box-h">${x}</h3>`).trim().replace(/(<h3 class="td-box-h">)/g, '</div><div class="td-pair">$1').replace(/^<\/div>/, '')}</div>
      ${p.screen && p.screen !== 'std' ? `<div class="td-pair"><h3 class="td-box-h">${t('SCREEN SHARE QUALITY')}</h3><div class="nt-box">
        <select class="input" data-screen-q><option value="std">${t('Standard (as always)')}</option><option value="hd">${t('1080p, high quality')}</option>${p.screen === 'hd60' ? `<option value="hd60">${t('1080p at 60 fps')}</option>` : ''}</select>
        <p class="field-hint">${t('Higher quality uses more of your upload speed. It applies to the next screen share you start.')}</p></div></div>` : ''}
    </div></section>` : ''}

    <section class="td-sec td-grid">
      ${NO_PAY ? '' : `<div class="td-card td-wallet"><div class="td-card-ic">${icon('wave', 26)}</div><div class="grow"><b>${t('Your Dalga')}</b><div class="td-bal"><span class="wv">${((S.me.dalga || 0) / 10).toLocaleString(LOCALE, { maximumFractionDigits: 1 })}${icon('wave', 18)}</span></div><p class="field-hint">${t('Get a tier, frames, gifts for friends and tips for creators with it.')}</p></div><button type="button" class="btn btn-brand btn-sm" data-act="dalga">${t('Open wallet')}</button></div>`}
      <div class="td-card td-gifts"><div class="td-card-ic">${icon('gift', 26)}</div><div class="grow">
        <b>${t('Have a gift code?')}</b>
        <div class="row-gap"><input class="input" data-code maxlength="80" placeholder="XXXX-XXXX-XXXX-XXXX" data-no-emoji spellcheck="false"><button type="button" class="btn btn-brand btn-sm" data-act="redeem">${t('Use code')}</button></div>
        ${p.gift && !sub.noGift ? `<div class="td-monthly"><div class="grow"><b>${t('Monthly gift')}</b><p class="field-hint">${t('Every month you get one gift code for a month of Tide Basic.')}</p></div><button type="button" class="btn btn-brand btn-sm" data-act="monthly" ${sub.giftLeft ? '' : 'disabled'}>${icon('gift', 16)} ${t(sub.giftLeft ? "Get this month's code" : 'Already taken')}</button></div>` : ''}
      </div></div>
    </section>
    <section class="td-sec"><h2 class="td-h">${t('Your gift codes')}</h2><div class="nt-box"><div class="gift-list"><div class="cm-empty">${t('Loading…')}</div></div></div></section>

    ${sub.founder ? `<details class="td-founder"><summary><span class="td-f-ic">${icon('crown', 20)}</span><span class="td-f-t"><b>${t('Founder tools')}</b><small>${t('Free gift codes, boost codes and troll codes; removing every tier')}</small></span><span class="td-f-chev">${icon('chevronDown', 20)}</span></summary><div class="td-f-body">
      <b>${t('Free gift code')}</b><p class="field-hint">${t('Make a gift code without paying, for as long as you like. Send it to anyone, or use it yourself.')}</p>
      <div class="row-gap free-gift"><select class="input" data-free-tier>${TIERS.slice(1).map((x, i) => `<option value="${i + 1}" ${i === 2 ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
        <input class="input" type="number" min="1" max="3660" value="1" data-free-n><select class="input" data-free-unit><option value="1">${t('days')}</option><option value="30" selected>${t('months')}</option><option value="365">${t('years')}</option></select>
        <button type="button" class="btn btn-brand btn-sm" data-act="free-gift">${icon('gift', 16)} ${t('Make code')}</button></div>
      <label class="free-nogift"><input type="checkbox" data-free-nogift> <span>${t('Without the monthly gift code (for Tide Pro: whoever uses this code cannot make an Tide Basic gift code every month)')}</span></label>
      <div class="settings-divider"></div>
      <b>${t('Free boost code')}</b><p class="field-hint">${t('Server boosts without paying, each for as long as you choose. Whoever uses the code gets them on top of their own.')}</p>
      <div class="row-gap free-gift"><input class="input" type="number" min="1" max="100" value="3" data-boost-n title="${esc(t('Boosts'))}"><span class="field-hint">${t('boosts for')}</span>
        <input class="input" type="number" min="1" max="3660" value="1" data-boost-t><select class="input" data-boost-unit><option value="1">${t('days')}</option><option value="30" selected>${t('months')}</option><option value="365">${t('years')}</option></select>
        <button type="button" class="btn btn-brand btn-sm" data-act="free-boost">${icon('gem', 16)} ${t('Make code')}</button></div>
      <div class="settings-divider"></div>
      <label class="free-nogift"><input type="checkbox" data-free-troll> <span>${t('Troll code: it looks exactly like a real gift, but whoever accepts it gets nothing and is rickrolled. It never runs out.')}</span></label>
      <div class="settings-divider"></div><div class="row-gap"><div class="grow"><b>${t('Remove every tier except mine')}</b><p class="field-hint">${t('Takes the supporter tier away from every account but yours, and ends the test: nobody stays a tester.')}</p></div><button type="button" class="btn btn-red-outline btn-sm" data-act="clear-all">${t('Remove all')}</button></div></div></details>` : ''}
  </div>`;

  const preview = () => {
    const el = $('[data-name-preview]', page);
    if (!el) return;
    el.outerHTML = `<span data-name-preview data-nt${nameAttrs({ nameStyle: { colors, font, anim } })}>${esc(uname(S.me))}</span>`;
    $$('[data-font]', page).forEach((b) => b.classList.toggle('on', b.dataset.font === font));
    $$('[data-anim]', page).forEach((b) => b.classList.toggle('on', b.dataset.anim === anim));
  };
  preview();
  const q = $('[data-screen-q]', page);
  if (q) q.value = ['hd', 'hd60'].includes(prefs.screenQuality) && [...q.options].some((o) => o.value === prefs.screenQuality) ? prefs.screenQuality : 'std';

  const drawGifts = async () => {
    const r = await req('gift:mine', {});
    const box = $('.gift-list', page);
    if (!box) return;
    box.innerHTML = r.gifts?.length ? r.gifts.map((g) => `<div class="gift-row ${g.claimed ? 'used' : ''}" style="--tc:${lookOf(g).color}">${icon(g.boosts ? 'gem' : 'gift', 20)}<div class="grow"><b>${giftWhat(g)}</b>${g.troll ? ` <span class="price-off">😂 ${t('Troll · {n} trolled', { n: g.trolled || 0 })}</span>` : ''}<code>${esc(g.code)}</code></div>
      ${g.claimed ? `<span class="field-hint">${g.claimedBy ? t('Taken by {name}', { name: `<span data-nt>${esc(g.claimedBy)}</span>` }) : t('Used')}</span>` : `<button type="button" class="btn btn-grey btn-sm" data-copy-gift="${esc(g.link)}">${t('Copy link')}</button>`}</div>`).join('')
      : `<div class="cm-empty">${t('You have no gift codes yet. "Gift" at the top makes one.')}</div>`;
  };
  drawGifts();

  page.oninput = (e) => {
    if (e.target.dataset.nc) { colors ||= [$('[data-nc="0"]', page).value, $('[data-nc="1"]', page).value]; colors[+e.target.dataset.nc] = e.target.value; preview(); }
  };
  page.onchange = (e) => {
    if (e.target.matches('[data-screen-q]')) { prefs.screenQuality = e.target.value; savePrefs(); toast(t('Changes saved')); }
  };
  page.onclick = async (e) => {
    const cg = e.target.closest('[data-copy-gift]');
    if (cg) { copy(cg.dataset.copyGift); return toast(t('Link copied')); }
    const f = e.target.closest('[data-font]');
    if (f) { font = f.dataset.font; return preview(); }
    const an = e.target.closest('[data-anim]');
    if (an) { anim = an.dataset.anim; return preview(); }
    if (e.target.closest('[data-open-effects]')) return openEffects();
    const bw = e.target.closest('[data-buywaves]');
    if (bw) return void payWithWaves(+bw.dataset.buywaves, again);
    const by = e.target.closest('[data-buyyear]');
    if (by) return payScreen(+by.dataset.buyyear, sub, { done: again, yearly: true });
    const buy = e.target.closest('[data-buy]');
    if (buy) return payScreen(+buy.dataset.buy, sub, { done: again });
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'dalga') return import('./dalga.js').then((m) => m.openDalga());
    if (act === 'trial') {
      if (!(await confirmModal({ title: t('Try Tide Pro free for 7 days'), body: t('Your card is needed. After 7 days it renews as Tide Pro every month until you cancel; cancel any time before and nothing is charged.'), paid: true, submit: t('Continue') }))) return;
      const r = await req('sub:trial', {});
      if (r.error) return toast(t(r.error), 'error');
      if (window.accordNative || window.accordMobile) window.open(r.url, '_blank', 'noopener'); else location.assign(r.url);
      return;
    }
    if (act === 'plans') return pickPlan(sub, { done: again });
    if (act === 'manage') return manageTide(sub, again);
    if (act === 'gift') return pickPlan(sub, { gift: true, done: drawGifts });
    if (act === 'redeem') { const v = $('[data-code]', page).value.trim(); return v ? redeemGift(v, again) : null; }
    if (act === 'monthly') {
      const r = await req('sub:gift', {});
      if (r.error) return toast(t(r.error), 'error');
      S.me.sub = r.sub;
      showGiftCode(r);
      return again();
    }
    if (act === 'free-gift') {
      const days = Math.round(Number($('[data-free-n]', page).value) * Number($('[data-free-unit]', page).value));
      const r = await req('gift:free', { tier: +$('[data-free-tier]', page).value, days, noGift: $('[data-free-nogift]', page).checked, troll: $('[data-free-troll]', page)?.checked });
      if (r.error) return toast(t(r.error), 'error');
      drawGifts();
      return showGiftCode(r, again);
    }
    if (act === 'free-boost') {
      const days = Math.round(Number($('[data-boost-t]', page).value) * Number($('[data-boost-unit]', page).value));
      const r = await req('boost:free', { count: +$('[data-boost-n]', page).value, days });
      if (r.error) return toast(t(r.error), 'error');
      drawGifts();
      return showGiftCode(r, again);
    }
    if (act === 'clear-all') {
      if (!(await confirmModal({ title: t('Remove every tier except mine'), body: t('Every account but yours loses its supporter tier right now, and paid subscriptions are ended at Stripe. This cannot be undone.'), submit: 'Remove all', danger: true }))) return;
      const r = await req('admin:subs:clear', {});
      if (r.error) return toast(t(r.error), 'error');
      return toast(t('{n} tiers removed.', { n: r.removed }));
    }
    if (act === 'cancel') {
      if (!(await confirmModal({ title: t('Cancel {name}', { name: mine.name }), body: t('{name} stays until {date}, then it ends: your limits go back to normal, and your badge and name style are hidden. You can keep it again any time before then.', { name: `<b>${esc(mine.name)}</b>`, date: `<b>${day(sub.until)}</b>` }), submit: 'Cancel subscription', danger: true }))) return;
      const r = await req('sub:cancel', {});
      if (r.error) return toast(t(r.error), 'error');
      S.me.sub = r.sub;
      toast(t('Cancelled. {name} ends on {date}.', { name: mine.name, date: day(sub.until) }));
      return again();
    }
    if (act === 'end') {
      if (!(await confirmModal({ title: t('End {name} now', { name: mine.name }), body: t('{name} ends this moment, not on {date}: your badge, name style and higher limits are gone at once. The time left is not paid back. To keep it until {date} and only stop it renewing, use "Cancel subscription" instead.', { name: `<b>${esc(mine.name)}</b>`, date: `<b>${day(sub.until)}</b>` }), submit: 'End it now', danger: true }))) return;
      const r = await req('sub:end', {});
      if (r.error) return toast(t(r.error), 'error');
      S.me.sub = r.sub;
      toast(t('{name} has ended.', { name: mine.name }));
      return again();
    }
    if (act === 'resume') {
      const r = await req('sub:cancel', { resume: true });
      if (r.error) return toast(t(r.error), 'error');
      S.me.sub = r.sub;
      toast(t('Changes saved'));
      return again();
    }
    if (act === 'no-colors') { colors = null; return preview(); }
    if (act === 'save-name') {
      const r = await req('sub:name', { colors, font, anim });
      if (r.error) return toast(t(r.error), 'error');
      S.me.sub = r.sub;
      toast(t('Changes saved'));
    }
  };
}

// ---------------------------------------------------------------- donate
// The heart under Tutorials in the rail: a one-off donation of any amount through Stripe (server/stripe.js), to
// keep ReTidl free and without ads. Nothing is unlocked by it: it is a thank-you.
const DONATE_AMOUNTS = [50, 100, 250, 500, 1000];
export function openDonate() {
  if (NO_MONEY || S.me?.salesPaused) return; // (ReTidl: no donations)
  let amount = 100;
  modal({
    title: t('Support ReTidl'), submit: t('Donate'), cls: 'donate-modal',
    body: `<div class="dn-hero">${icon('heart', 36)}</div>
      <div class="dn-warn">${icon('warning', 18)}<b>${t('ReTidl might shut down permanently')}</b></div>
      <p class="modal-text">${t('ReTidl needs funds. Without them, ReTidl may have to shut down for good. It is free and has no ads, but servers, calls and storage cost money every month. Any amount helps keep it alive.')}</p>
      <div class="dn-amounts">${DONATE_AMOUNTS.map((a) => `<button type="button" class="dn-amt ${a === amount ? 'on' : ''}" data-amt="${a}">${a} ₺</button>`).join('')}</div>
      <label class="field-label">${t('Or another amount (TL)')}</label>
      <input class="input" name="custom" type="number" min="30" max="20000" step="1" inputmode="numeric" placeholder="${t('30 – 20,000')}">
      <p class="field-hint">${t('A one-off payment through Stripe. ReTidl never sees your card.')}</p>`,
    onOpen: (form) => {
      const pick = (a) => { amount = a; $$('.dn-amt', form).forEach((b) => b.classList.toggle('on', Number(b.dataset.amt) === a)); $('[type=submit]', form.closest('.modal')).textContent = `${t('Donate')} · ${a} ₺`; };
      form.addEventListener('click', (e) => { const b = e.target.closest('[data-amt]'); if (b) { form.custom.value = ''; pick(Number(b.dataset.amt)); } });
      form.custom.addEventListener('input', () => { const v = Math.round(Number(form.custom.value)); if (v) pick(v); });
      pick(amount);
    },
    onSubmit: async () => {
      if (amount < 30 || amount > 20000) return { error: t('Choose an amount between 30 and 20,000 TL.') };
      const r = await req('donate:checkout', { amount });
      if (r.error) return { error: t(r.error) };
      // (same as buying a tier: Stripe's page opens here and brings you back; the desktop app opens the browser)
      if (window.accordNative) { window.open(r.url, '_blank', 'noopener'); toast(t('The payment page is open. Thank you!')); return; }
      toast(t('Opening the payment page…'));
      location.assign(r.url);
    },
  });
}
export function donateThanks() {
  modal({ title: t('Thank you!'), cls: 'donate-modal', cancel: '', submit: t('Close'), body: `<div class="dn-hero">${icon('heart', 36)}</div><p class="modal-text">${t('Your donation helps keep ReTidl free and without ads. It means a lot to us.')}</p>` });
}

// Asking for donations, so nobody misses that ReTidl might shut down: a red bar at the top (hidden for 12 hours with
// its X), a pop-up when the app opens and one after a call ends (each at most once in 20 hours). Nobody who donated
// in the last 30 days sees any of it.
const donatedLately = () => (S.me?.donatedAt || 0) > Date.now() - 30 * 86400e3;
export function mountDonateBanner() {
  const root = $('#root');
  if (NO_MONEY || S.me?.salesPaused || !root || $('.dn-banner', root) || donatedLately() || lsGet('accord.dnBanner', 0) > Date.now()) return;
  const bar = h(`<div class="dn-banner" role="alert">
    <span class="dn-banner-ic">${icon('warning', 18)}</span>
    <span class="dn-banner-text"><b>${t('ReTidl might shut down permanently.')}</b> ${t('We need funds to keep it running.')}</span>
    <button type="button" class="dn-banner-btn" data-dn-open>${icon('heart', 14)} ${t('Donate')}</button>
    <button type="button" class="dn-banner-x" data-dn-close aria-label="${t('Close')}">${icon('close', 16)}</button>
  </div>`);
  bar.querySelector('[data-dn-open]').onclick = () => openDonate();
  bar.querySelector('[data-dn-close]').onclick = () => { lsSet('accord.dnBanner', Date.now() + 12 * 3600e3); bar.remove(); };
  root.insertBefore(bar, root.firstChild);
}
/** the pop-up: kind 'open' (the app opened) or 'call' (a call ended) */
export function donateNag(kind = 'open', tries = 0) {
  if (NO_MONEY || !S.me || S.me.salesPaused || donatedLately()) return; // (ReTidl: no donations)
  const key = 'accord.dnAsk.' + kind;
  if (lsGet(key, 0) > Date.now() - 20 * 3600e3) return;
  if (waitForTour('donate-' + kind, () => donateNag(kind))) return; // (after the welcome tour)
  if (document.querySelector('.modal-layer')) return tries < 30 && setTimeout(() => donateNag(kind, tries + 1), 3000); // (after whatever is open)
  lsSet(key, Date.now());
  modal({
    title: t('ReTidl needs your help'), cls: 'donate-modal modal-center', submit: t('Donate'), cancel: t('Not now'),
    body: `<div class="dn-hero">${icon('heart', 36)}</div>
      <div class="dn-warn">${icon('warning', 18)}<b>${t('ReTidl might shut down permanently')}</b></div>
      <p class="modal-text">${t('ReTidl needs funds. Without them, ReTidl may have to shut down for good. It is free and has no ads, but servers, calls and storage cost money every month. Any amount helps keep it alive.')}</p>
      <p class="modal-text dn-small">${kind === 'call' ? t('Every call you make runs on our servers. Even a small donation keeps them on.') : t('If everyone who opened ReTidl today gave a little, it would be safe for months.')}</p>`,
    onSubmit: () => { setTimeout(() => openDonate(), 150); },
  });
}

// Tide → plans: "Unlock 24 frames with this tier" on each plan, from the frames' rules (server frames:tierCounts)
let frameCounts = null;
async function fillFrameCounts() {
  const els = [...document.querySelectorAll('[data-frames-tier][hidden]')];
  if (!els.length) return;
  frameCounts ||= await Promise.race([req('frames:tierCounts'), new Promise((ok) => setTimeout(() => ok({ error: 'late' }), 8000))]).then((r) => (r.error ? null : r.counts));
  if (!frameCounts) { frameCounts = null; return; }
  for (const el of els) {
    const n = frameCounts[+el.dataset.framesTier] || 0;
    if (!n) continue;
    el.innerHTML = `${icon('sparkle', 15)} <b>${esc(t(n === 1 ? 'Unlock 1 frame with this tier' : 'Unlock {n} frames with this tier', { n }))}</b>`;
    el.hidden = false;
  }
}
let frameCheck = 0;
new MutationObserver(() => { if (frameCheck) return; frameCheck = setTimeout(() => { frameCheck = 0; if (document.querySelector('[data-frames-tier][hidden]')) fillFrameCounts(); }, 500); }).observe(document.body, { childList: true, subtree: true });

// ---------------------------------------------------------------- the 7-day trial, shown off (honestly: a card is needed,
// and it renews as Tide Pro unless cancelled; the first 7 days cost nothing)
export const trialOpen = () => { const s = S.me?.sub; return !S.me?.salesPaused && !!(s?.trial && !s.tier && s.beta && !NO_MONEY && !NO_PAY && !window.accordMobile); };
/** the home screen's banner (hidden for 7 days with ×) */
export function trialBanner(f) {
  if (!trialOpen() || (lsGet('tide.trialHide', 0) || 0) > Date.now() || $('.tide-trial-banner', f)) return;
  const b = h(`<div class="tide-trial-banner"><span class="ttb-ic">${icon('crown', 22)}</span><div class="ttb-text"><b>${esc(t('Tide Pro free for 7 days'))}</b><span>${esc(t('Every Tide Pro perk, 0 ₺ for the first 7 days. Cancel any time before and you pay nothing.'))}</span><small>${esc(t('A card is needed to start. If you do not cancel, it renews as Tide Pro every month.'))}</small></div><button type="button" class="btn ttb-go" data-ttb-go>${esc(t('Try it free'))}</button><button type="button" class="ttb-x" data-ttb-x aria-label="${esc(t('Close'))}">${icon('close', 18)}</button></div>`);
  b.onclick = (e) => {
    if (e.target.closest('[data-ttb-x]')) { lsSet('tide.trialHide', Date.now() + 7 * 86400e3); return b.remove(); }
    if (e.target.closest('[data-ttb-go]')) $('[data-act="sub"]')?.click();
  };
  (f.querySelector('.friends-list, .friends-body, .tab-body') || f).prepend(b);
}

// ---------------------------------------------------------------- Manage (the Tide page's Manage button)
// One place for your tier: change the tier, change the card (Stripe's own page; not in the phone apps), and, small at
// the bottom, cancel: what you'd lose → your email and password → cancel (or end it now).
const day2 = (ts) => new Date(ts).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', year: 'numeric' });
async function manageTide(sub, again) {
  const fresh = await req('sub:manage', {});
  if (fresh?.sub) { S.me.sub = fresh.sub; sub = fresh.sub; }
  const mine = TIERS[sub.tier];
  if (!mine) return;
  const m = modal({
    title: t('Manage Tide'), cls: 'tm-modal', footer: false,
    body: `<div class="tm-cur" style="--tc:${mine.color}"><span class="tm-ic">${icon(mine.icon, 22)}</span><div><b>${esc(mine.name)}</b><small>${esc(t(sub.renews ? 'renews on {date}' : 'ends on {date}', { date: day2(sub.until) }))}${NO_MONEY || NO_PAY ? '' : ` · ${mine.price * (sub.yearly ? 10 : 1)} ₺ / ${esc(t(sub.yearly ? 'year' : 'month'))}`}</small></div></div>
      <h3 class="tm-h">${t('Change tier')}</h3>
      <div class="tm-tiers">${[1, 2, 3].map((n) => `<button type="button" class="tm-tier ${n === sub.tier ? 'on' : ''}" data-tm-tier="${n}" style="--tc:${TIERS[n].color}" ${n === sub.tier || !sub.beta ? 'disabled' : ''}>${icon(TIERS[n].icon, 18)}<b>${esc(TIERS[n].name)}</b>${NO_MONEY || NO_PAY ? '' : `<small>${TIERS[n].price} ₺ / ${esc(t('month'))}</small>`}${n === sub.tier ? `<em>${t('Current')}</em>` : ''}</button>`).join('')}</div>
      ${sub.play ? `<p class="field-hint">${t('This tier is a Google Play subscription: its card and cancelling are in Google Play.')}</p>` : NO_MONEY || NO_PAY ? '' : `<h3 class="tm-h">${t('Payment method')}</h3><div class="tm-card" data-tm-card><span class="field-hint">${t('Loading…')}</span></div>`}
      ${sub.renews && !sub.play ? `<button type="button" class="tm-cancel" data-tm-cancel>${t('Cancel subscription')}</button>` : !sub.play ? `<button type="button" class="tm-cancel" data-tm-end>${t('End it right now')}</button>` : ''}`,
  });
  const el = m.el;
  el.addEventListener('click', async (e) => {
    const tier = e.target.closest('[data-tm-tier]');
    if (tier && !tier.disabled) { m.close(); return pickPlan(sub, { done: again }); }
    if (e.target.closest('[data-tm-change-card]')) {
      const r = await req('sub:card', {});
      if (r.error) return toast(t(r.error), 'error');
      if (window.accordNative || window.accordMobile) window.open(r.url, '_blank', 'noopener'); else location.assign(r.url);
      return;
    }
    if (e.target.closest('[data-tm-cancel]')) { m.close(); return cancelFlow(sub, again, false); }
    if (e.target.closest('[data-tm-end]')) { m.close(); return cancelFlow(sub, again, true); }
  });
  // the card (asked for after the window is open: Stripe takes a moment)
  const box = $('[data-tm-card]', el);
  if (box) {
    const r = await req('sub:manage', {});
    if (!box.isConnected) return;
    if (r.error || !r.cardChange) { box.innerHTML = `<span class="field-hint">${t('This tier is not paid with a card (a gift or a code), so there is nothing to change here.')}</span>`; return; }
    box.innerHTML = `<span class="tm-cardline">${icon('card', 20)} ${r.card ? `<b>${esc((r.card.brand || '').toUpperCase())}</b> •••• ${esc(r.card.last4)} <small>${esc(r.card.exp)}</small>` : esc(t('Card'))}</span><button type="button" class="btn btn-grey btn-sm" data-tm-change-card>${t('Change card')}</button>`;
  }
}

/** cancelling (or ending now): 1. what you'd lose 2. your email and password 3. cancel */
function cancelFlow(sub, again, endNow) {
  const mine = TIERS[sub.tier];
  const step1 = () => modal({
    title: t('Before you go'), cls: 'tm-modal', submit: t('Continue'), cancel: t('Keep {name}', { name: mine.name }),
    body: `<p class="tm-lose-h">${esc(t('When {name} ends, you lose:', { name: mine.name }))}</p>
      <ul class="tm-lose">${mine.list.map((x) => `<li>${icon('close', 16)}<span>${esc(t(x))}</span></li>`).join('')}</ul>`,
    onSubmit: () => { setTimeout(step2, 140); },
  });
  const step2 = () => modal({
    title: t('Confirm it’s you'), cls: 'tm-modal', submit: t('Continue'),
    desc: esc(t('To cancel, type the email and password of this account.')),
    body: `<label class="field-label">${t('Email')}<input class="input" name="email" type="email" autocomplete="email" required></label>
      ${S.me.hasPassword ? `<label class="field-label">${t('Password')}<input class="input" name="password" type="password" autocomplete="current-password" required></label>` : ''}`,
    onSubmit: async (form) => {
      const r = await req('sub:verify', { email: form.email.value, password: form.password?.value || '' });
      if (r.error) return { error: t(r.error) };
      setTimeout(step3, 140);
    },
  });
  const step3 = () => modal({
    title: endNow ? t('End {name} now', { name: mine.name }) : t('Cancel {name}', { name: mine.name }), cls: 'tm-modal', danger: true,
    submit: endNow ? t('End it now') : t('Cancel subscription'), cancel: t('Keep {name}', { name: mine.name }),
    body: `<p>${esc(endNow
      ? t('{name} ends this moment, not on {date}: your badge, name style and higher limits are gone at once. The time left is not paid back.', { name: mine.name, date: day2(sub.until) })
      : t('{name} stays until {date}, then it ends: your limits go back to normal, and your badge and name style are hidden. You can keep it again any time before then.', { name: mine.name, date: day2(sub.until) }))}</p>`,
    onSubmit: async () => {
      const r = await req(endNow ? 'sub:end' : 'sub:cancel', {});
      if (r.error) return { error: t(r.error) };
      S.me.sub = r.sub;
      toast(endNow ? t('{name} has ended.', { name: mine.name }) : t('Cancelled. {name} ends on {date}.', { name: mine.name, date: day2(sub.until) }));
      again();
    },
  });
  step1();
}
