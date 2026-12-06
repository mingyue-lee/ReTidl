// Dalga ("wave"): ReTidl's own currency. 1 Dalga costs 10 TL. It is bought with Stripe and spent inside ReTidl: on a
// month of a tier, on frames, as a gift to a friend, or as a tip with a comment on someone's clip. It can never be cashed
// out. It is open to everyone (allowed: D.settings.dalgaOpen = false closes it to all but the founder). A tip goes to whoever declared they are 13 or over, and ReTidl keeps 20% of it (CUT); a gift to a friend is whole.
//   users[id].dalga      the balance in tenths of a Dalga (so 1 unit = 1 TL, and 80% of 1 Dalga is exact)
//   users[id].dalgaLog   the newest 100 changes [{ at, n, why, with }]
//   users[id].slots      room bought for two months: { stickers: [until, …], sounds: [until, …] }
//   users[id].frames     frames bought ('neon', 'x:<id>')       users[id].noTips   they turned tips off
//   D.dalgaPaid          Stripe sessions already counted (Stripe can send the same one twice)
//   D.dalgaCodes         codes the founder makes: { CODE: { kind: 'dalga', n } or { kind: 'frame', key }, at, usedBy, usedAt }
const { SITE_URL, SITE_HOST } = require('./site'); // (the configured domain: server/site.js)
const crypto = require('crypto');

const UNIT = 10;
const CUT = 0.2;
const PACKS = [4, 25, 50, 100]; // (Dalga)
const PACK_BONUS = { 25: 2, 50: 7, 100: 15 }; // (extra Dalga, free, with what is paid for; only for money, never when a code is made from Dalga you have)
const TIER_OFF = 1;            // a tier paid with Dalga is this much cheaper (Dalga)
const SEND_DAY_MAX = 1000;          // what one person can give away in a day (Dalga)
const SINGLE_MAX = 500;
// lives (pay with why 'live_*'): the biggest gift (Universe) is 1000, and gifts have their own daily limit, so one big
// gift doesn't use up a day's sending
const LIVE_SINGLE_MAX = 1000;
const LIVE_DAY_MAX = 5000;
const SLOT_DAYS = 60;               // one more sticker or sound, for 1 Dalga

module.exports = function dalga({ D, store, fail, str, safety, subs, rels, dmNote, changed, frameLook, LINK_BASE = SITE_URL }) {
  D.dalgaPaid ||= {};
  D.dalgaCodes ||= {};
  const allowed = (uid) => D.settings.dalgaOpen !== false || safety.isFounder(uid);
  const balance = (uid) => D.users[uid]?.dalga || 0;
  const note = (u, n, why, other) => {
    (u.dalgaLog ||= []).push({ at: Date.now(), n, why, ...(other ? { with: other } : {}) });
    if (u.dalgaLog.length > 100) u.dalgaLog.splice(0, u.dalgaLog.length - 100);
  };
  function gain(uid, n, why, other) {
    const u = D.users[uid];
    u.dalga = balance(uid) + n;
    note(u, n, why, other);
    store.save();
    changed(uid);
  }
  // (Dalga earned from clips, users[id].dalgaEarned, can't be sent to anyone or turned into a tier: farming it with
  // fake accounts must not pay. It is spent first on everything else)
  const LOCKED = ['send', 'gift', 'sub'];
  // ReTidl (server/lockdown.js freeForever): what you get for yourself from ReTidl is free; only Dalga you give to
  // someone else (a tip, a gift, a commission) still moves
  const FREE = ['shop', 'shop_gift', 'frame', 'boost', 'slot', 'sub'];
  function spend(uid, n, why, other) {
    if (require('./lockdown').freeForever && FREE.includes(why)) return;
    const u = D.users[uid], earned = Math.min(u.dalgaEarned || 0, balance(uid));
    if (balance(uid) < n) fail('You do not have enough Dalga.');
    if (LOCKED.includes(why) && balance(uid) - earned < n) fail('Dalga earned from clips can be spent in the Store and on tips, not sent or used for a tier.');
    gain(uid, -n, why, other);
    u.dalgaEarned = LOCKED.includes(why) ? earned : Math.max(0, earned - n);
    if (!u.dalgaEarned) delete u.dalgaEarned;
  }
  function earn(uid, n, why) {
    gain(uid, n, why);
    D.users[uid].dalgaEarned = (D.users[uid].dalgaEarned || 0) + n;
  }
  const amount = (v, max = SINGLE_MAX) => {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 1 || n > max || Math.round(n) !== n) fail('Choose an amount.');
    return n;
  };
  const given = new Map(); // uid -> { day, n }: Dalga given away today (live gifts: 'live:' + uid)
  function countGiven(uid, n, live = false) {
    const day = Math.floor(Date.now() / 86400e3), key = live ? 'live:' + uid : uid;
    const x = given.get(key)?.day === day ? given.get(key) : { day, n: 0 };
    if (x.n + n > (live ? LIVE_DAY_MAX : SEND_DAY_MAX)) fail('You have given a lot of Dalga today. Try again tomorrow.');
    given.set(key, { day, n: x.n + n });
  }

  /** how many more stickers or sounds someone has bought room for, right now */
  const extra = (uid, kind) => (D.users[uid]?.slots?.[kind] || []).filter((t) => t > Date.now()).length;

  /** Stripe was paid: only this gives Dalga for money */
  subs.onDalga(({ session, uid, count, gift }) => {
    if (!session || !D.users[uid]) return null;
    const seen = D.dalgaPaid[session];
    if (seen) return typeof seen === 'string' ? { code: seen, link: `${LINK_BASE}/gift/${seen}` } : null;
    const total = count + (PACK_BONUS[count] || 0);
    // (bought as a gift code: for whoever uses it first; it is in their gift codes too)
    if (gift) {
      const made = subs.makeItem(uid, { dalga: total });
      D.dalgaPaid[session] = made.code;
      store.save();
      safety.log(uid, 'dalga_buy', 'user', uid, '', `${count} + ${total - count} Dalga, gift code`);
      return made;
    }
    D.dalgaPaid[session] = Date.now();
    gain(uid, total * UNIT, 'buy');
    safety.log(uid, 'dalga_buy', 'user', uid, '', `${count} + ${total - count} Dalga`);
  });

  let shopItem = null; // (server/shop.js)
  /** a gift code for Dalga, a frame or something from the Store was accepted */
  subs.onGiftItem((uid, g) => {
    const u = D.users[uid];
    if (g.shop) return shopItem(uid, g);
    if (g.frame) {
      if (u.frames?.includes(g.frame)) fail('You already have this frame.');
      (u.frames ||= []).push(g.frame);
      return { frame: g.frame, frameName: g.frameName };
    }
    gain(uid, g.dalga * UNIT, 'code');
    return { dalga: g.dalga };
  });

  // (on for everyone unless they turn it off; 13+ for gifts on lives. Not for the 10-12 accounts)
  const mayReceive = (uid) => !!D.users[uid] && !D.users[uid].noTips && D.users[uid].ageGroup !== '10-12';
  /** a tip with a comment: taken from `from`, and 80% reaches `to`. Called just before the comment is saved */
  function tip(from, to, n, clipId) {
    if (!allowed(from)) fail('Dalga is not open yet.');
    n = amount(n);
    if (from === to) fail("You can't tip yourself.");
    if (!mayReceive(to)) fail('This creator does not take tips.');
    countGiven(from, n);
    const units = n * UNIT;
    spend(from, units, 'tip', to);
    gain(to, Math.round(units * (1 - CUT)), 'tip_in', from);
    safety.log(from, 'dalga_tip', 'user', to, '', `${n} Dalga, clip ${clipId}`);
    return units;
  }

  /** a payment on a live (a gift, a song): taken from `from`; 80% reaches `to` when they take gifts (to = null: all
   * of it stays with ReTidl). Returns the units taken */
  function pay(from, to, n, why, what = '', cut = CUT) {
    if (!allowed(from)) fail('Dalga is not open yet.');
    const live = String(why).startsWith('live_');
    n = amount(n, live ? LIVE_SINGLE_MAX : SINGLE_MAX);
    if (from === to) fail("You can't send gifts to yourself.");
    countGiven(from, n, live);
    const units = n * UNIT;
    spend(from, units, why, to || undefined);
    if (to && mayReceive(to)) gain(to, Math.round(units * (1 - cut)), why + '_in', from);
    safety.log(from, 'dalga_' + why, 'user', to || from, '', `${n} Dalga${what ? ', ' + what : ''}`);
    return units;
  }

  function attach(socket, onAny, uid) {
    const on = (ev, fn) => onAny(ev, (d) => { if (!allowed(uid)) fail('Dalga is not open yet.'); return fn(d); });
    const founder = (ev, fn) => onAny(ev, (d) => { if (!safety.isFounder(uid)) fail("You don't have permission to do that."); return fn(d); });
    on('dalga:info', () => ({
      slots: { stickers: extra(uid, 'stickers'), sounds: extra(uid, 'sounds') }, founder: safety.isFounder(uid), balance: balance(uid), packs: PACKS, bonus: PACK_BONUS, adult: mayReceive(uid), canBuy: subs.mayPay(uid),
      prices: subs.TIERS.slice(1).map((x) => x.price / UNIT - TIER_OFF),
      log: (D.users[uid].dalgaLog || []).slice(-50).reverse().map((l) => ({ ...l, who: l.with && D.users[l.with] ? (D.users[l.with].displayName || D.users[l.with].username) : null })),
    }));
    on('dalga:buy', async (d) => {
      const count = Number(d.count);
      if (!PACKS.includes(count)) fail('Choose an amount.');
      if (!subs.mayPay(uid)) fail('Dalga is not on sale yet.');
      try { return { url: await subs.dalgaCheckout(uid, count, !!d.gift, count + (PACK_BONUS[count] || 0)) }; } catch (e) { console.error('[stripe] dalga', e.message); fail('The payment page could not be opened. Try again in a moment.'); }
    });
    // a gift to a friend: all of it arrives
    on('dalga:send', (d) => {
      safety.checkNotMuted(uid);
      const to = str(d.userId, 40);
      if (!D.users[to] || D.users[to].deleted || rels(uid)[to] !== 'friend') fail('You can only send Dalga to your friends.');
      const n = amount(d.count);
      countGiven(uid, n);
      spend(uid, n * UNIT, 'send', to);
      gain(to, n * UNIT, 'send_in', uid);
      dmNote(uid, to, { type: 'dalga_gift', content: String(n) });
      safety.log(uid, 'dalga_send', 'user', to, '', `${n} Dalga`);
      return { balance: balance(uid) };
    });
    on('dalga:sub', (d) => {
      const tier = Math.round(Number(d.tier));
      const x = subs.TIERS[tier];
      if (!x || tier < 1) fail('Choose a tier.');
      // (a year: YEAR_MONTHS months' price for 365 days; neither renews by itself)
      const yearly = !!d.yearly;
      spend(uid, x.price * (yearly ? subs.YEAR_MONTHS : 1) - TIER_OFF * UNIT, 'sub'); // (a tier's price in TL is its price in units)
      subs.grant(uid, tier, yearly ? 365 : 30, uid, { kind: 'dalga' });
      safety.log(uid, 'dalga_sub', 'user', uid, '', x.name + (yearly ? ' · 1 year' : ''));
      return { balance: balance(uid) };
    });
    // a gift code paid with Dalga you already have
    on('dalga:giftcode', (d) => {
      const n = amount(d.count);
      countGiven(uid, n);
      spend(uid, n * UNIT, 'gift');
      safety.log(uid, 'dalga_giftcode', 'user', uid, '', `${n} Dalga`);
      return subs.makeItem(uid, { dalga: n });
    });
    on('dalga:slot', (d) => {
      const kind = d.kind === 'sounds' ? 'sounds' : d.kind === 'stickers' ? 'stickers' : null;
      if (!kind) fail('Choose an amount.');
      if (extra(uid, kind) >= 100) fail('You have bought a lot of room already.');
      spend(uid, UNIT, 'slot');
      const u = D.users[uid];
      u.slots ||= {};
      u.slots[kind] = [...(u.slots[kind] || []).filter((t) => t > Date.now()), Date.now() + SLOT_DAYS * 86400e3];
      store.save();
      return { balance: balance(uid), slots: { stickers: extra(uid, 'stickers'), sounds: extra(uid, 'sounds') } };
    });
    // a month of a tier as a gift code, the same price as for yourself
    on('dalga:gift', (d) => {
      const tier = Math.round(Number(d.tier));
      const x = subs.TIERS[tier];
      if (!x || tier < 1) fail('Choose a tier.');
      const g = subs.paidGift(uid, tier, d.channelId ? String(d.channelId) : '', () => spend(uid, x.price - TIER_OFF * UNIT, 'gift'));
      safety.log(uid, 'dalga_gift', 'user', uid, '', x.name);
      return g;
    });
    on('dalga:adult', (d) => {
      const u = D.users[uid];
      if (d.on) delete u.noTips; else u.noTips = true;
      store.save();
      return { adult: mayReceive(uid) };
    });
    // a code: Dalga or a frame for whoever uses it first
    on('dalga:redeem', (d) => {
      const code = str(d.code, 40).toUpperCase().replace(/\s/g, '');
      const c = D.dalgaCodes[code];
      if (!c) fail('That code is not valid.');
      if (c.usedBy) fail('That code has already been used.');
      const u = D.users[uid];
      if (c.kind === 'frame' && u.frames?.includes(c.key)) fail('You already have this frame.');
      Object.assign(c, { usedBy: uid, usedAt: Date.now() });
      if (c.kind === 'dalga') gain(uid, c.n * UNIT, 'code');
      else { (u.frames ||= []).push(c.key); store.save(); changed(uid); }
      safety.log(uid, 'dalga_code', 'user', uid, '', c.kind === 'dalga' ? `${c.n} Dalga` : c.key);
      return { kind: c.kind, n: c.n, key: c.key, balance: balance(uid) };
    });
    // gift links for Dalga or a frame (gift codes, as for a tier: subs.js makeItem), the newest first
    founder('dalga:codes', () => ({
      codes: Object.values(D.giftCodes || {}).filter((g) => g.dalga || g.frame || g.shop).sort((a, b) => b.at - a.at).slice(0, 100)
        .map((g) => ({ code: g.code, link: `${LINK_BASE}/gift/${g.code}`, kind: g.frame || g.shop ? 'frame' : 'dalga', n: g.dalga, name: g.frameName || g.shopName, used: !!g.claimedBy, by: g.claimedBy ? D.users[g.claimedBy]?.username : null })),
    }));
    founder('dalga:code', (d) => {
      const count = Math.max(1, Math.min(20, Math.round(Number(d.count)) || 1));
      const what = d.kind === 'frame' ? frameLook(str(d.key, 60)) : { dalga: Math.round(Number(d.n)) };
      if (!what || (!what.frame && !(what.dalga >= 1 && what.dalga <= 100000))) fail('Choose an amount.');
      const made = Array.from({ length: count }, () => subs.makeItem(uid, what));
      safety.log(uid, 'dalga_code_make', 'user', uid, '', `${count} x ${what.frame || `${what.dalga} Dalga`}`);
      return { made };
    });
    onAny('admin:dalga', (d) => {
      if (!safety.isFounder(uid)) fail("You don't have permission to do that.");
      const to = str(d.userId, 40);
      const n = Math.round(Number(d.count));
      if (!D.users[to] || !n || Math.abs(n) > 100000) fail('Choose an amount.');
      gain(to, Math.max(-balance(to), n * UNIT), 'staff');
      safety.log(uid, 'dalga_grant', 'user', to, str(d.reason, 200), `${n} Dalga`);
      return { balance: balance(to) };
    });
  }

  /** Dalga earned (invites): `n` whole Dalga */
  const give = (uid, n, why) => gain(uid, n * UNIT, why);
  /** units back (a boost that didn't reach everyone): `earnedUnits` of them were Dalga earned from clips and stay that */
  function refund(uid, units, why, earnedUnits = 0) {
    if (!D.users[uid] || units <= 0) return;
    gain(uid, units, why);
    if (earnedUnits > 0) D.users[uid].dalgaEarned = (D.users[uid].dalgaEarned || 0) + Math.min(units, earnedUnits);
  }
  /** a pack paid for in a store (Google Play): its Dalga and bonus; returns how many */
  function bought(uid, count, why) {
    const total = count + (PACK_BONUS[count] || 0);
    gain(uid, total * UNIT, why);
    return total;
  }
  /** taken back (a refund): at most what is left; returns the units taken */
  function take(uid, units, why) {
    const n = Math.min(units, balance(uid));
    if (n > 0) gain(uid, -n, why);
    return n;
  }
  return { CUT, pay, PACKS, bought, take, refund, onShopItem: (fn) => { shopItem = fn; }, attach, tip, spend, earn, balance, give, extra, mayReceive, allowed, UNIT };
};
