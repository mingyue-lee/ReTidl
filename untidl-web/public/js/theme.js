// Theme engine: every color in app.css is a CSS variable; this sets them at runtime.
// Built-in defaults plus your own choice (a preset from Settings → Themes), saved on this device.
import { prefs, savePrefs, lsSet } from './util.js';
import { LANG } from './i18n.js';

export const THEME_GROUPS = [
  ['Backgrounds', [
    ['bg-3', 'Server list & title bar', '#0c0a14'],
    ['bg-2', 'Sidebar & panels', '#12101c'],
    ['bg-1', 'Chat area', '#181525'],
    ['bg-4', 'User panel', '#0f0d18'],
    ['bg-float', 'Menus & popups', '#08070e'],
    ['bg-input', 'Message box', '#221e33'],
    ['bg-input-dark', 'Text fields', '#0c0a14'],
  ]],
  ['Accent', [
    ['brand', 'Accent', '#8b5cf6'],
    ['brand-hover', 'Accent (hover)', '#7c3aed'],
    ['on-brand', 'Text on accent', '#ffffff'],
    ['brand-text', 'Accent text', '#c4b5fd'],
    ['link', 'Links', '#67e8f9'],
  ]],
  ['Text', [
    ['text-strong', 'Headings', '#f7f5ff'],
    ['text', 'Text', '#e2def2'],
    ['muted', 'Muted text', '#a39cc0'],
    ['faint', 'Faint text', '#7d7699'],
    ['icon', 'Icons', '#b5aed4'],
    ['tint', 'Hover & divider tint', '#c4b5fd'],
  ]],
  ['Status', [
    ['green', 'Online & speaking', '#34d399'],
    ['green-btn', 'Success buttons', '#6d28d9'],
    ['red', 'Danger', '#f23f43'],
    ['yellow', 'Idle & mentions', '#f0b232'],
  ]],
];
export const KEYS = THEME_GROUPS.flatMap(([, rows]) => rows.map(([k]) => k));
export const DEFAULTS = Object.fromEntries(THEME_GROUPS.flatMap(([, rows]) => rows.map(([k, , d]) => [k, d])));

export const PRESETS = [
  { id: 'graphite', name: 'Nebula', theme: {} },
  { id: 'synthwave', name: 'Synthwave', theme: {
    'bg-3': '#0d0221', 'bg-2': '#140433', 'bg-1': '#1b0a3f', 'bg-4': '#11032a', 'bg-float': '#08011a', 'bg-input': '#241152', 'bg-input-dark': '#0d0221',
    brand: '#ff2bd6', 'brand-hover': '#e011bb', 'on-brand': '#ffffff', 'brand-text': '#ff9ef0', link: '#22e4ff',
    'text-strong': '#fff5fe', text: '#f0dcff', muted: '#b49bd6', faint: '#8a74ad', icon: '#c8b2ea', tint: '#e2b8ff', green: '#22e4ff', 'green-btn': '#c0149f',
  } },
  // (Settings → Themes' big "Light" card; "Dark" is Nebula, the default)
  { id: 'light', name: 'Light', theme: {
    'bg-3': '#e3e5e8', 'bg-2': '#f2f3f5', 'bg-1': '#ffffff', 'bg-4': '#ebedef', 'bg-float': '#ffffff', 'bg-input': '#ebedef', 'bg-input-dark': '#e3e5e8',
    brand: '#4d11ac', 'brand-hover': '#3d0c89', 'on-brand': '#ffffff', 'brand-text': '#36097c', link: '#3c0580',
    'text-strong': '#060607', text: '#2e3338', muted: '#5c5e66', faint: '#80848e', icon: '#4e5058', tint: '#4e5058',
    green: '#620fbe', 'green-btn': '#3d0c89', red: '#da373c', yellow: '#b07a0c',
  } },
  { id: 'treesap', name: 'Amethyst', theme: {
    'bg-3': '#1c0a36', 'bg-2': '#322040', 'bg-1': '#3e284f', 'bg-4': '#29173b', 'bg-float': '#130429', 'bg-input': '#4a325e', 'bg-input-dark': '#1c0a36',
    'text-strong': '#ece6f7', text: '#d9d0ec', muted: '#b1a1d0', faint: '#a497b9', icon: '#bfafdc', tint: '#c4b5fd',
  } },
  { id: 'forest', name: 'Deep Space', theme: {
    'bg-3': '#13091f', 'bg-2': '#1f1329', 'bg-1': '#271834', 'bg-4': '#1a0f25', 'bg-float': '#0e0717', 'bg-input': '#30203f', 'bg-input-dark': '#13091f',
    'text-strong': '#ece6f7', text: '#d9d0ec', muted: '#b1a1d0', faint: '#a497b9', icon: '#bfafdc', tint: '#c4b5fd',
    brand: '#a78bfa', 'brand-hover': '#7c44da', link: '#c4b5fd',
  } },
  { id: 'classic', name: 'Classic Dark', theme: {
    'bg-3': '#1e1f22', 'bg-2': '#2b2d31', 'bg-1': '#313338', 'bg-4': '#232428', 'bg-float': '#111214', 'bg-input': '#383a40', 'bg-input-dark': '#1e1f22',
    brand: '#5865f2', 'brand-hover': '#4752c4', 'on-brand': '#ffffff', 'brand-text': '#c9cdfb', link: '#00a8fc',
    'text-strong': '#f2f3f5', text: '#dbdee1', muted: '#949ba4', faint: '#80848e', icon: '#b5bac1', tint: '#b5bac1', green: '#23a55a', 'green-btn': '#248046',
  } },
  { id: 'midnight', name: 'Midnight', theme: {
    'bg-3': '#0d1117', 'bg-2': '#141a23', 'bg-1': '#1a212c', 'bg-4': '#111720', 'bg-float': '#0a0e14', 'bg-input': '#232c39', 'bg-input-dark': '#0d1117',
    brand: '#4c8dff', 'brand-hover': '#3b76e0', 'on-brand': '#ffffff', 'brand-text': '#a9c7ff', link: '#6aa6ff',
    'text-strong': '#f0f4fa', text: '#d5dde8', muted: '#8b97a8', faint: '#6f7b8c', icon: '#a7b3c4', tint: '#b8c6da', green: '#3fb950', 'green-btn': '#238636',
  } },
  { id: 'ocean', name: 'Deep Ocean', theme: {
    'bg-3': '#0f1a1c', 'bg-2': '#152326', 'bg-1': '#1b2b2f', 'bg-4': '#122022', 'bg-float': '#0a1214', 'bg-input': '#223539', 'bg-input-dark': '#0f1a1c',
    brand: '#2bb3a3', 'brand-hover': '#22978a', 'on-brand': '#06201d', 'brand-text': '#9fe3da', link: '#4fd1c1',
    'text-strong': '#eefaf8', text: '#d3e6e3', muted: '#8aa6a2', faint: '#6d8683', icon: '#a6c2be', tint: '#b9d9d4', green: '#3ecf8e', 'green-btn': '#1f8a5b',
  } },
  { id: 'plum', name: 'Plum', theme: {
    'bg-3': '#1a1320', 'bg-2': '#221a2a', 'bg-1': '#2a2133', 'bg-4': '#1e1725', 'bg-float': '#130e18', 'bg-input': '#33293d', 'bg-input-dark': '#1a1320',
    brand: '#b57bee', 'brand-hover': '#9d62d8', 'on-brand': '#1a0f24', 'brand-text': '#dcc2f7', link: '#c99bf5',
    'text-strong': '#f6f0fb', text: '#e3d9ec', muted: '#a596b3', faint: '#85778f', icon: '#bfaed0', tint: '#d5c5e6', green: '#57d38c', 'green-btn': '#2e8b57',
  } },
  { id: 'sakura', name: 'Sakura Night', theme: {
    'bg-3': '#1c1417', 'bg-2': '#251b1f', 'bg-1': '#2d2126', 'bg-4': '#20171b', 'bg-float': '#140e10', 'bg-input': '#36282e', 'bg-input-dark': '#1c1417',
    brand: '#f07fa6', 'brand-hover': '#d8678f', 'on-brand': '#2a0b16', 'brand-text': '#f9c5d7', link: '#ff9fc0',
    'text-strong': '#fcf2f5', text: '#eddde3', muted: '#b096a0', faint: '#8e7780', icon: '#c9b0ba', tint: '#e3c9d3', green: '#5fd08f', 'green-btn': '#2f8a58',
  } },
  { id: 'ember', name: 'Ember', theme: {
    'bg-3': '#1a1614', 'bg-2': '#221d1a', 'bg-1': '#2a2420', 'bg-4': '#1e1917', 'bg-float': '#120f0d', 'bg-input': '#342c27', 'bg-input-dark': '#1a1614',
    brand: '#f08a3c', 'brand-hover': '#d8742a', 'on-brand': '#1f1006', 'brand-text': '#f7c79f', link: '#ffa25c',
    'text-strong': '#fbf4ee', text: '#ebe0d6', muted: '#ad9d90', faint: '#8c7d71', icon: '#c7b6a8', tint: '#e0cbb9', green: '#6cc070', 'green-btn': '#3d8a41',
  } },
  { id: 'mocha', name: 'Mocha', theme: {
    'bg-3': '#1b1612', 'bg-2': '#241e19', 'bg-1': '#2c251f', 'bg-4': '#1f1a15', 'bg-float': '#13100d', 'bg-input': '#362d26', 'bg-input-dark': '#1b1612',
    brand: '#c8955a', 'brand-hover': '#b07f46', 'on-brand': '#22160a', 'brand-text': '#ead0ad', link: '#deb07a',
    'text-strong': '#f8f1e9', text: '#e8ddd0', muted: '#a8998a', faint: '#87796c', icon: '#c2b3a3', tint: '#dac8b4', green: '#8fbf5a', 'green-btn': '#5b7f33',
  } },
  { id: 'black', name: 'Pure Black', theme: {
    'bg-3': '#000000', 'bg-2': '#070707', 'bg-1': '#0c0c0c', 'bg-4': '#050505', 'bg-float': '#000000', 'bg-input': '#161616', 'bg-input-dark': '#000000',
    'text-strong': '#ffffff', text: '#e6e6e6', muted: '#9a9a9a', faint: '#7a7a7a', icon: '#b5b5b5', tint: '#d0d0d0',
  } },
  // (0.309: more themes)
  { id: 'nordic', name: 'Nordic Frost', theme: {
    'bg-3': '#1f242d', 'bg-2': '#272d38', 'bg-1': '#2e3440', 'bg-4': '#242a33', 'bg-float': '#191d24', 'bg-input': '#3b4252', 'bg-input-dark': '#1f242d',
    brand: '#88c0d0', 'brand-hover': '#6fa8b9', 'on-brand': '#10222a', 'brand-text': '#cde8f0', link: '#8fbcbb',
    'text-strong': '#eceff4', text: '#d8dee9', muted: '#9aa3b2', faint: '#7b8496', icon: '#b3bccb', tint: '#c5d0e0', green: '#a3be8c', 'green-btn': '#5e8a4a', red: '#bf616a', yellow: '#ebcb8b',
  } },
  { id: 'aurora', name: 'Aurora', theme: {
    'bg-3': '#0b1220', 'bg-2': '#101a2c', 'bg-1': '#152238', 'bg-4': '#0e1626', 'bg-float': '#070c16', 'bg-input': '#1d2c47', 'bg-input-dark': '#0b1220',
    brand: '#3ee6b0', 'brand-hover': '#2cc795', 'on-brand': '#052119', 'brand-text': '#b4f5df', link: '#59d7ff',
    'text-strong': '#effbf7', text: '#d2e6e2', muted: '#89a3b0', faint: '#6a8290', icon: '#a3c2c8', tint: '#bfe9df', green: '#3fb950', 'green-btn': '#238636',
  } },
  { id: 'sunset', name: 'Sunset Boulevard', theme: {
    'bg-3': '#1d1320', 'bg-2': '#26182a', 'bg-1': '#2f1d33', 'bg-4': '#22152a', 'bg-float': '#140d16', 'bg-input': '#3a2540', 'bg-input-dark': '#1d1320',
    brand: '#ff7a59', 'brand-hover': '#e5603f', 'on-brand': '#2b0d06', 'brand-text': '#ffc2b0', link: '#ffa06b',
    'text-strong': '#fff3ef', text: '#f0dcd6', muted: '#b79aa6', faint: '#937b86', icon: '#cfb0bc', tint: '#ecc8d2', green: '#5fd38f', 'green-btn': '#2f8a57',
  } },
  { id: 'crimson', name: 'Crimson', theme: {
    'bg-3': '#160c0e', 'bg-2': '#1f1114', 'bg-1': '#28161a', 'bg-4': '#1b0f12', 'bg-float': '#0f0809', 'bg-input': '#351d22', 'bg-input-dark': '#160c0e',
    brand: '#e5484d', 'brand-hover': '#c93338', 'on-brand': '#ffffff', 'brand-text': '#f7b4b6', link: '#ff7b7f',
    'text-strong': '#fdf1f2', text: '#eedadc', muted: '#ad9195', faint: '#8b7276', icon: '#c9a9ad', tint: '#e4c4c8', green: '#46c46a', 'green-btn': '#26834a',
  } },
  { id: 'neon', name: 'Neon Night', theme: {
    'bg-3': '#07060d', 'bg-2': '#0e0c18', 'bg-1': '#141122', 'bg-4': '#0b0914', 'bg-float': '#040308', 'bg-input': '#1f1a33', 'bg-input-dark': '#07060d',
    brand: '#ff3df5', 'brand-hover': '#e026d8', 'on-brand': '#1d0620', 'brand-text': '#ffb3fb', link: '#3df5ff',
    'text-strong': '#fbf5ff', text: '#e4dcf5', muted: '#9b92b8', faint: '#7a7296', icon: '#b8aee0', tint: '#d9c8ff', green: '#3dff9a', 'green-btn': '#13a35b', red: '#ff4d6d', yellow: '#fff23d',
  } },
  { id: 'royal', name: 'Royal Gold', theme: {
    'bg-3': '#0c0a06', 'bg-2': '#14110a', 'bg-1': '#1b170e', 'bg-4': '#100d08', 'bg-float': '#070604', 'bg-input': '#272114', 'bg-input-dark': '#0c0a06',
    brand: '#e5b94e', 'brand-hover': '#c99d37', 'on-brand': '#1f1604', 'brand-text': '#f5dfa4', link: '#f2cb6a',
    'text-strong': '#fff9ea', text: '#efe4c8', muted: '#ab9e7d', faint: '#897e62', icon: '#cdbd92', tint: '#e8d7a8', green: '#7fcf5a', 'green-btn': '#4b8a2a',
  } },
  { id: 'slate', name: 'Slate', theme: {
    'bg-3': '#15181c', 'bg-2': '#1c2025', 'bg-1': '#23282e', 'bg-4': '#191c21', 'bg-float': '#0f1114', 'bg-input': '#2d333b', 'bg-input-dark': '#15181c',
    brand: '#7c8da6', 'brand-hover': '#677892', 'on-brand': '#0b1018', 'brand-text': '#cfd8e6', link: '#9fb3d1',
    'text-strong': '#f1f4f8', text: '#d8dde4', muted: '#8f98a4', faint: '#717a86', icon: '#aab3bf', tint: '#c4ccd8', green: '#3fb950', 'green-btn': '#238636',
  } },
  { id: 'emerald', name: 'Emerald City', theme: {
    'bg-3': '#06140f', 'bg-2': '#0b1d16', 'bg-1': '#10261d', 'bg-4': '#081812', 'bg-float': '#030c09', 'bg-input': '#173528', 'bg-input-dark': '#06140f',
    brand: '#34d399', 'brand-hover': '#22b884', 'on-brand': '#042016', 'brand-text': '#b2f0d6', link: '#5eead4',
    'text-strong': '#effcf6', text: '#d1ece0', muted: '#88ab9b', faint: '#6a8b7c', icon: '#a6c9b8', tint: '#c2e5d5', green: '#3fb950', 'green-btn': '#238636',
  } },
  { id: 'grape', name: 'Grape Soda', theme: {
    'bg-3': '#140b24', 'bg-2': '#1c1030', 'bg-1': '#24153c', 'bg-4': '#180d2a', 'bg-float': '#0d0718', 'bg-input': '#2f1d4d', 'bg-input-dark': '#140b24',
    brand: '#9d6bff', 'brand-hover': '#8452ea', 'on-brand': '#ffffff', 'brand-text': '#d4bfff', link: '#c29bff',
    'text-strong': '#f8f3ff', text: '#e2d8f5', muted: '#a294bf', faint: '#82769c', icon: '#bcaedb', tint: '#d6c8f2', green: '#4ade80', 'green-btn': '#16a34a',
  } },
  { id: 'cherrycola', name: 'Cherry Cola', theme: {
    'bg-3': '#170a0a', 'bg-2': '#211010', 'bg-1': '#2a1515', 'bg-4': '#1c0c0c', 'bg-float': '#100606', 'bg-input': '#371d1d', 'bg-input-dark': '#170a0a',
    brand: '#ff6b81', 'brand-hover': '#e8516a', 'on-brand': '#2a0610', 'brand-text': '#ffc2cc', link: '#ff9aa8',
    'text-strong': '#fff2f3', text: '#f0dada', muted: '#b39595', faint: '#917676', icon: '#cfadad', tint: '#e8c6c6', green: '#58d68d', 'green-btn': '#2e8b57',
  } },
  { id: 'lavender', name: 'Lavender (light)', theme: {
    'bg-3': '#e6e1f2', 'bg-2': '#f1edf9', 'bg-1': '#fbfaff', 'bg-4': '#ebe6f5', 'bg-float': '#ffffff', 'bg-input': '#e9e4f4', 'bg-input-dark': '#e6e1f2',
    brand: '#7a52d6', 'brand-hover': '#6440bf', 'on-brand': '#ffffff', 'brand-text': '#5b39b8', link: '#6a41c9',
    'text-strong': '#1b1530', text: '#352d4d', muted: '#6c6385', faint: '#8f88a6', icon: '#5b5375', tint: '#5b5375', green: '#3f8a3f', 'green-btn': '#2f7a33', red: '#d92d3a', yellow: '#a86d00',
  } },
  { id: 'mint', name: 'Mint (light)', theme: {
    'bg-3': '#dcefe7', 'bg-2': '#ebf7f2', 'bg-1': '#fbfffd', 'bg-4': '#e2f2eb', 'bg-float': '#ffffff', 'bg-input': '#e1f1ea', 'bg-input-dark': '#dcefe7',
    brand: '#13946b', 'brand-hover': '#0f7d5a', 'on-brand': '#ffffff', 'brand-text': '#0d6e50', link: '#0f7d5a',
    'text-strong': '#0c2219', text: '#24392f', muted: '#5c7368', faint: '#7f948a', icon: '#4b6359', tint: '#4b6359', green: '#13946b', 'green-btn': '#0f7d5a', red: '#d92d3a', yellow: '#a86d00',
  } },
  { id: 'peach', name: 'Peach (light)', theme: {
    'bg-3': '#f7e2d6', 'bg-2': '#fcefe7', 'bg-1': '#fffaf6', 'bg-4': '#f9e7dd', 'bg-float': '#ffffff', 'bg-input': '#f6e4da', 'bg-input-dark': '#f7e2d6',
    brand: '#e2612f', 'brand-hover': '#c95022', 'on-brand': '#ffffff', 'brand-text': '#b5461c', link: '#c95022',
    'text-strong': '#2b160d', text: '#4a3127', muted: '#8a6b5e', faint: '#a88d81', icon: '#735a4f', tint: '#735a4f', green: '#3c8a3a', 'green-btn': '#2f7a2d', red: '#d92d3a', yellow: '#a86d00',
  } },
  { id: 'sky', name: 'Sky (light)', theme: {
    'bg-3': '#dbe8f6', 'bg-2': '#eaf2fb', 'bg-1': '#fafcff', 'bg-4': '#e1ecf8', 'bg-float': '#ffffff', 'bg-input': '#e3edf8', 'bg-input-dark': '#dbe8f6',
    brand: '#2f74d0', 'brand-hover': '#245fb0', 'on-brand': '#ffffff', 'brand-text': '#1f56a1', link: '#245fb0',
    'text-strong': '#0d1b2e', text: '#26374d', muted: '#5d6f86', faint: '#8191a6', icon: '#4b5d74', tint: '#4b5d74', green: '#2f8a4a', 'green-btn': '#24753c', red: '#d92d3a', yellow: '#a86d00',
  } },
  { id: 'sand', name: 'Sand (light)', theme: {
    'bg-3': '#ebe3d3', 'bg-2': '#f4efe4', 'bg-1': '#fdfbf6', 'bg-4': '#efe8db', 'bg-float': '#ffffff', 'bg-input': '#eee6d7', 'bg-input-dark': '#ebe3d3',
    brand: '#9b7a2f', 'brand-hover': '#836624', 'on-brand': '#ffffff', 'brand-text': '#76591f', link: '#836624',
    'text-strong': '#231c0e', text: '#40372a', muted: '#7a705f', faint: '#9a917f', icon: '#655c4b', tint: '#655c4b', green: '#5d8a2f', 'green-btn': '#4b7524', red: '#d92d3a', yellow: '#a86d00',
  } },
  { id: 'rose', name: 'Rose (light)', theme: {
    'bg-3': '#f5dde3', 'bg-2': '#fbecf0', 'bg-1': '#fffafb', 'bg-4': '#f8e3e9', 'bg-float': '#ffffff', 'bg-input': '#f6e1e7', 'bg-input-dark': '#f5dde3',
    brand: '#d6336c', 'brand-hover': '#b92a5c', 'on-brand': '#ffffff', 'brand-text': '#a32551', link: '#b92a5c',
    'text-strong': '#2b0d18', text: '#4a2a35', muted: '#8a6571', faint: '#a8878f', icon: '#73525c', tint: '#73525c', green: '#2f8a4a', 'green-btn': '#24753c', red: '#d92d3a', yellow: '#a86d00',
  } },
];
export const presetTheme = (id) => ({ ...DEFAULTS, ...(PRESETS.find((p) => p.id === id)?.theme || {}) });
/** Id of the preset the current colors match, or null for custom colors. */
export function currentPreset() {
  const cur = currentTheme();
  return PRESETS.find((p) => KEYS.every((k) => presetTheme(p.id)[k].toLowerCase() === cur[k].toLowerCase()))?.id || null;
}

export const isHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ');
const shade = (hex, f) => '#' + [1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * f))).toString(16).padStart(2, '0')).join('');

const clean = (t) => Object.fromEntries(Object.entries(t || {}).filter(([k, v]) => KEYS.includes(k) && isHex(v)));

export const baseTheme = () => ({ ...DEFAULTS });
export const currentTheme = () => ({ ...baseTheme(), ...clean(prefs.theme) });

export function applyTheme() {
  const t = currentTheme();
  const root = document.documentElement.style;
  const vars = {};
  for (const k of KEYS) vars['--' + k] = t[k];
  vars['--tint-rgb'] = rgb(t.tint);
  vars['--brand-rgb'] = rgb(t.brand);
  vars['--on-brand-rgb'] = rgb(t['on-brand']);
  vars['--green-rgb'] = rgb(t.green);
  vars['--green-btn-rgb'] = rgb(t['green-btn']);
  vars['--green-btn-hover'] = shade(t['green-btn'], 0.82);
  vars['--bg-modal'] = t['bg-1'];
  vars['--red-btn'] = shade(t.red, 0.9);
  vars['--red-btn-hover'] = shade(t.red, 0.66);
  vars['--mention-bar'] = t.yellow;
  vars['--mention-bg'] = `rgba(${rgb(t.yellow)}, .1)`;
  for (const [k, v] of Object.entries(vars)) root.setProperty(k, v);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t['bg-3']);
  lsSet('accord.themeCache', vars); // lets the loading screen use these colors on the next start
  window.accordNative?.setThemeColors?.({ background: t['bg-3'], symbols: t.icon });
  // (the phone app's native screens take the same colors and language: components/WebHost.js 'prefs')
  // (the same language as mobileapp.js sends: the page's lang attribute could still be empty here, and a different value
  // each time made the phone app restart over and over in Phone web)
  window.ReactNativeWebView?.postMessage(JSON.stringify({ type: 'prefs', theme: t, lang: LANG }));
}

/** Your own override for one color (null = back to the base). */
// ---- Saved to your account: change the theme on one device, and the others take it (server: theme:sync)
let pushT = null, quiet = false;
function push() {
  if (quiet) return;
  prefs.themeAt = Date.now();
  savePrefs();
  clearTimeout(pushT);
  pushT = setTimeout(() => import('./net.js').then(async (n) => {
    if (!n.socket) return;
    const r = await n.req('theme:sync', { theme: clean(prefs.theme), auto: !!prefs.themeAuto });
    // (the server's time from now on, so two devices' clocks can't disagree)
    if (r?.at) { prefs.themeAt = r.at; savePrefs(); }
  }), 700);
}
/** the account's theme, from the server (on start, and when another device changes it) */
export function syncFromServer(x, uid) {
  // (the theme on this device was another account's: after switching accounts, this account's own theme wins and
  // the other account's is never copied onto it)
  const other = !!(uid && prefs.themeFor && prefs.themeFor !== uid);
  if (uid && prefs.themeFor !== uid) { prefs.themeFor = uid; savePrefs(); }
  // nothing on the account yet: this device's theme goes there (also one picked before themes were saved to accounts)
  if (!x) { if (!other && (prefs.themeAt || Object.keys(clean(prefs.theme)).length || prefs.themeAuto === false)) push(); return; }
  if (!other && (prefs.themeAt || 0) > (x.at || 0)) return push();
  if (!other && (prefs.themeAt || 0) === x.at) return;
  quiet = true;
  try {
    prefs.themeAt = x.at;
    prefs.themeAuto = !!x.auto;
    if (x.auto) followDevice();
    else setTheme(x.theme || {});
    savePrefs();
  } finally { quiet = false; }
  document.dispatchEvent(new CustomEvent('accord:theme'));
}
export function setColor(key, hex) {
  const mine = clean(prefs.theme);
  if (hex && isHex(hex) && hex.toLowerCase() !== baseTheme()[key].toLowerCase()) mine[key] = hex.toLowerCase();
  else delete mine[key];
  prefs.theme = mine;
  savePrefs();
  applyTheme();
  push();
}
export function setTheme(theme) {
  // store only what differs from the base, so a later published theme still shows through
  const base = baseTheme();
  prefs.theme = Object.fromEntries(Object.entries(clean(theme)).filter(([k, v]) => v.toLowerCase() !== base[k].toLowerCase()));
  savePrefs();
  applyTheme();
  push();
}
export function applyPreset(id) {
  const p = PRESETS.find((x) => x.id === id);
  if (p) setTheme({ ...DEFAULTS, ...p.theme });
}

// ---- Automatic: Light or Dark with the device. On by default everywhere (phone and computer), until a theme is picked by hand
const lightMQ = window.matchMedia?.('(prefers-color-scheme: light)');
/** is the theme following the device? (prefs.themeAuto; a phone with no theme of its own: yes) */
export const isAuto = () => (prefs.themeAuto ?? !Object.keys(clean(prefs.theme)).length);
function followDevice() {
  if (!isAuto()) return;
  // (on by default on a phone: kept on for good, as the light theme it may put on counts as a theme of its own)
  if (prefs.themeAuto === undefined) { prefs.themeAuto = true; savePrefs(); }
  const want = lightMQ?.matches ? 'light' : 'graphite';
  // (the device's choice: not a change to save to the account)
  const was = quiet;
  quiet = true;
  try { if (currentPreset() !== want) applyPreset(want); } finally { quiet = was; }
}
export function setAuto(on) {
  prefs.themeAuto = !!on;
  savePrefs();
  if (on) followDevice();
  push();
}
/** a theme picked by hand: Automatic is off from then on */
export function pickPreset(id) {
  prefs.themeAuto = false;
  applyPreset(id);
}
lightMQ?.addEventListener?.('change', followDevice);

applyTheme();
followDevice();
