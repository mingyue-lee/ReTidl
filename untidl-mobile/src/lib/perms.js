// What I may do in a server, to show only the buttons that work (the web app's perms.js; the server always checks
// again). The owner may do everything; otherwise @everyone's permissions plus my roles', and Administrator is all.
import { S } from './data';

/** the permissions of `uid` (me) in server `s` */
export function permsOf(s, uid = S.me?.id) {
  if (!s || !s.members?.includes(uid)) return new Set();
  if (s.ownerId === uid) return new Set(['*']);
  if (uid === S.me?.id && S.me?.founder) return new Set(['*']); // (ReTidl's founder: an administrator everywhere)
  const mine = new Set(s.memberRoles?.[uid] || []);
  const out = new Set(s.everyonePerms || []);
  for (const r of s.roles || []) if (mine.has(r.id)) (r.perms || []).forEach((p) => out.add(p));
  return out.has('administrator') ? new Set(['*']) : out;
}
/** may I do `perm` in server `s` (an object or its id) */
export function can(s, perm) {
  const p = permsOf(typeof s === 'string' ? S.servers[s] : s);
  return p.has('*') || p.has(perm);
}
/** may I open Server Settings (any of the permissions that have a page there, or ReTidl staff) */
export const canOpenSettings = (s) => !!S.me?.founder || ['manageServer', 'manageRoles', 'kickMembers', 'banMembers'].some((p) => can(s, p));
