// Payments for the supporter tiers, through Stripe (https://stripe.com). Off unless accord.config.json has
//   "stripe": { "secretKey": "sk_…", "webhookSecret": "whsec_…", "baseUrl": "https://untidl.com" }
// (use the sk_test_… key first: test mode takes Stripe's test cards and moves no money).
//
// ReTidl never sees a card. Buying opens Stripe's own checkout page; Stripe then tells us what happened by calling
// POST /api/stripe/webhook, and only that (checked with the webhook secret) gives or ends a tier.
//   subscription   a tier, monthly, in Turkish lira. Switching tiers and cancelling are done on the subscription
//                  at Stripe; what comes back through the webhook is what we show.
//   gift           a one-off payment for one month of a tier for someone else.
//   donate         a one-off payment of any amount to support ReTidl (the Donate button under Tutorials).
//   boostpack      server boosts bought on their own: each counts for 30 days (server/boosts.js).
//   dalga          Dalga, ReTidl's own currency (server/dalga.js): 10 TL each.
// Besides Stripe's page, Dalga and a first subscription can be paid in the app (public/js/pay.js, Stripe's own card boxes):
// intent / subscribe make the payment here, the app confirms it with Stripe, and settle checks with Stripe that it was paid.
// What we keep: users[id].stripe = { customer, subscription } (Stripe's ids, nothing else) and the tier itself.
// Stripe's API is plain HTTPS with form fields, so there is no SDK to install.
const { SITE_URL, SITE_HOST } = require('./site'); // (the configured domain: server/site.js)
const crypto = require('crypto');

const LOCK = require('./lockdown');
/** sales paused (server/lockdown.js noSales): no new payment of any kind */
const paused = () => { if (LOCK.noSales) { const e = new Error('Purchases are paused for now.'); e.expose = true; throw e; } };

module.exports = function stripe({ config = {}, D, store, TIERS, YEAR_MONTHS = 10, onSubscription, onGift, onDonate, onBoostPack, onDalga }) {
  const KEY = process.env.STRIPE_SECRET_KEY || config.secretKey || '';
  const HOOK = process.env.STRIPE_WEBHOOK_SECRET || config.webhookSecret || '';
  const BASE = (config.baseUrl || SITE_URL).replace(/\/+$/, '');
  const enabled = /^(sk|rk)_(test|live)_/.test(KEY); // (the "PASTE_…_HERE" placeholders of a fresh config count as off)
  const testMode = KEY.startsWith('sk_test_');
  // what kind of product this is, for tax. Needed when Stripe's "Managed Payments" is on (Stripe is then the seller
  // and works out VAT/tax itself; it refuses products without a code). txcd_10103001 = software as a service, personal use.
  const TAX_CODE = config.taxCode || 'txcd_10103001';

  // Stripe's ids (customer, subscription) only exist in the mode they were made in: one made with a test key is
  // unknown to a live key. So each is remembered with its mode, and ids from the other mode are left alone.
  const mode = testMode ? 'test' : 'live';
  const ours = (u) => (u?.stripe && (u.stripe.mode || 'test') === mode ? u.stripe : null);
  /** the running subscription of this person at Stripe, in the mode we are in now (or null) */
  const subOf = (uid) => ours(D.users[uid])?.subscription || null;
  /** "that subscription is not there" (ended, or from the other mode): nothing left to change at Stripe */
  const gone = (e) => /no such subscription|No such customer/i.test(e?.message || '');

  /** { a: { b: 1 }, c: [2] } → a[b]=1&c[0]=2, the way Stripe wants it */
  const form = (obj, prefix = '', out = new URLSearchParams()) => {
    for (const [k, v] of Object.entries(obj)) {
      if (v === undefined || v === null) continue;
      const key = prefix ? `${prefix}[${k}]` : k;
      if (typeof v === 'object') form(v, key, out); else out.append(key, String(v));
    }
    return out;
  };
  async function api(method, path, params) {
    const r = await fetch('https://api.stripe.com/v1' + path + (method === 'GET' && params ? '?' + form(params) : ''), {
      method,
      headers: { Authorization: 'Bearer ' + KEY, ...(method === 'GET' ? {} : { 'Content-Type': 'application/x-www-form-urlencoded' }) },
      body: method === 'GET' ? undefined : form(params || {}),
      signal: AbortSignal.timeout(20000),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error?.message || `Stripe answered ${r.status}`); e.stripe = true; throw e; }
    return j;
  }

  // the monthly price of each tier at Stripe: found by its lookup key, made once if it is not there yet
  const priceIds = {};
  const TRIAL_DAYS = 7;
  // (yearly: YEAR_MONTHS months' price, once a year. A new price makes a new lookup key, so people who already pay keep
  // their old price until they change plan)
  const amountOf = (tier, yearly) => TIERS[tier].price * (yearly ? YEAR_MONTHS : 1);
  const lookup = (tier, yearly) => `untidl_${TIERS[tier].key}_${yearly ? 'yearly' : 'monthly'}_${amountOf(tier, yearly)}try`;
  async function priceOf(tier, yearly = false) {
    const k = tier + (yearly ? 'y' : 'm');
    if (priceIds[k]) return priceIds[k];
    const found = await api('GET', '/prices', { lookup_keys: [lookup(tier, yearly)], active: true, limit: 1 });
    const p = found.data?.[0] || await api('POST', '/prices', {
      currency: 'try', unit_amount: amountOf(tier, yearly) * 100, recurring: { interval: yearly ? 'year' : 'month' }, lookup_key: lookup(tier, yearly),
      product_data: { name: `ReTidl ${TIERS[tier].name}${yearly ? ' (yıllık)' : ''}`, tax_code: TAX_CODE },
    });
    return (priceIds[k] = p.id);
  }
  const tierOfPrice = (sub) => {
    const key = sub.items?.data?.[0]?.price?.lookup_key || '';
    const i = TIERS.findIndex((t, n) => n && key.startsWith(`untidl_${t.key}_`));
    return i > 0 ? i : Math.round(Number(sub.metadata?.tier)) || 0;
  };

  /** a page at Stripe to start a subscription; gives its address */
  // trial: TRIAL_DAYS free first (Tide Pro, once per account), the card taken at the start, then it renews by itself
  async function checkout(uid, tier, yearly = false, { trial = false } = {}) {
    paused();
    const u = D.users[uid];
    const s = await api('POST', '/checkout/sessions', {
      mode: 'subscription', client_reference_id: uid,
      line_items: [{ price: await priceOf(tier, yearly), quantity: 1 }],
      ...(ours(u)?.customer ? { customer: ours(u).customer } : {}),
      metadata: { kind: 'sub', uid, tier, ...(trial ? { trial: '1' } : {}) },
      ...(trial ? { payment_method_collection: 'always' } : {}),
      subscription_data: { metadata: { uid, tier, ...(trial ? { trial: '1' } : {}) }, ...(trial ? { trial_period_days: TRIAL_DAYS, trial_settings: { end_behavior: { missing_payment_method: 'cancel' } } } : {}) },
      success_url: `${BASE}/app?sub=ok`, cancel_url: `${BASE}/app?sub=back`,
    });
    return s.url;
  }
  /** a page at Stripe to pay once for a gift; `meta` says what kind (for one person, or put in a chat for whoever takes it) */
  async function giftCheckout(uid, tier, meta) {
    paused();
    const s = await api('POST', '/checkout/sessions', {
      mode: 'payment', client_reference_id: uid,
      line_items: [{ quantity: 1, price_data: { currency: 'try', unit_amount: TIERS[tier].price * 100, product_data: { name: `ReTidl ${TIERS[tier].name} — hediye (1 ay)`, tax_code: TAX_CODE } } }],
      metadata: { ...meta, from: uid, tier },
      success_url: `${BASE}/app?sub=gift`, cancel_url: `${BASE}/app?sub=back`,
    });
    return s.url;
  }
  /** a page at Stripe to buy `count` server boosts for 30 days, at `price` lira each */
  async function boostCheckout(uid, count, price, { gift = false, channel = '' } = {}) {
    paused();
    const s = await api('POST', '/checkout/sessions', {
      mode: 'payment', client_reference_id: uid,
      line_items: [{ quantity: count, price_data: { currency: 'try', unit_amount: price * 100, product_data: { name: 'ReTidl sunucu boostu (30 gün)', tax_code: TAX_CODE } } }],
      metadata: { kind: gift ? 'boostgift' : 'boostpack', uid, count, ...(channel ? { channel } : {}) },
      success_url: `${BASE}/app?boost=ok`, cancel_url: `${BASE}/app?boost=back`,
    });
    return s.url;
  }
  /** a page at Stripe to give ReTidl `amount` lira, once */
  async function donateCheckout(uid, amount) {
    paused();
    const s = await api('POST', '/checkout/sessions', {
      mode: 'payment', client_reference_id: uid,
      line_items: [{ quantity: 1, price_data: { currency: 'try', unit_amount: amount * 100, product_data: { name: "ReTidl'a destek (tek seferlik)", tax_code: TAX_CODE } } }],
      metadata: { kind: 'donate', uid, amount },
      success_url: `${BASE}/app?donate=ok`, cancel_url: `${BASE}/app?donate=back`,
    });
    return s.url;
  }
  /** a page at Stripe to buy `count` Dalga */
  async function dalgaCheckout(uid, count, gift = false, total = count) {
    paused();
    const s = await api('POST', '/checkout/sessions', {
      mode: 'payment', client_reference_id: uid,
      line_items: [{ quantity: 1, price_data: { currency: 'try', unit_amount: count * 1000, product_data: { name: `${total} Dalga`, tax_code: TAX_CODE } } }],
      metadata: { kind: 'dalga', uid, count, ...(gift ? { gift: '1' } : {}) },
      success_url: `${BASE}/app?dalga=${gift ? 'gift' : 'ok'}`, cancel_url: `${BASE}/app?dalga=back`,
    });
    return s.url;
  }
  /** the country of the Stripe account: Apple Pay asks for it, and it isn't where the buyers are */
  let accountCountry = null;
  async function country() {
    accountCountry ||= (await api('GET', '/account')).country;
    return accountCountry;
  }
  /** a payment for `count` Dalga, to be confirmed in the app */
  async function intent(uid, count, gift = false) {
    paused();
    const p = await api('POST', '/payment_intents', {
      amount: count * 1000, currency: 'try', description: `${count} Dalga`, payment_method_types: ['card'],
      metadata: { kind: 'dalga', uid, count, ...(gift ? { gift: '1' } : {}) },
    });
    return { id: p.id, secret: p.client_secret };
  }
  /** a subscription waiting for its first payment, to be confirmed in the app */
  async function subscribe(uid, tier, yearly = false) {
    paused();
    const u = D.users[uid];
    const customer = ours(u)?.customer || (await api('POST', '/customers', { email: u.email || undefined, metadata: { uid } })).id;
    u.stripe = { ...(ours(u) || {}), mode, customer };
    store.save();
    const body = { customer, items: [{ price: await priceOf(tier, yearly) }], payment_behavior: 'default_incomplete', payment_settings: { save_default_payment_method: 'on_subscription', payment_method_types: ['card'] }, metadata: { uid, tier } };
    // (where the secret is depends on the API version of the account)
    let s;
    try { s = await api('POST', '/subscriptions', { ...body, expand: ['latest_invoice.confirmation_secret'] }); } catch { s = await api('POST', '/subscriptions', { ...body, expand: ['latest_invoice.payment_intent'] }); }
    const secret = s.latest_invoice?.confirmation_secret?.client_secret || s.latest_invoice?.payment_intent?.client_secret;
    if (!secret) throw new Error('No payment to confirm.');
    return { id: s.id, secret };
  }
  /** was this paid? For Dalga: what to give; for a subscription: it is brought up to date */
  async function settle(uid, what, id) {
    if (what === 'dalga') {
      const p = await api('GET', '/payment_intents/' + id);
      if (p.status !== 'succeeded' || p.metadata?.uid !== uid || p.metadata?.kind !== 'dalga') return null;
      return { session: p.id, uid, count: Number(p.metadata.count), gift: p.metadata.gift === '1' };
    }
    const s = await api('GET', '/subscriptions/' + id);
    if (s.metadata?.uid !== uid || s.status !== 'active') return null;
    sync(s);
    return { session: s.id, uid };
  }
  /** move a running subscription to another tier (Stripe works out the difference in price) */
  async function switchTier(uid, tier, yearly = false) {
    paused();
    const id = subOf(uid);
    const cur = await api('GET', '/subscriptions/' + id);
    const sub = await api('POST', '/subscriptions/' + id, {
      items: [{ id: cur.items.data[0].id, price: await priceOf(tier, yearly) }],
      proration_behavior: 'create_prorations', cancel_at_period_end: false, metadata: { uid, tier },
    });
    sync(sub);
  }
  /** end a subscription right now (staff took the tier away) */
  async function end(uid) {
    const id = subOf(uid);
    if (id) await api('DELETE', '/subscriptions/' + id).catch((e) => { if (!gone(e)) throw e; }); // (already gone at Stripe: fine)
  }
  /** stop it at the end of the paid month (or undo that) */
  /** the person's live subscription, looked up at Stripe (also when the webhook never came: found by the uid in its
   *  metadata) and put onto the account; null if there's none */
  async function refresh(uid) {
    const LIVE = ['active', 'trialing', 'past_due'];
    let sub = null;
    const id = subOf(uid);
    if (id) { try { sub = await api('GET', '/subscriptions/' + id); } catch (e) { if (!gone(e)) throw e; } }
    if (!sub || !LIVE.includes(sub.status)) {
      const r = await api('GET', '/subscriptions/search', { query: `metadata['uid']:'${String(uid).replace(/'/g, '')}'`, limit: 10 });
      sub = (r.data || []).filter((x) => LIVE.includes(x.status) && x.metadata?.uid === uid).sort((a, b) => b.created - a.created)[0] || null;
    }
    if (sub) sync(sub);
    return sub;
  }
  /** the card the subscription is paid with: { brand, last4, exp } (or null) */
  async function card(uid) {
    const id = subOf(uid);
    if (!id) return null;
    const s = await api('GET', '/subscriptions/' + id, { expand: ['default_payment_method'] });
    let c = s.default_payment_method?.card;
    if (!c && s.customer) { const cu = await api('GET', '/customers/' + s.customer, { expand: ['invoice_settings.default_payment_method'] }); c = cu.invoice_settings?.default_payment_method?.card; }
    return c ? { brand: c.brand, last4: c.last4, exp: `${String(c.exp_month).padStart(2, '0')}/${String(c.exp_year).slice(-2)}` } : null;
  }
  /** Stripe's own page to change the card (the Customer Portal, straight to "update payment method"): its link */
  async function cardPortal(uid, returnUrl) {
    const customer = ours(D.users[uid])?.customer;
    const id = subOf(uid);
    if (!customer || !id) throw new Error('No subscription at Stripe.');
    const p = await api('POST', '/billing_portal/sessions', { customer, return_url: returnUrl, flow_data: { type: 'payment_method_update' } });
    return p.url;
  }
  async function cancel(uid, resume) {
    const sub = await api('POST', '/subscriptions/' + subOf(uid), { cancel_at_period_end: !resume });
    sync(sub);
  }

  /** what Stripe says about a subscription becomes the person's tier */
  function sync(sub) {
    if (['incomplete', 'incomplete_expired'].includes(sub.status)) return; // (started in the app, not paid: nothing changes)
    const uid = sub.metadata?.uid;
    const u = uid && D.users[uid];
    if (!u) return;
    const tier = tierOfPrice(sub);
    const end = (sub.current_period_end || sub.items?.data?.[0]?.current_period_end || 0) * 1000;
    const live = ['active', 'trialing', 'past_due'].includes(sub.status) && tier && end;
    if (sub.status === 'trialing' || sub.trial_end) { u.trialUsed ||= Date.now(); }
    u.stripe = { mode, customer: sub.customer, ...(live ? { subscription: sub.id } : {}) };
    const yearly = sub.items?.data?.[0]?.price?.recurring?.interval === 'year';
    onSubscription(uid, live ? { tier, until: end + 86400e3, renews: !sub.cancel_at_period_end, yearly, ...(sub.status === 'trialing' && sub.trial_end ? { trialEnds: sub.trial_end * 1000 } : {}) } : null); // (a day's grace for the renewal to arrive)
    store.save();
  }

  // every event is handled once, whatever Stripe sends twice
  function seen(id) {
    D.stripeEvents ||= {};
    if (D.stripeEvents[id]) return true;
    D.stripeEvents[id] = Date.now();
    const ids = Object.keys(D.stripeEvents);
    if (ids.length > 2000) for (const k of ids.sort((a, b) => D.stripeEvents[a] - D.stripeEvents[b]).slice(0, 500)) delete D.stripeEvents[k];
    return false;
  }
  /** is this really from Stripe? (their signature over the exact bytes they sent, not older than 5 minutes) */
  function verified(raw, header) {
    const parts = Object.fromEntries(String(header || '').split(',').map((x) => x.split('=').map((y) => y.trim())).filter((x) => x.length === 2).map(([k, v]) => [k, v]));
    const sigs = String(header || '').split(',').map((x) => x.trim()).filter((x) => x.startsWith('v1=')).map((x) => x.slice(3));
    if (!HOOK || !parts.t || !sigs.length || Math.abs(Date.now() / 1000 - Number(parts.t)) > 300) return false;
    const want = crypto.createHmac('sha256', HOOK).update(`${parts.t}.`).update(raw).digest();
    return sigs.some((s) => { const got = Buffer.from(s, 'hex'); return got.length === want.length && crypto.timingSafeEqual(got, want); });
  }
  async function webhook(req, res) {
    if (!enabled) return res.status(503).end();
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
    if (!verified(raw, req.headers['stripe-signature'])) return res.status(400).json({ error: 'bad signature' });
    let ev;
    try { ev = JSON.parse(raw.toString('utf8')); } catch { return res.status(400).end(); }
    if (seen(ev.id)) return res.json({ received: true });
    try {
      const o = ev.data?.object || {};
      if (ev.type === 'checkout.session.completed') {
        if (o.mode === 'subscription' && o.subscription) sync(await api('GET', '/subscriptions/' + o.subscription));
        if (o.mode === 'payment' && ['gift', 'chatgift', 'giftcode'].includes(o.metadata?.kind) && o.payment_status === 'paid') onGift({ ...o.metadata, tier: Math.round(Number(o.metadata.tier)) || 1 });
        // a donation: from the Donate button (it says whose), or any other one-off payment without a kind (a payment
        // link made at Stripe): those are matched to an account by the payer's email
        const email = String(o.customer_details?.email || o.customer_email || '').trim().toLowerCase();
        if (o.mode === 'payment' && o.payment_status === 'paid' && (o.metadata?.kind === 'donate' || !o.metadata?.kind)) onDonate?.({ uid: o.metadata?.uid || null, amount: Math.round((o.amount_total || 0) / 100), email });
        if (o.mode === 'payment' && ['boostpack', 'boostgift'].includes(o.metadata?.kind) && o.payment_status === 'paid') onBoostPack?.({ uid: o.metadata.uid, count: Math.max(1, Math.min(10, Math.round(Number(o.metadata.count)) || 1)), gift: o.metadata.kind === 'boostgift', channel: o.metadata.channel || '' });
        if (o.mode === 'payment' && o.metadata?.kind === 'dalga' && o.payment_status === 'paid') onDalga?.({ session: o.id, uid: o.metadata.uid, gift: o.metadata.gift === '1', count: Math.max(1, Math.min(1000, Math.round(Number(o.metadata.count)) || 0)) });
      } else if (ev.type.startsWith('customer.subscription.')) sync(o);
      store.save();
      res.json({ received: true });
    } catch (e) {
      delete D.stripeEvents[ev.id]; // not done: Stripe sends it again
      console.error('[stripe] webhook', ev.type, e.message);
      res.status(500).end();
    }
  }

  return { refresh, card, cardPortal, TRIAL_DAYS, enabled, testMode, checkout, giftCheckout, donateCheckout, boostCheckout, dalgaCheckout, intent, subscribe, settle, country, switchTier, cancel, end, webhook, subOf, gone };
};
