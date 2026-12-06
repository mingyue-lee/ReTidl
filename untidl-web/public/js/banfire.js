// When someone is banned, the one who banned them sees it: the picture falls into a fire, chars and burns away in
// sparks while the fire dies down. Only drawn for them, over everything, and it takes no clicks. Then they get a link
// to send: in a chat it is a card like a gift's (fillBanEmbeds), with the picture kept, and Click to play shows this.
import { avatarUrl, initials, copy, toast, esc, $$ } from './util.js';
import { uname } from './state.js';
import { t } from './i18n.js';

const FALL = 900, BURN = 1300, END = 3600;
const rand = (a, b) => a + Math.random() * (b - a);

export function banFire(u, { force = false, onDone = null } = {}) {
  if (!force && matchMedia('(prefers-reduced-motion: reduce)').matches) return onDone?.();
  const cv = document.createElement('canvas');
  cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:100000;pointer-events:none';
  document.body.append(cv);
  const c = cv.getContext('2d');
  const dpr = Math.min(2, devicePixelRatio || 1);
  const W = innerWidth, H = innerHeight;
  cv.width = W * dpr; cv.height = H * dpr;
  c.scale(dpr, dpr);
  const pic = new Image();
  const src = u && avatarUrl(u);
  if (src) pic.src = src;
  const name = u ? uname(u) : '';
  const R = Math.min(64, W * 0.16);
  const floor = H - Math.min(170, H * 0.24);
  const flames = [], sparks = [];
  const flame = (x, y, size) => flames.push({ x, y, size, life: 0, max: rand(450, 900), vx: rand(-14, 14), vy: rand(-190, -110) });
  const spark = (x, y) => sparks.push({ x, y, life: 0, max: rand(700, 1500), vx: rand(-90, 90), vy: rand(-280, -80) });
  const start = performance.now();
  let last = start;
  const disc = (x, y, r, spin, burnt) => {
    c.save();
    c.translate(x, y);
    c.rotate(spin);
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.clip();
    if (src && pic.complete && pic.naturalWidth) c.drawImage(pic, -r, -r, r * 2, r * 2);
    else {
      c.fillStyle = u?.avatarColor || '#747f8d';
      c.fillRect(-r, -r, r * 2, r * 2);
      c.fillStyle = '#fff';
      c.font = `800 ${r * 0.8}px Inter, system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(initials(name), 0, 0);
    }
    // (the char climbs up from the bottom edge, glowing where it has reached)
    const g = c.createRadialGradient(0, r, 0, 0, r, r * 2.2);
    g.addColorStop(Math.min(0.92, burnt * 0.9), 'rgba(12,8,6,0.96)');
    g.addColorStop(Math.min(0.96, burnt * 0.9 + 0.05), 'rgba(255,120,30,0.9)');
    g.addColorStop(Math.min(1, burnt * 0.9 + 0.1), 'rgba(255,120,30,0)');
    c.fillStyle = g;
    c.fillRect(-r, -r, r * 2, r * 2);
    c.restore();
  };
  const frame = (now) => {
    const at = now - start, dt = Math.min(40, now - last) / 1000;
    last = now;
    c.clearRect(0, 0, W, H);
    const shade = c.createLinearGradient(0, H * 0.45, 0, H);
    const dark = Math.min(1, at / 300) * Math.min(1, (END - at) / 500);
    shade.addColorStop(0, 'rgba(0,0,0,0)');
    shade.addColorStop(1, `rgba(20,4,0,${0.75 * dark})`);
    c.fillStyle = shade;
    c.fillRect(0, 0, W, H);
    // the fire: dies down at the end
    const fire = Math.max(0, Math.min(1, (END - 700 - at) / 800));
    const wide = Math.min(W * 0.8, 480);
    for (let i = 0; i < 9 * fire; i++) flame(W / 2 + rand(-wide / 2, wide / 2), H + 10, rand(30, 62));
    const burnAt = at - FALL;
    const burning = burnAt > 0 && burnAt < BURN;
    const p = burnAt > 0 ? Math.min(1, burnAt / BURN) : 0;
    const y = at < FALL ? -R + (floor + R) * (at / FALL) ** 2 : floor + p * 46;
    const spin = (Math.min(at, FALL) / FALL) * Math.PI * 2.4 + p * 0.5;
    const r = R * (1 - p * 0.72);
    if (burning) for (let i = 0; i < 4; i++) { flame(W / 2 + rand(-r, r), y + rand(0, r), rand(20, 40)); spark(W / 2 + rand(-r, r), y + rand(-r, r)); }
    if (p < 1) disc(W / 2, y, r, spin, p);
    c.globalCompositeOperation = 'lighter';
    for (let i = flames.length - 1; i >= 0; i--) {
      const f = flames[i];
      f.life += dt * 1000;
      if (f.life > f.max) { flames.splice(i, 1); continue; }
      f.x += f.vx * dt; f.y += f.vy * dt * (0.8 + (H / 900) * 0.6);
      const k = f.life / f.max, size = f.size * (1 - k * 0.7);
      const g = c.createRadialGradient(f.x, f.y, 0, f.x, f.y, size);
      g.addColorStop(0, `rgba(255,${Math.round(220 - 150 * k)},${Math.round(90 * (1 - k))},${0.5 * (1 - k)})`);
      g.addColorStop(0.5, `rgba(255,${Math.round(90 - 60 * k)},10,${0.28 * (1 - k)})`);
      g.addColorStop(1, 'rgba(120,10,0,0)');
      c.fillStyle = g;
      c.beginPath();
      c.arc(f.x, f.y, size, 0, Math.PI * 2);
      c.fill();
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.life += dt * 1000;
      if (s.life > s.max) { sparks.splice(i, 1); continue; }
      s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 60 * dt;
      c.fillStyle = `rgba(255,${150 + Math.round(rand(0, 80))},60,${1 - s.life / s.max})`;
      c.fillRect(s.x, s.y, 2.4, 2.4);
    }
    c.globalCompositeOperation = 'source-over';
    // the words, over the fire
    const show = Math.min(1, Math.max(0, (at - FALL - 200) / 300)) * Math.min(1, Math.max(0, (END - 300 - at) / 400));
    if (show > 0) {
      c.globalAlpha = show;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = '800 24px Inter, system-ui, sans-serif';
      c.lineWidth = 5;
      c.strokeStyle = 'rgba(0,0,0,0.7)';
      const text = t('{name} was banned', { name });
      c.strokeText(text, W / 2, H * 0.42, W - 32);
      c.fillStyle = '#fff';
      c.fillText(text, W / 2, H * 0.42, W - 32);
      c.globalAlpha = 1;
    }
    if (at < END) requestAnimationFrame(frame); else { cv.remove(); onDone?.(); }
  };
  requestAnimationFrame(frame);
}

/** after a ban: the fire, then the link to send (`serverId` for a server's ban, none for ReTidl's) */
export function banned(u, userId, serverId) {
  banFire(u, { onDone: async () => {
    const { req } = await import('./net.js');
    const { modal } = await import('./ui.js');
    const r = await req('ban:card', { userId, ...(serverId ? { serverId } : {}) });
    if (r.error) return;
    const link = `${location.origin}/banned/${r.id}`;
    modal({
      title: t('Share the ban'), desc: t('Send this link in a chat: it shows as a card, and everyone can watch it.'), submit: 'Copy',
      body: `<input class="input" readonly value="${esc(link)}">`,
      onSubmit: () => { copy(link); toast(t('Copied')); },
    });
  } });
}

const peeks = new Map();
const peek = (id) => { if (!peeks.has(id)) peeks.set(id, fetch(`/api/bancard/${id}`).then((r) => (r.ok ? r.json() : null)).catch(() => null)); return peeks.get(id); };
/** the links in the chat become cards */
export async function fillBanEmbeds(root = document) {
  for (const el of $$('.ban-embed:not(.filled)', root)) {
    el.classList.add('filled');
    const u = await peek(el.dataset.banCard);
    if (!u) continue;
    el.innerHTML = `<div class="gift-box" style="--tc:#e8590c">
      <div class="gb-left"><h4 data-nt>${esc(t('{name} was banned', { name: u.displayName }))}</h4><div class="gb-foot"><button type="button" class="btn ban-play" data-ban-play="${esc(el.dataset.banCard)}">${t('Click to play')}</button></div></div>
      <div class="gb-art ban-art"><img src="${esc(avatarUrl(u))}" alt="" draggable="false"></div>
    </div>`;
  }
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest?.('[data-ban-play]');
  if (b) banFire(await peek(b.dataset.banPlay), { force: true });
});
