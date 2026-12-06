// Logging in with a QR code (server/qrlogin.js).
//   on the login page: the QR, which keeps itself fresh, then "Check your phone", then you're in (mountLoginQR)
//   on a phone (or anywhere you're logged in): scanning it, or opening its link, asks you to confirm (scanLogin, approveLogin)
import { esc, avatar, toast } from './util.js';
import { icon } from './icons.js';
import { api, req } from './net.js';
import { t } from './i18n.js';

/** the QR side of the login card; onDone(r) gets { token, reactivated } */
export function mountLoginQR(box, onDone) {
  let cur = null, timer = null, gen = 0;
  const alive = () => box.isConnected;
  const show = (html) => { box.innerHTML = html; };
  const fresh = async () => {
    const my = ++gen;
    show(`<div class="aqr-code aqr-wait"><div class="spinner-logo"></div></div>`);
    const r = await api('/api/qr/start', {});
    if (my !== gen || !alive()) return;
    if (!r?.id) { box.closest('.auth-side')?.remove(); box.closest('.auth')?.querySelector('.auth-card')?.classList.remove('auth-wide'); return; } // (an older server: no QR, the plain login)
    cur = r;
    const { qrDataUrl } = await import('./qr.js');
    const url = await qrDataUrl(`${location.origin}/ql/${r.id}`, 360, 'H').catch(() => null); // ('H': the logo sits over its middle)
    if (my !== gen || !alive()) return;
    show(`<div class="aqr-code">${url ? `<img src="${url}" alt="${esc(t('QR code'))}">` : ''}<span class="aqr-logo">${icon('logo', 30)}</span></div>`);
    poll(my);
  };
  const poll = (my) => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (my !== gen || !alive()) return;
      const r = await api('/api/qr/poll', { id: cur.id, secret: cur.secret });
      if (my !== gen || !alive()) return;
      if (r.state === 'done' && r.token) return onDone(r);
      if (r.state === 'scanned') {
        const u = r.user || {};
        if (!box.querySelector('.aqr-scanned')) {
          show(`<div class="aqr-code aqr-scanned">${avatar(u, 80, { frame: false })}<b data-nt>${esc(u.displayName || u.username || '')}</b><span>${esc(t('Check your phone'))}</span></div>`);
          box.closest('.auth-side')?.classList.add('scanned');
        }
      }
      if (r.state === 'expired' || r.state === 'denied') {
        box.closest('.auth-side')?.classList.remove('scanned');
        if (r.state === 'denied') toast(t('The login was cancelled on your phone.'));
        return fresh();
      }
      if (r.error) return poll(my); // (a blip: keep trying)
      poll(my);
    }, 2000);
  };
  fresh();
  return { stop: () => { gen++; clearTimeout(timer); } };
}

/** a QR's link (${location.host}/ql/<id>), or its id: show where it is from and ask to confirm */
export async function approveLogin(code) {
  const { modal } = await import('./ui.js');
  const r = await req('qr:scan', { id: code });
  if (r.error) return toast(t(r.error), 'error');
  const d = r.device || {};
  const where = [d.city, d.country].filter(Boolean).join(', ');
  let answered = false;
  modal({
    title: t('Log in on another device?'), submit: t('Yes, log in'), cancel: t('Cancel'),
    body: `<div class="aqr-ask">${icon('computer', 40)}<b>${esc(d.name || t('Browser'))}</b>${where ? `<span>${esc(where)}</span>` : ''}</div>
      <p class="modal-text aqr-warn">${icon('shield', 16)} ${esc(t("Only continue if you are logging in yourself, on a screen in front of you. Never scan a QR code someone sent you: they would get into your account."))}</p>`,
    onSubmit: async () => {
      const x = await req('qr:approve', { id: code });
      if (x.error) return { error: t(x.error) };
      answered = true;
      toast(t('Logged in on the other device.'));
      if (window.accordMobile) setTimeout(() => window.ReactNativeWebView?.postMessage(JSON.stringify({ type: 'close' })), 300);
    },
    onClose: () => { if (!answered) req('qr:deny', { id: code }); },
  });
}

/** the camera: scan the login page's QR */
export async function scanLogin(onClose) {
  const { scanQR } = await import('./qr.js');
  scanQR(async (text) => {
    const m = String(text).match(/\/ql\/([\w-]{8,40})/);
    if (m) return approveLogin(m[1]);
    // (an ReTidl invite: its server, to join)
    const { inviteFromText } = await import('./qr.js');
    const inv = /invite\//.test(String(text)) ? inviteFromText(text) : null;
    if (inv) return import('./modals.js').then((x) => x.promptInvite(inv));
    toast(t('That is not an ReTidl QR code.'), 'error');
    onClose?.();
  }, t('Scan the QR code on the ReTidl login page to log in on a computer, or scan an ReTidl invite.'));
}
