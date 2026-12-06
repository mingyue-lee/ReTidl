// Link previews: the card under a link (the site, its title and description, a picture), as chats elsewhere show
// them. The server reads the page (server/linkpreview.js); here: a placeholder per link, filled once the card is known
// (and at once when it was seen before, so drawing a chat again doesn't flicker). A YouTube link plays in the card.
import { req } from './net.js';
import { esc } from './util.js';
import { icon } from './icons.js';
import { t } from './i18n.js';

const cache = new Map(); // url -> card | { none }
const SKIP = /(^|\.)(untidl\.com|klipy\.com|tenor\.com|giphy\.com)$/i;
const IMG = /\.(png|jpe?g|gif|webp|avif)(\?[^\s]*)?$/i;

/** the links of a text that get a card (at most `max`; not pictures, GIFs or ReTidl's own links, which have their own) */
export function previewLinks(text, max = 2) {
  const out = [];
  for (const m of String(text || '').matchAll(/https?:\/\/[^\s<>"]+/g)) {
    const url = m[0].replace(/[).,!?:;'"]+$/, '');
    let u;
    try { u = new URL(url); } catch { continue; }
    if (SKIP.test(u.hostname) || IMG.test(u.pathname) || out.includes(url)) continue;
    // ("<https://…>" means: no card, as elsewhere)
    if (String(text)[m.index - 1] === '<') continue;
    out.push(url);
    if (out.length >= max) break;
  }
  return out;
}

/** the placeholders for a text's links (filled by fillPreviews) */
export function previewSlots(text, max = 2) {
  return previewLinks(text, max).map((url) => {
    const c = cache.get(url);
    return c ? (c.none ? '' : cardHTML(c)) : `<div class="lp lp-wait" data-lp="${esc(url)}"></div>`;
  }).join('');
}

const ytId = (url) => {
  const m = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/i);
  return m ? m[1] : null;
};

function cardHTML(c) {
  const yt = ytId(c.url);
  const big = c.image && (c.kind === 'large' || c.kind === 'video' || c.kind === 'image');
  const pic = c.image
    ? (big
      ? `<div class="lp-media ${yt ? 'lp-yt' : ''}" ${yt ? `data-yt="${esc(yt)}"` : ''}><img src="${esc(c.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">${yt || c.kind === 'video' ? `<span class="lp-play">${icon('play', 26)}</span>` : ''}</div>`
      : `<img class="lp-thumb" src="${esc(c.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">`)
    : '';
  if (c.kind === 'image' && !c.title) return `<div class="lp lp-only-pic" data-lp-done="${esc(c.url)}"><a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">${pic}</a></div>`;
  return `<div class="lp ${big ? 'lp-big' : ''}" data-lp-done="${esc(c.url)}" ${c.color ? `style="--lp:${esc(c.color)}"` : ''}>
    <div class="lp-text">
      <a class="lp-site" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">${c.favicon ? `<img src="${esc(c.favicon)}" alt="" loading="lazy" onerror="this.remove()">` : ''}${esc(c.site || c.host || '')}</a>
      ${c.title ? `<a class="lp-title" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">${esc(c.title)}</a>` : ''}
      ${c.desc ? `<div class="lp-desc">${esc(c.desc)}</div>` : ''}
    </div>
    ${pic}
  </div>`;
}

/** fill the placeholders under `root` */
export async function fillPreviews(root = document) {
  const slots = [...root.querySelectorAll('.lp-wait:not(.busy)')];
  await Promise.all(slots.map(async (el) => {
    el.classList.add('busy');
    const url = el.dataset.lp;
    let c = cache.get(url);
    if (!c) {
      // (a server not restarted since previews came doesn't answer: none, for now)
      c = await Promise.race([req('link:preview', { url }), new Promise((ok) => setTimeout(() => ok({ none: true, later: true }), 8000))]);
      if (c.error) c = { none: true, later: true };
      if (!c.later) cache.set(url, c);
      if (cache.size > 1500) for (const k of [...cache.keys()].slice(0, 300)) cache.delete(k);
    }
    // (every placeholder of this link that is on the page now: a chat may have been drawn again meanwhile)
    for (const x of document.querySelectorAll(`.lp-wait[data-lp="${CSS.escape(url)}"]`)) {
      if (c.none) x.remove();
      else x.outerHTML = cardHTML(c);
    }
  }));
}

// a YouTube card: the video plays in it (from youtube-nocookie.com, only once it's clicked)
document.addEventListener('click', (e) => {
  const yt = e.target.closest?.('[data-yt]');
  if (!yt || yt.querySelector('iframe')) return;
  e.preventDefault();
  e.stopPropagation();
  yt.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${esc(yt.dataset.yt)}?autoplay=1&rel=0" title="${esc(t('YouTube video'))}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
  yt.classList.add('playing');
}, true);
