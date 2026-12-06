// Discover (the compass in the server rail): the servers whose owners made them public, shown beside the rail.
// Anyone can look through them and join one without an invite. A server becomes public in Server Settings → Overview.
import { emo } from './markdown.js';
import { S } from './state.js';
import { req } from './net.js';
import { $, h, esc, toast, sized } from './util.js';
import { icon, serverMarks } from './icons.js';
import { registerLayer } from './ui.js';
import { t } from './i18n.js';

// (a boosted server is "Highlighted": higher up, with a glowing edge and the label over its picture)
const cardHTML = (s) => `<div class="dc-card ${s.highlighted ? 'dc-hl' : ''}" data-server="${s.id}">
  <div class="dc-art ${s.banner ? 'has-banner' : ''}">${s.banner || s.icon ? `<img src="${esc(s.banner ? sized(s.banner, 'banner') : sized(s.icon, 160))}" alt="" loading="lazy">` : ''}${s.byUntidl ? `<span class="dc-by">${icon('sparkle', 13)} ${t('Made by ReTidl')}</span>` : s.highlighted || s.featured ? `<span class="dc-by dc-featured">${icon('gem', 13)} ${t('Highlighted')}</span>` : ''}</div>
  <span class="dc-icon">${s.icon ? `<img src="${esc(s.icon)}" alt="" loading="lazy">` : esc((s.name || '?').slice(0, 2))}</span>
  <div class="dc-text"><b><span data-nt>${esc(s.name)}</span>${serverMarks({ official: s.official }, 17)}${s.boostLevel && !s.official && !s.byUntidl ? `<span class="bst-lv" data-tip="${esc(t('Boost level {n}', { n: s.boostLevel }))}">${icon('gem', 12)}${s.boostLevel}</span>` : ''}</b><p data-nt>${emo(esc(s.description || ''))}</p>
    <small><i class="dc-dot on"></i>${t('{n} Online', { n: s.online })}<i class="dc-dot"></i>${t('{n} Members', { n: s.members })}</small></div>
  <button type="button" class="btn ${s.joined ? 'btn-grey' : 'btn-brand'}" data-join>${t(s.joined ? 'Go to server' : 'Join')}</button>
</div>`;

export function openDiscover() {
  if ($('.discover-page')) return;
  let timer = null, asked = 0;
  const el = h(`<div class="layer discover-page">
    <div class="dc-scroll">
      <button type="button" class="dc-back" data-dc-close>${icon('arrowOut', 20)} <span>${t('Back')}</span></button>
      <button type="button" class="dc-x" data-dc-close aria-label="${t('Close')}">${icon('close', 20)}</button>
      <div class="dc-hero">
        <div class="dc-hero-ic">${icon('compass', 34)}</div>
        <h1>${t('Find your community')}</h1>
        <p>${t('Public servers anyone can join.')}</p>
        <div class="dc-search">${icon('search', 20)}<input data-dc-q data-no-emoji maxlength="60" placeholder="${esc(t('Search servers…'))}" autocomplete="off" spellcheck="false"></div>
      </div>
      <h3 class="dc-h" hidden></h3>
      <div class="dc-grid"><div class="cm-empty">${t('Loading…')}</div></div>
      <button type="button" class="dc-invite" data-dc-invite>${icon('link', 18)}<span><b>${t('Have an invite?')}</b><small>${t('Join with a link')}</small></span>${icon('chevronRight', 20)}</button>
    </div>
  </div>`);
  $('#layers').append(el);
  const item = $('.rail-item[data-act=discover]');
  item?.classList.add('active');
  const close = () => { if (!el.isConnected) return; unregister(); el.remove(); item?.classList.remove('active'); };
  const unregister = registerLayer({ close }); // (Escape and the phone's back button close it)
  el._close = close;
  const grid = $('.dc-grid', el), head = $('.dc-h', el);
  const load = async () => {
    const n = ++asked;
    const q = $('[data-dc-q]', el).value.trim();
    const r = await req('discover:list', { q });
    if (n !== asked || !el.isConnected) return;
    head.hidden = r.error || !r.servers.length;
    head.textContent = q ? t('Results') + ' — ' + (r.servers?.length || 0) : t('Public servers') + ' — ' + (r.servers?.length || 0);
    grid.innerHTML = r.error ? `<div class="cm-empty">${esc(t(r.error))}</div>`
      : r.servers.length ? r.servers.map(cardHTML).join('')
        : `<div class="cm-empty"><div class="dc-empty-ic">${icon('compass', 40)}</div><b>${t(q ? 'No public server matches that.' : 'There are no public servers yet.')}</b>${q ? '' : `<p>${t('Make yours public in Server Settings → Overview.')}</p>`}</div>`;
  };
  el.addEventListener('input', (e) => { if (e.target.matches('[data-dc-q]')) { clearTimeout(timer); timer = setTimeout(load, 250); } });
  el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-dc-close]')) return close();
    if (e.target.closest('[data-dc-invite]')) { close(); return (await import('./modals.js')).openJoinServer(); }
    const b = e.target.closest('[data-join]');
    if (!b) return;
    const id = b.closest('[data-server]').dataset.server;
    const { navigate } = await import('./app.js');
    if (S.servers[id]) { close(); return navigate(id, null); }
    b.disabled = true;
    const r = await req('discover:join', { serverId: id });
    b.disabled = false;
    if (r.error) return toast(t(r.error), 'error');
    close();
    navigate(r.serverId, r.channelId);
  });
  load();
}
