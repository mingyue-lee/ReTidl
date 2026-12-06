// Names, pictures, times and short texts, the same way the web app shows them.
import { S, user } from './data';
import { t } from './i18n';
import { LANG, url } from './config';

const AVATAR_COLORS = ['#5865f2', '#757e8a', '#3ba55c', '#faa61a', '#ed4245', '#eb459e', '#9b59b6', '#1abc9c'];
export function avatarUrl(u) {
  if (u?.avatar) return url(u.avatar);
  const i = AVATAR_COLORS.indexOf(String(u?.avatarColor || '').toLowerCase());
  return url(`/avatars/default-${i < 0 ? 0 : i}.png`);
}
/** someone's name: the nickname you gave them (only you see it) first, then their display name, then username */
export const uname = (u) => (u?.id && S.me?.friendNames?.[u.id]) || u?.displayName || u?.username || 'ReTidl';
/**
 * The colour someone's name is drawn in, as on the web: in a server, their highest role that has a colour
 * (public/js/perms.js roleColor); otherwise a supporter's own name colour (the first of their two). null: the default.
 */
export function nameColor(serverId, id) {
  const s = serverId && S.servers[serverId];
  if (s) {
    const mine = new Set(s.memberRoles?.[id] || []);
    const r = (s.roles || []).find((x) => mine.has(x.id) && x.color);
    if (r) return r.color;
  }
  const c = (id === S.me?.id ? S.me : S.users[id])?.nameStyle?.colors?.[0];
  return /^#[0-9a-f]{6}$/i.test(c || '') ? c : null;
}

export const STATUS = { online: 'Online', idle: 'Idle', dnd: 'Do Not Disturb', invisible: 'Invisible', offline: 'Offline' };
export const statusColor = (st) => ({ online: '#3ba55c', idle: '#faa61a', dnd: '#ed4245' }[st] || '#80848e');
export function statusLine(u) {
  const custom = [u?.statusEmoji, u?.customStatus].filter(Boolean).join(' ');
  if (custom) return custom;
  return t(STATUS[u?.status === 'invisible' ? 'offline' : u?.status || 'offline']);
}

const pad = (n) => String(n).padStart(2, '0');
const sameDay = (a, b) => new Date(+a).toDateString() === new Date(+b).toDateString();
export const clock = (ts) => { const d = new Date(+ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const LOCALE = LANG === 'tr' ? 'tr-TR' : undefined;

/** a chat list's time: today the hour, then "Yesterday", the weekday, and a date for older */
export function listTime(ts) {
  const now = new Date(), y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (sameDay(ts, now)) return clock(ts);
  if (sameDay(ts, y)) return t('Yesterday');
  if (now - ts < 6 * 86400e3) return new Date(+ts).toLocaleDateString(LOCALE, { weekday: 'long' });
  return new Date(+ts).toLocaleDateString(LOCALE, { day: '2-digit', month: '2-digit', year: '2-digit' });
}
/** the line between days in a chat */
export function dayLabel(ts) {
  const now = new Date(), y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (sameDay(ts, now)) return t('Today');
  if (sameDay(ts, y)) return t('Yesterday');
  return new Date(+ts).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', year: 'numeric' });
}
export { sameDay };

/** plain text for a list: custom emoji as :name:, mentions as @name, no markdown signs */
export function plain(text) {
  return String(text || '')
    .replace(/<:([a-z0-9_]{2,32}):[a-f0-9]{40}\.[a-z]+>/gi, ':$1:')
    .replace(/<@!?(\d+)>/g, (_, id) => '@' + (S.users[id]?.username || '…'))
    .replace(/<@&\d+>/g, '@rol')
    .replace(/[*_~`|]+/g, '');
}

/** the line under a chat's name in the list */
export function previewText(c, p) {
  const who = p.a === S.me?.id ? `${t('You')}: ` : c.type === 'group' ? `${uname(user(p.a))}: ` : '';
  if (p.k === 'ft_match') return `🤝 ${t('You found each other on FriendTidl! Say hi.')}`;
  const kind = { voice: `🎤 ${t('Voice message')}`, video: `🎬 ${t('Video')}`, img: `📷 ${t('Photo')}`, gif: 'GIF', sticker: t('Sticker'), poll: `📊 ${t('Poll')}`, gift: `🎁 ${t('Gift')}` }[p.k];
  const text = plain(p.t);
  return who + (text ? (kind ? `${kind} · ${text}` : text) : kind || '');
}

export function channelTitle(c) {
  if (!c) return '';
  if (c.type === 'dm') return uname(user(c.recipients.find((r) => r !== S.me?.id) || S.me?.id));
  if (c.type === 'group') return c.name || c.recipients.filter((r) => r !== S.me?.id).map((r) => uname(user(r))).join(', ');
  return c.name;
}
