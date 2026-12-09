// User profiles: popouts, own-profile popout with status/account menu, full profile modal,
// DM side panel. Includes pronouns, profile tag, badges, custom status bubble, bio,
// game collection and a banner colour sampled from the avatar.
import { S, user, uname, nameAttrs, nameHTML } from './state.js';
import { avatarUri as ftUri } from './ftavatar.js';
import { activityCardHTML } from './activity.js';
import { req } from './net.js';
import { $, $$, h, esc, avatar, monthDay, STATUS_LABEL, copy, lsGet, lsSet, toast, sized } from './util.js';
import { icon } from './icons.js';
import { md, emo, plainEmoji } from './markdown.js';
import { popout, closePopout, modal, menuAt } from './ui.js';
import { can, rolesOf, rank, roleRank, outranks } from './perms.js';
import { t, LOCALE } from './i18n.js';
import { socialsHTML } from './socials.js';

// ---------------------------------------------------------------- badges

const supLabel = (name, u) => (u.supSince ? `${name} · ${t('supporter since {date}', { date: new Date(u.supSince).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) })}` : name);
export const BADGES = {
  verified: { label: 'Verified', icon: 'verified', color: '#4ea4ff' },
  // supporter tiers (bronze, silver, gold); the tip says since when
  sup1: { label: (u) => supLabel('Tide Basic', u), icon: 'heart', color: '#cd7f32' },
  sup2: { label: (u) => supLabel('Tide Plus', u), icon: 'heart', color: '#c0c7d1' },
  sup3: { label: (u) => supLabel('Tide Pro', u), icon: 'crown', color: '#ffd24a' },
  founder: { label: 'ReTidl Founder', icon: 'crown', color: '#f0b232' },
  mod: { label: 'ReTidl Moderator', icon: 'shield', color: '#8b5cf6' },
  modmonth: { label: () => `${t('Best Mod of the Month')} · ${new Date().toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}`, icon: 'star', color: '#ffb300' }, // (one moderator a month, picked by the founder)
  ambassador: { label: 'ReTidl Ambassador', icon: 'megaphone', color: '#f0883e' },
  invited: { label: (u) => (u.invitedBy ? t("Joined via {name}'s Ambassador Code", { name: u.invitedBy }) : t('Joined via an Ambassador Code')), icon: 'id', color: '#4ea4ff' },
  early: { label: (u) => (u.earlyNo ? `${t('Early Supporter')} — ${u.earlyNo}/50` : t('Early Supporter')), icon: 'sparkle', color: '#a78bfa' }, // which of the 50 spots this person holds
  owner: { label: 'Server Owner', icon: 'gem', color: '#f47fff' },
  guide: { label: 'Guide', icon: 'compass', color: '#2bc4b6' },
  pride: { label: 'Prideful', emoji: '1f308', color: '#ff6bd6' }, // (a rainbow, the emoji itself)
  nominated: { label: "ReTidl's Pick", icon: 'star', color: '#ff9f1a' }, // (someone ReTidl loves: given by staff)
  // donated to ReTidl: the colour climbs with the amount (blue → teal → green → violet → pink → orange → gold)
  donor: { label: (u) => t('Donated {n} ₺ to ReTidl', { n: new Intl.NumberFormat(LOCALE).format(u.donated || 0) }), icon: 'heart', color: (u) => donorColor(u.donated || 0) },
  social: { label: 'Social Butterfly', icon: 'friends', color: '#3ba55c' },
  gamer: { label: 'Collector', icon: 'gamepad', color: '#00a8fc' },
};
/** Blue check next to the name of verified accounts. */
const verifiedOnly = (u, size = 16) => (u?.badges?.includes('verified') ? `<span class="verified-mark" data-tip="Verified">${icon('verified', size)}</span>` : '') + (u?.badges?.includes('mod') ? `<span class="verified-mark mod-mark" data-tip="ReTidl Moderator">${icon('shield', size)}</span>` : '');
/** The supporter badge (bronze, silver or gold) as a small mark beside a name. */
export const supMark = (u, size = 16) => {
  const k = (u?.badges || []).find((b) => /^sup[123]$/.test(b));
  return k ? `<span class="sup-mark" style="color:${BADGES[k].color}" data-tip="${esc(BADGES[k].label(u))}">${icon(BADGES[k].icon, size)}</span>` : '';
};
/** the marks that sit right after someone's name: the blue check, then the supporter badge */
export const verifiedMark = (u, size = 16) => verifiedOnly(u, size) + supMark(u, size);
const DONOR_STEPS = [[2500, 46], [1000, 24], [500, 325], [250, 275], [100, 140], [50, 172], [0, 205]]; // [from ₺, hue]
const donorColor = (n) => `hsl(${DONOR_STEPS.find(([from]) => n >= from)[1]} 88% 62%)`;
const badgesHTML = (u, size = 22) =>
  (u.badges || []).filter((b) => BADGES[b]).map((b) => `<span class="pf-badge ${b === 'donor' ? 'pf-donor' : ''}" data-tip="${esc(typeof BADGES[b].label === 'function' ? BADGES[b].label(u) : t(BADGES[b].label))}" style="color:${typeof BADGES[b].color === 'function' ? BADGES[b].color(u) : BADGES[b].color}">${BADGES[b].emoji ? `<img class="pf-badge-emoji" src="/twemoji/${BADGES[b].emoji}.svg" alt="" draggable="false" style="width:${size - 4}px;height:${size - 4}px">` : icon(BADGES[b].icon, size - 4)}</span>`).join('');

// ---------------------------------------------------------------- banner colour from avatar

const tones = new Map();
function tone(url) {
  if (!url) return null;
  if (tones.has(url)) return tones.get(url);
  tones.set(url, null);
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 24;
      const cx = cv.getContext('2d', { willReadFrequently: true });
      cx.drawImage(img, 0, 0, 24, 24);
      const px = cx.getImageData(0, 0, 24, 24).data;
      const bins = new Map();
      for (let i = 0; i < px.length; i += 4) {
        if (px[i + 3] < 200) continue;
        const key = (px[i] >> 4) << 8 | (px[i + 1] >> 4) << 4 | (px[i + 2] >> 4);
        const b = bins.get(key) || { n: 0, r: 0, g: 0, b: 0 };
        b.n++; b.r += px[i]; b.g += px[i + 1]; b.b += px[i + 2];
        bins.set(key, b);
      }
      const best = [...bins.values()].sort((a, b) => b.n - a.n)[0];
      if (!best) return;
      const c = `rgb(${Math.round(best.r / best.n)}, ${Math.round(best.g / best.n)}, ${Math.round(best.b / best.n)})`;
      tones.set(url, c);
      $$('[data-tone]').forEach((el) => { if (el.dataset.tone === url) el.style.setProperty('--banner', c); });
    } catch {}
  };
  img.src = url;
  return null;
}
/** profile colours: the class and the two colours for a profile card (nothing when the person has not chosen any) */
export const themeCls = (u) => (u.themeColors ? 'themed' : '') + (/^[a-z]+$/.test(u.profileEffect || '') ? ` fx fx-${u.profileEffect}` : ''); // (+ the moving effect of an Tide Pro member)
export const themeStyle = (u) => (u.themeColors ? `style="--pf1:${esc(u.themeColors[0])};--pf2:${esc(u.themeColors[1])}"` : '');
export const bannerColor = (u) => u.bannerColor || tone(u.avatar) || u.avatarColor || '#8b5cf6';

// ---------------------------------------------------------------- building blocks

// A banner picture is loaded when its banner is shown (data-banner-src). On a phone the profile panel of a DM is a
// drawer drawn hidden off to the side: it used to download (and play) every DM partner's banner, often a big GIF,
// without anyone opening it. There the banner waits until the drawer is opened (body.drawer-open).
function bannerHTML(u, cls = '', small = true) {
  const src = u.banner ? esc(small ? sized(u.banner, 'banner') : u.banner) : '';
  return `<div class="pf-banner ${u.banner ? 'has-img' : ''} ${cls}" style="--banner:${esc(bannerColor(u))}" ${src ? `data-banner-src="${src}"` : ''} ${!u.bannerColor && !u.banner && u.avatar ? `data-tone="${esc(u.avatar)}"` : ''}></div>`;
}
const inClosedDrawer = (el) => document.body.classList.contains('mobile') && !document.body.classList.contains('drawer-open') && el.closest('#side-panel');
const showBanner = (el) => { if (!el.style.backgroundImage) el.style.backgroundImage = `url('${el.dataset.bannerSrc}')`; };
const watchBanners = (root) => {
  if (!root.querySelector) return;
  const found = root.matches('[data-banner-src]') ? [root] : [];
  if (root.firstElementChild && root.querySelector('[data-banner-src]')) found.push(...root.querySelectorAll('[data-banner-src]'));
  for (const el of found) if (!inClosedDrawer(el)) showBanner(el);
};
new MutationObserver((muts) => { for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1) watchBanners(n); })
  .observe(document.documentElement, { childList: true, subtree: true });
// the drawer opened: its banner now
new MutationObserver(() => { if (document.body.classList.contains('drawer-open')) document.querySelectorAll('#side-panel [data-banner-src]').forEach(showBanner); })
  .observe(document.body, { attributes: true, attributeFilter: ['class'] });

export function bubbleHTML(u, { editable = false } = {}) {
  if (!u.customStatus && !u.statusEmoji) {
    return editable ? `<button class="pf-bubble empty" data-act="custom-status"><span class="pf-bubble-dots"><i></i><i></i></span><span class="pf-bubble-body">${icon('addCircle', 16)} ${t('Status')}</span></button>` : '';
  }
  return `<${editable ? 'button' : 'div'} class="pf-bubble" ${editable ? 'data-act="custom-status"' : ''}><span class="pf-bubble-dots"><i></i><i></i></span><span class="pf-bubble-body">${u.statusEmoji ? `<span class="pf-bubble-emoji">${emo(esc(u.statusEmoji))}</span>` : ''}${u.customStatus ? `<span>${emo(esc(u.customStatus))}</span>` : ''}</span></${editable ? 'button' : 'div'}>`;
}

export const tagHTML = (u) => (u.tag?.text ? `<span class="pf-tag">${u.tag.emoji ? `<span>${emo(esc(u.tag.emoji))}</span>` : ''}${esc(u.tag.text)}</span>` : '');

function namesHTML(u, { big = false } = {}) {
  return `<div class="pf-names">
    <div class="pf-display ${big ? 'big' : ''}"><span${nameAttrs(u)} data-nt>${esc(uname(u))}</span>${verifiedMark(u, big ? 22 : 18)}</div>
    <div class="pf-sub"><span class="pf-username">${esc(u.username)}</span>${u.pronouns ? `<span class="pf-dot">•</span><span>${esc(u.pronouns)}</span>` : ''}${tagHTML(u)}${big ? `<span class="pf-badges inline">${badgesHTML(u)}</span>` : ''}</div>
    ${!big && u.badges?.length ? `<div class="pf-badges">${badgesHTML(u)}</div>` : ''}
  </div>`;
}

const unreadsChip = (u) => (u.unreads ? `<button type="button" class="pf-unreads" data-unreads="${esc(u.id)}" data-nt><svg viewBox="0 0 48 48" width="24" height="24" aria-hidden="true"><path d="M24 4C12.4 4 4 12.2 4 23.4c0 6 2.5 11 6.6 14.4L9 44l7.4-3.4c2.4.8 4.9 1.2 7.6 1.2 11.6 0 20-8.2 20-19.4S35.6 4 24 4Z" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linejoin="round"/><path d="M15.5 17v8.2c0 3.6 2.4 5.8 5.6 5.8s5.6-2.2 5.6-5.8V17M31.5 31V22.5c0-3 1.7-4.9 4.6-4.9" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/></svg><span>UnReads · @${esc(u.username)}</span></button>` : '');
// (has a FriendTidl card: its avatar, and a way to FriendTidl)
const ftChip = (u) => (u.ft ? `<button type="button" class="pf-unreads pf-ft" data-ftchip data-nt><img src="${ftUri(u.ft)}" alt="" width="24" height="24"><span>FriendTidl</span></button>` : '');
const bioHTML = (u) => (u.about ? `<div class="pf-bio">${md(u.botVerified ? t(u.about) : u.about, u.aboutUsers)}</div>` : '') + unreadsChip(u) + ftChip(u);
// (the UnReads link: their UnReads profile, over everything)
document.addEventListener('click', (e) => {
  const f = e.target.closest?.('[data-ftchip]');
  if (f && !f.closest('.pe-card')) { e.stopPropagation(); closePopout(); document.querySelector('.pf-full-layer, .full-profile-layer')?.remove(); return import('./clips.js').then((m) => m.openFriendTidlTab()); }
  const b = e.target.closest?.('[data-unreads]');
  if (!b || b.closest('.pe-card')) return;
  e.stopPropagation();
  closePopout();
  document.querySelector('.pf-full-layer, .full-profile-layer')?.remove();
  import('./unreads.js').then((m) => m.openUnreads({ user: b.dataset.unreads }));
}, true);
// a person tagged in a bio: a click opens their profile (it is fetched first if this app has not met them)
document.addEventListener('click', async (e) => {
  const m = e.target.closest?.('.pf-bio .mention[data-user]');
  if (!m || m.closest('.pe-card')) return; // (not in the preview while editing your own profile)
  e.stopPropagation();
  const id = m.dataset.user;
  if (id !== S.me.id && !S.users[id]) {
    const r = await req('user:peek', { id });
    if (r.error) return toast(t(r.error), 'error');
    S.users[id] = r.user;
  }
  closePopout();
  $$('.modal-layer .modal-x').forEach((b) => b.closest('.modal-layer').querySelector('.pf-full') && b.click()); // (a full profile that is open gives way)
  setTimeout(() => openFullProfile(id), 150);
}, true);

function gameIcon(g, size = 32) {
  if (g.icon) return `<img class="pf-game-ic" src="${esc(g.icon)}" alt="" style="width:${size}px;height:${size}px" data-tip="${esc(g.name)}">`;
  const hue = [...g.name].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  return `<span class="pf-game-ic letter" style="width:${size}px;height:${size}px;background:hsl(${hue} 45% 38%)" data-tip="${esc(g.name)}">${esc([...g.name][0] || '?')}</span>`;
}
/** A game's cover as a small portrait tile (a coloured tile with the name when there is no cover). */
function coverTile(g) {
  if (g.icon) return `<span class="pf-mini" data-tip="${esc(g.name)}"><img src="${esc(g.icon)}" alt="" loading="lazy"></span>`;
  const hue = [...g.name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 360;
  return `<span class="pf-mini none" style="background:hsl(${hue} 45% 32%)" data-tip="${esc(g.name)}" data-nt>${esc(g.name)}</span>`;
}

/** A game's picture as a small rounded square (the top of its cover), for the compact row. */
function squareIcon(g) {
  if (g.icon) return `<span class="pf-sq" data-tip="${esc(g.name)}"><img src="${esc(g.icon)}" alt="" loading="lazy"></span>`;
  const hue = [...g.name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 360;
  return `<span class="pf-sq none" style="background:hsl(${hue} 45% 32%)" data-tip="${esc(g.name)}">${esc([...g.name][0] || '?')}</span>`;
}

function gamesRowHTML(u) {
  const games = u.games || [];
  const playing = activityCardHTML(u);
  if (!games.length) return playing;
  const show = games.length > 4 ? 3 : games.length; // up to four small pictures, or three and "+N"
  return `<button class="pf-card pf-games3" data-act="full">
    <span class="pf-games3-title">${t('Game Collection')}</span>
    <span class="pf-games3-icons">${games.slice(0, show).map(squareIcon).join('')}${games.length > show ? `<span class="pf-sq more">+${games.length - show}</span>` : ''}</span>
  </button>${playing}`;
}

/** Films and series: a compact row in the small profile card (like the game collection) */
function moviesRowHTML(u) {
  const list = u.movies || [];
  if (!list.length) return '';
  const show = list.length > 4 ? 3 : list.length;
  return `<button class="pf-card pf-games3" data-act="full">
    <span class="pf-games3-title">${t('Films and Series')}</span>
    <span class="pf-games3-icons">${list.slice(0, show).map(squareIcon).join('')}${list.length > show ? `<span class="pf-sq more">+${list.length - show}</span>` : ''}</span>
  </button>`;
}
/** Songs I love: a compact row of album covers (like films and games); the tip says "Song – Artist" */
const songTip = (g) => (g.artist ? `${g.name} – ${g.artist}` : g.name);
function musicRowHTML(u) {
  const list = u.music || [];
  if (!list.length) return '';
  const show = list.length > 3 ? 2 : list.length;
  return `<div class="pf-card pf-music">
    <div class="pf-music-head">${icon('music', 15)} <b>${t('Songs I Love')}</b></div>
    ${list.slice(0, show).map(songRowHTML).join('')}
    ${list.length > show ? `<button type="button" class="pf-music-more" data-act="full">${t('All {n} songs', { n: list.length })} ${icon('chevronRight', 14)}</button>` : ''}
  </div>`;
}
/** one song you can play: cover, name and artist, a play button */
function songRowHTML(g) {
  return `<button type="button" class="pf-song pf-song-row" ${g.id ? `data-preview="${g.id}"` : 'disabled'} title="${esc(songTip(g))}">
    <span class="pf-song-art">${g.icon ? `<img src="${esc(g.icon)}" alt="" loading="lazy">` : icon('music', 20)}</span>
    <span class="pf-song-text"><b data-nt>${esc(g.name)}</b><small data-nt>${esc(g.artist || '')}</small></span>
    ${g.id ? `<span class="pf-song-btn">${icon('play', 16, 'i-play')}${icon('pause', 16, 'i-pause')}</span>` : ''}
  </button>`;
}
function musicWallHTML(u) {
  const list = u.music || [];
  if (!list.length) return '';
  return `<div class="pf-card pf-games2 pf-wall">
    <span class="pf-games2-title">${t('Songs I Love')} — ${list.length}</span>
    <span class="pf-games2-row">${list.map((g) => coverTile({ ...g, name: songTip(g) })).join('')}</span>
  </div>`;
}
/** in the full profile: every song with its cover; pressing one plays its 30-second preview */
function musicListHTML(u) {
  const list = u.music || [];
  if (!list.length) return '';
  return `<h4>${t('Songs I Love')} — ${list.length}</h4><div class="pf-songs">${list.map(songRowHTML).join('')}</div>
    <div class="pf-deezer">${t('Songs from Deezer')}</div>`;
}
let previewAudio = null;
let previewWatch = 0;
export function stopPreview() {
  clearInterval(previewWatch);
  previewAudio?.pause();
  previewAudio = null;
  document.querySelectorAll('.pf-song.playing').forEach((b) => b.classList.remove('playing'));
}
/** plays (or stops) a song's preview; one at a time */
function togglePreview(btn) {
  const id = btn.dataset.preview;
  const again = previewAudio && previewAudio.dataset.id === id && !previewAudio.paused;
  stopPreview();
  if (again) return;
  previewAudio = new Audio(`/musicpreview/${id}.mp3`);
  previewAudio.dataset.id = id;
  previewAudio.volume = 0.7;
  btn.classList.add('playing');
  previewAudio.onended = () => stopPreview();
  previewAudio.play().catch(() => { stopPreview(); toast(t('This preview could not be played.'), 'error'); });
  // the profile it was started from: a card, the full profile window, or the DM side panel. When that closes
  // (or the panel shows someone else), the song stops.
  const home = btn.closest('.popout, .modal-layer, .layer, .side-panel') || btn.closest('.pf');
  const who = btn.closest('[data-uid], .pf')?.querySelector?.('[data-likes]')?.dataset.likes || null;
  previewWatch = setInterval(() => {
    const gone = !home?.isConnected || home.classList.contains('closing') || home.classList.contains('out')
      || (who && !home.querySelector(`[data-likes="${who}"]`));
    if (gone) stopPreview();
  }, 300);
}
// a song pressed anywhere on a profile (card, window, panel)
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('.pf [data-preview]');
  if (b) { e.preventDefault(); e.stopPropagation(); togglePreview(b); }
}, true);
/** ... and every poster, in the DM side panel */
function moviesWallHTML(u) {
  const list = u.movies || [];
  if (!list.length) return '';
  return `<div class="pf-card pf-games2 pf-wall">
    <span class="pf-games2-title">${t('Films and Series I Love')} — ${list.length}</span>
    <span class="pf-games2-row">${list.map(coverTile).join('')}</span>
  </div>`;
}

/** The DM side panel has room for the whole collection: "playing" card + every cover, four across. */
function gamesWallHTML(u) {
  const games = u.games || [];
  const playing = activityCardHTML(u);
  if (!games.length) return playing;
  return `${playing}<div class="pf-card pf-games2 pf-wall">
    <span class="pf-games2-title">${t('Games I Love')} — ${games.length}</span>
    <span class="pf-games2-row">${games.map(coverTile).join('')}</span>
  </div>`;
}

function headerHTML(u, { avatarSize = 80, editable = false } = {}) {
  return `<div class="pf-head">
    ${bannerHTML(u, '', avatarSize <= 80)}
    <div class="pf-avatar-row">
      <div class="pf-avatar" data-act="full">${avatar(u, avatarSize, { status: true })}</div>
      ${bubbleHTML(u, { editable })}
    </div>
  </div>`;
}

// ---------------------------------------------------------------- popouts

/** Popout for any user (click on a name/avatar). */
// ---- roles: a profile opened inside a server shows the person's roles there (as chips in their colour). People who
// may manage roles get + to give one and × to take one away, with the same rules as Server Settings → Members
// (only roles below their own, only for members below them).
const serverOf = (uid) => { const s = S.servers[S.view?.guild]; return s && s.members?.includes(uid) ? s : null; };
function rolesHTML(uid) {
  const s = serverOf(uid);
  if (!s) return '';
  const mine = rolesOf(s, uid);
  const manage = can(s, 'manageRoles') && (uid === S.me.id || outranks(s, S.me.id, uid));
  const myRank = rank(s, S.me.id);
  const editable = (r) => manage && roleRank(s, r.id) < myRank;
  const addable = manage && s.roles.some((r) => !mine.includes(r) && roleRank(s, r.id) < myRank);
  if (!mine.length && !addable) return '';
  return `<div class="pf-roles" data-roles="${uid}"><h4>${t(mine.length ? 'Roles' : 'No roles')}</h4><div class="pf-role-list">${mine.map((r) => `<span class="pf-role" style="--rc:${esc(r.color || '#99aab5')}"><i></i><span data-nt>${esc(r.name)}</span>${editable(r) ? `<button type="button" data-role-rm="${r.id}" aria-label="${esc(t('Remove role'))}" data-tip="${esc(t('Remove role'))}">${icon('close', 12)}</button>` : ''}</span>`).join('')}${addable ? `<button type="button" class="pf-role add" data-role-add data-tip="${esc(t('Add role'))}" aria-label="${esc(t('Add role'))}">${icon('plus', 14)}</button>` : ''}</div></div>`;
}
/** + and × on the role chips (bound once on a profile) */
function bindRoles(root, uid) {
  root.addEventListener('click', async (e) => {
    const add = e.target.closest('[data-role-add]'), rm = e.target.closest('[data-role-rm]');
    if (!add && !rm) return;
    e.preventDefault();
    e.stopPropagation();
    const s = serverOf(uid);
    if (!s) return;
    const ids = rolesOf(s, uid).map((r) => r.id);
    const save = async (next) => {
      const x = await req('member:roles', { serverId: s.id, userId: uid, roleIds: next });
      if (x.error) return toast(t(x.error), 'error');
      // (drawn again at once with the new roles; the server's update of the server follows)
      const cur = S.servers[s.id];
      if (cur) cur.memberRoles = { ...cur.memberRoles, [uid]: next };
      const box = root.querySelector(`[data-roles="${uid}"]`);
      if (box) box.outerHTML = rolesHTML(uid) || '';
    };
    if (rm) return save(ids.filter((id) => id !== rm.dataset.roleRm));
    const myRank = rank(s, S.me.id);
    const free = s.roles.filter((r) => !ids.includes(r.id) && roleRank(s, r.id) < myRank);
    menuAt(add, free.map((r) => ({ html: `<div class="ctx-item"><span class="pf-role-dot" style="--rc:${esc(r.color || '#99aab5')}"></span><span data-nt>${esc(r.name)}</span></div>`, bind: (n) => (n.onclick = () => { n.closest('.ctx-menu')?.remove(); save([...ids, r.id]); }) })));
    document.querySelector('.ctx-menu')?.setAttribute('data-keep-popout', ''); // (picking a role leaves the profile open)
  });
}

/** a private profile (Settings → Privacy): its details come from the server, if you may see them */
async function withDetails(uid) {
  const u = S.users[uid];
  if (!u || uid === S.me?.id || !u.privateProfile || u._details) return;
  const r = await req('profile:get', { userId: uid });
  if (r.details) Object.assign(u, r.details, { _details: true });
}
/** the note on a profile you may not see */
const lockedHTML = (u) => (S.rels?.[u?.id] === 'blocked' ? `<div class="pf-locked">${icon('block', 16)}<span>${t('You blocked this person. You don’t see their profile, and they don’t see yours.')}</span></div>` : u?.privateProfile && !u._details && u.id !== S.me?.id
  ? `<div class="pf-locked">${icon('lock', 16)}<span>${t(u.privateProfile === 'friends' ? 'This profile is private: only their friends can see it.' : 'This profile is private: only their friends and followers can see it.')}</span></div>` : '');

export async function showProfile(uid, anchor, side = 'right') {
  if (uid !== S.me.id) await withDetails(uid);
  return showProfileNow(uid, anchor, side);
}
function showProfileNow(uid, anchor, side = 'right') {
  if (uid === S.me.id) return showSelfPopout(anchor, side);
  const u = user(uid);
  const rel = S.rels[uid];
  const el = h(`<div class="pf pf-popout ${themeCls(u)}" ${themeStyle(u)}>
    ${headerHTML(u)}
    <div class="pf-body">
      ${namesHTML(u)}
      ${lockedHTML(u)}
      <div class="pf-actions">
        ${rel === 'friend' ? '' : rel === 'outgoing' ? `<button class="btn btn-grey btn-sm" disabled>${icon('personAdd', 16)} Request Sent</button>` : rel === 'incoming' ? `<button class="btn btn-green btn-sm" data-act="accept">${icon('check', 16)} Accept</button>` : rel === 'blocked' ? '' : `<button class="btn btn-brand btn-sm" data-act="add">${icon('personAdd', 16)} Add Friend</button>`}
        <button class="btn btn-grey btn-sm icon-only" data-act="call" data-tip="Voice Call">${icon('phone', 16)}</button>
        <button class="btn btn-grey btn-sm icon-only" data-act="more" data-tip="More">${icon('more', 16)}</button>
      </div>
      <div class="pf-likes" data-likes="${uid}"></div>
      ${bioHTML(u)}
      ${rolesHTML(uid)}
      <div class="pf-meta">${kingdomHTML(u)}<h4>Member Since</h4><div>${monthDay(u.createdAt || Date.now())}</div></div>
      ${gamesRowHTML(u)}${moviesRowHTML(u)}${musicRowHTML(u)}${socialsHTML(u)}
      <input class="pf-message" placeholder="Message @${esc(u.username)}">
    </div>
  </div>`);
  const p = popout(anchor, el, { side, cls: 'no-pad pf-wrap' });
  bindPopout(p, uid);
  bindRoles(p, uid);
  loadLikes(p, uid);
  // Follow, first in the buttons (as on the full profile)
  req('follow:info', { userId: uid }).then(async (x) => {
    const acts = $('.pf-actions', el);
    if (x.error || !acts || !el.isConnected || $('[data-follow]', acts)) return;
    const { followBtnHTML } = await import('./clips.js');
    const html = followBtnHTML({ id: uid, ...x });
    if (!html) return;
    acts.insertAdjacentHTML('afterbegin', html);
    // (two words don't fit beside it: Add Friend becomes its icon, as on the full profile)
    const add = $('[data-act="add"]', acts);
    if (add) { add.classList.add('icon-only'); add.dataset.tip = t('Add Friend'); add.innerHTML = icon('personAdd', 16); }
  });
  el.addEventListener('click', async (e) => {
    const fb = e.target.closest('[data-follow]');
    if (fb) (await import('./clips.js')).toggleFollow(fb);
  });
  return p;
}

// ---------------------------------------------------------------- likes (friends only, never below 0)
function likesHTML(uid, x) {
  const self = uid === S.me.id;
  const vote = (v, ic, tip) => `<button type="button" class="pf-vote ${x.myVote === v ? 'on' : ''}" data-vote="${v}" data-tip="${t(tip)}" aria-pressed="${x.myVote === v}">${icon(ic, 16)}</button>`;
  const count = x.likes === null
    ? `<span class="pf-likes-n hidden">${t('Likes Hidden')}</span>`
    : `<span class="pf-likes-n">${icon('thumbUp', 14)} ${x.likes === 1 ? t('1 like') : t('{n} likes', { n: x.likes })}</span>${self && x.hidden ? `<small>${t('Only you can see this')}</small>` : ''}`;
  const clips = x.clipLikes ? `<span class="pf-likes-n pf-clip-likes" data-tip="${t('All the likes on their clips')}">${icon('heart', 13)} ${t('{n} clip likes', { n: x.clipLikes })}</span>` : '';
  return `${x.canVote ? vote(1, 'thumbUp', 'Like') + vote(-1, 'thumbDown', 'Dislike') : ''}${count}${clips}`;
}
const likeCache = new Map(); // userId -> last answer of profile:likes
export async function loadLikes(root, uid) {
  const box = root.querySelector(`[data-likes="${uid}"]`);
  if (!box) return;
  // The panel is re-drawn often (every message, call, status change): show what we knew right away instead of
  // an empty bar, then only touch it again if the answer from the server is different.
  const draw = (x) => {
    if (x.error) return;
    const html = likesHTML(uid, x);
    likeCache.set(uid, x);
    if (box._html !== html) { box._html = html; box.innerHTML = html; }
  };
  if (likeCache.has(uid)) draw(likeCache.get(uid));
  draw(await req('profile:likes', { userId: uid }));
  box.onclick = async (e) => {
    const b = e.target.closest('[data-vote]');
    if (!b) return;
    const v = +b.dataset.vote;
    const r = await req('profile:vote', { userId: uid, vote: b.classList.contains('on') ? 0 : v }); // clicking again takes it back
    if (r.error) return toast(r.error, 'error');
    draw(r);
  };
}

async function bindPopout(el, uid) {
  const A = await import('./actions.js');
  el.addEventListener('click', async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    if (act === 'full') { closePopout(); openFullProfile(uid); }
    if (act === 'add') { await A.friendAction('add', uid); closePopout(); }
    if (act === 'accept') { await A.friendAction('accept', uid); closePopout(); }
    if (act === 'call') { closePopout(); A.callUser(uid); }
    if (act === 'more') A.userMenu(e, uid, { server: S.view.guild !== '@me' });
  });
  const inp = $('.pf-message', el);
  inp?.addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter' || !inp.value.trim()) return;
    const text = inp.value.trim();
    closePopout();
    const cid = await A.openDM(uid);
    if (cid) req('message:send', { channelId: cid, content: text, nonce: String(Math.random()) });
  });
}

/** Your own popout (user panel): edit profile, status, switch accounts, copy id. */
export function showSelfPopout(anchor, side = 'top') {
  const u = S.me;
  const st = u.status || 'online';
  const statusRow = (s, desc = '') => `<button class="pf-flyrow" data-status="${s}"><span class="status inline s-${s === 'invisible' ? 'offline' : s}"></span><span><span>${STATUS_LABEL[s]}</span>${desc ? `<small>${desc}</small>` : ''}</span></button>`;
  const accounts = savedAccounts();
  const el = h(`<div class="pf pf-popout self ${themeCls(u)}" ${themeStyle(u)}>
    ${headerHTML(u, { editable: true })}
    <div class="pf-body">
      ${namesHTML(u)}
      <div class="pf-likes" data-likes="${u.id}"></div>
      ${bioHTML(u)}
      ${rolesHTML(u.id)}
      ${gamesRowHTML(u)}${moviesRowHTML(u)}${musicRowHTML(u)}${socialsHTML(u)}
      ${slotsBarHTML()}
      <div class="pf-card pf-menu">
        <button class="pf-row" data-act="edit">${icon('edit', 18)}<span>Edit Profile</span>${lsGet('accord.seenProfile2', false) ? '' : '<span class="pf-new">NEW</span>'}</button>
        <div class="pf-sep"></div>
        <div class="pf-row has-fly">
          <span class="status inline s-${st === 'invisible' ? 'offline' : st}"></span><span>${STATUS_LABEL[st]}</span>${icon('chevronRight', 18, 'pf-chev')}
          <div class="pf-fly">
            ${statusRow('online')}${statusRow('idle')}
            ${statusRow('dnd', 'You will not receive desktop notifications')}
            ${statusRow('invisible', 'You will appear offline')}
            <div class="pf-sep"></div>
            <button class="pf-flyrow" data-act="custom-status">${icon('emoji', 16)}<span><span>${u.customStatus || u.statusEmoji ? 'Edit Custom Status' : 'Set Custom Status'}</span></span></button>
            ${u.customStatus || u.statusEmoji ? `<button class="pf-flyrow danger" data-act="clear-status">${icon('close', 16)}<span><span>Clear Custom Status</span></span></button>` : ''}
          </div>
        </div>
      </div>
      <div class="pf-card pf-menu">
        <div class="pf-row has-fly">
          ${icon('swap', 18)}<span>Switch Accounts</span>${icon('chevronRight', 18, 'pf-chev')}
          <div class="pf-fly">
            ${accounts.map((a) => `<button class="pf-flyrow" data-switch="${esc(a.id)}">${avatar(a, 24)}<span><span>${esc(a.displayName || a.username)}</span><small>${esc(a.username)}</small></span>${a.id === u.id ? icon('check', 16, 'pf-check') : ''}</button>`).join('')}
            <div class="pf-sep"></div>
            <button class="pf-flyrow" data-act="add-account">${icon('personAdd', 16)}<span><span>Add an Account</span></span></button>
          </div>
        </div>
        <div class="pf-sep"></div>
        <button class="pf-row" data-act="copy-id">${icon('id', 18)}<span>Copy User ID</span></button>
      </div>
    </div>
  </div>`);
  const p = popout(anchor, el, { side, cls: 'no-pad pf-wrap' });
  loadLikes(p, u.id);
  // keep side menus on screen: flip left if needed and nudge up from the bottom edge. When the card scrolls (a
  // short window), a menu inside it would be cut off by the card's edges, so it is pinned to the window instead.
  const placeFly = (row) => {
    const fly = $('.pf-fly', row);
    fly.classList.remove('flip');
    fly.style.position = fly.style.left = fly.style.right = fly.style.top = '';
    if (row.closest('.popout')?.classList.contains('pop-scroll') && !document.body.classList.contains('mobile')) {
      const rr = row.getBoundingClientRect(), w = fly.offsetWidth || 240, hgt = fly.offsetHeight || 0;
      const flip = rr.right + 12 + w > innerWidth - 8;
      const want = { left: flip ? rr.left - 12 - w : rr.right + 12, top: Math.max(8, Math.min(rr.top - 8, innerHeight - 8 - hgt)) };
      fly.style.position = 'fixed';
      fly.style.right = 'auto';
      fly.style.left = want.left + 'px';
      fly.style.top = want.top + 'px';
      const got = fly.getBoundingClientRect(); // (a moving card can shift what "fixed" is measured from: correct for it)
      fly.style.left = want.left + (want.left - got.left) + 'px';
      fly.style.top = want.top + (want.top - got.top) + 'px';
      if (flip) fly.classList.add('flip');
      return;
    }
    const r = fly.getBoundingClientRect();
    if (r.right > innerWidth - 8) fly.classList.add('flip');
    const overflow = r.bottom - (innerHeight - 8);
    if (overflow > 0) fly.style.top = `${-8 - overflow}px`;
  };
  // a side menu stays open a moment after the mouse leaves its row, so the mouse can cross the gap (and the card's
  // scrollbar, which counts as leaving the row) on its way to the menu
  let flyTimer = 0;
  $$('.has-fly', el).forEach((row) => {
    row.addEventListener('mouseenter', () => {
      clearTimeout(flyTimer);
      $$('.has-fly.fly-open', el).forEach((x) => x !== row && x.classList.remove('fly-open'));
      if (!row.classList.contains('fly-open')) { row.classList.add('fly-open'); placeFly(row); }
    });
    row.addEventListener('mouseleave', () => {
      clearTimeout(flyTimer);
      flyTimer = setTimeout(() => row.classList.remove('fly-open'), 350);
    });
  });
  (el.closest('.popout') || el).addEventListener('scroll', () => { const row = $('.has-fly.fly-open', el); if (row) placeFly(row); }, { passive: true });
  el.addEventListener('click', async (e) => {
    // touch: tap a row to expand its submenu inline (no hover on phones)
    const flyRow = e.target.closest('.has-fly');
    if (flyRow && !e.target.closest('.pf-fly')) flyRow.classList.toggle('open');
    const s = e.target.closest('[data-status]')?.dataset.status;
    if (s) { closePopout(); return req('user:update', { status: s }); }
    const sw = e.target.closest('[data-switch]')?.dataset.switch;
    if (sw) return switchAccount(sw);
    const slot = e.target.closest('[data-slot]');
    if (slot) { closePopout(); return useSlot(+slot.dataset.slot); }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'edit') { lsSet('accord.seenProfile2', true); closePopout(); (await import('./settings.js')).openSettings('profile'); }
    if (act === 'custom-status') { closePopout(); customStatusModal(); }
    if (act === 'clear-status') { closePopout(); req('user:update', { customStatus: '', statusEmoji: '' }); }
    if (act === 'copy-id') { closePopout(); copy(u.id); }
    if (act === 'add-account') addAccount();
    if (act === 'full') { closePopout(); openFullProfile(u.id); }
  });
  return p;
}

// ---------------------------------------------------------------- Fast-Change: 5 saved profiles

/** the 5 slot buttons (your own card, and Settings → Profiles): each shows the picture saved in it */
export function slotsBarHTML() {
  const list = S.me?.profileSlots || [];
  if (!list.length) return '';
  const cur = S.me.profileSlot || 0;
  return `<div class="pf-card pf-slots"><div class="pf-slots-head">${icon('swap', 15)} <b>${t('Fast-Change')}</b><small>${t('Profile {n}', { n: cur + 1 })}</small></div>
    <div class="pf-slots-row">${list.map((x, i) => `<button type="button" class="pf-slot ${i === cur ? 'on' : ''} ${x.filled ? '' : 'empty'} ${x.locked ? 'locked' : ''}" data-slot="${i}" data-tip="${esc(x.locked ? t('Profile slots 6-10 come with Tide.') : x.filled ? `${t('Profile {n}', { n: i + 1 })}${x.name ? ' · ' + x.name : ''}` : t('Empty: starts as a copy of your profile'))}">
      ${x.filled ? avatar({ avatar: x.avatar, avatarColor: x.avatarColor, frame: null }, 32) : icon(x.locked ? 'lock' : 'plus', 16)}${x.locked && x.filled ? `<i class="pf-slot-lock">${icon('lock', 11)}</i>` : ''}<span>${i + 1}</span></button>`).join('')}</div></div>`;
}
/** put on another saved profile, at once */
export async function useSlot(i) {
  if (i === (S.me.profileSlot || 0)) return;
  const r = await req('profile:slot', { slot: i });
  if (r.error) return toast(t(r.error), 'error');
  toast(t('Profile {n} is on', { n: i + 1 }));
}

// ---------------------------------------------------------------- full profile modal

/** who follows someone, or who they follow (with Follow buttons) */
async function followList(uid, which) {
  const r = await req('follow:list', { userId: uid, which });
  if (r.error) return toast(t(r.error), 'error');
  const { followBtnHTML, toggleFollow } = await import('./clips.js');
  modal({
    title: which === 'following' ? 'Following' : 'Followers', footer: false, cls: 'follow-list-modal',
    body: r.users.length ? `<div class="cs-users">${r.users.map((u) => `<div class="cs-user" data-user="${u.id}">${avatar(u, 40)}<div class="cs-name"><b data-nt>${nameHTML(u)}</b><small data-nt>@${esc(u.username)}</small></div>${followBtnHTML(u)}</div>`).join('')}</div>`
      : `<div class="pf-empty">${t(which === 'following' ? 'Not following anyone yet.' : 'No followers yet.')}</div>`,
    onOpen: (f, api) => {
      f.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-follow]');
        if (b) { e.preventDefault(); return toggleFollow(b); }
        const row = e.target.closest('[data-user]');
        if (row) { api.close(); openFullProfile(row.dataset.user); }
      });
    },
  });
}

export async function openFullProfile(uid, { tab: openTab = null } = {}) {
  await withDetails(uid);
  const u = user(uid);
  const self = uid === S.me.id;
  const rel = S.rels[uid];
  const mutualServers = self ? [] : Object.values(S.servers).filter((s) => s.members.includes(uid));
  const friendBtn = self ? '' : rel === 'friend'
    ? `<button class="btn btn-grey btn-sm icon-only" data-act="friend-menu" data-tip="Friends">${icon('friends', 18)}</button>`
    : rel === 'outgoing' ? `<button class="btn btn-grey btn-sm icon-only" disabled data-tip="Request Sent">${icon('personAdd', 18)}</button>`
    : rel === 'incoming' ? `<button class="btn btn-green btn-sm" data-act="accept">Accept</button>`
    : rel === 'blocked' ? '' : `<button class="btn btn-green btn-sm icon-only" data-act="add" data-tip="Add Friend">${icon('personAdd', 18)}</button>`;

  const m = modal({
    cls: 'pf-modal',
    footer: false,
    body: `<div class="pf pf-full ${themeCls(u)}" ${themeStyle(u)}>
      ${headerHTML(u, { avatarSize: 120 })}
      <div class="pf-body">
        <div class="pf-full-top">
          <div>${namesHTML(u, { big: true })}<div class="pf-likes" data-likes="${uid}"></div><div class="pf-follows" data-follows></div></div>
          <div class="pf-actions">
            ${self ? `<button class="btn btn-brand btn-sm" data-act="edit">${icon('edit', 16)} Edit Profile</button>` : `<button class="btn btn-brand btn-sm" data-act="message">${icon('chat', 16)} Message</button>${friendBtn}<button class="btn btn-grey btn-sm icon-only" data-act="more">${icon('more', 18)}</button>`}
          </div>
        </div>
        <div class="pf-tabs">
          <button class="pf-tab active" data-tab="about">About Me</button>
          <button class="pf-tab" data-tab="clips">Clips</button>
          ${self ? '' : `<button class="pf-tab" data-tab="servers">Mutual Servers${mutualServers.length ? ` — ${mutualServers.length}` : ''}</button><button class="pf-tab" data-tab="friends">Mutual Friends<span data-mutual-n></span></button>`}
        </div>
        <div class="pf-tabpane" data-pane="about">
          ${lockedHTML(u)}
          ${u.about ? `<h4>Biography</h4>${bioHTML(u)}` : unreadsChip(u)}
          ${rolesHTML(uid)}
          ${kingdomHTML(u)}<h4>Member Since</h4><div class="pf-since">${monthDay(u.createdAt || Date.now())}</div>
          ${socialsHTML(u) ? `<h4>${t('Social Profiles')}</h4>${socialsHTML(u, { title: false })}` : ''}
          ${u.games?.length ? `<h4>Game Collection — ${u.games.length}</h4><div class="pf-cover-grid">${u.games.map((g) => {
            const hue = [...g.name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 360;
            return `<div class="pf-cover" data-tip="${esc(g.name)}">${g.icon ? `<img src="${esc(g.icon)}" alt="${esc(g.name)}" loading="lazy">` : `<span style="background:hsl(${hue} 45% 32%)">${esc(g.name)}</span>`}</div>`;
          }).join('')}</div>` : ''}
          ${u.movies?.length ? `<h4>${t('Films and Series')} — ${u.movies.length}</h4><div class="pf-cover-grid">${u.movies.map((g) => {
            const hue = [...g.name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 360;
            return `<div class="pf-cover" data-tip="${esc(g.name)}${g.year ? ` (${g.year})` : ''}">${g.icon ? `<img src="${esc(g.icon)}" alt="${esc(g.name)}" loading="lazy">` : `<span style="background:hsl(${hue} 45% 32%)">${esc(g.name)}</span>`}</div>`;
          }).join('')}</div>` : ''}
          ${musicListHTML(u)}
        </div>
        <div class="pf-tabpane" data-pane="clips" hidden></div>
        <div class="pf-tabpane" data-pane="servers" hidden>${mutualServers.map((s) => `<div class="pf-list-row" data-guild="${s.id}"><span class="pf-srv">${s.icon ? `<img src="${esc(s.icon)}">` : esc(s.name.slice(0, 2))}</span>${esc(s.name)}</div>`).join('') || '<div class="pf-empty">No servers in common</div>'}</div>
        <div class="pf-tabpane" data-pane="friends" hidden><div class="pf-empty">No friends in common</div></div>
      </div>
    </div>`,
  });
  // the modal is a form: a button without a type would submit it, which closes the profile
  $$('button:not([type])', m.el).forEach((b) => (b.type = 'button'));
  // (opened on a tab: back from watching their clips comes back to the Clips tab)
  if (openTab) setTimeout(() => $(`.pf-tab[data-tab="${openTab}"]`, m.el)?.click(), 60);
  bindRoles(m.el, uid);
  loadLikes(m.el, uid);
  // following: how many follow them / they follow (each opens the list), and Follow next to Message
  const drawFollows = (x) => {
    const box = $('[data-follows]', m.el);
    if (!box || x.error) return;
    box.innerHTML = `<button type="button" data-flist="followers"><b>${x.followers}</b> ${t('followers')}</button><button type="button" data-flist="following"><b>${x.following}</b> ${t('following')}</button>${x.followsMe && !self ? `<span class="pf-follows-you">${t('Follows you')}</span>` : ''}`;
    const acts = $('.pf-actions', m.el);
    if (!self && acts && !$('[data-follow]', acts) && (x.canFollow !== false || x.iFollow)) acts.insertAdjacentHTML('afterbegin', `<button type="button" class="btn btn-sm ${x.iFollow ? 'btn-grey' : 'btn-brand'} follow-btn" data-follow="${uid}" data-on="${x.iFollow ? 1 : 0}">${t(x.iFollow ? 'Following' : 'Follow')}</button>`);
  };
  req('follow:info', { userId: uid }).then(drawFollows);
  // friends in common come from the server: only it knows who the other person is friends with
  if (!self) req('profile:mutual', { userId: uid }).then((r) => {
    const list = (r.ids || []).map(user).filter(Boolean);
    if (!list.length || !m.el.isConnected) return;
    $('[data-mutual-n]', m.el).textContent = ` — ${list.length}`;
    $('[data-pane=friends]', m.el).innerHTML = list.map((f) => `<div class="pf-list-row" data-user="${f.id}">${avatar(f, 32, { status: true })}${nameHTML(f)}</div>`).join('');
  });
  const A = await import('./actions.js');
  m.el.addEventListener('click', async (e) => {
    const fb = e.target.closest('[data-follow]');
    if (fb && fb.closest('.pf-actions')) { const C = await import('./clips.js'); const x = await C.toggleFollow(fb); if (x && !x.error) drawFollows(x); return; }
    const fl = e.target.closest('[data-flist]');
    if (fl) return followList(uid, fl.dataset.flist);
    const tab = e.target.closest('[data-tab]');
    if (tab) {
      $$('.pf-tab', m.el).forEach((t) => t.classList.toggle('active', t === tab));
      $$('.pf-tabpane', m.el).forEach((p) => (p.hidden = p.dataset.pane !== tab.dataset.tab));
      if (tab.dataset.tab === 'clips') (await import('./clips.js')).fillProfileClips($('[data-pane=clips]', m.el), uid, async (id) => { m.close(); (await import('./app.js')).openClipsTab(id); });
    }
    const g = e.target.closest('[data-guild]');
    if (g) { m.close(); (await import('./app.js')).navigate(g.dataset.guild); }
    const fr = e.target.closest('.pf-list-row[data-user]');
    if (fr) { m.close(); openFullProfile(fr.dataset.user); }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'message') { m.close(); A.openDM(uid); }
    if (act === 'edit') { m.close(); (await import('./settings.js')).openSettings('profile'); }
    if (act === 'add') { await A.friendAction('add', uid); m.close(); }
    if (act === 'accept') { await A.friendAction('accept', uid); m.close(); }
    if (act === 'friend-menu') menuAt(e.target.closest('[data-act]'), [{ label: 'Remove Friend', danger: true, action: () => { m.close(); A.friendAction('remove', uid); } }]);
    if (act === 'more') A.userMenu(e, uid);
  });
}

// ---------------------------------------------------------------- DM side panel

export function profilePanelHTML(uid) {
  const u = user(uid);
  const mutual = Object.values(S.servers).filter((s) => s.members.includes(uid));
  return `<div class="pf pf-panel ${themeCls(u)}" ${themeStyle(u)}>
    ${headerHTML(u)}
    <div class="pf-body">
      ${namesHTML(u)}
      <div class="pf-likes" data-likes="${uid}"></div>
      ${u.about || true ? `<div class="pf-card pf-section">${u.about ? `<h4>About Me</h4>${bioHTML(u)}` : ''}${kingdomHTML(u)}<h4>Member Since</h4><div class="pf-since">${monthDay(u.createdAt || Date.now())}</div></div>` : ''}
      ${gamesWallHTML(u)}${moviesWallHTML(u)}${musicWallHTML(u)}${socialsHTML(u)}
      ${mutual.length ? `<div class="pf-card pf-section"><h4>Mutual Servers — ${mutual.length}</h4>${mutual.map((s) => `<div class="pf-list-row" data-guild="${s.id}"><span class="pf-srv">${s.icon ? `<img src="${esc(s.icon)}">` : esc(s.name.slice(0, 2))}</span>${esc(s.name)}</div>`).join('')}</div>` : ''}
      <button class="pf-card pf-full-link" data-act="full">View Full Profile</button>
    </div>
  </div>`;
}

/** Card used by the settings preview (not interactive). */
export function previewHTML(u) {
  return `<div class="pf pf-popout preview ${themeCls(u)}" ${themeStyle(u)}>${headerHTML(u)}<div class="pf-body">${namesHTML(u)}${bioHTML(u)}${gamesRowHTML(u)}${moviesRowHTML(u)}${musicRowHTML(u)}${socialsHTML(u)}</div></div>`;
}

// ---------------------------------------------------------------- custom status

export function customStatusModal() {
  let emoji = S.me.statusEmoji || '';
  modal({
    title: 'Set a custom status',
    submit: 'Save',
    body: `<label class="field-label">What's cookin', ${esc(uname(S.me))}?</label>
      <div class="emoji-input"><button type="button" class="emoji-input-btn" data-keep-popout>${emoji ? emo(esc(emoji)) : icon('emoji', 22)}</button><input class="input" name="cs" maxlength="128" data-custom-emoji value="${esc(plainEmoji(S.me.customStatus || ''))}" placeholder="Support has arrived!"><button type="button" class="emoji-input-clear" data-tip="Clear">${icon('close', 16)}</button></div>`,
    onOpen: (f) => {
      const btn = $('.emoji-input-btn', f);
      btn.onclick = async () => {
        const { emojiPicker } = await import('./ui.js');
        emojiPicker(btn, (e) => { emoji = e; btn.innerHTML = emo(esc(e)); }, { side: 'bottom' });
      };
      $('.emoji-input-clear', f).onclick = () => { emoji = ''; btn.innerHTML = icon('emoji', 22); f.cs.value = ''; };
    },
    onSubmit: (f) => req('user:update', { customStatus: f.cs.value, statusEmoji: emoji }),
  });
}

// ---------------------------------------------------------------- saved accounts

export function savedAccounts() {
  return lsGet('accord.accounts', []);
}
export function rememberAccount(me, token) {
  if (!token) return;
  // (a token belongs to one account: another entry with it was saved wrongly, by a tab still on the old account
  // after a switch, and would only ever log in to this one, so it goes; that account can be added again)
  const list = savedAccounts().filter((a) => a.id !== me.id && a.token !== token);
  list.unshift({ id: me.id, username: me.username, displayName: me.displayName, avatar: me.avatar, avatarColor: me.avatarColor, token });
  lsSet('accord.accounts', list.slice(0, 5));
}
export function forgetAccount(id) {
  lsSet('accord.accounts', savedAccounts().filter((a) => a.id !== id));
}
function switchAccount(id) {
  const a = savedAccounts().find((x) => x.id === id);
  if (!a || id === S.me.id) return closePopout();
  // (its saved token is this account's own: it was saved wrongly, so it has to be logged in to again)
  if (a.token === lsGet('accord.token', null)) { forgetAccount(id); closePopout(); return toast(t('That account needs to be logged in again: use Add an Account.'), 'error'); }
  lsSet('accord.token', a.token);
  location.reload();
}
function addAccount() {
  if (savedAccounts().length >= 5) return toast('You can save up to 5 accounts.', 'error');
  lsSet('accord.token', null);
  location.reload();
}

/** the Kingdom of ReTidl (server/kingdom.js): citizen or visa holder, and where they live; opens the Kingdom */
function kingdomHTML(u) {
  const k = u?.kingdom;
  if (!k) return '';
  const nm = (p) => (p.id ? `<a class="pf-kd-who" data-pf-user="${esc(p.id)}" data-nt>${esc(p.displayName || p.username)}</a>` : `<span data-nt>${esc(p.name)}</span>`);
  const line = (label, people) => (people?.length ? `<div class="pf-kd-line"><small>${esc(t(label))}</small><span>${people.map(nm).join(', ')}</span></div>` : '');
  const fam = line('Parents', k.parents) + line('Married to', k.spouse ? [k.spouse] : null) + line('Children', k.children);
  return `<h4>${esc(t('Kingdom of ReTidl'))}</h4>${k.status ? `<div class="pf-kingdom" data-pf-kingdom role="button" tabindex="0">${icon('crown', 16)}<span><b>${esc(t(k.status === 'citizen' ? 'Citizen' : 'Visa holder'))}</b>${k.city ? ` · ${esc(t(k.status === 'citizen' ? 'lives in {city}' : 'staying in {city}', { city: t(k.city) }))}` : ''}</span></div>` : ''}
    ${fam ? `<div class="pf-kd-family">${fam}</div>` : ''}<button type="button" class="pf-kd-tree" data-pf-tree="${esc(u.id)}">${icon('friends', 16)}<span>${esc(t('Family tree'))}</span></button>`;
}
document.addEventListener('click', (e) => {
  if (e.target.closest?.('[data-pf-kingdom]')) import('./app.js').then((m) => m.openKingdom('home'));
  const tr = e.target.closest?.('[data-pf-tree]');
  if (tr) import('./app.js').then((m) => m.openKingdom('tree', { user: tr.dataset.pfTree }));
  const who = e.target.closest?.('[data-pf-user]');
  if (who) showProfile(who.dataset.pfUser, who);
});
