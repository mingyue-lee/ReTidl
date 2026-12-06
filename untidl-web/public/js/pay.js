// Paying inside ReTidl, as on Discord: a screen with the ways to pay at the top. Card: the number, date and code boxes
// are Stripe's own (Stripe Elements), so a card never touches ReTidl's page or server. Stripe: its own page. Dalga: for
// a tier, paid with the Dalga you have (it does not renew). Needs Stripe's publishable key (the founder saves it on the
// Dalga page); without it, buying goes straight to Stripe's page as before.
import { req } from './net.js';
import { $, toast } from './util.js';
import { icon } from './icons.js';
import { t } from './i18n.js';

let loading = null;
const loadStripe = (key) => (loading ||= new Promise((resolve, reject) => {
  const s = document.createElement('script');
  s.src = 'https://js.stripe.com/v3/';
  s.onload = () => resolve(window.Stripe(key));
  s.onerror = () => { loading = null; reject(new Error('Stripe could not be loaded.')); };
  document.head.append(s);
}));

const FIELD = { base: { color: '#f2f3f5', fontSize: '16px', fontFamily: 'Inter, system-ui, sans-serif', '::placeholder': { color: '#8e9297' } }, invalid: { color: '#ff6b6b' } };

/** wave: { price (Dalga), have (Dalga you have), note } to offer paying with Dalga as the third way */
export const methodsHTML = (wave = null) => `<div class="pm-tabs">
    <button type="button" class="pm-tab on" data-way="card">${icon('wallet', 22)}<span>${t('Card')}</span></button>
    <button type="button" class="pm-tab" data-way="stripe">${icon('shield', 22)}<span>Stripe</span></button>
    ${wave ? `<button type="button" class="pm-tab" data-way="dalga">${icon('wave', 22)}<span>Dalga</span></button>` : ''}
  </div>
  <div data-pane="card">
    <label class="field-label">${t('Card number')}</label><div class="pm-field" data-el="number"></div>
    <div class="pm-two"><div><label class="field-label">${t('Expiry date')}</label><div class="pm-field" data-el="expiry"></div></div>
      <div><label class="field-label">${t('Security code')}</label><div class="pm-field" data-el="cvc"></div></div></div>
    <p class="field-hint pay-note">${icon('shield', 14)} ${t('Your card goes straight to Stripe. ReTidl never sees it.')}</p>
  </div>
  <div data-pane="stripe" hidden><p class="field-hint">${t("You pay on Stripe's page, and come back here after.")}</p></div>
  ${wave ? `<div data-pane="dalga" hidden><div class="pm-wave"><span class="wv">${wave.price}${icon('wave', 20)}</span><small>${t('You have {n} Dalga', { n: wave.have })}</small></div>
    <p class="field-hint">${wave.note}</p></div>` : ''}`;

/**
 * Makes methodsHTML work inside form `f`; gives what the screen's button does.
 * key: Stripe's publishable key. what: { what: 'dalga', count } or { what: 'sub', tier }, for the server (pay:start).
 * lira: the price. openStripe(): pay on Stripe's page. payWave(): pay with Dalga (the Dalga tab). done(answer): it went
 * through. close(): shuts the screen.
 */
export function bindMethods(f, { key, what, openStripe, payWave, done, close }) {
  let way = 'card', stripe = null, number = null;
  const start = () => req('pay:start', what);
  const finish = async (id) => {
    const r = await req('pay:check', { ...what, id });
    if (r.error) return { error: t(r.error) };
    toast(t('Payment complete. Thank you!'));
    done?.(r);
    return null;
  };
  f.addEventListener('click', (e) => {
    const b = e.target.closest('[data-way]');
    if (!b) return;
    way = b.dataset.way;
    f.querySelectorAll('[data-way]').forEach((x) => x.classList.toggle('on', x === b));
    f.querySelectorAll('[data-pane]').forEach((x) => { x.hidden = x.dataset.pane !== way; });
  });
  loadStripe(key).then((s) => {
    if (!f.isConnected) return;
    stripe = s;
    const els = s.elements({ locale: 'auto' });
    number = els.create('cardNumber', { style: FIELD, showIcon: true });
    number.mount($('[data-el=number]', f));
    els.create('cardExpiry', { style: FIELD }).mount($('[data-el=expiry]', f));
    els.create('cardCvc', { style: FIELD }).mount($('[data-el=cvc]', f));
  }).catch((e) => toast(t(e.message), 'error'));
  return async () => {
    if (way === 'stripe') return openStripe();
    if (way === 'dalga') return payWave ? payWave() : { error: t('Something went wrong. Try again in a moment.') };
    if (!stripe || !number) return { error: t('Stripe could not be loaded.') };
    const r = await start();
    if (r.error) return { error: t(r.error) };
    const x = await stripe.confirmCardPayment(r.secret, { payment_method: { card: number } });
    if (x.error) return { error: x.error.message };
    return (await finish(r.id)) || undefined;
  };
}
