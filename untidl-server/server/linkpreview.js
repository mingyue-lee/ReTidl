// Link previews: the card under a link in a message or a read (title, description, picture, site name), from the
// page's own Open Graph / Twitter tags, or its <title>. Fetched by the server, never by the people reading: only from
// the public internet (never this server or a private network, whatever the name points to), 5 s, 600 KB, cached.
// Pictures come through /api/linkimg (so a site never sees who looked), and only ones a preview pointed at.
//   link:preview { url } -> { url, site, title, desc, image, color, kind } | { none: true }
const { SITE_URL, SITE_HOST } = require('./site'); // (the configured domain: server/site.js)
const http = require('http');
const https = require('https');
const dns = require('dns');
const net = require('net');

const TTL = 6 * 3600e3;
const MAX_HTML = 1.2e6;
const MAX_IMG = 4 * 1024 * 1024;
const UA = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 (compatible; ReTidlBot/1.0; +${SITE_URL})`;

module.exports = function linkPreview({ fail, str, baseUrl }) {
  const cache = new Map();   // url -> { at, data }
  const pending = new Map(); // url -> promise
  const images = new Map();  // image url -> at   (only these go through /api/linkimg)
  const ours = (() => { try { return new URL(baseUrl).hostname.replace(/^www\./, ''); } catch { return SITE_HOST; } })();

  const privateIp = (ip) => {
    if (net.isIPv4(ip)) {
      const [a, b] = ip.split('.').map(Number);
      return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19));
    }
    const v = ip.toLowerCase();
    if (v.startsWith('::ffff:')) return privateIp(v.slice(7));
    return v === '::' || v === '::1' || /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || /^ff/.test(v);
  };
  const safeLookup = (host, opts, cb) => dns.lookup(host, { ...opts, all: true }, (err, list) => {
    if (err) return cb(err);
    if (!list.length || list.some((x) => privateIp(x.address))) return cb(new Error('blocked address'));
    if (opts?.all) return cb(null, list);
    cb(null, list[0].address, list[0].family);
  });
  const okUrl = (s) => {
    let u;
    try { u = new URL(s); } catch { return null; }
    const host = u.hostname.replace(/^\[|\]$/g, '');
    if (!['http:', 'https:'].includes(u.protocol) || (u.port && !['80', '443'].includes(u.port)) || u.username || u.password) return null;
    if (net.isIP(host) && privateIp(host)) return null;
    if (/^(localhost|.*\.local|.*\.internal)$/i.test(host)) return null;
    return u;
  };

  /** GET, following up to 4 redirects; resolves { status, type, body: Buffer, url } */
  function get(url, max, accept, hops = 0) {
    return new Promise((resolve) => {
      let done = false;
      const ok = (v) => { if (!done) { done = true; resolve(v); } };
      const u = okUrl(url);
      if (!u) return ok(null);
      const lib = u.protocol === 'https:' ? https : http;
      const rq = lib.get(u, { timeout: 5000, lookup: safeLookup, headers: { 'user-agent': UA, accept, 'accept-language': 'tr,en;q=0.8' } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops < 4) {
          res.resume();
          return ok(get(new URL(res.headers.location, u).href, max, accept, hops + 1));
        }
        const chunks = [];
        let n = 0;
        // (too big: what came so far is enough for a page's <head>; a picture that big is refused)
        res.on('data', (d) => { n += d.length; if (n > max) { ok({ status: res.statusCode, type: String(res.headers['content-type'] || ''), body: Buffer.concat(chunks), url: u.href, cut: true }); res.destroy(); return; } chunks.push(d); });
        res.on('close', () => ok({ status: res.statusCode, type: String(res.headers['content-type'] || ''), body: Buffer.concat(chunks), url: u.href, cut: n > max }));
        res.on('error', () => ok(null));
      });
      rq.on('timeout', () => rq.destroy(new Error('timeout')));
      rq.on('error', () => ok(null));
    });
  }

  const decode = (s) => String(s || '').replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos|#39|nbsp);/gi, (m, e) => {
    const k = e.toLowerCase();
    if (k === 'amp') return '&'; if (k === 'lt') return '<'; if (k === 'gt') return '>'; if (k === 'quot') return '"'; if (k === 'apos' || k === '#39') return "'"; if (k === 'nbsp') return ' ';
    const cp = k.startsWith('#x') ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
    return Number.isFinite(cp) && cp > 0 && cp < 0x110000 ? String.fromCodePoint(cp) : m;
  }).replace(/\s+/g, ' ').trim();

  function parse(html, pageUrl) {
    const head = html.slice(0, 1.2e6);
    const meta = {};
    for (const [tag] of head.matchAll(/<meta\b[^>]*>/gi)) {
      const key = (tag.match(/\b(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i) || [])[1];
      const val = (tag.match(/\bcontent\s*=\s*"([^"]*)"/i) || tag.match(/\bcontent\s*=\s*'([^']*)'/i) || [])[1];
      if (key && val != null && !(key.toLowerCase() in meta)) meta[key.toLowerCase()] = decode(val);
    }
    const pick = (...keys) => keys.map((k) => meta[k]).find((v) => v);
    const abs = (v) => { try { return v ? new URL(v, pageUrl).href : null; } catch { return null; } };
    const title = pick('og:title', 'twitter:title') || decode((head.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]);
    const desc = pick('og:description', 'twitter:description', 'description');
    let image = abs(pick('og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image', 'twitter:image:src'));
    if (image && !/^https?:/.test(image)) image = null;
    const host = new URL(pageUrl).hostname.replace(/^www\./, '');
    const site = pick('og:site_name', 'application-name') || host;
    const color = /^#[0-9a-f]{6}$/i.test(meta['theme-color'] || '') ? meta['theme-color'] : null;
    const big = (meta['twitter:card'] || '') === 'summary_large_image' || /video|movie|article/.test(meta['og:type'] || '') || +(meta['og:image:width'] || 0) >= 500;
    const kind = /youtube\.com|youtu\.be/.test(host) ? 'video' : (meta['og:type'] || '').startsWith('video') ? 'video' : big ? 'large' : 'small';
    if (!title && !desc && !image) return null;
    const iconTag = [...head.matchAll(/<link\b[^>]*>/gi)].map(([x]) => x).find((x) => /\brel\s*=\s*["'][^"']*\bicon\b/i.test(x) && !/mask-icon/i.test(x));
    const favicon = abs(decode((iconTag?.match(/\bhref\s*=\s*["']([^"']+)["']/i) || [])[1])) || abs('/favicon.ico');
    return { site: str(site, 80), title: str(title || '', 200), desc: str(desc || '', 300), image, color, kind, host, favicon: /^https?:/.test(favicon || '') ? favicon : null };
  }

  async function preview(url) {
    const hit = cache.get(url);
    if (hit && Date.now() - hit.at < TTL) return hit.data;
    if (pending.has(url)) return pending.get(url);
    const job = (async () => {
      let data = { none: true };
      try {
        // (YouTube: its pages are huge and their tags far down; its oEmbed says the same in a few hundred bytes)
        if (/^(www\.|m\.)?(youtube\.com|youtu\.be)$/i.test(new URL(url).hostname)) {
          const o = await get('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(url), 50e3, 'application/json');
          let j = null;
          try { j = o?.status === 200 ? JSON.parse(o.body.toString('utf8')) : null; } catch {}
          if (j?.title) data = { url, site: 'YouTube', title: str(j.title, 200), desc: str(j.author_name || '', 120), image: /^https:/.test(j.thumbnail_url || '') ? j.thumbnail_url : null, color: '#ff0000', kind: 'video', host: 'youtube.com', favicon: 'https://www.youtube.com/favicon.ico' };
        }
        const r = data.none ? await get(url, MAX_HTML, 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5') : null;
        if (r && r.status >= 200 && r.status < 300) {
          if (/^image\//.test(r.type) && !r.cut) data = { url, site: new URL(r.url).hostname.replace(/^www\./, ''), title: '', desc: '', image: r.url, kind: 'image' };
          else if (/html/.test(r.type) || !r.type) {
            const got = parse(r.body.toString('utf8'), r.url);
            if (got) data = { url, ...got };
          }
        }
      } catch { /* none */ }
      for (const k of ['image', 'favicon']) if (data[k]) { images.set(data[k], Date.now()); data[k] = '/api/linkimg?u=' + encodeURIComponent(data[k]); }
      cache.set(url, { at: Date.now(), data });
      if (cache.size > 3000) for (const k of [...cache.keys()].slice(0, 500)) cache.delete(k);
      if (images.size > 6000) for (const k of [...images.keys()].slice(0, 1000)) images.delete(k);
      return data;
    })().finally(() => pending.delete(url));
    pending.set(url, job);
    return job;
  }

  const uses = new Map(); // uid -> [times]  (60 previews a minute is plenty)
  function attach(socket, on, uid) {
    on('link:preview', async (d) => {
      const url = str(d.url, 2000);
      const u = okUrl(url);
      if (!u) return { none: true };
      const host = u.hostname.replace(/^www\./, '');
      if (host === ours || host.endsWith('.' + ours)) return { none: true }; // (ReTidl's own links have their own cards)
      const list = (uses.get(uid) || []).filter((t) => Date.now() - t < 60e3);
      if (list.length >= 60 && !cache.has(url)) return { none: true, later: true };
      list.push(Date.now()); uses.set(uid, list);
      return preview(u.href);
    });
  }

  function routes(app) {
    app.get('/api/linkimg', async (req, res) => {
      const u = String(req.query.u || '');
      if (!images.has(u)) return res.status(404).end();
      const r = await get(u, MAX_IMG, 'image/avif,image/webp,image/png,image/jpeg,image/gif,*/*;q=0.5');
      if (!r || r.cut || r.status < 200 || r.status >= 300 || !/^image\/(png|jpe?g|gif|webp|avif|x-icon|vnd\.microsoft\.icon|svg\+xml)/i.test(r.type)) return res.status(404).end();
      res.set({ 'content-type': r.type.split(';')[0], 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'" }).send(r.body);
    });
  }

  return { attach, routes, preview };
};
