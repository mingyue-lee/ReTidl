// Shared user-facing actions & context menus.
import { S, user, uname, channelTitle, isDMish, emit, staffCan } from './state.js';
import { req } from './net.js';
import { rtc } from './rtc.js';
import { $, h, esc, avatar, toast, copy, prefs, pickFile, readImage } from './util.js';
import { icon } from './icons.js';
import { menu, confirmModal, modal } from './ui.js';
import * as P from './profile.js';
import { t } from './i18n.js';
import { navigate, refresh } from './app.js';
import { openInvite, openChannelModal, openCreateChannel, openCreateCategory, openGroupPicker } from './modals.js';
import { openServerSettings, kick, ban, timeout } from './serversettings.js';
import { can, outranks, canOpenSettings, timeoutUntil } from './perms.js';
import { reportUser, reportWhat, reportServer } from './report.js';
import { channelMoveItems } from './channelorder.js';

export async function openDM(uid) {
  const r = await req('dm:open', { userId: uid });
  if (r.error) return toast(r.error, 'error');
  S.hiddenDMs.delete(r.channelId);
  navigate('@me', r.channelId);
  return r.channelId;
}

export async function startCall(channelId, video = false) {
  const c = S.channels[channelId];
  if (!c) return;
  if (isDMish(c) && S.view.channel !== channelId) navigate('@me', channelId);
  const ok = rtc.channelId === channelId || (await rtc.join(channelId));
  if (ok && video && !rtc.videoTrack) rtc.setCamera(true);
}

export async function callUser(uid, video = false) {
  const r = await req('dm:open', { userId: uid });
  if (r.error) return toast(r.error, 'error');
  S.hiddenDMs.delete(r.channelId);
  await startCall(r.channelId, video);
}

export async function friendAction(kind, uid) {
  const map = { add: 'friend:request', accept: 'friend:accept', remove: 'friend:remove', block: 'friend:block', unblock: 'friend:unblock' };
  if (kind === 'remove' && S.rels[uid] === 'friend') {
    const ok = await confirmModal({ title: `Remove '${uname(user(uid))}'`, body: t('Are you sure you want to remove {name} from your friends?', { name: `<b>${esc(uname(user(uid)))}</b>` }), submit: 'Remove Friend', danger: true });
    if (!ok) return;
  }
  if (kind === 'block') {
    const ok = await confirmModal({ title: `Block ${uname(user(uid))}?`, body: t('Blocking will remove them from your friends list and prevent them from messaging you directly.'), submit: 'Block', danger: true });
    if (!ok) return;
  }
  const r = await req(map[kind], kind === 'add' ? { username: user(uid).username } : { userId: uid });
  if (r.error) toast(r.error, 'error');
}

// ---------------------------------------------------------------- menus

/** muted in voice in this server by its admins */
export const voiceMutedIn = (s, uid) => !!s?.voiceMutes?.includes(uid);
export async function voiceMute(s, uid, on) {
  const r = await req('server:voicemute', { serverId: s.id, userId: uid, on });
  if (r.error) return toast(t(r.error), 'error');
  toast(t(on ? '{name} is muted in voice' : '{name} can talk again', { name: uname(user(uid)) }));
}

export function userMenu(e, uid, ctx = {}) {
  e.preventDefault();
  e.stopPropagation();
  const me = uid === S.me.id;
  const rel = S.rels[uid];
  const s = S.servers[S.view.guild];
  const inMyVoice = rtc.channelId && S.voice[uid]?.channelId === rtc.channelId && !me;
  const group = S.channels[S.view.channel];
  const myGroup = !me && group?.type === 'group' && group.ownerId === S.me.id && group.recipients.includes(uid);
  const items = [
    { label: 'Profile', action: () => P.openFullProfile(uid) },
    !me && { label: 'Message', action: () => openDM(uid) },
    !me && { label: t(S.me.friendNames?.[uid] ? 'Change Nickname' : 'Add Nickname'), action: () => setFriendName(uid) },
    me && s && { label: t('Edit Server Profile'), action: () => editServerProfile(s.id) },
    !me && rel !== 'blocked' && { label: 'Call', action: () => callUser(uid) },
    inMyVoice && 'sep',
    inMyVoice && {
      html: `<div class="ctx-slider"><label>User Volume</label><input type="range" min="0" max="200" value="${prefs.volumes[uid] ?? 100}"></div>`,
      bind: (n) => { n.querySelector('input').oninput = (ev) => rtc.setVolume(uid, +ev.target.value); },
    },
    inMyVoice && S.voice[uid]?.screenAudio && {
      html: `<div class="ctx-slider"><label>Stream Volume</label><input type="range" min="0" max="100" value="${prefs.streamVolumes?.[uid] ?? 100}"></div>`,
      bind: (n) => { n.querySelector('input').oninput = (ev) => rtc.setStreamVolume(uid, +ev.target.value); },
    },
    'sep',
    !me && rel === 'friend' && !S.me.noWave && window.accordMobile?.platform !== 'ios' && { label: 'Send Dalga', icon: 'wave', action: () => import('./dalga.js').then((m) => m.sendDalga(uid)) },
    !me && rel === 'friend' && { label: 'Remove Friend', action: () => friendAction('remove', uid) },
    !me && rel === 'incoming' && { label: 'Accept Friend Request', action: () => friendAction('accept', uid) },
    !me && rel === 'outgoing' && { label: 'Cancel Friend Request', action: () => friendAction('remove', uid) },
    !me && !rel && { label: 'Add Friend', action: () => friendAction('add', uid) },
    !me && (rel === 'blocked' ? { label: 'Unblock', action: () => friendAction('unblock', uid) } : { label: 'Block', danger: true, action: () => friendAction('block', uid) }),
    'sep',
    ...(ctx.dm ? [...muteItems(ctx.dm), 'sep'] : []),
    myGroup && { label: t('Remove From Group'), icon: 'logout', danger: true, action: () => removeFromGroup(group.id, uid) },
    // a stage (boost level 2): moderators invite someone to speak, or send them back to the audience
    s && S.voice[uid] && S.channels[S.voice[uid].channelId]?.stage && can(s, 'muteMembers') && (() => {
      const cid = S.voice[uid].channelId, speaking = (S.channels[cid].speakers || []).includes(uid);
      return { label: t(speaking ? 'Move to Audience' : 'Invite to Speak'), icon: speaking ? 'micOff' : 'mic', action: async () => { const r = await req('stage:speaker', { channelId: cid, userId: uid, on: !speaking }); if (r.error) toast(t(r.error), 'error'); } };
    })(),
    ctx.server && s && !me && s.members.includes(uid) && outranks(s, S.me.id, uid) && can(s, 'voiceMute') && { label: voiceMutedIn(s, uid) ? t('Unmute in Voice') : t('Mute in Voice'), icon: voiceMutedIn(s, uid) ? 'mic' : 'micOff', action: () => voiceMute(s, uid, !voiceMutedIn(s, uid)) },
    ctx.server && s && !me && s.members.includes(uid) && outranks(s, S.me.id, uid) && can(s, 'muteMembers') && { label: timeoutUntil(s, uid) ? t('Remove timeout') : t('Timeout {name}', { name: uname(user(uid)) }), action: () => timeout(s, uid) },
    ctx.server && s && !me && s.members.includes(uid) && outranks(s, S.me.id, uid) && can(s, 'kickMembers') && { label: t('Kick {name}', { name: uname(user(uid)) }), danger: true, action: () => kick(s, uid) },
    ctx.server && s && !me && outranks(s, S.me.id, uid) && can(s, 'banMembers') && { label: t('Ban {name} from the server', { name: uname(user(uid)) }), danger: true, action: () => ban(s, uid) },
    ctx.server && s && can(s, 'manageRoles') && (me || outranks(s, S.me.id, uid)) && { label: 'Roles', icon: 'shield', action: () => openServerSettings(s.id, 'members') },
    !me && !user(uid).deleted && 'sep',
    !me && !user(uid).deleted && {
      label: 'Report', icon: 'flag', danger: true, action: () => reportWhat(uid),
    },
    'sep',
    // ReTidl staff: the real ban (the whole account, logged out everywhere), not just from one server
    staffCan('ban') && !me && !user(uid).deleted && { label: t('Ban {name} from ReTidl', { name: uname(user(uid)) }), icon: 'gavel', danger: true, action: () => import('./admin.js').then((m) => m.banUser(uid, uname(user(uid)))) },
    // the "Onurlu" (Prideful) rainbow badge, given or taken right here
    staffCan('verify') && !user(uid).deleted && (user(uid).badges || []).includes('pride')
      ? { label: t('Remove Prideful badge'), icon: 'star', action: async () => { const r = await req('admin:pride', { userId: uid, pride: false }); toast(r.error ? t(r.error) : t('Prideful badge removed'), r.error ? 'error' : 'info'); } }
      : staffCan('verify') && !user(uid).deleted && { label: `🌈 ${t('Give Prideful badge')}`, action: async () => { const r = await req('admin:pride', { userId: uid, pride: true }); toast(r.error ? t(r.error) : t('Prideful badge given'), r.error ? 'error' : 'info'); } },
    staffCan('users') && !me && { label: 'Open in Admin Panel', icon: 'dashboard', action: () => import('./admin.js').then((m) => m.openAdmin('users', uid)) },
    { label: 'Copy User ID', icon: 'copy', action: () => copy(uid) },
  ];
  menu(e.clientX, e.clientY, cleanSeps(items));
}

/** Make a new server with the same channels, categories, roles and channel rules (no people, no messages). */
export function copyServer(sid) {
  const s = S.servers[sid];
  if (!s) return;
  modal({
    title: 'Copy Server',
    desc: esc(t('Makes a new server that you own, with the same categories, channels, roles and channel permissions, the same picture, banner and description. Members, messages, bans and invites are not copied.')),
    submit: 'Copy Server',
    body: `<label class="field-label">${t('Name of the new server')}</label><input class="input" name="name" maxlength="100" required value="${esc(t('{name} (copy)', { name: s.name }).slice(0, 100))}">`,
    onOpen: (f) => f.name.select(),
    onSubmit: async (f) => {
      const r = await req('server:copy', { serverId: sid, name: f.name.value });
      if (r.error) return { error: t(r.error) };
      toast(t('Server copied.'));
      (await import('./app.js')).navigate(r.serverId, r.channelId);
    },
  });
}

export function serverMenu(e, sid) {
  e.preventDefault();
  const s = S.servers[sid];
  if (!s) return;
  const owner = s.ownerId === S.me.id;
  menu(e.clientX, e.clientY, cleanSeps([
    { label: 'Mark As Read', action: () => { s.channels.forEach((id) => markReadQuiet(id)); refresh(); } },
    'sep',
    can(s, 'createInvite') && { label: 'Invite People', brand: true, icon: 'personAdd', action: () => openInvite(sid) },
    canOpenSettings(s) && { label: 'Server Settings', icon: 'settings', action: () => openServerSettings(sid) },
    can(s, 'manageChannels') && { label: 'Create Channel', icon: 'addCircle', action: () => openCreateChannel(sid) },
    can(s, 'manageChannels') && { label: 'Create Category', icon: 'folder', action: () => openCreateCategory(sid) },
    { label: 'Sounds', icon: 'music', action: () => import('./sounds.js').then((m) => m.openSounds()) },
    can(s, 'manageServer') && { label: 'Copy Server', icon: 'copy', action: () => copyServer(sid) },
    'sep',
    owner ? { label: 'Delete Server', danger: true, icon: 'trash', action: () => deleteServer(sid) } : { label: 'Leave Server', danger: true, icon: 'logout', action: () => leaveServer(sid) },
    !owner && { label: 'Report Server', danger: true, icon: 'flag', action: () => reportServer(sid) },
    'sep',
    staffCan('servers') && { label: 'Open in Admin Panel', icon: 'dashboard', action: () => import('./admin.js').then((m) => m.openAdmin('servers', sid)) },
    { label: 'Copy Server ID', icon: 'copy', action: () => copy(sid) },
  ]));
}

export function channelMenu(e, cid) {
  e.preventDefault();
  const c = S.channels[cid];
  if (!c) return;
  const s = S.servers[c.serverId];
  const owner = can(s, 'manageChannels');
  menu(e.clientX, e.clientY, cleanSeps([
    c.type === 'text' && { label: 'Mark As Read', action: () => { markReadQuiet(cid); refresh(); } },
    c.type === 'voice' && (rtc.channelId === cid ? { label: 'Disconnect', danger: true, action: () => rtc.leave() } : { label: 'Join Voice', action: () => { rtc.join(cid); navigate(c.serverId, cid); } }),
    'sep',
    can(s, 'createInvite') && { label: 'Invite People', action: () => openInvite(c.serverId) },
    owner && { label: 'Edit Channel', action: () => openChannelModal(cid) },
    ...channelMoveItems(cid),
    owner && { label: 'Permissions', action: () => import('./channelperms.js').then((m) => m.openChannelPerms(cid)) },
    owner && {
      label: 'Delete Channel', danger: true,
      action: async () => {
        if (await confirmModal({ title: 'Delete Channel', body: t('Are you sure you want to delete {name}? This cannot be undone.', { name: `<b>${c.type === 'text' ? '#' : ''}${esc(c.name)}</b>` }), submit: 'Delete Channel', danger: true })) {
          const r = await req('channel:delete', { channelId: cid });
          if (r.error) toast(r.error, 'error');
        }
      },
    },
    'sep',
    { label: 'Copy Channel ID', icon: 'copy', action: () => copy(cid) },
  ]));
}

export function dmMenu(e, cid) {
  e.preventDefault();
  const c = S.channels[cid];
  if (!c) return;
  if (c.type === 'dm') {
    const other = c.recipients.find((r) => r !== S.me.id);
    return userMenu(e, other, { dm: cid });
  }
  menu(e.clientX, e.clientY, cleanSeps([
    { label: 'Mark As Read', action: () => { markReadQuiet(cid); refresh(); } },
    'sep',
    { label: 'Add Friends to DM', action: () => openGroupPicker(cid) },
    { label: t('Edit Group'), icon: 'edit', action: () => editGroup(cid) },
    { label: 'Call', action: () => startCall(cid) },
    'sep',
    ...muteItems(cid),
    'sep',
    { label: 'Leave Group', danger: true, action: () => leaveGroup(cid) },
    'sep',
    { label: 'Copy Channel ID', icon: 'copy', action: () => copy(cid) },
  ]));
}

// muting a DM or group, each thing on its own: its messages (no sound, no notification) and its calls (no ringing)
const MUTE_FOR = [[15, 'For 15 Minutes'], [60, 'For 1 Hour'], [480, 'For 8 Hours'], [1440, 'For 24 Hours'], [-1, 'Until I turn it back on']];
function mutedUntil(cid, kind) { const v = S.me.chatMute?.[cid]?.[kind]; return v === -1 || v > Date.now() ? v : 0; }
async function setChatMute(cid, kind, minutes) {
  const r = await req('chat:mute', { channelId: cid, kind, minutes });
  if (r.error) return toast(t(r.error), 'error');
  S.me.chatMute = r.chatMute;
  refresh();
}
function muteItems(cid) {
  return [['messages', 'Mute Messages', 'Unmute Messages'], ['calls', 'Mute Calls', 'Unmute Calls']].map(([kind, on, off]) => {
    const v = mutedUntil(cid, kind);
    if (v) return { label: t(off), icon: 'bell', hint: v === -1 ? '' : t('Until {time}', { time: new Date(v).toLocaleString([], { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }) }), action: () => setChatMute(cid, kind, 0) };
    return { label: t(on), sub: MUTE_FOR.map(([m, l]) => ({ label: t(l), action: () => setChatMute(cid, kind, m) })) };
  });
}

function markReadQuiet(cid) {
  const c = S.channels[cid];
  if (c?.lastMessageId) S.lastRead[cid] = c.lastMessageId;
  delete S.unreadCount[cid];
  emit('markread', cid);
}

export async function removeFromGroup(cid, uid) {
  const name = esc(uname(user(uid)));
  if (!(await confirmModal({ title: t('Remove From Group'), body: t('Remove {name} from this group? They can be added back later.', { name: `<b>${name}</b>` }), submit: t('Remove'), danger: true }))) return;
  const r = await req('group:remove', { channelId: cid, userId: uid });
  if (r.error) toast(t(r.error), 'error');
}

/** a group DM's name and picture (anyone in the group can change them, like on Discord) */
export async function editGroup(cid) {
  const c = S.channels[cid];
  if (!c || c.type !== 'group') return;
  const { dmIcon } = await import('./app.js');
  let icon = c.icon || null; // (what will be saved: a new picture, the old one, or null = the default)
  const preview = () => dmIcon({ ...c, icon }, 80);
  modal({
    title: t('Edit Group'), submit: t('Save'),
    body: `<div class="ge-icon"><div data-ge-pic>${preview()}</div><div class="ge-btns"><button type="button" class="btn btn-brand btn-sm" data-ge="pick">${esc(t('Change Picture'))}</button><button type="button" class="btn-link" data-ge="remove" ${icon ? '' : 'hidden'}>${esc(t('Remove Picture'))}</button></div></div>
      <label class="field-label">${esc(t('Group Name'))}</label><input class="input" name="n" maxlength="100" value="${esc(c.name || '')}" placeholder="${esc(channelTitle({ ...c, name: null }))}">`,
    onOpen: (form) => {
      const redraw = () => { $('[data-ge-pic]', form).innerHTML = preview(); $('[data-ge="remove"]', form).hidden = !icon; };
      form.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-ge]');
        if (!b) return;
        if (b.dataset.ge === 'remove') { icon = null; return redraw(); }
        const [file] = await pickFile('image/*', false, { aspect: 1, title: 'Crop Group Picture' });
        if (!file) return;
        try { icon = (await readImage(file, 256, { square: true, keepGifUnder: 380e3, gifSquare: true })).url; } catch { return toast(t("That picture can't be used. Try a PNG or JPG."), 'error'); }
        redraw();
      });
    },
    onSubmit: async (f) => {
      const r = await req('group:update', { channelId: cid, name: f.n.value, ...(icon !== (c.icon || null) ? { icon } : {}) });
      if (r?.error) return { error: t(r.error) };
    },
  });
}

export async function leaveGroup(cid) {
  if (!(await confirmModal({ title: `Leave '${channelTitle(S.channels[cid])}'`, body: t('Are you sure you want to leave this group? You won’t be able to rejoin unless you are re-invited.'), submit: 'Leave Group', danger: true }))) return;
  const r = await req('group:leave', { channelId: cid });
  if (r.error) toast(r.error, 'error');
}

export async function leaveServer(sid) {
  const s = S.servers[sid];
  if (!(await confirmModal({ title: `Leave '${s.name}'`, body: t("Are you sure you want to leave {name}? You won't be able to rejoin this server unless you are re-invited.", { name: `<b>${esc(s.name)}</b>` }), submit: 'Leave Server', danger: true }))) return;
  const r = await req('server:leave', { serverId: sid });
  if (r.error) toast(r.error, 'error');
}

export async function deleteServer(sid) {
  const s = S.servers[sid];
  if (!(await confirmModal({ title: `Delete '${s.name}'`, body: t('Are you sure you want to delete {name}? This action cannot be undone.', { name: `<b>${esc(s.name)}</b>` }), submit: 'Delete Server', danger: true }))) return;
  const r = await req('server:delete', { serverId: sid });
  if (r.error) toast(r.error, 'error');
}

function cleanSeps(items) {
  const out = [];
  for (const it of items.filter(Boolean)) {
    if (it === 'sep' && (out.length === 0 || out[out.length - 1] === 'sep')) continue;
    out.push(it);
  }
  while (out[out.length - 1] === 'sep') out.pop();
  return out;
}

// ---------------------------------------------------------------- profile popout

export function showProfile(uid, anchor, side = 'right') {
  return P.showProfile(uid, anchor, side);
}

// ---------------------------------------------------------------- names only you see, and server profiles

/** a name you give someone, shown instead of theirs everywhere, only to you */
export function setFriendName(uid) {
  const u = { ...user(uid), id: uid };
  const now = S.me.friendNames?.[uid] || '';
  modal({
    title: t('Nickname for {name}', { name: u.username }), submit: t('Save'),
    body: `<p class="modal-text">${t('Only you see this name. {name} sees their own name as always.', { name: `<b>@${esc(u.username)}</b>` })}</p>
      <input class="input" name="name" maxlength="32" value="${esc(now)}" placeholder="${esc(u.displayName || u.username)}" autocomplete="off">
      ${now ? `<button type="button" class="btn-link" data-clear>${t('Remove nickname')}</button>` : ''}`,
    onOpen: (form, api) => {
      form.name.select();
      form.querySelector('[data-clear]')?.addEventListener('click', async () => { const r = await req('friendname:set', { userId: uid, name: '' }); if (r.error) return api.error(t(r.error)); api.close(); refresh(); });
    },
    onSubmit: async (form) => {
      const r = await req('friendname:set', { userId: uid, name: form.name.value.trim() });
      if (r.error) return { error: t(r.error) };
      refresh();
    },
  });
}

/** which of your profile slots you wear in one server (Tide Plus and Tide Pro): your whole other profile there */
export function editServerProfile(serverId) {
  const s = S.servers[serverId];
  if (!s) return;
  if ((S.me.sub?.tier || 0) < 2 && !s.boost?.perks?.profilesForAll) { // (a boost level 3 server: everyone may)
    return import('./app.js').then((m) => m.openSubTab?.());
  }
  const slots = S.me.profileSlots || [];
  let pick = S.me.serverSlots?.[serverId] ?? null;
  const row = (i, x) => `<button type="button" class="ssp-opt ${pick === i ? 'on' : ''}" data-pick="${i === null ? '' : i}" ${x && (!x.filled || x.locked) ? 'disabled' : ''}>
    ${x ? (x.filled ? avatar({ avatar: x.avatar, avatarColor: x.avatarColor, frame: null }, 36) : `<span class="ssp-empty">${icon(x.locked ? 'lock' : 'plus', 16)}</span>`) : avatar(S.me, 36, { frame: false })}
    <span><b data-nt>${x ? esc(x.name || t('Profile {n}', { n: i + 1 })) : t('My normal profile')}</b><small>${x ? (x.filled ? t('Profile {n}', { n: i + 1 }) : x.locked ? t('Profile slots 6-10 come with Tide.') : t('Empty')) : t('The one I wear everywhere')}</small></span></button>`;
  modal({
    title: t('Server Profile: {server}', { server: s.name }), submit: t('Save'),
    body: `<p class="modal-text">${t('Pick the profile you wear in this server. It is a whole profile: name, picture, banner, colours, frame and bio. Make and edit them in Settings → Profiles (Fast-Change).')}</p>
      <div class="ssp-list">${row(null, null)}${slots.map((x, i) => row(i, x)).join('')}</div>
      <button type="button" class="btn-link" data-edit-slots>${icon('edit', 14)} ${t('Edit my profiles')}</button>`,
    onOpen: (form, api) => {
      form.addEventListener('click', (e) => {
        const b = e.target.closest('[data-pick]');
        if (b) { pick = b.dataset.pick === '' ? null : Number(b.dataset.pick); form.querySelectorAll('.ssp-opt').forEach((o) => o.classList.toggle('on', o === b)); }
        if (e.target.closest('[data-edit-slots]')) { api.close(); import('./settings.js').then((m) => m.openSettings('profile')); }
      });
    },
    onSubmit: async () => {
      const r = await req('server:slot', { serverId, slot: pick });
      if (r.error) return { error: t(r.error) };
      toast(t('Server profile saved.'));
    },
  });
}
