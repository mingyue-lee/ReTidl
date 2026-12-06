// The Admin Panel's moderation actions (public/js/admin.js warnUser, muteUser, banUser...): each asks what it needs
// (a reason, how long) and calls the server; they resolve true when something was done, so the page reloads.
import { S, req } from '../lib/data';
import { run, staffCan } from '../lib/admin';
import { t } from '../lib/i18n';
import { Btn, Btns, ask, confirm, reasonField, toast } from './AdminKit';

const DUR = (list) => list.map(([v, l]) => [v, t(l)]);

export async function warnUser(uid, name) {
  const v = await ask({ title: t('Warn {name}', { name }), submit: 'Send Warning', danger: true, fields: [reasonField('Warning message', 'The user sees this message the next time they open ReTidl.')] });
  return !!(v && (await run('admin:warn', { userId: uid, reason: v.reason }, 'Warning sent')));
}
export async function muteUser(uid, name) {
  const v = await ask({
    title: t('Mute {name}', { name }), desc: t("Muted users can't send messages, react, add friends or create servers."), submit: 'Mute', danger: true,
    fields: [{ k: 'minutes', type: 'choice', label: 'Duration', options: DUR([[60, '1 hour'], [360, '6 hours'], [1440, '1 day'], [4320, '3 days'], [10080, '1 week'], [43200, '30 days']]) }, reasonField('Reason', 'Shown to the user.')],
  });
  return !!(v && (await run('admin:mute', { userId: uid, minutes: v.minutes, reason: v.reason }, 'User muted')));
}
export async function lockLive(uid, name) {
  const v = await ask({
    title: t('Take live access from {name}', { name }), desc: t('Their camera and screen sharing stop now, and they cannot turn them on.'), submit: 'Take away', danger: true,
    fields: [{ k: 'days', type: 'choice', label: 'Duration', options: DUR([[1, '1 day'], [7, '1 week'], [30, '30 days'], [365, '1 year'], [36500, 'Permanent']]) }, reasonField('Reason', 'Shown to the user.')],
  });
  return !!(v && (await run('admin:video', { userId: uid, mode: 'lock', days: v.days, reason: v.reason }, 'Live access taken away')));
}
export async function banUser(uid, name) {
  // the accounts that look like the same person: the sure ones (same device) are ticked; a similar browser or a shared
  // network alone can be family, a school or a phone network, so those wait for the moderator to tick them
  const links = ((await req('admin:links', { userId: uid })).links || []).filter((l) => !l.banned && !l.user?.staff);
  const why = (l) => [l.devs && t('same device'), l.fps && t('similar browser'), l.nets && t('same network')].filter(Boolean).join(' · ');
  const v = await ask({
    title: t('Ban {name}', { name }), desc: t('The user is logged out everywhere and cannot log in until the ban ends.'), submit: 'Ban', danger: true,
    fields: [
      { k: 'days', type: 'choice', label: 'Duration', options: DUR([[1, '1 day'], [3, '3 days'], [7, '1 week'], [30, '30 days'], [0, 'Permanent']]) },
      reasonField('Reason', 'Shown to the user when they try to log in.'),
      links.length && { k: 'alts', type: 'checks', label: `${t('Their other accounts')} — ${links.length}`, hint: 'Ticked accounts are banned too, for as long and with the same reason. Accounts that only share a network may be someone else (family, school): tick them only if you are sure.', options: links.map((l) => [l.user.id, `${l.user.displayName || l.user.username} (@${l.user.username})`, why(l)]), value: links.filter((l) => l.devs > 0).map((l) => l.user.id) },
      { type: 'note', text: t('Their devices, networks and email are blocked too, so they cannot make a new account. Networks are blocked for up to a year (other people may share them); devices and email for as long as the ban.') },
    ].filter(Boolean),
  });
  if (!v) return false;
  const r = await run('admin:ban', { userId: uid, days: v.days, reason: v.reason, alts: v.alts || [] });
  if (!r) return false;
  toast(t('User banned · {d} device(s), {n} network(s) blocked', { d: r.devs || 0, n: r.ips || 0 }) + (r.alts ? ' · ' + t('{n} other account(s) banned too', { n: r.alts }) : ''));
  return true;
}
export async function resetProfile(uid, name, preset = []) {
  const v = await ask({
    title: t('Reset profile of {name}', { name }), submit: 'Reset', danger: true,
    fields: [{ k: 'fields', type: 'checks', options: [['avatar', t('Profile Picture')], ['name', t('Display Name, pronouns & tag')], ['banner', t('Banner')], ['bio', t('About Me')], ['status', t('Custom Status')]], value: preset }, reasonField('Reason', 'Shown to the user.')],
    check: (x) => (!x.fields?.length ? t('Choose at least one thing to reset.') : ''),
  });
  return !!(v && (await run('admin:reset', { userId: uid, fields: v.fields, reason: v.reason }, 'Profile reset')));
}
export async function deleteUser(uid, name) {
  const v = await ask({ title: t('Delete account of {name}', { name }), desc: t('This permanently removes their profile, email and friends. Their messages stay but show as "Deleted User". This cannot be undone.'), submit: 'Delete Account', danger: true, fields: [reasonField('Reason (for the audit log)')] });
  return !!(v && (await run('admin:deleteUser', { userId: uid, reason: v.reason }, 'Account deleted')));
}
export async function deleteServer(sid, name) {
  const v = await ask({ title: t("Delete '{name}'", { name }), desc: t('The server, its channels and messages are deleted for everyone. The owner is told why.'), submit: 'Delete Server', danger: true, fields: [reasonField('Reason', 'Shown to the server owner.')] });
  return !!(v && (await run('admin:deleteServer', { serverId: sid, reason: v.reason }, 'Server deleted')));
}
export async function deleteMessages(channelId, ids) {
  const v = await ask({ title: ids.length === 1 ? t('Delete Message') : t('Delete {n} Messages', { n: ids.length }), submit: 'Delete', danger: true, fields: [reasonField('Reason (for the audit log)')] });
  if (!v) return false;
  const r = await run('admin:deleteMessages', { channelId, messageIds: ids, reason: v.reason });
  if (r) toast(t('{n} message(s) deleted', { n: r.deleted }));
  return !!r;
}
async function refuseUser(uid, name, vanish) {
  const ok = await confirm(
    vanish ? t('Refuse and delete {name} silently?', { name }) : t('Refuse connection to {name}?', { name }),
    vanish
      ? t('Every network and device {name} used is refused (Cloudflare’s own error page), and their account is deleted the same way as when someone deletes it themselves: it is disabled now and gone for good after 14 days. Nothing is written in the audit log, so to everyone else it looks like they deleted their account.', { name })
      : t('Every network and device {name} used is refused: the connection is dropped and Cloudflare blocks the address, so they only get Cloudflare’s own error page. New networks they bring a refused device to are refused too. Nobody else on those networks can open ReTidl either.', { name }),
    vanish ? 'Refuse and delete' : 'Refuse connection', true);
  if (!ok) return false;
  const r = await run('admin:refuse', { userId: uid, on: true, ...(vanish ? { vanish: true } : {}) });
  if (r) toast(t('Refused: {n} network(s), {d} device(s)', { n: r.nets, d: r.devs }));
  return !!r;
}
async function markUnderage(uid, name) {
  const v = await ask({
    title: t('Mark @{name} as under 13?', { name }), submit: 'Lock the account', danger: true,
    desc: t('Their account is locked: they can’t send, post or call anything until they prove they are 13 or older with a date of birth and an ID photo (Admin Panel → Age Checks). Nothing they made is deleted.'),
    fields: [{ k: 'reason', type: 'text', label: 'Why (only staff see it)', placeholder: t('e.g. said they are 11 in a voice chat'), max: 200 }],
  });
  return !!(v && (await run('admin:underage', { userId: uid, on: true, reason: v.reason }, 'Account locked: under 13')));
}

/** the buttons for one account (only those this staff member may use); after(): reload the page */
export function UserActions({ u, after, preset }) {
  if (!u || u.deleted || u.founder || u.id === S.me?.id) return null;
  const name = u.displayName || u.username;
  const acts = [
    staffCan('warn') && ['warning', 'Warn', 'grey', () => warnUser(u.id, name)],
    staffCan('mute') && (u.mute ? ['mic', 'Unmute', 'grey', async () => !!(await run('admin:mute', { userId: u.id, minutes: 0 }, 'User unmuted'))] : ['mic-off', 'Mute', 'grey', () => muteUser(u.id, name)]),
    staffCan('mute') && (u.liveLock ? ['videocam', 'Give live access back', 'grey', async () => !!(await run('admin:video', { userId: u.id, mode: 'unlock' }, 'Live access given back'))] : ['videocam-off', 'Take live access', 'grey', () => lockLive(u.id, name)]),
    staffCan('ban') && (u.ban ? ['shield', 'Unban', 'grey', async () => !!(await run('admin:ban', { userId: u.id, days: -1 }, 'User unbanned'))] : ['gavel', 'Ban', 'redline', () => banUser(u.id, name)]),
    staffCan('ban') && (!u.staff || S.me?.founder) && !u.founder && u.id !== S.me?.id && (u.underage ? ['shield', 'Not under 13', 'grey', async () => !!(await run('admin:underage', { userId: u.id, on: false }, 'Account opened again'))] : ['lock', 'Under 13', 'grey', () => markUnderage(u.id, name)]),
    S.me?.founder && !u.founder && u.id !== S.me?.id && (u.refused ? ['shield', 'Stop refusing', 'grey', async () => !!(await run('admin:refuse', { userId: u.id, on: false }, 'They can connect again'))] : ['block', 'Refuse connection', 'redline', () => refuseUser(u.id, name, false)]),
    S.me?.founder && !u.founder && u.id !== S.me?.id && !u.refused && !u.deactivated && ['delete-forever', 'Refuse and delete (silent)', 'redline', () => refuseUser(u.id, name, true)],
    staffCan('reset') && ['person', 'Reset Profile', 'grey', () => resetProfile(u.id, name, preset || [])],
    staffCan('deleteUser') && ['delete', 'Delete Account', 'redline', () => deleteUser(u.id, name)],
  ].filter(Boolean);
  if (!acts.length) return null;
  return <Btns>{acts.map(([icon, label, kind, fn]) => <Btn key={label} icon={icon} label={t(label)} kind={kind} onPress={async () => { if (await fn()) after?.(); }} />)}</Btns>;
}
