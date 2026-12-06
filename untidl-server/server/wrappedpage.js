// /wrapped/<code>: someone's ReTidl Wrapped shared as a link: a card with their numbers and the title of their year
// (no names of anyone else: it's public), and a button to see your own. server/wrapped.js shared().
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TITLES = {
  en: { creator: 'The Creator', streak: 'The Streak Legend', night: 'The Night Owl', chatter: 'The Chatterbox', explorer: 'The Explorer', loyal: 'The Loyal Friend', thinker: 'The Thinker', connector: 'The Connector', butterfly: 'The Social Butterfly' },
  tr: { creator: 'İçerik Üreticisi', streak: 'Seri Efsanesi', night: 'Gece Kuşu', chatter: 'Sohbet Makinesi', explorer: 'Kaşif', loyal: 'Sadık Dost', thinker: 'Düşünür', connector: 'Bağlantı Ustası', butterfly: 'Sosyal Kelebek' },
};
const W = {
  en: { wrapped: 'Wrapped', msgs: 'messages sent', more: 'more than {p}% of ReTidlers', streak: 'day best streak', servers: 'servers', clips: 'clips', hour: 'favourite hour', yours: 'See your own Wrapped in the ReTidl app', year: 'year on ReTidl', none: 'This Wrapped is not here.' },
  tr: { wrapped: 'Wrapped', msgs: 'mesaj gönderdi', more: "ReTidl'cıların %{p}'inden fazla", streak: 'günlük en iyi seri', servers: 'sunucu', clips: 'klip', hour: 'favori saat', yours: "Kendi Wrapped'ini ReTidl uygulamasında gör", year: "ReTidl'daki yılı", none: 'Bu Wrapped burada yok.' },
};

module.exports = function wrappedPage(x, lang) {
  const L = W[lang] || W.en, T = TITLES[lang] || TITLES.en;
  if (!x) return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ReTidl Wrapped</title></head><body style="background:#120d26;color:#fff;font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0"><p>${esc(L.none)}</p></body></html>`;
  const title = T[x.title] || T.butterfly;
  const stat = (n, label) => `<div class="s"><b>${esc(n)}</b><span>${esc(label)}</span></div>`;
  const desc = `${x.name} · ${title} · ${x.messages} ${L.msgs}`;
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(x.name)} · ReTidl Wrapped ${x.year}</title>
<meta property="og:title" content="${esc(x.name)} · ReTidl Wrapped ${x.year}"><meta property="og:description" content="${esc(desc)}"><meta name="description" content="${esc(desc)}"><meta name="theme-color" content="#7b5cff">
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:radial-gradient(120% 80% at 20% 0%,#5b2bd6,#120d26 60%),#120d26;color:#fff;font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif;padding:20px}
.card{width:min(420px,100%);border-radius:32px;padding:28px 24px;background:linear-gradient(160deg,#ff5fa2 0%,#7b5cff 45%,#2bb3c0 100%);box-shadow:0 30px 80px rgba(0,0,0,.5);position:relative;overflow:hidden}
.card:before{content:"";position:absolute;inset:-40% -40% auto auto;width:300px;height:300px;border-radius:50%;background:rgba(255,255,255,.12)}
.top{font-weight:900;letter-spacing:.08em;font-size:13px;opacity:.85}.yr{font-size:76px;font-weight:900;line-height:1;margin:8px 0 2px;letter-spacing:-2px}
.nm{font-size:22px;font-weight:800}.ttl{display:inline-block;margin:14px 0 18px;padding:8px 16px;border-radius:999px;background:rgba(0,0,0,.28);font-weight:900;font-size:18px}
.big{font-size:56px;font-weight:900;line-height:1}.lbl{opacity:.9;font-weight:700;margin-top:4px}.pc{margin-top:6px;font-size:14px;opacity:.85}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:20px}.s{background:rgba(0,0,0,.22);border-radius:18px;padding:12px}.s b{display:block;font-size:26px;font-weight:900}.s span{font-size:13px;opacity:.85}
a.go{display:block;margin-top:22px;text-align:center;padding:14px;border-radius:999px;background:#ffd23f;color:#1b1530;font-weight:900;text-decoration:none}
</style></head><body><div class="card">
<div class="top">RETIDL WRAPPED</div><div class="yr">${x.year}</div><div class="nm">${esc(x.name)}${x.topEmoji ? ` ${esc(x.topEmoji)}` : ''}</div>
<div class="ttl">${esc(title)}</div>
<div class="big">${esc(x.messages.toLocaleString(lang === 'tr' ? 'tr-TR' : 'en-US'))}</div><div class="lbl">${esc(L.msgs)}</div>${x.percentile ? `<div class="pc">${esc(L.more.replace('{p}', x.percentile))}</div>` : ''}
<div class="grid">${x.streak ? stat(x.streak, L.streak) : ''}${x.servers ? stat(x.servers, L.servers) : ''}${x.clips ? stat(x.clips, L.clips) : ''}${x.topHour != null ? stat(`${String(x.topHour).padStart(2, '0')}:00`, L.hour) : ''}</div>
<a class="go" href="/download">${esc(L.yours)}</a>
</div></body></html>`;
};
