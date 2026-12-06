import { emo } from './markdown.js';
import { S, user, uname, channelTitle, voiceMembers, nameHTML } from './state.js';
import { req } from './net.js';
import { $, esc, avatar, STATUS_LABEL, toast, setHTML } from './util.js';
import { icon } from './icons.js';
import { menu } from './ui.js';
import { openDM, callUser, friendAction, userMenu, showProfile } from './actions.js';
import { navigate, dmIcon } from './app.js';
import { BACK_BTN } from './mobile.js';
import { t } from './i18n.js';
import { renderAwardsTab, openAwardCount } from './awards.js';
import { renderDownloadPage } from './download.js';
import { renderAnnouncementsPage } from './announcements.js';
import { renderClipsTab, renderTutorialsPage } from './clips.js';

let query = '';
let addState = { value: '', msg: '', ok: false };

export function renderFriends(main, isRefresh = false) {
  if (isRefresh && !$('#friends')) return;
  document.body.classList.toggle('clips-app', S.view.friendsTab === 'clips'); // (Clips as its own app: see app.js renderMain)
  if (isRefresh && S.view.friendsTab === 'clips' && $('#friends .clips')) return; // (don't restart the video that is playing)
  if (isRefresh && S.view.friendsTab === 'omtidl' && $('#friends .om')) return; // (an OmTidl call keeps its page)
  // Tide: a live update (anyone's profile or status changing) that doesn't touch your own tier leaves the page
  // alone, so it doesn't jump to the top or forget the name colours you were trying out
  const subKey = JSON.stringify(S.me?.sub || null);
  if (isRefresh && S.view.friendsTab === 'dalga' && $('#friends .dalga-page')) return;
  if (isRefresh && S.view.friendsTab === 'store' && $('#friends .st-page')) return;
  if (S.view.friendsTab === 'creators') S.view.friendsTab = 'online'; // (Creator Rewards were taken out: old links land on Friends)
  if (isRefresh && S.view.friendsTab === 'sub' && $('#friends.sub-tab') && subKey === renderFriends.subKey) return;
  // Pages like Competitions, Awards, Announcements: a live update about someone else (status, voice, …) used to
  // draw the whole page again, which went back to "Loading…" and to the top. Now they are only drawn again when
  // their own content changed (only the "Active Now" column follows the update).
  const PAGES = ['awards', 'contests', 'download', 'news', 'invites', 'tutorials', 'notifs'];
  const pageKey = S.view.friendsTab === 'awards' ? 'awards:' + JSON.stringify(S.awards) : S.view.friendsTab;
  if (isRefresh && PAGES.includes(S.view.friendsTab) && $('#friends')?.dataset.page === S.view.friendsTab && renderFriends.pageKey === pageKey) {
    const aside = $('.active-now');
    if (aside) setHTML(aside, activeNowHTML());
    return;
  }
  renderFriends.pageKey = pageKey;
  const keepTop = isRefresh ? $('#friends')?.scrollTop || 0 : 0; // (and when it is drawn again, you stay where you were)
  const tab = S.view.friendsTab;
  const pending = Object.values(S.rels).filter((t) => t === 'incoming').length;
  const awardsOpen = openAwardCount();
  const tabBtn = (id, label) => `<button class="tab ${tab === id ? 'active' : ''}" data-tab="${id}">${label}${id === 'pending' && pending ? `<span class="badge">${pending}</span>` : ''}${id === 'awards' && awardsOpen ? `<span class="badge">${awardsOpen}</span>` : ''}</button>`;
  const focusedSearch = document.activeElement?.id === 'friend-search';
  const focusedAdd = document.activeElement?.id === 'add-friend-input';

  main.innerHTML = `
    <header class="chat-header friends-header">
      ${tab === 'store' ? `<div class="hdr-left">${BACK_BTN}${icon('store', 24, 'hdr-icon')}<h1>${t('Store')}</h1></div>` : tab === 'dalga' ? `<div class="hdr-left">${BACK_BTN}${icon('wave', 24, 'hdr-icon')}<h1>Dalga</h1></div>` : tab === 'sub' ? `<div class="hdr-left">${BACK_BTN}${icon('heart', 24, 'hdr-icon')}<h1>Tide</h1></div>` : tab === 'awards' ? `<div class="hdr-left">${BACK_BTN}${icon('gift', 24, 'hdr-icon')}<h1>${t('Awards')}</h1></div>` : tab === 'contests' ? `<div class="hdr-left">${BACK_BTN}${icon('star', 24, 'hdr-icon')}<h1>${t('Competitions')}</h1></div>` : tab === 'download' ? `<div class="hdr-left">${BACK_BTN}${icon('computer', 24, 'hdr-icon')}<h1>${t('Download')}</h1></div>` : tab === 'news' ? `<div class="hdr-left">${BACK_BTN}${icon('megaphone', 24, 'hdr-icon')}<h1>${t('Announcements')}</h1></div>` : tab === 'notifs' ? `<div class="hdr-left">${BACK_BTN}${icon('bell', 24, 'hdr-icon')}<h1>${t('Notifications')}</h1></div>` : tab === 'clips' ? `<div class="hdr-left">${BACK_BTN}${icon('clips', 24, 'hdr-icon')}<h1>${t('Clips')}</h1></div>` : tab === 'tutorials' ? `<div class="hdr-left">${BACK_BTN}${icon('book', 24, 'hdr-icon')}<h1>${t('Tutorials')}</h1></div>` : tab === 'omtidl' ? `<div class="hdr-left">${BACK_BTN}${icon('shuffle', 24, 'hdr-icon')}<h1>OmTidl</h1><div class="hdr-divider"></div><span class="om-hdr-count" data-om-count-hdr></span></div>` : tab === 'invites' ? `<div class="hdr-left">${BACK_BTN}${icon('personAdd', 24, 'hdr-icon')}<h1>${t('Invite Friends')}</h1></div>` : `<div class="hdr-left">${BACK_BTN}${icon('friends', 24, 'hdr-icon')}<h1>${t('Friends')}</h1><div class="hdr-divider"></div>
        ${tabBtn('online', 'Online')}${tabBtn('all', 'All')}${tabBtn('pending', 'Pending')}${tabBtn('blocked', 'Blocked')}
        <button class="tab add ${tab === 'add' ? 'active' : ''}" data-tab="add">Add Friend</button>
      </div>`}
      <div class="hdr-right"><button class="hdr-btn" data-act="new-group" data-tip="New Group DM" data-tip-pos="bottom">${icon('chat', 24)}</button></div>
    </header>
    <div class="chat-body">
      <section class="friends ${isRefresh ? '' : 'stagger'} ${['awards', 'contests', 'download', 'news', 'invites', 'clips', 'omtidl', 'tutorials', 'sub', 'dalga', 'store', 'creators', 'notifs'].includes(tab) ? 'awards-tab' : ''} ${tab === 'clips' || tab === 'tutorials' || tab === 'omtidl' ? 'clips-tab' : ''}" id="friends">${['awards', 'contests', 'download', 'news', 'invites', 'clips', 'omtidl', 'tutorials', 'sub', 'dalga', 'store', 'creators', 'notifs'].includes(tab) ? '' : tab === 'add' ? addHTML() : listHTML(tab)}</section>
      <aside class="active-now">${activeNowHTML()}</aside>
    </div>`;

  const f = $('#friends');
  f.dataset.page = tab;
  if (tab === 'awards') renderAwardsTab(f);
  if (tab === 'contests') import('./contests.js').then((m) => m.renderContestsTab(f));
  if (tab === 'store') { f.classList.add('sub-tab'); import('./store.js').then((m) => m.storePage(f)); }
  if (tab === 'dalga' && !S.me?.noWave) { f.classList.add('sub-tab'); import('./dalga.js').then((m) => m.dalgaPage(f)); }
  if (tab === 'sub') {
    renderFriends.subKey = subKey;
    f.classList.add('sub-tab');
    import('./subs.js').then((m) => m.subPage(f)).then(() => { if (keepTop) f.scrollTop = keepTop; });
  }
  if (keepTop) f.scrollTop = keepTop;
  if (['online', 'all'].includes(tab) && !isRefresh) import('./livesoon.js').then((m) => m.liveAd(f, 'home')); // (lives: the ad)
  if (['online', 'all'].includes(tab)) import('./subs.js').then((m) => m.trialBanner(f)); // (the 7-day Tide Pro trial)
  if (tab === 'download') renderDownloadPage(f);
  if (tab === 'news') renderAnnouncementsPage(f);
  if (tab === 'notifs') import('./notifs.js').then((m) => m.renderNotifsPage(f));
  if (tab === 'invites') { f.classList.add('sub-tab'); import('./invites.js').then((m) => m.invitesPage(f)).then(() => { if (keepTop) f.scrollTop = keepTop; }); }
  if (tab === 'clips') renderClipsTab(f);
  if (tab === 'tutorials') renderTutorialsPage(f);
  if (tab === 'omtidl') import('./omtidl.js').then((m) => { if (S.view.friendsTab === 'omtidl' && f.isConnected) m.drawOm(f); });
  const search = $('#friend-search');
  if (search) {
    search.value = query;
    search.oninput = () => {
      query = search.value;
      $('.friend-list', f).outerHTML = listBody(tab);
    };
    if (focusedSearch) { search.focus(); search.selectionStart = search.selectionEnd = query.length; }
  }
  const addInput = $('#add-friend-input');
  if (addInput) {
    addInput.value = addState.value;
    addInput.oninput = () => {
      addState.value = addInput.value;
      $('#add-friend-btn').disabled = !addInput.value.trim();
    };
    addInput.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (addInput.value.trim()) $('#add-friend-form').requestSubmit();
      }
    };
    $('#add-friend-form').onsubmit = async (e) => {
      e.preventDefault();
      const r = await req('friend:request', { username: addInput.value.trim() });
      addState = r.error ? { value: addInput.value, msg: r.error, ok: false } : { value: '', msg: `Success! Your friend request to ${r.username} was sent.`, ok: true };
      renderFriends(main);
    };
    if (focusedAdd || tab === 'add') addInput.focus();
  }

  main.querySelector('.friends-header').onclick = (e) => {
    const t = e.target.closest('[data-tab]');
    if (t) {
      S.view.friendsTab = t.dataset.tab;
      query = '';
      if (t.dataset.tab !== 'add') addState = { value: '', msg: '', ok: false };
      return renderFriends(main);
    }
    if (e.target.closest('[data-act="new-group"]')) import('./modals.js').then((m) => m.openGroupPicker(null, e.target.closest('[data-act]')));
  };

  if (!['awards', 'contests', 'download', 'news', 'sub', 'dalga', 'store', 'creators'].includes(tab)) f.onclick = async (e) => {
    const row = e.target.closest('.friend-row');
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!row) return;
    const uid = row.dataset.user;
    if (act === 'message') return openDM(uid);
    if (act === 'accept') return friendAction('accept', uid);
    if (act === 'ignore' || act === 'cancel') return friendAction('remove', uid);
    if (act === 'unblock') return friendAction('unblock', uid);
    if (act === 'more') {
      const r = e.target.closest('[data-act]').getBoundingClientRect();
      return menu(r.left, r.bottom + 4, [
        { label: 'Start Voice Call', action: () => callUser(uid) },
        { label: 'Start Video Call', action: () => callUser(uid, true) },
        'sep',
        { label: 'Remove Friend', danger: true, action: () => friendAction('remove', uid) },
      ]);
    }
    if (!act) openDM(uid);
  };
  f.oncontextmenu = (e) => {
    const row = e.target.closest('.friend-row');
    if (row) userMenu(e, row.dataset.user);
  };
  main.querySelector('.active-now').onclick = (e) => {
    const card = e.target.closest('[data-channel]');
    if (!card) return;
    const c = S.channels[card.dataset.channel];
    if (c) navigate(c.serverId || '@me', c.id);
  };
}

function listHTML(tab) {
  return `<div class="friend-search"><input id="friend-search" placeholder="Search" spellcheck="false">${icon('search', 20)}</div>${listBody(tab)}`;
}

function listBody(tab) {
  const entries = Object.entries(S.rels).map(([id, t]) => ({ u: user(id), t }));
  let rows;
  if (tab === 'online') rows = entries.filter((e) => e.t === 'friend' && e.u.status !== 'offline');
  else if (tab === 'all') rows = entries.filter((e) => e.t === 'friend');
  else if (tab === 'pending') rows = entries.filter((e) => e.t === 'incoming' || e.t === 'outgoing');
  else rows = entries.filter((e) => e.t === 'blocked');
  const q = query.trim().toLowerCase();
  if (q) rows = rows.filter((e) => e.u.username.includes(q) || uname(e.u).toLowerCase().includes(q));
  rows.sort((a, b) => uname(a.u).localeCompare(uname(b.u)));
  const label = { online: 'Online', all: 'All friends', pending: 'Pending', blocked: 'Blocked' }[tab];

  if (!rows.length) {
    const text = {
      online: "No one's around to hang out with right now. Add some friends!",
      all: "You don't have any friends yet. Add some to get started!",
      pending: "There are no pending friend requests.",
      blocked: "You haven't blocked anyone.",
    }[tab];
    return `<div class="friend-list"><div class="empty-state"><div class="empty-art">${icon(tab === 'blocked' ? 'shield' : 'friends', 96)}</div><p>${q ? 'No one matches that search.' : text}</p>${tab !== 'blocked' && !q ? '<button class="btn btn-brand" data-empty-add>Add Friend</button>' : ''}</div></div>`;
  }

  return `<div class="friend-list"><h3 class="list-h">${label} — ${rows.length}</h3>${rows.map(({ u, t }, idx) => {
    let sub = t === 'incoming' ? 'Incoming Friend Request' : t === 'outgoing' ? 'Outgoing Friend Request' : t === 'blocked' ? 'Blocked' : (u.customStatus || u.statusEmoji ? `${u.statusEmoji || ''} ${u.customStatus || ''}`.trim() : STATUS_LABEL[u.status]);
    let actions = '';
    if (t === 'friend') actions = `<button class="round-btn" data-act="message" data-tip="Message">${icon('chat', 20)}</button><button class="round-btn" data-act="more" data-tip="More">${icon('moreV', 20)}</button>`;
    if (t === 'incoming') actions = `<button class="round-btn green" data-act="accept" data-tip="Accept">${icon('check', 20)}</button><button class="round-btn red" data-act="ignore" data-tip="Ignore">${icon('close', 20)}</button>`;
    if (t === 'outgoing') actions = `<button class="round-btn red" data-act="cancel" data-tip="Cancel">${icon('close', 20)}</button>`;
    if (t === 'blocked') actions = `<button class="round-btn red" data-act="unblock" data-tip="Unblock">${icon('person', 20)}</button>`;
    return `<div class="friend-row" data-user="${u.id}" style="--i:${Math.min(idx, 12)}">
      ${avatar(u, 32, { status: t === 'friend' })}
      <div class="friend-text"><div class="friend-name">${nameHTML(u)}<span class="friend-username">${esc(u.username)}</span></div><div class="friend-sub">${emo(esc(sub))}</div></div>
      <div class="friend-actions">${actions}</div>
    </div>`;
  }).join('')}</div>`;
}

function addHTML() {
  return `<div class="add-friend">
    <h2>Add Friend</h2>
    <p>You can add friends with their ReTidl username.</p>
    <form id="add-friend-form" class="add-friend-box ${addState.msg ? (addState.ok ? 'ok' : 'err') : ''}">
      <input id="add-friend-input" placeholder="You can add friends with their ReTidl username." maxlength="32" spellcheck="false" autocomplete="off">
      <button class="btn btn-brand btn-sm" id="add-friend-btn" ${addState.value.trim() ? '' : 'disabled'}>Send Friend Request</button>
    </form>
    ${addState.msg ? `<div class="add-friend-msg ${addState.ok ? 'ok' : 'err'}">${esc(addState.msg)}</div>` : ''}
    <div class="add-friend-empty">${icon('logo', 120)}<p>ReTidl is waiting on friends. You don't have to though!</p></div>
  </div>`;
}

// ---- UnReads in Home's right column: part of the app, not a separate thing behind a button
let urNow = { html: '', at: 0, busy: false };
const urAgo = (ts) => { const m = Math.max(1, Math.round((Date.now() - ts) / 60000)); return m < 60 ? t('{n}m', { n: m }) : m < 1440 ? t('{n}h', { n: Math.round(m / 60) }) : t('{n}d', { n: Math.round(m / 1440) }); };
function urNowDraw(r) {
  if (!r) return '';
  if (r.joined === false) return `<div class="urn-join"><b>${esc(t('See what your friends are saying'))}</b><p>${esc(t('UnReads: short posts from your people, right in ReTidl. One tap to join with your account.'))}</p><button class="btn btn-brand btn-sm" data-urn-open>${esc(t('Join UnReads'))}</button></div>`;
  const items = (r.items || []).filter((p) => p && p.user && (p.text || p.images?.length)).slice(0, 4);
  return `<button class="urn-write" data-urn-write>${avatar(S.me, 28)}<span>${esc(t("What's on your mind?"))}</span><b>${esc(t('Post'))}</b></button>
    ${items.map((p) => `<div class="urn-read" data-urn-post="${esc(p.id)}">${avatar(p.user, 28)}<div class="urn-body"><div class="urn-top"><b data-nt>${esc(p.user.displayName || p.user.username)}</b><small>${esc(urAgo(p.at))}</small></div><p data-nt>${esc((p.text || '').slice(0, 160))}${(p.text || '').length > 160 ? '…' : ''}</p><div class="urn-meta">${icon('heart', 13)} ${p.likes || 0}<span></span>${icon('chat', 13)} ${p.replies || 0}</div></div></div>`).join('')
      || `<p class="urn-none">${esc(t('Nothing new from the people you follow. Be the first to post!'))}</p>`}`;
}
/** loads the panel's reads (at most every 90 seconds) and puts them in, wherever the column is */
async function urNowLoad() {
  if (urNow.busy || Date.now() - urNow.at < 90e3) return;
  urNow.busy = true;
  try {
    const late = new Promise((ok) => setTimeout(() => ok({ error: 'late' }), 8000));
    const me = await Promise.race([req('reads:me'), late]);
    if (me.error) { urNow = { html: '', at: Date.now(), busy: false, off: true }; return; }
    let r = { joined: !!me.joined };
    if (me.joined) {
      r = await Promise.race([req('reads:feed', { tab: 'following' }), late]);
      if (!r.error && !(r.items || []).length) r = await Promise.race([req('reads:feed', {}), late]);
      if (r.error) r = { items: [] };
    }
    urNow = { html: urNowDraw(r), at: Date.now(), busy: false };
  } catch { urNow.busy = false; return; }
  document.querySelectorAll('[data-urn]').forEach((el) => { el.innerHTML = urNow.html; el.hidden = !urNow.html; el.parentElement.querySelector('.urn-loading')?.remove(); if (!urNow.html) el.parentElement.remove(); });
}
export const urNowHTML = () => {
  setTimeout(urNowLoad, 0);
  return `<div class="urn"><div class="urn-head"><span class="urn-logo">${icon('chat', 16)}</span><b>UnReads</b><button class="btn-link" data-urn-open>${esc(t('See all'))}</button></div><div data-urn ${urNow.html ? '' : 'hidden'}>${urNow.html}</div>${urNow.html ? '' : `<div class="urn-loading">${esc(t('Loading…'))}</div>`}</div>`;
};
document.addEventListener('click', (e) => {
  const x = e.target.closest?.('[data-urn-open], [data-urn-write], [data-urn-post]');
  if (!x) return;
  urNow.at = 0; // (back from UnReads: the panel loads again)
  import('./unreads.js').then((m) => m.openUnreads(x.dataset.urnPost ? { post: x.dataset.urnPost } : x.hasAttribute('data-urn-write') ? { compose: true } : {}));
});

function activeNowHTML() {
  // Friends who are currently in a voice channel / call we can see
  const groups = {};
  for (const [uid, v] of Object.entries(S.voice)) {
    if (S.rels[uid] !== 'friend' && uid !== S.me.id) continue;
    (groups[v.channelId] ||= []).push(uid);
  }
  const cards = Object.entries(groups)
    .filter(([cid]) => S.channels[cid])
    .map(([cid, ids]) => {
      const c = S.channels[cid];
      const where = c.serverId ? `${S.servers[c.serverId]?.name} — ${c.name}` : channelTitle(c);
      return `<div class="active-card" data-channel="${cid}">
        <div class="ac-top">${avatar(user(ids[0]), 32, { status: true })}<div><div class="ac-name">${nameHTML(user(ids[0]))}</div><div class="ac-sub">${esc(where)}</div></div></div>
        <div class="ac-voice">${icon('speaker', 16)}<div class="ac-avatars">${voiceMembers(cid).slice(0, 6).map((id) => avatar(user(id), 20)).join('')}</div></div>
      </div>`;
    });
  return `<h2>Active Now</h2>${cards.join('') || `<div class="active-empty"><h4>It's quiet for now...</h4><p>When a friend starts an activity—like hanging out on voice—we'll show it here!</p></div>`}${urNow.off ? '' : urNowHTML()}`;
}

document.addEventListener('click', (e) => {
  if (e.target.closest('[data-empty-add]')) {
    S.view.friendsTab = 'add';
    renderFriends($('#main'));
  }
});
