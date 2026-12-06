// QR codes: show/save a QR for any server invite, and scan one with the camera to join quickly.
// Libraries (loaded on demand): qrcode-generator (MIT) to draw, jsQR (Apache-2.0) to read.
import { esc, toast } from './util.js';
import { icon } from './icons.js';
import { modal } from './ui.js';
import { t } from './i18n.js';

const loaded = {};
function load(src, global) {
  if (window[global]) return Promise.resolve(window[global]);
  return (loaded[src] ||= new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => res(window[global]);
    s.onerror = () => rej(new Error('Could not load ' + src));
    document.head.append(s);
  }));
}

/** QR code for `text` as a data URL (PNG), drawn with ReTidl colors. */
export async function qrDataUrl(text, size = 640, ecc = 'M') {
  const qrcode = await load('/vendor/qrcode.js', 'qrcode');
  const qr = qrcode(0, ecc); // ('H' when a logo covers its middle: it can still be read with 30% hidden)
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const quiet = 3;
  const cell = Math.floor(size / (n + quiet * 2));
  const px = cell * (n + quiet * 2);
  const cv = document.createElement('canvas');
  cv.width = cv.height = px;
  const g = cv.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, px, px);
  g.fillStyle = '#0c0a14';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) g.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
  return cv.toDataURL('image/png');
}

/** Pop-up with the invite QR code (save it, or show your screen to a friend). */
export async function showInviteQR(url, title) {
  let src;
  try { src = await qrDataUrl(url); } catch { return toast(t('Could not create the QR code.'), 'error'); }
  const m = modal({
    title: title || t('Scan to join'),
    desc: t('Anyone can scan this with their phone camera to join.'),
    cls: 'qr-modal',
    submit: 'Save Image',
    body: `<div class="qr-box"><img src="${src}" alt="QR code"></div><div class="qr-url" data-nt>${esc(url)}</div>`,
    onSubmit: () => {
      const a = document.createElement('a');
      a.href = src;
      a.download = 'untidl-invite.png';
      a.click();
      return false;
    },
  });
  return m;
}

/** Camera scanner. Calls onCode(text) with the first QR code found. */
export async function scanQR(onCode, desc = null) {
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
  } catch {
    return toast(t('Camera access was blocked. Allow camera access to scan QR codes.'), 'error');
  }
  const detector = 'BarcodeDetector' in window ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
  const jsQR = detector ? null : await load('/vendor/jsQR.js', 'jsQR').catch(() => null);
  let done = false;
  const stop = () => { done = true; stream.getTracks().forEach((tr) => tr.stop()); };
  const m = modal({
    title: t('Scan a QR Code'),
    desc: desc || t('Point your camera at an ReTidl invite QR code.'),
    cls: 'qr-modal',
    submit: null,
    body: `<div class="qr-scan"><video playsinline muted></video><div class="qr-frame"></div></div>`,
    onClose: stop,
  });
  const video = m.el.querySelector('video');
  video.srcObject = stream;
  await video.play().catch(() => {});
  const cv = document.createElement('canvas');
  const g = cv.getContext('2d', { willReadFrequently: true });
  const tick = async () => {
    if (done) return;
    try {
      let text = null;
      if (video.readyState >= 2) {
        if (detector) text = (await detector.detect(video))[0]?.rawValue || null;
        else if (jsQR) {
          cv.width = video.videoWidth;
          cv.height = video.videoHeight;
          g.drawImage(video, 0, 0);
          text = jsQR(g.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: 'dontInvert' })?.data || null;
        }
      }
      if (text) {
        stop();
        m.close();
        return onCode(text);
      }
    } catch {}
    setTimeout(tick, 200);
  };
  tick();
}

/** Invite code from a scanned QR (full link or just the code). */
export function inviteFromText(text) {
  const m = String(text).match(/invite\/([A-Za-z0-9-]+)/) || String(text).trim().match(/^([A-Za-z0-9-]{3,32})$/);
  return m ? m[1] : null;
}
export const scanIcon = () => icon('qr', 18);

/** Moderators only: the special invite link editor (untidl.com/invite/<name>). */
export function vanityHTML(server, { boost = false } = {}) {
  return `<div class="vanity-box">
    <h3>${icon('link', 16)} ${t('Special Invite Link')} ${boost ? `<span class="bst-need">${icon('gem', 12)} ${t('Level 2')}</span>` : `<span class="flag f-staff">${t('ReTidl staff only')}</span>`}</h3>
    <p class="field-hint">${t('Give this server a short, easy invite link. Anyone can use it to join.')}</p>
    <div class="vanity-row"><span class="vanity-prefix">${esc(location.host)}/invite/</span><input class="input" data-vanity value="${esc(server.vanity || '')}" maxlength="32" placeholder="turnuva" spellcheck="false"></div>
    <div class="ss-save" style="justify-content:flex-start">
      <button class="btn btn-brand btn-sm" data-vanity-save>${t('Save Link')}</button>
      ${server.vanity ? `<button class="btn btn-grey btn-sm" data-vanity-copy>${icon('copy', 14)} ${t('Copy')}</button><button class="btn btn-red-outline btn-sm" data-vanity-remove>${t('Remove')}</button>` : ''}
    </div>
  </div>`;
}
export async function onVanityClick(e, serverId, after) {
  const box = e.target.closest('.vanity-box');
  if (!box) return false;
  const { req } = await import('./net.js');
  if (e.target.closest('[data-vanity-copy]')) {
    const { copy } = await import('./util.js');
    copy(`${location.origin}/invite/${box.querySelector('[data-vanity]').value}`);
    return true;
  }
  const remove = e.target.closest('[data-vanity-remove]');
  if (!remove && !e.target.closest('[data-vanity-save]')) return true;
  const r = await req('server:vanity', { serverId, code: remove ? null : box.querySelector('[data-vanity]').value });
  if (r.error) toast(r.error, 'error');
  else toast(r.code ? t('Special link saved: {url}', { url: `${location.host}/invite/${r.code}` }) : t('Special link removed'));
  after?.();
  return true;
}
