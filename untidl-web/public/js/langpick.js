// ReTidl: the language picker shown the first time someone opens the website or the app.
// Plain script (no imports) so the website pages and the app can both load it. The choice is saved where the app
// reads it (accord.prefs.lang), so the app opens in that language; it can be changed later in Settings → Language.
(function () {
  var DONE = 'retidl.langPicked';
  try {
    if (localStorage.getItem(DONE)) return;
    // inside the phone app the language comes from the phone; someone who already chose one is not asked again
    if (window.ReactNativeWebView) return;
    var prefs = JSON.parse(localStorage.getItem('accord.prefs') || '{}') || {};
    if (prefs.lang && prefs.lang !== 'auto') { localStorage.setItem(DONE, '1'); return; }
    // a website page whose address already says the language (/es, /tr/compare…): that is their choice, no box
    var urlLang = (location.pathname.match(/^\/(en|zh|tr|ja|ko|es|ru|de)(?=\/|$)/) || [])[1];
    if (urlLang) { prefs.lang = urlLang; localStorage.setItem('accord.prefs', JSON.stringify(prefs)); localStorage.setItem(DONE, '1'); return; }
  } catch (e) { return; }

  // the same list and order as LANGS in js/i18n.js
  var LANGS = [
    ['en', 'English', 'English', '🇬🇧'],
    ['zh', '简体中文', 'Chinese (Simplified)', '🇨🇳'],
    ['tr', 'Türkçe', 'Turkish', '🇹🇷'],
    ['ja', '日本語', 'Japanese', '🇯🇵'],
    ['ko', '한국어', 'Korean', '🇰🇷'],
    ['es', 'Español', 'Spanish', '🇪🇸'],
    ['ru', 'Русский', 'Russian', '🇷🇺'],
    ['de', 'Deutsch', 'German', '🇩🇪'],
  ];
  var TEXT = {
    en: ['Choose your language', 'You can change it any time in Settings → Language.', 'Made in China'],
    zh: ['选择你的语言', '你可以随时在 设置 → 语言 中更改。', '中国制造'],
    tr: ['Dilini seç', 'İstediğin zaman Ayarlar → Dil bölümünden değiştirebilirsin.', 'Çin’de yapıldı'],
    ja: ['言語を選択してください', '設定 → 言語 からいつでも変更できます。', '中国製'],
    ko: ['언어를 선택하세요', '설정 → 언어에서 언제든지 바꿀 수 있어요.', '중국에서 제작'],
    es: ['Elige tu idioma', 'Puedes cambiarlo cuando quieras en Ajustes → Idioma.', 'Hecho en China'],
    ru: ['Выберите язык', 'Его можно изменить в любое время: Настройки → Язык.', 'Сделано в Китае'],
    de: ['Wähle deine Sprache', 'Du kannst sie jederzeit unter Einstellungen → Sprache ändern.', 'Hergestellt in China'],
  };
  var COUNTRY_LANG = { DE: 'de', AT: 'de', CH: 'de', LI: 'de', TR: 'tr', CN: 'zh', TW: 'zh', HK: 'zh', MO: 'zh', SG: 'zh', JP: 'ja', KR: 'ko', RU: 'ru', BY: 'ru', KZ: 'ru', KG: 'ru', ES: 'es', MX: 'es', AR: 'es', CO: 'es', CL: 'es', PE: 'es' };

  // the best guess, shown first and used for the title: location (the app knows it), then the browser's language
  var guess = 'en';
  try {
    var country = (document.querySelector('meta[name="accord-country"]') || {}).content || '';
    var dev = (navigator.language || '').toLowerCase().slice(0, 2);
    // a website page already in a language (/zh/…) knows best; then location, then the browser
    var inPath = (location.pathname.match(/^\/(en|zh|tr|ja|ko|es|ru|de)(?=\/|$)/) || [])[1];
    guess = inPath || COUNTRY_LANG[country] || (TEXT[dev] ? dev : 'en');
  } catch (e) {}

  var css = '' +
    '.rlp{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:20px;' +
    'background:rgba(8,7,14,.9);' +
    'backdrop-filter:blur(10px);font-family:Inter,"Segoe UI",Helvetica,Arial,sans-serif;color:#e9e5f5;animation:rlp-in .25s ease}' +
    '@keyframes rlp-in{from{opacity:0}to{opacity:1}}' +
    '.rlp-card{width:min(520px,100%);max-height:100%;overflow:auto;background:#16131f;border:1px solid rgba(167,139,250,.22);' +
    'border-radius:20px;padding:28px 24px 20px;box-shadow:0 30px 80px rgba(0,0,0,.6)}' +
    '.rlp-logo{display:flex;align-items:center;gap:10px;font-weight:800;font-size:20px;margin-bottom:14px;color:#fff}' +
    '.rlp-logo img{width:34px;height:34px;border-radius:10px;display:block;box-shadow:0 0 0 1px rgba(167,139,250,.3)}' +
    '.rlp h2{margin:0 0 4px;font-size:24px;color:#fff}.rlp p{margin:0 0 18px;color:#a69fc0;font-size:14px}' +
    '.rlp-list{display:grid;grid-template-columns:1fr 1fr;gap:10px}' +
    '@media (max-width:440px){.rlp-list{grid-template-columns:1fr}}' +
    '.rlp-opt{display:flex;align-items:center;gap:12px;text-align:left;padding:12px 14px;border-radius:12px;cursor:pointer;font:inherit;color:inherit;' +
    'background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);transition:border-color .15s,background .15s,transform .15s}' +
    '.rlp-opt:hover,.rlp-opt:focus-visible{outline:none;border-color:#8b5cf6;background:rgba(139,92,246,.14);transform:translateY(-1px)}' +
    '.rlp-opt.guess{border-color:#8b5cf6;background:rgba(139,92,246,.12)}' +
    '@font-face{font-family:"RlpFlags";src:url("/fonts/Twemoji.Mozilla.ttf") format("truetype");font-display:swap;unicode-range:U+1F1E6-1F1FF}' +
    '.rlp-flag{font-size:24px;line-height:1;font-family:"RlpFlags","Twemoji","Segoe UI Emoji","Apple Color Emoji",sans-serif}' +
    '.rlp-opt b{display:block;font-size:15px;color:#fff}.rlp-opt small{display:block;font-size:12px;color:#8f88a8}' +
    '.rlp-foot{margin-top:16px;text-align:center;font-size:12px;color:#8f88a8}.rlp-foot .rlp-flag{font-size:14px;vertical-align:-2px;margin-right:4px}';

  function show() {
    if (document.querySelector('.rlp')) return;
    var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    var T = TEXT[guess];
    var wrap = document.createElement('div');
    wrap.className = 'rlp';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('data-nt', ''); // the app's translator leaves it alone
    var order = [guess].concat(LANGS.map(function (l) { return l[0]; }).filter(function (c) { return c !== guess; }));
    var byCode = {}; LANGS.forEach(function (l) { byCode[l[0]] = l; });
    wrap.innerHTML = '<div class="rlp-card"><div class="rlp-logo"><img src="/favicon.svg" alt="">ReTidl</div><h2></h2><p></p><div class="rlp-list"></div>' +
      '<div class="rlp-foot"><span class="rlp-flag">🇨🇳</span>' + T[2] + (guess === 'zh' ? '' : ' · 中国制造') + '</div></div>';
    wrap.querySelector('h2').textContent = T[0];
    wrap.querySelector('p').textContent = T[1];
    var list = wrap.querySelector('.rlp-list');
    order.forEach(function (code) {
      var l = byCode[code];
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'rlp-opt' + (code === guess ? ' guess' : '');
      b.lang = code;
      b.innerHTML = '<span class="rlp-flag"></span><span><b></b><small></small></span>';
      b.querySelector('.rlp-flag').textContent = l[3];
      b.querySelector('b').textContent = l[1];
      b.querySelector('small').textContent = l[2];
      b.onclick = function () { pick(code); };
      list.appendChild(b);
    });
    document.body.appendChild(wrap);
    var first = list.querySelector('button'); if (first) first.focus();
  }

  function pick(code) {
    try {
      var p = JSON.parse(localStorage.getItem('accord.prefs') || '{}') || {};
      p.lang = code;
      localStorage.setItem('accord.prefs', JSON.stringify(p));
      localStorage.setItem(DONE, '1');
    } catch (e) {}
    var path = location.pathname;
    var isApp = /^\/(app|index\.html|login)?$/.test(path) && !!document.getElementById('root');
    if (isApp) return location.reload();
    // the website has every language at /<code>/…: this page in the chosen one
    var rest = path.replace(/^\/(en|zh|tr|ja|ko|es|ru|de)(?=\/|$)/, '');
    var target = '/' + code + (rest === '/' ? '' : rest) + location.search + location.hash;
    if (target.replace(/\/$/, '') === (path + location.search + location.hash).replace(/\/$/, '')) {
      var el = document.querySelector('.rlp'); if (el) el.remove();
    } else location.href = target;
  }

  if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
})();
