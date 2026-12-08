// ReTidl: the website's languages. English and Turkish are written by hand in landing.js, home2.js, sitecopy.js and
// compare.js; every other language is a dictionary in server/sitelocales/<code>.json: { "English text": "translation" }.
// The English text tree is copied and each string looked up, so anything not translated yet stays in English.
// (the address, untidl.com or whatever server/site.js says, is written {host} in the dictionaries)
const fs = require('fs');
const path = require('path');
const { SITE_HOST } = require('./site');

// the same languages, names and order as LANGS in untidl-web/public/js/i18n.js
const LANGS = {
  en: { name: 'English', locale: 'en-US', og: 'en_US', flag: '🇬🇧' },
  zh: { name: '简体中文', locale: 'zh-CN', og: 'zh_CN', flag: '🇨🇳' },
  tr: { name: 'Türkçe', locale: 'tr-TR', og: 'tr_TR', flag: '🇹🇷' },
  ja: { name: '日本語', locale: 'ja-JP', og: 'ja_JP', flag: '🇯🇵' },
  ko: { name: '한국어', locale: 'ko-KR', og: 'ko_KR', flag: '🇰🇷' },
  es: { name: 'Español', locale: 'es-ES', og: 'es_ES', flag: '🇪🇸' },
  ru: { name: 'Русский', locale: 'ru-RU', og: 'ru_RU', flag: '🇷🇺' },
  de: { name: 'Deutsch', locale: 'de-DE', og: 'de_DE', flag: '🇩🇪' },
};
const CODES = Object.keys(LANGS);
// languages that come from a dictionary (not written by hand)
const DICT_LANGS = CODES.filter((c) => c !== 'en' && c !== 'tr');

const COUNTRY_LANG = {
  DE: 'de', AT: 'de', CH: 'de', LI: 'de', TR: 'tr', CN: 'zh', TW: 'zh', HK: 'zh', MO: 'zh', SG: 'zh', JP: 'ja', KR: 'ko', RU: 'ru', BY: 'ru', KZ: 'ru', KG: 'ru',
  ES: 'es', MX: 'es', AR: 'es', CO: 'es', CL: 'es', PE: 'es', VE: 'es', EC: 'es', GT: 'es', CU: 'es', BO: 'es', DO: 'es',
  HN: 'es', PY: 'es', SV: 'es', NI: 'es', CR: 'es', PA: 'es', UY: 'es',
};
/** the website's language for a visitor without one in the address: their country, then their browser's languages */
function guess(country, acceptLanguage) {
  if (COUNTRY_LANG[country]) return COUNTRY_LANG[country];
  for (const part of String(acceptLanguage || '').split(',')) {
    const code = part.trim().slice(0, 2).toLowerCase();
    if (LANGS[code]) return code;
  }
  return 'en';
}

const DICTS = {};
for (const code of DICT_LANGS) {
  try { DICTS[code] = JSON.parse(fs.readFileSync(path.join(__dirname, 'sitelocales', code + '.json'), 'utf8')); } catch { DICTS[code] = {}; }
}
const HOST_KEY = (s) => (SITE_HOST ? s.split(SITE_HOST).join('{host}') : s);
const HOST_VAL = (s) => (SITE_HOST ? s.split('{host}').join(SITE_HOST) : s);

/** one string in a language (English when there is no translation) */
function tx(lang, s) {
  if (global.__siteSeen && typeof s === 'string') global.__siteSeen.add(HOST_KEY(s)); // scripts/site-strings collects them
  const d = DICTS[lang];
  if (!d || typeof s !== 'string') return s;
  const v = d[HOST_KEY(s)];
  return v == null || v === '' ? s : HOST_VAL(v);
}
/** a copy of an English text tree with every string in the language */
function tree(x, lang) {
  if (typeof x === 'string') return tx(lang, x);
  if (Array.isArray(x)) return x.map((y) => tree(y, lang));
  if (x && typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype) {
    const out = {};
    for (const k of Object.keys(x)) out[k] = tree(x[k], lang);
    return out;
  }
  return x;
}

module.exports = { LANGS, CODES, DICT_LANGS, guess, tx, tree, HOST_KEY };
