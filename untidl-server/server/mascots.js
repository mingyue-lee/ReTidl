// UnTidl's mascots: the smiling chat bubble of the logo as little characters, in a few colours, each with something of
// its own (headphones, a book, a party hat, a phone…). Drawn as SVG so they stay sharp at any size (website home page).
const INK = '#130625';

/** one mascot: `color` its body, `kind` what it has with it, `size` in px; `cls` for placing it on the page */
function mascot({ color = '#8b5cf6', kind = 'wave', size = 120, cls = '', flip = false } = {}) {
  const shade = 'rgba(0,0,0,.14)', light = 'rgba(255,255,255,.28)';
  const extra = {
    // headphones over the top
    headphones: `<path d="M22 46c0-26 18-40 38-40s38 14 38 40" fill="none" stroke="#2b2d31" stroke-width="7" stroke-linecap="round"/><rect x="12" y="40" width="16" height="26" rx="7" fill="#2b2d31"/><rect x="92" y="40" width="16" height="26" rx="7" fill="#2b2d31"/><rect x="15" y="44" width="9" height="18" rx="4" fill="#eb5ea4"/><rect x="96" y="44" width="9" height="18" rx="4" fill="#eb5ea4"/>`,
    // a book held in front, glasses on
    book: `<circle cx="45" cy="50" r="11" fill="none" stroke="${INK}" stroke-width="3.5"/><circle cx="75" cy="50" r="11" fill="none" stroke="${INK}" stroke-width="3.5"/><path d="M56 50h8" stroke="${INK}" stroke-width="3.5"/><g transform="translate(34 74) rotate(-6)"><rect width="52" height="30" rx="4" fill="#f6f2e7"/><rect width="52" height="30" rx="4" fill="none" stroke="#c9a14a" stroke-width="3"/><path d="M26 2v26" stroke="#c9a14a" stroke-width="3"/><path d="M7 10h13M7 16h13M32 10h13M32 16h13" stroke="#b9b09a" stroke-width="2.4" stroke-linecap="round"/></g>`,
    // a party hat
    party: `<path d="M48 12 62 -16 76 12z" fill="#f0b232"/><path d="M53 2 l18 -2 M57 -7 l10 -1" stroke="#eb5ea4" stroke-width="4" stroke-linecap="round"/><circle cx="62" cy="-17" r="5" fill="#eb5ea4"/>`,
    // a phone held up
    phone: `<g transform="translate(78 58) rotate(12)"><rect width="26" height="44" rx="6" fill="#0c0a14"/><rect x="3" y="5" width="20" height="32" rx="3" fill="#5b8def"/><path d="M10 17l7 4-7 4z" fill="#fff"/></g>`,
    // a hand waving
    wave: `<g class="m-hand"><ellipse cx="106" cy="40" rx="9" ry="11" fill="${color}"/><ellipse cx="104" cy="37" rx="4" ry="5" fill="${light}"/></g>`,
    // a little crown
    crown: `<path d="M44 14l6-14 10 10 10-10 6 14z" fill="#f0b232" stroke="#c98a12" stroke-width="2" stroke-linejoin="round"/><circle cx="60" cy="10" r="3" fill="#eb5ea4"/>`,
  }[kind] || '';
  const eyes = kind === 'book' ? `<circle cx="45" cy="50" r="5" fill="${INK}"/><circle cx="75" cy="50" r="5" fill="${INK}"/>`
    : `<circle cx="45" cy="50" r="7.5" fill="${INK}"/><circle cx="75" cy="50" r="7.5" fill="${INK}"/><circle cx="47.5" cy="47" r="2.6" fill="#fff"/><circle cx="77.5" cy="47" r="2.6" fill="#fff"/>`;
  return `<svg class="mascot ${cls}" width="${size}" height="${size}" viewBox="0 -24 120 150" aria-hidden="true"${flip ? ' style="transform:scaleX(-1)"' : ''}>
    <ellipse cx="60" cy="122" rx="34" ry="5" fill="rgba(0,0,0,.28)"/>
    <ellipse cx="44" cy="113" rx="10" ry="6" fill="${color}"/><ellipse cx="76" cy="113" rx="10" ry="6" fill="${color}"/>
    <path d="M24 16h72a16 16 0 0 1 16 16v44a16 16 0 0 1-16 16H58l-20 18V92H24A16 16 0 0 1 8 76V32a16 16 0 0 1 16-16z" fill="${color}"/>
    <path d="M24 16h72a16 16 0 0 1 16 16v44a16 16 0 0 1-16 16H58l-20 18V92H24A16 16 0 0 1 8 76V32a16 16 0 0 1 16-16z" fill="none" stroke="${shade}" stroke-width="3"/>
    <ellipse cx="38" cy="28" rx="16" ry="6" fill="${light}"/>
    ${eyes}
    <path d="M44 66q16 14 32 0" fill="none" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>
    <ellipse cx="32" cy="66" rx="6" ry="3.5" fill="#ff7aa8" opacity=".45"/><ellipse cx="88" cy="66" rx="6" ry="3.5" fill="#ff7aa8" opacity=".45"/>
    ${extra}
  </svg>`;
}
// The real mascots, hand drawn: Halaycan (happy, dancing halay), Sadcan (sad) and Sınırcan (angry). Their pictures go in
// public/img/mascots/<name>.png (or .webp / .svg); while one is missing, the bubble character above stands in for it.
const fs = require('fs');
const path = require('path');
const DIR = path.join(__dirname, '..', '..', 'untidl-web', 'public', 'img', 'mascots');
const fileOf = (name) => ['webp', 'png', 'svg', 'gif'].map((x) => `${name}.${x}`).find((f) => fs.existsSync(path.join(DIR, f)));
// which character does what on the page
const WHO = { wave: 'halaycan', party: 'halaycan', crown: 'halaycan', headphones: 'sinircan', book: 'sadcan', phone: 'sadcan' };
const NAMES = { halaycan: 'Halaycan', sadcan: 'Sadcan', sinircan: 'Sınırcan' };
/** a mascot for the page: the hand-drawn character when its picture is there, else the bubble one */
function pick({ kind = 'wave', color, size = 120, cls = '', flip = false } = {}) {
  const who = WHO[kind];
  const f = who && fileOf(who);
  if (!f) return mascot({ kind, color, size, cls, flip });
  // (a figure is tall and thin, the bubble was round: a bit bigger to look the same size)
  const px = Math.round(size * 1.45);
  return `<img class="mascot mascot-img mi-${who} ${cls}" src="/img/mascots/${f}" alt="${NAMES[who]}" width="${px}" height="${px}" loading="lazy" decoding="async"${flip ? ' style="transform:scaleX(-1)"' : ''}>`;
}
const COLORS = { green: '#8b5cf6', blue: '#4f9cf0', pink: '#eb5ea4', yellow: '#f0b232', purple: '#9b6cf0', teal: '#2bb8a3' };
/** one of the hand-drawn mascots by name, standing on the ground (its shadow under it); '' while its picture is missing */
function stand(name, size, cls = '') {
  const f = fileOf(name);
  if (!f) return '';
  return `<span class="hm-stand ${cls}" style="--s:${size}px"><img src="/img/mascots/${f}" alt="${NAMES[name]}" width="${size}" height="${size}" loading="lazy" decoding="async"></span>`;
}
module.exports = { mascot, pick, stand, COLORS };
