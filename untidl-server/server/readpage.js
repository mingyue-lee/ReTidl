// A read's own page on the web (untidl.com/reads/<id>), for anyone, logged in or not: the read (who wrote it, the
// words, the pictures, how many likes and replies), but not its comments: "Log in with your ReTidl ID to see more"
// opens ReTidl on that read. Its Open Graph tags make a good card when the link is shared in other apps.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const LOGO = '<svg viewBox="0 0 48 48" width="30" height="30" aria-hidden="true"><path d="M24 4C12.4 4 4 12.2 4 23.4c0 6 2.5 11 6.6 14.4L9 44l7.4-3.4c2.4.8 4.9 1.2 7.6 1.2 11.6 0 20-8.2 20-19.4S35.6 4 24 4Z" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linejoin="round"/><path d="M15.5 17v8.2c0 3.6 2.4 5.8 5.6 5.8s5.6-2.2 5.6-5.8V17M31.5 31V22.5c0-3 1.7-4.9 4.6-4.9" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/></svg>';

/** words with their links made into links (escaped first) */
const rich = (text) => esc(text).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" rel="noopener nofollow" target="_blank">${u.replace(/^https?:\/\/(www\.)?/, '')}</a>`).replace(/\n/g, '<br>');

module.exports = function readPage({ D, baseUrl }) {
  /** a read anyone may see: not deleted, its writer here and not banned */
  function publicRead(id) {
    const p = D.unreads?.posts?.[id];
    const u = p && D.users[p.uid];
    if (!p || p.deleted || !u || u.deleted || u.deactivated || u.bannedUntil > Date.now()) return null;
    let replies = 0;
    for (const x of Object.values(D.unreads.posts)) if (x.parent === id && !x.deleted) replies++;
    return { p, u, likes: Object.keys(p.likes || {}).length, replies, reposts: Object.keys(p.reposts || {}).length };
  }

  function page(req, res) {
    const id = String(req.params.id).replace(/[^0-9]/g, '').slice(0, 30);
    const r = publicRead(id);
    const url = `${baseUrl}/reads/${id}`;
    const open = `/app#unreads/${id}`;
    if (!r) {
      return res.status(404).type('html').send(`<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>UnReads</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,sans-serif;background:#101010;color:#f3f5f7;text-align:center}a{color:#0095f6}</style></head><body><div>${LOGO}<p>Bu read artık yok. · This read is no longer here.</p><a href="/app">ReTidl</a></div></body></html>`);
    }
    const { p, u, likes, replies, reposts } = r;
    const name = u.displayName || u.username;
    const avatar = u.avatar ? (u.avatar.startsWith('http') ? u.avatar : baseUrl + u.avatar) : null;
    const image = p.images?.[0] ? baseUrl + p.images[0] : avatar;
    const desc = (p.text || '').slice(0, 200) || 'UnReads';
    const when = new Date(p.at).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
    res.set('Cache-Control', 'public, max-age=60').type('html').send(`<!doctype html>
<html lang="tr"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(name)} (@${esc(u.username)}) · UnReads</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="article"><meta property="og:site_name" content="UnReads · ReTidl">
<meta property="og:title" content="${esc(name)} (@${esc(u.username)}) · UnReads"><meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}">${image ? `<meta property="og:image" content="${esc(image)}">` : ''}
<meta name="twitter:card" content="${p.images?.length ? 'summary_large_image' : 'summary'}"><meta name="theme-color" content="#101010">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>
:root{--bg:#fff;--card:#fff;--text:#000;--muted:#8a8a8a;--line:#e5e5e5;--btn:#000;--btnt:#fff}
@media (prefers-color-scheme:dark){:root{--bg:#101010;--card:#181818;--text:#f3f5f7;--muted:#7a7a7a;--line:#2d2d2d;--btn:#f3f5f7;--btnt:#000}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.45}
a{color:#0095f6;text-decoration:none}
.top{display:flex;justify-content:center;align-items:center;gap:10px;padding:18px 16px 8px;color:var(--text);font-weight:800;font-size:18px}
.wrap{max-width:600px;margin:0 auto;padding:0 16px 40px}
.read{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px;display:grid;grid-template-columns:44px 1fr;gap:12px}
.av{width:44px;height:44px;border-radius:50%;object-fit:cover;background:${esc(u.avatarColor || '#5865f2')};display:grid;place-items:center;color:#fff;font-weight:800;font-size:18px}
.head{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px}.head b{font-size:15.5px}.muted{color:var(--muted);font-size:14px}
.text{margin-top:4px;font-size:16px;overflow-wrap:anywhere}
.pics{display:flex;gap:6px;overflow-x:auto;margin-top:10px}.pics img{height:280px;max-width:100%;border-radius:12px;border:1px solid var(--line);object-fit:cover}
.counts{margin-top:10px;color:var(--muted);font-size:14px}
.more{position:relative;margin-top:16px;border:1px solid var(--line);border-radius:18px;overflow:hidden}
.fake{padding:16px;filter:blur(6px);opacity:.55;pointer-events:none;user-select:none}
.fake div{height:12px;border-radius:6px;background:var(--line);margin:10px 0}
.cta{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;text-align:center;padding:16px;background:linear-gradient(transparent,var(--bg) 70%)}
.btn{display:inline-flex;align-items:center;gap:8px;background:var(--btn);color:var(--btnt);font-weight:700;padding:13px 22px;border-radius:14px;font-size:15.5px}
</style></head><body>
<div class="top">${LOGO}<span>UnReads</span></div>
<div class="wrap">
  <article class="read">
    ${avatar ? `<img class="av" src="${esc(avatar)}" alt="">` : `<div class="av">${esc(name.slice(0, 1).toUpperCase())}</div>`}
    <div>
      <div class="head"><b>${esc(u.username)}</b>${u.verified ? ' <span title="Verified" style="color:#0095f6">✔</span>' : ''}${p.tag ? ` <span class="muted">› ${esc(p.tag)}</span>` : ''}<span class="muted">· ${esc(when)}</span></div>
      ${p.text ? `<div class="text">${rich(p.text)}</div>` : ''}
      ${p.images?.length ? `<div class="pics">${p.images.map((x) => `<img src="${esc(x)}" alt="" loading="lazy">`).join('')}</div>` : ''}
      <div class="counts">${likes} beğeni · ${replies} yanıt${reposts ? ` · ${reposts} yeniden paylaşım` : ''}</div>
    </div>
  </article>
  <div class="more">
    <div class="fake"><div style="width:40%"></div><div style="width:85%"></div><div style="width:60%"></div><div style="width:30%"></div><div style="width:75%"></div></div>
    <div class="cta">
      <b style="font-size:17px">${replies ? `${replies} yanıt daha var` : 'Sohbete katıl'}</b>
      <a class="btn" href="${esc(open)}">${LOGO.replace('width="30" height="30"', 'width="20" height="20"')}<span>ReTidl ID ile giriş yap ve devamını gör</span></a>
      <span class="muted">Log in with your ReTidl ID to see more</span>
    </div>
  </div>
</div>
</body></html>`);
  }
  return { page, publicRead };
};
