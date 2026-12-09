import { lsGet, lsSet } from './util.js';
import { icon } from './icons.js';

export const S = {
  me: null,
  users: {},
  rels: {},
  channels: {},
  servers: {},
  serverOrder: [],
  messages: {},   // channelId -> [msg]
  hasMore: {},
  loading: {},
  voice: {},      // userId -> { channelId, muted, deafened, video, screen }
  calls: {},      // channelId -> { ringing, startedBy, active }
  typing: {},     // channelId -> { userId: timeout }
  view: { guild: '@me', channel: null, friendsTab: 'online' },
  lastChannel: lsGet('accord.lastChannel', {}),
  lastRead: {},
  unreadCount: {}, // channelId -> count (this session, DMs)
  previews: {}, // DM channelId -> its last message, short (previewOf): the phone app's chat list
  reply: null,     // { channelId, messageId }
  editing: null,   // messageId
  showMembers: lsGet('accord.showMembers', true),
  collapsed: new Set(lsGet('accord.collapsed', [])),
  hiddenDMs: new Set(),
};

export function persistView() {
  lsSet('accord.lastChannel', S.lastChannel);
  lsSet('accord.showMembers', S.showMembers);
  lsSet('accord.collapsed', [...S.collapsed]);
  if (S.me) {
    lsSet('accord.lastRead.' + S.me.id, S.lastRead);
    lsSet('accord.hiddenDMs.' + S.me.id, [...S.hiddenDMs]);
  }
}

/**
 * The attributes that show someone's supporter name style on the element their name sits in: a font (Tide Pro)
 * and a two-colour gradient (Tide Plus and up). `plain`: leave the gradient out (the name already has a role colour).
 */
export function nameAttrs(u, plain = false) {
  const n = u?.nameStyle;
  if (!n) return '';
  const ok = (c) => /^#[0-9a-f]{6}$/i.test(c);
  return (n.font && /^[a-z]+$/.test(n.font) ? ` data-nf="${n.font}"` : '')
    + (n.anim && /^[a-z]+$/.test(n.anim) ? ` data-na="${n.anim}"` : '')
    + (!plain && n.colors?.length === 2 && n.colors.every(ok) ? ` data-ng style="--n1:${n.colors[0]};--n2:${n.colors[1]}"` : '');
}

export function user(id) {
  const u = (S.me && id === S.me.id ? S.me : S.users[id]) || { id, username: 'unknown-user', displayName: 'Unknown User', avatarColor: '#747f8d', status: 'offline' };
  // inside a server: the profile slot they wear there (Tide Plus: their whole other profile), over their own
  const sp = S.view?.guild && S.view.guild !== '@me' ? S.servers[S.view.guild]?.profiles?.[id] : null;
  return sp ? { ...u, ...sp, serverProfile: S.view.guild } : u;
}
/** someone's name: the one you gave them (seen only by you) first, then their server or own display name */
export const uname = (u) => S.me?.friendNames?.[u.id] || u.displayName || u.username;
const escName = (v) => String(v).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
/** someone's name as HTML, in their supporter name style (font, colours, moving effect) wherever it is shown */
/** the blue tick of verified accounts, after their name wherever it shows (it grows with the text around it) */
/** the shield of ReTidl's moderators, wherever the blue tick shows */
export const modMark = (u) => (u?.badges?.includes('mod') ? `<span class="verified-mark vt mod-mark" data-tip="ReTidl Moderator">${icon('shield', 16)}</span>` : '');
export const tickHTML = (u) => (u?.badges?.includes('verified') ? `<span class="verified-mark vt" data-tip="Verified">${icon('verified', 16)}</span>` : '') + modMark(u) + kingdomMark(u) + botTag(u);
/** a small crown for citizens of the Kingdom of ReTidl (a passport for visa holders), wherever the blue tick shows (server/kingdom.js) */
export const kingdomMark = (u) => {
  const k = u?.kingdom?.status;
  if (k === 'citizen') return `<span class="kd-mark citizen" data-tip="Citizen of the Kingdom of ReTidl">${icon('crown', 14)}</span>`;
  if (k === 'visa') return `<span class="kd-mark visa" data-tip="Visa holder">${icon('id', 14)}</span>`;
  return '';
};
/** the BOT tag after a bot's name (with a tick for ReTidl's own bots) */
export const botTag = (u) => (u?.bot ? `<span class="bot-tag" ${u.botVerified ? 'data-tip="Verified bot"' : ''}>${u.botVerified ? icon('check', 12) : ''}BOT</span>` : '');
export const nameHTML = (u, plain = false) => (u ? `<span class="nm" data-nt${nameAttrs(u, plain)}>${escName(uname(u))}</span>${tickHTML(u)}` : '');

export function dmOther(c) {
  return user(c.recipients.find((r) => r !== S.me.id) || S.me.id);
}
export function channelTitle(c) {
  if (!c) return '';
  if (c.type === 'om') return 'OmTidl';
  if (c.type === 'dm') return uname(dmOther(c));
  if (c.type === 'group') {
    if (c.name) return c.name;
    const others = c.recipients.filter((r) => r !== S.me.id).map((r) => uname(user(r)));
    return others.join(', ') || 'Unnamed';
  }
  return c.name;
}

export const isDMish = (c) => c && (c.type === 'dm' || c.type === 'group');

export function serverChannels(s) {
  return (s?.channels || []).map((id) => S.channels[id]).filter(Boolean);
}

export function isUnread(c) {
  if (!c || !c.lastMessageId) return false;
  const r = S.lastRead[c.id];
  return !r || c.lastMessageId > r;
}
export function markRead(cid) {
  const c = S.channels[cid];
  if (!c) return;
  if (c.lastMessageId) S.lastRead[cid] = c.lastMessageId;
  delete S.unreadCount[cid];
  persistView();
  emit('markread', cid); // DMs tell the other person ("Read")
}

export function voiceMembers(cid) {
  return Object.entries(S.voice)
    .filter(([, v]) => v.channelId === cid)
    .map(([uid]) => uid);
}

/** a message, short (the same shape as previewOf in server/index.js) */
export function previewOf(m) {
  const k = m.e2e && !m.e2eOk ? 'e2e' : m.voice ? 'voice' : m.video ? 'video' : m.attachments?.length ? 'img' : m.gif ? 'gif' : m.sticker ? 'sticker' : m.poll ? 'poll' : m.gift ? 'gift' : m.type !== 'default' ? m.type : null;
  return { id: m.id, a: m.authorId, ts: m.ts, t: (m.content || '').slice(0, 120), ...(k ? { k } : {}) };
}

export function sortedDMs() {
  return Object.values(S.channels)
    // (an empty DM the other person opened isn't yours to see until they write: it would only take space)
    .filter((c) => isDMish(c) && !S.hiddenDMs.has(c.id) && !(c.type === 'dm' && !c.lastMessageId && c.openedBy !== S.me?.id && S.view?.channel !== c.id))
    .sort((a, b) => (b.lastMessageId || b.id).localeCompare(a.lastMessageId || a.id));
}

export function friendsList() {
  return Object.entries(S.rels)
    .filter(([, t]) => t === 'friend')
    .map(([id]) => user(id));
}

// tiny event bus
const listeners = {};
export function on(ev, fn) {
  (listeners[ev] ||= []).push(fn);
}
export function emit(ev, ...args) {
  (listeners[ev] || []).forEach((fn) => fn(...args));
}

/** ReTidl staff: may this account do that? The founder may do everything; other staff what the founder ticked for them. */
export const staffCan = (perm) => !!S.me?.founder || !!S.me?.staffPerms?.includes(perm);
