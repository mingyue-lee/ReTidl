// Live translate: messages in another language, shown in yours.
//   - the translate button on a message (hover, or the message menu) translates that one; again shows the original
//   - auto-translate is on everywhere (DMs, groups and server channels): every message that isn't in your
//     language is translated as it comes in. The button at the top of a chat turns it off there (remembered on this device)
// Server channels and unencrypted DMs go through ReTidl's server (server/translate.js, DeepL). End-to-end encrypted
// messages never leave this device: they are translated by the browser's own translator (newer Chrome / Edge), and
// where there is none, they simply aren't translated.
import { S } from './state.js';
import { req } from './net.js';
import { t, LANG, LOCALE } from './i18n.js';
import { lsGet, lsSet, toast, esc } from './util.js';
import { icon } from './icons.js';

const tr = new Map(); // message id -> { v: its edit, pending } | { v, text, from, orig } | { v, same } | { v, none }
// (on by default in every chat; the button at the top turns it off for that chat, remembered on this device)
const off = new Set(lsGet('accord.autotr.off', []));
let quietUntil = 0; // (the server said no, e.g. the month's amount is used up: auto-translate rests a while)

export const serverOn = () => !!S.me?.translate;
export const deviceOn = () => typeof self !== 'undefined' && 'Translator' in self && 'LanguageDetector' in self;
/** is there any way to translate in this chat (the button at the top shows only then) */
export const available = (c) => serverOn() || (deviceOn() && (c?.type === 'dm' || c?.type === 'group'));
export const isAuto = (id) => !off.has(id);
export function toggleAuto(c) {
  if (off.has(c.id)) off.delete(c.id); else off.add(c.id);
  lsSet('accord.autotr.off', [...off]);
  toast(!off.has(c.id) ? t('Auto-translate is on in this chat. Messages in other languages are shown in yours.') : t('Auto-translate is off in this chat.'));
  redraw(c.id);
}

// ---------------------------------------------------------------- is it in my language already?
// (a quick guess from the letters and the most common words, so auto-translate doesn't ask about every
// "ok" and "haha". When unsure it asks: the server answers "same language" and nothing is shown.)
const WORDS = {
  en: 'the and is are you i to it what this that my your have not was for with just do so at in on of a we me be can will ok okay haha lol lmao yes yeah thanks hi hello hey',
  tr: 've bir bu ne da de mi çok ben sen var yok için ama gibi neden nasıl evet hayır şey',
  es: 'el la que de y es no un una por hola como pero para los las muy qué sí yo tu',
  de: 'der die das und ist nicht ich du ein eine zu mit auf für was wie aber ja nein danke hallo auch noch mal schon',
};
function guess(text) {
  const s = String(text).replace(/https?:\/\/\S+|<a?:\w+:\d+>|<[@#][!&]?\d+>|:[a-z0-9_+-]{2,32}:|`[^`]*`/gi, ' ');
  if (/[가-힯]/.test(s)) return 'ko';
  if (/[぀-ヿ]/.test(s)) return 'ja';
  if (/[一-鿿]/.test(s)) return 'zh';
  if (/[Ѐ-ӿ]/.test(s)) return 'ru';
  const words = s.toLowerCase().match(/[a-zçğıöşüñáéíóúäß]+/g);
  if (!words) return null; // (only emoji, numbers, links: nothing to translate)
  if (/[ğış]/.test(s)) return 'tr';
  if (/[ñ¿¡]/.test(s)) return 'es';
  if (/[äß]/.test(s)) return 'de';
  let best = null, top = 0;
  for (const [l, list] of Object.entries(WORDS)) {
    const set = new Set(list.split(' '));
    const n = words.filter((w) => set.has(w)).length;
    if (n > top) { top = n; best = l; }
  }
  return best || (words.join('').length < 4 ? null : 'latin');
}
// (Latin letters with no Turkish or Spanish sign and no common word of either: most likely English)
// Auto-translate only translates from ReTidl's own languages. Anything else (other scripts, or Latin letters that
// match none of English, Turkish or Spanish) is left as it is; the translate button still works on it by hand.
const SUPPORTED = ['en', 'zh', 'tr', 'ja', 'ko', 'es', 'ru', 'de'];
const OTHER_SCRIPT = /[֐-ۿऀ-෿฀-໿Ͱ-ϿႠ-ჿ԰-֏]/; // Hebrew, Arabic, Indic, Thai, Lao, Greek, Georgian, Armenian
const wantsAuto = (text) => { if (OTHER_SCRIPT.test(text)) return false; const g = guess(text); return SUPPORTED.includes(g) && g !== LANG; };
const supported = (from) => !from || SUPPORTED.includes(String(from).slice(0, 2).toLowerCase());

// ---------------------------------------------------------------- what a message shows
const langName = (code) => { try { return new Intl.DisplayNames([LOCALE || 'en'], { type: 'language' }).of(code) || code; } catch { return code; } };
const current = (m) => { const e = tr.get(m.id); return e && e.v === (m.edited || 0) ? e : null; };
/** chat.js: the text to show for a message (the translation, unless the original was asked for) and the line under it */
export function view(m, shown) {
  const e = current(m);
  if (!e || !shown) return { text: shown, meta: '' };
  if (e.pending) return { text: shown, meta: `<div class="tr-meta">${icon('translate', 14)} ${esc(t('Translating…'))}</div>` };
  if (!e.text) return { text: shown, meta: '' };
  const from = esc(t('Translated from {lang}', { lang: langName(e.from) }));
  return e.orig
    ? { text: shown, meta: `<div class="tr-meta">${icon('translate', 14)} <a data-act="tr-toggle">${esc(t('Show translation'))}</a></div>` }
    : { text: e.text, meta: `<div class="tr-meta">${icon('translate', 14)} ${from} · <a data-act="tr-toggle">${esc(t('Show original'))}</a></div>` };
}
export const hasTranslation = (m) => !!current(m)?.text;

function redraw(channelId) {
  if (S.view?.channel !== channelId) return;
  import('./chat.js').then((x) => { x.renderMessages(); x.renderHeader?.(); });
}

// ---------------------------------------------------------------- asking
async function onDevice(text) {
  if (!deviceOn()) return null;
  try {
    const det = await (onDevice.det ||= self.LanguageDetector.create());
    const [best] = await det.detect(text);
    const from = best?.detectedLanguage;
    if (!from || from === 'und' || from.slice(0, 2) === LANG) return { same: true };
    const k = from + '>' + LANG;
    const x = await ((onDevice.tr ||= {})[k] ||= self.Translator.create({ sourceLanguage: from, targetLanguage: LANG }).catch((e) => { delete onDevice.tr[k]; throw e; }));
    return { text: await x.translate(text), from };
  } catch { return null; }
}

async function run(c, msgs, { manual = false } = {}) {
  const local = msgs.filter((m) => m.e2e), remote = msgs.filter((m) => !m.e2e);
  for (const m of msgs) tr.set(m.id, { v: m.edited || 0, pending: true });
  redraw(c.id);
  // encrypted: only on this device
  for (const m of local) {
    const r = await onDevice(m.content);
    tr.set(m.id, { v: m.edited || 0, ...(r && (manual || supported(r.from)) ? r : { none: true }) });
    if (!r && manual) toast(t("Encrypted messages are only translated on your device, and this device can't translate this one right now. The newest Chrome or Edge on a computer can."), 'error');
  }
  // everything else: the server, 25 at a time
  for (let i = 0; i < remote.length; i += 25) {
    const part = remote.slice(i, i + 25);
    const r = serverOn() ? await req('message:translate', { channelId: c.id, ids: part.map((m) => m.id), to: LANG }) : { error: 'Translation is not set up on this server.' };
    if (r.error) {
      for (const m of part) tr.delete(m.id);
      if (manual || Date.now() > quietUntil) toast(t(r.error), 'error');
      quietUntil = Date.now() + 5 * 60e3;
      break;
    }
    // (auto: what turned out to be in another language than ReTidl's is not shown translated)
    for (const m of part) { const x = r.out?.[m.id]; tr.set(m.id, { v: m.edited || 0, ...(x && (manual || supported(x.from)) ? x : { none: true }) }); }
  }
  redraw(c.id);
}

/** the translate button on one message: translate it, or switch between the translation and the original */
export function translateOne(c, m) {
  const e = current(m);
  if (e?.text) { e.orig = !e.orig; return redraw(c.id); }
  if (e?.pending) return;
  if (e?.same) return toast(t('This message is already in your language.'));
  run(c, [m], { manual: true });
}

/** chat.js, each time the messages are drawn: in an auto-translate chat, the shown ones not in my language */
export function autoTranslate(c, list) {
  if (off.has(c.id) || Date.now() < quietUntil) return;
  const todo = list.filter((m) => m.authorId !== S.me.id && !m.pending && (m.type || 'default') === 'default' && m.content?.trim() && !current(m) && (!m.e2e || m.e2eOk) && wantsAuto(m.content));
  if (todo.length) setTimeout(() => run(c, todo.filter((m) => !current(m))), 0);
}
