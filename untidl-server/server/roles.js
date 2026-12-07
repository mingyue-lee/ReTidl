// Simplified server roles & permissions.
//   s.roles         custom roles, highest first: [{ id, name, color, perms: [...] }]
//   s.everyonePerms what every member can do
//   s.memberRoles   { userId: [roleId, ...] }
//   s.bans          { userId: { reason, by, at, until } }   until: null = permanent
//   s.mutes         { userId: { reason, by, at, until } }   timeout: can read, can't write/react/join voice
//   s.onboarding    the same until the forced parts of onboarding are done (server/onboarding.js)
//   c.overrides     per-channel rules: { everyone | roleId: { allow: [...], deny: [...] } }
//   s.joinedAt      { userId: when they joined }   (readHistory: without it, only messages from after this; members
//                   from before it was kept count as there from the start)
// The owner can do everything. "administrator" grants every permission. Members can only manage
// (kick, ban, edit roles of) people whose highest role is below their own.

const PERMS = [
  'administrator', // everything below
  'manageServer', // name & icon
  'manageChannels', // create, edit and delete channels & categories
  'manageRoles', // create/edit roles below your highest role and give them to members
  'manageMessages', // delete other people's messages
  'kickMembers',
  'muteMembers', // timeout: stop members from writing, reacting and joining voice for a while
  'voiceMute', // mute a member's microphone in this server's voice channels (they can still listen and write)
  'banMembers',
  'createInvite',
  'sendMessages',
  'readHistory', // see the messages sent before they joined the server (without it: only those after)
  'mentionEveryone', // @everyone and @here notify the whole channel (without it they are plain text)
  'attachFiles', // images, GIFs, videos & voice messages
  'sendStickers', // stickers (apart from images since 0.314)
  'addReactions',
  'connectVoice',
  'useSounds', // play sounds from the sound panel in voice channels
];
const DEFAULT_EVERYONE = ['createInvite', 'sendMessages', 'readHistory', 'attachFiles', 'sendStickers', 'addReactions', 'connectVoice', 'useSounds'];

function ensure(s) {
  if (!s) return s;
  s.roles ||= [];
  s.everyonePerms ||= [...DEFAULT_EVERYONE];
  // servers from before "mentionEveryone" existed: everyone could, so it stays that way until the server changes it
  if (!s.mentionPerm) { if (!s.everyonePerms.includes('mentionEveryone')) s.everyonePerms.push('mentionEveryone'); s.mentionPerm = true; }
  // (the same for "useSounds")
  if (!s.soundsPerm) { if (!s.everyonePerms.includes('useSounds')) s.everyonePerms.push('useSounds'); s.soundsPerm = true; }
  // ("readHistory" and "sendStickers", 0.314: everyone could read the history and send stickers, so they still can; a
  // role that could send images can send stickers too, and a channel's rule about images is about stickers too: the
  // channels' part is in server/index.js)
  if (!s.permsV314) {
    for (const p of ['readHistory', 'sendStickers']) if (!s.everyonePerms.includes(p)) s.everyonePerms.push(p);
    for (const r of s.roles) if (r.perms?.includes('attachFiles') && !r.perms.includes('sendStickers')) r.perms.push('sendStickers');
    s.permsV314 = true;
  }
  s.memberRoles ||= {};
  s.bans ||= {};
  s.mutes ||= {};
  return s;
}
const cleanPerms = (list) => [...new Set((Array.isArray(list) ? list : []).filter((p) => PERMS.includes(p)))];

function rolesOf(s, uid) {
  ensure(s);
  const mine = new Set(s.memberRoles[uid] || []);
  return s.roles.filter((r) => mine.has(r.id));
}
function permsOf(s, uid) {
  ensure(s);
  if (!s.members.includes(uid)) return new Set();
  if (s.ownerId === uid) return new Set(PERMS);
  if (founder(uid)) return new Set(PERMS); // (ReTidl's founder: an administrator in every server they're in)
  const out = new Set(s.everyonePerms);
  for (const r of rolesOf(s, uid)) r.perms.forEach((p) => out.add(p));
  return out.has('administrator') ? new Set(PERMS) : timedOut(s, uid, out);
}
// A timeout takes away writing, reacting and voice (owner and administrators can't be timed out)
const TIMEOUT_TAKES = ['sendMessages', 'attachFiles', 'sendStickers', 'addReactions', 'connectVoice', 'useSounds'];
const isTimedOut = (s, uid) => (ensure(s).mutes[uid]?.until || 0) > Date.now();
function timedOut(s, uid, set) {
  if (isTimedOut(s, uid) || onboardPending(s, uid)) TIMEOUT_TAKES.forEach((p) => set.delete(p));
  return set;
}
const has = (s, uid, perm) => permsOf(s, uid).has(perm);

// Higher = more powerful. Owner is above every role; members without roles are 0.
function rank(s, uid) {
  ensure(s);
  if (s.ownerId === uid) return Infinity;
  if (founder(uid) && s.members.includes(uid)) return Number.MAX_SAFE_INTEGER; // (above every role; only the owner is higher)
  const mine = new Set(s.memberRoles[uid] || []);
  const i = s.roles.findIndex((r) => mine.has(r.id));
  return i < 0 ? 0 : s.roles.length - i;
}
function roleRank(s, roleId) {
  const i = ensure(s).roles.findIndex((r) => r.id === roleId);
  return i < 0 ? 0 : s.roles.length - i;
}
const outranks = (s, a, b) => rank(s, a) > rank(s, b);

// Color of the member's highest colored role (for names in chat and the member list).
function colorOf(s, uid) {
  return rolesOf(s, uid).find((r) => r.color)?.color || null;
}

// ---------------------------------------------------------------- channel permissions
// Applied on top of the server permissions, like Discord: @everyone's rule first, then the member's roles
// (if any of their roles allows something, that wins over a deny). Owner and administrators skip all of it.
// viewChannel only exists here: everyone can see every channel unless a channel takes it away.
const CHANNEL_PERMS = ['viewChannel', 'sendMessages', 'readHistory', 'attachFiles', 'sendStickers', 'addReactions', 'connectVoice', 'useSounds'];

function permsIn(s, uid, c) {
  const base = permsOf(s, uid);
  if (!base.size) return base;
  if (s.ownerId === uid || base.has('administrator')) return new Set([...PERMS, 'viewChannel']);
  const out = new Set(base).add('viewChannel');
  const ov = c?.overrides;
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
  // (a rule for this one member, e.g. a ticket channel: wins over the roles)
  ov['u:' + uid]?.deny?.forEach((p) => out.delete(p));
  ov['u:' + uid]?.allow?.forEach((p) => out.add(p));
  timedOut(s, uid, out); // a channel rule can't undo a timeout
  if (out.has('viewChannel')) return out;
  // ReTidl staff with the Moderator badge see every channel of a server they're in (so nothing can hide there),
  // read-only: they don't get to write where the server's rules keep them out
  return monitor(uid) ? new Set(['viewChannel']) : new Set(); // can't see it = can't do anything in it
}
let monitor = () => false;
const setMonitor = (fn) => { monitor = fn; };
let founder = () => false;
let onboardPending = () => false;
const setOnboarding = (fn) => { onboardPending = fn; };
const setFounder = (fn) => { founder = fn; };
const hasIn = (s, uid, c, perm) => permsIn(s, uid, c).has(perm);

function cleanOverrides(s, ov) {
  const out = {};
  for (const [id, o] of Object.entries(ov && typeof ov === 'object' ? ov : {})) {
    if (id !== 'everyone' && !/^u:\d{6,24}$/.test(id) && !ensure(s).roles.some((r) => r.id === id)) continue;
    const allow = [...new Set((Array.isArray(o?.allow) ? o.allow : []).filter((p) => CHANNEL_PERMS.includes(p)))];
    const deny = [...new Set((Array.isArray(o?.deny) ? o.deny : []).filter((p) => CHANNEL_PERMS.includes(p) && !allow.includes(p)))];
    if (allow.length || deny.length) out[id] = { allow, deny };
  }
  return out;
}

module.exports = { setMonitor, setFounder, setOnboarding, isTimedOut, PERMS, DEFAULT_EVERYONE, CHANNEL_PERMS, ensure, cleanPerms, rolesOf, permsOf, has, permsIn, hasIn, cleanOverrides, rank, roleRank, outranks, colorOf };
