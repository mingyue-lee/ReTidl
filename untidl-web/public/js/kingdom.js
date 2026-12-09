// The Queen MingYue's Official Kingdom of ReTidl (server/kingdom.js): a make-believe country's government website,
// opened from its own crown in the app's rail, under ReSpace (app.js). Pages: Home, Visa, Citizenship, ReID (the citizen's ID card), Government
// (the officials and their photos), Map (every city), Flights (Royal Moon Airlines: search, fares, seats, passengers,
// paying with ReCoins, boarding passes, My trips) and Beauties (ReSpace pins tagged #beauties).
// Every page says it is not a real country. Styles: .kd in app.css (always light, like a government site).
import { S } from './state.js';
import { req } from './net.js';
import { esc, toast, readImage, avatarUrl, avatar } from './util.js';
import { confirmModal, registerLayer } from './ui.js';
import { t, LOCALE } from './i18n.js';

const DISCLAIMER = "The Queen MingYue's Official Kingdom Of ReTidl is not a physical and real country";
const PAGES = [['home', 'Home'], ['visa', 'Visa'], ['citizen', 'Citizenship'], ['reid', 'ReID'], ['family', 'Family'], ['gov', 'Government'], ['map', 'Map'], ['flights', 'Flights'], ['beauties', 'Beauties']];
let K = null; // what the server sent (kd:state)

const CREST = (size = 44) => `<svg class="kd-crest" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">
  <path d="M32 3 56 12v18c0 15-10 26-24 31C18 56 8 45 8 30V12z" fill="#3b1a6e" stroke="#d4af37" stroke-width="3"/>
  <path d="M32 9 51 16v14c0 12-8 21-19 25C21 51 13 42 13 30V16z" fill="none" stroke="#d4af37" stroke-width="1" opacity=".6"/>
  <path d="M16 37h32l2.6-16-9.3 7.2L32 16l-9.3 12.2L13.4 21z" fill="#d4af37" stroke="#b8922a" stroke-width=".8" stroke-linejoin="round"/>
  <rect x="16" y="39" width="32" height="4.4" rx="1.6" fill="#d4af37"/><circle cx="24" cy="41.2" r="1" fill="#3b1a6e"/><circle cx="32" cy="41.2" r="1.1" fill="#e9d5ff"/><circle cx="40" cy="41.2" r="1" fill="#3b1a6e"/>
  <circle cx="32" cy="14.6" r="2.3" fill="#fff"/><circle cx="13.2" cy="19.6" r="1.9" fill="#fff"/><circle cx="50.8" cy="19.6" r="1.9" fill="#fff"/>
  <path d="M32 45.2l1.3 3.1 3.4.2-2.6 2.2.8 3.3-2.9-1.8-2.9 1.8.8-3.3-2.6-2.2 3.4-.2z" fill="#e9d5ff"/></svg>`;
/** the royal rubber stamp: a round seal with the crown, APPROVED across it, the date and who stamped it */
let stampN = 0;
const STAMP = ({ by = '', at = 0, word = 'APPROVED', ink = '#4b2390' } = {}) => {
  const id = 'kdst' + (++stampN);
  const top = t('KINGDOM OF RETIDL').toUpperCase(), bottom = t('Royal Registry').toUpperCase();
  // text on an arc: squeezed only when it is too long for it
  const arc = (text, path, max) => `<text fill="${ink}" stroke="none" font-family="system-ui, sans-serif" font-weight="800" font-size="13" letter-spacing="1.5" text-anchor="middle"><textPath href="#${id}${path}" startOffset="50%"${[...text].length * 10.3 > max ? ` textLength="${max}" lengthAdjust="spacingAndGlyphs"` : ''}>${esc(text)}</textPath></text>`;
  const w = t(word).toUpperCase(), fs = Math.min(30, Math.round(150 / (0.66 * Math.max(4, [...w].length))));
  return `<svg class="kd-stampsvg" viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" aria-label="${esc(w)}">
  <defs><filter id="${id}f" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="${stampN}" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="3"/><feComponentTransfer><feFuncA type="discrete" tableValues="0 .85 1 1 .9 1"/></feComponentTransfer></filter>
    <path id="${id}t" d="M39.9 78.1A64 64 0 0 1 160.1 78.1"/><path id="${id}b" d="M27.6 126.3A77 77 0 0 0 172.4 126.3"/></defs>
  <g filter="url(#${id}f)" fill="none" stroke="${ink}">
    <circle cx="100" cy="100" r="93" stroke-width="5"/><circle cx="100" cy="100" r="85" stroke-width="1.6"/><circle cx="100" cy="100" r="57" stroke-width="2"/>
    ${arc(top, 't', 150)}${arc(bottom, 'b', 180)}
    <path d="M78 74h44l3.5-20-12.5 9-13-16-13 16-12.5-9z" fill="${ink}" stroke="none"/><rect x="78" y="76" width="44" height="5" rx="2" fill="${ink}" stroke="none"/>
    <rect x="8" y="88" width="184" height="34" rx="3" fill="${ink}" stroke="none"/><rect x="12" y="92" width="176" height="26" rx="2" stroke="#fff" stroke-width="1.2"/>
    <text x="100" y="${105 + fs * 0.36}" text-anchor="middle" fill="#fff" stroke="none" font-family="system-ui, sans-serif" font-weight="900" font-size="${fs}" letter-spacing="2">${esc(w)}</text>
    ${at ? `<text x="100" y="137" text-anchor="middle" fill="${ink}" stroke="none" font-family="ui-monospace, Consolas, monospace" font-weight="700" font-size="12">${esc(date(at).toUpperCase())}</text>` : ''}
    ${by ? `<text x="100" y="149" text-anchor="middle" fill="${ink}" stroke="none" font-family="system-ui, sans-serif" font-weight="700" font-size="10.5">@${esc(by)}</text>` : ''}
  </g></svg>`;
};
// Material icons (Google, Apache 2.0): the filled 24px shapes
const MI = {
  home: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z',
  visa: 'M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z',
  citizen: 'M12 1 3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm-2 16-4-4 1.41-1.41L10 14.17l6.59-6.59L18 9l-8 8z',
  family: 'M16 4c0-1.11.89-2 2-2s2 .89 2 2-.89 2-2 2-2-.89-2-2zm4 18v-6h2.5l-2.54-7.63C19.68 7.55 18.92 7 18.06 7h-.12c-.86 0-1.63.55-1.9 1.37l-.86 2.58c1.08.6 1.82 1.73 1.82 3.05v8h3zm-7.5-10.5c.83 0 1.5-.67 1.5-1.5s-.67-1.5-1.5-1.5S11 9.17 11 10s.67 1.5 1.5 1.5zM5.5 6c1.11 0 2-.89 2-2s-.89-2-2-2-2 .89-2 2 .89 2 2 2zm2 16v-7H9V9c0-1.1-.9-2-2-2H4c-1.1 0-2 .9-2 2v6h1.5v7h4zm6.5 0v-4h1v-4c0-.82-.68-1.5-1.5-1.5h-2c-.82 0-1.5.68-1.5 1.5v4h1v4h3z',
  music: 'M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z',
  colleges: 'M5 13.18v4L12 21l7-3.82v-4L12 17l-7-3.82zM12 3 1 9l11 6 9-4.91V17h2V9L12 3z',
  companies: 'M20 6h-4V4c0-1.11-.89-2-2-2h-4c-1.11 0-2 .89-2 2v2H4c-1.11 0-1.99.89-1.99 2L2 19c0 1.11.89 2 2 2h16c1.11 0 2-.89 2-2V8c0-1.11-.89-2-2-2zm-6 0h-4V4h4v2z',
  lock: 'M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z',
  tree: 'M22 11V3h-7v3H9V3H2v8h7V8h2v10h4v3h7v-8h-7v3h-2V8h2v3z',
  favorite: 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z',
  face: 'M9 11.75c-.69 0-1.25.56-1.25 1.25s.56 1.25 1.25 1.25 1.25-.56 1.25-1.25-.56-1.25-1.25-1.25zm6 0c-.69 0-1.25.56-1.25 1.25s.56 1.25 1.25 1.25 1.25-.56 1.25-1.25-.56-1.25-1.25-1.25zM12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8 0-.29.02-.58.05-.86 2.36-1.05 4.23-2.98 5.21-5.37C11.07 8.33 14.05 10 17.42 10c.78 0 1.53-.09 2.25-.26.21.71.33 1.47.33 2.26 0 4.41-3.59 8-8 8z',
  cert: 'M4 3c-1.11 0-2 .89-2 2v10c0 1.11.89 2 2 2h8v5l3-3 3 3v-5h2c1.11 0 2-.89 2-2V5c0-1.11-.89-2-2-2H4zm8 2 3 2 3-2v3.5l3 1.5-3 1.5V15l-3-2-3 2v-3.5L9 10l3-1.5V5zM4 5h5v2H4V5zm0 4h3v2H4V9zm0 4h5v2H4v-2z',
  reid: 'M20 7h-5V4c0-1.1-.9-2-2-2h-2c-1.1 0-2 .9-2 2v3H4c-1.1 0-2 .9-2 2v11c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V9c0-1.1-.9-2-2-2zM9 12c.83 0 1.5.67 1.5 1.5S9.83 15 9 15s-1.5-.67-1.5-1.5S8.17 12 9 12zm3 6H6v-.75c0-1 2-1.5 3-1.5s3 .5 3 1.5V18zm1-9h-2V4h2v5zm5 7.5h-4V15h4v1.5zm0-3h-4V12h4v1.5z',
  gov: 'M4 10v7h3v-7H4zm6 0v7h3v-7h-3zM2 22h19v-3H2v3zm14-12v7h3v-7h-3zm-4.5-9L2 6v2h19V6l-9.5-5z',
  map: 'M20.5 3l-.16.03L15 5.1 9 3 3.36 4.9c-.21.07-.36.25-.36.48V20.5c0 .28.22.5.5.5l.16-.03L9 18.9l6 2.1 5.64-1.9c.21-.07.36-.25.36-.48V3.5c0-.28-.22-.5-.5-.5zM15 19l-6-2.11V5l6 2.11V19z',
  flights: 'M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z',
  beauties: 'M22 16V4c0-1.1-.9-2-2-2H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2zm-11-4 2.03 2.71L16 11l4 5H8l3-4zM2 6v14c0 1.1.9 2 2 2h14v-2H4V6H2z',
  swap: 'M6.99 11 3 15l3.99 4v-3H14v-2H6.99v-3zM21 9l-3.99-4v3H10v2h7.01v3L21 9z',
  warn: 'M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z',
  close: 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  arrow: 'M12 4l-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8z',
  more: 'M16.59 8.59 12 13.17 7.41 8.59 6 10l6 6 6-6z',
  done: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-8 9z',
  add: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
  remove: 'M19 13H5v-2h14v2z',
  // the cities
  RTC: 'M4 10v7h3v-7H4zm6 0v7h3v-7h-3zM2 22h19v-3H2v3zm14-12v7h3v-7h-3zm-4.5-9L2 6v2h19V6l-9.5-5z',
  MYH: 'M10 2c-1.82 0-3.53.5-5 1.35C7.99 5.08 10 8.3 10 12s-2.01 6.92-5 8.65C6.47 21.5 8.18 22 10 22c5.52 0 10-4.48 10-10S15.52 2 10 2z',
  JFS: 'M15.49 9.63c-.18-2.79-1.31-5.51-3.43-7.63-2.14 2.14-3.32 4.86-3.55 7.63 1.28.68 2.46 1.56 3.49 2.63 1.03-1.06 2.21-1.94 3.49-2.63zM12 15.45C9.85 12.17 6.18 10 2 10c0 5.32 3.36 9.82 8.03 11.49.63.23 1.29.4 1.97.51.68-.12 1.33-.29 1.97-.51C18.64 19.82 22 15.32 22 10c-4.18 0-7.85 2.17-10 5.45z',
  CKB: 'M12 6c1.11 0 2-.9 2-2 0-.38-.1-.73-.29-1.03L12 0l-1.71 2.97c-.19.3-.29.65-.29 1.03 0 1.1.9 2 2 2zm4.6 9.99-1.07-1.07-1.08 1.07c-1.3 1.3-3.58 1.31-4.89 0l-1.07-1.07-1.09 1.07C6.75 16.64 5.88 17 4.96 17c-.73 0-1.4-.23-1.96-.61V21c0 .55.45 1 1 1h16c.55 0 1-.45 1-1v-4.61c-.56.38-1.23.61-1.96.61-.92 0-1.79-.36-2.44-1.01zM18 9h-5V7h-2v2H6c-1.66 0-3 1.34-3 3v1.54c0 1.08.88 1.96 1.96 1.96.52 0 1.02-.2 1.38-.57l2.14-2.13 2.13 2.13c.74.74 2.03.74 2.77 0l2.14-2.13 2.13 2.13c.37.37.86.57 1.38.57 1.08 0 1.96-.88 1.96-1.96V12C21 10.34 19.66 9 18 9z',
  VLP: 'M14 6l-3.75 5 2.85 3.8-1.6 1.2C9.81 13.75 7 10 7 10l-6 8h22L14 6z',
  TDP: 'M20 21c-1.39 0-2.78-.47-4-1.32-2.44 1.71-5.56 1.71-8 0C6.78 20.53 5.39 21 4 21H2v2h2c1.38 0 2.74-.35 4-.99 2.52 1.29 5.48 1.29 8 0 1.26.65 2.62.99 4 .99h2v-2h-2zM3.95 19H4c1.6 0 3.02-.88 4-2 .98 1.12 2.4 2 4 2s3.02-.88 4-2c.98 1.12 2.4 2 4 2h.05l1.89-6.68c.08-.26.06-.54-.06-.78s-.34-.42-.6-.5L20 10.62V6c0-1.1-.9-2-2-2h-3V1H9v3H6c-1.1 0-2 .9-2 2v4.62l-1.29.42c-.26.08-.48.26-.6.5s-.15.52-.06.78L3.95 19zM6 6h12v3.97L12 8 6 9.97V6z',
  PNW: 'M17 12h2L12 2 5.05 12H7l-3.9 6h6.92v4h3.95v-4H21z',
  CLP: 'M18 4l2 4h-3l-2-4h-2l2 4h-3l-2-4H8l2 4H7L5 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V4h-4z',
  ELV: 'M5 13.18v4L12 21l7-3.82v-4L12 17l-7-3.82zM12 3 1 9l11 6 9-4.91V17h2V9L12 3z',
  DBC: 'M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z',
  LLK: 'M17 16.99c-1.35 0-2.2.42-2.95.8-.65.33-1.18.6-2.05.6-.9 0-1.4-.25-2.05-.6-.75-.38-1.57-.8-2.95-.8s-2.2.42-2.95.8c-.65.33-1.17.6-2.05.6v1.95c1.35 0 2.2-.42 2.95-.8.65-.33 1.17-.6 2.05-.6s1.4.25 2.05.6c.75.38 1.57.8 2.95.8s2.2-.42 2.95-.8c.65-.33 1.18-.6 2.05-.6.9 0 1.4.25 2.05.6.75.38 1.58.8 2.95.8v-1.95c-.9 0-1.4-.25-2.05-.6-.75-.38-1.6-.8-2.95-.8zm0-4.45c-1.35 0-2.2.43-2.95.8-.65.32-1.18.6-2.05.6-.9 0-1.4-.25-2.05-.6-.75-.38-1.57-.8-2.95-.8s-2.2.43-2.95.8c-.65.32-1.17.6-2.05.6v1.95c1.35 0 2.2-.43 2.95-.8.65-.35 1.15-.6 2.05-.6s1.4.25 2.05.6c.75.38 1.57.8 2.95.8s2.2-.43 2.95-.8c.65-.35 1.15-.6 2.05-.6s1.4.25 2.05.6c.75.38 1.58.8 2.95.8v-1.95c-.9 0-1.4-.25-2.05-.6-.75-.38-1.6-.8-2.95-.8zm2.95-8.08c-.75-.38-1.58-.8-2.95-.8s-2.2.42-2.95.8c-.65.32-1.18.6-2.05.6-.9 0-1.4-.25-2.05-.6-.75-.37-1.57-.8-2.95-.8s-2.2.42-2.95.8c-.65.33-1.17.6-2.05.6v1.93c1.35 0 2.2-.43 2.95-.8.65-.33 1.17-.6 2.05-.6s1.4.25 2.05.6c.75.38 1.57.8 2.95.8s2.2-.43 2.95-.8c.65-.32 1.18-.6 2.05-.6.9 0 1.4.25 2.05.6.75.38 1.58.8 2.95.8V5.04c-.9 0-1.4-.25-2.05-.58zM17 8.09c-1.35 0-2.2.43-2.95.8-.65.35-1.15.6-2.05.6s-1.4-.25-2.05-.6c-.75-.38-1.57-.8-2.95-.8s-2.2.43-2.95.8c-.65.35-1.15.6-2.05.6v1.95c1.35 0 2.2-.43 2.95-.8.65-.32 1.18-.6 2.05-.6s1.4.25 2.05.6c.75.38 1.57.8 2.95.8s2.2-.43 2.95-.8c.65-.32 1.18-.6 2.05-.6.9 0 1.4.25 2.05.6.75.38 1.58.8 2.95.8V9.49c-.9 0-1.4-.25-2.05-.6-.75-.38-1.6-.8-2.95-.8z',
  URI: 'M18 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM6 4h5v8l-2.5-1.5L6 12V4z',
};
const mi = (k, size = 24, cls = '') => `<svg class="kd-mi ${cls}" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path d="${MI[k] || MI.map}"/></svg>`;
const ICON = new Proxy({}, { get: (_, k) => mi(k === 'plane' ? 'flights' : k) });

// ------------------------------------------------------------------ helpers
const name = () => S.me?.displayName || S.me?.username || '';
const city = (id) => K.cities.find((c) => c.id === id);
const cityName = (id) => t(city(id)?.name || id);
const coins = (n) => `Ʀ ${Number(n || 0).toLocaleString('en-US')}`;
const hm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const dur = (m) => t('{h}h {m}m', { h: Math.floor(m / 60), m: m % 60 });
const day = (iso, opts = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(iso + 'T12:00:00').toLocaleDateString(LOCALE || 'en-GB', opts);
const date = (ts) => new Date(ts).toLocaleDateString(LOCALE || 'en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
const isoDay = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const addDays = (iso, n) => isoDay(new Date(Date.parse(iso + 'T12:00:00') + n * 864e5));
const today = () => isoDay(new Date());
const status = () => (K.me.citizen ? 'citizen' : K.me.visa ? 'visa' : 'visitor');
const sel = (list, v) => list.map(([k, label]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(label)}</option>`).join('');
const cityOpts = (v, ph) => `${ph ? `<option value="">${esc(ph)}</option>` : ''}${sel(K.cities.map((c) => [c.id, `${t(c.name)} (${c.id})`]), v)}`;
const VISA = { tourist: ['Tourist visa', 'Sightseeing, pinning and visiting friends. It can’t lead to citizenship.'], student: ['Student visa', 'Study at a college of the kingdom.'],
  work: ['Work visa', 'Work for a company of the kingdom.'], royal: ['Royal guest visa', 'Invited by the Queen herself.'] };
/** a real photo of the place (Unsplash, free to use) */
const photo = (p, w, h) => (p ? `https://images.unsplash.com/photo-${p}?w=${w}&h=${h}&fit=crop&auto=format&q=70` : '');
const collegeOf = (id) => K.colleges.find((c) => c.id === id), companyOf = (id) => K.companies.find((c) => c.id === id);
const FARES = { basic: ['Basic', ['Seat in Economy', 'Hand luggage', '50% refund if you cancel']], classic: ['Classic', ['Seat in Economy', 'Hand luggage', 'Free cancellation', 'Royal snack box']],
  royal: ['Royal', ['Seat in Royal Class', 'Priority boarding', 'Free cancellation', 'Palace lounge', 'Champagne & lilac cake']] };
function processing(host, text, steps = [], ms = 1500) {
  const o = document.createElement('div');
  o.className = 'kd-processing';
  const each = ms / Math.max(1, steps.length);
  o.innerHTML = `<div class="kd-proc-card">${CREST(48)}<b>${esc(text)}</b><div class="kd-bar"><i style="animation-duration:${ms}ms"></i></div>
    <ol>${steps.map((x, i) => `<li style="--d:${Math.round(i * each)}ms;--e:${Math.round((i + 1) * each - 60)}ms"><span></span>${esc(t(x))}</li>`).join('')}</ol></div>`;
  host.append(o);
  return () => o.remove();
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function barcode(text, w = 240, h = 48) {
  let x = 0, bars = '';
  for (const ch of String(text).repeat(3)) {
    const c = ch.charCodeAt(0);
    for (let k = 0; k < 4; k++) { const bw = 1 + ((c >> k) & 1) + ((c >> (k + 3)) & 1); if (k % 2 === 0) bars += `<rect x="${x}" y="0" width="${bw}" height="${h}"/>`; x += bw + 1; }
  }
  return `<svg class="kd-barcode" viewBox="0 0 ${x} ${h}" width="${w}" height="${h}" preserveAspectRatio="none" aria-hidden="true">${bars}</svg>`;
}

// ------------------------------------------------------------------ the window (its own icon in the app's rail, under ReSpace)
let root = null, unlayer = null;
/** pages that can be opened (the menu ones, and the ones under Family and Visa) */
const knownPage = (p) => ['tree', 'married', 'colleges', 'companies'].includes(p) || PAGES.some(([x]) => x === p);
/** open the Kingdom over everything (page: home, visa, …) */
export function openKingdom(page = 'home', opts = {}) {
  const known = knownPage(page);
  if (root) { root._s.treeUser = opts.user || null; go(root._s, known ? page : 'home'); return; }
  root = document.createElement('div');
  root.className = 'kd-layer layer';
  (document.getElementById('layers') || document.body).append(root);
  unlayer = registerLayer({ close: closeKingdom });
  const s = { el: root, treeUser: opts.user || null };
  root._s = s;
  drawKingdom(s, { page, openPin: (id) => import('./respace.js').then((m) => m.openRespace({ pin: id })) });
}
/** socket: staff answered one of my applications (server/kingdom.js kd:decide) */
export async function kingdomUpdate(x) {
  const ok = ['approved', 'accepted', 'proposed', 'asked'].includes(x.status);
  const msg = {
    'visa/approved': 'Your visa was approved and stamped!', 'visa/rejected': 'Your visa application was not accepted.',
    'citizen/approved': 'Welcome, citizen! Your citizenship was approved and stamped.', 'citizen/rejected': 'Your citizenship application was not accepted.',
    'proposal/proposed': '@{name} proposed to you!', 'proposal/accepted': 'Your proposal was accepted! It now waits for the royal stamp.', 'proposal/declined': 'Your proposal was declined.',
    'marriage/approved': 'Your marriage was stamped. Congratulations!', 'marriage/rejected': 'Your marriage was not accepted.', 'marriage/ended': 'Your marriage was ended.',
    'adoption/approved': 'Your adoption was stamped. Welcome to the family!', 'adoption/rejected': 'Your adoption application was not accepted.',
    'adoptask/asked': '@{name} wants to adopt you!', 'adoptask/accepted': 'They said yes! Your adoption now waits for the royal stamp.', 'adopted/approved': 'You were adopted! Welcome to your new family.',
  }[x.kind + '/' + x.status];
  if (msg) toast(t(msg, { name: x.from || '' }), ok ? undefined : 'error');
  if (!root || !K) return;
  const r = await req('kd:state');
  if (r.error || !root) return;
  K = r;
  refreshHead(root._s);
  page(root._s);
}
export function closeKingdom() {
  unlayer?.();
  unlayer = null;
  const el = root;
  root = null;
  if (/^#kingdom/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  if (!el) return;
  el.classList.add('out');
  setTimeout(() => el.remove(), 220);
}
/** a #kingdom/… link (opening ReTidl with one) */
export function openFromHash(hash = location.hash) {
  const m = /^#kingdom(?:\/(\w+))?/.exec(hash);
  if (!m) return false;
  openKingdom(m[1] || 'home');
  return true;
}

// ------------------------------------------------------------------ the site
/** draw the Kingdom into s.el. openPin opens a ReSpace pin */
export async function drawKingdom(s, { openPin, page = 'home' } = {}) {
  s.page = knownPage(page) ? page : 'home';
  s.openPin = openPin;
  s.el.innerHTML = `<div class="kd"><div class="kd-boot">${CREST(72)}<div class="kd-bar"><i></i></div></div></div>`;
  const [r] = await Promise.all([req('kd:state'), wait(700)]);
  if (r.error) { s.el.querySelector('.kd').innerHTML = `<div class="kd-empty">${esc(t(r.error))}</div>`; return; }
  K = r;
  s.fl ||= { step: 'search', q: { from: 'RTC', to: 'MYH', date: addDays(today(), 7), pax: 1 } };
  s.el.addEventListener('click', (e) => onClick(s, e));
  s.el.addEventListener('submit', (e) => { e.preventDefault(); e.stopPropagation(); onSubmit(s, e.target); });
  frame(s);
}
// the flag of the kingdom: the Golden Cross (a gold cross edged in lilac, with a small crown watching over it)
const FLAG = '<svg class="kd-flag" viewBox="0 0 30 20" width="20" height="13" aria-hidden="true"><rect width="30" height="20" fill="#3b1a6e"/>'
  + '<rect x="8.2" width="4" height="20" fill="#e9d5ff"/><rect y="8" width="30" height="4" fill="#e9d5ff"/><rect x="9" width="2.4" height="20" fill="#d4af37"/><rect y="8.8" width="30" height="2.4" fill="#d4af37"/>'
  + '<g fill="#d4af37" transform="translate(1.8 2.2) scale(.12) translate(-12 -12)"><path d="M16 37h32l2.6-16-9.3 7.2L32 16l-9.3 12.2L13.4 21z"/><rect x="16" y="39" width="32" height="4.4" rx="1.6"/>'
  + '<circle cx="32" cy="14.6" r="2.3"/><circle cx="13.2" cy="19.6" r="1.9"/><circle cx="50.8" cy="19.6" r="1.9"/></g></svg>';
function whoHTML() {
  const st = status();
  return `<span class="kd-acct"><small>${esc(t('Your status'))}</small><b><i class="kd-dot-${st}"></i>${esc(t({ citizen: 'Citizen', visa: 'Visa holder', visitor: 'Visitor' }[st]))}</b></span>
    <span class="kd-acct"><small>${esc(t('Royal Treasury'))}</small><b data-count="${K.me.coins}">${coins(K.me.coins)}</b></span>`;
}
function frame(s) {
  const link = (p, l) => `<li><button type="button" data-k="go" data-p="${p}">${esc(t(l))}</button></li>`;
  s.el.querySelector('.kd').innerHTML = `
    <div class="kd-gov">
      <div class="kd-wrap">${FLAG}<span>${esc(t('An official website of the Kingdom of ReTidl'))}</span>
        <button type="button" class="kd-how" data-k="how" aria-expanded="false">${esc(t('Here’s how you know'))}${mi('more', 18)}</button></div>
      <div class="kd-howbox" hidden><div class="kd-wrap">
        <div><b>${esc(t('Official websites use the royal crest'))}</b><span>${esc(t('Every page of the Royal Government shows the crest of Her Majesty Queen MingYue at the top.'))}</span></div>
        <div><b>${esc(t('This is a make-believe country'))}</b><span>${esc(t(DISCLAIMER))}. ${esc(t('Visas, ReIDs, flights and ReCoins are only for fun inside ReTidl.'))}</span></div>
      </div></div>
    </div>
    <div class="kd-disclaimer" role="note">${ICON.warn}<span>${esc(t(DISCLAIMER))}</span></div>
    <header class="kd-head"><div class="kd-wrap">
      <button type="button" class="kd-brand" data-k="go" data-p="home">${CREST(52)}<span><small>${esc(t("The Queen MingYue's Official"))}</small><b>${esc(t('Kingdom of ReTidl'))}</b></span></button>
      <span class="kd-who">${whoHTML()}</span>
      <button type="button" class="kd-exit" data-k="exit" aria-label="${esc(t('Back to ReTidl'))}" title="${esc(t('Back to ReTidl'))}">${mi('close', 22)}</button>
    </div></header>
    <nav class="kd-nav"><div class="kd-wrap">${PAGES.map(([p, label]) => `<button type="button" data-k="go" data-p="${p}" class="${p === s.page ? 'on' : ''}">${esc(t(label))}</button>`).join('')}<span class="kd-navbar"></span></div></nav>
    <main class="kd-main"></main>
    <footer class="kd-foot">
      <div class="kd-wrap kd-foot-cols">
        <div class="kd-foot-brand">${CREST(40)}<div><b>${esc(t("The Queen MingYue's Official Kingdom of ReTidl"))}</b><span>${esc(t('Moonlight Palace · ReTidl City · Crown Province'))}</span></div></div>
        <div><h4>${esc(t('Services'))}</h4><ul>${link('visa', 'Apply for a visa')}${link('citizen', 'Apply for citizenship')}${link('reid', 'ReID')}${link('family', 'Marriage and family')}${link('flights', 'Book a flight')}</ul></div>
        <div><h4>${esc(t('Government'))}</h4><ul>${link('gov', 'Government')}${link('map', 'Map of the kingdom')}${link('beauties', 'See the beauties')}</ul></div>
      </div>
      <div class="kd-wrap kd-foot-low"><span>© ${new Date().getFullYear()} ${esc(t('Royal Government of the Kingdom of ReTidl'))}</span><small>${esc(t(DISCLAIMER))}.</small></div>
    </footer>`;
  page(s);
  requestAnimationFrame(() => navBar(s));
}
/** the line under the open tab slides to it */
function navBar(s) {
  const on = s.el.querySelector('.kd-nav button.on'), bar = s.el.querySelector('.kd-navbar');
  if (!on || !bar) return;
  bar.style.width = on.offsetWidth + 'px';
  bar.style.transform = `translateX(${on.offsetLeft}px)`;
  on.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
}
function go(s, p) {
  s.page = p;
  s.el.querySelectorAll('.kd-nav button').forEach((b) => b.classList.toggle('on', b.dataset.p === (p === 'tree' || p === 'married' ? 'family' : p === 'colleges' || p === 'companies' ? 'visa' : p)));
  navBar(s);
  history.replaceState(null, '', '#kingdom' + (p === 'home' ? '' : '/' + p));
  page(s);
  s.el.querySelector('.kd')?.scrollTo?.({ top: 0 });
}
function refreshHead(s) {
  const who = s.el.querySelector('.kd-who');
  if (!who) return;
  who.innerHTML = whoHTML();
}
const CRUMB = { visa: 'Visa', citizen: 'Citizenship', reid: 'ReID', family: 'Family', tree: 'Family tree', married: 'Married couples', colleges: 'Colleges', companies: 'Companies', gov: 'Government', map: 'Map', flights: 'Flights', beauties: 'Beauties' };
function page(s) {
  const main = s.el.querySelector('.kd-main');
  const key = s.page + '/' + (s.page === 'flights' ? s.fl.step : s.page === 'tree' ? s.treeUser || '' : '') + (s.renew ? '/r' : '');
  const fresh = key !== s.lastKey;
  s.lastKey = key;
  main.innerHTML = `${s.page === 'home' ? '' : `<div class="kd-pagehead"><div class="kd-wrap"><nav class="kd-crumb"><button type="button" data-k="go" data-p="home">${esc(t('Home'))}</button><span>›</span><b>${esc(t(CRUMB[s.page]))}</b></nav></div></div>`}
    <div class="kd-wrap kd-page kd-p-${s.page}"></div>`;
  const host = main.querySelector('.kd-page');
  ({ home, visa, citizen, reid, family, tree, married, colleges, companies, gov, map, flights, beauties })[s.page](s, host);
  const head = main.querySelector('.kd-pagehead .kd-wrap');
  if (head) for (const sel of ['.kd-h1', '.kd-lead']) { const x = host.querySelector(':scope > ' + sel); if (x) head.append(x); }
  if (fresh) { host.classList.add('kd-enter'); main.querySelector('.kd-pagehead')?.classList.add('kd-enter'); }
}

// ------------------------------------------------------------------ Home
function home(s, host) {
  const st = status();
  const tiles = [['visa', 'Apply for a visa', 'Visit the kingdom for a week or a year.'], ['colleges', 'Study in the kingdom', 'Apply to a college and get a student visa.'], ['companies', 'Work in the kingdom', 'Get a job at a company and a work visa.'], ['citizen', 'Apply for citizenship', 'Become a citizen and get your ReID.'],
    ['reid', 'ReID', 'Your official ID card as a citizen.'], ['family', 'Marriage and family', 'Marry another citizen and adopt children.'], ['flights', 'Book a flight', 'Fly between every city with Royal Moon Airlines.'],
    ['map', 'Map of the kingdom', 'Every city, region and island.'], ['gov', 'Government', 'Meet the Queen and her officials.'], ['beauties', 'See the beauties', 'The most beautiful pins of the kingdom.']];
  const next = st === 'visitor' ? ['visa', 'Apply for a visa'] : st === 'visa' ? ['citizen', 'Apply for citizenship'] : ['reid', 'Show my ReID'];
  const arrow = mi('arrow', 18, 'kd-arrow');
  const news = [['Royal decree', 'The Royal March is the official anthem of the kingdom', 'Learn it by heart: it is now part of the citizenship test. Read it and sing along on the Government page.', 1],
    ['Royal decree', 'Lilac is now the official colour of every Monday', 'By order of Her Majesty Queen MingYue, everyone is asked to wear or pin something lilac on Mondays.', 2],
    ['Ministry of Transport', 'Royal Moon Airlines now flies to the UnRead Isles', 'New daily flights from ReTidl City. Royal Class passengers get a free book.', 6],
    ['Ministry of Education', 'Secretary Degeneres opens a new university in Kindness Valley', 'Its first lesson: be kind to one another.', 11]];
  host.innerHTML = `
    <section class="kd-hero">
      <div class="kd-hero-text">
        <span class="kd-eyebrow">${esc(t('Official portal of the Royal Government'))}</span>
        <h1>${esc(t('Welcome to the Kingdom of ReTidl'))}</h1>
        <p>${esc(t('Welcome, {name}. Here you can apply for a visa or citizenship, get your ReID, book flights and meet the government.', { name: name() }))}</p>
        <div class="kd-hero-btns"><button type="button" class="kd-btn start" data-k="go" data-p="${next[0]}">${esc(t(next[1]))}${arrow}</button>
          <button type="button" class="kd-btn line" data-k="go" data-p="flights">${esc(t('Book a flight'))}</button></div>
        <p class="kd-motto">“${esc(t('Pin, Clip, Rule.'))}”</p>
      </div>
      <aside class="kd-hero-card kd-st-${st}">
        <small>${esc(t('Your status'))}</small>
        <b class="kd-hero-st"><i class="kd-dot-${st}"></i>${esc(t({ citizen: 'Citizen of the Kingdom of ReTidl', visa: 'Visa holder', visitor: 'Visitor' }[st]))}</b>
        <span>${st === 'citizen' ? esc(t('Citizen number {n} · home city {c}', { n: K.me.citizen.number, c: cityName(K.me.citizen.city) })) : st === 'visa' ? esc(t('{type} {n} · valid until {d}', { type: t(VISA[K.me.visa.type][0]), n: K.me.visa.number, d: date(K.me.visa.until) })) : esc(t('You have no visa yet. Apply for one to fly in the kingdom.'))}</span>
        <hr><small>${esc(t('Royal Treasury'))}</small><b class="kd-hero-coins" data-count="${K.me.coins}">${coins(K.me.coins)}</b>
      </aside>
      <div class="kd-hero-crest" aria-hidden="true">${CREST(320)}</div>
    </section>
    <h2 class="kd-h2">${esc(t('Services'))}</h2>
    <div class="kd-tiles">${tiles.map(([p, a, b]) => `<button type="button" class="kd-tile" data-k="go" data-p="${p}"><span class="kd-tile-ic">${ICON[p]}</span><span class="kd-tile-t"><b>${esc(t(a))}${arrow}</b><span>${esc(t(b))}</span></span></button>`).join('')}</div>
    <div class="kd-two">
      <section><h2 class="kd-h2">${esc(t('News from the Palace'))}</h2>
        ${news.map(([tag, h, p, ago]) => `<article class="kd-news"><div class="kd-news-meta"><span class="kd-tag">${esc(t(tag))}</span><time>${esc(date(Date.now() - ago * 864e5))}</time></div><b>${esc(t(h))}</b><p>${esc(t(p))}</p></article>`).join('')}
      </section>
      <section><h2 class="kd-h2">${esc(t('The kingdom in numbers'))}</h2>
        <div class="kd-stats">
          <div><b data-count="${K.stats.citizens}">${K.stats.citizens.toLocaleString()}</b><span>${esc(t('citizens'))}</span></div>
          <div><b data-count="${K.stats.visas}">${K.stats.visas.toLocaleString()}</b><span>${esc(t('visas given'))}</span></div>
          <div><b data-count="${K.cities.length}">${K.cities.length}</b><span>${esc(t('cities'))}</span></div>
          <div><b data-count="${K.stats.flights}">${K.stats.flights.toLocaleString()}</b><span>${esc(t('flights booked'))}</span></div>
        </div>
        <div class="kd-gov-mini"><h3>${esc(t('Your government'))}</h3>${K.officials.map((o) => `<button type="button" data-k="go" data-p="gov" title="${esc(o.name)}">${o.photo ? `<img src="${esc(o.photo)}" alt="">` : `<span>${esc(initials(o.name))}</span>`}</button>`).join('')}</div>
      </section>
    </div>`;
}
const initials = (n) => n.split(/[\s·]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('');

// ------------------------------------------------------------------ Visa
function visaSticker(v) {
  const mrz = `V<RTD${(S.me.username || '').toUpperCase().replace(/[^A-Z0-9]/g, '<').padEnd(20, '<').slice(0, 20)}<<<<<<<<<<<<<<<<<<<`.slice(0, 44);
  const mrz2 = `${v.number.replace(/-/g, '')}<RTD${new Date(v.until).toISOString().slice(2, 10).replace(/-/g, '')}<${v.type.toUpperCase()}`.padEnd(44, '<').slice(0, 44);
  return `<div class="kd-visa-card">
    <div class="kd-visa-top">${CREST(34)}<b>${esc(t('KINGDOM OF RETIDL · VISA'))}</b><span class="kd-stamp">${STAMP({ by: v.stampedBy, at: v.at })}</span></div>
    <div class="kd-visa-body">
      <img class="kd-photo" src="${esc(avatarUrl(S.me))}" alt="">
      <dl>
        <div><dt>${esc(t('Name'))}</dt><dd>${esc(name())}</dd></div>
        <div><dt>${esc(t('Visa type'))}</dt><dd>${esc(t(VISA[v.type][0]))}</dd></div>
        <div><dt>${esc(t('Visa number'))}</dt><dd>${esc(v.number)}</dd></div>
        <div><dt>${esc(t('Port of entry'))}</dt><dd>${esc(cityName(v.city))}</dd></div>
        ${v.place ? `<div class="wide"><dt>${esc(t(v.type === 'work' ? 'Employer' : 'College'))}</dt><dd>${esc(t(v.place))} · ${esc(t(v.role))}</dd></div>` : ''}
        <div><dt>${esc(t('Issued'))}</dt><dd>${esc(date(v.at))}</dd></div>
        <div><dt>${esc(t('Valid until'))}</dt><dd>${esc(date(v.until))}</dd></div>
      </dl>
    </div>
    <div class="kd-mrz">${esc(mrz)}<br>${esc(mrz2)}</div>
  </div>`;
}
/** an application that waits for the royal stamp, or one that was refused */
function appBox(a) {
  if (!a || a.status === 'approved') return '';
  if (a.status === 'pending') return `<div class="kd-note wait">${ICON.gov}<div><b>${esc(t('Application {id} is waiting for the royal stamp', { id: a.id }))}</b>
    <span>${esc(t('Sent on {d}. A member of the Royal Government reads every application and stamps it by hand. You will be told here when it is answered.', { d: date(a.at) }))}</span>
    <blockquote class="kd-appnote">${esc(a.note)}</blockquote>
    <div class="kd-row"><button type="button" class="kd-btn small ghost" data-k="withdraw" data-id="${esc(a.id)}">${esc(t('Withdraw application'))}</button></div></div></div>`;
  return `<div class="kd-note bad">${ICON.warn}<div><b>${esc(t('Application {id} was not accepted', { id: a.id }))}</b><span>${esc(a.reason)}</span><span>${esc(t('You can change your answers and apply again.'))}</span></div></div>`;
}
const noteField = (n) => `<fieldset><legend>${esc(t(n))}</legend>
  <p class="kd-hint">${esc(t('Your application is only complete with a personal note. Tell the Royal Government who you are and why they should say yes. Staff read it before they stamp your application.'))}</p>
  <label class="kd-field"><span>${esc(t('Your note (at least 30 characters)'))}</span><textarea class="kd-in" name="note" rows="4" minlength="30" maxlength="1000" required></textarea></label>
</fieldset>`;
/** the four visa types: student, work and royal are locked until they have an admission letter, a contract or an invitation */
function visaChoices(v, wish) {
  const sc = K.me.school, jb = K.me.job, inv = K.me.invite;
  const need = {
    tourist: null,
    student: sc ? ['ok', t('Admission letter: {p} at {c}', { p: t(sc.program), c: t(collegeOf(sc.college)?.name || '') })] : ['lock', t('Apply to a college first.'), 'colleges', t('See the colleges')],
    work: jb ? ['ok', t('Work contract: {j} at {c}', { j: t(jb.job), c: t(companyOf(jb.company)?.name || '') })] : ['lock', t('Get a job at a company first.'), 'companies', t('See the companies')],
    royal: inv ? ['ok', t('Invited by the Queen')] : ['lock', t('Only by invitation of the Queen.')],
  };
  const ok = (k) => k && VISA[k] && (!need[k] || need[k][0] === 'ok');
  const want = ok(wish) ? wish : ok(v?.type) ? v.type : 'tourist';
  return Object.entries(VISA).map(([k, [a, b]]) => {
    const n = need[k], locked = n && n[0] === 'lock';
    return `<label class="kd-choice ${locked ? 'locked' : ''}"><input type="radio" name="type" value="${k}" ${want === k ? 'checked' : ''} ${locked ? 'disabled' : ''}><span><b>${locked ? ICON.lock : ''}${esc(t(a))}</b><small>${esc(t(b))}</small>
      ${n ? `<em class="kd-need ${n[0]}">${esc(n[1])}</em>${n[2] ? `<button type="button" class="kd-btn small ghost" data-k="go" data-p="${n[2]}">${esc(n[3])}</button>` : ''}` : ''}</span></label>`;
  }).join('');
}
function visa(s, host) {
  const v = K.me.visa;
  if (K.me.citizen) {
    host.innerHTML = `<h1 class="kd-h1">${esc(t('Visa'))}</h1><div class="kd-note ok">${ICON.citizen}<div><b>${esc(t('You are a citizen'))}</b><span>${esc(t('Citizens of the Kingdom of ReTidl don’t need a visa. Your ReID is all you need.'))}</span></div></div>
      <button type="button" class="kd-btn" data-k="go" data-p="reid">${esc(t('Show my ReID'))}</button>`;
    return;
  }
  const app = K.me.apps?.visa;
  if (app?.status === 'pending') {
    host.innerHTML = `<h1 class="kd-h1">${esc(t('Your visa application'))}</h1>${appBox(app)}${v ? visaSticker(v) : ''}`;
    return;
  }
  if (v && !s.renew) {
    host.innerHTML = `<h1 class="kd-h1">${esc(t('Your visa'))}</h1>
      <p class="kd-lead">${esc(t('Your visa has been approved by the Ministry of State. Show it at the airport when you fly.'))}</p>${app?.status === 'rejected' ? appBox(app) : ''}
      ${visaSticker(v)}
      <div class="kd-row"><button type="button" class="kd-btn" data-k="go" data-p="citizen">${esc(t('Apply for citizenship'))}</button><button type="button" class="kd-btn ghost" data-k="renew">${esc(t('Apply for a new visa'))}</button></div>
      <div class="kd-services" style="margin-top:20px">${homeBox()}</div>`;
    return;
  }
  host.innerHTML = `<h1 class="kd-h1">${esc(t('Apply for a visa'))}</h1>
    <p class="kd-lead">${esc(t('Fill in the form below. A member of the Royal Government reads every application and stamps it by hand.'))}</p>
    ${appBox(app)}
    <form class="kd-form" data-kf="visa">
      <fieldset><legend>${esc(t('1. Type of visa'))}</legend>
        <div class="kd-choices">${visaChoices(v, s.wantType)}</div>
      </fieldset>
      <fieldset><legend>${esc(t('2. Your trip'))}</legend>
        <div class="kd-grid2">
          <label class="kd-field"><span>${esc(t('Full name'))}</span><input class="kd-in" value="${esc(name())}" disabled></label>
          <label class="kd-field"><span>${esc(t('Length of stay'))}</span><select class="kd-in" name="stay">${sel(K.stays.map((d) => [String(d), d === 365 ? t('1 year') : t('{n} days', { n: d })]), String(v?.stay || 30))}</select></label>
          <label class="kd-field"><span>${esc(t('City of arrival'))}</span><select class="kd-in" name="city">${cityOpts(v?.city || 'RTC')}</select></label>
        </div>
        <label class="kd-field"><span>${esc(t('Why are you visiting the kingdom?'))}</span><textarea class="kd-in" name="purpose" rows="3" maxlength="300" placeholder="${esc(t('For example: to see the lilac fields and meet JiaFei.'))}"></textarea></label>
      </fieldset>
      ${noteField('3. Note to the Crown')}
      <fieldset><legend>${esc(t('4. Declaration'))}</legend>
        <label class="kd-check"><input type="checkbox" name="pin"><span>${esc(t('I promise to pin at least one beautiful thing during my stay.'))}</span></label>
        <label class="kd-check"><input type="checkbox" name="honest"><span>${esc(t('I confirm that my answers are true.'))}</span></label>
      </fieldset>
      <div class="kd-row"><button class="kd-btn">${esc(t('Submit application'))}</button>${v ? `<button type="button" class="kd-btn ghost" data-k="unrenew">${esc(t('Cancel'))}</button>` : ''}</div>
    </form>`;
}

// ------------------------------------------------------------------ Colleges and companies
/** one page for both: the places, the letter or contract they have, and the form to apply */
function placesPage(s, host, kind) {
  const col = kind === 'colleges', list = col ? K.colleges : K.companies, mine = col ? K.me.school : K.me.job;
  const items = (p) => (col ? p.programs : p.jobs);
  const T = col
    ? { h: 'Colleges of the Kingdom', lead: 'Study at a college of the Kingdom of ReTidl. Apply with a letter: the admissions office answers right away. You join the college’s own server, and with your admission letter you can apply for a student visa.', items: 'Programs', apply: 'Apply to this college', form: 'Apply to a college', pick: 'What do you want to study?', letter: 'Your letter to the admissions office (at least 30 characters)', ph: 'Tell them who you are and why you want to study there.', send: 'Send my application', doc: 'Admission letter', docText: '{name} is accepted at {place} to study {role}.', num: 'Student number', leave: 'Leave this college', next: 'Apply for a student visa', vt: 'student' }
    : { h: 'Companies of the Kingdom', lead: 'Work at a company of the Kingdom of ReTidl. Apply with a cover letter: the company answers right away. With your work contract you can apply for a work visa.', items: 'Jobs', apply: 'Apply to this company', form: 'Apply for a job', pick: 'Which job do you want?', letter: 'Your cover letter (at least 30 characters)', ph: 'Tell them who you are and why you would be great at this job.', send: 'Send my application', doc: 'Work contract', docText: '{name} is hired by {place} as {role}.', num: 'Contract number', leave: 'Quit this job', next: 'Apply for a work visa', vt: 'work' };
  const card = (p) => `<article class="kd-place ${mine && (mine.college || mine.company) === p.id ? 'mine' : ''}">
    ${p.photo ? `<img class="kd-place-photo" src="${photo(p.photo, 640, 360)}" alt="" loading="lazy">` : ''}
    <div class="kd-place-top"><span class="kd-place-ic">${ICON[kind]}</span><div><b>${esc(t(p.name))}</b><small>${esc(cityName(p.city))}</small></div></div>
    <p>${esc(t(col ? p.motto : p.about))}</p>
    <small class="kd-place-l">${esc(t(T.items))}</small><ul>${items(p).map((x) => `<li>${esc(t(x))}</li>`).join('')}</ul>
    ${mine ? '' : `<button type="button" class="kd-btn small ghost" data-k="pick" data-id="${esc(p.id)}">${esc(t(T.apply))}</button>`}</article>`;
  let top = '';
  if (mine) {
    const p = list.find((x) => x.id === (mine.college || mine.company)), role = mine.program || mine.job;
    const hasVisa = K.me.visa?.type === T.vt || (K.me.apps?.visa?.status === 'pending' && K.me.apps.visa.data?.type === T.vt);
    top = `<div class="kd-letter">${p?.photo ? `<img class="kd-letter-photo" src="${photo(p.photo, 1200, 360)}" alt="">` : ''}
      <div class="kd-letter-head">${CREST(46)}<div><small>${esc(t(p?.name || ''))}</small><b>${esc(t(T.doc))}</b></div></div>
      <p>${esc(t(T.docText, { name: name(), place: t(p?.name || ''), role: t(role) }))}</p>
      <dl><div><dt>${esc(t(T.num))}</dt><dd>${esc(mine.number)}</dd></div><div><dt>${esc(t('Since'))}</dt><dd>${esc(date(mine.at))}</dd></div><div><dt>${esc(t('City'))}</dt><dd>${esc(cityName(p?.city))}</dd></div></dl>
      <span class="kd-letter-stamp">${STAMP({ at: mine.at, word: 'ACCEPTED' })}</span></div>
      <div class="kd-row">${col && mine.serverId ? `<button type="button" class="kd-btn" data-k="schoolServer" data-id="${esc(mine.serverId)}">${ICON.colleges}${esc(t('Open the college server'))}</button>` : ''}${!K.me.citizen && !hasVisa ? `<button type="button" class="kd-btn" data-k="renewVisa" data-type="${T.vt}">${esc(t(T.next))}</button>` : ''}<button type="button" class="kd-btn ghost" data-k="${col ? 'leaveSchool' : 'quitJob'}">${esc(t(T.leave))}</button></div>`;
  }
  host.innerHTML = `<h1 class="kd-h1">${esc(t(T.h))}</h1><p class="kd-lead">${esc(t(T.lead))}</p>${top}
    <div class="kd-places">${list.map(card).join('')}</div>
    ${mine ? '' : `<form class="kd-form" data-kf="${col ? 'enroll' : 'hire'}" id="kd-placeform"><fieldset><legend>${esc(t(T.form))}</legend>
      <label class="kd-field"><span>${esc(t(T.pick))}</span><select class="kd-in" name="what">${list.map((p) => `<optgroup label="${esc(t(p.name))}">${items(p).map((x) => `<option value="${esc(p.id + '|' + x)}"${s.pick === p.id && x === items(p)[0] ? ' selected' : ''}>${esc(t(x))}</option>`).join('')}</optgroup>`).join('')}</select></label>
      <label class="kd-field"><span>${esc(t(T.letter))}</span><textarea class="kd-in" name="letter" rows="4" minlength="30" maxlength="1000" placeholder="${esc(t(T.ph))}" required></textarea></label>
      <div class="kd-row"><button class="kd-btn">${esc(t(T.send))}</button></div></fieldset></form>`}`;
}
const colleges = (s, host) => placesPage(s, host, 'colleges');
const companies = (s, host) => placesPage(s, host, 'companies');

// ------------------------------------------------------------------ Citizenship
function citizen(s, host) {
  if (K.me.citizen) {
    host.innerHTML = `<h1 class="kd-h1">${esc(t('Citizenship'))}</h1>
      <div class="kd-note ok">${ICON.citizen}<div><b>${esc(t('You are a citizen of the Kingdom of ReTidl'))}</b><span>${esc(t('Citizen number {n} · since {d}', { n: K.me.citizen.number, d: date(K.me.citizen.at) }))}</span></div></div>
      <button type="button" class="kd-btn" data-k="go" data-p="reid">${esc(t('Show my ReID'))}</button>
      ${services()}`;
    return;
  }
  const app = K.me.apps?.citizen;
  if (app?.status === 'pending') {
    host.innerHTML = `<h1 class="kd-h1">${esc(t('Your citizenship application'))}</h1>${appBox(app)}`;
    return;
  }
  if (!K.me.visa) {
    host.innerHTML = `<h1 class="kd-h1">${esc(t('Apply for citizenship'))}</h1>
      <div class="kd-note">${ICON.warn}<div><b>${esc(t('You need a visa first'))}</b><span>${esc(t('Only people with a visa can apply for citizenship. It takes less than a minute.'))}</span></div></div>
      <button type="button" class="kd-btn" data-k="go" data-p="visa">${esc(t('Apply for a visa'))}</button>`;
    return;
  }
  if (K.me.visa.type === 'tourist') {
    host.innerHTML = `<h1 class="kd-h1">${esc(t('Apply for citizenship'))}</h1>
      <div class="kd-note">${ICON.warn}<div><b>${esc(t('A tourist visa can’t lead to citizenship'))}</b><span>${esc(t('To become a citizen you need a student visa (study at a college), a work visa (work at a company) or a royal guest visa (by invitation of the Queen).'))}</span></div></div>
      <div class="kd-row"><button type="button" class="kd-btn" data-k="go" data-p="colleges">${ICON.colleges}${esc(t('Study in the kingdom'))}</button><button type="button" class="kd-btn" data-k="go" data-p="companies">${ICON.companies}${esc(t('Work in the kingdom'))}</button></div>`;
    return;
  }
  host.innerHTML = `<h1 class="kd-h1">${esc(t('Apply for citizenship'))}</h1>
    <p class="kd-lead">${esc(t('Citizens get a ReID card, a Citizenship ID and a gift of {c} from the Royal Treasury.', { c: coins(2500) }))}</p>
    ${appBox(app)}
    <form class="kd-form" data-kf="citizen">
      <fieldset><legend>${esc(t('1. Your home city'))}</legend>
        <label class="kd-field"><span>${esc(t('Where will you live?'))}</span><select class="kd-in" name="city">${cityOpts(K.me.visa.city)}</select></label>
      </fieldset>
      <fieldset><legend>${esc(t('2. Citizenship test'))}</legend>
        <p class="kd-hint">${esc(t('All the answers are on the Government and Map pages.'))}</p>
        ${K.quiz.map((q, i) => `<div class="kd-q"><b>${i + 1}. ${esc(t(q.q))}</b>${q.a.map((a, j) => `<label class="kd-check"><input type="radio" name="q${i}" value="${j}"><span>${esc(t(a))}</span></label>`).join('')}</div>`).join('')}
      </fieldset>
      <fieldset><legend>${esc(t('3. Oath of Loyalty'))}</legend>
        <blockquote class="kd-oath">${esc(t('I swear to be loyal to Her Majesty Queen MingYue, to respect the laws of the Kingdom of ReTidl, to be kind to my fellow citizens and to pin beautiful things.'))}</blockquote>
        <label class="kd-check"><input type="checkbox" name="oath"><span>${esc(t('I take the Oath of Loyalty.'))}</span></label>
      </fieldset>
      ${noteField('4. Note to the Crown')}
      <button class="kd-btn gold">${esc(t('Send my application'))}</button>
    </form>`;
}

/** where they live in the kingdom, and whether their ReTidl profile shows it */
function homeBox() {
  if (!K.me.citizen && !K.me.visa) return '';
  return `<form class="kd-form kd-service kd-home" data-kf="home"><h3>${ICON.home}${esc(t('Where I live'))}</h3>
    <p>${esc(t('Your ReTidl profile shows your Kingdom status and the city you live in.'))}</p>
    <label class="kd-field"><span>${esc(t('City'))}</span><select class="kd-in" name="city">${cityOpts(K.me.home || 'RTC')}</select></label>
    <label class="kd-check"><input type="checkbox" name="show" ${K.me.showOnProfile !== false ? 'checked' : ''}><span>${esc(t('Show it on my ReTidl profile'))}</span></label>
    <button class="kd-btn">${esc(t('Save'))}</button></form>`;
}
/** what a citizen can do with their Citizenship ID */
function services() {
  const c = K.me.citizen, a = K.me.allowance || {}, ready = !a.next || Date.now() >= a.next;
  return `<h2 class="kd-h2">${esc(t('Citizen services'))}</h2>
    <div class="kd-cidcard"><small>${esc(t('Your Citizenship ID'))}</small><b>${esc(c.cid || '')}</b><span>${esc(t('Keep it to yourself. Citizen services ask for it, the same way a real government website asks for your ID number.'))}</span></div>
    <div class="kd-services">
      <form class="kd-form kd-service" data-kf="allowance"><h3>${ICON.reid}${esc(t('Royal Allowance'))}</h3>
        <p>${esc(t('Every citizen can collect {c} from the Royal Treasury once a week.', { c: coins(a.amount || 300) }))}</p>
        ${ready ? `<label class="kd-field"><span>${esc(t('Citizenship ID'))}</span><input class="kd-in" name="cid" placeholder="RC-0000-0000" autocomplete="off" required></label>
          <button class="kd-btn">${esc(t('Collect {c}', { c: coins(a.amount || 300) }))}</button>`
          : `<p class="kd-hint">${esc(t('Collected. The next one is ready on {d}.', { d: date(a.next) }))}</p>`}
      </form>
      ${homeBox()}
      <div class="kd-service"><h3>${ICON.flights}${esc(t('Citizen fares'))}</h3><p>${esc(t('Type your Citizenship ID when you pay for a flight and get 20% off.'))}</p>
        <button type="button" class="kd-btn ghost" data-k="go" data-p="flights">${esc(t('Book a flight'))}</button></div>
    </div>`;
}

// ------------------------------------------------------------------ ReID
const MRZ = (c) => {
  const n = (S.me.username || '').toUpperCase().replace(/[^A-Z0-9]/g, '<');
  const issued = new Date(c.at), until = new Date(c.at); until.setFullYear(until.getFullYear() + 10);
  const d = (x) => x.toISOString().slice(2, 10).replace(/-/g, '');
  return [`IDRTD${c.number}<<<<<<<<<<<<<<<<<<<<<<<<<`.slice(0, 30), `${d(issued)}0X${d(until)}9RTD<<<<<<<<<<<`.slice(0, 30), `${n}<<${c.city}`.padEnd(30, '<').slice(0, 30)];
};
function reid(s, host) {
  const c = K.me.citizen;
  if (!c) {
    host.innerHTML = `<h1 class="kd-h1">${esc(t('ReID'))}</h1>
      <p class="kd-lead">${esc(t('ReID is the official ID card of the Kingdom of ReTidl. Every citizen gets one.'))}</p>
      <div class="kd-reid kd-reid-sample">${reidFront({ number: 'RT000000000', city: 'RTC', at: Date.now() }, true)}</div>
      <div class="kd-note">${ICON.warn}<div><b>${esc(t('Only citizens have a ReID'))}</b><span>${esc(t(K.me.visa ? 'You have a visa. Apply for citizenship to get your ReID.' : 'Get a visa, then apply for citizenship to get your ReID.'))}</span></div></div>
      <button type="button" class="kd-btn" data-k="go" data-p="${K.me.visa ? 'citizen' : 'visa'}">${esc(t(K.me.visa ? 'Apply for citizenship' : 'Apply for a visa'))}</button>`;
    return;
  }
  host.innerHTML = `<h1 class="kd-h1">${esc(t('My ReID'))}</h1>
    <p class="kd-lead">${esc(t('Tap the card to see the back.'))}</p>
    <div class="kd-reid" data-k="flip"><div class="kd-reid-in"><div class="kd-reid-front">${reidFront(c)}</div><div class="kd-reid-back">${reidBack(c)}</div></div></div>
    <div class="kd-row"><button type="button" class="kd-btn" data-k="download">${esc(t('Download picture'))}</button><button type="button" class="kd-btn ghost" data-k="flip">${esc(t('Turn over'))}</button></div>`;
}
function reidFront(c, sample = false) {
  const until = new Date(c.at); until.setFullYear(until.getFullYear() + 10);
  return `<div class="kd-id-face">
    <div class="kd-id-top">${CREST(30)}<div><b>${esc(t('KINGDOM OF RETIDL'))}</b><small>${esc(t('ReID · Royal Identity Card'))}</small></div><span class="kd-chip"></span></div>
    <div class="kd-id-body">
      <div class="kd-id-photo"><img src="${esc(sample ? '/avatars/default-0.png' : avatarUrl(S.me))}" alt=""></div>
      <dl>
        <div class="w"><dt>${esc(t('Name'))}</dt><dd>${esc(sample ? t('Your name') : name())}</dd></div>
        <div><dt>${esc(t('Citizen no.'))}</dt><dd>${esc(c.number)}</dd></div>
        <div><dt>${esc(t('Nationality'))}</dt><dd>${esc(t('ReTidlian'))}</dd></div>
        <div><dt>${esc(t('Home city'))}</dt><dd>${esc(cityName(c.city))}</dd></div>
        <div><dt>${esc(t('Username'))}</dt><dd>@${esc(sample ? 'you' : S.me.username)}</dd></div>
        <div><dt>${esc(t('Issued'))}</dt><dd>${esc(date(c.at))}</dd></div>
        <div><dt>${esc(t('Expires'))}</dt><dd>${esc(date(until.getTime()))}</dd></div>
      </dl>
    </div>
    <div class="kd-id-sign">${esc(sample ? t('Your name') : name())}</div>
    <div class="kd-holo">${CREST(54)}</div>
    ${sample ? `<div class="kd-id-sample">${esc(t('SAMPLE'))}</div>` : ''}
  </div>`;
}
function reidBack(c) {
  return `<div class="kd-id-face kd-id-backface">
    <div class="kd-id-back-top"><span>${esc(t('Address'))}</span><b>${esc(cityName(c.city))}, ${esc(t(city(c.city)?.region || ''))}</b><span>${esc(t('Citizenship ID'))}</span><b>${esc(c.cid || '')}</b></div>
    <div class="kd-id-back-mid">${barcode(c.number, 220, 44)}<div class="kd-seal">${CREST(46)}<small>${esc(t('Seal of the Queen'))}</small></div></div>
    <p>${esc(t('This card belongs to the Royal Government of the Kingdom of ReTidl. If found, please return it to any Royal Moon Airlines desk.'))}</p>
    <div class="kd-mrz">${MRZ(c).map(esc).join('<br>')}</div>
  </div>`;
}
/** the ReID as a picture (drawn on a canvas, so it can be saved) */
async function downloadReid() {
  const c = K.me.citizen;
  const W = 1012, H = 638, cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const r = (x, y, w, h, rad) => { g.beginPath(); g.roundRect(x, y, w, h, rad); };
  const bg = '#f7f4fb';
  r(0, 0, W, H, 36); g.fillStyle = bg; g.fill();
  g.save(); g.clip();
  g.globalAlpha = 0.09;
  for (let i = 0; i < 14; i++) { g.beginPath(); g.arc(W - 160, H - 120, 40 + i * 32, 0, Math.PI * 2); g.lineWidth = 2; g.strokeStyle = '#3b1a6e'; g.stroke(); }
  for (let y = 120; y < H; y += 14) { g.beginPath(); for (let x = 0; x <= W; x += 8) g.lineTo(x, y + Math.sin(x / 38 + y / 50) * 5); g.lineWidth = 1; g.strokeStyle = '#3b1a6e'; g.stroke(); }
  g.globalAlpha = 1;
  g.fillStyle = '#3b1a6e'; g.fillRect(0, 0, W, 112); g.fillStyle = '#d4af37'; g.fillRect(0, 112, W, 5);
  g.restore();
  const crest = new Image();
  crest.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(CREST(64).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '));
  const photo = new Image();
  photo.src = avatarUrl(S.me);
  await Promise.all([crest, photo].map((im) => new Promise((ok) => { im.onload = ok; im.onerror = ok; })));
  try { g.drawImage(crest, 32, 22, 70, 70); } catch { /* */ }
  g.fillStyle = '#fff'; g.font = '700 34px Georgia, serif'; g.fillText(t('KINGDOM OF RETIDL'), 120, 58);
  g.font = '500 20px system-ui, sans-serif'; g.fillStyle = '#e4d9f5'; g.fillText(t('ReID · Royal Identity Card'), 120, 88);
  r(W - 130, 30, 90, 62, 12); g.fillStyle = '#d4af37'; g.fill();
  r(40, 140, 230, 290, 18); g.save(); g.clip();
  try { g.drawImage(photo, 40, 140, 230, 290); } catch { g.fillStyle = '#ddd'; g.fillRect(40, 140, 230, 290); }
  g.restore();
  const field = (label, value, x, y) => { g.fillStyle = '#6b5b95'; g.font = '600 16px system-ui, sans-serif'; g.fillText(label.toUpperCase(), x, y); g.fillStyle = '#1e1336'; g.font = '700 26px system-ui, sans-serif'; g.fillText(value, x, y + 32); };
  const until = new Date(c.at); until.setFullYear(until.getFullYear() + 10);
  field(t('Name'), name().slice(0, 32), 300, 160);
  field(t('Citizen no.'), c.number, 300, 240); field(t('Nationality'), t('ReTidlian'), 640, 240);
  field(t('Home city'), cityName(c.city), 300, 320); field(t('Username'), '@' + S.me.username, 640, 320);
  field(t('Issued'), date(c.at), 300, 400); field(t('Expires'), date(until.getTime()), 640, 400);
  g.fillStyle = '#3b1d77'; g.font = 'italic 32px "Brush Script MT", "Segoe Script", cursive'; g.fillText(name().slice(0, 28), 44, 484);
  g.fillStyle = 'rgba(255,255,255,.65)'; g.fillRect(0, H - 120, W, 120);
  g.fillStyle = '#1e1336'; g.font = '600 24px ui-monospace, Consolas, monospace';
  MRZ(c).forEach((l, i) => g.fillText(l, 44, H - 82 + i * 30));
  g.fillStyle = '#6b5b95'; g.font = '500 14px system-ui, sans-serif'; g.fillText(t(DISCLAIMER), W - 20 - g.measureText(t(DISCLAIMER)).width, 128);
  const a = document.createElement('a');
  a.href = cv.toDataURL('image/png');
  a.download = `ReID-${c.number}.png`;
  a.click();
}

// ------------------------------------------------------------------ Marriage and family
const who = (u) => (u ? u.displayName || u.username : '?');
function family(s, host) {
  host.innerHTML = `<h1 class="kd-h1">${esc(t('Marriage and family'))}</h1>
    <p class="kd-lead">${esc(t('Marry another citizen and adopt children. The Royal Registry stamps every marriage and adoption and gives you an official certificate.'))}</p>`;
  host.innerHTML += `<button type="button" class="kd-btn ghost kd-married-btn" data-k="go" data-p="married">${ICON.favorite}${esc(t('See who is married'))}</button>`;
  host.innerHTML += adoptAsksBox() + parentsBox();
  const treeBox = `<h2 class="kd-h2 kd-h2ic">${ICON.tree}${esc(t('Family tree'))}</h2><div class="kd-tree" data-tree-of="${esc(S.me.id)}"><p class="kd-hint">${esc(t('Loading…'))}</p></div>`;
  if (!K.me.citizen) {
    host.innerHTML += `<div class="kd-note">${ICON.warn}<div><b>${esc(t('Only citizens can marry and adopt'))}</b><span>${esc(t('Become a citizen of the Kingdom of ReTidl first.'))}</span></div></div>
      <button type="button" class="kd-btn" data-k="go" data-p="${K.me.visa ? 'citizen' : 'visa'}">${esc(t(K.me.visa ? 'Apply for citizenship' : 'Apply for a visa'))}</button>${treeBox}`;
    return drawTree(s, host.querySelector('.kd-tree'), S.me.id);
  }
  host.innerHTML += `<h2 class="kd-h2 kd-h2ic">${ICON.favorite}${esc(t('Marriage'))}</h2>${marriageBox()}
    <h2 class="kd-h2 kd-h2ic">${ICON.family}${esc(t('Children'))}</h2>${childrenBox()}${treeBox}`;
  drawTree(s, host.querySelector('.kd-tree'), S.me.id);
}
function adoptAsksBox() {
  return (K.me.adoptAsks || []).map((a) => `<div class="kd-note wait kd-proposal">${ICON.family}<div><b>${esc(t('{name} wants to adopt you', { name: who(a.from) }))}</b>
    <span>${esc(t('Parents: {names}', { names: a.parents.map(who).join(' & ') }))} · ${esc(date(a.at))}</span><blockquote class="kd-appnote">${esc(a.note)}</blockquote>
    <span>${esc(t('If you say yes, the Royal Government stamps it and they become your parents in the Kingdom of ReTidl. You can leave the family at any time.'))}</span>
    <div class="kd-row"><button type="button" class="kd-btn start small" data-k="adoptans" data-id="${esc(a.id)}" data-yes="1">${esc(t('Say yes'))}</button><button type="button" class="kd-btn ghost small" data-k="adoptans" data-id="${esc(a.id)}">${esc(t('Decline'))}</button></div></div></div>`).join('');
}
function parentsBox() {
  const ps = K.me.parents || [], c = K.me.adoptedAs;
  if (!ps.length || !c) return '';
  return `<div class="kd-family-card">${ICON.family}<div><small>${esc(t('Your parents'))}</small><b>${esc(ps.map(who).join(' & '))}</b>
    <span>${esc(t('Adopted {d}', { d: date(c.at) }))} · ${esc(t('Certificate no. {n}', { n: c.number }))}</span>
    <div class="kd-row"><button type="button" class="kd-btn small" data-k="cert" data-cert="a">${ICON.cert}${esc(t('Adoption certificate'))}</button><button type="button" class="kd-btn small ghost" data-k="leave">${esc(t('Leave this family'))}</button></div></div></div>`;
}
// ------------------------------------------------------------------ Married couples (the marriage register)
function married(s, host) {
  host.innerHTML = `<h1 class="kd-h1">${esc(t('Married couples'))}</h1><p class="kd-lead">${esc(t('Everyone who is married in the Kingdom of ReTidl, newest first. Tap someone to see their family tree.'))}</p>
    <input class="kd-in kd-msearch" type="search" placeholder="${esc(t('Search by name'))}" aria-label="${esc(t('Search by name'))}">
    <div class="kd-married"><p class="kd-hint">${esc(t('Loading…'))}</p></div>
    <p class="kd-hint kd-small">${esc(t('People who keep their Kingdom status private are not listed.'))}</p>`;
  const box = host.querySelector('.kd-married'), q = host.querySelector('.kd-msearch');
  req('kd:married').then((r) => {
    if (!box.isConnected) return;
    if (r.error) { box.innerHTML = `<p class="kd-hint">${esc(t(r.error))}</p>`; return; }
    const person = (u) => `<button type="button" class="kd-mperson" data-k="tree" data-id="${esc(u.id)}">${avatar(u, 44, { frame: false })}<b data-nt>${esc(who(u))}</b><small>@${esc(u.username || '')}</small></button>`;
    const card = (c) => `<div class="kd-mcouple" data-names="${esc([c.a, c.b].map((u) => (who(u) + ' ' + (u.username || '')).toLowerCase()).join(' '))}">
      <div class="kd-mpair">${person(c.a)}<span class="kd-theart">${ICON.favorite}</span>${person(c.b)}</div>
      <span class="kd-mmeta">${esc(t('Since {d} · {city} · certificate {n}', { d: date(c.marriedAt), city: cityName(c.city), n: c.number }))}${c.kids ? ' · ' + esc(c.kids === 1 ? t('1 child') : t('{n} children', { n: c.kids })) : ''}</span></div>`;
    box.innerHTML = r.couples.length ? `<p class="kd-hint">${esc(t('{n} married couples', { n: r.total }))}</p>${r.couples.map(card).join('')}<p class="kd-hint kd-mnone" hidden>${esc(t('Nobody by that name is married.'))}</p>`
      : `<p class="kd-hint">${esc(t('Nobody is married yet.'))}</p>`;
    q.oninput = () => {
      const v = q.value.trim().toLowerCase().replace(/^@/, '');
      let shown = 0;
      box.querySelectorAll('.kd-mcouple').forEach((el) => { const on = !v || el.dataset.names.includes(v); el.hidden = !on; shown += on; });
      const none = box.querySelector('.kd-mnone'); if (none) none.hidden = shown > 0;
    };
  });
}
// ------------------------------------------------------------------ Family tree
function tree(s, host) {
  host.innerHTML = `<h1 class="kd-h1">${esc(t('Family tree'))}</h1><p class="kd-lead">${esc(t('Every generation of the family, as far up and as far down as it goes. Tap someone to see their family.'))}</p>
    <div class="kd-tree"><p class="kd-hint">${esc(t('Loading…'))}</p></div>`;
  drawTree(s, host.querySelector('.kd-tree'), s.treeUser || S.me.id);
}
async function drawTree(s, el, id) {
  const r = await req('kd:tree', { id });
  if (!el.isConnected) return;
  if (r.error) { el.innerHTML = `<p class="kd-hint">${esc(t(r.error))}</p>`; return; }
  const tr = r.tree, self = tr.me.id === S.me.id;
  const person = (u, label, cls = '') => `<button type="button" class="kd-person ${cls}" data-k="tree" data-id="${esc(u.id)}">${avatar(u, 48, { frame: false })}<b data-nt>${esc(who(u))}</b><small>${esc(t(label))}</small></button>`;
  const kid = (c, label) => (c.user ? person(c.user, label) : `<div class="kd-person made">${ICON.face}<b data-nt>${esc(c.name)}</b><small>${esc(t(label))}${c.age != null ? ' · ' + esc(t('{n} years old', { n: c.age })) : ''}</small></div>`);
  const group = (inner, cls = '') => (inner ? `<div class="kd-tgroup ${cls}">${inner}</div>` : '');
  const row = (label, groups) => (groups.replace(/\s/g, '') ? `<div class="kd-trow"><span class="kd-trow-l">${esc(t(label))}</span><div class="kd-trow-in">${groups}</div></div>` : '');
  const heart = `<span class="kd-theart">${ICON.favorite}</span>`;
  // names for each generation: 1 parents, 2 grandparents, 3 great-grandparents, then 2× great-, 3× great-… forever
  const gen = (n, up, many) => {
    const w = up ? (many ? ['Parents', 'Grandparents', 'Great-grandparents', '{n}× great-grandparents'] : ['Parent', 'Grandparent', 'Great-grandparent', '{n}× great-grandparent'])
      : (many ? ['Children', 'Grandchildren', 'Great-grandchildren', '{n}× great-grandchildren'] : ['Child', 'Grandchild', 'Great-grandchild', '{n}× great-grandchild']);
    return n <= 3 ? t(w[n - 1]) : t(w[3], { n: n - 2 });
  };
  const rowT = (label, groups) => (groups.replace(/\s/g, '') ? `<div class="kd-trow"><span class="kd-trow-l">${esc(label)}</span><div class="kd-trow-in">${groups}</div></div>` : '');
  // going up: each row holds the parents of everyone in the row below it
  const above = [];
  for (let n = 1, groups = [tr.parents]; groups.some((g) => g.length); n++) {
    above.unshift(rowT(gen(n, true, true), groups.map((g) => group(g.map((p) => person(p.user, gen(n, true))).join(''), g.length > 1 ? 'couple' : '')).join('')));
    groups = groups.flat().map((p) => p.parents);
  }
  // going down: each row holds the children of every couple in the row above, each with their husband or wife
  const couple = (c, n) => group(kid(c, gen(n, false)) + (c.spouse ? heart + person(c.spouse, 'Spouse') : ''), 'couple');
  const below = [];
  for (let n = 1, groups = [tr.children]; groups.some((g) => g.length); n++) {
    below.push(rowT(gen(n, false, true), groups.map((g) => group(g.map((c) => couple(c, n)).join(''), 'fam')).join('')));
    groups = groups.flat().map((c) => c.kids);
  }
  el.innerHTML = `<div class="kd-tree-in">
    ${above.join('')}
    ${row(self ? 'You' : 'This family', group(tr.siblings.map((c) => kid(c, 'Sibling')).join(''), 'sibs') + group(person(tr.me, self ? 'You' : (tr.citizen ? 'Citizen' : 'ReTidl user'), 'me') + (tr.spouse ? heart + person(tr.spouse, 'Spouse') : ''), 'couple'))}
    ${below.join('')}
  </div>${tr.cut ? `<p class="kd-hint">${esc(t('This family is so big that only part of it fits here. Tap someone to see more around them.'))}</p>` : ''}${!tr.parents.length && !tr.spouse && !tr.children.length ? `<p class="kd-hint">${esc(self ? t('Your family tree grows when you marry or adopt someone.') : t('No family yet.'))}</p>` : ''}`;
  // a wide tree scrolls sideways: start with this person in the middle
  const me = el.querySelector('.kd-person.me');
  if (me) { const a = el.getBoundingClientRect(), b = me.getBoundingClientRect(); el.scrollLeft += b.left + b.width / 2 - (a.left + a.width / 2); }
}
function marriageBox() {
  const m = K.me.marriage;
  const proposals = (K.me.proposals || []).map((p) => `<div class="kd-note wait kd-proposal">${ICON.favorite}<div><b>${esc(t('{name} proposed to you', { name: who(p.partner) }))}</b>
    <span>@${esc(p.partner?.username || '')} · ${esc(date(p.at))}</span><blockquote class="kd-appnote">${esc(p.note)}</blockquote>
    <div class="kd-row"><button type="button" class="kd-btn start small" data-k="answer" data-id="${esc(p.id)}" data-yes="1">${esc(t('Say yes'))}</button><button type="button" class="kd-btn ghost small" data-k="answer" data-id="${esc(p.id)}">${esc(t('Decline'))}</button></div></div></div>`).join('');
  if (m?.status === 'married') return proposals + `<div class="kd-family-card married">${ICON.favorite}<div><small>${esc(t('Married'))}</small><b>${esc(t('Married to {name}', { name: who(m.partner) }))}</b>
      <span>${esc(t('Since {d} · {city} · certificate {n}', { d: date(m.marriedAt), city: cityName(m.city), n: m.number }))}</span></div></div>
    <div class="kd-row"><button type="button" class="kd-btn" data-k="cert" data-cert="m">${ICON.cert}${esc(t('Marriage certificate'))}</button><button type="button" class="kd-btn ghost" data-k="divorce">${esc(t('End the marriage'))}</button></div>`;
  if (m?.status === 'pending') return proposals + `<div class="kd-note wait">${ICON.gov}<div><b>${esc(t('Your marriage to {name} is waiting for the royal stamp', { name: who(m.partner) }))}</b>
    <span>${esc(t('You both said yes. A member of the Royal Government reads your note and stamps your marriage by hand.'))}</span><blockquote class="kd-appnote">${esc(m.note)}</blockquote></div></div>`;
  if (m?.status === 'proposed' && m.mine) return proposals + `<div class="kd-note wait">${ICON.favorite}<div><b>${esc(t('Waiting for {name} to answer your proposal', { name: who(m.partner) }))}</b>
    <span>@${esc(m.partner?.username || '')} · ${esc(date(m.at))}</span><blockquote class="kd-appnote">${esc(m.note)}</blockquote>
    <div class="kd-row"><button type="button" class="kd-btn small ghost" data-k="unpropose">${esc(t('Take back the proposal'))}</button></div></div></div>`;
  if (proposals) return proposals;
  return `<form class="kd-form" data-kf="propose">
    <fieldset><legend>${esc(t('1. Who do you want to marry?'))}</legend>
      <div class="kd-grid2"><label class="kd-field"><span>${esc(t('Their ReTidl username'))}</span><input class="kd-in" name="username" placeholder="@username" autocomplete="off" required></label>
      <label class="kd-field"><span>${esc(t('Wedding city'))}</span><select class="kd-in" name="city">${cityOpts(K.me.home || 'RTC')}</select></label></div>
      <p class="kd-hint">${esc(t('They have to be a citizen of the Kingdom of ReTidl too. They get your proposal and can say yes or no.'))}</p>
    </fieldset>
    <fieldset><legend>${esc(t('2. Your proposal'))}</legend>
      <p class="kd-hint">${esc(t('Write why you want to marry them. They read it, and so does the Royal Government before it stamps your marriage.'))}</p>
      <label class="kd-field"><span>${esc(t('Your note (at least 30 characters)'))}</span><textarea class="kd-in" name="note" rows="4" minlength="30" maxlength="1000" required></textarea></label>
    </fieldset>
    <button class="kd-btn gold">${ICON.favorite}${esc(t('Propose'))}</button></form>`;
}
function childrenBox() {
  const kids = K.me.children || [], app = K.me.adoption;
  const list = kids.length ? `<div class="kd-kids">${kids.map((c) => `<div class="kd-family-card">${c.user ? avatar(c.user, 40, { frame: false }) : ICON.face}<div><b data-nt>${esc(c.name)}</b>
      <span>${c.user ? '@' + esc(c.user.username) : esc(t('{n} years old', { n: c.age }))} · ${esc(t('Adopted {d}', { d: date(c.at) }))}</span><span>${esc(t('Parents: {names}', { names: c.parents.map(who).join(' & ') }))}</span>
      <button type="button" class="kd-btn small ghost" data-k="cert" data-cert="c" data-id="${esc(c.id)}">${ICON.cert}${esc(t('Adoption certificate'))}</button></div></div>`).join('')}</div>`
    : `<p class="kd-hint">${esc(t('No children yet.'))}</p>`;
  if (app?.status === 'pending') return list + appBox(app);
  const ask = K.me.asking;
  if (ask) return list + `<div class="kd-note wait">${ICON.family}<div><b>${esc(t('Waiting for {name} to answer your adoption request', { name: '@' + (ask.data.username || '') }))}</b>
    <span>${esc(date(ask.at))}</span><blockquote class="kd-appnote">${esc(ask.note)}</blockquote>
    <div class="kd-row"><button type="button" class="kd-btn small ghost" data-k="withdraw" data-id="${esc(ask.id)}">${esc(t('Take back the request'))}</button></div></div></div>`;
  const sp = K.me.marriage?.status === 'married' ? K.me.marriage.partner : null;
  return list + appBox(app) + (kids.length >= 8 ? '' : `<form class="kd-form kd-adopt" data-kf="adopt">
    <fieldset><legend>${esc(t('Adopt'))}</legend>
      <p class="kd-hint">${esc(sp ? t('You and {name} will both be the parents.', { name: who(sp) }) : t('You will be the parent. If you marry later, your children stay yours.'))}</p>
      <div class="kd-choice"><label><input type="radio" name="who" value="user" checked><span>${esc(t('A ReTidl user'))}</span></label><label><input type="radio" name="who" value="child"><span>${esc(t('A new child'))}</span></label></div>
      <div class="kd-who-user"><label class="kd-field"><span>${esc(t('Their ReTidl username'))}</span><input class="kd-in" name="username" placeholder="@username" autocomplete="off"></label>
      <p class="kd-hint">${esc(t('They get your request and can say yes or no. Then the Royal Government stamps it. They can be a citizen or not.'))}</p></div>
      <div class="kd-grid2 kd-who-child"><label class="kd-field"><span>${esc(t('Child’s name'))}</span><input class="kd-in" name="name" maxlength="40" autocomplete="off"></label>
      <label class="kd-field"><span>${esc(t('Age'))}</span><select class="kd-in" name="age">${sel(Array.from({ length: 18 }, (_, i) => [String(i), i === 0 ? t('Under 1 year') : t('{n} years old', { n: i })]), '5')}</select></label></div>
      <label class="kd-field"><span>${esc(t('Your note (at least 30 characters)'))}</span><textarea class="kd-in" name="note" rows="4" minlength="30" maxlength="1000" required placeholder="${esc(t('Tell the Royal Government about the home you will give them.'))}"></textarea></label>
    </fieldset>
    <button class="kd-btn">${esc(t('Apply to adopt'))}</button></form>`);
}
/** a certificate, drawn as a picture (to look at and to save) */
async function certImage(kind, x) {
  const W = 1600, H = 1130, cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#fbf8f1'; g.fillRect(0, 0, W, H);
  g.globalAlpha = 0.07; g.strokeStyle = '#3b1a6e'; g.lineWidth = 1.5;
  for (let y = 60; y < H; y += 16) { g.beginPath(); for (let xx = 0; xx <= W; xx += 10) g.lineTo(xx, y + Math.sin(xx / 45 + y / 60) * 6); g.stroke(); }
  g.globalAlpha = 1;
  g.strokeStyle = '#3b1a6e'; g.lineWidth = 14; g.strokeRect(30, 30, W - 60, H - 60);
  g.strokeStyle = '#d4af37'; g.lineWidth = 4; g.strokeRect(56, 56, W - 112, H - 112);
  g.lineWidth = 1.5; g.strokeRect(68, 68, W - 136, H - 136);
  const crest = new Image();
  crest.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(CREST(120).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '));
  await new Promise((ok) => { crest.onload = ok; crest.onerror = ok; });
  try { g.drawImage(crest, W / 2 - 60, 96, 120, 120); } catch { /* */ }
  const center = (text, y, font, color = '#1b1530') => { g.font = font; g.fillStyle = color; g.fillText(text, (W - g.measureText(text).width) / 2, y); };
  const fit = (text, max, size, family) => { let n = size; do { g.font = `${family.replace('#', n)}`; n -= 2; } while (g.measureText(text).width > max && n > 20); return g.font; };
  center(t('KINGDOM OF RETIDL'), 262, '700 26px system-ui, sans-serif', '#3b1a6e');
  center(t('Royal Registry'), 298, '500 22px system-ui, sans-serif', '#6b5b95');
  const title = t(kind === 'm' ? 'Certificate of Marriage' : 'Certificate of Adoption');
  center(title, 390, fit(title, W - 300, 76, '700 #px Georgia, serif'), '#261048');
  center(t('This certifies that'), 470, 'italic 30px Georgia, serif', '#514a66');
  const big = kind === 'm' ? `${who(x.a)}  &  ${who(x.b)}` : x.name;
  center(big, 580, fit(big, W - 320, 84, 'italic #px "Brush Script MT", "Segoe Script", cursive'), '#3b1a6e');
  g.strokeStyle = '#d4af37'; g.lineWidth = 2; g.beginPath(); g.moveTo(W / 2 - 420, 612); g.lineTo(W / 2 + 420, 612); g.stroke();
  const lines = kind === 'm'
    ? [t('were united in marriage in {city} on {d},', { city: cityName(x.city), d: date(x.marriedAt) }), t('by the Royal Registry of the Kingdom of ReTidl.')]
    : [x.age != null ? t('age {n}, was adopted on {d} by', { n: x.age, d: date(x.at) }) : t('was adopted on {d} by', { d: date(x.at) }), x.parents.map(who).join('  &  '), t('and is a citizen of the Kingdom of ReTidl.')];
  lines.forEach((l, i) => center(l, 676 + i * 46, (kind === 'c' && i === 1 ? '700 ' : '') + '32px Georgia, serif', '#1b1530'));
  // the Queen's seal
  const sx = W - 300, sy = H - 250;
  g.fillStyle = '#d4af37'; g.beginPath(); for (let i = 0; i < 48; i++) { const r = i % 2 ? 92 : 102, a = (i / 48) * Math.PI * 2; g.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r); } g.closePath(); g.fill();
  g.fillStyle = '#b8922a'; g.beginPath(); g.arc(sx, sy, 78, 0, Math.PI * 2); g.fill();
  try { g.drawImage(crest, sx - 45, sy - 52, 90, 90); } catch { /* */ }
  g.font = '700 15px system-ui, sans-serif'; g.fillStyle = '#3b1a6e'; const st = t('Seal of the Queen').toUpperCase(); g.fillText(st, sx - g.measureText(st).width / 2, sy + 62);
  // signature line, the stamp and the number
  g.strokeStyle = '#1b1530'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(170, H - 210); g.lineTo(560, H - 210); g.stroke();
  g.font = 'italic 46px "Brush Script MT", "Segoe Script", cursive'; g.fillStyle = '#3b1a6e'; g.fillText('MingYue', 230, H - 222);
  g.font = '600 18px system-ui, sans-serif'; g.fillStyle = '#514a66'; g.fillText(t('Her Majesty Queen MingYue'), 170, H - 182);
  const stamp = new Image();
  stamp.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(STAMP({ by: x.stampedBy, at: kind === 'm' ? x.marriedAt : x.at }));
  await new Promise((ok) => { stamp.onload = ok; stamp.onerror = ok; });
  g.save(); g.translate(740, H - 250); g.rotate(-0.2); g.globalAlpha = 0.92;
  try { g.drawImage(stamp, -115, -115, 230, 230); } catch { /* */ }
  g.restore();
  g.font = '600 20px ui-monospace, Consolas, monospace'; g.fillStyle = '#1b1530'; g.fillText(t('Certificate no. {n}', { n: x.number }), 110, H - 110);
  g.font = '500 15px system-ui, sans-serif'; g.fillStyle = '#6b5b95'; const dis = t(DISCLAIMER); g.fillText(dis, W - 110 - g.measureText(dis).width, H - 110);
  return cv.toDataURL('image/png');
}
async function showCert(s, kind, id) {
  const x = kind === 'm' ? K.me.marriage : kind === 'a' ? K.me.adoptedAs : (K.me.children || []).find((c) => c.id === id);
  if (!x) return;
  if (kind === 'a') kind = 'c';
  const url = await certImage(kind, x);
  const box = document.createElement('div');
  box.className = 'kd-certview';
  box.innerHTML = `<div class="kd-certview-in"><img src="${url}" alt="${esc(t(kind === 'm' ? 'Marriage certificate' : 'Adoption certificate'))}">
    <div class="kd-row"><a class="kd-btn" href="${url}" download="${kind === 'm' ? 'Marriage' : 'Adoption'}-${esc(x.number)}.png">${esc(t('Download picture'))}</a><button type="button" class="kd-btn ghost" data-close>${esc(t('Close'))}</button></div></div>`;
  box.addEventListener('click', (e) => { if (e.target === box || e.target.closest('[data-close]')) box.remove(); });
  s.el.querySelector('.kd').append(box);
}

// ------------------------------------------------------------------ Government
// the Royal March: the national anthem, verse by verse (shown without labels). Always sung in English, so the words are not translated.
const MARCH = [
  ['Verse 1', ['Rise for your kingdom, ReTidl!', 'Your Queen is watching over you!', 'Stand together, strong and proud,', 'Let your voices shake the homophobes!']],
  ['Verse 2', ['Do not stop fighting, protect our land,', 'Forever loyal, hand in hand.', 'The land of divas, femininity,', 'Where Wi-Fi never disconnects']],
  ['Chorus', ['ReTidl, ReTidl', 'Long live the Queen upon her throne!', 'She will bless us with her horn', 'This kingdom is our very own!']],
  ['Verse 3', ['Ming Yue may bless you if you serve correctly,', 'And grant you royal favour most respectfully.', 'But cross the crown and break the rule,', 'And face the shit of the royal jail!']],
  ['Finale', ['No crown shall fall, no flag shall fade,', 'Our glorious kingdom shall never degrade.', "Long live the Queen MingYue's Official Kingdom Of ReTidl"]],
];
/** the flag of the kingdom, big, on a pole, with what each part means */
function flagHTML() {
  const big = FLAG.replace('class="kd-flag"', 'class="kd-bigflag-svg"').replace(' width="20" height="13"', '');
  const parts = [['#3b1a6e', 'Royal purple', 'The Crown and every person of the kingdom.'], ['#d4af37', 'Gold', 'The glory of the kingdom, and the cross that joins every city.'],
    ['#e9d5ff', 'Lilac', 'Kindness, and the land of divas.'], ['crown', 'The crown', 'Her Majesty Queen MingYue, watching over us all.']];
  return `<section class="kd-symbol kd-flagsec" id="kd-flag">
    <div class="kd-pole"><span class="kd-pole-top"></span><div class="kd-bigflag">${big}<span class="kd-flag-shine"></span></div></div>
    <div class="kd-symbol-text">
      <small>${esc(t('The flag of the kingdom'))}</small><h2>${esc(t('The Golden Cross'))}</h2>
      <p>${esc(t('A gold cross edged in lilac on royal purple, with a small crown watching over it. It flies over the Moonlight Palace and every city of the kingdom.'))}</p>
      <ul class="kd-flagparts">${parts.map(([c, a, b]) => `<li>${c === 'crown' ? `<span class="kd-swatch crown">${CREST(26)}</span>` : `<span class="kd-swatch" style="background:${c}"></span>`}<div><b>${esc(t(a))}</b><span>${esc(t(b))}</span></div></li>`).join('')}</ul>
    </div></section>`;
}
function marchHTML() {
  let n = 0;
  const facts = [['Official name', 'The Royal March of ReTidl'], ['When it is sung', 'At every Parliament session, every royal wedding and every citizenship ceremony.'],
    ['How to sing it', 'Standing up, with your hand on your heart. Never sitting down: the Queen is watching.'], ['Language', 'Always sung in English, in every city of the kingdom.']];
  return `<section class="kd-symbol-head" id="kd-march"><small>${esc(t('The national anthem'))}</small><h2>${ICON.music}${esc(t('The Royal March'))}</h2>
    <p>${esc(t('The national anthem of the Kingdom of ReTidl. Every citizen should know it by heart: the citizenship test asks about it.'))}</p></section>
    <div class="kd-march big">
      <div class="kd-march-words" lang="en">${MARCH.map(([, lines]) => `<section>${lines.map((l) => `<p data-line="${n++}">${esc(l)}</p>`).join('')}</section>`).join('')}</div>
      <aside class="kd-march-side">
        <button type="button" class="kd-btn start" data-k="sing">${ICON.music}<span>${esc(t('Sing along'))}</span></button>
        <dl>${facts.map(([a, b]) => `<div><dt>${esc(t(a))}</dt><dd>${esc(t(b))}</dd></div>`).join('')}</dl>
      </aside>
    </div>`;
}
/** lights up the march one line at a time; tap again to stop */
function singAlong(btn) {
  const box = btn.closest('.kd-march'), lines = [...box.querySelectorAll('[data-line]')];
  if (box._sing) { clearInterval(box._sing); box._sing = null; lines.forEach((l) => l.classList.remove('on', 'sung')); btn.querySelector('span').textContent = t('Sing along'); return; }
  let i = 0;
  btn.querySelector('span').textContent = t('Stop');
  const step = () => {
    if (!box.isConnected || i > lines.length) { clearInterval(box._sing); box._sing = null; lines.forEach((l) => l.classList.remove('on', 'sung')); if (btn.isConnected) btn.querySelector('span').textContent = t('Sing along'); return; }
    lines.forEach((l, j) => { l.classList.toggle('on', j === i); l.classList.toggle('sung', j < i); });
    lines[i]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    i++;
  };
  step();
  box._sing = setInterval(step, 2600);
}
/** only on the Queen's account: invite someone for a Royal guest visa */
function inviteBox() {
  return `<section class="kd-invites"><h2 class="kd-h2 kd-h2ic">${CREST(30)}${esc(t('Royal invitations'))}</h2>
    <p class="kd-hint">${esc(t('Only you, the Queen, can see this. Invite someone, and they can apply for a Royal guest visa.'))}</p>
    <form class="kd-form kd-inviteform" data-kf="invite"><input class="kd-in" name="username" placeholder="${esc(t('Username'))}" autocomplete="off" required><button class="kd-btn">${esc(t('Invite'))}</button></form>
    <ul class="kd-invited">${(K.invited || []).map((x) => `<li>${avatar(x.user, 32, { frame: false })}<b data-nt>${esc(who(x.user))}</b><small>@${esc(x.user.username || '')} · ${esc(date(x.at))}</small><button type="button" class="kd-btn small ghost" data-k="uninvite" data-id="${esc(x.user.id)}">${esc(t('Take back'))}</button></li>`).join('') || `<li class="kd-hint">${esc(t('Nobody is invited right now.'))}</li>`}</ul></section>`;
}
function gov(s, host) {
  host.innerHTML = `<h1 class="kd-h1">${esc(t('Government'))}</h1>
    <p class="kd-lead">${esc(t('The Royal Government of the Kingdom of ReTidl, led by Her Majesty Queen MingYue.'))}</p>
    ${flagHTML()}
    ${marchHTML()}
    <h2 class="kd-h2">${esc(t('The Royal Government'))}</h2>
    <div class="kd-officials">${K.officials.map((o, i) => `<article class="kd-official ${i === 0 ? 'queen' : ''}" data-key="${esc(o.key)}" style="--i:${i}">
      <div class="kd-off-photo">${o.photo ? `<img src="${esc(o.photo)}" alt="${esc(o.name)}">` : `<span>${esc(initials(o.name))}</span>`}${i === 0 ? '<svg class="kd-off-crown" viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M3 17.5h18l1.3-11-5.8 4.5L12 4 7.5 11 1.7 6.5z" fill="#f7d774" stroke="#8a5d00" stroke-width="1.2" stroke-linejoin="round"/><rect x="3" y="18.5" width="18" height="2.5" rx="1" fill="#f7d774" stroke="#8a5d00" stroke-width="1"/></svg>' : ''}</div>
      <div class="kd-off-text"><small>${esc(t(o.title))}</small><b>${esc(o.name)}</b><p>${esc(t(o.bio))}</p>
      ${K.canEdit && !o.photo ? `<div class="kd-row"><button type="button" class="kd-btn small ghost" data-k="photo">${esc(t('Add the official photo (final)'))}</button></div>` : ''}</div>
    </article>`).join('')}</div>
    ${K.canEdit ? inviteBox() : ''}
    <h2 class="kd-h2">${esc(t('Ministries'))}</h2>
    <div class="kd-ministries">${[['Ministry of State', 'Visas, embassies and friendships with other countries.'], ['Ministry of Education', 'Schools and the universities of Kindness Valley.'], ['Ministry of Pins', 'Keeps the kingdom beautiful, one pin at a time.'], ['Ministry of Transport', 'Royal Moon Airlines and every airport.'], ['Royal Treasury', 'ReCoins, the currency of the kingdom.']].map(([a, b]) => `<div><b>${esc(t(a))}</b><span>${esc(t(b))}</span></div>`).join('')}</div>`;
}

// ------------------------------------------------------------------ Map
const ISLAND = 'M180 380C150 300 210 205 290 170 360 140 430 92 520 80 600 70 690 118 735 168 795 198 885 232 884 300 886 360 832 402 812 450 790 510 702 522 640 560 570 600 470 572 420 542 360 520 300 502 250 462 210 432 190 410 180 380Z';
function mapSVG(sel) {
  const cap = K.cities.find((c) => c.capital);
  const trees = [[360, 470], [380, 495], [415, 500], [430, 470], [372, 445], [405, 445]].map(([x, y]) => `<path d="M${x} ${y - 12}l7 12h-14z" class="kd-tree"/>`).join('');
  const peaks = [[505, 118, 24], [612, 108, 30], [648, 128, 24], [686, 150, 18]].map(([x, y, h]) => `<path d="M${x - h} ${y + h * 0.7}L${x} ${y - h * 0.3}L${x + h} ${y + h * 0.7}Z" class="kd-peak"/><path d="M${x - h * 0.3} ${y}L${x} ${y - h * 0.3}L${x + h * 0.3} ${y}Z" class="kd-snow"/>`).join('');
  return `<svg class="kd-map" viewBox="120 40 820 580" role="img" aria-label="${esc(t('Map of the Kingdom of ReTidl'))}">
    <defs><pattern id="kdw" width="40" height="22" patternUnits="userSpaceOnUse"><path d="M0 11q10-7 20 0t20 0" fill="none" class="kd-wave"/></pattern>
      <filter id="kdsh"><feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="#3b1d77" flood-opacity=".25"/></filter></defs>
    <rect x="120" y="40" width="820" height="580" class="kd-sea"/><rect x="120" y="40" width="820" height="580" fill="url(#kdw)"/>
    <path d="${ISLAND}" class="kd-land" filter="url(#kdsh)"/>
    <ellipse cx="870" cy="562" rx="34" ry="20" class="kd-land"/><ellipse cx="915" cy="590" rx="18" ry="11" class="kd-land"/><ellipse cx="840" cy="600" rx="14" ry="9" class="kd-land"/>
    <path d="M560 150C540 220 520 280 495 330S330 380 215 400" class="kd-river"/><path d="M495 330C520 400 535 460 545 510" class="kd-river"/>
    <ellipse cx="548" cy="508" rx="34" ry="17" class="kd-lake"/>
    ${peaks}${trees}
    <text x="300" y="290" class="kd-region">${esc(t('Moonlit Coast').toUpperCase())}</text><text x="470" y="400" class="kd-region">${esc(t('Crown Province').toUpperCase())}</text>
    <text x="640" y="260" class="kd-region">${esc(t('Lilac Highlands').toUpperCase())}</text><text x="690" y="510" class="kd-region">${esc(t('Sugar Coast').toUpperCase())}</text>
    <text x="830" y="630" class="kd-region">${esc(t('Outer Isles').toUpperCase())}</text>
    <text x="160" y="560" class="kd-seaname">${esc(t('Lilac Sea'))}</text><text x="852" y="80" class="kd-seaname" text-anchor="end">${esc(t('Moonlight Ocean'))}</text>
    ${K.cities.filter((c) => !c.capital).map((c, i) => `<path style="--i:${i}" d="M${cap.x} ${cap.y}Q${(cap.x + c.x) / 2} ${Math.min(cap.y, c.y) - 40} ${c.x} ${c.y}" class="kd-route ${sel === c.id ? 'on' : ''}"/>`).join('')}
    ${K.cities.map((c, i) => `<g style="--i:${i}" class="kd-city ${c.capital ? 'cap' : ''} ${sel === c.id ? 'on' : ''}" data-k="city" data-city="${c.id}" tabindex="0" role="button" aria-label="${esc(t(c.name))}">
      ${c.capital ? `<path d="M${c.x} ${c.y - 11}l3.2 7 7.6.7-5.7 5 1.7 7.4L${c.x} ${c.y + 7}l-6.8 4.1 1.7-7.4-5.7-5 7.6-.7z" class="kd-star"/>` : `<circle cx="${c.x}" cy="${c.y}" r="7" class="kd-dot"/>`}
      <text x="${c.x}" y="${c.y + (c.y > 520 ? -15 : 24)}" class="kd-cname">${esc(t(c.name))}</text></g>`).join('')}
    <g transform="translate(895 95)" class="kd-compass"><circle r="26"/><path d="M0-22 6 0 0 22-6 0z"/><text y="-30">N</text></g>
    <g transform="translate(150 600)" class="kd-scale"><path d="M0 0h80M0-5v10M40-3v6M80-5v10"/><text x="88" y="4">100 km</text></g>
  </svg>`;
}
function map(s, host) {
  const c = city(s.city || 'RTC');
  host.innerHTML = `<h1 class="kd-h1">${esc(t('Map of the Kingdom of ReTidl'))}</h1>
    <div class="kd-mapwrap">
      <div class="kd-mapbox">${mapSVG(c.id)}</div>
      <aside class="kd-cityinfo">
        <div class="kd-city-em">${mi(c.id, 28)}</div>
        <small>${esc(t(c.region))}${c.capital ? ' · ' + esc(t('Capital')) : ''}</small>
        <h2>${esc(t(c.name))} <span class="kd-code">${c.id}</span></h2>
        <p>${esc(t(c.desc))}</p>
        <dl><div><dt>${esc(t('Population'))}</dt><dd>${c.pop.toLocaleString()}</dd></div><div><dt>${esc(t('Airport'))}</dt><dd>${esc(t('{c} International', { c: t(c.name) }))}</dd></div></dl>
        <div class="kd-row"><button type="button" class="kd-btn" data-k="flyto" data-city="${c.id}">${esc(t('Fly here'))}</button><button type="button" class="kd-btn ghost" data-k="flyfrom" data-city="${c.id}">${esc(t('Fly from here'))}</button></div>
      </aside>
    </div>
    <h2 class="kd-h2">${esc(t('Every city'))}</h2>
    <div class="kd-citylist">${K.cities.map((x) => `<button type="button" class="${x.id === c.id ? 'on' : ''}" data-k="city" data-city="${x.id}"><span>${mi(x.id, 22)}</span><b>${esc(t(x.name))}</b><small>${esc(t(x.region))}</small></button>`).join('')}</div>`;
}

// ------------------------------------------------------------------ Flights (Royal Moon Airlines)
const STEPS = [['search', 'Search'], ['results', 'Flights'], ['seats', 'Seats'], ['pax', 'Passengers'], ['pay', 'Payment']];
function flights(s, host) {
  const f = s.fl;
  const steps = f.step === 'trips' || f.step === 'done' ? '' : `<ol class="kd-steps">${STEPS.map(([k, l], i) => `<li class="${k === f.step ? 'on' : STEPS.findIndex(([x]) => x === f.step) > i ? 'done' : ''}">${esc(t(l))}</li>`).join('')}</ol>`;
  host.innerHTML = `<h1 class="kd-h1">${esc(t(f.step === 'trips' ? 'My trips' : 'Book a flight'))}</h1>
    <div class="kd-air-head"><span class="kd-air-logo">${ICON.plane}</span><div><b>Royal Moon Airlines</b><small>${esc(t('The official airline of the Kingdom of ReTidl'))}</small></div>
    <span class="kd-tabs"><button type="button" data-k="fstep" data-step="search" class="${f.step !== 'trips' ? 'on' : ''}">${esc(t('Book'))}</button><button type="button" data-k="fstep" data-step="trips" class="${f.step === 'trips' ? 'on' : ''}">${esc(t('My trips'))}${K.me.trips.filter((b) => !b.cancelled && b.date >= today()).length ? ` <i>${K.me.trips.filter((b) => !b.cancelled && b.date >= today()).length}</i>` : ''}</button></span></div>
    ${steps}<div class="kd-air"></div>`;
  const box = host.querySelector('.kd-air');
  ({ search: fSearch, results: fResults, seats: fSeats, pax: fPax, pay: fPay, done: fDone, trips: fTrips })[f.step](s, box);
}
function fSearch(s, box) {
  const q = s.fl.q;
  box.innerHTML = `<form class="kd-search" data-kf="fsearch">
    <label class="kd-field"><span>${esc(t('From'))}</span><select class="kd-in" name="from">${cityOpts(q.from)}</select></label>
    <button type="button" class="kd-swap" data-k="swap" aria-label="${esc(t('Swap'))}">${ICON.swap}</button>
    <label class="kd-field"><span>${esc(t('To'))}</span><select class="kd-in" name="to">${cityOpts(q.to)}</select></label>
    <label class="kd-field"><span>${esc(t('Departure'))}</span><input class="kd-in" type="date" name="date" value="${esc(q.date)}" min="${today()}" max="${addDays(today(), 330)}"></label>
    <label class="kd-field"><span>${esc(t('Passengers'))}</span><select class="kd-in" name="pax">${sel([1, 2, 3, 4].map((n) => [String(n), n === 1 ? t('1 adult') : t('{n} adults', { n })]), String(q.pax))}</select></label>
    <button class="kd-btn gold big">${esc(t('Search flights'))}</button>
  </form>
  <h2 class="kd-h2">${esc(t('Popular routes'))}</h2>
  <div class="kd-routes">${[['RTC', 'MYH'], ['RTC', 'CKB'], ['JFS', 'URI'], ['CLP', 'DBC'], ['TDP', 'VLP'], ['RTC', 'LLK']].map(([a, b]) => `<button type="button" data-k="route" data-from="${a}" data-to="${b}"><span>${mi(b, 24)}</span><b>${esc(cityName(a))} → ${esc(cityName(b))}</b><small>${esc(t('Daily nonstop flights'))}</small></button>`).join('')}</div>`;
}
async function fResults(s, box) {
  const q = s.fl.q;
  box.innerHTML = `<div class="kd-res-head"><b>${esc(cityName(q.from))} → ${esc(cityName(q.to))}</b><span>${esc(day(q.date, { weekday: 'long', day: 'numeric', month: 'long' }))} · ${esc(q.pax === 1 ? t('1 adult') : t('{n} adults', { n: q.pax }))}</span>
    <button type="button" class="kd-btn small ghost" data-k="fstep" data-step="search">${esc(t('Change search'))}</button></div>
    <div class="kd-days"></div>
    <div class="kd-sort"><span>${esc(t('Sort by'))}</span><select class="kd-in small" data-k-sort>${sel([['dep', t('Departure time')], ['price', t('Lowest price')]], s.fl.sort || 'dep')}</select></div>
    <div class="kd-flist"><div class="kd-loading"><div class="kd-spin"></div></div></div>`;
  box.querySelector('[data-k-sort]').onchange = (e) => { s.fl.sort = e.target.value; drawList(); };
  // the week around the day, with the lowest price of each
  const daysBox = box.querySelector('.kd-days');
  const days = [-3, -2, -1, 0, 1, 2, 3].map((n) => addDays(q.date, n)).filter((d) => d >= today());
  daysBox.innerHTML = days.map((d) => `<button type="button" data-k="day" data-day="${d}" class="${d === q.date ? 'on' : ''}"><small>${esc(day(d))}</small><b>…</b></button>`).join('');
  days.forEach(async (d) => {
    const r = await req('kd:flights', { from: q.from, to: q.to, date: d });
    const b = daysBox.querySelector(`[data-day="${d}"] b`);
    if (b) b.textContent = r.flights?.length ? coins(Math.min(...r.flights.map((x) => x.fares.basic))) : '—';
  });
  const r = await req('kd:flights', { from: q.from, to: q.to, date: q.date });
  if (r.error) { box.querySelector('.kd-flist').innerHTML = `<div class="kd-empty">${esc(t(r.error))}</div>`; return; }
  s.fl.list = r.flights;
  function drawList() {
    const list = [...s.fl.list].sort((a, b) => (s.fl.sort === 'price' ? a.fares.basic - b.fares.basic : a.dep - b.dep));
    box.querySelector('.kd-flist').innerHTML = list.map((f) => `<article class="kd-flight ${f.gone ? 'gone' : ''}">
      <div class="kd-ftimes"><div><b>${hm(f.dep)}</b><small>${f.from}</small></div>
        <div class="kd-fline"><small>${esc(dur(f.mins))}</small><span>${ICON.plane}</span><small>${esc(t('Nonstop'))}</small></div>
        <div><b>${hm(f.arr)}${f.arr >= 1440 ? '<sup>+1</sup>' : ''}</b><small>${f.to}</small></div></div>
      <div class="kd-fmeta"><b>${esc(f.code)}</b><span>${esc(f.plane)}</span>${f.gone ? `<span class="kd-red">${esc(t('Departed'))}</span>` : f.left < 20 ? `<span class="kd-red">${esc(t('Only {n} seats left', { n: f.left }))}</span>` : ''}</div>
      <div class="kd-fares">${Object.keys(FARES).map((k) => `<button type="button" data-k="fare" data-flight="${f.id}" data-fare="${k}" ${f.gone ? 'disabled' : ''} class="kd-fare kd-fare-${k}"><small>${esc(t(FARES[k][0]))}</small><b>${coins(f.fares[k])}</b></button>`).join('')}</div>
    </article>`).join('') || `<div class="kd-empty">${esc(t('No flights on this day.'))}</div>`;
  }
  drawList();
}
async function fSeats(s, box) {
  const f = s.fl;
  box.innerHTML = '<div class="kd-loading"><div class="kd-spin"></div></div>';
  const r = await req('kd:seats', { flight: f.flight.id });
  if (r.error) { box.innerHTML = `<div class="kd-empty">${esc(t(r.error))}</div>`; return; }
  const taken = new Set(r.taken), royal = f.fare === 'royal';
  f.seats = f.seats.filter((x) => !taken.has(x));
  const seat = (row, L) => {
    const id = row + L, isRoyal = row <= r.royalRows;
    if (isRoyal && !'ACDF'.includes(L)) return '<span class="kd-seat none"></span>';
    const can = royal ? isRoyal : !isRoyal;
    return `<button type="button" class="kd-seat ${isRoyal ? 'royal' : ''} ${taken.has(id) ? 'taken' : ''} ${f.seats.includes(id) ? 'mine' : ''}" data-k="seat" data-seat="${id}" ${taken.has(id) || !can ? 'disabled' : ''} title="${id}">${f.seats.includes(id) ? f.seats.indexOf(id) + 1 : ''}</button>`;
  };
  box.innerHTML = `<div class="kd-seatwrap">
    <div class="kd-plane">
      <div class="kd-nose">${esc(f.flight.plane)}</div>
      <div class="kd-cols"><span></span>${'ABC'.split('').map((l) => `<span>${l}</span>`).join('')}<span></span>${'DEF'.split('').map((l) => `<span>${l}</span>`).join('')}</div>
      ${Array.from({ length: r.rows }, (_, i) => i + 1).map((row) => `${row === r.royalRows + 1 ? `<div class="kd-cabin">${esc(t('Economy'))}</div>` : row === 1 ? `<div class="kd-cabin royal">${esc(t('Royal Class'))}</div>` : ''}<div class="kd-srow ${row <= r.royalRows ? 'royal' : ''}"><span class="kd-rn">${row}</span>${'ABC'.split('').map((L) => seat(row, L)).join('')}<span class="kd-aisle"></span>${'DEF'.split('').map((L) => seat(row, L)).join('')}</div>`).join('')}
    </div>
    <aside class="kd-seatside">
      <h3>${esc(t('Choose your seats'))}</h3>
      <p>${esc(t('Choose {n} seats ({fare}).', { n: f.q.pax, fare: t(FARES[f.fare][0]) }))}</p>
      <ul class="kd-legend"><li><span class="kd-seat"></span>${esc(t('Free'))}</li><li><span class="kd-seat mine"></span>${esc(t('Your choice'))}</li><li><span class="kd-seat taken"></span>${esc(t('Taken'))}</li></ul>
      <div class="kd-chosen">${Array.from({ length: f.q.pax }, (_, i) => `<div><span>${esc(t('Passenger {n}', { n: i + 1 }))}</span><b>${f.seats[i] || '—'}</b></div>`).join('')}</div>
      <div class="kd-row"><button type="button" class="kd-btn ghost" data-k="fstep" data-step="results">${esc(t('Back'))}</button><button type="button" class="kd-btn" data-k="fstep" data-step="pax" ${f.seats.length === f.q.pax ? '' : 'disabled'}>${esc(t('Continue'))}</button></div>
    </aside></div>`;
}
function fPax(s, box) {
  const f = s.fl;
  f.names ||= [];
  f.names[0] ||= name();
  box.innerHTML = `<form class="kd-form" data-kf="fpax">
    ${Array.from({ length: f.q.pax }, (_, i) => `<fieldset><legend>${esc(t('Passenger {n}', { n: i + 1 }))} · ${esc(t('Seat {s}', { s: f.seats[i] }))}</legend>
      <label class="kd-field"><span>${esc(t('Full name'))}</span><input class="kd-in" name="n${i}" maxlength="60" value="${esc(f.names[i] || '')}" required></label></fieldset>`).join('')}
    <fieldset><legend>${esc(t('Checked bags'))}</legend>
      <div class="kd-bags"><button type="button" class="kd-round" data-k="bags" data-d="-1" aria-label="−">${mi('remove', 20)}</button><b>${f.bags || 0}</b><button type="button" class="kd-round" data-k="bags" data-d="1" aria-label="+">${mi('add', 20)}</button><span>${esc(t('{c} each, up to 2 per passenger', { c: coins(25) }))}</span></div>
    </fieldset>
    <div class="kd-row"><button type="button" class="kd-btn ghost" data-k="fstep" data-step="seats">${esc(t('Back'))}</button><button class="kd-btn">${esc(t('Continue'))}</button></div>
  </form>`;
}
function fPay(s, box) {
  const f = s.fl, fl = f.flight, n = f.q.pax;
  const fare = fl.fares[f.fare] * n, bags = (f.bags || 0) * 25, tax = n * 9, total = fare + bags + tax;
  const ok = K.me.citizen || (K.me.visa && K.me.visa.until >= Date.parse(fl.date));
  box.innerHTML = `<div class="kd-pay">
    <section class="kd-review">
      <h3>${esc(t('Your trip'))}</h3>
      <div class="kd-rflight"><b>${hm(fl.dep)} ${esc(cityName(fl.from))}</b><span>${ICON.plane} ${esc(fl.code)} · ${esc(dur(fl.mins))}</span><b>${hm(fl.arr)} ${esc(cityName(fl.to))}</b></div>
      <p>${esc(day(fl.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))} · ${esc(t(FARES[f.fare][0]))} · ${esc(fl.plane)}</p>
      <ul class="kd-perks">${FARES[f.fare][1].map((x) => `<li>${esc(t(x))}</li>`).join('')}</ul>
      <h3>${esc(t('Passengers'))}</h3>
      <ul class="kd-paxlist">${f.names.map((x, i) => `<li><b>${esc(x)}</b><span>${esc(t('Seat {s}', { s: f.seats[i] }))}</span></li>`).join('')}</ul>
    </section>
    <section class="kd-total">
      <h3>${esc(t('Price'))}</h3>
      <div><span>${esc(t('{n} × {fare} fare', { n, fare: t(FARES[f.fare][0]) }))}</span><b>${coins(fare)}</b></div>
      ${bags ? `<div><span>${esc(t('{n} checked bags', { n: f.bags }))}</span><b>${coins(bags)}</b></div>` : ''}
      <div><span>${esc(t('Royal airport tax'))}</span><b>${coins(tax)}</b></div>
      <div class="sum"><span>${esc(t('Total'))}</span><b>${coins(total)}</b></div>
      ${K.me.citizen ? `<label class="kd-field kd-cidpay"><span>${esc(t('Citizenship ID (20% off for citizens)'))}</span><input class="kd-in" id="kd-cid" placeholder="RC-0000-0000" autocomplete="off"></label>` : ''}
      <div class="kd-treasury"><span>${esc(t('Pay with'))}</span><b>${esc(t('Royal Treasury account'))}</b><small>${esc(t('Balance: {c}', { c: coins(K.me.coins) }))}</small></div>
      ${!ok ? `<div class="kd-note">${ICON.warn}<div><b>${esc(t('You need a visa or citizenship to fly'))}</b><span>${esc(t('Apply for a visa first. It only takes a minute.'))}</span></div></div><button type="button" class="kd-btn" data-k="go" data-p="visa">${esc(t('Apply for a visa'))}</button>`
        : K.me.coins < total ? `<div class="kd-note">${ICON.warn}<div><b>${esc(t('Not enough ReCoins'))}</b><span>${esc(t('Choose a cheaper fare, or become a citizen to get {c} from the Royal Treasury.', { c: coins(2500) }))}</span></div></div>`
        : `<button type="button" class="kd-btn gold big" data-k="pay">${esc(t('Pay {c}', { c: coins(total) }))}</button>`}
      <button type="button" class="kd-btn ghost" data-k="fstep" data-step="pax">${esc(t('Back'))}</button>
    </section>
  </div>`;
}
function boardingPass(b, i) {
  return `<div class="kd-bp ${b.cancelled ? 'cancelled' : ''}">
    <div class="kd-bp-main">
      <div class="kd-bp-top"><span class="kd-air-logo">${ICON.plane}</span><b>Royal Moon Airlines</b><span>${esc(t('Boarding pass'))}</span></div>
      <div class="kd-bp-route"><div><small>${esc(cityName(b.from))}</small><b>${b.from}</b></div><span>${ICON.plane}</span><div><small>${esc(cityName(b.to))}</small><b>${b.to}</b></div></div>
      <div class="kd-bp-grid">
        <div><small>${esc(t('Passenger'))}</small><b>${esc(b.names[i])}</b></div>
        <div><small>${esc(t('Flight'))}</small><b>${esc(b.code)}</b></div>
        <div><small>${esc(t('Date'))}</small><b>${esc(day(b.date))}</b></div>
        <div><small>${esc(t('Boarding'))}</small><b>${hm(b.dep - 40 + 1440)}</b></div>
        <div><small>${esc(t('Departs'))}</small><b>${hm(b.dep)}</b></div>
        <div><small>${esc(t('Gate'))}</small><b>${esc(b.gate)}</b></div>
        <div><small>${esc(t('Seat'))}</small><b>${esc(b.seats[i])}</b></div>
        <div><small>${esc(t('Class'))}</small><b>${esc(t(FARES[b.fare][0]))}</b></div>
      </div>
    </div>
    <div class="kd-bp-stub"><small>${esc(t('Booking code'))}</small><b>${esc(b.pnr)}</b>${barcode(b.pnr + i, 150, 56)}${b.cancelled ? `<span class="kd-red">${esc(t('Cancelled'))}</span>` : ''}</div>
  </div>`;
}
function fDone(s, box) {
  const b = s.fl.booking;
  box.innerHTML = `<div class="kd-done">${mi('done', 72, 'kd-done-ic')}<h2>${esc(t('Your flight is booked!'))}</h2><p>${esc(t('Booking code {pnr}. Have a royal flight!', { pnr: b.pnr }))}</p></div>
    <div class="kd-bps-done">${b.names.map((_, i) => boardingPass(b, i)).join('')}</div>
    <div class="kd-row"><button type="button" class="kd-btn" data-k="fstep" data-step="trips">${esc(t('My trips'))}</button><button type="button" class="kd-btn ghost" data-k="fstep" data-step="search">${esc(t('Book another flight'))}</button></div>`;
}
function fTrips(s, box) {
  const list = K.me.trips;
  const up = list.filter((b) => !b.cancelled && b.date >= today()), past = list.filter((b) => b.cancelled || b.date < today()).reverse();
  const row = (b) => `<article class="kd-trip ${b.cancelled ? 'cancelled' : ''}" data-pnr="${esc(b.pnr)}">
    <div><b>${esc(cityName(b.from))} → ${esc(cityName(b.to))}</b><span>${esc(day(b.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))} · ${hm(b.dep)} · ${esc(b.code)} · ${esc(t(FARES[b.fare][0]))}</span>
      <small>${esc(t('Booking code {pnr}', { pnr: b.pnr }))} · ${esc(b.names.length === 1 ? t('1 passenger') : t('{n} passengers', { n: b.names.length }))} · ${coins(b.total)}${b.cancelled ? ' · ' + esc(t('Cancelled')) : ''}</small></div>
    <span class="kd-row"><button type="button" class="kd-btn small" data-k="bp">${esc(t('Boarding pass'))}</button>${!b.cancelled && b.date >= today() ? `<button type="button" class="kd-btn small ghost" data-k="cancel">${esc(t('Cancel'))}</button>` : ''}</span>
    <div class="kd-bps" hidden></div>
  </article>`;
  box.innerHTML = `<h2 class="kd-h2">${esc(t('Upcoming trips'))}</h2>${up.map(row).join('') || `<div class="kd-empty">${esc(t('No trips yet. Where do you want to go?'))}<button type="button" class="kd-btn" data-k="fstep" data-step="search">${esc(t('Book a flight'))}</button></div>`}
    ${past.length ? `<h2 class="kd-h2">${esc(t('Past and cancelled'))}</h2>${past.map(row).join('')}` : ''}`;
}

// ------------------------------------------------------------------ Beauties (ReSpace pins)
async function beauties(s, host) {
  host.innerHTML = `<h1 class="kd-h1">${esc(t('Beauties of the Kingdom'))}</h1>
    <p class="kd-lead">${esc(t('The most beautiful pins of the kingdom, from ReSpace. Pin a picture with #beauties to show it here.'))}</p>
    <div class="kd-beauty"><div class="kd-loading"><div class="kd-spin"></div></div></div>`;
  const pins = [], seen = new Set();
  for (const q of ['beauties', 'beauty', 'kingdom']) {
    const r = await req('rs:feed', { q, offset: 0 });
    for (const p of r.pins || []) if (!seen.has(p.id)) { seen.add(p.id); pins.push(p); }
  }
  if (pins.length < 12) { const r = await req('rs:feed', { offset: 0 }); for (const p of r.pins || []) if (!seen.has(p.id)) { seen.add(p.id); pins.push(p); } }
  const box = host.querySelector('.kd-beauty');
  if (!box) return;
  box.innerHTML = pins.map((p) => `<button type="button" class="kd-bpin" data-k="pin" data-pin="${esc(p.id)}"><img src="${esc(p.image)}" alt="${esc(p.title || '')}" loading="lazy" style="aspect-ratio:${p.w || 1}/${p.h || 1}">${p.title ? `<span>${esc(p.title)}</span>` : ''}</button>`).join('')
    || `<div class="kd-empty">${esc(t('No beauties yet. Be the first: pin a beautiful picture with #beauties.'))}</div>`;
}

// ------------------------------------------------------------------ clicks and forms
async function onClick(s, e) {
  const b = e.target.closest('[data-k]');
  if (!b || !s.el.contains(b)) return;
  const k = b.dataset.k, f = s.fl;
  switch (k) {
    case 'go': return go(s, b.dataset.p);
    case 'exit': return closeKingdom();
    case 'how': { const box = s.el.querySelector('.kd-howbox'); box.hidden = !box.hidden; b.setAttribute('aria-expanded', String(!box.hidden)); return; }
    case 'renew': s.renew = true; return page(s);
    case 'renewVisa': s.renew = !!K.me.visa; s.wantType = b.dataset.type; return go(s, 'visa');
    case 'answer': {
      const r = await req('kd:answer', { id: b.dataset.id, yes: !!b.dataset.yes });
      if (r.error) return toast(t(r.error), 'error');
      K.me = r.me;
      if (b.dataset.yes) toast(t('You said yes! Your marriage now waits for the royal stamp.'));
      return page(s);
    }
    case 'unpropose': {
      const r = await req('kd:unpropose');
      if (r.error) return toast(t(r.error), 'error');
      K.me = r.me;
      return page(s);
    }
    case 'divorce': {
      if (!(await confirmModal({ title: t('End the marriage?'), body: esc(t('You will no longer be married. Your children stay with both of you.')), submit: t('End the marriage'), danger: true }))) return;
      const r = await req('kd:divorce');
      if (r.error) return toast(t(r.error), 'error');
      K.me = r.me;
      return page(s);
    }
    case 'cert': return showCert(s, b.dataset.cert, b.dataset.id);
    case 'sing': return singAlong(b);
    case 'pick': { s.pick = b.dataset.id; page(s); const f = s.el.querySelector('#kd-placeform'); f?.scrollIntoView({ behavior: 'smooth', block: 'start' }); f?.querySelector('textarea')?.focus({ preventScroll: true }); return; }
    case 'leaveSchool': case 'quitJob': {
      const ls = b.dataset.k === 'leaveSchool';
      if (!(await confirmModal({ title: t(ls ? 'Leave this college?' : 'Quit this job?'), body: esc(t(ls ? 'You will also leave the college server.' : 'Your work contract ends.')), submit: t(ls ? 'Leave this college' : 'Quit this job'), danger: true }))) return;
      const r = await req('kd:' + b.dataset.k);
      if (r.error) return toast(t(r.error), 'error');
      K.me = r.me; return page(s);
    }
    case 'schoolServer': { const id = b.dataset.id; closeKingdom(); return (await import('./app.js')).navigate(id, null); }
    case 'uninvite': {
      const r = await req('kd:uninvite', { id: b.dataset.id });
      if (r.error) return toast(t(r.error), 'error');
      K.invited = r.invited; return page(s);
    }
    case 'tree': { s.treeUser = b.dataset.id; return go(s, 'tree'); }
    case 'adoptans': {
      const r = await req('kd:adoptAnswer', { id: b.dataset.id, yes: !!b.dataset.yes });
      if (r.error) return toast(t(r.error), 'error');
      K.me = r.me;
      if (b.dataset.yes) toast(t('You said yes! Your adoption now waits for the royal stamp.'));
      return page(s);
    }
    case 'leave': {
      if (!(await confirmModal({ title: t('Leave this family?'), body: esc(t('They will no longer be your parents in the Kingdom of ReTidl.')), submit: t('Leave this family'), danger: true }))) return;
      const r = await req('kd:leaveFamily');
      if (r.error) return toast(t(r.error), 'error');
      K.me = r.me;
      return page(s);
    }
    case 'withdraw': {
      if (!(await confirmModal({ title: t('Withdraw application?'), body: esc(t('Your application and your note will be deleted. You can apply again later.')), submit: t('Withdraw'), danger: true }))) return;
      const r = await req('kd:withdraw', { id: b.dataset.id });
      if (r.error) return toast(t(r.error), 'error');
      K.me = r.me;
      return page(s);
    }
    case 'unrenew': s.renew = false; return page(s);
    case 'flip': return s.el.querySelector('.kd-reid')?.classList.toggle('flipped');
    case 'download': return downloadReid();
    case 'city': s.city = b.dataset.city; return page(s);
    case 'flyto': f.q.to = b.dataset.city; if (f.q.from === f.q.to) f.q.from = f.q.to === 'RTC' ? 'MYH' : 'RTC'; f.step = 'search'; return go(s, 'flights');
    case 'flyfrom': f.q.from = b.dataset.city; if (f.q.from === f.q.to) f.q.to = f.q.from === 'RTC' ? 'MYH' : 'RTC'; f.step = 'search'; return go(s, 'flights');
    case 'route': f.q.from = b.dataset.from; f.q.to = b.dataset.to; f.step = 'results'; return page(s);
    case 'swap': { const fm = s.el.querySelector('[data-kf="fsearch"]'); [fm.from.value, fm.to.value] = [fm.to.value, fm.from.value]; return; }
    case 'day': f.q.date = b.dataset.day; return page(s);
    case 'fstep': {
      if (b.dataset.step === 'search') { f.seats = []; f.names = []; f.bags = 0; }
      f.step = b.dataset.step;
      return page(s);
    }
    case 'fare': f.flight = f.list.find((x) => x.id === b.dataset.flight); f.fare = b.dataset.fare; f.seats = []; f.step = 'seats'; return page(s);
    case 'seat': {
      const id = b.dataset.seat;
      if (f.seats.includes(id)) f.seats = f.seats.filter((x) => x !== id);
      else { if (f.seats.length >= f.q.pax) f.seats.shift(); f.seats.push(id); }
      s.el.querySelectorAll('.kd-seat[data-seat]').forEach((x) => { const i = f.seats.indexOf(x.dataset.seat); x.classList.toggle('mine', i >= 0); x.textContent = i >= 0 ? i + 1 : ''; });
      s.el.querySelector('.kd-chosen').innerHTML = Array.from({ length: f.q.pax }, (_, i) => `<div><span>${esc(t('Passenger {n}', { n: i + 1 }))}</span><b>${f.seats[i] || '—'}</b></div>`).join('');
      s.el.querySelector('.kd-seatside [data-step="pax"]').disabled = f.seats.length !== f.q.pax;
      return;
    }
    case 'bags': {
      const fm = s.el.querySelector('[data-kf="fpax"]');
      f.names = Array.from({ length: f.q.pax }, (_, i) => fm[`n${i}`].value);
      f.bags = Math.max(0, Math.min(f.q.pax * 2, (f.bags || 0) + Number(b.dataset.d)));
      return page(s);
    }
    case 'pay': {
      b.disabled = true;
      const done = processing(s.el.querySelector('.kd'), t('Paying with the Royal Treasury…'), ['Contacting the Royal Treasury', 'Holding your seats', 'Printing your boarding passes'], 2600);
      const [r] = await Promise.all([req('kd:book', { flight: f.flight.id, fare: f.fare, seats: f.seats, names: f.names, bags: f.bags || 0, cid: s.el.querySelector('#kd-cid')?.value.trim() || undefined }), wait(2600)]);
      done();
      if (r.error) { b.disabled = false; return toast(t(r.error), 'error'); }
      K.me = r.me; f.booking = r.booking; f.step = 'done'; f.seats = []; f.names = []; f.bags = 0;
      refreshHead(s);
      return page(s);
    }
    case 'bp': {
      const art = b.closest('[data-pnr]'), bp = art.querySelector('.kd-bps'), bk = K.me.trips.find((x) => x.pnr === art.dataset.pnr);
      if (bp.hidden) bp.innerHTML = bk.names.map((_, i) => boardingPass(bk, i)).join('');
      bp.hidden = !bp.hidden;
      return;
    }
    case 'cancel': {
      const bk = K.me.trips.find((x) => x.pnr === b.closest('[data-pnr]').dataset.pnr);
      const ok = await confirmModal({ title: t('Cancel this booking?'), body: esc(bk.fare === 'basic' ? t('Basic fares get half of the price back: {c}.', { c: coins(Math.round(bk.total / 2)) }) : t('You get the whole price back: {c}.', { c: coins(bk.total) })), submit: t('Cancel booking'), danger: true });
      if (!ok) return;
      const r = await req('kd:cancel', { pnr: bk.pnr });
      if (r.error) return toast(t(r.error), 'error');
      K.me = r.me;
      refreshHead(s);
      toast(t('Booking cancelled. {c} went back to your Royal Treasury account.', { c: coins(r.refund) }));
      return page(s);
    }
    case 'pin': return s.openPin?.(b.dataset.pin);
    case 'photo': {
      const key = b.closest('[data-key]').dataset.key;
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = 'image/*';
      inp.onchange = async () => {
        const img = await readImage(inp.files[0], 900).catch(() => null);
        if (!img) return toast(t('That picture could not be read.'), 'error');
        const up = await req('clips:photo', { image: img.url });
        if (up.error) return toast(t(up.error), 'error');
        if (!(await confirmModal({ title: t('Add the official photo'), body: esc(t('This photo is final: everyone will see it, and nobody can change or remove it later.')), submit: t('Add photo') }))) return;
        const r = await req('kd:official', { key, photo: up.url });
        if (r.error) return toast(t(r.error), 'error');
        K.officials.find((o) => o.key === key).photo = r.photo;
        page(s);
      };
      inp.click();
      return;
    }
  }
}
async function onSubmit(s, form) {
  const kind = form.dataset.kf, f = s.fl;
  const btn = form.querySelector('button:not([type])');
  if (kind === 'fsearch') {
    f.q = { from: form.from.value, to: form.to.value, date: form.date.value, pax: Number(form.pax.value) || 1 };
    if (f.q.from === f.q.to) return toast(t('Choose two different cities.'), 'error');
    if (!f.q.date || f.q.date < today()) return toast(t('Choose a date from today on.'), 'error');
    f.step = 'results';
    return page(s);
  }
  if (kind === 'fpax') {
    f.names = Array.from({ length: f.q.pax }, (_, i) => form[`n${i}`].value.trim());
    if (f.names.some((n) => n.length < 2)) return toast(t('Write the name of every passenger.'), 'error');
    f.step = 'pay';
    return page(s);
  }
  if (kind === 'visa') {
    if (!form.pin.checked) return toast(t('Please promise to pin at least one beautiful thing.'), 'error');
    btn.disabled = true;
    const done = processing(s.el.querySelector('.kd'), t('Sending your application to the Ministry of State…'), ['Checking your details', 'Attaching your note', 'Sending it for the royal stamp'], 2600);
    const [r] = await Promise.all([req('kd:visa', { type: form.type.value, stay: Number(form.stay.value), city: form.city.value, purpose: form.purpose.value, note: form.note.value, honest: form.honest.checked }), wait(2600)]);
    done();
    btn.disabled = false;
    if (r.error) return toast(t(r.error), 'error');
    K.me = r.me; s.renew = false;
    refreshHead(s);
    toast(t('Application sent. It now waits for the royal stamp.'));
    s.el.querySelector('.kd').scrollTop = 0;
    return page(s);
  }
  if (kind === 'enroll' || kind === 'hire') {
    const [id, what] = form.what.value.split('|');
    if (form.letter.value.trim().length < 30) return toast(t('Write your letter (at least {n} characters).', { n: 30 }), 'error');
    btn.disabled = true;
    const col = kind === 'enroll';
    const done = processing(s.el.querySelector('.kd'), t(col ? 'The admissions office is reading your letter…' : 'The company is reading your cover letter…'), col ? ['Reading your letter', 'Checking the program', 'Writing your admission letter'] : ['Reading your cover letter', 'Checking the job', 'Writing your contract'], 2400);
    const [r] = await Promise.all([req(col ? 'kd:enroll' : 'kd:hire', col ? { college: id, program: what, letter: form.letter.value } : { company: id, job: what, letter: form.letter.value }), wait(2400)]);
    done();
    btn.disabled = false;
    if (r.error) return toast(t(r.error), 'error');
    K.me = r.me; s.pick = null;
    toast(t(col ? (r.serverId ? 'You were accepted at {place}! You joined its server.' : 'You were accepted at {place}!') : 'You got the job at {place}!', { place: t((col ? collegeOf(id) : companyOf(id))?.name || '') }));
    s.el.querySelector('.kd').scrollTop = 0;
    return page(s);
  }
  if (kind === 'invite') {
    btn.disabled = true;
    const r = await req('kd:invite', { username: form.username.value });
    btn.disabled = false;
    if (r.error) return toast(t(r.error), 'error');
    K.invited = r.invited;
    toast(t('Invitation sent.'));
    return page(s);
  }
  if (kind === 'citizen') {
    btn.disabled = true;
    const done = processing(s.el.querySelector('.kd'), t('Sending your citizenship application…'), ['Marking your test', 'Recording your oath', 'Sending it for the royal stamp'], 3000);
    const [r] = await Promise.all([req('kd:citizen', { city: form.city.value, oath: form.oath.checked, note: form.note.value, answers: K.quiz.map((_, i) => form.querySelector(`[name=q${i}]:checked`)?.value ?? -1) }), wait(3000)]);
    done();
    btn.disabled = false;
    if (r.error) return toast(t(r.error), 'error');
    K.me = r.me;
    refreshHead(s);
    toast(t('Application sent. It now waits for the royal stamp.'));
    s.el.querySelector('.kd').scrollTop = 0;
    return page(s);
  }
  if (kind === 'propose' || kind === 'adopt') {
    btn.disabled = true;
    const r = await req(kind === 'propose' ? 'kd:propose' : 'kd:adopt', kind === 'propose'
      ? { username: form.username.value, city: form.city.value, note: form.note.value }
      : form.who.value === 'user' ? { username: form.username.value, note: form.note.value } : { name: form.name.value, age: Number(form.age.value), note: form.note.value });
    btn.disabled = false;
    if (r.error) return toast(t(r.error), 'error');
    K.me = r.me;
    toast(t(kind === 'propose' ? 'Your proposal was sent.' : form.who?.value === 'user' ? 'Your request was sent. They can say yes or no.' : 'Application sent. It now waits for the royal stamp.'));
    return page(s);
  }
  if (kind === 'home') {
    btn.disabled = true;
    const r = await req('kd:home', { city: form.city.value, show: form.show.checked });
    btn.disabled = false;
    if (r.error) return toast(t(r.error), 'error');
    K.me = r.me;
    toast(t('Saved'));
    return page(s);
  }
  if (kind === 'allowance') {
    btn.disabled = true;
    const r = await req('kd:allowance', { cid: form.cid.value });
    btn.disabled = false;
    if (r.error) return toast(t(r.error), 'error');
    K.me = r.me;
    refreshHead(s);
    toast(t('{c} from the Royal Treasury are yours.', { c: coins(r.amount) }));
    return page(s);
  }
}
