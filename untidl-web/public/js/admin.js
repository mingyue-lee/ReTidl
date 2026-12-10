// Admin Panel (ReTidl staff only): tickets, users, servers, messages and the audit log.
import { S, uname, staffCan, nameHTML, tickHTML } from './state.js';
import { req } from './net.js';
import { esc, avatar, toast, copy, lsGet, lsSet } from './util.js';
import { rememberAccount } from './profile.js';
import { icon } from './icons.js';
import { modal, confirmModal, menu } from './ui.js';
import { t, LOCALE } from './i18n.js';
import { openLayer } from './layer.js';
import { banned } from './banfire.js';
import { targetHTML, threadHTML, statusPill, ticketTitle, categoryLabel, when, targetText } from './support.js';
import { adminAwardsPage } from './awards.js';
import { vanityHTML, onVanityClick } from './qr.js';
import { adminAnnouncementsPage, adminCodesPage } from './announcements.js';
import { adminTestPage, adminTestWaitingPage } from './admintest.js';

let L = null;
const view = { awards: { open: null }, tickets: { status: 'open', kind: '', open: null }, users: { q: '', open: null }, servers: { q: '', open: null }, messages: { id: '' } };
let stats = null;

export const isAdminOpen = () => !!L?.el.isConnected;

// What staff can be allowed to do: [key, name, what it means]. The founder ticks these per person (a staff member's page).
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
  ['vanity', 'Special invite links', `Set or remove a link like ${location.host}/invite/name for a server.`],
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
/** go to another page of the panel, if this person may see it */
const go = (section) => {
  const need = { users: 'users', servers: 'servers', tickets: 'tickets' }[section];
  if (need && !staffCan(need)) return toast(t("You don't have permission to do that."), 'error');
  L.go(section);
};

export async function openAdmin(section, sub) {
  if (!S.me?.staff) return;
  if (sub) view[section].open = sub;
  if (isAdminOpen()) return L.go(section);
  const st = await req('admin:stats');
  stats = st.error ? null : st;
  L = openLayer({
    cls: 'admin-layer',
    title: 'Admin Panel',
    initial: S.me.adminTestPending ? 'admintest' : section || 'dashboard',
    // each page shows only to staff who were given what it needs; until they pass the admin test, only the test
    sections: () => (S.me.adminTestPending ? [[t('Admin Panel'), [['admintest', 'Admin test']]]] : [[t('Admin Panel'), [
      ['dashboard', 'Overview'],
      ['admins', 'Admins'],
      staffCan('tickets') && ['tickets', 'Tickets', { badge: stats?.unreadTickets || 0 }],
      staffCan('users') && ['users', 'Users'],
      staffCan('users') && ['gone', 'Closed Accounts'],
      staffCan('servers') && ['servers', 'Servers'],
      staffCan('messages') && ['messages', 'Messages'],
      staffCan('awards') && ['awards', 'Awards'],
      staffCan('announcements') && ['announcements', 'Announcements'],
      staffCan('ambassadors') && ['codes', 'Ambassador Codes'],
      staffCan('subs') && ['supporters', 'Supporters'],
      staffCan('ban') && ['banned', 'Banned Users'],
      staffCan('ipBan') && ['networks', 'Banned Networks'],
      staffCan('ban') && ['evasion', 'Ban Evasion'],
      staffCan('ban') && ['raid', 'Raid'],
      staffCan('ban') && ['agechecks', 'Age Checks', { badge: stats?.ageChecks || 0 }],
      staffCan('ban') && ['ftnames', 'FriendTidl Names', { badge: stats?.ftNames || 0 }],
      staffCan('ban') && ['kingdom', 'Kingdom Applications', { badge: stats?.kdApps || 0 }],
      staffCan('mute') && ['live', 'Live Reports', { badge: S.me.liveOpen || 0 }],
      ['adlinks', 'Ad Links'],
      S.me.founder && ['modmonth', 'Best Mod of the Month'],
      S.me.founder && ['alts', 'Alt Accounts'],
      S.me.founder && ['botlogin', 'Log in as a Bot'],
      (S.me.founder || S.me.adminTestApproved) && ['admintests', 'Admin Test'], // (admins who passed: the results, to look at)
      staffCan('log') && ['log', 'Audit Log'],
    ].filter(Boolean)]]),
    pages: { dashboard, tickets, users, gone, banned: bannedUsers, servers, messages, log, awards: (page, api) => adminAwardsPage(page, api, view.awards), announcements: adminAnnouncementsPage, codes: (page) => adminCodesPage(page), /* (not the panel's api as "mine": that showed only your own codes) */ supporters, admins, networks, evasion, live, raid, modmonth: modMonth, alts: altAccounts, botlogin: botLogin, admintest: adminTestWaitingPage, admintests: adminTestPage, agechecks: ageChecksPage, ftnames: ftNamesPage, kingdom: kingdomAppsPage, adlinks: adLinksPage },
  });
}

/** Socket: a ticket was created or answered. */
export async function onAdminTickets() {
  if (!isAdminOpen()) return;
  const r = await req('admin:stats');
  if (!r.error) stats = r;
  if (L.section === 'tickets' && !view.tickets.open) return L.render();
  const item = L.el.querySelector('.settings-nav [data-sec="tickets"]');
  if (!item) return;
  item.querySelector('.sn-badge')?.remove();
  if (stats?.unreadTickets) item.insertAdjacentHTML('beforeend', `<span class="sn-badge">${stats.unreadTickets}</span>`);
}

// ---------------------------------------------------------------- shared bits

const flags = (u) => [
  u.verified && `<span class="flag f-blue">${t('Verified')}</span>`,
  u.ambassador && `<span class="flag f-blue">${t('Ambassador')}</span>`,
  u.child && `<span class="flag f-yellow">${t('Age 10-12')}</span>`,
  u.founder && `<span class="flag f-staff">${t('Founder')}</span>`,
  !u.founder && u.staff && `<span class="flag f-staff">${t('Staff')}</span>`,
  u.deleted && `<span class="flag f-grey">${t('Deleted')}</span>`,
  u.deactivated && `<span class="flag f-grey">${u.deleteAt ? t('Deletion pending') : t('Deactivated')}</span>`,
  u.ban && `<span class="flag f-red">${u.ban.until ? t('Banned until {date}', { date: when(u.ban.until) }) : t('Banned')}</span>`,
  u.ipBanUntil && `<span class="flag f-red">${t('Network blocked until {date}', { date: when(u.ipBanUntil) })}</span>`,
  u.mute && `<span class="flag f-yellow">${t('Muted until {date}', { date: when(u.mute.until) })}</span>`,
  u.warnings && `<span class="flag f-yellow">${u.warnings === 1 ? t('1 warning') : t('{n} warnings', { n: u.warnings })}</span>`,
].filter(Boolean).join('');
const userRowHTML = (u) => `<button class="adm-row" data-user-open="${u.id}">${avatar(u, 36)}<span class="adm-main"><b data-nt>${esc(u.displayName || u.username)}</b><small data-nt>${esc(u.username)}${u.email ? ' · ' + esc(u.email) : ''}</small></span><span class="adm-flags">${flags(u)}</span></button>`;
const serverIcon = (s, size = 36) => `<span class="report-srv" style="width:${size}px;height:${size}px">${s.icon ? `<img src="${esc(s.icon)}">` : esc((s.name || '?').slice(0, 2))}</span>`;
const empty = (ic, text) => `<div class="empty-note">${icon(ic, 40)}<p>${t(text)}</p></div>`;

async function run(ev, data, okMsg) {
  const r = await req(ev, data);
  if (r.error) { toast(r.error, 'error'); return null; }
  if (okMsg) toast(t(okMsg));
  return r;
}
/** a reason, asked for on its own (a button that punishes with nothing else to fill in); null = cancelled */
const askReason = (title) => new Promise((res) => {
  let done = false;
  modal({
    title, submit: 'Continue', danger: true, body: reasonField('Reason'),
    onSubmit: async (f) => { const v = f.reason.value.replace(/\s+/g, ' ').trim(); if (v.length < 8) return { error: t('Write a real reason (a few words about what they did). The person sees it, and other staff rely on it.') }; done = true; res(v); },
    onClose: () => { if (!done) res(null); },
  });
});
const reasonField = (label = 'Reason', hint = '') => `<label class="field-label">${t(label)} <span class="req-star">*</span></label><textarea class="input" name="reason" rows="3" maxlength="500" required placeholder="${esc(t('What did they do? (required, the person sees it)'))}"></textarea>${hint ? `<div class="field-hint">${t(hint)}</div>` : ''}`;

// moderation dialogs (each resolves when done so the caller can refresh)
export function warnUser(uid, name) {
  return new Promise((res) => modal({
    title: t('Warn {name}', { name }), submit: 'Send Warning', danger: true,
    body: reasonField('Warning message', 'The user sees this message the next time they open ReTidl.'),
    onSubmit: async (f) => { if (!f.reason.value.trim()) return { error: t('Please give a reason.') }; const r = await run('admin:warn', { userId: uid, reason: f.reason.value }, 'Warning sent'); if (r) res(true); return r ? undefined : false; },
    onClose: () => res(false),
  }));
}
export function muteUser(uid, name) {
  const opts = [[60, '1 hour'], [360, '6 hours'], [1440, '1 day'], [4320, '3 days'], [10080, '1 week'], [43200, '30 days']];
  return new Promise((res) => modal({
    title: t('Mute {name}', { name }), submit: 'Mute', danger: true,
    desc: t("Muted users can't send messages, react, add friends or create servers."),
    body: `<label class="field-label">${t('Duration')}</label><select class="input" name="minutes">${opts.map(([m, l]) => `<option value="${m}">${t(l)}</option>`).join('')}</select>${reasonField('Reason', 'Shown to the user.')}`,
    onSubmit: async (f) => { const r = await run('admin:mute', { userId: uid, minutes: +f.minutes.value, reason: f.reason.value }, 'User muted'); if (r) res(true); return r ? undefined : false; },
    onClose: () => res(false),
  }));
}
export function lockLive(uid, name) {
  const opts = [[1, '1 day'], [7, '1 week'], [30, '30 days'], [365, '1 year'], [36500, 'Permanent']];
  return new Promise((res) => modal({
    title: t('Take live access from {name}', { name }), submit: 'Take away', danger: true,
    desc: t('Their camera and screen sharing stop now, and they cannot turn them on.'),
    body: `<label class="field-label">${t('Duration')}</label><select class="input" name="days">${opts.map(([d, l]) => `<option value="${d}">${t(l)}</option>`).join('')}</select>${reasonField('Reason', 'Shown to the user.')}`,
    onSubmit: async (f) => { const r = await run('admin:video', { userId: uid, mode: 'lock', days: +f.days.value, reason: f.reason.value }, 'Live access taken away'); if (r) res(true); return r ? undefined : false; },
    onClose: () => res(false),
  }));
}
export async function banUser(uid, name) {
  const opts = [[1, '1 day'], [3, '3 days'], [7, '1 week'], [30, '30 days'], [0, 'Permanent']];
  // the accounts that look like the same person: the sure ones (same device) are ticked; a similar browser or a shared network
  // alone can be family, a school or a phone network, so those wait for the moderator to tick them
  const links = ((await req('admin:links', { userId: uid })).links || []).filter((l) => !l.banned && !l.user?.staff);
  const sure = (l) => l.devs > 0;
  const why = (l) => [l.devs && t('same device'), l.fps && t('similar browser'), l.nets && t('same network')].filter(Boolean).join(' · ');
  return new Promise((res) => modal({
    title: t('Ban {name}', { name }), submit: 'Ban', danger: true,
    desc: t('The user is logged out everywhere and cannot log in until the ban ends.'),
    body: `<label class="field-label">${t('Duration')}</label><select class="input" name="days">${opts.map(([d, l]) => `<option value="${d}">${t(l)}</option>`).join('')}</select>${reasonField('Reason', 'Shown to the user when they try to log in.')}
      ${links.length ? `<label class="field-label">${t('Their other accounts')} — ${links.length}</label>
      <p class="field-hint">${t('Ticked accounts are banned too, for as long and with the same reason. Accounts that only share a network may be someone else (family, school): tick them only if you are sure.')}</p>
      <div class="ban-alts">${links.map((l) => `<label class="check-row ban-alt"><input type="checkbox" name="alt" value="${esc(l.user.id)}" ${sure(l) ? 'checked' : ''}>${avatar(l.user, 24)}<span><b data-nt>${esc(l.user.displayName || l.user.username)}</b> <small>@${esc(l.user.username)} · ${esc(why(l))}</small></span></label>`).join('')}</div>` : ''}
      <div class="field-hint" style="margin-top:12px">${icon('block', 14)} ${t('Their devices, networks and email are blocked too, so they cannot make a new account. Networks are blocked for up to a year (other people may share them); devices and email for as long as the ban.')}</div>`,
    onSubmit: async (f) => {
      const alts = [...f.querySelectorAll('[name=alt]:checked')].map((i) => i.value);
      const r = await run('admin:ban', { userId: uid, days: +f.days.value, reason: f.reason.value, alts });
      if (r) banned(S.users[uid] || { id: uid, username: name, displayName: name }, uid);
      if (r) { toast(t('User banned · {d} device(s), {n} network(s) blocked', { d: r.devs || 0, n: r.ips || 0 }) + (r.alts ? ' · ' + t('{n} other account(s) banned too', { n: r.alts }) : '')); res(true); }
      return r ? undefined : false;
    },
    onClose: () => res(false),
  }));
}
export function resetProfile(uid, name, preset = []) {
  const fields = [['avatar', 'Profile Picture'], ['name', 'Display Name, pronouns & tag'], ['banner', 'Banner'], ['bio', 'About Me'], ['status', 'Custom Status']];
  return new Promise((res) => modal({
    title: t('Reset profile of {name}', { name }), submit: 'Reset', danger: true,
    body: `${fields.map(([k, l]) => `<label class="check-row"><input type="checkbox" name="f" value="${k}" ${preset.includes(k) ? 'checked' : ''}><span>${t(l)}</span></label>`).join('')}${reasonField('Reason', 'Shown to the user.')}`,
    onSubmit: async (f) => {
      const list = [...f.querySelectorAll('[name=f]:checked')].map((x) => x.value);
      if (!list.length) return { error: t('Choose at least one thing to reset.') };
      const r = await run('admin:reset', { userId: uid, fields: list, reason: f.reason.value }, 'Profile reset');
      if (r) res(true);
      return r ? undefined : false;
    },
    onClose: () => res(false),
  }));
}
function deleteUser(uid, name) {
  return new Promise((res) => modal({
    title: t('Delete account of {name}', { name }), submit: 'Delete Account', danger: true,
    desc: t('This permanently removes their profile, email and friends. Their messages stay but show as "Deleted User". This cannot be undone.'),
    body: reasonField('Reason (for the audit log)'),
    onSubmit: async (f) => { const r = await run('admin:deleteUser', { userId: uid, reason: f.reason.value }, 'Account deleted'); if (r) res(true); return r ? undefined : false; },
    onClose: () => res(false),
  }));
}
function deleteServer(sid, name) {
  return new Promise((res) => modal({
    title: t("Delete '{name}'", { name }), submit: 'Delete Server', danger: true,
    desc: t('The server, its channels and messages are deleted for everyone. The owner is told why.'),
    body: reasonField('Reason', 'Shown to the server owner.'),
    onSubmit: async (f) => { const r = await run('admin:deleteServer', { serverId: sid, reason: f.reason.value }, 'Server deleted'); if (r) res(true); return r ? undefined : false; },
    onClose: () => res(false),
  }));
}
function deleteMessages(channelId, ids) {
  return new Promise((res) => modal({
    title: ids.length === 1 ? t('Delete Message') : t('Delete {n} Messages', { n: ids.length }), submit: 'Delete', danger: true,
    body: reasonField('Reason (for the audit log)'),
    onSubmit: async (f) => { const r = await run('admin:deleteMessages', { channelId, messageIds: ids, reason: f.reason.value }); if (r) { toast(t('{n} message(s) deleted', { n: r.deleted })); res(true); } return r ? undefined : false; },
    onClose: () => res(false),
  }));
}

/** Refuse connection (the founder only): every network and device of the account gets the browser's own
 * "refused to connect" page, nothing else, until it is lifted here. */
async function refuseUser(uid, name) {
  const ok = await confirmModal({
    title: t('Refuse connection to {name}?', { name }),
    body: t('Every network and device {name} used is refused: the connection is dropped and Cloudflare blocks the address, so they only get Cloudflare’s own error page. New networks they bring a refused device to are refused too. Nobody else on those networks can open ReTidl either.', { name }),
    submit: t('Refuse connection'), danger: true,
  });
  if (!ok) return false;
  const r = await run('admin:refuse', { userId: uid, on: true });
  if (r) toast(t('Refused: {n} network(s), {d} device(s)', { n: r.nets, d: r.devs }));
  return !!r;
}

/** Refuse + delete, silently (the founder only): refused like above, and the account is deleted the way someone
 * deletes their own. Nothing goes in the audit log. */
async function vanishUser(uid, name) {
  const ok = await confirmModal({
    title: t('Refuse and delete {name} silently?', { name }),
    body: t('Every network and device {name} used is refused (Cloudflare’s own error page), and their account is deleted the same way as when someone deletes it themselves: it is disabled now and gone for good after 14 days. Nothing is written in the audit log, so to everyone else it looks like they deleted their account.', { name }),
    submit: t('Refuse and delete'), danger: true,
  });
  if (!ok) return false;
  const r = await run('admin:refuse', { userId: uid, on: true, vanish: true });
  if (r) toast(t('Refused: {n} network(s), {d} device(s)', { n: r.nets, d: r.devs }));
  return !!r;
}

/** Under 13: the account is locked (nothing it made is deleted) until it proves its age (server/agelock.js) */
async function markUnderage(uid, name) {
  let reason = '';
  const ok = await new Promise((resolve) => {
    modal({
      title: t('Mark @{name} as under 13?', { name }), submit: t('Lock the account'), danger: true,
      body: `<p>${t('Their account is locked: they can’t send, post or call anything until they prove they are 13 or older with a date of birth and an ID photo (Admin Panel → Age Checks). Nothing they made is deleted.')}</p>
        <label class="field-label">${t('Why (only staff see it)')}</label><input class="input" name="reason" maxlength="200" placeholder="${esc(t('e.g. said they are 11 in a voice chat'))}">`,
      onSubmit: (f) => { reason = f.reason.value; resolve(true); },
      onClose: () => resolve(false),
    });
  });
  if (!ok) return false;
  return !!(await run('admin:underage', { userId: uid, on: true, reason }, 'Account locked: under 13'));
}

/** Action buttons for one user. `after` re-renders the caller. */
function userActions(u, after, preset) {
  if (u.deleted || u.founder || u.id === S.me.id) return '';
  const acts = [
    staffCan('warn') && ['warn', 'warning', 'Warn'],
    staffCan('mute') && (u.mute ? ['unmute', 'mic', 'Unmute'] : ['mute', 'micOff', 'Mute']),
    staffCan('mute') && (u.liveLock ? ['unlive', 'video', 'Give live access back'] : ['live', 'video', 'Take live access']),
    staffCan('ban') && (u.ban ? ['unban', 'shield', 'Unban'] : ['ban', 'gavel', 'Ban']),
    staffCan('ban') && (!u.staff || S.me.founder) && !u.founder && u.id !== S.me.id && (u.underage ? ['notunder', 'shield', 'Not under 13'] : ['under', 'lock', 'Under 13']),
    S.me.founder && !u.founder && u.id !== S.me.id && (u.refused ? ['unrefuse', 'shield', 'Stop refusing'] : ['refuse', 'block', 'Refuse connection']),
    S.me.founder && !u.founder && u.id !== S.me.id && !u.refused && !u.deactivated && ['vanish', 'trash', 'Refuse and delete (silent)'],
    staffCan('reset') && ['reset', 'person', 'Reset Profile'],
    staffCan('deleteUser') && ['delete', 'trash', 'Delete Account'],
  ].filter(Boolean);
  if (!acts.length) return '';
  return `<div class="adm-actions" data-uact-for="${u.id}" data-name="${esc(u.displayName || u.username)}" data-preset="${esc((preset || []).join(','))}">${acts.map(([k, ic, l]) => `<button class="btn ${['ban', 'delete', 'refuse', 'vanish'].includes(k) ? 'btn-red-outline' : 'btn-grey'} btn-sm" data-uact="${k}">${icon(ic, 16)} ${t(l)}</button>`).join('')}</div>`;
}
async function handleUserAction(e, after) {
  const b = e.target.closest('[data-uact]');
  if (!b) return false;
  const box = b.closest('[data-uact-for]');
  const uid = box.dataset.uactFor, name = box.dataset.name;
  const k = b.dataset.uact;
  let done = false;
  if (k === 'warn') done = await warnUser(uid, name);
  if (k === 'mute') done = await muteUser(uid, name);
  if (k === 'unmute') done = !!(await run('admin:mute', { userId: uid, minutes: 0 }, 'User unmuted'));
  if (k === 'live') done = await lockLive(uid, name);
  if (k === 'unlive') done = !!(await run('admin:video', { userId: uid, mode: 'unlock' }, 'Live access given back'));
  if (k === 'ban') done = await banUser(uid, name);
  if (k === 'unban') done = !!(await run('admin:ban', { userId: uid, days: -1 }, 'User unbanned'));
  if (k === 'refuse') done = await refuseUser(uid, name);
  if (k === 'vanish') done = await vanishUser(uid, name);
  if (k === 'under') done = await markUnderage(uid, name);
  if (k === 'notunder') done = !!(await run('admin:underage', { userId: uid, on: false }, 'Account opened again'));
  if (k === 'unrefuse') done = !!(await run('admin:refuse', { userId: uid, on: false }, 'They can connect again'));
  if (k === 'reset') done = await resetProfile(uid, name, box.dataset.preset ? box.dataset.preset.split(',') : []);
  if (k === 'delete') done = await deleteUser(uid, name);
  if (done) after();
  return true;
}

// ---------------------------------------------------------------- pages

async function dashboard(page) {
  const r = await req('admin:stats');
  if (!r.error) stats = r;
  const card = (ic, n, label, to) => `<button class="adm-stat" ${to ? `data-go="${to}"` : ''}>${icon(ic, 22)}<b>${n ?? '–'}</b><span>${t(label)}</span></button>`;
  page.innerHTML = `<h2>${t('Overview')}</h2>
    ${S.me.founder ? `<label class="adm-xmas"><span class="adm-xmas-ic">🎄</span><span class="adm-xmas-t"><b>${t('Christmas mode')}</b><small>${t('For everyone: the logo with the Santa hat everywhere and Christmas bell sounds (calls ring with Jingle Bells).')}</small></span><input type="checkbox" class="switch" data-xmas ${localStorage.getItem('accord.xmas') === '1' ? 'checked' : ''}></label>` : ''}
    ${S.me.founder ? `<label class="adm-xmas adm-xmas-me"><span class="adm-xmas-ic">🎅</span><span class="adm-xmas-t"><b>${t('Christmas mode, only for me')}</b><small>${t('Try it out first: only you see the logo and hear the bells, on this device. Nobody else is affected.')}</small></span><input type="checkbox" class="switch" data-xmas-me ${localStorage.getItem('accord.xmasMe') === '1' ? 'checked' : ''}></label>` : ''}
    ${S.me.founder ? `<label class="adm-xmas adm-lives"><span class="adm-xmas-ic">🔴</span><span class="adm-xmas-t"><b>${t('Lives open for everyone')}</b><small>${t('Off: everyone sees "Coming with the Christmas Update" and only you and staff can test lives. They open by themselves on Christmas Day; turning this on opens them now and pays everyone who asked to be reminded.')}</small></span><input type="checkbox" class="switch" data-lives></label>` : ''}
    <div class="adm-stats">
      ${card('person', stats?.users, 'Accounts', 'users')}${card('signal', stats?.online, 'Online now')}
      ${card('compass', stats?.servers, 'Servers', 'servers')}${card('ticket', stats?.openTickets, 'Open tickets', 'tickets')}
      ${card('gavel', stats?.banned, 'Banned accounts', 'users')}
    </div>
    <p class="field-hint">${t('Everything you do here is recorded in the Audit Log.')}</p>
    ${stats?.backup ? `<p class="adm-backup ${stats.backup.off || (stats.backup.last && !stats.backup.last.ok) ? 'bad' : ''}">${icon(stats.backup.off || (stats.backup.last && !stats.backup.last.ok) ? 'warning' : 'check', 16)} ${
      stats.backup.off ? t('Automatic backups are turned off.')
        : !stats.backup.last ? t('The first backup is made a minute after the server starts.')
          : stats.backup.last.ok ? t('Last backup: {date}', { date: when(stats.backup.last.at) })
            : t('The last backup FAILED ({date}): {error}', { date: when(stats.backup.last.at), error: esc(stats.backup.last.error || '') })}</p>` : ''}`;
  page.onclick = (e) => { const g = e.target.closest('[data-go]'); if (g) go(g.dataset.go); };
  if (S.me.founder) req('lives:promo').then((p) => { const x = page.querySelector('[data-lives]'); if (x && !p.error) x.checked = !!p.open; });
  page.onchange = async (e) => {
    if (e.target.matches('[data-lives]')) {
      const on = e.target.checked;
      if (on && !(await confirmModal({ title: t('Open lives for everyone?'), body: t('Everyone can go live and watch from now on, and everyone who asked to be reminded is told and gets their Dalga.'), submit: t('Open lives') }))) { e.target.checked = false; return; }
      const r = await req('lives:open', { on });
      if (r.error) { e.target.checked = !on; return toast(t(r.error), 'error'); }
      return toast(t(on ? 'Lives are open!' : 'Lives are closed again (Coming with the Christmas Update).'));
    }
    if (e.target.matches('[data-xmas-me]')) {
      (await import('./xmas.js')).setXmasForMe(e.target.checked);
      return toast(t(e.target.checked ? 'Christmas mode is on, only for you' : 'Christmas mode is off for you'));
    }
    if (!e.target.matches('[data-xmas]')) return;
    const r = await req('season:christmas', { on: e.target.checked });
    if (r.error) { e.target.checked = !e.target.checked; return toast(t(r.error), 'error'); }
    toast(t(e.target.checked ? 'Christmas mode is on for everyone' : 'Christmas mode is off'));
  };
}

async function tickets(page) {
  const v = view.tickets;
  if (v.open) return ticketDetail(page, v.open);
  const r = await req('admin:tickets', { status: v.status, kind: v.kind });
  if (r.error) return (page.innerHTML = esc(r.error));
  page.innerHTML = `<h2>${t('Tickets')}</h2>
    <div class="tk-tabs">${[['open', 'Open'], ['resolved', 'Resolved'], ['closed', 'Closed'], ['all', 'All']].map(([k, l]) => `<button class="tk-tab ${v.status === k ? 'active' : ''}" data-status="${k}">${t(l)}</button>`).join('')}
      <span class="grow"></span>${[['', 'All types'], ['report', 'Reports'], ['support', 'Support']].map(([k, l]) => `<button class="tk-tab ${v.kind === k ? 'active' : ''}" data-kind="${k}">${t(l)}</button>`).join('')}</div>
    <div class="tk-list">${r.tickets.map((x) => `<button class="tk-row ${x.unread ? 'unread' : ''}" data-open="${x.id}">
      <span class="tk-ic">${icon(x.kind === 'report' ? 'flag' : 'ticket', 18)}</span>
      <span class="tk-main"><b>${ticketTitle(x)}</b><small>#${x.number} · ${when(x.updatedAt)} · ${t('by')} <span data-nt>${esc(x.reporter ? x.reporter.username : x.guest ? x.guest.email : '?')}</span>${x.targetInfo ? ` · <span data-nt>${esc(targetText(x.targetInfo))}</span>` : ''}</small></span>
      ${x.unread ? '<span class="tk-dot"></span>' : ''}${statusPill(x.status)}</button>`).join('') || empty('ticket', 'No tickets here.')}</div>`;
  page.onclick = (e) => {
    const s = e.target.closest('[data-status]');
    if (s) { v.status = s.dataset.status; return L.render(); }
    const k = e.target.closest('[data-kind]');
    if (k) { v.kind = k.dataset.kind; return L.render(); }
    const o = e.target.closest('[data-open]');
    if (o) { v.open = o.dataset.open; L.render(); }
  };
}

async function ticketDetail(page, id) {
  const r = await req('admin:ticket', { id });
  if (r.error) { view.tickets.open = null; toast(r.error, 'error'); return L.render(); }
  const tk = r.ticket;
  const refresh = () => ticketDetail(page, id);
  const x = tk.target;
  let quick = '';
  if (x?.type === 'messages') {
    const liveIds = x.messages.filter((m, i) => r.ticket.live?.[i]).map((m) => m.id);
    const authors = [...new Map(x.messages.map((m) => [m.authorId, m.author])).values()];
    quick = `${!staffCan('deleteMessages') ? '' : liveIds.length ? `<button class="btn btn-red-outline btn-sm" data-delmsgs>${icon('trash', 16)} ${liveIds.length === 1 ? t('Delete reported message') : t('Delete {n} reported messages', { n: liveIds.length })}</button>` : `<div class="field-hint">${t('The reported messages are already deleted.')}</div>`}
      ${authors.map((a) => `<div class="adm-author"><button class="adm-row" data-user-open="${a.id}">${avatar(a, 28)}<span class="adm-main"><b data-nt>${esc(a.displayName || a.username)}</b><small>${t('Author')}</small></span></button>${userActions({ ...a, founder: false }, refresh)}</div>`).join('')}`;
    page._delmsgs = () => deleteMessages(x.channelId, liveIds).then((d) => d && refresh());
  } else if (x?.type === 'user') {
    const lu = tk.liveUser;
    const preset = { avatar: ['avatar'], name: ['name'], banner: ['banner'], bio: ['bio'], profile: ['avatar', 'name', 'banner', 'bio', 'status'] }[x.field] || [];
    quick = lu ? `<div class="adm-author"><button class="adm-row" data-user-open="${lu.id}">${avatar(lu, 28)}<span class="adm-main"><b data-nt>${esc(lu.displayName || lu.username)}</b><small>${t('Reported user')} · ${t('now')}</small></span><span class="adm-flags">${flags(lu)}</span></button>${userActions(lu, refresh, preset)}</div>` : '';
    if (x.artOrderId) {
      const ao = tk.liveArt;
      const open = ao && ['paid', 'delivered', 'disputed'].includes(ao.status);
      quick = (ao ? `<div class="adm-art"><b>${t('Reported art commission')}: <span data-nt>${esc(ao.title)}</span> · ${ao.price} Dalga</b>
        <small>${t('Artist')}: <span data-nt>${esc(ao.artist?.username || '')}</span> · ${t('Buyer')}: <span data-nt>${esc(ao.buyer?.username || '')}</span> · ${t('Status')}: ${esc(ao.status)}${ao.resolved ? ` (${esc(ao.resolved.how)})` : ''}</small>
        <p data-nt><b>${t('Ordered')}:</b> ${esc(ao.details)}</p>${ao.report ? `<p data-nt><b>${t('Report')}:</b> ${esc(ao.report.reason || '')}</p>` : ''}
        ${ao.delivery ? `<a href="${esc(ao.delivery.photo)}" target="_blank" rel="noopener"><img src="${esc(ao.delivery.photo)}" alt=""></a>${ao.delivery.note ? `<p data-nt>${esc(ao.delivery.note)}</p>` : ''}` : `<p>${t('Nothing was delivered.')}</p>`}
        ${open ? `<div class="adm-actions"><button class="btn btn-brand btn-sm" data-art-how="pay">${t('Pay the artist (70%)')}</button><button class="btn btn-red-outline btn-sm" data-art-how="refund">${t('Refund the buyer')}</button></div>` : ''}</div>` : '') + quick;
      page._art = async (how) => {
        if (!(await confirmModal({ title: how === 'pay' ? t('Pay the artist (70%)') : t('Refund the buyer'), body: t('This cannot be undone.'), submit: how === 'pay' ? t('Pay') : t('Refund'), danger: how === 'refund' }))) return;
        const d = await req('admin:art', { id: ao.id, how });
        if (d.error) return toast(t(d.error), 'error');
        toast(t('Done'));
        refresh();
      };
    }
    if (x.artPieceId) {
      const pc = tk.livePiece;
      quick = (pc ? `<div class="adm-irl"><b>${t('Reported art')}${pc.hidden ? ` · ${t('Hidden by reports')}` : ''}</b><div class="adm-irl-photos"><a href="${esc(pc.photo)}" target="_blank" rel="noopener"><img src="${esc(pc.photo)}" loading="lazy"></a></div>${pc.caption ? `<p data-nt>${esc(pc.caption)}</p>` : ''}${staffCan('ban') || staffCan('deleteMessages') ? `<button class="btn btn-red-outline btn-sm" data-delpiece>${icon('trash', 16)} ${t('Delete this art')}</button>` : ''}</div>` : `<div class="field-hint">${t('The reported art is already deleted.')}</div>`) + quick;
      page._delpiece = async () => {
        if (!(await confirmModal({ title: t('Delete this art?'), body: t('It is removed for everyone.'), submit: 'Delete', danger: true }))) return;
        const d = await req('art:delete', { id: pc.id });
        if (d.error) return toast(t(d.error), 'error');
        toast(t('Art deleted'));
        refresh();
      };
    }
    if (x.irlId) {
      const ip = tk.liveIrl;
      quick = (ip ? `<div class="adm-irl"><b>${t('Reported IRL post')}${ip.hidden ? ` · ${t('Hidden by reports')}` : ''}</b><div class="adm-irl-photos">${ip.photos.map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" loading="lazy"></a>`).join('')}</div>${ip.caption ? `<p data-nt>${esc(ip.caption)}</p>` : ''}${staffCan('ban') || staffCan('deleteMessages') ? `<button class="btn btn-red-outline btn-sm" data-delirl>${icon('trash', 16)} ${t('Delete IRL post')}</button>` : ''}</div>` : `<div class="field-hint">${t('The reported IRL post is already deleted.')}</div>`) + quick;
      page._delirl = async () => {
        if (!(await confirmModal({ title: t('Delete IRL post'), body: t('This removes the post for everyone. It cannot be undone.'), submit: 'Delete', danger: true }))) return;
        const d = await req('irl:delete', { id: ip.id });
        if (d.error) return toast(t(d.error), 'error');
        toast(t('IRL post deleted'));
        refresh();
      };
    }
  } else if (x?.type === 'server') {
    const ls = tk.liveServer;
    quick = ls ? `<div class="adm-author"><button class="adm-row" data-server-open="${ls.id}">${serverIcon(ls, 28)}<span class="adm-main"><b data-nt>${esc(ls.name)}</b><small>${t('{n} Members', { n: ls.memberCount })}</small></span></button>
      ${staffCan('deleteServer') ? `<div class="adm-actions"><button class="btn btn-red-outline btn-sm" data-delserver="${ls.id}" data-name="${esc(ls.name)}">${icon('trash', 16)} ${t('Delete Server')}</button></div>` : ''}</div>
      ${ls.owner ? `<div class="adm-author"><button class="adm-row" data-user-open="${ls.owner.id}">${avatar(ls.owner, 28)}<span class="adm-main"><b data-nt>${esc(uname(ls.owner))}${tickHTML(ls.owner)}</b><small>${t('Server Owner')}</small></span></button>${userActions({ ...ls.owner, founder: false }, refresh)}</div>` : ''}`
      : `<div class="field-hint">${t('This server no longer exists.')}</div>`;
  }
  page.innerHTML = `<button class="btn-link tk-back" data-back>${icon('arrowOut', 16)} ${t('All tickets')}</button>
    <div class="tk-head"><h2>${ticketTitle(tk)}</h2>${statusPill(tk.status)}</div>
    <div class="tk-meta">#${tk.number} · ${t('Opened {date}', { date: when(tk.createdAt) })} · ${esc(categoryLabel(tk))}</div>
    <h3>${t('Reported by')}</h3>
    ${tk.reporterRow ? userRowHTML(tk.reporterRow) : ''}
    ${tk.guest ? `<div class="adm-grid">
      <div class="wide"><small>${t('Sent from the website, without an account')}</small><span data-nt><a href="mailto:${esc(tk.guest.email)}">${esc(tk.guest.email)}</a> · ${t('Replies are emailed to them.')}</span></div>
      ${tk.guest.username ? `<div><small>${t('Username')}</small><span data-nt>@${esc(tk.guest.username)}</span></div>` : ''}
      ${tk.guest.school ? `<div><small>${t('School')}</small><span data-nt>${esc(tk.guest.school)}</span></div>` : ''}
      ${tk.guest.className ? `<div><small>${t('Class')}</small><span data-nt>${esc(tk.guest.className)}</span></div>` : ''}
    </div>` : ''}
    ${tk.category === 'verification' && tk.candidate ? `<h3>${t('Blue tick request')}</h3><div class="adm-author">${userRowHTML(tk.candidate)}${tk.candidate.verified
      ? `<div class="field-hint">${t('Already verified.')}</div>`
      : staffCan('verify') ? `<div class="adm-actions"><button class="btn btn-brand btn-sm" data-give-tick="${tk.candidate.id}">${icon('verified', 16)} ${t('Give the blue tick')}</button></div>` : ''}</div>` : ''}
    ${tk.category === 'ambassador' ? `<h3>${t('Ambassador request')}</h3>${tk.candidate
      ? `<div class="adm-author">${userRowHTML(tk.candidate)}${tk.candidate.ambassador
        ? `<div class="field-hint">${t('Already an ambassador.')}</div>`
        : staffCan('ambassadors') ? `<div class="adm-actions"><button class="btn btn-brand btn-sm" data-make-amb="${tk.candidate.id}">${icon('megaphone', 16)} ${t('Make ambassador')}</button></div>` : ''}</div>`
      : `<div class="field-hint">${t('No ReTidl account with that username.')}</div>`}` : ''}
    ${x ? `<h3>${t('Reported content')}</h3>${targetHTML(x, tk.live)}<h3>${t('Actions')}</h3><div class="adm-quick">${quick}</div>` : ''}
    ${tk.dmShare ? `<h3>${t('Shared DMs')}</h3><button class="btn btn-grey btn-sm" data-sharedms>${icon('chat', 16)} ${t('Open {n} shared messages', { n: tk.dmShare.count })}</button><div class="field-hint">${t('Only you can open these. Opening them is written in the audit log.')}</div>` : ''}
    <h3>${t('Conversation')}</h3>
    ${threadHTML(tk, { staffView: true })}
    <textarea class="input tk-reply" rows="3" maxlength="2000" placeholder="${t('Reply to the user as ReTidl Staff…')}"></textarea>
    <div class="tk-actions">
      ${tk.status !== 'resolved' ? `<button class="btn btn-green btn-sm" data-setstatus="resolved">${t('Mark Resolved')}</button>` : ''}
      ${tk.status !== 'closed' ? `<button class="btn btn-grey btn-sm" data-setstatus="closed">${t('Close')}</button>` : ''}
      ${tk.status !== 'open' ? `<button class="btn btn-grey btn-sm" data-setstatus="open">${t('Reopen')}</button>` : ''}
      <span class="grow"></span><button class="btn btn-brand btn-sm" data-reply>${t('Send Reply')}</button>
    </div>`;
  page.onclick = async (e) => {
    if (await handleUserAction(e, refresh)) return;
    if (e.target.closest('[data-back]')) { view.tickets.open = null; return L.render(); }
    if (e.target.closest('[data-delmsgs]')) return page._delmsgs();
    if (e.target.closest('[data-delirl]')) return page._delirl?.();
    if (e.target.closest('[data-delpiece]')) return page._delpiece?.();
    const ah = e.target.closest('[data-art-how]');
    if (ah) return page._art?.(ah.dataset.artHow);
    const u = e.target.closest('[data-user-open]');
    if (u) { view.users.open = u.dataset.userOpen; return go('users'); }
    const so = e.target.closest('[data-server-open]');
    if (so) { view.servers.open = so.dataset.serverOpen; return go('servers'); }
    const ds = e.target.closest('[data-delserver]');
    if (ds) return deleteServer(ds.dataset.delserver, ds.dataset.name).then((d) => d && refresh());
    if (e.target.closest('[data-sharedms]')) {
      const d = await req('admin:ticket:dms', { id });
      if (d.error) return toast(t(d.error), 'error');
      // laid out as a chat: the conversation, all of the window, starting at its latest message
      const day = (ts) => new Date(ts).toLocaleDateString(LOCALE, { dateStyle: 'long' });
      const clock = (ts) => new Date(ts).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
      const rows = d.messages.map((m, i) => {
        const prev = d.messages[i - 1];
        const newDay = !prev || day(prev.ts) !== day(m.ts);
        const head = newDay || prev.authorId !== m.authorId || m.ts - prev.ts > 5 * 60e3;
        const pics = [...m.attachments.map((a) => a.url), ...(m.gif ? [m.gif.url] : [])].map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="" loading="lazy"></a>`).join('');
        return `${newDay ? `<div class="dms-day"><span>${esc(day(m.ts))}</span></div>` : ''}<div class="dms-row ${head ? 'head' : ''}">
          <div class="dms-pic">${head ? avatar(m.author, 40, { frame: false }) : ''}</div>
          <div class="dms-main">${head ? `<div class="dms-who"><b data-nt>${esc(m.author?.displayName || m.author?.username || '')}</b><small>${esc(clock(m.ts))}</small></div>` : ''}<div class="dms-text" data-nt>${esc(m.content)}</div>${pics}</div>
        </div>`;
      }).join('');
      const names = [...new Map(d.messages.map((m) => [m.authorId, m.author])).values()];
      const w = modal({ title: names.map((u) => u?.displayName || u?.username || '').join(' · '), cls: 'dms-modal', footer: false, body: `<div class="dms-list">${rows}</div>` });
      const scroller = w.el.querySelector('.modal-body');
      scroller.scrollTop = scroller.scrollHeight;
      return;
    }
    const st = e.target.closest('[data-setstatus]');
    if (st) { if (await run('admin:ticket:status', { id, status: st.dataset.setstatus })) refresh(); return; }
    const mk = e.target.closest('[data-make-amb]');
    if (mk) { if (await run('admin:ambassador', { userId: mk.dataset.makeAmb, on: true }, 'Now an ambassador')) refresh(); return; }
    const gt = e.target.closest('[data-give-tick]');
    if (gt) { if (await run('admin:verify', { userId: gt.dataset.giveTick, verified: true }, 'Account verified')) refresh(); return; }
    if (e.target.closest('[data-reply]')) {
      const ta = page.querySelector('.tk-reply');
      if (!ta.value.trim()) return;
      if (await run('admin:ticket:reply', { id, text: ta.value }, tk.guest ? 'Reply sent by email' : 'Reply sent')) refresh();
    }
  };
}

async function users(page) {
  const v = view.users;
  if (v.open) return userDetail(page, v.open);
  page.innerHTML = `<h2>${t('Users')}</h2>
    <input class="input adm-search" placeholder="${t('Search by username, name, email or ID')}" value="${esc(v.q)}">
    <div class="adm-list"></div>`;
  const load = async () => {
    const r = await req('admin:users', { q: v.q });
    page.querySelector('.adm-list').innerHTML = r.error ? esc(r.error) : r.users.map(userRowHTML).join('') || empty('person', 'No users found.');
  };
  let timer;
  page.oninput = (e) => { if (e.target.classList.contains('adm-search')) { v.q = e.target.value; clearTimeout(timer); timer = setTimeout(load, 250); } };
  page.onclick = (e) => { const u = e.target.closest('[data-user-open]'); if (u) { v.open = u.dataset.userOpen; L.render(); } };
  load();
}

/** Banned Users: everyone banned right now, newest first; open their page, or lift the ban */
async function bannedUsers(page) {
  const v = (view.banned ||= { q: '', kind: '' });
  page.innerHTML = `<h2>${t('Banned Users')}</h2><p class="field-hint">${t('Every account that is banned right now, newest ban first: why, until when, and who banned them.')}</p>
    <input class="input adm-search" placeholder="${t('Search by username, name or reason')}" value="${esc(v.q)}">
    <div class="adm-actions gone-tabs">${[['', 'All'], ['perm', 'Permanent'], ['temp', 'Temporary']].map(([k, l]) => `<button type="button" class="btn btn-sm ${v.kind === k ? 'btn-brand' : 'btn-grey'}" data-ban-kind="${k}">${t(l)}</button>`).join('')}</div>
    <div class="adm-list" data-banned><div class="field-hint">${t('Loading…')}</div></div>`;
  const load = async () => {
    const r = await req('admin:banned', { q: v.q });
    const box = page.querySelector('[data-banned]');
    if (!box) return;
    if (r.error) { box.textContent = r.error; return; }
    const rows = r.users.filter((u) => !v.kind || (v.kind === 'perm' ? !u.ban.until : !!u.ban.until));
    box.innerHTML = `<div class="field-hint" style="margin-bottom:8px">${t('{n} banned accounts', { n: r.total })}</div>` + (rows.map((u) => `<div class="adm-ban">
      <button class="adm-row" data-user-open="${u.id}">${avatar(u, 36)}<span class="adm-main"><b data-nt>${esc(u.displayName || u.username)}</b><small data-nt>@${esc(u.username)}</small></span>
        <span class="adm-flags"><span class="flag f-red">${u.ban.until ? t('until {date}', { date: when(u.ban.until) }) : t('Permanent')}</span></span></button>
      <div class="adm-ban-info">
        <div><b>${t('Reason')}:</b> <span data-nt>${esc(u.ban.reason || t('No reason given'))}</span></div>
        <small>${u.bannedAt ? t('Banned {date}', { date: when(u.bannedAt) }) : ''}${u.bannedBy ? ` · ${t('by {name}', { name: esc(u.bannedBy.displayName || u.bannedBy.username) })}` : ''}${u.banDetail ? ` · <span data-nt>${esc(u.banDetail)}</span>` : ''}</small>
      </div>
      <button type="button" class="btn btn-grey btn-sm" data-unban="${u.id}" data-name="${esc(u.username)}">${t('Unban')}</button>
    </div>`).join('') || empty('shield', 'Nobody is banned.'));
  };
  let timer;
  page.oninput = (e) => { if (e.target.classList.contains('adm-search')) { v.q = e.target.value; clearTimeout(timer); timer = setTimeout(load, 250); } };
  page.onclick = async (e) => {
    const k = e.target.closest('[data-ban-kind]');
    if (k) { v.kind = k.dataset.banKind; return bannedUsers(page); }
    const ub = e.target.closest('[data-unban]');
    if (ub) {
      if (!(await confirmModal({ title: t('Unban'), body: t('Lift the ban of @{name}? Their network and device blocks are lifted too.', { name: ub.dataset.name }), submit: t('Unban') }))) return;
      if (await run('admin:ban', { userId: ub.dataset.unban, days: -1 }, 'Ban lifted')) load();
      return;
    }
    const u = e.target.closest('[data-user-open]');
    if (u) { view.users.open = u.dataset.userOpen; L.go('users'); }
  };
  load();
}

const GONE_KINDS = { deactivated: 'Deactivated', delete_request: 'Asked to delete', reactivated: 'Came back', deleted: 'Deleted' };
/** who deactivated or deleted their account */
async function gone(page) {
  const v = (view.gone ||= { kind: '' });
  page.innerHTML = `<h2>${t('Closed Accounts')}</h2><p class="field-hint">${t('Who deactivated their account, asked for it to be deleted, came back, or was deleted. Newest first.')}</p>
    <div class="adm-actions gone-tabs">${[['', 'All'], ...Object.entries(GONE_KINDS)].map(([k, l]) => `<button type="button" class="btn btn-sm ${v.kind === k ? 'btn-brand' : 'btn-grey'}" data-gone-kind="${k}">${t(l)}</button>`).join('')}</div>
    <div class="adm-list" data-gone><div class="field-hint">${t('Loading…')}</div></div>`;
  const r = await req('admin:gone');
  const box = page.querySelector('[data-gone]');
  if (!box) return;
  if (r.error) { box.textContent = r.error; return; }
  const rows = r.rows.filter((x) => !v.kind || x.kind === v.kind);
  const state = (x) => (x.now === x.kind || x.now === 'gone' ? '' : ` · ${t('now: {state}', { state: t(x.now === 'active' ? 'Active' : GONE_KINDS[x.now]) })}`);
  box.innerHTML = rows.map((x) => `<button class="adm-row" data-user-open="${x.id}">${avatar({ id: x.id, avatar: x.avatar, avatarColor: x.avatarColor }, 36)}<span class="adm-main"><b data-nt>${esc(x.name || x.username)}</b>
      <small><span class="gone-kind gone-${x.kind}">${t(GONE_KINDS[x.kind])}</span> · ${x.at ? when(x.at) : t('a while ago')}${x.kind === 'delete_request' && x.now === 'delete_request' && x.deleteAt ? ` · ${t('deleted on {date}', { date: when(x.deleteAt) })}` : ''}${x.byName ? ` · ${t('by {name}', { name: esc(x.byName) })}` : ''}${x.reason ? ` · ${esc(x.reason)}` : ''}${state(x)}</small>
      <small data-nt>@${esc(x.username)}</small></span></button>`).join('') || empty('person', 'Nobody yet.');
  page.onclick = (e) => {
    const k = e.target.closest('[data-gone-kind]');
    if (k) { v.kind = k.dataset.goneKind; return gone(page); }
    const u = e.target.closest('[data-user-open]');
    if (u) { view.users.open = u.dataset.userOpen; L.go('users'); }
  };
}

/** what someone owns, and taking it away */
async function cosmeticsBox(box, uid) {
  const r = await req('admin:cosmetics', { userId: uid });
  if (r.error) { box.textContent = r.error; return; }
  const kindName = { frame: 'Frame', effect: 'Profile Effect', banner: 'Banner', bundle: 'Bundle' };
  box.innerHTML = `<div class="adm-cos">${r.items.map((x) => `<label class="adm-cos-item"><input type="checkbox" value="${esc(x.key)}"><span data-nt>${esc(x.name)}</span><small>${t(kindName[x.kind] || x.kind)}</small></label>`).join('') || `<div class="field-hint">${t('Nothing bought or gifted.')}</div>`}</div>
    <div class="adm-cos-row"><span>${t('Dalga: {n}', { n: `<b>${(r.balance / 10).toLocaleString()}</b>` })}</span><input class="input" type="number" min="0" value="0" data-cos-dalga aria-label="${t('Dalga to take away')}"><span class="field-hint">${t('to take away')}</span></div>
    <label class="check-row"><input type="checkbox" data-cos-wear><span>${t('Also take off the frame and effect they wear now')}</span></label>
    <input class="input" data-cos-reason maxlength="300" placeholder="${t('Reason (only staff see it)')}">
    <div class="adm-actions"><button type="button" class="btn btn-red btn-sm" data-cos-go>${t('Take away selected')}</button><button type="button" class="btn btn-grey btn-sm" data-cos-all>${t('Select all')}</button></div>`;
  // (taking things or Dalga away is the founder's: other admins only see what they own)
  if (!S.me.founder) {
    box.querySelectorAll('.adm-cos-item input, [data-cos-dalga], [data-cos-wear], [data-cos-reason], .adm-actions').forEach((x) => (x.closest('.check-row') || x).remove());
    box.insertAdjacentHTML('beforeend', `<p class="field-hint">${t('Only the founder can take these or Dalga away.')}</p>`);
    return;
  }
  box.onclick = async (e) => {
    if (e.target.closest('[data-cos-all]')) { box.querySelectorAll('.adm-cos input').forEach((c) => { c.checked = true; }); return; }
    if (!e.target.closest('[data-cos-go]')) return;
    const keys = [...box.querySelectorAll('.adm-cos input:checked')].map((c) => c.value);
    const n = +box.querySelector('[data-cos-dalga]').value || 0;
    if (!(await confirmModal({ title: t('Take away'), body: t('This cannot be undone. {what}', { what: [keys.length ? t('{n} item(s)', { n: keys.length }) : '', n ? `${n} Dalga` : ''].filter(Boolean).join(', ') }), submit: t('Take away'), danger: true }))) return;
    const x = await run('admin:cosmetics:remove', { userId: uid, keys, dalga: n, wearing: box.querySelector('[data-cos-wear]').checked, reason: box.querySelector('[data-cos-reason]').value }, 'Changes saved');
    if (x) cosmeticsBox(box, uid);
  };
}

async function userDetail(page, uid) {
  const r = await req('admin:user', { userId: uid });
  if (r.error) { view.users.open = null; toast(r.error, 'error'); return L.render(); }
  const u = r.user;
  const refresh = () => userDetail(page, uid);
  const noticeText = (n) => ({ warning: t('Warning'), mute: t('Mute'), video_lock: t('Live access taken away'), reset: t('Profile reset'), server_removed: t('Server removed') }[n.kind] || n.kind);
  page.innerHTML = `<button class="btn-link tk-back" data-back>${icon('arrowOut', 16)} ${t('All users')}</button>
    <div class="adm-user-head">${avatar(u, 72)}<div><h2 data-nt>${esc(u.displayName || u.username)}</h2><div class="tk-meta" data-nt>${esc(u.username)} · ${u.online ? t('Online') : u.lastSeen ? t('Last seen {date}', { date: when(u.lastSeen) }) : t('Offline')}</div><div class="adm-flags">${flags(u)}</div></div></div>
    ${userActions(u, refresh)}
    ${staffCan('subs') && !u.deleted ? `<div class="adm-sub"><b>${icon('heart', 16)} ${t('Supporter tier')}</b><span class="field-hint">${u.sub ? `${['', 'Tide Basic', 'Tide Plus', 'Tide Pro'][u.sub.tier]} · ${t('until {date}', { date: when(u.sub.until) })}` : t('None')}</span>
      <select class="input" data-sub-tier>${[[0, 'None'], [1, 'Tide Basic'], [2, 'Tide Plus'], [3, 'Tide Pro']].map(([v, l]) => `<option value="${v}" ${(u.sub?.tier || 0) === v ? 'selected' : ''}>${v ? l : t(l)}</option>`).join('')}</select>
      <input class="input" type="number" min="1" max="3660" value="30" data-sub-days aria-label="${t('Days')}"><span class="field-hint">${t('days')}</span>
      <button type="button" class="btn btn-brand btn-sm" data-sub-apply>${t('Apply')}</button></div>` : ''}
    <div class="adm-links">${!u.deleted && staffCan('verify') ? `<button class="btn-link" data-verify>${icon('verified', 16)} ${u.verified ? t('Remove verification') : t('Verify account')}</button><button class="btn-link" data-guide>${icon('compass', 16)} ${u.guide ? t('Remove Guide badge') : t('Give Guide badge')}</button><button class="btn-link" data-nominate>${icon('star', 16)} ${u.nominated ? t("Remove \"ReTidl's Pick\"") : t("Give \"ReTidl's Pick\"")}</button>` : ''}
    ${!u.deleted && staffCan('ambassadors') ? `<button class="btn-link" data-amb>${icon('megaphone', 16)} ${u.ambassador ? t('Remove ambassador') : t('Make ambassador')}</button>` : ''}
    ${u.ban && staffCan('ipBan') && !u.founder ? `<button class="btn-link" data-ipban="${u.ipBanUntil ? 0 : 1}">${icon('block', 16)} ${u.ipBanUntil ? t('Lift the network block') : t('Block their network too')}</button>` : ''}
    ${u.ft && staffCan('ban') && !u.deleted ? `<button class="btn-link" data-birth>${icon('clock', 16)} ${t('Change date of birth')}</button><button class="btn-link" data-ftban="${u.ft.ftBanned ? 0 : 1}">${icon('block', 16)} ${u.ft.ftBanned ? t('Let back into FriendTidl') : t('Keep out of FriendTidl')}</button>` : ''}
    ${S.me.founder && !u.founder && !u.deleted ? `<button class="btn-link" data-staff>${icon('shield', 16)} ${u.staff ? t('Remove from staff') : t('Make staff')}</button>` : ''}</div>
    <div class="adm-grid">
      <div><small>${t('Email')}</small><span data-nt>${u.emailHidden ? `<i>${t('Hidden')}</i>` : esc(u.email || '—')}</span></div>
      <div><small>${t('User ID')}</small><span><a data-copy="${u.id}">${u.id}</a></span></div>
      <div><small>${t('Joined')}</small><span>${when(u.createdAt)}</span></div>
      ${u.ft ? `<div><small>${t('Date of birth')}</small><span>${u.ft.birthDate ? `${esc(u.ft.birthDate)} (${t('{n} years old', { n: u.ft.age })}${u.ft.estimated ? ` · ${t('estimated by the age check')}` : ''}${u.ft.group ? ` · ${esc(u.ft.group)}` : ''})` : '—'}</span></div>
      <div><small>FriendTidl</small><span>${u.ft.ftBanned ? t('Kept out') : u.ft.ftProfile ? t('Has a profile') : t('No profile')}${u.ft.ftReports ? ` · ${t('{n} reports', { n: u.ft.ftReports })}` : ''}</span></div>` : ''}
      <div><small>${t('Logged in devices')}</small><span>${u.sessions}</span></div>
      ${u.didit ? `<div><small>${t('Didit user ID')}</small><span>${u.didit.id ? `<a data-copy="${esc(u.didit.id)}">${esc(u.didit.id)}</a>` : '—'}</span></div>
      <div><small>${t('Didit status')}</small><span>${esc(u.didit.status || '—')}${u.didit.closed ? ` · ${t('Closed (2 failed checks)')}` : ''}${u.didit.check ? ` · ${t('Age check')}: ${esc(u.didit.check)}` : ''}</span></div>
      ${u.didit.scans.length ? `<div class="wide"><small>${t('Didit sessions')}</small><span>${u.didit.scans.map((s) => `<a data-copy="${esc(s.id)}">${esc(s.id.slice(0, 8))}…</a> ${esc(s.status)}${s.age != null ? ` (${s.age}${s.how ? `, ${esc(s.how)}` : ''})` : ''} · ${when(s.at)}`).join('<br>')}</span></div>` : ''}` : ''}
      ${u.child ? `<div><small>${t('Parent consent')}</small><span>${u.parentConsentAt ? when(u.parentConsentAt) : '—'}</span></div>` : ''}
      ${u.ambassadorCode ? `<div><small>${t('Signed up with code')}</small><span data-nt>${esc(u.ambassadorCode)}</span></div>` : ''}
      ${u.ban ? `<div class="wide"><small>${t('Ban reason')}</small><span data-nt>${esc(u.ban.reason || '—')}</span></div>` : ''}
      ${u.liveLock ? `<div class="wide"><small>${t('Live access taken away')}</small><span>${t('until {date}', { date: when(u.liveLock.until) })}</span></div>` : ''}
      ${u.mute ? `<div class="wide"><small>${t('Mute reason')}</small><span data-nt>${esc(u.mute.reason || '—')}</span></div>` : ''}
      ${u.about ? `<div class="wide"><small>${t('About Me')}</small><span data-nt>${esc(u.about)}</span></div>` : ''}
    </div>
    ${u.staffPerms ? `<h3>${t('What this staff member can do')}</h3>
    <p class="field-hint">${t('Tick what {name} may do. Everything else is refused, and the pages they cannot use are hidden from them.', { name: `<b data-nt>${esc(u.username)}</b>` })}</p>
    <div class="adm-actions"><button class="btn btn-grey btn-sm" data-perms-all>${t('Select all')}</button><button class="btn btn-grey btn-sm" data-perms-none>${t('Clear all')}</button></div>
    <div class="adm-perms">${STAFF_PERMS.map(([k, label, desc]) => `<label class="toggle-row"><div><div class="tr-label">${t(label)}</div><div class="tr-desc">${t(desc)}</div></div><input type="checkbox" data-sperm="${k}" ${u.staffPerms.includes(k) ? 'checked' : ''}><span class="switch"></span></label>`).join('')}</div>` : ''}
    ${staffCan('mute') && !u.staff ? `<h3>${t('Camera and screen sharing')}</h3>
    <p class="field-hint">${t('New accounts can use them after {days} days. Video reported by two people in a call is turned off and locked (1 day, then 7, then 30).', { days: S.me.videoMinDays ?? 7 })}</p>
    <div class="adm-actions"><button class="btn btn-grey btn-sm" data-video="allow">${t('Allow now')}</button><button class="btn btn-grey btn-sm" data-video="default">${t('Back to normal')}</button></div>` : ''}
    ${staffCan('cosmetics') && !u.deleted ? `<h3>${t('Cosmetics and Dalga')}</h3><div data-cosmetics><div class="field-hint">${t('Loading…')}</div></div>` : ''}
    <h3>${t('Linked accounts')}</h3>
    <p class="field-hint">${t('Other accounts seen on the same device, network or browser. The same device almost always means the same person.')}</p>
    <div class="adm-links-list" data-links><div class="field-hint">${t('Loading…')}</div></div>
    ${staffCan('ipBan') && !u.staff ? `<label class="toggle-row"><div><div class="tr-label">${t('May use a VPN')}</div><div class="tr-desc">${t('VPNs, proxies and Tor are blocked for everyone else.')}</div></div><input type="checkbox" data-vpnok><span class="switch"></span></label>` : ''}
    <h3>${t('Servers')} — ${u.servers.length}</h3>
    ${u.servers.map((s) => `<button class="adm-row" data-server-open="${s.id}">${serverIcon(s, 28)}<span class="adm-main"><b data-nt>${esc(s.name)}</b><small>${t('{n} Members', { n: s.memberCount })}${s.owner ? ' · ' + t('Owner') : ''}</small></span></button>`).join('') || `<div class="field-hint">${t('Not in any servers.')}</div>`}
    <h3>${t('Reports about this user')} — ${u.reportsAgainst.length}</h3>
    ${u.reportsAgainst.map((x) => `<button class="tk-row" data-ticket="${x.id}"><span class="tk-ic">${icon('flag', 16)}</span><span class="tk-main"><b>${ticketTitle(x)}</b><small>#${x.number} · ${when(x.createdAt)}</small></span>${statusPill(x.status)}</button>`).join('') || `<div class="field-hint">${t('No reports.')}</div>`}
    <h3>${t('Notices sent to this user')}</h3>
    ${u.notices.map((n) => `<div class="adm-log-row"><span>${esc(noticeText(n))}</span><span data-nt>${esc(n.reason || '—')}</span><small>${when(n.at)}${n.ack ? ' · ' + t('seen') : ''}</small></div>`).join('') || `<div class="field-hint">${t('None.')}</div>`}
    <h3>${t('Moderation history')}</h3>
    ${u.history.map(logRow).join('') || `<div class="field-hint">${t('None.')}</div>`}`;
  const savePerms = async (list) => { const x = await run('admin:staff:perms', { userId: uid, perms: list }); if (x) u.staffPerms = x.perms; return x; };
  const cos = page.querySelector('[data-cosmetics]');
  if (cos) cosmeticsBox(cos, uid);
  req('admin:links', { userId: uid }).then((x) => {
    const box = page.querySelector('[data-links]');
    if (!box) return;
    const vk = page.querySelector('[data-vpnok]');
    if (vk) vk.checked = !!x.vpnOk;
    const why = (l) => [l.devs && t('same device'), l.fps && t('similar browser'), l.nets && t('same network')].filter(Boolean).join(' · ');
    box.innerHTML = (x.links || []).map((l) => `<button class="adm-row" data-user-link="${l.user.id}">${avatar(l.user, 28)}<span class="adm-main"><b data-nt>${nameHTML(l.user)}</b><small>${esc(why(l))}</small></span>${l.banned ? `<span class="flag f-red">${t('Banned')}</span>` : l.devs ? `<span class="flag f-red">${t('Same device')}</span>` : ''}</button>`).join('') || `<div class="field-hint">${t('None.')}</div>`;
  });
  page.onchange = async (e) => {
    if (e.target.matches('[data-vpnok]')) { if (!(await run('admin:vpnok', { userId: uid, on: e.target.checked }, 'Changes saved'))) e.target.checked = !e.target.checked; return; }
    const k = e.target.dataset?.sperm;
    if (!k) return;
    const set = new Set(u.staffPerms);
    e.target.checked ? set.add(k) : set.delete(k);
    if (!(await savePerms([...set]))) e.target.checked = !e.target.checked;
  };
  page.onclick = async (e) => {
    if (await handleUserAction(e, refresh)) return;
    if (e.target.closest('[data-sub-apply]')) {
      const x = await req('admin:sub', { userId: uid, tier: +page.querySelector('[data-sub-tier]').value, days: +page.querySelector('[data-sub-days]').value });
      if (x.error) return toast(t(x.error), 'error');
      toast(t('Changes saved'));
      return refresh();
    }
    if (e.target.closest('[data-birth]')) {
      return modal({
        title: t('Change date of birth'), submit: 'Save',
        desc: t('Only change it when they proved their real date of birth. It decides their FriendTidl age group.'),
        body: `<label class="field-label">${t('Date of birth')}</label><input class="input" type="date" name="birth" value="${esc(u.ft.birthDate || '')}">`,
        onSubmit: async (f) => { const x = await run('admin:ft', { userId: uid, birth: f.birth.value }, 'Changes saved'); if (x) refresh(); return x ? undefined : false; },
      });
    }
    const fb = e.target.closest('[data-ftban]');
    if (fb) { const x = await run('admin:ft', { userId: uid, banned: fb.dataset.ftban === '1' }, 'Changes saved'); if (x) refresh(); return; }
    if (e.target.closest('[data-perms-all]')) { if (await savePerms(STAFF_PERMS.map(([k]) => k))) refresh(); return; }
    if (e.target.closest('[data-perms-none]')) { if (await savePerms([])) refresh(); return; }
    if (e.target.closest('[data-back]')) { view.users.open = null; return L.render(); }
    const vb = e.target.closest('[data-video]');
    if (vb) {
      const reason = vb.dataset.video === 'lock' ? await askReason(t('Take live away')) : '';
      if (reason === null) return;
      const x = await run('admin:video', { userId: uid, mode: vb.dataset.video, days: 7, reason }, 'Changes saved');
      if (x) refresh();
      return;
    }
    const ul = e.target.closest('[data-user-link]');
    if (ul) { view.users.open = ul.dataset.userLink; return L.render(); }
    const c = e.target.closest('[data-copy]');
    if (c) return copy(c.dataset.copy);
    const so = e.target.closest('[data-server-open]');
    if (so) { view.servers.open = so.dataset.serverOpen; return go('servers'); }
    const tk = e.target.closest('[data-ticket]');
    if (tk) { view.tickets.open = tk.dataset.ticket; return go('tickets'); }
    const ipb = e.target.closest('[data-ipban]');
    if (ipb) {
      const on = ipb.dataset.ipban === '1';
      const x = await run('admin:ipban', { userId: uid, on });
      if (x) { toast(!on ? t('Network block lifted') : x.ips ? t('{n} network(s) blocked', { n: x.ips }) : t('No network is known for this account yet, so none was blocked.')); refresh(); }
      return;
    }
    if (e.target.closest('[data-nominate]')) {
      if (await run('admin:nominate', { userId: uid, nominated: !u.nominated }, u.nominated ? 'Badge removed' : 'Badge given')) refresh();
      return;
    }
    if (e.target.closest('[data-guide]')) {
      if (await run('admin:guide', { userId: uid, guide: !u.guide }, u.guide ? 'Guide badge removed' : 'Guide badge given')) refresh();
      return;
    }
    if (e.target.closest('[data-verify]')) {
      if (await run('admin:verify', { userId: uid, verified: !u.verified }, u.verified ? 'Verification removed' : 'Account verified')) refresh();
      return;
    }
    if (e.target.closest('[data-amb]')) {
      if (u.ambassador && !(await confirmModal({ title: t('Remove ambassador'), body: t('Their codes will stop working. Everyone who joined with their codes and has no email will have to add and verify an email before they can use ReTidl again.'), submit: 'Remove', danger: true }))) return;
      const r = await run('admin:ambassador', { userId: uid, on: !u.ambassador });
      if (!r) return;
      toast(u.ambassador ? t('Ambassador role removed · {n} accounts must add an email', { n: r.affected || 0 }) : t('Now an ambassador'));
      refresh();
      return;
    }
    if (e.target.closest('[data-staff]')) {
      const make = !u.staff;
      if (make && !(await confirmModal({ title: t('Make staff'), body: t('{name} becomes ReTidl staff with nothing allowed yet. You then tick what they may do on this page.', { name: `<b>${esc(u.username)}</b>` }), submit: 'Make Staff' }))) return;
      if (await run('admin:staff', { userId: uid, staff: make })) refresh();
    }
  };
}

async function servers(page) {
  const v = view.servers;
  if (v.open) return serverDetail(page, v.open);
  page.innerHTML = `<h2>${t('Servers')}</h2>
    <input class="input adm-search" placeholder="${t('Search by server name or ID')}" value="${esc(v.q)}">
    <div class="adm-list"></div>`;
  const load = async () => {
    const r = await req('admin:servers', { q: v.q });
    page.querySelector('.adm-list').innerHTML = r.error ? esc(r.error) : r.servers.map((s) => `<button class="adm-row" data-server-open="${s.id}">${serverIcon(s)}<span class="adm-main"><b data-nt>${esc(s.name)}</b><small>${t('{n} Members', { n: s.memberCount })} · ${t('Owner')}: <span data-nt>${esc(s.owner?.username || '?')}</span></small></span></button>`).join('') || empty('compass', 'No servers found.');
  };
  let timer;
  page.oninput = (e) => { if (e.target.classList.contains('adm-search')) { v.q = e.target.value; clearTimeout(timer); timer = setTimeout(load, 250); } };
  page.onclick = (e) => { const s = e.target.closest('[data-server-open]'); if (s) { v.open = s.dataset.serverOpen; L.render(); } };
  load();
}

async function serverDetail(page, sid) {
  const r = await req('admin:server', { serverId: sid });
  if (r.error) { view.servers.open = null; toast(r.error, 'error'); return L.render(); }
  const s = r.server;
  page.innerHTML = `<button class="btn-link tk-back" data-back>${icon('arrowOut', 16)} ${t('All servers')}</button>
    <div class="adm-user-head">${serverIcon(s, 72)}<div><h2 data-nt>${esc(s.name)}</h2><div class="tk-meta">${t('{n} Members', { n: s.memberCount })} · ${t('Created {date}', { date: when(s.createdAt) })}</div></div></div>
    <div class="adm-actions">${staffCan('deleteServer') ? `<button class="btn btn-red-outline btn-sm" data-delserver>${icon('trash', 16)} ${t('Delete Server')}</button>` : ''}${staffCan('warn') ? `<button class="btn btn-grey btn-sm" data-warnowner>${icon('warning', 16)} ${t('Warn Owner')}</button>` : ''}</div>
    <label class="toggle-row"><div><div class="tr-label">${icon('verified', 16)} ${t('Official server')}</div><div class="tr-desc">${t('A blue tick next to the server name, everywhere the name is shown.')}</div></div><input type="checkbox" data-mark="official" ${s.official ? 'checked' : ''}><span class="switch"></span></label>
    <label class="toggle-row"><div><div class="tr-label">${icon('sparkle', 16)} ${t('Made by ReTidl')}</div><div class="tr-desc">${t('A "Made by ReTidl" badge on the server. For servers ReTidl itself runs.')}</div></div><input type="checkbox" data-mark="byUntidl" ${s.byUntidl ? 'checked' : ''}><span class="switch"></span></label>
    <label class="toggle-row"><div><div class="tr-label">${t('Never allow in Discover')}</div><div class="tr-desc">${t('Takes this server out of Discover and stops its owner from making it public again, until you turn this off.')} ${s.public ? `<b>${t('It is public right now.')}</b>` : ''}</div></div><input type="checkbox" data-nopublic ${s.noPublic ? 'checked' : ''}><span class="switch"></span></label>
    ${staffCan('vanity') ? vanityHTML(s) : ''}
    <h3>${t('Owner')}</h3>
    ${s.owner ? `<button class="adm-row" data-user-open="${s.owner.id}">${avatar(s.owner, 32)}<span class="adm-main"><b data-nt>${esc(uname(s.owner))}${tickHTML(s.owner)}</b><small data-nt>${esc(s.owner.username)}</small></span></button>` : ''}
    <h3>${t('Channels')} — ${s.channels.length}</h3>
    <div class="adm-chips">${s.channels.map((c) => `<span class="adm-chip">${icon(c.type === 'voice' ? 'speaker' : 'hash', 14)} <span data-nt>${esc(c.name)}</span></span>`).join('')}</div>
    <h3>${t('Reports')} — ${s.reports.length}</h3>
    ${s.reports.map((x) => `<button class="tk-row" data-ticket="${x.id}"><span class="tk-ic">${icon('flag', 16)}</span><span class="tk-main"><b>${ticketTitle(x)}</b><small>#${x.number} · ${when(x.createdAt)}</small></span>${statusPill(x.status)}</button>`).join('') || `<div class="field-hint">${t('No reports.')}</div>`}
    <h3>${t('Members')}</h3>
    <div class="adm-members">${s.members.map((m) => `<button class="adm-row" data-user-open="${m.id}">${avatar(m, 28)}<span class="adm-main"><b data-nt>${nameHTML(m)}</b><small data-nt>${esc(m.username)}</small></span></button>`).join('')}</div>`;
  page.oninput = (e) => { if (e.target.matches('[data-vanity]')) e.target.value = e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''); };
  page.onchange = async (e) => {
    if (e.target.matches('[data-mark]')) {
      const x = await req('admin:server:marks', { serverId: sid, [e.target.dataset.mark]: e.target.checked });
      if (x.error) { e.target.checked = !e.target.checked; return toast(x.error, 'error'); }
      return toast(t('Changes saved'));
    }
    if (!e.target.matches('[data-nopublic]')) return;
    const x = await req('admin:server:nopublic', { serverId: sid, on: e.target.checked });
    if (x.error) { e.target.checked = !e.target.checked; return toast(x.error, 'error'); }
    toast(t(x.noPublic ? 'This server can no longer be public.' : 'This server may be made public again.'));
    serverDetail(page, sid);
  };
  page.onclick = async (e) => {
    if (await onVanityClick(e, sid, () => serverDetail(page, sid))) return;
    if (e.target.closest('[data-back]')) { view.servers.open = null; return L.render(); }
    const u = e.target.closest('[data-user-open]');
    if (u) { view.users.open = u.dataset.userOpen; return go('users'); }
    const tk = e.target.closest('[data-ticket]');
    if (tk) { view.tickets.open = tk.dataset.ticket; return go('tickets'); }
    if (e.target.closest('[data-delserver]') && (await deleteServer(sid, s.name))) { view.servers.open = null; L.render(); }
    if (e.target.closest('[data-warnowner]') && s.owner) warnUser(s.owner.id, uname(s.owner));
  };
}

function messages(page) {
  const v = view.messages;
  page.innerHTML = `<h2>${t('Messages')}</h2>
    <p class="field-hint" style="margin:-8px 0 16px">${t('Look up a message by its ID (right-click a message → Copy Message ID, or from a report).')}</p>
    <div class="adm-lookup"><input class="input" name="mid" placeholder="${t('Message ID')}" value="${esc(v.id)}"><button class="btn btn-brand btn-sm" data-find>${t('Find')}</button></div>
    <div class="adm-msg"></div>`;
  const find = async () => {
    v.id = page.querySelector('[name=mid]').value.trim();
    if (!v.id) return;
    const r = await req('admin:message', { messageId: v.id });
    const box = page.querySelector('.adm-msg');
    if (r.error) return (box.innerHTML = `<div class="field-hint">${esc(r.error)}</div>`);
    const m = r.message;
    const where = m.channel.serverId ? `<span data-nt>${esc(m.channel.serverName || '')}</span> › #<span data-nt>${esc(m.channel.name || '')}</span>` : t('Direct message');
    box.innerHTML = `<div class="tk-target"><div class="tk-target-h">${icon('chat', 16)} ${where}</div>
      <div class="tk-msg">${avatar(m.author, 28)}<div><div class="tk-msg-h"><b data-nt>${esc(uname(m.author || {}))}${tickHTML(m.author || {})}</b><small>${when(m.ts)}</small></div>${m.content ? `<div class="tk-msg-text" data-nt>${esc(m.content)}</div>` : ''}${(m.attachments || []).map((a) => `<img class="tk-img" src="${esc(a.url)}">`).join('')}</div></div></div>
      <div class="adm-actions">${staffCan('deleteMessages') ? `<button class="btn btn-red-outline btn-sm" data-del>${icon('trash', 16)} ${t('Delete Message')}</button>` : ''}${staffCan('users') ? `<button class="btn btn-grey btn-sm" data-user-open="${m.authorId}">${icon('person', 16)} ${t('View Author')}</button>` : ''}</div>`;
    if (box.querySelector('[data-del]')) box.querySelector('[data-del]').onclick = () => deleteMessages(m.channel.id, [m.id]).then((d) => d && find());
  };
  page.onclick = (e) => {
    if (e.target.closest('[data-find]')) return find();
    const u = e.target.closest('[data-user-open]');
    if (u) { view.users.open = u.dataset.userOpen; go('users'); }
  };
  page.onkeydown = (e) => { if (e.key === 'Enter' && e.target.name === 'mid') find(); };
  if (v.id) find();
}

const ACTION_LABEL = {
  warn: 'warned', mute: 'muted', unmute: 'unmuted', ban: 'banned', unban: 'unbanned', reset_profile: 'reset the profile of', delete_account: 'deleted the account of',
  announcement_create: 'posted the announcement', announcement_edit: 'edited the announcement', announcement_delete: 'deleted the announcement', add_ambassador: 'made an ambassador:', remove_ambassador: 'removed the ambassador role from', code_create: 'created the ambassador code', code_delete: 'deleted the ambassador code',
  vanity_set: 'set the special link of', vanity_remove: 'removed the special link of',
  award_create: 'created the award', award_edit: 'edited the award', award_publish: 'published the award', award_unpublish: 'unpublished the award',
  award_draw: 'drew winners for', award_redraw: 're-drew a winner for', award_message: 'messaged winners of', award_delete: 'deleted the award',
  contest_create: 'created the competition', contest_edit: 'edited the competition', contest_publish: 'published the competition', contest_unpublish: 'hid the competition', contest_delete: 'deleted the competition', contest_announce: 'announced the winners of', contest_remove_entry: 'removed a competition entry by', frame_publish: 'shared the frame', frame_edit: 'edited the shared frame', frame_delete: 'removed the shared frame',
  delete_sticker: 'deleted a sticker made by',
  dm_share_open: 'opened the DMs shared in a report about', dm_lookup: 'looked up a direct message in',
  ip_ban: 'blocked the network of', refuse: 'refused every connection from', unrefuse: 'stopped refusing connections from', ip_unban: 'lifted the network block of', staff_perms: 'changed what this staff member can do:', add_staff: 'made staff:', unverify: 'removed verification from', add_staff: 'made staff:', remove_staff: 'removed from staff:', delete_server: 'deleted the server', delete_messages: 'deleted messages in a channel',
  ticket_open: 'reopened ticket', ticket_resolved: 'resolved ticket', ticket_closed: 'closed ticket',
};
function logRow(l, removable = false) {
  const target = l.target?.username ? `<b data-nt>${esc(l.target.username)}</b>` : ['server', 'ticket', 'award', 'announcement', 'code'].includes(l.targetType) ? `<b data-nt>${esc(l.detail || '')}</b>` : '';
  const detail = l.detail && l.targetType === 'user' ? ` (${esc(l.detail)})` : l.targetType === 'channel' ? ` (${esc(l.detail)})` : '';
  return `<div class="adm-log-row"><span><b data-nt>${esc(l.byUser?.username || '?')}</b> ${t(ACTION_LABEL[l.action] || l.action)} ${target}${detail}</span><span data-nt>${esc(l.reason || '')}</span><small>${when(l.at)}</small>${removable ? `<button class="adm-log-x" data-rmlog="${l.id}" data-tip="${t('Remove entry')}" aria-label="${t('Remove entry')}">${icon('trash', 16)}</button>` : ''}</div>`;
}
// ---------------------------------------------------------------- admins (the ReTidl team)

const PERM_LABEL = Object.fromEntries(STAFF_PERMS.map(([k, label]) => [k, label]));
async function admins(page) {
  page.innerHTML = `<h2>${t('Admins')}</h2><div class="field-hint">${t('Loading…')}</div>`;
  const r = await req('admin:staff:list');
  if (!page.isConnected) return;
  if (r.error) return (page.innerHTML = `<h2>${t('Admins')}</h2>${esc(t(r.error))}`);
  const byId = new Map(r.staff.map((x) => [x.user.id, x]));
  const card = (x) => `<div class="adm-card ${x.founder ? 'founder' : ''}" data-staff-id="${x.user.id}">
    <div class="adm-card-top">
      <button type="button" class="adm-card-who" data-user-open="${x.user.id}">${avatar(x.user, 40, { status: true })}<span><b data-nt>${nameHTML(x.user)}</b><small>@${esc(x.user.username)}</small></span></button>
      <span class="adm-role">${icon(x.founder ? 'crown' : 'shield', 14)} ${t(x.founder ? 'Founder' : 'Admin')}</span>
    </div>
    <div class="adm-card-stats">${x.online ? `<span class="adm-on">${t('Online')}</span> · ` : ''}${t('{n} actions in the last 30 days', { n: x.actions30 })}${x.lastAction ? ` · ${t('last: {date}', { date: when(x.lastAction.at) })}` : ''}</div>
    <div class="adm-chips">${x.founder ? `<span class="adm-chip all">${t('Everything')}</span>` : x.perms.map((p) => `<span class="adm-chip">${t(PERM_LABEL[p] || p)}</span>`).join('') || `<span class="field-hint">${t('No permissions yet.')}</span>`}</div>
    ${r.canEdit && !x.founder ? `<details class="adm-edit"><summary>${icon('edit', 14)} ${t('Change permissions')}</summary>
      <div class="adm-perms">${STAFF_PERMS.map(([k, label, desc]) => `<label class="toggle-row"><div><div class="tr-label">${t(label)}</div><div class="tr-desc">${t(desc)}</div></div><input type="checkbox" data-aperm="${k}" ${x.perms.includes(k) ? 'checked' : ''}><span class="switch"></span></label>`).join('')}</div>
      <button type="button" class="btn btn-red-outline btn-sm" data-unstaff>${t('Remove from staff')}</button></details>` : ''}
  </div>`;
  page.innerHTML = `<h2>${t('Admins')} — ${r.staff.length}</h2>
    <p class="field-hint" style="margin:-8px 0 14px">${t('The ReTidl team: what each person may do, and how active they have been.')}</p>
    ${r.canEdit ? `<div class="row-gap adm-add"><input class="input" data-add-admin placeholder="${esc(t('Username'))}" spellcheck="false"><button type="button" class="btn btn-brand btn-sm" data-act="add-admin">${icon('plus', 16)} ${t('Add admin')}</button></div>
      <p class="field-hint">${t('A new admin starts with no permissions: tick what they may do.')}</p>` : ''}
    <div class="adm-cards">${r.staff.map(card).join('')}</div>`;
  page.onchange = async (e) => {
    const box = e.target.closest('[data-aperm]');
    if (!box) return;
    const id = box.closest('[data-staff-id]').dataset.staffId;
    const list = [...box.closest('.adm-perms').querySelectorAll('[data-aperm]:checked')].map((b) => b.dataset.aperm);
    const x = await run('admin:staff:perms', { userId: id, perms: list });
    if (!x) { box.checked = !box.checked; return; }
    byId.get(id).perms = x.perms;
    box.closest('.adm-card').querySelector('.adm-chips').innerHTML = x.perms.map((p) => `<span class="adm-chip">${t(PERM_LABEL[p] || p)}</span>`).join('') || `<span class="field-hint">${t('No permissions yet.')}</span>`;
  };
  page.onclick = async (e) => {
    if (e.target.closest('[data-act=add-admin]')) {
      const name = page.querySelector('[data-add-admin]').value.trim();
      if (!name) return;
      if (await run('admin:staff', { username: name, staff: true }, 'Added to staff')) admins(page);
      return;
    }
    const un = e.target.closest('[data-unstaff]');
    if (un) {
      const x = byId.get(un.closest('[data-staff-id]').dataset.staffId);
      if (!(await confirmModal({ title: t('Remove from staff'), body: t('{name} loses every staff permission and leaves the Admin Panel.', { name: `<b>${esc(uname(x.user))}</b>` }), submit: 'Remove', danger: true }))) return;
      if (await run('admin:staff', { userId: x.user.id, staff: false })) admins(page);
      return;
    }
    const u = e.target.closest('[data-user-open]');
    if (u && staffCan('users')) { view.users.open = u.dataset.userOpen; L.go('users'); }
  };
}

// ---------------------------------------------------------------- supporters (who has a tier, and from where)

const TIER_STYLE = [null, { color: '#cd7f32', icon: 'heart' }, { color: '#c0c7d1', icon: 'heart' }, { color: '#ffd24a', icon: 'crown' }];
const SOURCE = {
  stripe: ['Bought', 'gem'], test: ['Test buy screen', 'heart'], staff: ['Given by staff', 'shield'], code: ['Gift code', 'gift'],
  chatgift: ['Gift in a chat', 'gift'], paidgift: ['Bought for them', 'gift'], invites: ['Invites', 'personAdd'], unknown: ['Unknown', 'help'],
};
const dayOf = (ts) => new Date(ts).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' });
/** "Gift code ABCD-… from @ege (paid)" */
function sourceHTML(s) {
  const [label, ic] = SOURCE[s.kind] || SOURCE.unknown;
  const from = s.from ? ` · ${icon('person', 12)}<b data-nt>${esc(uname(s.from))}${tickHTML(s.from)}</b>` : '';
  return `<span class="sup-src k-${s.kind}">${icon(ic, 14)} ${t(label)}${s.code ? ` <code>${esc(s.code)}</code>` : ''}${from}${s.kind === 'code' || s.kind === 'chatgift' ? ` · ${t(s.paid ? 'paid' : 'free')}` : ''}${s.guess ? ' <i>(?)</i>' : ''}</span>`;
}
let supFilter = 'all';
// Banned networks (IP bans): each one with the account it came from, who blocked it, until when and why. Only a short
// code of the network is known (the address itself is never kept). "Unban" lifts one, "Unban all" every one of
// that account.
// Best Mod of the Month (founder only): one ReTidl moderator a month wears a gold badge until the month ends; it can't
// go to last month's Best Mod. The list helps choose: how many moderation actions each took in the last 30 days.
// ---------------------------------------------------------------- alt accounts (the founder only)
// A ready account with a random password and a made-up email (never mailed), logged in at once on this device. Your own
// account stays saved, so the account switcher (your picture, bottom left) brings you back.
function useAlt(token) {
  rememberAccount(S.me, lsGet('accord.token', null));
  lsSet('accord.token', token);
  location.href = '/app';
}
/** Log in as a bot (the founder): its ID or @name → the normal app, as the bot; your account stays in the switcher */
function botLogin(page) {
  page.innerHTML = `<h2>${t('Log in as a Bot')}</h2>
    <p class="field-hint" style="margin:-8px 0 12px">${t('Use the app as one of the bots: write in DMs and channels it is in, react, and so on. It still cannot join or make servers by itself. Your own account stays in the account switcher, so you can switch back any time. Only you can see this, and it is written in the audit log.')}</p>
    <form data-bot-login style="display:flex;gap:8px;flex-wrap:wrap">
      <input class="input" name="bot" maxlength="40" placeholder="${esc(t('Bot ID or @username'))}" style="flex:1;min-width:200px" autocomplete="off" spellcheck="false">
      <button class="btn btn-brand" type="submit">${t('Log in as the bot')}</button>
    </form>`;
  page.querySelector('[data-bot-login]').onsubmit = async (e) => {
    e.preventDefault();
    const v = e.target.bot.value.trim();
    if (!v) return;
    const r = await req('admin:bot:login', { botId: v });
    if (r.error) return toast(t(r.error), 'error');
    toast(t('Logging in as @{name}…', { name: r.bot.username }));
    useAlt(r.token);
  };
}
async function altAccounts(page) {
  page.innerHTML = `<h2>${t('Alt Accounts')}</h2><div class="field-hint">${t('Loading…')}</div>`;
  const r = await req('admin:alts');
  if (!page.isConnected) return;
  if (r.error) return (page.innerHTML = `<h2>${t('Alt Accounts')}</h2>${esc(t(r.error))}`);
  page.innerHTML = `<h2>${t('Alt Accounts')}</h2>
    <p class="field-hint" style="margin:-8px 0 12px">${t('Make a test account with a random password and email and switch to it right away. Your own account stays in the account switcher, so you can switch back any time. Only you can see this page.')}</p>
    <form class="alt-new" data-alt-new style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:18px">
      <input class="input" name="username" maxlength="32" placeholder="${esc(t('Username (empty: random)'))}" style="flex:1;min-width:180px" autocomplete="off">
      <button class="btn btn-brand" type="submit">${icon('plus', 16)} ${t('Make alt account')}</button>
    </form>
    <div data-alt-made></div>
    <h3>${t('Your alt accounts')}</h3>
    <div class="adm-list">${r.alts.map((a) => `<div class="adm-row" data-alt="${a.id}" style="display:flex;align-items:center;gap:10px;padding:8px 0">
      ${avatar(a, 32)}<div style="flex:1;min-width:0"><b data-nt>${nameHTML(a)}</b><div class="field-hint">@${esc(a.username)}${a.banned ? ` · ${t('Banned')}` : ''}${a.refused ? ` · ${t('Refused')}` : ''}</div></div>
      <button class="btn btn-grey btn-sm" data-alt-rename="${a.id}" data-name="${esc(a.username)}">${t('Rename')}</button>
      <button class="btn btn-brand btn-sm" data-alt-login="${a.id}">${t('Log in')}</button></div>`).join('') || `<div class="field-hint">${t('No alt accounts yet.')}</div>`}</div>`;
  page.querySelector('[data-alt-new]').onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button');
    btn.disabled = true;
    const x = await run('admin:alt:create', { username: e.target.username.value.trim() });
    btn.disabled = false;
    if (!x) return;
    const box = page.querySelector('[data-alt-made]');
    box.innerHTML = `<div class="card" style="padding:14px;border-radius:10px;background:var(--bg-secondary,#2b2d31);margin-bottom:18px">
      <b>${t('Made @{name}', { name: esc(x.user.username) })}</b>
      <div class="field-hint" style="margin:6px 0">${t('Email')}: <code>${esc(x.user.email)}</code><br>${t('Password')}: <code>${esc(x.password)}</code></div>
      <div class="field-hint">${t('The password is shown only now: copy it if you want to log in somewhere else.')}</div>
      <div style="display:flex;gap:8px;margin-top:10px"><button class="btn btn-grey btn-sm" data-alt-copy>${t('Copy password')}</button><button class="btn btn-brand btn-sm" data-alt-go>${t('Switch to it')}</button></div></div>`;
    box.querySelector('[data-alt-copy]').onclick = () => copy(x.password);
    box.querySelector('[data-alt-go]').onclick = () => useAlt(x.token);
  };
  page.onclick = async (e) => {
    const lg = e.target.closest('[data-alt-login]');
    if (lg) { const x = await run('admin:alt:login', { userId: lg.dataset.altLogin }); if (x) useAlt(x.token); return; }
    const rn = e.target.closest('[data-alt-rename]');
    if (rn) {
      const name = prompt(t('New username'), rn.dataset.name);
      if (!name || name === rn.dataset.name) return;
      if (await run('admin:alt:rename', { userId: rn.dataset.altRename, username: name }, 'Username changed')) altAccounts(page);
    }
  };
}

/** Ad Links: sign-ups from each ?ref=<tag> link of the website (for example retidl.tech/tr?ref=tiktok) */
async function adLinksPage(page) {
  page.innerHTML = `<h2>${t('Ad Links')}</h2><div class="field-hint">${t('Loading…')}</div>`;
  const r = await req('admin:adrefs');
  if (!page.isConnected) return;
  if (r.error) return (page.innerHTML = `<h2>${t('Ad Links')}</h2>${esc(t(r.error))}`);
  const row = (x) => `<tr><td><b>${esc(x.tag)}</b></td><td>${x.d7}</td><td>${x.d30}</td><td>${x.all}</td><td>${x.last ? esc(new Date(x.last).toLocaleDateString(LOCALE)) : ''}</td></tr>`;
  page.innerHTML = `<h2>${t('Ad Links')}</h2>
    <p class="field-hint" style="margin:-8px 0 12px">${t('Sign-ups from website links with ?ref= (for example retidl.tech/tr?ref=tiktok). The tag is kept for 30 days after the visit. Only staff can see this.')}</p>
    ${r.tags.length ? `<table class="adlinks"><thead><tr><th>${t('Tag')}</th><th>${t('Last 7 days')}</th><th>${t('Last 30 days')}</th><th>${t('All time')}</th><th>${t('Last sign-up')}</th></tr></thead><tbody>${r.tags.map(row).join('')}</tbody></table>`
      : `<p class="field-hint">${t('No sign-ups from ?ref= links yet.')}</p>`}`;
}
async function modMonth(page) {
  page.innerHTML = `<h2>${t('Best Mod of the Month')}</h2><div class="field-hint">${t('Loading…')}</div>`;
  const r = await req('admin:modmonth');
  if (!page.isConnected) return;
  if (r.error) return (page.innerHTML = `<h2>${t('Best Mod of the Month')}</h2>${esc(t(r.error))}`);
  const month = new Date(r.month + '-01T12:00:00').toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' });
  page.innerHTML = `<h2>${t('Best Mod of the Month')} — ${esc(month)}</h2>
    <p class="field-hint" style="margin:-8px 0 12px">${t("Pick one moderator each month: they wear a gold badge on their profile until the month ends. It can't go to last month's Best Mod.")}</p>
    ${r.current ? `<div class="mm-current">${icon('star', 26)}<div>${avatar(r.current.user, 40)}</div><div class="mm-who"><b data-nt>${nameHTML(r.current.user)}</b><small>${t("This month's Best Mod")}${r.current.note ? ` · <span data-nt>${esc(r.current.note)}</span>` : ''}</small></div></div>` : `<div class="mm-current empty">${icon('star', 26)}<span>${t('Nobody has been picked for this month yet.')}</span></div>`}
    <h3>${t('The team')}</h3>
    <p class="field-hint">${t('Moderation actions in the last 30 days (bans, warnings, reviews, tickets…).')}</p>
    <div class="mm-list">${r.staff.map((x) => `<div class="mm-row ${r.current?.user?.id === x.user.id ? 'on' : ''}">${avatar(x.user, 32)}<div class="mm-who"><b data-nt>${nameHTML(x.user)}</b><small>${t('{n} actions', { n: x.actions })}${x.wins ? ` · ${t('Best Mod {n}×', { n: x.wins })}` : ''}</small></div>
      ${x.lastMonth ? `<span class="mm-tag">${t("Last month's")}</span>` : r.current?.user?.id === x.user.id ? `<span class="mm-tag gold">${icon('star', 12)} ${t('This month')}</span>` : `<button class="btn btn-brand btn-sm" data-mm-pick="${x.user.id}" data-mm-name="${esc(uname(x.user))}">${t('Pick')}</button>`}</div>`).join('') || empty('shield', 'No moderators yet.')}</div>
    ${r.history.length ? `<h3>${t('Earlier')}</h3><div class="mm-hist">${r.history.map((h) => `<div class="mm-hrow"><span class="mm-month">${esc(new Date(h.month + '-01T12:00:00').toLocaleDateString(LOCALE, { month: 'short', year: 'numeric' }))}</span>${avatar(h.user, 24)}<b data-nt>${nameHTML(h.user)}</b>${h.note ? `<small data-nt>${esc(h.note)}</small>` : ''}</div>`).join('')}</div>` : ''}`;
  page.onclick = (e) => {
    const b = e.target.closest('[data-mm-pick]');
    if (!b) return;
    modal({
      title: t('Best Mod of the Month'), submit: 'Pick',
      body: `<p class="modal-text">${t('{name} wears the Best Mod of the Month badge until the month ends, and gets a notification.', { name: `<b>${esc(b.dataset.mmName)}</b>` })}</p>
        <label class="field-label">${t('Why (optional, they see it)')}</label><input class="input" name="note" maxlength="200" placeholder="${esc(t('Handled the most reports this month'))}">`,
      onSubmit: async (f) => {
        const x = await req('admin:modmonth:set', { userId: b.dataset.mmPick, note: f.note.value });
        if (x.error) return { error: t(x.error) };
        toast(t('Picked.'));
        modMonth(page);
      },
    });
  };
}

// Ban Evasion: what server/guard.js stopped or noticed. "Blocked" rows were refused (a banned device, network or
// email, or a VPN); "Suspicious" ones were let in but look like a banned account (same browser fingerprint or the
// same neighbourhood of addresses) for a moderator to judge. Also: VPN blocking, and who may use a VPN anyway.
const EV_KIND = { device: 'Banned device', network: 'Banned network', email: 'Banned email', vpn: 'VPN / proxy', tor: 'Tor', fingerprint: 'Same fingerprint', neighbourhood: 'Same neighbourhood', script: 'Script (no app)' };
const EV_ACTION = { signup: 'sign-up', login: 'login', connect: 'connecting', code: 'code' };
// Live Reports: cameras and screen shares reported in calls (server/index.js video:report). Moderators can turn a live
// off, lock the account's video (or dismiss the report), choose whether reports act by themselves, and unlock people.
const LIVE_MODES = [['auto', 'Automatic', 'Two reports (or one from a moderator) turn the live off and lock it. Moderators can still check.'], ['both', 'Automatic + moderators', 'Same as automatic, and every report also waits here for a moderator.'], ['mods', 'Moderators decide', 'Reports only hide the live for whoever reported it. Nothing is turned off until a moderator does it here.']];
const LIVE_STATUS = { open: 'Waiting', locked: 'Locked', stopped: 'Turned off', dismissed: 'Dismissed' };
async function live(page) {
  page.innerHTML = `<h2>${t('Live Reports')}</h2><div class="field-hint">${t('Loading…')}</div>`;
  const r = await req('admin:live');
  if (!page.isConnected) return;
  if (r.error) return (page.innerHTML = `<h2>${t('Live Reports')}</h2>${esc(t(r.error))}`);
  S.me.liveOpen = r.reports.filter((x) => x.status === 'open').length;
  const tab = view.live ||= 'open';
  const rows = r.reports.filter((x) => (tab === 'open' ? x.status === 'open' : true));
  const who = (u) => (u ? `<button class="ev-user" data-user-open="${u.id}">${avatar(u, 24)}<b data-nt>${nameHTML(u)}</b></button>` : '—');
  page.innerHTML = `<h2>${t('Live Reports')}</h2>
    <p class="field-hint">${t('Cameras and screen shares reported in calls. Whoever reports a live stops seeing it at once.')}</p>
    <div class="ev-settings"><h4 class="lv-h">${t('When a live is reported')}</h4>${LIVE_MODES.map(([k, l, d]) => `<label class="lv-mode ${r.mode === k ? 'on' : ''}"><input type="radio" name="lvmode" value="${k}" ${r.mode === k ? 'checked' : ''}><div><b>${t(l)}</b><small>${t(d)}</small></div></label>`).join('')}</div>
    <div class="nt-filters">${[['open', 'Waiting'], ['all', 'All reports'], ['locked', 'Locked accounts']].map(([k, l]) => `<button class="nt-chip ${tab === k ? 'on' : ''}" data-tab="${k}">${t(l)}${k === 'open' && S.me.liveOpen ? ` (${S.me.liveOpen})` : k === 'locked' && r.locked.length ? ` (${r.locked.length})` : ''}</button>`).join('')}</div>
    ${tab === 'locked'
      ? `<div class="ev-list">${r.locked.map((x) => `<div class="ev-row blocked"><div class="ev-who">${who(x.user)}</div><small>${t('until {date}', { date: when(x.until) })} · ${t('{n} strike(s)', { n: x.strikes })}</small><span class="ev-acts"><button class="btn btn-brand btn-sm" data-unlock="${x.user.id}">${t('Unlock')}</button><button class="btn btn-grey btn-sm" data-unlock="${x.user.id}" data-forgive="1">${t('Unlock and forgive')}</button></span></div>`).join('') || `<div class="field-hint">${t('Nobody is locked.')}</div>`}</div>`
      : `<div class="ev-list">${rows.map((x) => `<div class="ev-row ${x.status === 'open' ? 'sus' : x.status === 'dismissed' ? '' : 'blocked'}">
        <span class="ev-kind">${icon(x.kind === 'screen' ? 'screen' : 'video', 16)} ${t(x.kind === 'screen' ? 'Screen share' : 'Camera')}${x.live ? ` <span class="live-badge">LIVE</span>` : ''}</span>
        <div class="ev-who">${who(x.user)}<small>${x.server ? esc(x.server.name) + ' · ' : ''}${x.channel ? (x.channel.dm ? t('Direct call') : '#' + esc(x.channel.name)) : ''}</small></div>
        <small>${t('{n} report(s)', { n: x.reporters.length })}: ${x.reporters.map((u) => '@' + esc(u.username)).join(', ')} · ${when(x.at)} · <b>${t(LIVE_STATUS[x.status] || x.status)}</b>${x.by ? ` · ${esc('@' + x.by.username)}` : ''}${x.days ? ` · ${t('{n} day(s)', { n: x.days })}` : ''}</small>
        ${x.status === 'open' ? `<span class="ev-acts">
          ${x.live ? `<button class="btn btn-grey btn-sm" data-act-live="stop" data-id="${x.id}">${t('Turn off now')}</button>` : ''}
          <select class="input lv-days" data-days="${x.id}"><option value="">${t('Lock: next step')}</option><option value="1">${t('1 day')}</option><option value="7">${t('7 days')}</option><option value="30">${t('30 days')}</option><option value="365">${t('1 year')}</option></select>
          <button class="btn btn-danger btn-sm" data-act-live="lock" data-id="${x.id}">${t('Turn off and lock')}</button>
          <button class="btn btn-grey btn-sm" data-act-live="dismiss" data-id="${x.id}">${t('Dismiss')}</button></span>` : ''}
      </div>`).join('') || `<div class="field-hint">${t(tab === 'open' ? 'No reports waiting.' : 'No reports yet.')}</div>`}</div>`}`;
  page.onchange = async (e) => {
    if (e.target.name !== 'lvmode') return;
    if (await run('admin:live:mode', { mode: e.target.value }, 'Changes saved')) live(page);
  };
  page.onclick = async (e) => {
    const tb = e.target.closest('[data-tab]');
    if (tb) { view.live = tb.dataset.tab; return live(page); }
    const u = e.target.closest('[data-user-open]');
    if (u) { view.users.open = u.dataset.userOpen; return go('users'); }
    const a = e.target.closest('[data-act-live]');
    if (a) {
      const days = page.querySelector(`[data-days="${a.dataset.id}"]`)?.value || '';
      const reason = a.dataset.actLive === 'lock' ? await askReason(t('Lock live')) : '';
      if (reason === null) return;
      const ok = await run('admin:live:act', { id: a.dataset.id, action: a.dataset.actLive, days: +days || 0, reason }, a.dataset.actLive === 'dismiss' ? 'Dismissed' : a.dataset.actLive === 'stop' ? 'Turned off' : 'Locked');
      if (ok) { live(page); L.render(); }
      return;
    }
    const ul = e.target.closest('[data-unlock]');
    if (ul && (await run('admin:live:unlock', { userId: ul.dataset.unlock, forgive: !!ul.dataset.forgive }, 'Unlocked'))) live(page);
  };
}

// Raid: find the accounts a raid used (by a name they share, their email provider, when they were made, or the
// network / device of one of them) and ban them all at once (server/index.js raidFind / raidBan).
async function raid(page) {
  const v = (view.raid ||= { name: '', domain: '', hours: '', same: '', users: null });
  const draw = () => {
    const list = v.users || [];
    const open = list.filter((u) => !u.banned);
    page.innerHTML = `<h2>${t('Raid')}</h2>
      <p class="field-hint">${t('Many accounts attacking at once (often made days earlier and waiting): find them by what they share and ban them all together. Their networks, devices and email are blocked and their messages deleted.')}</p>
      <div class="rd-form">
        <label><small>${t('Name contains')}</small><input class="input" data-k="name" value="${esc(v.name)}" placeholder="694p"></label>
        <label><small>${t('Email provider')}</small><input class="input" data-k="domain" value="${esc(v.domain)}" placeholder="maxxspace.com"></label>
        <label><small>${t('Joined in the last … hours')}</small><input class="input" type="number" min="1" data-k="hours" value="${esc(v.hours)}" placeholder="24"></label>
        <label><small>${t('Same network or device as @')}</small><input class="input" data-k="same" value="${esc(v.same)}" placeholder="username"></label>
        <button class="btn btn-brand btn-sm" data-find>${icon('search', 16)} ${t('Find')}</button>
      </div>
      ${v.users ? `<div class="rd-head"><b>${t('{n} account(s) found', { n: list.length })}</b>${open.length ? ` · ${t('{n} not banned', { n: open.length })}` : ''}
        ${open.length ? `<label class="check-row"><input type="checkbox" data-all checked><span>${t('Select all')}</span></label>` : ''}</div>
        <div class="ev-list">${list.map((u) => `<label class="ev-row ${u.banned ? '' : 'sus'}">${u.banned ? `<span class="flag f-red">${t('Banned')}</span>` : `<input type="checkbox" data-pick="${u.id}" checked>`}
          ${avatar(u, 24)}<div class="ev-who"><b data-nt>${esc(u.displayName || u.username)}</b><small>@${esc(u.username)} · ${esc(u.emailDomain || '—')} · ${t('joined {date}', { date: when(u.createdAt) })} · ${t('{n} messages', { n: u.messages })}</small></div></label>`).join('') || `<div class="field-hint">${t('Nothing found.')}</div>`}</div>
        ${open.length ? `<div class="rd-ban"><input class="input" data-reason placeholder="${esc(t('Reason (e.g. Raid: mass spam)'))}" value="${esc(t('Raid'))}"><button class="btn btn-danger btn-sm" data-ban-all>${icon('gavel', 16)} ${t('Ban selected')}</button></div>` : ''}` : ''}`;
  };
  draw();
  page.oninput = (e) => { const k = e.target.dataset.k; if (k) v[k] = e.target.value; };
  page.onchange = (e) => { if (e.target.matches('[data-all]')) page.querySelectorAll('[data-pick]').forEach((c) => (c.checked = e.target.checked)); };
  page.onkeydown = (e) => { if (e.key === 'Enter' && e.target.dataset.k) page.querySelector('[data-find]').click(); };
  page.onclick = async (e) => {
    if (e.target.closest('[data-find]')) {
      const r = await req('admin:raid:find', { name: v.name.trim(), domain: v.domain.trim(), hours: +v.hours || 0, sameName: v.same.trim().replace(/^@/, '') });
      if (r.error) return toast(t(r.error), 'error');
      v.users = r.users;
      return draw();
    }
    if (e.target.closest('[data-ban-all]')) {
      const ids = [...page.querySelectorAll('[data-pick]:checked')].map((c) => c.dataset.pick);
      if (!ids.length) return toast(t('Pick the accounts to ban.'), 'error');
      if (!(await confirmModal({ title: t('Ban {n} accounts', { n: ids.length }), body: t('They are banned for good, their networks, devices and email are blocked and their messages deleted. Are you sure?'), submit: t('Ban'), danger: true }))) return;
      const x = await run('admin:raid:ban', { ids, reason: page.querySelector('[data-reason]').value });
      if (x) { toast(t('{n} accounts banned · {m} messages deleted', { n: x.banned, m: x.messages })); page.querySelector('[data-find]').click(); }
    }
  };
}

async function evasion(page) {
  page.innerHTML = `<h2>${t('Ban Evasion')}</h2><div class="field-hint">${t('Loading…')}</div>`;
  const r = await req('admin:evasion');
  if (!page.isConnected) return;
  if (r.error) return (page.innerHTML = `<h2>${t('Ban Evasion')}</h2>${esc(t(r.error))}`);
  const tab = view.evasion ||= 'suspicious';
  const rows = r.log.filter((e) => (tab === 'suspicious' ? !e.blocked && !e.dismissed : tab === 'blocked' ? e.blocked : true));
  const who = (u) => (u ? `<button class="ev-user" data-user-open="${u.id}">${avatar(u, 24)}<b data-nt>${nameHTML(u)}</b>${u.banned ? `<span class="flag f-red">${t('Banned')}</span>` : ''}</button>` : `<i>${t('someone without an account')}</i>`);
  page.innerHTML = `<h2>${t('Ban Evasion')}</h2>
    <p class="field-hint">${t('Every ban also blocks the networks, devices and email of the account. Here is who tried to get back in, and who looks like a banned account.')}</p>
    <div class="ev-stats"><div><b>${r.counts.devices}</b><small>${t('blocked devices')}</small></div><div><b>${r.counts.networks}</b><small>${t('blocked networks')}</small></div><div><b>${r.counts.emails}</b><small>${t('blocked emails')}</small></div><div><b>${(r.lists.vpn + r.lists.hosting + r.lists.tor).toLocaleString(LOCALE)}</b><small>${t('known VPN and server ranges')}</small></div></div>
    <div class="ev-settings">
      <label class="toggle-row"><div><div class="tr-label">${t('Watch for VPNs, proxies and Tor')}</div><div class="tr-desc">${t('People can use ReTidl on a VPN, but at most 3 new accounts a day come from one VPN network, none through Tor. Banned devices, networks and emails are stopped whether or not they use a VPN.')}</div></div><input type="checkbox" data-set="blockVpn" ${r.settings.blockVpn ? 'checked' : ''} ${r.canSettings ? '' : 'disabled'}><span class="switch"></span></label>
      <label class="toggle-row"><div><div class="tr-label">${t('Strict: block every VPN')}</div><div class="tr-desc">${t('Nobody on a VPN, proxy or Tor can sign up, log in or use ReTidl (staff and the accounts below excepted). Many people in Turkey keep a VPN on, so this turns real people away: only for a raid.')}</div></div><input type="checkbox" data-set="strictVpn" ${r.settings.strictVpn ? 'checked' : ''} ${r.canSettings ? '' : 'disabled'}><span class="switch"></span></label>
      <label class="toggle-row"><div><div class="tr-label">${t('Block servers and hosting networks')}</div><div class="tr-desc">${t('Connections from data centers (cloud servers, hosting companies): almost always a VPN or a bot.')}</div></div><input type="checkbox" data-set="blockHosting" ${r.settings.blockHosting ? 'checked' : ''} ${r.canSettings ? '' : 'disabled'}><span class="switch"></span></label>
      <div class="field-hint">${t('Lists updated {date}', { date: r.lists.at ? when(r.lists.at) : '—' })}${r.canSettings ? ` · <a data-refresh>${t('Update now')}</a>` : ''}</div>
      ${r.vpnOk.length ? `<div class="field-hint">${t('Allowed to use a VPN')}: ${r.vpnOk.map((u) => `<b data-nt>@${esc(u.username)}</b>`).join(', ')}</div>` : ''}
    </div>
    <div class="nt-filters">${[['suspicious', 'Suspicious'], ['blocked', 'Blocked attempts'], ['all', 'All']].map(([k, l]) => `<button class="nt-chip ${tab === k ? 'on' : ''}" data-tab="${k}">${t(l)}</button>`).join('')}</div>
    <div class="ev-list">${rows.map((e) => `<div class="ev-row ${e.blocked ? 'blocked' : 'sus'}">
      <span class="ev-kind">${icon(e.blocked ? 'block' : 'eye', 16)} ${t(EV_KIND[e.kind] || e.kind)}</span>
      <div class="ev-who">${who(e.user)}${e.banned ? `<span class="ev-arrow">${t('looks like')}</span>${who(e.banned)}` : ''}</div>
      <small>${t(EV_ACTION[e.action] || e.action || '')} · ${when(e.at)}${e.count > 1 ? ` · ${e.count}×` : ''}</small>
      ${!e.blocked && !e.dismissed && e.user && !e.user.banned ? `<span class="ev-acts"><button class="btn btn-danger btn-sm" data-ban="${e.user.id}" data-name="${esc(e.user.username)}">${t('Ban')}</button><button class="btn btn-grey btn-sm" data-dismiss="${e.id}">${t('Not them')}</button></span>` : ''}
    </div>`).join('') || `<div class="field-hint">${t('Nothing here.')}</div>`}</div>`;
  page.onchange = async (e) => {
    const k = e.target.dataset.set;
    if (!k) return;
    const x = await run('admin:evasion:settings', { [k]: e.target.checked }, 'Changes saved');
    if (!x) e.target.checked = !e.target.checked;
  };
  page.onclick = async (e) => {
    const tb = e.target.closest('[data-tab]');
    if (tb) { view.evasion = tb.dataset.tab; return evasion(page); }
    if (e.target.closest('[data-refresh]')) { toast(t('Updating…')); await run('admin:evasion:refresh', {}, 'Lists updated'); return evasion(page); }
    const u = e.target.closest('[data-user-open]');
    if (u) { view.users.open = u.dataset.userOpen; return go('users'); }
    const d = e.target.closest('[data-dismiss]');
    if (d) { await run('admin:evasion:dismiss', { id: +d.dataset.dismiss }); return evasion(page); }
    const b = e.target.closest('[data-ban]');
    if (b && (await banUser(b.dataset.ban, b.dataset.name))) evasion(page);
  };
}

async function networks(page) {
  page.innerHTML = `<h2>${t('Banned Networks')}</h2><div class="field-hint">${t('Loading…')}</div>`;
  const r = await req('admin:ipbans');
  if (!page.isConnected) return;
  if (r.error) return (page.innerHTML = `<h2>${t('Banned Networks')}</h2>${esc(t(r.error))}`);
  const who = (u) => (u ? `<button type="button" class="adm-row ipb-user" data-user-open="${u.id}">${avatar(u, 28)}<span class="adm-main"><b data-nt>${nameHTML(u)}</b><small>@${esc(u.username)}</small></span></button>` : `<span class="field-hint">${t('Unknown account')}</span>`);
  const perUser = {};
  for (const x of r.list) if (x.user) perUser[x.user.id] = (perUser[x.user.id] || 0) + 1;
  page.innerHTML = `<h2>${t('Banned Networks')} — ${r.list.length}</h2>
    <p class="field-hint" style="margin:-8px 0 12px">${t('Networks blocked together with a ban, so the person cannot simply make a new account. Lifting one lets anyone on that network in again.')}</p>
    <div class="ipb-list">${r.list.map((x) => `<div class="ipb-row">
      <div class="ipb-head">${who(x.user)}<code class="ipb-code" data-tip="${esc(t('Network code'))}">${esc(x.code)}</code></div>
      <div class="ipb-info">${t('Blocked {date}', { date: dayOf(x.at) })}${x.by ? ` · ${t('by {name}', { name: `<b data-nt>${nameHTML(x.by)}</b>` })}` : ''} · ${t('until {date}', { date: dayOf(x.until) })}${x.reason ? `<div class="ipb-reason" data-nt>${esc(x.reason)}</div>` : ''}</div>
      <div class="ipb-acts"><button class="btn btn-grey btn-sm" data-ipb-key="${esc(x.key)}">${icon('check', 14)} ${t('Unban')}</button>${x.user && perUser[x.user.id] > 1 ? `<button class="btn-link" data-ipb-user="${x.user.id}">${t('Unban all {n} of this account', { n: perUser[x.user.id] })}</button>` : ''}</div>
    </div>`).join('') || empty('shield', 'No networks are blocked.')}</div>`;
  page.onclick = async (e) => {
    const u = e.target.closest('[data-user-open]');
    if (u) { view.users.open = u.dataset.userOpen; return L.go('users'); }
    const k = e.target.closest('[data-ipb-key], [data-ipb-user]');
    if (!k) return;
    if (!(await confirmModal({ title: t('Unban network'), body: t('Anyone on this network can use ReTidl again (the account itself stays banned until you lift that).'), submit: 'Unban' }))) return;
    const x = await req('admin:ipbans:remove', k.dataset.ipbKey ? { key: k.dataset.ipbKey } : { userId: k.dataset.ipbUser });
    if (x.error) return toast(t(x.error), 'error');
    toast(t('{n} network(s) unbanned.', { n: x.removed }));
    networks(page);
  };
}

async function supporters(page) {
  page.innerHTML = `<h2>${t('Supporters')}</h2><div class="field-hint">${t('Loading…')}</div>`;
  const r = await req('admin:subs:list');
  if (!page.isConnected) return;
  if (r.error) return (page.innerHTML = `<h2>${t('Supporters')}</h2>${esc(t(r.error))}`);
  const counts = {};
  for (const x of r.list) counts[x.source.kind] = (counts[x.source.kind] || 0) + 1;
  const rows = r.list.filter((x) => supFilter === 'all' || x.source.kind === supFilter || String(x.tier) === supFilter);
  const tierBtn = (k, label) => `<button class="tk-tab ${supFilter === k ? 'active' : ''}" data-sup-f="${k}">${label}</button>`;
  page.innerHTML = `<h2>${t('Supporters')} — ${r.list.length}</h2>
    <p class="field-hint" style="margin:-8px 0 12px">${t('Everyone who has a supporter tier right now, and where they got it. Click a row to see what was added and when.')}</p>
    <div class="tk-tabs sup-tabs">${tierBtn('all', t('All'))}${[1, 2, 3].map((n) => tierBtn(String(n), esc(r.tiers[n]))).join('')}
      ${Object.keys(SOURCE).filter((k) => counts[k]).map((k) => tierBtn(k, `${t(SOURCE[k][0])} · ${counts[k]}`)).join('')}</div>
    <div class="sup-list">${rows.map((x) => `<details class="sup-row" style="--tc:${TIER_STYLE[x.tier].color}">
      <summary>${avatar(x.user, 32)}<span class="sup-main"><b data-nt>${nameHTML(x.user)}</b><small>@${esc(x.user.username)}</small></span>
        <span class="sup-tier">${icon(TIER_STYLE[x.tier].icon, 14)} ${esc(r.tiers[x.tier])}</span>
        ${sourceHTML(x.source)}
        <span class="sup-dates">${t(x.renews ? 'renews {date}' : 'ends {date}', { date: dayOf(x.until) })}</span></summary>
      <div class="sup-more">
        <div>${t('Supporter since {date}', { date: dayOf(x.since || x.until) })}${x.paid ? ` · ${t('paid through Stripe')}` : ''}${x.credit ? ` · ${t('{n} days of gift credit waiting', { n: x.credit })}` : ''}</div>
        ${x.log.length ? `<div class="sup-log">${x.log.map((l) => `<div><span class="sup-when">${dayOf(l.at)}</span> <b>${esc(r.tiers[l.tier] || '')}</b> +${l.days} ${t('days')} · ${sourceHTML(l)}${l.credit ? ` · <i>${t('saved as gift credit')}</i>` : ''}</div>`).join('')}</div>` : `<div class="field-hint">${t('No history: this tier was given before history was kept.')}</div>`}
        <button type="button" class="btn btn-grey btn-sm" data-user-open="${x.user.id}">${icon('person', 14)} ${t('Open account')}</button>
      </div></details>`).join('') || empty('heart', 'Nobody here.')}</div>`;
  page.onclick = (e) => {
    const f = e.target.closest('[data-sup-f]');
    if (f) { supFilter = f.dataset.supF; return supporters(page); }
    const u = e.target.closest('[data-user-open]');
    if (u) { view.users.open = u.dataset.userOpen; L.go('users'); }
  };
}

async function log(page) {
  const r = await req('admin:log');
  const can = !!S.me.canClearLogs; // only @ege
  page.innerHTML = `<div class="tk-head"><h2>${t('Audit Log')}</h2>${can && r.log?.length ? `<button class="btn btn-red-outline btn-sm" data-clearlogs>${icon('trash', 16)} ${t('Clear All Logs')}</button>` : ''}</div>
    <p class="field-hint" style="margin:-8px 0 16px">${t('Every staff action, newest first.')}${can ? ' ' + t('Only you can remove entries.') : ''}</p>
    <div class="${can ? 'adm-log removable' : 'adm-log'}">${r.error ? esc(r.error) : r.log.map((l) => logRow(l, can)).join('') || empty('history', 'Nothing yet.')}</div>`;
  page.onclick = async (e) => {
    const x = e.target.closest('[data-rmlog]');
    if (x) {
      if (await run('admin:log:delete', { ids: [x.dataset.rmlog] })) x.closest('.adm-log-row').remove();
      return;
    }
    if (e.target.closest('[data-clearlogs]')) {
      if (!(await confirmModal({ title: t('Clear All Logs'), body: t('This permanently removes every entry in the audit log. This cannot be undone.'), submit: 'Clear All', danger: true }))) return;
      const res = await run('admin:log:delete', { all: true });
      if (res) { toast(t('{n} entries removed', { n: res.removed })); L.render(); }
    }
  };
}

// ---------------------------------------------------------------- FriendTidl Names (server/friendtidl.js)
/** first names on FriendTidl cards that aren't on the list of known names: a real first name, or not */
async function ftNamesPage(page) {
  page.innerHTML = `<h2>${t('FriendTidl Names')}</h2><div class="field-hint">${t('Loading…')}</div>`;
  const r = await req('admin:ftnames');
  if (!page.isConnected) return;
  if (r.error) return (page.innerHTML = `<h2>${t('FriendTidl Names')}</h2>${esc(t(r.error))}`);
  const { avatarUri } = await import('./ftavatar.js');
  page.innerHTML = `<h2>${t('FriendTidl Names')}</h2>
    <p class="field-hint" style="margin:-8px 0 12px">${t('First names on FriendTidl cards that ReTidl does not know yet. A real first name: Approve (the same name is then accepted for everyone). Not a real first name (a nickname, a joke, letters): Refuse, and they are asked for their real one. The card is hidden until it is approved.')}</p>
    ${r.names.map((n) => `<div class="ag-check" data-ftn="${esc(n.userId)}">
      <div class="ag-head">${avatar(n.user, 28)}<b data-nt>${nameHTML(n.user)}</b><small>${n.age != null ? t('{n} years old', { n: n.age }) : ''}</small></div>
      <div class="ag-body"><img src="${avatarUri(n.avatar)}" alt="" style="width:96px;height:96px;border-radius:20px">
        <div class="ag-info"><div><span>${t('First name')}</span><b data-nt style="font-size:20px">${esc(n.name)}</b></div>${n.bio ? `<div><i data-nt>${esc(n.bio)}</i></div>` : ''}
        <input class="input" data-reason maxlength="200" placeholder="${esc(t('Why not (they see this)'))}">
        <div class="row-gap"><button class="btn btn-brand btn-sm" data-ok>${icon('check', 16)} ${t('Approve')}</button><button class="btn btn-red-outline btn-sm" data-no>${t('Refuse')}</button></div></div></div>
    </div>`).join('') || `<div class="field-hint">${t('Nothing to check.')}</div>`}`;
  page.onclick = async (e) => {
    const box = e.target.closest('[data-ftn]');
    if (!box) return;
    const ok = !!e.target.closest('[data-ok]'), no = !!e.target.closest('[data-no]');
    if (!ok && !no) return;
    const x = await req('admin:ftname', { userId: box.dataset.ftn, ok, reason: box.querySelector('[data-reason]').value });
    if (x.error) return toast(t(x.error), 'error');
    box.remove();
  };
}

// ---------------------------------------------------------------- Age Checks (server/agelock.js)
/** forms from accounts marked as under 13: their date of birth and ID photo, to open the account again or say why not */
async function ageChecksPage(page) {
  page.innerHTML = `<h2>${t('Age Checks')}</h2><div class="field-hint">${t('Loading…')}</div>`;
  const r = await req('agecheck:list');
  if (!page.isConnected) return;
  if (r.error) return (page.innerHTML = `<h2>${t('Age Checks')}</h2>${esc(t(r.error))}`);
  const when = (ts) => new Date(ts).toLocaleString(LOCALE, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const pending = r.checks.filter((c) => c.status === 'pending'), done = r.checks.filter((c) => c.status !== 'pending');
  const who = (u) => `${avatar(u, 28)}<b data-nt>${u ? nameHTML(u) : '?'}</b>`;
  page.innerHTML = `<h2>${t('Age Checks')}</h2>
    <p class="field-hint" style="margin:-8px 0 12px">${t('Accounts marked as under 13 are locked until they prove they are 13 or older. Check that the date of birth matches the ID and that the face matches their pictures. The photo is deleted as soon as you answer.')}</p>
    <h3>${t('Waiting')} (${pending.length})</h3>
    ${pending.map((c) => `<div class="ag-check" data-check="${c.id}">
      <div class="ag-head">${who(c.user)}<small>${when(c.at)}</small></div>
      <div class="ag-body">${c.photo ? `<a href="${c.photo}" target="_blank" rel="noopener"><img class="ag-photo" src="${c.photo}" alt=""></a>` : `<div class="field-hint">${t('No photo')}</div>`}
        <div class="ag-info"><div><span>${t('Date of birth')}</span><b>${esc(c.birth)}</b> (${t('{n} years old', { n: c.age })})</div>
        ${c.note ? `<div><span>${t('They wrote')}</span><i data-nt>${esc(c.note)}</i></div>` : ''}
        <input class="input" data-reason maxlength="200" placeholder="${esc(t('Why not (they see this)'))}">
        <div class="row-gap"><button class="btn btn-brand btn-sm" data-ok>${icon('check', 16)} ${t('Open the account')}</button><button class="btn btn-red-outline btn-sm" data-no>${t('Not accepted')}</button></div></div></div>
    </div>`).join('') || `<div class="field-hint">${t('Nothing to check.')}</div>`}
    <h3>${t('Locked accounts')} (${r.locked.length})</h3>
    <div class="at-waiting">${r.locked.map((u) => `<span>${avatar(u, 22)} <span data-nt>${nameHTML(u)}</span></span>`).join('') || `<span class="field-hint">${t('None.')}</span>`}</div>
    <h3>${t('Answered')}</h3>
    ${done.map((c) => `<div class="ag-done">${who(c.user)}<span class="at-pill ${c.status === 'approved' ? 'pass' : 'fail'}">${t(c.status === 'approved' ? 'Opened' : 'Not accepted')}</span><small>${esc(c.birth)} · ${when(c.decidedAt || c.at)}${c.by ? ` · @${esc(c.by.username || '')}` : ''}${c.reason ? ` · ${esc(c.reason)}` : ''}</small></div>`).join('') || `<div class="field-hint">${t('None yet.')}</div>`}`;
  page.onclick = async (e) => {
    const box = e.target.closest('[data-check]');
    if (!box) return;
    const ok = !!e.target.closest('[data-ok]'), no = !!e.target.closest('[data-no]');
    if (!ok && !no) return;
    const x = await req('agecheck:decide', { id: box.dataset.check, ok, reason: box.querySelector('[data-reason]').value });
    if (x.error) return toast(t(x.error), 'error');
    toast(t(ok ? 'Account opened again' : 'They were told why'));
    ageChecksPage(page);
  };
}

// ---------------------------------------------------------------- Kingdom Applications (server/kingdom.js)
/** visa and citizenship applications of the Kingdom of ReTidl: staff read the note and stamp (approve) or refuse each one */
async function kingdomAppsPage(page) {
  const title = t('Kingdom Applications');
  page.innerHTML = `<h2>${title}</h2><div class="field-hint">${t('Loading…')}</div>`;
  const r = await req('kd:apps');
  if (!page.isConnected) return;
  if (r.error) return (page.innerHTML = `<h2>${title}</h2>${esc(t(r.error))}`);
  const when = (ts) => new Date(ts).toLocaleString(LOCALE, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const who = (u) => `${avatar(u, 28)}<b data-nt>${u ? nameHTML(u) : '?'}</b>`;
  const kind = (a) => t({ visa: 'Visa', citizen: 'Citizenship', marriage: 'Marriage', adoption: 'Adoption' }[a.kind] || a.kind);
  const at = (u) => (u ? '@' + esc(u.username || '') : '?');
  const VT = { tourist: 'Tourist visa', student: 'Student visa', work: 'Work visa', royal: 'Royal guest visa' };
  const details = (a) => a.kind === 'marriage'
    ? `<div><span>${t('Wants to marry')}</span><b>${at(a.partner)}</b> · ${t('who said yes')} · ${esc(r.cities[a.data.city] || '')}</div>`
    : a.kind === 'adoption'
    ? `<div><span>${t('Child')}</span>${a.child ? `<b>${at(a.child)}</b> · ${t('ReTidl user, who said yes')}` : `<b data-nt>${esc(a.data.name)}</b> · ${t('{n} years old', { n: a.data.age })}`}</div><div><span>${t('Parents')}</span><b>${(a.parents || []).map(at).join(' & ')}</b></div>`
    : a.kind === 'visa'
    ? `<div><span>${t('Visa type')}</span><b>${esc(t(VT[a.data.type] || a.data.type))}</b> · ${t('{n} days', { n: a.data.stay })} · ${esc(r.cities[a.data.city] || a.data.city)}</div>${a.data.place ? `<div><span>${t(a.data.type === 'work' ? 'Employer' : 'College')}</span><b>${esc(t(a.data.place))}</b> · ${esc(t(a.data.role))}</div>` : ''}${a.data.type === 'royal' ? `<div><span>${t('Royal guest visa')}</span><b>${t('Invited by the Queen')}</b></div>` : ''}<div><span>${t('Why they visit')}</span><i data-nt>${esc(a.data.purpose)}</i></div>`
    : `<div><span>${t('Home city')}</span><b>${esc(r.cities[a.data.city] || a.data.city)}</b> · ${t('Visa')} ${esc(a.visa || '—')} · ${t('Test passed')}</div>`;
  const pending = r.apps.filter((a) => a.status === 'pending'), done = r.apps.filter((a) => a.status !== 'pending');
  page.innerHTML = `<h2>${title}</h2>
    <p class="field-hint" style="margin:-8px 0 12px">${t('Every visa and citizenship of the Kingdom of ReTidl needs your stamp. Read their note to the Crown, then stamp it (approve) or refuse it. A refused person sees your reason and can apply again.')}</p>
    <h3>${t('Waiting')} (${pending.length})</h3>
    ${pending.map((a) => `<div class="ag-check" data-kdapp="${esc(a.id)}">
      <div class="ag-head">${who(a.user)}<small>${esc(a.id)} · ${kind(a)} · ${when(a.at)}</small></div>
      <div class="ag-body"><div class="ag-info">${details(a)}
        <div><span>${t('Note to the Crown')}</span><i data-nt style="white-space:pre-wrap">${esc(a.note)}</i></div>
        <input class="input" data-reason maxlength="300" placeholder="${esc(t('Why not (they see this)'))}">
        <div class="row-gap"><button class="btn btn-brand btn-sm" data-ok>${icon('check', 16)} ${t('Stamp: approved')}</button><button class="btn btn-red-outline btn-sm" data-no>${t('Refuse')}</button></div></div></div>
    </div>`).join('') || `<div class="field-hint">${t('Nothing to check.')}</div>`}
    <h3>${t('Answered')}</h3>
    ${done.map((a) => `<div class="ag-done">${who(a.user)}<span class="at-pill ${a.status === 'approved' ? 'pass' : 'fail'}">${t(a.status === 'approved' ? 'Approved' : 'Refused')}</span><small>${esc(a.id)} · ${kind(a)} · ${when(a.decidedAt || a.at)}${a.by ? ` · @${esc(a.by)}` : ''}${a.reason ? ` · ${esc(a.reason)}` : ''}</small></div>`).join('') || `<div class="field-hint">${t('None yet.')}</div>`}`;
  page.onclick = async (e) => {
    const box = e.target.closest('[data-kdapp]');
    if (!box) return;
    const ok = !!e.target.closest('[data-ok]'), no = !!e.target.closest('[data-no]');
    if (!ok && !no) return;
    const x = await req('kd:decide', { id: box.dataset.kdapp, ok, reason: box.querySelector('[data-reason]').value });
    if (x.error) return toast(t(x.error), 'error');
    toast(t(ok ? 'Stamped and approved' : 'They were told why'));
    kingdomAppsPage(page);
  };
}
