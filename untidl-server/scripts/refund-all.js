// Refund every Stripe payment, end every subscription now, and keep a full record. Run ON THE SERVER (the Stripe key is
// read from accord.config.json there):
//   node scripts/refund-all.js         → shows every payment and what would happen (changes nothing)
//   node scripts/refund-all.js --record → refunds NOTHING (they were refunded by hand): only writes the records below
//                                        and the take-back file, with each payment's refund as Stripe has it now
//   node scripts/refund-all.js --go    → refunds every payment that isn't refunded yet, ends every running
//                                        subscription at once, and writes the records into data/refunds/:
//        <time>-payments.csv    every payment (id, date, amount, who, what was bought) and its refund
//        <time>-refunds.json    what Stripe answered for each refund and each ended subscription
//        <time>-summary.txt     the summary, with times, in plain words (for the accountant)
//        <time>-takeback.json   what was bought, per account: the server takes it back at its next start
//                               (server/refundapply.js: ended tiers, bought Dalga, boosts, unused gift codes)
// Google Play purchases are not at Stripe: they are refunded in the Play Console (Order management).
const fs = require('fs');
const path = require('path');

let cfg = {};
try { cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'accord.config.json'), 'utf8')).stripe || {}; } catch { /* none */ }
const KEY = process.env.STRIPE_SECRET_KEY || cfg.secretKey || '';
if (!/^(sk|rk)_(test|live)_/.test(KEY)) { console.log('No Stripe key on this server: nothing to do.'); process.exit(0); }
const LIVE = KEY.includes('_live_');
const GO = process.argv.includes('--go');
const RECORD = !GO && process.argv.includes('--record');
const DATA = process.env.ACCORD_DATA || path.join(__dirname, '..', 'data');
const OUT = path.join(DATA, 'refunds');

const form = (obj, prefix = '', out = new URLSearchParams()) => {
  for (const [k, v] of Object.entries(obj || {})) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') form(v, key, out); else out.append(key, String(v));
  }
  return out;
};
async function api(method, p, params) {
  const r = await fetch('https://api.stripe.com/v1' + p + ((method === 'GET' || method === 'DELETE') && params ? '?' + form(params) : ''), {
    method, headers: { Authorization: 'Bearer ' + KEY, ...(method === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
    body: method === 'POST' ? form(params || {}) : undefined, signal: AbortSignal.timeout(30000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || `Stripe answered ${r.status}`);
  return j;
}
async function all(p, params = {}) {
  const out = [];
  let after;
  for (;;) {
    const r = await api('GET', p, { ...params, limit: 100, ...(after ? { starting_after: after } : {}) });
    out.push(...r.data);
    if (!r.has_more || !r.data.length) return out;
    after = r.data[r.data.length - 1].id;
  }
}
const money = (minor, cur) => `${(minor / 100).toFixed(2)} ${String(cur).toUpperCase()}`;
const iso = (s) => new Date(s * 1000).toISOString().replace('T', ' ').slice(0, 19);
const csv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

(async () => {
  console.log(`Stripe: ${LIVE ? 'LIVE (real money)' : 'TEST (no real money)'} · ${GO ? 'REFUNDING NOW' : RECORD ? 'saving the records only (nothing is refunded)' : 'only showing (nothing changes)'}\n`);
  // what each payment was for: checkout sessions and subscriptions carry it (who, and what was bought)
  const sessions = await all('/checkout/sessions');
  const bySession = new Map(), bySub = new Map();
  for (const s of sessions) {
    if (s.payment_intent) bySession.set(typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent.id, { ...s.metadata, session: s.id });
    if (s.subscription) bySub.set(typeof s.subscription === 'string' ? s.subscription : s.subscription.id, { ...s.metadata, session: s.id });
  }
  const subs = await all('/subscriptions', { status: 'all' });
  for (const s of subs) if (!bySub.has(s.id)) bySub.set(s.id, { ...s.metadata, kind: 'sub' });
  const charges = await all('/charges');
  const invoiceSub = new Map();
  const rows = [];
  for (const c of charges) {
    let meta = c.metadata && Object.keys(c.metadata).length ? c.metadata : null;
    const pi = typeof c.payment_intent === 'string' ? c.payment_intent : c.payment_intent?.id;
    if (!meta && pi && bySession.has(pi)) meta = bySession.get(pi);
    if (!meta && pi) { try { const p = await api('GET', '/payment_intents/' + pi); if (Object.keys(p.metadata || {}).length) meta = p.metadata; } catch { /* (none) */ } }
    if (!meta && c.invoice) {
      const inv = typeof c.invoice === 'string' ? c.invoice : c.invoice.id;
      if (!invoiceSub.has(inv)) { try { const i = await api('GET', '/invoices/' + inv); invoiceSub.set(inv, i.subscription || i.parent?.subscription_details?.subscription || null); } catch { invoiceSub.set(inv, null); } }
      const sid = invoiceSub.get(inv);
      if (sid && bySub.has(sid)) meta = { ...bySub.get(sid), kind: 'sub', subscription: sid };
    }
    meta ||= {};
    rows.push({
      id: c.id, created: c.created, amount: c.amount, refunded: c.amount_refunded, currency: c.currency, paid: c.paid && c.status === 'succeeded',
      email: c.billing_details?.email || c.receipt_email || '', customer: c.customer || '', uid: meta.uid || meta.from || '', kind: meta.kind || (c.invoice ? 'sub' : 'unknown'),
      count: meta.count || '', tier: meta.tier || '', gift: meta.gift === '1', session: meta.session || '',
    });
  }
  const toRefund = rows.filter((r) => r.paid && r.refunded < r.amount);
  const live = subs.filter((s) => ['active', 'trialing', 'past_due', 'unpaid', 'incomplete'].includes(s.status));
  const sum = (list, f) => list.reduce((m, r) => ((m[r.currency] = (m[r.currency] || 0) + f(r)), m), {});
  const fmt = (m) => Object.entries(m).map(([c, a]) => money(a, c)).join(', ') || '0';
  console.log(`Payments: ${rows.length} · already refunded in full: ${rows.filter((r) => r.paid && r.refunded >= r.amount).length} · to refund: ${toRefund.length} (${fmt(sum(toRefund, (r) => r.amount - r.refunded))})`);
  for (const r of toRefund) console.log(`  ${iso(r.created)} · ${money(r.amount - r.refunded, r.currency)} · ${r.kind}${r.count ? ' ×' + r.count : ''}${r.tier ? ' tier ' + r.tier : ''} · account ${r.uid || '?'}`);
  console.log(`Running subscriptions to end now: ${live.length}`);
  if (!GO && !RECORD) { console.log('\nNothing changed. To refund all and end all subscriptions: node scripts/refund-all.js --go · to only save the records (refunded by hand): --record'); return; }

  fs.mkdirSync(OUT, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const results = { at: new Date().toISOString(), mode: LIVE ? 'live' : 'test', refunds: [], subscriptions: [] };
  // 1. every payment back (not with --record: they were refunded by hand)
  for (const r of GO ? toRefund : []) {
    try {
      const ref = await api('POST', '/refunds', { charge: r.id, reason: 'requested_by_customer', metadata: { note: 'ReTidl stopped all sales; every payment refunded' } });
      r.refundId = ref.id; r.refundStatus = ref.status; r.refundedNow = ref.amount;
      results.refunds.push({ charge: r.id, refund: ref.id, amount: ref.amount, currency: ref.currency, status: ref.status });
      console.log(`  refunded ${r.id}: ${money(ref.amount, ref.currency)} (${ref.status})`);
    } catch (e) { r.refundError = e.message; results.refunds.push({ charge: r.id, error: e.message }); console.log(`  FAILED ${r.id}: ${e.message}`); }
  }
  // 2. every subscription ended now (no more charges; the tier ends)
  for (const s of GO ? live : []) {
    try { const x = await api('DELETE', '/subscriptions/' + s.id); results.subscriptions.push({ id: s.id, status: x.status }); console.log(`  ended ${s.id}`); } catch (e) { results.subscriptions.push({ id: s.id, error: e.message }); console.log(`  FAILED ${s.id}: ${e.message}`); }
  }
  // 3. the records
  const head = ['payment', 'date (UTC)', 'amount', 'currency', 'refunded before', 'refunded now', 'refund id', 'refund status', 'error', 'kind', 'count', 'tier', 'account', 'stripe customer', 'email'];
  const lines = [head.map(csv).join(',')].concat(rows.map((r) => [r.id, iso(r.created), (r.amount / 100).toFixed(2), r.currency.toUpperCase(), (r.refunded / 100).toFixed(2), r.refundedNow ? (r.refundedNow / 100).toFixed(2) : '', r.refundId || '', r.refundStatus || '', r.refundError || '', r.kind, r.count, r.tier, r.uid, r.customer, r.email].map(csv).join(',')));
  fs.writeFileSync(path.join(OUT, `${stamp}-payments.csv`), '﻿' + lines.join('\r\n'));
  fs.writeFileSync(path.join(OUT, `${stamp}-refunds.json`), JSON.stringify(results, null, 2));
  const ok = results.refunds.filter((x) => !x.error), bad = results.refunds.filter((x) => x.error);
  const total = sum(rows.filter((r) => r.paid), (r) => r.amount);
  const back = ok.reduce((m, x) => ((m[x.currency] = (m[x.currency] || 0) + x.amount), m), {});
  const first = Math.min(...rows.map((r) => r.created)), last = Math.max(...rows.map((r) => r.created));
  const summary = [
    `ReTidl — sales stopped and all payments refunded`,
    `Written ${new Date().toISOString()} (UTC), Stripe ${LIVE ? 'live' : 'test'} mode.`,
    ``,
    `Sales ran from ${iso(first)} to ${iso(last)} (UTC): ${rows.filter((r) => r.paid).length} payments, ${fmt(total)} in total.`,
    `Sales were paused (no new payments possible) and every subscription was stopped from renewing on 30 November 2026.`,
    RECORD ? `Refunds were made by hand in the Stripe dashboard. As Stripe has it now: ${rows.filter((r) => r.paid && r.refunded >= r.amount).length} of ${rows.filter((r) => r.paid).length} payments refunded in full, ${fmt(sum(rows.filter((r) => r.paid), (r) => r.refunded))} refunded${toRefund.length ? `; NOT refunded yet: ${toRefund.map((r) => r.id).join(', ')}` : ''}.` : `Today every payment not yet refunded was refunded in full: ${ok.length} refunds, ${fmt(back)}.${bad.length ? ` ${bad.length} refunds failed and need to be done by hand in the Stripe dashboard: ${bad.map((x) => x.charge).join(', ')}.` : ''}`,
    RECORD ? `Subscriptions still running at Stripe: ${live.length}${live.length ? ' (end them in the dashboard, or run this with --go)' : ''}.` : `Every running subscription was ended: ${results.subscriptions.filter((x) => !x.error).length} ended${results.subscriptions.some((x) => x.error) ? `, ${results.subscriptions.filter((x) => x.error).length} failed` : ''}.`,
    `Stripe keeps its processing fees on refunds.`,
    ``,
    `Every payment and its refund: ${stamp}-payments.csv. Stripe's answers: ${stamp}-refunds.json.`,
  ].join('\n');
  fs.writeFileSync(path.join(OUT, `${stamp}-summary.txt`), summary + '\n');
  // 4. what the server takes back at its next start (server/refundapply.js)
  const take = rows.filter((r) => r.paid && r.uid).map((r) => ({ payment: r.id, uid: r.uid, kind: r.kind, count: Number(r.count) || 0, tier: Number(r.tier) || 0, amount: r.amount / 100, gift: r.gift, session: r.session }));
  fs.writeFileSync(path.join(OUT, `${stamp}-takeback.json`), JSON.stringify({ at: new Date().toISOString(), items: take }, null, 2));
  console.log(`\n${summary}\n\nRecords saved in ${OUT}`);
  console.log('Restart the server: it takes back what was bought (tiers, bought Dalga, boosts, unused gift codes).');
  console.log('Google Play purchases (if any) are refunded in the Play Console → Order management.');
})().catch((e) => { console.error('Error:', e.message); process.exit(1); });
