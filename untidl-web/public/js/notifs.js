// Home → Notifications: likes, reposts and comments on your clips, answers to your comments, friend requests,
// profile and story likes, mentions, and what happened to the clips you sent (server/notifs.js).
// The same thing done by several people to the same clip comes as one row ("Ali, Can and 3 others liked your clip").
import { S, uname, tickHTML } from './state.js';
import { req } from './net.js';
import { $, esc, avatar } from './util.js';
import { icon } from './icons.js';
import { t, LOCALE } from './i18n.js';
import { emo } from './markdown.js';

let items = [];
let filter = 'all';
let page = null;

const GROUPS = new Set(['clip_like', 'clip_repost', 'comment_like', 'story_like', 'follow']); // (several people: one row)
const KIND = {
  clip_like: { ic: 'heart', cls: 'pink', one: 'liked your clip', many: 'liked your clip' },
  clip_repost: { ic: 'repost', cls: 'green', one: 'reposted your clip', many: 'reposted your clip' },
  clip_comment: { ic: 'comment', cls: 'blue', one: 'commented on your clip' },
  comment_reply: { ic: 'reply', cls: 'blue', one: 'replied to your comment' },
  comment_like: { ic: 'heart', cls: 'pink', one: 'liked your comment', many: 'liked your comment' },
  clip_approved: { ic: 'check', cls: 'green', one: 'Your clip is now public' },
  creator_prize: { ic: 'trophy', cls: 'gold', one: 'You won a Clip of the Week prize!' },
  creator_milestone: { ic: 'star', cls: 'blue', one: 'Your clip reached a milestone!' },
  clip_rejected: { ic: 'warning', cls: 'red', one: 'Your clip was not approved' },
  friend_request: { ic: 'personAdd', cls: 'brand', one: 'sent you a friend request' },
  friend_accept: { ic: 'friends', cls: 'brand', one: 'accepted your friend request' },
  irl_like: { ic: 'heart', cls: 'red', one: 'liked your IRL photos' },
  rs_like: { ic: 'heart', cls: 'red', one: 'liked your pin' },
  rs_save: { ic: 'pin', cls: 'brand', one: 'saved your pin' },
  rs_comment: { ic: 'comment', cls: 'blue', one: 'commented on your pin' },
  art_like: { ic: 'heart', cls: 'pink', one: 'liked your art' },
  art_comment: { ic: 'comment', cls: 'blue', one: 'commented on your art' },
  art_repost: { ic: 'repost', cls: 'green', one: 'reposted your art' },
  art_order: { ic: 'palette', cls: 'brand', one: 'ordered a commission from you' },
  art_delivered: { ic: 'palette', cls: 'green', one: 'delivered your commission' },
  art_paid: { ic: 'wave', cls: 'green', one: 'accepted your commission. The Dalga is yours!' },
  art_refund: { ic: 'wave', cls: 'blue', one: 'Your Dalga for a commission came back' },
  art_disputed: { ic: 'flag', cls: 'red', one: 'reported your commission as not completed' },
  irl_comment: { ic: 'comment', cls: 'blue', one: 'commented on your IRL photos' },
  ft_match: { ic: 'friends', cls: 'brand', one: 'is your friend now: you found each other on FriendTidl!' },
  profile_like: { ic: 'thumbUp', cls: 'pink', one: 'liked your profile' },
  story_like: { ic: 'heart', cls: 'pink', one: 'liked your story', many: 'liked your story' },
  story_mention: { ic: 'at', cls: 'blue', one: 'mentioned you in their story' },
  clip_mention: { ic: 'at', cls: 'blue', one: 'tagged you in their clip' },
  clip_censored: { ic: 'eye', cls: 'brand', one: 'Your clip is public, with some parts censored' },
  mod_of_month: { ic: 'star', cls: 'brand', one: "You're the Best Mod of the Month! The badge is on your profile until the month ends." },
  follow: { ic: 'personAdd', cls: 'green', one: 'started following you', many: 'started following you' },
  live: { ic: 'video', cls: 'red', one: 'is LIVE now' },
  lives_open: { ic: 'video', cls: 'red', one: 'LIVE is here! You got {n} Dalga for waiting.' },
  unreads_activity: { ic: 'chat', cls: 'brand', one: 'You have {n} new UnReads notifications' },
  bio_mention: { ic: 'at', cls: 'blue', one: 'tagged you in their bio' },
  // the Kingdom of ReTidl (server/kingdom.js)
  kd_propose: { ic: 'ring', cls: 'pink', one: 'proposed to you in the Kingdom of ReTidl', kd: 'family' },
  kd_yes: { ic: 'ring', cls: 'pink', one: 'said yes to your proposal! It now waits for the royal stamp.', kd: 'family' },
  kd_no: { ic: 'ring', cls: 'red', one: 'declined your proposal', kd: 'family' },
  kd_married: { ic: 'heart', cls: 'pink', one: 'is now married to you. Your marriage certificate is ready.', kd: 'family' },
  kd_divorce: { ic: 'heart', cls: 'red', one: 'ended your marriage', kd: 'family' },
  kd_adopt_ask: { ic: 'friends', cls: 'gold', one: 'wants to adopt you in the Kingdom of ReTidl', kd: 'family' },
  kd_adopt_yes: { ic: 'friends', cls: 'gold', one: 'said yes to being adopted! It now waits for the royal stamp.', kd: 'family' },
  kd_adopt_no: { ic: 'friends', cls: 'red', one: 'declined your adoption request', kd: 'family' },
  kd_parent: { ic: 'friends', cls: 'gold', one: 'is now your parent in the Kingdom of ReTidl', kd: 'family' },
  kd_child: { ic: 'friends', cls: 'gold', one: 'is now your child in the Kingdom of ReTidl', kd: 'family' },
  kd_left: { ic: 'friends', cls: 'red', one: 'left your family', kd: 'family' },
  kd_adoption_ok: { ic: 'friends', cls: 'gold', one: 'Your adoption was stamped. Welcome to the family!', kd: 'family' },
  kd_adoption_no: { ic: 'crown', cls: 'red', one: 'Your adoption application was not accepted.', kd: 'family' },
  kd_marriage_no: { ic: 'crown', cls: 'red', one: 'Your marriage was not accepted.', kd: 'family' },
  kd_invite: { ic: 'crown', cls: 'gold', one: 'invited you to the Kingdom of ReTidl! You can now apply for a Royal guest visa.', kd: 'visa' },
  kd_visa_ok: { ic: 'crown', cls: 'gold', one: 'Your visa was approved and stamped!', kd: 'visa' },
  kd_visa_no: { ic: 'crown', cls: 'red', one: 'Your visa application was not accepted.', kd: 'visa' },
  kd_citizen_ok: { ic: 'crown', cls: 'gold', one: 'Welcome, citizen! Your citizenship was approved and stamped.', kd: 'citizen' },
  kd_citizen_no: { ic: 'crown', cls: 'red', one: 'Your citizenship application was not accepted.', kd: 'citizen' },
};
const FILTERS = [['all', 'All'], ['clips', 'Clips'], ['friends', 'Friends'], ['mentions', 'Mentions']];
const inFilter = (n) => filter === 'all'
  || (filter === 'clips' && /^(clip_|comment_)/.test(n.kind))
  || (filter === 'friends' && /^(friend_|profile_|follow)/.test(n.kind))
  || (filter === 'mentions' && /(mention|reply|comment)$/.test(n.kind) && n.kind !== 'comment_like');

/** the page (friends.js) */
export async function renderNotifsPage(section) {
  page = section;
  section.innerHTML = `<div class="nt-page"><div class="nt-filters">${FILTERS.map(([k, l]) => `<button class="nt-chip ${k === filter ? 'on' : ''}" data-filter="${k}">${esc(t(l))}</button>`).join('')}</div><div class="nt-list"><div class="nt-empty">${esc(t('Loading…'))}</div></div></div>`;
  section.onclick = onClick;
  import('./livesoon.js').then((m) => m.liveAd($('.nt-page', section), 'notifs')); // (lives: the ad)
  const r = await req('notifs:list');
  if (page !== section || !section.isConnected) return;
  items = r.items || [];
  draw();
  seen();
}

function seen() {
  if (!S.notifUnread) return;
  S.notifUnread = 0;
  req('notifs:seen');
  import('./app.js').then((m) => m.renderSidebar());
}

// rows: grouped by day, likes / reposts on the same thing by several people put together
function rows() {
  const out = [];
  for (const n of items.filter(inFilter)) {
    const prev = out[out.length - 1];
    const key = GROUPS.has(n.kind) ? `${n.kind}:${n.clip?.id || ''}:${n.comment || ''}:${n.story || ''}` : null;
    if (key && prev?.key === key && prev.at - n.at < 3 * 86400e3) { if (n.user && !prev.users.some((u) => u.id === n.user.id)) prev.users.push(n.user); prev.unread ||= n.unread; continue; }
    out.push({ ...n, key, users: n.user ? [n.user] : [] });
  }
  return out;
}
function dayOf(at) {
  const d = new Date(at), now = new Date();
  const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(now) - start(d)) / 86400e3);
  return days === 0 ? t('Today') : days === 1 ? t('Yesterday') : days < 7 ? t('This week') : t('Earlier');
}
const ago = (at) => {
  const s = Math.max(1, Math.round((Date.now() - at) / 1000));
  if (s < 60) return t('now');
  if (s < 3600) return t('{n}m', { n: Math.floor(s / 60) });
  if (s < 86400) return t('{n}h', { n: Math.floor(s / 3600) });
  if (s < 7 * 86400) return t('{n}d', { n: Math.floor(s / 86400) });
  return new Date(at).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' });
};
function who(users) {
  const name = (u) => `<b data-nt>${esc(uname(u))}${tickHTML(u)}</b>`;
  if (users.length === 1) return name(users[0]);
  if (users.length === 2) return t('{a} and {b}', { a: name(users[0]), b: name(users[1]) });
  return t('{a}, {b} and {n} others', { a: name(users[0]), b: name(users[1]), n: users.length - 2 });
}

function rowHTML(r) {
  const k = KIND[r.kind] || { ic: 'bell', cls: 'brand', one: '' };
  const pics = r.users.length
    ? `<div class="nt-avs ${r.users.length > 1 ? 'many' : ''}">${r.users.slice(0, 3).map((u) => avatar(u, 40, { frame: false })).join('')}</div>`
    : `<div class="nt-avs"><span class="nt-sys">${icon(r.kind?.startsWith('kd_') ? 'crown' : 'clips', 22)}</span></div>`;
  const what = r.users.length ? `${who(r.users)} ${esc(t(r.users.length > 1 && k.many ? k.many : k.one))}` : `<b>${esc(t(k.one, { n: r.text || '' }))}</b>`;
  const quote = r.text && !['clip_approved', 'unreads_activity', 'lives_open'].includes(r.kind) ? `<div class="nt-quote" data-nt>${emo(esc(r.text))}</div>` : '';
  const thumb = r.clip ? (r.clip.gone ? `<span class="nt-thumb gone">${icon('clips', 18)}</span>` : `<img class="nt-thumb" src="${esc(r.clip.thumb)}" alt="" loading="lazy">`) : '';
  const req = r.kind === 'friend_request' && S.rels?.[r.users[0]?.id] === 'incoming'
    ? `<div class="nt-acts"><button class="btn btn-brand btn-sm" data-accept="${esc(r.users[0].id)}">${esc(t('Accept'))}</button><button class="btn btn-grey btn-sm" data-decline="${esc(r.users[0].id)}">${esc(t('Ignore'))}</button></div>` : '';
  return `<div class="nt-row ${r.unread ? 'unread' : ''}" data-open="${esc(r.id)}">
    ${pics}<span class="nt-badge ${k.cls}">${icon(k.ic, 12)}</span>
    <div class="nt-text"><div>${what} <span class="nt-time">${esc(ago(r.at))}</span></div>${quote}${req}</div>
    ${thumb}
  </div>`;
}

function draw() {
  const list = page && $('.nt-list', page);
  if (!list) return;
  page.querySelectorAll('.nt-chip').forEach((b) => b.classList.toggle('on', b.dataset.filter === filter));
  const rs = rows();
  if (!rs.length) {
    list.innerHTML = `<div class="nt-empty"><div class="nt-empty-art">${icon('bell', 56)}</div><b>${esc(t('Nothing here yet'))}</b><p>${esc(t('When people like, repost or comment on your clips, send you friend requests or mention you, it shows up here.'))}</p></div>`;
    return;
  }
  let html = '', day = '';
  for (const r of rs) {
    const d = dayOf(r.at);
    if (d !== day) { html += `<h3 class="nt-day">${esc(d)}</h3>`; day = d; }
    html += rowHTML(r);
  }
  list.innerHTML = html;
  list._rows = rs;
}

async function onClick(e) {
  const chip = e.target.closest('[data-filter]');
  if (chip) { filter = chip.dataset.filter; return draw(); }
  const acc = e.target.closest('[data-accept]'), dec = e.target.closest('[data-decline]');
  if (acc || dec) {
    e.stopPropagation();
    await req(acc ? 'friend:accept' : 'friend:remove', { userId: (acc || dec).dataset[acc ? 'accept' : 'decline'] });
    return setTimeout(draw, 300);
  }
  const row = e.target.closest('[data-open]');
  if (!row) return;
  const r = $('.nt-list', page)?._rows?.find((x) => x.id === row.dataset.open);
  if (!r) return;
  const app = await import('./app.js');
  if (KIND[r.kind]?.kd) return app.openKingdom(KIND[r.kind].kd);
  if (r.kind === 'live' && r.live) return import('./lives.js').then((m) => m.openLive(r.live));
  if (r.kind === 'lives_open') return import('./livesoon.js').then((m) => m.openLivesTab());
  if (r.kind?.startsWith('rs_')) return import('./respace.js').then((m) => m.openRespace(r.pin ? { pin: r.pin } : {}));
  if (['art_like', 'art_comment', 'art_repost'].includes(r.kind)) return import('./art.js').then((m) => m.openArtPage(S.me.id));
  if (r.kind?.startsWith('art_')) return import('./art.js').then((m) => m.openArtOrders());
  if (r.kind === 'unreads_activity') return import('./unreads.js').then((m) => m.openUnreads({ tab: 'activity' }));
  if (r.kind?.startsWith('creator_')) return;
  if (r.kind === 'clip_rejected') return import('./settings.js').then((m) => m.openSettings('tickets'));
  if (r.clip && !r.clip.gone) return app.openClipsTab(r.clip.id);
  if (r.kind === 'friend_request') { S.view.friendsTab = 'pending'; return app.navigate('@me', null); }
  if (r.kind === 'story_mention' && r.users[0]) return import('./stories.js').then((m) => m.openStories?.(r.users[0].id));
  if (r.users[0]) return import('./actions.js').then((m) => m.showProfile(r.users[0].id));
}

// ---- live: a new notification (or one taken back) while the app is open
export function onNotif(d) {
  S.notifUnread = d.unread ?? S.notifUnread;
  if (d.item && !(page?.isConnected && S.view.friendsTab === 'notifs')) popNotif(d.item);
  if (d.item && page?.isConnected && S.view.friendsTab === 'notifs') {
    items.unshift(d.item);
    draw();
    seen();
  }
}
/** a new notification, as a card for a few seconds (a phone's app shows its own: components/NotifBanner.js) */
const pops = [];
function popNotif(n) {
  if (window.accordMobile?.shell === 'native' || window.accordMobile?.shell === 'page' || document.hidden) return;
  const r = { ...n, users: n.user ? [n.user] : [] };
  let box = document.getElementById('nt-pops');
  if (!box) { box = document.createElement('div'); box.id = 'nt-pops'; document.body.append(box); }
  const el = document.createElement('div');
  el.className = 'nt-pop';
  el.innerHTML = rowHTML(r) + `<button class="nt-pop-x" aria-label="${esc(t('Close'))}">${icon('close', 14)}</button><span class="nt-pop-bar"></span>`;
  box.append(el);
  pops.push(el);
  while (pops.length > 3) pops.shift().remove();
  const gone = () => { el.classList.add('out'); setTimeout(() => { el.remove(); const i = pops.indexOf(el); if (i >= 0) pops.splice(i, 1); }, 220); };
  let timer = setTimeout(gone, 6000);
  el.onmouseenter = () => { clearTimeout(timer); el.classList.add('held'); };
  el.onmouseleave = () => { el.classList.remove('held'); timer = setTimeout(gone, 2500); };
  el.onclick = async (e) => {
    gone();
    if (e.target.closest('.nt-pop-x')) return;
    if (e.target.closest('[data-accept], [data-decline]')) return onClick.call(null, e);
    const app = await import('./app.js');
    if (r.kind === 'live' && r.live) return import('./lives.js').then((m) => m.openLive(r.live));
    if (r.kind?.startsWith('rs_')) return import('./respace.js').then((m) => m.openRespace(r.pin ? { pin: r.pin } : {}));
  if (['art_like', 'art_comment', 'art_repost'].includes(r.kind)) return import('./art.js').then((m) => m.openArtPage(S.me.id));
  if (r.kind?.startsWith('art_')) return import('./art.js').then((m) => m.openArtOrders());
  if (r.kind === 'unreads_activity') return import('./unreads.js').then((m) => m.openUnreads({ tab: 'activity' }));
    if (r.kind?.startsWith('creator_')) return;
    if (r.kind === 'clip_rejected') return import('./settings.js').then((m) => m.openSettings('tickets'));
    if (r.clip && !r.clip.gone) return app.openClipsTab(r.clip.id);
    if (r.kind === 'friend_request') { S.view.friendsTab = 'pending'; return app.navigate('@me', null); }
    if (r.users[0]) return import('./actions.js').then((m) => m.showProfile(r.users[0].id));
  };
}
export function onNotifRemove(d) {
  S.notifUnread = d.unread ?? S.notifUnread;
  items = items.filter((n) => n.id !== d.id);
  if (page?.isConnected) draw();
}
