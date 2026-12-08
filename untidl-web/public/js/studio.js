// ReTidl Studio (Home → Clips → Studio): the UnTiddler's dashboard, like YouTube Studio. Their numbers, charts
// of the last 28 days, their clips, a few tools, and the way to the blue tick (500 followers and the rest, with
// how close they are; when everything is met they can ask, and ReTidl staff decide).
// The numbers come from studio:overview (server/clips.js); a blue tick request is a support ticket staff see.
import { S, nameHTML } from './state.js';
import { req } from './net.js';
import { $, $$, esc, avatar, toast, copy } from './util.js';
import { icon } from './icons.js';
import { modal } from './ui.js';
import { emo } from './markdown.js';
import { t, LOCALE } from './i18n.js';

let section = 'overview'; // which part of the Studio is open
const SECTIONS = [['overview', 'Dashboard', 'dashboard'], ['content', 'Content', 'clips'], ['boosts', 'Clip Boosts', 'rocket'], ['analytics', 'Analytics', 'poll'], ['verify', 'Blue tick', 'verified'], ['tools', 'Tools', 'settings']];
// (ReTidl, server/lockdown.js noWave: no Clip Boosts tab)
const sectionsNow = () => SECTIONS.filter(([k]) => k !== 'boosts' || !S.me?.noWave);

const num = (n) => new Intl.NumberFormat(LOCALE, { notation: n >= 10000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(n || 0);
const dayName = (d) => new Date(d + 'T12:00:00').toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' });
const sum = (a) => a.reduce((x, y) => x + y, 0);

/**
 * draws the Studio into `body` (the Clips page). `api` comes from clips.js: drawMine (the Content list),
 * upload (Post a Clip), openClip (a clip, in the feed)
 */
/** which part opens next time (#stüdyo, #ödüller links) */
export const setStudioSection = (k) => { if (sectionsNow().some(([x]) => x === k)) section = k; };

export async function drawStudio(body, api) {
  body.innerHTML = `<div class="studio"><div class="clips-note">${t('Loading…')}</div></div>`;
  const r = await req('studio:overview');
  const root = $('.studio', body);
  if (!root?.isConnected) return;
  if (r.error) { root.innerHTML = `<div class="clips-note">${esc(t(r.error))}</div>`; return; }
  root.innerHTML = `<aside class="sd-nav">
      <div class="sd-me">${avatar(S.me, 72)}<b data-nt>${nameHTML(S.me)}</b><small>${t('Your UnTiddler channel')}</small></div>
      ${sectionsNow().map(([k, label, ic]) => `<button type="button" class="sd-tab" data-st="${k}">${icon(ic, 20)}<span>${t(label)}</span>${k === 'verify' && r.verify.ready && !r.verify.verified && !r.verify.pending ? '<i class="sd-dot"></i>' : ''}</button>`).join('')}
    </aside>
    <div class="sd-main"></div>`;
  const main = $('.sd-main', root);
  const show = (k) => {
    section = k;
    $$('.sd-tab', root).forEach((b) => b.classList.toggle('active', b.dataset.st === k));
    main.scrollTop = 0;
    main.onclick = null;
    if (k === 'overview') overview(main, r, api, show);
    if (k === 'content') { main.innerHTML = `<h2 class="sd-h">${t('Content')}</h2><div class="sd-content"></div>`; api.drawMine($('.sd-content', main)); }
    if (k === 'boosts') boosts(main);
    if (k === 'analytics') analytics(main, r, api);
    if (k === 'verify') verify(main, r, show);
    if (k === 'tools') tools(main, r, api);
  };
  $('.sd-nav', root).onclick = (e) => { const b = e.target.closest('[data-st]'); if (b) show(b.dataset.st); };
  show(sectionsNow().some(([k]) => k === section) ? section : 'overview');
}

// ---------------------------------------------------------------- pieces

const tile = (label, value, sub = '') => `<div class="sd-tile"><small>${esc(t(label))}</small><b>${value}</b>${sub ? `<span>${sub}</span>` : ''}</div>`;

/** a line chart of one series over the 28 days (a single series: its title names it, no legend). Hover a day
 *  for its number; the table below has every day. */
function chartHTML(title, days, values, { id }) {
  return `<div class="sd-chart" data-chart="${id}">
    <div class="sd-chart-head"><b>${esc(t(title))}</b><span>${num(sum(values))} · ${t('last 28 days')}</span><button type="button" class="btn-link" data-table="${id}">${t('Show as table')}</button></div>
    <div class="sd-plot">${plotSVG(title, days, values, 600)}<div class="sd-tip" hidden></div></div>
    <table class="sd-table" hidden><thead><tr><th>${t('Day')}</th><th>${esc(t(title))}</th></tr></thead><tbody>${days.map((d, i) => `<tr><td>${esc(dayName(d))}</td><td>${num(values[i])}</td></tr>`).reverse().join('')}</tbody></table>
  </div>`;
}
/** the chart itself, drawn for a box `W` pixels wide (so its words never get stretched) */
function plotSVG(title, days, values, W) {
  const H = 170, L = 34, R = 8, T = 10, B = 24;
  const max = Math.max(1, ...values);
  const top = max <= 4 ? max : Math.ceil(max / 4) * 4; // (nice round gridlines)
  const x = (i) => L + (i * (W - L - R)) / Math.max(1, values.length - 1);
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const line = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const area = `${line}L${x(values.length - 1).toFixed(1)},${y(0)}L${x(0).toFixed(1)},${y(0)}Z`;
  const grid = [0, 0.5, 1].map((p) => { const v = Math.round(top * p); return `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="sd-grid"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" class="sd-axis">${num(v)}</text>`; }).join('');
  const ticks = [0, 7, 14, 21, values.length - 1].map((i) => `<text x="${x(i)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === values.length - 1 ? 'end' : 'middle'}" class="sd-axis">${esc(dayName(days[i]))}</text>`).join('');
  const hits = values.map((v, i) => `<rect x="${(x(i) - (W - L - R) / values.length / 2).toFixed(1)}" y="${T}" width="${((W - L - R) / values.length).toFixed(1)}" height="${H - T - B}" data-i="${i}" class="sd-hit"/>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(t(title))}">${grid}<path d="${area}" class="sd-area"/><path d="${line}" class="sd-line"/>${ticks}<line class="sd-cross" y1="${T}" y2="${H - B}" x1="0" x2="0" hidden/><circle class="sd-dotm" r="4" hidden/>${hits}</svg>`;
}
/** hover: a line and a dot on the day, with its number */
function bindCharts(root, series) {
  for (const box of $$('.sd-chart', root)) {
    const s = series[box.dataset.chart];
    if (!s) continue;
    const plot = $('.sd-plot', box), w = Math.round(plot.clientWidth);
    if (w > 0) $('svg', plot).outerHTML = plotSVG(s.title, s.days, s.values, w);
    const svg = $('svg', box), tip = $('.sd-tip', box), cross = $('.sd-cross', box), dot = $('.sd-dotm', box);
    svg.addEventListener('pointermove', (e) => {
      const hit = e.target.closest?.('.sd-hit');
      if (!hit) return;
      const i = Number(hit.dataset.i), rect = hit;
      const cx = Number(rect.getAttribute('x')) + Number(rect.getAttribute('width')) / 2;
      const line = $('.sd-line', box).getAttribute('d').split(/[ML]/).filter(Boolean)[i].split(',');
      cross.setAttribute('x1', cx); cross.setAttribute('x2', cx); cross.hidden = false;
      dot.setAttribute('cx', line[0]); dot.setAttribute('cy', line[1]); dot.hidden = false;
      tip.hidden = false;
      tip.innerHTML = `<small>${esc(dayName(s.days[i]))}</small><b>${num(s.values[i])}</b> ${esc(t(s.unit))}`;
      const r = svg.getBoundingClientRect();
      tip.style.left = Math.min(r.width - 120, Math.max(0, cx - 60)) + 'px';
    });
    svg.addEventListener('pointerleave', () => { tip.hidden = true; cross.hidden = true; dot.hidden = true; });
    // every day's number as a table, for reading them all (or without the chart)
    const tb = $('.sd-table', box);
    $('[data-table]', box).onclick = (e) => { tb.hidden = !tb.hidden; e.currentTarget.textContent = t(tb.hidden ? 'Show as table' : 'Hide table'); };
  }
}

const clipRow = (c) => `<button type="button" class="sd-clip" data-clip="${c.id}"><img src="${esc(c.thumb)}" alt="" loading="lazy"><span class="sd-clip-text"><span data-nt>${c.caption ? emo(esc(c.caption)) : `<i>${t('No caption')}</i>`}</span><small>${icon('eye', 12)} ${num(c.views)} · ${icon('heart', 12)} ${num(c.likes)} · ${icon('comment', 12)} ${num(c.comments)}</small></span></button>`;

/** the blue tick card: each requirement with a bar, and where the request stands */
const REQ_TEXT = {
  followers: ['{need} followers', '{have} of {need}'],
  clips: ['{need} published clips', '{have} of {need}'],
  days: ['Account at least {need} days old', '{have} of {need} days'],
  twofa: ['Two-factor authentication on', ''],
  clean: ['No ban or mute right now', ''],
};
function verifyCard(v, { full = false } = {}) {
  const f = v.reqs.find((x) => x.key === 'followers');
  const state = v.verified ? `<div class="sd-vstate ok">${icon('verified', 20)} ${t('You have the blue tick. Well done, UnTiddler!')}</div>`
    : v.pending ? `<div class="sd-vstate wait">${icon('hourglass', 18)} ${t('Your request is with ReTidl staff. You’ll get an answer in Support.')}</div>`
    : v.ready ? `<div class="sd-vstate ok">${icon('check', 18)} ${t('You meet every requirement. You can ask for the blue tick now!')}</div>`
    : `<div class="sd-vstate">${t('{n} more followers to go.', { n: num(Math.max(0, f.need - f.have)) })}</div>`;
  const rows = (full ? v.reqs : v.reqs.filter((x) => x.key === 'followers')).map((x) => {
    const [label, prog] = REQ_TEXT[x.key];
    const pct = Math.min(100, Math.round((x.have / x.need) * 100));
    return `<div class="sd-req ${x.ok ? 'ok' : ''}"><span class="sd-req-ic">${icon(x.ok ? 'check' : 'close', 14)}</span><div class="sd-req-main"><div class="sd-req-top"><b>${esc(t(label, { need: num(x.need) }))}</b><span>${x.ok ? t('Done') : prog ? esc(t(prog, { have: num(x.have), need: num(x.need) })) : t('Not yet')}</span></div>
      ${x.need > 1 ? `<div class="sd-bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div>` : ''}</div></div>`;
  }).join('');
  return `${state}${rows}`;
}

// ---------------------------------------------------------------- sections

function overview(main, r, api, show) {
  const tt = r.total, v = r.verify;
  main.innerHTML = `<h2 class="sd-h">${t('Channel dashboard')}</h2>
    <div class="sd-tiles">
      ${tile('Followers', num(tt.followers), t('{n} in 28 days', { n: '+' + num(sum(r.followers)) }))}
      ${tile('Views', num(tt.views), t('{n} in 28 days', { n: num(sum(r.views)) }))}
      ${tile('Likes', num(tt.likes), t('{n} in 28 days', { n: num(sum(r.likes)) }))}
      ${tile('Comments', num(tt.comments))}
      ${tile('Reposts', num(tt.reposts))}
      ${tile('Watched on average', `${tt.avgWatch}%`, t('of a clip'))}
    </div>
    <div class="sd-cols">
      <div class="sd-col">
        ${chartHTML('Views', r.days, r.views, { id: 'views' })}
        <div class="sd-card"><div class="sd-card-h"><b>${t('Your top clips')}</b><button type="button" class="btn-link" data-go="content">${t('All clips')}</button></div>
          ${r.top.length ? r.top.map(clipRow).join('') : `<p class="field-hint">${t("You haven't posted a clip yet.")}</p>`}</div>
      </div>
      <div class="sd-col">
        <div class="sd-card sd-vcard"><div class="sd-card-h"><b>${icon('verified', 18)} ${t('Blue tick')}</b><button type="button" class="btn-link" data-go="verify">${t('Details')}</button></div>${verifyCard(v)}</div>
        <div class="sd-card"><div class="sd-card-h"><b>${t('Latest comments')}</b></div>
          ${r.comments.length ? r.comments.map((m) => `<button type="button" class="sd-cm" data-clip="${m.clipId}">${avatar(m.user, 32)}<span><b data-nt>${nameHTML(m.user)}</b><span data-nt>${emo(esc(m.text))}</span></span><img src="${esc(m.thumb)}" alt="" loading="lazy"></button>`).join('') : `<p class="field-hint">${t('No comments yet.')}</p>`}</div>
        <div class="sd-card"><div class="sd-card-h"><b>${t('Quick tools')}</b></div>
          <div class="sd-quick"><button type="button" class="btn btn-brand btn-sm" data-tool="upload">${icon('upload', 16)} ${t('Post a Clip')}</button><button type="button" class="btn btn-grey btn-sm" data-go="analytics">${icon('poll', 16)} ${t('Analytics')}</button><button type="button" class="btn btn-grey btn-sm" data-go="tools">${icon('settings', 16)} ${t('Tools')}</button></div></div>
      </div>
    </div>`;
  bindCharts(main, { views: { title: 'Views', days: r.days, values: r.views, unit: 'views' } });
  main.onclick = (e) => {
    const go = e.target.closest('[data-go]');
    if (go) return show(go.dataset.go);
    if (e.target.closest('[data-tool=upload]')) return api.upload();
    const c = e.target.closest('[data-clip]');
    if (c) api.openClip(c.dataset.clip, r.top);
  };
}

function analytics(main, r, api) {
  main.innerHTML = `<h2 class="sd-h">${t('Analytics')}</h2>
    <p class="field-hint">${t('The last 28 days, day by day. Views are counted from the day ReTidl Studio opened; likes and followers go back further.')}</p>
    <div class="sd-tiles">
      ${tile('Views', num(sum(r.views)), t('last 28 days'))}
      ${tile('Likes', num(sum(r.likes)), t('last 28 days'))}
      ${tile('New followers', num(sum(r.followers)), t('last 28 days'))}
      ${tile('Finished watching', num(r.total.done), t('times, all time'))}
    </div>
    ${chartHTML('Views', r.days, r.views, { id: 'views' })}
    ${chartHTML('Likes', r.days, r.likes, { id: 'likes' })}
    ${chartHTML('New followers', r.days, r.followers, { id: 'followers' })}
    <div class="sd-card"><div class="sd-card-h"><b>${t('Your top clips')}</b></div>${r.top.length ? r.top.map(clipRow).join('') : `<p class="field-hint">${t("You haven't posted a clip yet.")}</p>`}</div>`;
  bindCharts(main, { views: { title: 'Views', days: r.days, values: r.views, unit: 'views' }, likes: { title: 'Likes', days: r.days, values: r.likes, unit: 'likes' }, followers: { title: 'New followers', days: r.days, values: r.followers, unit: 'new followers' } });
  main.onclick = (e) => { const c = e.target.closest('[data-clip]'); if (c) api.openClip(c.dataset.clip, r.top); };
}

function verify(main, r, show) {
  const v = r.verify;
  main.innerHTML = `<h2 class="sd-h">${icon('verified', 24)} ${t('Blue tick')}</h2>
    <p class="field-hint">${t('The blue tick next to your name shows people it’s really you. UnTiddlers can ask for it once they meet everything below; ReTidl staff look at every request.')}</p>
    <div class="sd-card sd-vfull">${verifyCard(v, { full: true })}
      ${!v.verified && !v.pending ? `<button type="button" class="btn btn-brand" data-apply ${v.ready ? '' : 'disabled'}>${icon('verified', 18)} ${t('Ask for the blue tick')}</button>` : ''}</div>
    ${v.reqs.find((x) => x.key === 'twofa' && !x.ok) ? `<p class="field-hint">${t('Turn on two-factor authentication in Settings → My Account.')}</p>` : ''}`;
  main.onclick = (e) => {
    if (!e.target.closest('[data-apply]')) return;
    modal({
      title: t('Ask for the blue tick'), submit: t('Send request'),
      body: `<p class="modal-text">${t('ReTidl staff will look at your channel and answer you in Support.')}</p>
        <label class="field-label">${t('Anything you want to add (optional)')}</label><textarea class="input" name="text" rows="3" maxlength="600" placeholder="${esc(t('Who you are, what you post…'))}"></textarea>`,
      onSubmit: async (f) => {
        const x = await req('studio:verify:apply', { text: f.text.value });
        if (x.error) return { error: t(x.error) };
        r.verify = x.verify;
        toast(t('Request sent! You’ll get an answer in Support.'));
        show('verify');
      },
    });
  };
}

function tools(main, r, api) {
  main.innerHTML = `<h2 class="sd-h">${t('Tools')}</h2>
    <div class="sd-tools">
      <button type="button" class="sd-tool" data-tool="upload">${icon('upload', 26)}<b>${t('Post a Clip')}</b><small>${t('A video or photos, with a song, text and filters.')}</small></button>
      <button type="button" class="sd-tool" data-tool="profile">${icon('person', 26)}<b>${t('Your channel')}</b><small>${t('See your profile as others see it.')}</small></button>
      <button type="button" class="sd-tool" data-tool="username">${icon('copy', 26)}<b>${t('Copy your username')}</b><small>${t('So people can find you in Clips search.')}</small></button>
      <button type="button" class="sd-tool" data-tool="followers">${icon('friends', 26)}<b>${t('Your followers')}</b><small>${t('{n} people follow you.', { n: num(r.total.followers) })}</small></button>
    </div>
    <div class="sd-card sd-filter"><div class="sd-card-h"><b>${icon('shield', 18)} ${t('Comment filter')}</b></div>
      <p class="field-hint">${t('Comments on your clips with these words are hidden from everyone but their writer and you. You can let one through from its comment.')}</p>
      <div class="sd-words" data-words></div>
      <form class="sd-word-add" data-word-form><input class="input" name="w" maxlength="40" placeholder="${esc(t('Add a word or phrase…'))}" autocomplete="off"><button class="btn btn-brand btn-sm">${t('Add')}</button></form>
    </div>
    <div class="sd-card sd-tips"><div class="sd-card-h"><b>${icon('sparkle', 18)} ${t('Tips for UnTiddlers')}</b></div>
      <ul>
        <li>${t('The first 2 seconds decide if people keep watching: start with the best part.')}</li>
        <li>${t('Clips people watch to the end are shown to more people. Shorter often wins.')}</li>
        <li>${t('Answer comments and pin the best one: a lively clip travels further.')}</li>
        <li>${t('A song from the editor makes a clip easier to find in search.')}</li>
        <li>${t('Post regularly. Your followers see your new clips first.')}</li>
      </ul></div>`;
  // the comment filter: its words, each with an ×; saved at once
  let words = [];
  const drawWords = () => { const el = main.querySelector('[data-words]'); if (el) el.innerHTML = words.length ? words.map((w, i) => `<span class="sd-word">${esc(w)}<button type="button" data-word-rm="${i}" aria-label="${esc(t('Remove'))}">${icon('close', 12)}</button></span>`).join('') : `<span class="field-hint">${t('No words yet.')}</span>`; };
  const saveWords = async () => { const x = await req('clips:filter:set', { words }); if (x.error) return toast(t(x.error), 'error'); words = x.words; drawWords(); };
  req('clips:filter:get').then((x) => { words = x.words || []; drawWords(); });
  main.onsubmit = (e) => {
    if (!e.target.matches('[data-word-form]')) return;
    e.preventDefault();
    const v = e.target.w.value.trim();
    if (v.length < 2) return;
    words = [...new Set([...words, ...v.split(',').map((x) => x.trim()).filter((x) => x.length >= 2)])];
    e.target.w.value = '';
    saveWords();
  };
  main.onclick = async (e) => {
    const rm = e.target.closest('[data-word-rm]');
    if (rm) { words.splice(+rm.dataset.wordRm, 1); return saveWords(); }
    const b = e.target.closest('[data-tool]');
    if (!b) return;
    const k = b.dataset.tool;
    if (k === 'upload') api.upload();
    if (k === 'profile') (await import('./profile.js')).openFullProfile(S.me.id, { tab: 'clips' });
    if (k === 'username') { await copy('@' + S.me.username); toast(t('Copied!')); }
    if (k === 'followers') (await import('./profile.js')).openFullProfile(S.me.id);
  };
}

// ---------------------------------------------------------------- Öne Çıkarma (clip boosts: server/clips.js BOOST_PLANS)
async function boosts(main) {
  main.innerHTML = `<h2 class="sd-h">${t('Clip Boosts')}</h2><div class="clips-note">${t('Loading…')}</div>`;
  const r = await req('clips:boosts:mine');
  if (r.error) { main.innerHTML = `<h2 class="sd-h">${t('Clip Boosts')}</h2><div class="clips-note">${esc(t(r.error))}</div>`; return; }
  const ios = window.accordMobile?.platform === 'ios';
  const date = (ts) => new Date(ts).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' });
  const thumb = (c) => (c?.thumb ? `<img src="${esc(c.thumb)}" alt="" loading="lazy">` : `<span class="sb-nothumb">${icon('clips', 22)}</span>`);
  const bar = (b) => `<div class="sb-bar"><i style="width:${Math.min(100, Math.round((b.n / b.people) * 100))}%"></i></div>`;
  const canBuy = !ios && r.open && !r.kid;
  main.innerHTML = `<h2 class="sd-h">${t('Clip Boosts')}</h2>
    <div class="sb-hero">${icon('rocket', 34)}<div><b>${t('Get your clips seen by more people')}</b>
      <p>${t('A boosted clip is shown in the Clips feed to people who haven’t seen it, once each. Whatever it doesn’t reach by the end comes back to you as Dalga.')}</p>
      <div class="sb-plans"><span>${t('Any number of people, from {n}', { n: r.pricing?.min || 50 })}</span><span><b>100</b> ${t('people')} · ${icon('wave', 13)} 2 Dalga</span><span>${t('The more people, the less each costs')}</span></div>
      <small>${t('Boosted clips show a “Boosted” label.')} ${canBuy ? t('You have {n} Dalga.', { n: r.balance }) : ''}</small></div></div>
    ${!canBuy ? `<div class="clips-note">${t(ios ? `Boosts can’t be bought in the iPhone app. Use ${location.host}.` : r.kid ? 'Boosting is for people 13 and over.' : 'Dalga is not open yet.')}</div>` : ''}
    <h3 class="sd-h3">${t('Running now')}</h3>
    ${r.active.length ? `<div class="sb-list">${r.active.map((b) => `<div class="sb-row">${thumb(b.clip)}<div class="sb-main"><b data-nt>${esc(b.clip?.caption || t('No caption'))}</b>
      <small>${t('{n} of {m} people', { n: b.n, m: b.people })} · ${t('until {date}', { date: date(b.until) })}</small>${bar(b)}</div></div>`).join('')}</div>` : `<p class="field-hint">${t('Nothing is boosted right now.')}</p>`}
    ${canBuy ? `<h3 class="sd-h3">${t('Boost a clip')}</h3>
    ${r.boostable.length ? `<div class="sb-list">${r.boostable.map((c) => `<div class="sb-row">${thumb(c)}<div class="sb-main"><b data-nt>${esc(c.caption || t('No caption'))}</b>
      <small>${icon('eye', 12)} ${c.views || 0} · ${icon('heart', 12)} ${c.likes || 0}</small><small class="sb-could">${t('This clip could have been way more popular if it was boosted.')}</small></div>
      <button type="button" class="btn btn-brand btn-sm" data-boost-clip="${c.id}">${icon('rocket', 15)} ${t('Boost')}</button></div>`).join('')}</div>` : `<p class="field-hint">${t('A clip can be boosted once it is live in the feed. Post one first.')}</p>`}` : ''}
    ${r.past.length ? `<h3 class="sd-h3">${t('Ended')}</h3><div class="sb-list">${r.past.map((b) => `<div class="sb-row done">${thumb(b.clip)}<div class="sb-main"><b data-nt>${esc(b.clip?.caption || t('No caption'))}</b>
      <small>${t('Reached {n} of {m} people', { n: b.n, m: b.people })} · ${t('{n} Dalga', { n: b.dalga })}${b.back ? ` · ${t('{n} Dalga came back', { n: b.back })}` : ''} · ${date(b.at)}</small></div></div>`).join('')}</div>` : ''}`;
  main.onclick = (e) => {
    const b = e.target.closest('[data-boost-clip]');
    if (b) import('./clips.js').then((m) => m.openBoost({ id: b.dataset.boostClip }, () => boosts(main)));
  };
}
