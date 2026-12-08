// The languages the official bots speak (botkit.js): English and Turkish are written next to each other in the code
// (T('English', 'Türkçe')); the other five come from rows1.js / rows2.js, looked up by the English text.
// Something with no translation yet is said in English.
const LANGS = ['tr', 'en', 'zh', 'ja', 'ko', 'es', 'ru', 'de'];
const NAMES = { tr: 'Türkçe', en: 'English', zh: '中文', ja: '日本語', ko: '한국어', es: 'Español', ru: 'Русский', de: 'Deutsch' };
const LOCALE = { tr: 'tr-TR', en: 'en-GB', zh: 'zh-CN', ja: 'ja-JP', ko: 'ko-KR', es: 'es-ES', ru: 'ru-RU', de: 'de-DE' };
const COLS = ['zh', 'ja', 'ko', 'es', 'ru', 'de'];

const TABLE = Object.fromEntries(COLS.map((l) => [l, new Map()]));
for (const row of [...require('./rows1'), ...require('./rows2')]) {
  COLS.forEach((l, i) => { if (row[i + 1]) TABLE[l].set(row[0], row[i + 1]); });
}

/** a known language, or Turkish (the bots' starting language) */
const norm = (lang) => (LANGS.includes(lang) ? lang : 'tr');
/** the text in this language: English and Turkish as given, the others from the table (English if missing) */
function pick(lang, en, tr) {
  if (lang === 'en') return en;
  if (lang === 'tr' || !TABLE[lang]) return tr;
  return TABLE[lang].get(en) ?? en;
}
/** every way a text is written, in all languages (to tell a starting text nobody changed) */
const allForms = (en, tr) => [en, tr, ...COLS.map((l) => TABLE[l].get(en)).filter(Boolean)];

// "3 days 4 hours" in each language (English and Turkish are done in botkit.js)
const UNITS = {
  zh: { day: '天', hour: '小时', minute: '分钟', second: '秒', sep: '' },
  ja: { day: '日', hour: '時間', minute: '分', second: '秒', sep: '' },
  ko: { day: '일', hour: '시간', minute: '분', second: '초', sep: '' },
  es: { day: ['día', 'días'], hour: ['hora', 'horas'], minute: ['minuto', 'minutos'], second: ['segundo', 'segundos'], sep: ' ' },
  ru: { day: 'дн.', hour: 'ч', minute: 'мин', second: 'сек.', sep: ' ' },
  de: { day: ['Tag', 'Tage'], hour: ['Stunde', 'Stunden'], minute: ['Minute', 'Minuten'], second: ['Sekunde', 'Sekunden'], sep: ' ' },
};
function unit(lang, name, n) {
  const u = UNITS[lang];
  if (!u) return null;
  const w = Array.isArray(u[name]) ? u[name][n === 1 ? 0 : 1] : u[name];
  return `${n}${u.sep}${w}`;
}

module.exports = { LANGS, NAMES, LOCALE, norm, pick, allForms, unit, TABLE };
