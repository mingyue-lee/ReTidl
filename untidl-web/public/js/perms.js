// Server roles & permissions on the client (mirrors server/roles.js; the server always re-checks).
import { S, staffCan } from './state.js';

export const PERMS = [
  ['administrator', 'Administrator', 'Members with this permission have every permission. Be careful giving this out.'],
  ['manageServer', 'Manage Server', "Change the server's name and icon."],
  ['manageChannels', 'Manage Channels', 'Create, edit and delete channels and categories.'],
  ['manageRoles', 'Manage Roles', 'Create and edit roles below their highest role, and give them to members.'],
  ['manageMessages', 'Manage Messages', "Delete other members' messages."],
  ['kickMembers', 'Kick Members', 'Remove members from the server. They can rejoin with a new invite.'],
  ['muteMembers', 'Timeout Members', "Stop members from writing, reacting and joining voice for a while. They can still read."],
  ['voiceMute', 'Mute Members in Voice', "Turn off a member's microphone in this server's voice channels. They can still listen and write."],
  ['banMembers', 'Ban Members', 'Remove members and stop them from rejoining.'],
  ['createInvite', 'Create Invite', 'Invite new people to the server.'],
  ['sendMessages', 'Send Messages', 'Send messages in text channels.'],
  ['readHistory', 'Read Message History', 'See messages sent before they joined the server. Without it, they only see messages from after they joined.'],
  ['mentionEveryone', 'Mention @everyone and @here', 'Notify every member of a channel with @everyone or @here. Without it, they are just text.'],
  ['attachFiles', 'Send Images & GIFs', 'Upload images, videos and voice messages, and send GIFs.'],
  ['sendStickers', 'Send Stickers', 'Send stickers in text channels.'],
  ['addReactions', 'Add Reactions', 'Add new emoji reactions to messages.'],
  ['connectVoice', 'Connect to Voice', 'Join voice channels.'],
  ['useSounds', 'Play Sounds', 'Play sounds from the sound panel in voice channels.'],
];
const ALL = PERMS.map(([k]) => k);

/** Permissions a channel can change (Edit Channel → Permissions). */
export const CHANNEL_PERMS = [
  ['viewChannel', 'View Channel', 'See this channel and read its messages.'],
  ['sendMessages', 'Send Messages', 'Send messages in this channel.'],
  ['readHistory', 'Read Message History', 'See messages sent here before they joined the server.'],
  ['attachFiles', 'Send Images & GIFs', 'Upload images, videos and voice messages, and send GIFs.'],
  ['sendStickers', 'Send Stickers', 'Send stickers in this channel.'],
  ['addReactions', 'Add Reactions', 'Add new emoji reactions to messages.'],
  ['connectVoice', 'Connect to Voice', 'Join this voice channel.'],
  ['useSounds', 'Play Sounds', 'Play sounds from the sound panel in this voice channel.'],
];

/** a role whose members are listed apart in the member list, like Discord's "display separately": on unless it
 *  was switched off (a bot's own role: off unless switched on) */
export const hoisted = (r) => r.hoist ?? !r.managed;
export function rolesOf(s, uid) {
  const mine = new Set(s?.memberRoles?.[uid] || []);
  return (s?.roles || []).filter((r) => mine.has(r.id));
}
export function permsOf(s, uid = S.me?.id) {
  if (!s || !s.members?.includes(uid)) return new Set();
  if (s.ownerId === uid) return new Set(ALL);
  if (uid === S.me?.id && S.me?.founder) return new Set(ALL); // (ReTidl's founder: an administrator everywhere, as server/roles.js)
  const out = new Set(s.everyonePerms || []);
  for (const r of rolesOf(s, uid)) r.perms.forEach((p) => out.add(p));
  return out.has('administrator') ? new Set(ALL) : timedOut(s, uid, out);
}
/** Until when `uid` is timed out in server `s` (0 = not timed out). */
export const timeoutUntil = (s, uid = S.me?.id) => ((s?.mutes?.[uid] || 0) > Date.now() ? s.mutes[uid] : 0);
function timedOut(s, uid, set) {
  if (timeoutUntil(s, uid) || (uid === S.me?.id && s?.onboardPending)) ['sendMessages', 'attachFiles', 'sendStickers', 'addReactions', 'connectVoice', 'useSounds'].forEach((p) => set.delete(p));
  return set;
}
/** Can the current user do `perm` in server `s` (object or id)? */
export function can(s, perm, uid = S.me?.id) {
  if (typeof s === 'string') s = S.servers[s];
  return permsOf(s, uid).has(perm);
}
/** Permissions in one channel: server roles + the channel's own rules (mirrors server/roles.js permsIn). */
export function permsIn(c, uid = S.me?.id) {
  const s = c && S.servers[c.serverId];
  const base = permsOf(s, uid);
  if (!base.size) return base;
  if (s.ownerId === uid || base.has('administrator')) return new Set([...ALL, 'viewChannel']);
  const out = new Set(base).add('viewChannel');
  const ov = c.overrides;
  if (!ov) return out;
  ov.everyone?.deny?.forEach((p) => out.delete(p));
  ov.everyone?.allow?.forEach((p) => out.add(p));
  const allow = new Set();
  const deny = new Set();
  for (const r of rolesOf(s, uid)) {
    ov[r.id]?.deny?.forEach((p) => deny.add(p));
    ov[r.id]?.allow?.forEach((p) => allow.add(p));
  }
  deny.forEach((p) => out.delete(p));
  allow.forEach((p) => out.add(p));
  // (a rule for this one member, e.g. their ticket channel: wins over the roles, as on the server)
  ov['u:' + uid]?.deny?.forEach((p) => out.delete(p));
  ov['u:' + uid]?.allow?.forEach((p) => out.add(p));
  timedOut(s, uid, out);
  return out.has('viewChannel') ? out : new Set();
}
export const canIn = (c, perm, uid) => permsIn(c, uid).has(perm);
/** Channel that only some roles can see. */
export const isPrivate = (c) => !!c?.overrides?.everyone?.deny?.includes('viewChannel');

export function rank(s, uid) {
  if (!s) return 0;
  if (s.ownerId === uid) return Infinity;
  if (uid === S.me?.id && S.me?.founder && s.members?.includes(uid)) return Number.MAX_SAFE_INTEGER;
  const mine = new Set(s.memberRoles?.[uid] || []);
  const i = (s.roles || []).findIndex((r) => mine.has(r.id));
  return i < 0 ? 0 : s.roles.length - i;
}
export function roleRank(s, roleId) {
  const i = (s?.roles || []).findIndex((r) => r.id === roleId);
  return i < 0 ? 0 : s.roles.length - i;
}
export const outranks = (s, a, b) => rank(s, a) > rank(s, b);
/** Name color from the member's highest colored role (null = default). */
export function roleColor(s, uid) {
  return rolesOf(s, uid).find((r) => r.color)?.color || null;
}
/** Any of the permissions that open Server Settings. */
export const canOpenSettings = (s) => staffCan('vanity') || ['manageServer', 'manageRoles', 'kickMembers', 'banMembers'].some((p) => can(s, p));
