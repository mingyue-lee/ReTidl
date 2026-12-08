// Home → Clips: a feed of short vertical videos, your own clips, and (for ReTidl moderators) the review queue.
// The server side and the life of a clip are described in server/clips.js.
import { S, user, uname, sortedDMs, friendsList, channelTitle, staffCan, nameHTML, tickHTML } from './state.js';
import { req } from './net.js';
import { $, $$, h, esc, avatar, toast, haptic, copy, lsGet, prefs, savePrefs, readImage, pickFile, isImageFile } from './util.js';
import { icon } from './icons.js';
import { modal, menu, confirmModal, registerLayer } from './ui.js';
import { gifPicker, gifSrc } from './gifs.js';
import { emo, customTokens, plainEmoji } from './markdown.js';
import { t, LOCALE } from './i18n.js';
import { FILTERS, TEXT_COLORS, PREVIEW_SEC, mmss, songPlayer, songPicker } from './stories.js';

const REPORT_REASONS = [['nudity', 'Nudity or sexual content'], ['violence', 'Violence or dangerous acts'], ['harassment', 'Bullying or harassment'], ['spam', 'Spam or misleading'], ['ai', 'AI-generated video'], ['illegal', 'Something illegal'], ['lowquality', 'Low quality'], ['other', 'Something else']];
const STATUS = { processing: 'Converting…', review: 'In review', approved: 'Published', rejected: 'Rejected', failed: "Couldn't be posted" };

let tab = 'feed';
let startAt = null;      // clip id to open the feed on (shared link, profile)
let stop = () => {};     // stops the videos of the tab that is on screen
let pauseFeed = () => {}; // pauses the clip playing in the feed (and its song), e.g. while posting one
// A list to scroll through instead of the feed: someone's clips (opened from their profile) or search results.
// { title, clips, startId, back }: back() takes you to where you came from (also Escape and the phone's back button).
let source = null;
// The feeds as they were left (the clips loaded and the one on screen), so coming back carries on where you were
// instead of starting over. Forgotten after half an hour.
const kept = {}; // 'feed' | 'following' -> { clips, index, ended, at }
const KEEP_MS = 30 * 60e3;

let wantTab = null; // (a tab to open Clips on, once: the LIVE tab from an ad)
export function setClipsTab(k) { wantTab = k; }
/** open the feed on this clip the next time the tab is drawn (with `src`: scroll through that list instead) */
export function startClipsAt(id, src = null) {
  // in the phone app (a web screen over the native ones): the clip plays in the app's own full-screen player
  if (id && window.accordMobile?.shell === 'native' && window.ReactNativeWebView) {
    const list = (src?.clips || []).filter((c) => c && (c.video || c.photos)).slice(0, 60);
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'clips', id, clips: list.length ? list : null }));
    return;
  }
  startAt = id;
  tab = !id && wantTab ? wantTab : 'feed';
  wantTab = null;
  if (src) source = { ...src, startId: id };
  else if (source?.startId !== id) source = null;
}

/** the server says one of my clips changed state */
export function onClipStatus(d) {
  const msg = { review: 'Your clip is waiting for review. Only you can see it until then.', approved: d.tutorial ? 'Your tutorial is live!' : 'Your clip is live!', rejected: 'Your clip was rejected: {reason}', failed: '{reason}' }[d.status];
  if (msg) toast(t(msg, { reason: t(d.reason || '') }), d.status === 'rejected' || d.status === 'failed' ? 'error' : 'info');
  if (tab === 'mine' && $('#friends .clips')) drawBody($('#friends .clips'));
  const tb = $('#friends .tut-page');
  if (d.tutorial && tb) drawTutorials(tb);
}

// Clips is its own app inside ReTidl (like TikTok next to the chats): its own menu on the left (on a phone, a bar at
// the bottom, and For You / Following over the video), no chat list beside it. The ReTidl rail stays, so the chats
// and servers are one click away. People's profiles open here too, as clips profiles.
let profileOf = null;   // whose clips profile is open (tab 'profile')
let profileFrom = null; // the tab to go back to from it
let follows = null;     // the people I follow (the menu's "Following accounts"), loaded once a visit

/** a clips profile inside Clips (from a clip, a comment, search…); Back returns to where you were */
export function openClipsProfile(uid) {
  const root = $('#friends .clips');
  if (!root) return import('./app.js').then((m) => { profileOf = uid; profileFrom = 'feed'; tab = 'profile'; m.openClipsTab(); });
  if (tab !== 'profile') profileFrom = tab;
  profileOf = uid;
  tab = 'profile';
  drawBody(root);
}

const NAV = [['feed', 'For You', 'clips'], ['following', 'Following', 'friends'], ['lives', 'LIVE', 'video'], ['search', 'Explore', 'compass'], ['friendtidl', 'FriendTidl', 'personAdd'], ['notifs', 'Notifications', 'bell'], ['art', 'Art', 'palette'], ['irl', 'IRL', 'image'], ['upload', 'Post', 'plus'], ['mine', 'ReTidl Studio', 'dashboard'], ['saved', 'Saved', 'bookmark'], ['me', 'Profile', null]];

/** back to Sosyal's Home (For You), from FriendTidl's "Skip for now" */
/** Phone web is ending: the support article, in the phone's browser (from "Learn more" where something no longer works) */
/** the old Phone web look on a phone (or a phone's browser), which is ending on 1 January 2027: new things (like Art)
 * are only on the PC / website and in the phone app's new look. Tablets count as the website. */
export function phoneWebUI() {
  const tablet = Math.min(screen.width, screen.height) >= 600;
  const phone = !tablet && (!!window.accordMobile || matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPod/i.test(navigator.userAgent));
  return phone && !['page', 'native'].includes(window.accordMobile?.shell);
}
export function phoneWebHelp() {
  const lang = document.documentElement.lang === 'tr' || /^tr/i.test(navigator.language || '') ? 'tr' : 'en';
  window.open(`${location.origin}/${lang}/support/phone-web`, '_blank', 'noopener');
}

export function openClipsHome() {
  const root = $('#friends .clips');
  if (!root) return;
  tab = 'feed';
  source = null;
  drawBody(root);
}

/** Sosyal, opened on FriendTidl (from the "FriendTidl is here" pop-up) */
export function openFriendTidlTab() {
  tab = 'friendtidl';
  source = null;
  const root = $('#friends .clips');
  if (root) return drawBody(root);
  return import('./app.js').then((m) => m.openClipsTab());
}

export function renderClipsTab(section) {
  stop();
  if (!startAt) source = null; // (a list is only for the visit that opened it)
  if (tab === 'review' && !staffCan('clips')) tab = 'feed';
  if (tab === 'profile' && !profileOf) tab = 'feed';
  follows = null;
  const navBtn = ([k, label, ic]) => k === 'upload'
    ? `<button type="button" class="capp-item capp-post" data-act="upload" aria-label="${t('Post a Clip')}"><span class="capp-plus">${icon('plus', 22)}</span><span>${t('Post a Clip')}</span></button>`
    : `<button type="button" class="capp-item ${k === 'lives' ? 'capp-live' : ''}" data-ctab="${k === 'me' ? 'profile' : k}" ${k === 'me' ? `data-me="1"` : ''}>${ic ? icon(ic, 24) : avatar(S.me, 26, { frame: false })}<span>${t(label)}</span>${k === 'lives' ? '<span class="capp-soon" aria-hidden="true"></span>' : ''}${k === 'friendtidl' ? `<span class="badge ft-new-badge">${t('New')}</span>` : ''}</button>`;
  section.innerHTML = `<div class="clips capp">
    <nav class="capp-nav">
      <button type="button" class="capp-logo" data-ctab="feed">${icon('clips', 26)}<b>ReTidl <span>Clips</span></b></button>
      ${NAV.filter(([k]) => !['art', 'irl'].includes(k) || !phoneWebUI()).map(navBtn).join('')}
      ${staffCan('clips') ? `<button type="button" class="capp-item" data-ctab="review">${icon('shield', 24)}<span>${t('Review')}</span><span class="badge" data-queue ${S.clipQueue ? '' : 'hidden'}>${S.clipQueue || ''}</span></button>` : ''}
      <div class="capp-follows"><h4>${t('Following accounts')}</h4><div class="capp-follow-list"><small>${t('Loading…')}</small></div></div>
      <button type="button" class="capp-item capp-chats" data-act="chats">${icon('chat', 24)}<span>${t('Chats')}</span></button>
    </nav>
    <div class="capp-main">
      <div class="capp-top"><span class="capp-top-left"><button type="button" class="capp-top-live" data-ctab="lives" aria-label="${t('LIVE')}">${icon('video', 18)}</button><button type="button" class="capp-top-bell" data-ctab="notifs" aria-label="${t('Notifications')}">${icon('bell', 24)}${S.notifUnread ? `<span class="badge">${S.notifUnread > 99 ? '99+' : S.notifUnread}</span>` : ''}</button>${phoneWebUI() ? '' : `<button type="button" class="capp-top-art" data-ctab="art" aria-label="${t('Art')}">${icon('palette', 24)}</button>`}</span><button type="button" data-ctab="following">${t('Following')}</button><button type="button" data-ctab="feed">${t('For You')}</button><button type="button" class="capp-top-post" data-act="upload" aria-label="${t('Post a Clip')}">${icon('plus', 24)}</button>${staffCan('clips') ? `<button type="button" class="capp-top-review" data-ctab="review" aria-label="${t('Review')}">${icon('shield', 22)}<span class="badge" data-queue ${S.clipQueue ? '' : 'hidden'}>${S.clipQueue || ''}</span></button>` : ''}</div>
      <div class="clips-body"></div>
    </div>
  </div>`;
  const root = $('.clips', section);
  root.onclick = async (e) => {
    const b = e.target.closest('[data-ctab]');
    if (b && b.closest('.capp-nav, .capp-top')) {
      if (b.dataset.ctab === 'review' && b.closest('.capp-top')) { const q = await req('clips:queue'); if (q.error) return toast(q.error, 'error'); return openReviewer([...q.clips, ...q.reported], () => { if (tab === 'review') drawBody(root); }); }
      if (b.dataset.me) { profileOf = S.me.id; profileFrom = null; }
      tab = b.dataset.ctab; source = null; return drawBody(root);
    }
    const fu = e.target.closest('[data-follow-open]');
    if (fu) return openClipsProfile(fu.dataset.followOpen);
    if (e.target.closest('[data-act=upload]')) { pauseFeed(); openUpload(() => { tab = 'mine'; drawBody(root); }); }
    // (back to the chats: on a phone the chat list, on a PC the friends page)
    if (e.target.closest('[data-act=chats]')) { const m = await import('./app.js'); S.view.friendsTab = 'online'; m.navigate('@me', null); (await import('./mobile.js')).showMain(false); }
  };
  loadFollows(root);
  drawBody(root);
}
/** the menu's "Following accounts": who I follow (the first 12) */
async function loadFollows(root) {
  const r = follows ? { users: follows } : await req('follow:list', { userId: S.me.id, which: 'following' });
  follows = r.users || [];
  const box = $('.capp-follow-list', root);
  if (!box?.isConnected) return;
  box.innerHTML = follows.length
    ? follows.slice(0, 12).map((u) => `<button type="button" class="capp-acc" data-follow-open="${u.id}">${avatar(u, 32, { frame: false })}<span><b data-nt>${nameHTML(u)}</b><small data-nt>@${esc(u.username)}</small></span></button>`).join('')
    : `<small>${t('Accounts you follow show here.')}</small>`;
}

function drawBody(root) {
  stop();
  stop = () => {};
  $$('[data-ctab]', root).forEach((b) => b.classList.toggle('active', b.dataset.ctab === tab && (tab !== 'profile' || !!b.dataset.me === (profileOf === S.me.id))));
  root.classList.toggle('on-video', (tab === 'feed' && !source) || tab === 'following'); // (a list has its own Back button there)
  const body = $('.clips-body', root);
  body.className = 'clips-body ' + tab;
  body.onclick = null;
  body.scrollTop = 0;
  if (tab === 'feed') drawFeed(body);
  if (tab === 'following') drawFeed(body, { following: true });
  if (tab === 'search') drawSearch(body);
  if (tab === 'profile') drawProfile(body, profileOf);
  // (My Clips is the Content part of ReTidl Studio now: studio.js)
  if (tab === 'mine') import('./studio.js').then((m) => tab === 'mine' && body.isConnected && m.drawStudio(body, {
    drawMine,
    upload: () => { pauseFeed(); openUpload(() => { tab = 'mine'; drawBody(root); }); },
    openClip: (id, clips) => { startClipsAt(id, { title: t('ReTidl Studio'), clips, back: () => { tab = 'mine'; drawBody(root); } }); drawBody(root); },
  }));
  if (tab === 'review') drawReview(body, root);
  if (tab === 'saved') drawSaved(body, root);
  if (tab === 'lives') import('./lives.js').then((m) => tab === 'lives' && body.isConnected && m.drawLives(body));
  if (tab === 'friendtidl') import('./friendtidl.js').then((m) => tab === 'friendtidl' && body.isConnected && m.drawFriendTidl(body));
  else import('./friendtidl.js').then((m) => m.leaveFriendTidl());
  if (tab === 'art') import('./art.js').then((m) => tab === 'art' && body.isConnected && m.renderArtTab(body));
  if (tab === 'irl') import('./irl.js').then((m) => tab === 'irl' && body.isConnected && m.drawIrl(body));
  else import('./irl.js').then((m) => m.leaveIrl());
  if (tab === 'notifs') import('./notifs.js').then((m) => tab === 'notifs' && body.isConnected && (body.innerHTML = '<div class="cp-page capp-notifs"></div>', m.renderNotifsPage(body.firstChild)));
}

/** Saved: the clips you saved (only you see them), the latest first; one opens them all from there */
async function drawSaved(body, root) {
  body.innerHTML = `<div class="cp-page"><div class="cm-empty">${t('Loading…')}</div></div>`;
  const r = await req('clips:saved');
  if (tab !== 'saved' || !body.isConnected) return;
  const clips = (r.clips || []).filter((c) => c.video || c.photos);
  body.innerHTML = `<div class="cp-page"><h2 class="cs-title">${icon('bookmark', 22)} ${t('Saved')}</h2>${clips.length
    ? `<div class="pf-clips cp-grid">${clips.map((c) => `<button type="button" data-clip="${c.id}"><img src="${esc(c.thumb)}" alt="" loading="lazy"><em class="cp-by" data-nt>${esc(uname(c.user))}</em><span>${icon('heart', 14)} ${c.likes || 0}</span></button>`).join('')}</div>`
    : `<div class="cp-empty">${icon('bookmark', 32)}<p>${t('Clips you save show up here. Save one with the bookmark next to it.')}</p></div>`}</div>`;
  body.onclick = (e) => {
    const c = e.target.closest('[data-clip]');
    if (!c) return;
    startClipsAt(c.dataset.clip, { title: t('Saved'), clips, back: () => { tab = 'saved'; drawBody(root); } });
    drawBody(root);
  };
}

// ---------------------------------------------------------------- search
// Clips → the magnifier: people (who post clips, your friends and who you follow, or anyone by their exact
// username) with a Follow button, and clips (by caption, song or who posted them). A clip opens in the feed.
let searchQ = '';
let searchHits = null; // the last results ({ q, users, clips }): shown again at once when you come back from a clip
let searchScroll = 0;
const RECENT_KEY = 'accord.clipSearches';
const recentSearches = () => { try { const x = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(x) ? x.filter((s) => typeof s === 'string').slice(0, 8) : []; } catch { return []; } };
const rememberSearch = (q) => { try { localStorage.setItem(RECENT_KEY, JSON.stringify([q, ...recentSearches().filter((s) => s.toLowerCase() !== q.toLowerCase())].slice(0, 8))); } catch { /* fine without */ } };
function drawSearch(body) {
  body.innerHTML = `<div class="cs-page"><div class="cs-box">${icon('search', 18)}<input class="cs-input" type="search" maxlength="60" placeholder="${esc(t('Search clips and people'))}" value="${esc(searchQ)}" autocomplete="off"></div><div class="cs-results"></div></div>`;
  const input = $('.cs-input', body), out = $('.cs-results', body);

  let timer = 0, seq = 0, hits = null;
  const show = (r, q) => {
    hits = r;
    out.innerHTML = (r.tag ? `<div class="cs-taghead"><span>#</span><div><b>#${esc(r.tag.name)}</b><small>${t(r.tag.count === 1 ? '1 clip' : '{n} clips', { n: r.tag.count })}</small></div></div>` : '') + ((r.users.length ? `<h4 class="cs-h">${t('People')}</h4><div class="cs-users">${r.users.map((u) => `<div class="cs-user" data-user="${u.id}">${avatar(u, 44)}<div class="cs-name"><b data-nt>${nameHTML(u)}</b><small data-nt>@${esc(u.username)} · ${t('{n} followers', { n: u.followers || 0 })}</small></div>${followBtnHTML(u)}</div>`).join('')}</div>` : '')
      + (r.clips.length ? `<h4 class="cs-h">${t('Clips')}</h4><div class="pf-clips cs-clips">${r.clips.map((c) => `<button type="button" data-clip="${c.id}"><img src="${esc(c.thumb)}" alt="" loading="lazy"><span>${icon('heart', 12)} ${c.likes}</span>${c.caption ? `<em data-nt>${emo(esc(c.caption))}</em>` : ''}</button>`).join('')}</div>` : '')
      || `<div class="clips-note">${icon('search', 40)}<p>${t('Nothing found for “{q}”.', { q: esc(q) })}</p></div>`);
  };
  const run = async () => {
    const q = input.value.trim();
    searchQ = q;
    if (q.replace(/^[@#]/, '').length < 2) {
      hits = null;
      const recent = recentSearches();
      out.innerHTML = (recent.length
        ? `<h4 class="cs-h cs-recent-h">${t('Recent searches')}<button type="button" class="btn-link" data-recent-clear>${t('Clear')}</button></h4><div class="cs-recent">${recent.map((s) => `<button type="button" class="cs-chip" data-recent="${esc(s)}">${icon('history', 14)}<span data-nt>${esc(s)}</span></button>`).join('')}</div>`
        : '') + '<div class="cs-explore"></div>';
      drawExplore($('.cs-explore', out));
      return;
    }
    const my = ++seq;
    if (!hits) out.innerHTML = `<div class="clips-note">${t('Loading…')}</div>`; // (old results stay up while new ones come)
    const r = await req('clips:search', { q });
    if (my !== seq || !body.isConnected) return;
    if (r.error) return (out.innerHTML = `<div class="clips-note">${esc(t(r.error))}</div>`);
    searchHits = { q, ...r };
    show(r, q);
  };
  input.oninput = () => { clearTimeout(timer); timer = setTimeout(run, 250); };
  input.onkeydown = (e) => { if (e.key === 'Enter') { clearTimeout(timer); run(); } };
  body.onclick = async (e) => {
    const fb = e.target.closest('[data-follow]');
    if (fb) { e.stopPropagation(); return toggleFollow(fb); }
    const rc = e.target.closest('[data-recent]');
    if (rc) { input.value = rc.dataset.recent; return run(); }
    if (e.target.closest('[data-recent-clear]')) { try { localStorage.removeItem(RECENT_KEY); } catch { /* fine */ } return run(); }
    if (searchQ.length >= 2) rememberSearch(searchQ); // (something was picked from the results: worth remembering)
    const c = e.target.closest('[data-clip]');
    const ex = c && !hits && c.closest('.cs-explore');
    if (ex && explore) {
      const root = body.closest('.clips');
      startClipsAt(c.dataset.clip, { title: t('Trending'), clips: explore.trending, back: () => { tab = 'search'; drawBody(root); } });
      return drawBody(root);
    }
    if (c && hits) {
      // the clips found play as a list you scroll through; back comes here again, at the same place
      searchScroll = body.scrollTop;
      const root = body.closest('.clips');
      startClipsAt(c.dataset.clip, { title: t('Results for “{q}”', { q: searchQ }), clips: hits.clips, back: () => { tab = 'search'; drawBody(root); } });
      return drawBody(root);
    }
    const u = e.target.closest('[data-user]');
    if (u) return openClipsProfile(u.dataset.user);
  };
  // coming back from a clip: the same results at once, scrolled where they were
  if (searchHits && searchHits.q === searchQ) { show(searchHits, searchQ); setTimeout(() => { body.scrollTop = searchScroll; }, 0); }
  else { run(); setTimeout(() => input.focus(), 50); }
}
// Explore when nothing is typed: what's popular lately, and UnTiddlers to follow
let explore = null; // { trending, creators, at }: kept for a few minutes
async function drawExplore(box) {
  if (!explore || Date.now() - explore.at > 5 * 60e3) {
    box.innerHTML = `<div class="clips-note">${t('Loading…')}</div>`;
    const r = await req('clips:explore');
    if (r.error) { box.innerHTML = `<div class="clips-note">${esc(t(r.error))}</div>`; return; }
    explore = { ...r, at: Date.now() };
  }
  if (!box.isConnected) return;
  box.innerHTML = (explore.tags?.length ? `<h4 class="cs-h">${icon('sparkle', 14)} ${t('Trending hashtags')}</h4><div class="cs-recent cs-tags">${explore.tags.map((x) => `<button type="button" class="cs-chip" data-recent="#${esc(x.tag)}">#${esc(x.tag)} <small>${x.count}</small></button>`).join('')}</div>` : '') + ((explore.creators.length ? `<h4 class="cs-h">${t('UnTiddlers to follow')}</h4><div class="cs-creators">${explore.creators.map((u) => `<div class="cs-creator" data-user="${u.id}">${avatar(u, 64, { frame: false })}<b data-nt>${nameHTML(u)}</b><small>${t('{n} followers', { n: u.followers || 0 })}</small>${followBtnHTML(u)}</div>`).join('')}</div>` : '')
    + (explore.trending.length ? `<h4 class="cs-h">${icon('sparkle', 14)} ${t('Trending')}</h4><div class="pf-clips cs-clips">${explore.trending.map((c) => `<button type="button" data-clip="${c.id}"><img src="${esc(c.thumb)}" alt="" loading="lazy"><span>${icon('heart', 12)} ${c.likes}</span>${c.caption ? `<em data-nt>${emo(esc(c.caption))}</em>` : ''}</button>`).join('')}</div>` : ''));
}

/** a Follow / Following button (also used on profiles) */
export const followBtnHTML = (u) => (u.id === S.me.id || (u.canFollow === false && !u.iFollow) ? '' : `<button type="button" class="btn btn-sm ${u.iFollow ? 'btn-grey' : 'btn-brand'} follow-btn" data-follow="${u.id}" data-on="${u.iFollow ? 1 : 0}">${t(u.iFollow ? 'Following' : 'Follow')}</button>`);
export async function toggleFollow(btn) {
  const on = btn.dataset.on !== '1';
  btn.disabled = true;
  const x = await req('follow:set', { userId: btn.dataset.follow, on });
  btn.disabled = false;
  if (x.error) return toast(t(x.error), 'error'), x;
  btn.dataset.on = on ? '1' : '0';
  btn.className = `btn btn-sm ${on ? 'btn-grey' : 'btn-brand'} follow-btn`;
  btn.textContent = t(on ? 'Following' : 'Follow');
  return x;
}

// ---------------------------------------------------------------- a clips profile
// Like a TikTok profile: picture, name, following / followers / likes, Follow and Message (or Edit and Studio for
// your own), the bio, then a grid of their clips and their reposts. A clip plays with the rest of that grid.
async function drawProfile(body, uid) {
  const root = body.closest('.clips');
  const back = () => { tab = profileFrom || 'feed'; profileFrom = null; drawBody(root); };
  const unlayer = profileFrom ? registerLayer({ close: back }) : () => {}; // (Escape and the phone's back button)
  stop = () => unlayer();
  body.innerHTML = `<div class="cp-page"><div class="clips-note">${t('Loading…')}</div></div>`;
  const [r, f] = await Promise.all([req('clips:of', { userId: uid }), req('follow:info', { userId: uid })]);
  if (tab !== 'profile' || profileOf !== uid || !body.isConnected) return;
  const u = { ...user(uid), ...(f.error ? {} : f), id: uid };
  const me = uid === S.me.id;
  const clips = r.clips || [], reposts = r.reposts || [];
  const likes = clips.reduce((a, c) => a + (c.likes || 0), 0);
  const n = (x) => new Intl.NumberFormat(LOCALE, { notation: x >= 10000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(x || 0);
  let which = 'clips';
  const grid = () => {
    const list = which === 'clips' ? clips : reposts;
    if (r.private) return `<div class="cp-empty">${icon('lock', 32)}<p>${t('Their clips are private.')}</p></div>`;
    if (!list.length) return `<div class="cp-empty">${icon(which === 'clips' ? 'clips' : 'repost', 32)}<p>${t(which === 'clips' ? (me ? "You haven't posted a clip yet." : 'No clips yet') : 'No reposts yet')}</p>${me && which === 'clips' ? `<button type="button" class="btn btn-brand btn-sm" data-act="upload">${icon('plus', 16)} ${t('Post a Clip')}</button>` : ''}</div>`;
    return `<div class="pf-clips cp-grid">${list.map((c) => `<button type="button" data-clip="${c.id}"><img src="${esc(c.thumb)}" alt="" loading="lazy">${which === 'reposts' ? `<em class="cp-by" data-nt>${esc(uname(c.user))}</em>` : ''}<span>${icon(me && which === 'clips' ? 'eye' : 'heart', 12)} ${n(me && which === 'clips' ? c.views : c.likes)}</span></button>`).join('')}</div>`;
  };
  const draw = () => {
    body.innerHTML = `<div class="cp-page">
      ${profileFrom ? `<button type="button" class="cp-back" data-back aria-label="${t('Back')}">${icon('chevronRight', 20, 'flip-x')}</button>` : ''}
      <div class="cp-head">
        ${avatar(u, 112)}
        <div class="cp-who">
          <h2 data-nt>${nameHTML(u)}</h2><div class="cp-user" data-nt>@${esc(u.username)}</div>
          <div class="cp-acts">${me
            ? `<button type="button" class="btn btn-brand btn-sm" data-cp="edit">${icon('edit', 16)} ${t('Edit Profile')}</button><button type="button" class="btn btn-grey btn-sm" data-cp="studio">${icon('dashboard', 16)} ${t('ReTidl Studio')}</button>`
            : `${followBtnHTML(u)}<button type="button" class="btn btn-grey btn-sm" data-cp="message">${icon('chat', 16)} ${t('Message')}</button>`}<button type="button" class="btn btn-grey btn-sm icon-only" data-cp="full" aria-label="${t('Full profile')}" data-tip="${t('Full profile')}">${icon('person', 16)}</button></div>
          <div class="cp-stats"><span><b>${n(u.following)}</b> ${t('following')}</span><span><b>${n(u.followers)}</b> ${t('followers')}</span><span><b>${n(likes)}</b> ${t('likes')}</span></div>
          ${u.about ? `<p class="cp-bio" data-nt>${emo(esc(u.about.slice(0, 300)))}</p>` : ''}
        </div>
      </div>
      <div data-art-sec></div>
      <div class="cp-tabs"><button type="button" class="${which === 'clips' ? 'active' : ''}" data-which="clips">${icon('clips', 18)} ${t('Clips')} <small>${clips.length}</small></button><button type="button" class="${which === 'reposts' ? 'active' : ''}" data-which="reposts">${icon('repost', 18)} ${t('Reposts')} <small>${reposts.length}</small></button></div>
      ${grid()}
    </div>`;
    if (!r.private && !phoneWebUI()) import('./art.js').then((m) => { const sec = $('[data-art-sec]', body); if (sec) m.renderProfileSections(sec, uid); });
  };
  draw();
  body.onclick = async (e) => {
    if (e.target.closest('[data-back]')) return back();
    const w = e.target.closest('[data-which]');
    if (w) { which = w.dataset.which; return draw(); }
    const fb = e.target.closest('[data-follow]');
    if (fb) { const x = await toggleFollow(fb); if (x && !x.error) { follows = null; loadFollows(root); } return; }
    if (e.target.closest('[data-act=upload]')) { pauseFeed(); return openUpload(() => { tab = 'mine'; drawBody(root); }); }
    const cp = e.target.closest('[data-cp]')?.dataset.cp;
    if (cp === 'edit') return (await import('./settings.js')).openSettings('profile');
    if (cp === 'studio') { tab = 'mine'; return drawBody(root); }
    if (cp === 'message') return (await import('./actions.js')).openDM(uid);
    if (cp === 'full') return (await import('./profile.js')).openFullProfile(uid);
    const c = e.target.closest('[data-clip]');
    if (c) {
      startClipsAt(c.dataset.clip, { title: which === 'clips' ? `@${u.username}` : t("{name}'s reposts", { name: uname(u) }), clips: which === 'clips' ? clips : reposts, back: () => { tab = 'profile'; profileOf = uid; drawBody(root); } });
      drawBody(root);
    }
  };
}

// ---------------------------------------------------------------- feed

/** "3 dk", "2 sa", "5 g" ... how long ago, short */
const ago = (ts) => {
  const m = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (m < 1) return t('now');
  if (m < 60) return t('{n}m', { n: m });
  if (m < 1440) return t('{n}h', { n: Math.floor(m / 60) });
  if (m < 43200) return t('{n}d', { n: Math.floor(m / 1440) });
  return new Date(ts).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' });
};

const whyText = (w) => (!w ? '' : w.kind === 'boosted' ? t('Boosted') : w.kind === 'friend' ? t('From a friend') : w.kind === 'following' ? t('You follow them') : w.kind === 'friendReposted' ? `${icon('repost', 14)} ${esc(t('{name} reposted this', { name: uname(w.user) }))}${w.text ? `: <q>${esc(w.text)}</q>` : ''}` : w.kind === 'friendLiked' ? esc(t('{name} liked this', { name: uname(w.user) })) : w.kind === 'new' ? t('New clip') : t('Popular'));

/** a clip's files: WebM first (smaller), MP4 for iPhones and iPads; the device takes the first it can play */
// Apple devices get only the MP4: some say they can play WebM, then fail on it and never try the second file.
/** the GIF of a comment (small: it sits in a narrow column) */
const cmGifHTML = (g) => { const s = Math.min(1, 180 / (g.w || 180), 160 / (g.h || 160)); return `<img class="cm-gif" data-cm-photo="${esc(gifSrc(g.url))}" src="${esc(gifSrc(g.url))}" width="${Math.round((g.w || 180) * s)}" height="${Math.round((g.h || 140) * s)}" alt="GIF" loading="lazy">`; };
// (a gift's colour grows with it, as a Super Thanks does)
const giftColor = (n) => (n >= 50 ? '#ff4d6d' : n >= 10 ? '#ffb020' : n >= 5 ? '#2fd08a' : '#2aa7e8');
const cmStickerHTML = (s) => `<img class="cm-sticker" data-sticker-info="${esc(s.url)}" data-name="${esc(s.name || '')}" src="${esc(s.url)}" alt="${esc(s.name || '')}" loading="lazy">`;
const cmImageHTML = (url) => `<button type="button" class="cm-photo" data-cm-photo="${esc(url)}"><img src="${esc(url)}" alt="" loading="lazy"></button>`;
const APPLE = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) || (/Safari\//.test(navigator.userAgent) && !/Chrome|Chromium|Android|Edg\//.test(navigator.userAgent));
const sourcesHTML = (c) => (APPLE && c.mp4 ? '' : `<source src="${esc(c.video)}" type="video/webm">`) + (c.mp4 ? `<source src="${esc(c.mp4)}" type="video/mp4">` : '');
/** stop a video for good and let go of its download */
const unload = (v) => { v.pause(); v.removeAttribute('src'); v.replaceChildren(); v.load(); };

// Laid out like TikTok on a wide screen: a rounded video in the middle, the uploader and the actions in a
// column to its right, up/down buttons at the edge. On a phone the video fills the screen and the column sits on it.
/** the photos of a photo clip: a strip you swipe sideways (arrows on a PC), with "2/7" in the corner */
const photosHTML = (c) => `<div class="clip-photos">${c.photos.map((p, i) => `<img src="${esc(p)}" alt="" ${i > 1 ? 'loading="lazy"' : ''} draggable="false">`).join('')}</div>
  ${c.photos.length > 1 ? `<button type="button" class="cp-nav prev" data-act="photo-prev" aria-label="${t('Previous')}" hidden>${icon('chevronRight', 26, 'flip-x')}</button><button type="button" class="cp-nav next" data-act="photo-next" aria-label="${t('Next')}">${icon('chevronRight', 26)}</button><span class="cp-count">1/${c.photos.length}</span>` : ''}`;
/** keeps the "2/7", the arrows and anything else in step with where the strip is; onAt(i) hears every photo reached */
function bindPhotos(root, onAt) {
  const strip = $('.clip-photos', root);
  const n = strip.children.length;
  const upd = () => {
    const i = Math.max(0, Math.min(n - 1, Math.round(strip.scrollLeft / (strip.clientWidth || 1))));
    const count = $('.cp-count', root);
    if (count) count.textContent = `${i + 1}/${n}`;
    const prev = $('.cp-nav.prev', root), next = $('.cp-nav.next', root);
    if (prev) prev.hidden = i === 0;
    if (next) next.hidden = i === n - 1;
    onAt?.(i, n);
  };
  strip.addEventListener('scroll', upd, { passive: true });
  upd();
}
const photoStep = (root, dir) => { const strip = $('.clip-photos', root); strip?.scrollBy({ left: dir * strip.clientWidth, behavior: 'smooth' }); };

/** #tags in a caption (already escaped) become buttons to their page (Clips → search "#tag") */
const hashtags = (html) => html.replace(/(^|[^\p{L}\p{N}_&#])#([\p{L}\p{N}_]{1,40})/gu, (_, pre, tag) => `${pre}<button type="button" class="clip-hash" data-hashtag="${tag}">#${tag}</button>`);
/** open a hashtag's page in Clips (search for "#tag") */
export function openHashtag(tag, rootEl = document.querySelector('.clips')) {
  searchQ = '#' + tag;
  searchHits = null;
  tab = 'search';
  if (rootEl) drawBody(rootEl);
}
document.addEventListener('click', (e) => {
  const h = e.target.closest?.('.clips [data-hashtag]');
  if (!h) return;
  e.preventDefault();
  e.stopPropagation();
  openHashtag(h.dataset.hashtag, h.closest('.clips'));
}, true);
function clipHTML(c) {
  return `<div class="clip" data-clip="${c.id}">
    <div class="clip-video">
      ${c.photos ? photosHTML(c) : `<video loop playsinline webkit-playsinline preload="none"></video>
      <div class="clip-pause">${icon('play', 64)}</div>
      <div class="clip-tap">${icon('volumeOff', 18)} ${t('Tap for sound')}</div>
      <div class="clip-fast">2x ${icon('play', 14)}${icon('play', 14)}</div>`}
      <div class="clip-top">
        ${c.photos && !c.music ? '<span></span>' : `<button data-act="mute" aria-label="${t('Sound')}">${icon(prefs.clipsMuted ? 'volumeOff' : 'speaker', 22)}</button>`}
      </div>
      <div class="clip-info">
        ${c.boosted ? `<span class="clip-boosted">${icon('rocket', 11)} ${t('Boosted')}</span>` : ''}
        <button class="clip-user" data-act="user"><b data-nt>${nameHTML(c.user)}</b></button>
        ${c.caption ? `<p data-nt>${hashtags(emo(esc(c.caption)))}</p>` : ''}
        ${c.tagged?.length ? `<p class="clip-tagged">${icon('at', 14)} ${t('with')} ${c.tagged.map((u) => `<a data-user="${esc(u.id)}" data-nt>@${esc(u.username)}</a>`).join(', ')}</p>` : ''}
        ${boostNoteHTML(c)}
        ${c.music ? `<div class="clip-song">${icon('music', 14)}<span data-nt><b>${esc(c.music.name)}</b>${c.music.artist ? ' · ' + esc(c.music.artist) : ''}</span></div>` : ''}
        ${c.why ? `<small class="clip-why" data-tip="${t('Why am I seeing this?')}" data-nt>${whyText(c.why)}</small>` : ''}
      </div>
      <div class="clip-bar"><i></i></div>
    </div>
    <div class="clip-acts">
      <div class="ca-user-wrap"><button class="ca-user" data-act="user" aria-label="${esc(uname(c.user))}">${avatar(c.user, 48)}</button>${c.user.id !== S.me.id && !c.following ? `<button class="ca-follow" data-act="follow" data-follow-user="${c.user.id}" aria-label="${t('Follow')}" data-tip="${t('Follow')}">${icon('plus', 14)}</button>` : ''}</div>
      <div class="ca"><button data-act="like" class="${c.liked ? 'on' : ''}" aria-label="${t('Like')}">${icon('heart', 28)}</button><button class="ca-count" data-act="likers" data-tip="${t('See who liked this')}">${c.likes || 0}</button></div>
      ${c.user.id === S.me.id ? '' : `<div class="ca"><button data-act="dislike" class="${c.disliked ? 'on' : ''}" aria-label="${t('Dislike')}" data-tip="${t("Dislike: you'll see fewer clips like this")}">${icon('thumbDown', 26)}</button><span data-dislikes>${c.dislikes || 0}</span></div>`}
      <div class="ca"><button data-act="comments" aria-label="${t('Comments')}">${icon('comment', 26)}</button><span>${c.comments || 0}</span></div>
      ${c.user.id === S.me.id ? '' : `<div class="ca"><button data-act="repost" class="${c.reposted ? 'on green' : ''}" aria-label="${t('Repost')}" data-tip="${t('Repost: it shows on your profile and to your friends')}">${icon('repost', 28)}</button><span>${c.reposts || 0}</span></div>`}
      <div class="ca"><button data-act="save" class="${c.saved ? 'on gold' : ''}" aria-label="${t('Save')}" data-tip="${t('Save it for later (only you see it)')}">${icon('bookmark', 26)}</button><span>${t(c.saved ? 'Saved' : 'Save')}</span></div>
      <div class="ca"><button data-act="share" aria-label="${t('Share')}">${icon('forward', 28)}</button><span>${t('Share')}</span></div>
      <div class="ca"><button data-act="more" aria-label="${t('More')}">${icon('more', 28)}</button></div>
    </div>
  </div>`;
}

async function drawFeed(body, { following = false } = {}) {
  const src = following ? null : source; // (scrolling through a list: someone's clips, search results)
  const key = following ? 'following' : 'feed';
  body.innerHTML = `<div class="clip-feed" tabindex="0"><div class="clips-note">${t('Loading…')}</div></div>
    <aside class="clip-comments" hidden></aside>
    ${src ? `<button type="button" class="clip-source" data-src-back>${icon('chevronRight', 18, 'flip-x')}<span data-nt>${esc(src.title)}</span></button>` : ''}
    <div class="clip-nav"><button data-nav="-1" aria-label="${t('Previous')}">${icon('chevronDown', 28, 'flip-y')}</button><button data-nav="1" aria-label="${t('Next')}">${icon('chevronDown', 28)}</button></div>`;
  const feed = $('.clip-feed', body);
  if (!following && !src) import('./lives.js').then((m) => body.isConnected && m.feedPeek(body)); // (who is live, in the corner)
  const list = new Map(); // id → clip
  let loading = false, ended = false, current = null, alive = true;
  // Only the clips next to the one on screen have their video (and its picture) loaded; the rest are let go again.
  // Every clip of a long feed loading its video at once was what made the page lag.
  const armed = new Set();
  const clipEls = () => [...feed.children].filter((x) => x.classList.contains('clip'));
  let lastAt = 0; // which clip the feed is scrolled to (kept for coming back, also before one has played)
  feed.addEventListener('scroll', () => { lastAt = Math.round(feed.scrollTop / (feed.clientHeight || 1)); }, { passive: true });
  const arm = (el, soon) => {
    const v = $('video', el), c = list.get(el.dataset.clip);
    if (!v || !c) return;
    if (!armed.has(el)) { armed.add(el); v.poster = c.thumb; v.innerHTML = sourcesHTML(c); v.preload = soon ? 'auto' : 'metadata'; v.load(); }
    else if (soon) v.preload = 'auto';
  };
  const disarm = (el) => { const v = $('video', el); if (!v || !armed.has(el)) return; armed.delete(el); watch.delete(v); unload(v); v.removeAttribute('poster'); v.preload = 'none'; };
  const around = (el) => {
    const els = clipEls(), i = Math.max(0, els.indexOf(el));
    els.forEach((x, j) => { const d = j - i; if (d >= -1 && d <= 2) arm(x, d === 0 || d === 1); else if (d < -3 || d > 5) disarm(x); });
  };
  const watch = new Map(); // video → { max, loops, last }
  // a clip's song (from the editor) plays with it: from the part the uploader picked, again each time the clip starts
  // over, paused with it, muted with it; the video's own sound as loud as the uploader set it
  const song = songPlayer();
  let songFor = null;
  const startSong = (el, fromStart = true) => {
    const c = el && list.get(el.dataset.clip);
    if (!c?.music) { if (songFor) { song.pause(); songFor = null; } return; }
    const v = $('video', el);
    if (songFor !== el) { song.set(c.music, c.duration || (c.photos ? 30 : 15)); songFor = el; fromStart = true; }
    song.mute(v ? v.muted : !!prefs.clipsMuted || feed.classList.contains('needs-tap'));
    song.play(fromStart, el);
  };
  const pauseSong = (el) => { if (!el || songFor === el) song.pause(); };
  pauseFeed = () => { if (!alive) return; $$('video', feed).forEach((v) => v.pause()); song.pause(); current?.classList.add('paused'); };

  /** tell the server how much of a clip was watched, once, when the viewer moves on */
  const report = (el) => {
    const v = $('video', el);
    if (!v) { // photos: the part of them that was looked at (one photo: how long it stayed up)
      const p = watch.get(el);
      if (!p) return;
      watch.delete(el);
      const n = list.get(el.dataset.clip)?.photos?.length || 1;
      return req('clips:view', { id: el.dataset.clip, watched: n > 1 ? p.seen.size / n : Math.min(1, (Date.now() - p.at) / 4000), seconds: (Date.now() - p.at) / 1000, seen: p.seen.size });
    }
    const w = watch.get(v);
    if (!w || !v.duration) return;
    watch.delete(v);
    req('clips:view', { id: el.dataset.clip, watched: w.loops + w.max / v.duration });
  };
  const play = (el) => {
    const v = $('video', el);
    if (!v) { if (!watch.has(el)) watch.set(el, { seen: new Set([0]), at: Date.now() }); startSong(el, songFor !== el); return; }
    v.muted = !!prefs.clipsMuted;
    // the phone or browser wants a tap before sound: start silent and say so; the first tap on the video turns sound on
    v.play().catch(() => { v.muted = true; feed.classList.add('needs-tap'); v.play().catch(() => el.classList.add('paused')); });
    if (!watch.has(v)) watch.set(v, { max: 0, loops: 0, last: 0 });
    el.classList.remove('paused');
  };
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const v = $('video', e.target);
      if (e.isIntersecting && e.intersectionRatio >= 0.6) {
        if (current && current !== e.target) { $('video', current)?.pause(); pauseSong(current); report(current); closeComments(); }
        // coming (back) to a clip starts it from the beginning, not from where it was left
        if (current !== e.target) { const nv = $('video', e.target); if (nv && nv.currentTime > 0.3) { try { nv.currentTime = 0; } catch { /* not loaded yet: it starts at 0 anyway */ } } }
        current = e.target;
        around(current);
        play(current);
        prefetchComments(current.dataset.clip);
        if ([...feed.children].indexOf(current) >= feed.children.length - 3) more();
      } else if (current === e.target && e.intersectionRatio < 0.3) { v?.pause(); pauseSong(current); }
    }
  }, { root: feed, threshold: [0.3, 0.6] });

  const add = (clips) => {
    for (const c of clips) {
      if (list.has(c.id) || !(c.video || c.photos?.length)) continue;
      list.set(c.id, c);
      const el = h(clipHTML(c));
      const v = $('video', el);
      if (v && c.music) {
        v.volume = c.videoVolume ?? 1;
        v.addEventListener('play', () => startSong(el, songFor !== el));
        v.addEventListener('pause', () => pauseSong(el));
        v.addEventListener('volumechange', () => { if (songFor === el) { song.mute(v.muted); if (!v.muted && !v.paused) song.play(false); } });
      }
      if (!v) setTimeout(() => bindPhotos(el, (i, n) => { watch.get(el)?.seen.add(i); $('.clip-bar i', el).style.width = ((i + 1) / n) * 100 + '%'; }));
      else v.ontimeupdate = () => {
        const w = watch.get(v);
        if (c.music && v.currentTime + 0.5 < (v._last || 0) && songFor === el) startSong(el, true); // (the clip started over: so does its song)
        v._last = v.currentTime;
        if (w) {
          if (v.currentTime + 0.5 < w.last) w.loops++; // jumped back to the start: watched it through
          w.last = v.currentTime;
          w.max = Math.max(w.max, v.currentTime);
        }
        $('.clip-bar i', el).style.width = (v.duration ? (v.currentTime / v.duration) * 100 : 0) + '%';
      };
      if (v) bindVideoControls(el, v);
      feed.append(el);
      io.observe(el);
    }
    around(current || clipEls()[0]); // (the new ones next to the clip on screen get ready)
  };
  // Holding the right side of a video plays it at 2x for as long as it is held. The line at the bottom can be
  // clicked or dragged to move through the video.
  let heldFast = false; // the hold just ended: the click that follows it must not pause the video
  function bindVideoControls(el, v) {
    const box = $('.clip-video', el), bar = $('.clip-bar', el);
    let timer = null;
    const slow = () => { clearTimeout(timer); timer = null; if (el.classList.contains('fast')) { v.playbackRate = 1; el.classList.remove('fast'); heldFast = true; setTimeout(() => { heldFast = false; }, 300); } };
    box.addEventListener('pointerdown', (e) => {
      if (e.button || e.target.closest('button, a, .clip-bar, .clip-info')) return;
      const r = box.getBoundingClientRect();
      if (e.clientX < r.left + r.width * 0.6) return; // the right side only
      timer = setTimeout(() => { if (v.paused) return; v.playbackRate = 2; el.classList.add('fast'); }, 280);
    });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) box.addEventListener(ev, slow);
    box.addEventListener('contextmenu', (e) => { if (timer || el.classList.contains('fast')) e.preventDefault(); }); // (a long press on a phone)
    // the progress line
    let drag = false;
    const seek = (e) => {
      if (!v.duration) return;
      const r = bar.getBoundingClientRect();
      const part = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      v.currentTime = part * v.duration;
      const w = watch.get(v);
      if (w) w.last = v.currentTime; // (moving back by hand is not "watched it again")
      $('i', bar).style.width = part * 100 + '%';
    };
    bar.addEventListener('pointerdown', (e) => { if (e.button) return; drag = true; bar.classList.add('drag'); try { bar.setPointerCapture(e.pointerId); } catch { /* fine without */ } seek(e); e.preventDefault(); });
    bar.addEventListener('pointermove', (e) => { if (drag) seek(e); });
    for (const ev of ['pointerup', 'pointercancel']) bar.addEventListener(ev, () => { drag = false; bar.classList.remove('drag'); });
  }
  async function more() {
    if (loading || ended || !alive) return;
    loading = true;
    const r = await req('clips:feed', following ? { following: true, exclude: [...list.keys()].slice(-200) } : { exclude: [...list.keys()].slice(-50) });
    loading = false;
    if (!alive) return;
    $('.clips-note', feed)?.remove();
    if (r.error) return feed.append(h(`<div class="clips-note">${esc(t(r.error))}</div>`));
    if ('queue' in r && staffCan('clips')) S.clipQueue = r.queue;
    add(r.clips);
    if (!r.clips.length) {
      ended = true;
      feed.append(h(`<div class="clips-note end">${icon('clips', 48)}<p>${t(list.size ? "That's everything for now. Come back later for more." : following ? 'Follow people to see their clips here. Find them with the search button, or follow from a clip or a profile.' : 'No clips yet. Be the first to post one!')}</p></div>`));
    }
  }

  /** show the clip at this place in the list at once (no scrolling animation, no snapping on the way) */
  // (the page may not be laid out yet when it opens: then it tries again a moment later)
  const jumpTo = (i, tries = 0) => {
    const el = clipEls()[i];
    if (!el || !alive) return;
    if (i && !el.offsetTop && tries < 40) return void setTimeout(() => jumpTo(i, tries + 1), 50);
    feed.style.scrollSnapType = 'none';
    feed.scrollTop = el.offsetTop;
    feed.style.scrollSnapType = '';
  };
  const was = kept[key];
  if (src) {
    // a list (someone's clips, search results): just those, starting at the one picked; nothing more is loaded
    startAt = null;
    $('.clips-note', feed)?.remove();
    add(src.clips);
    ended = true;
    feed.append(h(`<div class="clips-note end">${icon('clips', 48)}<p>${t("That's all of them.")}</p><button type="button" class="btn btn-grey btn-sm" data-src-back>${icon('chevronRight', 16, 'flip-x')} ${t('Back')}</button></div>`));
    jumpTo(Math.max(0, src.clips.findIndex((c) => c.id === src.startId)));
  } else if (startAt) {
    const r = await req('clips:get', { id: startAt });
    startAt = null;
    if (!alive) return;
    if (r.clip?.video || r.clip?.photos) { $('.clips-note', feed)?.remove(); add([r.clip]); } else toast(t('That clip is not available.'), 'error');
    await more();
  } else if (was && Date.now() - was.at < KEEP_MS && was.clips.length) {
    // coming back: the same clips, at the one you were watching
    $('.clips-note', feed)?.remove();
    add(was.clips);
    ended = was.ended;
    if (ended) feed.append(h(`<div class="clips-note end">${icon('clips', 48)}<p>${t("That's everything for now. Come back later for more.")}</p></div>`));
    jumpTo(was.index);
  } else await more();

  const step = (dir) => {
    const els = [...feed.children];
    const at = Math.round(feed.scrollTop / (feed.clientHeight || 1)); // (by position, so it also works before anything has played)
    els[at + dir]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const setMuted = (m) => {
    prefs.clipsMuted = m;
    savePrefs();
    feed.classList.remove('needs-tap');
    $$('video', feed).forEach((v) => (v.muted = m));
    song.mute(m);
    $$('[data-act=mute]', feed).forEach((b) => (b.innerHTML = icon(m ? 'volumeOff' : 'speaker', 22)));
  };
  const toggle = (el) => {
    const v = $('video', el);
    if (!v) { // a photo post: a tap pauses its song
      if (!list.get(el.dataset.clip)?.music) return;
      if (el.classList.toggle('paused')) pauseSong(el); else startSong(el, false);
      return;
    }
    if (feed.classList.contains('needs-tap')) { // this tap is the permission the browser was waiting for
      feed.classList.remove('needs-tap');
      v.muted = !!prefs.clipsMuted;
      if (v.paused) play(el);
      return;
    }
    if (v.paused) play(el); else { v.pause(); el.classList.add('paused'); }
  };
  $('.clip-nav', body).onclick = (e) => { const b = e.target.closest('[data-nav]'); if (b) step(Number(b.dataset.nav)); };
  // a list goes back to where it came from: its button, Escape, or the phone's back button
  let unlayer = () => {};
  const goBack = () => { const b = src?.back; source = null; if (b) b(); else drawBody(body.closest('.clips')); };
  if (src) {
    $$('[data-src-back]', body).forEach((b) => (b.onclick = goBack));
    unlayer = registerLayer({ close: goBack });
  }
  // double tap on the video: like it (never unlikes), with a heart where you tapped. One tap still pauses / plays,
  // a moment later (so a double tap doesn't pause and play again).
  let tapTimer = null, tapAt = 0, tapEl = null;
  const likeTap = async (el, c, e) => {
    const box = $('.clip-video', el), r = box.getBoundingClientRect();
    const heart = h(`<span class="clip-heart">${icon('heart', 96)}</span>`);
    heart.style.left = e.clientX - r.left + 'px';
    heart.style.top = e.clientY - r.top + 'px';
    heart.style.setProperty('--tilt', `${Math.round(Math.random() * 30 - 15)}deg`);
    box.append(heart);
    setTimeout(() => heart.remove(), 900);
    haptic('light', 10);
    if (c.liked) return;
    const btn = $('[data-act=like]', el);
    const x = await req('clips:like', { id: c.id, on: true });
    if (x.error) return toast(x.error, 'error');
    Object.assign(c, x);
    btn?.classList.add('on');
    if (btn?.nextElementSibling) btn.nextElementSibling.textContent = c.likes || 0;
  };
  feed.onclick = async (e) => {
    const el = e.target.closest('.clip');
    if (!el) return;
    const c = list.get(el.dataset.clip);
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (heldFast || e.target.closest('.clip-bar')) return; // the end of a 2x hold, or the progress line: not a tap on the video
    if (!act) {
      if (!e.target.closest('.clip-video')) return; // (a click beside the video does nothing)
      if (tapEl === el && Date.now() - tapAt < 300) { clearTimeout(tapTimer); tapAt = 0; return likeTap(el, c, e); }
      tapAt = Date.now(); tapEl = el;
      clearTimeout(tapTimer);
      tapTimer = setTimeout(() => toggle(el), 260);
      return;
    }
    if (act === 'user') return openClipsProfile(c.user.id);
    if (act === 'follow') {
      const x = await req('follow:set', { userId: c.user.id, on: true });
      if (x.error) return toast(t(x.error), 'error');
      for (const k of list.values()) if (k.user.id === c.user.id) k.following = true;
      $$(`[data-follow-user="${CSS.escape(c.user.id)}"]`, feed).forEach((b) => { b.classList.add('done'); b.innerHTML = icon('check', 14); setTimeout(() => b.remove(), 900); });
      return toast(t('You follow {name} now.', { name: uname(c.user) }));
    }
    if (act === 'photo-prev' || act === 'photo-next') return photoStep(el, act === 'photo-next' ? 1 : -1);
    if (act === 'like') {
      const btn = e.target.closest('[data-act]');
      haptic('light');
      const r = await req('clips:like', { id: c.id, on: !c.liked });
      if (r.error) return toast(r.error, 'error');
      Object.assign(c, r);
      btn.classList.toggle('on', c.liked);
      btn.nextElementSibling.textContent = c.likes || 0;
      el.querySelector('[data-act=dislike]')?.classList.toggle('on', !!c.disliked);
      const dn = el.querySelector('[data-dislikes]');
      if (dn) dn.textContent = c.dislikes || 0;
    }
    if (act === 'dislike') {
      const btn = e.target.closest('[data-act]');
      haptic('light');
      const r = await req('clips:dislike', { id: c.id, on: !c.disliked });
      if (r.error) return toast(t(r.error), 'error');
      Object.assign(c, r);
      btn.classList.toggle('on', c.disliked);
      btn.nextElementSibling.textContent = c.dislikes || 0;
      const like = el.querySelector('[data-act=like]');
      if (like) { like.classList.toggle('on', c.liked); like.nextElementSibling.textContent = c.likes || 0; }
      if (c.disliked) toast(t("Okay, you'll see fewer clips like this."));
    }
    if (act === 'share') shareClip(c);
    if (act === 'save') {
      const btn = e.target.closest('[data-act]');
      haptic('light');
      const r = await req('clips:save', { id: c.id, on: !c.saved });
      if (r.error) return toast(t(r.error), 'error');
      c.saved = r.saved;
      btn.classList.toggle('on', c.saved);
      btn.classList.toggle('gold', c.saved);
      btn.nextElementSibling.textContent = t(c.saved ? 'Saved' : 'Save');
      toast(t(c.saved ? 'Saved. Find it in Clips → Saved.' : 'Removed from Saved.'));
    }
    if (act === 'repost') {
      const btn = e.target.closest('[data-act]');
      repostClip(c, () => {
        btn.classList.toggle('on', c.reposted);
        btn.classList.toggle('green', c.reposted);
        btn.nextElementSibling.textContent = c.reposts || 0;
      });
    }
    if (act === 'likers') showLikers(c);
    if (act === 'boost') openBoost(c, (x) => { Object.assign(c, x); el.querySelector('.clip-boost-note')?.replaceWith(h(boostNoteHTML(c) || '<span></span>')); });
    if (act === 'lives') { pauseFeed(); tab = 'lives'; source = null; return drawBody(body.closest('.clips')); }
    if (act === 'comments') (panel.hidden || panel.dataset.clip !== c.id ? openComments(c, el) : closeComments());
    if (act === 'mute') setMuted(!prefs.clipsMuted);
    if (act === 'more') {
      const r = e.target.closest('[data-act]').getBoundingClientRect();
      const own = c.user.id === S.me.id;
      const gone = () => { report(el); io.unobserve(el); list.delete(c.id); step(1); setTimeout(() => el.remove(), 400); };
      menu(r.left - 190, r.top, [
        c.download && { label: t('Download'), icon: 'download', action: () => downloadClip(c) },
        !c.photos && { label: t('Turn into sticker'), icon: 'sticker', action: () => clipToSticker(c) },
        own && c.canBoost && canBoostHere() && { label: t('Boost'), icon: 'rocket', action: () => openBoost(c) },
        own && !c.photos && !c.downloadsLocked && { label: t(c.downloads ? 'Turn off downloads' : 'Turn on downloads'), icon: c.downloads ? 'block' : 'download', action: async () => {
          const x = await req('clips:downloads', { id: c.id, on: !c.downloads });
          if (x.error) return toast(t(x.error), 'error');
          Object.assign(c, { download: x.clip.download, downloads: x.clip.downloads });
          toast(t(c.downloads ? 'People can download this clip.' : 'Nobody can download this clip now.'));
        } },
        !own && { label: t('Not interested'), icon: 'block', action: () => { req('clips:skip', { id: c.id }); toast(t("Okay, you'll see less like this.")); gone(); } },
        !own && { label: t('Report Clip'), icon: 'flag', danger: true, action: () => reportClip(c, gone) },
        !own && staffCan('clips') && { label: t('Remove Clip (staff)'), icon: 'block', danger: true, action: () => removeClipStaff(c, gone) },
        (own || staffCan('clips')) && { label: t('Delete Clip'), icon: 'trash', danger: true, action: async () => { if (await deleteClip(c)) gone(); } },
      ].filter(Boolean));
    }
  };
  // ---- comments: a panel beside the video (a sheet from the bottom on a phone)
  const panel = $('.clip-comments', body);
  const closeComments = () => { if (panel.hidden) return; panel.hidden = true; panel.innerHTML = ''; body.classList.remove('with-comments'); };
  // (the clip's maker liked this comment: their picture with a little heart)
  let cmClip = null; // (the clip whose comments are open: openComments)
  const creatorLikeHTML = (fresh = false) => `<span class="cm-creator-like ${fresh ? 'fresh' : ''}" data-tip="${esc(t('Liked by the UnTiddler'))}">${cmClip?.user ? avatar(cmClip.user, 18, { frame: false }) : ''}<i>${icon('heart', 10)}</i><em>${esc(t('Liked by the UnTiddler'))}</em></span>`;
  const commentHTML = (m, reply = false) => `<div class="cm ${reply ? 'cm-reply' : ''} ${m.tip ? 'cm-gifted' : ''}" data-cm="${m.id}" ${m.tip ? `style="--gift:${giftColor(m.tip / 10)}"` : ''}>${avatar(m.user, reply ? 26 : 32)}
    <div class="cm-body">
      <div class="cm-head"><b data-nt>${nameHTML(m.user)}</b>${m.uploader ? `<span class="cm-tag">UnTiddler</span>` : ''}${m.tip ? `<span class="cm-tag cm-tip">${m.tip / 10}${icon('wave', 13)}</span>` : ''}${m.hidden ? `<span class="cm-tag red">${t('Hidden after reports')}</span>` : ''}${m.filtered ? `<span class="cm-tag red" data-tip="${esc(t('Only you and its writer see it: it has a word from the comment filter.'))}">${t('Filtered')}</span>` : ''}<small>${ago(m.at)}</small>${m.pinned ? `<span class="cm-pinned">${icon('pin', 12)} ${t('Pinned')}</span>` : ''}</div>
      ${m.text ? `<p data-nt>${emo(esc(m.text))}</p>` : ''}${m.gif ? cmGifHTML(m.gif) : ''}${m.image ? cmImageHTML(m.image) : ''}${m.sticker ? cmStickerHTML(m.sticker) : ''}
      <div class="cm-acts">${m.creatorLiked ? creatorLikeHTML() : ''}${m.canAllow ? `<button type="button" data-cm-allow>${t('Allow')}</button>` : ''}<button type="button" data-cm-reply>${t('Reply')}</button>${m.canPin ? `<button type="button" data-cm-pin>${t(m.pinned ? 'Unpin' : 'Pin')}</button>` : ''}${m.own ? '' : `<button type="button" data-cm-report ${m.reported ? 'disabled' : ''}>${t(m.reported ? 'Reported' : 'Report this')}</button>`}${m.mine ? `<button type="button" data-cm-del>${t('Delete')}</button>` : ''}</div>
    </div>
    <button type="button" class="cm-like ${m.liked ? 'on' : ''}" data-cm-like aria-label="${t('Like')}">${icon('heart', 16)}<span>${m.likes || ''}</span></button>
  </div>`;
  const threadHTML = (m) => `<div class="cm-thread" data-thread="${m.id}">${commentHTML(m)}<div class="cm-replies">${(m.replies || []).map((x) => commentHTML(x, true)).join('')}</div></div>`;
  // comments fetched ahead for the clip on screen (a minute at most), so opening them doesn't wait
  const commentCache = new Map(); // clip id -> { r, at }
  let prefetchTimer = null;
  function prefetchComments(id) {
    clearTimeout(prefetchTimer);
    if (!id || commentCache.has(id)) return;
    prefetchTimer = setTimeout(async () => {
      const r = await req('clips:comments', { id });
      if (r.error) return;
      commentCache.set(id, { r, at: Date.now() });
      if (commentCache.size > 20) commentCache.delete(commentCache.keys().next().value);
    }, 1200);
  }
  async function openComments(c, el) {
    cmClip = c;
    panel.dataset.clip = c.id;
    panel.hidden = false;
    body.classList.add('with-comments');
    panel.innerHTML = `<div class="cm-top"><b>${t('Comments')} <span data-cm-count>${c.comments || 0}</span></b>${window.accordMobile?.platform === 'ios' || S.me?.noWave ? '' : `<button type="button" class="cm-gift" data-cm-tip>${icon('wave', 16)} ${t('Send a gift')}</button>`}<button type="button" data-cm-close aria-label="${t('Close')}">${icon('close', 20)}</button></div>
      <div class="cm-list"><div class="cm-empty">${t('Loading…')}</div></div>
      <div class="cm-replying" hidden><span></span><button type="button" data-cm-noreply aria-label="${t('Cancel')}">${icon('close', 16)}</button></div>
      <form class="cm-form" data-custom-emoji><input class="input" name="text" maxlength="300" autocomplete="off" placeholder="${esc(t('Add a comment…'))}"><button type="button" class="cm-gif-btn" data-cm-image data-tip="${t('Send a photo')}">${icon('image', 18)}</button><button type="button" class="cm-gif-btn" data-cm-sticker data-keep-popout data-tip="${t('Send a sticker')}">${icon('sticker', 18)}</button><button type="button" class="cm-gif-btn" data-cm-gif data-keep-popout data-tip="${t('Send a GIF')}">GIF</button><button class="btn btn-brand btn-sm" aria-label="${t('Send')}">${icon('send', 18)}</button></form>`;
    const listEl = $('.cm-list', panel);
    // (Phone web on a phone, the old look of the phone app: clip comments aren't there any more, as it's ending on
    // 1 January 2027. Not on a tablet: tablets have no new look of their own yet, so their comments keep working)
    // (also a phone's browser, and app versions that don't say they're Phone web: any phone showing the website)
    const tablet = Math.min(screen.width, screen.height) >= 600;
    const phone = !tablet && (!!window.accordMobile || matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPod/i.test(navigator.userAgent));
    if (phone && !['page', 'native'].includes(window.accordMobile?.shell)) {
      $('.cm-form', panel).hidden = true;
      listEl.innerHTML = `<div class="cm-empty cm-gone">${icon('warning', 30)}<b>${t('Could not reach comments')}</b><code>Error: 410 outdated API version</code><button type="button" class="btn btn-brand btn-sm" data-pw-learn>${t('Learn more')}</button></div>`;
      $('[data-pw-learn]', listEl).onclick = phoneWebHelp;
      return;
    }
    const bar = $('.cm-replying', panel);
    const input = $('.cm-form input', panel);
    const all = new Map(); // every comment and answer on screen, by id
    let replying = null;   // the comment being answered
    const setCount = (n) => { c.comments = n; $('[data-cm-count]', panel).textContent = n; const s = $('[data-act=comments]', el)?.nextElementSibling; if (s) s.textContent = n; };
    const empty = () => { if (!$('.cm', listEl)) listEl.innerHTML = `<div class="cm-empty">${t('No comments yet. Say something nice!')}</div>`; };
    const setReply = (m) => {
      replying = m;
      bar.hidden = !m;
      if (m) $('span', bar).textContent = t('Replying to {name}', { name: uname(m.user) });
      input.placeholder = t(m ? 'Write a reply…' : 'Add a comment…');
      if (m) input.focus();
    };
    // (fetched while the clip was playing, under a minute ago: shown at once)
    const early = commentCache.get(c.id);
    const r = early && Date.now() - early.at < 60e3 ? early.r : await req('clips:comments', { id: c.id });
    if (early) commentCache.delete(c.id);
    if (panel.dataset.clip !== c.id || panel.hidden) return;
    if (r.error) listEl.innerHTML = `<div class="cm-empty">${esc(t(r.error))}</div>`;
    else {
      for (const m of r.comments) { all.set(m.id, m); for (const x of m.replies) all.set(x.id, x); }
      listEl.innerHTML = r.comments.map(threadHTML).join('');
      setCount(r.count);
      empty();
    }
    panel.onclick = async (e) => {
      if (e.target.closest('[data-cm-close]')) return closeComments();
      const ph = e.target.closest('[data-cm-photo]');
      if (ph) return (await import('./chat.js')).showImage(ph.dataset.cmPhoto);
      if (e.target.closest('[data-cm-noreply]')) return setReply(null);
      const row = e.target.closest('.cm');
      const m = row && all.get(row.dataset.cm);
      if (!m) return;
      if (e.target.closest('.cm > .avatar, .cm-head b')) return openClipsProfile(m.user.id);
      if (e.target.closest('[data-cm-reply]')) return setReply(m);
      if (e.target.closest('[data-cm-pin]')) {
        const x = await req('clips:comment:pin', { id: c.id, commentId: m.id, on: !m.pinned });
        if (x.error) return toast(x.error, 'error');
        return openComments(c, el); // (draw again: the pinned one moves to the top)
      }
      if (e.target.closest('[data-cm-allow]')) {
        const x = await req('clips:comment:allow', { id: c.id, commentId: m.id });
        if (x.error) return toast(t(x.error), 'error');
        toast(t('Everyone can see it now.'));
        return openComments(c, el);
      }
      const like = e.target.closest('[data-cm-like]');
      if (like) {
        const x = await req('clips:comment:like', { id: c.id, commentId: m.id, on: !m.liked });
        if (x.error) return toast(x.error, 'error');
        Object.assign(m, x);
        like.classList.toggle('on', m.liked);
        $('span', like).textContent = m.likes || '';
        const acts = like.closest('.cm')?.querySelector('.cm-acts');
        acts?.querySelector('.cm-creator-like')?.remove();
        if (m.creatorLiked) acts?.insertAdjacentHTML('afterbegin', creatorLikeHTML(true));
        return;
      }
      const rep = e.target.closest('[data-cm-report]');
      if (rep) return reportComment(c, m, () => { m.reported = true; rep.disabled = true; rep.textContent = t('Reported'); });
      if (e.target.closest('[data-cm-del]')) {
        const x = await req('clips:comment:delete', { id: c.id, commentId: m.id });
        if (x.error) return toast(x.error, 'error');
        if (replying && (replying.id === m.id || replying.replyTo === m.id)) setReply(null);
        (m.replyTo ? row : row.closest('.cm-thread')).remove(); // (a comment takes its answers with it)
        setCount(x.count);
        empty();
      }
    };
    // a GIF goes out as soon as it is picked, with whatever is written in the box
    $('[data-cm-sticker]', panel).onclick = (e) => { const b = e.currentTarget; import('./stickers.js').then((m) => m.stickerPicker(b, (s) => post(null, null, s))); };
    $('[data-cm-gif]', panel).onclick = (e) => gifPicker(e.currentTarget, (g) => post({ url: g.url, w: g.w, h: g.h }));
    // a photo too: it is shrunk first (which also drops what the phone wrote into it), then sent with the words in the box
    $('[data-cm-image]', panel).onclick = async () => {
      const [file] = await pickFile('image/*', false, {});
      if (!file) return;
      const img = await readImage(file, 1280, { keepGifUnder: 0 }).catch(() => null);
      if (!img) return toast(t('That file is not a picture we can read.'), 'error');
      post(null, img.url);
    };
    // a gift with a comment, as YouTube's Super Thanks: it stays at the top
    const tipBtn = $('[data-cm-tip]', panel);
    if (tipBtn) tipBtn.onclick = () => import('./dalga.js').then((m) => m.tipModal(c.id, c.user, (x) => {
      $('.cm-empty', listEl)?.remove();
      all.set(x.comment.id, x.comment);
      listEl.insertAdjacentHTML('afterbegin', threadHTML({ ...x.comment, replies: [] }));
      listEl.scrollTop = 0;
      setCount(x.count);
    }));
    $('.cm-form', panel).onsubmit = (e) => { e.preventDefault(); post(); };
    const post = async (gif = null, image = null, sticker = null) => {
      const text = input.value.trim();
      if (!text && !gif && !image && !sticker) return;
      input.disabled = true;
      const x = await req('clips:comment', { id: c.id, text, gif, image, sticker, replyTo: replying?.id });
      input.disabled = false;
      if (x.error) return toast(x.error, 'error');
      input.value = '';
      $('.cm-empty', listEl)?.remove();
      all.set(x.comment.id, x.comment);
      const thread = x.comment.replyTo && $(`.cm-thread[data-thread="${x.comment.replyTo}"]`, listEl);
      if (thread) {
        $('.cm-replies', thread).insertAdjacentHTML('beforeend', commentHTML(x.comment, true));
        thread.lastElementChild.lastElementChild.scrollIntoView({ block: 'nearest' });
      } else {
        listEl.insertAdjacentHTML('afterbegin', threadHTML({ ...x.comment, replies: [] }));
        listEl.scrollTop = 0;
      }
      setReply(null);
      setCount(x.count);
      if (!gif && !image && !sticker) input.focus(); // (after a GIF the phone keyboard stays down)
    };
  }

  const onKey = (e) => {
    if (e.target.closest?.('input, textarea, [contenteditable]') || document.querySelector('.modal-layer')) return;
    if (e.key === 'ArrowDown' || e.key === 'PageDown') { e.preventDefault(); step(1); }
    if (e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); step(-1); }
    if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && current) photoStep(current, e.key === 'ArrowRight' ? 1 : -1);
    if (e.key === ' ' && current) { e.preventDefault(); toggle(current); }
    if (e.key.toLowerCase() === 'm') setMuted(!prefs.clipsMuted);
  };
  document.addEventListener('keydown', onKey);
  // leaving the tab any other way (another chat, a server): stop the sound
  // (on a phone "back" only slides this page away: it is still there, so the sound has to be stopped by hand)
  let away = false;
  const guard = setInterval(() => {
    if (!feed.isConnected) return stop();
    const gone = document.body.classList.contains('mobile') && !document.body.classList.contains('show-main');
    if (gone && !away) { away = true; $$('video', feed).forEach((x) => x.pause()); song.pause(); }
    if (!gone && away) { away = false; if (current) play(current); }
  }, 300);
  const hidden = () => { if (document.hidden && current) { $('video', current)?.pause(); song.pause(); } };
  document.addEventListener('visibilitychange', hidden);
  stop = () => {
    if (!alive) return;
    alive = false;
    unlayer();
    // remembered for coming back (the feed, not a list), with the clip on screen
    if (!src && list.size) { const els = clipEls(); kept[key] = { clips: [...list.values()].slice(-150), index: Math.max(0, (current ? els.indexOf(current) : lastAt) - Math.max(0, els.length - 150)), ended, at: Date.now() }; }
    clearInterval(guard);
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', hidden);
    io.disconnect();
    if (current) report(current);
    song.stop();
    $$('video', feed).forEach(unload);
  };
}

function reportClip(c, done) {
  modal({
    title: 'Report Clip',
    desc: esc(t('Tell us what is wrong with it. The uploader is not told who reported them.')),
    submit: 'Report',
    danger: true,
    body: REPORT_REASONS.map(([id, label], i) => `<label class="radio-row"><input type="radio" name="reason" value="${id}" ${i ? '' : 'checked'}><span>${t(label)}</span></label>`).join(''),
    onSubmit: async (f) => {
      const r = await req('clips:report', { id: c.id, reason: f.reason.value });
      if (r.error) return r;
      toast(t('Thanks. Our moderators will look at it.'));
      done?.();
    },
  });
}

function reportComment(c, m, done) {
  modal({
    title: 'Report Comment',
    desc: esc(t('Tell us what is wrong with this comment. Its author is not told who reported them.')),
    submit: 'Report',
    danger: true,
    body: `<div class="cm-quote" data-nt><b>${esc(uname(m.user))}</b> ${emo(esc(m.text))}</div>` + REPORT_REASONS.filter(([id]) => id !== 'nudity').map(([id, label], i) => `<label class="radio-row"><input type="radio" name="reason" value="${id}" ${i ? '' : 'checked'}><span>${t(label)}</span></label>`).join(''),
    onSubmit: async (f) => {
      const r = await req('clips:comment:report', { id: c.id, commentId: m.id, reason: f.reason.value });
      if (r.error) return r;
      toast(t('Thanks. Our moderators will look at it.'));
      done?.();
    },
  });
}

/** the people who liked a clip; a click on one opens their profile */
async function showLikers(c) {
  const r = await req('clips:likers', { id: c.id });
  if (r.error) return toast(r.error, 'error');
  const m = modal({
    title: t('Likes') + ` — ${r.total}`,
    cls: 'invite-modal',
    footer: false,
    body: r.users.length
      ? `<div class="invite-list share-list">${r.users.map((u) => `<button type="button" class="invite-row liker-row" data-user="${u.id}">${avatar(u, 32)}<span data-nt>${esc(uname(u))}${tickHTML(u)}</span><small data-nt>${esc(u.username)}</small></button>`).join('')}</div>`
      : `<div class="cm-empty">${t('Nobody has liked this yet.')}</div>`,
  });
  m.el.onclick = async (e) => {
    const row = e.target.closest('[data-user]');
    if (!row) return;
    m.close();
    openClipsProfile(row.dataset.user);
  };
}

/**
 * Repost a clip, with a line of your own if you like. It then shows on your profile and to your friends.
 * On a clip you already reposted the same box lets you change the words or take the repost back.
 */
function repostClip(c, done) {
  const send = async (on, text) => {
    const r = await req('clips:repost', { id: c.id, on, text });
    if (r.error) return r;
    Object.assign(c, r, { myRepostText: r.repostText });
    toast(t(on ? 'Reposted. It is on your profile now.' : 'Repost removed.'));
    done?.();
  };
  const m = modal({
    title: c.reposted ? 'Your Repost' : 'Repost',
    desc: esc(t('It shows on your profile, and your friends see that you reposted it.')),
    submit: c.reposted ? 'Save' : 'Repost',
    body: `<div class="rp-clip"><img src="${esc(c.thumb)}" alt=""><div><b data-nt>${esc(uname(c.user))}</b><p data-nt>${esc(c.caption || '')}</p></div></div>
      <label class="field-label">${t('Add your words (optional)')}</label>
      <input class="input" name="text" maxlength="150" autocomplete="off" data-custom-emoji value="${esc(plainEmoji(c.myRepostText || ''))}" placeholder="${esc(t('What do you think of it?'))}">
      ${c.reposted ? `<button type="button" class="btn-link danger" data-unrepost style="margin-top:14px">${t('Remove repost')}</button>` : ''}`,
    onOpen: (f, api) => {
      const un = $('[data-unrepost]', f);
      if (un) un.onclick = async () => { const r = await send(false); if (r?.error) return toast(r.error, 'error'); api.close(); };
    },
    onSubmit: (f) => send(true, f.text.value),
  });
  return m;
}

const clipUrl = (id) => `${location.origin}/clip/${id}`;

/** Share a clip: pick group chats and friends to send it to (as a message with its link), or copy the link. */
function shareClip(c) {
  return sharePicker({ url: clipUrl(c.id), title: 'Share Clip', clipId: c.id, clip: c });
}
/** Send a link (a clip, a story) to group chats and friends, or copy it. For a clip there is also "add to your story". */
export async function sharePicker({ url, title, clipId = null, clip = null }) {
  const { dmIcon } = await import('./app.js');
  const groups = sortedDMs().filter((ch) => ch.type === 'group');
  const friends = friendsList().filter(Boolean).sort((a, b) => uname(a).localeCompare(uname(b)));
  const row = (attr, pic, name, sub) => `<div class="invite-row" data-name="${esc(name.toLowerCase())} ${esc(sub.toLowerCase())}">${pic}<span data-nt>${esc(name)}</span><small data-nt>${esc(sub)}</small><button type="button" class="btn btn-green-outline btn-sm" ${attr}>${t('Send')}</button></div>`;
  const m = modal({
    title,
    cls: 'invite-modal',
    footer: false,
    body: `${clipId ? `<button type="button" class="share-story" data-to-story>${icon('plus', 20)}<span><b>${t('Add to your story')}</b><small>${t('Your friends see this clip in your story for 24 hours.')}</small></span></button>` : ''}
      ${clip && clip.user?.id !== S.me.id ? `<button type="button" class="share-story share-repost ${clip.reposted ? 'on' : ''}" data-repost>${icon('repost', 20)}<span><b>${t(clip.reposted ? 'Reposted' : 'Repost')}</b><small>${t('It shows on your profile, and your friends see that you reposted it.')}</small></span></button>` : ''}
      ${groups.length || friends.length ? `<input class="input search" placeholder="${esc(t('Search friends and groups'))}" data-q>
      <div class="invite-list share-list">
        ${groups.map((ch) => row(`data-to-channel="${ch.id}"`, dmIcon(ch, 32), channelTitle(ch), t('{n} Members', { n: ch.recipients.length }))).join('')}
        ${friends.map((u) => row(`data-to-user="${u.id}"`, avatar(u, 32), uname(u), u.username)).join('')}
      </div>` : `<div class="field-hint" style="margin-bottom:12px">${t('Add friends to send clips to them.')}</div>`}
      <label class="field-label">${t('Or copy the link')}</label>
      <div class="copy-box"><input class="input" readonly value="${esc(url)}"><button type="button" class="btn btn-brand btn-sm" data-copy>${t('Copy')}</button></div>`,
  });
  m.el.oninput = (e) => {
    if (!e.target.matches('[data-q]')) return;
    const q = e.target.value.toLowerCase();
    $$('.invite-row', m.el).forEach((r) => (r.hidden = !r.dataset.name.includes(q)));
  };
  m.el.onclick = async (e) => {
    const cp = e.target.closest('[data-copy]');
    if (cp) {
      await copy(url);
      cp.textContent = t('Copied');
      cp.classList.add('btn-green');
      setTimeout(() => { cp.textContent = t('Copy'); cp.classList.remove('btn-green'); }, 1500);
    }
    const rp = e.target.closest('[data-repost]');
    if (rp && clip) return repostClip(clip, () => { rp.classList.toggle('on', !!clip.reposted); $('b', rp).textContent = t(clip.reposted ? 'Reposted' : 'Repost'); });
    const ts = e.target.closest('[data-to-story]');
    if (ts && !ts.disabled) {
      ts.disabled = true;
      const r = await req('story:post', { clipId });
      if (r.error) { ts.disabled = false; return toast(r.error, 'error'); }
      $('b', ts).textContent = t('Added to your story');
      (await import('./stories.js')).loadStories();
    }
    const b = e.target.closest('[data-to-channel], [data-to-user]');
    if (!b || b.disabled) return;
    b.disabled = true;
    let channelId = b.dataset.toChannel;
    if (!channelId) {
      const d = await req('dm:open', { userId: b.dataset.toUser });
      if (d.error) { b.disabled = false; return toast(d.error, 'error'); }
      channelId = d.channelId;
    }
    const r = await req('message:send', { channelId, content: url, nonce: String(Math.random()) });
    if (r.error) { b.disabled = false; return toast(r.error, 'error'); }
    b.textContent = t('Sent');
  };
}

/** Clip links in a chat become a small card (picture, who posted it, caption); a click opens the feed on that clip. */
const embedCache = new Map();
export async function fillClipEmbeds(root = document) {
  for (const el of $$('.clip-embed:not(.story-embed):not(.filled)', root)) { // (story cards share the look, stories.js fills those)
    el.classList.add('filled');
    const id = el.dataset.clipId;
    let r = embedCache.get(id);
    if (!r) {
      r = await req('clips:get', { id });
      embedCache.set(id, r);
      setTimeout(() => embedCache.delete(id), 60000);
    }
    const tut = r.clip?.tutorial;
    el.classList.toggle('tut-embed', !!tut);
    el.innerHTML = tut && r.clip.thumb
      ? `<button type="button" class="ce-media" data-act="open-tutorial" data-clip-id="${esc(id)}"><img src="${esc(r.clip.thumb)}" alt="" loading="lazy"><span class="ce-play">${icon('play', 40)}</span></button>
        <div class="ce-text"><b data-nt>${esc(tut.title)}</b><small>${icon('book', 14)} ${t('Tutorial')} · ${icon(tut.platform === 'pc' ? 'computer' : 'smartphone', 13)} ${t(tut.platform === 'pc' ? 'PC' : 'Mobile')}</small></div>`
      : r.clip?.thumb
      ? `<button type="button" class="ce-media" data-act="open-clip" data-clip-id="${esc(id)}"><img src="${esc(r.clip.thumb)}" alt="" loading="lazy"><span class="ce-play">${icon('play', 40)}</span></button>
        <div class="ce-text"><div class="ce-user">${avatar(r.clip.user, 20)}<b data-nt>${nameHTML(r.clip.user)}</b></div>${r.clip.caption ? `<p data-nt>${emo(esc(r.clip.caption))}</p>` : ''}<small>${icon('clips', 14)} ${t('Clip')}</small></div>`
      : `<div class="ce-text"><small>${icon('clips', 14)} ${t('That clip is not available.')}</small></div>`;
  }
}

async function deleteClip(c) {
  if (!(await confirmModal({ title: t('Delete Clip'), body: t('This removes the clip for everyone. It cannot be undone.'), submit: 'Delete', danger: true }))) return false;
  const r = await req('clips:delete', { id: c.id });
  if (r.error) { toast(r.error, 'error'); return false; }
  return true;
}

// ---------------------------------------------------------------- my clips

const when = (ts) => new Date(ts).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' });

function cardHTML(c, { review = false } = {}) {
  const playable = !!(c.video || c.photos);
  return `<div class="clip-card ${c.status}" data-clip="${c.id}">
    <div class="cc-media">${playable ? `<img src="${esc(c.thumb)}" alt="" loading="lazy"><button class="cc-play" data-act="play" aria-label="${t('Play')}">${icon(c.photos ? 'image' : 'play', 36)}</button>${c.photos ? `<span class="cc-count">${icon('image', 12)} ${c.photos.length}</span>` : ''}` : `<div class="cc-wait">${icon(c.status === 'failed' ? 'warning' : 'hourglass', 32)}</div>`}
      <span class="cc-status">${t(STATUS[c.status])}</span></div>
    <div class="cc-text">
      ${review ? `<div class="cc-user">${avatar(c.user, 20)}<span data-nt>${nameHTML(c.user)}</span></div>` : ''}
      <p data-nt>${emo(esc(c.caption)) || `<i>${t('No caption')}</i>`}</p>
      ${c.status === 'rejected' || c.status === 'failed' ? `<small class="cc-reason">${esc(t(c.reason || ''))}</small>` : ''}
      ${c.appeal ? `<small class="cc-appeal">${icon('flag', 12)} ${review ? `${t('Appeal')}: ` : c.status === 'rejected' ? `${t('Appeal rejected')}: ` : `${t('Appealed')}: `}<span data-nt>“${esc(c.appeal.text)}”</span>${review && c.appeal.was ? ` · ${t('Rejected before for')}: ${esc(t(c.appeal.was))}` : ''}</small>` : ''}
      ${c.reports?.length ? `<small class="cc-reason">${t('Reported for')}: ${c.reports.map((r) => t(REPORT_REASONS.find(([id]) => id === r)?.[1] || r)).join(', ')}</small>` : ''}
      <small>${when(c.createdAt)}${c.status === 'approved' ? ` · <span class="cc-stat">${icon('eye', 13)} ${c.views || 0}</span> · <span class="cc-stat">${icon('heart', 12)} ${c.likes}</span>` : ''}</small>
      ${review ? '' : c.boost ? `<small class="cc-boost">${icon('rocket', 12)} ${t('Boosted: {n} of {m} people', { n: c.boost.n, m: c.boost.people })}</small>` : c.canBoost && canBoostHere() ? `<button type="button" class="cc-boost-nudge" data-act="boost">${icon('rocket', 13)} ${t('This clip could have reached way more people. Boost it')}</button>` : ''}
      <div class="cc-acts">${review
        ? (c.censoring ? `<span class="cc-stat">${icon('hourglass', 14)} ${t('Being censored…')}</span>` : `<button class="btn btn-brand btn-sm" data-act="approve">${t('Approve')}</button>${c.photos ? '' : `<button class="btn btn-grey btn-sm" data-act="censor">${icon('eye', 14)} ${t('Censor')}</button>`}<button class="btn btn-grey btn-sm" data-act="reject">${t('Reject')}</button>`)
        : `${c.status === 'approved' ? `<button class="btn btn-grey btn-sm" data-act="link">${icon('forward', 16)} ${t('Share')}</button>` : ''}${c.status === 'rejected' && !c.appeal ? `<button class="btn btn-brand btn-sm" data-act="appeal">${icon('flag', 14)} ${t('Appeal')}</button>` : ''}<button class="btn btn-grey btn-sm" data-act="delete">${icon('trash', 14)} ${t('Delete')}</button>`}</div>
    </div>
  </div>`;
}

/** ⋯ → Download: the server makes the clip with its moving watermark (the logo and the creator's name), then it saves */
let downloading = false;
async function downloadClip(c) {
  if (downloading) return toast(t('A download is already being prepared.'));
  downloading = true;
  toast(t('Preparing the download…'));
  const x = await req('clips:download', { id: c.id });
  downloading = false;
  if (x.error) return toast(t(x.error), 'error');
  const url = new URL(x.url, location.origin).href;
  // (the phone app hands it to the phone's browser, which saves it; everywhere else the link saves it right here)
  if (window.accordMobile) return void window.open(url, '_blank');
  const a = document.createElement('a');
  a.href = url;
  a.download = '';
  document.body.append(a);
  a.click();
  a.remove();
  toast(t('Downloaded.'));
}

/** staff: take a posted clip down. The owner gets a ticket and a pop-up with the reason, and can explain or appeal */
function removeClipStaff(c, done) {
  modal({
    title: t('Remove Clip'), submit: t('Remove'), danger: true,
    body: `<p class="modal-text">${t('The clip is hidden for everyone. Its owner sees the reason and the clip, and can write to staff or appeal.')}</p>
      <label class="field-label">${t('Reason')}</label>
      <select class="input" name="pick">${QUICK_REASONS.map((r) => `<option value="${esc(r)}">${esc(t(r))}</option>`).join('')}<option value="">${t('Write your own reason…')}</option></select>
      <input class="input" name="own" maxlength="200" placeholder="${esc(t('Write your own reason…'))}" style="margin-top:8px">`,
    onSubmit: async (f) => {
      const reason = f.own.value.trim() || f.pick.value;
      if (!reason) return { error: t('Choose a reason.') };
      const x = await req('clips:review', { id: c.id, approve: false, reason });
      if (x.error) return { error: t(x.error) };
      toast(t('Clip removed. Its owner was told why.'));
      done?.();
    },
  });
}

/** İtiraz: ask for another look at a rejected clip (once): it goes back to the review queue with what you write */
function appealClip(c, done) {
  modal({
    title: t('Appeal'), submit: t('Send appeal'),
    body: `<p class="modal-text">${t('Your clip was rejected: {reason}', { reason: esc(t(c.reason || '')) })}</p>
      <p class="modal-text">${t('Tell the moderators why it should be published. They will look at it again; you can appeal a clip only once.')}</p>
      <textarea class="input" name="text" rows="4" maxlength="500" required placeholder="${esc(t('Why should it be published?'))}"></textarea>`,
    onSubmit: async (f) => {
      const x = await req('clips:appeal', { id: c.id, text: f.text.value.trim() });
      if (x.error) return { error: t(x.error) };
      toast(t('Appeal sent. Your clip is waiting for review again.'));
      done?.();
    },
  });
}

/** plays one clip in a pop-up (my clips, the review queue) */
function playClip(c) {
  if (c.photos) { const p = modal({ cls: 'clip-modal', footer: false, body: `<div class="clip-video">${photosHTML(c)}</div>` }); p.el.addEventListener('click', (e) => { const a = e.target.closest('[data-act]')?.dataset.act; if (a) photoStep(p.el, a === 'photo-next' ? 1 : -1); }); return setTimeout(() => bindPhotos(p.el)); }
  const m = modal({ cls: 'clip-modal', footer: false, body: `<video poster="${esc(c.thumb)}" controls autoplay loop playsinline>${sourcesHTML(c)}</video>`, onClose: () => unload($('video', m.el)) });
}

async function drawMine(body) {
  body.innerHTML = `<div class="clips-note">${t('Loading…')}</div>`;
  const r = await req('clips:mine');
  if (tab !== 'mine' || !body.isConnected) return;
  if (r.error) return (body.innerHTML = `<div class="clips-note">${esc(t(r.error))}</div>`);
  const byId = new Map(r.clips.map((c) => [c.id, c]));
  body.innerHTML = `<div class="clips-page">
    <p class="field-hint">${t(r.trusted
      ? 'Your clips go straight to the feed. They are still checked if someone reports them.'
      : 'A new clip is visible only to you until a moderator approves it.')}
      ${t('Up to {s} seconds and {mb} MB, {d} clips a day.', { s: r.limits.seconds, mb: r.limits.mb, d: r.limits.perDay })}</p>
    ${r.clips.length ? `<div class="clip-grid">${r.clips.map((c) => cardHTML(c)).join('')}</div>` : `<div class="clips-note end">${icon('upload', 48)}<p>${t("You haven't posted a clip yet.")}</p></div>`}
    <div class="clips-history">
      <div><b>${t('Watch history')}</b><p class="field-hint">${t('We remember which clips you watched ({n}) so the feed shows you new ones and learns what you skip. Nothing else, and never across other apps.', { n: r.history })}</p></div>
      <button class="btn btn-grey btn-sm" data-act="clear" ${r.history ? '' : 'disabled'}>${t('Clear')}</button>
    </div>
  </div>`;
  body.onclick = async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'clear') { await req('clips:history:clear'); toast(t('Watch history cleared.')); return drawMine(body); }
    const c = byId.get(e.target.closest('[data-clip]')?.dataset.clip);
    if (!c || !act) return;
    // a live clip opens as its post in the feed (likes, comments, share); one not live yet just plays here
    // (a live clip plays with your other live clips; back comes here)
    if (act === 'play') {
      if (c.status !== 'approved') return playClip(c);
      const root = body.closest('.clips');
      startClipsAt(c.id, { title: t('ReTidl Studio'), clips: r.clips.filter((x) => x.status === 'approved' && (x.video || x.photos)), back: () => { tab = 'mine'; drawBody(root); } });
      return drawBody(root);
    }
    if (act === 'link') shareClip(c);
    if (act === 'boost') return openBoost(c, () => drawMine(body));
    if (act === 'appeal') appealClip(c, () => drawMine(body));
    if (act === 'delete' && await deleteClip(c)) drawMine(body);
  };
}

// ---------------------------------------------------------------- tutorials
// Videos that show how to do things in ReTidl, for phones or for PCs. Staff with the "tutorials" permission
// post, rename and delete them; everyone watches. (They are clips underneath: see server/clips.js.)

let tutPlatform = 'all';
let tutStart = null; // a tutorial to play when the page opens (a shared link)
export function startTutorialAt(id) { tutStart = id; }
const tutorialUrl = (id) => `${location.origin}/tutorial/${id}`;
const shareTutorial = (c) => sharePicker({ url: tutorialUrl(c.id), title: 'Share Tutorial' });

/** Home → Tutorials (its own button in the rail, under Clips) */
export function renderTutorialsPage(section) {
  stop();
  section.innerHTML = `<div class="clips"><div class="clips-body"><div class="tut-tour">${icon('sparkle', 28)}<div><b>${esc(t('New here?'))}</b><small>${esc(t('A quick animated tour of the app: servers, friends, messages, safety, your profile and themes.'))}</small></div><button class="btn btn-brand btn-sm" data-act="tour">${esc(t('Take the tour'))}</button></div><div class="tut-page"></div></div></div>`;
  $('[data-act="tour"]', section).onclick = () => import('./onboarding.js').then((m) => m.startTour());
  drawTutorials($('.tut-page', section));
}
const minSec = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const platHTML = (p) => `<span class="tut-plat">${icon(p === 'pc' ? 'computer' : 'smartphone', 13)} ${t(p === 'pc' ? 'PC' : 'Mobile')}</span>`;

function tutHTML(c, canPost) {
  const ready = !!(c.video || c.mp4);
  return `<div class="tut-card" data-clip="${c.id}">
    <button type="button" class="tut-media" ${ready ? 'data-act="play"' : 'disabled'} aria-label="${t('Play')}">${c.thumb ? `<img src="${esc(c.thumb)}" alt="" loading="lazy">` : `<div class="cc-wait">${icon(c.status === 'failed' ? 'warning' : 'hourglass', 32)}</div>`}
      ${ready ? `<span class="tut-play">${icon('play', 34)}</span>` : ''}${c.duration ? `<span class="tut-dur">${minSec(c.duration)}</span>` : ''}</button>
    <div class="tut-text"><b data-nt>${esc(c.tutorial.title)}</b>
      <small>${platHTML(c.tutorial.platform)} · ${when(c.createdAt)}${c.status !== 'approved' ? ` · ${t(STATUS[c.status])}` : ''}</small>
      ${c.status === 'failed' ? `<small class="cc-reason">${esc(t(c.reason || ''))}</small>` : ''}
      <div class="cc-acts">${ready && c.status === 'approved' ? `<button class="btn btn-grey btn-sm" data-act="share">${icon('forward', 14)} ${t('Share')}</button>` : ''}${canPost ? `<button class="btn btn-grey btn-sm" data-act="edit">${icon('edit', 14)} ${t('Edit')}</button><button class="btn btn-grey btn-sm" data-act="delete">${icon('trash', 14)} ${t('Delete')}</button>` : ''}</div>
    </div></div>`;
}

async function drawTutorials(body) {
  body.innerHTML = `<div class="clips-note">${t('Loading…')}</div>`;
  const r = await req('tutorials:list');
  if (!body.isConnected) return;
  if (r.error) return (body.innerHTML = `<div class="clips-note">${esc(t(r.error))}</div>`);
  const byId = new Map(r.tutorials.map((c) => [c.id, c]));
  const list = r.tutorials.filter((c) => tutPlatform === 'all' || c.tutorial.platform === tutPlatform);
  body.innerHTML = `<div class="clips-page">
    <div class="tut-head"><div class="tut-filter">${[['all', 'All'], ['mobile', 'Mobile'], ['pc', 'PC']].map(([k, n]) => `<button type="button" class="tut-chip ${tutPlatform === k ? 'on' : ''}" data-plat="${k}">${k === 'all' ? '' : icon(k === 'pc' ? 'computer' : 'smartphone', 15)}${t(n)}</button>`).join('')}</div>
      <span class="grow"></span>${r.canPost ? `<button class="btn btn-brand btn-sm" data-act="tut-post">${icon('upload', 16)} ${t('Post a Tutorial')}</button>` : ''}</div>
    ${list.length ? `<div class="tut-grid">${list.map((c) => tutHTML(c, r.canPost)).join('')}</div>` : `<div class="clips-note end">${icon('book', 48)}<p>${t('No tutorials yet.')}</p></div>`}
  </div>`;
  if (tutStart) {
    const c = byId.get(tutStart);
    tutStart = null;
    if (c?.video || c?.mp4) playTutorial(c); else toast(t('That tutorial is not available.'), 'error');
  }
  body.onclick = async (e) => {
    const p = e.target.closest('[data-plat]');
    if (p) { tutPlatform = p.dataset.plat; return drawTutorials(body); }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'tut-post') return openTutorial(r, null, () => drawTutorials(body));
    const c = byId.get(e.target.closest('[data-clip]')?.dataset.clip);
    if (!c || !act) return;
    if (act === 'play') return playTutorial(c);
    if (act === 'share') return shareTutorial(c);
    if (act === 'edit') return openTutorial(r, c, () => drawTutorials(body));
    if (act === 'delete' && await deleteClip(c)) drawTutorials(body);
  };
}

/** a tutorial plays big, with its name above it (a PC one is wide) */
function playTutorial(c) {
  const m = modal({ cls: 'clip-modal tut-modal', footer: false, body: `<video poster="${esc(c.thumb || '')}" controls autoplay playsinline>${sourcesHTML(c)}</video>`, onClose: () => unload($('video', m.el)) });
}

/** post a tutorial (name, phone or PC, the video), or rename one / change its platform */
function openTutorial(info, c, done) {
  let file = null;
  const plat = c?.tutorial.platform || (tutPlatform === 'pc' ? 'pc' : 'mobile');
  modal({
    title: c ? 'Edit Tutorial' : 'Post a Tutorial',
    desc: c ? '' : esc(t('A video up to {m} minutes and {mb} MB. It goes straight to the Tutorials tab, for everyone.', { m: info.limits.minutes, mb: info.limits.mb })),
    submit: c ? 'Save' : 'Post',
    body: `<label class="field-label">${t('Name')}</label>
      <input class="input" name="title" maxlength="100" required value="${esc(c?.tutorial.title || '')}" placeholder="${esc(t('For example: How to share your screen'))}">
      <label class="field-label">${t('For')}</label>
      <div class="tut-plats"><label><input type="radio" name="platform" value="mobile" ${plat === 'mobile' ? 'checked' : ''}>${icon('smartphone', 18)} ${t('Mobile')}</label><label><input type="radio" name="platform" value="pc" ${plat === 'pc' ? 'checked' : ''}>${icon('computer', 18)} ${t('PC')}</label></div>
      ${c ? '' : `<input type="file" accept="video/*" hidden data-video>
      <div class="clip-picks"><button type="button" class="clip-pick" data-pick>${icon('upload', 28)}<span>${t('Choose a video')}</span></button></div>
      <div class="clip-progress" hidden><i></i></div>`}`,
    onOpen: (f) => {
      const input = $('[data-video]', f);
      if (!input) return;
      $('[data-pick]', f).onclick = () => input.click();
      input.onchange = () => {
        file = input.files[0] || null;
        if (file) $('[data-pick] span', f).textContent = `${file.name} · ${(file.size / 1048576).toFixed(1)} MB`;
      };
    },
    onSubmit: async (f) => {
      const tutorial = { title: f.title.value.trim(), platform: f.platform.value };
      if (!tutorial.title) return { error: t('Give the tutorial a name.') };
      if (c) {
        const r = await req('tutorials:edit', { id: c.id, ...tutorial });
        if (r.error) return { error: t(r.error) };
        toast(t('Changes saved'));
        return void done?.();
      }
      if (!file) return { error: t('Choose a video first.') };
      if (file.size > info.limits.mb * 1048576) return { error: t('Tutorials can be up to {n} MB.', { n: info.limits.mb }) };
      const seconds = await videoSeconds(file);
      if (seconds > info.limits.minutes * 60 + 1) return { error: t('Tutorials can be up to {n} minutes long.', { n: info.limits.minutes }) };
      const bar = $('.clip-progress', f);
      bar.hidden = false;
      const r = await send(file, '', (p) => { $('i', bar).style.width = Math.round(p * 100) + '%'; }, tutorial);
      bar.hidden = true;
      if (r.error) return { error: t(r.error) };
      toast(t('Uploaded. We are converting it now; this can take a minute.'));
      done?.();
    },
  });
}

// ---------------------------------------------------------------- review queue (ReTidl moderators)

// ---- censoring a clip (Review): instead of rejecting it, mute the sound for a while, or blur / black out a part of
// the picture (or all of it) for a while, then approve it. The server makes the clip again with those parts changed
// (server/clips.js censorClip); the uploader is told it went up with parts censored.
function censorEditor(c, done) {
  // A small video editor for moderators: the clip on the left, the tools on the right, and a timeline underneath
  // with two tracks: Picture (black boxes and blur: drawn on the video) and Sound (mute and beep). Every piece is a
  // bar on its track: drag it to move it, drag its ends to make it longer or shorter, click it to change it.
  // The preview plays the clip with the boxes on it, the sound muted and a real beep, as it will come out.
  const KINDS = { black: ['Black box', 'block', 'pic'], blur: ['Blur', 'eye', 'pic'], mute: ['Mute', 'volumeOff', 'snd'], beep: ['Beep', 'bell', 'snd'] };
  const parts = [];
  let tool = 'black', sel = null, seq = 0, dur = 0;
  const el = h(`<div class="layer cz2-layer"><div class="cz2">
    <div class="cz2-top"><button type="button" class="btn-link" data-z="cancel">${t('Cancel')}</button><b>${t('Censor Clip')}</b><button type="button" class="btn btn-brand btn-sm" data-z="approve">${icon('check', 16)} ${t('Approve censored')}</button></div>
    <div class="cz2-body">
      <div class="cz2-stagewrap"><div class="cz2-stage"><video class="cz2-video" playsinline preload="auto">${APPLE && c.mp4 ? '' : `<source src="${esc(c.video)}" type="video/webm">`}${c.mp4 ? `<source src="${esc(c.mp4)}" type="video/mp4">` : ''}</video><div class="cz2-boxes"></div></div></div>
      <div class="cz2-side">
        <label class="field-label">${t('Tool')}</label>
        <div class="cz2-tools">${Object.entries(KINDS).map(([k, [l, ic]]) => `<button type="button" class="cz2-tool k-${k} ${k === tool ? 'on' : ''}" data-tool="${k}">${icon(ic, 18)}<span>${t(l)}</span></button>`).join('')}</div>
        <p class="cz2-hint field-hint"></p>
        <button type="button" class="btn btn-grey btn-sm cz2-addsnd" data-z="addsnd" hidden>${icon('plus', 14)} ${t('Add at the playhead')}</button>
        <div class="cz2-sel"></div>
      </div>
    </div>
    <div class="cz2-controls"><button type="button" class="cz2-play" data-z="play">${icon('play', 22)}</button><button type="button" class="cz2-step" data-z="back" data-tip="−0.1 s">${icon('chevronRight', 16, 'flip-x')}</button><button type="button" class="cz2-step" data-z="fwd" data-tip="+0.1 s">${icon('chevronRight', 16)}</button><span class="cz2-time">0:00.0 / 0:00.0</span></div>
    <div class="cz2-timeline">
      <div class="cz2-ruler"></div>
      <div class="cz2-track"><span class="cz2-label">${icon('image', 14)} ${t('Picture')}</span><div class="cz2-lane" data-lane="pic"></div></div>
      <div class="cz2-track"><span class="cz2-label">${icon('volume', 14)} ${t('Sound')}</span><div class="cz2-lane" data-lane="snd"></div></div>
      <div class="cz2-playhead"><i></i></div>
    </div>
  </div></div>`);
  $('#layers').append(el);
  const v = $('.cz2-video', el), stage = $('.cz2-stage', el), boxes = $('.cz2-boxes', el);
  const sec = (x) => `${Math.floor(x / 60)}:${(x % 60).toFixed(1).padStart(4, '0')}`;
  const track = (k) => KINDS[k][2];
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  // the beep heard in the preview (a 1 kHz tone, like the one put in the clip)
  let actx = null, gain = null;
  const beepOn = (on) => {
    if (on && !actx) { try { actx = new AudioContext(); const o = actx.createOscillator(); o.frequency.value = 1000; gain = actx.createGain(); gain.gain.value = 0; o.connect(gain).connect(actx.destination); o.start(); } catch { /* no sound here */ } }
    if (gain) gain.gain.setTargetAtTime(on ? 0.12 : 0, actx.currentTime, 0.01);
  };

  const drawLanes = () => {
    for (const lane of el.querySelectorAll('[data-lane]')) {
      lane.innerHTML = parts.filter((p) => track(p.kind) === lane.dataset.lane).map((p) => `<div class="cz2-seg k-${p.kind} ${sel === p ? 'sel' : ''}" data-seg="${p.id}" style="left:${(p.start / dur) * 100}%;width:${Math.max(0.6, ((p.end - p.start) / dur) * 100)}%"><i class="h-l" data-h="l"></i><span>${icon(KINDS[p.kind][1], 12)}</span><i class="h-r" data-h="r"></i></div>`).join('');
    }
    const ruler = $('.cz2-ruler', el);
    const stepS = dur > 40 ? 10 : dur > 15 ? 5 : dur > 6 ? 2 : 1;
    ruler.innerHTML = Array.from({ length: Math.floor(dur / stepS) + 1 }, (_, i) => `<span style="left:${((i * stepS) / dur) * 100}%">${sec(i * stepS).replace(/\.0$/, '')}</span>`).join('');
  };
  const drawSel = () => {
    const box = $('.cz2-sel', el);
    if (!sel) { box.innerHTML = parts.length ? '' : `<div class="field-hint">${t('Nothing censored yet.')}</div>`; return; }
    const pic = track(sel.kind) === 'pic';
    box.innerHTML = `<div class="cz2-selbox"><div class="cz2-selh">${icon(KINDS[sel.kind][1], 16)} <b>${t(KINDS[sel.kind][0])}</b><button type="button" class="btn-link danger" data-z="del">${icon('trash', 14)} ${t('Delete')}</button></div>
      <div class="cz2-times"><label>${t('Starts at')}<input type="number" step="0.1" min="0" max="${dur.toFixed(1)}" data-t="start" value="${sel.start.toFixed(1)}"></label><label>${t('Ends at')}<input type="number" step="0.1" min="0" max="${dur.toFixed(1)}" data-t="end" value="${sel.end.toFixed(1)}"></label></div>
      <div class="cz2-row"><button type="button" class="btn btn-grey btn-sm" data-z="startHere">${t('Start here')}</button><button type="button" class="btn btn-grey btn-sm" data-z="endHere">${t('End here')}</button></div>
      ${pic ? `<div class="cz2-row"><button type="button" class="btn btn-grey btn-sm" data-z="whole">${t('Whole picture')}</button><span class="field-hint">${sel.w >= 0.999 && sel.h >= 0.999 ? t('The whole picture.') : t('An area (draw again to change it).')}</span></div>` : ''}</div>`;
  };
  // the boxes on the video at this moment, as they will be in the clip
  const drawBoxes = () => {
    const tm = v.currentTime;
    boxes.innerHTML = parts.filter((p) => track(p.kind) === 'pic' && ((tm >= p.start && tm <= p.end) || p === sel))
      .map((p) => `<i class="cz2-box k-${p.kind} ${p === sel ? 'sel' : ''} ${tm >= p.start && tm <= p.end ? 'live' : 'off'}" style="left:${p.x * 100}%;top:${p.y * 100}%;width:${p.w * 100}%;height:${p.h * 100}%"></i>`).join('') + (drawing ? `<i class="cz2-box k-${tool} drawing" style="left:${drawing.a.x * 100}%;top:${drawing.a.y * 100}%;width:${drawing.a.w * 100}%;height:${drawing.a.h * 100}%"></i>` : '');
  };
  const drawAll = () => { drawLanes(); drawSel(); drawBoxes(); };
  const select = (p) => { sel = p; drawAll(); };
  const hint = () => {
    const pic = track(tool) === 'pic';
    $('.cz2-hint', el).textContent = pic ? t('Draw a box on the video: it covers that area for 2 seconds from here (change it on the timeline).') : t('Click the Sound track where it should start, or Add at the playhead.');
    $('.cz2-addsnd', el).hidden = pic;
    boxes.classList.toggle('drawable', pic);
  };

  // time: the playhead, the clock, the muted / beeping parts while it plays
  let raf = 0;
  const tick = () => {
    const tm = v.currentTime;
    $('.cz2-playhead', el).style.left = `calc(14px + var(--lane-x) + (100% - 28px - var(--lane-x)) * ${dur ? tm / dur : 0})`; // (14px: the timeline's side padding)
    $('.cz2-time', el).textContent = `${sec(tm)} / ${sec(dur)}`;
    const quiet = parts.some((p) => (p.kind === 'mute' || p.kind === 'beep') && tm >= p.start && tm <= p.end);
    v.muted = quiet;
    beepOn(!v.paused && parts.some((p) => p.kind === 'beep' && tm >= p.start && tm <= p.end));
    drawBoxes();
    raf = v.paused ? 0 : requestAnimationFrame(tick);
  };
  v.onplay = () => { $('.cz2-play', el).innerHTML = icon('pause', 22); if (!raf) raf = requestAnimationFrame(tick); };
  v.onpause = () => { $('.cz2-play', el).innerHTML = icon('play', 22); beepOn(false); tick(); };
  v.onseeked = tick;
  v.onloadedmetadata = () => {
    dur = Number.isFinite(v.duration) ? v.duration : c.duration || 10;
    fit();
    drawAll(); tick();
  };
  // the video (and the layer you draw on) exactly as big as fits, so a box lands where it was drawn
  const fit = () => {
    const w = $('.cz2-stagewrap', el).getBoundingClientRect(), vw = v.videoWidth || 9, vh = v.videoHeight || 16;
    const k = Math.min(w.width / vw, w.height / vh);
    Object.assign(stage.style, { width: Math.floor(vw * k) + 'px', height: Math.floor(vh * k) + 'px' });
  };
  addEventListener('resize', fit);
  const seek = (tm) => { v.currentTime = clamp(tm, 0, dur); tick(); };

  // drawing a box on the video
  let drawing = null;
  boxes.addEventListener('pointerdown', (e) => {
    if (track(tool) !== 'pic' || !dur) return;
    v.pause();
    const r = boxes.getBoundingClientRect();
    drawing = { r, x0: (e.clientX - r.left) / r.width, y0: (e.clientY - r.top) / r.height, a: { x: 0, y: 0, w: 0, h: 0 } };
    boxes.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  boxes.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const x = clamp((e.clientX - drawing.r.left) / drawing.r.width, 0, 1), y = clamp((e.clientY - drawing.r.top) / drawing.r.height, 0, 1);
    drawing.a = { x: Math.min(x, drawing.x0), y: Math.min(y, drawing.y0), w: Math.abs(x - drawing.x0), h: Math.abs(y - drawing.y0) };
    drawBoxes();
  });
  boxes.addEventListener('pointerup', () => {
    if (!drawing) return;
    const a = drawing.a;
    drawing = null;
    if (a.w < 0.02 || a.h < 0.02) return drawBoxes(); // (a click, not a box)
    if (sel && track(sel.kind) === 'pic' && sel.redraw) { Object.assign(sel, a); delete sel.redraw; return drawAll(); }
    const p = { id: ++seq, kind: tool, start: v.currentTime, end: Math.min(dur, v.currentTime + 2), ...a };
    if (p.end - p.start < 0.2) p.start = Math.max(0, p.end - 2);
    parts.push(p);
    select(p);
  });

  // the timeline: seek on the ruler, add on the sound track, move and stretch the pieces
  let drag = null;
  const timeAt = (lane, x) => { const r = lane.getBoundingClientRect(); return clamp(((x - r.left) / r.width) * dur, 0, dur); };
  el.querySelector('.cz2-timeline').addEventListener('pointerdown', (e) => {
    if (!dur) return;
    const segEl = e.target.closest('[data-seg]'), lane = e.target.closest('[data-lane]') || el.querySelector('[data-lane]');
    if (segEl) {
      const p = parts.find((x) => x.id === +segEl.dataset.seg);
      select(p);
      drag = { p, mode: e.target.closest('[data-h]')?.dataset.h || 'move', lane, t0: timeAt(lane, e.clientX), s0: p.start, e0: p.end };
    } else if (e.target.closest('[data-lane="snd"]') && track(tool) === 'snd') {
      const tm = timeAt(lane, e.clientX);
      const p = { id: ++seq, kind: tool, start: tm, end: Math.min(dur, tm + 1) };
      parts.push(p);
      select(p);
      drag = { p, mode: 'r', lane, t0: tm, s0: p.start, e0: p.end };
    } else {
      seek(timeAt(lane, e.clientX));
      drag = { mode: 'seek', lane };
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  el.querySelector('.cz2-timeline').addEventListener('pointermove', (e) => {
    if (!drag) return;
    const tm = timeAt(drag.lane, e.clientX);
    if (drag.mode === 'seek') return seek(tm);
    const p = drag.p, d = tm - drag.t0;
    if (drag.mode === 'move') { const len = drag.e0 - drag.s0; p.start = clamp(drag.s0 + d, 0, dur - len); p.end = p.start + len; }
    if (drag.mode === 'l') p.start = clamp(drag.s0 + d, 0, p.end - 0.1);
    if (drag.mode === 'r') p.end = clamp(drag.e0 + d, p.start + 0.1, dur);
    seek(drag.mode === 'r' ? p.end : p.start);
    drawLanes(); drawSel();
  });
  el.querySelector('.cz2-timeline').addEventListener('pointerup', () => { drag = null; });

  el.addEventListener('input', (e) => {
    const k = e.target.dataset.t;
    if (!k || !sel) return;
    const n = Number(e.target.value);
    if (!Number.isFinite(n)) return;
    if (k === 'start') sel.start = clamp(n, 0, sel.end - 0.1); else sel.end = clamp(n, sel.start + 0.1, dur);
    drawLanes(); drawBoxes();
  });
  const close = () => { removeEventListener('resize', fit); cancelAnimationFrame(raf); v.pause(); try { actx?.close(); } catch { /* fine */ } el.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = (e) => {
    if (e.target.closest('input')) return;
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    if (e.key === ' ') { e.preventDefault(); if (v.paused) v.play().catch(() => {}); else v.pause(); }
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { parts.splice(parts.indexOf(sel), 1); select(null); }
    if (e.key === 'ArrowRight') seek(v.currentTime + 0.1);
    if (e.key === 'ArrowLeft') seek(v.currentTime - 0.1);
  };
  document.addEventListener('keydown', onKey, true);
  el.addEventListener('click', async (e) => {
    const tl = e.target.closest('[data-tool]');
    if (tl) { tool = tl.dataset.tool; $$('.cz2-tool', el).forEach((b) => b.classList.toggle('on', b === tl)); return hint(); }
    const z = e.target.closest('[data-z]')?.dataset.z;
    if (z === 'cancel') return close();
    if (z === 'play') { if (v.paused) v.play().catch(() => {}); else v.pause(); }
    if (z === 'back') seek(v.currentTime - 0.1);
    if (z === 'fwd') seek(v.currentTime + 0.1);
    if (z === 'addsnd') { const p = { id: ++seq, kind: tool, start: v.currentTime, end: Math.min(dur, v.currentTime + 1) }; parts.push(p); select(p); }
    if (z === 'del' && sel) { parts.splice(parts.indexOf(sel), 1); select(null); }
    if (z === 'startHere' && sel) { sel.start = Math.min(v.currentTime, sel.end - 0.1); drawAll(); }
    if (z === 'endHere' && sel) { sel.end = Math.max(v.currentTime, sel.start + 0.1); drawAll(); }
    if (z === 'whole' && sel) { Object.assign(sel, { x: 0, y: 0, w: 1, h: 1 }); drawAll(); }
    if (z === 'approve') {
      if (!parts.length) return toast(t('Mark at least one part to censor.'), 'error');
      const btn = e.target.closest('[data-z]');
      btn.disabled = true;
      const x = await req('clips:censor', { id: c.id, parts: parts.map(({ kind, start, end, x: px = 0, y = 0, w = 1, h: ph = 1 }) => ({ kind, start, end, x: px, y, w, h: ph })) });
      btn.disabled = false;
      if (x.error) return toast(t(x.error), 'error');
      toast(t('Censoring… it goes live when it is ready.'));
      close();
      done?.();
    }
  });
  hint();
  drawAll();
}

async function drawReview(body, root) {
  body.innerHTML = `<div class="clips-note">${t('Loading…')}</div>`;
  const r = await req('clips:queue');
  if (tab !== 'review' || !body.isConnected) return;
  if (r.error) return (body.innerHTML = `<div class="clips-note">${esc(t(r.error))}</div>`);
  const byId = new Map([...r.clips, ...r.reported].map((c) => [c.id, c]));
  for (const x of r.comments) byId.set(x.clip.id, x.clip);
  const waiting = r.clips.length + r.comments.length;
  S.clipQueue = waiting;
  const badge = $('[data-queue]', root);
  if (badge) { badge.hidden = !waiting; badge.textContent = waiting || ''; }
  const toReview = [...r.clips, ...r.reported].filter((c) => !c.censoring);
  body.innerHTML = `<div class="clips-page">
    ${toReview.length ? `<button type="button" class="rv-start" data-rv-start>${icon('playCircle', 34)}<span><b>${t('Start reviewing')}</b><small>${t('{n} clips, one at a time on the whole screen', { n: toReview.length })}</small></span>${icon('chevronRight', 22)}</button>` : ''}
    <p class="field-hint">${t("Watch each clip to the end before approving. Approved clips go to the feed and the uploader's profile; rejected ones stay visible only to the uploader, with your reason.")}</p>
    ${r.clips.length ? `<div class="clip-grid">${r.clips.map((c) => cardHTML(c, { review: true })).join('')}</div>` : `<div class="clips-note end">${icon('check', 48)}<p>${t('Nothing is waiting for review.')}</p></div>`}
    ${r.reported.length ? `<h3 class="clips-h">${t('Live clips with reports')}</h3><div class="clip-grid">${r.reported.map((c) => cardHTML(c, { review: true })).join('')}</div>` : ''}
    ${r.comments.length ? `<h3 class="clips-h">${t('Reported comments')}</h3>${r.comments.map(({ clip, comment: m }) => `<div class="cm-report" data-clip="${clip.id}" data-comment="${m.id}">
      ${clip.thumb ? `<button type="button" class="cmr-thumb" data-act="play" aria-label="${t('Play')}"><img src="${esc(clip.thumb)}" alt="" loading="lazy"></button>` : ''}
      <div class="cmr-body"><div class="cc-user">${avatar(m.user, 20)}<span data-nt>${nameHTML(m.user)}</span>${m.hidden ? `<span class="cm-tag red">${t('Hidden after reports')}</span>` : ''}</div>
        ${m.text ? `<p data-nt>${emo(esc(m.text))}</p>` : ''}${m.gif ? cmGifHTML(m.gif) : ''}${m.image ? cmImageHTML(m.image) : ''}
        <small class="cc-reason">${t('Reported for')}: ${m.reports.map((x) => t(REPORT_REASONS.find(([id]) => id === x)?.[1] || x)).join(', ')}</small>
        <div class="cc-acts"><button class="btn btn-red-outline btn-sm" data-act="cm-delete">${t('Delete comment')}</button><button class="btn btn-grey btn-sm" data-act="cm-keep">${t('Keep it')}</button></div></div>
    </div>`).join('')}` : ''}
  </div>`;
  body.onclick = async (e) => {
    if (e.target.closest('[data-rv-start]')) return openReviewer(toReview, () => drawReview(body, root));
    const act = e.target.closest('[data-act]')?.dataset.act;
    const c = byId.get(e.target.closest('[data-clip]')?.dataset.clip);
    if (!c || !act) return;
    if (act === 'play') return playClip(c);
    if (act === 'cm-delete' || act === 'cm-keep') {
      const x = await req(act === 'cm-keep' ? 'clips:comment:keep' : 'clips:comment:delete', { id: c.id, commentId: e.target.closest('[data-comment]').dataset.comment });
      if (x.error) return toast(x.error, 'error');
      return drawReview(body, root);
    }
    if (act === 'censor') return censorEditor(c, () => drawReview(body, root));
    if (act === 'approve') {
      const x = await req('clips:review', { id: c.id, approve: true });
      if (x.error) return toast(x.error, 'error');
      return drawReview(body, root);
    }
    if (act === 'reject') {
      modal({
        title: 'Reject Clip',
        submit: 'Reject',
        danger: true,
        body: `<label class="field-label">${t('Reason (the uploader sees this)')}</label><input class="input" name="reason" maxlength="200" required placeholder="${esc(t('It breaks the rules for clips.'))}">`,
        onSubmit: async (f) => {
          const x = await req('clips:review', { id: c.id, approve: false, reason: f.reason.value });
          if (x.error) return x;
          drawReview(body, root);
        },
      });
    }
  };
}

// ---- the reviewer: one clip at a time on the whole screen (made for phones, works on a PC with keys too).
// The clip plays big with its sound; Reject / Skip / Approve sit under the thumb, and Reject opens quick reasons.
const QUICK_REASONS = ['Nudity or sexual content', 'Violence or dangerous acts', 'Bullying or harassment', 'Spam or misleading', 'AI-generated video', 'Low quality or empty', 'Stolen from someone else', 'Asking to be made admin', 'Asking for a tier or Dalga', 'It breaks the rules for clips.'];
function openReviewer(list, done) {
  const queue = list.filter((c) => !c.censoring);
  if (!queue.length) return toast(t('Nothing is waiting for review.'));
  let i = 0, busy = false, approved = 0, rejected = 0;
  const el = h(`<div class="layer rv" role="dialog" aria-modal="true">
    <div class="rv-top"><button type="button" class="rv-ic" data-rv="close" aria-label="${t('Close')}">${icon('close', 24)}</button>
      <div class="rv-prog"><b data-rv-count></b><div class="rv-bar"><span></span></div></div>
      <button type="button" class="rv-ic" data-rv="skip" aria-label="${t('Skip')}">${icon('skipNext', 24)}</button></div>
    <div class="rv-stage"></div>
    <div class="rv-info"></div>
    <div class="rv-acts">
      <button type="button" class="rv-btn reject" data-rv="reject">${icon('close', 30)}<span>${t('Reject')}</span></button>
      <button type="button" class="rv-btn censor" data-rv="censor">${icon('eye', 24)}<span>${t('Censor')}</span></button>
      <button type="button" class="rv-btn approve" data-rv="approve">${icon('check', 30)}<span data-rv-ok>${t('Approve')}</span></button>
    </div>
    <div class="rv-sheet" hidden></div>
    <div class="rv-flash" hidden></div>
  </div>`);
  const stage = $('.rv-stage', el), info = $('.rv-info', el), sheet = $('.rv-sheet', el);
  let vid = null;
  const free = () => { if (vid) { unload(vid); vid = null; } };
  const close = () => { free(); unlayer(); document.removeEventListener('keydown', onKey, true); el.remove(); done?.(); };
  const unlayer = registerLayer({ close: () => (sheet.hidden ? close() : hideSheet()) });
  const cur = () => queue[i];
  function draw() {
    free();
    hideSheet();
    $('[data-rv-count]', el).textContent = i < queue.length ? `${i + 1} / ${queue.length}` : `${queue.length} / ${queue.length}`;
    $('.rv-bar span', el).style.width = `${(Math.min(i, queue.length) / queue.length) * 100}%`;
    const c = cur();
    el.classList.toggle('rv-done', !c);
    if (!c) {
      stage.innerHTML = `<div class="rv-end">${icon('check', 56)}<h2>${t('All done!')}</h2><p>${t('{a} approved · {r} rejected', { a: approved, r: rejected })}</p><button type="button" class="btn btn-brand" data-rv="close">${t('Close')}</button></div>`;
      info.innerHTML = '';
      return;
    }
    const live = c.status === 'approved';
    $('[data-rv-ok]', el).textContent = t(live ? 'Keep' : 'Approve');
    $('.rv-btn.censor', el).hidden = !!c.photos;
    if (c.photos) {
      stage.innerHTML = `<div class="clip-video rv-media">${photosHTML(c)}</div>`;
      bindPhotos(stage);
    } else {
      stage.innerHTML = `<div class="rv-media"><video poster="${esc(c.thumb)}" autoplay loop playsinline webkit-playsinline>${sourcesHTML(c)}</video><div class="rv-time"><span></span></div><span class="rv-paused" hidden>${icon('play', 56)}</span></div>`;
      vid = $('video', stage);
      vid.volume = 1;
      vid.play().catch(() => { vid.muted = true; vid.play().catch(() => {}); });
      const bar = $('.rv-time span', stage);
      vid.ontimeupdate = () => { bar.style.width = `${(vid.currentTime / (vid.duration || 1)) * 100}%`; };
      vid.onpause = () => { const p = $('.rv-paused', stage); if (p) p.hidden = false; };
      vid.onplay = () => { const p = $('.rv-paused', stage); if (p) p.hidden = true; };
    }
    const tags = [
      live ? `<span class="rv-tag red">${icon('flag', 12)} ${t('Live clips with reports')}</span>` : '',
      c.rereview ? `<span class="rv-tag red">${icon('flag', 12)} ${t('Reported again')}</span>` : '',
      c.appeal ? `<span class="rv-tag">${icon('flag', 12)} ${t('Appeal')}</span>` : '',
      c.photos ? `<span class="rv-tag">${icon('image', 12)} ${c.photos.length}</span>` : '',
      c.music ? `<span class="rv-tag">${icon('music', 12)} <span data-nt>${esc(c.music.name || '')}</span></span>` : '',
    ].join('');
    info.innerHTML = `<button type="button" class="rv-user" data-rv="user">${avatar(c.user, 36)}<span><b data-nt>${nameHTML(c.user)}</b><small data-nt>@${esc(c.user?.username || '')} · ${when(c.createdAt)}</small></span></button>
      ${tags ? `<div class="rv-tags">${tags}</div>` : ''}
      <p class="rv-cap" data-nt>${emo(esc(c.caption)) || `<i>${t('No caption')}</i>`}</p>
      ${c.appeal ? `<p class="rv-note"><b>${t('Appeal')}:</b> <span data-nt>“${esc(c.appeal.text)}”</span>${c.appeal.was ? `<br><small>${t('Rejected before for')}: ${esc(t(c.appeal.was))}</small>` : ''}</p>` : ''}
      ${c.reports?.length ? `<p class="rv-note red"><b>${t('Reported for')}:</b> ${c.reports.map((r) => t(REPORT_REASONS.find(([id]) => id === r)?.[1] || r)).join(', ')}</p>` : ''}`;
  }
  const flash = (ok) => {
    const f = $('.rv-flash', el);
    f.className = `rv-flash ${ok ? 'ok' : 'no'}`;
    f.innerHTML = `${icon(ok ? 'check' : 'close', 64)}`;
    f.hidden = false;
    setTimeout(() => { f.hidden = true; }, 450);
  };
  const next = () => { i++; draw(); };
  async function judge(approve, reason) {
    const c = cur();
    if (!c || busy) return;
    busy = true;
    el.classList.add('rv-busy');
    const x = await req('clips:review', approve ? { id: c.id, approve: true } : { id: c.id, approve: false, reason });
    busy = false;
    el.classList.remove('rv-busy');
    if (x.error) return toast(x.error, 'error');
    approve ? approved++ : rejected++;
    flash(approve);
    next();
  }
  function hideSheet() { sheet.hidden = true; el.classList.remove('rv-sheet-on'); }
  function rejectSheet() {
    sheet.innerHTML = `<div class="rv-grab"></div><h3>${t('Why is it rejected?')}</h3><p class="field-hint">${t('Reason (the uploader sees this)')}</p>
      <div class="rv-reasons">${QUICK_REASONS.map((r) => `<button type="button" class="rv-reason" data-reason="${esc(r)}">${esc(t(r))}</button>`).join('')}</div>
      <form class="rv-own"><input class="input" name="reason" maxlength="200" placeholder="${esc(t('Write your own reason…'))}" autocomplete="off"><button class="btn btn-red" type="submit">${t('Reject')}</button></form>
      <button type="button" class="btn btn-grey rv-cancel" data-rv="cancel">${t('Cancel')}</button>`;
    sheet.hidden = false;
    el.classList.add('rv-sheet-on');
    $('form', sheet).onsubmit = (e) => { e.preventDefault(); const v = e.target.reason.value.trim(); if (v) judge(false, v); };
  }
  el.addEventListener('click', (e) => {
    const r = e.target.closest('[data-reason]');
    if (r) return judge(false, r.dataset.reason);
    const a = e.target.closest('[data-rv]')?.dataset.rv;
    if (e.target.closest('[data-act^=photo]')) return photoStep(stage, e.target.closest('[data-act]').dataset.act === 'photo-next' ? 1 : -1);
    if (!a) {
      if (vid && e.target.closest('.rv-media')) vid.paused ? vid.play() : vid.pause();
      return;
    }
    if (a === 'close') return close();
    if (a === 'cancel') return hideSheet();
    if (!cur()) return;
    if (a === 'skip') return next();
    if (a === 'approve') return judge(true);
    if (a === 'reject') return rejectSheet();
    if (a === 'censor') { if (vid) vid.pause(); return censorEditor(cur(), () => next()); }
    if (a === 'user') { const uid = cur().user?.id; close(); if (uid) openClipsProfile(uid); }
  });
  const onKey = (e) => {
    if (!el.isConnected || e.target.closest?.('input, textarea') || $('.modal-layer')) return;
    const k = e.key.toLowerCase();
    if (k === 'a' || k === 'enter') { e.preventDefault(); if (sheet.hidden) judge(true); }
    else if (k === 'r') { e.preventDefault(); if (cur()) rejectSheet(); }
    else if (k === 's' || k === 'arrowright' || k === 'arrowdown') { e.preventDefault(); if (cur()) next(); }
    else if (k === ' ' && vid) { e.preventDefault(); vid.paused ? vid.play() : vid.pause(); }
  };
  document.addEventListener('keydown', onKey, true);
  pauseFeed();
  $('#layers').append(el);
  draw();
}

// ---------------------------------------------------------------- posting

// ---- the editor (in Post a Clip): a preview, the part of the video kept (start / end), a filter, and a song with
// its part, its volume and the video's own volume. The cut and the filter are made by the server while converting
// (server/clips.js); the song plays next to the clip, like a story's.
function clipEditor(box, { video = null, photos = false, maxSec = 60 }) {
  const st = { start: 0, end: 0, dur: 0, filter: 'none', music: null, videoVolume: 1 };
  const preview = songPlayer();
  const filterCss = () => FILTERS.find(([k]) => k === st.filter)?.[2] || '';
  box.hidden = false;
  box.innerHTML = `${video ? `<div class="ce-stage"><video class="ce-video" playsinline muted loop></video><div class="ce-len"></div></div>
    <div class="ce-trim"><div class="ce-track"><i class="ce-sel"></i></div><input type="range" data-trim="start" min="0" step="0.1" value="0"><input type="range" data-trim="end" min="0" step="0.1" value="0"></div>
    <div class="ce-times"><span data-time="start">0:00</span><span>${esc(t('Drag the two ends to keep only a part'))}</span><span data-time="end">0:00</span></div>
    <label class="field-label">${t('Filter')}</label>
    <div class="se-filters ce-filters">${FILTERS.map(([k, name]) => `<button type="button" class="${k === 'none' ? 'on' : ''}" data-filter="${k}">${t(name)}</button>`).join('')}</div>` : ''}
    <div class="ce-music"></div>`;
  const v = $('.ce-video', box);
  const sIn = $('[data-trim=start]', box), eIn = $('[data-trim=end]', box);
  const paint = () => {
    if (!v) return;
    const d = st.dur || 1;
    $('.ce-sel', box).style.left = (st.start / d) * 100 + '%';
    $('.ce-sel', box).style.right = (100 - (st.end / d) * 100) + '%';
    $('[data-time=start]', box).textContent = mmss(st.start);
    $('[data-time=end]', box).textContent = mmss(st.end);
    const len = st.end - st.start;
    const lenEl = $('.ce-len', box);
    lenEl.textContent = `${len.toFixed(1)} ${t('sec')}`;
    lenEl.classList.toggle('bad', len > maxSec + 0.05);
    v.style.filter = filterCss();
  };
  if (v) {
    v.src = URL.createObjectURL(video);
    v.onloadedmetadata = () => {
      st.dur = Number.isFinite(v.duration) ? v.duration : maxSec;
      st.end = Math.min(st.dur, maxSec);
      for (const x of [sIn, eIn]) x.max = st.dur.toFixed(1);
      sIn.value = 0; eIn.value = st.end;
      paint();
      v.play().catch(() => {});
    };
    // (it plays only the part kept, over and over)
    v.ontimeupdate = () => { if (st.end && (v.currentTime >= st.end - 0.05 || v.currentTime < st.start - 0.3)) { v.currentTime = st.start; if (st.music) preview.play(true); } };
    box.addEventListener('input', (e) => {
      const k = e.target.dataset.trim;
      if (!k) return;
      let a = +sIn.value, b = +eIn.value;
      // (at least 1 second, at most the longest a clip may be: the other end follows)
      if (k === 'start') { a = Math.min(a, st.dur - 1); if (b - a < 1) b = a + 1; if (b - a > maxSec) b = a + maxSec; }
      else { b = Math.max(b, 1); if (b - a < 1) a = b - 1; if (b - a > maxSec) a = b - maxSec; }
      st.start = Math.max(0, Math.round(a * 10) / 10); st.end = Math.min(st.dur, Math.round(b * 10) / 10);
      sIn.value = st.start; eIn.value = st.end;
      v.currentTime = k === 'start' ? st.start : Math.max(st.start, st.end - 1.5);
      paint();
    });
  }
  const songLen = () => (v ? Math.max(1, st.end - st.start) : 30);
  const music = $('.ce-music', box);
  const drawMusic = () => {
    const m = st.music;
    if (!m) {
      music.innerHTML = `<button type="button" class="btn btn-grey btn-sm ce-add-song" data-ce="song">${icon('music', 16)} ${t('Add a song')}</button>`;
      if (v) { v.muted = true; }
      return;
    }
    const maxStart = Math.max(0, PREVIEW_SEC - Math.min(PREVIEW_SEC, songLen()));
    music.innerHTML = `<label class="field-label">${t('Song')}</label>
      <div class="se-song">${m.icon ? `<img src="${esc(m.icon)}" alt="">` : `<span class="sp-art">${icon('music', 18)}</span>`}<span class="sp-text"><b data-nt>${esc(m.name)}</b><small data-nt>${esc(m.artist)}</small></span>
        <button type="button" class="btn-link" data-ce="song">${t('Change')}</button><button type="button" class="btn-link danger" data-ce="song-rm">${t('Remove')}</button></div>
      <label class="field-label">${t('Part of the song')} <span class="se-time" data-nt>${mmss(m.start)} – ${mmss(Math.min(PREVIEW_SEC, m.start + songLen()))}</span></label>
      <input type="range" data-music="start" min="0" max="${maxStart}" step="0.5" value="${m.start}" ${maxStart ? '' : 'disabled'}>
      <label class="field-label">${t('Song volume')}</label><input type="range" data-music="volume" min="0" max="100" value="${Math.round(m.volume * 100)}">
      ${v ? `<label class="field-label">${t('Video sound')}</label><input type="range" data-music="videoVolume" min="0" max="100" value="${Math.round(st.videoVolume * 100)}">` : ''}`;
    preview.set(m, songLen());
    preview.volume(m.volume);
    if (v) { v.muted = st.videoVolume === 0; v.volume = st.videoVolume; v.currentTime = st.start; v.play().catch(() => {}); }
    preview.play(true);
  };
  box.addEventListener('input', (e) => {
    const k = e.target.dataset.music;
    if (!k || !st.music) return;
    const n = +e.target.value;
    if (k === 'start') { st.music.start = n; const tm = $('.se-time', music); if (tm) tm.textContent = `${mmss(n)} – ${mmss(Math.min(PREVIEW_SEC, n + songLen()))}`; }
    if (k === 'volume') { st.music.volume = n / 100; preview.volume(st.music.volume); }
    if (k === 'videoVolume' && v) { st.videoVolume = n / 100; v.volume = st.videoVolume; v.muted = st.videoVolume === 0; }
  });
  box.addEventListener('change', (e) => { if (e.target.dataset.music === 'start' && st.music) { preview.set(st.music, songLen()); preview.play(true); if (v) v.currentTime = st.start; } });
  box.addEventListener('click', async (e) => {
    const f = e.target.closest('[data-filter]');
    if (f) { st.filter = f.dataset.filter; $$('[data-filter]', box).forEach((b) => b.classList.toggle('on', b === f)); return paint(); }
    const a = e.target.closest('[data-ce]')?.dataset.ce;
    if (a === 'song') {
      preview.pause();
      const s = await songPicker();
      if (s) st.music = { id: s.id, name: s.name, artist: s.artist, icon: s.icon, start: 0, volume: st.music?.volume ?? 0.8 };
      drawMusic();
    }
    if (a === 'song-rm') { st.music = null; preview.stop(); drawMusic(); }
  });
  drawMusic();
  paint();
  return {
    // what goes to the server: the part, the filter, the song
    value: () => ({
      ...(v ? { start: st.start, ...(st.end < st.dur - 0.05 ? { end: st.end } : {}), ...(st.filter !== 'none' ? { filter: st.filter } : {}) } : {}),
      ...(st.music ? { music: st.music, ...(v ? { videoVolume: st.videoVolume } : {}) } : {}),
    }),
    tooLong: () => !!v && st.end - st.start > maxSec + 0.05,
    stop: () => { preview.stop(); if (v) { v.pause(); URL.revokeObjectURL(v.src); } box.innerHTML = ''; box.hidden = true; },
  };
}

// ---- the full clip editor: a video picked in Post a Clip opens here, on the whole screen (like the story editor).
// The part kept (two handles), a filter, brightness and contrast; text, GIFs and friends tagged, dragged anywhere on
// the video; a song with its part and volumes; the caption. Text and tags are drawn into one see-through picture the
// size of the video; the server puts that picture and the GIFs into the video while converting (server/clips.js), so
// they are part of the clip everywhere. The song plays next to it (like a story's).
async function openClipEditor(file, done) {
  const maxSec = Math.max(60, S.me?.sub?.perks?.clipSec || 0);
  const vid = document.createElement('video');
  vid.className = 'se-video ce-full-video';
  vid.muted = true; vid.loop = true; vid.playsInline = true; vid.autoplay = true;
  vid.src = URL.createObjectURL(file);
  const ok = await new Promise((res) => { vid.onloadedmetadata = () => res(true); vid.onerror = () => res(false); setTimeout(() => res(!!vid.videoWidth), 8000); });
  if (!ok || !vid.videoWidth) { URL.revokeObjectURL(vid.src); return toast(t('That file is not a video we can read.'), 'error'); }
  const vw = vid.videoWidth, vh = vid.videoHeight, dur = Number.isFinite(vid.duration) ? vid.duration : maxSec;
  const st = { start: 0, end: Math.min(dur, maxSec), filter: 'none', bright: 100, contrast: 100, items: [], sel: null, music: null, videoVolume: 1 };
  const song = songPlayer();
  const songLen = () => Math.max(1, Math.min(PREVIEW_SEC, st.end - st.start));
  const filterCss = () => `${FILTERS.find(([k]) => k === st.filter)[2]} brightness(${st.bright / 100}) contrast(${st.contrast / 100})`.trim();
  const el = h(`<div class="layer story-layer clip-edit-layer"><div class="story-edit">
    <div class="se-stage ce-stage-full" style="aspect-ratio:${vw} / ${vh};--ar:${(vw / vh).toFixed(4)}"><div class="se-items"></div><div class="se-hint">${t('Drag things to move them. Tap one to change or remove it.')}</div><div class="ce-len"></div></div>
    <div class="se-tools">
      <div class="se-row se-top"><button class="btn-link" data-se="cancel">${t('Cancel')}</button><b>${t('New Clip')}</b><button class="btn btn-brand btn-sm" data-se="post">${t('Post')}</button></div>
      <label class="field-label">${t('Caption')}</label>
      <input class="input" name="caption" maxlength="150" data-custom-emoji autocomplete="off" placeholder="${esc(t('Say something about it (optional)'))}">
      <label class="toggle-row ce-dl"><div><div class="tr-label">${icon('block', 16)} ${t('Disallow downloads')}</div><div class="tr-desc">${t(S.me?.noClipDownloads ? 'Downloads are off for all your clips (Settings → Privacy).' : 'Turn on so nobody can download this clip. When off, people can save it with a watermark that has your name.')}</div></div><input type="checkbox" data-nodl ${S.me?.noClipDownloads ? 'checked disabled' : ''}><span class="switch"></span></label>
      ${audienceHTML()}
      <label class="field-label">${t('Trim')}</label>
      <div class="ce-trim"><div class="ce-track"><i class="ce-sel"></i></div><input type="range" data-trim="start" min="0" max="${dur.toFixed(1)}" step="0.1" value="0"><input type="range" data-trim="end" min="0" max="${dur.toFixed(1)}" step="0.1" value="${st.end}"></div>
      <div class="ce-times"><span data-time="start">0:00</span><span>${esc(t('Drag the two ends to keep only a part'))}</span><span data-time="end">${mmss(st.end)}</span></div>
      <label class="field-label">${t('Filter')}</label>
      <div class="se-filters">${FILTERS.map(([k, name]) => `<button class="${k === 'none' ? 'on' : ''}" data-filter="${k}">${t(name)}</button>`).join('')}</div>
      <label class="field-label">${t('Brightness')}</label><input type="range" min="50" max="150" value="100" data-range="bright">
      <label class="field-label">${t('Contrast')}</label><input type="range" min="50" max="150" value="100" data-range="contrast">
      <label class="field-label">${t('Add')}</label>
      <div class="se-row"><button class="btn btn-grey btn-sm" data-se="text">${icon('edit', 16)} ${t('Text')}</button><button class="btn btn-grey btn-sm" data-se="gif" data-keep-popout>GIF</button><button class="btn btn-grey btn-sm" data-se="mention">${icon('at', 16)} ${t('Mention')}</button><button class="btn btn-grey btn-sm" data-se="music">${icon('music', 16)} ${t('Music')}</button></div>
      <div class="se-sel" hidden></div>
      <div class="se-music" hidden></div>
      <p class="field-hint">${t('Text, GIFs and tags become part of the video.')}</p>
      <div class="se-progress" hidden><i></i></div>
    </div></div></div>`);
  $('#layers').append(el);
  const stage = $('.se-stage', el), itemsEl = $('.se-items', el), selEl = $('.se-sel', el), musicEl = $('.se-music', el);
  stage.prepend(vid);
  if (vw > vh) stage.classList.add('wide'); // (a wide video: as wide as there is room for, not as tall)
  const sIn = $('[data-trim=start]', el), eIn = $('[data-trim=end]', el);
  const paint = () => {
    $('.ce-sel', el).style.left = (st.start / dur) * 100 + '%';
    $('.ce-sel', el).style.right = (100 - (st.end / dur) * 100) + '%';
    $('[data-time=start]', el).textContent = mmss(st.start);
    $('[data-time=end]', el).textContent = mmss(st.end);
    const len = st.end - st.start;
    $('.ce-len', el).textContent = `${len.toFixed(1)} ${t('sec')}`;
    $('.ce-len', el).classList.toggle('bad', len > maxSec + 0.05);
    vid.style.filter = filterCss();
  };
  // (only the part kept plays, over and over, with the song from its start)
  vid.ontimeupdate = () => { if (vid.currentTime >= st.end - 0.05 || vid.currentTime < st.start - 0.3) { vid.currentTime = st.start; if (st.music) song.play(true); } };
  vid.play().catch(() => {});

  const itemHTML = (it, i) => {
    const pos = `left:${it.x * 100}%;top:${it.y * 100}%;`;
    if (it.type === 'gif') return `<img class="se-item ${st.sel === i ? 'sel' : ''}" data-i="${i}" src="${esc(gifSrc(it.url))}" style="${pos}width:${it.w * 100}%" draggable="false" alt="">`;
    return `<span class="se-item se-text ${it.type === 'mention' ? 'se-mention' : ''} ${st.sel === i ? 'sel' : ''}" data-i="${i}" style="${pos}font-size:${it.size * 100}cqw;color:${it.color}" data-nt>${esc(it.type === 'mention' ? '@' + it.name : it.text)}</span>`;
  };
  const redraw = () => {
    itemsEl.innerHTML = st.items.map(itemHTML).join('');
    $('.se-hint', el).hidden = st.items.length > 0;
    const it = st.items[st.sel];
    selEl.hidden = !it;
    if (!it) return;
    selEl.innerHTML = `<label class="field-label">${t(it.type === 'gif' ? 'This GIF' : it.type === 'mention' ? 'This mention' : 'This text')}</label>
      ${it.type === 'text' ? `<input class="input" data-it="text" maxlength="80" value="${esc(it.text)}">` : ''}
      ${it.type !== 'gif' ? `<div class="se-colors">${TEXT_COLORS.map((c) => `<button data-color="${c}" class="${c === it.color ? 'on' : ''}" style="background:${c}" aria-label="${c}"></button>`).join('')}</div>` : ''}
      <label class="field-label">${t('Size')}</label><input type="range" data-it="size" min="${it.type === 'gif' ? 15 : 3}" max="${it.type === 'gif' ? 90 : 14}" value="${Math.round((it.type === 'gif' ? it.w : it.size) * 100)}">
      <button class="btn-link danger" data-se="remove">${t('Remove')}</button>`;
  };
  const add = (it) => { st.items.push({ x: 0.5, y: 0.3 + 0.1 * (st.items.length % 5), ...it }); st.sel = st.items.length - 1; redraw(); };
  const renderMusic = () => {
    const m = st.music;
    musicEl.hidden = !m;
    if (!m) return;
    const maxStart = Math.max(0, PREVIEW_SEC - songLen());
    musicEl.innerHTML = `<label class="field-label">${t('Music')}</label>
      <div class="se-song">${m.icon ? `<img src="${esc(m.icon)}" alt="">` : `<span class="sp-art">${icon('music', 18)}</span>`}<span class="sp-text"><b data-nt>${esc(m.name)}</b><small data-nt>${esc(m.artist)}</small></span>
        <button type="button" class="btn-link" data-se="music">${t('Change')}</button><button type="button" class="btn-link danger" data-se="music-rm">${t('Remove')}</button></div>
      <label class="field-label">${t('Part of the song')} <span class="se-time">${mmss(m.start)} – ${mmss(Math.min(PREVIEW_SEC, m.start + songLen()))}</span></label>
      <input type="range" data-music="start" min="0" max="${maxStart}" step="0.5" value="${m.start}" ${maxStart ? '' : 'disabled'}>
      <label class="field-label">${t('Song volume')}</label><input type="range" data-music="volume" min="0" max="100" value="${Math.round(m.volume * 100)}">
      <label class="field-label">${t('Video sound')}</label><input type="range" data-music="videoVolume" min="0" max="100" value="${Math.round(st.videoVolume * 100)}">`;
  };
  const startSong = () => {
    song.set(st.music, songLen());
    vid.muted = !st.music || st.videoVolume === 0; vid.volume = st.videoVolume; vid.currentTime = st.start; vid.play().catch(() => {});
    song.play(true);
  };
  const close = () => { song.stop(); vid.pause(); URL.revokeObjectURL(vid.src); el.remove(); document.removeEventListener('keydown', onKey, true); window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); };
  const onKey = (e) => { if (e.key === 'Escape' && !$('.modal-layer') && !$('.popout')) { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);

  // dragging things on the video
  let drag = null;
  itemsEl.addEventListener('pointerdown', (e) => {
    const node = e.target.closest('.se-item');
    if (!node) { st.sel = null; return redraw(); }
    st.sel = +node.dataset.i;
    drag = { i: st.sel, box: itemsEl.getBoundingClientRect() };
    redraw();
    e.preventDefault();
  });
  const onMove = (e) => {
    if (!drag) return;
    const it = st.items[drag.i];
    it.x = Math.max(0.03, Math.min(0.97, (e.clientX - drag.box.left) / drag.box.width));
    it.y = Math.max(0.03, Math.min(0.97, (e.clientY - drag.box.top) / drag.box.height));
    const node = $(`.se-item[data-i="${drag.i}"]`, itemsEl);
    if (node) { node.style.left = it.x * 100 + '%'; node.style.top = it.y * 100 + '%'; }
  };
  const onUp = () => { drag = null; };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);

  el.addEventListener('input', (e) => {
    const k = e.target.dataset.trim;
    if (k) {
      let a = +sIn.value, b = +eIn.value;
      if (k === 'start') { a = Math.min(a, dur - 1); if (b - a < 1) b = a + 1; if (b - a > maxSec) b = a + maxSec; }
      else { b = Math.max(b, 1); if (b - a < 1) a = b - 1; if (b - a > maxSec) a = b - maxSec; }
      st.start = Math.max(0, Math.round(a * 10) / 10); st.end = Math.min(dur, Math.round(b * 10) / 10);
      sIn.value = st.start; eIn.value = st.end;
      vid.currentTime = k === 'start' ? st.start : Math.max(st.start, st.end - 1.5);
      if (st.music) renderMusic();
      return paint();
    }
    const r = e.target.dataset.range;
    if (r) { st[r] = +e.target.value; return paint(); }
    const mu = e.target.dataset.music;
    if (mu && st.music) {
      const v = +e.target.value;
      if (mu === 'start') { st.music.start = v; const tm = $('.se-time', musicEl); if (tm) tm.textContent = `${mmss(v)} – ${mmss(Math.min(PREVIEW_SEC, v + songLen()))}`; }
      if (mu === 'volume') { st.music.volume = v / 100; song.volume(st.music.volume); }
      if (mu === 'videoVolume') { st.videoVolume = v / 100; vid.volume = st.videoVolume; vid.muted = st.videoVolume === 0; }
      return;
    }
    const it = st.items[st.sel];
    if (!it) return;
    if (e.target.dataset.it === 'text') { it.text = e.target.value; const n = $(`.se-item[data-i="${st.sel}"]`, itemsEl); if (n) n.textContent = it.text; }
    if (e.target.dataset.it === 'size') { const v = +e.target.value / 100; if (it.type === 'gif') it.w = v; else it.size = v; const n = $(`.se-item[data-i="${st.sel}"]`, itemsEl); if (n) { if (it.type === 'gif') n.style.width = v * 100 + '%'; else n.style.fontSize = v * 100 + 'cqw'; } }
  });
  el.addEventListener('change', (e) => { if (e.target.dataset.music === 'start' && st.music) startSong(); });
  const audience = bindAudience(el);
  el.addEventListener('click', async (e) => {
    const f = e.target.closest('[data-filter]');
    if (f) { st.filter = f.dataset.filter; $$('[data-filter]', el).forEach((b) => b.classList.toggle('on', b === f)); return paint(); }
    const col = e.target.closest('[data-color]');
    if (col && st.items[st.sel]) { st.items[st.sel].color = col.dataset.color; return redraw(); }
    const act = e.target.closest('[data-se]')?.dataset.se;
    if (act === 'cancel') return close();
    if (act === 'music') {
      song.pause();
      const s = await songPicker();
      if (s) st.music = { id: s.id, name: s.name, artist: s.artist, icon: s.icon, start: 0, volume: st.music?.volume ?? 0.8 };
      renderMusic();
      if (st.music) startSong();
      return;
    }
    if (act === 'music-rm') { st.music = null; song.stop(); vid.muted = true; return renderMusic(); }
    if (act === 'remove') { st.items.splice(st.sel, 1); st.sel = null; return redraw(); }
    if (act === 'text') { add({ type: 'text', text: t('Your text'), color: '#ffffff', size: 0.07 }); const inp = $('[data-it=text]', selEl); inp?.focus(); inp?.select(); return; }
    if (act === 'gif') {
      if (st.items.filter((x) => x.type === 'gif').length >= 5) return toast(t('A clip can have up to 5 GIFs.'), 'error');
      return gifPicker(e.target.closest('[data-se]'), (g) => add({ type: 'gif', url: g.url, w: 0.4, ratio: (g.h || 1) / (g.w || 1) }));
    }
    if (act === 'mention') {
      const friends = friendsList().filter(Boolean);
      if (!friends.length) return toast(t('Add friends to mention them.'));
      const r = e.target.closest('[data-se]').getBoundingClientRect();
      return menu(r.left, r.top - 8, friends.slice(0, 40).map((u) => ({ html: `<div class="ctx-item">${avatar(u, 20)}<span data-nt>${esc(uname(u))}${tickHTML(u)}</span></div>`, bind: (n) => (n.onclick = () => { n.closest('.ctx-menu')?.remove(); if (st.items.filter((x) => x.type === 'mention').length < 5) add({ type: 'mention', userId: u.id, name: uname(u), color: '#ffffff', size: 0.055 }); }) })));
    }
    if (act === 'post') {
      if (st.end - st.start > maxSec + 0.05) return toast(t('Clips can be up to {n} seconds long.', { n: maxSec }), 'error');
      const btn = e.target.closest('[data-se]');
      btn.disabled = true;
      const fail = (msg) => { btn.disabled = false; $('.se-progress', el).hidden = true; toast(t(msg), 'error'); };
      // the text and the tags, drawn the size of the video into one see-through picture (GIFs go as they are)
      let overlay = null;
      const texts = st.items.filter((x) => x.type !== 'gif' && (x.type === 'mention' || x.text.trim()));
      if (texts.length) {
        const OW = 1080, OH = Math.round((1080 * vh) / vw);
        const out = document.createElement('canvas');
        out.width = OW; out.height = OH;
        const c = out.getContext('2d');
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        for (const it of texts) {
          const text = it.type === 'mention' ? '@' + it.name : it.text;
          const px = it.size * OW;
          c.font = `800 ${px}px Inter, system-ui, sans-serif`;
          const x = it.x * OW, y = it.y * OH;
          if (it.type === 'mention') {
            const w = c.measureText(text).width + px * 0.9;
            c.fillStyle = 'rgba(0,0,0,.55)';
            c.beginPath(); c.roundRect(x - w / 2, y - px * 0.75, w, px * 1.5, px * 0.75); c.fill();
          } else { c.lineWidth = px * 0.14; c.lineJoin = 'round'; c.strokeStyle = it.color === '#000000' ? 'rgba(255,255,255,.85)' : 'rgba(0,0,0,.6)'; c.strokeText(text, x, y); }
          c.fillStyle = it.color;
          c.fillText(text, x, y);
        }
        const r = await req('clips:overlay', { image: out.toDataURL('image/png') });
        if (r.error) return fail(r.error);
        overlay = r.token;
      }
      const edit = {
        start: st.start, ...(st.end < dur - 0.05 ? { end: st.end } : {}), ...(st.filter !== 'none' ? { filter: st.filter } : {}),
        ...(st.bright !== 100 ? { bright: st.bright } : {}), ...(st.contrast !== 100 ? { contrast: st.contrast } : {}),
        ...(overlay ? { overlay } : {}),
        stickers: st.items.filter((x) => x.type === 'gif').map((x) => ({ url: x.url, x: x.x, y: x.y, w: x.w, ratio: x.ratio })),
        mentions: st.items.filter((x) => x.type === 'mention').map((x) => x.userId),
        texts: texts.map((x) => (x.type === 'mention' ? x.name : x.text.trim())),
        ...audience(),
        ...(st.music ? { music: st.music, videoVolume: st.videoVolume } : {}),
        ...($('[data-nodl]', el).checked ? { download: false } : {}),
      };
      const bar = $('.se-progress', el);
      bar.hidden = false;
      const r = await send(file, $('[name=caption]', el).value, (p) => { bar.firstElementChild.style.width = Math.round(p * 100) + '%'; }, null, edit);
      if (r.error) return fail(r.error);
      toast(t('Uploaded. We are converting it now; this can take a minute.'));
      close();
      done?.();
    }
  });
  paint();
}

export function openUpload(done) {
  let file = null, photos = [], editor = null;
  const maxSec = Math.max(60, S.me?.sub?.perks?.clipSec || 0); // (more with a supporter tier)
  let audience = () => ({});
  const m = modal({
    title: 'Post a Clip',
    desc: esc(t('A short vertical video (up to 60 seconds), or up to 20 photos that people swipe through. Details your phone wrote into the files (like location) are removed.')) + `<br><b>${esc(t('AI-generated videos are not allowed.'))}</b>`,
    submit: 'Post',
    body: `${phoneWebUI() ? '' : `<div class="art-tabs clip-types"><button type="button" class="active">${icon('clips', 18)} ${t('Clip')}</button><button type="button" data-art-post>${icon('palette', 18)} ${t('Art')}</button><button type="button" data-art-offer>${icon('wave', 18)} ${t('Commission')}</button></div>`}
      <input type="file" accept="video/*" hidden data-video>
      <input type="file" accept="image/*" multiple hidden data-photos>
      <div class="clip-picks"><button type="button" class="clip-pick" data-pick>${icon('upload', 28)}<span>${t('Choose a video')}</span></button>
      <button type="button" class="clip-pick" data-pick-photos>${icon('image', 28)}<span>${t('Choose photos')}</span></button></div>
      <div class="clip-thumbs" hidden></div>
      <div class="clip-editor" hidden></div>
      ${S.me?.sub?.tier ? `<p class="field-hint sub-hint">${icon('heart', 14)} ${t('Videos up to {s} seconds and {mb} MB.', { s: S.me.sub.perks.clipSec, mb: S.me.sub.perks.clipMB })}</p>` : ''}
      ${(S.me?.sub?.tier || 0) < 3 && window.accordMobile?.platform !== 'ios' ? `<button type="button" class="field-hint sub-hint efsane-hint" data-efsane>${icon('crown', 14)} ${t('With Tide Pro: clips up to 2 minutes (120 seconds).')} <u>${t('See tiers')}</u></button>` : ''}
      <label class="field-label">${t('Caption')}</label>
      <input class="input" name="caption" maxlength="150" data-custom-emoji placeholder="${esc(t('Say something about it (optional)'))}">
      ${audienceHTML()}
      <div class="clip-progress" hidden><i></i></div>`,
    onOpen: (f, api) => {
      audience = bindAudience(f);
      const input = $('[data-video]', f), pinput = $('[data-photos]', f), thumbs = $('.clip-thumbs', f);
      $('[data-pick]', f).onclick = () => input.click();
      if ($('[data-art-post]', f)) $('[data-art-post]', f).onclick = () => { m.close(); import('./art.js').then((a) => a.openPostArt()); };
      if ($('[data-art-offer]', f)) $('[data-art-offer]', f).onclick = () => { m.close(); import('./art.js').then((a) => a.openOfferEditor(null)); };
      // photos are better on UnReads: two warnings first (only when starting, not when adding more)
      $('[data-pick-photos]', f).onclick = async () => {
        if (photos.length) return pinput.click();
        const go = await photoWarnings();
        if (go === 'clip') return pinput.click();
        if (go === 'unreads') { m.close(); import('./app.js').then((a) => a.openUnreads({ compose: true })); }
      };
      // the photos in the order they will show; a click on one takes it out
      const drawPhotos = () => {
        for (const im of $$('img', thumbs)) URL.revokeObjectURL(im.src);
        thumbs.hidden = !photos.length;
        thumbs.innerHTML = photos.map((p, i) => `<button type="button" data-rm="${i}" data-tip="${t('Remove')}"><img src="${URL.createObjectURL(p)}" alt=""><b>${i + 1}</b></button>`).join('');
        $('[data-pick-photos] span', f).textContent = photos.length ? t('{n} of 20 photos. Add more', { n: photos.length }) : t('Choose photos');
      };
      thumbs.onclick = (e) => { const b = e.target.closest('[data-rm]'); if (b) { photos.splice(+b.dataset.rm, 1); drawPhotos(); if (!photos.length) { editor?.stop(); editor = null; } } };
      // the editor opens under what was picked: for a video all of it, for photos the song
      const openEditor = () => { editor?.stop(); editor = clipEditor($('.clip-editor', f), { photos: true }); };
      input.onchange = () => {
        const picked = input.files[0] || null;
        input.value = '';
        if (!picked) return;
        // (a video: the full editor, on the whole screen; it posts the clip itself)
        api.close();
        openClipEditor(picked, done);
      };
      pinput.onchange = () => {
        const picked = [...pinput.files].filter(isImageFile);
        pinput.value = '';
        if (!picked.length) return;
        if (photos.length + picked.length > 20) toast(t('A photo clip can have up to 20 photos.'), 'error');
        photos = [...photos, ...picked].slice(0, 20);
        const wasVideo = !!file;
        file = null;
        $('[data-pick] span', f).textContent = t('Choose a video');
        drawPhotos();
        if (wasVideo || !editor) openEditor();
      };
    },
    onSubmit: async (f, api) => {
      if (photos.length) {
        const bar = $('.clip-progress', f);
        bar.hidden = false;
        const urls = [];
        let error = null;
        for (const [i, p] of photos.entries()) {
          const img = await readImage(p, 1600, { keepGifUnder: 0 }).catch(() => null);
          const r = img ? await req('clips:photo', { image: img.url }) : { error: 'That file is not a picture we can read.' };
          if (r.error) { error = `${i + 1}: ${t(r.error)}`; break; }
          urls.push(r.url);
          $('i', bar).style.width = Math.round(((i + 1) / photos.length) * 100) + '%';
        }
        const r = error ? { error } : await req('clips:photos:post', { photos: urls, caption: f.caption.value, ...(editor?.value().music ? { music: editor.value().music } : {}), ...audience() });
        bar.hidden = true;
        if (r.error) return { error: t(r.error) };
        toast(t(r.clip.status === 'approved' ? 'Posted.' : 'Posted. A moderator looks at it before it reaches the feed.'));
        editor?.stop();
        return void done?.();
      }
      if (!file) return { error: t('Choose a video or photos first.') };
      if (editor?.tooLong()) return { error: t('Clips can be up to {n} seconds long.', { n: maxSec }) + ' ' + t('Drag the two ends to keep only a part') };
      const bar = $('.clip-progress', f);
      bar.hidden = false;
      const r = await send(file, f.caption.value, (p) => { $('i', bar).style.width = Math.round(p * 100) + '%'; }, null, editor?.value());
      bar.hidden = true;
      if (r.error) return { error: t(r.error) };
      toast(t('Uploaded. We are converting it now; this can take a minute.'));
      editor?.stop();
      done?.();
    },
    onClose: () => { editor?.stop(); editor = null; },
  });
  m.el.querySelector('[data-efsane]')?.addEventListener('click', () => { m.close(); import('./app.js').then((a) => a.openSubTab?.()); });
  return m;
}

/** a part of a clip as a sticker: a square to drag over the picture, its size, where it starts, how long (up to 7 s) */
function clipToSticker(c) {
  const dur = Math.max(1, c.duration || 7);
  const st = { x: 0.5, y: 0.5, size: 1, start: 0, len: Math.min(7, Math.ceil(dur)) };
  modal({
    title: t('Turn into sticker'), submit: t('Make sticker'), cls: 'cs-modal',
    body: `<div class="cs-stage"><video src="${esc(c.mp4 || c.video)}" muted loop playsinline autoplay></video><div class="cs-box"></div></div>
      <p class="field-hint">${t('Drag the square over the part you want.')}</p>
      <label class="field-label">${t('Size')}</label><input type="range" data-cs="size" min="0.3" max="1" step="0.05" value="1">
      <label class="field-label">${t('Start')} <span data-cs-show="start">0</span> ${t('sec')}</label><input type="range" data-cs="start" min="0" max="${Math.max(0, dur - 1).toFixed(1)}" step="0.1" value="0">
      <label class="field-label">${t('Length')} <span data-cs-show="len">${st.len}</span> ${t('sec')}</label><input type="range" data-cs="len" min="1" max="${Math.min(7, Math.ceil(dur))}" step="0.5" value="${st.len}">
      <label class="field-label">${t('Sticker name')}</label><input class="input" name="name" maxlength="32" spellcheck="false" data-no-emoji>`,
    onOpen: (f) => {
      const v = $('video', f), box = $('.cs-box', f);
      const draw = () => {
        const w = v.clientWidth, h = v.clientHeight, side = Math.min(w, h) * st.size;
        box.style.cssText = `width:${side}px;height:${side}px;left:${v.offsetLeft + (w - side) * st.x}px;top:${v.offsetTop + (h - side) * st.y}px`;
      };
      v.addEventListener('loadedmetadata', draw);
      v.addEventListener('timeupdate', () => { if (v.currentTime < st.start || v.currentTime >= st.start + st.len) v.currentTime = st.start; });
      $$('[data-cs]', f).forEach((r) => { r.oninput = () => {
        st[r.dataset.cs] = Number(r.value);
        const show = $(`[data-cs-show="${r.dataset.cs}"]`, f);
        if (show) show.textContent = r.value;
        if (r.dataset.cs === 'start') v.currentTime = st.start;
        draw();
      }; });
      let drag = null;
      box.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, sx: st.x, sy: st.y }; box.setPointerCapture(e.pointerId); e.preventDefault(); });
      box.addEventListener('pointermove', (e) => {
        if (!drag) return;
        const side = Math.min(v.clientWidth, v.clientHeight) * st.size;
        const fw = v.clientWidth - side, fh = v.clientHeight - side;
        st.x = fw > 0 ? Math.max(0, Math.min(1, drag.sx + (e.clientX - drag.x) / fw)) : 0.5;
        st.y = fh > 0 ? Math.max(0, Math.min(1, drag.sy + (e.clientY - drag.y) / fh)) : 0.5;
        draw();
      });
      box.addEventListener('pointerup', () => { drag = null; });
    },
    onSubmit: async (f) => {
      const r = await req('clips:sticker', { id: c.id, ...st, name: f.name.value });
      if (r.error) return { error: t(r.error) };
      S.me.stickers = r.stickers;
      toast(t('Added to your stickers.'));
    },
  });
}

/** who can see a clip, while posting: the choice, and for "everyone except" the friends to leave out */
const AUDIENCES = [['', 'Everyone Can See This Clip'], ['friends', 'Only Friends Can See This Clip'], ['unlisted', 'On my profile only, not on the feed'], ['except', 'Everyone except people…']];
const audienceHTML = () => `<label class="field-label">${t('Who can see this')}</label>
  <select class="input" data-aud>${AUDIENCES.map(([v, label]) => `<option value="${v}">${esc(t(label))}</option>`).join('')}</select>
  <div class="aud-people" hidden><input class="input" data-aud-q autocomplete="off" placeholder="${esc(t('Search'))}">
    <div class="aud-list">${friendsList().map((u) => `<label class="aud-row" data-name="${esc(`${uname(u)} ${u.username}`.toLocaleLowerCase('tr'))}"><input type="checkbox" value="${u.id}">${avatar(u, 26, { frame: false })}<span data-nt>${esc(uname(u))}</span></label>`).join('') || `<div class="field-hint">${t('Add friends first.')}</div>`}</div></div>`;
function bindAudience(root) {
  const sel = $('[data-aud]', root), people = $('.aud-people', root);
  sel.onchange = () => { people.hidden = sel.value !== 'except'; };
  $('[data-aud-q]', root).oninput = (e) => { const q = e.target.value.trim().toLocaleLowerCase('tr'); $$('.aud-row', people).forEach((r) => { r.hidden = !r.dataset.name.includes(q); }); };
  return () => {
    if (sel.value === 'except') { const except = $$('input[type=checkbox]:checked', people).map((x) => x.value); return except.length ? { audience: 'except', except } : {}; }
    return sel.value ? { audience: sel.value } : {};
  };
}

/** length of a video file in seconds (0 when the browser can't tell: the server checks again anyway) */
function videoSeconds(file) {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    const url = URL.createObjectURL(file);
    const end = (n) => { URL.revokeObjectURL(url); resolve(n); };
    v.preload = 'metadata';
    v.onloadedmetadata = () => end(Number.isFinite(v.duration) ? v.duration : 0);
    v.onerror = () => end(0);
    setTimeout(() => end(0), 4000);
    v.src = url;
  });
}

/** the clip's headers (who, the caption, a tutorial, the editor's choices) */
function clipHeaders(caption, tutorial, edit) {
  const h = { Authorization: 'Bearer ' + lsGet('accord.token', ''), 'X-Clip-Caption': encodeURIComponent(customTokens(caption.trim().slice(0, 150))) };
  if (tutorial) h['X-Clip-Tutorial'] = encodeURIComponent(JSON.stringify(tutorial));
  if (edit && Object.keys(edit).length) h['X-Clip-Edit'] = encodeURIComponent(JSON.stringify(edit)); // (the editor's choices)
  return h;
}
/** one request with a progress bar: resolves { status, body } (status 0: it never got there) */
function xhr(method, url, headers, body, onProgress, timeout = 90e3) {
  return new Promise((resolve) => {
    const x = new XMLHttpRequest();
    x.open(method, url);
    for (const k in headers) x.setRequestHeader(k, headers[k]);
    if (onProgress) x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded); };
    x.onload = () => { let j = null; try { j = JSON.parse(x.responseText); } catch { /* the tunnel's own error page */ } resolve({ status: x.status, body: j }); };
    x.onerror = x.ontimeout = () => resolve({ status: 0, body: null });
    x.timeout = timeout; // (0: none)
    x.send(body ?? null);
  });
}

/** The video goes up in pieces of 8 MB, each a short request of its own: one long request for a whole long video
 * was cut off on the way (the tunnel allows about 100 seconds and 100 MB per request). A piece that fails is sent
 * again, from where the server got to. A server from before this: the whole video in one request, as before. */
async function send(file, caption, onProgress, tutorial = null, edit = null) {
  const head = clipHeaders(caption, tutorial, edit);
  const st = await xhr('POST', '/api/clips/upload/start', { ...head, 'X-Clip-Size': String(file.size) });
  if (st.status === 404 && !st.body?.error) return sendWhole(file, head, onProgress);
  if (!st.body?.id) return { error: st.body?.error || 'Could not reach the server.' };
  const { id, piece } = st.body;
  const auth = { Authorization: head.Authorization };
  let got = 0, tries = 0;
  while (got < file.size) {
    const part = file.slice(got, Math.min(file.size, got + piece));
    const r = await xhr('PUT', `/api/clips/upload/${id}?at=${got}`, { ...auth, 'Content-Type': 'application/octet-stream' }, part, (n) => onProgress((got + n) / file.size));
    if (r.status === 200 && Number.isFinite(r.body?.got)) { got = r.body.got; tries = 0; onProgress(got / file.size); continue; }
    if (r.status === 409 && Number.isFinite(r.body?.got)) { got = r.body.got; continue; } // (it got there after all, or a step behind)
    if (r.body?.error && r.status !== 500) return { error: r.body.error };
    if (++tries > 6) return { error: 'Could not reach the server.' };
    await new Promise((ok) => setTimeout(ok, Math.min(15e3, 1000 * 2 ** tries))); // (the connection dropped: wait a little, then on from where it got to)
  }
  for (let i = 0; i < 6; i++) {
    const r = await xhr('POST', `/api/clips/upload/${id}/finish`, auth);
    if (r.body?.clip || (r.body?.error && r.status !== 500)) return r.body;
    await new Promise((ok) => setTimeout(ok, 1500 * (i + 1)));
  }
  return { error: 'Could not reach the server.' };
}
/** the whole video in one request (a server from before pieces) */
async function sendWhole(file, head, onProgress) {
  const r = await xhr('POST', '/api/clips/upload', { ...head, 'Content-Type': 'application/octet-stream' }, file, (n) => onProgress(n / file.size), 0);
  return r.body || { error: 'Could not reach the server.' };
}

// ---------------------------------------------------------------- profile

/** fills the "Clips" tab of someone's full profile; a click opens the feed on that clip */
export async function fillProfileClips(pane, userId, open) {
  pane.innerHTML = `<div class="pf-empty">${t('Loading…')}</div>`;
  const r = await req('clips:of', { userId });
  if (r.private) return (pane.innerHTML = `<div class="pf-empty">${icon('lock', 18)} ${t('Their clips are private.')}</div>`);
  if (r.error || (!r.clips.length && !r.reposts?.length)) return (pane.innerHTML = `<div class="pf-empty">${t('No clips yet')}</div>`);
  const grid = (list, repost) => `<div class="pf-clips">${list.map((c) => `<button type="button" data-clip="${c.id}" ${repost ? `data-tip="${esc(uname(c.user))}"` : ''}><img src="${esc(c.thumb)}" alt="" loading="lazy">${repost && c.repostText ? `<em data-nt>${esc(c.repostText)}</em>` : ''}<span>${icon(repost ? 'repost' : 'heart', 12)} ${repost ? esc(uname(c.user)) : c.likes}</span></button>`).join('')}</div>`;
  pane.innerHTML = `${r.clips.length ? grid(r.clips) : ''}${r.reposts?.length ? `<h4>${t('Reposts')} — ${r.reposts.length}</h4>${grid(r.reposts, true)}` : ''}`;
  // a clip plays with the rest of that grid after it (their clips, or their reposts), not the normal feed;
  // Back returns to their profile, on this tab
  pane.onclick = (e) => {
    const b = e.target.closest('[data-clip]');
    if (!b) return;
    const reposts = !!b.closest('h4 ~ .pf-clips') && !!r.reposts?.some((c) => c.id === b.dataset.clip) && !r.clips.some((c) => c.id === b.dataset.clip);
    const name = uname(user(userId));
    startClipsAt(b.dataset.clip, {
      title: t(reposts ? "{name}'s reposts" : "{name}'s clips", { name }), clips: reposts ? r.reposts : r.clips,
      back: async () => { const root = $('#friends .clips'); if (root) { tab = 'feed'; drawBody(root); } (await import('./profile.js')).openFullProfile(userId, { tab: 'clips' }); },
    });
    open(b.dataset.clip);
  };
}

// ---------------------------------------------------------------- boosting a clip (server/clips.js BOOST_PLANS)
// A creator pays Dalga for their clip to be shown to more people. Boosted clips carry a "Boosted" label (paid promotion
// must say so). Not in the iPhone app: it can't sell anything outside Apple's in-app purchase.
// (not on iPhone; and not on ReTidl at all, server/lockdown.js noWave: no Wave, so no boosts. Read each time: S.me comes later)
const canBoostHere = () => window.accordMobile?.platform !== 'ios' && !S.me?.noWave;
/** under the creator's own clip: what a boost would do, or how the boost is going */
function boostNoteHTML(c) {
  if (c.user?.id !== S.me?.id) return '';
  if (c.boost) return `<small class="clip-boost-note on">${icon('rocket', 13)} ${t('Boosted: {n} of {m} people', { n: c.boost.n, m: c.boost.people })}</small>`;
  if (!c.canBoost || !canBoostHere()) return '';
  return `<button type="button" class="clip-boost-note" data-act="boost">${icon('rocket', 14)} <span>${t('This clip could have been way more popular if it was boosted.')} <b>${t('Boost it')}</b></span></button>`;
}
export async function openBoost(c, done, closed) {
  if (!canBoostHere()) return closed?.();
  const r = await req('clips:boost:plans', { id: c.id });
  if (r.error) { toast(t(r.error), 'error'); return closed?.(); }
  if (r.boost) { toast(t('Boosted: {n} of {m} people', { n: r.boost.n, m: r.boost.people })); return closed?.(); }
  // (the server's pricing: any number of people from `min`, each costing less the more there are; older servers: plans)
  const P = r.pricing || null;
  const units = (n) => (P ? Math.max(1, Math.ceil(P.base * Math.pow(n / 100, P.exp))) : Math.round((r.plans.find((x) => x.people === n)?.dalga || 0) * 10));
  const days = (n) => (P ? Math.min(P.daysMax, Math.max(P.days, P.days + Math.ceil((n - 1000) / P.daysPer))) : r.days);
  const presets = r.presets || r.plans.map((x) => x.people);
  const min = P?.min || presets[0];
  const dalgaText = (u) => (u / 10).toLocaleString(LOCALE, { maximumFractionDigits: 1 });
  const fmt = (n) => n.toLocaleString(LOCALE);
  let people = presets[1] || presets[0];
  // or as a share of its views so far: +50% = half as many people again (a clip with few views counts as 100)
  const base = Math.max(100, r.views || c.views || 0);
  const PCTS = [25, 50, 100, 200, 500];
  let mode = 'people', pct = 100;
  const fromPct = (x) => Math.max(min, Math.round((base * x) / 100 / 10) * 10);
  // the slider moves on a curve (more room for small numbers); the box takes any number
  const SL_MAX = 1000;
  const fromSlider = (v) => Math.max(min, Math.round(min * Math.pow(10000 / min, v / SL_MAX) / 10) * 10);
  const toSlider = (n) => Math.round((Math.log(Math.max(min, Math.min(10000, n)) / min) / Math.log(10000 / min)) * SL_MAX);
  const m = modal({
    title: 'Boost this clip', submit: 'Boost', cls: 'boost-modal', onClose: () => closed?.(),
    body: `<div class="bo-top">${c.thumb ? `<img class="bo-thumb" src="${esc(c.thumb)}" alt="">` : ''}<div>
        <b>${t('How many more people should see it?')}</b>
        <small>${t('It is shown in the Clips feed to people who haven’t seen it, once each.')}</small></div></div>
      ${P ? `<div class="bo-mode"><button type="button" data-bo-mode="people" class="on">${icon('person', 15)} ${t('People')}</button><button type="button" data-bo-mode="pct">% ${t('Percentage')}</button></div>` : ''}
      <div class="bo-people">
        <div class="bo-big"><input class="bo-num" type="number" inputmode="numeric" min="${min}" step="10" value="${people}" data-bo-num aria-label="${esc(t('People'))}"><span>${t('people')}</span></div>
        ${P ? `<input class="bo-slider" type="range" min="0" max="${SL_MAX}" value="${toSlider(people)}" data-bo-slider aria-label="${esc(t('People'))}">` : ''}
        <div class="bo-chips">${presets.map((n) => `<button type="button" data-bo-pick="${n}">${fmt(n)}</button>`).join('')}</div>
      </div>
      <div class="bo-pctbox" hidden>
        <div class="bo-big"><span class="bo-plus">+</span><input class="bo-num" type="number" inputmode="numeric" min="1" step="5" value="${pct}" data-bo-pct aria-label="${esc(t('Percentage'))}"><span>%</span></div>
        <div class="bo-chips">${PCTS.map((x) => `<button type="button" data-bo-pctpick="${x}">+${x}%</button>`).join('')}</div>
        <p class="bo-pctline" data-bo-pctline></p>
      </div>
      <div class="bo-sum">
        <div><small>${t('Price')}</small><b data-bo-price></b></div>
        <div><small>${t('Runs for up to')}</small><b data-bo-days></b></div>
        <div><small>${t('Each person')}</small><b data-bo-each></b></div>
      </div>
      <p class="bo-bal" data-bo-bal></p>
      <details class="bo-how"><summary>${t('How it works')}</summary><ul>
        <li>${t('Whatever it hasn’t reached by the end comes back to you as Dalga.')}</li>
        <li>${t('It carries a “Boosted” label for everyone while it is boosted.')}</li>
        <li>${t('If the clip is taken down for breaking the rules, the boost stops and nothing comes back.')}</li></ul></details>`,
    onOpen: (f) => {
      const num = f.querySelector('[data-bo-num]'), sl = f.querySelector('[data-bo-slider]');
      const draw = (from) => {
        const u = units(people);
        f.querySelector('[data-bo-price]').innerHTML = `${icon('wave', 16)} ${dalgaText(u)} Dalga`;
        f.querySelector('[data-bo-days]').textContent = t('{n} days', { n: days(people) });
        f.querySelector('[data-bo-each]').innerHTML = `${(u / 10 / people).toLocaleString(LOCALE, { maximumFractionDigits: 3 })} Dalga`;
        const left = r.balance - u / 10;
        f.querySelector('[data-bo-bal]').innerHTML = left >= 0
          ? t('You have {n} Dalga, {m} left after this.', { n: dalgaText(r.balance * 10), m: dalgaText(left * 10) })
          : `<span class="bo-short">${t('You have {n} Dalga: {m} more needed.', { n: dalgaText(r.balance * 10), m: dalgaText(-left * 10) })}</span> <a href="#" data-get-dalga>${t('Get more Dalga')}</a>`;
        f.querySelectorAll('[data-bo-pick]').forEach((x) => x.classList.toggle('on', +x.dataset.boPick === people));
        if (from !== 'num') num.value = people;
        if (sl && from !== 'slider') sl.value = toSlider(people);
        f.querySelectorAll('[data-bo-pctpick]').forEach((x) => x.classList.toggle('on', +x.dataset.boPctpick === pct && mode === 'pct'));
        const line = f.querySelector('[data-bo-pctline]');
        if (line) line.innerHTML = t('{p} more views than its {v} so far: about {n} more people.', { p: `<b>+${pct}%</b>`, v: fmt(r.views || c.views || 0), n: `<b>${fmt(people)}</b>` });
      };
      const pctIn = f.querySelector('[data-bo-pct]');
      const setPct = (x, from) => { pct = Math.max(1, Math.round(x) || 1); people = fromPct(pct); if (from !== 'pct') pctIn.value = pct; draw(); };
      pctIn?.addEventListener('input', () => { const x = Math.round(Number(pctIn.value)); if (x >= 1) setPct(x, 'pct'); });
      f.querySelectorAll('[data-bo-mode]').forEach((b) => b.addEventListener('click', () => {
        mode = b.dataset.boMode;
        f.querySelectorAll('[data-bo-mode]').forEach((x) => x.classList.toggle('on', x === b));
        f.querySelector('.bo-people').hidden = mode !== 'people';
        f.querySelector('.bo-pctbox').hidden = mode !== 'pct';
        if (mode === 'pct') setPct(pct); else draw();
      }));
      num.addEventListener('input', () => { const n = Math.round(Number(num.value)); if (n >= min) { people = n; draw('num'); } });
      num.addEventListener('change', () => { people = Math.max(min, Math.round(Number(num.value)) || min); draw(); });
      sl?.addEventListener('input', () => { people = fromSlider(+sl.value); draw('slider'); });
      f.addEventListener('click', (e) => {
        const b = e.target.closest('[data-bo-pick]');
        if (b) { people = +b.dataset.boPick; draw(); }
        const pp = e.target.closest('[data-bo-pctpick]');
        if (pp) setPct(+pp.dataset.boPctpick);
        if (e.target.closest('[data-get-dalga]')) { e.preventDefault(); m.close(); import('./app.js').then((a) => a.openDalgaTab()); }
      });
      draw();
    },
    onSubmit: async () => {
      if (people < min) return { error: t('Choose at least {n} people.', { n: min }) };
      if (units(people) / 10 > r.balance) return { error: t('You do not have enough Dalga.') };
      const x = await req('clips:boost', P ? { id: c.id, people } : { id: c.id, plan: r.plans.find((p) => p.people === people)?.key });
      if (x.error) return { error: t(x.error) };
      toast(t('Boosted! It starts showing to more people now.'));
      done?.(x.clip);
    },
  });
}

/** The full-screen "boost it" pop-up: at most every 3 days (the server decides), for a creator with a live clip that
 * isn't boosted. `clip`: from clips:boost:promo; the phone app's Yerel look opens it as a web screen ('boost-promo')
 * and gives only its id. `closed`: when it goes away. */
export async function boostPromo(clip = null, closed = null) {
  if (!canBoostHere()) return closed?.();
  let c = clip;
  if (!c) {
    const r = await req('clips:boost:promo');
    c = r.clip;
  }
  if (!c) return closed?.();
  const m = modal({
    cls: 'boost-promo', footer: false,
    body: `<div class="bp">
      <div class="bp-clip">${c.thumb ? `<img src="${esc(c.thumb)}" alt="">` : ''}<span class="clip-boosted">${icon('rocket', 11)} ${t('Boosted')}</span></div>
      <div class="bp-text">
        <div class="bp-rocket">${icon('rocket', 44)}</div>
        <h2>${t('This clip could have been way more popular if it was boosted.')}</h2>
        <p>${t('Boost it and it is shown in the Clips feed to people who haven’t seen it yet. 100 people for 2 Dalga.')}</p>
        <ul><li>${icon('check', 16)} ${t('As many more people as you want')}</li><li>${icon('check', 16)} ${t('Whatever it doesn’t reach comes back')}</li><li>${icon('check', 16)} ${t('Shown with a small “Boosted” label')}</li></ul>
        <button type="button" class="btn btn-brand bp-go" data-bp-go>${icon('rocket', 18)} ${t('Boost it')}</button>
        <button type="button" class="btn-link bp-later" data-bp-later>${t('Not now')}</button>
      </div></div>`,
    onClose: () => closed?.(),
  });
  m.el.addEventListener('click', (e) => {
    if (e.target.closest('[data-bp-later]')) return m.close();
    if (e.target.closest('[data-bp-go]')) {
      const done = closed;
      closed = null; // (the boost window says when it closes instead)
      m.close();
      setTimeout(() => openBoost(c, null, () => done?.()), 150);
    }
  });
}

/** Before posting photos as a clip: one big warning that can't be skipped for 8 seconds (photo clips are shown to
 * fewer people, server/clips.js PHOTO_DOWNGRADE). "Post on UnReads" works at once; posting as a clip anyway (or going
 * back) only once the 8 seconds are over. 'clip', 'unreads', or null (back). */
const UR_LOGO = '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 4C12.4 4 4 12.2 4 23.4c0 6 2.5 11 6.6 14.4L9 44l7.4-3.4c2.4.8 4.9 1.2 7.6 1.2 11.6 0 20-8.2 20-19.4S35.6 4 24 4Z" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linejoin="round"/><path d="M15.5 17v8.2c0 3.6 2.4 5.8 5.6 5.8s5.6-2.2 5.6-5.8V17M31.5 31V22.5c0-3 1.7-4.9 4.6-4.9" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/></svg>';
const PHOTO_WARN_S = 8;
async function photoWarnings() {
  return new Promise((resolve) => {
    let answer = null, left = PHOTO_WARN_S;
    const w = modal({
      cls: 'photo-warn', footer: false, locked: true,
      body: `<div class="pw">
        <div class="pw-alert">${icon('warning', 34)}</div>
        <h2>${esc(t('Your post will be downgraded'))}</h2>
        <p class="pw-big">${esc(t('This post will be downgraded in views automatically by the algorithm and will be shown to fewer people. Post inside UnReads to not get downgraded.'))}</p>
        <div class="pw-vs"><div><span>${UR_LOGO} UnReads</span><i class="pw-bar big"></i><small>${esc(t('More views'))}</small></div><div><span>${icon('clips', 15)} ${esc(t('Clip'))}</span><i class="pw-bar"></i><small>${esc(t('Fewer views'))}</small></div></div>
        <button type="button" class="pw-ur" data-pw-ur>${UR_LOGO} ${esc(t('Post on UnReads'))}</button>
        <div class="pw-timer"><i style="animation-duration:${PHOTO_WARN_S}s"></i></div>
        <div class="pw-foot"><button type="button" class="pw-back" data-pw-back disabled>${esc(t('Back'))}</button>
          <button type="button" class="pw-clip" data-pw-clip disabled>${esc(t('Post as a clip anyway'))} <b data-pw-left>(${left})</b></button></div>
      </div>`,
      onOpen: (f) => {
        const tick = setInterval(() => {
          left--;
          const n = f.querySelector('[data-pw-left]');
          if (left > 0) { if (n) n.textContent = `(${left})`; return; }
          clearInterval(tick);
          n?.remove();
          f.querySelectorAll('[data-pw-back], [data-pw-clip]').forEach((b) => { b.disabled = false; });
          w.unlock();
        }, 1000);
        f.addEventListener('click', (e) => {
          if (e.target.closest('[data-pw-ur]')) { clearInterval(tick); answer = 'unreads'; w.unlock(); w.close(); }
          else if (left > 0) return;
          else if (e.target.closest('[data-pw-clip]')) { answer = 'clip'; w.close(); }
          else if (e.target.closest('[data-pw-back]')) w.close();
        });
      },
      onClose: () => resolve(answer),
    });
  });
}
