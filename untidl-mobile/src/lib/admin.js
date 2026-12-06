// The Admin Panel, native (app/admin/*): what staff may do, and the small helpers its pages share. The same rules and
// the same server events as the website's panel (public/js/admin.js); the server checks every one of them again.
import { S, req } from './data';
import { t } from './i18n';
import { toast } from '../components/AdminKit';

/** may I do `perm` (the founder may do everything) */
export const staffCan = (perm) => !!S.me?.founder || !!S.me?.staffPerms?.includes(perm);

// What staff can be allowed to do: [key, name, what it means] (public/js/admin.js STAFF_PERMS)
export const STAFF_PERMS = [
  ['badge', 'Moderator badge', 'Shows the "ReTidl Moderator" badge on their profile. It lets them do nothing more.'],
  ['stats', 'See the numbers', 'How many accounts, servers and banned accounts there are, and how many people are online.'],
  ['tickets', 'Reports and support tickets', 'Read them, answer as ReTidl Staff, and mark them resolved or closed.'],
  ['users', 'Look up accounts', 'Search accounts and open their page: profile, servers, reports about them, past moderation.'],
  ['emails', 'See email addresses', 'Of accounts and of people who wrote from the website. Without this they show as hidden.'],
  ['warn', 'Warn people', 'Send an official warning the person has to read.'],
  ['mute', 'Mute people', "Stop someone sending messages, reacting, adding friends or creating servers for a while."],
  ['ban', 'Ban and unban', 'Lock an account out of ReTidl for some days or for good, and lift bans.'],
  ['ipBan', 'Block networks (IP ban)', "With a ban, also block the network the person connects from, so they can't simply make a new account."],
  ['reset', 'Reset profiles', "Remove someone's picture, name, banner, bio or status."],
  ['cosmetics', 'See cosmetics and Dalga', 'See the frames, effects, banners and packs someone owns. Only the founder can take them or Dalga away.'],
  ['deleteUser', 'Delete accounts', 'Permanently remove an account. Cannot be undone.'],
  ['verify', 'Verified badge', 'Give or remove the verified badge.'],
  ['ambassadors', 'Ambassadors and codes', "Give or remove the ambassador role and manage everyone's ambassador codes."],
  ['servers', 'Look up servers', 'Search servers and see their owner, channels, members and reports.'],
  ['deleteServer', 'Delete servers', 'Remove a server for everyone. Cannot be undone.'],
  ['vanity', 'Special invite links', 'Set or remove a link like untidl.com/invite/name for a server.'],
  ['messages', 'Look up messages', 'Read server messages by their ID. Direct messages: only the founder.'],
  ['deleteMessages', 'Delete messages', "Delete other people's messages anywhere."],
  ['log', 'See the audit log', 'The record of everything staff have done.'],
  ['announcements', 'Announcements', 'Write, edit and delete ReTidl announcements.'],
  ['awards', 'Awards', 'Create awards, draw winners and message them.'],
  ['frames', 'Frames', 'Share the custom frame they wear with everyone (name, category, tier), and edit or remove shared frames.'],
  ['contests', 'Competitions', 'Host art competitions: create and edit them, pick the winners and remove entries.'],
  ['tournaments', 'Tournaments', 'Create and run tournaments.'],
  ['clips', 'Clips', "Approve or reject clips waiting for review, and delete any clip or comment. Their own clips skip the review."],
  ['subs', 'Supporter tiers', 'See supporters, and give or raise the supporter tier of an account. Only the founder can take a tier away or make it shorter.'],
  ['tutorials', 'Post tutorials', 'Post, rename and delete the videos in Clips → Tutorials.'],
];
export const PERM_LABEL = Object.fromEntries(STAFF_PERMS.map(([k, l]) => [k, l]));

/** the panel's pages, for this person: [key, title, icon, colour, badge] (the website's sections()) */
export function sections(stats) {
  const me = S.me || {};
  if (me.adminTestPending) return [['admintest', 'Admin test', 'verified-user', '#ed4245']];
  return [
    ['dashboard', 'Overview', 'dashboard', '#5865f2'],
    ['admins', 'Admins', 'admin-panel-settings', '#5e5ce6'],
    staffCan('tickets') && ['tickets', 'Tickets', 'confirmation-number', '#ff9f0a', stats?.unreadTickets],
    staffCan('users') && ['users', 'Users', 'person-search', '#0a84ff'],
    staffCan('users') && ['gone', 'Closed Accounts', 'person-off', '#8e8e93'],
    staffCan('servers') && ['servers', 'Servers', 'dns', '#30d158'],
    staffCan('messages') && ['messages', 'Messages', 'chat', '#64d2ff'],
    staffCan('awards') && ['awards', 'Awards', 'card-giftcard', '#ff375f'],
    staffCan('announcements') && ['announcements', 'Announcements', 'campaign', '#0a84ff'],
    staffCan('ambassadors') && ['codes', 'Ambassador Codes', 'badge', '#bf5af2'],
    staffCan('subs') && ['supporters', 'Supporters', 'favorite', '#ff2d55'],
    staffCan('ban') && ['banned', 'Banned Users', 'gavel', '#ed4245'],
    staffCan('ipBan') && ['networks', 'Banned Networks', 'block', '#ff453a'],
    staffCan('ban') && ['evasion', 'Ban Evasion', 'visibility', '#ff9f0a'],
    staffCan('ban') && ['raid', 'Raid', 'groups', '#ff6b00'],
    staffCan('ban') && ['agechecks', 'Age Checks', 'cake', '#ffd60a', stats?.ageChecks],
    staffCan('ban') && ['ftnames', 'FriendTidl Names', 'badge', '#7b5cff', stats?.ftNames],
    staffCan('mute') && ['live', 'Live Reports', 'videocam', '#ff2d55', me.liveOpen],
    me.founder && ['modmonth', 'Best Mod of the Month', 'star', '#ffcc00'],
    me.founder && ['alts', 'Alt Accounts', 'switch-account', '#8e8e93'],
    me.founder && ['botlogin', 'Log in as a Bot', 'smart-toy', '#5865f2'],
    (me.founder || me.adminTestApproved) && ['admintests', 'Admin Test', 'quiz', '#30d158'],
    staffCan('log') && ['log', 'Audit Log', 'history', '#8e8e93'],
  ].filter(Boolean);
}

export const when = (ts) => (ts ? new Date(+ts).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
export const day = (ts) => (ts ? new Date(+ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

/** a server event; its error is shown, `ok` is said when it worked; null when it failed */
export async function run(ev, data, ok) {
  const r = await req(ev, data);
  if (r?.error) { toast(t(r.error), true); return null; }
  if (ok) toast(t(ok));
  return r || {};
}

/** the little labels on an account (banned, muted, staff...): [text, colour] */
export function flags(u) {
  return [
    u.verified && [t('Verified'), '#0a84ff'],
    u.ambassador && [t('Ambassador'), '#0a84ff'],
    u.child && [t('Age 10-12'), '#ffcc00'],
    u.founder && [t('Founder'), '#bf5af2'],
    !u.founder && u.staff && [t('Staff'), '#bf5af2'],
    u.deleted && [t('Deleted'), '#8e8e93'],
    u.deactivated && [u.deleteAt ? t('Deletion pending') : t('Deactivated'), '#8e8e93'],
    u.ban && [u.ban.until ? t('Banned until {date}', { date: day(u.ban.until) }) : t('Banned'), '#ed4245'],
    u.ipBanUntil && [t('Network blocked until {date}', { date: day(u.ipBanUntil) }), '#ed4245'],
    u.mute && [t('Muted until {date}', { date: when(u.mute.until) }), '#ffcc00'],
    u.warnings && [u.warnings === 1 ? t('1 warning') : t('{n} warnings', { n: u.warnings }), '#ffcc00'],
  ].filter(Boolean);
}

const STATUS = { open: 'Open', resolved: 'Resolved', closed: 'Closed' };
export const statusText = (s) => t(STATUS[s] || s);
export const statusColor = (s) => ({ open: '#30d158', resolved: '#0a84ff', closed: '#8e8e93' }[s] || '#8e8e93');
const REASONS = { child: 'Child safety', spam: 'Spam or scam', harassment: 'Harassment or bullying', hate: 'Hate speech', sexual: 'Sexual or explicit content', violence: 'Violence or threats', selfharm: 'Self-harm or suicide', impersonation: 'Impersonation', illegal: 'Illegal content or activity', inappropriate: 'Inappropriate name or picture', other: 'Something else' };
const SUPPORT = { account: 'Account help', bug: 'Report a bug', appeal: 'Appeal a moderation decision', feedback: 'Feedback or idea', ambassador: 'Ask to be an Ambassador', other: 'Something else' };
export const categoryLabel = (tk) => (tk.kind === 'report' ? t(REASONS[tk.category] || 'Something else') : tk.category === 'verification' ? t('Blue tick request') : t(SUPPORT[tk.category] || 'Something else'));
export function ticketTitle(tk) {
  if (tk.kind === 'support') return tk.subject || '';
  if (tk.kind === 'clip') return t('Your clip was removed') + (tk.subject ? ` — ${tk.subject}` : '');
  const what = tk.targetType === 'messages' ? t('Messages') : tk.targetType === 'user' ? t('Profile') : tk.targetType === 'server' ? t('Server') : '';
  return `${t('Report: {what}', { what })} — ${categoryLabel(tk)}`;
}
const FIELD_LABEL = { profile: 'Profile', name: 'Display Name', avatar: 'Profile Picture', banner: 'Banner', bio: 'About Me' };
export function targetText(x) {
  if (!x) return '';
  if (x.type === 'messages') return t(x.count === 1 ? '1 message by {names}' : '{n} messages by {names}', { n: x.count, names: (x.users || []).join(', ') });
  if (x.type === 'user') return `@${x.username} · ${t(FIELD_LABEL[x.field] || 'Profile')}`;
  if (x.type === 'server') return `${t('Server')}: ${x.name}`;
  return '';
}
export const fieldLabel = (f) => t(FIELD_LABEL[f] || 'Profile');

export const ACTION_LABEL = {
  warn: 'warned', mute: 'muted', unmute: 'unmuted', ban: 'banned', unban: 'unbanned', reset_profile: 'reset the profile of', delete_account: 'deleted the account of',
  announcement_create: 'posted the announcement', announcement_edit: 'edited the announcement', announcement_delete: 'deleted the announcement', add_ambassador: 'made an ambassador:', remove_ambassador: 'removed the ambassador role from', code_create: 'created the ambassador code', code_delete: 'deleted the ambassador code',
  vanity_set: 'set the special link of', vanity_remove: 'removed the special link of',
  award_create: 'created the award', award_edit: 'edited the award', award_publish: 'published the award', award_unpublish: 'unpublished the award',
  award_draw: 'drew winners for', award_redraw: 're-drew a winner for', award_message: 'messaged winners of', award_delete: 'deleted the award',
  contest_create: 'created the competition', contest_edit: 'edited the competition', contest_publish: 'published the competition', contest_unpublish: 'hid the competition', contest_delete: 'deleted the competition', contest_announce: 'announced the winners of', contest_remove_entry: 'removed a competition entry by', frame_publish: 'shared the frame', frame_edit: 'edited the shared frame', frame_delete: 'removed the shared frame',
  delete_sticker: 'deleted a sticker made by',
  dm_share_open: 'opened the DMs shared in a report about', dm_lookup: 'looked up a direct message in',
  ip_ban: 'blocked the network of', refuse: 'refused every connection from', unrefuse: 'stopped refusing connections from', ip_unban: 'lifted the network block of', staff_perms: 'changed what this staff member can do:', add_staff: 'made staff:', unverify: 'removed verification from', remove_staff: 'removed from staff:', delete_server: 'deleted the server', delete_messages: 'deleted messages in a channel',
  ticket_open: 'reopened ticket', ticket_resolved: 'resolved ticket', ticket_closed: 'closed ticket',
};
/** one audit log line: "who did what to whom (detail)" */
export function logText(l) {
  const target = l.target?.username ? l.target.username : ['server', 'ticket', 'award', 'announcement', 'code'].includes(l.targetType) ? l.detail || '' : '';
  const detail = l.detail && (l.targetType === 'user' || l.targetType === 'channel') ? ` (${l.detail})` : '';
  return `${l.byUser?.username || '?'} ${t(ACTION_LABEL[l.action] || l.action)} ${target}${detail}`;
}
