// Supporter tiers (the subscription). CLOSED BETA: there is no payment. A tier is given by ReTidl staff
// (Admin Panel → a user → "Supporter tier", needs the "subs" staff permission), or as the monthly gift of an
// Tide Pro member. Everything a tier changes is a higher limit or an extra: nothing that is free was taken away.
//
//   users[id].sub       = { tier: 1 | 2 | 3, until, since, by, renews }   (until = when it ends; gone = no tier)
//     renews: "bought" on the test buy screen and not cancelled: it runs on, a month at a time, as a paid one would
//   users[id].subBeta   = true    may use the test buy screen (set when staff give a tier; staff always may)
// Buying. With Stripe set up (server/stripe.js, accord.config.json → "stripe") buying, switching and cancelling
// go through Stripe and a tier only starts when Stripe confirms the payment (sub.stripe = true). Without Stripe
// the buy screen is a TEST: it takes no payment and gives the tier at once.
// Who may buy: staff and the accounts staff gave a tier to (the closed beta), or everyone once
// accord.config.json has "subs": { "public": true }.
//   users[id].profileEffect = one of EFFECTS   a moving effect over the profile (Tide Pro)
//   users[id].nameStyle = { colors: [c1, c2] | null, font: key | null, anim: key | null }   only shown while the tier allows it
//     anim: a moving name (glow, shine, rainbow...), Tide Pro like the font
//   users[id].freezes   = { month: '2026-10', used: n }           streak freezes used this month
//   users[id].giftMonth = '2026-10'                               the month the Tide Pro gift was last given
//   users[id].sub.via   = { kind, from?, code?, paid? }   where the tier came from (Admin Panel → Supporters):
//     kind: 'stripe' (bought) | 'test' (test buy screen) | 'staff' (given in the Admin Panel) | 'code' (a gift code)
//           | 'chatgift' (a gift taken in a chat) | 'paidgift' (someone paid for it for them) | 'invites' (spent invites)
//   users[id].subLog    = [{ at, tier, days, kind, from?, code?, paid? }]   every time time was added (the last 50)
const { SITE_URL, SITE_HOST } = require('./site'); // (the configured domain: server/site.js)
const DAY = 86400e3;
const LOCK = require('./lockdown');
const monthKey = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit' }).format(new Date());

// What each tier gives. Tier 0 is everyone. "screen": std = as always, hd = 1080p high quality, hd60 = the same at 60 fps.
const TIERS = [
  { key: 'free', name: '', voiceWeek: 15, sounds: 5, stickers: 30, clipMB: 0, clipSec: 0, clipsPerDay: 0, storySec: 30, bio: 190, freezes: 0, emojiBonus: 0, screen: 'std', gradient: false, font: false, gift: false },
  { key: 'bronze', name: 'Tide Basic', voiceWeek: 40, sounds: 10, price: 60, stickers: 60, clipMB: 100, clipSec: 90, clipsPerDay: 25, storySec: 45, bio: 300, freezes: 1, emojiBonus: 0, screen: 'std', gradient: false, font: false, gift: false },
  { key: 'silver', name: 'Tide Plus', voiceWeek: 80, sounds: 15, price: 100, stickers: 100, clipMB: 150, clipSec: 120, clipsPerDay: 40, storySec: 60, bio: 400, freezes: 2, emojiBonus: 25, screen: 'hd', gradient: true, font: false, gift: false },
  { key: 'gold', name: 'Tide Pro', voiceWeek: 150, sounds: 20, price: 170, stickers: 100, clipMB: 150, clipSec: 120, clipsPerDay: 40, storySec: 60, bio: 500, freezes: 4, emojiBonus: 50, screen: 'hd60', gradient: true, font: true, gift: true, customFrame: true, hideFrames: true },
];
// a year at once costs this many months (two months free); it renews every year
const YEAR_MONTHS = 10;
const yearPrice = (tier) => TIERS[tier].price * YEAR_MONTHS;
const BOOST_PRICE = 40; // lira for one server boost, 30 days (bought on its own)
const FONTS = ['serif', 'mono', 'script', 'bolditalic', 'wide', 'caps', 'rounded', 'heavy', 'elegant', 'thin', 'retro', 'outline'];
const ANIMS = ['glow', 'shimmer', 'rainbow', 'pulse', 'neon', 'wave'];
const EFFECTS = ['sparkle', 'snow', 'aurora', 'hearts', 'stars', 'embers', 'rain', 'bubbles', 'confetti', 'sakura', 'neon', 'fireflies', 'fog', 'lightning', 'galaxy', 'autumn', 'matrix', 'runes', 'waves', 'bats', 'sunbeams'];

module.exports = function subs({ D, store, fail, str, safety, findByName, dmNote, changed, config = {}, stripeConfig = {}, chat, io, checkPassword }) {
  // a gift was used: its card changes at once, in every chat it is in
  const taken = (g) => io.emit('gift:gone', { code: g.code });
  let dalgaPaid = null; // (server/dalga.js)
  const stripe = require('./stripe')({
    config: stripeConfig, D, store, TIERS, YEAR_MONTHS,
    onDalga: (x) => dalgaPaid?.(x),
    // Stripe says what a subscription is now: that becomes the tier (null = it is over)
    onSubscription: (uid, x) => {
      const u = D.users[uid];
      if (!u) return;
      if (x) {
        const fresh = !u.sub?.stripe || u.sub.tier !== x.tier;
        const fresh2 = fresh || !!u.sub?.yearly !== !!x.yearly;
        u.sub = { tier: x.tier, until: x.until, since: u.sub?.since && u.sub.until > Date.now() ? u.sub.since : Date.now(), by: 'stripe', renews: x.renews, stripe: true, via: { kind: 'stripe' }, ...(x.yearly ? { yearly: true } : {}), ...(x.trialEnds ? { trialEnds: x.trialEnds } : {}) };
        if (fresh2) logSub(uid, x.tier, x.yearly ? 365 : 30, { kind: 'stripe' });
      }
      else if (u.sub?.stripe) delete u.sub;
      store.save();
      changed(uid);
    },
    // a gift was paid for: a gift code (maybe also put in a chat), or the older kinds
    // server boosts bought on their own: each counts for 30 days (server/boosts.js)
    onBoostPack: ({ uid, count, gift, channel }) => {
      const u = D.users[uid];
      if (!u) return;
      // bought as a gift: a boost code (in the chat it was bought from, if any) instead of boosts for the buyer
      if (gift) { makeGift(uid, 0, true, channel || '', 30, count); safety.log(uid, 'boost_gift_paid', 'user', uid, '', `${count}`); return; }
      u.boostPacks = (u.boostPacks || []).filter((p) => p.until > Date.now());
      for (let i = 0; i < count; i++) u.boostPacks.push({ until: Date.now() + 30 * DAY });
      safety.log(uid, 'boost_buy', 'user', uid, '', `${count}`);
      store.save();
      changed(uid);
    },
    // a donation went through: kept with who gave it (D.donations, and users[id].donated = lira in all)
    // (who: the account that pressed Donate, or else the account with the payer's email; nobody yet: it waits in
    // D.donations with the email and goes to whoever logs in or signs up with that email: claimDonations)
    onDonate: ({ uid, amount, email = '' }) => {
      D.donations ||= [];
      if (!D.users[uid] || D.users[uid].deleted) uid = byEmail(email)?.id || null;
      D.donations.push({ uid, amount, at: Date.now(), ...(email ? { email } : {}) });
      if (uid) credit(uid, amount);
      store.save();
    },
    onGift: ({ kind, from, to, tier, channel }) => {
      if (kind === 'giftcode') { if (D.users[from]) { makeGift(from, tier, true, channel || ''); safety.log(from, 'gift_code_paid', 'user', from, '', TIERS[tier].name); } return; }
      if (kind === 'chatgift') {
        if (!chat.post(from, channel, tier)) console.error('[gift] paid, but the chat is gone:', from, channel, tier); // (kept in the log so it can be given by hand)
        return;
      }
      if (!D.users[to] || D.users[to].deleted) return;
      grant(to, tier, 30, from, { kind: 'paidgift', from, paid: true });
      if (D.users[from]) { safety.log(from, 'sub_gift_paid', 'user', to, '', TIERS[tier].name); dmNote?.(from, to, { type: 'sub_gift', content: String(tier) }); }
    },
  });
  // Only a tier from the test buy screen (and only while there is no Stripe) "renews" without payment. A gifted,
  // given or invite tier never renews: it runs out on its date. (A paid one is renewed by Stripe.)
  const testBuy = (u) => !u.sub.stripe && !u.sub.play && !stripe.enabled && (u.sub.via ? u.sub.via.kind === 'test' : u.sub.by === u.id);
  // a gifted tier that was set to renew (the "Keep it" button used to allow it): it would have renewed for free forever
  for (const u of Object.values(D.users)) if (u.sub?.renews && !u.sub.stripe && !u.sub.play && !testBuy(u)) { u.sub.renews = false; store.save(); }
  // ReTidl: everything is free forever (server/lockdown.js freeForever): everyone has every perk of the top tier.
  // realTier is what someone actually has (the old subscription records); tierOf is what they get.
  const tierOf = (uid) => (LOCK.freeForever ? TIERS.length - 1 : realTier(uid));
  const realTier = (uid) => {
    const s = D.users[uid]?.sub;
    if (s && s.renews && !s.stripe && s.until <= Date.now() && testBuy(D.users[uid])) { while (s.until <= Date.now()) s.until += 30 * DAY; store.save(); } // (a test "renewal": nothing is charged; a paid one is renewed by Stripe)
    return s && s.until > Date.now() && TIERS[s.tier] ? s.tier : 0;
  };
  // Who sees the Supporter page, and who can buy. While Stripe is in TEST mode a "payment" costs nothing, so then
  // only the testers (staff and the accounts staff gave a tier to) can buy, even when the page is open to everyone.
  const tester = (uid) => safety.isStaff(uid) || !!D.users[uid]?.subBeta;
  // Open to everyone: when the config says so, and also by itself once a LIVE Stripe key is in (unless the config
  // says "public": false). Someone who has a tier always sees the page, however they got the tier (a gift code).
  const open = () => config.public === true || (config.public !== false && stripe.enabled && !stripe.testMode);
  const visible = (uid) => open() || tester(uid) || realTier(uid) > 0;
  const canBuy = (uid) => tester(uid) || (open() && stripe.enabled && !stripe.testMode);
  const inBeta = canBuy;
  const BASE = (stripeConfig.baseUrl || SITE_URL).replace(/\/+$/, '');
  const giftLink = (code) => `${BASE}/gift/${code}`;
  const cleanCode = (v) => String(v || '').toUpperCase().replace(/^.*\/GIFT\//, '').replace(/[^A-Z0-9]/g, '').replace(/(.{4})(?=.)/g, '$1-').slice(0, 19);
  /**
   * a new gift code: 16 letters and numbers that are easy to read out (no 0/O, 1/I). `boosts`: a boost code instead of
   * a tier (tier 0): whoever uses it gets that many server boosts, each for `days` (as bought ones: boostPacks).
   */
  function makeGift(from, tier, paid, channel, days = 30, boosts = 0) {
    D.giftCodes ||= {};
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code;
    do { code = [...require('crypto').randomBytes(16)].map((b) => abc[b % 32]).join('').replace(/(.{4})(?=.)/g, '$1-'); } while (D.giftCodes[code]);
    D.giftCodes[code] = { code, from, tier: boosts ? 0 : tier, at: Date.now(), paid: !!paid, ...(days !== 30 ? { days } : {}), ...(boosts ? { boosts } : {}) }; // (days: how long it gives; a month unless the founder made it otherwise)
    store.save();
    if (channel) chat.link(from, channel, giftLink(code));
    if (D.users[from]) changed(from);
    return code;
  }
  /** a gift code for something else than a tier: { dalga: n }, { frame: key, frameName, frameImg, frameFit } (server/dalga.js) or { shop: key, shopName, shopKind, shopKeys } (server/shop.js) */
  function makeItem(from, item) {
    D.giftCodes ||= {};
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code;
    do { code = [...require('crypto').randomBytes(16)].map((b) => abc[b % 32]).join('').replace(/(.{4})(?=.)/g, '$1-'); } while (D.giftCodes[code]);
    D.giftCodes[code] = { code, from, tier: 0, at: Date.now(), paid: false, ...item };
    store.save();
    return { code, link: giftLink(code) };
  }
  let giveItem = null; // (server/dalga.js)
  const perks = (uid) => TIERS[tierOf(uid)];
  const tries = new Map();    // uid -> { n, at }   wrong email / password before cancelling
  const verified = new Map(); // uid -> when they confirmed their email and password (good for 10 minutes)
  /** what the app is told about someone's own tier */
  const mine = (uid) => {
    const u = D.users[uid], tier = realTier(uid);
    const f = u.freezes?.month === monthKey() ? u.freezes.used : 0;
    return {
      payKey: D.settings.stripePublishableKey || '', tier: tierOf(uid), realTier: tier, boosts: boostSlots(uid), boostPrice: BOOST_PRICE, until: tier ? u.sub.until : 0, since: tier ? u.sub.since : 0, renews: !!(tier && u.sub.renews), yearly: !!(tier && u.sub.yearly), yearMonths: YEAR_MONTHS, canRenew: !!(tier && (u.sub.stripe || testBuy(u))), beta: canBuy(uid), visible: !LOCK.freeForever && visible(uid), paid: !!(tier && u.sub.stripe), founder: safety.isFounder(uid),
      pay: stripe.enabled ? (stripe.testMode ? 'stripe-test' : 'stripe') : 'none', effect: u.profileEffect || '',
      perks: perks(uid), freezesLeft: Math.max(0, perks(uid).freezes - f), free: !!LOCK.freeForever,
      noGift: !!(tier && u.sub.noGift), // (a tier from a free code can come without the monthly gift code)
      giftLeft: TIERS[tier].gift && !(tier && u.sub.noGift) && u.giftMonth !== monthKey() ? 1 : 0,
      nameStyle: u.nameStyle || null,
      play: !!(tier && u.sub.play), // (a Google Play subscription: managed in Google Play)
      trial: !u.trialUsed && stripe.enabled && !(tier && u.sub.stripe), // (the 7-day Tide Pro trial is still there to take)
      trialing: !!(tier && u.sub.trialEnds && u.sub.trialEnds > Date.now()),
    };
  };
  /** the part of someone's name style everyone may see (only what their tier allows right now) */
  const nameStyle = (u) => {
    const p = perks(u.id), n = u.nameStyle;
    if (!n || (!p.gradient && !p.font)) return null;
    const out = { ...(p.gradient && n.colors ? { colors: n.colors } : {}), ...(p.font && n.font ? { font: n.font } : {}), ...(p.font && ANIMS.includes(n.anim) ? { anim: n.anim } : {}) };
    return Object.keys(out).length ? out : null;
  };

  /** can this person be given a month of this tier? (not when they have a higher tier, or pay for this one themselves) */
  const canGift = (toId, tier) => {
    const cur = realTier(toId);
    if (cur > tier) fail('That person already has a higher tier.');
    if (cur === tier && D.users[toId].sub.stripe) fail('That person already has this tier.');
  };
  /** the moving effect over someone's profile, while their tier allows it */
  // (as for frames: bought for good, or with the tier it comes with; with neither a tier nor a price it is free. server/shop.js)
  let effectRule = () => ({ tier: 3, price: 0 });
  const effectOk = (u, e) => {
    if (!EFFECTS.includes(e)) return false;
    if (u.shopItems?.includes('effect:' + e)) return true;
    const r = effectRule(e);
    return r.tier ? tierOf(u.id) >= r.tier : !r.price;
  };
  const effect = (u) => (effectOk(u, u.profileEffect) ? u.profileEffect : null);

  /**
   * A gift: time on a tier. The same tier gets longer; a higher tier than the one running starts now. Gifts that
   * could not do either are refused before they are made (canGift); if one slips through, the days are only noted.
   */
  /** remember that time was added to someone's tier, and how */
  function logSub(uid, tier, days, via) {
    const u = D.users[uid];
    if (!u) return;
    (u.subLog ||= []).push({ at: Date.now(), tier, days, ...via });
    if (u.subLog.length > 50) u.subLog.splice(0, u.subLog.length - 50);
  }
  function grant(uid, tier, days, by, via = {}) {
    const u = D.users[uid];
    const now = Date.now(), cur = realTier(uid);
    if (cur === tier && !u.sub.stripe && !u.sub.play) u.sub.until += days * DAY;       // the same tier: more time
    else if (cur >= tier && cur) u.giftCredit = (u.giftCredit || 0) + days; // (a higher tier, or one whose dates belong to Stripe)
    else u.sub = { tier, until: now + days * DAY, since: cur ? u.sub.since : now, by, via }; // a higher tier: it starts now
    logSub(uid, tier, days, { ...via, ...(cur > tier ? { credit: true } : {}) });
    store.save();
    changed(uid);
  }

  /** a Google Play subscription (server/googleplay.js): its tier until Google's end date, renewing or not. `until` 0 or
   * past: it ended (a refund ends it now). Dates move on as Google renews it. */
  function setPlay(uid, { tier, until, renews, token, productId }) {
    const u = D.users[uid];
    if (!u || !TIERS[tier]) return;
    const cur = realTier(uid), fresh = !u.sub?.play || u.sub.play !== token || u.sub.tier !== tier;
    if (u.sub?.stripe && cur && !u.sub.play) return; // (a Stripe subscription running: that one counts)
    u.sub = { tier, until, since: cur && u.sub?.since ? u.sub.since : Date.now(), by: 'play', renews: !!renews, play: token, playProduct: productId, via: { kind: 'play' } };
    if (fresh && until > Date.now()) logSub(uid, tier, 30, { kind: 'play' });
    store.save();
    changed(uid);
  }

  /** a streak missed exactly one day: one of the two uses a freeze, if either has one left this month */
  function useFreeze(ids) {
    const m = monthKey();
    for (const id of ids) {
      const u = D.users[id];
      if (!u) continue;
      const used = u.freezes?.month === m ? u.freezes.used : 0;
      if (used >= perks(id).freezes) continue;
      u.freezes = { month: m, used: used + 1 };
      store.save();
      changed(id);
      return id;
    }
    return null;
  }

  /**
   * Where someone's tier came from. Tiers given before this was remembered (sub.via) are worked out from what
   * is known: Stripe, a gift code or chat gift they took, the test buy screen, or staff.
   */
  function sourceOf(u) {
    if (u.sub.via?.kind) return u.sub.via;
    if (u.sub.stripe || u.sub.by === 'stripe') return { kind: 'stripe' };
    if (u.sub.play) return { kind: 'play' };
    if (u.sub.by === 'invites') return { kind: 'invites' };
    const code = Object.values(D.giftCodes || {}).filter((g) => g.claimedBy === u.id && !g.boosts).sort((a, b) => b.claimedAt - a.claimedAt)[0];
    const gift = Object.values(D.gifts || {}).filter((g) => g.claimedBy === u.id).sort((a, b) => b.claimedAt - a.claimedAt)[0];
    if (code && (!gift || code.claimedAt >= gift.claimedAt) && code.from === u.sub.by) return { kind: 'code', from: code.from, code: code.code, paid: !!code.paid };
    if (gift && gift.from === u.sub.by) return { kind: 'chatgift', from: gift.from, paid: !!gift.paid };
    if (u.sub.by === u.id) return { kind: 'test' };
    if (u.sub.by && D.users[u.sub.by]) return { kind: 'staff', from: u.sub.by, guess: true };
    return { kind: 'unknown' };
  }
  const who = (id) => { const x = D.users[id]; return x ? { id: x.id, username: x.username, displayName: x.displayName || null, avatar: x.avatar || null, avatarColor: x.avatarColor } : null; };

  function attach(socket, on, uid) {
    // Admin Panel → Supporters: everyone with a tier right now, and where it came from
    on('admin:subs:list', () => {
      if (!safety.can(uid, 'subs')) fail("You don't have permission to do that.");
      const list = Object.values(D.users).filter((u) => !u.deleted && realTier(u.id)).map((u) => {
        const src = sourceOf(u);
        return {
          user: who(u.id), tier: u.sub.tier, since: u.sub.since || 0, until: u.sub.until, renews: !!u.sub.renews, paid: !!u.sub.stripe, credit: u.giftCredit || 0,
          source: { ...src, from: src.from ? who(src.from) : null },
          log: (u.subLog || []).slice(-15).reverse().map((l) => ({ ...l, from: l.from ? who(l.from) : null })),
        };
      }).sort((a, b) => b.tier - a.tier || b.since - a.since);
      return { list, tiers: TIERS.map((x) => x.name) };
    });
    // staff: give, change or take away someone's tier (closed beta: this is the only way to get one, besides a gift)
    on('admin:sub', (d) => {
      if (!safety.can(uid, 'subs')) fail("You don't have permission to do that.");
      const u = D.users[d.userId];
      if (!u || u.deleted) fail('User not found.');
      const tier = Math.round(Number(d.tier)) || 0;
      if (tier < 0 || tier > 3) fail('Choose a tier.');
      // (taking a tier away, lowering it or shortening it: only the founder; other admins can give and raise)
      if (!safety.isFounder(uid)) {
        const cur = realTier(u.id), days0 = Math.max(1, Math.min(3660, Math.round(Number(d.days)) || 30));
        if (tier < cur || (tier === cur && Date.now() + days0 * DAY < (u.sub?.until || 0))) fail('Only the founder can take a tier away or make it shorter.');
      }
      if (!tier) { delete u.sub; store.save(); changed(u.id); safety.log(uid, 'sub_remove', 'user', u.id); return { sub: mine(u.id) }; }
      const days = Math.max(1, Math.min(3660, Math.round(Number(d.days)) || 30));
      u.sub = { tier, until: Date.now() + days * DAY, since: realTier(u.id) ? u.sub.since : Date.now(), by: uid, via: { kind: 'staff', from: uid } };
      logSub(u.id, tier, days, { kind: 'staff', from: uid });
      u.subBeta = true; // (they can now try the test buy screen too)
      store.save();
      changed(u.id);
      safety.log(uid, 'sub_grant', 'user', u.id, '', `${TIERS[tier].name} · ${days} days`);
      return { sub: mine(u.id) };
    });

    // The TEST buy screen (closed beta: staff and the accounts staff gave a tier to). Nothing is paid.
    //   buy: a tier for a month that renews · switch: another tier from now · cancel: stop renewing · resume: undo that
    // a 7-day free trial of Tide Pro: with a card (Stripe takes it at the start) and renewing after; once per account,
    // for someone who has no paid subscription running
    on('sub:trial', async () => {
      if (!inBeta(uid)) fail('Supporter tiers are not on sale yet.');
      const u = D.users[uid];
      if (!stripe.enabled) fail('The free trial needs card payments, which are not set up yet.');
      if (u.trialUsed) fail('You have already had your free trial.');
      if (realTier(uid) && u.sub?.stripe) fail('You already have a subscription.');
      try { return { url: await stripe.checkout(uid, 3, false, { trial: true }) }; } catch (e) { console.error('[stripe] trial', e.message); fail('The payment page could not be opened. Try again in a moment.'); }
    });
    on('sub:buy', async (d) => {
      if (!inBeta(uid)) fail('Supporter tiers are not on sale yet.');
      const u = D.users[uid];
      const tier = Math.round(Number(d.tier)) || 0;
      if (tier < 1 || tier > 3) fail('Choose a tier.');
      const cur = realTier(uid);
      const yearly = !!d.yearly;
      if (cur === tier && u.sub.renews && !!u.sub.yearly === yearly) fail('You already have this tier.');
      if (stripe.enabled) {
        try {
          // a paid subscription that is running: change it at Stripe (tier, or monthly ↔ yearly); anything else: Stripe's checkout page
          if (cur && u.sub.stripe && stripe.subOf(uid)) {
            try { await stripe.switchTier(uid, tier, yearly); return { sub: mine(uid) }; } catch (e) { if (!stripe.gone(e)) throw e; delete u.stripe.subscription; } // (it is gone at Stripe: start a new one)
          }
          return { url: await stripe.checkout(uid, tier, yearly) };
        } catch (e) { console.error('[stripe]', e.message); fail('The payment page could not be opened. Try again in a moment.'); }
      }
      // switching keeps the end date of the month already running; a first buy starts a month now
      // (yearly: a year from now)
      u.sub = { tier, until: yearly ? Date.now() + 365 * DAY : cur ? u.sub.until : Date.now() + 30 * DAY, since: cur ? u.sub.since : Date.now(), by: uid, renews: true, via: { kind: 'test' }, ...(yearly ? { yearly: true } : {}) };
      logSub(uid, tier, yearly ? 365 : 30, { kind: 'test' });
      store.save();
      changed(uid);
      safety.log(uid, cur ? 'sub_switch_test' : 'sub_buy_test', 'user', uid, '', TIERS[tier].name);
      return { sub: mine(uid) };
    });
    // Donate (under Tutorials in the rail): any amount from 30 to 20,000 lira, once, through Stripe (Stripe takes
    // nothing under about 50 US cents). Open to
    // everyone when Stripe is live; while it is in test mode only to staff (a test payment costs nothing)
    on('donate:checkout', async (d) => {
      const amount = Math.round(Number(d.amount));
      if (!Number.isFinite(amount) || amount < 30 || amount > 20000) fail('Choose an amount between 30 and 20,000 TL.');
      if (!stripe.enabled || (stripe.testMode && !safety.isStaff(uid))) fail('Donations are not open yet.');
      try { return { url: await stripe.donateCheckout(uid, amount) }; } catch (e) { console.error('[stripe] donate', e.message); fail('The payment page could not be opened. Try again in a moment.'); }
    });
    // server boosts on their own: 1 to 10, BOOST_PRICE lira each for 30 days
    on('boost:buy', async (d) => {
      const count = Math.round(Number(d.count));
      if (!(count >= 1 && count <= 10)) fail('Choose 1 to 10 boosts.');
      if (!stripe.enabled || (stripe.testMode && !safety.isStaff(uid))) fail('Boosts are not on sale yet.');
      try { return { url: await stripe.boostCheckout(uid, count, BOOST_PRICE) }; } catch (e) { console.error('[stripe] boost', e.message); fail('The payment page could not be opened. Try again in a moment.'); }
    });
    // paying in the app (public/js/pay.js): needs Stripe's publishable key, which is public by design
    const payOpen = () => { if (!stripe.enabled || !D.settings.stripePublishableKey) fail('Paying here is not open yet.'); };
    on('pay:key', (d) => {
      if (!safety.isFounder(uid)) fail("You don't have permission to do that.");
      const key = str(d.key, 200);
      if (key && !/^pk_(live|test)_[A-Za-z0-9]+$/.test(key)) fail('That is not a publishable key. It starts with pk_live_.');
      D.settings.stripePublishableKey = key;
      store.save();
      safety.log(uid, 'stripe_key', 'settings', '', '', key ? 'set' : 'removed');
    });
    on('pay:country', async () => {
      payOpen();
      try { return { country: await stripe.country() }; } catch { return { country: null }; } // (no country: no Apple Pay)
    });
    on('pay:start', async (d) => {
      payOpen();
      try {
        if (d.what === 'dalga') {
          const count = Number(d.count);
          if (!mayPay(uid) || !Number.isInteger(count) || count < 1 || count > 1000) fail('Choose an amount.');
          return await stripe.intent(uid, count, !!d.gift);
        }
        const tier = Math.round(Number(d.tier));
        if (!inBeta(uid) || tier < 1 || tier > 3) fail('Choose a tier.');
        if (stripe.subOf(uid)) fail('You already pay for a tier. Change it from Change plan.');
        return await stripe.subscribe(uid, tier, !!d.yearly);
      } catch (e) {
        if (e.expose) throw e;
        console.error('[stripe] pay', e.message);
        fail("Paying here didn't work. Try the Stripe tab.");
      }
    });
    on('pay:check', async (d) => {
      payOpen();
      let r = null;
      try { r = await stripe.settle(uid, d.what === 'dalga' ? 'dalga' : 'sub', str(d.id, 80)); } catch (e) { console.error('[stripe] check', e.message); }
      if (!r) fail('The payment is not confirmed yet. It reaches your account as soon as it is.');
      const made = d.what === 'dalga' ? dalgaPaid?.(r) : null; // (a gift code: its link)
      return { sub: mine(uid), ...(made || {}) };
    });
    // ---- Manage (the Tide page): the card, Stripe's page to change it, and "it's really you" before cancelling
    on('sub:manage', async () => {
      const u = D.users[uid];
      if (stripe.enabled) { try { await stripe.refresh(uid); } catch (e) { console.error('[stripe] refresh', e.message); } }
      let card = null;
      if (realTier(uid) && u.sub.stripe && stripe.enabled && stripe.subOf(uid)) { try { card = await stripe.card(uid); } catch (e) { console.error('[stripe] card', e.message); } }
      return { sub: mine(uid), card, cardChange: !!(realTier(uid) && u.sub.stripe && stripe.enabled && stripe.subOf(uid)) };
    });
    on('sub:card', async () => {
      if (!realTier(uid) || !D.users[uid].sub.stripe || !stripe.enabled || !stripe.subOf(uid)) fail('There is no card to change on this tier.');
      try { return { url: await stripe.cardPortal(uid, BASE + '/app') }; } catch (e) {
        console.error('[stripe] portal', e.message);
        fail(/configuration/i.test(e.message) ? 'Changing the card is not set up yet. Try again later.' : 'That did not work. Try again in a moment.');
      }
    });
    // cancelling (or ending) needs the account's email and password first (accounts with no password: the email)
    on('sub:verify', (d) => {
      const u = D.users[uid];
      const t = tries.get(uid) || { n: 0, at: 0 };
      if (t.n >= 5 && Date.now() - t.at < 15 * 60e3) fail('Too many tries. Wait 15 minutes and try again.');
      const okEmail = !u.email || String(d.email || '').trim().toLowerCase() === String(u.email).toLowerCase();
      const okPass = !u.hash || (typeof d.password === 'string' && d.password && checkPassword?.(u, d.password));
      if (!okEmail || !okPass) { tries.set(uid, { n: (Date.now() - t.at < 15 * 60e3 ? t.n : 0) + 1, at: Date.now() }); fail(!okEmail ? 'That is not the email of this account.' : 'Wrong password.'); }
      tries.delete(uid);
      verified.set(uid, Date.now());
      return { ok: true };
    });
    const mustVerify = () => { if (!(Date.now() - (verified.get(uid) || 0) < 10 * 60e3)) fail('Confirm your email and password first.'); };

    on('sub:cancel', async (d) => {
      const u = D.users[uid];
      if (!realTier(uid)) fail('You have no tier to cancel.');
      if (!d.resume) mustVerify();
      if (stripe.enabled && !stripe.subOf(uid)) { try { await stripe.refresh(uid); } catch (e) { console.error('[stripe] refresh', e.message); } }
      if (stripe.subOf(uid) && stripe.enabled) {
        try { await stripe.cancel(uid, !!d.resume); return { sub: mine(uid) }; } catch (e) {
          if (!stripe.gone(e)) { console.error('[stripe]', e.message); fail('That did not work. Try again in a moment.'); }
          delete u.stripe.subscription; // (gone at Stripe: only our own copy is left to change, below)
        }
      }
      // a tier Stripe no longer knows (made with a test key, or already ended there) cannot renew: it just runs out
      if (d.resume && !testBuy(u)) fail('A gifted tier cannot renew. It ends on its date; buy a subscription to keep it after that.');
      u.sub.renews = !!d.resume && inBeta(uid) && !u.sub.stripe;
      store.save();
      changed(uid);
      return { sub: mine(uid) };
    });

    // End my tier right now (not at the end of the month, as cancelling does). Nothing is paid back.
    on('sub:end', async () => {
      const u = D.users[uid];
      if (!realTier(uid)) fail('You have no tier to cancel.');
      mustVerify();
      if (stripe.enabled && !stripe.subOf(uid)) { try { await stripe.refresh(uid); } catch (e) { console.error('[stripe] refresh', e.message); } }
      if (stripe.subOf(uid) && stripe.enabled) {
        try { await stripe.end(uid); } catch (e) { console.error('[stripe]', e.message); fail('That did not work. Try again in a moment.'); }
      }
      safety.log(uid, 'sub_end_self', 'user', uid, '', TIERS[u.sub.tier]?.name || '');
      delete u.sub;
      store.save();
      changed(uid);
      return { sub: mine(uid) };
    });

    // Gifts are codes, like a gift card: buying one gives a code (and a link, untidl.com/gift/CODE) that can be
    // sent to anyone, anywhere. Whoever uses the code first gets one month of the tier.
    //   D.giftCodes[code] = { code, from, tier, at, paid, claimedBy?, claimedAt?, boosts? }   (boosts: a boost code, tier 0)
    // `channelId`: also put the link in that chat right away (the gift button of a chat).
    on('gift:buy', async (d) => {
      if (!canBuy(uid)) fail('Supporter tiers are not on sale yet.');
      const tier = Math.round(Number(d.tier)) || 0;
      if (tier < 1 || tier > 3) fail('Choose a tier.');
      const channel = d.channelId ? String(d.channelId) : '';
      if (channel) chat.check(uid, channel); // (may this person write there?)
      if (stripe.enabled) {
        try { return { url: await stripe.giftCheckout(uid, tier, { kind: 'giftcode', ...(channel ? { channel } : {}) }) }; } catch (e) { console.error('[stripe]', e.message); fail('The payment page could not be opened. Try again in a moment.'); }
      }
      const code = makeGift(uid, tier, false, channel);
      safety.log(uid, 'gift_code_test', 'user', uid, '', TIERS[tier].name);
      return { code, link: giftLink(code) };
    });
    /** what a gift card in a chat shows (anyone who has the code may look) */
    on('gift:peek', (d) => {
      const g = D.giftCodes?.[cleanCode(d.code)];
      if (!g) fail('That gift code is not valid.');
      const name = (id) => { const x = D.users[id]; return x && !x.deleted ? x.displayName || x.username : null; };
      return { code: g.code, tier: g.tier, days: g.days || 30, ...(g.boosts ? { boosts: g.boosts } : {}), ...(g.dalga ? { dalga: g.dalga } : {}), ...(g.frame ? { frame: g.frame, frameName: g.frameName, frameImg: g.frameImg, frameFit: g.frameFit } : {}), ...(g.shop ? { shop: g.shop, shopName: g.shopName, shopKind: g.shopKind } : {}), from: name(g.from), mine: g.from === uid, claimed: !!g.claimedBy, claimedBy: g.claimedBy ? name(g.claimedBy) : null, byMe: g.claimedBy === uid };
    });
    on('gift:redeem', (d) => {
      const g = D.giftCodes?.[cleanCode(d.code)];
      if (!g) fail('That gift code is not valid.');
      if (g.troll) { // (a fake one: nothing is given)
        if (!(g.trolledBy ||= []).includes(uid)) { g.trolledBy.push(uid); store.save(); if (D.users[g.from]) changed(g.from); }
        return { trolled: true };
      }
      if (g.claimedBy) fail('That gift code was already used.');
      // Dalga or a frame: anyone can use one
      if (g.dalga || g.frame || g.shop) {
        const got = giveItem(uid, g);
        g.claimedBy = uid;
        g.claimedAt = Date.now(); taken(g);
        store.save();
        changed(uid);
        if (g.from !== uid && D.users[g.from]) changed(g.from);
        return { sub: mine(uid), ...got };
      }
      // a boost code: the boosts are added to whoever uses it, each for the code's days (they don't need a tier)
      if (g.boosts) {
        const u = D.users[uid];
        g.claimedBy = uid;
        g.claimedAt = Date.now(); taken(g);
        u.boostPacks = (u.boostPacks || []).filter((p) => p.until > Date.now());
        for (let i = 0; i < g.boosts; i++) u.boostPacks.push({ until: Date.now() + (g.days || 30) * DAY, code: g.code });
        safety.log(uid, 'boost_redeem', 'user', g.from, '', `${g.boosts} · ${g.days || 30} days`);
        store.save();
        changed(uid);
        if (g.from !== uid && D.users[g.from]) changed(g.from);
        return { sub: mine(uid), boosts: g.boosts };
      }
      // (not when you already have a higher tier, or pay for this one yourself: the code stays good for someone else)
      if (realTier(uid) > g.tier) fail('You already have a higher tier. Give this code to someone else.');
      if (realTier(uid) === g.tier && D.users[uid].sub.stripe && stripe.subOf(uid)) fail('You already pay for this tier. Give this code to someone else.');
      if (realTier(uid) === g.tier && D.users[uid].sub.stripe) delete D.users[uid].sub.stripe; // (a leftover from Stripe's other mode: it is ours to extend now)
      g.claimedBy = uid;
      g.claimedAt = Date.now(); taken(g);
      const before = D.users[uid].sub;
      grant(uid, g.tier, g.days || 30, g.from, { kind: 'code', from: g.from, code: g.code, paid: !!g.paid });
      // the founder made this code "without the monthly gift code": that goes with the tier it starts (not with one the person already had)
      if (g.noGift && D.users[uid].sub && D.users[uid].sub !== before) { D.users[uid].sub.noGift = true; store.save(); changed(uid); }
      safety.log(uid, 'gift_redeem', 'user', g.from, '', TIERS[g.tier].name);
      if (g.from !== uid && D.users[g.from]) changed(g.from);
      return { sub: mine(uid), tier: g.tier };
    });
    /** the codes I bought (or got as my monthly gift), newest first */
    on('gift:mine', () => ({
      gifts: Object.values(D.giftCodes || {}).filter((g) => g.from === uid).sort((a, b) => b.at - a.at).slice(0, 100)
        .map((g) => ({ code: g.code, link: giftLink(g.code), tier: g.tier, days: g.days || 30, ...(g.boosts ? { boosts: g.boosts } : {}), ...(g.dalga ? { dalga: g.dalga } : {}), ...(g.frame ? { frame: g.frame, frameName: g.frameName } : {}), ...(g.shop ? { shop: g.shop, shopName: g.shopName, shopKind: g.shopKind } : {}), at: g.at, claimed: !!g.claimedBy, ...(g.troll ? { troll: true, trolled: (g.trolledBy || []).length } : {}), claimedBy: g.claimedBy ? D.users[g.claimedBy]?.displayName || D.users[g.claimedBy]?.username || null : null })),
    }));
    // the founder: a gift code for free, for any length of time (1 day to 10 years). Anyone can use it, the founder too.
    on('gift:free', (d) => {
      if (!safety.isFounder(uid)) fail("You don't have permission to do that.");
      const tier = Math.round(Number(d.tier)) || 0;
      if (tier < 1 || tier > 3) fail('Choose a tier.');
      const days = Math.round(Number(d.days)) || 0;
      if (days < 1 || days > 3660) fail('Choose how long the gift lasts: 1 day to 10 years.');
      const channel = d.channelId ? String(d.channelId) : '';
      if (channel) chat.check(uid, channel);
      const code = makeGift(uid, tier, false, channel, days);
      if (d.noGift) { D.giftCodes[code].noGift = true; store.save(); } // (whoever uses it gets the tier without the monthly Tide Basic gift code)
      // a troll code: looks exactly like a real gift, but accepting it gives nothing and says so. It is never used up,
      // so it can fool everyone who tries it; trolledBy counts them.
      if (d.troll) { D.giftCodes[code].troll = true; store.save(); }
      safety.log(uid, d.troll ? 'gift_troll' : 'gift_free', 'user', uid, '', `${TIERS[tier].name} · ${days} days${d.noGift ? ' · no monthly gift' : ''}${d.troll ? ' · troll' : ''}`);
      return { code, link: giftLink(code), tier, days, noGift: !!d.noGift, troll: !!d.troll };
    });
    // the founder: a boost code for free: 1 to 100 server boosts, each for 1 day to 10 years
    on('boost:free', (d) => {
      if (!safety.isFounder(uid)) fail("You don't have permission to do that.");
      const count = Math.round(Number(d.count)) || 0;
      if (count < 1 || count > 100) fail('Choose 1 to 100 boosts.');
      const days = Math.round(Number(d.days)) || 0;
      if (days < 1 || days > 3660) fail('Choose how long the boosts last: 1 day to 10 years.');
      const channel = d.channelId ? String(d.channelId) : '';
      if (channel) chat.check(uid, channel);
      const code = makeGift(uid, 0, false, channel, days, count);
      safety.log(uid, 'boost_free', 'user', uid, '', `${count} boosts · ${days} days`);
      return { code, link: giftLink(code), boosts: count, days };
    });
    // a boost code to give someone: paid at Stripe (the code comes once the payment goes through), or made at once
    // when there is no Stripe (testing)
    on('boost:gift', async (d) => {
      if (!canBuy(uid)) fail('Boosts are not on sale yet.');
      const count = Math.round(Number(d.count)) || 0;
      if (!(count >= 1 && count <= 10)) fail('Choose 1 to 10 boosts.');
      const channel = d.channelId ? String(d.channelId) : '';
      if (channel) chat.check(uid, channel);
      if (stripe.enabled) {
        try { return { url: await stripe.boostCheckout(uid, count, BOOST_PRICE, { gift: true, channel }) }; } catch (e) { console.error('[stripe] boost gift', e.message); fail('The payment page could not be opened. Try again in a moment.'); }
      }
      const code = makeGift(uid, 0, false, channel, 30, count);
      safety.log(uid, 'boost_gift_test', 'user', uid, '', `${count}`);
      return { code, link: giftLink(code), boosts: count, days: 30 };
    });
    // the founder: take every tier away except their own (and close the test: nobody stays a tester)
    on('admin:subs:clear', async () => {
      if (!safety.isFounder(uid)) fail("You don't have permission to do that.");
      let n = 0;
      for (const u of Object.values(D.users)) {
        if (u.id === uid) continue;
        if (u.sub?.stripe && stripe.subOf(u.id) && stripe.enabled) await stripe.end(u.id).catch((e) => console.error('[stripe] end', e.message));
        if (u.sub) { delete u.sub; n++; changed(u.id); }
        delete u.subBeta;
      }
      store.save();
      safety.log(uid, 'subs_clear', 'user', uid, '', `${n} tiers removed`);
      return { removed: n };
    });

    // (gift cards from before gifts were codes: the first person to press the button gets the month)
    on('gift:claim', (d) => {
      const g = D.gifts?.[d.id];
      if (!g) fail('That gift is gone.');
      if (g.claimedBy) fail('Someone already took that gift.');
      if (!chat.sees(uid, g.channelId)) fail('That gift is gone.');
      if (g.from === uid) fail('You cannot take your own gift.');
      // (not when you already have a higher tier, or pay for this one yourself: the gift stays for someone else)
      if (realTier(uid) > g.tier) fail('You already have a higher tier. Leave this gift for someone else.');
      if (realTier(uid) === g.tier && D.users[uid].sub.stripe) fail('You already pay for this tier. Leave this gift for someone else.');
      g.claimedBy = uid;
      g.claimedAt = Date.now(); taken(g);
      grant(uid, g.tier, 30, g.from, { kind: 'chatgift', from: g.from, paid: !!g.paid });
      chat.claimed(g);
      safety.log(uid, 'gift_claim', 'user', g.from, '', TIERS[g.tier].name);
      return { sub: mine(uid) };
    });

    // the moving effect over the profile (Tide Pro)
    on('sub:effect', (d) => {
      const u = D.users[uid];
      if (EFFECTS.includes(d.effect) && !effectOk(u, d.effect)) fail('Your tier does not include this.');
      if (EFFECTS.includes(d.effect)) u.profileEffect = d.effect; else delete u.profileEffect;
      store.save();
      changed(uid);
      return { sub: mine(uid) };
    });

    // the name style: two colours (Tide Plus and up) and a font (Tide Pro)
    on('sub:name', (d) => {
      const u = D.users[uid], p = perks(uid);
      if (!p.gradient && !p.font) fail('Your tier does not include this.');
      const hex = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
      const colors = p.gradient && Array.isArray(d.colors) && d.colors.length === 2 && d.colors.every(hex) ? d.colors.map((c) => c.toLowerCase()) : null;
      const font = p.font && FONTS.includes(d.font) ? d.font : null;
      const anim = p.font && ANIMS.includes(d.anim) ? d.anim : null;
      if (colors || font || anim) u.nameStyle = { colors, font, anim }; else delete u.nameStyle;
      store.save();
      changed(uid);
      return { sub: mine(uid) };
    });

    // Tide Pro: one month of Tide Basic to give away, once a month: it comes as a gift code like a bought one
    on('sub:gift', () => {
      const u = D.users[uid];
      if (!perks(uid).gift || u.sub?.noGift) fail('Your tier does not include this.');
      if (u.giftMonth === monthKey()) fail('You already gave away this month\'s gift. A new one comes next month.');
      u.giftMonth = monthKey();
      const code = makeGift(uid, 1, false, '');
      safety.log(uid, 'sub_gift', 'user', uid);
      changed(uid);
      return { sub: mine(uid), code, link: giftLink(code) };
    });
  }

  // ---- donations matched by email
  const byEmail = (email) => (email ? Object.values(D.users).find((u) => !u.deleted && !u.bot && (u.email || '').toLowerCase() === email) : null);
  function credit(uid, amount) {
    const u = D.users[uid];
    u.donated = (u.donated || 0) + amount;
    u.donatedAt = Date.now();
    safety.log(uid, 'donate', 'user', uid, '', `${amount} TL`);
    changed(uid); // (their app stops asking for a while, and the donor badge shows)
  }
  // the donor badge shows users[id].donated: at every start it is counted again from D.donations (every donation,
  // the Donate button's and the email-matched ones), so it is always the real total
  {
    const totals = {};
    for (const d of D.donations || []) if (d.uid) totals[d.uid] = (totals[d.uid] || 0) + (d.amount || 0);
    for (const [id, n] of Object.entries(totals)) if (D.users[id] && D.users[id].donated !== n) { D.users[id].donated = n; store.save(); }
  }
  /** donations paid with this person's email before anyone had it (a payment link, a logged-out payment): theirs now */
  function claimDonations(uid) {
    const u = D.users[uid];
    const email = (u?.email || '').toLowerCase();
    if (!email || u.deleted) return;
    let got = 0;
    for (const d of D.donations || []) if (!d.uid && d.email === email) { d.uid = uid; got += d.amount; }
    if (got) { credit(uid, got); store.save(); }
  }
  /** how many server boosts someone has: 1 / 2 / 3 with the tiers, plus bought ones still running */
  const boostSlots = (uid) => [0, 1, 2, 3][tierOf(uid)] + (D.users[uid]?.boostPacks || []).filter((p) => p.until > Date.now()).length;
  const mayPay = (uid) => stripe.enabled && (!stripe.testMode || safety.isStaff(uid));
  /** a month of a tier as a gift code, paid some other way (Dalga); `channel`: put in that chat too */
  function paidGift(uid, tier, channel, pay) {
    if (channel) chat.check(uid, channel);
    pay();
    const code = makeGift(uid, tier, true, channel);
    return { code, link: giftLink(code) };
  }
  /** banned for good: the tier ends now, a paid one at Stripe too (nothing more is charged, nothing is paid back) */
  async function revoke(uid) {
    const u = D.users[uid];
    if (!u?.sub) return;
    safety.log(null, 'sub_revoked_ban', 'user', uid, '', TIERS[u.sub.tier]?.name || '');
    if (u.sub.stripe && stripe.subOf(uid) && stripe.enabled) { try { await stripe.end(uid); } catch (e) { console.error('[stripe] ending a banned account', e.message); } }
    delete u.sub;
    delete u.giftCredit;
    store.save();
    changed(uid);
  }
  return { setPlay, EFFECTS, effectOk, onEffectRule: (fn) => { effectRule = fn; }, revoke, paidGift, makeItem, onGiftItem: (fn) => { giveItem = fn; }, onDalga: (fn) => { dalgaPaid = fn; }, dalgaCheckout: (uid, n, gift, total) => stripe.dalgaCheckout(uid, n, gift, total), mayPay, TIERS, YEAR_MONTHS, yearPrice, tierOf, realTier, perks, mine, nameStyle, effect, useFreeze, grant, attach, boostSlots, BOOST_PRICE, claimDonations, webhook: stripe.webhook };
};
