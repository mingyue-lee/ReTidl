// FriendTidl avatars: ReTidl's own drawn characters, built from parts (no photos). An avatar is a small object of
// numbers, each one the index of a choice in a list below: { bg, skin, head, hair, hairC, brows, eyes, eyeC, mouth,
// cheeks, glasses, glassC, hat, hatC, shirt, shirtC }. avatarSvg() draws it as an SVG text (the app shows it with
// expo-image as a data: link, the website as an <img>). The same file is mobile/src/lib/ftavatar.js in the app (keep them the same), and the
// server checks avatars against PARTS' sizes (server/friendtidl.js LIMITS: keep them the same).
// The look: flat shapes with soft shading (a lighter glow behind, hair that casts a shadow on the forehead, a shine on
// the hair, darker sides on the clothes), no outlines. Plain SVG only (no gradients, filters or clip paths: phones'
// SVG readers don't all have them).

export const BG = ['#c9b6ff', '#ffc4d6', '#a8e6cf', '#ffd59e', '#9ed8ff', '#ffb3a7', '#d8f79c', '#f1c6ff', '#b8f2e6', '#ffe3a3', '#2f3542', '#ffffff'];
export const SKIN = ['#ffe3d1', '#f9d1b0', '#ecb990', '#de9f75', '#c9875a', '#ab6b42', '#8d5636', '#6f4229', '#50301f'];
export const HAIR_C = ['#2a262f', '#4b3026', '#714630', '#8f3d23', '#c9662f', '#e8c46e', '#f2e9d6', '#a2a2ab', '#ff82ba', '#9162f6', '#4482f2', '#36c78d', '#e64141'];
export const EYE_C = ['#3a3440', '#7b4a2a', '#9c7a1e', '#4f9a2a', '#1f9aa0', '#2f7de0', '#7d8fb0', '#8f5cf0', '#d936c9', '#e5433c', '#f29a10'];
export const CLOTH_C = ['#454b57', '#f2f2f2', '#e8475b', '#ff9f1c', '#ffd23f', '#3ecf8e', '#2bb3c0', '#3a7bf2', '#7b5cff', '#ff6fb5', '#8b5a3c', '#1f2430'];
export const ACC_C = ['#2b2b33', '#8c5cf5', '#2f6fe0', '#4f9a2a', '#f08a00', '#e5433c', '#ff79b8', '#e8c547', '#f5f5f5'];

export const HEADS = ['Round', 'Soft square', 'Long'];
export const HAIRS = ['None', 'Buzz', 'Short', 'Side part', 'Quiff', 'Spiky', 'Curly top', 'Afro', 'Bob', 'Long', 'Long waves', 'Ponytail', 'Two buns', 'Top bun', 'Braids', 'Mohawk', 'Bangs', 'Curtains'];
export const BROWS = ['Soft', 'Thick', 'Raised', 'Angry', 'Worried', 'None'];
export const EYES = ['Round', 'Big', 'Dots', 'Happy', 'Sleepy', 'Wink', 'Sparkle', 'Side eye', 'Determined'];
export const MOUTHS = ['Smile', 'Grin', 'Laugh', 'Flat', 'Oh', 'Smirk', 'Tongue', 'Sad', 'Cat', 'Teeth'];
export const CHEEKS = ['None', 'Blush', 'Freckles', 'Both'];
export const GLASSES = ['None', 'Round', 'Square', 'Shades', 'Hearts', 'Stars'];
export const HATS = ['None', 'Beanie', 'Cap', 'Headphones', 'Bandana', 'Cat ears', 'Crown', 'Flower', 'Headscarf'];
export const SHIRTS = ['T-shirt', 'Hoodie', 'Collar', 'Turtleneck'];

/** every part: its list (for counting) and, for colour rows, the colours */
export const PARTS = {
  bg: BG, skin: SKIN, head: HEADS, hair: HAIRS, hairC: HAIR_C, brows: BROWS, eyes: EYES, eyeC: EYE_C, mouth: MOUTHS,
  cheeks: CHEEKS, glasses: GLASSES, glassC: ACC_C, hat: HATS, hatC: ACC_C, shirt: SHIRTS, shirtC: CLOTH_C,
};
export const DEFAULT = { bg: 0, skin: 2, head: 0, hair: 2, hairC: 1, brows: 0, eyes: 0, eyeC: 0, mouth: 0, cheeks: 0, glasses: 0, glassC: 0, hat: 0, hatC: 1, shirt: 0, shirtC: 7 };

/** an avatar with every part within its list (anything missing or wrong: the default) */
export function cleanAvatar(a) {
  const out = {};
  for (const k of Object.keys(PARTS)) {
    const v = Number(a?.[k]);
    out[k] = Number.isInteger(v) && v >= 0 && v < PARTS[k].length ? v : DEFAULT[k];
  }
  return out;
}
/** a random avatar, for "Surprise me" */
export function randomAvatar() {
  const out = {};
  for (const k of Object.keys(PARTS)) out[k] = Math.floor(Math.random() * PARTS[k].length);
  // (most people don't wear these: not too often)
  if (Math.random() < 0.6) out.glasses = 0;
  if (Math.random() < 0.65) out.hat = 0;
  if (Math.random() < 0.5) out.cheeks = 0;
  if (out.hair === 0 && Math.random() < 0.7) out.hair = 2;
  if (out.bg === 10 || out.bg === 11) out.bg = 0;
  return out;
}

// ----------------------------------------------------------------- drawing
const hex = (c) => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const toHex = (r, g, b) => `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
/** a colour a little darker (f < 1) */
const shade = (c, f = 0.86) => { const [r, g, b] = hex(c); return toHex(r * f, g * f, b * f); };
/** a colour moved toward another (t: 0..1) */
const mix = (c, d, t) => { const a = hex(c), b = hex(d); return toHex(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t); };
const light = (c, t = 0.35) => mix(c, '#ffffff', t);

const INK = '#2a2530';
const LINE = (d, color, w = 4, op = 1) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${op < 1 ? ` opacity="${op}"` : ''}/>`;
const FILL = (d, color, op = 1) => `<path d="${d}" fill="${color}"${op < 1 ? ` opacity="${op}"` : ''}/>`;
const circle = (x, y, r, color, op = 1) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"${op < 1 ? ` opacity="${op}"` : ''}/>`;
const ellipse = (x, y, rx, ry, color, op = 1) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${color}"${op < 1 ? ` opacity="${op}"` : ''}/>`;
/** a shape drawn again lower down (the shadow it casts) */
const moved = (svg, dx, dy) => `<g transform="translate(${dx} ${dy})">${svg}</g>`;

// where things are (a 200 × 200 picture): the head's middle 100, 95; the eyes at 82 and 118, 97; the mouth 122
const EL = 81, ER = 119, EY = 97;

function headShape(a, skin) {
  if (a.head === 1) return `<rect x="52" y="44" width="96" height="104" rx="36" fill="${skin}"/>`;
  if (a.head === 2) return ellipse(100, 94, 45, 56, skin);
  return FILL('M100 44 C128 44 149 62 149 92 C149 124 128 148 100 148 C72 148 51 124 51 92 C51 62 72 44 100 44 Z', skin);
}
const earX = (a) => (a.head === 2 ? [57, 143] : [53, 147]);

// ---- hair. Each style: what goes behind the head, and what goes over it (which also casts a soft shadow onto the
// forehead and gets a shine)
const CAP = 'M51 102 C47 66 66 38 100 37 C134 38 153 66 149 102 L144 102 C143 88 138 78 130 73 C113 80 87 80 70 73 C62 78 57 88 56 102 Z';
const PART = 'M51 108 C47 62 70 37 100 37 C130 37 153 62 149 108 L143 108 C141 84 128 65 106 60 L100 66 L94 60 C72 65 59 84 57 108 Z';
const SWEEP = 'M51 106 C46 62 68 36 102 36 C134 36 154 60 149 106 L144 106 C142 86 134 72 120 66 C108 74 88 80 66 80 C61 88 57 96 56 106 Z';

function braid(x, top, bottom, c) {
  let s = '';
  for (let y = top; y <= bottom; y += 13) s += ellipse(x, y, 10, 8.5, c) + LINE(`M${x - 8} ${y + 3} Q${x} ${y + 8} ${x + 8} ${y + 3}`, shade(c, 0.72), 2.5);
  return s + `<rect x="${x - 4}" y="${bottom + 8}" width="8" height="6" rx="2" fill="${ACC_C[1]}"/>` + FILL(`M${x - 6} ${bottom + 13} L${x + 6} ${bottom + 13} L${x + 3} ${bottom + 26} L${x - 3} ${bottom + 26} Z`, c);
}
function cloud(cx, cy, rx, ry, r, n, c) {
  let s = ellipse(cx, cy, rx, ry, c);
  // (bumps all round but the bottom: it stops at the jaw, not under the chin)
  for (let i = 0; i < n; i++) { const t = (Math.PI * 2 * i) / n; if (Math.sin(t) > 0.45) continue; s += circle((cx + rx * Math.cos(t)).toFixed(1), (cy + ry * Math.sin(t)).toFixed(1), r, c); }
  return s;
}
function hairBack(a, c) {
  const d = shade(c, 0.8);
  switch (a.hair) {
    case 7: return cloud(100, 76, 60, 46, 18, 16, d);
    case 8: return FILL('M43 132 C36 84 50 34 100 32 C150 34 164 84 157 132 C155 141 146 143 139 138 L139 100 L61 100 L61 138 C54 143 45 141 43 132 Z', d);
    case 9: return FILL('M41 180 C38 140 40 104 43 80 C47 46 72 31 100 31 C128 31 153 46 157 80 C160 104 162 140 159 180 C151 187 140 185 134 178 L134 104 L66 104 L66 178 C60 185 49 187 41 180 Z', d);
    case 10: return FILL('M44 176 C30 160 46 146 38 128 C30 108 38 92 42 80 C48 44 72 31 100 31 C128 31 152 44 158 80 C162 92 170 108 162 128 C154 146 170 160 156 176 C148 186 136 182 134 170 L134 104 L66 104 L66 170 C64 182 52 186 44 176 Z', d);
    case 11: return FILL('M134 62 C170 56 186 92 176 128 C172 146 162 160 150 170 C154 150 160 126 152 104 C148 90 142 80 132 76 Z', d) + `<rect x="128" y="62" width="14" height="10" rx="4" transform="rotate(25 135 67)" fill="${ACC_C[5]}"/>`;
    case 12: return circle(60, 46, 20, d) + circle(140, 46, 20, d) + LINE('M48 40 Q58 30 70 36', light(c, 0.2), 3, 0.6) + LINE('M130 36 Q142 30 152 40', light(c, 0.2), 3, 0.6);
    case 13: return circle(100, 24, 22, d) + `<rect x="88" y="40" width="24" height="7" rx="3.5" fill="${ACC_C[1]}"/>` + LINE('M88 16 Q98 8 110 12', light(c, 0.2), 3, 0.6);
    case 14: return braid(47, 104, 160, d) + braid(153, 104, 160, d);
    case 16: return FILL('M43 146 C36 92 48 34 100 32 C152 34 164 92 157 146 C152 152 144 152 139 146 L139 100 L61 100 L61 146 C56 152 48 152 43 146 Z', d);
    default: return '';
  }
}
function hairFront(a, c) {
  switch (a.hair) {
    case 1: return FILL('M53 94 C51 62 72 43 100 43 C128 43 149 62 147 94 C143 82 135 74 125 71 C111 75 89 75 75 71 C65 74 57 82 53 94 Z', mix(c, '#000000', 0.05), 0.72);
    case 2: return FILL('M50 102 C45 62 64 34 100 33 C136 34 155 62 150 102 L145 102 C144 88 139 78 131 73 C122 78 112 76 104 72 C96 78 82 80 69 74 C61 79 56 89 55 102 Z', c);
    case 3: return FILL(SWEEP, c) + LINE('M88 38 Q80 50 78 64', shade(c, 0.7), 2.5, 0.8);
    case 4: return FILL('M50 102 C46 68 56 46 74 39 C80 22 106 13 126 21 C136 26 138 33 133 38 C147 46 155 68 150 102 L145 102 C144 88 138 78 130 73 C112 80 88 80 70 73 C62 78 57 88 55 102 Z', c) + LINE('M84 32 Q102 20 122 24', shade(c, 0.72), 2.5, 0.7);
    case 5: return FILL('M50 104 C46 82 48 64 56 54 L48 38 L68 44 L70 24 L86 36 L98 16 L108 36 L126 22 L128 42 L150 36 L144 54 C152 64 154 82 150 104 L145 104 C144 88 139 78 131 73 C114 80 86 80 69 73 C61 78 56 90 55 104 Z', c);
    case 6: {
      let s = FILL(CAP, c);
      const pts = [[56, 80], [60, 62], [72, 49], [88, 41], [104, 38], [120, 42], [134, 51], [143, 64], [145, 82]];
      for (const [x, y] of pts) s += circle(x + 1.5, y + 2, 12, shade(c, 0.75));
      for (const [x, y] of pts) s += circle(x, y, 12, c);
      return s + circle(96, 46, 4, light(c, 0.25), 0.7) + circle(124, 50, 3, light(c, 0.25), 0.7);
    }
    case 7: {
      let s = '';
      for (const [x, y] of [[60, 70], [74, 56], [92, 50], [110, 50], [128, 56], [141, 70]]) s += circle(x, y + 2, 13, shade(c, 0.78)) + circle(x, y, 13, c);
      return s;
    }
    case 8: return FILL('M51 106 C46 60 70 37 100 37 C130 37 154 60 149 106 L143 106 C141 84 133 70 118 64 C110 76 92 82 72 81 C64 86 58 95 57 106 Z', c);
    case 9: case 14: return FILL(PART, c);
    case 10: return FILL(SWEEP, c);
    case 11: return FILL(CAP, c) + LINE('M70 52 Q100 40 132 56', shade(c, 0.75), 2.5, 0.6);
    case 12: case 13: return FILL(PART, c);
    case 15: return FILL('M54 92 C53 64 72 46 100 46 C128 46 147 64 146 92 C141 80 133 73 123 71 C111 74 89 74 77 71 C67 73 59 80 54 92 Z', mix(c, '#000000', 0.1), 0.45)
      + FILL('M86 76 C82 54 84 30 100 10 C116 30 118 54 114 76 C106 72 94 72 86 76 Z', c) + LINE('M100 16 Q94 36 96 62', light(c, 0.3), 3, 0.5);
    case 16: return FILL('M50 106 C45 58 70 33 100 33 C130 33 155 58 150 106 L145 106 L145 86 C128 91 72 91 55 86 L55 106 Z', c) + LINE('M66 87 L66 80 M82 89 L82 81 M100 89 L100 81 M118 89 L118 81 M134 87 L134 80', shade(c, 0.75), 2, 0.6);
    case 17: return FILL('M51 108 C46 60 70 36 100 36 C130 36 154 60 149 108 L143 108 C142 88 134 72 116 66 C110 72 104 80 100 90 C96 80 90 72 84 66 C66 72 58 88 57 108 Z', c);
    default: return '';
  }
}
/** a headscarf (Hats → Headscarf): instead of the hair, around the face and over the shoulders */
const SCARF = 8;
function scarfBack(c) {
  return FILL('M38 166 C28 112 36 38 100 30 C164 38 172 112 162 166 C150 186 128 192 100 192 C72 192 50 186 38 166 Z', shade(c, 0.82));
}
function scarfFront(c) {
  // (the face shows through: the inner shape is the opening, evenodd)
  return `<path fill-rule="evenodd" fill="${c}" d="M100 30 C143 30 159 62 159 98 C159 137 137 160 100 162 C63 160 41 137 41 98 C41 62 57 30 100 30 Z M100 54 C124 54 140 72 140 98 C140 126 124 146 100 148 C76 146 60 126 60 98 C60 72 76 54 100 54 Z"/>`
    + LINE('M62 74 Q100 50 138 74', light(c, 0.3), 3, 0.7) + LINE('M60 150 Q100 170 140 150', shade(c, 0.78), 2.5, 0.6) + LINE('M74 40 Q90 34 104 34', light(c, 0.45), 4, 0.45);
}
/** a shine on the hair */
function hairShine(a, c) {
  if ([0, 1, 7, 15].includes(a.hair)) return '';
  const y = a.hair === 4 ? 30 : a.hair === 5 ? 44 : 44;
  return LINE(`M70 ${y + 10} Q84 ${y} 100 ${y - 1}`, light(c, 0.45), 4, 0.45);
}

function brows(a, c) {
  const y = 79;
  switch (a.brows) {
    case 0: return LINE(`M${EL - 9} ${y + 1} Q${EL} ${y - 4} ${EL + 9} ${y + 1}`, c) + LINE(`M${ER - 9} ${y + 1} Q${ER} ${y - 4} ${ER + 9} ${y + 1}`, c);
    case 1: return LINE(`M${EL - 10} ${y + 1} Q${EL} ${y - 4} ${EL + 10} ${y + 1}`, c, 7) + LINE(`M${ER - 10} ${y + 1} Q${ER} ${y - 4} ${ER + 10} ${y + 1}`, c, 7);
    case 2: return LINE(`M${EL - 9} ${y - 3} Q${EL} ${y - 10} ${EL + 9} ${y - 3}`, c) + LINE(`M${ER - 9} ${y - 3} Q${ER} ${y - 10} ${ER + 9} ${y - 3}`, c);
    case 3: return LINE(`M${EL - 9} ${y - 3} L${EL + 9} ${y + 3}`, c, 5) + LINE(`M${ER - 9} ${y + 3} L${ER + 9} ${y - 3}`, c, 5);
    case 4: return LINE(`M${EL - 9} ${y + 3} L${EL + 9} ${y - 3}`, c, 4) + LINE(`M${ER - 9} ${y - 3} L${ER + 9} ${y + 3}`, c, 4);
    default: return '';
  }
}

function eye(x, kind, iris, skin) {
  const white = '#ffffff';
  const lid = shade(skin, 0.7);
  switch (kind) {
    case 'big': return ellipse(x, EY, 14, 15, white) + circle(x, EY + 1.5, 9, iris) + circle(x, EY + 1.5, 4.5, INK) + circle(x + 3.5, EY - 3, 3, white) + circle(x - 3, EY + 5, 1.5, white) + LINE(`M${x - 13} ${EY - 7} Q${x} ${EY - 18} ${x + 13} ${EY - 7}`, lid, 2, 0.6);
    case 'dot': return ellipse(x, EY, 5, 6.5, INK) + circle(x + 1.5, EY - 2, 1.5, white);
    case 'happy': return LINE(`M${x - 9} ${EY + 3} Q${x} ${EY - 9} ${x + 9} ${EY + 3}`, INK, 4.5);
    case 'sleepy': return ellipse(x, EY + 2, 11, 9, white) + circle(x, EY + 4, 6, iris) + circle(x, EY + 4, 3, INK) + FILL(`M${x - 13} ${EY + 1} Q${x} ${EY - 14} ${x + 13} ${EY + 1} Z`, skin) + LINE(`M${x - 11} ${EY + 1} Q${x} ${EY - 2} ${x + 11} ${EY + 1}`, INK, 3);
    case 'sparkle': return ellipse(x, EY, 13, 14, white) + circle(x, EY + 1, 9, iris) + `<path d="M${x} ${EY - 7} L${x + 2.2} ${EY - 1} L${x + 8} ${EY + 1} L${x + 2.2} ${EY + 3} L${x} ${EY + 9} L${x - 2.2} ${EY + 3} L${x - 8} ${EY + 1} L${x - 2.2} ${EY - 1} Z" fill="#ffffff"/>` + circle(x + 6, EY - 6, 2, white);
    case 'side': return ellipse(x, EY, 12, 13, white) + circle(x + 4.5, EY + 1, 7, iris) + circle(x + 5.5, EY + 1, 3.5, INK) + circle(x + 7, EY - 2.5, 1.8, white);
    case 'determined': return ellipse(x, EY + 2, 12, 10, white) + circle(x, EY + 3, 7, iris) + circle(x, EY + 3, 3.5, INK) + circle(x + 2.5, EY, 1.6, white) + FILL(`M${x - 14} ${EY - 9} L${x + 14} ${EY - 4} L${x + 14} ${EY - 1} L${x - 14} ${EY - 1} Z`, skin);
    default: return ellipse(x, EY, 12, 13, white) + circle(x, EY + 1.5, 7, iris) + circle(x, EY + 1.5, 3.6, INK) + circle(x + 3, EY - 2, 2.2, white) + circle(x - 2.5, EY + 4.5, 1.1, white);
  }
}
function eyes(a, iris, skin) {
  const k = ['round', 'big', 'dot', 'happy', 'sleepy', 'wink', 'sparkle', 'side', 'determined'][a.eyes] || 'round';
  if (k === 'wink') return eye(EL, 'round', iris, skin) + eye(ER, 'happy', iris, skin);
  return eye(EL, k, iris, skin) + eye(ER, k, iris, skin);
}

function mouth(a) {
  const red = '#8a2a35', lip = '#7a3530';
  switch (a.mouth) {
    case 1: return FILL('M86 117 Q100 136 114 117 Z', red) + FILL('M88 118 L112 118 L110 122 L90 122 Z', '#fff');
    case 2: return FILL('M83 115 Q100 147 117 115 Q100 120 83 115 Z', '#5a1a24') + ellipse(100, 133, 8, 5, '#ff7a8a') + FILL('M86 116 L114 116 L112 120 L88 120 Z', '#fff');
    case 3: return LINE('M90 124 L110 124', lip);
    case 4: return ellipse(100, 125, 5.5, 7, '#5a1a24') + ellipse(100, 128, 3.5, 2.5, '#ff7a8a');
    case 5: return LINE('M89 124 Q104 128 113 117', lip);
    case 6: return LINE('M88 119 Q100 131 112 119', lip) + FILL('M97 125 Q104 139 111 125 Z', '#ff6f82') + LINE('M104 126 L104 131', '#e0566a', 1.5);
    case 7: return LINE('M89 128 Q100 118 111 128', lip);
    case 8: return LINE('M88 121 Q94 127 100 121 Q106 127 112 121', lip, 3.5);
    case 9: return `<rect x="86" y="116" width="28" height="13" rx="6.5" fill="#fff" stroke="${lip}" stroke-width="3"/>` + LINE('M100 117 L100 128 M93 117 L93 128 M107 117 L107 128', '#ddd5d8', 1.3);
    default: return LINE('M88 119 Q100 131 112 119', lip);
  }
}
function cheeks(a) {
  let s = '';
  if (a.cheeks === 1 || a.cheeks === 3) s += ellipse(70, 115, 9, 5.5, '#ff7a8a', 0.4) + ellipse(130, 115, 9, 5.5, '#ff7a8a', 0.4);
  if (a.cheeks === 2 || a.cheeks === 3) for (const [x, y] of [[68, 109], [75, 112], [66, 115], [132, 109], [125, 112], [134, 115]]) s += circle(x, y, 1.7, '#9a5a36', 0.8);
  return s;
}
function glasses(a, c) {
  const glint = (x) => LINE(`M${x - 9} ${EY - 6} L${x - 4} ${EY - 9}`, '#ffffff', 2.5, 0.7);
  switch (a.glasses) {
    case 1: return circle(EL, EY, 15, '#ffffff', 0.12) + circle(ER, EY, 15, '#ffffff', 0.12) + `<circle cx="${EL}" cy="${EY}" r="15" fill="none" stroke="${c}" stroke-width="4"/><circle cx="${ER}" cy="${EY}" r="15" fill="none" stroke="${c}" stroke-width="4"/>` + LINE(`M${EL + 15} ${EY} Q100 ${EY - 6} ${ER - 15} ${EY}`, c, 4) + glint(EL) + glint(ER);
    case 2: return `<rect x="${EL - 17}" y="${EY - 12}" width="34" height="25" rx="7" fill="#ffffff" fill-opacity="0.12" stroke="${c}" stroke-width="4"/><rect x="${ER - 17}" y="${EY - 12}" width="34" height="25" rx="7" fill="#ffffff" fill-opacity="0.12" stroke="${c}" stroke-width="4"/>` + LINE(`M${EL + 17} ${EY - 2} L${ER - 17} ${EY - 2}`, c, 4) + glint(EL) + glint(ER);
    case 3: {
      const lens = (x, k) => `<path d="M${x - 17 * k} ${EY - 10} L${x + 17 * k} ${EY - 10} Q${x + 17 * k} ${EY + 14} ${x} ${EY + 14} Q${x - 17 * k} ${EY + 14} ${x - 17 * k} ${EY - 10} Z" fill="#23202a" stroke="${c}" stroke-width="3"/>`;
      return lens(EL, 1) + lens(ER, 1) + LINE(`M${EL + 17} ${EY - 8} L${ER - 17} ${EY - 8}`, c, 4) + LINE(`M${EL - 11} ${EY - 5} L${EL - 4} ${EY - 5}`, '#ffffff', 2.5, 0.8) + LINE(`M${ER - 11} ${EY - 5} L${ER - 4} ${EY - 5}`, '#ffffff', 2.5, 0.8);
    }
    case 4: {
      const heart = (x) => `<path d="M${x} ${EY + 14} C${x - 23} ${EY} ${x - 15} ${EY - 17} ${x} ${EY - 6} C${x + 15} ${EY - 17} ${x + 23} ${EY} ${x} ${EY + 14} Z" fill="${c}" fill-opacity="0.85" stroke="${shade(c, 0.7)}" stroke-width="2.5"/>`;
      return heart(EL) + heart(ER) + LINE(`M${EL + 13} ${EY - 4} L${ER - 13} ${EY - 4}`, shade(c, 0.7), 3) + glint(EL + 2) + glint(ER + 2);
    }
    case 5: {
      const star = (x) => {
        let d = '';
        for (let i = 0; i < 10; i++) { const r = i % 2 ? 7.5 : 18, t = (Math.PI / 5) * i - Math.PI / 2; d += `${i ? 'L' : 'M'}${(x + r * Math.cos(t)).toFixed(1)} ${(EY + 1 + r * Math.sin(t)).toFixed(1)} `; }
        return `<path d="${d}Z" fill="${c}" stroke="${shade(c, 0.7)}" stroke-width="2.5" stroke-linejoin="round"/>`;
      };
      return star(EL) + star(ER) + LINE(`M${EL + 11} ${EY - 4} L${ER - 11} ${EY - 4}`, shade(c, 0.7), 3);
    }
    default: return '';
  }
}
function hat(a, c) {
  const dark = shade(c, 0.78), lit = light(c, 0.3);
  switch (a.hat) {
    case 1: return FILL('M46 80 C46 34 72 18 100 18 C128 18 154 34 154 80 Z', c) + LINE('M66 34 Q66 56 68 72 M86 24 Q86 50 86 72 M114 24 Q114 50 114 72 M134 34 Q134 56 132 72', dark, 2.5, 0.6)
      + `<rect x="43" y="68" width="114" height="18" rx="9" fill="${dark}"/>` + circle(100, 16, 11, lit) + circle(97, 13, 4, '#ffffff', 0.4);
    case 2: return FILL('M100 76 L174 74 Q182 75 176 84 L100 86 Z', dark) + FILL('M49 76 C49 38 74 24 100 24 C126 24 151 38 151 76 Z', c) + LINE('M100 26 L100 74', dark, 2, 0.5) + circle(100, 26, 4.5, dark) + LINE('M66 44 Q80 32 98 30', lit, 4, 0.5);
    case 3: return LINE('M47 100 C42 28 158 28 153 100', dark, 9) + LINE('M52 70 C56 38 144 38 148 70', lit, 3, 0.5)
      + `<rect x="36" y="84" width="20" height="34" rx="9" fill="${c}"/><rect x="144" y="84" width="20" height="34" rx="9" fill="${c}"/>` + `<rect x="40" y="90" width="8" height="22" rx="4" fill="${dark}"/><rect x="152" y="90" width="8" height="22" rx="4" fill="${dark}"/>`;
    case 4: return FILL('M48 76 C60 58 140 58 152 76 L152 88 C140 72 60 72 48 88 Z', c) + FILL('M146 72 L170 62 L164 80 L174 94 L150 86 Z', dark) + circle(66, 77, 2.2, '#fff') + circle(84, 70, 2.2, '#fff') + circle(100, 68, 2.2, '#fff') + circle(116, 70, 2.2, '#fff') + circle(134, 77, 2.2, '#fff');
    case 5: return FILL('M54 64 L58 18 L90 48 Z', c) + FILL('M146 64 L142 18 L110 48 Z', c) + FILL('M61 55 L63 31 L80 48 Z', '#ffb3c6') + FILL('M139 55 L137 31 L120 48 Z', '#ffb3c6');
    case 6: return FILL('M60 54 L58 22 L80 40 L100 14 L120 40 L142 22 L140 54 Z', '#f2c230') + FILL('M60 54 L58 22 L80 40 L100 14 L100 54 Z', '#f7d34f') + `<rect x="58" y="48" width="84" height="10" rx="3" fill="#d9a514"/>` + circle(100, 28, 4.5, '#e5433c') + circle(78, 44, 3.5, '#3f7df0') + circle(122, 44, 3.5, '#3ecf8e');
    case SCARF: return ''; // (drawn as the hair: scarfBack / scarfFront)
    case 7: {
      let s = '';
      for (let i = 0; i < 5; i++) { const t = (Math.PI * 2 * i) / 5 - Math.PI / 2; s += ellipse((134 + 10 * Math.cos(t)).toFixed(1), (52 + 10 * Math.sin(t)).toFixed(1), 8, 8, c); }
      return s + circle(134, 52, 5.5, '#ffd23f') + circle(132, 50, 2, '#ffffff', 0.6);
    }
    default: return '';
  }
}
function body(a, skin, c) {
  const dark = shade(c, 0.8), neck = shade(skin, 0.9);
  const torso = 'M28 204 C30 172 56 154 100 154 C144 154 170 172 172 204 Z';
  let s = `<rect x="87" y="126" width="26" height="36" rx="6" fill="${neck}"/>` + ellipse(100, 134, 14, 6, shade(skin, 0.78), 0.6);
  const sides = FILL('M28 204 C30 180 42 164 62 158 C54 172 52 188 54 204 Z', dark, 0.55) + FILL('M172 204 C170 180 158 164 138 158 C146 172 148 188 146 204 Z', dark, 0.55);
  switch (a.shirt) {
    case 1: // a hoodie: the hood around the neck, its strings
      s = FILL('M46 204 C40 158 66 136 100 136 C134 136 160 158 154 204 Z', dark) + s + FILL(torso, c) + sides
        + FILL('M70 156 C78 170 122 170 130 156 C122 150 78 150 70 156 Z', dark) + LINE('M90 164 L88 186', '#ffffff', 3) + LINE('M110 164 L112 186', '#ffffff', 3) + circle(88, 188, 2.5, '#ffffff') + circle(112, 188, 2.5, '#ffffff');
      break;
    case 2: // a shirt with a collar and buttons
      s += FILL(torso, c) + sides + FILL('M86 156 L100 172 L114 156 Z', neck) + FILL('M100 172 L80 152 L74 168 Z', '#ffffff') + FILL('M100 172 L120 152 L126 168 Z', '#ffffff')
        + circle(100, 182, 2.5, dark) + circle(100, 194, 2.5, dark);
      break;
    case 3: // a turtleneck
      s += FILL(torso, c) + sides + `<rect x="82" y="136" width="36" height="26" rx="9" fill="${dark}"/>` + LINE('M84 145 L116 145 M84 152 L116 152', shade(c, 0.65), 1.5, 0.5);
      break;
    default: // a T-shirt
      s += FILL(torso, c) + sides + FILL('M84 154 Q100 170 116 154 Z', neck) + LINE('M84 155 Q100 172 116 155', dark, 3, 0.7);
  }
  return s;
}

/**
 * the avatar as an SVG text. crop: 'head' for a close-up of the face (the editor's choices), otherwise the whole
 * picture. noBg: without the coloured background (on a card that has its own).
 */
export function avatarSvg(input, { crop, noBg } = {}) {
  const a = cleanAvatar(input);
  const skin = SKIN[a.skin], hc = HAIR_C[a.hairC], bg = BG[a.bg];
  const [lx, rx] = earX(a);
  const box = crop === 'head' ? '26 8 148 148' : '0 0 200 200';
  const scarf = a.hat === SCARF;
  const front = scarf ? '' : hairFront(a, hc);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">`
    + (noBg ? '' : `<rect x="-50" y="-50" width="300" height="300" fill="${bg}"/>` + circle(100, 96, 84, light(bg, 0.22)) + circle(100, 96, 62, light(bg, 0.36), 0.6))
    + body(a, skin, CLOTH_C[a.shirtC])
    + (scarf ? scarfBack(ACC_C[a.hatC]) : hairBack(a, hc))
    + circle(lx, 101, 10, skin) + circle(rx, 101, 10, skin) + LINE(`M${lx - 2} 96 Q${lx + 3} 101 ${lx - 1} 106`, shade(skin, 0.8), 2.5) + LINE(`M${rx + 2} 96 Q${rx - 3} 101 ${rx + 1} 106`, shade(skin, 0.8), 2.5)
    + headShape(a, skin)
    // (a soft shadow along the jaw, and the hair's shadow on the forehead)
    + FILL('M60 120 C70 142 130 142 140 120 C134 138 118 148 100 148 C82 148 66 138 60 120 Z', shade(skin, 0.9), 0.7)
    + (() => { const m = a.hair !== 1 && a.hair !== 15 && front.match(/d="([^"]+)"/); return m ? `<g opacity="0.22">${moved(FILL(m[1], '#5a2f1f'), 0, 4)}</g>` : ''; })()
    + cheeks(a)
    + eyes(a, EYE_C[a.eyeC], skin)
    + brows(a, a.hair === 0 || scarf ? shade(skin, 0.55) : hc)
    + LINE('M99 104 Q95 111 99 113 Q102 114 104 112', shade(skin, 0.72), 3)
    + mouth(a)
    + (scarf ? scarfFront(ACC_C[a.hatC]) : front + hairShine(a, hc))
    + glasses(a, ACC_C[a.glassC])
    + hat(a, ACC_C[a.hatC])
    + '</svg>';
}
/** for an <img> / expo-image: base64 (some Android phones' image readers show nothing for a plain-text SVG link;
 * the drawing is plain ASCII, so btoa can encode it) */
const cache = new Map();
export const avatarUri = (a, opts) => {
  const svg = avatarSvg(a, opts);
  let uri = cache.get(svg);
  if (!uri) {
    uri = typeof btoa === 'function' ? 'data:image/svg+xml;base64,' + btoa(svg) : 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
    if (cache.size > 400) cache.clear();
    cache.set(svg, uri);
  }
  return uri;
};
