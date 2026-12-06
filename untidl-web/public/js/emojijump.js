// Emoji Jump: a small Doodle Jump. Clicking a message that is a single emoji opens it, and that emoji is the
// jumper. Bounce from platform to platform as high as you can; falling off the bottom ends the round.
//   move   ← → or A D on a keyboard; with a finger (or the mouse held down) the jumper follows it sideways
// It runs on time, not on frames, so a 120 Hz or 144 Hz screen plays at the same speed as a 60 Hz one.
//   platforms   green: normal · blue: moves sideways (after 1500) · gold: a spring, jumps much higher
// The best height is kept on this device only.
// Secret: on the "game over" screen type ↑ ↑ ↓ ↓ ← → ← → B A, then Space: the next round every bounce flies (ROCKET),
// and a rocket round's score is not a record.
import { lsGet, lsSet } from './util.js';
import { registerLayer } from './ui.js';
import { icon } from './icons.js';
import { t } from './i18n.js';

const W = 360, H = 600;          // the playing field (scaled to fit the screen)
const G = 0.27, JUMP = -9.6, SPRING = -15.5, SPEED = 4; // (per 1/60 s)

export function emojiJump(src) {
  if (document.querySelector('.ej-layer')) return;
  const el = document.createElement('div');
  el.className = 'layer ej-layer';
  el.innerHTML = `<div class="ej-box">
      <div class="ej-top"><b>${t('Emoji Jump')}</b><span class="ej-score">0</span><button type="button" class="ej-x" aria-label="${t('Close')}">${icon('close', 20)}</button></div>
      <canvas width="${W}" height="${H}"></canvas>
      <div class="ej-over" hidden><b></b><span></span><button type="button" class="btn btn-brand">${t('Play again')}</button></div>
      <p class="ej-help">${t('← → to move · or drag your finger')}</p>
    </div>`;
  document.body.append(el);
  const cv = el.querySelector('canvas'), ctx = cv.getContext('2d');
  const over = el.querySelector('.ej-over'), scoreEl = el.querySelector('.ej-score');
  const sprite = new Image();
  sprite.src = src;

  let player, plats, score, best = +lsGet('accord.emojiJumpBest', 0) || 0, dead, raf = 0, keys = { l: false, r: false }, aim = null, last = 0;
  const CODE = 'uuddlrlrba';
  let typed = '', armed = false, rocket = false; // (the code typed while dead → armed → the next round is a rocket one)
  const BOOST = 2.6;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const newPlat = (y) => {
    const kind = score > 800 && Math.random() < 0.08 ? 'spring' : score > 1500 && Math.random() < 0.25 ? 'move' : 'plain';
    return { x: rnd(0, W - 64), y, w: 64, h: 12, kind, vx: kind === 'move' ? (Math.random() < 0.5 ? -1 : 1) * rnd(0.7, 1.5) : 0 };
  };
  function reset() {
    if (!dead && player) return; // (Space on the focused button and the key itself: one new round, not two)
    rocket = armed; armed = false; typed = '';
    el.classList.toggle('ej-rocket', rocket);
    score = 0; dead = false; over.hidden = true;
    player = { x: W / 2 - 20, y: H - 120, w: 40, h: 40, vx: 0, vy: JUMP };
    plats = [{ x: W / 2 - 40, y: H - 40, w: 80, h: 12, kind: 'plain', vx: 0 }];
    for (let y = H - 110; y > -40; y -= rnd(55, 85)) plats.push(newPlat(y));
    cancelAnimationFrame(raf);
    last = 0;
    raf = requestAnimationFrame(loop);
  }
  function loop(now) {
    if (!el.isConnected) return;
    const k = last ? Math.min(2, (now - last) / (1000 / 60)) : 1; // how many 1/60 s went by (at most 2: a hiccup is not a jump)
    last = now;
    // steering: a finger (or mouse) pulls the jumper under it; otherwise the arrow keys
    if (aim !== null) {
      player.vx = Math.max(-7, Math.min(7, (aim - player.w / 2 - player.x) * 0.22));
    } else {
      const dir = (keys.r ? 1 : 0) - (keys.l ? 1 : 0);
      player.vx += (dir * SPEED - player.vx) * 0.25 * k;
    }
    player.x += player.vx * k;
    if (player.x > W) player.x = -player.w; else if (player.x + player.w < 0) player.x = W; // (through one side, out of the other)
    // falling, and bouncing off a platform only while coming down onto it
    player.vy += G * k;
    const prevBottom = player.y + player.h;
    player.y += player.vy * k;
    if (player.vy > 0) {
      for (const p of plats) {
        const bottom = player.y + player.h;
        if (prevBottom <= p.y && bottom >= p.y && player.x + player.w * 0.75 > p.x && player.x + player.w * 0.25 < p.x + p.w) {
          player.y = p.y - player.h;
          player.vy = (p.kind === 'spring' ? SPRING : JUMP) * (rocket ? BOOST : 1);
          break;
        }
      }
    }
    for (const p of plats) if (p.vx) { p.x += p.vx * k; if (p.x < 0 || p.x + p.w > W) p.vx *= -1; }
    // the view climbs with the player; that climb is the score
    const top = H * 0.4;
    if (player.y < top) {
      const d = top - player.y;
      player.y = top;
      score += d;
      for (const p of plats) p.y += d;
      plats = plats.filter((p) => p.y < H + 20);
      let highest = Math.min(...plats.map((p) => p.y));
      const gap = () => rnd(55, Math.min(120, 85 + score / 400)); // (further apart the higher you are)
      while (highest > -20) { highest -= gap(); plats.push(newPlat(highest)); }
    }
    if (player.y > H) return end();
    draw();
    raf = requestAnimationFrame(loop);
  }
  function draw() {
    ctx.clearRect(0, 0, W, H);
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#1b2a3a'); sky.addColorStop(1, '#2e1e3f');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    for (const p of plats) {
      ctx.fillStyle = p.kind === 'spring' ? '#f0b232' : p.kind === 'move' ? '#4c8dff' : '#8b5cf6';
      ctx.beginPath(); ctx.roundRect(p.x, p.y, p.w, p.h, 6); ctx.fill();
      if (p.kind === 'spring') { ctx.fillStyle = '#fff3c4'; ctx.fillRect(p.x + p.w / 2 - 6, p.y - 6, 12, 6); }
    }
    // the jumper: the emoji, squashed a little on the way up
    const s = player.vy < -6 ? 1.08 : 1;
    if (sprite.complete && sprite.naturalWidth) ctx.drawImage(sprite, player.x - (player.w * (s - 1)) / 2, player.y - (player.h * (s - 1)) / 2, player.w * s, player.h * s);
    else { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(player.x + 20, player.y + 20, 18, 0, 7); ctx.fill(); }
    scoreEl.textContent = (rocket ? '🚀 ' : '') + Math.floor(score / 10);
  }
  function end() {
    dead = true;
    const final = Math.floor(score / 10);
    const record = !rocket && final > best; // (a rocket round is not a record)
    if (record) { best = final; lsSet('accord.emojiJumpBest', best); }
    over.querySelector('b').textContent = record ? t('New record: {n}!', { n: final }) : t('Score: {n}', { n: final });
    over.querySelector('span').textContent = t('Best: {n}', { n: best });
    over.hidden = false;
    over.querySelector('button').focus(); // (so Space starts the next round, as on a keyboard)
  }

  const onKey = (e, down) => {
    if (['ArrowLeft', 'a', 'A'].includes(e.key)) { keys.l = down; e.preventDefault(); }
    if (['ArrowRight', 'd', 'D'].includes(e.key)) { keys.r = down; e.preventDefault(); }
    // the secret, typed on the game over screen
    if (down && dead) {
      const ch = { ArrowUp: 'u', ArrowDown: 'd', ArrowLeft: 'l', ArrowRight: 'r', b: 'b', B: 'b', a: 'a', A: 'a' }[e.key];
      if (ch) {
        typed = (typed + ch).slice(-CODE.length);
        if (typed === CODE && !armed) {
          armed = true;
          over.querySelector('span').textContent = t('🚀 Rocket mode! Press Space.');
          el.classList.add('ej-armed');
        }
      }
    }
    if (down && (e.key === ' ' || e.key === 'Enter') && dead) { e.preventDefault(); reset(); }
  };
  const kd = (e) => onKey(e, true), ku = (e) => onKey(e, false);
  addEventListener('keydown', kd);
  addEventListener('keyup', ku);
  // the finger's place across the field, in the field's own units
  const steer = (e) => { const r = cv.getBoundingClientRect(); aim = Math.max(0, Math.min(W, ((e.clientX - r.left) / r.width) * W)); };
  cv.addEventListener('pointerdown', (e) => { steer(e); cv.setPointerCapture?.(e.pointerId); e.preventDefault(); });
  cv.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch') steer(e); });
  for (const ev of ['pointerup', 'pointercancel']) cv.addEventListener(ev, () => { aim = null; });
  addEventListener('keydown', () => { aim = null; }); // (a key press takes over from the finger)
  const close = () => { cancelAnimationFrame(raf); removeEventListener('keydown', kd); removeEventListener('keyup', ku); unregister(); el.remove(); };
  const unregister = registerLayer({ close }); // (Escape and the phone's back button close it)
  el.querySelector('.ej-x').onclick = close;
  el.addEventListener('click', (e) => { if (e.target === el) close(); });
  over.querySelector('button').onclick = reset;
  const pause = () => { if (document.hidden) cancelAnimationFrame(raf); else if (!dead) { last = 0; raf = requestAnimationFrame(loop); } };
  document.addEventListener('visibilitychange', pause);
  reset();
}
