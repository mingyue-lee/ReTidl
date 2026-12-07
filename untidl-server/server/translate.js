// Live translate: a message in someone else's language, shown in yours (the app's side: public/js/translate.js).
// Uses DeepL (https://www.deepl.com/pro-api). The key goes in accord.config.json on the server only:
//   { "deepl": { "apiKey": "...:fx" } }      (or the DEEPL_API_KEY environment variable)
// A free key ends in ":fx" and is sent to api-free.deepl.com; a paid one to api.deepl.com.
// With no key, translating server messages is off (the app hides its buttons).
// End-to-end encrypted DMs are never sent here: the app translates those on the device itself.
//
// What it costs is kept small:
//   - every translation is remembered (message id + its last edit + the language), so a busy channel where 30
//     people turn on auto-translate asks DeepL once per message and language, not 30 times
//   - each person can ask for at most PER_USER messages in 10 minutes
//   - DeepL Free stops at 500,000 characters a month (it answers 456): translation then pauses until the 1st,
//     and there is never a bill
const TO = { en: 'EN-US', zh: 'ZH-HANS', tr: 'TR', ja: 'JA', ko: 'KO', es: 'ES', ru: 'RU' };
const CACHE_MAX = 20000;
const PER_USER = 300; // messages in 10 minutes (auto-translate in a busy channel asks for a screenful at a time)
const BATCH = 25;

module.exports = function translate({ D, fail, fileConfig, canAccess, findMessage }) {
  const key = String(process.env.DEEPL_API_KEY || fileConfig.deepl?.apiKey || fileConfig.deepl?.key || '').trim();
  const base = process.env.DEEPL_API_URL || (key.endsWith(':fx') ? 'https://api-free.deepl.com' : 'https://api.deepl.com');
  const cache = new Map(); // "id:edited:lang" -> { text, from } | { same: true, from }
  const used = new Map(); // uid -> times asked, last 10 minutes
  let pausedUntil = 0; // (the month's free amount is used up: until the 1st of next month)

  const remember = (k, v) => {
    cache.set(k, v);
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  };
  function charge(uid, n) {
    const now = Date.now();
    const list = (used.get(uid) || []).filter((t) => now - t < 10 * 60e3);
    if (list.length + n > PER_USER) fail('You are translating a lot right now. Try again in a few minutes.');
    for (let i = 0; i < n; i++) list.push(now);
    used.set(uid, list);
  }

  // Mentions, channels, custom emoji, :codes:, links and `code` stay exactly as they are: they are swapped for
  // <x/> tags DeepL is told not to touch, and put back afterwards.
  const KEEP = /```[\s\S]*?```|`[^`\n]+`|<a?:\w+:\d+>|<[@#][!&]?\d+>|https?:\/\/\S+|:[a-z0-9_+-]{2,32}:/gi;
  const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const unxml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  function wrap(text) {
    const kept = [];
    let out = '', last = 0;
    for (const m of text.matchAll(KEEP)) {
      out += xml(text.slice(last, m.index)) + `<x i="${kept.length}"/>`;
      kept.push(m[0]);
      last = m.index + m[0].length;
    }
    return { xml: out + xml(text.slice(last)), kept };
  }
  const unwrap = (s, kept) => unxml(s.replace(/<x i="(\d+)"\s*\/>/g, (_, i) => `\u0000${i}\u0000`)).replace(/\u0000(\d+)\u0000/g, (_, i) => kept[+i] ?? '');

  async function deepl(texts, lang) {
    if (Date.now() < pausedUntil) fail("Translation has used up this month's free amount. It comes back on the 1st.");
    const wrapped = texts.map(wrap);
    let r;
    try {
      r = await fetch(base + '/v2/translate', {
        method: 'POST',
        headers: { Authorization: 'DeepL-Auth-Key ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: wrapped.map((w) => w.xml), target_lang: TO[lang], tag_handling: 'xml', ignore_tags: ['x'] }),
        signal: AbortSignal.timeout(12000),
      });
    } catch { fail('Translation is not answering right now. Try again in a moment.'); }
    if (r.status === 456) {
      const n = new Date();
      pausedUntil = Date.UTC(n.getUTCFullYear(), n.getUTCMonth() + 1, 1);
      console.warn('[translate] DeepL: the monthly amount is used up; paused until', new Date(pausedUntil).toISOString());
      fail("Translation has used up this month's free amount. It comes back on the 1st.");
    }
    if (r.status === 429) fail('Translation is busy. Try again in a moment.');
    if (r.status === 403) { console.error('[translate] DeepL refused the key (403): check deepl.apiKey in accord.config.json'); fail('Translation is not set up right on this server.'); }
    if (!r.ok) { console.error('[translate] DeepL answered', r.status); fail('Translation did not work. Try again later.'); }
    const j = await r.json();
    return (j.translations || []).map((x, i) => ({ text: unwrap(String(x.text || ''), wrapped[i].kept), from: String(x.detected_source_language || '').toLowerCase().slice(0, 2) }));
  }

  /** translate up to BATCH messages of one channel into lang: { id: { text, from } | { same: true } | { skip: true } } */
  async function messages(uid, d) {
    if (!key) fail('Translation is not set up on this server.');
    const c = D.channels[d?.channelId];
    if (!canAccess(uid, c)) fail('Channel not found.');
    const lang = TO[d?.to] ? d.to : 'en';
    const ids = [...new Set(Array.isArray(d?.ids) ? d.ids.map(String) : [])].slice(0, BATCH);
    const out = {}, ask = [];
    for (const id of ids) {
      const m = findMessage(c.id, id);
      // (encrypted, empty or system messages: nothing the server can or should translate)
      if (!m || m.e2e || !m.content?.trim() || (m.type && m.type !== 'default')) { out[id] = { skip: true }; continue; }
      const k = `${m.id}:${m.edited || 0}:${lang}`;
      if (cache.has(k)) out[id] = cache.get(k);
      else ask.push({ id, k, text: m.content.slice(0, 4000) });
    }
    if (ask.length) {
      charge(uid, ask.length);
      const res = await deepl(ask.map((a) => a.text), lang);
      ask.forEach((a, i) => {
        const r = res[i];
        if (!r) return;
        const v = r.from === lang.slice(0, 2) || r.text.trim() === a.text.trim() ? { same: true, from: r.from } : { text: r.text, from: r.from };
        remember(a.k, v);
        out[a.id] = v;
      });
    }
    return out;
  }

  return { on: !!key, messages, LANGS: Object.keys(TO) };
};
